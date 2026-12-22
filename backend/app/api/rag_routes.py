from datetime import datetime, timezone

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from starlette.concurrency import run_in_threadpool

from app.api.routes import ingestion_service, rag_service
from app.models.rag import (
    IndexDocumentResponse,
    RAGStatusResponse,
    SearchRequest,
    SearchResponse,
    UploadedDocumentItem,
    UploadedDocumentsResponse,
)
from app.services.embeddings import EmbeddingError
from app.services.document_ingestion import DocumentIngestionError
from app.services.project_registry import resolve_project_identity
from app.services.rag_pipeline import RAGPipelineService
from app.services.vector_store import VectorStoreError

router = APIRouter(prefix="/rag", tags=["rag"])
MAX_UPLOAD_BYTES = ingestion_service.max_file_size_bytes


@router.post(
    "/index",
    response_model=IndexDocumentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Ingest, chunk, embed, and index a document",
)
async def index_document(
    file: UploadFile = File(...),
    project_id: str | None = Form(default=None),
    project_name: str | None = Form(default=None),
) -> IndexDocumentResponse:
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    await file.close()
    try:
        document = await run_in_threadpool(ingestion_service.ingest, file.filename, content)
    except DocumentIngestionError as exc:
        message = str(exc)
        code = (
            413
            if message.startswith("File exceeds")
            else status.HTTP_415_UNSUPPORTED_MEDIA_TYPE
            if message.startswith("Unsupported file type")
            else 422
        )
        raise HTTPException(status_code=code, detail=message) from exc

    text_pid, text_ptitle = rag_service._extract_explicit_project_identity(document.text)
    resolved_pid, _, resolved_pname = resolve_project_identity(
        explicit_project_id=project_id,
        explicit_project_name=project_name,
        extracted_project_id=text_pid,
        extracted_title_slug=text_ptitle,
    )
    if resolved_pid or resolved_pname:
        document = document.model_copy(
            update={
                "project_id": resolved_pid or document.project_id,
                "project_name": resolved_pname or document.project_name,
            }
        )

    try:
        indexed_document, stored, meta = await run_in_threadpool(
            rag_service.index_document_with_result, document
        )
        total_chunks = await run_in_threadpool(rag_service.vector_store.count)
    except EmbeddingError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except VectorStoreError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    return IndexDocumentResponse(
        document=indexed_document,
        chunks_created=stored,
        vectors_stored=stored,
        embedding_model=rag_service.embedding_model,
        total_chunks=total_chunks,
        ingestion_status=meta["ingestion_status"],
        duplicate_detected=meta["duplicate_detected"],
        replaced_previous_version=meta["replaced_previous_version"],
        previous_version=meta["previous_version"],
        message=meta["message"],
    )


@router.post("/search", response_model=SearchResponse, summary="Search indexed documents")
def search_documents(request: SearchRequest) -> SearchResponse:
    if not request.query.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="query cannot be empty",
        )
    try:
        results = rag_service.search(
            request.query,
            top_k=request.top_k,
            document_id=request.document_id,
            filename=request.filename,
            project_id=request.project_id,
        )
    except EmbeddingError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except VectorStoreError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    return SearchResponse(query=request.query, results=results)


@router.get("/status", response_model=RAGStatusResponse, summary="Check RAG pipeline status")
def rag_status() -> RAGStatusResponse:
    try:
        details = rag_service.status()
    except VectorStoreError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    return RAGStatusResponse(**details, checked_at=datetime.now(timezone.utc))


@router.get(
    "/documents",
    response_model=UploadedDocumentsResponse,
    summary="List all uploaded and indexed documents in RAG vector store",
)
def list_rag_documents(project_id: str | None = None) -> UploadedDocumentsResponse:
    try:
        docs = rag_service.list_documents(project_id=project_id)
        total_chunks = sum(d.get("chunk_count", 0) for d in docs)
        return UploadedDocumentsResponse(
            documents=[UploadedDocumentItem(**d) for d in docs],
            total_documents=len(docs),
            total_chunks=total_chunks,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Could not retrieve documents: {exc}",
        ) from exc


@router.delete(
    "/documents/{document_id}",
    summary="Delete an indexed document and its chunks from RAG vector store",
)
def delete_rag_document(document_id: str) -> dict[str, object]:
    if not document_id.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="document_id cannot be empty",
        )
    try:
        deleted_chunks = rag_service.delete_document(document_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except VectorStoreError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    if deleted_chunks == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document '{document_id}' was not found in the vector store.",
        )
    return {
        "document_id": document_id,
        "deleted": True,
        "deleted_chunks": deleted_chunks,
    }
