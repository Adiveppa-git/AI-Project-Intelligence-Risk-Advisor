"""Pydantic schemas for Milestone 3: Conversational Project Intelligence Assistant."""

from typing import Literal

from pydantic import BaseModel, Field, model_validator


class ChatMessage(BaseModel):
    """Single message turn in conversational Q&A history."""

    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1)


class ProjectChatRequest(BaseModel):
    """Request payload for POST /api/agents/chat."""

    question: str
    conversation_history: list[ChatMessage] = Field(default_factory=list)
    document_id: str | None = None
    document_ids: list[str] = Field(default_factory=list)
    project_id: str | None = None
    scope_mode: Literal["project", "portfolio"] | None = None
    top_k: int = Field(default=8, ge=1, le=25)
    text: str | None = None
    filename: str | None = None

    @model_validator(mode="after")
    def validate_request(self) -> "ProjectChatRequest":
        if not self.question or not self.question.strip():
            raise ValueError("'question' cannot be empty or whitespace.")
        self.question = self.question.strip()

        if self.document_id is not None and not self.document_id.strip():
            raise ValueError("'document_id' cannot be empty or whitespace.")
        if self.document_id:
            self.document_id = self.document_id.strip()

        clean_ids = [d.strip() for d in self.document_ids if isinstance(d, str) and d.strip()]
        if self.document_ids and not clean_ids:
            raise ValueError("'document_ids' cannot contain only empty or whitespace values.")
        self.document_ids = list(dict.fromkeys(clean_ids))
        return self


class ChatCitation(BaseModel):
    """Source citation grounding an assistant response to an indexed document snippet."""

    document_id: str | None = None
    filename: str
    chunk_id: str | None = None
    snippet: str
    similarity: float | None = None


class ProjectChatResponse(BaseModel):
    """Structured grounded answer from the Conversational Project Intelligence Assistant."""

    answer: str
    intent: Literal[
        "status",
        "risks",
        "blockers",
        "milestones",
        "deliverables",
        "action_items",
        "progress_submission",
        "general",
    ] = "general"
    has_sufficient_evidence: bool = True
    confidence: Literal["high", "medium", "insufficient_evidence"] = "high"
    resolved_query: str
    citations: list[ChatCitation] = Field(default_factory=list)
    sources_analyzed: list[str] = Field(default_factory=list)
    follow_up_suggestions: list[str] = Field(default_factory=list)
    project_id: str | None = None
    project_title: str | None = None
    detected_projects: list[str] = Field(default_factory=list)
