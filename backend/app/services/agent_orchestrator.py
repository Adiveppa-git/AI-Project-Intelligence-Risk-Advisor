"""Multi-Agent Orchestrator Service.

Coordinates Scope, Risk, and Blocker agents to generate consolidated
enterprise project intelligence and risk management reports.
"""

import re
from datetime import datetime, timezone
from typing import Any, Literal
from uuid import uuid4

from app.agents.blocker_agent import BlockerAgent
from app.agents.documentation_agent import DocumentationAgent
from app.agents.risk_agent import RiskAgent, _parse_date_upper_bound
from app.agents.scope_agent import ScopeAgent
from app.models.agent_models import (
    AgentAnalysisRequest,
    AgentStatusResponse,
    BlockerAnalysisResult,
    CompletedTaskRecord,
    HealthBreakdown,
    HealthDimensionScore,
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
from app.services.conversational_assistant import ConversationalAssistantService
from app.services.project_registry import (
    PORTFOLIO_PROJECTS,
    get_project_display_name,
    get_project_spec,
    normalize_project_id,
)
from app.services.rag_pipeline import RAGPipelineService


class AgentOrchestratorService:
    """Coordinates independent agents and consolidates cross-functional project intelligence."""

    SCOPE_CLARITY_WEIGHT: float = 0.20
    TIMELINE_RISK_WEIGHT: float = 0.40
    BLOCKER_IMPACT_WEIGHT: float = 0.40

    def __init__(
        self,
        rag_service: RAGPipelineService | None = None,
        report_store: Any | None = None,
    ) -> None:
        self.rag_service = rag_service or RAGPipelineService()
        self.report_store = report_store
        self.scope_agent = ScopeAgent(rag_service=self.rag_service)
        self.risk_agent = RiskAgent(rag_service=self.rag_service)
        self.blocker_agent = BlockerAgent(rag_service=self.rag_service)
        self.documentation_agent = DocumentationAgent(rag_service=self.rag_service)
        self.conversational_assistant = ConversationalAssistantService(
            rag_service=self.rag_service,
            orchestrator=self,
        )

    def get_latest_report(
        self,
        project_id: str | None = None,
    ) -> ProjectIntelligenceReport | None:
        """Load the latest persisted project intelligence report if configured and readable."""
        if not self.report_store:
            return None
        try:
            return self.report_store.load(project_id=project_id)
        except TypeError:
            return self.report_store.load()
        except Exception:
            return None

    def _resolve_doc_filters(
        self,
        document_id: str | None = None,
        document_ids: list[str] | None = None,
        project_id: str | None = None,
    ) -> tuple[str | None, list[str] | None, str | None, bool]:
        cleaned = list(
            dict.fromkeys(
                candidate.strip()
                for candidate in ([document_id] if document_id else []) + list(document_ids or [])
                if isinstance(candidate, str) and candidate.strip()
            )
        )
        norm_pid = normalize_project_id(project_id)
        if norm_pid and self.rag_service:
            project_docs = self.rag_service.list_documents(project_id=norm_pid)
            project_doc_ids = [
                str(d["document_id"]) for d in project_docs if d.get("document_id")
            ]
            if not project_doc_ids:
                return None, [], norm_pid, True
            if cleaned:
                proj_set = set(project_doc_ids)
                cleaned = [d for d in cleaned if d in proj_set]
                if not cleaned:
                    return None, [], norm_pid, True
            else:
                cleaned = project_doc_ids

        single_id = cleaned[0] if len(cleaned) == 1 else None
        return single_id, (cleaned or None), norm_pid, False

    @staticmethod
    def _normalize_overdue_milestones(scope_res: ScopeAnalysisResult | None) -> None:
        """Preserve exact source evidence on milestones while flagging past-due unconfirmed milestones as overdue."""
        if not scope_res or not scope_res.milestones:
            return
        today_iso = datetime.now(timezone.utc).date().isoformat()
        for ms in scope_res.milestones:
            ms_stat = (ms.status or "").strip().lower()
            if ms_stat in {"pending", "in_progress", "unknown"}:
                dl_iso = _parse_date_upper_bound(ms.target_date)
                if dl_iso and dl_iso < today_iso:
                    ms.status = "overdue"

    def analyze_scope(self, request: AgentAnalysisRequest) -> ScopeAnalysisResult:
        """Execute Scope and Deliverable Extraction Agent independently."""
        fn = request.filename or "Unknown"
        single_id, doc_ids, norm_pid, scope_empty = self._resolve_doc_filters(
            request.document_id, request.document_ids, request.project_id
        )
        if scope_empty and not (request.text and request.text.strip()):
            return ScopeAnalysisResult(
                project_title=get_project_display_name(norm_pid) or "Unknown",
                confidence_score=0.0,
                source_documents=[],
            )
        result = self.scope_agent.analyze(
            text=request.text,
            query=request.query,
            top_k=request.top_k,
            document_id=single_id,
            document_ids=doc_ids,
            filename=fn,
            project_id=norm_pid,
        )
        self._normalize_overdue_milestones(result)
        return result

    def detect_risks(
        self,
        request: AgentAnalysisRequest,
        scope_context: ScopeAnalysisResult | None = None,
    ) -> RiskAnalysisResult:
        """Execute Risk Detection and Delivery Forecasting Agent independently."""
        fn = request.filename or "Unknown"
        single_id, doc_ids, norm_pid, scope_empty = self._resolve_doc_filters(
            request.document_id, request.document_ids, request.project_id
        )
        if scope_empty and not (request.text and request.text.strip()):
            return RiskAnalysisResult(
                overall_risk_level="Low",
                confidence_score=0.0,
                delivery_concerns_summary="No documents are indexed for the selected project.",
                source_documents=[],
            )
        return self.risk_agent.analyze(
            text=request.text,
            query=request.query,
            top_k=request.top_k,
            document_id=single_id,
            document_ids=doc_ids,
            filename=fn,
            scope_context=scope_context,
            project_id=norm_pid,
        )

    def identify_blockers(self, request: AgentAnalysisRequest) -> BlockerAnalysisResult:
        """Execute Blocker and Action Item Identification Agent independently."""
        fn = request.filename or "Unknown"
        single_id, doc_ids, norm_pid, scope_empty = self._resolve_doc_filters(
            request.document_id, request.document_ids, request.project_id
        )
        if scope_empty and not (request.text and request.text.strip()):
            return BlockerAnalysisResult(
                confidence_score=0.0,
                source_documents=[],
            )
        return self.blocker_agent.analyze(
            text=request.text,
            query=request.query,
            top_k=request.top_k,
            document_id=single_id,
            document_ids=doc_ids,
            filename=fn,
            project_id=norm_pid,
        )

    def analyze_project(self, request: MultiAgentAnalysisRequest) -> ProjectIntelligenceReport:
        """Orchestrate all 3 agents to generate a consolidated Project Intelligence Report."""
        _, clean_doc_ids, norm_pid, scope_empty = self._resolve_doc_filters(
            None, request.document_ids, request.project_id
        )
        has_inline_text = bool(request.text and request.text.strip())
        if scope_empty and not has_inline_text:
            display_title = get_project_display_name(norm_pid) or "Unknown"
            empty_scope = ScopeAnalysisResult(project_title=display_title, confidence_score=0.0)
            empty_risk = RiskAnalysisResult(
                overall_risk_level="Low",
                confidence_score=0.0,
                delivery_concerns_summary="No documents are indexed for the selected project.",
            )
            empty_blocker = BlockerAnalysisResult(confidence_score=0.0)
            health_breakdown = self._calculate_health_breakdown(empty_scope, empty_risk, empty_blocker)
            now_utc = datetime.now(timezone.utc)
            return ProjectIntelligenceReport(
                report_id=str(uuid4()),
                project_id=norm_pid,
                project_title=display_title,
                generated_at=now_utc,
                sources_analyzed=[],
                executive_summary=f"No indexed documents found for '{display_title}'.",
                project_health=health_breakdown.classification,
                scope_and_deliverables=empty_scope,
                risk_and_forecasting=empty_risk,
                blockers_and_actions=empty_blocker,
                key_recommendations=["Upload and index documents for this project before running analysis."],
                partial_failures=[],
                health_breakdown=health_breakdown,
                completed_tasks=[],
                overall_health_score=health_breakdown.overall_score,
                overall_health_status=health_breakdown.classification,
                timestamp=now_utc,
                scope_analysis=empty_scope,
                risk_analysis=empty_risk,
                blocker_analysis=empty_blocker,
                has_partial_failures=False,
                partial_failure_details=[],
            )

        agent_req = AgentAnalysisRequest(
            query=request.query,
            document_id=clean_doc_ids[0] if clean_doc_ids else None,
            document_ids=clean_doc_ids or [],
            project_id=norm_pid,
            text=request.text,
            top_k=request.top_k,
            filename=request.filename,
        )

        partial_failures: list[str] = []

        # 1. Execute Scope Agent with failure isolation
        try:
            scope_res = self.analyze_scope(agent_req)
        except Exception as exc:
            partial_failures.append(f"ScopeAgent failed: {str(exc)}")
            scope_res = ScopeAnalysisResult(
                project_title="Unknown",
                confidence_score=0.0,
                objectives=[],
                source_documents=[],
            )

        # 2. Execute Blocker Agent with failure isolation
        try:
            blocker_res = self.identify_blockers(agent_req)
        except Exception as exc:
            partial_failures.append(f"BlockerAgent failed: {str(exc)}")
            blocker_res = BlockerAnalysisResult(
                confidence_score=0.0,
                source_documents=[],
            )

        # 3. Execute Risk Agent with Scope context and failure isolation
        try:
            risk_res = self.detect_risks(agent_req, scope_context=scope_res)
        except Exception as exc:
            partial_failures.append(f"RiskAgent failed: {str(exc)}")
            risk_res = RiskAnalysisResult(
                overall_risk_level="Low",
                confidence_score=0.0,
                delivery_concerns_summary=f"Risk detection failed: {str(exc)}",
                source_documents=[],
            )

        # 4. Cross-reference risks and blockers for semantic relationship linkage
        self._link_risks_and_blockers(risk_res, blocker_res)

        # 5. Consolidate sources analyzed
        all_sources = list(
            dict.fromkeys(
                scope_res.source_documents
                + risk_res.source_documents
                + blocker_res.source_documents
            )
        )

        # 6. Determine Project ID & Title
        inferred_pid = norm_pid
        if not inferred_pid and clean_doc_ids and self.rag_service:
            all_docs = {
                str(d.get("document_id")): d
                for d in self.rag_service.list_documents()
                if d.get("document_id")
            }
            doc_pids = {
                normalize_project_id(all_docs[did].get("project_id"))
                for did in clean_doc_ids
                if did in all_docs and all_docs[did].get("project_id")
            }
            doc_pids.discard(None)
            if len(doc_pids) == 1:
                inferred_pid = next(iter(doc_pids))

        project_title = (
            scope_res.project_title
            if scope_res.project_title != "Unknown"
            else (get_project_display_name(inferred_pid) or "Project Intelligence Analysis")
        )
        if not inferred_pid and project_title != "Project Intelligence Analysis":
            known_spec = get_project_spec(project_title)
            if known_spec is not None:
                inferred_pid = known_spec.project_id

        # 6. Calculate Multi-Dimensional Explainable Project Health
        health_breakdown = self._calculate_health_breakdown(scope_res, risk_res, blocker_res)
        project_health = health_breakdown.classification
        health_score = health_breakdown.overall_score
        now_utc = datetime.now(timezone.utc)

        # Preserve exact source evidence on milestones while flagging past-due unconfirmed milestones accurately
        self._normalize_overdue_milestones(scope_res)

        # 7. Generate Executive Summary
        exec_summary = self._generate_executive_summary(
            project_title, project_health, scope_res, risk_res, blocker_res, partial_failures
        )

        # 8. Synthesize Key Recommendations
        recommendations = self._synthesize_recommendations(risk_res, blocker_res, partial_failures)

        # 9. Preserve completed CSV/structured tasks without altering BlockerAgent open-action semantics
        completed_records: list[CompletedTaskRecord] = []
        self.documentation_agent.rag_service = self.rag_service
        task_chunks = self.documentation_agent._resolve_task_chunks(
            chunks=None,
            text=request.text,
            filename=request.filename or "Unknown",
            document_id=clean_doc_ids[0] if (clean_doc_ids and len(clean_doc_ids) == 1) else None,
            document_ids=clean_doc_ids,
            known_sources=all_sources,
        )
        for cw in self.documentation_agent._extract_completed_csv_tasks(task_chunks):
            completed_records.append(
                CompletedTaskRecord(
                    item_id=cw.item_id,
                    title=cw.title,
                    source_type=cw.source_type,
                    owner=cw.owner,
                    completed_or_target_date=cw.completed_or_target_date,
                    evidence=list(cw.evidence),
                )
            )

        return ProjectIntelligenceReport(
            report_id=str(uuid4()),
            project_id=inferred_pid,
            project_title=project_title,
            generated_at=now_utc,
            sources_analyzed=all_sources,
            executive_summary=exec_summary,
            project_health=project_health,
            scope_and_deliverables=scope_res,
            risk_and_forecasting=risk_res,
            blockers_and_actions=blocker_res,
            key_recommendations=recommendations,
            partial_failures=partial_failures,
            health_breakdown=health_breakdown,
            completed_tasks=completed_records,
            # Dual-schema compatibility for frontend dashboard
            overall_health_score=health_score,
            overall_health_status=project_health,
            timestamp=now_utc,
            scope_analysis=scope_res,
            risk_analysis=risk_res,
            blocker_analysis=blocker_res,
            has_partial_failures=bool(partial_failures),
            partial_failure_details=partial_failures,
        )

    def generate_documentation(
        self,
        request: DocumentationGenerationRequest,
    ) -> DocumentationBundleResponse:
        """Generate structured project documentation from an existing report, text, or indexed RAG documents."""
        if request.report is not None:
            report = request.report
            source_text = None
            source_filename = "Unknown"
            single_id = None
            doc_ids = None
        else:
            single_id, clean_doc_ids, norm_pid, scope_empty = self._resolve_doc_filters(
                request.document_id, request.document_ids, request.project_id
            )
            multi_req = MultiAgentAnalysisRequest(
                query=request.query
                or "project scope objectives deliverables milestones risks blockers action items",
                document_ids=clean_doc_ids or [],
                project_id=norm_pid,
                text=request.text,
                top_k=request.top_k,
                filename=request.filename,
            )
            report = self.analyze_project(multi_req)
            source_text = request.text
            source_filename = request.filename or "Unknown"
            doc_ids = clean_doc_ids
            if scope_empty and not (request.text and request.text.strip()):
                doc_ids = []

        self.documentation_agent.rag_service = self.rag_service
        return self.documentation_agent.generate(
            report,
            text=source_text,
            filename=source_filename,
            document_id=single_id,
            document_ids=doc_ids,
            document_types=request.document_types,
        )

    def list_projects(self) -> list[ProjectOverviewItem]:
        """Return all registered and indexed projects with real document counts and persisted metrics."""
        docs = self.rag_service.list_documents() if self.rag_service else []
        reports = self.report_store.list_reports() if self.report_store else {}

        docs_by_project: dict[str, list[dict[str, Any]]] = {}
        for d in docs:
            pid = (
                normalize_project_id(d.get("project_id"))
                or normalize_project_id(d.get("project_name"))
            )
            if pid:
                docs_by_project.setdefault(pid, []).append(d)

        ordered_ids: list[str] = [spec.project_id for spec in PORTFOLIO_PROJECTS]
        for pid in sorted(set(docs_by_project.keys()) | set(reports.keys())):
            if pid not in ordered_ids:
                ordered_ids.append(pid)

        items: list[ProjectOverviewItem] = []
        for pid in ordered_ids:
            spec = get_project_spec(pid)
            p_docs = docs_by_project.get(pid, [])
            p_chunks = sum(int(d.get("chunk_count") or 0) for d in p_docs)
            timestamps = [str(d["uploaded_at"]) for d in p_docs if d.get("uploaded_at")]
            last_indexed_at = max(timestamps) if timestamps else None
            report = reports.get(pid)

            project_name = (
                (spec.project_name if spec else None)
                or next((str(d["project_name"]) for d in p_docs if d.get("project_name")), None)
                or (report.project_title if report and report.project_title != "Unknown" else None)
                or pid
            )

            if report is None:
                items.append(
                    ProjectOverviewItem(
                        project_id=pid,
                        project_name=project_name,
                        domain=spec.domain if spec else None,
                        organization=spec.organization if spec else None,
                        description=spec.description if spec else None,
                        document_count=len(p_docs),
                        chunk_count=p_chunks,
                        analyzed=False,
                        project_health="Not Analyzed",
                        last_indexed_at=last_indexed_at,
                    )
                )
                continue

            scope = report.scope_and_deliverables or report.scope_analysis
            risk = report.risk_and_forecasting or report.risk_analysis
            blocker = report.blockers_and_actions or report.blocker_analysis
            bd = report.health_breakdown

            sev_counts = {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}
            cat_counts: dict[str, int] = {}
            risks_list = list(risk.risks or []) if risk else []
            for r in risks_list:
                if r.severity in sev_counts:
                    sev_counts[r.severity] += 1
                cat = (r.category or "Other").strip() or "Other"
                cat_counts[cat] = cat_counts.get(cat, 0) + 1

            milestones = list(scope.milestones or []) if scope else []
            today_iso_str = datetime.now(timezone.utc).date().isoformat()
            overdue_ms = sum(
                1
                for m in milestones
                if (m.status or "").strip().lower() == "overdue"
                or (
                    (m.status or "").strip().lower() not in {"completed", "done"}
                    and bool((dl := _parse_date_upper_bound(m.target_date)) and dl < today_iso_str)
                )
            )
            deliverables = list(scope.expected_deliverables or []) if scope else []
            active_blockers = list((blocker.active_blockers or blocker.blockers) or []) if blocker else []
            action_items = list(blocker.action_items or []) if blocker else []
            pending_decisions = list(blocker.pending_decisions or []) if blocker else []

            report_sources = {
                str(s).strip() for s in (report.sources_analyzed or []) if str(s).strip()
            }
            doc_filenames = {
                str(d.get("filename")).strip() for d in p_docs if d.get("filename")
            }
            gen_iso = report.generated_at.isoformat() if report.generated_at else ""
            is_outdated = bool(
                (p_docs and doc_filenames != report_sources)
                or (last_indexed_at and gen_iso and last_indexed_at > gen_iso)
            )

            items.append(
                ProjectOverviewItem(
                    project_id=pid,
                    project_name=project_name,
                    domain=spec.domain if spec else None,
                    organization=spec.organization if spec else None,
                    description=spec.description if spec else None,
                    document_count=len(p_docs),
                    chunk_count=p_chunks,
                    analyzed=True,
                    overall_health_score=report.overall_health_score,
                    project_health=report.project_health,
                    scope_clarity_score=bd.scope_clarity.score if bd else None,
                    timeline_risk_score=bd.timeline_risk.score if bd else None,
                    blocker_impact_score=bd.blocker_impact.score if bd else None,
                    risk_count=len(risks_list),
                    risk_severity_counts=sev_counts,
                    risk_category_counts=cat_counts,
                    active_blocker_count=len(active_blockers),
                    milestone_count=len(milestones),
                    overdue_milestone_count=overdue_ms,
                    deliverable_count=len(deliverables),
                    action_item_count=len(action_items),
                    unassigned_action_count=blocker.unassigned_action_items_count if blocker else 0,
                    pending_decision_count=len(pending_decisions),
                    last_analyzed_at=report.generated_at,
                    last_indexed_at=last_indexed_at,
                    sources_analyzed=list(report.sources_analyzed or []),
                    is_outdated=is_outdated,
                )
            )
        return items

    def get_portfolio_summary(self) -> PortfolioSummaryResponse:
        """Compute portfolio-wide summary strictly from indexed documents and persisted project reports."""
        projects = self.list_projects()
        analyzed = [p for p in projects if p.analyzed and p.overall_health_score is not None]
        indexed_projects = [p for p in projects if p.document_count > 0]

        health_dist = {
            "Healthy": 0,
            "Needs Attention": 0,
            "At Risk": 0,
            "Critical": 0,
            "Not Analyzed": 0,
        }
        sev_dist = {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}
        cat_dist: dict[str, int] = {}

        for p in projects:
            if not p.analyzed:
                health_dist["Not Analyzed"] += 1
            else:
                health_dist[p.project_health] = health_dist.get(p.project_health, 0) + 1
                for k, v in p.risk_severity_counts.items():
                    sev_dist[k] = sev_dist.get(k, 0) + int(v or 0)
                for k, v in p.risk_category_counts.items():
                    cat_dist[k] = cat_dist.get(k, 0) + int(v or 0)

        avg_health = (
            round(
                sum(float(p.overall_health_score or 0) for p in analyzed) / len(analyzed),
                1,
            )
            if analyzed
            else None
        )

        return PortfolioSummaryResponse(
            generated_at=datetime.now(timezone.utc),
            total_projects=len(projects),
            indexed_projects_count=len(indexed_projects),
            analyzed_projects_count=len(analyzed),
            unanalyzed_projects_count=len(projects) - len(analyzed),
            total_documents=sum(p.document_count for p in projects),
            total_chunks=sum(p.chunk_count for p in projects),
            average_health_score=avg_health,
            health_distribution=health_dist,
            risk_severity_distribution=sev_dist,
            risk_category_distribution=cat_dist,
            total_risks=sum(p.risk_count or 0 for p in analyzed),
            total_active_blockers=sum(p.active_blocker_count or 0 for p in analyzed),
            total_milestones=sum(p.milestone_count or 0 for p in analyzed),
            total_overdue_milestones=sum(p.overdue_milestone_count or 0 for p in analyzed),
            total_deliverables=sum(p.deliverable_count or 0 for p in analyzed),
            projects=projects,
        )

    def analyze_portfolio(
        self,
        request: PortfolioAnalysisRequest | None = None,
    ) -> PortfolioSummaryResponse:
        """Run multi-agent analysis for selected or all indexed projects and persist each report."""
        req = request or PortfolioAnalysisRequest()
        target_ids = [
            nid
            for raw in req.project_ids
            if (nid := normalize_project_id(raw)) is not None
        ]
        if not target_ids:
            target_ids = [
                p.project_id for p in self.list_projects() if p.document_count > 0
            ]

        for pid in target_ids:
            docs = self.rag_service.list_documents(project_id=pid) if self.rag_service else []
            if not docs:
                continue
            doc_ids = [str(d["document_id"]) for d in docs if d.get("document_id")]
            report = self.analyze_project(
                MultiAgentAnalysisRequest(
                    project_id=pid,
                    document_ids=doc_ids,
                    top_k=req.top_k,
                )
            )
            if self.report_store:
                self.report_store.save(report, project_id=pid)

        return self.get_portfolio_summary()

    def chat(self, request: ProjectChatRequest) -> ProjectChatResponse:
        """Answer conversational project intelligence questions grounded in RAG + agents."""
        self.conversational_assistant.rag_service = self.rag_service
        return self.conversational_assistant.answer_question(request)

    def status(self) -> AgentStatusResponse:
        """Check status of orchestrator, available agents, and underlying RAG service."""
        rag_ready = False
        chunks_count = 0
        details: dict[str, Any] = {}

        if self.rag_service:
            try:
                rag_status = self.rag_service.status()
                rag_ready = rag_status.get("status") == "ready"
                chunks_count = int(rag_status.get("indexed_chunks", 0))
                details["rag"] = rag_status
            except Exception as e:
                details["rag_error"] = str(e)

        return AgentStatusResponse(
            status="ready",
            available_agents=[
                "Scope and Deliverable Extraction Agent",
                "Risk Detection and Delivery Forecasting Agent",
                "Blocker and Action Item Identification Agent",
            ],
            rag_ready=rag_ready,
            total_indexed_chunks=chunks_count,
            details=details,
        )

    @staticmethod
    def _classify_score(score: int) -> Literal["Healthy", "Needs Attention", "At Risk", "Critical"]:
        """Classify a 0-100 score into standard health status tiers."""
        if score >= 80:
            return "Healthy"
        if score >= 60:
            return "Needs Attention"
        if score >= 40:
            return "At Risk"
        return "Critical"

    @staticmethod
    def _extract_milestone_ids(text: str) -> set[str]:
        """Extract canonical milestone IDs such as 'milestone_2' from 'Milestone 2' or 'M2'."""
        ids: set[str] = set()
        for m in re.finditer(r"\b(?:milestone\s*(\d+)|m(\d+))\b", text, re.IGNORECASE):
            num = m.group(1) or m.group(2)
            if num:
                ids.add(f"milestone_{num}")
        return ids

    @classmethod
    def _texts_match_semantically(cls, text_a: str, text_b: str, min_overlap: int = 2) -> bool:
        """Bidirectionally check if two labels/descriptions refer to the same milestone or topic."""
        a = re.sub(r"\s+", " ", (text_a or "").lower()).strip()
        b = re.sub(r"\s+", " ", (text_b or "").lower()).strip()
        ignored = {"", "not specified", "date not specified", "milestone schedule", "project milestone"}
        if a in ignored or b in ignored:
            return False

        # 1. Explicit Milestone ID match (e.g. Milestone 2 vs Milestone 2 (Security Sign-off))
        ids_a = cls._extract_milestone_ids(a)
        ids_b = cls._extract_milestone_ids(b)
        if ids_a and ids_b:
            return bool(ids_a & ids_b)

        # 2. Bidirectional substring match (full string and parenthetical-stripped base name)
        a_base = re.sub(r"\s*\([^)]*\)", "", a).strip()
        b_base = re.sub(r"\s*\([^)]*\)", "", b).strip()
        if (len(a) >= 5 and a in b) or (len(b) >= 5 and b in a):
            return True
        if (len(a_base) >= 5 and a_base in b) or (len(b_base) >= 5 and b_base in a):
            return True

        # 3. Domain token overlap (length >= 3, excluding generic scaffolding words)
        stopwords = {
            "the", "and", "for", "with", "from", "that", "this", "due", "into",
            "date", "not", "specified", "risk", "delay", "delayed", "schedule",
            "milestone", "target", "status", "pending", "potential", "future",
        }
        tokens_a = {w for w in re.findall(r"[a-z0-9]+", a) if len(w) >= 3 and w not in stopwords}
        tokens_b = {w for w in re.findall(r"[a-z0-9]+", b) if len(w) >= 3 and w not in stopwords}
        return len(tokens_a & tokens_b) >= min_overlap

    @staticmethod
    def _is_blocker_critical(blocker: Any) -> bool:
        """Consistent critical blocker check across Blocker Impact scoring and health classification."""
        sev = (getattr(blocker, "severity", None) or "").strip().lower()
        if sev == "critical":
            return True
        if sev in ("low", "medium"):
            return False
        text = f"{getattr(blocker, 'title', '')} {getattr(blocker, 'description', '')}".lower()
        return any(k in text for k in ("critical", "halting", "secops"))

    @staticmethod
    def _count_unassigned_actions(blocker_res: BlockerAnalysisResult | None) -> int:
        """Compute unassigned action item count consistently across dimension & classification logic."""
        if blocker_res is None:
            return 0
        computed = sum(
            1 for a in blocker_res.action_items
            if (a.assigned_person or "").strip().lower() in ("unassigned", "unknown", "")
        )
        return max(blocker_res.unassigned_action_items_count, computed)

    def _calculate_scope_clarity(
        self,
        scope_res: ScopeAnalysisResult | None,
    ) -> HealthDimensionScore:
        """Score project scope clarity (0-100) based on ScopeAnalysisResult completeness."""
        weight = self.SCOPE_CLARITY_WEIGHT
        if scope_res is None:
            return HealthDimensionScore(
                name="Scope Clarity",
                score=0,
                weight=weight,
                weighted_contribution=0.0,
                status="Critical",
                positive_factors=[],
                negative_factors=["Scope analysis data is unavailable."],
                explanation="Scope clarity is 0/100 because no scope analysis result was provided.",
            )

        score = 0
        pos: list[str] = []
        neg: list[str] = []

        # 1. Project Title (max 10)
        if scope_res.project_title and scope_res.project_title.strip() not in ("", "Unknown"):
            score += 10
            pos.append(f"Project title identified ({scope_res.project_title}).")
        else:
            neg.append("Project title is missing or unidentified.")

        # 2. Objectives & Goals (max 20)
        obj_count = len(scope_res.objectives)
        goal_count = len(scope_res.goals)
        if obj_count >= 2:
            score += 20
            pos.append(f"{obj_count} project objectives clearly defined.")
        elif obj_count == 1:
            score += 12
            pos.append("1 project objective identified.")
            neg.append("Only 1 project objective identified; multiple clear objectives strengthen scope clarity.")
        elif goal_count >= 1:
            score += 10
            pos.append(f"{goal_count} project goal(s) identified.")
            neg.append("Formal project objectives are missing (only general goals extracted).")
        else:
            neg.append("No project objectives or goals identified.")

        # 3. In-Scope & Out-of-Scope Boundaries (max 20)
        if scope_res.in_scope:
            score += 10
            pos.append(f"{len(scope_res.in_scope)} in-scope item(s) specified.")
        else:
            neg.append("In-scope boundaries are not specified.")

        if scope_res.out_of_scope:
            score += 10
            pos.append(f"{len(scope_res.out_of_scope)} out-of-scope exclusion(s) specified.")
        else:
            neg.append("Out-of-scope exclusions are not specified.")

        # 4. Deliverables Availability, Owners & Deadlines (max 25)
        deliv_count = len(scope_res.expected_deliverables)
        if deliv_count >= 3:
            score += 15
            pos.append(f"{deliv_count} expected deliverables extracted.")
        elif deliv_count == 2:
            score += 11
            pos.append("2 expected deliverables extracted.")
        elif deliv_count == 1:
            score += 7
            pos.append("1 expected deliverable extracted.")
        else:
            neg.append("No expected deliverables extracted.")

        if deliv_count > 0:
            owned_delivs = sum(
                1 for d in scope_res.expected_deliverables
                if d.owner and d.owner.strip() not in ("", "Unknown", "Unassigned")
            )
            dated_delivs = sum(
                1 for d in scope_res.expected_deliverables
                if (d.deadline and d.deadline.strip() not in ("", "Not specified"))
                or (d.target_date and d.target_date.strip() not in ("", "Not specified"))
            )
            score += round(5 * (owned_delivs / deliv_count))
            score += round(5 * (dated_delivs / deliv_count))
            if owned_delivs == deliv_count:
                pos.append("All deliverables have assigned owners.")
            else:
                neg.append(f"{deliv_count - owned_delivs} of {deliv_count} deliverable(s) lack an assigned owner.")
            if dated_delivs == deliv_count:
                pos.append("All deliverables have target deadlines.")
            else:
                neg.append(f"{deliv_count - dated_delivs} of {deliv_count} deliverable(s) lack a target deadline.")

        # 5. Milestone Completeness, Dates & Owners (max 25)
        mls_count = len(scope_res.milestones)
        if mls_count >= 3:
            score += 15
            pos.append(f"{mls_count} milestones defined.")
        elif mls_count == 2:
            score += 11
            pos.append("2 milestones defined.")
        elif mls_count == 1:
            score += 7
            pos.append("1 milestone defined.")
        else:
            neg.append("No project milestones defined.")

        if mls_count > 0:
            dated_mls = sum(
                1 for m in scope_res.milestones
                if m.target_date and m.target_date.strip() not in ("", "Not specified")
            )
            owned_mls = sum(
                1 for m in scope_res.milestones
                if m.owner and m.owner.strip() not in ("", "Unknown", "Unassigned")
            )
            score += round(6 * (dated_mls / mls_count))
            score += round(4 * (owned_mls / mls_count))
            if dated_mls == mls_count:
                pos.append("All milestones include target dates.")
            else:
                neg.append(f"{mls_count - dated_mls} of {mls_count} milestone(s) lack target dates.")
            if owned_mls < mls_count:
                neg.append(f"{mls_count - owned_mls} of {mls_count} milestone(s) lack an assigned owner.")

        # 6. Pending Deliverables Ambiguity Deduction (up to -10)
        # Filter scope_res.pending_deliverables against known deliverable statuses so
        # completed, delayed, in-progress, or 'unknown' rows are never miscounted as pending.
        deliverable_status_by_name = {
            re.sub(r"[^a-z0-9]+", " ", (d.name or "").lower()).strip(): (d.status or "unknown").strip().lower()
            for d in scope_res.expected_deliverables
            if (d.name or "").strip()
        }
        reconciled_pending: list[str] = []
        seen_pending: set[str] = set()
        for entry in scope_res.pending_deliverables:
            raw_entry = str(entry or "").strip()
            if not raw_entry:
                continue
            if re.search(
                r"(?:\||\(|\bstatus\s*[:=])\s*(?:completed?|done|delayed|overdue|at\s+risk|in[ _-]?progress|active|unknown|not\s+specified)\b",
                raw_entry.lower(),
            ):
                continue
            clean_entry = re.sub(r"^deliverable\s*:\s*", "", raw_entry, flags=re.IGNORECASE).split("|")[0].strip()
            norm_entry = re.sub(r"[^a-z0-9]+", " ", clean_entry.lower()).strip()
            if not norm_entry:
                continue
            if norm_entry in deliverable_status_by_name and deliverable_status_by_name[norm_entry] != "pending":
                continue
            if norm_entry not in seen_pending:
                seen_pending.add(norm_entry)
                reconciled_pending.append(clean_entry)

        pending_count = len(reconciled_pending)
        if pending_count > 0:
            deduction = min(10, pending_count * 3)
            score -= deduction
            neg.append(f"{pending_count} pending deliverable(s) require scope/delivery completion (-{deduction} pts).")

        final_score = max(0, min(100, round(score)))
        status = self._classify_score(final_score)
        contribution = round(final_score * weight, 2)
        summary_parts = [f"Scope Clarity scored {final_score}/100 ({status})."]
        if pos:
            summary_parts.append("Strengths: " + " ".join(pos[:2]))
        if neg:
            summary_parts.append("Gaps: " + " ".join(neg[:2]))

        return HealthDimensionScore(
            name="Scope Clarity",
            score=final_score,
            weight=weight,
            weighted_contribution=contribution,
            status=status,
            positive_factors=pos,
            negative_factors=neg,
            explanation=" ".join(summary_parts),
        )

    def _calculate_timeline_risk(
        self,
        risk_res: RiskAnalysisResult | None,
        scope_res: ScopeAnalysisResult | None = None,
        blocker_res: BlockerAnalysisResult | None = None,
    ) -> HealthDimensionScore:
        """Score timeline & delivery risk health (0-100) across all 6 risk categories, forecasts, and delayed items."""
        weight = self.TIMELINE_RISK_WEIGHT
        is_missing_or_failed = (
            risk_res is None
            or (
                risk_res.confidence_score == 0.0
                and not risk_res.risks
                and not risk_res.delayed_milestones_forecast
                and not risk_res.dependency_gaps
            )
        )

        pos: list[str] = []
        neg: list[str] = []
        if is_missing_or_failed:
            score = 50
            neg.append(
                "Risk analysis data is unavailable or failed; timeline started from neutral baseline 50/100 rather than confirmed healthy 100/100."
            )
        else:
            score = 100

        sev_schedule_weights = {"Critical": 22, "High": 14, "Medium": 8, "Low": 3}
        sev_forecast_weights = {"Critical": 16, "High": 10, "Medium": 6, "Low": 2}
        sev_dep_weights = {"Critical": 16, "High": 10, "Medium": 6, "Low": 2}
        sev_deliv_weights = {"Critical": 12, "High": 7, "Medium": 4, "Low": 2}
        sev_ops_weights = {"Critical": 18, "High": 12, "Medium": 7, "Low": 3}

        schedule_texts: list[str] = []
        other_risk_texts: list[str] = []
        forecast_names_seen: list[str] = []
        scope_delayed_texts: list[str] = []

        if not is_missing_or_failed and risk_res is not None:
            # Deduplicate risks within the dimension by normalized title/id
            unique_risks: list[Any] = []
            seen_risk_keys: set[str] = set()
            for r in risk_res.risks:
                rk = f"{(r.category or '').lower()}:{(r.title or '').strip().lower()}"
                if rk not in seen_risk_keys:
                    seen_risk_keys.add(rk)
                    unique_risks.append(r)

            # 1. Schedule Risks (max -55)
            schedule_risks = [r for r in unique_risks if r.category == "Schedule"]
            if schedule_risks:
                raw_sched = sum(sev_schedule_weights.get(r.severity, 8) for r in schedule_risks)
                sched_deduction = min(55, raw_sched)
                score -= sched_deduction
                for r in schedule_risks:
                    schedule_texts.append(f"{r.title} {r.description} {r.affected_milestone_or_deliverable}".lower())
                crit_s = sum(1 for r in schedule_risks if r.severity == "Critical")
                high_s = sum(1 for r in schedule_risks if r.severity == "High")
                med_s = sum(1 for r in schedule_risks if r.severity == "Medium")
                low_s = sum(1 for r in schedule_risks if r.severity == "Low")
                sev_counts = [f"{crit_s} Critical", f"{high_s} High"]
                if med_s > 0:
                    sev_counts.append(f"{med_s} Medium")
                if low_s > 0:
                    sev_counts.append(f"{low_s} Low")
                cap_note = f"; uncapped -{raw_sched} pts capped at -55 max" if raw_sched > 55 else "; cap -55 max"
                neg.append(
                    f"{len(schedule_risks)} schedule risk(s) detected ({', '.join(sev_counts)}; -{sched_deduction} pts{cap_note})."
                )
            else:
                pos.append("No direct schedule risks detected.")

            for r in unique_risks:
                if r.category != "Schedule":
                    other_risk_texts.append(f"{r.title} {r.description} {r.affected_milestone_or_deliverable}".lower())

            # 2. Delayed Milestone Forecasts (max -30, deduplicated against all scored risks)
            forecasts = risk_res.delayed_milestones_forecast or risk_res.delivery_forecasts or []
            forecast_deduction = 0
            for fc in forecasts:
                fc_name_l = (fc.milestone_name or fc.name or fc.deliverable or "").lower()
                fc_dl_l = (fc.actual_deadline or "").lower()
                fc_reason_l = f"{fc.status_label or ''} {fc.predicted_delay_reason or ''}".lower()
                fc_probe = f"{fc_name_l} {fc_reason_l}".strip()
                forecast_names_seen.append(fc_probe)

                already_in_risks = any(
                    self._texts_match_semantically(fc_name_l, rt)
                    or (fc_dl_l not in ("", "not specified", "date not specified") and fc_dl_l in rt)
                    for rt in (schedule_texts + other_risk_texts)
                )
                if already_in_risks:
                    delta = 8 if (fc.delay_severity == "Critical" or "overdue" in fc_reason_l) else 4
                else:
                    delta = sev_forecast_weights.get(fc.delay_severity, 6)
                forecast_deduction += delta
        else:
            unique_risks = []
            forecasts = []
            forecast_deduction = 0

        # 2b. Scope Delayed Milestones (evaluated even if RiskAgent failed, deduplicated)
        scope_delayed_count = 0
        if scope_res and scope_res.milestones:
            for m in scope_res.milestones:
                if (m.status or "").lower() == "delayed":
                    m_low = (m.name or "").lower()
                    in_fc = any(self._texts_match_semantically(m_low, fn) for fn in forecast_names_seen)
                    in_sched = any(self._texts_match_semantically(m_low, st) for st in schedule_texts)
                    if not in_fc and not in_sched:
                        scope_delayed_count += 1
                        scope_delayed_texts.append(m_low)
                        forecast_deduction += 8

        raw_forecast_deduction = forecast_deduction
        forecast_deduction = min(30, raw_forecast_deduction)
        if forecast_deduction > 0:
            score -= forecast_deduction
            fc_cap = f"; uncapped -{raw_forecast_deduction} pts capped at -30 max" if raw_forecast_deduction > 30 else "; cap -30 max"
            if forecasts and scope_delayed_count:
                neg.append(
                    f"Delayed milestone impact across {len(forecasts)} forecast(s) and {scope_delayed_count} delayed scope milestone(s) (-{forecast_deduction} pts{fc_cap})."
                )
            elif forecasts:
                neg.append(
                    f"Delayed milestone forecast impact across {len(forecasts)} milestone forecast(s) (-{forecast_deduction} pts{fc_cap})."
                )
            else:
                neg.append(
                    f"Delayed milestone status impact across {scope_delayed_count} scope milestone(s) (-{forecast_deduction} pts{fc_cap})."
                )
        elif not is_missing_or_failed:
            pos.append("No delayed milestone forecasts reported.")

        # 3. Overdue / Delayed Activities from BlockerAnalysisResult (evaluated even if RiskAgent failed, max -18)
        delayed_act_deduction = 0
        counted_delayed = 0
        if blocker_res and blocker_res.delayed_activities:
            combined_existing = schedule_texts + other_risk_texts + forecast_names_seen + scope_delayed_texts
            for act in blocker_res.delayed_activities:
                act_text = f"{act.description} {act.reason}".lower()
                is_dup = any(self._texts_match_semantically(act_text, ex, min_overlap=2) for ex in combined_existing)
                if not is_dup:
                    counted_delayed += 1
                    delayed_act_deduction += 10 if "overdue" in act_text else 6
            raw_act = delayed_act_deduction
            delayed_act_deduction = min(18, raw_act)
            if delayed_act_deduction > 0:
                score -= delayed_act_deduction
                act_cap = f"; uncapped -{raw_act} pts capped at -18 max" if raw_act > 18 else "; cap -18 max"
                neg.append(
                    f"{counted_delayed} additional delayed/overdue activity item(s) impacting timeline (-{delayed_act_deduction} pts{act_cap})."
                )

        if not is_missing_or_failed and risk_res is not None:
            # 4. Timeline Dependencies & Delivery Gaps (max -30, deduplicated)
            dep_risks = [r for r in unique_risks if r.category == "Dependency"]
            delivery_risks = [r for r in unique_risks if r.category == "Delivery"]
            dep_deduction = sum(sev_dep_weights.get(r.severity, 6) for r in dep_risks)

            dep_risk_texts = [f"{r.title} {r.description}".lower() for r in dep_risks]
            extra_gaps = 0
            for gap in risk_res.dependency_gaps:
                gap_l = f"{gap.dependency} {gap.impact}".lower()
                if not any(self._texts_match_semantically(gap_l, dt, min_overlap=2) for dt in dep_risk_texts):
                    extra_gaps += 1
                    dep_deduction += 10 if (gap.status or "").lower() in ("blocked", "critical") else 6

            deliv_deduction = sum(sev_deliv_weights.get(r.severity, 4) for r in delivery_risks)
            raw_dep_deliv = dep_deduction + deliv_deduction
            total_dep_deliv = min(30, raw_dep_deliv)
            if total_dep_deliv > 0:
                score -= total_dep_deliv
                dep_cap = f"; uncapped -{raw_dep_deliv} pts capped at -30 max" if raw_dep_deliv > 30 else "; cap -30 max"
                neg.append(
                    f"{len(dep_risks) + extra_gaps} timeline dependency gap(s) and {len(delivery_risks)} delivery risk(s) (-{total_dep_deliv} pts{dep_cap})."
                )
            else:
                pos.append("No unresolved timeline dependencies or delivery readiness gaps.")

            # 5. Operational, Resource & Budget Delivery Risks: Budget, Resource, Bottleneck (max -36)
            budget_risks = [r for r in unique_risks if r.category == "Budget"]
            resource_risks = [r for r in unique_risks if r.category == "Resource"]
            bottleneck_risks = [r for r in unique_risks if r.category == "Bottleneck"]
            ops_risks = budget_risks + resource_risks + bottleneck_risks
            if ops_risks:
                raw_ops = sum(sev_ops_weights.get(r.severity, 7) for r in ops_risks)
                ops_deduction = min(36, raw_ops)
                score -= ops_deduction
                ops_parts = []
                if budget_risks:
                    ops_parts.append(f"{len(budget_risks)} Budget")
                if resource_risks:
                    ops_parts.append(f"{len(resource_risks)} Resource")
                if bottleneck_risks:
                    ops_parts.append(f"{len(bottleneck_risks)} Bottleneck")
                cross_dim_note = ""
                if any(r.related_blocker_ids or r.related_blocker_id for r in ops_risks):
                    cross_dim_note = " (reflects delivery risk; linked blockers separately affect Blocker Impact)"
                ops_cap = f"; uncapped -{raw_ops} pts capped at -36 max" if raw_ops > 36 else "; cap -36 max"
                neg.append(
                    f"Operational delivery risks ({', '.join(ops_parts)}; -{ops_deduction} pts{ops_cap}){cross_dim_note}."
                )

            if not neg:
                pos.append(
                    "Confirmed healthy timeline: risk analysis completed with no schedule, dependency, delivery, budget, resource, or bottleneck threats."
                )

        raw_score = round(score)
        final_score = max(0, min(100, raw_score))
        status = self._classify_score(final_score)
        contribution = round(final_score * weight, 2)
        if raw_score < 0:
            summary_parts = [
                f"Timeline Risk scored {final_score}/100 ({status}); raw calculated score {raw_score}/100 was clamped at the 0/100 zero-floor."
            ]
        else:
            summary_parts = [f"Timeline Risk scored {final_score}/100 ({status})."]
        if neg:
            summary_parts.append("All deduction drivers (baseline 100): " + " ".join(neg))
        elif pos:
            summary_parts.append(" ".join(pos[:2]))

        return HealthDimensionScore(
            name="Timeline Risk",
            score=final_score,
            weight=weight,
            weighted_contribution=contribution,
            status=status,
            positive_factors=pos,
            negative_factors=neg,
            explanation=" ".join(summary_parts),
        )

    def _calculate_blocker_impact(
        self,
        blocker_res: BlockerAnalysisResult | None,
    ) -> HealthDimensionScore:
        """Score blocker health (0-100) from active blockers, affected activities, unassigned actions, and pending decisions."""
        weight = self.BLOCKER_IMPACT_WEIGHT
        raw_blockers = (blocker_res.blockers or blocker_res.active_blockers) if blocker_res else []
        is_missing_or_failed = (
            blocker_res is None
            or (
                blocker_res.confidence_score == 0.0
                and not raw_blockers
                and not blocker_res.action_items
                and not blocker_res.pending_decisions
                and not blocker_res.unresolved_issues
            )
        )
        if is_missing_or_failed:
            neutral_score = 50
            return HealthDimensionScore(
                name="Blocker Impact",
                score=neutral_score,
                weight=weight,
                weighted_contribution=round(neutral_score * weight, 2),
                status=self._classify_score(neutral_score),
                positive_factors=[],
                negative_factors=[
                    "Blocker analysis data is unavailable or failed; baseline set to neutral 50/100 (not confirmed blocker-free)."
                ],
                explanation="Blocker Impact scored 50/100 (At Risk) because blocker analysis output was unavailable or failed (distinguished from confirmed healthy).",
            )

        score = 100
        pos: list[str] = []
        neg: list[str] = []

        # 1. Active vs Resolved Blockers (max -65)
        active_blockers = [b for b in raw_blockers if (b.status or "active").lower() != "resolved"]
        resolved_blockers = [b for b in raw_blockers if (b.status or "").lower() == "resolved"]
        if resolved_blockers:
            pos.append(f"{len(resolved_blockers)} blocker(s) resolved.")

        if active_blockers:
            blk_deduction = 0
            affected_count = 0
            for b in active_blockers:
                sev_raw = (b.severity or "High").lower()
                if self._is_blocker_critical(b):
                    blk_deduction += 18
                elif sev_raw == "medium":
                    blk_deduction += 8
                elif sev_raw == "low":
                    blk_deduction += 4
                else:
                    blk_deduction += 13

                if b.affected_activities:
                    affected_count += 1
                    blk_deduction += 5 if (len(b.affected_activities) >= 2 or len(b.related_risk_ids) >= 1) else 3

            raw_blk = blk_deduction
            blk_deduction = min(65, raw_blk)
            score -= blk_deduction
            msg = f"{len(active_blockers)} active blocker(s) detected"
            if affected_count > 0:
                msg += f" ({affected_count} directly impacting activities/deliverables)"
            blk_cap = f"; uncapped -{raw_blk} pts capped at -65 max" if raw_blk > 65 else "; cap -65 max"
            neg.append(f"{msg} (-{blk_deduction} pts{blk_cap}).")
        else:
            pos.append("No active blockers impeding execution.")

        # 2. Unassigned Action Items (max -20)
        unassigned_count = self._count_unassigned_actions(blocker_res)
        if unassigned_count > 0:
            raw_unassigned = unassigned_count * 5
            unassigned_deduction = min(20, raw_unassigned)
            score -= unassigned_deduction
            ua_cap = f"; uncapped -{raw_unassigned} pts capped at -20 max" if raw_unassigned > 20 else "; cap -20 max"
            neg.append(f"{unassigned_count} unassigned action item(s) lack ownership (-{unassigned_deduction} pts{ua_cap}).")
        elif blocker_res.action_items:
            pos.append(f"All {len(blocker_res.action_items)} action item(s) have assigned owners.")

        # 3. Pending Decisions (max -15)
        dec_count = len(blocker_res.pending_decisions)
        if dec_count > 0:
            raw_dec = dec_count * 5
            dec_deduction = min(15, raw_dec)
            score -= dec_deduction
            dec_cap = f"; uncapped -{raw_dec} pts capped at -15 max" if raw_dec > 15 else "; cap -15 max"
            neg.append(f"{dec_count} pending decision(s) awaiting sign-off (-{dec_deduction} pts{dec_cap}).")
        else:
            pos.append("No pending decisions blocking workflow.")

        # 4. Unresolved Issues (max -10)
        iss_count = len(blocker_res.unresolved_issues)
        if iss_count > 0:
            raw_iss = iss_count * 3
            iss_deduction = min(10, raw_iss)
            score -= iss_deduction
            iss_cap = f"; uncapped -{raw_iss} pts capped at -10 max" if raw_iss > 10 else "; cap -10 max"
            neg.append(f"{iss_count} unresolved technical/operational issue(s) (-{iss_deduction} pts{iss_cap}).")

        if not neg:
            pos.append(
                "Confirmed blocker-free execution: blocker analysis completed with no active blockers, unassigned actions, or pending decisions."
            )

        raw_score = round(score)
        final_score = max(0, min(100, raw_score))
        status = self._classify_score(final_score)
        contribution = round(final_score * weight, 2)
        if raw_score < 0:
            summary_parts = [
                f"Blocker Impact scored {final_score}/100 ({status}); raw calculated score {raw_score}/100 was clamped at the 0/100 zero-floor."
            ]
        else:
            summary_parts = [f"Blocker Impact scored {final_score}/100 ({status})."]
        if neg:
            summary_parts.append("All deduction drivers (baseline 100): " + " ".join(neg))
        elif pos:
            summary_parts.append(" ".join(pos[:2]))

        return HealthDimensionScore(
            name="Blocker Impact",
            score=final_score,
            weight=weight,
            weighted_contribution=contribution,
            status=status,
            positive_factors=pos,
            negative_factors=neg,
            explanation=" ".join(summary_parts),
        )

    def _calculate_health_breakdown(
        self,
        scope_res: ScopeAnalysisResult | None,
        risk_res: RiskAnalysisResult | None,
        blocker_res: BlockerAnalysisResult | None,
    ) -> HealthBreakdown:
        """Compute weighted multi-dimensional HealthBreakdown and compatible overall classification."""
        scope_dim = self._calculate_scope_clarity(scope_res)
        timeline_dim = self._calculate_timeline_risk(risk_res, scope_res=scope_res, blocker_res=blocker_res)
        blocker_dim = self._calculate_blocker_impact(blocker_res)

        raw_weighted = (
            scope_dim.score * self.SCOPE_CLARITY_WEIGHT
            + timeline_dim.score * self.TIMELINE_RISK_WEIGHT
            + blocker_dim.score * self.BLOCKER_IMPACT_WEIGHT
        )
        overall_score = max(10, min(99, round(raw_weighted)))
        classification = self._classify_score(overall_score)
        base_classification = classification

        # Safety compatibility escalation aligned identically with dimension scoring
        raw_blockers = (blocker_res.blockers or blocker_res.active_blockers) if blocker_res else []
        active_blockers = [b for b in raw_blockers if (b.status or "active").lower() != "resolved"]
        unassigned_count = self._count_unassigned_actions(blocker_res)
        has_critical_risk = risk_res is not None and any(r.severity == "Critical" for r in risk_res.risks)
        has_critical_blocker = any(self._is_blocker_critical(b) for b in active_blockers)
        high_risk_or_many_blockers = (
            (risk_res is not None and risk_res.overall_risk_level in ("Critical", "High"))
            or len(active_blockers) >= 3
        )
        medium_or_unassigned = (
            (risk_res is not None and risk_res.overall_risk_level == "Medium")
            or unassigned_count > 0
            or len(active_blockers) >= 1
        )

        escalation_note = ""
        if has_critical_risk or has_critical_blocker:
            if overall_score < 50:
                classification = "Critical"
            elif classification in ("Healthy", "Needs Attention"):
                classification = "At Risk"
            if classification != base_classification:
                escalation_note = (
                    f" Escalated from '{base_classification}' to '{classification}' due to active Critical risk/blocker findings."
                )
        elif high_risk_or_many_blockers and classification == "Healthy":
            classification = "Needs Attention"
            escalation_note = (
                f" Adjusted from '{base_classification}' to '{classification}' due to High overall risk or >=3 active blockers."
            )
        elif medium_or_unassigned and classification == "Healthy":
            classification = "Needs Attention"
            escalation_note = (
                f" Adjusted from '{base_classification}' to '{classification}' due to active blockers, medium risk, or unassigned action items."
            )

        rationale = (
            f"Overall Health Score = {overall_score}/100 ({classification}), derived from weighted dimensions: "
            f"Scope Clarity {scope_dim.score}/100 × 20% ({scope_dim.weighted_contribution:.2f}) + "
            f"Timeline Risk {timeline_dim.score}/100 × 40% ({timeline_dim.weighted_contribution:.2f}) + "
            f"Blocker Impact {blocker_dim.score}/100 × 40% ({blocker_dim.weighted_contribution:.2f}) = "
            f"{raw_weighted:.2f} (rounded & clamped to [10, 99]).{escalation_note}"
        )

        return HealthBreakdown(
            scope_clarity=scope_dim,
            timeline_risk=timeline_dim,
            blocker_impact=blocker_dim,
            overall_score=overall_score,
            classification=classification,
            scoring_rationale=rationale,
        )

    def _compute_project_health(
        self,
        risk_res: RiskAnalysisResult,
        blocker_res: BlockerAnalysisResult,
    ) -> Literal["Healthy", "Needs Attention", "At Risk", "Critical"]:
        """Compatibility helper computing overall health classification."""
        return self._calculate_health_breakdown(None, risk_res, blocker_res).classification

    def _compute_health_score(
        self,
        health_status: Literal["Healthy", "Needs Attention", "At Risk", "Critical"],
        risk_res: RiskAnalysisResult,
        blocker_res: BlockerAnalysisResult,
    ) -> int:
        """Compatibility helper returning overall weighted health score."""
        return self._calculate_health_breakdown(None, risk_res, blocker_res).overall_score

    @staticmethod
    def _format_risk_summary_sentence(risks: list) -> str:
        """Format dynamic risk counts across all present categories reconciled to total findings."""
        cat_counts: dict[str, int] = {}
        for r in risks:
            cat = (getattr(r, "category", None) or "Other").strip() or "Other"
            cat_counts[cat] = cat_counts.get(cat, 0) + 1

        ordered_categories = ["Schedule", "Budget", "Dependency", "Resource", "Delivery", "Bottleneck"]
        extra_categories = [c for c in cat_counts if c not in ordered_categories]
        cat_parts = [
            f"{cat_counts[c]} {c}"
            for c in [*ordered_categories, *extra_categories]
            if cat_counts.get(c, 0) > 0
        ]
        if len(cat_parts) >= 3:
            breakdown = f"{', '.join(cat_parts[:-1])}, and {cat_parts[-1]}"
        elif len(cat_parts) == 2:
            breakdown = f"{cat_parts[0]} and {cat_parts[1]}"
        elif len(cat_parts) == 1:
            breakdown = cat_parts[0]
        else:
            breakdown = ""

        if breakdown:
            return f"Detected {len(risks)} risk finding(s): {breakdown}."
        return f"Detected {len(risks)} risk finding(s)."

    def _generate_executive_summary(
        self,
        project_title: str,
        project_health: str,
        scope: ScopeAnalysisResult,
        risk: RiskAnalysisResult,
        blockers: BlockerAnalysisResult,
        partial_failures: list[str] | None = None,
    ) -> str:
        parts: list[str] = [
            f"Consolidated Project Intelligence Report for '{project_title}'.",
            f"Overall Project Health: {project_health}.",
            f"Identified {len(scope.milestones)} milestone(s) and {len(scope.expected_deliverables)} deliverable(s).",
            self._format_risk_summary_sentence(risk.risks),
            f"Found {len(blockers.blockers)} blocker(s), {len(blockers.action_items)} action item(s) "
            f"({blockers.unassigned_action_items_count} unassigned), and {len(blockers.pending_decisions)} pending decision(s).",
        ]
        if risk.delayed_milestones_forecast:
            parts.append(
                f"Delivery forecasting warns of potential delays across {len(risk.delayed_milestones_forecast)} schedule forecast(s)."
            )
        if partial_failures:
            parts.append(
                f"Warning: Partial analysis degradation detected: {'; '.join(partial_failures)}."
            )
        return " ".join(parts)

    def _synthesize_recommendations(
        self,
        risk: RiskAnalysisResult,
        blockers: BlockerAnalysisResult,
        partial_failures: list[str] | None = None,
    ) -> list[str]:
        recommendations: list[str] = []

        if partial_failures:
            recommendations.append(
                f"Attention: Re-run analysis for degraded component(s): {'; '.join(partial_failures)}."
            )

        # From blockers
        active_blockers = [b for b in blockers.blockers if b.status != "resolved"]
        if active_blockers:
            recommendations.append(
                f"Immediately unblock: {active_blockers[0].description} (Owner: {active_blockers[0].assigned_owner})."
            )

        # From unassigned action items
        if blockers.unassigned_action_items_count > 0:
            recommendations.append(
                f"Assign dedicated owners to {blockers.unassigned_action_items_count} currently unassigned action item(s)."
            )

        # From pending decisions
        if blockers.pending_decisions:
            recommendations.append(
                f"Escalate pending decision '{blockers.pending_decisions[0].description}' for executive sign-off."
            )

        # From risks
        high_critical_risks = [r for r in risk.risks if r.severity in ["Critical", "High"]]
        for r in high_critical_risks[:2]:
            recommendations.append(f"Mitigate {r.title}: {r.suggested_mitigation}")

        if not recommendations:
            recommendations.append("Continue tracking scheduled deliverables and maintain weekly syncs.")

        return recommendations

    def _link_risks_and_blockers(
        self,
        risk: RiskAnalysisResult,
        blockers: BlockerAnalysisResult,
    ) -> None:
        """Link risk findings with corresponding blockers based on semantic topic mapping."""
        common_stopwords = {
            "the", "and", "for", "with", "from", "risk", "blocker", "staging",
            "cluster", "clusters", "environment", "pipeline", "project", "tests",
            "due", "that", "this", "over", "under", "into", "also", "some", "our",
            "failing", "delayed", "delayed by", "schedule"
        }

        for r in risk.risks:
            r_text = f"{r.title} {r.description}".lower()
            for b in blockers.blockers:
                b_text = f"{b.title} {b.description}".lower()

                is_linked = False
                # 1. OAuth / SecOps compliance review blocker
                if (
                    any(k in r_text for k in ["secops", "oauth gateway", "rbac gateway"])
                    and any(k in b_text for k in ["secops", "oauth", "security compliance", "token exchange"])
                ):
                    is_linked = True

                # 2. Database migration failures
                elif (
                    any(k in r_text for k in ["database migration", "migration scripts"])
                    and any(k in b_text for k in ["database migration", "migration scripts", "schema mismatch"])
                ):
                    is_linked = True

                # 3. Staging cluster memory crashes
                elif (
                    any(k in r_text for k in ["memory out-of-bounds", "memory crashes", "worker pod memory", "frequent memory"])
                    and any(k in b_text for k in ["memory out-of-bounds", "memory crashes", "frequent memory"])
                ):
                    is_linked = True

                # 4. Content word overlap (excluding short tokens and generic environment tokens)
                else:
                    r_words = {w for w in re.findall(r"\w+", r_text) if len(w) >= 4 and w not in common_stopwords}
                    b_words = {w for w in re.findall(r"\w+", b_text) if len(w) >= 4 and w not in common_stopwords}
                    overlap = r_words.intersection(b_words)
                    if len(overlap) >= 3:
                        is_linked = True

                if is_linked:
                    if b.blocker_id not in r.related_blocker_ids:
                        r.related_blocker_ids.append(b.blocker_id)
                    if not r.related_blocker_id:
                        r.related_blocker_id = b.blocker_id

                    if r.risk_id not in b.related_risk_ids:
                        b.related_risk_ids.append(r.risk_id)
                    if not b.related_risk_id:
                        b.related_risk_id = r.risk_id
