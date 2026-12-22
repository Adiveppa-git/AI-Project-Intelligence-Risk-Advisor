"""Tests for Milestone 3 Phase 2.1 Documentation Generation Agent."""

from datetime import datetime, timezone
from pathlib import Path

import pytest

from app.agents.agent_utils import DocumentChunkContext
from app.agents.blocker_agent import BlockerAgent
from app.agents.documentation_agent import DocumentationAgent
from app.models.agent_models import (
    ActionItem,
    BlockerAnalysisResult,
    BlockerItem,
    DelayedMilestoneForecast,
    DeliverableItem,
    HealthBreakdown,
    HealthDimensionScore,
    MilestoneItem,
    MultiAgentAnalysisRequest,
    PendingDecision,
    RiskAnalysisResult,
    RiskItem,
    ScopeAnalysisResult,
    SourceEvidence,
)
from app.models.document import IngestedDocument
from app.models.documentation_models import (
    ActionItemReport,
    DocumentationBundleResponse,
    ProjectScopeDocument,
    ProjectStatusReport,
    RiskRegisterDocument,
)
from app.services.agent_orchestrator import AgentOrchestratorService
from app.services.document_ingestion import DocumentIngestionService
from app.services.embeddings import DEFAULT_EMBEDDING_MODEL, SentenceTransformerEmbeddingService
from app.services.rag_pipeline import RAGPipelineService


@pytest.fixture
def documentation_agent() -> DocumentationAgent:
    return DocumentationAgent()


@pytest.fixture
def orchestrator() -> AgentOrchestratorService:
    return AgentOrchestratorService(rag_service=None)


@pytest.fixture
def sample_evidence() -> SourceEvidence:
    return SourceEvidence(
        document_id="doc-charter",
        filename="project_charter.txt",
        chunk_id="chunk-0",
        snippet="Deliverable: Core API Gateway owned by Arjun Mehta due 2026-10-15.",
        confidence=0.95,
    )


@pytest.fixture
def sample_project_text() -> str:
    return (
        "Project Charter: Enterprise Cloud Analytics Platform (ECAP)\n"
        "Start Date: 2026-08-01\n"
        "End Date: 2026-12-20\n"
        "Objectives:\n"
        "- Deliver unified telemetry ingestion across AWS and GCP.\n"
        "- Reduce executive reporting latency under 5 minutes.\n"
        "Goals:\n"
        "- Migrate legacy billing analytics pipelines without downtime.\n"
        "In Scope:\n"
        "- Identity Provider Setup (OAuth2 / OIDC)\n"
        "- Automated Anomaly Detection Engine\n"
        "Out of Scope:\n"
        "- Legacy mainframe payroll batch migration\n"
        "Deliverables:\n"
        "- Identity Provider Setup - Owner: Priya Sharma - Target: 2026-09-30 - Status: completed\n"
        "- Telemetry Ingestion Pipeline - Owner: Arjun Mehta - Target: 2026-10-30 - Status: pending\n"
        "Milestones:\n"
        "- Milestone 1 (Foundation Setup) - Target: 2026-09-15 - Owner: Priya Sharma - Status: completed\n"
        "- Milestone 2 (Telemetry Cutover) - Target: 2026-10-15 - Owner: Arjun Mehta - Status: pending\n"
        "Risk Register Update:\n"
        "- High Schedule Risk: Telemetry Cutover faces a 2-week delay until November 2026 due to firewall provisioning.\n"
        "Current Blockers:\n"
        "- Firewall provisioning for VPC peering is blocked awaiting InfoSec approval (Owner: David Chen).\n"
        "Action Items:\n"
        "- Action Item 1: Finalize vendor DPA review (Priority: High)\n"
    )


def test_generate_all_four_documents_from_orchestrator_report(
    orchestrator: AgentOrchestratorService,
    documentation_agent: DocumentationAgent,
    sample_project_text: str,
):
    report = orchestrator.analyze_project(
        MultiAgentAnalysisRequest(
            query="Analyze complete ECAP scope, risks, blockers, and health",
            text=sample_project_text,
            filename="ecap_charter.txt",
        )
    )

    bundle = documentation_agent.generate(report)

    assert isinstance(bundle, DocumentationBundleResponse)
    assert isinstance(bundle.scope_document, ProjectScopeDocument)
    assert isinstance(bundle.risk_register, RiskRegisterDocument)
    assert isinstance(bundle.action_item_report, ActionItemReport)
    assert isinstance(bundle.status_report, ProjectStatusReport)

    assert bundle.project_title == report.scope_and_deliverables.project_title
    assert bundle.generated_at == report.generated_at
    assert "ecap_charter.txt" in bundle.sources_analyzed

    # All 4 Markdown documents are populated with structured sections
    assert "# Project Scope Document" in bundle.scope_document.markdown
    assert "## Expected Deliverables" in bundle.scope_document.markdown
    assert "# Risk Register" in bundle.risk_register.markdown
    assert "| Risk ID | Category | Severity | Likelihood |" in bundle.risk_register.markdown
    assert "# Action Item Report" in bundle.action_item_report.markdown
    assert "# Project Status Report" in bundle.status_report.markdown
    assert "## Health Dimensions" in bundle.status_report.markdown


def test_deterministic_generation_for_identical_report(
    orchestrator: AgentOrchestratorService,
    documentation_agent: DocumentationAgent,
    sample_project_text: str,
):
    report = orchestrator.analyze_project(
        MultiAgentAnalysisRequest(
            query="Generate deterministic intelligence report",
            text=sample_project_text,
            filename="ecap_charter.txt",
        )
    )

    bundle_a = documentation_agent.generate(report)
    bundle_b = documentation_agent.generate(report)

    assert bundle_a == bundle_b
    assert bundle_a.bundle_id == bundle_b.bundle_id
    assert bundle_a.scope_document.markdown == bundle_b.scope_document.markdown
    assert bundle_a.risk_register.markdown == bundle_b.risk_register.markdown
    assert bundle_a.action_item_report.markdown == bundle_b.action_item_report.markdown
    assert bundle_a.status_report.markdown == bundle_b.status_report.markdown


def test_deterministic_generation_from_individual_results_with_fixed_timestamp(
    documentation_agent: DocumentationAgent,
    sample_evidence: SourceEvidence,
):
    fixed_ts = datetime(2026, 9, 1, 12, 0, tzinfo=timezone.utc)
    scope_res = ScopeAnalysisResult(
        project_title="Deterministic Sample",
        objectives=["Automate risk tracking"],
        source_documents=["project_charter.txt"],
        evidence_snippets=[sample_evidence],
    )
    risk_res = RiskAnalysisResult(source_documents=["project_charter.txt"])
    blocker_res = BlockerAnalysisResult(source_documents=["project_charter.txt"])

    b1 = documentation_agent.generate(
        scope_result=scope_res,
        risk_result=risk_res,
        blocker_result=blocker_res,
        generated_at=fixed_ts,
    )
    b2 = documentation_agent.generate(
        scope_result=scope_res,
        risk_result=risk_res,
        blocker_result=blocker_res,
        generated_at=fixed_ts,
    )

    assert b1.generated_at == fixed_ts
    assert b1.scope_document == b2.scope_document
    assert b1.risk_register == b2.risk_register
    assert b1.action_item_report == b2.action_item_report
    assert b1.status_report == b2.status_report


def test_empty_and_partial_inputs_handled_safely_with_missing_information(
    documentation_agent: DocumentationAgent,
):
    # Completely empty call
    empty_bundle = documentation_agent.generate()
    assert empty_bundle.project_title == "Unknown"
    assert empty_bundle.sources_analyzed == []
    assert empty_bundle.scope_document.objectives == []
    assert empty_bundle.risk_register.total_risks == 0
    assert empty_bundle.action_item_report.total_actions == 0
    assert empty_bundle.status_report.completed_work == []
    assert len(empty_bundle.missing_information) >= 5
    assert any("Project title is Unknown" in m for m in empty_bundle.scope_document.missing_information)
    assert any("No active risks were detected" in m for m in empty_bundle.risk_register.missing_information)
    assert any("No action items were extracted" in m for m in empty_bundle.action_item_report.missing_information)
    assert any("health_breakdown was not supplied" in m for m in empty_bundle.status_report.missing_information)

    # Partial failure notice propagated cleanly
    partial_bundle = documentation_agent.generate(
        scope_result=ScopeAnalysisResult(project_title="Partial Scope Only"),
        partial_failures=["RiskAgent timed out on chunk batch 2"],
    )
    assert partial_bundle.project_title == "Partial Scope Only"
    assert partial_bundle.partial_failures == ["RiskAgent timed out on chunk batch 2"]
    assert any("RiskAgent timed out" in m for m in partial_bundle.status_report.missing_information)


def test_missing_owner_and_deadline_never_fabricated(documentation_agent: DocumentationAgent):
    scope_res = ScopeAnalysisResult(
        project_title="No Guessing Project",
        expected_deliverables=[
            DeliverableItem(
                deliverable_id="DEL-1",
                name="API Security Audit",
                owner="Unknown",
                deadline="Not specified",
                target_date="Not specified",
                status="pending",
            )
        ],
        milestones=[
            MilestoneItem(
                milestone_id="MS-1",
                name="Security Gate",
                target_date="Not specified",
                owner="Unknown",
                status="pending",
            )
        ],
    )
    blocker_res = BlockerAnalysisResult(
        action_items=[
            ActionItem(
                action_id="ACT-1",
                description="Review IAM role bindings",
                assigned_person="Unassigned",
                deadline="Not specified",
                current_status="Pending",
            ),
            ActionItem(
                action_id="ACT-2",
                description="Publish API runbook",
                assigned_person="Priya Sharma",
                deadline="2026-10-05",
                current_status="Completed",
            ),
        ],
        pending_decisions=[
            PendingDecision(
                decision_id="DEC-1",
                description="Choose KMS key rotation interval",
                decision_maker="Unknown",
                deadline="Not specified",
            )
        ],
    )

    bundle = documentation_agent.generate(scope_result=scope_res, blocker_result=blocker_res)

    assert bundle.scope_document.deliverables[0].owner == "Unknown"
    assert bundle.scope_document.deliverables[0].deadline == "Not specified"
    assert bundle.scope_document.milestones[0].target_date == "Not specified"
    assert any("deliverable(s) lack an assigned owner" in m for m in bundle.scope_document.missing_information)
    assert any("deliverable(s) lack a target deadline" in m for m in bundle.scope_document.missing_information)

    assert bundle.action_item_report.total_actions == 2
    assert bundle.action_item_report.unassigned_count == 1
    assert bundle.action_item_report.open_count == 1
    assert bundle.action_item_report.completed_count == 1
    assert bundle.action_item_report.action_items[0].assigned_person == "Unassigned"
    assert bundle.action_item_report.action_items[0].deadline == "Not specified"
    assert any("have Unassigned owners" in m for m in bundle.action_item_report.missing_information)
    assert any("have no specified deadline" in m for m in bundle.action_item_report.missing_information)
    assert any("lack a designated decision maker" in m for m in bundle.action_item_report.missing_information)


def test_risk_likelihood_owner_and_status_strict_grounding(documentation_agent: DocumentationAgent):
    risk_no_likelihood = RiskItem(
        risk_id="RSK-1",
        title="VPC Peering Delay",
        description="Mentioned by Bob in sync: VPC peering awaits security sign-off.",
        category="Dependency",
        severity="High",
        potential_impact="Delays staging deployment",
        suggested_mitigation="Escalate to InfoSec",
        recommended_priority="High",
        affected_milestone_or_deliverable="Milestone 2",
        related_blocker_ids=["BLK-1"],
        supporting_evidence=[
            SourceEvidence(filename="notes.txt", snippet="VPC peering awaits security sign-off.")
        ],
    )
    risk_with_explicit_likelihood = RiskItem(
        risk_id="RSK-2",
        title="SSO Token Expiry Bug",
        description="Likelihood: High - legacy OAuth library drops refresh tokens.",
        category="Delivery",
        severity="Medium",
        potential_impact="Re-authentication prompts",
        suggested_mitigation="Upgrade OAuth SDK",
        recommended_priority="Medium",
        affected_milestone_or_deliverable="Identity Provider Setup",
        supporting_evidence=[
            SourceEvidence(filename="notes.txt", snippet="Likelihood: High - legacy OAuth library.")
        ],
    )
    risk_milestone_owner = RiskItem(
        risk_id="RSK-3",
        title="Staging Load Test Gap",
        description="Load testing scripts still pending baseline thresholds.",
        category="Schedule",
        severity="Medium",
        potential_impact="Delayed cutover confidence",
        suggested_mitigation="Add synthetic telemetry scenarios",
        recommended_priority="Medium",
        affected_milestone_or_deliverable="Milestone 3 (Load Sign-off)",
    )
    risk_prose_name_unlinked = RiskItem(
        risk_id="RSK-4",
        title="Documentation Lag",
        description="Alice noted during review that user guides may lag behind release.",
        category="Delivery",
        severity="Low",
        potential_impact="Delayed onboarding",
        suggested_mitigation="Schedule technical writer review",
        recommended_priority="Low",
        affected_milestone_or_deliverable="Not specified",
    )

    scope_res = ScopeAnalysisResult(
        project_title="Grounding Test",
        expected_deliverables=[
            DeliverableItem(
                deliverable_id="DEL-1",
                name="Identity Provider Setup",
                owner="Priya Sharma",
                deadline="2026-09-30",
            )
        ],
        milestones=[
            MilestoneItem(
                milestone_id="MS-2",
                name="Milestone 2 (Staging Cutover)",
                target_date="2026-10-15",
                owner="Arjun Mehta",
            ),
            MilestoneItem(
                milestone_id="MS-3",
                name="Milestone 3 (Load Sign-off)",
                target_date="2026-11-01",
                owner="QA Lead",
            ),
        ],
    )
    blocker_res = BlockerAnalysisResult(
        blockers=[
            BlockerItem(
                blocker_id="BLK-1",
                title="InfoSec VPC Sign-off Pending",
                description="InfoSec approval pending for peering.",
                assigned_owner="David Chen",
                status="active",
                supporting_evidence=[SourceEvidence(filename="notes.txt", snippet="InfoSec approval pending.")],
            )
        ]
    )
    risk_res = RiskAnalysisResult(
        overall_risk_level="High",
        risks=[risk_no_likelihood, risk_with_explicit_likelihood, risk_milestone_owner, risk_prose_name_unlinked],
        source_documents=["notes.txt"],
    )

    bundle = documentation_agent.generate(
        scope_result=scope_res,
        risk_result=risk_res,
        blocker_result=blocker_res,
    )
    entries = {e.risk_id: e for e in bundle.risk_register.entries}

    # RSK-1: No explicit likelihood -> "Not specified"; owner comes from linked blocker -> "David Chen"; status -> "Blocked"
    assert entries["RSK-1"].likelihood == "Not specified"
    assert entries["RSK-1"].owner == "David Chen"
    assert entries["RSK-1"].owner_source == "linked_blocker"
    assert entries["RSK-1"].status == "Blocked"

    # RSK-2: Explicit likelihood -> "High"; owner matches deliverable -> "Priya Sharma"; status -> "Open"
    assert entries["RSK-2"].likelihood == "High"
    assert entries["RSK-2"].owner == "Priya Sharma"
    assert entries["RSK-2"].owner_source == "explicit_deliverable"
    assert entries["RSK-2"].status == "Open"

    # RSK-3: Explicit milestone owner match -> "QA Lead"
    assert entries["RSK-3"].owner == "QA Lead"
    assert entries["RSK-3"].owner_source == "explicit_milestone"
    assert entries["RSK-3"].status == "Open"

    # RSK-4: Name in prose ("Alice") must NOT be promoted to risk owner
    assert entries["RSK-4"].likelihood == "Not specified"
    assert entries["RSK-4"].owner == "Unassigned"
    assert entries["RSK-4"].owner_source == "unassigned"
    assert entries["RSK-4"].status == "Open"

    assert any("likelihood is Not specified" in m for m in bundle.risk_register.missing_information)
    assert any("owner is Unassigned" in m for m in bundle.risk_register.missing_information)


def test_evidence_provenance_preserved_and_scope_tracing_statuses(documentation_agent: DocumentationAgent):
    ev_obj = SourceEvidence(
        document_id="doc-1",
        filename="charter.txt",
        chunk_id="chunk-1",
        snippet="Objective: Deliver unified telemetry ingestion across AWS and GCP.",
        confidence=0.92,
    )
    scope_res = ScopeAnalysisResult(
        project_title="Provenance Check",
        objectives=["Deliver unified telemetry ingestion across AWS and GCP."],
        in_scope=["Real-time billing reconciliation module"],
        out_of_scope=[],
        source_documents=["charter.txt"],
        evidence_snippets=[ev_obj],
        expected_deliverables=[
            DeliverableItem(
                deliverable_id="DEL-1",
                name="Telemetry Pipeline",
                owner="Arjun Mehta",
                deadline="2026-10-30",
                evidence=[ev_obj],
            )
        ],
    )
    bare_scope = ScopeAnalysisResult(
        project_title="Bare Scope",
        objectives=["Untraced objective statement"],
    )

    bundle = documentation_agent.generate(scope_result=scope_res)
    bare_bundle = documentation_agent.generate(scope_result=bare_scope)

    # Objective matches verbatim snippet -> "extracted"
    assert bundle.scope_document.objectives[0].evidence_status == "extracted"
    assert bundle.scope_document.objectives[0].evidence == [ev_obj]
    assert bundle.scope_document.objectives[0].source_documents == ["charter.txt"]

    # In-scope bullet lacks matching snippet but has source_documents -> "document_level"
    assert bundle.scope_document.in_scope[0].evidence_status == "document_level"
    assert bundle.scope_document.in_scope[0].evidence == []
    assert bundle.scope_document.in_scope[0].source_documents == ["charter.txt"]

    # Deliverable evidence preserved identically
    assert bundle.scope_document.deliverables[0].evidence == [ev_obj]

    # Bare objective without snippet or document -> "missing", never fabricated
    assert bare_bundle.scope_document.objectives[0].evidence_status == "missing"
    assert bare_bundle.scope_document.objectives[0].evidence == []


def test_conflicting_evidence_detection_without_silent_overwrite(documentation_agent: DocumentationAgent):
    charter_ev = SourceEvidence(filename="charter.txt", snippet="Milestone 2 target 2026-10-15 pending")
    progress_ev = SourceEvidence(filename="progress_report.txt", snippet="Milestone 2 delayed to November 2026")
    deliv_ev = SourceEvidence(filename="charter.txt", snippet="Telemetry Pipeline completed by Arjun Mehta")
    blocker_ev = SourceEvidence(filename="meeting_notes.txt", snippet="Telemetry Pipeline blocked; assigned to David Chen")

    scope_res = ScopeAnalysisResult(
        project_title="Conflict Detection Test",
        source_documents=["charter.txt"],
        milestones=[
            MilestoneItem(
                milestone_id="MS-2",
                name="Milestone 2 (Telemetry Cutover)",
                target_date="2026-10-15",
                owner="Arjun Mehta",
                status="pending",
                evidence=[charter_ev],
            )
        ],
        expected_deliverables=[
            DeliverableItem(
                deliverable_id="DEL-1",
                name="Telemetry Pipeline",
                owner="Arjun Mehta",
                deadline="2026-10-10",
                status="completed",
                evidence=[deliv_ev],
            )
        ],
    )
    risk_res = RiskAnalysisResult(
        source_documents=["progress_report.txt"],
        delayed_milestones_forecast=[
            DelayedMilestoneForecast(
                milestone_name="Milestone 2",
                actual_deadline="2026-10-15",
                delay_severity="High",
                predicted_delay_reason="Pending firewall approval",
                forecasted_date="November 2026",
                supporting_evidence=[progress_ev],
            )
        ],
    )
    blocker_res = BlockerAnalysisResult(
        source_documents=["meeting_notes.txt"],
        blockers=[
            BlockerItem(
                blocker_id="BLK-9",
                title="Telemetry Pipeline Firewall Block",
                description="Telemetry Pipeline integration cannot proceed until ACLs open.",
                assigned_owner="David Chen",
                status="active",
                affected_activities=["Telemetry Pipeline"],
                supporting_evidence=[blocker_ev],
            )
        ],
    )

    bundle = documentation_agent.generate(
        scope_result=scope_res,
        risk_result=risk_res,
        blocker_result=blocker_res,
    )

    conflict_types = {c.conflict_type for c in bundle.conflicting_evidence}
    assert "status_mismatch" in conflict_types
    assert "deadline_mismatch" in conflict_types
    assert "owner_mismatch" in conflict_types
    assert "Conflicting Evidence Detected" in bundle.status_report.markdown
    # Original milestone date & deliverable status are preserved rather than silently overwritten
    assert bundle.scope_document.milestones[0].target_date == "2026-10-15"
    assert bundle.scope_document.deliverables[0].status == "completed"


def test_completed_work_and_health_breakdown_preserved(
    orchestrator: AgentOrchestratorService,
    documentation_agent: DocumentationAgent,
    sample_project_text: str,
):
    report = orchestrator.analyze_project(
        MultiAgentAnalysisRequest(
            query="Analyze ECAP health and completed work",
            text=sample_project_text,
            filename="ecap_charter.txt",
        )
    )
    bundle = documentation_agent.generate(report)

    assert bundle.status_report.health_breakdown == report.health_breakdown
    assert bundle.status_report.overall_health_score == report.overall_health_score
    assert bundle.status_report.project_health == report.project_health

    # Verify custom explicit health_breakdown preservation and completed work filtering
    custom_breakdown = HealthBreakdown(
        overall_score=74,
        classification="Needs Attention",
        scope_clarity=HealthDimensionScore(
            name="Scope Clarity",
            score=82,
            weight=0.30,
            weighted_contribution=24.6,
            status="Healthy",
            explanation="Clear objectives",
        ),
        timeline_risk=HealthDimensionScore(
            name="Timeline Risk",
            score=68,
            weight=0.40,
            weighted_contribution=27.2,
            status="Needs Attention",
            explanation="One medium schedule risk",
        ),
        blocker_impact=HealthDimensionScore(
            name="Blocker Impact",
            score=73,
            weight=0.30,
            weighted_contribution=21.9,
            status="Needs Attention",
            explanation="All blockers assigned",
        ),
        scoring_rationale="Weighted multi-dimensional health score.",
    )
    scope_res = ScopeAnalysisResult(
        project_title="Completed Filter Test",
        expected_deliverables=[
            DeliverableItem(deliverable_id="DEL-1", name="Auth Setup", owner="Priya", deadline="2026-09-01", status="completed"),
            DeliverableItem(deliverable_id="DEL-2", name="Billing Export", owner="Arjun", deadline="2026-11-01", status="pending"),
        ],
        milestones=[
            MilestoneItem(milestone_id="MS-1", name="Kickoff", target_date="2026-08-05", owner="PM", status="completed"),
            MilestoneItem(milestone_id="MS-2", name="Beta", target_date="2026-11-15", owner="PM", status="pending"),
        ],
    )
    blocker_res = BlockerAnalysisResult(
        action_items=[
            ActionItem(action_id="ACT-1", description="Provision staging DB", assigned_person="DevOps", deadline="2026-08-20", current_status="Completed"),
            ActionItem(action_id="ACT-2", description="Approve pentest", assigned_person="SecOps", deadline="2026-10-10", current_status="Pending"),
        ]
    )

    custom_bundle = documentation_agent.generate(
        scope_result=scope_res,
        blocker_result=blocker_res,
        health_breakdown=custom_breakdown,
    )

    assert custom_bundle.status_report.health_breakdown == custom_breakdown
    assert custom_bundle.status_report.overall_health_score == 74
    assert custom_bundle.status_report.project_health == "Needs Attention"
    completed_titles = {item.title for item in custom_bundle.status_report.completed_work}
    assert completed_titles == {"Auth Setup", "Kickoff", "Provision staging DB"}


def test_completed_csv_task_extraction_missing_fields_and_deduplication(
    documentation_agent: DocumentationAgent,
):
    csv_chunk_1 = DocumentChunkContext(
        document_id="doc-csv-1",
        filename="sprint_tasks.csv",
        chunk_id="c-1",
        text=(
            "Task ID,Task Name,Owner,Status,Completion Date\n"
            "TSK-101,Deploy Kafka Ingestion Brokers,Alice Chen,Completed,2026-08-10\n"
            "TSK-102,Setup KMS Encryption,,Completed,\n"
            ",Audit IAM Policies,,Completed,Not specified\n"
            "TSK-103,Review Firewall Rules,Bob Martinez,,2026-09-20\n"
            "TSK-104,Configure OAuth Gateway,Bob Martinez,In progress,2026-09-28\n"
            "TSK-105,Verify Billing Schema,Unassigned,Pending,2026-10-01\n"
        ),
    )
    csv_chunk_2 = DocumentChunkContext(
        document_id="doc-csv-2",
        filename="weekly_export.csv",
        chunk_id="c-2",
        text=(
            "Row 1: Task ID: TSK-101; Task Name: Deploy Kafka Ingestion Brokers; Owner: Alice Chen; Status: Completed; Completion Date: 2026-08-10\n"
            "Row 2: Task ID: TSK-109; Task Name: Provision Staging DB; Owner: DevOps; Status: Completed; Completion Date: 2026-08-20\n"
        ),
    )

    blocker_res = BlockerAnalysisResult(
        action_items=[
            ActionItem(
                action_id="ACT-2",
                description="Provision Staging DB",
                assigned_person="DevOps",
                deadline="2026-08-20",
                current_status="Completed",
            )
        ]
    )

    bundle = documentation_agent.generate(
        blocker_result=blocker_res,
        chunks=[csv_chunk_1, csv_chunk_2],
    )

    items = bundle.status_report.completed_work
    titles = [i.title for i in items]

    assert "Review Firewall Rules" not in titles
    assert "Configure OAuth Gateway" not in titles
    assert "Verify Billing Schema" not in titles

    assert titles.count("Deploy Kafka Ingestion Brokers") == 1
    assert titles.count("Provision Staging DB") == 1
    assert set(titles) == {
        "Provision Staging DB",
        "Deploy Kafka Ingestion Brokers",
        "Setup KMS Encryption",
        "Audit IAM Policies",
    }

    by_title = {i.title: i for i in items}
    kafka = by_title["Deploy Kafka Ingestion Brokers"]
    assert kafka.item_id == "TSK-101"
    assert kafka.owner == "Alice Chen"
    assert kafka.completed_or_target_date == "2026-08-10"
    assert kafka.source_type == "task"
    assert {ev.filename for ev in kafka.evidence} == {"sprint_tasks.csv", "weekly_export.csv"}
    assert any("TSK-101" in ev.snippet for ev in kafka.evidence)

    kms = by_title["Setup KMS Encryption"]
    assert kms.item_id == "TSK-102"
    assert kms.owner == "Unknown"
    assert kms.completed_or_target_date == "Not specified"

    audit = by_title["Audit IAM Policies"]
    assert audit.item_id == "Not specified"
    assert audit.owner == "Unknown"
    assert audit.completed_or_target_date == "Not specified"


def test_blocker_agent_completed_task_exclusion_unchanged_while_doc_agent_extracts():
    csv_text = (
        "Task ID,Task Name,Deliverable,Owner,Priority,Status,Deadline,Dependencies,Notes\n"
        "TSK-101,Deploy Kafka Ingestion Brokers,Cloud Telemetry Pipeline,Alice Chen,High,Completed,2026-08-10,None,Done\n"
        "TSK-104,Execute Staging Database Migration,Data Warehouse Sync,Unassigned,High,Pending,2026-09-30,Kafka,Pending review\n"
    )
    blocker_res = BlockerAgent(rag_service=None).analyze(text=csv_text, filename="task_list.csv")
    action_descs = " ".join(a.description for a in blocker_res.action_items).lower()
    assert "kafka ingestion brokers" not in action_descs

    bundle = DocumentationAgent().generate(
        blocker_result=blocker_res,
        text=csv_text,
        filename="task_list.csv",
    )
    completed_ids = {c.item_id for c in bundle.status_report.completed_work}
    assert "TSK-101" in completed_ids
    assert "TSK-104" not in completed_ids


def test_risk_owner_no_milestone_prefix_confusion_and_source_vs_derived_status(
    documentation_agent: DocumentationAgent,
):
    scope_res = ScopeAnalysisResult(
        project_title="Risk Mapping Accuracy",
        milestones=[
            MilestoneItem(
                milestone_id="MS-20",
                name="Milestone 20 (Final Rollout)",
                target_date="2026-12-01",
                owner="Rollout Lead",
            ),
            MilestoneItem(
                milestone_id="MS-2",
                name="Milestone 2 (Core Beta)",
                target_date="2026-10-15",
                owner="Beta Lead",
            ),
        ],
    )
    blocker_res = BlockerAnalysisResult(
        blockers=[
            BlockerItem(
                blocker_id="BLK-7",
                title="Sandbox firewall pending",
                description="Waiting on network team.",
                assigned_owner="NetOps Lead",
                status="active",
            )
        ]
    )
    risk_res = RiskAnalysisResult(
        risks=[
            RiskItem(
                risk_id="RSK-10",
                title="Beta API Quota",
                description="Status: In progress - API quota limits need review before Milestone 2.",
                category="Schedule",
                severity="Medium",
                potential_impact="Slows beta onboarding",
                suggested_mitigation="Request quota increase",
                recommended_priority="Medium",
                affected_milestone_or_deliverable="Milestone 2",
            ),
            RiskItem(
                risk_id="RSK-11",
                title="Unlinked Risk Near Milestone 200",
                description="Rollout Lead mentioned capacity concern without explicit blocker link.",
                category="Resource",
                severity="Medium",
                potential_impact="Tight sprint capacity",
                suggested_mitigation="Review allocation",
                recommended_priority="Medium",
                affected_milestone_or_deliverable="Milestone 200",
            ),
            RiskItem(
                risk_id="RSK-12",
                title="Firewall Blocker Risk",
                description="Staging blocked pending firewall rule change.",
                category="Dependency",
                severity="High",
                potential_impact="Blocks deployment",
                suggested_mitigation="Escalate ACL ticket",
                recommended_priority="High",
                related_blocker_ids=["BLK-7"],
            ),
        ]
    )

    bundle = documentation_agent.generate(
        scope_result=scope_res,
        risk_result=risk_res,
        blocker_result=blocker_res,
    )
    entries = {e.risk_id: e for e in bundle.risk_register.entries}

    assert entries["RSK-10"].owner == "Beta Lead"
    assert entries["RSK-10"].owner_source == "explicit_milestone"
    assert entries["RSK-10"].source_status == "In Progress"
    assert entries["RSK-10"].derived_status == "Open"
    assert entries["RSK-10"].status == "Open"

    assert entries["RSK-11"].owner == "Unassigned"
    assert entries["RSK-11"].owner_source == "unassigned"
    assert entries["RSK-11"].source_status == "Not specified"

    assert entries["RSK-12"].owner == "NetOps Lead"
    assert entries["RSK-12"].owner_source == "linked_blocker"
    assert entries["RSK-12"].source_status == "Not specified"
    assert entries["RSK-12"].derived_status == "Blocked"
    assert entries["RSK-12"].status == "Blocked"


def test_conflict_detection_preserves_both_sources_and_structured_evidence(
    documentation_agent: DocumentationAgent,
):
    ms_ev = SourceEvidence(filename="charter.txt", snippet="Milestone 1 marked completed on 2026-09-01")
    blk_ev = SourceEvidence(filename="ops_notes.txt", snippet="Milestone 1 blocked by DNS propagation; owner SecOps")
    deliv_ev = SourceEvidence(filename="charter.txt", snippet="Billing Exporter status completed")
    risk_ev = SourceEvidence(filename="qa_report.txt", snippet="Billing Exporter integration tests failing and incomplete")

    scope_res = ScopeAnalysisResult(
        project_title="Conflict Provenance Check",
        milestones=[
            MilestoneItem(
                milestone_id="MS-1",
                name="Milestone 1",
                target_date="2026-09-01",
                owner="Platform Lead",
                status="completed",
                evidence=[ms_ev],
            )
        ],
        expected_deliverables=[
            DeliverableItem(
                deliverable_id="DEL-1",
                name="Billing Exporter",
                owner="Arjun Mehta",
                deadline="2026-09-10",
                status="completed",
                evidence=[deliv_ev],
            )
        ],
    )
    risk_res = RiskAnalysisResult(
        risks=[
            RiskItem(
                risk_id="RSK-1",
                title="Billing Exporter Tests Failing",
                description="Billing Exporter integration tests failing and incomplete in staging.",
                category="Delivery",
                severity="Critical",
                potential_impact="Cannot release",
                suggested_mitigation="Fix failing assertions",
                recommended_priority="Critical",
                affected_milestone_or_deliverable="Billing Exporter",
                supporting_evidence=[risk_ev],
            )
        ]
    )
    blocker_res = BlockerAnalysisResult(
        blockers=[
            BlockerItem(
                blocker_id="BLK-1",
                title="Milestone 1 DNS Block",
                description="DNS delegation blocked for Milestone 1.",
                assigned_owner="SecOps Lead",
                status="active",
                affected_activities=["Milestone 1"],
                supporting_evidence=[blk_ev],
            )
        ]
    )

    bundle = documentation_agent.generate(
        scope_result=scope_res,
        risk_result=risk_res,
        blocker_result=blocker_res,
    )

    assert len(bundle.conflicting_evidence) >= 3
    by_topic = [c for c in bundle.conflicting_evidence if c.topic == "Milestone 1"]
    assert any(c.source_a == "charter.txt" and c.source_b == "ops_notes.txt" for c in by_topic)
    assert any(c.conflict_type == "owner_mismatch" for c in by_topic)

    deliv_conflicts = [c for c in bundle.conflicting_evidence if c.topic == "Billing Exporter"]
    assert len(deliv_conflicts) == 1
    assert deliv_conflicts[0].source_a == "charter.txt"
    assert deliv_conflicts[0].source_b == "qa_report.txt"
    assert {ev.filename for ev in deliv_conflicts[0].evidence} == {"charter.txt", "qa_report.txt"}


def test_orchestrator_multi_document_rag_filtering_and_sample_csv_completed_work(tmp_path):
    sample_dir = Path(__file__).resolve().parents[1] / "sample_data"
    ingestion = DocumentIngestionService()
    rag = RAGPipelineService(
        chunk_size=1200,
        chunk_overlap=100,
        storage_path=tmp_path / "m3-phase22-chroma",
    )
    rag.embedding_service = SentenceTransformerEmbeddingService(DEFAULT_EMBEDDING_MODEL)

    charter_bytes = (sample_dir / "project_proposal.txt").read_bytes()
    csv_bytes = (sample_dir / "task_list.csv").read_bytes()
    noise_doc = IngestedDocument(
        document_id="noise-doc",
        filename="cafeteria_menu.txt",
        file_type="txt",
        file_size_bytes=80,
        text="Weekly lunch schedule: Monday pasta, Tuesday tacos, Friday pizza specials.",
        uploaded_at=datetime.now(timezone.utc),
    )

    idx_charter, _ = rag.index_document(ingestion.ingest("project_proposal.txt", charter_bytes))
    idx_csv, _ = rag.index_document(ingestion.ingest("task_list.csv", csv_bytes))
    idx_noise, _ = rag.index_document(noise_doc)

    orch = AgentOrchestratorService(rag_service=rag)
    report = orch.analyze_project(
        MultiAgentAnalysisRequest(
            query="Analyze ECAP scope, risks, blockers, and tasks",
            document_ids=[idx_charter.document_id, idx_csv.document_id],
            filename="Unknown",
            top_k=15,
        )
    )

    assert "cafeteria_menu.txt" not in report.sources_analyzed
    assert set(report.sources_analyzed) == {"project_proposal.txt", "task_list.csv"}

    doc_agent = DocumentationAgent(rag_service=rag)
    bundle = doc_agent.generate(
        report,
        document_ids=[idx_charter.document_id, idx_csv.document_id],
    )
    completed_ids = {item.item_id for item in bundle.status_report.completed_work}
    assert "TSK-101" in completed_ids
    tsk_101 = next(item for item in bundle.status_report.completed_work if item.item_id == "TSK-101")
    assert tsk_101.title == "Deploy Kafka Ingestion Brokers"
    assert tsk_101.owner == "Priya Nair"
    assert tsk_101.completed_or_target_date == "2026-08-10"
    assert any(ev.filename == "task_list.csv" for ev in tsk_101.evidence)
    assert "TSK-102" not in completed_ids
    assert "TSK-104" not in completed_ids
    assert idx_noise.filename not in bundle.sources_analyzed


def test_conflicting_evidence_dedup_same_file_and_cross_document_milestones(
    documentation_agent: DocumentationAgent,
) -> None:
    from app.agents.scope_agent import ScopeAgent

    # 1. Duplicate chunks + identical evidence snippets must produce only one conflict,
    # while both status and deadline mismatch for the same milestone are preserved.
    scope_res = ScopeAnalysisResult(
        project_title="Unified Evidence Validation",
        milestones=[
            MilestoneItem(
                milestone_id="MS-001",
                name="Milestone 2",
                target_date="2026-10-15",
                owner="Priya Sharma",
                status="pending",
                evidence=[
                    SourceEvidence(filename="project_charter.pdf", chunk_id="c0", snippet="Milestone 2 target 2026-10-15 pending."),
                ],
            ),
            MilestoneItem(
                milestone_id="MS-002",
                name="Milestone 2",
                target_date="2026-10-30",
                owner="Priya Sharma",
                status="delayed",
                evidence=[
                    SourceEvidence(filename="progress_report.docx", chunk_id="c1", snippet="Milestone 2 delayed to 2026-10-30."),
                    SourceEvidence(filename="progress_report.docx", chunk_id="c2", snippet="Milestone 2 delayed to 2026-10-30."),
                ],
            ),
        ],
    )
    risk_res = RiskAnalysisResult(
        delayed_milestones_forecast=[
            DelayedMilestoneForecast(
                milestone_name="Milestone 2",
                actual_deadline="2026-10-15",
                forecasted_date="2026-10-30",
                predicted_delay_reason="Delayed pending InfoSec sign-off",
                delay_severity="High",
                supporting_evidence=[
                    SourceEvidence(filename="progress_report.docx", chunk_id="c1", snippet="Milestone 2 delayed due to InfoSec sign-off."),
                ],
            ),
            # Forecast sharing same file ("unified_project_corpus.txt") against charter must NOT be suppressed
            DelayedMilestoneForecast(
                milestone_name="Milestone 2",
                actual_deadline="2026-10-15",
                predicted_delay_reason="Security sign-off pending",
                delay_severity="High",
                supporting_evidence=[
                    SourceEvidence(filename="unified_project_corpus.txt", chunk_id="c3", snippet="Same file delay note."),
                ],
            ),
        ]
    )
    bundle = documentation_agent.generate(scope_result=scope_res, risk_result=risk_res)
    ms2_conflicts = [c for c in bundle.conflicting_evidence if c.topic == "Milestone 2"]
    assert any(c.conflict_type == "status_mismatch" for c in ms2_conflicts)
    assert any(c.conflict_type == "deadline_mismatch" for c in ms2_conflicts)
    # Cross-document MS-001 vs MS-002 conflict + forecast conflict against unified_project_corpus.txt
    assert any(
        c.source_a == "project_charter.pdf" and c.source_b == "progress_report.docx"
        for c in ms2_conflicts
    )
    assert any(
        c.source_a == "project_charter.pdf" and c.source_b == "unified_project_corpus.txt"
        for c in ms2_conflicts
    )
    # No duplicate conflict entries with identical normalized type+topic+sources
    keys = [(c.conflict_type, c.topic.lower(), c.source_a, c.source_b) for c in ms2_conflicts]
    assert len(keys) == len(set(keys))

    # 2. Repeated statement across multiple RAG chunks must never fabricate a conflict on its own
    repeated_text = (
        "Project Title: Repeated Chunk Check\n"
        "Milestones:\n"
        "- Milestone 1: Foundation Setup - Target Date: 2026-09-15 (Owner: Alice Chen, Status: completed)\n"
    )

    class _Hit:
        def __init__(self, chunk_id: str) -> None:
            self.document_id = "d1"
            self.filename = "report_a.txt"
            self.chunk_id = chunk_id
            self.text = repeated_text
            self.metadata = {"filename": "report_a.txt", "document_id": "d1", "chunk_id": chunk_id}
            self.similarity = 0.9

    class _StubRag:
        def search(self, *args, **kwargs):
            return [_Hit("c0"), _Hit("c1")]

    s_rep = ScopeAgent(rag_service=_StubRag()).analyze(query="milestones", filename="report_a.txt")
    rep_bundle = documentation_agent.generate(scope_result=s_rep)
    assert rep_bundle.conflicting_evidence == []


def test_deliverable_and_milestone_status_accuracy_and_not_reported_markdown(
    documentation_agent: DocumentationAgent,
) -> None:
    from app.agents.scope_agent import ScopeAgent

    text = (
        "Project Title: ECAP Delivery Tracking\n"
        "Deliverables:\n"
        "- Identity Provider Setup (Owner: Alice Chen, Deadline: 2020-01-15, Status: completed)\n"
        "- Telemetry Pipeline (Owner: Bob Martinez, Deadline: 2020-02-01, Status: pending)\n"
        "- Executive SLA Dashboard (Owner: Carol Lee, Deadline: 2026-11-30, Status: in progress)\n"
        "- Audit Log Exporter (Owner: David Kim, Deadline: 2020-03-01)\n"
        "Deliverable: RBAC Security Gateway | Bob Martinez | 2026-09-30 | Delayed\n"
        "\n"
        "Milestones:\n"
        "- Milestone 1: Core Infrastructure (Target Date: 2026-09-15, Owner: Alice Chen, Status: Completed)\n"
        "- Milestone 2: RBAC Gateway (Target Date: 2026-10-15, Owner: Bob Martinez, Status: Delayed (At Risk))\n"
        "Narrative: Milestone 2 is delayed by 3 weeks pending firewall sign-off.\n"
    )
    scope = ScopeAgent().analyze(text, filename="progress_report.docx")
    by_name = {d.name: d for d in scope.expected_deliverables}

    assert by_name["Identity Provider Setup"].status == "completed"
    assert by_name["Telemetry Pipeline"].status == "pending"
    assert by_name["Executive SLA Dashboard"].status == "in_progress"
    # Passed deadline (2020-03-01) must NEVER cause missing status to become completed
    assert by_name["Audit Log Exporter"].status == "unknown"
    assert by_name["RBAC Security Gateway"].status == "delayed"
    assert by_name["RBAC Security Gateway"].owner == "Bob Martinez"

    # Delayed (At Risk) must NEVER turn into owner == "At Risk", and prose delay sentence stays out
    assert len(scope.milestones) == 2
    ms2 = next(m for m in scope.milestones if "Milestone 2" in m.name)
    assert ms2.status == "delayed"
    assert ms2.owner == "Bob Martinez"

    bundle = documentation_agent.generate(scope_result=scope)
    assert "| Audit Log Exporter | David Kim | 2020-03-01 | Not specified |" in bundle.scope_document.markdown
    assert "| Unknown | Not specified |" not in bundle.scope_document.markdown


def test_csv_completed_work_variants_empty_malformed_and_deduplication(
    documentation_agent: DocumentationAgent,
    tmp_path,
) -> None:
    ingestion = DocumentIngestionService()
    rag = RAGPipelineService(
        chunk_size=1000,
        chunk_overlap=50,
        storage_path=tmp_path / "csv-variants-chroma",
    )
    rag.embedding_service = SentenceTransformerEmbeddingService(DEFAULT_EMBEDDING_MODEL)

    # Different column order + header aliases + duplicates across 2 CSVs + non-completed exclusions
    csv_a = (
        b"State,Assigned to,ID,Title,Actual Completion Date\n"
        b"Completed,Alice Chen,TSK-501,Provision VPC Peering,2026-08-18\n"
        b"Pending,Bob Martinez,TSK-502,Rotate TLS Certs,2026-09-20\n"
        b"Blocked,Carol Lee,TSK-503,Enable HSM Signing,2026-09-22\n"
    )
    csv_b = (
        b"Task ID,Task Name,Owner,Status,Completion Date\n"
        b"TSK-501,Provision VPC Peering,Alice Chen,Completed,2026-08-18\n"
        b"TSK-504,Configure Audit Sink,David Kim,In Progress,2026-10-05\n"
    )
    empty_csv = b"Task ID,Task Name,Owner,Status,Completion Date\n"
    malformed_csv = (
        b"Task ID,Task Name,Owner,Status,Completion Date\n"
        b"BROKEN_ROW_WITHOUT_COMMAS\n"
        b"TSK-505,Validate Log Archive,Eva Patel,Completed,2026-08-29\n"
    )

    doc_a, _ = rag.index_document(ingestion.ingest("sprint_a.csv", csv_a))
    doc_b, _ = rag.index_document(ingestion.ingest("sprint_b.csv", csv_b))
    doc_empty, _ = rag.index_document(ingestion.ingest("empty.csv", empty_csv))
    doc_bad, _ = rag.index_document(ingestion.ingest("malformed.csv", malformed_csv))

    orch = AgentOrchestratorService(rag_service=rag)
    report = orch.analyze_project(
        MultiAgentAnalysisRequest(
            query="Extract tasks and milestones",
            document_ids=[doc_a.document_id, doc_b.document_id, doc_empty.document_id, doc_bad.document_id],
            filename="Unknown",
            top_k=15,
        )
    )
    bundle = DocumentationAgent(rag_service=rag).generate(
        report,
        document_ids=[doc_a.document_id, doc_b.document_id, doc_empty.document_id, doc_bad.document_id],
    )
    completed = {item.item_id: item for item in bundle.status_report.completed_work}
    assert set(completed.keys()) == {"TSK-501", "TSK-505"}
    assert completed["TSK-501"].owner == "Alice Chen"
    assert completed["TSK-501"].completed_or_target_date == "2026-08-18"
    assert {"sprint_a.csv", "sprint_b.csv"}.issubset({ev.filename for ev in completed["TSK-501"].evidence})
    assert completed["TSK-505"].owner == "Eva Patel"


def test_risk_owner_matching_explicit_conflict_and_unassigned(
    documentation_agent: DocumentationAgent,
) -> None:
    scope_res = ScopeAnalysisResult(
        project_title="Risk Ownership Precision",
        expected_deliverables=[
            DeliverableItem(
                deliverable_id="DEL-1",
                name="Kafka Cluster",
                owner="Alice Chen",
                deadline="2026-09-10",
                status="in_progress",
            ),
        ],
    )
    blocker_res = BlockerAnalysisResult(
        blockers=[
            BlockerItem(
                blocker_id="BLK-1",
                title="Kafka Broker Provisioning Delay",
                description="Waiting on VPC subnet quota for Kafka Cluster.",
                assigned_owner="Bob Martinez",
                status="active",
                affected_activities=["Kafka Cluster"],
            ),
        ]
    )
    risk_res = RiskAnalysisResult(
        risks=[
            # Explicit owner in supporting evidence must resolve as explicit_source
            RiskItem(
                risk_id="RSK-10",
                title="Compliance Review Risk",
                description="Audit delay on policy review.",
                category="Delivery",
                severity="High",
                potential_impact="Audit slip",
                suggested_mitigation="Escalate review",
                recommended_priority="High",
                supporting_evidence=[
                    SourceEvidence(
                        filename="risk_log.csv",
                        chunk_id="c0",
                        snippet="Row 3: Risk ID=RSK-10 | Title=Compliance Review Risk | Owner=David Kim | Severity=High",
                    )
                ],
            ),
            # Blocker owner vs deliverable owner conflict: linked_blocker stays deterministic without crashing
            RiskItem(
                risk_id="RSK-11",
                title="Kafka Quota Exhaustion",
                description="Subnet quota exhausted.",
                category="Resource",
                severity="High",
                potential_impact="Cluster delayed",
                suggested_mitigation="Request quota increase",
                recommended_priority="High",
                affected_milestone_or_deliverable="Kafka Cluster",
                related_blocker_ids=["BLK-1"],
            ),
            # Misleading prose mention ("Alice noted...") with no Owner: field must stay Unassigned
            RiskItem(
                risk_id="RSK-12",
                title="Vendor API Deprecation",
                description="Alice noted in standup that vendor API v1 may deprecate next quarter.",
                category="Dependency",
                severity="Medium",
                potential_impact="Connector update",
                suggested_mitigation="Plan adapter upgrade",
                recommended_priority="Medium",
                supporting_evidence=[
                    SourceEvidence(
                        filename="notes.txt",
                        chunk_id="c0",
                        snippet="Alice noted in standup that vendor API v1 may deprecate next quarter.",
                    )
                ],
            ),
        ]
    )

    bundle = documentation_agent.generate(
        scope_result=scope_res,
        risk_result=risk_res,
        blocker_result=blocker_res,
    )
    entries = {r.risk_id: r for r in bundle.risk_register.entries}

    assert entries["RSK-10"].owner == "David Kim"
    assert entries["RSK-10"].owner_source == "explicit_source"

    assert entries["RSK-11"].owner == "Bob Martinez"
    assert entries["RSK-11"].owner_source == "linked_blocker"

    assert entries["RSK-12"].owner == "Unassigned"
    assert entries["RSK-12"].owner_source == "unassigned"


def test_governance_roles_not_decisions_prefix_merge_and_cross_doc_section_isolation(
    documentation_agent: DocumentationAgent,
) -> None:
    from app.agents.scope_agent import ScopeAgent

    # 1. Governance section leads must NEVER become PendingDecision items, and truncated ActionItem prefixes merge cleanly
    blocker = BlockerAgent()
    chunks = [
        DocumentChunkContext(
            document_id="doc-charter",
            filename="project_charter.pdf",
            chunk_id="c0",
            text=(
                "5. Project Governance and Approvals\n"
                "Project Lead: Alice Chen. Security Lead: Bob Martinez. DevOps Lead: David Kim.\n"
                "Approved Initial Budget Allocation: $250,000.\n"
            ),
        ),
        DocumentChunkContext(
            document_id="doc-notes",
            filename="meeting_notes.txt",
            chunk_id="c1",
            text=(
                "## Pending Decisions\n"
                "- Decision 1: Pending decision regarding Kafka partition sizing (Decision Maker: Alice Chen, Deadline: 2026-09-28).\n"
                "## Action Items\n"
                "- Action Item 1: Alice Chen to profile memory usage in\n"
            ),
        ),
        DocumentChunkContext(
            document_id="doc-notes",
            filename="meeting_notes.txt",
            chunk_id="c2",
            text=(
                "## Action Items\n"
                "- Action Item 2: Alice Chen to profile memory usage in telemetry worker pods by 2026-09-24 (Priority: High)\n"
            ),
        ),
    ]
    blk_res = blocker._extract_blockers_and_actions_from_chunks(chunks)
    assert len(blk_res.pending_decisions) == 1
    assert blk_res.pending_decisions[0].decision_maker == "Alice Chen"
    assert blk_res.pending_decisions[0].deadline == "2026-09-28"
    assert len(blk_res.action_items) == 1
    assert "telemetry worker pods" in blk_res.action_items[0].description
    assert blk_res.action_items[0].deadline == "2026-09-24"

    # 2. ScopeAgent resets section context across different documents so prose fragments cannot become deliverables
    class _RagHit:
        def __init__(self, doc_id: str, fn: str, chunk_index: int, text: str) -> None:
            self.document_id = doc_id
            self.filename = fn
            self.chunk_id = f"{doc_id}-{chunk_index}"
            self.chunk_index = chunk_index
            self.text = text
            self.metadata = {"filename": fn, "document_id": doc_id}
            self.similarity = 0.9

    class _CrossDocRag:
        def search(self, *args, **kwargs):
            return [
                _RagHit(
                    "doc-1",
                    "project_proposal.txt",
                    0,
                    "## Expected Deliverables\n- Deliverable 1: Cloud Telemetry Pipeline (Owner: Alice Chen, Deadline: 2026-08-15, Status: completed)",
                ),
                _RagHit(
                    "doc-2",
                    "progress_report.docx",
                    0,
                    "spikes exceeding 1200ms.",
                ),
            ]

    scope_res = ScopeAgent(rag_service=_CrossDocRag()).analyze(query="deliverables")
    deliv_names = [d.name for d in scope_res.expected_deliverables]
    assert "Cloud Telemetry Pipeline" in deliv_names
    assert not any("1200ms" in name for name in deliv_names)

    # 3. Corroborating baseline docs against same forecast consolidate cleanly without duplicate CONF rows
    ms_scope = ScopeAnalysisResult(
        project_title="Consolidation Check",
        expected_deliverables=[
            DeliverableItem(
                deliverable_id="DEL-1",
                name="Telemetry Ingestion Pipeline",
                owner="Alice Chen",
                deadline="2026-08-15",
                status="completed",
                evidence=[SourceEvidence(filename="progress_report.docx", snippet="DEL-1 owner Alice Chen.")],
            ),
            DeliverableItem(
                deliverable_id="DEL-2",
                name="Cloud Telemetry Ingestion Pipeline",
                owner="Alice Chen",
                deadline="2026-08-15",
                status="in_progress",
                evidence=[SourceEvidence(filename="project_proposal.txt", snippet="DEL-2 owner Alice Chen.")],
            ),
        ],
    )
    blk_owner = BlockerAnalysisResult(
        blockers=[
            BlockerItem(
                blocker_id="BLK-001",
                title="Ingestion Pipeline Blocked",
                description="Waiting on SecOps approval.",
                assigned_owner="Bob Martinez",
                status="active",
                affected_activities=["Telemetry Ingestion Pipeline"],
                supporting_evidence=[SourceEvidence(filename="meeting_notes.txt", snippet="BLK-001 Bob Martinez.")],
            )
        ]
    )
    bundle = documentation_agent.generate(scope_result=ms_scope, blocker_result=blk_owner)
    owner_conflicts = [c for c in bundle.conflicting_evidence if c.conflict_type == "owner_mismatch"]
    assert len(owner_conflicts) == 1
    assert {"progress_report.docx", "project_proposal.txt", "meeting_notes.txt"}.issubset(
        {ev.filename for ev in owner_conflicts[0].evidence}
    )


def test_user_stories_and_standalone_completed_work_report(
    orchestrator: AgentOrchestratorService,
    documentation_agent: DocumentationAgent,
    sample_project_text: str,
):
    report = orchestrator.analyze_project(
        MultiAgentAnalysisRequest(
            query="Generate user stories and completed work",
            text=sample_project_text,
            filename="ecap_charter.txt",
        )
    )

    bundle = documentation_agent.generate(report)

    assert bundle.requested_document_types == [
        "scope",
        "risk_register",
        "action_items",
        "status_report",
        "user_stories",
        "completed_work",
    ]
    assert bundle.user_stories is not None
    assert bundle.user_stories.total_stories >= 2
    assert "# User Stories:" in bundle.user_stories.markdown
    for story in bundle.user_stories.stories:
        assert story.user_story.startswith("As a ")
        assert "so that" in story.user_story
        # Acceptance criteria are either sourced from verified date/owner or explicitly left empty/not_specified
        if not story.acceptance_criteria:
            assert story.acceptance_criteria_status == "not_specified"

    assert bundle.completed_work_report is not None
    assert bundle.completed_work_report.total_completed >= 1
    assert "# Completed Work Report:" in bundle.completed_work_report.markdown
    assert any("Identity Provider Setup" in item.title for item in bundle.completed_work_report.items)

    # Selective generation with only user_stories & completed_work works without generating other 4 docs
    subset = documentation_agent.generate(
        report,
        document_types=["user_stories", "completed_work"],
    )
    assert subset.scope_document is None
    assert subset.risk_register is None
    assert subset.action_item_report is None
    assert subset.status_report is None
    assert subset.user_stories is not None
    assert subset.completed_work_report is not None


def test_user_stories_no_objective_repetition_derived_roles_and_provenance_distinction(
    orchestrator: AgentOrchestratorService,
    documentation_agent: DocumentationAgent,
):
    from app.agents.agent_utils import normalize_content_key
    from app.models.documentation_models import DocumentationGenerationRequest

    ecap_corpus = (
        "Project Title: Enterprise Cloud Analytics Platform (ECAP)\n"
        "Document Type: Official Project Charter & Architecture Specification\n"
        "1. Project Objectives:\n"
        "- Build a real-time event-driven telemetry pipeline processing 50,000 events/second.\n"
        "- Implement zero-trust role-based access control (RBAC) gateway for API clients.\n"
        "- Provide real-time operational risk intelligence dashboards for executive leadership.\n"
        "- Enable automated streaming synchronization into Snowflake warehouse.\n"
        "In-Scope:\n"
        "- Kubernetes clusters\n"
        "- Kafka streaming\n"
        "3. Key Expected Deliverables and Milestones:\n"
        "- Deliverable 1: Cloud Telemetry Pipeline (Owner: Alice Chen, Deadline: 2026-08-15)\n"
        "- Deliverable 2: Unified RBAC Gateway (Owner: Bob Martinez, Deadline: 2026-09-30)\n"
        "- Milestone 1: Architectural Foundation (Target Date: 2026-08-30, Owner: Alice Chen)\n"
        "Team Responsibilities:\n"
        "- Alice Chen: Project Lead\n"
        "- Bob Martinez: Security Lead\n"
        "Task ID,Task Name,Deliverable,Owner,Priority,Status,Deadline,Dependencies,Notes\n"
        "TSK-101,Deploy Kafka Ingestion Brokers,Cloud Telemetry Pipeline,Alice Chen,High,Completed,2026-08-10,None,Done\n"
        "TSK-102,Configure RBAC OAuth Gateway,Unified RBAC Gateway,Bob Martinez,Critical,In progress,2026-09-28,SecOps,Blocked\n"
    )

    # 1. Existing-report mode preserves TSK-101 Completed Work without changing BlockerAgent action_items
    report = orchestrator.analyze_project(
        MultiAgentAnalysisRequest(text=ecap_corpus, filename="unified_project_corpus.txt")
    )
    assert all(a.current_status != "Completed" for a in report.blocker_analysis.action_items)
    assert any(ct.item_id == "TSK-101" for ct in report.completed_tasks)

    bundle = orchestrator.generate_documentation(DocumentationGenerationRequest(report=report))
    assert bundle.completed_work_report is not None
    assert bundle.completed_work_report.total_completed == 1
    assert bundle.completed_work_report.items[0].item_id == "TSK-101"
    assert bundle.completed_work_report.items[0].evidence_status == "extracted"
    assert len(bundle.status_report.completed_work) == 1

    # 2. Objective stories never repeat the same phrase in both "I want" and "so that"
    stories = bundle.user_stories.stories
    assert len(stories) >= 8
    for s in stories:
        assert "I want to " in s.user_story and ", so that " in s.user_story
        want_part, so_that_part = s.user_story.split(", so that ", 1)
        assert normalize_content_key(want_part) != normalize_content_key(so_that_part)

    obj_stories = [s for s in stories if s.source_type == "objective"]
    assert len(obj_stories) == 4
    # First objective must NOT reuse itself in 'so that'
    assert "so that the team can build a real-time event-driven telemetry pipeline" not in obj_stories[0].user_story.lower()
    # Derived objective stories keep role_source distinguished, contextual roles, and never invent owners/dates/AC
    assert len({s.role for s in obj_stories}) >= 3
    for s in obj_stories:
        assert s.role_source == "derived_stakeholder"
        assert s.owner == "Unassigned"
        assert s.target_date == "Not specified"
        assert s.acceptance_criteria == []
        assert s.acceptance_criteria_status == "not_specified"
        assert s.evidence_status == "extracted"
        assert any(ev.snippet and ev.filename == "unified_project_corpus.txt" for ev in s.supporting_evidence)

    # Deliverable stories preserve explicit_responsibility & aligned RBAC objective
    deliv_stories = {s.title: s for s in stories if s.source_type == "deliverable"}
    assert deliv_stories["Cloud Telemetry Pipeline"].role == "Project Lead"
    assert deliv_stories["Cloud Telemetry Pipeline"].role_source == "explicit_responsibility"
    assert deliv_stories["Unified RBAC Gateway"].role == "Security Lead"
    assert deliv_stories["Unified RBAC Gateway"].role_source == "explicit_responsibility"
    assert "role-based access control" in deliv_stories["Unified RBAC Gateway"].user_story.lower()

    # 3. Provenance helper & Markdown strictly separate verified snippets vs document references vs unverified
    doc_ref_only_scope = ScopeAnalysisResult(
        project_title="Doc Ref Check",
        source_documents=["charter_only.pdf"],
        expected_deliverables=[
            DeliverableItem(
                deliverable_id="DEL-9",
                name="Audit Service",
                owner="Unknown",
                deadline="Not specified",
                status="unknown",
                evidence=[SourceEvidence(filename="charter_only.pdf", snippet="")],
            ),
            DeliverableItem(
                deliverable_id="DEL-10",
                name="Verified Module",
                owner="Unassigned",
                deadline="Not specified",
                evidence=[SourceEvidence(filename="charter_only.pdf", snippet="Deliverable: Verified Module")],
            ),
        ],
    )
    prov_bundle = documentation_agent.generate(scope_result=doc_ref_only_scope)
    assert "Doc ref only (no snippet): charter_only.pdf" in prov_bundle.scope_document.markdown
    assert "Verified snippet: charter_only.pdf" in prov_bundle.scope_document.markdown
    assert "| DEL-001 | Audit Service | Unknown | Not specified | Not specified |" in prov_bundle.scope_document.markdown
    prov_stories = {s.related_item_id: s for s in prov_bundle.user_stories.stories}
    assert prov_stories["DEL-001"].evidence_status == "document_level"
    assert prov_stories["DEL-002"].evidence_status == "extracted"


def test_scope_timeline_separation_risk_register_source_vs_derived_and_zero_completed(
    orchestrator: AgentOrchestratorService,
    documentation_agent: DocumentationAgent,
):
    from app.models.documentation_models import DocumentationGenerationRequest

    charter_without_completed = (
        "Project Title: Atlas Migration\n"
        "Version: 1.0 | Date: 2026-06-01\n"
        "Objectives:\n"
        "- Migrate core billing schemas with zero downtime.\n"
        "Expected Deliverables:\n"
        "- Deliverable 1: Billing Schema Cutover (Owner: Priya Nair, Deadline: 2026-08-15)\n"
        "- Deliverable 2: API Compatibility Layer (Owner: Unassigned, Deadline: 2026-12-10)\n"
        "Milestones:\n"
        "- Milestone 1: Dry Run Complete (Target Date: 2026-09-30, Owner: Priya Nair)\n"
        "Risks:\n"
        "- Risk: Database lock contention during cutover.\n"
    )
    report = orchestrator.analyze_project(
        MultiAgentAnalysisRequest(text=charter_without_completed, filename="atlas_charter.pdf")
    )
    bundle = orchestrator.generate_documentation(DocumentationGenerationRequest(report=report))

    # 1. Explicit project start/end never inferred; deliverable/milestone window shown separately
    assert bundle.scope_document.start_date == "Not specified"
    assert bundle.scope_document.end_date == "Not specified"
    assert bundle.scope_document.deliverable_milestone_date_range == "2026-08-15 to 2026-12-10"
    assert "Explicit project-level Start/End dates" in bundle.scope_document.timeline_note
    assert "Explicit Project Start / End Dates:** Not specified to Not specified" in bundle.scope_document.markdown
    assert "Deliverable & Milestone Target Window:** 2026-08-15 to 2026-12-10" in bundle.scope_document.markdown
    assert any("not inferred" in g.lower() for g in bundle.scope_document.missing_information)

    # 2. Risk Register & Status Report distinguish source values from derived status
    assert bundle.risk_register.total_risks >= 1
    r0 = bundle.risk_register.entries[0]
    assert r0.likelihood == "Not specified"
    assert r0.source_status == "Not specified"
    assert r0.derived_status in {"Open", "Blocked"}
    assert "Source Status:" in bundle.status_report.markdown
    assert "Derived Status:" in bundle.status_report.markdown

    # 3. Completed Work Report remains 0 when nothing is marked Completed (with explanation)
    assert bundle.completed_work_report.total_completed == 0
    assert bundle.completed_work_report.items == []
    assert any("marked Completed" in m for m in bundle.completed_work_report.missing_information)
    assert bundle.status_report.completed_work == []


def test_cross_document_duplicate_deliverables_and_milestones_consolidated_with_conflicts(
    documentation_agent: DocumentationAgent,
):
    scope_res = ScopeAnalysisResult(
        project_title="Multi-Source Consolidation",
        source_documents=["project_proposal.txt", "progress_report.docx", "project_charter.pdf"],
        expected_deliverables=[
            DeliverableItem(
                deliverable_id="DEL-001",
                name="Cloud Telemetry Ingestion Pipeline",
                owner="Alice Chen",
                deadline="2026-08-15",
                status="in_progress",
                evidence=[SourceEvidence(filename="project_proposal.txt", snippet="Deliverable 1: Cloud Telemetry Ingestion Pipeline")],
            ),
            DeliverableItem(
                deliverable_id="DEL-005",
                name="Telemetry Ingestion Pipeline",
                owner="Alice Chen",
                deadline="2026-08-15",
                status="completed",
                evidence=[SourceEvidence(filename="progress_report.docx", snippet="Telemetry Ingestion Pipeline | Completed")],
            ),
            DeliverableItem(
                deliverable_id="DEL-007",
                name="Cloud Telemetry Pipeline",
                owner="Alice Chen",
                deadline="2026-08-15",
                status="unknown",
                evidence=[SourceEvidence(filename="project_charter.pdf", snippet="Deliverable 1: Cloud Telemetry Pipeline")],
            ),
            DeliverableItem(
                deliverable_id="DEL-009",
                name="Real-Time Dashboard",
                owner="Carol Vance",
                deadline="Not specified",
                status="unknown",
                evidence=[SourceEvidence(filename="project_charter.pdf", snippet="Deliverable 3: Real-Time Dashboard")],
            ),
            DeliverableItem(
                deliverable_id="DEL-003",
                name="Real-Time Executive Dashboard",
                owner="Carol Vance",
                deadline="2026-11-20",
                status="pending",
                evidence=[SourceEvidence(filename="project_proposal.txt", snippet="Deliverable 3: Real-Time Executive Dashboard")],
            ),
        ],
        milestones=[
            MilestoneItem(
                milestone_id="MLS-001",
                name="Milestone 2: Security Sign-off & Warehouse Integration",
                target_date="2026-10-15",
                owner="Bob Martinez",
                status="pending",
                evidence=[SourceEvidence(filename="project_proposal.txt", snippet="Milestone 2 pending")],
            ),
            MilestoneItem(
                milestone_id="MLS-005",
                name="Milestone 2: Security Sign-off",
                target_date="2026-10-15",
                owner="Bob Martinez",
                status="delayed",
                evidence=[SourceEvidence(filename="progress_report.docx", snippet="Milestone 2 delayed")],
            ),
        ],
    )

    bundle = documentation_agent.generate(scope_result=scope_res)

    # 5 raw deliverables consolidate to 2 canonical deliverables with merged evidence
    assert len(bundle.scope_document.deliverables) == 2
    telemetry = bundle.scope_document.deliverables[0]
    assert {ev.filename for ev in telemetry.evidence} == {
        "project_proposal.txt",
        "progress_report.docx",
        "project_charter.pdf",
    }
    dashboard = bundle.scope_document.deliverables[1]
    assert dashboard.deadline == "2026-11-20"
    assert any("differing status values" in m for m in bundle.scope_document.missing_information)

    # 2 raw Milestone 2 records consolidate cleanly to 1 in Scope & Status, while conflict stays preserved
    assert len(bundle.scope_document.milestones) == 1
    assert len(bundle.status_report.milestones) == 1
    assert {ev.filename for ev in bundle.scope_document.milestones[0].evidence} == {
        "project_proposal.txt",
        "progress_report.docx",
    }
    assert any(c.conflict_type == "status_mismatch" for c in bundle.conflicting_evidence)
    assert any("Past-due targets" in m for m in bundle.scope_document.missing_information)


def test_documentation_quality_owner_truncation_action_dedup_and_user_story_grammar(
    documentation_agent: DocumentationAgent,
) -> None:
    """Verify Risk owner ellipsis guards, duplicate action consolidation, and clean User Story verbs."""
    scope_res = ScopeAnalysisResult(
        project_title="Enterprise Cloud Analytics Platform (ECAP)",
        objectives=[
            "Achieve sub-second query latency for executive operational metrics and analytics dashboards",
            "Modernize enterprise telemetry and analytics data pipeline across multi-region cloud infrastructure",
            "Eliminate legacy batch processing bottlenecks and enable near-real-time streaming analytics",
        ],
        expected_deliverables=[
            DeliverableItem(
                deliverable_id="DEL-004",
                name="Automated Data Warehouse Sync",
                owner="David Kim",
                deadline="2026-12-01",
                status="pending",
            )
        ],
    )
    risk_res = RiskAnalysisResult(
        overall_risk_level="Critical",
        risks=[
            # Clipped snippet ends with "...Owner: Bob Ma..." -> must NOT truncate to "Bob Ma"
            RiskItem(
                risk_id="RSK-001",
                title="Milestone 2 schedule delay",
                description="Milestone 2 delayed 3 weeks.",
                category="Schedule",
                severity="High",
                owner="Bob Martinez",
                potential_impact="Schedule slip",
                suggested_mitigation="Escalate SecOps approvals",
                recommended_priority="High",
                supporting_evidence=[
                    SourceEvidence(
                        filename="progress_report.docx",
                        snippet="Milestone 2 delayed by 3 weeks (Risk ID: RSK-001, Owner: Bob Ma...",
                    )
                ],
            ),
            # Clipped snippet "...Owner: Unas..." alongside explicit "Owner: Unassigned" -> must stay "Unassigned"
            RiskItem(
                risk_id="RSK-007",
                title="Database migration scripts failing on staging",
                description="Migration tests failing on staging cluster.",
                category="Bottleneck",
                severity="Critical",
                owner="Unassigned",
                affected_milestone_or_deliverable="Automated Data Warehouse Sync",
                potential_impact="Staging halted",
                suggested_mitigation="Align schema syntax",
                recommended_priority="Critical",
                supporting_evidence=[
                    SourceEvidence(
                        filename="meeting_notes.txt",
                        snippet="Blocker 2: Database migration scripts failing (Owner: Unassigned; Risk ID: RSK-007).",
                    ),
                    SourceEvidence(
                        filename="progress_report.docx",
                        snippet="Data migration risk: Database migration scripts failing (Risk ID: RSK-007, Owner: Unas...",
                    ),
                ],
            ),
        ],
    )
    blocker_res = BlockerAnalysisResult(
        action_items=[
            # Exact duplicate across two sources -> merge evidence and retain owner/deadline/status
            ActionItem(
                action_id="ACT-001",
                description="Configure RBAC OAuth Gateway",
                assigned_person="Unassigned",
                deadline="Not specified",
                priority="Medium",
                current_status="Pending",
                supporting_evidence=[SourceEvidence(filename="meeting_notes.txt", snippet="Configure RBAC OAuth Gateway")],
            ),
            ActionItem(
                action_id="ACT-002",
                description="Configure RBAC OAuth Gateway",
                assigned_person="Bob Martinez",
                deadline="2026-09-28",
                priority="Critical",
                current_status="In progress",
                supporting_evidence=[SourceEvidence(filename="task_list.csv", snippet="TSK-102,Configure RBAC OAuth Gateway")],
            ),
            # Distinct action item -> must NOT merge with Configure RBAC OAuth Gateway
            ActionItem(
                action_id="ACT-003",
                description="Submit SecOps compliance exception ticket",
                assigned_person="Bob Martinez",
                deadline="2026-09-20",
                priority="Critical",
                current_status="Pending",
                supporting_evidence=[SourceEvidence(filename="meeting_notes.txt", snippet="Submit SecOps compliance exception ticket")],
            ),
        ]
    )

    bundle = documentation_agent.generate(
        scope_result=scope_res,
        risk_result=risk_res,
        blocker_result=blocker_res,
    )

    # 1. Risk owners: full "Bob Martinez" and explicit "Unassigned" (never "Bob Ma" or "Unas")
    risks_by_id = {r.risk_id: r for r in bundle.risk_register.entries}
    assert risks_by_id["RSK-001"].owner == "Bob Martinez"
    assert risks_by_id["RSK-001"].owner_source == "explicit_source"
    assert risks_by_id["RSK-007"].owner == "Unassigned"
    assert risks_by_id["RSK-007"].owner_source == "unassigned"

    # 2. Action items: 3 raw -> 2 consolidated (duplicate merged, distinct kept)
    actions = bundle.action_item_report.action_items
    assert len(actions) == 2
    assert bundle.action_item_report.total_actions == 2
    merged = actions[0]
    assert merged.assigned_person == "Bob Martinez"
    assert merged.deadline == "2026-09-28"
    assert merged.priority == "Critical"
    assert merged.current_status == "In progress"
    assert {ev.filename for ev in merged.supporting_evidence} == {"meeting_notes.txt", "task_list.csv"}

    # 3. User stories: 1 deliverable + 3 objectives = 4 stories; no "achieve achieve", "achieve modernize", or "achieve eliminate"
    story_texts = [s.user_story for s in bundle.user_stories.stories]
    assert len(story_texts) == 4
    for txt in story_texts:
        assert "achieve achieve" not in txt.lower()
        assert "achieve modernize" not in txt.lower()
        assert "achieve eliminate" not in txt.lower()
    assert any("I want to achieve sub-second query latency" in t for t in story_texts)
    assert any("I want to modernize enterprise telemetry" in t for t in story_texts)
    assert any("I want to eliminate legacy batch processing bottlenecks" in t for t in story_texts)


def test_warehouse_sync_user_stories_do_not_inherit_rbac_objectives(
    documentation_agent: DocumentationAgent,
) -> None:
    """Verify warehouse/Snowflake stories map to warehouse sync outcomes rather than unrelated RBAC objectives."""
    scope_res = ScopeAnalysisResult(
        project_title="Enterprise Cloud Analytics Platform (ECAP)",
        objectives=[
            "Implement unified zero-trust role-based access control (RBAC) across all data warehouse assets",
            "Enable automated streaming synchronization into Snowflake warehouse",
        ],
        in_scope=[
            "Unified OAuth2 and RBAC security gateway module",
            "Automated data warehouse synchronization with Snowflake",
        ],
        expected_deliverables=[
            DeliverableItem(
                deliverable_id="DEL-002",
                name="Unified RBAC Security Gateway",
                owner="Bob Martinez",
                deadline="2026-09-30",
                status="pending",
                evidence=[SourceEvidence(filename="project_charter.pdf", snippet="Deliverable 2: Unified RBAC Security Gateway")],
            ),
            DeliverableItem(
                deliverable_id="DEL-004",
                name="Automated Data Warehouse Sync",
                owner="David Kim",
                deadline="2026-12-01",
                status="pending",
                evidence=[SourceEvidence(filename="project_charter.pdf", snippet="Deliverable 4: Automated Data Warehouse Sync")],
            ),
        ],
    )

    bundle = documentation_agent.generate(scope_result=scope_res)
    stories_by_title = {s.title: s for s in bundle.user_stories.stories}

    # Warehouse deliverable & Snowflake in-scope stories must NOT inherit RBAC phrasing
    wh_deliverable = stories_by_title["Automated Data Warehouse Sync"]
    assert "rbac" not in wh_deliverable.user_story.lower()
    assert "role-based access control" not in wh_deliverable.user_story.lower()
    assert "warehouse" in wh_deliverable.user_story.lower()
    assert "synchronization" in wh_deliverable.user_story.lower()
    assert wh_deliverable.owner == "David Kim"
    assert wh_deliverable.target_date == "2026-12-01"
    assert wh_deliverable.evidence_status == "extracted"

    snowflake_scope = stories_by_title["Automated data warehouse synchronization with Snowflake"]
    assert "rbac" not in snowflake_scope.user_story.lower()
    assert "role-based access control" not in snowflake_scope.user_story.lower()
    assert "snowflake" in snowflake_scope.user_story.lower()
    assert "warehouse" in snowflake_scope.user_story.lower()
    assert "analytical datasets" in snowflake_scope.user_story.lower()
    assert snowflake_scope.role_source == "derived_stakeholder"
    assert snowflake_scope.owner == "Unassigned"
    assert snowflake_scope.target_date == "Not specified"

    # RBAC stories continue to describe RBAC accurately
    rbac_deliverable = stories_by_title["Unified RBAC Security Gateway"]
    assert "rbac" in rbac_deliverable.user_story.lower() or "role-based access control" in rbac_deliverable.user_story.lower()
    rbac_scope = stories_by_title["Unified OAuth2 and RBAC security gateway module"]
    assert "rbac" in rbac_scope.user_story.lower() or "role-based access control" in rbac_scope.user_story.lower()


def test_documentation_agent_exposes_cross_source_variances_without_inventing_resolutions() -> None:
    """Explicit cross-source conflict statements must be preserved with both sources and a verification note."""
    scope_res = ScopeAnalysisResult(project_title="Enterprise Banking Platform", source_documents=["01_project_charter.pdf", "08_monthly_progress_report.pdf", "16_change_request_register.txt"])
    chunks = [
        DocumentChunkContext(
            document_id="doc-ch",
            filename="01_project_charter.pdf",
            chunk_id="c-ch",
            text="DEL-02 DB2 Dual-Write Shadow Migration planned completion 2026-11-30 with MS-02 Parity Sign-Off.",
        ),
        DocumentChunkContext(
            document_id="doc-rep",
            filename="08_monthly_progress_report.pdf",
            chunk_id="c-rep",
            text="DEL-02 is Overdue / Blocked due to EBCDIC checksum mismatches; revised forecast 2027-01-25.",
        ),
        DocumentChunkContext(
            document_id="doc-cr",
            filename="16_change_request_register.txt",
            chunk_id="c-cr",
            text=(
                "## Documented Cross-Source Variances / Conflicts\n"
                "- DEL-02 Dual-Write Shadow Migration Completion Date & Status — "
                "01_project_charter.pdf (Baseline v1.0, 2026-05-08) says: planned completion 2026-11-30 with MS-02 Parity Sign-Off. | "
                "08_monthly_progress_report.pdf (2026-12-21) says: DEL-02 is Overdue / Blocked with revised forecast 2027-01-25.\n"
            ),
        ),
    ]
    agent = DocumentationAgent()
    bundle = agent.generate(scope_result=scope_res, chunks=chunks)
    assert len(bundle.conflicting_evidence) >= 1
    cf = bundle.conflicting_evidence[0]
    assert cf.source_a == "01_project_charter.pdf"
    assert cf.source_b == "08_monthly_progress_report.pdf"
    assert "2026-11-30" in cf.statement_a
    assert "2027-01-25" in cf.statement_b
    assert "verification" in cf.resolution_note.lower()
    assert any(ev.filename == "01_project_charter.pdf" for ev in cf.evidence)
    assert any(ev.filename == "08_monthly_progress_report.pdf" for ev in cf.evidence)


def test_risk_register_extracts_numeric_probability_and_distinguishes_mitigation_source() -> None:
    """Numeric 1-5 Probability maps cleanly, missing stays Not specified, and source vs AI mitigations are labeled."""
    scope_res = ScopeAnalysisResult(project_title="ECAP Audit", source_documents=["progress_report.docx", "notes.txt"])
    risk_res = RiskAnalysisResult(
        overall_risk_level="High",
        risks=[
            RiskItem(
                risk_id="RSK-004",
                title="Frontend understaffing",
                description="Resource constraint: Frontend team is understaffed (Probability: 4, Impact: 3; Mitigation: Reallocate UI engineers).",
                category="Resource",
                severity="High",
                probability=4,
                potential_impact="Delays UI delivery.",
                suggested_mitigation="Prioritize critical dashboard widgets and allocate additional frontend engineering capacity.",
                recommended_priority="High",
                supporting_evidence=[SourceEvidence(filename="progress_report.docx", snippet="Probability: 4, Impact: 3; Mitigation: Reallocate UI engineers")],
            ),
            RiskItem(
                risk_id="RSK-099",
                title="Unscored compliance gap",
                description="Compliance sign-off pending external review.",
                category="Dependency",
                severity="High",
                potential_impact="Delays release.",
                suggested_mitigation="Schedule early compliance pre-review.",
                recommended_priority="High",
                supporting_evidence=[SourceEvidence(filename="notes.txt", snippet="Compliance sign-off pending external review.")],
            ),
        ],
        source_documents=["progress_report.docx", "notes.txt"],
    )

    bundle = DocumentationAgent().generate(scope_result=scope_res, risk_result=risk_res, document_types=["risk_register"])
    entries = {e.risk_id: e for e in bundle.risk_register.entries}

    assert entries["RSK-004"].likelihood == "4/5 (High)"
    assert entries["RSK-004"].mitigation == "Reallocate UI engineers"
    assert entries["RSK-004"].mitigation_source == "source_supported"
    assert entries["RSK-004"].ai_recommended_mitigation == (
        "Prioritize critical dashboard widgets and allocate additional frontend engineering capacity."
    )

    assert entries["RSK-099"].likelihood == "Not specified"
    assert entries["RSK-099"].mitigation == "Schedule early compliance pre-review."
    assert entries["RSK-099"].mitigation_source == "ai_generated"
    assert entries["RSK-099"].ai_recommended_mitigation is None

    assert "[Source-supported] Reallocate UI engineers" in bundle.risk_register.markdown
    assert "[AI-generated recommendation] Schedule early compliance pre-review." in bundle.risk_register.markdown


def test_user_stories_keep_explicit_job_roles_avoid_generic_pipeline_mismatch_and_trace_exact_source() -> None:
    """Secondary role=None responsibilities must not overwrite job titles, Deployment Pipeline must not claim 50k telemetry, and chunks trace exact files."""
    from app.models.agent_models import TeamResponsibility

    scope_res = ScopeAnalysisResult(
        project_title="Enterprise Cloud Analytics Platform (ECAP)",
        objectives=[
            "Build a real-time event-driven telemetry pipeline processing 50,000 events/second.",
            "Implement unified zero-trust role-based access control (RBAC) across all data warehouse assets.",
        ],
        expected_deliverables=[
            DeliverableItem(deliverable_id="DEL-001", name="Cloud Telemetry Ingestion Pipeline", owner="Priya Nair", deadline="2026-08-15", status="completed"),
            DeliverableItem(deliverable_id="DEL-008", name="Deployment Pipeline", owner="Rahul Sharma", deadline="2026-10-08", status="in_progress"),
        ],
        team_responsibilities=[
            TeamResponsibility(person="Priya Nair", role="Project Lead", role_or_person="Priya Nair", responsibility="Project Lead"),
            TeamResponsibility(person="Priya Nair", role=None, role_or_person="Priya Nair", responsibility="ingestion pipeline and streaming architecture"),
            TeamResponsibility(person="Rahul Sharma", role="DevOps Lead", role_or_person="Rahul Sharma", responsibility="DevOps Lead"),
        ],
        evidence_snippets=[
            SourceEvidence(filename="project_charter.pdf", snippet="zero-trust OAuth2 RBAC Security Gateway and data pipeline assets."),
        ],
        source_documents=["project_charter.pdf", "project_proposal.txt", "task_list.csv"],
    )
    chunks = [
        DocumentChunkContext(
            document_id="doc-prop",
            filename="project_proposal.txt",
            chunk_id="c-prop",
            text="## Objectives\n- Implement unified zero-trust role-based access control (RBAC) across all data warehouse assets.\n",
        ),
    ]

    bundle = DocumentationAgent().generate(scope_result=scope_res, chunks=chunks, document_types=["user_stories"])
    stories = {s.title: s for s in bundle.user_stories.stories}

    telemetry = stories["Cloud Telemetry Ingestion Pipeline"]
    assert telemetry.role == "Project Lead"
    assert not telemetry.user_story.startswith("As a Priya Nair")

    deploy = stories["Deployment Pipeline"]
    assert deploy.role == "DevOps Lead"
    assert "50,000 events/second" not in deploy.user_story

    warehouse_rbac = stories["Implement unified zero-trust role-based access control (RBAC) across all data warehouse assets"]
    assert any(ev.filename == "project_proposal.txt" for ev in warehouse_rbac.supporting_evidence)
    assert all(ev.filename == "project_proposal.txt" for ev in warehouse_rbac.supporting_evidence)

