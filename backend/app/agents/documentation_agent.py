"""Documentation Generation Agent.

Synthesizes four structured, evidence-grounded enterprise project documents
from existing ScopeAgent, RiskAgent, BlockerAgent, and ProjectIntelligenceReport outputs:
1. Project Scope Document
2. Risk Register
3. Action Item Report
4. Project Status Report

Strictly preserves SourceEvidence provenance, renders deterministic Markdown,
exposes missing information and conflicting evidence explicitly, and never
fabricates owners, deadlines, risk likelihoods, or supporting snippets.
"""

import csv
import io
import re
from datetime import datetime, timezone
from typing import Literal
from uuid import NAMESPACE_URL, uuid4, uuid5

from app.agents.agent_utils import (
    DocumentChunkContext,
    EXCLUDED_PERSON_TOKENS,
    canonical_deliverable_key,
    canonical_milestone_key,
    detect_filename_from_text,
    extract_evidence_snippet,
    normalize_content_key,
    parse_structured_task_row,
)
from app.models.agent_models import (
    BlockerAnalysisResult,
    BlockerItem,
    HealthBreakdown,
    ProjectIntelligenceReport,
    RiskAnalysisResult,
    RiskItem,
    ScopeAnalysisResult,
    SourceEvidence,
)
from app.models.documentation_models import (
    ALL_DOCUMENT_TYPES,
    ActionItemReport,
    CompletedWorkItem,
    CompletedWorkReport,
    ConflictingEvidenceItem,
    DocumentationBundleResponse,
    DocumentTraceItem,
    DocumentType,
    ProjectScopeDocument,
    ProjectStatusReport,
    RiskRegisterDocument,
    RiskRegisterEntry,
    UserStoriesDocument,
    UserStoryItem,
)
from app.models.rag import SearchResult
from app.services.rag_pipeline import RAGPipelineService

GENERIC_AFFECTED_LABELS = {
    "",
    "unknown",
    "not specified",
    "project deliverable",
    "milestone schedule",
    "system infrastructure",
    "engineering capacity",
    "upstream dependency",
    "project budget / cloud infrastructure",
}

SEVERITY_RANK = {"Critical": 4, "High": 3, "Medium": 2, "Low": 1}


class DocumentationAgent:
    """Deterministic agent synthesizing structured project documents from verified agent outputs."""

    def __init__(self, rag_service: RAGPipelineService | None = None) -> None:
        self.rag_service = rag_service

    def generate(
        self,
        report: ProjectIntelligenceReport | None = None,
        *,
        scope_result: ScopeAnalysisResult | None = None,
        risk_result: RiskAnalysisResult | None = None,
        blocker_result: BlockerAnalysisResult | None = None,
        health_breakdown: HealthBreakdown | None = None,
        executive_summary: str | None = None,
        recommendations: list[str] | None = None,
        sources_analyzed: list[str] | None = None,
        partial_failures: list[str] | None = None,
        generated_at: datetime | None = None,
        chunks: list[DocumentChunkContext | SearchResult] | None = None,
        text: str | None = None,
        filename: str = "Unknown",
        document_id: str | None = None,
        document_ids: list[str] | None = None,
        document_types: list[DocumentType] | None = None,
    ) -> DocumentationBundleResponse:
        """Generate structured project documents from a report or individual agent results."""
        if document_types is not None:
            if len(document_types) == 0:
                raise ValueError("'document_types' must select at least one document type when specified.")
            selected_types: list[DocumentType] = list(dict.fromkeys(document_types))
        else:
            selected_types = list(ALL_DOCUMENT_TYPES)
        report_completed_tasks: list[CompletedWorkItem] = []
        if report is not None:
            scope_res = scope_result or report.scope_and_deliverables or report.scope_analysis
            risk_res = risk_result or report.risk_and_forecasting or report.risk_analysis
            blocker_res = blocker_result or report.blockers_and_actions or report.blocker_analysis
            resolved_breakdown = health_breakdown or report.health_breakdown
            resolved_summary = executive_summary if executive_summary is not None else report.executive_summary
            resolved_recs = recommendations if recommendations is not None else list(report.key_recommendations)
            resolved_partial = partial_failures if partial_failures is not None else list(
                report.partial_failures or report.partial_failure_details
            )
            resolved_health: Literal["Healthy", "Needs Attention", "At Risk", "Critical"] = report.project_health
            resolved_score = report.overall_health_score
            resolved_timestamp = generated_at or report.generated_at
            bundle_id = str(uuid5(NAMESPACE_URL, f"documentation-bundle:{report.report_id}"))
            report_sources = list(report.sources_analyzed)
            report_title = report.project_title
            for ct in getattr(report, "completed_tasks", []) or []:
                ev_list = list(ct.evidence)
                report_completed_tasks.append(
                    CompletedWorkItem(
                        item_id=ct.item_id,
                        title=ct.title,
                        source_type=ct.source_type,
                        owner=ct.owner,
                        completed_or_target_date=ct.completed_or_target_date,
                        evidence=ev_list,
                        evidence_status=self._classify_evidence_provenance(ev_list, report_sources),
                    )
                )
        else:
            scope_res = scope_result
            risk_res = risk_result
            blocker_res = blocker_result
            resolved_breakdown = health_breakdown
            resolved_summary = executive_summary or ""
            resolved_recs = list(recommendations or [])
            resolved_partial = list(partial_failures or [])
            if resolved_breakdown is not None:
                resolved_health = resolved_breakdown.classification
                resolved_score = resolved_breakdown.overall_score
            else:
                resolved_health = "Needs Attention"
                resolved_score = 50
            resolved_timestamp = generated_at or datetime.now(timezone.utc)
            bundle_id = str(uuid4())
            report_sources = list(sources_analyzed or [])
            report_title = "Unknown"

        missing_agent_notes: list[str] = []
        if scope_res is None:
            scope_res = ScopeAnalysisResult(project_title="Unknown", confidence_score=0.0)
            missing_agent_notes.append("ScopeAnalysisResult was not provided; scope fields are empty.")
        if risk_res is None:
            risk_res = RiskAnalysisResult(
                overall_risk_level="Low",
                confidence_score=0.0,
                delivery_concerns_summary="RiskAnalysisResult was not provided.",
            )
            missing_agent_notes.append("RiskAnalysisResult was not provided; risk register is empty.")
        if blocker_res is None:
            blocker_res = BlockerAnalysisResult(confidence_score=0.0)
            missing_agent_notes.append("BlockerAnalysisResult was not provided; blockers and action items are empty.")

        project_title = self._resolve_project_title(report_title, scope_res)
        all_sources = self._collect_sources(report_sources, scope_res, risk_res, blocker_res)

        need_status = "status_report" in selected_types
        need_completed = "completed_work" in selected_types
        need_risks = "risk_register" in selected_types or need_status

        resolved_chunks = self._resolve_task_chunks(
            chunks=chunks,
            text=text,
            filename=filename,
            document_id=document_id,
            document_ids=document_ids,
            project_id=getattr(report, "project_id", None) if report is not None else None,
            known_sources=all_sources,
        )

        csv_completed_tasks: list[CompletedWorkItem] = list(report_completed_tasks)
        if need_status or need_completed:
            extracted_csv = self._extract_completed_csv_tasks(resolved_chunks)
            csv_completed_tasks = self._merge_completed_work(csv_completed_tasks, extracted_csv)
            for item in csv_completed_tasks:
                for ev in item.evidence:
                    if ev.filename and ev.filename != "Unknown" and ev.filename not in all_sources:
                        all_sources.append(ev.filename)

        conflicts = self._detect_conflicts(scope_res, risk_res, blocker_res, chunks=resolved_chunks)

        scope_doc = (
            self._build_scope_document(project_title, scope_res, all_sources, chunks=resolved_chunks)
            if "scope" in selected_types
            else None
        )
        internal_risk_doc = (
            self._build_risk_register(project_title, scope_res, risk_res, blocker_res, all_sources)
            if need_risks
            else None
        )
        risk_doc = internal_risk_doc if "risk_register" in selected_types else None
        action_doc = (
            self._build_action_item_report(project_title, blocker_res, all_sources)
            if "action_items" in selected_types
            else None
        )
        status_doc = (
            self._build_status_report(
                project_title=project_title,
                generated_at=resolved_timestamp,
                project_health=resolved_health,
                overall_health_score=resolved_score,
                health_breakdown=resolved_breakdown,
                executive_summary=resolved_summary,
                scope_res=scope_res,
                risk_entries=internal_risk_doc.entries if internal_risk_doc else [],
                blocker_res=blocker_res,
                completed_csv_tasks=csv_completed_tasks,
                recommendations=resolved_recs,
                sources=all_sources,
                partial_failures=resolved_partial,
                conflicts=conflicts,
            )
            if need_status
            else None
        )
        user_stories_doc = (
            self._build_user_stories(project_title, scope_res, all_sources, chunks=resolved_chunks)
            if "user_stories" in selected_types
            else None
        )
        completed_work_doc = (
            self._build_completed_work_report(
                project_title=project_title,
                scope_res=scope_res,
                blocker_res=blocker_res,
                completed_csv_tasks=csv_completed_tasks,
                sources=all_sources,
            )
            if need_completed
            else None
        )

        combined_missing = list(
            dict.fromkeys(
                missing_agent_notes
                + (scope_doc.missing_information if scope_doc else [])
                + (risk_doc.missing_information if risk_doc else [])
                + (action_doc.missing_information if action_doc else [])
                + (status_doc.missing_information if status_doc else [])
                + (user_stories_doc.missing_information if user_stories_doc else [])
                + (completed_work_doc.missing_information if completed_work_doc else [])
            )
        )

        return DocumentationBundleResponse(
            bundle_id=bundle_id,
            generated_at=resolved_timestamp,
            project_title=project_title,
            sources_analyzed=all_sources,
            requested_document_types=selected_types,
            scope_document=scope_doc,
            risk_register=risk_doc,
            action_item_report=action_doc,
            status_report=status_doc,
            user_stories=user_stories_doc,
            completed_work_report=completed_work_doc,
            conflicting_evidence=conflicts,
            missing_information=combined_missing,
            partial_failures=resolved_partial,
        )

    @staticmethod
    def _resolve_project_title(report_title: str, scope_res: ScopeAnalysisResult) -> str:
        if scope_res.project_title and scope_res.project_title.strip() not in ("", "Unknown"):
            return scope_res.project_title.strip()
        if report_title and report_title.strip() not in ("", "Unknown"):
            return report_title.strip()
        return "Unknown"

    @staticmethod
    def _collect_sources(
        report_sources: list[str],
        scope_res: ScopeAnalysisResult,
        risk_res: RiskAnalysisResult,
        blocker_res: BlockerAnalysisResult,
    ) -> list[str]:
        candidates: list[str] = []
        for src in (
            report_sources
            + scope_res.source_documents
            + risk_res.source_documents
            + blocker_res.source_documents
        ):
            if src and src.strip() and src.strip() != "Unknown" and src not in candidates:
                candidates.append(src.strip())
        # Also collect genuine filenames from item-level SourceEvidence
        evidence_lists = (
            [scope_res.evidence_snippets]
            + [d.evidence for d in scope_res.expected_deliverables]
            + [m.evidence for m in scope_res.milestones]
            + [r.supporting_evidence or (r.evidence or []) for r in risk_res.risks]
            + [b.supporting_evidence or b.evidence for b in (blocker_res.blockers or blocker_res.active_blockers)]
            + [a.supporting_evidence or a.evidence for a in blocker_res.action_items]
        )
        for ev_list in evidence_lists:
            for ev in ev_list:
                fn = (ev.filename or "").strip()
                if fn and fn != "Unknown" and fn not in candidates:
                    candidates.append(fn)
        return candidates

    @staticmethod
    def _trace_scope_strings(
        items: list[str],
        scope_res: ScopeAnalysisResult,
        chunks: list[DocumentChunkContext | SearchResult] | None = None,
    ) -> list[DocumentTraceItem]:
        """Link plain-text scope bullets to verbatim ScopeAnalysisResult snippets without fabrication."""
        valid_docs = [s for s in scope_res.source_documents if s and s != "Unknown"]
        traced: list[DocumentTraceItem] = []

        # Collect narrowed candidate lines from resolved_chunks so direct matches in the
        # true originating source file (e.g. project_proposal.txt) take precedence over loose overlap.
        chunk_evidence: list[SourceEvidence] = []
        for ch in chunks or []:
            ch_fn = getattr(ch, "filename", None) or "Unknown"
            if ch_fn == "Unknown":
                continue
            ch_doc_id = getattr(ch, "document_id", None)
            ch_id = getattr(ch, "chunk_id", None)
            ch_text = getattr(ch, "text", None) or ""
            for raw_ln in ch_text.splitlines():
                ln = raw_ln.strip()
                if len(ln) >= 12:
                    chunk_evidence.append(
                        SourceEvidence(
                            document_id=ch_doc_id,
                            filename=ch_fn,
                            chunk_id=ch_id,
                            snippet=ln,
                            confidence=0.95,
                        )
                    )

        for raw in items:
            text = (raw or "").strip()
            if not text:
                continue
            text_low = text.lower().rstrip(".")
            tokens = [w for w in re.findall(r"[a-z0-9]+", text_low) if len(w) >= 4]
            direct_ev: list[SourceEvidence] = []
            token_ev: list[SourceEvidence] = []

            for ev in list(scope_res.evidence_snippets) + chunk_evidence:
                snip_low = (ev.snippet or "").lower()
                if not snip_low or snip_low == "not specified":
                    continue
                is_direct = text_low in snip_low
                is_token_match = len(tokens) >= 2 and sum(1 for t in tokens if t in snip_low) >= min(3, len(tokens))
                if is_direct:
                    if not any(e.snippet == ev.snippet and e.filename == ev.filename for e in direct_ev):
                        direct_ev.append(ev)
                elif is_token_match and ev in scope_res.evidence_snippets:
                    if not any(e.snippet == ev.snippet and e.filename == ev.filename for e in token_ev):
                        token_ev.append(ev)

            matched_ev = direct_ev or token_ev

            if matched_ev:
                ev_docs = list(
                    dict.fromkeys(
                        ev.filename for ev in matched_ev if ev.filename and ev.filename != "Unknown"
                    )
                )
                traced.append(
                    DocumentTraceItem(
                        text=text,
                        evidence=matched_ev,
                        source_documents=ev_docs or valid_docs,
                        evidence_status="extracted",
                    )
                )
            elif valid_docs:
                traced.append(
                    DocumentTraceItem(
                        text=text,
                        evidence=[],
                        source_documents=valid_docs,
                        evidence_status="document_level",
                    )
                )
            else:
                traced.append(
                    DocumentTraceItem(
                        text=text,
                        evidence=[],
                        source_documents=[],
                        evidence_status="missing",
                    )
                )
        return traced

    @staticmethod
    def _canonical_deliverable_key(name: str) -> str:
        return canonical_deliverable_key(name)

    @staticmethod
    def _canonical_milestone_key(name: str) -> str:
        return canonical_milestone_key(name)

    @classmethod
    def _consolidate_scope_items(
        cls,
        scope_res: ScopeAnalysisResult,
    ) -> tuple[list, list, list[str]]:
        """Deduplicate equivalent cross-document deliverables & milestones while merging evidence and preserving conflicting statuses."""
        status_rank = {"delayed": 5, "completed": 4, "in_progress": 3, "pending": 2, "unknown": 1}
        status_notes: list[str] = []

        consolidated_deliverables = []
        deliv_index: dict[str, int] = {}
        deliv_statuses: dict[str, dict[str, str]] = {}

        for d in scope_res.expected_deliverables:
            d_key = cls._canonical_deliverable_key(d.name)
            dl = d.deadline if d.deadline and d.deadline != "Not specified" else d.target_date
            src_name = cls._first_valid_source(list(d.evidence), scope_res.source_documents)
            d_stat = (d.status or "unknown").lower()

            if d_key and d_key in deliv_index:
                existing = consolidated_deliverables[deliv_index[d_key]]
                ex_owner = (existing.owner or "Unknown").strip()
                cand_owner = (d.owner or "Unknown").strip()
                # Merge only if owners don't conflict with two distinct known people
                same_owner_compat = (
                    ex_owner.lower() in {"", "unknown", "unassigned"}
                    or cand_owner.lower() in {"", "unknown", "unassigned"}
                    or ex_owner.lower() == cand_owner.lower()
                )
                if same_owner_compat:
                    if len(d.name.strip()) > len(existing.name.strip()):
                        existing.name = d.name.strip()
                    if ex_owner.lower() in {"", "unknown", "unassigned"} and cand_owner.lower() not in {"", "unknown", "unassigned"}:
                        existing.owner = cand_owner
                    ex_dl = existing.deadline if existing.deadline != "Not specified" else existing.target_date
                    if ex_dl in ("", "Not specified") and dl not in ("", "Not specified"):
                        existing.deadline = dl
                        existing.target_date = dl
                    for ev in d.evidence:
                        if not any(e.filename == ev.filename and e.snippet == ev.snippet for e in existing.evidence):
                            existing.evidence.append(ev)
                    deliv_statuses[d_key][src_name] = d_stat
                    if status_rank.get(d_stat, 0) > status_rank.get((existing.status or "unknown").lower(), 0):
                        existing.status = d.status
                    continue

            copy_d = d.model_copy(deep=True)
            copy_d.deliverable_id = f"DEL-{len(consolidated_deliverables) + 1:03d}"
            key_to_use = d_key or f"__unique_{len(consolidated_deliverables)}"
            deliv_index[key_to_use] = len(consolidated_deliverables)
            deliv_statuses[key_to_use] = {src_name: d_stat}
            consolidated_deliverables.append(copy_d)

        for idx_d, d in enumerate(consolidated_deliverables):
            d_key = cls._canonical_deliverable_key(d.name)
            st_map = deliv_statuses.get(d_key, {})
            concrete_vals = {v for v in st_map.values() if v != "unknown"}
            if len(st_map) > 1 and (len(concrete_vals) > 1 or ("unknown" in st_map.values() and concrete_vals)):
                details = ", ".join(
                    f"{src}: {'Not specified' if st == 'unknown' else st}" for src, st in st_map.items()
                )
                status_notes.append(
                    f"Deliverable '{d.name}' consolidated across {len(st_map)} sources with differing status values ({details})."
                )

        consolidated_milestones = []
        mls_index: dict[str, int] = {}
        mls_statuses: dict[str, dict[str, str]] = {}

        for m in scope_res.milestones:
            m_key = cls._canonical_milestone_key(m.name)
            src_name = cls._first_valid_source(list(m.evidence), scope_res.source_documents)
            m_stat = (m.status or "pending").lower()

            if m_key and m_key in mls_index:
                existing = consolidated_milestones[mls_index[m_key]]
                if len(m.name.strip()) > len(existing.name.strip()):
                    existing.name = m.name.strip()
                ex_owner = (existing.owner or "Unknown").strip()
                cand_owner = (m.owner or "Unknown").strip()
                if ex_owner.lower() in {"", "unknown", "unassigned"} and cand_owner.lower() not in {"", "unknown", "unassigned"}:
                    existing.owner = cand_owner
                if existing.target_date in ("", "Not specified") and m.target_date not in ("", "Not specified"):
                    existing.target_date = m.target_date
                for ev in m.evidence:
                    if not any(e.filename == ev.filename and e.snippet == ev.snippet for e in existing.evidence):
                        existing.evidence.append(ev)
                mls_statuses[m_key][src_name] = m_stat
                if status_rank.get(m_stat, 0) > status_rank.get((existing.status or "pending").lower(), 0):
                    existing.status = m.status
                continue

            copy_m = m.model_copy(deep=True)
            copy_m.milestone_id = f"MLS-{len(consolidated_milestones) + 1:03d}"
            key_to_use = m_key or f"__unique_m_{len(consolidated_milestones)}"
            mls_index[key_to_use] = len(consolidated_milestones)
            mls_statuses[key_to_use] = {src_name: m_stat}
            consolidated_milestones.append(copy_m)

        for m in consolidated_milestones:
            m_key = cls._canonical_milestone_key(m.name)
            st_map = mls_statuses.get(m_key, {})
            distinct_vals = set(st_map.values())
            if len(st_map) > 1 and len(distinct_vals) > 1:
                details = ", ".join(f"{src}: {st}" for src, st in st_map.items())
                status_notes.append(
                    f"Milestone '{m.name}' consolidated across {len(st_map)} sources with differing status values ({details})."
                )

        return consolidated_deliverables, consolidated_milestones, status_notes

    def _build_scope_document(
        self,
        project_title: str,
        scope_res: ScopeAnalysisResult,
        sources: list[str],
        chunks: list[DocumentChunkContext | SearchResult] | None = None,
    ) -> ProjectScopeDocument:
        objectives = self._trace_scope_strings(scope_res.objectives, scope_res, chunks=chunks)
        goals = self._trace_scope_strings(scope_res.goals, scope_res, chunks=chunks)
        in_scope = self._trace_scope_strings(scope_res.in_scope, scope_res, chunks=chunks)
        out_of_scope = self._trace_scope_strings(scope_res.out_of_scope, scope_res, chunks=chunks)
        deliverables, milestones, consolidation_notes = self._consolidate_scope_items(scope_res)

        iso_item_dates = sorted(
            dt
            for dt in (
                [
                    (d.deadline if d.deadline != "Not specified" else d.target_date)
                    for d in deliverables
                ]
                + [m.target_date for m in milestones]
            )
            if isinstance(dt, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", dt.strip())
        )
        deliv_mls_range = (
            iso_item_dates[0]
            if len(iso_item_dates) == 1
            else (f"{iso_item_dates[0]} to {iso_item_dates[-1]}" if len(iso_item_dates) >= 2 else "Not specified")
        )

        missing: list[str] = []
        if project_title == "Unknown":
            missing.append("Project title is Unknown in extracted scope evidence.")
        if scope_res.start_date == "Not specified" or scope_res.end_date == "Not specified":
            missing.append(
                f"Missing from source: Explicit project-level timeline bounds incomplete (start_date: {scope_res.start_date}, end_date: {scope_res.end_date}; not inferred from deliverable/milestone dates)."
            )
        if scope_res.start_date != "Not specified" and scope_res.end_date != "Not specified":
            timeline_note = (
                f"Explicit project-level bounds verified in source ({scope_res.start_date} to {scope_res.end_date})."
            )
        elif deliv_mls_range != "Not specified":
            timeline_note = (
                f"Explicit project-level Start/End dates were not specified in source documents (kept as Not specified rather than inferred); known deliverable and milestone target dates span {deliv_mls_range}."
            )
        else:
            timeline_note = (
                "Explicit project-level Start/End dates and dated deliverables/milestones were not specified in source documents."
            )
        if not objectives and not goals:
            missing.append("No project objectives or goals were extracted from source documents.")
        if not in_scope:
            missing.append("No in-scope boundaries were specified in source documents.")
        if not out_of_scope:
            missing.append("No out-of-scope exclusions were specified in source documents.")
        if not deliverables:
            missing.append("No expected deliverables were extracted from source documents.")
        else:
            unowned_del = sum(1 for d in deliverables if (d.owner or "Unknown") in ("Unknown", "Unassigned", ""))
            undated_del = sum(
                1 for d in deliverables
                if (d.deadline in ("Not specified", "")) and (d.target_date in ("Not specified", ""))
            )
            if unowned_del:
                missing.append(f"{unowned_del} deliverable(s) lack an assigned owner.")
            if undated_del:
                missing.append(f"{undated_del} deliverable(s) lack a target deadline.")

        if not milestones:
            missing.append("No project milestones were extracted from source documents.")
        else:
            undated_mls = sum(1 for m in milestones if m.target_date in ("Not specified", ""))
            unowned_mls = sum(1 for m in milestones if (m.owner or "Unknown") in ("Unknown", "Unassigned", ""))
            if undated_mls:
                missing.append(f"{undated_mls} milestone(s) lack target dates.")
            if unowned_mls:
                missing.append(f"{unowned_mls} milestone(s) lack an assigned owner.")

        today_iso = datetime.now(timezone.utc).date().isoformat()
        past_due_delivs = sum(
            1 for d in deliverables
            if (d.status or "").lower() != "completed"
            and re.fullmatch(r"\d{4}-\d{2}-\d{2}", (d.deadline if d.deadline != "Not specified" else d.target_date).strip())
            and (d.deadline if d.deadline != "Not specified" else d.target_date).strip() < today_iso
        )
        past_due_mls = sum(
            1 for m in milestones
            if (m.status or "").lower() != "completed"
            and re.fullmatch(r"\d{4}-\d{2}-\d{2}", (m.target_date or "").strip())
            and m.target_date.strip() < today_iso
        )
        if past_due_delivs or past_due_mls:
            missing.append(
                f"Past-due targets as of {today_iso}: {past_due_delivs} deliverable(s) and {past_due_mls} milestone(s) passed target dates without confirmed completion."
            )
        missing.extend(consolidation_notes)

        if not scope_res.team_responsibilities:
            missing.append("No team responsibilities were extracted from source documents.")

        doc = ProjectScopeDocument(
            project_title=project_title,
            start_date=scope_res.start_date,
            end_date=scope_res.end_date,
            deliverable_milestone_date_range=deliv_mls_range,
            timeline_note=timeline_note,
            objectives=objectives,
            goals=goals,
            in_scope=in_scope,
            out_of_scope=out_of_scope,
            deliverables=deliverables,
            milestones=milestones,
            responsibilities=list(scope_res.team_responsibilities),
            important_deadlines=list(scope_res.important_deadlines),
            pending_deliverables=list(scope_res.pending_deliverables),
            source_documents=sources,
            missing_information=missing,
        )
        doc.markdown = self._render_scope_markdown(doc)
        return doc

    @staticmethod
    def _extract_explicit_likelihood(risk: RiskItem) -> str:
        """Return risk likelihood ONLY when explicitly labeled in source/evidence or numeric score; never fabricate."""
        scale_labels = {
            1: "1/5 (Very Low)",
            2: "2/5 (Low)",
            3: "3/5 (Medium)",
            4: "4/5 (High)",
            5: "5/5 (Very High)",
        }
        texts = [risk.description] + [ev.snippet for ev in (risk.supporting_evidence or risk.evidence or [])]
        for txt in texts:
            m = re.search(
                r"\b(?:likelihood|probability|chance)\s*(?:\([^)]+\))?\s*(?:is|of|[:=-])\s*(very\s+high|high|medium|moderate|low|\d{1,3}%)\b",
                txt or "",
                re.IGNORECASE,
            )
            if m:
                val = m.group(1).strip()
                return val if "%" in val else val.title()
            m_num = re.search(
                r"\b(?:likelihood|probability)\s*(?:\([^)]+\))?\s*(?:is|of|[:=-])\s*([1-5])(?:\s*/\s*5)?\b",
                txt or "",
                re.IGNORECASE,
            )
            if m_num:
                score = int(m_num.group(1))
                return scale_labels.get(score, f"{score}/5")

        if risk.probability is not None:
            try:
                prob_val = int(round(float(risk.probability)))
                if 1 <= prob_val <= 5:
                    return scale_labels[prob_val]
            except (TypeError, ValueError):
                pass
        return "Not specified"

    @classmethod
    def _extract_explicit_mitigation(cls, risk: RiskItem) -> str | None:
        """Extract explicit 'Mitigation: ...' statement when directly written in untruncated source text/evidence."""
        texts = [risk.description] + [ev.snippet for ev in (risk.supporting_evidence or risk.evidence or [])]
        pat = re.compile(r"\bMitigation\s*[:=-]\s*([^\n;)]+)", re.IGNORECASE)
        for txt in texts:
            if not txt:
                continue
            m = pat.search(txt)
            if m and not cls._is_match_truncated_by_ellipsis(txt, m.end()):
                cand = m.group(1).strip().rstrip(".,;")
                if len(cand) >= 4 and cand.lower() not in {"not specified", "none", "tbd", "n/a"}:
                    return cand
        return None

    @staticmethod
    def _explicit_target_matches(affected: str, target_name: str) -> bool:
        """Strictly match explicit deliverable/milestone names without loose substring false positives."""
        a = re.sub(r"\s+", " ", (affected or "").strip().lower())
        b = re.sub(r"\s+", " ", (target_name or "").strip().lower())
        if not a or not b or a in GENERIC_AFFECTED_LABELS or b in GENERIC_AFFECTED_LABELS:
            return False
        if a == b:
            return True

        # Canonical milestone ID matching (prevents 'Milestone 2' from matching 'Milestone 20')
        a_ms = {m.group(1) or m.group(2) for m in re.finditer(r"\b(?:milestone\s*(\d+)|m(\d+))\b", a)}
        b_ms = {m.group(1) or m.group(2) for m in re.finditer(r"\b(?:milestone\s*(\d+)|m(\d+))\b", b)}
        if a_ms and b_ms:
            return bool(a_ms & b_ms)

        shorter, longer = (a, b) if len(a) <= len(b) else (b, a)
        if len(shorter) < 6:
            return False
        return bool(re.search(rf"(?<!\w){re.escape(shorter)}(?!\w)", longer))

    @staticmethod
    def _extract_explicit_source_status(risk: RiskItem) -> str:
        """Extract explicit risk workflow status ONLY when clearly labeled in risk description or evidence."""
        texts = [risk.description] + [ev.snippet for ev in (risk.supporting_evidence or risk.evidence or [])]
        for txt in texts:
            m = re.search(
                r"\b(?:risk\s+)?status\s*[:=-]\s*(open|closed|mitigated|in\s+progress|blocked|active|pending|resolved|monitoring)\b",
                txt or "",
                re.IGNORECASE,
            )
            if m:
                val = re.sub(r"\s+", " ", m.group(1).strip())
                return val.title()
        return "Not specified"

    @staticmethod
    def _is_match_truncated_by_ellipsis(txt: str, end_pos: int) -> bool:
        """Detect regex matches cut short immediately by a snippet truncation ellipsis."""
        tail = (txt or "")[end_pos:].lstrip()
        return tail.startswith("...") or tail.startswith("…")

    @classmethod
    def _extract_explicit_risk_owner(cls, risk: RiskItem) -> str | None:
        """Extract owner ONLY from explicit structured labels in untruncated text/evidence."""
        texts = [risk.description] + [ev.snippet for ev in (risk.supporting_evidence or risk.evidence or [])]
        label_pat = re.compile(
            r"(?:Owner|Assigned\s*(?:to)?|Lead|Responsible|Assignee|POC|Decision\s*Maker)\s*[:=-]\s*([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)"
        )
        explicit_unassigned = False
        for txt in texts:
            if not txt:
                continue
            parsed = parse_structured_task_row(txt)
            if parsed:
                c = (parsed.get("owner") or "").strip()
                if c.lower() == "unassigned":
                    explicit_unassigned = True
                elif c and c.lower() not in {"unknown", "unassigned", "not specified"} and c.lower() not in EXCLUDED_PERSON_TOKENS:
                    return c
            for m in label_pat.finditer(txt):
                if cls._is_match_truncated_by_ellipsis(txt, m.end()):
                    continue
                cand = m.group(1).strip()
                if cand.lower() == "unassigned":
                    explicit_unassigned = True
                elif cand.lower() not in {"unknown", "unassigned", "not specified"} and cand.lower() not in EXCLUDED_PERSON_TOKENS:
                    return cand

        if not explicit_unassigned:
            model_owner = (risk.owner or "").strip()
            if (
                model_owner
                and model_owner.lower() not in {"unknown", "unassigned", "not specified"}
                and model_owner.lower() not in EXCLUDED_PERSON_TOKENS
            ):
                return model_owner
        return None

    @classmethod
    def _has_explicit_unassigned_owner(cls, risk: RiskItem) -> bool:
        """Return True when the risk explicitly declares its owner as Unassigned in source text/model."""
        if (risk.owner or "").strip().lower() == "unassigned":
            return True
        texts = [risk.description] + [ev.snippet for ev in (risk.supporting_evidence or risk.evidence or [])]
        for txt in texts:
            if not txt:
                continue
            parsed = parse_structured_task_row(txt)
            if parsed and (parsed.get("owner") or "").strip().lower() == "unassigned":
                return True
            if re.search(
                r"(?:Owner|Assigned\s*(?:to)?|Lead|Responsible|Assignee|POC)\s*[:=-]\s*Unassigned\b",
                txt,
                re.IGNORECASE,
            ):
                return True
        return False

    @classmethod
    def _resolve_risk_owner(
        cls,
        risk: RiskItem,
        scope_res: ScopeAnalysisResult,
        blocker_map: dict[str, BlockerItem],
    ) -> tuple[str, Literal["explicit_source", "linked_blocker", "explicit_deliverable", "explicit_milestone", "unassigned"]]:
        """Resolve risk owner strictly from explicit source evidence, linked blocker, or deliverable/milestone match."""
        # 1. Explicit structured owner inside the risk's own description/evidence
        explicit_owner = cls._extract_explicit_risk_owner(risk)
        if explicit_owner:
            return explicit_owner, "explicit_source"
        if cls._has_explicit_unassigned_owner(risk):
            return "Unassigned", "unassigned"

        # 2. Explicit linked blocker owner (prefer active blockers when both exist)
        linked_ids = list(risk.related_blocker_ids)
        if risk.related_blocker_id and risk.related_blocker_id not in linked_ids:
            linked_ids.append(risk.related_blocker_id)

        active_owners: list[str] = []
        other_blocker_owners: list[str] = []
        for bid in linked_ids:
            blk = blocker_map.get(bid)
            if blk:
                cand = (blk.assigned_owner or blk.owner or "").strip()
                if (
                    cand
                    and cand.lower() not in {"unknown", "unassigned", "not specified"}
                    and cand.lower() not in EXCLUDED_PERSON_TOKENS
                ):
                    if (blk.status or "active").lower() != "resolved":
                        if cand not in active_owners:
                            active_owners.append(cand)
                    elif cand not in other_blocker_owners:
                        other_blocker_owners.append(cand)
        if active_owners:
            return ", ".join(active_owners), "linked_blocker"
        if other_blocker_owners:
            return ", ".join(other_blocker_owners), "linked_blocker"

        # 3. Explicit affected deliverable or milestone owner match (never fuzzy person-name matching)
        affected = (risk.affected_milestone_or_deliverable or "").strip()
        if affected.lower() not in GENERIC_AFFECTED_LABELS:
            for d in scope_res.expected_deliverables:
                if cls._explicit_target_matches(affected, d.name):
                    d_owner = (d.owner or "").strip()
                    if (
                        d_owner
                        and d_owner.lower() not in {"unknown", "unassigned", "not specified"}
                        and d_owner.lower() not in EXCLUDED_PERSON_TOKENS
                    ):
                        return d_owner, "explicit_deliverable"

            for m in scope_res.milestones:
                if cls._explicit_target_matches(affected, m.name):
                    m_owner = (m.owner or "").strip()
                    if (
                        m_owner
                        and m_owner.lower() not in {"unknown", "unassigned", "not specified"}
                        and m_owner.lower() not in EXCLUDED_PERSON_TOKENS
                    ):
                        return m_owner, "explicit_milestone"

        return "Unassigned", "unassigned"

    @staticmethod
    def _resolve_risk_status(
        risk: RiskItem,
        blocker_map: dict[str, BlockerItem],
    ) -> tuple[Literal["Blocked", "Open"], str]:
        linked_ids = list(risk.related_blocker_ids)
        if risk.related_blocker_id and risk.related_blocker_id not in linked_ids:
            linked_ids.append(risk.related_blocker_id)

        active_linked = [
            bid for bid in linked_ids
            if bid in blocker_map and (blocker_map[bid].status or "active").lower() != "resolved"
        ]
        if active_linked:
            return "Blocked", f"Derived status: blocked by active blocker(s) {', '.join(active_linked)}."
        return "Open", "Derived status: open risk with no linked active blocker."

    def _build_risk_register(
        self,
        project_title: str,
        scope_res: ScopeAnalysisResult,
        risk_res: RiskAnalysisResult,
        blocker_res: BlockerAnalysisResult,
        sources: list[str],
    ) -> RiskRegisterDocument:
        raw_blockers = blocker_res.blockers or blocker_res.active_blockers
        blocker_map: dict[str, BlockerItem] = {}
        for blk in raw_blockers:
            if blk.blocker_id:
                blocker_map[blk.blocker_id] = blk
            if blk.id:
                blocker_map[blk.id] = blk

        entries: list[RiskRegisterEntry] = []
        for r in risk_res.risks:
            ev_list = list(r.supporting_evidence or r.evidence or [])
            likelihood = self._extract_explicit_likelihood(r)
            source_status = self._extract_explicit_source_status(r)
            owner, owner_source = self._resolve_risk_owner(r, scope_res, blocker_map)
            derived_status, status_rationale = self._resolve_risk_status(r, blocker_map)
            linked_ids = list(r.related_blocker_ids)
            if r.related_blocker_id and r.related_blocker_id not in linked_ids:
                linked_ids.append(r.related_blocker_id)
            merged_srcs = list(r.merged_sources) or list(
                dict.fromkeys(ev.filename for ev in ev_list if ev.filename and ev.filename != "Unknown")
            )
            explicit_mit = self._extract_explicit_mitigation(r)
            ai_mit = (r.suggested_mitigation or r.mitigation or "").strip()
            if explicit_mit:
                final_mitigation = explicit_mit
                mitigation_source: Literal["source_supported", "ai_generated", "not_specified"] = "source_supported"
                extra_ai_mitigation = (
                    ai_mit
                    if ai_mit and normalize_content_key(ai_mit) != normalize_content_key(explicit_mit)
                    else None
                )
            elif ai_mit and ai_mit.lower() != "not specified":
                final_mitigation = ai_mit
                mitigation_source = "ai_generated"
                extra_ai_mitigation = None
            else:
                final_mitigation = "Not specified"
                mitigation_source = "not_specified"
                extra_ai_mitigation = None

            entries.append(
                RiskRegisterEntry(
                    risk_id=r.risk_id or r.id or f"RSK-{len(entries) + 1:03d}",
                    title=r.title,
                    description=r.description,
                    category=r.category,
                    severity=r.severity,
                    likelihood=likelihood,
                    potential_impact=(r.potential_impact or "").strip() or "Not specified",
                    mitigation=final_mitigation,
                    mitigation_source=mitigation_source,
                    ai_recommended_mitigation=extra_ai_mitigation,
                    owner=owner,
                    owner_source=owner_source,
                    source_status=source_status,
                    derived_status=derived_status,
                    status=derived_status,
                    status_rationale=status_rationale,
                    affected_milestone_or_deliverable=r.affected_milestone_or_deliverable,
                    related_blocker_ids=linked_ids,
                    merged_sources=merged_srcs,
                    supporting_evidence=ev_list,
                )
            )

        category_breakdown: dict[str, int] = {}
        for e in entries:
            category_breakdown[e.category] = category_breakdown.get(e.category, 0) + 1

        missing: list[str] = []
        if not entries:
            missing.append("No active risks were detected in the analyzed sources.")
        else:
            no_likelihood = sum(1 for e in entries if e.likelihood == "Not specified")
            no_owner = sum(1 for e in entries if e.owner == "Unassigned")
            no_evidence = sum(1 for e in entries if not e.supporting_evidence)
            if no_likelihood:
                missing.append(
                    f"Missing from source: Risk likelihood is Not specified in source evidence for {no_likelihood} risk(s)."
                )
            if no_owner:
                missing.append(
                    f"Missing from source: Explicit risk owner is Unassigned for {no_owner} risk(s) (see Risk Register for derived blocker/deliverable ownership)."
                )
            if no_evidence:
                missing.append(f"{no_evidence} risk(s) lack verbatim supporting evidence snippets.")

        doc = RiskRegisterDocument(
            project_title=project_title,
            overall_risk_level=risk_res.overall_risk_level,
            total_risks=len(entries),
            category_breakdown=category_breakdown,
            entries=entries,
            source_documents=sources,
            missing_information=missing,
        )
        doc.markdown = self._render_risk_register_markdown(doc)
        return doc

    @staticmethod
    def _consolidate_action_items(raw_actions: list) -> list:
        """Merge genuine duplicate action items across sources while keeping distinct tasks intact."""
        priority_rank = {"Critical": 4, "High": 3, "Medium": 2, "Low": 1}
        status_rank = {"Completed": 4, "Blocked": 3, "In progress": 2, "In Progress": 2, "Pending": 1}
        consolidated: list = []
        by_key: dict[str, int] = {}

        for act in raw_actions:
            desc = (getattr(act, "description", None) or getattr(act, "action", None) or "").strip()
            norm_desc = normalize_content_key(desc)
            if not norm_desc:
                consolidated.append(act.model_copy(deep=True))
                continue

            if norm_desc not in by_key:
                cloned = act.model_copy(deep=True)
                by_key[norm_desc] = len(consolidated)
                consolidated.append(cloned)
                continue

            existing = consolidated[by_key[norm_desc]]
            # Preserve non-Unassigned owner
            cur_owner = (existing.assigned_person or existing.assignee or "").strip()
            new_owner = (act.assigned_person or act.assignee or "").strip()
            if cur_owner.lower() in {"", "unassigned", "unknown", "not specified"} and new_owner.lower() not in {"", "unassigned", "unknown", "not specified"}:
                existing.assigned_person = new_owner
                if hasattr(existing, "assignee"):
                    existing.assignee = new_owner

            # Preserve explicit deadline
            if existing.deadline in {"", "Not specified", "TBD"} and act.deadline not in {"", "Not specified", "TBD"}:
                existing.deadline = act.deadline
            if (existing.due_date or "") in {"", "Not specified", "TBD"} and (act.due_date or "") not in {"", "Not specified", "TBD"}:
                existing.due_date = act.due_date

            # Preserve highest priority & informative status
            if priority_rank.get(act.priority, 0) > priority_rank.get(existing.priority, 0):
                existing.priority = act.priority
            if status_rank.get(act.current_status or "", 0) > status_rank.get(existing.current_status or "", 0):
                existing.current_status = act.current_status

            # Merge supporting_evidence and evidence without duplication
            existing_evs = list(existing.supporting_evidence or existing.evidence or [])
            seen_ev = {(ev.filename, ev.snippet) for ev in existing_evs}
            for ev in list(act.supporting_evidence or act.evidence or []):
                if (ev.filename, ev.snippet) not in seen_ev:
                    seen_ev.add((ev.filename, ev.snippet))
                    existing_evs.append(ev.model_copy(deep=True))
            existing.supporting_evidence = existing_evs
            if existing.evidence is not None or act.evidence:
                existing.evidence = list(existing_evs)

        for idx, item in enumerate(consolidated, start=1):
            item.action_id = f"ACT-{idx:03d}"

        return consolidated

    def _build_action_item_report(
        self,
        project_title: str,
        blocker_res: BlockerAnalysisResult,
        sources: list[str],
    ) -> ActionItemReport:
        actions = self._consolidate_action_items(list(blocker_res.action_items))
        decisions = list(blocker_res.pending_decisions)

        unassigned_count = sum(
            1 for a in actions
            if (a.assigned_person or a.assignee or "").strip().lower() in ("", "unassigned", "unknown")
        )
        completed_count = sum(1 for a in actions if (a.current_status or "").lower() == "completed")
        open_count = len(actions) - completed_count

        missing: list[str] = []
        if not actions:
            missing.append("No action items were extracted from the analyzed sources.")
        else:
            if unassigned_count:
                missing.append(f"{unassigned_count} action item(s) have Unassigned owners.")
            undated_actions = sum(
                1 for a in actions
                if (a.deadline in ("", "Not specified")) and ((a.due_date or "") in ("", "Not specified"))
            )
            if undated_actions:
                missing.append(f"{undated_actions} action item(s) have no specified deadline.")
            no_ev_actions = sum(1 for a in actions if not (a.supporting_evidence or a.evidence))
            if no_ev_actions:
                missing.append(f"{no_ev_actions} action item(s) lack supporting evidence snippets.")

        if decisions:
            no_maker = sum(1 for d in decisions if (d.decision_maker or "").strip() in ("", "Unknown", "Not specified"))
            no_dl = sum(1 for d in decisions if (d.deadline or "").strip() in ("", "Not specified"))
            if no_maker:
                missing.append(f"{no_maker} pending decision(s) lack a designated decision maker.")
            if no_dl:
                missing.append(f"{no_dl} pending decision(s) lack a decision deadline.")

        doc = ActionItemReport(
            project_title=project_title,
            total_actions=len(actions),
            unassigned_count=unassigned_count,
            open_count=open_count,
            completed_count=completed_count,
            action_items=actions,
            pending_decisions=decisions,
            source_documents=sources,
            missing_information=missing,
        )
        doc.markdown = self._render_action_report_markdown(doc)
        return doc

    def _resolve_task_chunks(
        self,
        *,
        chunks: list[DocumentChunkContext | SearchResult] | None,
        text: str | None,
        filename: str,
        document_id: str | None,
        document_ids: list[str] | None,
        project_id: str | None = None,
        known_sources: list[str],
    ) -> list[DocumentChunkContext]:
        """Resolve document chunks for completed CSV task extraction without altering BlockerAgent."""
        resolved: list[DocumentChunkContext] = []

        if chunks:
            for item in chunks:
                if isinstance(item, DocumentChunkContext):
                    resolved.append(item)
                elif isinstance(item, SearchResult):
                    fn = str(item.metadata.get("filename") or item.filename or "Unknown")
                    resolved.append(
                        DocumentChunkContext(
                            text=item.text,
                            filename=fn,
                            document_id=item.document_id,
                            chunk_id=item.chunk_id,
                            confidence=max(0.5, min(0.99, item.similarity)),
                        )
                    )
            return resolved

        if text and text.strip():
            clean_text_val = text.strip()
            resolved_fn = filename
            if not resolved_fn or resolved_fn == "Unknown":
                resolved_fn = detect_filename_from_text(clean_text_val) or "Unknown"
            return [
                DocumentChunkContext(
                    text=clean_text_val,
                    filename=resolved_fn,
                    document_id=document_id,
                )
            ]

        if self.rag_service is not None:
            try:
                if document_id or document_ids:
                    rag_chunks = self.rag_service.get_chunks(
                        document_id=document_id,
                        document_ids=document_ids,
                        project_id=project_id,
                    )
                elif known_sources:
                    rag_chunks = self.rag_service.get_chunks(
                        filenames=known_sources,
                        project_id=project_id,
                    )
                elif project_id:
                    rag_chunks = self.rag_service.get_chunks(project_id=project_id)
                else:
                    rag_chunks = self.rag_service.get_chunks()
            except Exception:
                rag_chunks = []

            for res in rag_chunks:
                fn = str(res.metadata.get("filename") or res.filename or "Unknown")
                resolved.append(
                    DocumentChunkContext(
                        text=res.text,
                        filename=fn,
                        document_id=res.document_id,
                        chunk_id=res.chunk_id,
                        confidence=max(0.5, min(0.99, res.similarity)),
                    )
                )

        return resolved

    @staticmethod
    def _clean_task_value(value: str | None, fallback: str) -> str:
        cleaned = (value or "").strip()
        if not cleaned or cleaned.lower() in {"not specified", "none", "n/a", "na", "tbd", "-"}:
            return fallback
        return cleaned

    @staticmethod
    def _parse_kv_fields(line: str) -> dict[str, str]:
        fields: dict[str, str] = {}
        if ";" not in line and ":" not in line:
            return fields
        for part in re.split(r";\s*", line.strip()):
            m = re.match(r"^(?:Row\s*\d+\s*:\s*)?([A-Za-z0-9_\s]+?)\s*:\s*(.*)$", part.strip())
            if m:
                fields[m.group(1).strip().lower()] = m.group(2).strip()
        return fields

    @classmethod
    def _extract_completed_csv_tasks(
        cls,
        chunks: list[DocumentChunkContext],
    ) -> list[CompletedWorkItem]:
        """Extract ONLY rows whose status is explicitly Completed from CSV/task chunks."""
        extracted: list[CompletedWorkItem] = []

        for chunk in chunks:
            active_headers: list[str] | None = None
            for raw_line in chunk.text.splitlines():
                line = raw_line.strip()
                if not line:
                    active_headers = None
                    continue

                if "," in line and ";" not in line and not re.match(r"^Row\s*\d+\s*:", line, re.IGNORECASE):
                    try:
                        cols = next(csv.reader(io.StringIO(line)))
                    except Exception:
                        cols = []
                    norm_cols = [c.strip().lower() for c in cols if c.strip()]
                    if (
                        len(cols) >= 3
                        and ("status" in norm_cols or "state" in norm_cols)
                        and any(
                            k in norm_cols
                            for k in ("task id", "task name", "title", "name", "task", "id", "key", "summary")
                        )
                    ):
                        active_headers = [c.strip().lower() for c in cols]
                        continue

                parsed_row: dict[str, str] | None = None
                if active_headers is not None and "," in line and ";" not in line:
                    try:
                        vals = next(csv.reader(io.StringIO(line)))
                    except Exception:
                        vals = []
                    if vals and len(vals) >= 2:
                        row_map = {
                            active_headers[idx]: (vals[idx].strip() if idx < len(vals) else "")
                            for idx in range(len(active_headers))
                        }
                        parsed_row = {
                            "task_id": row_map.get("task id", row_map.get("id", row_map.get("key", ""))),
                            "task_name": row_map.get(
                                "task name",
                                row_map.get("title", row_map.get("name", row_map.get("task", row_map.get("summary", "")))),
                            ),
                            "owner": row_map.get(
                                "owner",
                                row_map.get("assigned to", row_map.get("assignee", row_map.get("responsible", ""))),
                            ),
                            "status": row_map.get("status", row_map.get("state", "")),
                            "deadline": row_map.get(
                                "completion date",
                                row_map.get(
                                    "completed date",
                                    row_map.get(
                                        "actual completion date",
                                        row_map.get(
                                            "completed_at",
                                            row_map.get(
                                                "date completed",
                                                row_map.get(
                                                    "deadline",
                                                    row_map.get("due date", row_map.get("target date", "")),
                                                ),
                                            ),
                                        ),
                                    ),
                                ),
                            ),
                        }
                else:
                    active_headers = None
                    parsed_row = parse_structured_task_row(line)
                    if parsed_row is not None:
                        kv = cls._parse_kv_fields(line)
                        if "status" in kv or "state" in kv:
                            parsed_row["status"] = kv.get("status", kv.get("state", ""))
                        if any(k in kv for k in ("owner", "assigned to", "assignee", "responsible")):
                            parsed_row["owner"] = kv.get(
                                "owner",
                                kv.get("assigned to", kv.get("assignee", kv.get("responsible", ""))),
                            )
                        for date_alias in (
                            "completion date",
                            "completed date",
                            "actual completion date",
                            "completed_at",
                            "date completed",
                            "deadline",
                            "due date",
                            "target date",
                        ):
                            if date_alias in kv:
                                parsed_row["deadline"] = kv[date_alias]
                                break

                if not parsed_row:
                    continue

                raw_status = (parsed_row.get("status") or "").strip().lower()
                if raw_status not in {"completed", "complete", "done"}:
                    continue

                raw_id = (parsed_row.get("task_id") or "").strip()
                raw_title = (parsed_row.get("task_name") or "").strip()
                if not raw_title and not raw_id:
                    continue

                item_id = cls._clean_task_value(raw_id, "Not specified")
                title = cls._clean_task_value(raw_title, "Not specified")
                raw_owner = (parsed_row.get("owner") or "").strip()
                if not raw_owner or raw_owner.lower() in {"unknown", "none", "n/a", "-"}:
                    owner = "Unknown"
                else:
                    owner = raw_owner
                completed_date = cls._clean_task_value(parsed_row.get("deadline"), "Not specified")

                ev = extract_evidence_snippet(
                    line,
                    window_chars=240,
                    filename=chunk.filename,
                    document_id=chunk.document_id,
                    chunk_id=chunk.chunk_id,
                    confidence=chunk.confidence,
                )
                extracted.append(
                    CompletedWorkItem(
                        item_id=item_id,
                        title=title,
                        source_type="task",
                        owner=owner,
                        completed_or_target_date=completed_date,
                        evidence=[ev],
                        evidence_status=cls._classify_evidence_provenance([ev]),
                    )
                )

        return extracted

    @staticmethod
    def _merge_completed_work(
        existing: list[CompletedWorkItem],
        candidates: list[CompletedWorkItem],
    ) -> list[CompletedWorkItem]:
        """Deduplicate completed CSV tasks against completed deliverables, milestones, action items, and chunks."""
        merged = list(existing)

        def _same_evidence(a: SourceEvidence, b: SourceEvidence) -> bool:
            return a.filename == b.filename and a.snippet == b.snippet

        for cand in candidates:
            cand_id_low = cand.item_id.strip().lower()
            cand_key = normalize_content_key(cand.title) if cand.title != "Not specified" else ""
            match_item: CompletedWorkItem | None = None

            for cur in merged:
                cur_id_low = cur.item_id.strip().lower()
                if cand_id_low not in ("", "not specified") and cur_id_low == cand_id_low:
                    match_item = cur
                    break
                cur_key = normalize_content_key(cur.title) if cur.title != "Not specified" else ""
                if len(cand_key) >= 4 and len(cur_key) >= 4 and cand_key == cur_key:
                    match_item = cur
                    break

            if match_item is not None:
                for ev in cand.evidence:
                    if not any(_same_evidence(existing_ev, ev) for existing_ev in match_item.evidence):
                        match_item.evidence.append(ev)
                if match_item.owner in ("", "Unknown", "Unassigned") and cand.owner not in ("", "Unknown", "Unassigned"):
                    match_item.owner = cand.owner
                if match_item.completed_or_target_date in ("", "Not specified") and cand.completed_or_target_date not in ("", "Not specified"):
                    match_item.completed_or_target_date = cand.completed_or_target_date
            else:
                merged.append(cand)

        return merged

    @staticmethod
    def _has_verified_snippet(ev_list: list[SourceEvidence]) -> bool:
        """Return True only when at least one SourceEvidence contains a genuine source excerpt."""
        for ev in ev_list:
            snip = (ev.snippet or "").strip()
            if snip and snip.lower() not in {"not specified", "n/a", "none", "unknown"}:
                return True
        return False

    @classmethod
    def _classify_evidence_provenance(
        cls,
        ev_list: list[SourceEvidence],
        fallback_docs: list[str] | None = None,
    ) -> Literal["extracted", "document_level", "missing"]:
        """Distinguish verified supporting snippet ('extracted') from document reference ('document_level') or missing."""
        if cls._has_verified_snippet(ev_list):
            return "extracted"
        ev_docs = [
            ev.filename.strip()
            for ev in ev_list
            if ev.filename and ev.filename.strip().lower() not in {"unknown", "not specified", "none"}
        ]
        fb_docs = [
            d.strip()
            for d in (fallback_docs or [])
            if d and d.strip().lower() not in {"unknown", "not specified", "none"}
        ]
        if ev_docs or fb_docs:
            return "document_level"
        return "missing"

    @classmethod
    def _collect_completed_work(
        cls,
        scope_res: ScopeAnalysisResult,
        blocker_res: BlockerAnalysisResult,
        completed_csv_tasks: list[CompletedWorkItem],
        sources: list[str] | None = None,
    ) -> list[CompletedWorkItem]:
        """Collect and deduplicate completed deliverables, milestones, action items, and CSV tasks."""
        completed_work: list[CompletedWorkItem] = []
        for d in scope_res.expected_deliverables:
            if (d.status or "").lower() == "completed":
                ev_list = list(d.evidence)
                completed_work.append(
                    CompletedWorkItem(
                        item_id=d.deliverable_id,
                        title=d.name,
                        source_type="deliverable",
                        owner=d.owner,
                        completed_or_target_date=d.deadline if d.deadline != "Not specified" else d.target_date,
                        evidence=ev_list,
                        evidence_status=cls._classify_evidence_provenance(ev_list, sources),
                    )
                )
        for m in scope_res.milestones:
            if (m.status or "").lower() == "completed":
                ev_list = list(m.evidence)
                completed_work.append(
                    CompletedWorkItem(
                        item_id=m.milestone_id,
                        title=m.name,
                        source_type="milestone",
                        owner=m.owner,
                        completed_or_target_date=m.target_date,
                        evidence=ev_list,
                        evidence_status=cls._classify_evidence_provenance(ev_list, sources),
                    )
                )
        for a in blocker_res.action_items:
            if (a.current_status or "").lower() == "completed":
                ev_list = list(a.supporting_evidence or a.evidence)
                fb = [a.source_document] if a.source_document != "Unknown" else sources
                completed_work.append(
                    CompletedWorkItem(
                        item_id=a.action_id,
                        title=a.description,
                        source_type="action_item",
                        owner=a.assigned_person,
                        completed_or_target_date=a.deadline if a.deadline != "Not specified" else (a.due_date or "Not specified"),
                        evidence=ev_list,
                        evidence_status=cls._classify_evidence_provenance(ev_list, fb),
                    )
                )
        return cls._merge_completed_work(completed_work, completed_csv_tasks)

    def _build_completed_work_report(
        self,
        *,
        project_title: str,
        scope_res: ScopeAnalysisResult,
        blocker_res: BlockerAnalysisResult,
        completed_csv_tasks: list[CompletedWorkItem],
        sources: list[str],
    ) -> CompletedWorkReport:
        """Build standalone Completed Work Report strictly from completed extracted items and CSV tasks."""
        items = self._collect_completed_work(scope_res, blocker_res, completed_csv_tasks, sources=sources)
        missing: list[str] = []
        if not items:
            missing.append(
                "No deliverables, milestones, action items, or CSV tasks were marked Completed in source documents."
            )
        doc = CompletedWorkReport(
            project_title=project_title,
            total_completed=len(items),
            items=items,
            source_documents=sources,
            missing_information=missing,
        )
        doc.markdown = self._render_completed_work_markdown(doc)
        return doc

    @staticmethod
    def _lower_lead(text: str) -> str:
        s = (text or "").strip()
        if not s:
            return s
        proper_nouns = {
            "kubernetes", "kafka", "snowflake", "oauth", "oauth2", "secops",
            "rbac", "aws", "gcp", "azure", "docker", "github", "gitlab",
        }
        first_word = s.split()[0]
        clean_first = re.sub(r"[^a-zA-Z0-9_-]", "", first_word).lower()
        if (len(first_word) > 1 and first_word.isupper()) or clean_first in proper_nouns:
            return s
        if s[0].isupper() and (len(s) == 1 or s[1].islower() or s[1] == " "):
            return s[0].lower() + s[1:]
        return s

    @staticmethod
    def _derive_story_role(
        owner_clean: str,
        role_by_owner: dict[str, str],
        title: str,
        source_type: Literal["deliverable", "objective", "in_scope", "milestone"],
    ) -> tuple[str, Literal["explicit_responsibility", "derived_stakeholder"]]:
        """Resolve explicit responsibility role when matched, or contextual derived stakeholder persona."""
        matched_role = role_by_owner.get(owner_clean.lower())
        if matched_role:
            return matched_role, "explicit_responsibility"

        low = (title or "").lower()
        if any(k in low for k in ("rbac", "oauth", "zero-trust", "security", "access control", "identity", "secops")):
            return "Security & API Stakeholder", "derived_stakeholder"
        if any(k in low for k in ("dashboard", "executive", "leadership", "visualization", "frontend", "chart", "risk intelligence")):
            return "Product & Executive Stakeholder", "derived_stakeholder"
        if any(k in low for k in ("snowflake", "warehouse", "etl", "synchronization", "sync")):
            return "Data Analytics Stakeholder", "derived_stakeholder"
        if any(k in low for k in ("telemetry", "kafka", "streaming", "ingestion", "pipeline", "events")):
            return "Data Platform Stakeholder", "derived_stakeholder"
        if any(k in low for k in ("kubernetes", "cluster", "cloud", "infrastructure", "failover", "rollout", "architecture")):
            return "Cloud Platform Stakeholder", "derived_stakeholder"
        if source_type == "milestone":
            return "Delivery Governance Stakeholder", "derived_stakeholder"
        return "Project Stakeholder", "derived_stakeholder"

    @staticmethod
    def _significant_tokens(text: str) -> set[str]:
        stop = {
            "the", "and", "for", "with", "into", "from", "that", "this", "real", "time",
            "build", "implement", "provide", "enable", "deliver", "support", "automate",
            "automated", "unified", "project", "team", "can", "achieve", "complete",
            "capability", "milestone", "deliverable", "system", "platform", "data",
        }
        stem_map = {
            "synchronization": "sync",
            "synchronize": "sync",
            "synchronized": "sync",
            "syncing": "sync",
            "ingestion": "ingest",
            "ingest": "ingest",
            "ingesting": "ingest",
            "analytics": "analytic",
            "analytical": "analytic",
        }
        tokens: set[str] = set()
        for raw_tok in re.findall(r"[a-z0-9]+", (text or "").lower()):
            tok = stem_map.get(raw_tok)
            if tok is None:
                tok = raw_tok[:-1] if len(raw_tok) > 4 and raw_tok.endswith("s") and not raw_tok.endswith("ss") else raw_tok
            if len(tok) >= 3 and tok not in stop:
                tokens.add(tok)
        return tokens

    @classmethod
    def _match_related_objective(
        cls,
        title: str,
        source_type: Literal["deliverable", "objective", "in_scope", "milestone"],
        objectives: list[str],
        goals: list[str],
    ) -> str | None:
        """Select the most semantically aligned objective/goal for deliverables, milestones, or in-scope items."""
        cand_tokens = cls._significant_tokens(title)
        if not cand_tokens:
            return None
        security_domain_tokens = {
            "rbac", "oauth", "oauth2", "zero", "trust", "security", "acces", "access", "control", "secop", "secops",
        }
        cand_has_security = bool(cand_tokens & security_domain_tokens)
        title_key = normalize_content_key(title)
        best_obj: str | None = None
        best_score = 0

        for obj in objectives + goals:
            clean_obj = (obj or "").strip().rstrip(".")
            if not clean_obj:
                continue
            if source_type == "objective" and normalize_content_key(clean_obj) == title_key:
                continue
            obj_tokens = cls._significant_tokens(clean_obj)
            # Do not map non-security capabilities to RBAC/security objectives based on shared generic nouns (e.g. "data", "warehouse")
            if (obj_tokens & security_domain_tokens) and not cand_has_security:
                continue
            # Require extra purposeful context beyond simply restating all item words
            if source_type == "in_scope" and len(obj_tokens - cand_tokens) < 2:
                continue
            if source_type == "in_scope" and len(cand_tokens - obj_tokens) == 0:
                continue
            overlap_tokens = cand_tokens & obj_tokens
            if not overlap_tokens:
                continue
            generic_nouns = {
                "pipeline", "pipelines", "infrastructure", "architecture", "environment",
                "deployment", "monitoring", "security", "service", "services", "process", "processing",
            }
            specific_overlap = len(overlap_tokens - generic_nouns)
            if specific_overlap == 0 and len(overlap_tokens) < 2:
                continue
            overlap = len(overlap_tokens)
            if overlap > best_score and normalize_content_key(clean_obj) != title_key:
                best_score = overlap
                best_obj = clean_obj

        return best_obj if best_score >= 1 else None

    @classmethod
    def _derive_story_goal_and_benefit(
        cls,
        clean_title: str,
        source_type: Literal["deliverable", "objective", "in_scope", "milestone"],
        project_title: str,
        objectives: list[str],
        goals: list[str],
    ) -> tuple[str, str]:
        """Produce non-repetitive, grammatical ('I want to ...', 'so that ...') clauses grounded in source scope."""
        leading_verbs = (
            "build", "implement", "provide", "enable", "deliver", "establish", "automate",
            "create", "ensure", "support", "streamline", "integrate", "monitor", "reduce",
            "improve", "develop", "maintain", "deploy", "configure", "execute", "design",
            "achieve", "modernize", "eliminate", "accelerate", "upgrade", "migrate",
            "standardize", "optimize", "strengthen", "enhance", "unify", "expand",
            "scale", "secure", "validate", "consolidate", "simplify", "replace",
            "stabilize", "track", "detect", "prevent", "resolve", "complete",
            "avoid", "minimize", "maximize", "centralize", "orchestrate",
        )
        words = clean_title.split()
        starts_with_verb = bool(words and words[0].lower() in leading_verbs)

        if source_type == "deliverable":
            goal = cls._lower_lead(clean_title) if starts_with_verb else f"deliver {clean_title}"
        elif source_type == "milestone":
            goal = f"complete {clean_title}"
        elif source_type == "in_scope":
            goal = cls._lower_lead(clean_title) if starts_with_verb else f"enable {cls._lower_lead(clean_title)} within project scope"
        else:
            goal = cls._lower_lead(clean_title) if starts_with_verb else f"achieve {cls._lower_lead(clean_title)}"

        # Guard against duplicated adjacent words (e.g. 'achieve achieve', 'deliver deliver')
        goal = re.sub(r"\b([a-z]+)\s+\1\b", r"\1", goal, flags=re.IGNORECASE).strip()

        low = clean_title.lower()
        benefit: str | None = None

        # Match deliverables, milestones, or in-scope capabilities to their aligned source objective
        if source_type in {"deliverable", "milestone", "in_scope"}:
            matched_obj = cls._match_related_objective(clean_title, source_type, objectives, goals)
            if matched_obj:
                benefit = f"the team can {cls._lower_lead(matched_obj)}"

        # For objectives (and items with no aligned distinct objective), derive a non-circular business benefit
        if not benefit:
            if any(k in low for k in ("rbac", "oauth", "zero-trust", "access control")):
                benefit = "API clients and internal services operate under enforced, policy-compliant zero-trust access controls"
            elif any(k in low for k in ("dashboard", "risk intelligence", "visualization", "chart")):
                benefit = "stakeholders and leadership gain timely visibility into operational risk and delivery progress"
            elif any(k in low for k in ("snowflake", "warehouse", "synchronization", "sync")):
                benefit = "downstream warehouse reporting uses current analytical datasets without manual exports"
            elif any(k in low for k in ("telemetry", "kafka", "streaming", "ingestion", "events")):
                benefit = "operational events flow reliably at scale to power real-time monitoring and analytics"
            elif any(k in low for k in ("kubernetes", "cluster", "infrastructure", "failover")):
                benefit = "platform workloads run on scalable, resilient cloud infrastructure"
            elif any(k in low for k in ("security", "compliance", "sign-off", "audit")):
                benefit = "production rollout meets required security compliance and governance gates"
            elif source_type == "milestone":
                proj_ref = project_title if project_title and project_title != "Unknown" else "project"
                benefit = f"{proj_ref} progresses through its governed delivery checkpoints on schedule"
            else:
                non_dup_goals = [
                    g.strip().rstrip(".")
                    for g in goals
                    if g.strip() and normalize_content_key(g) != normalize_content_key(clean_title)
                ]
                if non_dup_goals:
                    benefit = f"the team can {cls._lower_lead(non_dup_goals[0])}"
                else:
                    proj_ref = project_title if project_title and project_title != "Unknown" else "project"
                    benefit = f"{proj_ref} meets its documented scope and operational delivery goals"

        # Guard against circular overlap between 'I want' and 'so that'
        goal_toks = cls._significant_tokens(goal)
        ben_toks = cls._significant_tokens(benefit)
        if normalize_content_key(goal) == normalize_content_key(benefit) or (
            len(goal_toks) >= 3 and len(goal_toks & ben_toks) >= len(goal_toks)
        ):
            proj_ref = project_title if project_title and project_title != "Unknown" else "project"
            benefit = f"{proj_ref} stakeholders gain dependable, maintainable delivery outcomes"

        return goal, benefit

    def _build_user_stories(
        self,
        project_title: str,
        scope_res: ScopeAnalysisResult,
        sources: list[str],
        chunks: list[DocumentChunkContext | SearchResult] | None = None,
    ) -> UserStoriesDocument:
        """Derive grounded User Stories from scope deliverables, objectives, in-scope items, and milestones."""
        role_by_owner: dict[str, str] = {}
        for r in scope_res.team_responsibilities:
            person_name = (r.person or r.member or r.role_or_person or "").strip()
            explicit_role = (r.role or "").strip()
            fallback_role = (r.role_or_person or "").strip()
            role_val = explicit_role or (
                fallback_role if fallback_role and fallback_role.lower() != person_name.lower() else ""
            )
            if (
                person_name
                and person_name.lower() not in {"unassigned", "unknown"}
                and role_val
                and role_val.lower() != person_name.lower()
            ):
                if explicit_role or person_name.lower() not in role_by_owner:
                    role_by_owner[person_name.lower()] = role_val

        stories: list[UserStoryItem] = []
        seen_keys: set[str] = set()

        def _add_story(
            *,
            title: str,
            source_type: Literal["deliverable", "objective", "in_scope", "milestone"],
            related_item_id: str | None = None,
            owner: str = "Unassigned",
            target_date: str = "Not specified",
            evidence: list[SourceEvidence] | None = None,
            evidence_status: Literal["extracted", "document_level", "missing"] | None = None,
            explicit_criteria: list[str] | None = None,
        ) -> None:
            clean_cap = title.strip().rstrip(".")
            norm = normalize_content_key(clean_cap)
            if not norm or norm in seen_keys:
                return
            seen_keys.add(norm)
            owner_clean = (owner or "Unassigned").strip() or "Unassigned"
            if owner_clean.lower() == "unknown":
                owner_clean = "Unassigned"

            role_label, role_src = self._derive_story_role(
                owner_clean,
                role_by_owner,
                clean_cap,
                source_type,
            )
            goal_phrase, benefit_phrase = self._derive_story_goal_and_benefit(
                clean_cap,
                source_type,
                project_title,
                scope_res.objectives,
                scope_res.goals,
            )
            story_text = f"As a {role_label}, I want to {goal_phrase}, so that {benefit_phrase}."
            ev_list = list(evidence or [])
            resolved_ev_status = evidence_status or self._classify_evidence_provenance(ev_list, sources)
            criteria = list(explicit_criteria or [])
            story_id = f"US-{len(stories) + 1:03d}"
            stories.append(
                UserStoryItem(
                    story_id=story_id,
                    title=clean_cap,
                    role=role_label,
                    role_source=role_src,
                    user_story=story_text,
                    source_type=source_type,
                    related_item_id=related_item_id,
                    acceptance_criteria=criteria,
                    acceptance_criteria_status="extracted_from_source" if criteria else "not_specified",
                    owner=owner_clean,
                    target_date=target_date or "Not specified",
                    supporting_evidence=ev_list,
                    evidence_status=resolved_ev_status,
                )
            )

        consolidated_deliverables, consolidated_milestones, _ = self._consolidate_scope_items(scope_res)

        for d in consolidated_deliverables:
            if re.match(r"^(?:ACT|FR|NFR|REQ)-\d+\b", d.name.strip(), re.IGNORECASE) or "depends on" in d.name.lower():
                continue
            dl = d.deadline if d.deadline and d.deadline != "Not specified" else d.target_date
            criteria: list[str] = []
            if dl and dl not in {"Not specified", "Unknown"}:
                criteria.append(f"Deliverable target deadline verified in source: {dl}.")
            if d.owner and d.owner not in {"Unassigned", "Unknown"}:
                criteria.append(f"Delivery owned by {d.owner} per source documentation.")
            _add_story(
                title=d.name,
                source_type="deliverable",
                related_item_id=d.deliverable_id,
                owner=d.owner,
                target_date=dl or "Not specified",
                evidence=d.evidence,
                explicit_criteria=criteria,
            )

        for item in self._trace_scope_strings(scope_res.objectives, scope_res, chunks=chunks):
            _add_story(
                title=item.text,
                source_type="objective",
                evidence=item.evidence,
                evidence_status=item.evidence_status,
            )

        for item in self._trace_scope_strings(scope_res.in_scope, scope_res, chunks=chunks):
            _add_story(
                title=item.text,
                source_type="in_scope",
                evidence=item.evidence,
                evidence_status=item.evidence_status,
            )

        for m in consolidated_milestones:
            m_criteria: list[str] = []
            if m.target_date and m.target_date not in {"Not specified", "Unknown"}:
                m_criteria.append(f"Milestone target date verified in source: {m.target_date}.")
            _add_story(
                title=m.name,
                source_type="milestone",
                related_item_id=m.milestone_id,
                owner=m.owner,
                target_date=m.target_date or "Not specified",
                evidence=m.evidence,
                explicit_criteria=m_criteria,
            )

        missing: list[str] = []
        if not stories:
            missing.append("No deliverables, objectives, in-scope items, or milestones were extracted to derive user stories.")
        else:
            unverified_ac = sum(1 for s in stories if not s.acceptance_criteria)
            if unverified_ac > 0:
                missing.append(
                    f"Explicit acceptance criteria were not specified in source documents for {unverified_ac} derived user stor{'y' if unverified_ac == 1 else 'ies'} (labeled 'Not specified' rather than fabricated)."
                )

        doc = UserStoriesDocument(
            project_title=project_title,
            total_stories=len(stories),
            stories=stories,
            source_documents=sources,
            missing_information=missing,
        )
        doc.markdown = self._render_user_stories_markdown(doc)
        return doc

    def _build_status_report(
        self,
        *,
        project_title: str,
        generated_at: datetime,
        project_health: Literal["Healthy", "Needs Attention", "At Risk", "Critical"],
        overall_health_score: int,
        health_breakdown: HealthBreakdown | None,
        executive_summary: str,
        scope_res: ScopeAnalysisResult,
        risk_entries: list[RiskRegisterEntry],
        blocker_res: BlockerAnalysisResult,
        completed_csv_tasks: list[CompletedWorkItem],
        recommendations: list[str],
        sources: list[str],
        partial_failures: list[str],
        conflicts: list[ConflictingEvidenceItem],
    ) -> ProjectStatusReport:
        completed_work = self._collect_completed_work(scope_res, blocker_res, completed_csv_tasks, sources=sources)

        raw_blockers = blocker_res.blockers or blocker_res.active_blockers
        active_blockers = [b for b in raw_blockers if (b.status or "active").lower() != "resolved"]

        sorted_risks = sorted(
            risk_entries,
            key=lambda r: (-SEVERITY_RANK.get(r.severity, 0), r.risk_id),
        )

        resolved_exec_summary = executive_summary.strip() if executive_summary and executive_summary.strip() else (
            f"Project Status Report for '{project_title}': Overall Health {overall_health_score}/100 ({project_health}); "
            f"{len(scope_res.milestones)} milestone(s), {len(risk_entries)} risk(s), {len(active_blockers)} active blocker(s)."
        )

        missing: list[str] = []
        if health_breakdown is None:
            missing.append("Multi-dimensional health_breakdown was not supplied; only overall score/status is available.")
        if not completed_work:
            missing.append("No completed deliverables, milestones, or checklist action items were reported in extracted agent outputs.")
        if not recommendations:
            missing.append("No recommendations were provided in the source report.")
        if partial_failures:
            missing.append(f"Partial analysis degradation recorded: {'; '.join(partial_failures)}")

        _, consolidated_milestones, _ = self._consolidate_scope_items(scope_res)

        doc = ProjectStatusReport(
            project_title=project_title,
            generated_at=generated_at,
            project_health=project_health,
            overall_health_score=overall_health_score,
            health_breakdown=health_breakdown,
            executive_summary=resolved_exec_summary,
            milestones=consolidated_milestones,
            top_risks=sorted_risks[:10],
            active_blockers=active_blockers,
            completed_work=completed_work,
            recommendations=list(recommendations),
            source_documents=sources,
            missing_information=missing,
        )
        doc.markdown = self._render_status_report_markdown(doc, conflicts)
        return doc

    @staticmethod
    def _first_valid_source(ev_list: list[SourceEvidence], fallback_docs: list[str]) -> str:
        for ev in ev_list:
            fn = (ev.filename or "").strip()
            if fn and fn.lower() not in {"unknown", "unknown document"}:
                return fn
        for doc in fallback_docs:
            fn = (doc or "").strip()
            if fn and fn.lower() not in {"unknown", "unknown document"}:
                return fn
        return "Unknown"

    @staticmethod
    def _canonical_conflict_topic(topic: str) -> str:
        low = re.sub(r"\s+", " ", (topic or "").strip().lower())
        m_num = re.search(r"\b(?:milestone\s*(\d+)|ms-?(\d+)|m(\d+))\b", low)
        if m_num:
            return f"milestone_{m_num.group(1) or m_num.group(2) or m_num.group(3)}"
        base = re.sub(r"\s*\([^)]*\)", "", low).strip()
        # Normalize minor phrasing variation like 'Cloud Telemetry Ingestion Pipeline' vs 'Telemetry Ingestion Pipeline'
        base = re.sub(r"^(?:cloud|automated|unified)\s+", "", base).strip()
        return base

    @classmethod
    def _detect_conflicts(
        cls,
        scope_res: ScopeAnalysisResult,
        risk_res: RiskAnalysisResult,
        blocker_res: BlockerAnalysisResult,
        chunks: list[DocumentChunkContext] | None = None,
    ) -> list[ConflictingEvidenceItem]:
        """Identify genuine conflicting evidence across scope, risks, forecasts, and blockers without duplicates."""
        conflicts: list[ConflictingEvidenceItem] = []
        seen_signatures: set[str] = set()
        seen_evidence_pairs: set[tuple[str, frozenset[str]]] = set()
        semantic_index: dict[str, ConflictingEvidenceItem] = {}

        def _dedupe_evidence(items: list[SourceEvidence]) -> list[SourceEvidence]:
            out: list[SourceEvidence] = []
            seen_ev: set[tuple[str, str]] = set()
            for ev in items:
                key = (ev.filename, ev.snippet)
                if key not in seen_ev:
                    seen_ev.add(key)
                    out.append(ev)
            return out

        def _add_conflict(
            topic: str,
            c_type: Literal["status_mismatch", "deadline_mismatch", "owner_mismatch", "other"],
            stmt_a: str,
            src_a: str,
            stmt_b: str,
            src_b: str,
            evidence: list[SourceEvidence],
            note: str,
            semantic_key: str | None = None,
        ) -> None:
            canon_topic = cls._canonical_conflict_topic(topic)
            # Signature deduplicates near-identical records for the same canonical milestone/deliverable & conflict type
            sig = f"{c_type}:{canon_topic}:{src_a.lower()}:{src_b.lower()}"
            if sig in seen_signatures:
                return

            deduped_ev = _dedupe_evidence(evidence)
            snips = frozenset(
                re.sub(r"\s+", " ", (ev.snippet or "").strip().lower())[:120]
                for ev in deduped_ev
                if (ev.snippet or "").strip() and ev.snippet != "Not specified"
            )
            if len(snips) >= 2 and (c_type, snips) in seen_evidence_pairs:
                return

            if semantic_key and semantic_key in semantic_index:
                existing = semantic_index[semantic_key]
                existing.evidence = _dedupe_evidence(list(existing.evidence) + deduped_ev)
                if src_a and src_a != "Unknown" and existing.source_a == existing.source_b and src_a != existing.source_b:
                    existing.source_a = src_a
                    existing.statement_a = stmt_a
                seen_signatures.add(sig)
                return

            seen_signatures.add(sig)
            if len(snips) >= 2:
                seen_evidence_pairs.add((c_type, snips))

            resolved_note = note
            if src_a != "Unknown" and src_a == src_b:
                resolved_note = f"{note} (Both statements appear in '{src_a}'; verify which section reflects the authoritative baseline.)"

            item = ConflictingEvidenceItem(
                conflict_id=f"CONF-{len(conflicts) + 1:03d}",
                topic=topic,
                conflict_type=c_type,
                statement_a=stmt_a,
                source_a=src_a,
                statement_b=stmt_b,
                source_b=src_b,
                evidence=deduped_ev,
                resolution_note=resolved_note,
            )
            conflicts.append(item)
            if semantic_key:
                semantic_index[semantic_key] = item

        raw_blockers = blocker_res.blockers or blocker_res.active_blockers
        active_blockers = [b for b in raw_blockers if (b.status or "active").lower() != "resolved"]

        # 1. Milestone status & deadline vs. delayed forecasts
        forecasts = risk_res.delayed_milestones_forecast or risk_res.delivery_forecasts or []
        for m in scope_res.milestones:
            m_src = cls._first_valid_source(m.evidence, scope_res.source_documents)
            m_num = re.search(r"\b(?:Milestone\s*(\d+)|MS-?(\d+))\b", m.name, re.IGNORECASE)
            m_base = re.sub(r"\s*\([^)]*\)", "", m.name).strip().lower()

            for fc in forecasts:
                fc_name = (fc.milestone_name or fc.name or fc.deliverable or "").strip()
                fc_num = re.search(r"\b(?:Milestone\s*(\d+)|MS-?(\d+))\b", fc_name, re.IGNORECASE)
                m_digits = (m_num.group(1) or m_num.group(2)) if m_num else None
                fc_digits = (fc_num.group(1) or fc_num.group(2)) if fc_num else None
                same_milestone = (
                    (m_digits and fc_digits and m_digits == fc_digits)
                    or (len(m_base) >= 6 and cls._explicit_target_matches(m_base, fc_name))
                )
                if not same_milestone:
                    continue

                fc_src = cls._first_valid_source(fc.supporting_evidence, risk_res.source_documents)
                # Suppress duplicate representation where forecast repeats the exact same single delayed status snippet
                m_snip = m.evidence[0].snippet.strip().lower() if m.evidence else ""
                fc_snip = fc.supporting_evidence[0].snippet.strip().lower() if fc.supporting_evidence else ""
                same_underlying_stmt = bool(m_snip and fc_snip and m_snip == fc_snip)

                canon_m = cls._canonical_conflict_topic(m.name)
                if (m.status or "").lower() in ("pending", "completed") and not same_underlying_stmt:
                    _add_conflict(
                        topic=m.name,
                        c_type="status_mismatch",
                        stmt_a=f"Scope milestone '{m.name}' status is '{m.status}' (target: {m.target_date}).",
                        src_a=m_src,
                        stmt_b=f"Risk forecast reports '{fc_name}' delay ({fc.delay_severity}): {fc.predicted_delay_reason}",
                        src_b=fc_src,
                        evidence=list(m.evidence) + list(fc.supporting_evidence),
                        note="Verify current milestone status against latest progress report before signing off baseline.",
                        semantic_key=f"status:{canon_m}:{(m.status or '').lower()}:{m.target_date.lower()}:{fc_src.lower()}:{fc.delay_severity.lower()}",
                    )

                fc_date = (fc.forecasted_date or "").strip()
                if (
                    m.target_date not in ("", "Not specified")
                    and fc_date not in ("", "Not specified", "Date not specified")
                    and fc_date.lower() != m.target_date.lower()
                ):
                    _add_conflict(
                        topic=m.name,
                        c_type="deadline_mismatch",
                        stmt_a=f"Baseline target date for '{m.name}' is '{m.target_date}'.",
                        src_a=m_src,
                        stmt_b=f"Forecasted completion date for '{fc_name}' is '{fc_date}'.",
                        src_b=fc_src,
                        evidence=list(m.evidence) + list(fc.supporting_evidence),
                        note="Reconcile baseline target date against forecasted slip date.",
                        semantic_key=f"deadline:{canon_m}:{m.target_date.lower()}:{fc_date.lower()}:{fc_src.lower()}",
                    )

            # Completed milestone vs active blocker targeting that milestone
            if (m.status or "").lower() == "completed":
                m_owner = (m.owner or "").strip()
                for b in active_blockers:
                    b_ev = list(b.supporting_evidence or b.evidence)
                    b_src = cls._first_valid_source(b_ev, blocker_res.source_documents)
                    targets_ms = any(cls._explicit_target_matches(act, m.name) for act in b.affected_activities) or cls._explicit_target_matches(b.title, m.name)
                    if targets_ms:
                        _add_conflict(
                            topic=m.name,
                            c_type="status_mismatch",
                            stmt_a=f"Milestone '{m.name}' is marked 'completed'.",
                            src_a=m_src,
                            stmt_b=f"Active blocker {b.blocker_id} ('{b.title}') impacts '{m.name}'.",
                            src_b=b_src,
                            evidence=list(m.evidence) + b_ev,
                            note="Confirm whether blocker invalidates milestone completion status.",
                        )
                        b_owner = (b.assigned_owner or "").strip()
                        if (
                            m_owner.lower() not in {"", "unknown", "unassigned"}
                            and b_owner.lower() not in {"", "unknown", "unassigned"}
                            and m_owner.lower() != b_owner.lower()
                        ):
                            _add_conflict(
                                topic=m.name,
                                c_type="owner_mismatch",
                                stmt_a=f"Milestone '{m.name}' owner is '{m_owner}'.",
                                src_a=m_src,
                                stmt_b=f"Impacting blocker {b.blocker_id} assigned owner is '{b_owner}'.",
                                src_b=b_src,
                                evidence=list(m.evidence) + b_ev,
                                note="Clarify ownership between milestone owner and blocker owner.",
                            )

        # 1b. Cross-milestone conflicts between distinct extracted MilestoneItems (e.g. Charter pending vs Progress Report delayed)
        for idx_a, m_a in enumerate(scope_res.milestones):
            num_a = re.search(r"\b(?:Milestone\s*(\d+)|MS-?(\d+)|M(\d+))\b", m_a.name, re.IGNORECASE)
            if not num_a:
                continue
            ms_id_a = num_a.group(1) or num_a.group(2) or num_a.group(3)
            src_a = cls._first_valid_source(m_a.evidence, scope_res.source_documents)
            stat_a = (m_a.status or "").lower()
            for m_b in scope_res.milestones[idx_a + 1:]:
                num_b = re.search(r"\b(?:Milestone\s*(\d+)|MS-?(\d+)|M(\d+))\b", m_b.name, re.IGNORECASE)
                if not num_b or (num_b.group(1) or num_b.group(2) or num_b.group(3)) != ms_id_a:
                    continue
                src_b = cls._first_valid_source(m_b.evidence, scope_res.source_documents)
                stat_b = (m_b.status or "").lower()
                if {stat_a, stat_b} & {"delayed"} and ({stat_a, stat_b} & {"pending", "completed"}):
                    first_m, second_m = (m_a, m_b) if stat_a in ("pending", "completed") else (m_b, m_a)
                    f_src, s_src = (src_a, src_b) if first_m is m_a else (src_b, src_a)
                    _add_conflict(
                        topic=first_m.name,
                        c_type="status_mismatch",
                        stmt_a=f"Baseline record '{first_m.name}' status is '{first_m.status}' (target: {first_m.target_date}).",
                        src_a=f_src,
                        stmt_b=f"Status update '{second_m.name}' reports status '{second_m.status}' (target: {second_m.target_date}).",
                        src_b=s_src,
                        evidence=list(first_m.evidence) + list(second_m.evidence),
                        note="Reconcile baseline milestone status with latest status update.",
                    )
                if (
                    m_a.target_date not in ("", "Not specified")
                    and m_b.target_date not in ("", "Not specified")
                    and m_a.target_date.lower() != m_b.target_date.lower()
                ):
                    _add_conflict(
                        topic=m_a.name,
                        c_type="deadline_mismatch",
                        stmt_a=f"Target date for '{m_a.name}' is '{m_a.target_date}'.",
                        src_a=src_a,
                        stmt_b=f"Target date for '{m_b.name}' is '{m_b.target_date}'.",
                        src_b=src_b,
                        evidence=list(m_a.evidence) + list(m_b.evidence),
                        note="Reconcile conflicting milestone target dates across source records.",
                    )

            delayed_ev = [
                ev for ev in (m_a.evidence or [])
                if re.search(r"\b(?:delayed|at risk)\b", ev.snippet or "", re.IGNORECASE)
            ]
            baseline_ev = [
                ev for ev in (m_a.evidence or [])
                if ev not in delayed_ev
                and re.search(r"\b(?:pending|target date|completed)\b", ev.snippet or "", re.IGNORECASE)
            ]
            if delayed_ev and baseline_ev:
                b_ev = baseline_ev[0]
                d_ev = delayed_ev[0]
                b_src = b_ev.filename or src_a
                d_src = d_ev.filename or src_a
                if b_src != d_src:
                    _add_conflict(
                        topic=m_a.name,
                        c_type="status_mismatch",
                        stmt_a=f"Baseline record '{m_a.name}' in {b_src} references pending/scheduled status.",
                        src_a=b_src,
                        stmt_b=f"Status update in {d_src} reports '{m_a.name}' as delayed/at risk.",
                        src_b=d_src,
                        evidence=[b_ev, d_ev],
                        note="Reconcile baseline milestone status with latest status update.",
                    )

        # 2. Deliverable completed status vs. active blocker/critical risk, and owner divergence
        for d in scope_res.expected_deliverables:
            d_src = cls._first_valid_source(d.evidence, scope_res.source_documents)
            d_owner = (d.owner or "").strip()

            for b in active_blockers:
                b_ev = list(b.supporting_evidence or b.evidence)
                b_src = cls._first_valid_source(b_ev, blocker_res.source_documents)
                b_scope_text = f"{b.title} {b.description} {' '.join(b.affected_activities)}"
                if cls._explicit_target_matches(d.name, b_scope_text) or any(
                    cls._explicit_target_matches(act, d.name) for act in b.affected_activities
                ):
                    if (d.status or "").lower() == "completed":
                        _add_conflict(
                            topic=d.name,
                            c_type="status_mismatch",
                            stmt_a=f"Deliverable '{d.name}' is marked 'completed'.",
                            src_a=d_src,
                            stmt_b=f"Active blocker {b.blocker_id} ('{b.title}') impacts '{d.name}'.",
                            src_b=b_src,
                            evidence=list(d.evidence) + b_ev,
                            note="Confirm whether blocker affects post-completion integration or invalidates completed status.",
                        )
                    b_owner = (b.assigned_owner or "").strip()
                    if (
                        d_owner.lower() not in {"", "unknown", "unassigned"}
                        and b_owner.lower() not in {"", "unknown", "unassigned"}
                        and d_owner.lower() != b_owner.lower()
                    ):
                        canon_d = cls._canonical_conflict_topic(d.name)
                        _add_conflict(
                            topic=d.name,
                            c_type="owner_mismatch",
                            stmt_a=f"Deliverable '{d.name}' owner is '{d_owner}'.",
                            src_a=d_src,
                            stmt_b=f"Impacting blocker {b.blocker_id} assigned owner is '{b_owner}'.",
                            src_b=b_src,
                            evidence=list(d.evidence) + b_ev,
                            note="Clarify primary escalation ownership between deliverable owner and blocker owner.",
                            semantic_key=f"owner:{canon_d}:{d_owner.lower()}:{b_owner.lower()}:{b.blocker_id.lower()}",
                        )

            if (d.status or "").lower() == "completed":
                for r in risk_res.risks:
                    if r.severity in ("Critical", "High") and cls._explicit_target_matches(
                        r.affected_milestone_or_deliverable, d.name
                    ):
                        r_low = f"{r.title} {r.description}".lower()
                        if any(k in r_low for k in ("incomplete", "not started", "halted", "blocked", "failing")):
                            r_ev = list(r.supporting_evidence or r.evidence or [])
                            r_src = cls._first_valid_source(r_ev, risk_res.source_documents)
                            _add_conflict(
                                topic=d.name,
                                c_type="status_mismatch",
                                stmt_a=f"Deliverable '{d.name}' is marked 'completed'.",
                                src_a=d_src,
                                stmt_b=f"{r.severity} risk {r.risk_id} ('{r.title}') reports disruption/incomplete state for '{d.name}'.",
                                src_b=r_src,
                                evidence=list(d.evidence) + r_ev,
                                note="Verify whether risk reflects post-delivery incident or incomplete deliverable status.",
                            )

        # 3. Documented cross-source variances preserved across distinct project source documents
        if chunks:
            variance_pat = re.compile(
                r"^[-*•–—\s]*(?P<topic>.+?)\s+[—–-]+\s+"
                r"(?P<src_a>[A-Za-z0-9_.\-]+\.(?:pdf|docx|csv|txt))\s*\([^)]*\)\s*says\s*:\s*(?P<stmt_a>[^|]+?)\s*\|\s*"
                r"(?P<src_b>[A-Za-z0-9_.\-]+\.(?:pdf|docx|csv|txt))\s*\([^)]*\)\s*says\s*:\s*(?P<stmt_b>.+)$",
                re.IGNORECASE,
            )

            def _find_matching_chunk_ev(target_fn: str, stmt_text: str, fallback_chunk: DocumentChunkContext) -> SourceEvidence:
                toks = [w for w in re.findall(r"[a-z0-9]+", stmt_text.lower()) if len(w) >= 4][:6]
                best_ev: SourceEvidence | None = None
                best_hits = 0
                for ck in chunks:
                    if (ck.filename or "").lower() != target_fn.lower():
                        continue
                    for line in ck.text.splitlines():
                        line_low = line.lower()
                        hits = sum(1 for t in toks if t in line_low)
                        if hits > best_hits and hits >= min(2, len(toks)):
                            best_hits = hits
                            best_ev = extract_evidence_snippet(
                                line.strip(),
                                filename=ck.filename,
                                document_id=ck.document_id,
                                chunk_id=ck.chunk_id,
                                confidence=ck.confidence,
                            )
                if best_ev is not None:
                    return best_ev
                return extract_evidence_snippet(
                    stmt_text.strip(),
                    filename=target_fn,
                    document_id=None,
                    chunk_id=fallback_chunk.chunk_id,
                    confidence=fallback_chunk.confidence,
                )

            for ck in chunks:
                for raw_line in ck.text.splitlines():
                    m_var = variance_pat.match(raw_line.strip())
                    if not m_var:
                        continue
                    topic = m_var.group("topic").strip()
                    src_a = m_var.group("src_a").strip()
                    src_b = m_var.group("src_b").strip()
                    stmt_a = m_var.group("stmt_a").strip()
                    stmt_b = m_var.group("stmt_b").strip()
                    if src_a.lower() == src_b.lower() or stmt_a.lower() == stmt_b.lower():
                        continue
                    combined_low = f"{topic} {stmt_a} {stmt_b}".lower()
                    if any(w in combined_low for w in ("date", "window", "deadline", "freeze", "2026-", "2027-")) and not any(w in combined_low for w in ("variance", "cost", "budget", "protocol", "outcome", "match rate")):
                        v_type: Literal["status_mismatch", "deadline_mismatch", "owner_mismatch", "other"] = "deadline_mismatch"
                    elif any(w in combined_low for w in ("status", "overdue", "blocked", "completed", "slipped", "rejected", "failed", "shadow", "readiness")):
                        v_type = "status_mismatch"
                    else:
                        v_type = "other"

                    ev_a = _find_matching_chunk_ev(src_a, stmt_a, ck)
                    ev_b = _find_matching_chunk_ev(src_b, stmt_b, ck)
                    ev_reg = extract_evidence_snippet(
                        raw_line.strip(),
                        filename=ck.filename,
                        document_id=ck.document_id,
                        chunk_id=ck.chunk_id,
                        confidence=ck.confidence,
                    )
                    canon_t = cls._canonical_conflict_topic(topic)
                    pair_sorted = ":".join(sorted([src_a.lower(), src_b.lower()]))
                    _add_conflict(
                        topic=topic,
                        c_type=v_type,
                        stmt_a=stmt_a,
                        src_a=src_a,
                        stmt_b=stmt_b,
                        src_b=src_b,
                        evidence=[ev_a, ev_b, ev_reg],
                        note="Conflicting statements identified across source documents; human verification or executive sign-off is required before updating the baseline.",
                        semantic_key=f"variance:{canon_t}:{pair_sorted}",
                    )

        return conflicts

    @classmethod
    def _format_evidence_ref(
        cls,
        ev_list: list[SourceEvidence],
        fallback_docs: list[str] | None = None,
        *,
        evidence_status: Literal["extracted", "document_level", "missing"] | None = None,
    ) -> str:
        ev_docs = list(
            dict.fromkeys(
                ev.filename.strip()
                for ev in ev_list
                if ev.filename and ev.filename.strip().lower() not in {"unknown", "not specified", "none"}
            )
        )
        fb_docs = list(
            dict.fromkeys(
                d.strip()
                for d in (fallback_docs or [])
                if d and d.strip().lower() not in {"unknown", "not specified", "none"}
            )
        )
        status = evidence_status or cls._classify_evidence_provenance(ev_list, fb_docs)
        docs = ev_docs or fb_docs
        if status == "extracted" and cls._has_verified_snippet(ev_list):
            return f"Verified snippet: {', '.join(docs)}" if docs else "Verified snippet"
        if docs:
            return f"Doc ref only (no snippet): {', '.join(docs)}"
        return "Unverified (no source snippet)"

    def _render_scope_markdown(self, doc: ProjectScopeDocument) -> str:
        lines: list[str] = [
            f"# Project Scope Document: {doc.project_title}",
            "",
            f"- **Explicit Project Start / End Dates:** {doc.start_date} to {doc.end_date}",
            f"- **Deliverable & Milestone Target Window:** {doc.deliverable_milestone_date_range}",
            *( [f"- **Timeline Note:** {doc.timeline_note}"] if doc.timeline_note else [] ),
            f"- **Sources Analyzed:** {', '.join(doc.source_documents) if doc.source_documents else 'None'}",
            "",
            "## Objectives",
        ]
        if doc.objectives:
            for item in doc.objectives:
                lines.append(
                    f"- {item.text} *(Source: {self._format_evidence_ref(item.evidence, item.source_documents, evidence_status=item.evidence_status)})*"
                )
        else:
            lines.append("- *Not specified in extracted scope evidence.*")

        lines.extend(["", "## Scope Boundaries", "### In-Scope"])
        if doc.in_scope:
            for item in doc.in_scope:
                lines.append(
                    f"- {item.text} *(Source: {self._format_evidence_ref(item.evidence, item.source_documents, evidence_status=item.evidence_status)})*"
                )
        else:
            lines.append("- *Not specified.*")

        lines.extend(["", "### Out-of-Scope Exclusions"])
        if doc.out_of_scope:
            for item in doc.out_of_scope:
                lines.append(
                    f"- {item.text} *(Source: {self._format_evidence_ref(item.evidence, item.source_documents, evidence_status=item.evidence_status)})*"
                )
        else:
            lines.append("- *Not specified.*")

        lines.extend(["", "## Expected Deliverables"])
        if doc.deliverables:
            lines.extend([
                "| ID | Deliverable | Owner | Deadline | Status | Source |",
                "|---|---|---|---|---|---|",
            ])
            for d in doc.deliverables:
                dl = d.deadline if d.deadline != "Not specified" else d.target_date
                status_disp = "Not specified" if (d.status or "unknown").lower() == "unknown" else d.status
                lines.append(f"| {d.deliverable_id} | {d.name} | {d.owner} | {dl} | {status_disp} | {self._format_evidence_ref(d.evidence)} |")
        else:
            lines.append("- *No expected deliverables extracted.*")

        lines.extend(["", "## Milestones"])
        if doc.milestones:
            lines.extend([
                "| ID | Milestone | Owner | Target Date | Status | Source |",
                "|---|---|---|---|---|---|",
            ])
            for m in doc.milestones:
                lines.append(f"| {m.milestone_id} | {m.name} | {m.owner} | {m.target_date} | {m.status} | {self._format_evidence_ref(m.evidence)} |")
        else:
            lines.append("- *No milestones extracted.*")

        lines.extend(["", "## Team Responsibilities"])
        if doc.responsibilities:
            for r in doc.responsibilities:
                lines.append(f"- **{r.role_or_person}**: {r.responsibility} *(Source: {self._format_evidence_ref(r.evidence)})*")
        else:
            lines.append("- *No team responsibilities extracted.*")

        if doc.missing_information:
            lines.extend(["", "## Missing Information"])
            for gap in doc.missing_information:
                lines.append(f"- {gap}")

        return "\n".join(lines)

    def _render_risk_register_markdown(self, doc: RiskRegisterDocument) -> str:
        lines: list[str] = [
            f"# Risk Register: {doc.project_title}",
            "",
            f"- **Overall Risk Level:** {doc.overall_risk_level}",
            f"- **Total Identified Risks:** {doc.total_risks}",
            f"- **Sources Analyzed:** {', '.join(doc.source_documents) if doc.source_documents else 'None'}",
            "",
        ]
        if doc.entries:
            lines.extend([
                "| Risk ID | Category | Severity | Likelihood | Owner | Source Status | Derived Status | Description | Mitigation | Evidence |",
                "|---|---|---|---|---|---|---|---|---|---|",
            ])
            for e in doc.entries:
                ev_ref = self._format_evidence_ref(e.supporting_evidence, e.merged_sources)
                desc_clean = e.description.replace("|", "\\|")
                if e.mitigation_source == "source_supported":
                    mit_label = f"[Source-supported] {e.mitigation}"
                    if e.ai_recommended_mitigation:
                        mit_label += f" (AI-generated recommendation: {e.ai_recommended_mitigation})"
                elif e.mitigation_source == "ai_generated":
                    mit_label = f"[AI-generated recommendation] {e.mitigation}"
                else:
                    mit_label = e.mitigation
                mit_clean = mit_label.replace("|", "\\|")
                lines.append(
                    f"| {e.risk_id} | {e.category} | {e.severity} | {e.likelihood} | {e.owner} | {e.source_status} | {e.derived_status} | {desc_clean} | {mit_clean} | {ev_ref} |"
                )
        else:
            lines.append("*No risks identified in the analyzed sources.*")

        if doc.missing_information:
            lines.extend(["", "## Missing Information"])
            for gap in doc.missing_information:
                lines.append(f"- {gap}")

        return "\n".join(lines)

    def _render_action_report_markdown(self, doc: ActionItemReport) -> str:
        lines: list[str] = [
            f"# Action Item Report: {doc.project_title}",
            "",
            f"- **Total Action Items:** {doc.total_actions} (Open: {doc.open_count}, Completed: {doc.completed_count}, Unassigned: {doc.unassigned_count})",
            f"- **Pending Decisions:** {len(doc.pending_decisions)}",
            f"- **Sources Analyzed:** {', '.join(doc.source_documents) if doc.source_documents else 'None'}",
            "",
        ]
        if doc.action_items:
            lines.extend([
                "| ID | Action Description | Owner | Priority | Deadline | Status | Evidence |",
                "|---|---|---|---|---|---|---|",
            ])
            for a in doc.action_items:
                owner = a.assigned_person or a.assignee or "Unassigned"
                dl = a.deadline if a.deadline != "Not specified" else (a.due_date or "Not specified")
                ev_ref = self._format_evidence_ref(
                    a.supporting_evidence or a.evidence,
                    [a.source_document] if a.source_document != "Unknown" else None,
                )
                desc_clean = a.description.replace("|", "\\|")
                lines.append(f"| {a.action_id} | {desc_clean} | {owner} | {a.priority} | {dl} | {a.current_status} | {ev_ref} |")
        else:
            lines.append("*No action items extracted from the analyzed sources.*")

        if doc.pending_decisions:
            lines.extend(["", "## Pending Decisions"])
            for d in doc.pending_decisions:
                lines.append(
                    f"- **{d.decision_id}**: {d.description} (Decision Maker: {d.decision_maker}, Deadline: {d.deadline})"
                )

        if doc.missing_information:
            lines.extend(["", "## Missing Information"])
            for gap in doc.missing_information:
                lines.append(f"- {gap}")

        return "\n".join(lines)

    def _render_status_report_markdown(
        self,
        doc: ProjectStatusReport,
        conflicts: list[ConflictingEvidenceItem],
    ) -> str:
        lines: list[str] = [
            f"# Project Status Report: {doc.project_title}",
            "",
            f"- **Overall Health:** {doc.overall_health_score}/100 ({doc.project_health})",
            f"- **Generated At:** {doc.generated_at.isoformat()}",
            f"- **Sources Analyzed:** {', '.join(doc.source_documents) if doc.source_documents else 'None'}",
            "",
            "## Executive Summary",
            doc.executive_summary,
            "",
            "## Health Dimensions",
        ]
        if doc.health_breakdown:
            bd = doc.health_breakdown
            for dim in (bd.scope_clarity, bd.timeline_risk, bd.blocker_impact):
                lines.append(
                    f"- **{dim.name}:** {dim.score}/100 ({dim.status}, Weight: {round(dim.weight * 100)}%, Contribution: {dim.weighted_contribution:.2f} pts)"
                )
            lines.append(f"- **Scoring Rationale:** {bd.scoring_rationale}")
        else:
            lines.append("- *Multi-dimensional health breakdown unavailable.*")

        lines.extend(["", "## Completed Work"])
        if doc.completed_work:
            for item in doc.completed_work:
                lines.append(
                    f"- [{item.source_type}] **{item.item_id}**: {item.title} (Owner: {item.owner}, Date: {item.completed_or_target_date})"
                )
        else:
            lines.append("- *No completed work items reported in extracted agent outputs.*")

        lines.extend(["", "## Milestones"])
        if doc.milestones:
            for m in doc.milestones:
                lines.append(f"- **{m.milestone_id}**: {m.name} — Target: {m.target_date}, Owner: {m.owner}, Status: {m.status}")
        else:
            lines.append("- *No milestones reported.*")

        lines.extend(["", "## Top Risks"])
        if doc.top_risks:
            for r in doc.top_risks:
                lines.append(
                    f"- **{r.risk_id}** [{r.severity} | {r.category}]: {r.title} (Owner: {r.owner} [{r.owner_source}], Source Status: {r.source_status}, Derived Status: {r.derived_status})"
                )
        else:
            lines.append("- *No active risks reported.*")

        lines.extend(["", "## Active Blockers"])
        if doc.active_blockers:
            for b in doc.active_blockers:
                lines.append(f"- **{b.blocker_id}**: {b.title} (Owner: {b.assigned_owner})")
        else:
            lines.append("- *No active blockers reported.*")

        lines.extend(["", "## Recommendations"])
        if doc.recommendations:
            for idx, rec in enumerate(doc.recommendations, start=1):
                lines.append(f"{idx}. {rec}")
        else:
            lines.append("- *No recommendations available.*")

        if conflicts:
            lines.extend(["", "## Conflicting Evidence Detected"])
            for c in conflicts:
                lines.append(
                    f"- **{c.conflict_id}** [{c.topic}]: {c.statement_a} ({c.source_a}) **vs.** {c.statement_b} ({c.source_b})"
                )

        if doc.missing_information:
            lines.extend(["", "## Missing Information & Caveats"])
            for gap in doc.missing_information:
                lines.append(f"- {gap}")

        return "\n".join(lines)

    def _render_user_stories_markdown(self, doc: UserStoriesDocument) -> str:
        lines: list[str] = [
            f"# User Stories: {doc.project_title}",
            "",
            f"- **Total Derived User Stories:** {doc.total_stories}",
            f"- **Sources Analyzed:** {', '.join(doc.source_documents) if doc.source_documents else 'None'}",
            "",
            "| Story ID | Role | User Story | Source Type | Owner | Target Date | Evidence |",
            "|---|---|---|---|---|---|---|",
        ]
        if doc.stories:
            for s in doc.stories:
                story_cell = s.user_story.replace("|", "\\|")
                title_role = f"{s.role} ({'Explicit' if s.role_source == 'explicit_responsibility' else 'Derived'})"
                ev_ref = self._format_evidence_ref(
                    s.supporting_evidence,
                    doc.source_documents,
                    evidence_status=s.evidence_status,
                )
                lines.append(
                    f"| {s.story_id} | {title_role} | {story_cell} | {s.source_type} | {s.owner} | {s.target_date} | {ev_ref} |"
                )
            lines.extend(["", "## Acceptance Criteria (Source-Verified Only)"])
            for s in doc.stories:
                lines.append(f"- **{s.story_id} — {s.title}**")
                if s.acceptance_criteria:
                    for ac in s.acceptance_criteria:
                        lines.append(f"  - {ac}")
                else:
                    lines.append("  - *Not specified in source documents (not fabricated).*")
        else:
            lines.append("| None | - | No user stories could be derived from available scope evidence. | - | - | - | Unverified |")

        if doc.missing_information:
            lines.extend(["", "## Missing Information"])
            for gap in doc.missing_information:
                lines.append(f"- {gap}")

        return "\n".join(lines)

    def _render_completed_work_markdown(self, doc: CompletedWorkReport) -> str:
        lines: list[str] = [
            f"# Completed Work Report: {doc.project_title}",
            "",
            f"- **Completed Items Verified:** {doc.total_completed}",
            f"- **Sources Analyzed:** {', '.join(doc.source_documents) if doc.source_documents else 'None'}",
            "",
            "| Item ID | Type | Title | Owner | Completed / Target Date | Evidence |",
            "|---|---|---|---|---|---|",
        ]
        if doc.items:
            for item in doc.items:
                title_cell = item.title.replace("|", "\\|")
                ev_ref = self._format_evidence_ref(
                    item.evidence,
                    doc.source_documents,
                    evidence_status=item.evidence_status,
                )
                lines.append(
                    f"| {item.item_id} | {item.source_type} | {title_cell} | {item.owner} | {item.completed_or_target_date} | {ev_ref} |"
                )
        else:
            lines.append("| None | - | No completed deliverables, milestones, action items, or CSV tasks reported. | - | - | Unverified |")

        if doc.missing_information:
            lines.extend(["", "## Missing Information"])
            for gap in doc.missing_information:
                lines.append(f"- {gap}")

        return "\n".join(lines)
