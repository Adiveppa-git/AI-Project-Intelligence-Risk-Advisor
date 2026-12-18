import hashlib
import os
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

            existing_docs = self.list_documents()
            same_name_docs = [
                d for d in existing_docs if self._canonical_filename_key(d.get("filename")) == canon_name
            ]

            # 1. Identical content already exists for the same filename -> skip redundant re-indexing
            for existing in same_name_docs:
                existing_hash = existing.get("content_hash")
                if existing_hash == content_hash or (
                    existing_hash is None and existing.get("document_id") == legacy_hash_id
                ):
                    preserved_id = str(existing["document_id"])
                    version_int = max(1, int(existing.get("version") or 1))
                    existing_chunks = int(existing.get("chunk_count") or 0)
                    indexed_document = document.model_copy(
                        update={
                            "document_id": preserved_id,
                            "filename": clean_filename,
                            "content_hash": content_hash,
                            "version": version_int,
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

            # 2. Identical content already exists under a different filename -> avoid duplicate chunks
            same_hash_other = next(
                (
                    d
                    for d in existing_docs
                    if d.get("content_hash") == content_hash
                    and self._canonical_filename_key(d.get("filename")) != canon_name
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

            # 3. Same filename with updated content -> preserve primary document_id, bump version, replace stale chunks
            is_update = len(same_name_docs) > 0
            if is_update:
                target_id = str(same_name_docs[0]["document_id"])
                prev_version = max(int(d.get("version") or 1) for d in same_name_docs)
                new_version = prev_version + 1
                extra_legacy_ids = [
                    str(d["document_id"])
                    for d in same_name_docs[1:]
                    if d.get("document_id")
                ]
            else:
                target_id = filename_stable_id
                prev_version = None
                new_version = 1
                extra_legacy_ids = []

            indexed_document = document.model_copy(
                update={
                    "document_id": target_id,
                    "filename": clean_filename,
                    "content_hash": content_hash,
                    "version": new_version,
                }
            )
            chunks = self.chunker.chunk_document(indexed_document.model_dump())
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
    ) -> list[SearchResult]:
        if not query.strip():
            raise ValueError("query cannot be empty")
        if top_k <= 0:
            raise ValueError("top_k must be greater than zero")
        if self.vector_store.count() == 0:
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
            )
            global_hits = self.vector_store.search(query_embedding, top_k=pool_k, where=where)
            best_by_doc: dict[str, SearchResult] = {}
            for hit in global_hits:
                if hit.document_id not in best_by_doc:
                    best_by_doc[hit.document_id] = hit

            for doc_id in resolved_doc_ids:
                if doc_id not in best_by_doc:
                    per_doc_where = self._build_where_filter(document_id=doc_id, filename=norm_fn)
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
        )
        return self.vector_store.search(query_embedding, top_k=top_k, where=where)

    def get_chunks(
        self,
        document_id: str | None = None,
        filename: str | None = None,
        document_ids: list[str] | None = None,
        filenames: list[str] | None = None,
    ) -> list[SearchResult]:
        """Return stored chunks filtered by document ID(s) and/or genuine filename(s)."""
        if self.vector_store.count() == 0:
            return []
        where = self._build_where_filter(
            document_id=document_id,
            document_ids=document_ids,
            filename=filename,
            filenames=filenames,
        )
        return self.vector_store.get_chunks(where=where)

    def list_documents(self) -> list[dict[str, Any]]:
        """Return list of all unique documents currently indexed in ChromaDB."""
        return self.vector_store.get_indexed_documents()

    def delete_document(self, document_id: str) -> int:
        """Delete all indexed chunks belonging to a single document_id."""
        cleaned_id = (document_id or "").strip()
        if not cleaned_id:
            raise ValueError("document_id cannot be empty")
        return self.vector_store.delete_document(cleaned_id)

    def delete_all_documents(self) -> dict[str, int | list[str]]:
        """Delete every indexed document and report per-document failures."""
        documents = self.list_documents()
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
