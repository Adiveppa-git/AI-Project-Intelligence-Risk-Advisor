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
    assert "Bob Martinez" in f_data["answer"]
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
