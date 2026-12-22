"""Pydantic schemas for Milestone 3 Phase 2: Documentation Generation Agent."""

from datetime import datetime, timezone
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field, model_validator

from app.models.agent_models import (
    ActionItem,
    BlockerItem,
    DeadlineItem,
    DeliverableItem,
    HealthBreakdown,
    MilestoneItem,
    PendingDecision,
    ProjectIntelligenceReport,
    SourceEvidence,
    TeamResponsibility,
)

DocumentType = Literal[
    "scope",
    "risk_register",
    "action_items",
    "status_report",
    "user_stories",
    "completed_work",
]
ALL_DOCUMENT_TYPES: list[DocumentType] = [
    "scope",
    "risk_register",
    "action_items",
    "status_report",
    "user_stories",
    "completed_work",
]


class DocumentTraceItem(BaseModel):
    """A documented scope or objective statement paired with provenance metadata."""

    text: str
    evidence: list[SourceEvidence] = Field(default_factory=list)
    source_documents: list[str] = Field(default_factory=list)
    evidence_status: Literal["extracted", "document_level", "missing"] = "missing"


class ConflictingEvidenceItem(BaseModel):
    """Represents two conflicting facts across project documents without silent resolution."""

    conflict_id: str
    topic: str
    conflict_type: Literal["status_mismatch", "deadline_mismatch", "owner_mismatch", "other"] = "other"
    statement_a: str
    source_a: str = "Unknown"
    statement_b: str
    source_b: str = "Unknown"
    evidence: list[SourceEvidence] = Field(default_factory=list)
    resolution_note: str = "Requires stakeholder verification across source documents."


class ProjectScopeDocument(BaseModel):
    """Structured Project Scope Document synthesized from ScopeAnalysisResult."""

    project_title: str = "Unknown"
    start_date: str = "Not specified"
    end_date: str = "Not specified"
    deliverable_milestone_date_range: str = "Not specified"
    timeline_note: str = ""
    objectives: list[DocumentTraceItem] = Field(default_factory=list)
    goals: list[DocumentTraceItem] = Field(default_factory=list)
    in_scope: list[DocumentTraceItem] = Field(default_factory=list)
    out_of_scope: list[DocumentTraceItem] = Field(default_factory=list)
    deliverables: list[DeliverableItem] = Field(default_factory=list)
    milestones: list[MilestoneItem] = Field(default_factory=list)
    responsibilities: list[TeamResponsibility] = Field(default_factory=list)
    important_deadlines: list[DeadlineItem] = Field(default_factory=list)
    pending_deliverables: list[str] = Field(default_factory=list)
    source_documents: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    markdown: str = ""


class RiskRegisterEntry(BaseModel):
    """Single evidence-grounded entry in the generated Risk Register."""

    risk_id: str
    title: str
    description: str
    category: str
    severity: Literal["Critical", "High", "Medium", "Low"]
    likelihood: str = "Not specified"
    potential_impact: str
    mitigation: str
    mitigation_source: Literal["source_supported", "ai_generated", "not_specified"] = "not_specified"
    ai_recommended_mitigation: str | None = None
    owner: str = "Unassigned"
    owner_source: Literal["explicit_source", "linked_blocker", "explicit_deliverable", "explicit_milestone", "unassigned"] = "unassigned"
    source_status: str = "Not specified"
    derived_status: Literal["Blocked", "Open"] = "Open"
    status: Literal["Blocked", "Open"] = "Open"
    status_rationale: str = "Derived from risk analysis; no linked active blocker."
    affected_milestone_or_deliverable: str = "Not specified"
    related_blocker_ids: list[str] = Field(default_factory=list)
    merged_sources: list[str] = Field(default_factory=list)
    supporting_evidence: list[SourceEvidence] = Field(default_factory=list)


class RiskRegisterDocument(BaseModel):
    """Structured Risk Register synthesized from RiskAnalysisResult and linked blockers."""

    project_title: str = "Unknown"
    overall_risk_level: Literal["Critical", "High", "Medium", "Low"] = "Low"
    total_risks: int = Field(default=0, ge=0)
    category_breakdown: dict[str, int] = Field(default_factory=dict)
    entries: list[RiskRegisterEntry] = Field(default_factory=list)
    source_documents: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    markdown: str = ""


class ActionItemReport(BaseModel):
    """Structured Action Item Report synthesized from BlockerAnalysisResult."""

    project_title: str = "Unknown"
    total_actions: int = Field(default=0, ge=0)
    unassigned_count: int = Field(default=0, ge=0)
    open_count: int = Field(default=0, ge=0)
    completed_count: int = Field(default=0, ge=0)
    action_items: list[ActionItem] = Field(default_factory=list)
    pending_decisions: list[PendingDecision] = Field(default_factory=list)
    source_documents: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    markdown: str = ""


class CompletedWorkItem(BaseModel):
    """Completed deliverable, milestone, or action item traced from agent outputs."""

    item_id: str
    title: str
    source_type: Literal["deliverable", "milestone", "action_item", "task"]
    owner: str = "Unknown"
    completed_or_target_date: str = "Not specified"
    evidence: list[SourceEvidence] = Field(default_factory=list)
    evidence_status: Literal["extracted", "document_level", "missing"] = "missing"


class UserStoryItem(BaseModel):
    """Evidence-grounded Agile User Story derived from verified scope, deliverable, or objective items."""

    story_id: str
    title: str
    role: str = "Project Stakeholder"
    role_source: Literal["explicit_responsibility", "derived_stakeholder"] = "derived_stakeholder"
    user_story: str
    source_type: Literal["deliverable", "objective", "in_scope", "milestone"]
    related_item_id: str | None = None
    acceptance_criteria: list[str] = Field(default_factory=list)
    acceptance_criteria_status: Literal["extracted_from_source", "not_specified"] = "not_specified"
    owner: str = "Unassigned"
    target_date: str = "Not specified"
    supporting_evidence: list[SourceEvidence] = Field(default_factory=list)
    evidence_status: Literal["extracted", "document_level", "missing"] = "missing"


class UserStoriesDocument(BaseModel):
    """Structured Agile User Stories synthesized without inventing acceptance criteria."""

    project_title: str = "Unknown"
    total_stories: int = Field(default=0, ge=0)
    stories: list[UserStoryItem] = Field(default_factory=list)
    source_documents: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    markdown: str = ""


class CompletedWorkReport(BaseModel):
    """Standalone Completed Work Report grounded in deliverables, milestones, action items, and CSV tasks."""

    project_title: str = "Unknown"
    total_completed: int = Field(default=0, ge=0)
    items: list[CompletedWorkItem] = Field(default_factory=list)
    source_documents: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    markdown: str = ""


class ProjectStatusReport(BaseModel):
    """Consolidated Project Status Report combining health, milestones, risks, blockers, and completed work."""

    project_title: str = "Unknown"
    generated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    project_health: Literal["Healthy", "Needs Attention", "At Risk", "Critical"] = "Healthy"
    overall_health_score: int = Field(default=50, ge=10, le=99)
    health_breakdown: HealthBreakdown | None = None
    executive_summary: str = ""
    milestones: list[MilestoneItem] = Field(default_factory=list)
    top_risks: list[RiskRegisterEntry] = Field(default_factory=list)
    active_blockers: list[BlockerItem] = Field(default_factory=list)
    completed_work: list[CompletedWorkItem] = Field(default_factory=list)
    recommendations: list[str] = Field(default_factory=list)
    source_documents: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    markdown: str = ""


class DocumentationGenerationRequest(BaseModel):
    """Request payload for POST /api/agents/generate-documentation."""

    query: str | None = None
    text: str | None = None
    filename: str | None = None
    document_id: str | None = None
    document_ids: list[str] = Field(default_factory=list)
    project_id: str | None = None
    top_k: int = Field(default=15, ge=1, le=50)
    report: ProjectIntelligenceReport | None = None
    document_types: list[DocumentType] | None = None

    @model_validator(mode="after")
    def validate_inputs(self) -> "DocumentationGenerationRequest":
        has_text = bool(self.text and self.text.strip())
        has_doc_id = bool(self.document_id and self.document_id.strip())
        clean_doc_ids = [d.strip() for d in self.document_ids if isinstance(d, str) and d.strip()]
        has_doc_ids = bool(clean_doc_ids)
        has_project_id = bool(self.project_id and self.project_id.strip())
        has_report = self.report is not None

        if self.document_ids and not has_doc_ids:
            raise ValueError("'document_ids' cannot contain only empty or whitespace values.")

        if self.document_id is not None and not has_doc_id:
            raise ValueError("'document_id' cannot be empty or whitespace.")

        if self.project_id is not None and not has_project_id:
            raise ValueError("'project_id' cannot be empty or whitespace.")

        if not (has_report or has_text or has_doc_id or has_doc_ids or has_project_id):
            raise ValueError(
                "At least one usable input source must be provided: 'report', 'text', 'document_id', 'document_ids', or 'project_id'."
            )

        if has_report and (has_text or has_doc_id or has_doc_ids):
            raise ValueError(
                "Provide either an existing 'report' or raw/indexed sources ('text', 'document_id', 'document_ids'), not both."
            )

        if has_doc_id and has_doc_ids:
            doc_id_clean = self.document_id.strip()
            if doc_id_clean not in clean_doc_ids or len(clean_doc_ids) > 1:
                raise ValueError(
                    "Contradictory 'document_id' and 'document_ids' values supplied."
                )

        if self.document_types is not None:
            if len(self.document_types) == 0:
                raise ValueError("'document_types' must select at least one document type when provided.")
            self.document_types = list(dict.fromkeys(self.document_types))

        return self


class DocumentationBundleResponse(BaseModel):
    """Complete bundle containing requested evidence-grounded project documents."""

    bundle_id: str = Field(default_factory=lambda: str(uuid4()))
    generated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    project_title: str = "Unknown"
    sources_analyzed: list[str] = Field(default_factory=list)
    requested_document_types: list[DocumentType] = Field(
        default_factory=lambda: list(ALL_DOCUMENT_TYPES)
    )
    scope_document: ProjectScopeDocument | None = None
    risk_register: RiskRegisterDocument | None = None
    action_item_report: ActionItemReport | None = None
    status_report: ProjectStatusReport | None = None
    user_stories: UserStoriesDocument | None = None
    completed_work_report: CompletedWorkReport | None = None
    conflicting_evidence: list[ConflictingEvidenceItem] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    partial_failures: list[str] = Field(default_factory=list)
