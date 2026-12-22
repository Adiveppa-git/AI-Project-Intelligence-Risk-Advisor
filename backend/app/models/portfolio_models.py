"""Pydantic schemas for multi-project portfolio overview and cross-project aggregation."""

from datetime import datetime, timezone

from pydantic import BaseModel, Field


class ProjectOverviewItem(BaseModel):
    """Source-grounded status and metrics for a single project in the portfolio."""

    project_id: str
    project_name: str
    domain: str | None = None
    organization: str | None = None
    description: str | None = None
    document_count: int = Field(default=0, ge=0)
    chunk_count: int = Field(default=0, ge=0)
    analyzed: bool = False
    overall_health_score: int | None = None
    project_health: str = "Not Analyzed"
    scope_clarity_score: int | None = None
    timeline_risk_score: int | None = None
    blocker_impact_score: int | None = None
    risk_count: int | None = None
    risk_severity_counts: dict[str, int] = Field(default_factory=dict)
    risk_category_counts: dict[str, int] = Field(default_factory=dict)
    active_blocker_count: int | None = None
    milestone_count: int | None = None
    overdue_milestone_count: int | None = None
    deliverable_count: int | None = None
    action_item_count: int | None = None
    unassigned_action_count: int | None = None
    pending_decision_count: int | None = None
    last_analyzed_at: datetime | None = None
    last_indexed_at: str | None = None
    sources_analyzed: list[str] = Field(default_factory=list)
    is_outdated: bool = False


class PortfolioSummaryResponse(BaseModel):
    """Portfolio-wide aggregation derived strictly from indexed documents and persisted project reports."""

    generated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    total_projects: int = Field(default=0, ge=0)
    indexed_projects_count: int = Field(default=0, ge=0)
    analyzed_projects_count: int = Field(default=0, ge=0)
    unanalyzed_projects_count: int = Field(default=0, ge=0)
    total_documents: int = Field(default=0, ge=0)
    total_chunks: int = Field(default=0, ge=0)
    average_health_score: float | None = None
    health_distribution: dict[str, int] = Field(default_factory=dict)
    risk_severity_distribution: dict[str, int] = Field(default_factory=dict)
    risk_category_distribution: dict[str, int] = Field(default_factory=dict)
    total_risks: int = Field(default=0, ge=0)
    total_active_blockers: int = Field(default=0, ge=0)
    total_milestones: int = Field(default=0, ge=0)
    total_overdue_milestones: int = Field(default=0, ge=0)
    total_deliverables: int = Field(default=0, ge=0)
    projects: list[ProjectOverviewItem] = Field(default_factory=list)


class PortfolioAnalysisRequest(BaseModel):
    """Request payload for running multi-agent analysis across multiple projects."""

    project_ids: list[str] = Field(default_factory=list)
    top_k: int = Field(default=30, ge=1, le=50)
