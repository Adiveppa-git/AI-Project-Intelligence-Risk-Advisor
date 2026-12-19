"""API tests for Milestone 3 Phase 2.3: POST /api/agents/generate-documentation."""

from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

import app.api.agent_routes as agent_routes
from app.main import app
from app.models.document import IngestedDocument
from app.services.agent_orchestrator import AgentOrchestratorService
from app.services.document_ingestion import DocumentIngestionService
from app.services.embeddings import DEFAULT_EMBEDDING_MODEL, SentenceTransformerEmbeddingService
from app.services.rag_pipeline import RAGPipelineService

client = TestClient(app)
SAMPLE_DIR = Path(__file__).resolve().parents[1] / "sample_data"


@pytest.fixture(scope="module")
def shared_embedding_service() -> SentenceTransformerEmbeddingService:
    return SentenceTransformerEmbeddingService(DEFAULT_EMBEDDING_MODEL)


SAMPLE_TEXT = """
Project Title: Enterprise Cloud Analytics Platform (ECAP)
Start Date: 2026-08-01
End Date: 2026-12-20

Objectives:
- Deliver unified telemetry ingestion across AWS and GCP.
- Provide executive SLA dashboards under 5 minutes latency.

Deliverables:
- Identity Provider Setup (Owner: Priya Sharma, Deadline: 2026-09-30, Status: completed)
- Telemetry Ingestion Pipeline (Owner: Arjun Mehta, Deadline: 2026-10-30, Status: pending)

Milestones:
- Milestone 1: Foundation Setup - Target Date: 2026-09-15 (Owner: Priya Sharma, Status: completed)
- Milestone 2: Telemetry Cutover - Target Date: 2026-10-15 (Owner: Arjun Mehta, Status: pending)

Schedule and Risks:
- Milestone 2 is delayed due to firewall provisioning waiting on InfoSec sign-off.
- Cloud spend exceeded budget by 22%.

Current Blockers:
- Telemetry Cutover blocked by InfoSec firewall approval (Owner: David Chen).

Action Items:
- David Chen to expedite InfoSec firewall ticket by 2026-09-25 (Priority: Critical)
- Review audit log retention policy (Priority: Low)
"""


def test_generate_documentation_from_supplied_text() -> None:
    response = client.post(
        "/api/agents/generate-documentation",
        json={
            "text": SAMPLE_TEXT,
            "filename": "ecap_charter.txt",
        },
    )
    assert response.status_code == 200
    data = response.json()

    assert data["project_title"] == "Enterprise Cloud Analytics Platform (ECAP)"
    assert data["requested_document_types"] == [
        "scope",
        "risk_register",
        "action_items",
        "status_report",
        "user_stories",
        "completed_work",
    ]
    assert "ecap_charter.txt" in data["sources_analyzed"]

    assert data["scope_document"] is not None
    assert data["risk_register"] is not None
    assert data["action_item_report"] is not None
    assert data["status_report"] is not None
    assert data["user_stories"] is not None
    assert data["completed_work_report"] is not None

    assert "# Project Scope Document" in data["scope_document"]["markdown"]
    assert "# Risk Register" in data["risk_register"]["markdown"]
    assert "# Action Item Report" in data["action_item_report"]["markdown"]
    assert "# Project Status Report" in data["status_report"]["markdown"]
    assert "# User Stories" in data["user_stories"]["markdown"]
    assert "# Completed Work Report" in data["completed_work_report"]["markdown"]


def test_generate_documentation_from_existing_report_without_rerunning_agents(monkeypatch) -> None:
    report_resp = client.post(
        "/api/agents/analyze-project",
        json={"text": SAMPLE_TEXT, "filename": "ecap_charter.txt"},
    )
    assert report_resp.status_code == 200
    existing_report = report_resp.json()

    spy_analyze_project = MagicMock(side_effect=AssertionError("analyze_project must not be rerun"))
    spy_scope = MagicMock(side_effect=AssertionError("analyze_scope must not be rerun"))
    spy_risk = MagicMock(side_effect=AssertionError("detect_risks must not be rerun"))
    spy_blocker = MagicMock(side_effect=AssertionError("identify_blockers must not be rerun"))

    monkeypatch.setattr(agent_routes.orchestrator, "analyze_project", spy_analyze_project)
    monkeypatch.setattr(agent_routes.orchestrator, "analyze_scope", spy_scope)
    monkeypatch.setattr(agent_routes.orchestrator, "detect_risks", spy_risk)
    monkeypatch.setattr(agent_routes.orchestrator, "identify_blockers", spy_blocker)

    doc_resp = client.post(
        "/api/agents/generate-documentation",
        json={"report": existing_report},
    )
    assert doc_resp.status_code == 200
    bundle = doc_resp.json()

    assert spy_analyze_project.call_count == 0
    assert spy_scope.call_count == 0
    assert spy_risk.call_count == 0
    assert spy_blocker.call_count == 0

    # Health score and health_breakdown preserved identically
    status_rep = bundle["status_report"]
    assert status_rep["overall_health_score"] == existing_report["overall_health_score"]
    assert status_rep["project_health"] == existing_report["project_health"]
    assert status_rep["health_breakdown"] == existing_report["health_breakdown"]


def test_generate_only_selected_document_types() -> None:
    # Single selected type: risk_register
    single_resp = client.post(
        "/api/agents/generate-documentation",
        json={
            "text": SAMPLE_TEXT,
            "filename": "ecap_charter.txt",
            "document_types": ["risk_register"],
        },
    )
    assert single_resp.status_code == 200
    single_data = single_resp.json()
    assert single_data["requested_document_types"] == ["risk_register"]
    assert single_data["risk_register"] is not None
    assert len(single_data["risk_register"]["entries"]) >= 1
    assert single_data["scope_document"] is None
    assert single_data["action_item_report"] is None
    assert single_data["status_report"] is None

    # Status report selected alone still computes internal risks and completed work properly
    status_only_resp = client.post(
        "/api/agents/generate-documentation",
        json={
            "text": SAMPLE_TEXT,
            "filename": "ecap_charter.txt",
            "document_types": ["status_report"],
        },
    )
    assert status_only_resp.status_code == 200
    status_only_data = status_only_resp.json()
    assert status_only_data["requested_document_types"] == ["status_report"]
    assert status_only_data["status_report"] is not None
    assert len(status_only_data["status_report"]["top_risks"]) >= 1
    assert len(status_only_data["status_report"]["completed_work"]) >= 1
    assert status_only_data["scope_document"] is None
    assert status_only_data["risk_register"] is None
    assert status_only_data["action_item_report"] is None


def test_invalid_and_contradictory_requests_return_422() -> None:
    invalid_payloads = [
        {},
        {"text": "   "},
        {"document_id": "  "},
        {"document_ids": ["", "   "]},
        {"query": "analyze project without document source"},
        {"text": SAMPLE_TEXT, "document_types": []},
        {"text": SAMPLE_TEXT, "document_types": ["unknown_doc"]},
        {
            "document_id": "doc-a",
            "document_ids": ["doc-b"],
        },
    ]
    for payload in invalid_payloads:
        res = client.post("/api/agents/generate-documentation", json=payload)
        assert res.status_code == 422, f"Expected 422 for payload={payload}, got {res.status_code}: {res.text}"

    # Passing report together with raw text is contradictory
    rep = client.post("/api/agents/analyze-project", json={"text": SAMPLE_TEXT}).json()
    both_resp = client.post(
        "/api/agents/generate-documentation",
        json={"report": rep, "text": SAMPLE_TEXT},
    )
    assert both_resp.status_code == 422


def test_indexed_single_and_multi_document_rag_and_csv_completed_work(
    shared_embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    ingestion = DocumentIngestionService()
    rag = RAGPipelineService(
        chunk_size=1200,
        chunk_overlap=100,
        storage_path=tmp_path / "doc-api-chroma",
    )
    rag.embedding_service = shared_embedding_service

    charter_doc = ingestion.ingest("project_proposal.txt", (SAMPLE_DIR / "project_proposal.txt").read_bytes())
    csv_doc = ingestion.ingest("task_list.csv", (SAMPLE_DIR / "task_list.csv").read_bytes())
    noise_doc = IngestedDocument(
        document_id="noise-id",
        filename="office_menu.txt",
        file_type="txt",
        file_size_bytes=80,
        text="Monthly cafeteria lunch menu: tacos, pasta, soup, and salad bar.",
        uploaded_at=datetime.now(timezone.utc),
    )

    idx_charter, _ = rag.index_document(charter_doc)
    idx_csv, _ = rag.index_document(csv_doc)
    idx_noise, _ = rag.index_document(noise_doc)

    isolated_orch = AgentOrchestratorService(rag_service=rag)
    monkeypatch.setattr(agent_routes, "orchestrator", isolated_orch)

    # 1. Single document_id generation
    single_doc_resp = client.post(
        "/api/agents/generate-documentation",
        json={
            "document_id": idx_charter.document_id,
            "top_k": 10,
            "document_types": ["user_stories", "risk_register", "action_items"],
        },
    )
    assert single_doc_resp.status_code == 200
    single_doc_data = single_doc_resp.json()
    assert single_doc_data["requested_document_types"] == [
        "user_stories",
        "risk_register",
        "action_items",
    ]
    assert single_doc_data["sources_analyzed"] == ["project_proposal.txt"]
    assert idx_noise.filename not in single_doc_data["sources_analyzed"]
    assert "Enterprise Cloud Analytics Platform" in single_doc_data["project_title"]
    assert single_doc_data["user_stories"] is not None
    assert single_doc_data["risk_register"] is not None
    assert single_doc_data["action_item_report"] is not None
    assert single_doc_data["scope_document"] is None
    assert single_doc_data["status_report"] is None
    assert single_doc_data["completed_work_report"] is None

    # 2. Multiple document_ids generation (charter + CSV tasks, excluding noise doc)
    multi_doc_resp = client.post(
        "/api/agents/generate-documentation",
        json={
            "document_ids": [idx_charter.document_id, idx_csv.document_id],
            "top_k": 15,
        },
    )
    assert multi_doc_resp.status_code == 200
    multi_doc_data = multi_doc_resp.json()
    assert set(multi_doc_data["sources_analyzed"]) == {"project_proposal.txt", "task_list.csv"}
    assert "office_menu.txt" not in multi_doc_data["sources_analyzed"]

    # Completed CSV task TSK-101 extracted with genuine task_list.csv evidence provenance
    completed_work = multi_doc_data["status_report"]["completed_work"]
    tsk_101 = next((item for item in completed_work if item["item_id"] == "TSK-101"), None)
    assert tsk_101 is not None
    assert tsk_101["title"] == "Deploy Kafka Ingestion Brokers"
    assert tsk_101["owner"] == "Priya Nair"
    assert tsk_101["completed_or_target_date"] == "2026-08-10"
    assert any(ev["filename"] == "task_list.csv" for ev in tsk_101["evidence"])
    assert not any(item["item_id"] == "TSK-102" for item in completed_work)


def test_completed_csv_work_from_raw_text_api() -> None:
    csv_text = (
        "Project Title: CSV Telemetry Ops\n"
        "Task ID,Task Name,Owner,Status,Completion Date\n"
        "TSK-201,Configure VPC Flow Logs,Priya Sharma,Completed,2026-09-12\n"
        "TSK-202,Build Cost Alerting,Arjun Mehta,Pending,2026-10-01\n"
    )
    res = client.post(
        "/api/agents/generate-documentation",
        json={"text": csv_text, "filename": "ops_tasks.csv"},
    )
    assert res.status_code == 200
    completed = res.json()["status_report"]["completed_work"]
    assert any(
        c["item_id"] == "TSK-201"
        and c["title"] == "Configure VPC Flow Logs"
        and c["owner"] == "Priya Sharma"
        and c["completed_or_target_date"] == "2026-09-12"
        and any(ev["filename"] == "ops_tasks.csv" for ev in c["evidence"])
        for c in completed
    )
    assert not any(c["item_id"] == "TSK-202" for c in completed)


def test_partial_agent_failure_handled_and_internal_errors_sanitized(monkeypatch) -> None:
    isolated_orch = AgentOrchestratorService(rag_service=None)
    monkeypatch.setattr(isolated_orch, "analyze_scope", MagicMock(side_effect=RuntimeError("Scope parser error")))
    monkeypatch.setattr(agent_routes, "orchestrator", isolated_orch)

    # Partial agent failure isolates gracefully inside report + documentation response
    res = client.post(
        "/api/agents/generate-documentation",
        json={"text": SAMPLE_TEXT, "filename": "partial.txt"},
    )
    assert res.status_code == 200
    body = res.json()
    assert any("ScopeAgent failed" in pf for pf in body["partial_failures"])
    assert body["scope_document"] is not None
    assert body["status_report"] is not None

    # Unexpected internal crash returns generic 500 without leaking raw internal stack/message
    monkeypatch.setattr(
        isolated_orch,
        "generate_documentation",
        MagicMock(side_effect=RuntimeError("SECRET_DB_DSN_INTERNAL_TRACE")),
    )
    err_res = client.post(
        "/api/agents/generate-documentation",
        json={"text": SAMPLE_TEXT},
    )
    assert err_res.status_code == 500
    assert "SECRET_DB_DSN_INTERNAL_TRACE" not in err_res.text
    assert err_res.json()["detail"] == "Documentation generation failed due to an internal processing error."


def test_existing_agent_endpoints_remain_compatible() -> None:
    assert client.get("/api/agents/status").status_code == 200
    assert client.post("/api/agents/analyze-scope", json={"text": SAMPLE_TEXT}).status_code == 200
    assert client.post("/api/agents/detect-risks", json={"text": SAMPLE_TEXT}).status_code == 200
    assert client.post("/api/agents/identify-blockers", json={"text": SAMPLE_TEXT}).status_code == 200
    assert client.post("/api/agents/analyze-project", json={"text": SAMPLE_TEXT}).status_code == 200


def test_partial_matching_document_ids_and_missing_document_id_api(
    monkeypatch,
    tmp_path,
    shared_embedding_service: SentenceTransformerEmbeddingService,
) -> None:
    rag = RAGPipelineService(
        chunk_size=600,
        chunk_overlap=50,
        storage_path=tmp_path / "api-partial-doc-ids",
    )
    rag.embedding_service = shared_embedding_service
    ingestion = DocumentIngestionService()

    idx_charter, _ = rag.index_document(
        ingestion.ingest("project_proposal.txt", (SAMPLE_DIR / "project_proposal.txt").read_bytes())
    )
    idx_empty_topic, _ = rag.index_document(
        IngestedDocument(
            document_id="doc-nonmatch-appendix",
            filename="facilities_appendix.txt",
            file_type="txt",
            file_size_bytes=64,
            text="Cafeteria seating layout and printer toner storage location.",
            uploaded_at=datetime.now(timezone.utc),
        )
    )
    idx_unselected, _ = rag.index_document(
        IngestedDocument(
            document_id="doc-unselected-noise",
            filename="unselected_payroll.txt",
            file_type="txt",
            file_size_bytes=80,
            text="Milestone 99 delayed due to payroll migration freeze.",
            uploaded_at=datetime.now(timezone.utc),
        )
    )

    isolated_orch = AgentOrchestratorService(rag_service=rag)
    monkeypatch.setattr(agent_routes, "orchestrator", isolated_orch)

    # Multi-doc subset where one doc matches query cleanly and the second doc has zero matching topic,
    # while unselected document contains competing delay terms that must remain excluded.
    res = client.post(
        "/api/agents/generate-documentation",
        json={
            "query": "Analyze ECAP objectives, milestones, deliverables, and delays",
            "document_ids": [idx_charter.document_id, idx_empty_topic.document_id],
            "top_k": 5,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert idx_unselected.filename not in body["sources_analyzed"]
    assert "project_proposal.txt" in body["sources_analyzed"]

    # Missing/nonexistent document_id must degrade safely without fabricating sources or stack traces
    missing_res = client.post(
        "/api/agents/generate-documentation",
        json={"document_id": "non-existent-doc-id-999", "top_k": 5},
    )
    assert missing_res.status_code == 200
    assert "Traceback" not in missing_res.text
    missing_body = missing_res.json()
    assert missing_body["sources_analyzed"] == []
    assert idx_charter.filename not in missing_body["sources_analyzed"]
    assert idx_unselected.filename not in missing_body["sources_analyzed"]
    assert len(missing_body["missing_information"]) >= 1

    # Explicit document type selection for new User Stories & Completed Work endpoints
    us_res = client.post(
        "/api/agents/generate-documentation",
        json={"text": SAMPLE_TEXT, "filename": "ecap_charter.txt", "document_types": ["user_stories", "completed_work"]},
    )
    assert us_res.status_code == 200
    us_body = us_res.json()
    assert us_body["requested_document_types"] == ["user_stories", "completed_work"]
    assert us_body["scope_document"] is None
    assert us_body["user_stories"] is not None
    assert us_body["user_stories"]["total_stories"] >= 2
    assert us_body["completed_work_report"] is not None
    assert us_body["completed_work_report"]["total_completed"] >= 1
