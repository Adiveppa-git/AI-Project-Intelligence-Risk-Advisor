import sqlite3
import threading
from pathlib import Path
from typing import Any

from chromadb.errors import ChromaError

from app.models.rag import DocumentChunk, SearchResult


class VectorStoreError(RuntimeError):
    """The persistent vector store could not complete an operation."""


class ChromaVectorStore:
    def __init__(self, persist_directory: str | Path, collection_name: str = "project_chunks") -> None:
        if not collection_name.replace("_", "").isalnum():
            raise ValueError("collection_name must contain only letters, digits, or underscores")
        self.persist_directory = Path(persist_directory)
        self.collection_name = collection_name
        self._client = None
        self._collection = None
        self._lock = threading.RLock()

    @property
    def is_initialized(self) -> bool:
        return self._collection is not None

    def count(self) -> int:
        with self._lock:
            try:
                return self._get_collection().count()
            except VectorStoreError:
                raise
            except (ChromaError, OSError, RuntimeError, ValueError, sqlite3.Error) as exc:
                raise VectorStoreError("Could not read the ChromaDB collection count.") from exc

    def index_chunks(
        self,
        chunks: list[DocumentChunk],
        embeddings: list[list[float]],
    ) -> int:
        if len(chunks) != len(embeddings):
            raise ValueError("Each chunk must have exactly one embedding")
        if not chunks:
            return 0
        if len({chunk.document_id for chunk in chunks}) != 1:
            raise ValueError("All chunks in one indexing operation must share a document_id")

        with self._lock:
            collection = self._get_collection()
            document_id = chunks[0].document_id
            ids = [chunk.chunk_id for chunk in chunks]
            old_ids: list[str] = []
            try:
                old_ids = collection.get(where={"document_id": document_id}, include=[])["ids"]
                collection.upsert(
                    ids=ids,
                    embeddings=embeddings,
                    documents=[chunk.text for chunk in chunks],
                    metadatas=[
                        self._metadata_for(chunk)
                        for chunk in chunks
                    ],
                )
                stale_ids = list(set(old_ids) - set(ids))
                if stale_ids:
                    collection.delete(ids=stale_ids)
            except (ChromaError, OSError, RuntimeError, ValueError, sqlite3.Error) as exc:
                if not old_ids:
                    # Best-effort rollback for newly added chunks so partial records are not left behind
                    try:
                        new_ids_present = collection.get(where={"document_id": document_id}, include=[])["ids"]
                        if new_ids_present:
                            collection.delete(ids=new_ids_present)
                    except (ChromaError, OSError, RuntimeError, ValueError, sqlite3.Error):
                        pass
                raise VectorStoreError("Could not index document chunks in ChromaDB.") from exc
            return len(chunks)

    def delete_document(self, document_id: str) -> int:
        with self._lock:
            collection = self._get_collection()
            try:
                ids = collection.get(where={"document_id": document_id}, include=[])["ids"]
                if ids:
                    collection.delete(ids=ids)
                return len(ids)
            except (ChromaError, OSError, RuntimeError, ValueError, sqlite3.Error) as exc:
                raise VectorStoreError(
                    f"Could not delete document '{document_id}' from ChromaDB."
                ) from exc

    def update_document_metadata(
        self,
        document_id: str,
        metadata_updates: dict[str, Any],
    ) -> int:
        """Update metadata fields on existing chunks for a document without modifying text or embeddings."""
        clean_updates = {
            k: v
            for k, v in metadata_updates.items()
            if v is not None and isinstance(v, (str, int, float, bool))
        }
        if not clean_updates:
            return 0
        with self._lock:
            collection = self._get_collection()
            try:
                existing = collection.get(
                    where={"document_id": document_id},
                    include=["metadatas"],
                )
                ids = existing.get("ids") or []
                metadatas = existing.get("metadatas") or []
                if not ids:
                    return 0
                updated_metas = [{**(meta or {}), **clean_updates} for meta in metadatas]
                collection.update(ids=ids, metadatas=updated_metas)
                return len(ids)
            except (ChromaError, OSError, RuntimeError, ValueError, sqlite3.Error) as exc:
                raise VectorStoreError(
                    f"Could not update metadata for document '{document_id}' in ChromaDB."
                ) from exc

    def get_indexed_documents(
        self,
        where: dict[str, Any] | None = None,
    ) -> list[dict[str, Any]]:
        """Retrieve unique indexed documents with chunk counts and metadata."""
        with self._lock:
            try:
                if self.count() == 0:
                    return []
                collection = self._get_collection()
                get_kwargs: dict[str, Any] = {"include": ["metadatas"]}
                if where:
                    get_kwargs["where"] = where
                data = collection.get(**get_kwargs)
                if not data or not data.get("metadatas"):
                    return []

                doc_map: dict[str, dict[str, Any]] = {}
                for metadata in data["metadatas"]:
                    if not metadata:
                        continue
                    doc_id = str(metadata.get("document_id") or metadata.get("filename") or "unknown")
                    if doc_id not in doc_map:
                        raw_fn = metadata.get("filename")
                        filename_str = str(raw_fn) if raw_fn else "Unknown Document"
                        raw_ft = metadata.get("file_type")
                        if raw_ft:
                            file_type_str = str(raw_ft).lower()
                        elif raw_fn and "." in str(raw_fn):
                            file_type_str = Path(str(raw_fn)).suffix.lstrip(".").lower()
                        else:
                            file_type_str = None

                        raw_size = metadata.get("file_size_bytes")
                        try:
                            size_int = int(raw_size) if raw_size is not None else None
                        except (ValueError, TypeError):
                            size_int = None

                        raw_uploaded = metadata.get("uploaded_at")
                        uploaded_str = (
                            str(raw_uploaded)
                            if raw_uploaded and str(raw_uploaded).strip() not in ("None", "null", "")
                            else None
                        )

                        raw_hash = metadata.get("content_hash")
                        content_hash_str = (
                            str(raw_hash)
                            if raw_hash and str(raw_hash).strip() not in ("None", "null", "")
                            else None
                        )
                        try:
                            version_int = max(1, int(metadata.get("version") or 1))
                        except (ValueError, TypeError):
                            version_int = 1

                        raw_pid = metadata.get("project_id")
                        project_id_str = (
                            str(raw_pid).strip()
                            if raw_pid and str(raw_pid).strip() not in ("None", "null", "")
                            else None
                        )
                        raw_pname = metadata.get("project_name")
                        project_name_str = (
                            str(raw_pname).strip()
                            if raw_pname and str(raw_pname).strip() not in ("None", "null", "")
                            else None
                        )

                        doc_map[doc_id] = {
                            "document_id": doc_id,
                            "filename": filename_str,
                            "file_type": file_type_str,
                            "file_size_bytes": size_int,
                            "uploaded_at": uploaded_str,
                            "chunk_count": 0,
                            "status": "Indexed",
                            "content_hash": content_hash_str,
                            "version": version_int,
                            "project_id": project_id_str,
                            "project_name": project_name_str,
                        }

                    doc_map[doc_id]["chunk_count"] += 1
                    if not doc_map[doc_id]["project_id"] and metadata.get("project_id"):
                        raw_pid = metadata.get("project_id")
                        if raw_pid and str(raw_pid).strip() not in ("None", "null", ""):
                            doc_map[doc_id]["project_id"] = str(raw_pid).strip()
                    if not doc_map[doc_id]["project_name"] and metadata.get("project_name"):
                        raw_pname = metadata.get("project_name")
                        if raw_pname and str(raw_pname).strip() not in ("None", "null", ""):
                            doc_map[doc_id]["project_name"] = str(raw_pname).strip()
                    if not doc_map[doc_id]["content_hash"] and metadata.get("content_hash"):
                        raw_h = metadata.get("content_hash")
                        if raw_h and str(raw_h).strip() not in ("None", "null", ""):
                            doc_map[doc_id]["content_hash"] = str(raw_h)
                    try:
                        v_cand = int(metadata.get("version") or 1)
                        if v_cand > doc_map[doc_id]["version"]:
                            doc_map[doc_id]["version"] = v_cand
                    except (ValueError, TypeError):
                        pass
                    if not doc_map[doc_id]["uploaded_at"] and metadata.get("uploaded_at"):
                        raw_up = metadata.get("uploaded_at")
                        if raw_up and str(raw_up).strip() not in ("None", "null", ""):
                            doc_map[doc_id]["uploaded_at"] = str(raw_up)
                    if doc_map[doc_id]["file_size_bytes"] is None and metadata.get("file_size_bytes") is not None:
                        try:
                            doc_map[doc_id]["file_size_bytes"] = int(metadata.get("file_size_bytes"))
                        except (ValueError, TypeError):
                            pass

                docs = list(doc_map.values())
                docs.sort(
                    key=lambda d: (str(d.get("uploaded_at") or ""), str(d.get("filename") or "")),
                    reverse=True,
                )
                return docs
            except VectorStoreError:
                raise
            except (ChromaError, OSError, RuntimeError, ValueError, sqlite3.Error) as exc:
                raise VectorStoreError("Could not retrieve indexed documents from ChromaDB.") from exc

    def search(
        self,
        query_embedding: list[float],
        top_k: int = 5,
        where: dict[str, Any] | None = None,
    ) -> list[SearchResult]:
        if top_k <= 0:
            raise ValueError("top_k must be greater than zero")
        with self._lock:
            try:
                collection = self._get_collection()
                total = collection.count()
                if total == 0:
                    return []
                query_kwargs: dict[str, Any] = {
                    "query_embeddings": [query_embedding],
                    "n_results": min(top_k, total),
                    "include": ["documents", "metadatas", "distances"],
                }
                if where:
                    query_kwargs["where"] = where
                matches = collection.query(**query_kwargs)
            except (ChromaError, OSError, RuntimeError, ValueError, sqlite3.Error) as exc:
                raise VectorStoreError("Could not search the ChromaDB collection.") from exc

        results: list[SearchResult] = []
        if not matches or not matches.get("ids") or not matches["ids"][0]:
            return []

        ids = matches["ids"][0]
        documents = matches["documents"][0]
        metadatas = matches["metadatas"][0]
        distances = matches["distances"][0]
        for chunk_id, text, metadata, distance in zip(
            ids, documents, metadatas, distances
        ):
            dist = float(distance)
            sim = max(-1.0, min(1.0, round(1.0 - dist, 4)))
            fn = metadata.get("filename") if metadata else None
            results.append(
                SearchResult(
                    chunk_id=chunk_id,
                    document_id=str(metadata["document_id"]),
                    chunk_index=int(metadata["chunk_index"]),
                    filename=str(fn) if fn else None,
                    text=text,
                    metadata={
                        key: value
                        for key, value in metadata.items()
                        if key not in {"document_id", "chunk_index"}
                    },
                    distance=dist,
                    similarity=sim,
                )
            )
        # Sort strictly by distance ascending (similarity descending)
        results.sort(key=lambda x: x.distance)
        return results

    def get_chunks(self, where: dict[str, Any] | None = None) -> list[SearchResult]:
        """Retrieve indexed chunks matching an optional Chroma metadata filter ordered by document and chunk index."""
        with self._lock:
            try:
                collection = self._get_collection()
                if collection.count() == 0:
                    return []
                get_kwargs: dict[str, Any] = {"include": ["documents", "metadatas"]}
                if where:
                    get_kwargs["where"] = where
                data = collection.get(**get_kwargs)
            except (ChromaError, OSError, RuntimeError, ValueError, sqlite3.Error) as exc:
                raise VectorStoreError("Could not read chunks from the ChromaDB collection.") from exc

        ids = data.get("ids") or []
        documents = data.get("documents") or []
        metadatas = data.get("metadatas") or []
        results: list[SearchResult] = []
        for chunk_id, text, metadata in zip(ids, documents, metadatas):
            meta = metadata or {}
            fn = meta.get("filename")
            results.append(
                SearchResult(
                    chunk_id=str(chunk_id),
                    document_id=str(meta.get("document_id", "")),
                    chunk_index=int(meta.get("chunk_index", 0)),
                    filename=str(fn) if fn else None,
                    text=str(text or ""),
                    metadata={
                        key: value
                        for key, value in meta.items()
                        if key not in {"document_id", "chunk_index"}
                    },
                    distance=0.0,
                    similarity=1.0,
                )
            )
        results.sort(key=lambda x: (str(x.filename or ""), x.document_id, x.chunk_index))
        return results

    def _get_collection(self):
        with self._lock:
            if self._collection is None:
                try:
                    import chromadb

                    self.persist_directory.mkdir(parents=True, exist_ok=True)
                    self._client = chromadb.PersistentClient(
                        path=str(self.persist_directory)
                    )
                    self._collection = self._client.get_or_create_collection(
                        name=self.collection_name,
                        metadata={"hnsw:space": "cosine"},
                    )
                except (
                    ChromaError,
                    ImportError,
                    OSError,
                    RuntimeError,
                    ValueError,
                    sqlite3.Error,
                ) as exc:
                    raise VectorStoreError(
                        f"Could not open persistent ChromaDB storage at "
                        f"'{self.persist_directory}'."
                    ) from exc
            return self._collection

    @staticmethod
    def _metadata_for(chunk: DocumentChunk) -> dict[str, str | int | float | bool]:
        metadata: dict[str, str | int | float | bool] = {
            "document_id": chunk.document_id,
            "chunk_index": chunk.chunk_index,
        }
        for key, value in chunk.metadata.items():
            if isinstance(value, (str, int, float, bool)):
                metadata[key] = value
            elif value is not None:
                metadata[key] = str(value)
        return metadata
