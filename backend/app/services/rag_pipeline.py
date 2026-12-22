import hashlib
import os
import re
import threading
import time
from pathlib import Path, PureWindowsPath
from typing import Any
from uuid import NAMESPACE_URL, uuid5

from app.models.document import IngestedDocument
from app.models.rag import SearchResult
from app.services.chunking import DocumentChunkingService
from app.services.embeddings import (
    DEFAULT_EMBEDDING_MODEL,
    SentenceTransformerEmbeddingService,
)
from app.services.project_registry import (
    get_project_display_name,
    normalize_project_id,
    resolve_project_identity,
)
from app.services.vector_store import ChromaVectorStore, VectorStoreError


class RAGPipelineService:
    def __init__(
        self,
        chunk_size: int | None = None,
        chunk_overlap: int | None = None,
        embedding_model: str | None = None,
        storage_path: str | Path | None = None,
        collection_name: str | None = None,
    ) -> None:
        resolved_chunk_size = (
            chunk_size
            if chunk_size is not None
            else int(os.getenv("RAG_CHUNK_SIZE", "1000"))
        )
        resolved_overlap = (
            chunk_overlap
            if chunk_overlap is not None
            else int(os.getenv("RAG_CHUNK_OVERLAP", "150"))
        )
        self.chunker = DocumentChunkingService(resolved_chunk_size, resolved_overlap)
        self.embedding_service = SentenceTransformerEmbeddingService(
            embedding_model or os.getenv("RAG_EMBEDDING_MODEL", DEFAULT_EMBEDDING_MODEL)
        )
        default_storage = Path(__file__).resolve().parents[2] / "data" / "chroma"
        resolved_path = (
            storage_path
            or os.getenv("RAG_VECTOR_DB_PATH")
            or default_storage
        )
        self.vector_store = ChromaVectorStore(
            persist_directory=resolved_path,
            collection_name=collection_name or os.getenv(
                "RAG_COLLECTION_NAME", "project_chunks"
            ),
        )
        self._write_lock = threading.RLock()

    @property
    def embedding_model(self) -> str:
        return self.embedding_service.model_name

    def index_document(self, document: IngestedDocument) -> tuple[IngestedDocument, int]:
        indexed_document, stored, _ = self.index_document_with_result(document)
        return indexed_document, stored

    @staticmethod
    def _clean_basename(filename: str | None) -> str:
        """Strip any Windows or POSIX directory path prefix and surrounding whitespace."""
        raw = str(filename or "").strip().replace("/", "\\")
        return PureWindowsPath(raw).name.strip()

    @classmethod
    def _canonical_filename_key(cls, filename: str | None) -> str:
        """Normalize filename case and path prefix for consistent cross-platform matching."""
        return cls._clean_basename(filename).casefold()

    @staticmethod
    def _extract_explicit_project_identity(text: str | None) -> tuple[str | None, str | None]:
        """Extract explicit canonical (project_id, project_title) strictly from declared headers; never guess."""
        if not text or not text.strip():
            return None, None
        head = text[:3000]

        proj_id: str | None = None
        m_id = re.search(
            r"^\s*(?:[-*•–—]+\s*)?Project\s*ID\s*[:=-]\s*\|?\s*([A-Za-z0-9][A-Za-z0-9_.-]{1,40})\b",
            head,
            re.IGNORECASE | re.MULTILINE,
        )
        if m_id:
            cand_id = re.sub(r"[^a-z0-9_-]+", "", m_id.group(1).strip().lower())
            if cand_id and cand_id not in {"unknown", "none", "tbd"}:
                proj_id = cand_id

        proj_title: str | None = None
        m_title = re.search(
            r"^\s*(?:[-*•–—]+\s*|#+\s*)?(?:Project\s+Title|Project\s+Name|Project)\s*[:=-]\s*([^\n\r]+)",
            head,
            re.IGNORECASE | re.MULTILINE,
        )
        if m_title:
            raw_t = m_title.group(1).strip().lstrip("|").strip()
            if "|" in raw_t:
                raw_t = raw_t.split("|", 1)[0].strip()
            raw_t = re.sub(r"\s*\([A-Z0-9-]{2,12}\)\s*$", "", raw_t).strip()
            raw_t = re.split(
                r"\b(?:Objective|Scope|Deliverable|Milestone|Timeline|Team|Goal)s?\s*[:=-]",
                raw_t,
                flags=re.IGNORECASE,
            )[0].strip()
            norm_t = re.sub(r"[^a-z0-9]+", "_", raw_t.lower()).strip("_")
            if len(norm_t) >= 4 and norm_t not in {"unknown", "none", "project", "not_specified"}:
                proj_title = norm_t

        return proj_id, proj_title

    @staticmethod
    def _projects_explicitly_differ(
        id_a: str | None,
        title_a: str | None,
        id_b: str | None,
        title_b: str | None,
    ) -> bool:
        """Return True only when both documents declare explicit project metadata and they disagree."""
        if id_a and id_b:
            return id_a != id_b
        if title_a and title_b:
            return title_a != title_b
        return False

    def _get_existing_project_identity(self, existing_doc_id: str) -> tuple[str | None, str | None]:
        """Read explicit project identity from an already-indexed document's chunks."""
        chunks = self.vector_store.get_chunks(where={"document_id": existing_doc_id})
        if not chunks:
            return None, None
        ordered = sorted(chunks, key=lambda c: c.chunk_index)
        first_meta = ordered[0].metadata or {}
        meta_pid = normalize_project_id(first_meta.get("project_id"))
        meta_ptitle = str(first_meta.get("project_title") or "").strip().lower() or None
        if meta_pid or meta_ptitle:
            return meta_pid, meta_ptitle
        combined_head = "\n".join(c.text for c in ordered[:2])
        text_pid, text_ptitle = self._extract_explicit_project_identity(combined_head)
        res_pid, res_slug, _ = resolve_project_identity(
            explicit_project_name=first_meta.get("project_name"),
            extracted_project_id=text_pid,
            extracted_title_slug=text_ptitle,
        )
        return res_pid, res_slug

    def index_document_with_result(
        self, document: IngestedDocument
    ) -> tuple[IngestedDocument, int, dict[str, Any]]:
        """Incrementally index, update by filename, or deduplicate identically hashed content."""
        with self._write_lock:
            clean_filename = self._clean_basename(document.filename) or document.filename
            canon_name = clean_filename.casefold()
            content_hash = document.content_hash or hashlib.sha256(
                document.text.encode("utf-8")
            ).hexdigest()
            legacy_hash_id = str(
                uuid5(
                    NAMESPACE_URL,
                    f"project-document:{clean_filename}:{content_hash}",
                )
            )
            filename_stable_id = str(
                uuid5(NAMESPACE_URL, f"project-document:{canon_name}")
            )

            text_pid, text_ptitle = self._extract_explicit_project_identity(document.text)
            inc_pid, inc_ptitle, inc_pname = resolve_project_identity(
                explicit_project_id=document.project_id,
                explicit_project_name=document.project_name,
                extracted_project_id=text_pid,
                extracted_title_slug=text_ptitle,
            )
            inc_pkey = inc_pid or inc_ptitle

            existing_docs = self.list_documents()
            same_name_docs = [
                d for d in existing_docs if self._canonical_filename_key(d.get("filename")) == canon_name
            ]

            def _same_or_compatible_project(existing_doc: dict[str, Any]) -> bool:
                ex_id = str(existing_doc.get("document_id") or "")
                ex_pid, ex_ptitle = self._get_existing_project_identity(ex_id)
                if inc_pid and ex_pid:
                    return ex_pid == inc_pid
                # If incoming has an explicit project_id and existing doc was indexed with another project_name/slug
                if self._projects_explicitly_differ(ex_pid, ex_ptitle, inc_pid, inc_ptitle):
                    return False
                # If incoming explicitly declares a project_id while existing doc has no project metadata at all,
                # isolate only when multiple projects exist or another doc already differs
                if inc_pid and not ex_pid and not ex_ptitle and same_name_docs:
                    return True
                return True

            # 1. Identical content already exists for the same filename in the same/compatible project -> skip
            for existing in same_name_docs:
                existing_hash = existing.get("content_hash")
                if (
                    existing_hash == content_hash
                    or (existing_hash is None and existing.get("document_id") == legacy_hash_id)
                ) and _same_or_compatible_project(existing):
                    preserved_id = str(existing["document_id"])
                    version_int = max(1, int(existing.get("version") or 1))
                    existing_chunks = int(existing.get("chunk_count") or 0)
                    indexed_document = document.model_copy(
                        update={
                            "document_id": preserved_id,
                            "filename": clean_filename,
                            "content_hash": content_hash,
                            "version": version_int,
                            "project_id": existing.get("project_id") or inc_pid,
                            "project_name": existing.get("project_name") or inc_pname,
                        }
                    )
                    return indexed_document, existing_chunks, {
                        "ingestion_status": "duplicate_unchanged",
                        "duplicate_detected": True,
                        "replaced_previous_version": False,
                        "previous_version": version_int,
                        "message": (
                            f"'{clean_filename}' already matches indexed content (v{version_int}); "
                            "no duplicate chunks were created."
                        ),
                    }

            # 2. Identical content already exists under a different filename in the same/compatible project -> skip
            same_hash_other = next(
                (
                    d
                    for d in existing_docs
                    if d.get("content_hash") == content_hash
                    and self._canonical_filename_key(d.get("filename")) != canon_name
                    and _same_or_compatible_project(d)
                ),
                None,
            )
            if same_hash_other is not None:
                existing_id = str(same_hash_other["document_id"])
                existing_fn = str(same_hash_other.get("filename") or "existing document")
                version_int = max(1, int(same_hash_other.get("version") or 1))
                existing_chunks = int(same_hash_other.get("chunk_count") or 0)
                indexed_document = document.model_copy(
                    update={
                        "document_id": existing_id,
                        "filename": existing_fn,
                        "content_hash": content_hash,
                        "version": version_int,
                        "project_id": same_hash_other.get("project_id") or inc_pid,
                        "project_name": same_hash_other.get("project_name") or inc_pname,
                    }
                )
                return indexed_document, existing_chunks, {
                    "ingestion_status": "duplicate_unchanged",
                    "duplicate_detected": True,
                    "replaced_previous_version": False,
                    "previous_version": version_int,
                    "message": (
                        f"Identical content is already indexed as '{existing_fn}' (v{version_int}); "
                        "duplicate chunks were not added."
                    ),
                }

            # 3. Same filename with updated content -> update matching project's doc, or coexist if explicitly different projects
            matching_project_docs: list[dict[str, Any]] = []
            for ex in same_name_docs:
                if _same_or_compatible_project(ex):
                    matching_project_docs.append(ex)

            is_update = len(matching_project_docs) > 0
            if is_update:
                target_id = str(matching_project_docs[0]["document_id"])
                prev_version = max(int(d.get("version") or 1) for d in matching_project_docs)
                new_version = prev_version + 1
                # Never delete another project's distinct record when incoming document lacks explicit project metadata
                extra_legacy_ids = (
                    [
                        str(d["document_id"])
                        for d in matching_project_docs[1:]
                        if d.get("document_id") and str(d["document_id"]) != target_id
                    ]
                    if inc_pkey or len(same_name_docs) <= 1
                    else []
                )
            else:
                if (len(same_name_docs) > 0 and inc_pkey) or inc_pid:
                    target_id = str(
                        uuid5(NAMESPACE_URL, f"project-document:{canon_name}:{inc_pkey}")
                    )
                else:
                    target_id = filename_stable_id
                prev_version = None
                new_version = 1
                extra_legacy_ids = []

            doc_payload = document.model_copy(
                update={
                    "document_id": target_id,
                    "filename": clean_filename,
                    "content_hash": content_hash,
                    "version": new_version,
                    "project_id": inc_pid,
                    "project_name": inc_pname or document.project_name,
                }
            )
            chunk_input = doc_payload.model_dump()
            if inc_pid:
                chunk_input["project_id"] = inc_pid
            if inc_pname:
                chunk_input["project_name"] = inc_pname
            if inc_ptitle:
                chunk_input["project_title"] = inc_ptitle
            chunks = self.chunker.chunk_document(chunk_input)
            indexed_document = doc_payload
            # Compute embeddings before mutating ChromaDB so failures preserve existing documents
            embeddings = self.embedding_service.embed_documents(
                [chunk.text for chunk in chunks]
            )
            stored = self.vector_store.index_chunks(chunks, embeddings)
            for extra_id in extra_legacy_ids:
                self.vector_store.delete_document(extra_id)

            return indexed_document, stored, {
                "ingestion_status": "updated" if is_update else "indexed",
                "duplicate_detected": False,
                "replaced_previous_version": is_update,
                "previous_version": prev_version,
                "message": (
                    f"Updated '{document.filename}' to v{new_version} ({stored} chunk(s); stale chunks removed)."
                    if is_update
                    else f"Indexed '{document.filename}' incrementally ({stored} chunk(s))."
                ),
            }

    @staticmethod
    def _normalize_doc_ids(
        document_id: str | None = None,
        document_ids: list[str] | None = None,
    ) -> list[str]:
        """Normalize singular and plural document ID filters into a deduplicated list."""
        resolved: list[str] = []
        for candidate in ([document_id] if document_id else []) + list(document_ids or []):
            if isinstance(candidate, str):
                cleaned = candidate.strip()
                if cleaned and cleaned.lower() not in {"unknown", "none"} and cleaned not in resolved:
                    resolved.append(cleaned)
        return resolved

    @staticmethod
    def _normalize_filename(filename: str | None) -> str | None:
        """Ignore sentinel placeholder filenames such as 'Unknown' when constructing filters."""
        if not isinstance(filename, str):
            return None
        cleaned = filename.strip()
        if not cleaned or cleaned.lower() in {"unknown", "unknown document"}:
            return None
        return cleaned

    @classmethod
    def _build_where_filter(
        cls,
        *,
        document_id: str | None = None,
        document_ids: list[str] | None = None,
        filename: str | None = None,
        filenames: list[str] | None = None,
        project_id: str | None = None,
    ) -> dict[str, Any] | None:
        clauses: list[dict[str, Any]] = []

        resolved_doc_ids = cls._normalize_doc_ids(document_id, document_ids)
        if len(resolved_doc_ids) == 1:
            clauses.append({"document_id": resolved_doc_ids[0]})
        elif len(resolved_doc_ids) > 1:
            clauses.append({"document_id": {"$in": resolved_doc_ids}})

        resolved_filenames: list[str] = []
        for fn in ([filename] if filename else []) + list(filenames or []):
            norm_fn = cls._normalize_filename(fn)
            if norm_fn and norm_fn not in resolved_filenames:
                resolved_filenames.append(norm_fn)
        if len(resolved_filenames) == 1:
            clauses.append({"filename": resolved_filenames[0]})
        elif len(resolved_filenames) > 1:
            clauses.append({"filename": {"$in": resolved_filenames}})

        norm_project_id = normalize_project_id(project_id)
        if norm_project_id:
            clauses.append({"project_id": norm_project_id})

        if len(clauses) == 1:
            return clauses[0]
        if len(clauses) > 1:
            return {"$and": clauses}
        return None

    def search(
        self,
        query: str,
        top_k: int = 5,
        document_id: str | None = None,
        filename: str | None = None,
        document_ids: list[str] | None = None,
        project_id: str | None = None,
    ) -> list[SearchResult]:
        if not query.strip():
            raise ValueError("query cannot be empty")
        if top_k <= 0:
            raise ValueError("top_k must be greater than zero")
        if self.vector_store.count() == 0:
            return []
        norm_pid = normalize_project_id(project_id)
        if norm_pid and not self.list_documents(project_id=norm_pid):
            return []
        query_embedding = self.embedding_service.embed_query(query)
        resolved_doc_ids = self._normalize_doc_ids(document_id, document_ids)
        norm_fn = self._normalize_filename(filename)

        # For multi-document retrieval, guarantee at least 1 top-matching chunk per selected document
        # (up to top_k) before filling remaining slots by global similarity, preventing small/distinct docs from starvation.
        if len(resolved_doc_ids) > 1:
            pool_k = max(top_k, len(resolved_doc_ids) * 3)
            where = self._build_where_filter(
                document_ids=resolved_doc_ids,
                filename=norm_fn,
                project_id=norm_pid,
            )
            global_hits = self.vector_store.search(query_embedding, top_k=pool_k, where=where)
            best_by_doc: dict[str, SearchResult] = {}
            for hit in global_hits:
                if hit.document_id not in best_by_doc:
                    best_by_doc[hit.document_id] = hit

            for doc_id in resolved_doc_ids:
                if doc_id not in best_by_doc:
                    per_doc_where = self._build_where_filter(
                        document_id=doc_id,
                        filename=norm_fn,
                        project_id=norm_pid,
                    )
                    extra = self.vector_store.search(query_embedding, top_k=1, where=per_doc_where)
                    if extra:
                        best_by_doc[doc_id] = extra[0]

            # Rank per-doc representatives by relevance first (caps cleanly at top_k)
            rep_hits = sorted(best_by_doc.values(), key=lambda r: r.distance)[:top_k]
            chosen_ids = {r.chunk_id for r in rep_hits}
            selected = list(rep_hits)

            for hit in global_hits:
                if len(selected) >= top_k:
                    break
                if hit.chunk_id not in chosen_ids:
                    chosen_ids.add(hit.chunk_id)
                    selected.append(hit)

            selected.sort(key=lambda r: r.distance)
            return selected[:top_k]

        where = self._build_where_filter(
            document_id=document_id,
            document_ids=document_ids,
            filename=filename,
            project_id=norm_pid,
        )
        return self.vector_store.search(query_embedding, top_k=top_k, where=where)

    def retrieve_for_analysis(
        self,
        query: str,
        *,
        top_k: int = 15,
        document_id: str | None = None,
        filename: str | None = None,
        document_ids: list[str] | None = None,
        project_id: str | None = None,
        max_chunks: int = 150,
    ) -> list[SearchResult]:
        """Retrieve comprehensive, deduplicated chunks across relevant/selected documents for multi-agent analysis.

        Balances semantic relevance, latency (single embedding call + metadata lookup), and strict
        chunk_id deduplication so structured CSV/register chunks in larger corpora are not starved by top_k caps.
        """
        if not query.strip() or self.vector_store.count() == 0:
            return []

        norm_pid = normalize_project_id(project_id)
        resolved_doc_ids = self._normalize_doc_ids(document_id, document_ids)
        norm_fn = self._normalize_filename(filename)

        if norm_pid:
            project_docs = self.list_documents(project_id=norm_pid)
            project_doc_ids = [
                str(d["document_id"]) for d in project_docs if d.get("document_id")
            ]
            if not project_doc_ids:
                return []
            if resolved_doc_ids:
                project_doc_id_set = set(project_doc_ids)
                resolved_doc_ids = [d for d in resolved_doc_ids if d in project_doc_id_set]
                if not resolved_doc_ids:
                    return []
            else:
                resolved_doc_ids = project_doc_ids

        docs_in_store = self.list_documents(project_id=norm_pid) if norm_pid else self.list_documents()
        target_doc_count = len(resolved_doc_ids) if resolved_doc_ids else len(docs_in_store)
        semantic_k = min(max_chunks, max(top_k, max(target_doc_count, 1) * 4))

        semantic_hits = self.search(
            query,
            top_k=semantic_k,
            document_id=document_id if not norm_pid else None,
            filename=norm_fn,
            document_ids=resolved_doc_ids or None,
            project_id=norm_pid,
        )
        hit_by_chunk_id: dict[str, SearchResult] = {
            hit.chunk_id: hit for hit in semantic_hits if hit.chunk_id
        }

        if resolved_doc_ids or norm_fn or norm_pid:
            stored_chunks = self.get_chunks(
                document_id=document_id if not norm_pid else None,
                document_ids=resolved_doc_ids or None,
                filename=norm_fn,
                project_id=norm_pid,
            )
        else:
            # Exclude semantically unrelated noise documents when no explicit document filter is active
            best_sim_by_doc: dict[str, float] = {}
            for hit in semantic_hits:
                if hit.document_id:
                    best_sim_by_doc[hit.document_id] = max(
                        best_sim_by_doc.get(hit.document_id, 0.0),
                        float(hit.similarity),
                    )
            relevant_doc_ids = [
                doc_id for doc_id, sim in best_sim_by_doc.items() if sim >= 0.15
            ]
            if not relevant_doc_ids:
                return semantic_hits[:top_k]
            stored_chunks = self.get_chunks(document_ids=relevant_doc_ids)

        if not stored_chunks:
            return semantic_hits[:max_chunks]

        # Deduplicate strictly by chunk_id and enrich with semantic similarity scores where available
        deduped: list[SearchResult] = []
        seen_chunk_ids: set[str] = set()
        for chunk in stored_chunks:
            if chunk.chunk_id in seen_chunk_ids:
                continue
            seen_chunk_ids.add(chunk.chunk_id)
            scored = hit_by_chunk_id.get(chunk.chunk_id)
            deduped.append(scored if scored is not None else chunk)

        if len(deduped) > max_chunks:
            # Fair per-document cap ranked by semantic score while avoiding chunk starvation
            semantic_ranked = sorted(deduped, key=lambda r: (r.distance, r.chunk_index))
            selected: list[SearchResult] = []
            selected_ids: set[str] = set()
            by_doc: dict[str, list[SearchResult]] = {}
            for r in deduped:
                d_key = r.document_id or r.filename
                by_doc.setdefault(d_key, []).append(r)

            # Guarantee up to max_per_doc chunks per document (prioritizing higher-ranked / structured chunks)
            per_doc_quota = max(2, max_chunks // max(len(by_doc), 1))
            for d_key in sorted(by_doc):
                doc_chunks = sorted(by_doc[d_key], key=lambda r: (r.distance, r.chunk_index))
                for r in doc_chunks[:per_doc_quota]:
                    if r.chunk_id not in selected_ids and len(selected) < max_chunks:
                        selected.append(r)
                        selected_ids.add(r.chunk_id)

            for r in semantic_ranked:
                if len(selected) >= max_chunks:
                    break
                if r.chunk_id not in selected_ids:
                    selected.append(r)
                    selected_ids.add(r.chunk_id)
            deduped = selected

        # Canonical deterministic order per document so project health/summaries do not fluctuate with query phrasing
        deduped.sort(key=lambda r: ((r.filename or "").lower(), r.document_id or "", r.chunk_index))
        return deduped

    def get_chunks(
        self,
        document_id: str | None = None,
        filename: str | None = None,
        document_ids: list[str] | None = None,
        filenames: list[str] | None = None,
        project_id: str | None = None,
    ) -> list[SearchResult]:
        """Return stored chunks filtered by document ID(s), genuine filename(s), and/or project_id."""
        if self.vector_store.count() == 0:
            return []
        where = self._build_where_filter(
            document_id=document_id,
            document_ids=document_ids,
            filename=filename,
            filenames=filenames,
            project_id=project_id,
        )
        return self.vector_store.get_chunks(where=where)

    def list_documents(self, project_id: str | None = None) -> list[dict[str, Any]]:
        """Return unique indexed documents in ChromaDB, optionally filtered by project_id."""
        norm_pid = normalize_project_id(project_id)
        where = {"project_id": norm_pid} if norm_pid else None
        docs = self.vector_store.get_indexed_documents(where=where)
        for doc in docs:
            if doc.get("project_id") and not doc.get("project_name"):
                doc["project_name"] = get_project_display_name(doc["project_id"])
        return docs

    def assign_project_to_document(
        self,
        document_id: str,
        project_id: str,
        project_name: str | None = None,
    ) -> int:
        """Assign project metadata to an already-indexed document in place without re-embedding."""
        norm_pid = normalize_project_id(project_id)
        if not norm_pid:
            raise ValueError("project_id cannot be empty")
        resolved_name = get_project_display_name(norm_pid, project_name) or project_name or norm_pid
        slug = re.sub(r"[^a-z0-9]+", "_", resolved_name.lower()).strip("_")
        updates: dict[str, Any] = {
            "project_id": norm_pid,
            "project_name": resolved_name,
        }
        if slug:
            updates["project_title"] = slug
        return self.vector_store.update_document_metadata(document_id, updates)

    def delete_document(self, document_id: str) -> int:
        """Delete all indexed chunks belonging to a single document_id."""
        cleaned_id = (document_id or "").strip()
        if not cleaned_id:
            raise ValueError("document_id cannot be empty")
        return self.vector_store.delete_document(cleaned_id)

    def delete_all_documents(self, project_id: str | None = None) -> dict[str, int | str | list[str] | None]:
        """Delete indexed documents (all or scoped to one project_id) and report per-document failures."""
        norm_pid = normalize_project_id(project_id) if project_id else None
        documents = self.list_documents(project_id=norm_pid)
        deleted_documents = 0
        deleted_chunks = 0
        failed_documents: list[str] = []

        for document in documents:
            document_id = str(document.get("document_id") or "").strip()
            if not document_id:
                failed_documents.append("Unknown document")
                continue
            try:
                deleted_chunks += self.vector_store.delete_document(document_id)
                deleted_documents += 1
            except VectorStoreError:
                failed_documents.append(document_id)

        return {
            "project_id": norm_pid,
            "deleted_documents": deleted_documents,
            "deleted_chunks": deleted_chunks,
            "failed_documents": failed_documents,
            "remaining_chunks": self.vector_store.count(),
        }

    def warm_up(self) -> dict[str, Any]:
        """Pre-initialize ChromaDB collection and pre-load the shared embedding model once."""
        t0 = time.perf_counter()
        chunk_count = self.vector_store.count()
        vector_init_ms = (time.perf_counter() - t0) * 1000

        t1 = time.perf_counter()
        self.embedding_service.warm_up()
        model_init_ms = (time.perf_counter() - t1) * 1000

        total_ms = (time.perf_counter() - t0) * 1000
        return {
            "vector_store_initialized": self.vector_store.is_initialized,
            "indexed_chunks": chunk_count,
            "embedding_model_loaded": self.embedding_service.is_loaded,
            "vector_init_ms": round(vector_init_ms, 2),
            "model_init_ms": round(model_init_ms, 2),
            "total_warmup_ms": round(total_ms, 2),
        }

    def status(self) -> dict[str, str | int | bool | None]:
        docs = self.list_documents()
        timestamps = [str(d["uploaded_at"]) for d in docs if d.get("uploaded_at")]
        return {
            "status": "ready",
            "collection_name": self.vector_store.collection_name,
            "indexed_chunks": self.vector_store.count(),
            "indexed_documents": len(docs),
            "last_updated_at": max(timestamps) if timestamps else None,
            "embedding_model": self.embedding_model,
            "embedding_model_loaded": self.embedding_service.is_loaded,
            "persistent_storage": True,
            "storage_path": str(self.vector_store.persist_directory),
        }
