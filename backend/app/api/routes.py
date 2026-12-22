import logging

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from starlette.concurrency import run_in_threadpool

logger = logging.getLogger(__name__)

from app.models.document import (
    IngestedDocument,
    UploadedDocumentItem,
    UploadedDocumentsResponse,
)
from app.services.document_ingestion import (
    DEFAULT_MAX_FILE_SIZE_BYTES,
    DocumentIngestionError,
    DocumentIngestionService,
)
from app.services.project_registry import resolve_project_identity
from app.services.rag_pipeline import RAGPipelineService
from app.services.vector_store import VectorStoreError

router = APIRouter()
ingestion_service = DocumentIngestionService()
rag_service = RAGPipelineService()


@router.post(
    "/documents/upload",
    response_model=IngestedDocument,
    status_code=status.HTTP_201_CREATED,
    summary="Upload and extract a project document",
)
async def upload_document(
    file: UploadFile = File(...),
    project_id: str | None = Form(default=None),
    project_name: str | None = Form(default=None),
) -> IngestedDocument:
    content = await file.read(DEFAULT_MAX_FILE_SIZE_BYTES + 1)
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
    return document


@router.get(
    "/documents",
    response_model=UploadedDocumentsResponse,
    summary="List all uploaded and indexed documents",
)
def list_documents(project_id: str | None = None) -> UploadedDocumentsResponse:
    try:
        docs = rag_service.list_documents(project_id=project_id)
        total_chunks = sum(d.get("chunk_count", 0) for d in docs)
        return UploadedDocumentsResponse(
            documents=[UploadedDocumentItem(**d) for d in docs],
            total_documents=len(docs),
            total_chunks=total_chunks,
        )
    except Exception as exc:
        logger.exception("list_documents failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not retrieve documents due to an internal storage error.",
        ) from exc


@router.delete(
    "/documents/all",
    summary="Delete all uploaded documents and their indexed chunks",
)
def delete_all_documents() -> dict[str, object]:
    try:
        result = rag_service.delete_all_documents()
    except VectorStoreError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        logger.exception("delete_all_documents failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not delete all uploaded documents due to an internal storage error.",
        ) from exc

    failed_documents = result["failed_documents"]
    return {
        "deleted": not failed_documents,
        "partial_failure": bool(failed_documents),
        **result,
    }


@router.delete(
    "/documents/{document_id}",
    summary="Delete an indexed document and its chunks from ChromaDB",
)
def delete_document(document_id: str) -> dict[str, object]:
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
