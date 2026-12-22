"""Tests for Milestone 3 Phase 1: Explainable Multi-Dimensional Project Health Scoring."""

import math

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models.agent_models import (
    ActionItem,
    BlockerAnalysisResult,
    BlockerItem,
    DelayedActivity,
    DelayedMilestoneForecast,
    DeliverableItem,
    DependencyGap,
    HealthBreakdown,
    HealthDimensionScore,
    MilestoneItem,
    MultiAgentAnalysisRequest,
    PendingDecision,
    ProjectIntelligenceReport,
    RiskAnalysisResult,
    RiskItem,
    ScopeAnalysisResult,
    UnresolvedIssue,
)
from app.services.agent_orchestrator import AgentOrchestratorService


def _make_complete_scope() -> ScopeAnalysisResult:
    return ScopeAnalysisResult(
        project_title="Enterprise Cloud Analytics Platform",
        objectives=[
            "Build a real-time event-driven telemetry pipeline.",
            "Implement zero-trust RBAC gateway for API clients.",
        ],
        in_scope=["Kubernetes clusters", "Kafka streaming", "Snowflake sync"],
        out_of_scope=["Legacy mainframe hardware", "Native mobile apps"],
        expected_deliverables=[
            DeliverableItem(
                deliverable_id="DEL-001",
                name="Cloud Telemetry Pipeline",
                owner="Alice Chen",
                deadline="2026-08-15",
                target_date="2026-08-15",
                status="completed",
            ),
            DeliverableItem(
                deliverable_id="DEL-002",
                name="Unified RBAC Gateway",
                owner="Bob Martinez",
                deadline="2026-09-30",
                target_date="2026-09-30",
                status="in_progress",
            ),
            DeliverableItem(
                deliverable_id="DEL-003",
                name="Real-Time Dashboard",
                owner="Carol Vance",
                deadline="2026-11-20",
                target_date="2026-11-20",
                status="pending",
            ),
        ],
        milestones=[
            MilestoneItem(
                milestone_id="MLS-001",
                name="Architectural Foundation",
                target_date="2026-08-30",
                owner="Alice Chen",
                status="completed",
            ),
            MilestoneItem(
                milestone_id="MLS-002",
                name="Security Sign-off",
                target_date="2026-10-15",
                owner="Bob Martinez",
                status="in_progress",
            ),
            MilestoneItem(
                milestone_id="MLS-003",
                name="Production Rollout",
                target_date="2026-12-10",
                owner="David Kim",
                status="pending",
            ),
        ],
        pending_deliverables=[],
        confidence_score=0.95,
    )


def test_high_scope_completeness_produces_strong_scope_clarity_score() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)
    scope_res = _make_complete_scope()

    dim = orchestrator._calculate_scope_clarity(scope_res)

    assert isinstance(dim, HealthDimensionScore)
    assert dim.name == "Scope Clarity"
    assert dim.score == 100
    assert dim.status == "Healthy"
    assert len(dim.positive_factors) >= 5
    assert dim.negative_factors == []
    assert "100/100" in dim.explanation


def test_missing_objectives_and_deliverables_reduce_scope_clarity() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)
    complete_dim = orchestrator._calculate_scope_clarity(_make_complete_scope())

    incomplete_scope = ScopeAnalysisResult(
        project_title="Partial Project",
        objectives=[],
        goals=[],
        in_scope=["Core API"],
        out_of_scope=[],
        expected_deliverables=[],
        milestones=[
            MilestoneItem(
                milestone_id="MLS-001",
                name="Alpha",
                target_date="Not specified",
                owner="Unknown",
            )
        ],
        confidence_score=0.50,
    )
    incomplete_dim = orchestrator._calculate_scope_clarity(incomplete_scope)

    assert incomplete_dim.score < complete_dim.score
    assert incomplete_dim.score < 50
    assert any("objectives" in f.lower() for f in incomplete_dim.negative_factors)
    assert any("deliverables" in f.lower() for f in incomplete_dim.negative_factors)
    assert "Gaps:" in incomplete_dim.explanation


def test_high_schedule_risk_reduces_timeline_health() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)
    clean_timeline = orchestrator._calculate_timeline_risk(
        RiskAnalysisResult(overall_risk_level="Low", risks=[], confidence_score=0.9)
    )

    high_risk_res = RiskAnalysisResult(
        overall_risk_level="Critical",
        risks=[
            RiskItem(
                risk_id="RSK-001",
                title="Milestone 2 overdue by 3 weeks",
                description="Milestone 2 missed deadline due to security approval backlog.",
                category="Schedule",
                severity="Critical",
                affected_milestone_or_deliverable="Milestone 2",
                potential_impact="Endangers final launch date.",
                suggested_mitigation="Escalate security approvals.",
                recommended_priority="Critical",
            ),
            RiskItem(
                risk_id="RSK-002",
                title="Target completion date slipping into November",
                description="Target completion date of 2026-10-15 is slipping.",
                category="Schedule",
                severity="High",
                affected_milestone_or_deliverable="Milestone 3",
                potential_impact="Delays Q4 rollout.",
                suggested_mitigation="Rebaseline schedule.",
                recommended_priority="High",
            ),
        ],
        schedule_risks_count=2,
        confidence_score=0.92,
    )
    risky_timeline = orchestrator._calculate_timeline_risk(high_risk_res)

    assert clean_timeline.score == 100
    assert risky_timeline.score < clean_timeline.score
    assert risky_timeline.score <= 65
    assert any("schedule risk" in f.lower() for f in risky_timeline.negative_factors)


def test_delayed_milestones_reduce_timeline_health() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)
    baseline = orchestrator._calculate_timeline_risk(
        RiskAnalysisResult(overall_risk_level="Low", risks=[], confidence_score=0.9)
    )

    delayed_risk_res = RiskAnalysisResult(
        overall_risk_level="High",
        risks=[],
        delayed_milestones_forecast=[
            DelayedMilestoneForecast(
                milestone_name="Milestone 2: Security Sign-off",
                actual_deadline="2026-10-15",
                predicted_delay_reason="Overdue pending SecOps review.",
                delay_severity="Critical",
                status_label="Overdue milestone",
            ),
            DelayedMilestoneForecast(
                milestone_name="Milestone 3: Production Rollout",
                actual_deadline="2026-12-10",
                predicted_delay_reason="At risk of slipping by 2 weeks.",
                delay_severity="High",
                status_label="Future predicted delay",
            ),
        ],
        confidence_score=0.88,
    )
    delayed_dim = orchestrator._calculate_timeline_risk(delayed_risk_res)

    assert delayed_dim.score < baseline.score
    assert any("delayed milestone" in f.lower() for f in delayed_dim.negative_factors)


def test_multiple_active_blockers_reduce_blocker_health() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)
    clean_blk = orchestrator._calculate_blocker_impact(
        BlockerAnalysisResult(blockers=[], action_items=[], confidence_score=0.9)
    )

    heavy_blk_res = BlockerAnalysisResult(
        blockers=[
            BlockerItem(
                blocker_id="BLK-001",
                title="SecOps OAuth approval blocked",
                description="Critical blocker halting ingestion pipeline.",
                status="active",
                severity="Critical",
                affected_activities=["Ingestion Pipeline", "RBAC Gateway"],
                related_risk_ids=["RSK-001"],
            ),
            BlockerItem(
                blocker_id="BLK-002",
                title="Staging database migration failure",
                description="Migration scripts failing on staging cluster.",
                status="active",
                severity="High",
                affected_activities=["Data Warehouse Sync"],
            ),
            BlockerItem(
                blocker_id="BLK-003",
                title="Staging cluster memory crashes",
                description="Worker pod OOM crashes halting integration tests.",
                status="active",
                severity="Critical",
                affected_activities=["Integration Testing"],
            ),
        ],
        confidence_score=0.90,
    )
    heavy_blk = orchestrator._calculate_blocker_impact(heavy_blk_res)

    assert clean_blk.score == 100
    assert heavy_blk.score < 50
    assert any("3 active blocker" in f.lower() for f in heavy_blk.negative_factors)


def test_unassigned_action_items_affect_blocker_health() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)
    assigned_only = orchestrator._calculate_blocker_impact(
        BlockerAnalysisResult(
            action_items=[
                ActionItem(
                    action_id="ACT-001",
                    description="Submit SecOps ticket",
                    assigned_person="Bob Martinez",
                    priority="High",
                )
            ],
            unassigned_action_items_count=0,
            confidence_score=0.9,
        )
    )
    with_unassigned = orchestrator._calculate_blocker_impact(
        BlockerAnalysisResult(
            action_items=[
                ActionItem(
                    action_id="ACT-001",
                    description="Submit SecOps ticket",
                    assigned_person="Bob Martinez",
                    priority="High",
                ),
                ActionItem(
                    action_id="ACT-002",
                    description="Fix staging schema script",
                    assigned_person="Unassigned",
                    priority="High",
                ),
                ActionItem(
                    action_id="ACT-003",
                    description="Clean stale staging accounts",
                    assigned_person="Unassigned",
                    priority="Low",
                ),
            ],
            unassigned_action_items_count=2,
            confidence_score=0.9,
        )
    )

    assert assigned_only.score == 100
    assert with_unassigned.score < assigned_only.score
    assert with_unassigned.score == 90
    assert any("2 unassigned action item" in f.lower() for f in with_unassigned.negative_factors)


def test_empty_or_missing_agent_results_are_handled_safely() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)

    # 1. Explicit None for all agent outputs
    breakdown_none = orchestrator._calculate_health_breakdown(None, None, None)
    assert isinstance(breakdown_none, HealthBreakdown)
    assert breakdown_none.scope_clarity.score == 0
    assert breakdown_none.timeline_risk.score == 50
    assert breakdown_none.blocker_impact.score == 50
    assert 10 <= breakdown_none.overall_score <= 99
    assert breakdown_none.classification in ("Healthy", "Needs Attention", "At Risk", "Critical")

    # 2. Failed/zero-confidence empty agent outputs (from orchestrator fallback)
    breakdown_failed = orchestrator._calculate_health_breakdown(
        ScopeAnalysisResult(confidence_score=0.0),
        RiskAnalysisResult(confidence_score=0.0, delivery_concerns_summary="Risk detection failed"),
        BlockerAnalysisResult(confidence_score=0.0),
    )
    assert breakdown_failed.scope_clarity.score == 0
    assert breakdown_failed.timeline_risk.score == 50
    assert breakdown_failed.blocker_impact.score == 50
    assert breakdown_failed.overall_score == 40

    # 3. Empty string analyze_project execution
    report = orchestrator.analyze_project(MultiAgentAnalysisRequest(text=""))
    assert report.health_breakdown is not None
    assert 10 <= report.overall_health_score <= 99


def test_every_dimension_score_remains_between_0_and_100() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)

    # Extreme worst-case overload across all dimensions
    worst_scope = ScopeAnalysisResult(
        project_title="Unknown",
        pending_deliverables=["D1", "D2", "D3", "D4", "D5"],
    )
    worst_risks = RiskAnalysisResult(
        overall_risk_level="Critical",
        risks=[
            RiskItem(
                risk_id=f"RSK-{i:03d}",
                title=f"Critical schedule delay {i}",
                description=f"Schedule slip {i}",
                category="Schedule" if i <= 5 else "Dependency",
                severity="Critical",
                potential_impact="Severe delay",
                suggested_mitigation="Escalate",
                recommended_priority="Critical",
            )
            for i in range(1, 10)
        ],
        delayed_milestones_forecast=[
            DelayedMilestoneForecast(
                milestone_name=f"Milestone {i}",
                actual_deadline="2026-09-01",
                predicted_delay_reason="Overdue",
                delay_severity="Critical",
            )
            for i in range(1, 6)
        ],
        confidence_score=0.95,
    )
    worst_blockers = BlockerAnalysisResult(
        blockers=[
            BlockerItem(
                blocker_id=f"BLK-{i:03d}",
                title=f"Critical blocker {i}",
                description="Critical halt",
                severity="Critical",
                affected_activities=["API", "Dashboard"],
                related_risk_ids=[f"RSK-{i:03d}"],
            )
            for i in range(1, 8)
        ],
        unassigned_action_items_count=10,
        pending_decisions=[
            PendingDecision(decision_id=f"DEC-{i:03d}", description=f"Decision {i}")
            for i in range(1, 6)
        ],
        unresolved_issues=[
            UnresolvedIssue(issue_id=f"ISS-{i:03d}", title=f"Issue {i}")
            for i in range(1, 6)
        ],
        confidence_score=0.95,
    )

    breakdown = orchestrator._calculate_health_breakdown(worst_scope, worst_risks, worst_blockers)
    for dim in (breakdown.scope_clarity, breakdown.timeline_risk, breakdown.blocker_impact):
        assert 0 <= dim.score <= 100
    assert 10 <= breakdown.overall_score <= 99


def test_dimension_weights_total_100_percent() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)
    breakdown = orchestrator._calculate_health_breakdown(
        _make_complete_scope(),
        RiskAnalysisResult(confidence_score=0.9),
        BlockerAnalysisResult(confidence_score=0.9),
    )

    assert orchestrator.SCOPE_CLARITY_WEIGHT == 0.20
    assert orchestrator.TIMELINE_RISK_WEIGHT == 0.40
    assert orchestrator.BLOCKER_IMPACT_WEIGHT == 0.40
    assert breakdown.scope_clarity.weight == 0.20
    assert breakdown.timeline_risk.weight == 0.40
    assert breakdown.blocker_impact.weight == 0.40
    assert "× 20%" in breakdown.scoring_rationale
    assert breakdown.scoring_rationale.count("× 40%") == 2

    total_weight = (
        breakdown.scope_clarity.weight
        + breakdown.timeline_risk.weight
        + breakdown.blocker_impact.weight
    )
    assert math.isclose(total_weight, 1.0, rel_tol=1e-9)
    assert math.isclose(
        orchestrator.SCOPE_CLARITY_WEIGHT
        + orchestrator.TIMELINE_RISK_WEIGHT
        + orchestrator.BLOCKER_IMPACT_WEIGHT,
        1.0,
        rel_tol=1e-9,
    )


def test_overall_score_matches_weighted_dimension_calculation_and_clamping() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)

    # Case A: Upper clamping test (100 * 0.20 + 100 * 0.40 + 100 * 0.40 = 100 -> clamped to 99)
    perfect = orchestrator._calculate_health_breakdown(
        _make_complete_scope(),
        RiskAnalysisResult(confidence_score=0.95),
        BlockerAnalysisResult(confidence_score=0.95),
    )
    raw_perfect = (
        perfect.scope_clarity.score * perfect.scope_clarity.weight
        + perfect.timeline_risk.score * perfect.timeline_risk.weight
        + perfect.blocker_impact.score * perfect.blocker_impact.weight
    )
    assert perfect.scope_clarity.score == 100
    assert perfect.timeline_risk.score == 100
    assert perfect.blocker_impact.score == 100
    assert math.isclose(raw_perfect, 100.0, rel_tol=1e-6)
    assert perfect.overall_score == max(10, min(99, round(raw_perfect))) == 99

    # Case B: Mixed scores test (exact weighted rounding)
    mixed_scope = ScopeAnalysisResult(
        project_title="Test Platform",
        objectives=["Obj 1", "Obj 2"],
        in_scope=["API"],
        out_of_scope=[],
        expected_deliverables=[
            DeliverableItem(deliverable_id="DEL-001", name="API", owner="Alice", deadline="2026-10-01")
        ],
        milestones=[],
        confidence_score=0.85,
    )
    mixed_risk = RiskAnalysisResult(
        overall_risk_level="Medium",
        risks=[
            RiskItem(
                risk_id="RSK-001",
                title="Minor schedule slippage",
                description="API delayed by 1 week",
                category="Schedule",
                severity="High",
                potential_impact="Schedule impact",
                suggested_mitigation="Add bandwidth",
                recommended_priority="High",
            )
        ],
        confidence_score=0.85,
    )
    mixed_blocker = BlockerAnalysisResult(
        unassigned_action_items_count=2,
        pending_decisions=[PendingDecision(decision_id="DEC-001", description="Choose DB")],
        confidence_score=0.85,
    )
    mixed = orchestrator._calculate_health_breakdown(mixed_scope, mixed_risk, mixed_blocker)
    expected_raw = (
        mixed.scope_clarity.score * mixed.scope_clarity.weight
        + mixed.timeline_risk.score * mixed.timeline_risk.weight
        + mixed.blocker_impact.score * mixed.blocker_impact.weight
    )
    assert mixed.overall_score == max(10, min(99, round(expected_raw)))
    assert math.isclose(
        mixed.scope_clarity.weighted_contribution,
        round(mixed.scope_clarity.score * mixed.scope_clarity.weight, 2),
    )

    # Case C: Lower clamping test (all zero dimensions -> clamped to 10)
    zero_bd = orchestrator._calculate_health_breakdown(
        ScopeAnalysisResult(project_title="Unknown"),
        RiskAnalysisResult(
            overall_risk_level="Critical",
            risks=[
                RiskItem(
                    risk_id=f"RSK-{i}",
                    title=f"Critical Schedule {i}",
                    description="Overdue",
                    category="Schedule",
                    severity="Critical",
                    potential_impact="High",
                    suggested_mitigation="Fix",
                    recommended_priority="Critical",
                )
                for i in range(4)
            ],
            delayed_milestones_forecast=[
                DelayedMilestoneForecast(
                    milestone_name=f"M{i}",
                    actual_deadline="2026-08-01",
                    predicted_delay_reason="Overdue",
                    delay_severity="Critical",
                )
                for i in range(3)
            ],
            dependency_gaps=[
                DependencyGap(dependency="Dep A", impact="Blocked", status="Blocked"),
                DependencyGap(dependency="Dep B", impact="Blocked", status="Blocked"),
                DependencyGap(dependency="Dep C", impact="Blocked", status="Blocked"),
            ],
            confidence_score=0.95,
        ),
        BlockerAnalysisResult(
            blockers=[
                BlockerItem(
                    blocker_id=f"BLK-{i}",
                    title=f"Critical blocker {i}",
                    description="Critical stop",
                    severity="Critical",
                    affected_activities=["Core", "API"],
                )
                for i in range(5)
            ],
            unassigned_action_items_count=6,
            pending_decisions=[PendingDecision(decision_id=f"D{i}", description=f"D{i}") for i in range(3)],
            unresolved_issues=[UnresolvedIssue(issue_id=f"I{i}", title=f"I{i}") for i in range(4)],
            confidence_score=0.95,
        ),
    )
    assert zero_bd.scope_clarity.score == 0
    assert zero_bd.timeline_risk.score == 0
    assert zero_bd.blocker_impact.score == 0
    assert zero_bd.overall_score == 10


def test_health_explanations_identify_actual_factors_used() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)
    scope = ScopeAnalysisResult(
        project_title="Analytics Core",
        objectives=["Streamline telemetry"],
        in_scope=["Kafka"],
        out_of_scope=[],
        expected_deliverables=[
            DeliverableItem(deliverable_id="DEL-001", name="Telemetry", owner="Unknown", deadline="Not specified")
        ],
        milestones=[],
        pending_deliverables=["Integration Testing"],
        confidence_score=0.80,
    )
    risk = RiskAnalysisResult(
        overall_risk_level="High",
        risks=[
            RiskItem(
                risk_id="RSK-001",
                title="Telemetry overdue",
                description="Scheduled milestone delayed",
                category="Schedule",
                severity="Critical",
                potential_impact="Delay",
                suggested_mitigation="Prioritize",
                recommended_priority="Critical",
            )
        ],
        confidence_score=0.90,
    )
    blocker = BlockerAnalysisResult(
        blockers=[
            BlockerItem(
                blocker_id="BLK-001",
                title="SecOps review pending",
                description="Awaiting SecOps approval",
                severity="Critical",
                affected_activities=["OAuth Gateway"],
            )
        ],
        unassigned_action_items_count=1,
        pending_decisions=[PendingDecision(decision_id="DEC-001", description="Select storage")],
        confidence_score=0.90,
    )

    bd = orchestrator._calculate_health_breakdown(scope, risk, blocker)

    assert "Analytics Core" in " ".join(bd.scope_clarity.positive_factors)
    assert any("pending deliverable" in f.lower() for f in bd.scope_clarity.negative_factors)
    assert any("1 schedule risk" in f.lower() for f in bd.timeline_risk.negative_factors)
    assert any("1 active blocker" in f.lower() for f in bd.blocker_impact.negative_factors)
    assert any("1 unassigned action item" in f.lower() for f in bd.blocker_impact.negative_factors)
    assert any("1 pending decision" in f.lower() for f in bd.blocker_impact.negative_factors)
    assert "20%" in bd.scoring_rationale
    assert "40%" in bd.scoring_rationale
    assert "Blocker Impact" in bd.scoring_rationale


def test_existing_health_classification_behavior_remains_consistent() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)

    # Healthy scenario
    healthy_bd = orchestrator._calculate_health_breakdown(
        _make_complete_scope(),
        RiskAnalysisResult(overall_risk_level="Low", risks=[], confidence_score=0.95),
        BlockerAnalysisResult(blockers=[], action_items=[], unassigned_action_items_count=0, confidence_score=0.95),
    )
    assert healthy_bd.classification == "Healthy"
    assert healthy_bd.overall_score >= 80

    # Needs Attention scenario (Medium risk / unassigned items)
    needs_att_bd = orchestrator._calculate_health_breakdown(
        _make_complete_scope(),
        RiskAnalysisResult(overall_risk_level="Medium", risks=[], confidence_score=0.90),
        BlockerAnalysisResult(unassigned_action_items_count=2, confidence_score=0.90),
    )
    assert needs_att_bd.classification == "Needs Attention"

    # Critical scenario (ECAP-like critical risk + multiple active blockers + low score)
    critical_bd = orchestrator._calculate_health_breakdown(
        _make_complete_scope(),
        RiskAnalysisResult(
            overall_risk_level="Critical",
            risks=[
                RiskItem(
                    risk_id="RSK-001",
                    title="Milestone 2 overdue",
                    description="Critical schedule delay",
                    category="Schedule",
                    severity="Critical",
                    potential_impact="Launch slip",
                    suggested_mitigation="Escalate",
                    recommended_priority="Critical",
                ),
                RiskItem(
                    risk_id="RSK-002",
                    title="Target date slipping",
                    description="Milestone 3 slipping into November",
                    category="Schedule",
                    severity="High",
                    potential_impact="Q4 slip",
                    suggested_mitigation="Rebaseline",
                    recommended_priority="High",
                ),
                RiskItem(
                    risk_id="RSK-003",
                    title="SecOps OAuth blocked",
                    description="OAuth blocked by SecOps",
                    category="Dependency",
                    severity="Critical",
                    potential_impact="Blocked API",
                    suggested_mitigation="Expedite",
                    recommended_priority="Critical",
                ),
            ],
            delayed_milestones_forecast=[
                DelayedMilestoneForecast(
                    milestone_name="Milestone 2",
                    actual_deadline="2026-10-15",
                    predicted_delay_reason="Delayed",
                    delay_severity="Critical",
                )
            ],
            confidence_score=0.92,
        ),
        BlockerAnalysisResult(
            blockers=[
                BlockerItem(
                    blocker_id="BLK-001",
                    title="SecOps blocker",
                    description="Critical SecOps halt",
                    severity="Critical",
                    affected_activities=["OAuth"],
                ),
                BlockerItem(
                    blocker_id="BLK-002",
                    title="DB migration failing",
                    description="Migration scripts failing",
                    severity="High",
                    affected_activities=["Data Warehouse"],
                ),
                BlockerItem(
                    blocker_id="BLK-003",
                    title="Staging OOM",
                    description="Memory crashes halting tests",
                    severity="Critical",
                    affected_activities=["Integration Testing"],
                ),
            ],
            unassigned_action_items_count=3,
            pending_decisions=[PendingDecision(decision_id="DEC-001", description="ClickHouse vs Snowflake")],
            confidence_score=0.92,
        ),
    )
    assert critical_bd.classification == "Critical"
    assert critical_bd.overall_score < 50


def test_project_intelligence_report_backward_compatibility_and_api_schema() -> None:
    # 1. Manual construction without health_breakdown remains valid
    legacy_report = ProjectIntelligenceReport(
        project_title="Legacy Compatible Project",
        scope_and_deliverables=ScopeAnalysisResult(),
        risk_and_forecasting=RiskAnalysisResult(),
        blockers_and_actions=BlockerAnalysisResult(),
    )
    assert legacy_report.health_breakdown is None
    assert legacy_report.overall_health_score == 85
    assert legacy_report.overall_health_status == "Healthy"

    # 2. Live FastAPI /api/agents/analyze-project response preserves all M2 keys & includes health_breakdown
    client = TestClient(app)
    payload = {
        "text": """
        Project Title: NextGen Risk Platform
        Objectives:
        - Automate project telemetry extraction.
        - Track delivery timelines accurately.
        In-Scope: Telemetry pipeline, Risk engine.
        Out-of-Scope: Legacy ERP.
        Deliverables:
        - Deliverable 1: Telemetry API (Owner: Alice Chen, Deadline: 2026-10-01)
        Milestones:
        - Milestone 1: Alpha Release - Target Date: 2026-10-15 (Owner: Alice Chen)
        Current Blockers:
        - Ingestion pipeline blocked by SecOps approval (Owner: Bob Martinez).
        Action Items:
        - Investigate staging migration failure (Assigned to: Unassigned, Deadline: 2026-09-25, Priority: High)
        """
    }
    response = client.post("/api/agents/analyze-project", json=payload)
    assert response.status_code == 200
    data = response.json()

    assert data["overall_health_score"] == data["health_breakdown"]["overall_score"]
    assert data["project_health"] == data["overall_health_status"] == data["health_breakdown"]["classification"]
    assert "scope_clarity" in data["health_breakdown"]
    assert "timeline_risk" in data["health_breakdown"]
    assert "blocker_impact" in data["health_breakdown"]
    assert len(data["health_breakdown"]["scoring_rationale"]) > 0


def test_budget_resource_and_bottleneck_risks_reduce_health_without_schedule_risks() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)
    scope = _make_complete_scope()
    empty_blk = BlockerAnalysisResult(confidence_score=0.9)

    # 1. Standalone Critical Budget risk
    budget_only = orchestrator._calculate_health_breakdown(
        scope,
        RiskAnalysisResult(
            overall_risk_level="Critical",
            risks=[
                RiskItem(
                    risk_id="RSK-B1",
                    title="Budget overrun by 35%",
                    description="Cloud spending exceeded remaining budget.",
                    category="Budget",
                    severity="Critical",
                    potential_impact="Funding exhaustion",
                    suggested_mitigation="Freeze non-essential clusters",
                    recommended_priority="Critical",
                )
            ],
            budget_risks_count=1,
            confidence_score=0.9,
        ),
        empty_blk,
    )
    assert budget_only.timeline_risk.score == 82
    assert budget_only.overall_score < 99
    assert any("1 Budget" in f for f in budget_only.timeline_risk.negative_factors)

    # 2. Standalone High Resource risk
    resource_only = orchestrator._calculate_health_breakdown(
        scope,
        RiskAnalysisResult(
            overall_risk_level="Medium",
            risks=[
                RiskItem(
                    risk_id="RSK-R1",
                    title="Frontend engineering shortage",
                    description="Frontend team understaffed",
                    category="Resource",
                    severity="High",
                    potential_impact="Reduced velocity",
                    suggested_mitigation="Reallocate frontend capacity",
                    recommended_priority="High",
                )
            ],
            resource_risks_count=1,
            confidence_score=0.9,
        ),
        empty_blk,
    )
    assert resource_only.timeline_risk.score == 88
    assert any("1 Resource" in f for f in resource_only.timeline_risk.negative_factors)

    # 3. Standalone High Bottleneck risk
    bottleneck_only = orchestrator._calculate_health_breakdown(
        scope,
        RiskAnalysisResult(
            overall_risk_level="Medium",
            risks=[
                RiskItem(
                    risk_id="RSK-BN1",
                    title="Staging pod OOM crashes",
                    description="Worker pods crashing under load",
                    category="Bottleneck",
                    severity="High",
                    potential_impact="Pipeline instability",
                    suggested_mitigation="Increase memory limits",
                    recommended_priority="High",
                )
            ],
            bottleneck_risks_count=1,
            confidence_score=0.9,
        ),
        empty_blk,
    )
    assert bottleneck_only.timeline_risk.score == 88
    assert any("1 Bottleneck" in f for f in bottleneck_only.timeline_risk.negative_factors)

    # 4. Combined Critical Budget + High Resource + High Bottleneck (no Schedule/Dependency/Delivery)
    combined = orchestrator._calculate_health_breakdown(
        scope,
        RiskAnalysisResult(
            overall_risk_level="Critical",
            risks=[
                RiskItem(
                    risk_id="RSK-B1",
                    title="Budget overrun",
                    description="Cloud budget exceeded",
                    category="Budget",
                    severity="Critical",
                    potential_impact="Cost risk",
                    suggested_mitigation="Audit cloud spend",
                    recommended_priority="Critical",
                ),
                RiskItem(
                    risk_id="RSK-R1",
                    title="SRE shortage",
                    description="Understaffed SRE",
                    category="Resource",
                    severity="High",
                    potential_impact="Slow deployments",
                    suggested_mitigation="Add SRE support",
                    recommended_priority="High",
                ),
                RiskItem(
                    risk_id="RSK-BN1",
                    title="Worker memory bottleneck",
                    description="OOM crashes",
                    category="Bottleneck",
                    severity="High",
                    potential_impact="Test instability",
                    suggested_mitigation="Profile pods",
                    recommended_priority="High",
                ),
            ],
            confidence_score=0.92,
        ),
        empty_blk,
    )
    assert combined.timeline_risk.score == 64  # 100 - 36 (capped operational risks)
    assert combined.overall_score < 90
    assert combined.classification == "At Risk"


def test_bidirectional_milestone_matching_and_duplicate_schedule_forecast_deduplication() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)

    # Case 1: Forecast name longer than Schedule risk milestone name ('Milestone 2' vs 'Milestone 2 (Security Sign-off)')
    risk_long_fc = RiskAnalysisResult(
        overall_risk_level="High",
        risks=[
            RiskItem(
                risk_id="RSK-001",
                title="Milestone 2 delayed",
                description="Milestone 2 is delayed by 3 weeks",
                category="Schedule",
                severity="High",
                affected_milestone_or_deliverable="Milestone 2",
                potential_impact="Slippage",
                suggested_mitigation="Escalate",
                recommended_priority="High",
            )
        ],
        delayed_milestones_forecast=[
            DelayedMilestoneForecast(
                milestone_name="Milestone 2 (Security Sign-off)",
                actual_deadline="2026-10-15",
                predicted_delay_reason="Delayed by 3 weeks",
                delay_severity="High",
            )
        ],
        confidence_score=0.9,
    )
    dim1 = orchestrator._calculate_timeline_risk(risk_long_fc)
    # 14 (High schedule) + 4 (confirmed forecast overlap surcharge, NOT 10 full independent penalty) = 18 -> 82
    assert dim1.score == 82

    # Case 2: Reverse direction (Schedule risk longer than Forecast name)
    risk_short_fc = RiskAnalysisResult(
        overall_risk_level="High",
        risks=[
            RiskItem(
                risk_id="RSK-001",
                title="Milestone 2 (Security Sign-off) delayed",
                description="Security sign-off delayed",
                category="Schedule",
                severity="High",
                affected_milestone_or_deliverable="Milestone 2 (Security Sign-off)",
                potential_impact="Slippage",
                suggested_mitigation="Escalate",
                recommended_priority="High",
            )
        ],
        delayed_milestones_forecast=[
            DelayedMilestoneForecast(
                milestone_name="Milestone 2",
                actual_deadline="2026-10-15",
                predicted_delay_reason="Delayed",
                delay_severity="High",
            )
        ],
        confidence_score=0.9,
    )
    dim2 = orchestrator._calculate_timeline_risk(risk_short_fc)
    assert dim2.score == 82

    # Case 3: Distinct milestones (Milestone 2 vs Milestone 3) must NOT be falsely deduplicated
    risk_distinct = RiskAnalysisResult(
        overall_risk_level="High",
        risks=[
            RiskItem(
                risk_id="RSK-001",
                title="Milestone 2 delayed",
                description="Milestone 2 delayed",
                category="Schedule",
                severity="High",
                affected_milestone_or_deliverable="Milestone 2",
                potential_impact="Slippage",
                suggested_mitigation="Escalate",
                recommended_priority="High",
            )
        ],
        delayed_milestones_forecast=[
            DelayedMilestoneForecast(
                milestone_name="Milestone 3 (Production Rollout)",
                actual_deadline="2026-12-10",
                predicted_delay_reason="Independent slip",
                delay_severity="High",
            )
        ],
        confidence_score=0.9,
    )
    dim3 = orchestrator._calculate_timeline_risk(risk_distinct)
    # 14 (High schedule) + 10 (independent High forecast) = 24 -> 76
    assert dim3.score == 76


def test_scope_only_delayed_milestones_and_accurate_explanation_wording() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)
    scope_delayed = ScopeAnalysisResult(
        project_title="Scope Delayed Project",
        milestones=[
            MilestoneItem(
                milestone_id="MLS-001",
                name="Milestone 2: Security Sign-off",
                target_date="2026-10-15",
                status="delayed",
            )
        ],
    )
    clean_risk = RiskAnalysisResult(overall_risk_level="Low", risks=[], delayed_milestones_forecast=[], confidence_score=0.9)

    dim = orchestrator._calculate_timeline_risk(clean_risk, scope_res=scope_delayed)

    assert dim.score == 92  # 100 - 8 for 1 scope delayed milestone
    assert "across 0 milestone" not in " ".join(dim.negative_factors).lower()
    assert any("1 scope milestone(s)" in f for f in dim.negative_factors)


def test_risk_agent_failure_still_evaluates_delayed_scope_and_blocker_evidence() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)
    failed_risk = RiskAnalysisResult(confidence_score=0.0, risks=[], delayed_milestones_forecast=[])

    # 1. With delayed ScopeAgent milestone
    scope_delayed = ScopeAnalysisResult(
        milestones=[
            MilestoneItem(milestone_id="MLS-001", name="Alpha Release", target_date="2026-10-01", status="delayed")
        ]
    )
    dim_scope = orchestrator._calculate_timeline_risk(failed_risk, scope_res=scope_delayed)
    assert dim_scope.score == 42  # 50 neutral baseline - 8 delayed scope milestone
    assert any("unavailable" in f.lower() for f in dim_scope.negative_factors)
    assert any("1 scope milestone(s)" in f for f in dim_scope.negative_factors)

    # 2. With delayed BlockerAgent activity (overdue)
    blocker_delayed = BlockerAnalysisResult(
        delayed_activities=[
            DelayedActivity(
                activity_id="ACT-DLY-001",
                description="Telemetry pipeline overdue since 2026-11-20",
                reason="Overdue integration dependency.",
            )
        ],
        confidence_score=0.9,
    )
    dim_blk = orchestrator._calculate_timeline_risk(failed_risk, blocker_res=blocker_delayed)
    assert dim_blk.score == 40  # 50 neutral baseline - 10 overdue activity
    assert any("1 additional delayed/overdue activity" in f for f in dim_blk.negative_factors)

    # 3. Unavailable vs confirmed healthy explanation distinction
    dim_none = orchestrator._calculate_timeline_risk(None)
    dim_healthy = orchestrator._calculate_timeline_risk(RiskAnalysisResult(confidence_score=0.9, risks=[]))
    assert dim_none.score == 50
    assert "unavailable" in dim_none.explanation.lower()
    assert dim_healthy.score == 100
    assert "confirmed healthy" in " ".join(dim_healthy.positive_factors).lower()

    blk_none = orchestrator._calculate_blocker_impact(None)
    blk_healthy = orchestrator._calculate_blocker_impact(BlockerAnalysisResult(confidence_score=0.9))
    assert blk_none.score == 50
    assert "unavailable" in blk_none.explanation.lower()
    assert blk_healthy.score == 100
    assert "confirmed blocker-free" in " ".join(blk_healthy.positive_factors).lower()


def test_resolved_blockers_and_unassigned_and_severity_escalation_consistency() -> None:
    orchestrator = AgentOrchestratorService(rag_service=None)
    scope = _make_complete_scope()
    clean_risk = RiskAnalysisResult(overall_risk_level="Low", risks=[], confidence_score=0.9)

    # 1. Resolved blockers incur zero deduction and appear in positive factors
    resolved_only = BlockerAnalysisResult(
        blockers=[
            BlockerItem(
                blocker_id="BLK-001",
                title="Resolved OAuth ticket",
                description="SecOps ticket completed",
                status="resolved",
                severity="Critical",
                affected_activities=["OAuth Gateway"],
            )
        ],
        confidence_score=0.9,
    )
    bd_resolved = orchestrator._calculate_health_breakdown(scope, clean_risk, resolved_only)
    assert bd_resolved.blocker_impact.score == 100
    assert any("1 blocker(s) resolved" in f for f in bd_resolved.blocker_impact.positive_factors)
    assert bd_resolved.classification == "Healthy"

    # 2. Unassigned action_items detected even if unassigned_action_items_count == 0
    mismatch_unassigned = BlockerAnalysisResult(
        action_items=[
            ActionItem(action_id="ACT-001", description="Fix CI script", assigned_person="Unassigned", priority="High")
        ],
        unassigned_action_items_count=0,
        confidence_score=0.9,
    )
    bd_unassigned = orchestrator._calculate_health_breakdown(scope, clean_risk, mismatch_unassigned)
    assert bd_unassigned.blocker_impact.score == 95
    assert bd_unassigned.classification == "Needs Attention"

    # 3. SecOps/Critical blocker triggers consistent Critical deduction & At Risk escalation
    secops_blocker = BlockerAnalysisResult(
        blockers=[
            BlockerItem(
                blocker_id="BLK-001",
                title="SecOps review",
                description="Waiting on SecOps sign-off",
                status="active",
                severity="High",
            )
        ],
        confidence_score=0.9,
    )
    bd_secops = orchestrator._calculate_health_breakdown(scope, clean_risk, secops_blocker)
    assert bd_secops.blocker_impact.score == 82  # 100 - 18 (critical/secops weight)
    assert bd_secops.classification == "At Risk"


def test_pydantic_health_model_validation_constraints() -> None:
    from pydantic import ValidationError

    with pytest.raises(ValidationError):
        HealthDimensionScore(name="Invalid", score=101, weight=0.5)
    with pytest.raises(ValidationError):
        HealthDimensionScore(name="Invalid", score=-1, weight=0.5)
    with pytest.raises(ValidationError):
        HealthDimensionScore(name="Invalid", score=50, weight=1.5)
    with pytest.raises(ValidationError):
        HealthBreakdown(
            scope_clarity=HealthDimensionScore(name="Scope Clarity", score=50, weight=0.2),
            timeline_risk=HealthDimensionScore(name="Timeline Risk", score=50, weight=0.4),
            blocker_impact=HealthDimensionScore(name="Blocker Impact", score=50, weight=0.4),
            overall_score=5,
        )
    with pytest.raises(ValidationError):
        HealthBreakdown(
            scope_clarity=HealthDimensionScore(name="Scope Clarity", score=50, weight=0.2),
            timeline_risk=HealthDimensionScore(name="Timeline Risk", score=50, weight=0.4),
            blocker_impact=HealthDimensionScore(name="Blocker Impact", score=50, weight=0.4),
            overall_score=100,
        )


def test_complete_scope_with_clamped_timeline_and_blocker_equals_20() -> None:
    """Verify Scope=100, Timeline=0, Blocker=0 mathematically produces Overall=20 (Critical)."""
    orchestrator = AgentOrchestratorService(rag_service=None)
    scope = _make_complete_scope()

    heavy_risk = RiskAnalysisResult(
        overall_risk_level="Critical",
        risks=[
            RiskItem(
                risk_id=f"RSK-{i}",
                title=f"Critical Risk {i}",
                description=f"Severe delay on Milestone {i}",
                category="Schedule" if i <= 3 else "Bottleneck",
                severity="Critical",
                potential_impact="Major impact",
                suggested_mitigation="Mitigate",
                recommended_priority="Critical",
            )
            for i in range(1, 7)
        ],
        delayed_milestones_forecast=[
            DelayedMilestoneForecast(
                milestone_name=f"Milestone {i}",
                actual_deadline="2026-09-01",
                predicted_delay_reason="Critical overdue milestone",
                delay_severity="Critical",
            )
            for i in range(1, 5)
        ],
        dependency_gaps=[
            DependencyGap(dependency=f"Gap {i}", impact="Blocked", status="Blocked")
            for i in range(1, 4)
        ],
        confidence_score=0.92,
    )
    heavy_blocker = BlockerAnalysisResult(
        blockers=[
            BlockerItem(
                blocker_id=f"BLK-{i}",
                title=f"Blocker {i}",
                description="Halting delivery",
                status="active",
                severity="Critical",
                affected_activities=[f"Activity {i}", f"Deliverable {i}"],
            )
            for i in range(1, 4)
        ],
        unassigned_action_items_count=4,
        pending_decisions=[
            PendingDecision(decision_id=f"DEC-{i}", description=f"Pending decision {i}")
            for i in range(1, 4)
        ],
        unresolved_issues=[
            UnresolvedIssue(issue_id="ISS-1", title="Unresolved staging cluster stability issue"),
        ],
        confidence_score=0.92,
    )

    bd = orchestrator._calculate_health_breakdown(scope, heavy_risk, heavy_blocker)
    assert bd.scope_clarity.score == 100
    assert bd.scope_clarity.weighted_contribution == 20.0
    assert bd.timeline_risk.score == 0
    assert bd.timeline_risk.weighted_contribution == 0.0
    assert bd.blocker_impact.score == 0
    assert bd.blocker_impact.weighted_contribution == 0.0
    assert bd.overall_score == 20
    assert bd.classification == "Critical"
    assert "Scope Clarity 100/100 × 20% (20.00)" in bd.scoring_rationale
    assert "zero-floor" in bd.timeline_risk.explanation.lower()
    assert "raw calculated score" in bd.timeline_risk.explanation.lower()
    assert "zero-floor" in bd.blocker_impact.explanation.lower()
    assert "raw calculated score" in bd.blocker_impact.explanation.lower()

    # Non-negative dimension scores must NOT mention zero-floor clamping
    healthy_bd = orchestrator._calculate_health_breakdown(
        scope,
        RiskAnalysisResult(confidence_score=0.9),
        BlockerAnalysisResult(confidence_score=0.9),
    )
    assert healthy_bd.timeline_risk.score == 100
    assert healthy_bd.blocker_impact.score == 100
    assert "zero-floor" not in healthy_bd.timeline_risk.explanation.lower()
    assert "zero-floor" not in healthy_bd.blocker_impact.explanation.lower()


def test_milestone2_schedule_delay_single_penalty_and_blocker_severity_agreement() -> None:
    """Verify FIX 1 & FIX 3 end-to-end: Milestone 2 penalized once in schedule risks, and blocker severities match orchestrator."""
    orchestrator = AgentOrchestratorService(rag_service=None)
    corpus = """
    Project Title: ECAP Consolidation Check
    Objectives:
    - Stream telemetry
    - Enforce RBAC
    ## Current Blockers
    - Blocker 1: Ingestion pipeline blocked by SecOps approval (Owner: Bob Martinez).
    - Blocker 2: Database migration scripts failing on staging cluster.
    - Blocker 3: Staging cluster memory crashes halting integration tests.
    ## Schedule and Delivery Risks
    - Milestone 2 (Security Sign-off & Warehouse Integration) is delayed by 3 weeks due to pending SecOps approvals.
    - The target completion date of 2026-10-15 is at risk of slipping into November 2026.
    """
    report = orchestrator.analyze_project(
        MultiAgentAnalysisRequest(text=corpus, filename="ecap.txt")
    )
    sched_risks = [r for r in report.risk_analysis.risks if r.category == "Schedule"]
    assert len(sched_risks) == 1
    assert any("1 schedule risk(s) detected" in f for f in report.health_breakdown.timeline_risk.negative_factors)

    b_by_id = {b.blocker_id: b for b in report.blocker_analysis.blockers}
    assert b_by_id["BLK-001"].severity == "Critical"
    assert b_by_id["BLK-002"].severity == "High"
    assert b_by_id["BLK-003"].severity == "Critical"
    assert orchestrator._is_blocker_critical(b_by_id["BLK-001"]) is True
    assert orchestrator._is_blocker_critical(b_by_id["BLK-002"]) is False
    assert orchestrator._is_blocker_critical(b_by_id["BLK-003"]) is True

    # Transparent cap & all-driver disclosures without altering score or weights
    bd = report.health_breakdown
    assert bd.scope_clarity.weight == 0.20
    assert bd.timeline_risk.weight == 0.40
    assert bd.blocker_impact.weight == 0.40
    assert "cap -65 max" in " ".join(bd.blocker_impact.negative_factors).lower()
    assert "all deduction drivers" in bd.blocker_impact.explanation.lower()

    # Medium schedule risk severity must be included in schedule count summary
    med_sched = orchestrator._calculate_timeline_risk(
        RiskAnalysisResult(
            overall_risk_level="High",
            risks=[
                RiskItem(
                    risk_id="RSK-1",
                    title="Backend integration delayed",
                    description="Delay",
                    category="Schedule",
                    severity="High",
                    potential_impact="Slip",
                    suggested_mitigation="Track",
                    recommended_priority="High",
                ),
                RiskItem(
                    risk_id="RSK-2",
                    title="Minor schedule variance",
                    description="Small slip",
                    category="Schedule",
                    severity="Medium",
                    potential_impact="Slip",
                    suggested_mitigation="Track",
                    recommended_priority="Medium",
                ),
            ],
            confidence_score=0.9,
        )
    )
    assert med_sched.score == 78
    assert any("0 Critical, 1 High, 1 Medium" in f for f in med_sched.negative_factors)


def test_scope_clarity_reconciles_explicit_pending_deliverables_and_excludes_unknown_or_completed() -> None:
    """Scope Clarity counts strictly Pending deliverables (3 -> -9 pts), excluding Completed and Unknown rows."""
    orchestrator = AgentOrchestratorService(rag_service=None)
    scope = ScopeAnalysisResult(
        project_title="Enterprise Cloud Analytics Platform (ECAP)",
        objectives=[f"Objective {i}" for i in range(1, 9)],
        in_scope=["Kubernetes"],
        out_of_scope=["Mainframe"],
        expected_deliverables=[
            DeliverableItem(deliverable_id="DEL-001", name="Telemetry Ingestion Pipeline", owner="Priya Nair", deadline="2026-08-15", status="completed"),
            DeliverableItem(deliverable_id="DEL-002", name="Unified RBAC Gateway", owner="Vikram Rao", deadline="2026-09-30", status="delayed"),
            DeliverableItem(deliverable_id="DEL-003", name="Real-Time Dashboard", owner="Sneha Reddy", deadline="2026-11-15", status="in_progress"),
            DeliverableItem(deliverable_id="DEL-004", name="Automated Data Warehouse Sync", owner="Ananya Iyer", deadline="2026-12-01", status="unknown"),
            DeliverableItem(deliverable_id="DEL-005", name="Budget Optimization", owner="Rohan Mehta", deadline="2026-11-01", status="pending"),
            DeliverableItem(deliverable_id="DEL-006", name="Cloud Infrastructure", owner="Neha Kapoor", deadline="2026-11-10", status="pending"),
            DeliverableItem(deliverable_id="DEL-007", name="System Reliability", owner="Arjun Reddy", deadline="2026-11-20", status="pending"),
            DeliverableItem(deliverable_id="DEL-008", name="Deployment Pipeline", owner="Rahul Sharma", deadline="2026-12-05", status="in_progress"),
        ],
        milestones=[
            MilestoneItem(milestone_id="MLS-001", name="Milestone 1", target_date="2026-08-30", owner="Priya Nair", status="completed"),
            MilestoneItem(milestone_id="MLS-002", name="Milestone 2", target_date="2026-10-15", owner="Vikram Rao", status="delayed"),
            MilestoneItem(milestone_id="MLS-003", name="Milestone 3", target_date="2026-12-10", owner="Rahul Sharma", status="pending"),
        ],
        pending_deliverables=[
            "Telemetry Ingestion Pipeline | Priya Nair | 2026-08-15 | Completed",
            "Budget Optimization",
            "Cloud Infrastructure",
            "System Reliability",
        ],
        confidence_score=0.9,
    )

    dim = orchestrator._calculate_scope_clarity(scope)
    assert any("3 pending deliverable(s) require scope/delivery completion (-9 pts)." in f for f in dim.negative_factors)
    assert not any("4 pending deliverable" in f for f in dim.negative_factors)
    assert dim.score == 91

