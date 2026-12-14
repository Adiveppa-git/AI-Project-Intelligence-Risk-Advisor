"""Isolated Milestone 4 End-to-End Workflow, Incremental Upload & Duplicate Safety Tests."""

import io
from pathlib import Path

import pymupdf as fitz
import pytest
from docx import Document
from fastapi.testclient import TestClient

import app.api.agent_routes as agent_routes
import app.api.rag_routes as rag_routes
import app.api.routes as doc_routes
from app.main import app
from app.models.document import IngestedDocument
from app.services.agent_orchestrator import AgentOrchestratorService
from app.services.analysis_report_store import AnalysisReportStore
from app.services.embeddings import DEFAULT_EMBEDDING_MODEL, SentenceTransformerEmbeddingService
from app.services.rag_pipeline import RAGPipelineService

client = TestClient(app)
SAMPLE_DIR = Path(__file__).resolve().parents[1] / "sample_data"


@pytest.fixture(scope="module")
def shared_embedding_service() -> SentenceTransformerEmbeddingService:
    return SentenceTransformerEmbeddingService(DEFAULT_EMBEDDING_MODEL)


def _make_docx_bytes(paragraphs: list[str]) -> bytes:
    doc = Document()
    for p in paragraphs:
        doc.add_paragraph(p)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _make_pdf_bytes(text: str) -> bytes:
    pdf = fitz.open()
    page = pdf.new_page()
    page.insert_text((72, 72), text)
    data = pdf.tobytes()
    pdf.close()
    return data


def _setup_isolated_env(shared_embedding_service, tmp_path, monkeypatch):
    rag = RAGPipelineService(
        chunk_size=1000,
        chunk_overlap=150,
        storage_path=tmp_path / "e2e-chroma",
    )
    rag.embedding_service = shared_embedding_service
    store = AnalysisReportStore(storage_path=tmp_path / "e2e_latest_report.json")
    orch = AgentOrchestratorService(rag_service=rag)

    monkeypatch.setattr(doc_routes, "rag_service", rag)
    monkeypatch.setattr(rag_routes, "rag_service", rag)
    monkeypatch.setattr(agent_routes, "orchestrator", orch)
    monkeypatch.setattr(agent_routes, "report_store", store)
    return rag, store, orch


def test_incremental_upload_duplicate_detection_update_replacement_and_rollback(
    shared_embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    rag, _, _ = _setup_isolated_env(shared_embedding_service, tmp_path, monkeypatch)

    # 1. Incremental initial upload
    v1_bytes = b"Sprint 15 Notes: Legacy gateway token issue active on staging."
    r1 = client.post(
        "/api/rag/index",
        files={"file": ("sprint_notes.txt", v1_bytes, "text/plain")},
    )
    assert r1.status_code == 201
    b1 = r1.json()
    assert b1["ingestion_status"] == "indexed"
    assert b1["duplicate_detected"] is False
    assert b1["replaced_previous_version"] is False
    doc_id = b1["document"]["document_id"]
    initial_total = b1["total_chunks"]

    # 2. Exact duplicate re-upload (same filename & content) avoids duplicating chunks
    r_dup = client.post(
        "/api/rag/index",
        files={"file": ("sprint_notes.txt", v1_bytes, "text/plain")},
    )
    assert r_dup.status_code == 201
    b_dup = r_dup.json()
    assert b_dup["ingestion_status"] == "duplicate_unchanged"
    assert b_dup["duplicate_detected"] is True
    assert b_dup["document"]["document_id"] == doc_id
    assert b_dup["total_chunks"] == initial_total

    # 3. Identical content uploaded under a different filename also avoids duplicate chunks
    r_dup_copy = client.post(
        "/api/rag/index",
        files={"file": ("sprint_notes_copy.txt", v1_bytes, "text/plain")},
    )
    assert r_dup_copy.status_code == 201
    assert r_dup_copy.json()["duplicate_detected"] is True
    assert client.get("/api/documents").json()["total_documents"] == 1

    # 4. Upload genuinely updated content with existing filename -> preserves doc_id, removes stale chunks
    v2_bytes = b"Sprint 16 Notes: Phoenix Kafka failover completed; zero remaining token issues."
    r_upd = client.post(
        "/api/rag/index",
        files={"file": ("sprint_notes.txt", v2_bytes, "text/plain")},
    )
    assert r_upd.status_code == 201
    b_upd = r_upd.json()
    assert b_upd["ingestion_status"] == "updated"
    assert b_upd["replaced_previous_version"] is True
    assert b_upd["previous_version"] == 1
    assert b_upd["document"]["version"] == 2
    assert b_upd["document"]["document_id"] == doc_id

    # Verify old stale phrase cannot be retrieved while updated phrase is indexed
    old_hits = rag.search("Legacy gateway token issue", top_k=5)
    assert all("Legacy gateway token issue" not in h.text for h in old_hits)
    new_hits = rag.search("Phoenix Kafka failover", top_k=5)
    assert any("Phoenix Kafka failover" in h.text for h in new_hits)

    # 4b. Case-different and path-prefixed upload maps cleanly to existing filename update (v3)
    v3_doc = IngestedDocument(
        document_id="tmp-case-id",
        filename=r"C:\uploads\SPRINT_NOTES.TXT",
        file_type="txt",
        file_size_bytes=64,
        text="Sprint 17 Notes: Normalized filename update removes legacy v2 chunks cleanly.",
        uploaded_at="2026-12-12T00:00:00Z",
    )
    upd3_doc, _, upd3_meta = rag.index_document_with_result(v3_doc)
    assert upd3_meta["ingestion_status"] == "updated"
    assert upd3_doc.version == 3
    assert upd3_doc.document_id == doc_id
    assert len(rag.list_documents()) == 1

    # 5. Add second independent document incrementally without deleting sprint_notes.txt
    r_second = client.post(
        "/api/rag/index",
        files={"file": ("budget_audit.pdf", _make_pdf_bytes("Budget overrun alert: Q4 cloud spend +15%."), "application/pdf")},
    )
    assert r_second.status_code == 201
    assert client.get("/api/documents").json()["total_documents"] == 2

    # 6. Simulated embedding failure on a new document leaves existing documents completely intact
    monkeypatch.setattr(
        rag.embedding_service,
        "embed_documents",
        lambda texts: (_ for _ in ()).throw(RuntimeError("Simulated embedding failure")),
    )
    with pytest.raises(RuntimeError):
        rag.index_document(
            IngestedDocument(
                document_id="tmp",
                filename="broken_update.txt",
                file_type="txt",
                file_size_bytes=24,
                text="Should not leave orphan chunks.",
                uploaded_at="2026-12-12T00:00:00Z",
            )
        )
    assert len(rag.list_documents()) == 2


def test_full_end_to_end_milestone4_scenario(
    shared_embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    rag, store, orch = _setup_isolated_env(shared_embedding_service, tmp_path, monkeypatch)

    # Step 1: Verify clean starting state
    assert client.get("/api/documents").json()["total_documents"] == 0
    assert client.get("/api/agents/latest-report").json() is None

    # Steps 2-6: Upload & index PDF, DOCX, CSV, and TXT documents incrementally
    upload_specs = [
        ("project_charter.pdf", (SAMPLE_DIR / "project_charter.pdf").read_bytes(), "application/pdf"),
        ("progress_report.docx", (SAMPLE_DIR / "progress_report.docx").read_bytes(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        ("task_list.csv", (SAMPLE_DIR / "task_list.csv").read_bytes(), "text/csv"),
        ("meeting_notes.txt", (SAMPLE_DIR / "meeting_notes.txt").read_bytes(), "text/plain"),
    ]
    doc_ids: list[str] = []
    for fname, raw_bytes, mime in upload_specs:
        res = client.post("/api/rag/index", files={"file": (fname, raw_bytes, mime)})
        assert res.status_code == 201
        doc_ids.append(res.json()["document"]["document_id"])

    docs_listing = client.get("/api/documents").json()
    assert docs_listing["total_documents"] == 4
    status_res = client.get("/api/rag/status").json()
    assert status_res["indexed_documents"] == 4
    assert status_res["indexed_chunks"] == docs_listing["total_chunks"]

    # Steps 7-11: Run Multi-Agent analysis & verify persisted latest report
    analysis_res = client.post(
        "/api/agents/analyze-project",
        json={"document_ids": doc_ids, "top_k": 15},
    )
    assert analysis_res.status_code == 200
    report = analysis_res.json()
    assert "Enterprise Cloud Analytics Platform" in report["project_title"]
    assert report["health_breakdown"]["scope_clarity"]["weight"] == 0.2
    assert report["health_breakdown"]["timeline_risk"]["weight"] == 0.4
    assert report["health_breakdown"]["blocker_impact"]["weight"] == 0.4
    assert len(report["scope_and_deliverables"]["milestones"]) >= 3
    assert len(report["risk_and_forecasting"]["risks"]) >= 1
    assert len(report["blockers_and_actions"]["blockers"]) >= 1

    latest = client.get("/api/agents/latest-report").json()
    assert latest is not None
    assert latest["overall_health_score"] == report["overall_health_score"]

    # Step 12: Generate all documentation artifacts
    doc_gen_res = client.post(
        "/api/agents/generate-documentation",
        json={
            "document_ids": doc_ids,
            "document_types": [
                "scope",
                "risk_register",
                "action_items",
                "status_report",
                "user_stories",
                "completed_work",
            ],
        },
    )
    assert doc_gen_res.status_code == 200
    bundle = doc_gen_res.json()
    assert bundle["user_stories"] is not None
    assert bundle["risk_register"] is not None
    assert bundle["action_item_report"] is not None
    assert bundle["completed_work_report"] is not None

    # Steps 13-14: Conversational Assistant + All Indexed Documents milestone regression
    r_ms_all = client.post(
        "/api/agents/chat",
        json={"question": "List all milestones and target deadlines."},
    )
    assert r_ms_all.status_code == 200
    ms_body = r_ms_all.json()
    assert ms_body["has_sufficient_evidence"] is True
    assert "Milestone" in ms_body["answer"]
    assert len(ms_body["citations"]) >= 1

    r_ungrounded = client.post(
        "/api/agents/chat",
        json={"question": "What is the underwater submarine sonar frequency?"},
    )
    assert r_ungrounded.status_code == 200
    assert r_ungrounded.json()["has_sufficient_evidence"] is False
    assert r_ungrounded.json()["citations"] == []

    # Steps 15-19: Incremental upload of a 5th document without deleting existing 4 docs
    new_docx = _make_docx_bytes(
        [
            "Weekly Progress Update - Enterprise Cloud Analytics Platform (ECAP)",
            "Risk 9: Quantum Telemetry Gateway v2 cutover scheduled for 2026-12-22 is awaiting vendor SSL certificate.",
        ]
    )
    r_inc = client.post(
        "/api/rag/index",
        files={
            "file": (
                "weekly_progress_update.docx",
                new_docx,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert r_inc.status_code == 201
    inc_id = r_inc.json()["document"]["document_id"]
    assert client.get("/api/documents").json()["total_documents"] == 5

    r_search_new = client.post(
        "/api/rag/search",
        json={"query": "Quantum Telemetry Gateway v2 cutover", "top_k": 3},
    )
    assert r_search_new.status_code == 200
    assert any(
        hit["filename"] == "weekly_progress_update.docx" and "Quantum Telemetry Gateway v2" in hit["text"]
        for hit in r_search_new.json()["results"]
    )

    r_chat_new = client.post(
        "/api/agents/chat",
        json={"question": "What is the status of Quantum Telemetry Gateway v2 cutover?"},
    )
    assert r_chat_new.status_code == 200
    chat_new_body = r_chat_new.json()
    assert chat_new_body["has_sufficient_evidence"] is True
    assert "Quantum Telemetry Gateway v2" in chat_new_body["answer"]
    assert any(c["filename"] == "weekly_progress_update.docx" for c in chat_new_body["citations"])

    # Step 20: Re-run complete analysis across all 5 docs & verify latest report updates
    fresh_res = client.post(
        "/api/agents/analyze-project",
        json={"document_ids": doc_ids + [inc_id], "top_k": 20},
    )
    assert fresh_res.status_code == 200
    assert "weekly_progress_update.docx" in fresh_res.json()["sources_analyzed"]
    assert "weekly_progress_update.docx" in client.get("/api/agents/latest-report").json()["sources_analyzed"]

    # Step 21: Delete only the newly uploaded document and confirm original 4 remain intact
    del_res = client.delete(f"/api/documents/{inc_id}")
    assert del_res.status_code == 200
    remaining = client.get("/api/documents").json()
    assert remaining["total_documents"] == 4
    assert all(d["document_id"] != inc_id for d in remaining["documents"])
    post_del_hits = client.post(
        "/api/rag/search",
        json={"query": "Quantum Telemetry Gateway v2 cutover", "top_k": 5},
    ).json()["results"]
    assert all(h["document_id"] != inc_id for h in post_del_hits)


def test_partial_agent_failure_isolation(
    shared_embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    _, _, orch = _setup_isolated_env(shared_embedding_service, tmp_path, monkeypatch)
    monkeypatch.setattr(
        orch.risk_agent,
        "analyze",
        lambda *args, **kwargs: (_ for _ in ()).throw(RuntimeError("Simulated RiskAgent crash")),
    )
    res = client.post(
        "/api/agents/analyze-project",
        json={"text": (SAMPLE_DIR / "project_proposal.txt").read_text(encoding="utf-8")},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["risk_and_forecasting"]["confidence_score"] == 0.0
    assert "Risk detection failed" in body["risk_and_forecasting"]["delivery_concerns_summary"]
    assert "Enterprise Cloud Analytics Platform" in body["project_title"]
    assert len(body["scope_and_deliverables"]["milestones"]) >= 1
