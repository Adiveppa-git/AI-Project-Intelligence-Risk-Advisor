"""Tests for Milestone 3 Conversational Project Intelligence Assistant (POST /api/agents/chat)."""

from datetime import datetime, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import app.api.agent_routes as agent_routes
from app.main import app
from app.models.document import IngestedDocument
from app.services.agent_orchestrator import AgentOrchestratorService
from app.services.document_ingestion import DocumentIngestionService
from app.services.embeddings import DEFAULT_EMBEDDING_MODEL, SentenceTransformerEmbeddingService
from app.services.rag_pipeline import RAGPipelineService
from app.services.vector_store import VectorStoreError

client = TestClient(app)
SAMPLE_DIR = Path(__file__).resolve().parents[1] / "sample_data"


@pytest.fixture(scope="module")
def shared_embedding_service() -> SentenceTransformerEmbeddingService:
    return SentenceTransformerEmbeddingService(DEFAULT_EMBEDDING_MODEL)


def _setup_ecap_rag(shared_embedding_service, tmp_path):
    ingestion = DocumentIngestionService()
    rag = RAGPipelineService(
        chunk_size=1000,
        chunk_overlap=150,
        storage_path=tmp_path / "chat-chroma",
    )
    rag.embedding_service = shared_embedding_service

    charter = ingestion.ingest("project_charter.pdf", (SAMPLE_DIR / "project_charter.pdf").read_bytes())
    notes = ingestion.ingest("meeting_notes.txt", (SAMPLE_DIR / "meeting_notes.txt").read_bytes())
    progress = ingestion.ingest("progress_report.docx", (SAMPLE_DIR / "progress_report.docx").read_bytes())
    tasks = ingestion.ingest("task_list.csv", (SAMPLE_DIR / "task_list.csv").read_bytes())
    unrelated = IngestedDocument(
        document_id="doc-unrelated-menu",
        filename="cafeteria_menu.txt",
        file_type="txt",
        file_size_bytes=90,
        text="Weekly Cafeteria Lunch Menu: Tuesday tacos, Wednesday pasta primavera.",
        uploaded_at=datetime.now(timezone.utc),
    )

    idx_charter, _ = rag.index_document(charter)
    idx_notes, _ = rag.index_document(notes)
    idx_progress, _ = rag.index_document(progress)
    idx_tasks, _ = rag.index_document(tasks)
    idx_unrelated, _ = rag.index_document(unrelated)
    return rag, idx_charter, idx_notes, idx_progress, idx_tasks, idx_unrelated


def test_conversational_assistant_answers_status_risks_blockers_milestones_and_followups(
    shared_embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    rag, idx_charter, idx_notes, idx_progress, idx_tasks, idx_unrelated = _setup_ecap_rag(
        shared_embedding_service, tmp_path
    )
    orch = AgentOrchestratorService(rag_service=rag)
    monkeypatch.setattr(agent_routes, "orchestrator", orch)

    ecap_ids = [idx_charter.document_id, idx_notes.document_id, idx_progress.document_id, idx_tasks.document_id]

    # 1. Project Status
    r_status = client.post(
        "/api/agents/chat",
        json={"question": "What is the overall project status and health score?", "document_ids": ecap_ids},
    )
    assert r_status.status_code == 200
    s_data = r_status.json()
    assert s_data["intent"] == "status"
    assert s_data["has_sufficient_evidence"] is True
    assert "Enterprise Cloud Analytics Platform" in s_data["answer"]
    assert "/100" in s_data["answer"]
    assert "cafeteria_menu.txt" not in s_data["sources_analyzed"]
    assert len(s_data["citations"]) >= 1

    # 2. Biggest Risks
    r_risks = client.post(
        "/api/agents/chat",
        json={"question": "What are the biggest risks affecting delivery?", "document_ids": ecap_ids},
    )
    assert r_risks.status_code == 200
    rk_data = r_risks.json()
    assert rk_data["intent"] == "risks"
    assert rk_data["has_sufficient_evidence"] is True
    assert "RSK-001" in rk_data["answer"]

    # 3. Blockers + Multi-Turn Follow-up Question
    r_blk = client.post(
        "/api/agents/chat",
        json={"question": "Explain active project blockers.", "document_ids": ecap_ids},
    )
    assert r_blk.status_code == 200
    b_data = r_blk.json()
    assert b_data["intent"] == "blockers"
    assert b_data["has_sufficient_evidence"] is True
    assert "BLK-001" in b_data["answer"]

    r_followup = client.post(
        "/api/agents/chat",
        json={
            "question": "Who owns them?",
            "conversation_history": [
                {"role": "user", "content": "Explain active project blockers."},
                {"role": "assistant", "content": b_data["answer"]},
            ],
            "document_ids": ecap_ids,
        },
    )
    assert r_followup.status_code == 200
    f_data = r_followup.json()
    assert f_data["intent"] == "blockers"
    assert f_data["has_sufficient_evidence"] is True
    assert "Arjun Reddy" in f_data["answer"]
    assert "context:" in f_data["resolved_query"]

    # 4. Milestones & Deadlines
    r_ms = client.post(
        "/api/agents/chat",
        json={"question": "List project milestones and deadlines.", "document_ids": ecap_ids},
    )
    assert r_ms.status_code == 200
    ms_data = r_ms.json()
    assert ms_data["intent"] == "milestones"
    assert "Milestone" in ms_data["answer"]
    assert "2026-10-15" in ms_data["answer"]

    # Exact frontend "All Indexed Documents" scope is normalized to explicit IDs
    r_all_ms = client.post(
        "/api/agents/chat",
        json={"question": "List all milestones and target deadlines.", "top_k": 8},
    )
    assert r_all_ms.status_code == 200
    all_ms_data = r_all_ms.json()
    assert all_ms_data["intent"] == "milestones"
    assert all_ms_data["has_sufficient_evidence"] is True
    assert "2026-08-30" in all_ms_data["answer"]
    assert "2026-10-15" in all_ms_data["answer"]
    assert "2026-12-10" in all_ms_data["answer"]
    assert len(all_ms_data["citations"]) >= 1

    # 5. Single document filter respects isolated scope
    r_single = client.post(
        "/api/agents/chat",
        json={"question": "What action items exist?", "document_id": idx_notes.document_id},
    )
    assert r_single.status_code == 200
    sg_data = r_single.json()
    assert sg_data["intent"] == "action_items"
    assert sg_data["sources_analyzed"] == ["meeting_notes.txt"]
    assert sg_data["has_sufficient_evidence"] is True

    # 6. Targeted risk question prioritizes matching budget risk first
    r_budget = client.post(
        "/api/agents/chat",
        json={"question": "What is causing the cloud budget overrun risk?", "document_ids": ecap_ids},
    )
    assert r_budget.status_code == 200
    bg_lines = [line for line in r_budget.json()["answer"].splitlines() if line.startswith("- **RSK-")]
    assert bg_lines and ("budget" in bg_lines[0].lower() or "22%" in bg_lines[0].lower())


def test_conversational_assistant_handles_insufficient_evidence_empty_queries_and_errors(
    shared_embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    empty_rag = RAGPipelineService(
        chunk_size=1000,
        chunk_overlap=150,
        storage_path=tmp_path / "empty-chat-chroma",
    )
    empty_rag.embedding_service = shared_embedding_service
    orch = AgentOrchestratorService(rag_service=empty_rag)
    monkeypatch.setattr(agent_routes, "orchestrator", orch)

    # Empty knowledge base returns insufficient_evidence gracefully
    r_empty_kb = client.post("/api/agents/chat", json={"question": "What is the project status?"})
    assert r_empty_kb.status_code == 200
    assert r_empty_kb.json()["has_sufficient_evidence"] is False
    assert r_empty_kb.json()["confidence"] == "insufficient_evidence"

    # Empty question fails cleanly with 422
    r_blank = client.post("/api/agents/chat", json={"question": "   "})
    assert r_blank.status_code == 422

    # Unrelated question against indexed document refuses hallucination with empty citations
    ingestion = DocumentIngestionService()
    doc = ingestion.ingest("project_proposal.txt", (SAMPLE_DIR / "project_proposal.txt").read_bytes())
    idx_doc, _ = empty_rag.index_document(doc)

    r_ungrounded = client.post(
        "/api/agents/chat",
        json={
            "question": "What is the secret aerospace launch rocket propellant formula?",
            "document_id": idx_doc.document_id,
        },
    )
    assert r_ungrounded.status_code == 200
    ug = r_ungrounded.json()
    assert ug["has_sufficient_evidence"] is False
    assert ug["confidence"] == "insufficient_evidence"
    assert ug["citations"] == []
    assert "do not contain sufficient evidence" in ug["answer"]

    # Simulated vector store outage maps to HTTP 503 cleanly without stack trace
    monkeypatch.setattr(
        empty_rag.vector_store,
        "count",
        lambda: (_ for _ in ()).throw(VectorStoreError("Chroma connection failed")),
    )
    r_503 = client.post("/api/agents/chat", json={"question": "What is the project status?"})
    assert r_503.status_code == 503
    assert "Traceback" not in r_503.text


def test_conversational_assistant_prevents_cross_project_mixing_and_lists_unresolved_issues(
    shared_embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    rag, idx_charter, idx_notes, idx_progress, idx_tasks, _ = _setup_ecap_rag(
        shared_embedding_service, tmp_path
    )
    campus_doc = IngestedDocument(
        document_id="doc-smart-campus",
        filename="sample_project_report.txt",
        file_type="txt",
        file_size_bytes=512,
        text=(
            "ENTERPRISE PROJECT STATUS REPORT\n\n"
            "Project Name: Smart Campus Management System\n"
            "Project ID: SCM-2026-001\n"
            "Project Manager: Rahul Sharma\n\n"
            "5. PROJECT RISKS\n"
            "Risk 1: Backend integration is delayed due to API compatibility issues.\n"
            "Risk Level: High\n"
            "Impact: Project delivery may be delayed by 2 weeks.\n"
        ),
        uploaded_at=datetime.now(timezone.utc),
    )
    idx_campus, _ = rag.index_document(campus_doc)
    orch = AgentOrchestratorService(rag_service=rag)
    monkeypatch.setattr(agent_routes, "orchestrator", orch)

    # 1. Generic status across mixed workspace must NOT silently blend Smart Campus + ECAP
    r_mixed = client.post(
        "/api/agents/chat",
        json={"question": "What is the overall project status and health score?"},
    )
    assert r_mixed.status_code == 200
    mixed = r_mixed.json()
    assert mixed["has_sufficient_evidence"] is False
    assert len(mixed["detected_projects"]) == 2
    assert "Enterprise Cloud Analytics Platform" in mixed["answer"]
    assert "Smart Campus Management System" in mixed["answer"]
    assert "Overall Health:" not in mixed["answer"]

    # 2. Naming ECAP isolates cleanly to ECAP docs only, including citations & follow-ups
    r_ecap_named = client.post(
        "/api/agents/chat",
        json={"question": "What is the overall status of Enterprise Cloud Analytics Platform (ECAP)?"},
    )
    assert r_ecap_named.status_code == 200
    ecap_named = r_ecap_named.json()
    assert ecap_named["has_sufficient_evidence"] is True
    assert "Enterprise Cloud Analytics Platform" in ecap_named["project_title"]
    assert "sample_project_report.txt" not in ecap_named["sources_analyzed"]
    assert "cafeteria_menu.txt" not in ecap_named["sources_analyzed"]
    assert "meeting_notes.txt" in ecap_named["sources_analyzed"]
    assert all(c["filename"] != "sample_project_report.txt" for c in ecap_named["citations"])

    # 2b. Ambiguous blockers/decisions question with mixed corpus refuses silent combination
    r_ambig_blk = client.post(
        "/api/agents/chat",
        json={"question": "What are the blockers and pending decisions?"},
    )
    assert r_ambig_blk.status_code == 200
    ambig_blk = r_ambig_blk.json()
    assert ambig_blk["has_sufficient_evidence"] is False
    assert len(ambig_blk["detected_projects"]) == 2

    # 2c. Follow-up after naming ECAP stays isolated to ECAP in All-Indexed mode
    r_ecap_blk_followup = client.post(
        "/api/agents/chat",
        json={
            "question": "What about blockers and pending decisions?",
            "conversation_history": [
                {"role": "user", "content": "What is the overall status of Enterprise Cloud Analytics Platform (ECAP)?"},
                {"role": "assistant", "content": ecap_named["answer"]},
            ],
        },
    )
    assert r_ecap_blk_followup.status_code == 200
    ecap_blk = r_ecap_blk_followup.json()
    assert ecap_blk["has_sufficient_evidence"] is True
    assert "Enterprise Cloud Analytics Platform" in ecap_blk["project_title"]
    assert "sample_project_report.txt" not in ecap_blk["sources_analyzed"]
    assert all(c["filename"] != "sample_project_report.txt" for c in ecap_blk["citations"])
    assert "BLK-001" in ecap_blk["answer"]

    # 2d. Naming Smart Campus isolates strictly to Smart Campus document & citations
    r_sc_named = client.post(
        "/api/agents/chat",
        json={"question": "What is the overall status of Smart Campus Management System?"},
    )
    assert r_sc_named.status_code == 200
    sc_named = r_sc_named.json()
    assert sc_named["has_sufficient_evidence"] is True
    assert sc_named["project_title"] == "Smart Campus Management System"
    assert sc_named["sources_analyzed"] == ["sample_project_report.txt"]
    assert sc_named["citations"] and all(
        c["filename"] == "sample_project_report.txt" for c in sc_named["citations"]
    )

    # 3. Switching to Smart Campus drops ECAP history and falls back from empty blockers to risks
    r_switched = client.post(
        "/api/agents/chat",
        json={
            "question": "What about blockers and risks?",
            "document_id": idx_campus.document_id,
            "conversation_history": [
                {"role": "user", "content": "What is the status of Enterprise Cloud Analytics Platform (ECAP)?"},
                {"role": "assistant", "content": "Enterprise Cloud Analytics Platform (ECAP) health is 18/100."},
            ],
        },
    )
    assert r_switched.status_code == 200
    switched = r_switched.json()
    assert switched["has_sufficient_evidence"] is True
    assert "ECAP" not in switched["resolved_query"]
    assert switched["sources_analyzed"] == ["sample_project_report.txt"]
    assert "RSK-001" in switched["answer"]

    # 4. Unresolved issues & pending decisions are both itemized + Unassigned owners preserved
    ecap_ids = [idx_charter.document_id, idx_notes.document_id, idx_progress.document_id, idx_tasks.document_id]
    r_issues = client.post(
        "/api/agents/chat",
        json={"question": "What unresolved issues and pending decisions exist?", "document_ids": ecap_ids},
    )
    assert r_issues.status_code == 200
    iss_data = r_issues.json()
    assert "DEC-001" in iss_data["answer"]
    assert "ISS-001" in iss_data["answer"]
    assert "Unassigned" in iss_data["answer"]

    # 5. Blocker owner follow-up citations stay scoped to blocker evidence (no unrelated milestone noise)
    r_owner_followup = client.post(
        "/api/agents/chat",
        json={
            "question": "Who owns them?",
            "document_ids": ecap_ids,
            "conversation_history": [
                {"role": "user", "content": "What are the blockers?"},
                {"role": "assistant", "content": "BLK-001, BLK-002, BLK-003"},
            ],
        },
    )
    assert r_owner_followup.status_code == 200
    of_data = r_owner_followup.json()
    assert all("Milestone 3" not in c["snippet"] for c in of_data["citations"])


def test_conversational_assistant_health_consistency_and_banking_ecommerce_ambiguity(
    shared_embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    """Verify Q&A health scores match analyze_project and Banking+Ecommerce ambiguity triggers clarification cleanly."""
    from app.models.agent_models import MultiAgentAnalysisRequest
    refresh_root = Path(__file__).resolve().parents[1] / "sample_data" / "2026-12_Industry_Grade_Refresh"
    rag = RAGPipelineService(
        chunk_size=1000,
        chunk_overlap=150,
        storage_path=tmp_path / "bank-ecom-shared-chroma",
    )
    rag.embedding_service = shared_embedding_service
    ingestion = DocumentIngestionService()

    # Load Banking & Ecommerce documents into the SAME shared collection using distinct filenames
    bank_ids = []
    for fn in ["01_project_charter.pdf", "08_monthly_progress_report.pdf", "14_issue_and_blocker_register.txt", "16_change_request_register.txt"]:
        idx_b, _ = rag.index_document(ingestion.ingest(f"banking_{fn}", (refresh_root / "01_Banking_Finance" / fn).read_bytes()))
        bank_ids.append(idx_b.document_id)

    ecom_ids = []
    for fn in ["01_project_charter.pdf", "08_monthly_progress_report.pdf", "14_issue_and_blocker_register.txt"]:
        idx_e, _ = rag.index_document(ingestion.ingest(f"ecommerce_{fn}", (refresh_root / "03_Ecommerce_Retail" / fn).read_bytes()))
        ecom_ids.append(idx_e.document_id)

    orch = AgentOrchestratorService(rag_service=rag)
    monkeypatch.setattr(agent_routes, "orchestrator", orch)

    # 1. Health score consistency between analyze_project and Q&A status queries for Banking alone
    bank_report = orch.analyze_project(MultiAgentAnalysisRequest(document_ids=bank_ids, top_k=30))
    r_bank_status = client.post(
        "/api/agents/chat",
        json={"question": "What is the current project status?", "document_ids": bank_ids, "top_k": 6},
    )
    assert r_bank_status.status_code == 200
    bank_qa = r_bank_status.json()
    assert bank_qa["has_sufficient_evidence"] is True
    assert f"{bank_report.overall_health_score}/100 ({bank_report.project_health})" in bank_qa["answer"]
    assert all(c["filename"].startswith("banking_") for c in bank_qa["citations"])

    # 2. Ambiguous query across shared Banking + Ecommerce workspace must refuse combining projects
    r_ambig = client.post(
        "/api/agents/chat",
        json={"question": "What are the active blockers and delays?", "document_ids": bank_ids + ecom_ids},
    )
    assert r_ambig.status_code == 200
    ambig = r_ambig.json()
    assert ambig["has_sufficient_evidence"] is False
    assert len(ambig["detected_projects"]) == 2
    assert "Enterprise Digital Banking Modernization Platform" in ambig["answer"]
    assert "Omnichannel Retail Intelligence and Order Management Platform" in ambig["answer"]

    # 3. Project-scoped conflict query resolves conflicts without inventing a resolution
    r_conf = client.post(
        "/api/agents/chat",
        json={"question": "Are there conflicting statements in the project documents?", "document_ids": bank_ids},
    )
    assert r_conf.status_code == 200
    conf_data = r_conf.json()
    assert conf_data["has_sufficient_evidence"] is True
    assert "CONF-" in conf_data["answer"]
    assert all(c["filename"].startswith("banking_") for c in conf_data["citations"])


def test_conversational_assistant_three_ecap_target_questions_prioritize_severity_integrate_intelligence_and_handle_stale_store(
    shared_embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    """Verify the 3 exact ECAP target questions, persisted intelligence integration, staleness disclosure, and out-of-scope refusal."""
    from datetime import timedelta
    from app.models.agent_models import MultiAgentAnalysisRequest
    from app.services.analysis_report_store import AnalysisReportStore

    rag, idx_charter, idx_notes, idx_progress, idx_tasks, _ = _setup_ecap_rag(
        shared_embedding_service, tmp_path
    )
    ecap_ids = [idx_charter.document_id, idx_notes.document_id, idx_progress.document_id, idx_tasks.document_id]
    store = AnalysisReportStore(storage_path=tmp_path / "latest_report.json")
    orch = AgentOrchestratorService(rag_service=rag, report_store=store)
    monkeypatch.setattr(agent_routes, "orchestrator", orch)

    # Save fresh report aligned to ECAP documents
    fresh_report = orch.analyze_project(
        MultiAgentAnalysisRequest(
            query="project scope objectives deliverables milestones timeline risks blockers pending decisions action items owners status",
            document_ids=ecap_ids,
            top_k=30,
        )
    )
    fresh_report.generated_at = datetime.now(timezone.utc) + timedelta(minutes=5)
    store.save(fresh_report)

    # 1. "What are the biggest risks right now?" must prioritize Critical/High severity above Low risks
    r1 = client.post(
        "/api/agents/chat",
        json={"question": "What are the biggest risks right now?", "document_ids": ecap_ids, "top_k": 8},
    )
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["has_sufficient_evidence"] is True
    assert d1["intent"] == "risks"
    risk_lines = [ln for ln in d1["answer"].splitlines() if ln.startswith("- **RSK-")]
    assert len(risk_lines) >= 2
    assert "[Critical" in risk_lines[0] or "[High" in risk_lines[0]
    assert "[Low" not in risk_lines[0]
    assert "Direct Document Excerpts (RAG)" in d1["answer"]
    assert any(c["filename"] in {"progress_report.docx", "meeting_notes.txt"} for c in d1["citations"])

    # 2. "What is the overall project status and health score?" uses fresh persisted report + RAG excerpts
    r2 = client.post(
        "/api/agents/chat",
        json={"question": "What is the overall project status and health score?", "document_ids": ecap_ids, "top_k": 8},
    )
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["has_sufficient_evidence"] is True
    assert d2["intent"] == "status"
    assert f"{fresh_report.overall_health_score}/100 ({fresh_report.project_health})" in d2["answer"]
    assert "Persisted Project Intelligence Report" in d2["answer"]
    assert "Scope Clarity" in d2["answer"]
    assert "Timeline Risk" in d2["answer"]
    assert "Blocker Impact" in d2["answer"]

    # 3. "What blockers are delaying delivery?" includes owners, delivery impact, and sources
    r3 = client.post(
        "/api/agents/chat",
        json={"question": "What blockers are delaying delivery?", "document_ids": ecap_ids, "top_k": 8},
    )
    assert r3.status_code == 200
    d3 = r3.json()
    assert d3["has_sufficient_evidence"] is True
    assert d3["intent"] == "blockers"
    assert "BLK-001" in d3["answer"]
    assert "Arjun Reddy" in d3["answer"]
    assert "Affected delivery/work:" in d3["answer"] or "Impact/Detail:" in d3["answer"]
    assert any(c["filename"] in {"meeting_notes.txt", "task_list.csv", "progress_report.docx"} for c in d3["citations"])

    # 4. Narrowing scope to project_charter.pdf alone discloses unselected docs clearly on insufficient evidence
    r_charter = client.post(
        "/api/agents/chat",
        json={"question": "What are the biggest risks right now?", "document_ids": [idx_charter.document_id], "top_k": 8},
    )
    assert r_charter.status_code == 200
    dc = r_charter.json()
    assert dc["has_sufficient_evidence"] is False
    assert dc["sources_analyzed"] == ["project_charter.pdf"]
    assert "All Indexed Documents" in dc["answer"]

    # 5. Stale persisted report triggers live resynthesis and honest staleness disclosure
    stale_report = fresh_report.model_copy(
        update={"generated_at": datetime.now(timezone.utc) - timedelta(days=5)}
    )
    store.save(stale_report)
    r_stale = client.post(
        "/api/agents/chat",
        json={"question": "What is the overall project status and health score?", "document_ids": ecap_ids, "top_k": 8},
    )
    assert r_stale.status_code == 200
    ds = r_stale.json()
    assert ds["has_sufficient_evidence"] is True
    assert "Live Multi-Agent Analysis" in ds["answer"]
    assert "saved report skipped because knowledge base changed" in ds["answer"]

    # 6. Question absent from all ECAP documents refuses fabrication
    r_oob = client.post(
        "/api/agents/chat",
        json={"question": "What is the quarterly retail store foot-traffic target in Tokyo?", "document_ids": ecap_ids},
    )
    assert r_oob.status_code == 200
    doob = r_oob.json()
    assert doob["has_sufficient_evidence"] is False
    assert doob["confidence"] == "insufficient_evidence"
    assert doob["citations"] == []


def test_conversational_assistant_action_item_filtering_overdue_and_separate_blockers(
    shared_embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    """Verify unassigned-only, assigned-only, mixed action queries, Overdue labeling, counts, separate blockers, and citations."""
    rag, idx_charter, idx_notes, idx_progress, idx_tasks, _ = _setup_ecap_rag(
        shared_embedding_service, tmp_path
    )
    orch = AgentOrchestratorService(rag_service=rag)
    monkeypatch.setattr(agent_routes, "orchestrator", orch)
    ecap_ids = [idx_charter.document_id, idx_notes.document_id, idx_progress.document_id, idx_tasks.document_id]

    # 1. Unassigned-only query: must render ONLY the 4 unassigned actions (zero assigned actions),
    #    mark past-due Pending actions Overdue without mutating stored status, separate unassigned blockers,
    #    and exclude irrelevant documents like project_charter.pdf from supporting citations.
    r_unassigned = client.post(
        "/api/agents/chat",
        json={"question": "Which actions are currently unassigned?", "document_ids": ecap_ids, "top_k": 8},
    )
    assert r_unassigned.status_code == 200
    u_data = r_unassigned.json()
    assert u_data["intent"] == "action_items"
    assert u_data["has_sufficient_evidence"] is True
    u_ans = u_data["answer"]
    assert "Found **4 unassigned action item(s)** (out of **17 total action item(s)**; **13 assigned** excluded" in u_ans
    action_lines_u = [ln for ln in u_ans.splitlines() if ln.startswith("- **ACT-")]
    assert len(action_lines_u) == 4
    for ln in action_lines_u:
        assert "Owner: **Unassigned**" in ln
        assert "Priority:" in ln
        assert "Deadline:" in ln
        assert "Status: Pending (**Overdue**)" in ln
    assert "ACT-001" not in u_ans
    assert "Arjun Reddy" not in u_ans
    assert "**Unassigned Active Blockers (1 — Separate from Action Items):**" in u_ans
    assert "- **BLK-002**" in u_ans
    assert u_data["citations"]
    assert all(
        c["filename"] in {"meeting_notes.txt", "task_list.csv"}
        for c in u_data["citations"]
    )
    assert all(c["filename"] != "project_charter.pdf" for c in u_data["citations"])

    # 2. Assigned-only query: must render ONLY the 13 assigned actions and exclude unassigned actions
    r_assigned = client.post(
        "/api/agents/chat",
        json={"question": "Which actions are currently assigned?", "document_ids": ecap_ids, "top_k": 8},
    )
    assert r_assigned.status_code == 200
    a_data = r_assigned.json()
    assert a_data["intent"] == "action_items"
    a_ans = a_data["answer"]
    assert "Found **13 assigned action item(s)** (out of **17 total action item(s)**; **4 unassigned** excluded" in a_ans
    action_lines_a = [ln for ln in a_ans.splitlines() if ln.startswith("- **ACT-")]
    assert len(action_lines_a) == 13
    assert all("Owner: **Unassigned**" not in ln for ln in action_lines_a)
    assert "Unassigned Active Blockers" not in a_ans
    assert all(
        c["filename"] in {"meeting_notes.txt", "task_list.csv"}
        for c in a_data["citations"]
    )

    # 3. Mixed action-item query: returns full 17 records matching header count (4 unassigned, 13 assigned)
    r_mixed = client.post(
        "/api/agents/chat",
        json={"question": "What action items exist?", "document_ids": ecap_ids, "top_k": 8},
    )
    assert r_mixed.status_code == 200
    m_data = r_mixed.json()
    assert m_data["intent"] == "action_items"
    m_ans = m_data["answer"]
    assert "Extracted **17 action item(s)** (**4 unassigned**, **13 assigned**" in m_ans
    action_lines_m = [ln for ln in m_ans.splitlines() if ln.startswith("- **ACT-")]
    assert len(action_lines_m) == 17
    assert any("Owner: **Unassigned**" in ln for ln in action_lines_m)
    assert any("Owner: **Arjun Reddy**" in ln for ln in action_lines_m)
    assert any("Status: Pending (**Overdue**)" in ln for ln in action_lines_m)


def test_conversational_assistant_progress_submission_guidance_and_status_isolation(
    shared_embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    """Progress-submission questions must explain Document Ingestion workflow instead of returning project health."""
    rag, idx_charter, idx_notes, idx_progress, idx_tasks, _ = _setup_ecap_rag(
        shared_embedding_service, tmp_path
    )
    orch = AgentOrchestratorService(rag_service=rag)
    monkeypatch.setattr(agent_routes, "orchestrator", orch)
    ecap_ids = [idx_charter.document_id, idx_notes.document_id, idx_progress.document_id, idx_tasks.document_id]

    progress_prompts = [
        "I want to submit my progress. How can I do it?",
        "How can I submit my progress?",
        "Where can I upload my progress report?",
        "How do I update my project progress?",
        "I want to report completed tasks. What should I do?",
    ]

    for prompt in progress_prompts:
        resp = client.post(
            "/api/agents/chat",
            json={"question": prompt, "document_ids": ecap_ids},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["intent"] == "progress_submission", f"Unexpected intent for {prompt!r}: {data['intent']}"
        assert data["has_sufficient_evidence"] is True
        ans = data["answer"]
        low = ans.lower()

        # Explains Document Ingestion, supported formats, indexing wait, and AI analysis refresh
        assert "Document Ingestion" in ans
        for fmt in ("PDF", "DOCX", "CSV", "TXT"):
            assert fmt in ans
        for field in ("completed work", "ongoing work", "pending tasks", "milestones", "owners", "deadlines", "blockers"):
            assert field in low
        assert "indexing" in low
        assert "Run Complete AI Analysis" in ans or "Run Complete Multi-Agent Analysis" in ans
        assert "modify original task records" in low or "modifying" in low or "not** directly edit or modify original task records" in low

        # Does NOT trigger the project-health report or project metrics
        assert "Overall Health:" not in ans
        assert "/100" not in ans
        assert "Scope Clarity" not in ans
        assert "Timeline Risk" not in ans
        assert "Blocker Impact" not in ans
        assert "Enterprise Cloud Analytics Platform" not in ans
        assert data["citations"] == []

    # Existing project-status, risk, blocker, milestone, and action-item questions stay preserved
    r_status = client.post(
        "/api/agents/chat",
        json={"question": "What is the overall project status and health score?", "document_ids": ecap_ids},
    )
    assert r_status.status_code == 200
    assert r_status.json()["intent"] == "status"
    assert "/100" in r_status.json()["answer"]

    r_update_me = client.post(
        "/api/agents/chat",
        json={"question": "Update me on project progress.", "document_ids": ecap_ids},
    )
    assert r_update_me.status_code == 200
    assert r_update_me.json()["intent"] == "status"

    r_completed_query = client.post(
        "/api/agents/chat",
        json={"question": "Can you list completed tasks from the project?", "document_ids": ecap_ids},
    )
    assert r_completed_query.status_code == 200
    assert r_completed_query.json()["intent"] == "action_items"




