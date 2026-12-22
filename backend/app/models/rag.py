from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.models.document import (
    IngestedDocument,
    UploadedDocumentItem,
    UploadedDocumentsResponse,
)


class DocumentChunk(BaseModel):
    chunk_id: str
    document_id: str
    chunk_index: int = Field(ge=0)
    text: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class IndexDocumentResponse(BaseModel):
    document: IngestedDocument
    chunks_created: int = Field(ge=0)
    vectors_stored: int = Field(ge=0)
    embedding_model: str
    total_chunks: int | None = None
    ingestion_status: Literal["indexed", "updated", "duplicate_unchanged"] = "indexed"
    duplicate_detected: bool = False
    replaced_previous_version: bool = False
    previous_version: int | None = None
    message: str | None = None


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=4000)
    top_k: int = Field(default=5, ge=1, le=20)
    document_id: str | None = None
    filename: str | None = None
    project_id: str | None = None


class SearchResult(BaseModel):
    chunk_id: str
    document_id: str
    chunk_index: int = Field(ge=0)
    text: str
    metadata: dict[str, Any] = Field(default_factory=dict)
    distance: float
    similarity: float
    filename: str | None = None


class SearchResponse(BaseModel):
    query: str
    results: list[SearchResult]


class RAGStatusResponse(BaseModel):
    status: str
    collection_name: str
    indexed_chunks: int = Field(ge=0)
    embedding_model: str
    embedding_model_loaded: bool
    persistent_storage: bool
    storage_path: str
    checked_at: datetime
    indexed_documents: int = Field(default=0, ge=0)
    last_updated_at: str | None = None
