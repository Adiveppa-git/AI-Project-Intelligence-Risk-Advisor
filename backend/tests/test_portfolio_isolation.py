"""Phase 2 regression tests: project-scoped orchestration, Q&A, report store, and portfolio aggregation."""

from datetime import datetime, timezone
from pathlib import Path
import uuid

from fastapi.testclient import TestClient
import pytest

from app.api import agent_routes, rag_routes, routes as doc_routes
from app.main import app
from app.models.document import IngestedDocument
from app.services.agent_orchestrator import AgentOrchestratorService
from app.services.analysis_report_store import AnalysisReportStore
from app.services.embeddings import (
    DEFAULT_EMBEDDING_MODEL,
    SentenceTransformerEmbeddingService,
)
from app.services.project_registry import ECAP_PROJECT_ID
from app.services.rag_pipeline import RAGPipelineService


@pytest.fixture(scope="module")
def shared_embedding_service() -> SentenceTransformerEmbeddingService:
    return SentenceTransformerEmbeddingService(DEFAULT_EMBEDDING_MODEL)


def _make_doc(filename: str, text: str, project_id: str) -> IngestedDocument:
    return IngestedDocument(
        document_id=str(uuid.uuid4()),
        filename=filename,
        file_type=Path(filename).suffix.lstrip(".") or "txt",
        file_size_bytes=len(text.encode("utf-8")),
        text=text,
        uploaded_at=datetime.now(timezone.utc),
        project_id=project_id,
    )


def _setup_multi_project_env(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    rag = RAGPipelineService(
        chunk_size=1000,
        chunk_overlap=150,
        storage_path=tmp_path / "portfolio-chroma",
    )
    rag.embedding_service = embedding_service
    store = AnalysisReportStore(tmp_path / "latest_analysis_report.json")
    orch = AgentOrchestratorService(rag_service=rag, report_store=store)

    monkeypatch.setattr(doc_routes, "rag_service", rag)
    monkeypatch.setattr(rag_routes, "rag_service", rag)
    monkeypatch.setattr(agent_routes, "report_store", store)
    monkeypatch.setattr(agent_routes, "orchestrator", orch)

    # Project 1: ECAP (with baseline sample text)
    rag.index_document(
        _make_doc(
            "project_charter.pdf",
            (
                "Project Title: Enterprise Cloud Analytics Platform (ECAP)\n"
                "Objectives:\n- Build real-time telemetry pipeline.\n"
                "Deliverables:\n- Deliverable 1: Cloud Telemetry Pipeline (Owner: Priya Nair, Deadline: 2026-08-15)\n"
                "Milestones:\n- Milestone 1: Architectural Foundation (Target Date: 2026-08-30, Owner: Priya Nair)\n"
                "Current Blockers:\n- Blocker 1: SecOps OAuth token exchange approval pending (Owner: Arjun Reddy)\n"
            ),
            ECAP_PROJECT_ID,
        )
    )

    # Project 2: Banking & FinTech (using identical filename 01_project_charter.pdf + 15_risk_register.csv)
    rag.index_document(
        _make_doc(
            "01_project_charter.pdf",
            (
                "- Project ID: PRJ-BF-2026-01\n"
                "- Project Title: Enterprise Digital Banking Modernization Platform\n"
                "Objectives:\n- Modernize core DB2 ledger into real-time PostgreSQL HA cluster.\n"
                "Deliverables:\n- DEL-01: Real-Time Event-Driven Ledger Core (Owner: Rajesh Nair, Deadline: 2027-02-15)\n"
                "Milestones:\n- MS-01: Core Ledger Foundation (Target Date: 2027-02-20, Owner: Rajesh Nair)\n"
                "Current Blockers:\n- Blocker 1: DB2 COMP-3 EBCDIC sign nibble mismatch blocking shadow migration (Owner: Vikram Joshi)\n"
            ),
            "prj-bf-2026-01",
        )
    )
    rag.index_document(
        _make_doc(
            "15_risk_register.csv",
            "Row 1: Risk ID: RSK-001; Risk Statement: DB2 COMP-3 dormant account encoding mismatch stalls MS-01; Category: Bottleneck; Probability: 5; Impact: 5; Owner: Vikram Joshi; Mitigation: Implement EBCDIC unpack converter",
            "prj-bf-2026-01",
        )
    )

    # Project 3: Healthcare (also uses 01_project_charter.pdf + 15_risk_register.csv)
    rag.index_document(
        _make_doc(
            "01_project_charter.pdf",
            (
                "- Project ID: PRJ-HC-2026-02\n"
                "- Project Title: Hospital Management and Patient Data Integration Platform\n"
                "Objectives:\n- Deploy FHIR R4 clinical hub across regional clinics.\n"
                "Deliverables:\n- DEL-01: FHIR R4 Clinical Hub (Owner: Dr. Arvind Narayan, Deadline: 2027-03-10)\n"
                "Milestones:\n- MS-01: Clinical Hub Staging (Target Date: 2027-03-15, Owner: Dr. Arvind Narayan)\n"
            ),
            "prj-hc-2026-02",
        )
    )
    rag.index_document(
        _make_doc(
            "15_risk_register.csv",
            "Row 1: Risk ID: RSK-001; Risk Statement: Pathology Vendor B HL7 OBX encoding mismatch delays lab integration; Category: Dependency; Probability: 4; Impact: 4; Owner: Meera Iyer; Mitigation: Add HL7 normalization adapter",
            "prj-hc-2026-02",
        )
    )

    return rag, store, orch


def test_project_report_store_isolation_and_unanalyzed_portfolio_honesty(
    shared_embedding_service: SentenceTransformerEmbeddingService,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _setup_multi_project_env(shared_embedding_service, tmp_path, monkeypatch)
    client = TestClient(app)

    # 1. Analyze ECAP first and verify latest_analysis_report.json stores ECAP
    ecap_res = client.post("/api/agents/analyze-project", json={"project_id": ECAP_PROJECT_ID})
    assert ecap_res.status_code == 200
    ecap_report = ecap_res.json()
    assert ecap_report["project_id"] == ECAP_PROJECT_ID
    assert "Enterprise Cloud Analytics Platform" in ecap_report["project_title"]
    assert "DB2 COMP-3" not in str(ecap_report)
    assert "HL7 OBX" not in str(ecap_report)

    # 2. Analyze Banking and verify it does NOT overwrite ECAP's default latest report
    bank_res = client.post("/api/agents/analyze-project", json={"project_id": "prj-bf-2026-01"})
    assert bank_res.status_code == 200
    bank_report = bank_res.json()
    assert bank_report["project_id"] == "prj-bf-2026-01"
    assert "Enterprise Digital Banking Modernization Platform" in bank_report["project_title"]
    assert "Cloud Telemetry Pipeline" not in str(bank_report)
    assert "HL7 OBX" not in str(bank_report)

    ecap_restored = client.get(f"/api/agents/latest-report?project_id={ECAP_PROJECT_ID}").json()
    bank_restored = client.get("/api/agents/latest-report?project_id=prj-bf-2026-01").json()
    default_restored = client.get("/api/agents/latest-report").json()
    assert ecap_restored["report_id"] == ecap_report["report_id"]
    assert bank_restored["report_id"] == bank_report["report_id"]
    assert default_restored["report_id"] == ecap_report["report_id"]
    # Healthcare was not analyzed yet -> must return None (never fabricate)
    assert client.get("/api/agents/latest-report?project_id=prj-hc-2026-02").json() is None

    # 3. Portfolio summary shows analyzed vs Not Analyzed accurately without fabricating scores
    summary = client.get("/api/agents/portfolio-summary").json()
    assert summary["total_projects"] == 6
    assert summary["analyzed_projects_count"] == 2
    assert summary["unanalyzed_projects_count"] == 4
    by_id = {p["project_id"]: p for p in summary["projects"]}
    assert by_id[ECAP_PROJECT_ID]["analyzed"] is True
    assert by_id["prj-bf-2026-01"]["analyzed"] is True
    assert by_id["prj-hc-2026-02"]["analyzed"] is False
    assert by_id["prj-hc-2026-02"]["overall_health_score"] is None
    assert by_id["prj-hc-2026-02"]["project_health"] == "Not Analyzed"
    assert by_id["prj-hc-2026-02"]["document_count"] == 2
    assert by_id["prj-ec-2026-03"]["document_count"] == 0
    assert by_id["prj-ec-2026-03"]["overall_health_score"] is None

    # 4. Run analyze-portfolio across indexed projects -> Healthcare gets real metrics, Retail stays Not Analyzed
    analyzed_summary = client.post("/api/agents/analyze-portfolio", json={}).json()
    assert analyzed_summary["analyzed_projects_count"] == 3
    by_id_after = {p["project_id"]: p for p in analyzed_summary["projects"]}
    assert by_id_after["prj-hc-2026-02"]["analyzed"] is True
    assert by_id_after["prj-hc-2026-02"]["overall_health_score"] is not None
    assert by_id_after["prj-ec-2026-03"]["analyzed"] is False
    assert by_id_after["prj-ec-2026-03"]["project_health"] == "Not Analyzed"


def test_project_scoped_chat_and_portfolio_comparison_isolation(
    shared_embedding_service: SentenceTransformerEmbeddingService,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _setup_multi_project_env(shared_embedding_service, tmp_path, monkeypatch)
    client = TestClient(app)

    client.post("/api/agents/analyze-portfolio", json={})

    # 1. Scoped Banking Q&A never leaks Healthcare or ECAP evidence
    bank_chat = client.post(
        "/api/agents/chat",
        json={"question": "What are the biggest risks right now?", "project_id": "prj-bf-2026-01"},
    )
    assert bank_chat.status_code == 200
    bc = bank_chat.json()
    assert bc["has_sufficient_evidence"] is True
    assert bc["project_id"] == "prj-bf-2026-01"
    assert "DB2 COMP-3" in bc["answer"]
    assert "HL7 OBX" not in bc["answer"]
    assert "SecOps" not in bc["answer"]
    assert all(c["filename"] in {"01_project_charter.pdf", "15_risk_register.csv"} for c in bc["citations"])

    # 2. Scoped Healthcare Q&A never leaks Banking evidence
    hc_chat = client.post(
        "/api/agents/chat",
        json={"question": "What are the biggest risks right now?", "project_id": "prj-hc-2026-02"},
    )
    assert hc_chat.status_code == 200
    hc = hc_chat.json()
    assert hc["has_sufficient_evidence"] is True
    assert hc["project_id"] == "prj-hc-2026-02"
    assert "HL7 OBX" in hc["answer"] or "Pathology Vendor B" in hc["answer"]
    assert "DB2 COMP-3" not in hc["answer"]

    # 3. Unindexed project Q&A returns honest insufficient evidence without leaking other projects
    empty_chat = client.post(
        "/api/agents/chat",
        json={"question": "What are the risks?", "project_id": "prj-ec-2026-03"},
    )
    assert empty_chat.status_code == 200
    assert empty_chat.json()["has_sufficient_evidence"] is False
    assert empty_chat.json()["citations"] == []

    # 4. Explicit portfolio comparison mode returns real cross-project summary
    port_chat = client.post(
        "/api/agents/chat",
        json={"question": "Compare project health across the portfolio", "scope_mode": "portfolio"},
    )
    assert port_chat.status_code == 200
    pc = port_chat.json()
    assert pc["has_sufficient_evidence"] is True
    assert "Enterprise Portfolio Summary" in pc["answer"]
    assert "Enterprise Digital Banking Modernization Platform" in pc["answer"]
    assert "Hospital Management and Patient Data Integration Platform" in pc["answer"]
    assert "Not Analyzed" in pc["answer"]

    # 5. Scoped documentation generation stays isolated per project
    doc_res = client.post(
        "/api/agents/generate-documentation",
        json={"project_id": "prj-bf-2026-01", "document_types": ["risk_register", "scope"]},
    )
    assert doc_res.status_code == 200
    dj = doc_res.json()
    assert "Enterprise Digital Banking Modernization Platform" in dj["project_title"]
    assert "HL7 OBX" not in str(dj)
    assert "Cloud Telemetry Pipeline" not in str(dj)
