"""Phase 1 regression tests: strict project-level metadata and ChromaDB retrieval isolation."""

from datetime import datetime, timezone
from pathlib import Path
import uuid

from fastapi.testclient import TestClient
import pytest

from app.main import app
from app.models.document import IngestedDocument
from app.services.embeddings import (
    DEFAULT_EMBEDDING_MODEL,
    SentenceTransformerEmbeddingService,
)
from app.services.project_registry import (
    ECAP_PROJECT_ID,
    ECAP_PROJECT_NAME,
    PORTFOLIO_PROJECTS,
    normalize_project_id,
    resolve_project_identity,
)
from app.services.rag_pipeline import RAGPipelineService


@pytest.fixture(scope="module")
def embedding_service() -> SentenceTransformerEmbeddingService:
    return SentenceTransformerEmbeddingService(DEFAULT_EMBEDDING_MODEL)


def _make_doc(
    filename: str,
    text: str,
    *,
    project_id: str | None = None,
    project_name: str | None = None,
) -> IngestedDocument:
    return IngestedDocument(
        document_id=str(uuid.uuid4()),
        filename=filename,
        file_type=Path(filename).suffix.lstrip(".") or "txt",
        file_size_bytes=len(text.encode("utf-8")),
        text=text,
        uploaded_at=datetime.now(timezone.utc),
        project_id=project_id,
        project_name=project_name,
    )


def test_project_registry_resolves_six_portfolio_projects() -> None:
    assert len(PORTFOLIO_PROJECTS) == 6
    assert {p.project_id for p in PORTFOLIO_PROJECTS} == {
        ECAP_PROJECT_ID,
        "prj-bf-2026-01",
        "prj-hc-2026-02",
        "prj-sc-2026-04",
        "prj-mf-2026-06",
        "prj-ec-2026-03",
    }
    assert normalize_project_id("PRJ-BF-2026-01") == "prj-bf-2026-01"
    assert normalize_project_id("ECAP") == ECAP_PROJECT_ID
    pid, _, pname = resolve_project_identity(explicit_project_id="PRJ-HC-2026-02")
    assert pid == "prj-hc-2026-02"
    assert pname == "Hospital Management and Patient Data Integration Platform"


def test_identical_csv_filenames_isolated_by_explicit_project_id(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
) -> None:
    service = RAGPipelineService(
        chunk_size=1000,
        chunk_overlap=150,
        storage_path=tmp_path / "csv-isolation-chroma",
    )
    service.embedding_service = embedding_service

    bank_csv = _make_doc(
        "15_risk_register.csv",
        "Row 1: Risk ID: RSK-001; Risk Statement: DB2 COMP-3 encoding mismatch stalls core ledger; Category: Bottleneck; Probability: 5; Impact: 5",
        project_id="prj-bf-2026-01",
    )
    health_csv = _make_doc(
        "15_risk_register.csv",
        "Row 1: Risk ID: RSK-001; Risk Statement: Pathology Vendor B HL7 OBX encoding mismatch stalls clinical lab hub; Category: Dependency; Probability: 4; Impact: 5",
        project_id="prj-hc-2026-02",
    )

    doc_bank, chunks_bank, meta_bank = service.index_document_with_result(bank_csv)
    doc_health, chunks_health, meta_health = service.index_document_with_result(health_csv)

    assert meta_bank["ingestion_status"] == "indexed"
    assert meta_health["ingestion_status"] == "indexed"
    assert doc_bank.document_id != doc_health.document_id
    assert doc_bank.project_id == "prj-bf-2026-01"
    assert doc_health.project_id == "prj-hc-2026-02"

    # Re-indexing identical CSV for Banking does not create duplicate chunks
    _, _, meta_dup = service.index_document_with_result(bank_csv)
    assert meta_dup["duplicate_detected"] is True
    assert service.vector_store.count() == chunks_bank + chunks_health

    # Strict project-scoped listing, search, and analysis retrieval
    bank_docs = service.list_documents(project_id="prj-bf-2026-01")
    health_docs = service.list_documents(project_id="prj-hc-2026-02")
    assert [d["document_id"] for d in bank_docs] == [doc_bank.document_id]
    assert [d["document_id"] for d in health_docs] == [doc_health.document_id]
    assert service.list_documents(project_id="prj-ec-2026-03") == []

    bank_hits = service.search("HL7 OBX clinical lab encoding", top_k=5, project_id="prj-bf-2026-01")
    assert all(h.metadata.get("project_id") == "prj-bf-2026-01" for h in bank_hits)
    assert all("HL7 OBX" not in h.text for h in bank_hits)

    health_analysis = service.retrieve_for_analysis(
        "risk statement bottleneck dependency",
        project_id="prj-hc-2026-02",
    )
    assert len(health_analysis) == chunks_health
    assert all(r.metadata.get("project_id") == "prj-hc-2026-02" for r in health_analysis)
    assert all("DB2 COMP-3" not in r.text for r in health_analysis)

    # Empty project must return no chunks from other projects
    assert service.search("DB2 COMP-3", top_k=5, project_id="prj-ec-2026-03") == []
    assert service.retrieve_for_analysis("risks", project_id="prj-ec-2026-03") == []


def test_rag_routes_accept_project_id_on_index_list_and_search(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    import app.api.rag_routes as rag_routes
    import app.api.routes as doc_routes

    service = RAGPipelineService(
        chunk_size=1000,
        chunk_overlap=150,
        storage_path=tmp_path / "api-project-chroma",
    )
    service.embedding_service = embedding_service
    monkeypatch.setattr(rag_routes, "rag_service", service)
    monkeypatch.setattr(doc_routes, "rag_service", service)

    client = TestClient(app)

    r1 = client.post(
        "/api/rag/index",
        files={"file": ("notes.txt", b"Supply chain cold-chain ELD GPS telemetry delay at NH-44.", "text/plain")},
        data={"project_id": "prj-sc-2026-04"},
    )
    r2 = client.post(
        "/api/rag/index",
        files={"file": ("notes.txt", b"Smart manufacturing OPC-UA gateway anomaly in Plant 4.", "text/plain")},
        data={"project_id": "prj-mf-2026-06"},
    )
    assert r1.status_code == 201
    assert r2.status_code == 201
    assert r1.json()["document"]["project_id"] == "prj-sc-2026-04"
    assert r2.json()["document"]["project_id"] == "prj-mf-2026-06"
    assert r1.json()["document"]["document_id"] != r2.json()["document"]["document_id"]

    sc_docs = client.get("/api/documents?project_id=prj-sc-2026-04").json()
    assert sc_docs["total_documents"] == 1
    assert sc_docs["documents"][0]["project_id"] == "prj-sc-2026-04"

    mf_search = client.post(
        "/api/rag/search",
        json={"query": "cold-chain telemetry", "top_k": 5, "project_id": "prj-mf-2026-06"},
    )
    assert mf_search.status_code == 200
    assert all(res["metadata"].get("project_id") == "prj-mf-2026-06" for res in mf_search.json()["results"])


def test_non_destructive_project_metadata_backfill_preserves_chunks_and_ids(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
) -> None:
    service = RAGPipelineService(
        chunk_size=1000,
        chunk_overlap=150,
        storage_path=tmp_path / "backfill-chroma",
    )
    service.embedding_service = embedding_service

    doc = _make_doc(
        "progress_report.docx",
        "Enterprise Cloud Analytics Platform - Monthly Progress Report\nMilestone 2 delayed by SecOps.",
    )
    indexed, count = service.index_document(doc)
    before_chunks = service.get_chunks(document_id=indexed.document_id)
    assert before_chunks[0].metadata.get("project_id") is None

    updated_count = service.assign_project_to_document(
        indexed.document_id,
        ECAP_PROJECT_ID,
        ECAP_PROJECT_NAME,
    )
    assert updated_count == count

    after_chunks = service.get_chunks(document_id=indexed.document_id)
    assert [c.chunk_id for c in after_chunks] == [c.chunk_id for c in before_chunks]
    assert [c.text for c in after_chunks] == [c.text for c in before_chunks]
    assert all(c.metadata.get("project_id") == ECAP_PROJECT_ID for c in after_chunks)
    assert all(c.metadata.get("project_name") == ECAP_PROJECT_NAME for c in after_chunks)
