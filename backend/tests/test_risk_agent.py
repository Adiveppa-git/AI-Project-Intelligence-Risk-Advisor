"""Tests for Risk Detection and Delivery Forecasting Agent."""

import pytest

from app.agents.risk_agent import RiskAgent
from app.models.agent_models import (
    MilestoneItem,
    RiskAnalysisResult,
    ScopeAnalysisResult,
)


@pytest.fixture
def sample_risk_text() -> str:
    return """
    Sprint 12 Progress Report:
    Milestone 2 is delayed by 3 weeks because integration testing revealed critical failures.
    The release is behind schedule and we cannot meet the scheduled October 15 launch date.

    Dependencies:
    - Blocked by SecOps approval for external API OAuth keys.
    - Upstream service authentication token exchange is failing.

    Budget:
    - Cloud infrastructure expenditure exceeded budget by 24% due to unoptimized cluster instances.

    Resource Constraints:
    - Team is understaffed with a critical shortage of senior database engineers.

    Bottlenecks:
    - Failing tests in staging pipeline are causing a major delivery bottleneck.
    """


def test_risk_agent_identifies_schedule_risks(sample_risk_text: str) -> None:
    agent = RiskAgent()
    result = agent.analyze(text=sample_risk_text, filename="progress.txt")

    assert isinstance(result, RiskAnalysisResult)
    assert result.schedule_risks_count >= 1
    schedule_risks = [r for r in result.risks if r.category == "Schedule"]
    assert len(schedule_risks) >= 1
    assert any("delay" in r.description.lower() for r in schedule_risks)


def test_risk_agent_classifies_severity(sample_risk_text: str) -> None:
    agent = RiskAgent()
    result = agent.analyze(text=sample_risk_text, filename="progress.txt")

    severities = [r.severity for r in result.risks]
    assert "Critical" in severities or "High" in severities
    assert result.overall_risk_level in ["Critical", "High"]


def test_risk_agent_identifies_dependency_gaps(sample_risk_text: str) -> None:
    agent = RiskAgent()
    result = agent.analyze(text=sample_risk_text, filename="progress.txt")

    assert len(result.dependency_gaps) >= 1
    assert any("secops" in gap.dependency.lower() or "blocked" in gap.dependency.lower() for gap in result.dependency_gaps)


def test_risk_agent_detects_budget_risks(sample_risk_text: str) -> None:
    agent = RiskAgent()
    result = agent.analyze(text=sample_risk_text, filename="progress.txt")

    assert result.budget_risks_count >= 1
    budget_risks = [r for r in result.risks if r.category == "Budget"]
    assert len(budget_risks) >= 1
    assert any("exceeded budget" in r.description.lower() for r in budget_risks)


def test_risk_agent_delivery_forecasting_with_scope_context(sample_risk_text: str) -> None:
    agent = RiskAgent()
    scope_ctx = ScopeAnalysisResult(
        project_title="Cloud Analytics",
        milestones=[
            MilestoneItem(
                milestone_id="MLS-002",
                name="Milestone 2",
                target_date="2026-10-15",
                status="pending",
            )
        ],
    )
    result = agent.analyze(
        text=sample_risk_text,
        filename="progress.txt",
        scope_context=scope_ctx,
    )

    assert len(result.delayed_milestones_forecast) >= 1
    forecast = result.delayed_milestones_forecast[0]
    assert "Milestone 2" in forecast.milestone_name
    assert forecast.actual_deadline == "2026-10-15"
    assert "delay" in forecast.predicted_delay_reason.lower()
    assert len(forecast.supporting_evidence) >= 1


def test_risk_agent_handles_low_risk_or_empty_text() -> None:
    agent = RiskAgent()
    safe_text = "All project deliverables are on track. Milestones are completed on schedule with no blockers."
    result = agent.analyze(text=safe_text, filename="safe.txt")

    assert result.overall_risk_level == "Low"
    assert result.schedule_risks_count == 0
    assert result.budget_risks_count == 0


def test_risk_agent_handles_empty_input() -> None:
    agent = RiskAgent()
    result = agent.analyze(text="", filename="empty.txt")

    assert result.overall_risk_level == "Low"
    assert result.risks == []
    assert result.confidence_score == 0.0


USER_TEST_DOCUMENT = """Project Title: Enterprise Cloud Analytics Platform.

Project deadline: 2026-12-15.

Current date for this sample: 2026-11-22.

Risk 1: The Cloud Telemetry Pipeline was scheduled for completion on 2026-11-20, but it is still incomplete.

Risk 2: The Unified RBAC Gateway implementation cannot begin until the Cloud Telemetry Pipeline API is ready.

Risk 3: Only one backend developer is available to work on the RBAC Gateway and dashboard integration.

Risk 4: The project budget has only 10 percent remaining, while cloud infrastructure costs are increasing.

Risk 5: Integration testing has not started, although it is required before final deployment.

The project manager is concerned that these issues may delay the 2026-12-15 delivery deadline.

Mitigation: Assign an additional backend developer, prioritize the telemetry pipeline, review cloud infrastructure spending, and begin integration test planning immediately."""


def test_risk_agent_user_test_document() -> None:
    agent = RiskAgent()
    result = agent.analyze(text=USER_TEST_DOCUMENT, filename="analytics_platform_risks.txt")

    assert isinstance(result, RiskAnalysisResult)

    # 1. Assert exactly five distinct findings extracted
    assert len(result.risks) == 5
    risk_titles = [r.title for r in result.risks]
    assert "Cloud Telemetry Pipeline overdue" in risk_titles
    assert "Unified RBAC Gateway dependency on the telemetry API" in risk_titles
    assert "Insufficient backend developer availability" in risk_titles
    assert "Budget constraint and increasing infrastructure costs" in risk_titles
    assert "Integration testing not started" in risk_titles

    # 2. Assert unique risk IDs
    risk_ids = [r.risk_id for r in result.risks]
    assert len(set(risk_ids)) == 5
    assert set(risk_ids) == {"RSK-001", "RSK-002", "RSK-003", "RSK-004", "RSK-005"}

    # 3. Assert categories
    categories = {r.category for r in result.risks}
    assert {"Schedule", "Dependency", "Resource", "Budget", "Delivery"}.issubset(categories)

    # 4. Assert dependency gap
    assert len(result.dependency_gaps) >= 1
    dep_gap = result.dependency_gaps[0]
    assert "Telemetry" in dep_gap.dependency and "RBAC" in dep_gap.dependency
    assert dep_gap.status == "Blocked"
    assert "Cloud Telemetry Pipeline API is ready" in dep_gap.impact

    # 5. Assert resource constraint
    assert len(result.resource_constraints) >= 1
    assert any("one backend developer" in rc.lower() for rc in result.resource_constraints)

    # 6. Assert budget risk
    assert result.budget_risks_count >= 1
    budget_risks = [r for r in result.risks if r.category == "Budget"]
    assert len(budget_risks) == 1
    assert "10 percent" in budget_risks[0].description

    # 7. Assert delivery challenge
    assert len(result.delivery_challenges) >= 1
    assert any("integration testing has not started" in dc.lower() for dc in result.delivery_challenges)

    # 8. Assert delivery forecasting: overdue deadline 2026-11-20 vs upcoming deadline 2026-12-15
    assert len(result.delayed_milestones_forecast) >= 2
    # Overdue deliverable
    overdue_forecast = next((f for f in result.delayed_milestones_forecast if f.actual_deadline == "2026-11-20"), None)
    assert overdue_forecast is not None
    assert "Cloud Telemetry Pipeline" in overdue_forecast.milestone_name
    assert overdue_forecast.delay_severity == "Critical"
    assert "2026-11-20" in overdue_forecast.predicted_delay_reason

    # Upcoming project deadline impact
    upcoming_forecast = next((f for f in result.delayed_milestones_forecast if f.actual_deadline == "2026-12-15"), None)
    assert upcoming_forecast is not None
    assert upcoming_forecast.delay_severity == "High"
    assert "2026-12-15" in upcoming_forecast.predicted_delay_reason

    # Never invent "Upcoming Project Milestone"
    assert not any("Upcoming Project Milestone" in f.milestone_name for f in result.delayed_milestones_forecast)

    # 9. Assert overall risk level is Critical
    assert result.overall_risk_level == "Critical"

    # 10. Assert delivery concerns summary category count consistency
    assert "5 risk findings: 1 schedule, 1 budget, 1 dependency, 1 resource, 1 delivery" in result.delivery_concerns_summary

    # 11. Assert potential bottlenecks populated with resource bottleneck
    assert len(result.potential_bottlenecks) >= 1
    assert any("backend developer" in pb.lower() and "rbac" in pb.lower() for pb in result.potential_bottlenecks)

    # 12. Assert concise supporting evidence snippets
    for r in result.risks:
        assert len(r.supporting_evidence) >= 1
        snippet = r.supporting_evidence[0].snippet
        assert len(snippet) < 250
        assert "Mitigation:" not in snippet  # Snippet is focused on risk, not entire doc


def test_risk_agent_single_line_swagger_payload() -> None:
    agent = RiskAgent()
    single_line = " ".join(USER_TEST_DOCUMENT.split())
    result = agent.analyze(text=single_line, filename="swagger_payload.txt")

    assert len(result.risks) == 5
    assert result.overall_risk_level == "Critical"
    assert result.schedule_risks_count == 1
    assert result.budget_risks_count == 1
    assert len(result.dependency_gaps) >= 1
    assert len(result.delayed_milestones_forecast) >= 2
    assert "5 risk findings: 1 schedule, 1 budget, 1 dependency, 1 resource, 1 delivery" in result.delivery_concerns_summary
    assert len(result.potential_bottlenecks) >= 1
    assert any("backend developer" in pb.lower() for pb in result.potential_bottlenecks)

    # Verify no risk description or evidence absorbed the entire document
    for r in result.risks:
        assert len(r.description) < 300
        assert len(r.supporting_evidence[0].snippet) < 250


def test_risk_agent_section_headings_not_classified_as_risks() -> None:
    text_with_headings = """
    1. Executive Delivery Summary
    The project is tracking multiple deliverables with key operational findings.

    2. Schedule and Delivery Risks
    Schedule delay: Security compliance review backlog is directly blocking the deployment of the Unified RBAC Security Gateway.

    Technical Bottlenecks:
    Technical bottleneck: High memory consumption in worker pods and intermittent cross-region network latency spikes exceeding 1200ms.

    3. Budget and Resource Constraints
    Budget overrun: Cloud infrastructure expenditure exceeded budget by 22% due to unoptimized development cluster scaling.
    Resource constraint: The frontend engineering team is currently understaffed, creating a bandwidth bottleneck for dashboard widget completion.

    ## Delayed Activities
    Database migration staging run is delayed by 10 days due to schema syntax incompatibilities.

    Milestone / Deliverable | Owner | Due Date | Status
    Milestone 1: Architectural Foundation | Alice Chen | 2026-08-30 | Completed
    """
    agent = RiskAgent()
    result = agent.analyze(text=text_with_headings, filename="headings_test.txt")

    extracted_titles = [r.title for r in result.risks]
    extracted_descriptions = [r.description for r in result.risks]

    # Verify invalid section headings are NOT extracted as risks
    invalid_headings = [
        "1. Executive Delivery Summary",
        "Executive Delivery Summary",
        "2. Schedule and Delivery Risks",
        "Schedule and Delivery Risks",
        "3. Budget and Resource Constraints",
        "Budget and Resource Constraints",
        "Technical Bottlenecks",
        "Technical Bottlenecks:",
        "## Delayed Activities",
        "Delayed Activities",
        "Milestone / Deliverable | Owner | Due Date | Status",
    ]
    for heading in invalid_headings:
        assert heading not in extracted_titles
        assert heading not in extracted_descriptions

    # Verify real risks under headings are correctly extracted
    categories = {r.category for r in result.risks}
    assert "Schedule" in categories
    assert "Bottleneck" in categories
    assert "Budget" in categories
    assert "Resource" in categories

    # Verify titles are complete and not abruptly cut off
    for title in extracted_titles:
        assert not title.endswith(" is d")
        assert not title.endswith(" is curren")
        assert not title.endswith(" exceeded bu")
        assert len(title) >= 10


def test_risk_agent_specific_mitigations_grounded_in_risk_types() -> None:
    test_cases = """
    Risk 1: Cloud infrastructure expenditure exceeded budget by 22% due to development cluster scaling.
    Risk 2: The frontend engineering team is currently understaffed, creating a critical bandwidth bottleneck.
    Risk 3: Ingestion pipeline blocked by SecOps approval for external OAuth token exchange.
    Risk 4: High memory consumption in worker pods and cross-region latency spikes exceeding 1200ms.
    Risk 5: Milestone 2 target completion date of 2026-10-15 is at risk of slipping behind schedule.
    Risk 6: Integration testing has not started, although required before final deployment.
    """
    agent = RiskAgent()
    result = agent.analyze(text=test_cases, filename="mitigations_test.txt")

    assert len(result.risks) >= 5

    # Check budget mitigation
    budget_risk = next((r for r in result.risks if r.category == "Budget"), None)
    assert budget_risk is not None
    assert "cloud infrastructure" in budget_risk.suggested_mitigation.lower() or "cost monitoring" in budget_risk.suggested_mitigation.lower()

    # Check resource mitigation
    resource_risk = next((r for r in result.risks if r.category == "Resource"), None)
    assert resource_risk is not None
    assert "reallocate available engineers" in resource_risk.suggested_mitigation.lower() or "prioritize critical deliverables" in resource_risk.suggested_mitigation.lower()

    # Check dependency mitigation
    dep_risk = next((r for r in result.risks if r.category == "Dependency"), None)
    assert dep_risk is not None
    assert "secops" in dep_risk.suggested_mitigation.lower() or "approval deadline" in dep_risk.suggested_mitigation.lower()

    # Check bottleneck mitigation
    bot_risk = next((r for r in result.risks if r.category == "Bottleneck"), None)
    assert bot_risk is not None
    assert "worker memory" in bot_risk.suggested_mitigation.lower() or "network communication" in bot_risk.suggested_mitigation.lower()

    # Check schedule mitigation
    sched_risk = next((r for r in result.risks if r.category == "Schedule"), None)
    assert sched_risk is not None
    assert "rebaseline" in sched_risk.suggested_mitigation.lower() or "critical-path" in sched_risk.suggested_mitigation.lower()


def test_risk_agent_summary_counts_and_formatting() -> None:
    text = """
    Milestone 1 is delayed by 2 weeks due to critical defects.
    Cloud spend exceeded budget by 15% due to unoptimized cluster scaling.
    Understaffed engineering team with a shortage of senior backend developers.
    Blocked by SecOps approval for external OAuth keys.
    High memory consumption in worker pods causing intermittent latency spikes.
    Integration testing has not started before final deployment.
    """
    agent = RiskAgent()
    result = agent.analyze(text=text, filename="summary_test.txt")

    assert len(result.risks) == 6
    summary = result.delivery_concerns_summary

    # Total risk count in summary
    assert "6 risk findings" in summary

    # Category counts match
    assert f"{result.schedule_risks_count} schedule" in summary
    assert f"{result.budget_risks_count} budget" in summary

    # Overall risk level mentioned
    assert result.overall_risk_level in ["Critical", "High"]
    assert f"Overall delivery risk is rated {result.overall_risk_level}" in summary

    # Key issues present
    assert "Key issues:" in summary


def test_risk_agent_document_formats_compatibility() -> None:
    from pathlib import Path
    from app.services.document_ingestion import DocumentIngestionService

    svc = DocumentIngestionService()
    agent = RiskAgent()

    # 1. Charter (clean baseline - should have 0 risks)
    charter_path = Path("backend/sample_data/project_charter.pdf")
    if charter_path.exists():
        doc = svc.ingest(charter_path.name, charter_path.read_bytes())
        res = agent.analyze(text=doc.text, filename=charter_path.name)
        assert len(res.risks) == 0
        assert res.overall_risk_level == "Low"

    # 2. Progress Report (DOCX - contains real risks, no heading risks)
    docx_path = Path("backend/sample_data/progress_report.docx")
    if docx_path.exists():
        doc = svc.ingest(docx_path.name, docx_path.read_bytes())
        res = agent.analyze(text=doc.text, filename=docx_path.name)
        assert len(res.risks) >= 5
        titles = [r.title for r in res.risks]
        assert not any("Schedule and Delivery Risks" in t for t in titles)
        assert not any("Budget and Resource Constraints" in t for t in titles)
        assert not any("Executive Delivery Summary" in t for t in titles)

    # 3. Meeting Notes (TXT - contains blockers and delays, no markdown heading risks)
    txt_path = Path("backend/sample_data/meeting_notes.txt")
    if txt_path.exists():
        doc = svc.ingest(txt_path.name, txt_path.read_bytes())
        res = agent.analyze(text=doc.text, filename=txt_path.name)
        assert len(res.risks) >= 5
        titles = [r.title for r in res.risks]
        assert not any("## Delayed Activities" in t for t in titles)
        assert not any("## Current Blockers" in t for t in titles)


def test_risk_agent_category_counts_consistency_and_breakdown() -> None:
    """Verify that category counts strictly match the individual risk findings array."""
    progress_text = """
    Enterprise Cloud Analytics Platform - Monthly Progress Report
    Reporting Period: Q3 2026
    Prepared by: Project Delivery Management

    1. Executive Project Summary
    The Enterprise Cloud Analytics Platform (ECAP) aims to build a modern telemetry and analytics infrastructure. Overall progress has slowed due to security review backlogs and technical dependencies.

    2. Schedule and Delivery Risks
    - Milestone 2 (Security Sign-off & Warehouse Integration) is delayed by 3 weeks due to pending SecOps compliance approvals and external API rate limits.
    - The target completion date of 2026-10-15 is at risk of slipping into November 2026.
    - Schedule delay: Security compliance review backlog is directly blocking the deployment of the OAuth Gateway.
    - Dependency gap: The data warehouse sync pipeline depends on the completion of the Kafka brokers and schema validation module.

    3. Budget and Resource Constraints
    - Budget overrun: Cloud infrastructure expenditure exceeded budget by 22% due to over-provisioned staging clusters.
    - Resource constraint: The frontend engineering team is currently understaffed, creating a bandwidth bottleneck for dashboard widget completion.
    - Shortage of senior site reliability engineers has contributed to deployment pipeline instability.

    4. Technical Bottlenecks
    - Technical bottleneck: High memory consumption in worker pods and intermittent cross-region network latency spikes exceeding 1200ms.
    """
    agent = RiskAgent()
    result = agent.analyze(text=progress_text, filename="progress_report.docx")

    # Verify total deduplicated risks count is 7 (two Milestone 2 bullets consolidated into 1 schedule risk)
    assert len(result.risks) == 7

    # Category counts calculated from findings
    cat_counts = {r.category: sum(1 for x in result.risks if x.category == r.category) for r in result.risks}
    assert cat_counts.get("Schedule", 0) == 2
    assert cat_counts.get("Budget", 0) == 1
    assert cat_counts.get("Dependency", 0) == 1
    assert cat_counts.get("Resource", 0) == 2
    assert cat_counts.get("Bottleneck", 0) == 1

    # Verify model fields agree with category counts
    assert result.schedule_risks_count == 2
    assert result.budget_risks_count == 1
    assert result.dependency_risks_count == 1
    assert result.resource_risks_count == 2
    assert result.bottleneck_risks_count == 1
    assert sum([
        result.schedule_risks_count,
        result.budget_risks_count,
        result.dependency_risks_count,
        result.resource_risks_count,
        result.bottleneck_risks_count,
    ]) == len(result.risks)

    # Verify summary paragraph matches
    assert "7 risk findings: 2 schedule, 1 budget, 1 dependency, 2 resource, 1 bottleneck" in result.delivery_concerns_summary


def test_risk_agent_delivery_forecast_accuracy_and_deduplication() -> None:
    """Verify delivery forecasts preserve original milestone names, avoid generic placeholders, and deduplicate."""
    progress_text = """
    2. Schedule and Delivery Risks
    - Milestone 2 (Security Sign-off & Warehouse Integration) is delayed by 3 weeks due to pending SecOps compliance approvals and external API rate limits.
    - The target completion date of 2026-10-15 is at risk of slipping into November 2026.
    - Schedule delay: Security compliance review backlog is directly blocking the deployment of the OAuth Gateway.
    """
    agent = RiskAgent()
    result = agent.analyze(text=progress_text, filename="progress_report.docx")

    # Verify no generic "Project Milestone" in forecast cards
    forecast_names = [f.milestone_name for f in result.delivery_forecasts]
    assert not any("Project Milestone" in name for name in forecast_names)
    assert not any("Project Scheduled Milestone" in name for name in forecast_names)

    # Verify original milestone name preserved and deduplicated into single card
    m2_forecasts = [f for f in result.delivery_forecasts if "Milestone 2" in f.milestone_name]
    assert len(m2_forecasts) == 1, "Milestone 2 should have exactly 1 consolidated forecast card, not duplicates"

    m2 = m2_forecasts[0]
    assert "Milestone 2 (Security Sign-off & Warehouse Integration)" in m2.milestone_name
    assert m2.actual_deadline == "2026-10-15"
    assert m2.forecasted_date == "November 2026"
    assert "Future predicted delay" in m2.predicted_delay_reason or "delayed" in m2.predicted_delay_reason

    # Verify OAuth Gateway forecast has actual name and clearly indicates missing date
    oauth_forecasts = [f for f in result.delivery_forecasts if "OAuth Gateway" in f.milestone_name]
    assert len(oauth_forecasts) == 1
    oauth = oauth_forecasts[0]
    assert oauth.actual_deadline == "Date not specified"


def test_risk_agent_date_aware_interpretation() -> None:
    """Verify that current date distinguishes overdue deadlines from future predicted delays."""
    from app.agents.risk_agent import interpret_schedule_risk

    # 1. Past deadline relative to current date -> Overdue
    status_overdue, sev_overdue, reason_overdue = interpret_schedule_risk(
        "Milestone 1 is delayed and incomplete.",
        deadline="2026-09-15",
        current_date="2026-11-20",
    )
    assert status_overdue == "Overdue milestone"
    assert sev_overdue == "Critical"
    assert "2026-09-15" in reason_overdue

    # 2. Future deadline relative to current date with predicted slip -> Future predicted delay
    status_future, sev_future, reason_future = interpret_schedule_risk(
        "Target completion date of 2026-12-15 is at risk of slipping into January 2027.",
        deadline="2026-12-15",
        current_date="2026-11-20",
        forecasted_date="January 2027",
    )
    assert status_future == "Future predicted delay"
    assert sev_future == "High"
    assert "January 2027" in reason_future

    # 3. Historical delay recovered -> Historical delay
    status_hist, sev_hist, _ = interpret_schedule_risk(
        "Database migration was delayed by 2 weeks but issue was resolved.",
        deadline="2026-08-01",
        current_date="2026-11-20",
    )
    assert status_hist == "Historical delay"


def test_risk_agent_structured_csv_row_parsing() -> None:
    """Validate that CSV task matrix rows are parsed into structured clean titles instead of raw commas."""
    csv_text = """
Task ID,Task Name,Deliverable,Owner,Priority,Status,Deadline,Dependencies,Notes
TSK-101,Deploy Kafka Ingestion Brokers,Cloud Telemetry Ingestion Pipeline,Alice Chen,High,Completed,2026-08-10,None,Deployed to Kubernetes cluster successfully
TSK-102,Configure RBAC OAuth Gateway,Unified RBAC Security Gateway,Bob Martinez,Critical,In progress,2026-09-28,SecOps Approval,Blocked by security compliance review
TSK-104,Execute Staging Database Migration,Automated Data Warehouse Sync,Unassigned,High,Pending,2026-09-30,Kafka Pipeline,Migration tests failing on staging
TSK-105,Cloud Cost Containment Audit,Budget Optimization,David Kim,High,Pending,2026-10-05,None,Cloud spend exceeded budget by 22%
"""
    agent = RiskAgent()
    res = agent.analyze(text=csv_text, filename="task_matrix.csv")

    # Completed task TSK-101 should not be classified as a risk
    assert not any("TSK-101" in r.description and "Completed" in r.description for r in res.risks)

    # Active risk tasks should be extracted with clean titles
    assert len(res.risks) >= 3
    for r in res.risks:
        # Title must NEVER be a raw comma-separated CSV row
        assert r.title.count(",") < 3, f"Title should not be raw CSV row: {r.title}"
        assert not r.title.startswith("TSK-102,Configure"), f"Raw CSV in title: {r.title}"

    # Verify category and severity assignment
    oauth_risk = next(r for r in res.risks if "OAuth" in r.title or "RBAC" in r.title)
    assert oauth_risk.severity == "Critical"
    assert oauth_risk.category in ["Dependency", "Schedule"]
    assert any(k in oauth_risk.title for k in ["Blocked", "Configure", "OAuth", "RBAC", "SecOps"])

    budget_risk = next(r for r in res.risks if "Cost" in r.title or "Budget" in r.title or "spend" in r.title.lower())
    assert budget_risk.category == "Budget"
    assert budget_risk.severity in ["High", "Critical"]


def test_risk_agent_semantic_deduplication_cross_document() -> None:
    """Validate semantic deduplication of overlapping risk findings across multiple documents."""
    overlapping_text = """
# Sprint 14 Meeting Notes
- Blocker 1: Ingestion pipeline blocked by SecOps approval for external OAuth token exchange (Owner: Bob Martinez).
- Blocker 2: Database migration scripts failing on staging cluster due to schema mismatch with legacy tables.
- Activity: Database migration staging run is delayed by 10 days due to schema syntax incompatibilities.

Enterprise Progress Report Q3
- Schedule delay: Security compliance review backlog is directly blocking the deployment of the OAuth Gateway.
- Budget overrun: Cloud infrastructure expenditure exceeded budget by 22% due to over-provisioned staging clusters.

Task Matrix CSV:
TSK-102,Configure RBAC OAuth Gateway,Unified RBAC Security Gateway,Bob Martinez,Critical,In progress,2026-09-28,SecOps Approval,Blocked by security compliance review
TSK-104,Execute Staging Database Migration,Automated Data Warehouse Sync,Unassigned,High,Pending,2026-09-30,Kafka Pipeline,Migration tests failing on staging
TSK-105,Cloud Cost Containment Audit,Budget Optimization,David Kim,High,Pending,2026-10-05,None,Cloud spend exceeded budget by 22%
"""
    agent = RiskAgent()
    res = agent.analyze(text=overlapping_text, filename="unified_project_corpus.txt")

    # 1. Exactly ONE canonical risk for OAuth SecOps approval
    secops_risks = [r for r in res.risks if any(k in f"{r.title} {r.description}".lower() for k in ["secops", "oauth gateway", "rbac oauth"])]
    assert len(secops_risks) == 1, f"Expected 1 deduplicated SecOps risk, found {len(secops_risks)}"
    canonical_secops = secops_risks[0]
    assert canonical_secops.severity == "Critical"  # Highest justified severity
    assert len(canonical_secops.supporting_evidence) >= 2  # Evidence merged across multiple mentions

    # 2. Exactly ONE canonical risk for Database Migration failure/delay
    migration_risks = [r for r in res.risks if "migration" in f"{r.title} {r.description}".lower()]
    assert len(migration_risks) == 1, f"Expected 1 deduplicated Migration risk, found {len(migration_risks)}"
    assert migration_risks[0].severity in ["Critical", "High"]

    # 3. Exactly ONE canonical risk for Cloud Budget overrun
    budget_risks = [r for r in res.risks if "budget" in r.category or "budget" in f"{r.title} {r.description}".lower()]
    assert len(budget_risks) == 1, f"Expected 1 deduplicated Budget risk, found {len(budget_risks)}"

    # 4. Strict consistency between category counts and total findings
    assert sum(res.category_counts.values()) == len(res.risks)


def test_risk_agent_compound_bottleneck_splitting() -> None:
    """Validate that technical bottleneck findings accurately capture memory and latency issues."""
    compound_text = """
    Technical Bottlenecks:
    - Technical bottleneck: High memory consumption in worker pods and intermittent cross-region network latency spikes exceeding 1200ms.
    """
    agent = RiskAgent()
    res = agent.analyze(text=compound_text, filename="progress.docx")

    assert len(res.risks) >= 1
    assert any("memory" in r.description.lower() for r in res.risks)
    assert any("latency" in r.description.lower() for r in res.risks)
    assert res.category_counts.get("Bottleneck", 0) >= 1


def test_dynamic_past_today_and_future_date_forecast_classification() -> None:
    """Verify past/today/future dates classify dynamically without hardcoding dates or false future labels."""
    from datetime import date, timedelta
    from app.agents.risk_agent import interpret_schedule_risk

    today = date.today()
    past_dl = (today - timedelta(days=30)).isoformat()
    today_dl = today.isoformat()
    future_dl = (today + timedelta(days=45)).isoformat()
    future_window = (today + timedelta(days=90)).isoformat()
    past_window = "2020-02-28"

    # 1. Past target + past slip window (dynamic system date, no explicit current_date passed)
    lbl_past, sev_past, reason_past = interpret_schedule_risk(
        f"Milestone 2 target date of {past_dl} is at risk of slipping into {past_window}.",
        deadline=past_dl,
        forecasted_date=past_window,
    )
    assert lbl_past == "Overdue milestone"
    assert sev_past == "Critical"
    assert "Future predicted delay" not in reason_past
    assert "Upcoming deadline" not in reason_past
    assert past_dl in reason_past
    assert past_window in reason_past

    # 2. Target due TODAY
    lbl_today, sev_today, reason_today = interpret_schedule_risk(
        f"Milestone 3 target date {today_dl} is delayed.",
        deadline=today_dl,
    )
    assert lbl_today == "Due today (at risk)"
    assert sev_today == "High"
    assert today_dl in reason_today

    # 3. Truly future target date + future slip window
    lbl_fut, sev_fut, reason_fut = interpret_schedule_risk(
        f"Milestone 4 target date of {future_dl} is at risk of slipping into {future_window}.",
        deadline=future_dl,
        forecasted_date=future_window,
    )
    assert lbl_fut == "Future predicted delay"
    assert sev_fut == "High"
    assert future_dl in reason_fut
    assert future_window in reason_fut

    # 4. End-to-end RiskAgent preserves original dates on past target without calling it future delay
    past_doc = (
        f"2. Schedule and Delivery Risks\n"
        f"- Milestone 2 (Security Sign-off) is delayed; target completion date of {past_dl} is at risk of slipping into {past_window}.\n"
    )
    res = RiskAgent().analyze(text=past_doc, filename="progress_report.docx")
    fc = next(f for f in res.delayed_milestones_forecast if "Milestone 2" in f.milestone_name)
    assert fc.actual_deadline == past_dl
    assert fc.forecasted_date == past_window
    assert fc.delay_severity == "Critical"
    assert "Future predicted delay" not in fc.predicted_delay_reason


def test_milestone2_duplicate_schedule_risks_consolidated_and_date_aware_descriptions() -> None:
    """Verify FIX 1 (Milestone 2 risk dedup) and FIX 2 (injectable past/today/future risk descriptions)."""
    text = """
    2. Schedule and Delivery Risks
    - Milestone 2 (Security Sign-off & Warehouse Integration) is delayed by 3 weeks due to pending SecOps compliance approvals and external API rate limits.
    - The target completion date of 2026-10-15 is at risk of slipping into November 2026.
    - Dependency gap: The data warehouse sync pipeline depends on Kafka schema validation.
    """
    agent = RiskAgent()

    # Past reference date (2026-12-05): both 2026-10-15 and November 2026 have passed
    res_past = agent.analyze(text=text, filename="progress_report.docx", reference_date="2026-12-05")
    m2_risks = [r for r in res_past.risks if r.category == "Schedule" and "milestone 2" in r.title.lower()]
    assert len(m2_risks) == 1
    m2 = m2_risks[0]
    assert len(m2.supporting_evidence) == 2
    assert m2.severity == "High"
    assert "2026-10-15" in m2.description
    assert "have both passed without confirmed completion" in m2.description
    assert "has passed as of 2026-12-05" in m2.potential_impact
    # Distinct Dependency risk preserved separately
    assert any(r.category == "Dependency" for r in res_past.risks)

    # Current reference date matching 2026-10-15
    res_today = agent.analyze(text=text, filename="progress_report.docx", reference_date="2026-10-15")
    m2_today = next(r for r in res_today.risks if "milestone 2" in r.title.lower())
    assert "due today" in m2_today.description

    # Future reference date before 2026-10-15
    res_future = agent.analyze(text=text, filename="progress_report.docx", reference_date="2026-09-01")
    m2_future = next(r for r in res_future.risks if "milestone 2" in r.title.lower())
    assert "have both passed" not in m2_future.description
    assert "has passed" not in m2_future.description
    assert "due today" not in m2_future.description


def test_risk_agent_extracts_explicit_numeric_probability_impact_and_never_fabricates_missing() -> None:
    """Explicit 1-5 Probability, Impact, Risk Score, and Owner are extracted accurately; missing values remain None."""
    scored_text = """
2. Schedule and Budget Risks
- Budget overrun: Cloud spend exceeded budget by 22% (Risk ID: RSK-003, Category: Budget, Probability: 4, Impact: 4, Risk Level: High, Owner: David Kim).
- Dependency gap: OAuth Gateway blocked pending SecOps compliance review (Risk ID: RSK-002, Category: Dependency, Probability: 5, Impact: 5, Risk Level: Critical, Owner: Bob Martinez).
- Data migration risk: Legacy staging migration failing on schema mismatch (Risk ID: RSK-007, Category: Bottleneck, Probability: 5, Impact: 4, Owner: Unassigned).
"""
    res_scored = RiskAgent().analyze(text=scored_text, filename="progress_report.docx")
    budget = next(r for r in res_scored.risks if r.category == "Budget")
    assert budget.probability == 4
    assert budget.impact == 4
    assert budget.risk_score == 16
    assert budget.owner == "David Kim"

    dep = next(r for r in res_scored.risks if r.category == "Dependency")
    assert dep.probability == 5
    assert dep.impact == 5
    assert dep.risk_score == 25
    assert dep.owner == "Bob Martinez"

    mig = next(r for r in res_scored.risks if r.category == "Bottleneck")
    assert mig.probability == 5
    assert mig.impact == 4
    assert mig.risk_score == 20
    assert mig.owner == "Unassigned"

    # When documents do NOT provide Probability/Impact/Owner, values remain None (never fabricated)
    unscored_text = """
- Schedule delay: Release candidate rollout delayed by 2 weeks due to late environment setup.
"""
    res_unscored = RiskAgent().analyze(text=unscored_text, filename="weekly_update.txt")
    assert len(res_unscored.risks) == 1
    assert res_unscored.risks[0].probability is None
    assert res_unscored.risks[0].impact is None
    assert res_unscored.risks[0].risk_score is None
    assert res_unscored.risks[0].owner is None


def test_ecap_sample_corpus_exposes_complete_scored_risk_register() -> None:
    """Upgraded root ECAP corpus provides 14 aligned risks where source Risk IDs match risk_id and evidence."""
    import re
    from pathlib import Path
    from app.services.document_ingestion import DocumentIngestionService
    from app.services.agent_orchestrator import AgentOrchestratorService
    from app.models.agent_models import MultiAgentAnalysisRequest

    sample_dir = Path(__file__).resolve().parents[1] / "sample_data"
    ingestion = DocumentIngestionService()
    combined = "\n\n".join(
        ingestion.ingest(name, (sample_dir / name).read_bytes()).text
        for name in ["project_charter.pdf", "progress_report.docx", "project_proposal.txt", "meeting_notes.txt", "task_list.csv"]
    )
    res = RiskAgent().analyze(text=combined, filename="ECAP")
    assert len(res.risks) == 14
    assert any(r.severity == "Low" for r in res.risks)
    assert any(r.severity == "Critical" for r in res.risks)
    for r in res.risks:
        assert r.probability in {1, 2, 3, 4, 5}, f"{r.risk_id} missing probability"
        assert r.impact in {1, 2, 3, 4, 5}, f"{r.risk_id} missing impact"
        assert r.risk_score == r.probability * r.impact
        assert r.owner is not None
        # Every inline Risk ID tag in single-risk description matches canonical risk_id
        for inline_id in re.findall(r"\bRisk\s*ID\s*[:=]\s*(RSK-\d+)\b", r.description, re.I):
            assert inline_id.upper() == r.risk_id

    rsk6 = next(r for r in res.risks if r.risk_id == "RSK-006")
    assert "RBAC Security Gateway" in rsk6.title
    assert "RSK-006" in rsk6.description
    rsk2 = next(r for r in res.risks if r.risk_id == "RSK-002")
    assert "OAuth Gateway" in rsk2.title

    # Orchestrator marks past-due unconfirmed MLS-003 (2026-12-10 < 2026-12-18) as overdue and never emits '$70' action item
    orch = AgentOrchestratorService(rag_service=None)
    report = orch.analyze_project(MultiAgentAnalysisRequest(text=combined))
    ms_by_id = {m.milestone_id: m for m in report.scope_and_deliverables.milestones}
    assert ms_by_id["MLS-001"].status == "completed"
    assert ms_by_id["MLS-002"].status == "delayed"
    assert ms_by_id["MLS-003"].status == "overdue"
    assert all(a.assigned_person != "$70" for a in report.blockers_and_actions.action_items)
    assert any("Milestone 3" in f.milestone_name for f in report.risk_and_forecasting.delayed_milestones_forecast)


def test_risk_agent_extracts_parenthetical_scale_scores_and_ignores_document_control_metadata() -> None:
    """Verify P×I scoring works for both 'Probability: 5' and 'Probability (1-5): 5', without fabricating missing scores or flagging headers."""
    doc = """
    - Project ID: PRJ-BF-2026-01
    - Author & Responsible Owner: Kavita Deshpande
    - Purpose & Scope: Track schedule delays, budget risks, and vendor dependencies cleanly.
    - Supporting Evidence: Daily Standups & Risk Register
    - 1. Review completed historical deliverables vs overdue targets as of December 2026.

    Row 1: Risk ID: RSK-001; Risk Statement: DB2 COMP-3 dormant account encoding mismatch stalls MS-2; Root Cause: Packed-decimal nibbles unsupported.; Probability (1-5): 5; Impact (1-5): 5; Risk Score: 25; Severity: Critical; Category: Bottleneck; Owner: Dr. Arvind Narayan; Affected Deliverables: DEL-02, MS-02; Mitigation Plan: Deploy normalization UDF.; Status: Blocked
    Row 2: Risk ID: RSK-002; Risk Statement: Cloud infrastructure overrun on staging replicas; Probability: 4; Impact: 3; Category: Budget; Owner: Suresh Gowda; Affected Deliverables: DEL-01; Mitigation Plan: Enforce auto-shutdown.
    Row 3: Risk ID: RSK-003; Risk Statement: Legacy HSM patch schedule slippage; Category: Dependency; Affected Deliverables: DEL-04; Mitigation Plan: Run standby key simulation.
    """
    res = RiskAgent().analyze(text=doc, filename="15_risk_register.csv")

    assert not any("Purpose & Scope" in (r.title + r.description) for r in res.risks)
    assert not any("Review completed historical" in (r.title + r.description) for r in res.risks)
    by_id = {r.risk_id: r for r in res.risks}

    assert by_id["RSK-001"].probability == 5
    assert by_id["RSK-001"].impact == 5
    assert by_id["RSK-001"].risk_score == 25
    assert by_id["RSK-001"].category == "Bottleneck"
    assert by_id["RSK-001"].owner == "Dr. Arvind Narayan"

    assert by_id["RSK-002"].probability == 4
    assert by_id["RSK-002"].impact == 3
    assert by_id["RSK-002"].risk_score == 12
    assert by_id["RSK-002"].category == "Budget"

    # Never fabricate missing P/I or owner
    assert by_id["RSK-003"].probability is None
    assert by_id["RSK-003"].impact is None
    assert by_id["RSK-003"].risk_score is None
    assert by_id["RSK-003"].owner is None


def test_risk_agent_excludes_srs_dependencies_brd_requirements_and_normalizes_inline_tags() -> None:
    """Exclude ACT depends-on rows, FR requirement specs, and sprint planning directives; normalize [Category | Severity]."""
    doc = """
    ACT-001 (DEL-01): depends on None — Acceptance: p95 <= 40 ms verified
    ACT-002 (DEL-02): depends on ACT-001 — Acceptance: 0 negative counts
    FR-02 | Dual-PSP Circuit Breaker | Route traffic automatically within 2.5s if primary timeout > 4%. | DEL-03 | Swati Joshi | Critical | OBJ-03
    Close overdue remediation items identified as of 2026-12-21, assign all unassigned tasks, and prepare Q1 2027 verification milestones.
    - RSK-003 [Resource | P:2 x I:2=4 Low]: QA Playwright visual test coverage missing for promo banners.
    """
    res = RiskAgent().analyze(text=doc, filename="02_business_requirements_document.docx")
    assert len(res.risks) == 1
    r = res.risks[0]
    assert r.risk_id == "RSK-003"
    assert r.category == "Resource"
    assert r.severity == "Low"
    assert "marked as" not in r.title
    assert not any(x in (r.title + r.description) for x in ("ACT-001", "FR-02", "Close overdue remediation"))


def test_resource_risks_have_distinct_source_grounded_impact_and_mitigation_and_clean_schedule_forecast() -> None:
    """Verify RSK-005/006 get distinct source-grounded impact & mitigation and schedule forecast avoids nested quotes/dashes."""
    doc = """
    2. Schedule and Delivery Risks
    - Milestone 2 (Security Sign-off & Warehouse Integration) is delayed by 3 weeks due to pending SecOps compliance approvals and external API rate limits.
    - The target completion date of 2026-10-15 is at risk of slipping into November 2026.
    - Schedule delay: Security compliance review backlog is directly blocking the deployment of the OAuth Gateway.
    - Dependency gap: The data warehouse sync pipeline depends on the completion of the Kafka brokers and schema validation module.

    3. Budget and Resource Constraints
    - Budget overrun: Cloud infrastructure expenditure exceeded budget by 22% due to over-provisioned staging clusters.
    - Resource constraint: The frontend engineering team is currently understaffed, creating a bandwidth bottleneck for dashboard widget completion.
    - Shortage of senior site reliability engineers has contributed to deployment pipeline instability.

    4. Technical Bottlenecks
    - Technical bottleneck: High memory consumption in worker pods and intermittent cross-region network latency spikes exceeding 1200ms.
    """
    res = RiskAgent().analyze(text=doc, filename="progress_report_q3.docx")
    assert len(res.risks) == 7
    assert res.category_counts == {
        "Schedule": 2,
        "Budget": 1,
        "Dependency": 1,
        "Resource": 2,
        "Bottleneck": 1,
        "Delivery": 0,
    }

    by_id = {r.risk_id: r for r in res.risks}
    r3, r5, r6 = by_id["RSK-003"], by_id["RSK-005"], by_id["RSK-006"]
    assert r3.potential_impact == (
        "Delay in Kafka broker and schema validation readiness may prevent the data warehouse synchronization pipeline from progressing."
    )
    assert r5.potential_impact != r6.potential_impact
    assert r5.suggested_mitigation != r6.suggested_mitigation
    assert r5.potential_impact == (
        "Reduced frontend engineering capacity may delay dashboard widget completion and affect the planned delivery schedule."
    )
    assert r6.potential_impact == (
        "Deployment pipeline instability may interrupt release activities, delay deployments, and affect downstream delivery milestones."
    )
    assert "site reliability engineers" in r6.suggested_mitigation.lower()

    oauth = next(f for f in res.delivery_forecasts if "OAuth Gateway" in f.milestone_name)
    assert oauth.predicted_delay_reason == (
        "Schedule delay: Security compliance review backlog is directly blocking the deployment of the OAuth Gateway."
    )
    assert not oauth.predicted_delay_reason.startswith("Schedule delay documented:")
    assert oauth.supporting_evidence
    assert "Security compliance review backlog" in oauth.supporting_evidence[0].snippet

    # Verify extracted risk descriptions and potential_bottlenecks strip leading list dashes cleanly
    assert not any(r.description.lstrip().startswith("-") for r in res.risks)
    assert r3.description == (
        "Dependency gap: The data warehouse sync pipeline depends on the completion of the Kafka brokers and schema validation module."
    )
    assert all(not b.lstrip().startswith("-") for b in res.potential_bottlenecks)
    assert any(b.startswith("Technical bottleneck: High memory consumption") for b in res.potential_bottlenecks)


def test_generate_risk_title_does_not_truncate_sre_shortage_mid_phrase() -> None:
    """Risk titles around 95 chars must remain complete rather than cutting off at 'has contributed'."""
    from app.agents.risk_agent import generate_risk_title

    raw = (
        "Resource constraint: Shortage of senior site reliability engineers has contributed "
        "to deployment pipeline instability (Risk ID: RSK-005, Category: Resource, Probability: 3, Impact: 4, Risk Level: High)."
    )
    title = generate_risk_title(raw, "Resource")
    assert title == "Shortage of senior site reliability engineers has contributed to deployment pipeline instability"
    assert not title.endswith("has contributed")






