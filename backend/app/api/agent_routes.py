"""API Routes for AI Agents and Multi-Agent Orchestration."""

import logging

from fastapi import APIRouter, HTTPException, status

logger = logging.getLogger(__name__)

from app.api.rag_routes import rag_service
from app.models.agent_models import (
    AgentAnalysisRequest,
    AgentStatusResponse,
    BlockerAnalysisResult,
    MultiAgentAnalysisRequest,
    ProjectIntelligenceReport,
    RiskAnalysisResult,
    ScopeAnalysisResult,
)
from app.models.chat_models import ProjectChatRequest, ProjectChatResponse
from app.models.documentation_models import (
    DocumentationBundleResponse,
    DocumentationGenerationRequest,
)
from app.models.portfolio_models import (
    PortfolioAnalysisRequest,
    PortfolioSummaryResponse,
    ProjectOverviewItem,
)
from app.services.agent_orchestrator import AgentOrchestratorService
from app.services.analysis_report_store import (
    AnalysisReportStore,
    AnalysisReportStoreError,
)
from app.services.embeddings import EmbeddingError
from app.services.vector_store import VectorStoreError

router = APIRouter(prefix="/agents", tags=["agents"])
report_store = AnalysisReportStore()
orchestrator = AgentOrchestratorService(rag_service=rag_service, report_store=report_store)


@router.post(
    "/analyze-scope",
    response_model=ScopeAnalysisResult,
    status_code=status.HTTP_200_OK,
    summary="Extract project scope, deliverables, and milestones",
)
def analyze_scope(request: AgentAnalysisRequest) -> ScopeAnalysisResult:
    """Run Scope and Deliverable Extraction Agent on uploaded or indexed project documentation."""
    try:
        return orchestrator.analyze_scope(request)
    except Exception as exc:
        logger.exception("analyze_scope failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Scope extraction failed due to an internal processing error.",
        ) from exc


@router.post(
    "/detect-risks",
    response_model=RiskAnalysisResult,
    status_code=status.HTTP_200_OK,
    summary="Detect project risks, schedule challenges, and delivery forecasts",
)
def detect_risks(request: AgentAnalysisRequest) -> RiskAnalysisResult:
    """Run Risk Detection and Delivery Forecasting Agent on project documentation."""
    try:
        return orchestrator.detect_risks(request)
    except Exception as exc:
        logger.exception("detect_risks failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Risk detection failed due to an internal processing error.",
        ) from exc


@router.post(
    "/identify-blockers",
    response_model=BlockerAnalysisResult,
    status_code=status.HTTP_200_OK,
    summary="Identify blockers, unresolved issues, decisions, and action items",
)
def identify_blockers(request: AgentAnalysisRequest) -> BlockerAnalysisResult:
    """Run Blocker and Action Item Identification Agent on project notes and documentation."""
    try:
        return orchestrator.identify_blockers(request)
    except Exception as exc:
        logger.exception("identify_blockers failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Blocker identification failed due to an internal processing error.",
        ) from exc


@router.post(
    "/analyze-project",
    response_model=ProjectIntelligenceReport,
    status_code=status.HTTP_200_OK,
    summary="Generate a consolidated multi-agent project intelligence report",
)
def analyze_project(request: MultiAgentAnalysisRequest) -> ProjectIntelligenceReport:
    """Coordinate Scope, Risk, and Blocker agents into a consolidated enterprise project intelligence report."""
    try:
        report = orchestrator.analyze_project(request)
        report_store.save(report, project_id=report.project_id or request.project_id)
        return report
    except AnalysisReportStoreError as exc:
        logger.exception("Failed to persist latest multi-agent analysis report")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Multi-agent analysis completed but the latest report could not be saved.",
        ) from exc
    except Exception as exc:
        logger.exception("analyze_project failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Multi-agent project analysis failed due to an internal processing error.",
        ) from exc


@router.get(
    "/latest-report",
    response_model=ProjectIntelligenceReport | None,
    status_code=status.HTTP_200_OK,
    summary="Retrieve the latest successfully saved multi-agent analysis report",
)
def latest_report(project_id: str | None = None) -> ProjectIntelligenceReport | None:
    """Return the persisted report without triggering a new analysis."""
    try:
        return report_store.load(project_id=project_id)
    except AnalysisReportStoreError as exc:
        logger.exception("Failed to read latest multi-agent analysis report")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The latest analysis report is temporarily unavailable.",
        ) from exc


@router.get(
    "/projects",
    response_model=list[ProjectOverviewItem],
    status_code=status.HTTP_200_OK,
    summary="List registered and indexed enterprise projects with source-grounded metrics",
)
def list_projects() -> list[ProjectOverviewItem]:
    """Return per-project document counts, chunk counts, and real persisted intelligence metrics."""
    try:
        return orchestrator.list_projects()
    except Exception as exc:
        logger.exception("list_projects failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not load project portfolio metrics.",
        ) from exc


@router.get(
    "/portfolio-summary",
    response_model=PortfolioSummaryResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve portfolio-wide summary across all registered and indexed projects",
)
def portfolio_summary() -> PortfolioSummaryResponse:
    """Aggregate health, risk, blocker, and milestone distributions from real project reports."""
    try:
        return orchestrator.get_portfolio_summary()
    except Exception as exc:
        logger.exception("portfolio_summary failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not compute portfolio summary.",
        ) from exc


@router.post(
    "/analyze-portfolio",
    response_model=PortfolioSummaryResponse,
    status_code=status.HTTP_200_OK,
    summary="Run multi-agent analysis across selected or all indexed projects",
)
def analyze_portfolio(
    request: PortfolioAnalysisRequest | None = None,
) -> PortfolioSummaryResponse:
    """Analyze indexed projects independently without mixing cross-project documents."""
    try:
        return orchestrator.analyze_portfolio(request)
    except Exception as exc:
        logger.exception("analyze_portfolio failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Portfolio analysis failed due to an internal processing error.",
        ) from exc


@router.post(
    "/generate-documentation",
    response_model=DocumentationBundleResponse,
    status_code=status.HTTP_200_OK,
    summary="Generate evidence-grounded structured project documentation",
)
def generate_documentation(
    request: DocumentationGenerationRequest,
) -> DocumentationBundleResponse:
    """Synthesize Project Scope, Risk Register, Action Item Report, and Project Status Report."""
    try:
        return orchestrator.generate_documentation(request)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Documentation generation failed due to an internal processing error.",
        ) from exc


@router.post(
    "/chat",
    response_model=ProjectChatResponse,
    status_code=status.HTTP_200_OK,
    summary="Conversational RAG Assistant for project status, risks, blockers, and milestones",
)
def chat_with_project(request: ProjectChatRequest) -> ProjectChatResponse:
    """Answer user questions grounded strictly in uploaded project documents and multi-agent outputs."""
    try:
        return orchestrator.chat(request)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except (EmbeddingError, VectorStoreError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        logger.exception("chat_with_project failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Conversational assistant failed due to an internal processing error.",
        ) from exc


@router.get(
    "/status",
    response_model=AgentStatusResponse,
    status_code=status.HTTP_200_OK,
    summary="Check status of all AI agents and orchestrator",
)
def agent_status() -> AgentStatusResponse:
    """Inspect availability and readiness of the AI agents and underlying knowledge store."""
    try:
        return orchestrator.status()
    except Exception as exc:
        logger.exception("agent_status failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Failed to read agent status due to an internal service error.",
        ) from exc
