"""Conversational Project Intelligence Assistant grounded in RAG + Multi-Agent Analysis."""

from datetime import datetime, timezone
import re
from typing import Literal

from app.agents.agent_utils import DocumentChunkContext
from app.agents.risk_agent import _parse_date_upper_bound
from app.agents.scope_agent import ScopeAgent
from app.models.agent_models import (
    MultiAgentAnalysisRequest,
    ProjectIntelligenceReport,
    SourceEvidence,
)
from app.models.chat_models import (
    ChatCitation,
    ChatMessage,
    ProjectChatRequest,
    ProjectChatResponse,
)
from app.models.rag import SearchResult
from app.services.project_registry import get_project_display_name, normalize_project_id
from app.services.rag_pipeline import RAGPipelineService

IntentType = Literal[
    "status",
    "risks",
    "blockers",
    "milestones",
    "deliverables",
    "action_items",
    "progress_submission",
    "general",
]

STOPWORDS = {
    "what", "which", "when", "where", "who", "whom", "whose", "why", "how",
    "is", "are", "was", "were", "be", "been", "being", "the", "a", "an",
    "and", "or", "but", "if", "of", "in", "on", "at", "to", "for", "with",
    "by", "from", "about", "as", "into", "through", "do", "does", "did",
    "can", "could", "should", "would", "will", "this", "that", "these",
    "those", "it", "its", "they", "them", "their", "there", "please",
    "tell", "explain", "show", "list", "give", "find", "me", "us", "any",
    "all", "current", "project", "documents", "document", "uploaded",
}

FOLLOWUP_MARKERS = (
    "what about",
    "how about",
    "tell me more",
    "more details",
    "more info",
    "who owns",
    "their owners",
    "its owner",
    "whose",
    "when is that",
    "what deadline",
    "deadlines",
    "for them",
    "about that",
    "about those",
    "about it",
    "which ones",
    "why is it",
    "mitigate it",
)

GENERIC_PROJECT_WORDS = {
    "project", "system", "platform", "application", "management",
    "service", "enterprise", "portal", "solution", "advisor",
}

SEVERITY_RANK: dict[str, int] = {
    "critical": 4,
    "high": 3,
    "medium": 2,
    "low": 1,
}

RISK_META_STOP = {
    "risk", "risks", "biggest", "largest", "major", "top", "critical",
    "high", "highest", "right", "now", "affecting", "impacting",
    "current", "currently", "main", "severe", "worst", "biggests",
}

BLOCKER_META_STOP = {
    "blocker", "blockers", "blocked", "blocking", "delay", "delayed",
    "delaying", "delivery", "impediment", "impediments", "issue", "issues",
    "right", "now", "current", "currently", "what", "which",
}


class ConversationalAssistantService:
    """Answers project questions strictly from indexed RAG chunks and verified agent outputs."""

    def __init__(self, rag_service: RAGPipelineService | None, orchestrator) -> None:
        self.rag_service = rag_service
        self.orchestrator = orchestrator

    @staticmethod
    def _canonical_project_key(title: str) -> str:
        """Normalize explicit project title variants (e.g. parenthetical acronyms) into one identity key."""
        cleaned = re.sub(r"\s*\([A-Z0-9-]{2,12}\)\s*$", "", (title or "").strip())
        cleaned = re.sub(r"[^a-z0-9]+", " ", cleaned.lower()).strip()
        return cleaned

    @classmethod
    def _match_project_in_text(cls, title: str, text: str) -> bool:
        """Check if a user query explicitly targets a specific detected project title or acronym."""
        if not title or title == "Unknown" or not text:
            return False
        low = text.lower()
        canon = cls._canonical_project_key(title)
        if canon and canon in low:
            return True
        m_acr = re.search(r"\(([A-Z0-9-]{2,12})\)", title)
        if m_acr and re.search(rf"\b{re.escape(m_acr.group(1).lower())}\b", low):
            return True
        words = [w for w in canon.split() if len(w) >= 4 and w not in GENERIC_PROJECT_WORDS]
        if words:
            hits = sum(1 for w in words if re.search(rf"\b{re.escape(w)}\b", low))
            if hits >= min(2, len(words)):
                return True
        return False

    @classmethod
    def _detect_project_clusters(
        cls,
        chunks: list[DocumentChunkContext],
    ) -> tuple[dict[str, dict], list[dict]]:
        """Group document chunks by explicit declared project identity without mixing unrelated projects."""
        docs: dict[str, dict] = {}
        for c in chunks:
            doc_key = c.document_id or c.filename
            entry = docs.setdefault(
                doc_key,
                {
                    "doc_key": doc_key,
                    "document_id": c.document_id,
                    "filename": c.filename,
                    "texts": [],
                    "first_chunk": c,
                },
            )
            entry["texts"].append(c.text)

        clusters: dict[str, dict] = {}
        untitled_docs: list[dict] = []

        for entry in docs.values():
            full_text = "\n\n".join(entry["texts"])
            entry["tokens"] = set(re.findall(r"[a-z0-9]{4,}", full_text.lower())) - GENERIC_PROJECT_WORDS
            raw_title = ScopeAgent.extract_explicit_project_title(full_text)
            key = cls._canonical_project_key(raw_title) if raw_title != "Unknown" else ""
            if key:
                cluster = clusters.setdefault(
                    key,
                    {
                        "key": key,
                        "display_title": raw_title,
                        "doc_keys": set(),
                        "doc_ids": set(),
                        "filenames": [],
                        "tokens": set(),
                        "first_chunk": entry["first_chunk"],
                    },
                )
                if len(raw_title) > len(cluster["display_title"]):
                    cluster["display_title"] = raw_title
                cluster["doc_keys"].add(entry["doc_key"])
                if entry["document_id"]:
                    cluster["doc_ids"].add(entry["document_id"])
                if entry["filename"] not in cluster["filenames"]:
                    cluster["filenames"].append(entry["filename"])
                cluster["tokens"].update(entry["tokens"])
            else:
                untitled_docs.append(entry)

        return clusters, untitled_docs

    @staticmethod
    def _history_conflicts_with_corpus(
        history: list[ChatMessage],
        combined_corpus_lower: str,
        clusters: dict[str, dict],
    ) -> bool:
        """Detect whether conversation history refers to a different project not present in current chunks."""
        if not history:
            return False
        active_titles = [c["display_title"] for c in clusters.values()]
        for msg in history[-6:]:
            # Explicit parenthetical acronyms like (ECAP) in history absent from current corpus
            for m_acr in re.finditer(r"\(([A-Z0-9-]{2,12})\)", msg.content):
                tok = m_acr.group(1)
                if tok in {"RAG", "UTC", "API", "PDF", "CSV", "DOCX", "TXT", "RBAC", "SQL", "LLM"}:
                    continue
                if not re.search(rf"\b{re.escape(tok.lower())}\b", combined_corpus_lower):
                    return True
            # Explicit capitalized project phrases (e.g., "Smart Campus Management System" or "Enterprise Cloud Analytics Platform")
            for m_phrase in re.finditer(
                r"\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,4}\s+(?:Platform|System|Portal|Advisor|Engine|Application))\b",
                msg.content,
            ):
                phrase = m_phrase.group(1).strip()
                key = ConversationalAssistantService._canonical_project_key(phrase)
                if not key:
                    continue
                if any(key == ck or key in ck or ck in key for ck in clusters):
                    continue
                words = [w for w in key.split() if len(w) >= 4 and w not in GENERIC_PROJECT_WORDS]
                if len(words) >= 2 and sum(1 for w in words if w in combined_corpus_lower) == 0:
                    if not active_titles or all(key not in t.lower() for t in active_titles):
                        return True
        return False

    @staticmethod
    def _extract_keywords(text: str) -> set[str]:
        tokens = re.findall(r"[a-z0-9]{3,}", (text or "").lower())
        return {tok for tok in tokens if tok not in STOPWORDS}

    @staticmethod
    def _prioritize_by_keywords(items: list, keywords: set[str], text_fn) -> list:
        """Sort extracted items so items matching question keywords appear first while preserving original order."""
        if not keywords:
            return list(items)
        return sorted(
            items,
            key=lambda item: (
                -sum(1 for kw in keywords if kw in text_fn(item).lower()),
            ),
        )

    @staticmethod
    def _is_progress_submission_question(text: str) -> bool:
        """Detect workflow-guidance questions asking how/where to submit, upload, or report progress."""
        low = re.sub(r"\s+", " ", (text or "").strip().lower())
        if not low:
            return False

        # Never hijack summary requests like "Update me on the project progress"
        if re.search(r"\b(update me|give me (?:an )?update)\b", low):
            return False

        has_user_intent_or_howto = bool(
            re.search(
                r"\b(how (?:can|do|should|could|would|to)|where (?:can|do|should|could|to)|"
                r"what should (?:i|we) do|what is the process|steps? (?:to|for)|process for|way to|"
                r"(?:i|we) (?:want|need|would like) to|(?:can|should) (?:i|we))\b",
                low,
            )
        )
        if not has_user_intent_or_howto:
            return False

        return bool(
            re.search(
                r"\b(?:submit(?:ting)?|upload(?:ing)?|re-?upload(?:ing)?|update|updating|"
                r"report(?:ing)?|log(?:ging)?|record(?:ing)?|share|sharing|post(?:ing)?|refresh(?:ing)?)\b"
                r"[^?.!]{0,60}"
                r"\b(?:my progress|our progress|project progress|updated progress|progress(?: update| report)?|"
                r"status update|status report|completed tasks?|completed work|task progress|work progress|"
                r"progress on my tasks?)\b"
                r"|\bmark(?:ing)?\s+(?:a\s+|my\s+|the\s+)?tasks?\s+(?:as\s+)?(?:complete|completed|done)\b",
                low,
            )
        )

    @staticmethod
    def _classify_intent(text: str) -> IntentType:
        low = (text or "").lower()
        if ConversationalAssistantService._is_progress_submission_question(low):
            return "progress_submission"
        if any(k in low for k in ("conflict", "contradict", "variance", "discrepanc", "inconsistenc", "conflicting statement")):
            return "general"
        if any(k in low for k in ("blocker", "blocked", "impediment", "halting", "pending decision", "unresolved")):
            return "blockers"
        if any(k in low for k in ("action item", "next step", "unassigned", "task", "todo", "follow-up", "follow up")) or re.search(r"\bactions?\b", low):
            return "action_items"
        if any(k in low for k in ("risk", "bottleneck", "budget", "overrun", "slip", "delay", "forecast", "resource constraint")):
            return "risks"
        if any(k in low for k in ("milestone", "deadline", "target date", "due date", "timeline", "completion date")):
            return "milestones"
        if any(k in low for k in ("deliverable", "scope", "objective", "goal", "out of scope", "in scope")):
            return "deliverables"
        if any(k in low for k in ("status", "health", "summary", "overview", "how is", "score", "progress")):
            return "status"
        return "general"

    def _resolve_followup(
        self,
        question: str,
        history: list[ChatMessage],
    ) -> tuple[str, IntentType, bool]:
        direct_intent = self._classify_intent(question)
        low = question.lower().strip()
        q_tokens = self._extract_keywords(question)
        looks_like_followup = bool(history) and (
            any(marker in low for marker in FOLLOWUP_MARKERS)
            or (len(low.split()) <= 6 and direct_intent == "general")
            or bool(re.search(r"\b(it|its|them|they|their|that|those|these)\b", low))
        )

        if not looks_like_followup:
            return question, direct_intent, False

        prev_user_turns = [m.content for m in history if m.role == "user"]
        last_user = prev_user_turns[-1] if prev_user_turns else ""
        prior_intent = self._classify_intent(last_user)
        effective_intent = direct_intent if direct_intent != "general" else prior_intent

        if last_user and not (q_tokens and q_tokens == self._extract_keywords(last_user)):
            resolved_query = f"{question} (context: {last_user})"
        else:
            resolved_query = question
        return resolved_query, effective_intent, True

    @staticmethod
    def _is_portfolio_question(text: str) -> bool:
        """Detect explicit portfolio-wide summary or cross-project comparison queries."""
        low = (text or "").lower()
        return bool(
            re.search(
                r"\b(portfolio|across\s+(?:all\s+)?projects|all\s+(?:six|6|indexed)\s+projects|"
                r"compare\s+(?:all\s+)?projects|project\s+comparison|highest\s+risk\s+project|"
                r"which\s+project\s+(?:is|has)\s+(?:most|highest|lowest|worst|best|at\s+risk|critical|healthy))\b",
                low,
            )
        )

    def _portfolio_response(self, *, resolved_query: str) -> ProjectChatResponse:
        """Answer explicit portfolio-wide comparison questions strictly from persisted project metrics."""
        if not self.orchestrator or not hasattr(self.orchestrator, "get_portfolio_summary"):
            return ProjectChatResponse(
                answer="Portfolio summary is unavailable because the orchestrator is not initialized.",
                intent="status",
                has_sufficient_evidence=False,
                confidence="insufficient_evidence",
                resolved_query=resolved_query,
                citations=[],
                sources_analyzed=[],
            )

        summary = self.orchestrator.get_portfolio_summary()
        analyzed = [p for p in summary.projects if p.analyzed]
        unanalyzed = [p for p in summary.projects if not p.analyzed]

        if summary.total_documents == 0 and not analyzed:
            return ProjectChatResponse(
                answer=(
                    "No documents or analyzed projects exist in the portfolio yet. "
                    "Please index project documents and run multi-agent analysis first."
                ),
                intent="status",
                has_sufficient_evidence=False,
                confidence="insufficient_evidence",
                resolved_query=resolved_query,
                citations=[],
                sources_analyzed=[],
            )

        lines = [
            f"**Enterprise Portfolio Summary** — **{summary.analyzed_projects_count}/{summary.total_projects} projects analyzed** "
            f"({summary.total_documents} documents, {summary.total_chunks} indexed chunks)",
        ]
        if summary.average_health_score is not None:
            lines.append(
                f"- **Portfolio Average Health Score:** **{summary.average_health_score}/100** "
                f"(Healthy: {summary.health_distribution.get('Healthy', 0)}, "
                f"Needs Attention: {summary.health_distribution.get('Needs Attention', 0)}, "
                f"At Risk: {summary.health_distribution.get('At Risk', 0)}, "
                f"Critical: {summary.health_distribution.get('Critical', 0)}, "
                f"Not Analyzed: {summary.health_distribution.get('Not Analyzed', 0)})"
            )
        lines.append(
            f"- **Portfolio Risk & Delivery Totals (Analyzed Projects):** "
            f"{summary.total_risks} risk(s), {summary.total_active_blockers} active blocker(s), "
            f"{summary.total_milestones} milestone(s) ({summary.total_overdue_milestones} overdue)."
        )
        lines.append("\n**Project Breakdown:**")
        for p in summary.projects:
            if p.analyzed:
                lines.append(
                    f"- **{p.project_name}** (`{p.project_id}`): Health **{p.overall_health_score}/100 ({p.project_health})** · "
                    f"Risks: {p.risk_count} · Blockers: {p.active_blocker_count} · "
                    f"Milestones: {p.milestone_count} ({p.overdue_milestone_count} overdue) · Docs: {p.document_count}"
                )
            else:
                lines.append(
                    f"- **{p.project_name}** (`{p.project_id}`): **Not Analyzed** "
                    f"({p.document_count} doc(s), {p.chunk_count} chunk(s) — run Multi-Agent Analysis to compute metrics)"
                )

        if unanalyzed:
            lines.append(
                "\n*Note: Unanalyzed projects do not have fabricated health scores; run Multi-Agent Analysis per project or via Portfolio Analysis to populate their metrics.*"
            )

        sources: list[str] = []
        citations: list[ChatCitation] = []
        for p in summary.projects:
            for src in p.sources_analyzed[:1]:
                if src not in sources:
                    sources.append(src)
                citations.append(
                    ChatCitation(
                        document_id=None,
                        filename=src,
                        chunk_id=None,
                        snippet=(
                            f"{p.project_name} ({p.project_id}): Health {p.overall_health_score}/100 ({p.project_health}), "
                            f"{p.risk_count} risks, {p.active_blocker_count} blockers."
                            if p.analyzed
                            else f"{p.project_name} ({p.project_id}): Not Analyzed."
                        ),
                        similarity=None,
                    )
                )

        return ProjectChatResponse(
            answer="\n".join(lines),
            intent="status",
            has_sufficient_evidence=True,
            confidence="high",
            resolved_query=resolved_query,
            citations=citations[:8],
            sources_analyzed=sources,
            follow_up_suggestions=[
                f"What are the biggest risks in {p.project_name}?" for p in analyzed[:3]
            ],
            project_id=None,
            project_title="Enterprise Project Portfolio",
            detected_projects=[p.project_name for p in summary.projects if p.document_count > 0 or p.analyzed],
        )

    def answer_question(self, request: ProjectChatRequest) -> ProjectChatResponse:
        resolved_query, intent, is_followup = self._resolve_followup(
            request.question, request.conversation_history
        )
        if intent == "progress_submission":
            return self._progress_submission_response(resolved_query=resolved_query)

        requested_project_id = normalize_project_id(request.project_id)
        if request.scope_mode == "portfolio" or (
            not requested_project_id
            and not request.document_id
            and not request.document_ids
            and not (request.text and request.text.strip())
            and self._is_portfolio_question(request.question)
        ):
            return self._portfolio_response(resolved_query=resolved_query)

        # Keep raw question terms separate from history context for strict grounding verification
        raw_keywords = self._extract_keywords(request.question)
        resolved_keywords = self._extract_keywords(resolved_query)

        doc_ids_filter = (
            list(request.document_ids)
            if request.document_ids
            else ([request.document_id] if request.document_id else [])
        )

        search_hits: list[SearchResult] = []
        analysis_chunks: list[DocumentChunkContext] = []
        sources_analyzed: list[str] = []

        if request.text and request.text.strip():
            fn = (request.filename or "").strip() or "Submitted Text"
            analysis_chunks = [
                DocumentChunkContext(
                    document_id=None,
                    filename=fn,
                    chunk_id="inline-0",
                    text=request.text.strip(),
                )
            ]
            sources_analyzed = [fn]
        else:
            if not self.rag_service or self.rag_service.vector_store.count() == 0:
                return ProjectChatResponse(
                    answer=(
                        "The uploaded project knowledge base is currently empty, so there is insufficient "
                        "evidence to answer your question. Please upload and index project documents first."
                    ),
                    intent=intent,
                    has_sufficient_evidence=False,
                    confidence="insufficient_evidence",
                    resolved_query=resolved_query,
                    citations=[],
                    sources_analyzed=[],
                    follow_up_suggestions=[
                        "Upload and index project documents (PDF, DOCX, CSV, TXT)",
                        "What is the overall project status?",
                    ],
                    project_id=requested_project_id,
                )

            if requested_project_id:
                project_docs = self.rag_service.list_documents(project_id=requested_project_id)
                project_doc_ids = [
                    str(d["document_id"]) for d in project_docs if d.get("document_id")
                ]
                if not project_doc_ids:
                    proj_label = get_project_display_name(requested_project_id) or requested_project_id
                    return ProjectChatResponse(
                        answer=(
                            f"No indexed documents were found for project **{proj_label}** (`{requested_project_id}`), "
                            "so there is insufficient evidence to answer this question."
                        ),
                        intent=intent,
                        has_sufficient_evidence=False,
                        confidence="insufficient_evidence",
                        resolved_query=resolved_query,
                        citations=[],
                        sources_analyzed=[],
                        project_id=requested_project_id,
                        project_title=proj_label,
                    )
                if doc_ids_filter:
                    proj_id_set = set(project_doc_ids)
                    doc_ids_filter = [d for d in doc_ids_filter if d in proj_id_set]
                    if not doc_ids_filter:
                        proj_label = get_project_display_name(requested_project_id) or requested_project_id
                        return ProjectChatResponse(
                            answer=(
                                f"None of the selected documents belong to project **{proj_label}** (`{requested_project_id}`)."
                            ),
                            intent=intent,
                            has_sufficient_evidence=False,
                            confidence="insufficient_evidence",
                            resolved_query=resolved_query,
                            citations=[],
                            sources_analyzed=[],
                            project_id=requested_project_id,
                            project_title=proj_label,
                        )
                else:
                    doc_ids_filter = project_doc_ids
            elif not doc_ids_filter:
                doc_ids_filter = [
                    str(document["document_id"])
                    for document in self.rag_service.list_documents()
                    if document.get("document_id")
                ]

            search_top_k = max(
                request.top_k,
                len(doc_ids_filter) * 4 if doc_ids_filter else 16,
                16,
            )
            search_hits = self.rag_service.search(
                resolved_query,
                top_k=search_top_k,
                document_id=request.document_id if (not request.document_ids and not requested_project_id) else None,
                document_ids=doc_ids_filter or None,
                project_id=requested_project_id,
            )
            stored_chunks = self.rag_service.get_chunks(
                document_id=request.document_id if (not request.document_ids and not requested_project_id) else None,
                document_ids=doc_ids_filter or None,
                project_id=requested_project_id,
            )
            source_pool = stored_chunks if stored_chunks else search_hits
            for chunk in source_pool:
                fn = chunk.filename or "Unknown"
                if fn not in sources_analyzed:
                    sources_analyzed.append(fn)
                analysis_chunks.append(
                    DocumentChunkContext(
                        document_id=chunk.document_id,
                        filename=fn,
                        chunk_id=chunk.chunk_id,
                        text=chunk.text,
                    )
                )

            if not analysis_chunks:
                return ProjectChatResponse(
                    answer=(
                        "No indexed chunks matched the selected document scope, so there is insufficient "
                        "evidence to answer your question."
                    ),
                    intent=intent,
                    has_sufficient_evidence=False,
                    confidence="insufficient_evidence",
                    resolved_query=resolved_query,
                    citations=[],
                    sources_analyzed=[],
                    follow_up_suggestions=["Select 'All Indexed Documents' or index relevant files."],
                )

        combined_corpus = "\n".join(c.text for c in analysis_chunks)
        combined_corpus_lower = combined_corpus.lower()
        clusters, untitled_docs = self._detect_project_clusters(analysis_chunks)

        # Isolate or disambiguate when multiple distinct named projects exist in the active scope
        if len(clusters) > 1 and not requested_project_id:
            matching_keys = [
                k for k, c in clusters.items()
                if self._match_project_in_text(c["display_title"], request.question)
            ]
            # Fallback: resolve unambiguous single-domain keyword (e.g. "Banking", "Retail", "Healthcare") when unique to one cluster
            if not matching_keys:
                q_words = set(re.findall(r"[a-z0-9]{5,}", request.question.lower())) - GENERIC_PROJECT_WORDS - STOPWORDS
                if q_words:
                    unique_hits: list[str] = []
                    for k, c in clusters.items():
                        title_words = set(re.findall(r"[a-z0-9]{5,}", self._canonical_project_key(c["display_title"]))) - GENERIC_PROJECT_WORDS
                        if title_words & q_words:
                            unique_hits.append(k)
                    if len(unique_hits) == 1:
                        matching_keys = unique_hits
            # Preserve an unambiguous single active project from recent conversation history on follow-ups
            if not matching_keys and request.conversation_history and not request.question.lower().startswith("what is the overall"):
                recent_hist_text = "\n".join(m.content for m in request.conversation_history[-4:])
                hist_matches = [
                    k for k, c in clusters.items()
                    if self._match_project_in_text(c["display_title"], recent_hist_text)
                ]
                if len(hist_matches) == 1:
                    matching_keys = hist_matches
            if len(matching_keys) == 1:
                target_key = matching_keys[0]
                target_cluster = clusters[target_key]
                allowed_doc_keys = set(target_cluster["doc_keys"])
                other_tokens: set[str] = set()
                for ck, cl in clusters.items():
                    if ck != target_key:
                        other_tokens.update(cl["tokens"])

                for udoc in untitled_docs:
                    target_overlap = len(udoc["tokens"] & target_cluster["tokens"])
                    other_overlap = len(udoc["tokens"] & other_tokens)
                    if target_overlap >= 2 and target_overlap > other_overlap:
                        allowed_doc_keys.add(udoc["doc_key"])

                analysis_chunks = [
                    c for c in analysis_chunks
                    if (c.document_id or c.filename) in allowed_doc_keys
                ]
                sources_analyzed = list(dict.fromkeys(c.filename for c in analysis_chunks))
                doc_ids_filter = list(
                    dict.fromkeys(c.document_id for c in analysis_chunks if c.document_id)
                )
                search_hits = [
                    h for h in search_hits
                    if (h.document_id or h.filename) in allowed_doc_keys
                ]
                combined_corpus = "\n".join(c.text for c in analysis_chunks)
                combined_corpus_lower = combined_corpus.lower()
                clusters = {target_key: target_cluster}
            else:
                detected_titles = [c["display_title"] for c in clusters.values()]
                project_bullets = [
                    f"- **{c['display_title']}** ({', '.join(c['filenames'])})"
                    for c in clusters.values()
                ]
                title_citations = [
                    ChatCitation(
                        document_id=c["first_chunk"].document_id,
                        filename=c["first_chunk"].filename,
                        chunk_id=c["first_chunk"].chunk_id,
                        snippet=c["first_chunk"].text[:260].strip(),
                        similarity=None,
                    )
                    for c in clusters.values()
                ]
                return ProjectChatResponse(
                    answer=(
                        "Multiple distinct projects were detected in the selected document scope, "
                        "so their metrics and findings cannot be combined into a single report:\n\n"
                        + "\n".join(project_bullets)
                        + "\n\nSelect only one project's documents in **Knowledge Scope**, or name the "
                        "project explicitly in your question."
                    ),
                    intent=intent,
                    has_sufficient_evidence=False,
                    confidence="insufficient_evidence",
                    resolved_query=request.question,
                    citations=title_citations,
                    sources_analyzed=sources_analyzed,
                    follow_up_suggestions=[
                        f"What is the overall status of {t}?" for t in detected_titles[:3]
                    ],
                    project_title=None,
                    detected_projects=detected_titles,
                )

        # Prevent previous project conversation context from leaking into a switched project scope
        if is_followup and self._history_conflicts_with_corpus(
            request.conversation_history, combined_corpus_lower, clusters
        ):
            resolved_query = request.question
            intent = self._classify_intent(request.question)
            is_followup = False
            resolved_keywords = raw_keywords

        corpus_tokens = set(re.findall(r"[a-z0-9]{3,}", combined_corpus_lower))
        max_sim = max((hit.similarity for hit in search_hits), default=None)

        # Check lexical support for non-meta domain terms in the user's question
        is_conflict_query = any(
            k in request.question.lower()
            for k in ("conflict", "contradict", "variance", "discrepanc", "inconsistenc", "conflicting statement")
        )
        check_tokens = raw_keywords if intent == "general" else resolved_keywords
        matched_tokens = {tok for tok in check_tokens if tok in corpus_tokens}

        if intent == "general" and not is_conflict_query:
            generic_noise = {
                "target", "goal", "metric", "figure", "rate", "level", "number",
                "count", "value", "quarterly", "annual", "monthly", "total",
            }
            specific_matched = matched_tokens - generic_noise
            # For open-ended questions, require genuine domain overlap rather than a single coincidental word
            required_hits = 2 if len(check_tokens - generic_noise) >= 3 else 1
            if search_hits:
                strong_sim = (max_sim or 0.0) >= 0.45 and len(specific_matched) >= 1
                lexical_ok = len(specific_matched) >= required_hits and (max_sim or 0.0) >= 0.15
                if not (strong_sim or lexical_ok):
                    return self._insufficient_response(
                        intent=intent,
                        resolved_query=resolved_query,
                        sources_analyzed=sources_analyzed,
                        search_hits=search_hits,
                        doc_ids_filter=doc_ids_filter,
                    )
            elif len(specific_matched) < required_hits:
                return self._insufficient_response(
                    intent=intent,
                    resolved_query=resolved_query,
                    sources_analyzed=sources_analyzed,
                    search_hits=[],
                    doc_ids_filter=doc_ids_filter,
                )

        # Resolve latest valid agent intelligence report or compute live scoped multi-agent analysis
        report, intel_source_note = self._resolve_project_intelligence(
            request=request,
            doc_ids_filter=doc_ids_filter,
            sources_analyzed=sources_analyzed,
            clusters=clusters,
        )

        answer, answer_citations, grounded = self._build_answer(
            intent=intent,
            question=request.question,
            is_followup=is_followup,
            report=report,
            search_hits=search_hits,
            analysis_chunks=analysis_chunks,
            matched_tokens=matched_tokens,
            raw_keywords=raw_keywords,
            sources_analyzed=sources_analyzed,
            intel_source_note=intel_source_note,
        )

        # Multi-intent fallback when question mentions multiple domains (e.g. "blockers and risks")
        # and the primary category has zero extracted entities in the active project scope.
        if not grounded and not request.text:
            secondary_candidates: list[IntentType] = []
            q_low_fb = request.question.lower()
            if intent != "risks" and any(k in q_low_fb for k in ("risk", "delay", "schedule", "budget")):
                secondary_candidates.append("risks")
            if intent != "blockers" and any(k in q_low_fb for k in ("blocker", "blocked", "issue", "decision")):
                secondary_candidates.append("blockers")
            if intent != "milestones" and any(k in q_low_fb for k in ("milestone", "deadline", "timeline")):
                secondary_candidates.append("milestones")
            if intent != "deliverables" and any(k in q_low_fb for k in ("deliverable", "scope", "objective")):
                secondary_candidates.append("deliverables")
            if intent != "action_items" and any(k in q_low_fb for k in ("action item", "task", "next step")):
                secondary_candidates.append("action_items")
            for alt_intent in secondary_candidates:
                alt_answer, alt_citations, alt_grounded = self._build_answer(
                    intent=alt_intent,
                    question=request.question,
                    is_followup=is_followup,
                    report=report,
                    search_hits=search_hits,
                    analysis_chunks=analysis_chunks,
                    matched_tokens=matched_tokens,
                    raw_keywords=raw_keywords,
                    sources_analyzed=sources_analyzed,
                )
                if alt_grounded:
                    answer = (
                        f"No {intent.replace('_', ' ')} were documented in the selected sources. "
                        f"Regarding {alt_intent.replace('_', ' ')}:\n\n{alt_answer}"
                    )
                    answer_citations = alt_citations
                    grounded = True
                    intent = alt_intent
                    break

        if not grounded:
            return self._insufficient_response(
                intent=intent,
                resolved_query=resolved_query,
                sources_analyzed=sources_analyzed,
                search_hits=search_hits,
                doc_ids_filter=doc_ids_filter,
            )

        citations = self._merge_citations(
            search_hits,
            answer_citations,
            analysis_chunks,
            sources_analyzed=sources_analyzed,
            raw_keywords=raw_keywords,
            restrict_hits_to_entity_files=(intent == "action_items"),
        )
        detected_projects = (
            [c["display_title"] for c in clusters.values()]
            if clusters
            else ([report.project_title] if report.project_title and report.project_title != "Unknown" else [])
        )
        confidence: Literal["high", "medium", "insufficient_evidence"] = (
            "high"
            if (max_sim is None or max_sim >= 0.35 or len(citations) >= 1)
            else "medium"
        )
        max_cits = 12 if intent == "action_items" else 6
        return ProjectChatResponse(
            answer=answer,
            intent=intent,
            has_sufficient_evidence=True,
            confidence=confidence,
            resolved_query=resolved_query,
            citations=citations[:max_cits],
            sources_analyzed=sources_analyzed,
            follow_up_suggestions=self._followups_for(intent),
            project_id=requested_project_id or report.project_id,
            project_title=detected_projects[0] if len(detected_projects) == 1 else report.project_title,
            detected_projects=detected_projects,
        )

    def _progress_submission_response(self, *, resolved_query: str) -> ProjectChatResponse:
        """Explain how to submit or update progress using the existing Document Ingestion workflow."""
        answer = (
            "This platform updates project progress through the **Document Ingestion** workflow "
            "rather than a separate progress-submission form or interactive task editor.\n\n"
            "**How to submit your updated progress:**\n"
            "1. Open **Document Ingestion** from the sidebar and select or drag-and-drop an updated "
            "progress report in a supported format (**PDF**, **DOCX**, **CSV**, or **TXT**).\n"
            "2. Ensure your report explicitly documents: **completed work**, **ongoing work**, "
            "**pending tasks**, **milestones**, **owners**, **deadlines**, and **blockers**.\n"
            "3. Click **Direct Index into RAG** and wait for document chunking and ChromaDB indexing "
            "to complete (*Extract Document Metadata* only previews text/metadata without indexing).\n"
            "4. Once indexing finishes, go to **Overview Dashboard** and click **Run Complete AI Analysis** "
            "(or open **Project Health Intelligence** and click **Run Complete Multi-Agent Analysis**) "
            "to refresh project intelligence, health scores, and insights.\n\n"
            "**Important distinction:** **Document Ingestion** indexes new or updated document chunks "
            "into the ChromaDB knowledge base—it does **not** directly edit or modify original task records "
            "in place inside previously uploaded files."
        )
        return ProjectChatResponse(
            answer=answer,
            intent="progress_submission",
            has_sufficient_evidence=True,
            confidence="high",
            resolved_query=resolved_query,
            citations=[],
            sources_analyzed=[],
            follow_up_suggestions=self._followups_for("progress_submission"),
            project_title=None,
            detected_projects=[],
        )

    def _resolve_project_intelligence(
        self,
        *,
        request: ProjectChatRequest,
        doc_ids_filter: list[str],
        sources_analyzed: list[str],
        clusters: dict[str, dict],
    ) -> tuple[ProjectIntelligenceReport, str]:
        """Use verified up-to-date saved intelligence or run live scoped multi-agent synthesis with honest provenance."""
        canonical_analysis_query = (
            "project scope objectives deliverables milestones timeline risks blockers pending decisions action items owners status"
        )
        req_pid = normalize_project_id(request.project_id)
        saved_report: ProjectIntelligenceReport | None = None
        if not request.text and self.orchestrator and hasattr(self.orchestrator, "get_latest_report"):
            try:
                saved_report = self.orchestrator.get_latest_report(project_id=req_pid)
            except TypeError:
                saved_report = self.orchestrator.get_latest_report()

        if saved_report is not None and not request.text:
            saved_sources = {s.strip() for s in (saved_report.sources_analyzed or []) if isinstance(s, str) and s.strip()}
            active_sources = {s.strip() for s in sources_analyzed if isinstance(s, str) and s.strip()}
            rag_last_updated = None
            if self.rag_service:
                try:
                    if req_pid:
                        p_docs = self.rag_service.list_documents(project_id=req_pid)
                        p_ts = [str(d["uploaded_at"]) for d in p_docs if d.get("uploaded_at")]
                        rag_last_updated = max(p_ts) if p_ts else None
                    else:
                        rag_last_updated = self.rag_service.status().get("last_updated_at")
                except Exception:
                    rag_last_updated = None

            saved_ts_iso = saved_report.generated_at.isoformat() if saved_report.generated_at else ""
            is_stale_by_time = bool(rag_last_updated and saved_ts_iso and str(rag_last_updated) > saved_ts_iso)
            same_scope = bool(active_sources and saved_sources == active_sources)
            cluster_titles = [c["display_title"] for c in clusters.values()] if clusters else []
            title_matches = (
                bool(req_pid)
                or not cluster_titles
                or len(cluster_titles) == 1 and (
                    self._canonical_project_key(cluster_titles[0])
                    == self._canonical_project_key(saved_report.project_title)
                )
            )

            if same_scope and title_matches and not is_stale_by_time:
                ts_label = saved_report.generated_at.strftime("%Y-%m-%d %H:%M UTC") if saved_report.generated_at else "latest"
                return (
                    saved_report,
                    f"Persisted Project Intelligence Report ({ts_label}) + Indexed RAG Documents",
                )

            report = self.orchestrator.analyze_project(
                MultiAgentAnalysisRequest(
                    query=canonical_analysis_query,
                    document_ids=doc_ids_filter,
                    project_id=req_pid,
                    text=request.text,
                    top_k=max(request.top_k, 30),
                    filename=request.filename,
                )
            )
            reason = (
                "knowledge base changed after the saved dashboard report"
                if is_stale_by_time
                else f"active document scope ({len(active_sources)} doc(s)) differs from saved dashboard report ({len(saved_sources)} doc(s))"
            )
            return (
                report,
                f"Live Multi-Agent Analysis + Indexed RAG Documents (saved report skipped because {reason})",
            )

        report = self.orchestrator.analyze_project(
            MultiAgentAnalysisRequest(
                query=canonical_analysis_query,
                document_ids=doc_ids_filter,
                project_id=req_pid,
                text=request.text,
                top_k=max(request.top_k, 30),
                filename=request.filename,
            )
        )
        return (
            report,
            "Live Multi-Agent Analysis + Indexed RAG Documents",
        )

    def _insufficient_response(
        self,
        *,
        intent: IntentType,
        resolved_query: str,
        sources_analyzed: list[str],
        search_hits: list[SearchResult],
        doc_ids_filter: list[str] | None = None,
    ) -> ProjectChatResponse:
        src_note = (
            f" ({', '.join(sources_analyzed)})"
            if sources_analyzed
            else ""
        )
        extra_scope_hint = ""
        if self.rag_service and doc_ids_filter:
            all_docs = self.rag_service.list_documents()
            other_files = [
                str(d.get("filename"))
                for d in all_docs
                if d.get("document_id") not in set(doc_ids_filter) and d.get("filename")
            ]
            if other_files:
                extra_scope_hint = (
                    f" Note: Your current Knowledge Scope excludes {len(other_files)} other indexed "
                    f"document(s) ({', '.join(other_files[:5])}); switch Knowledge Scope to "
                    f"'All Indexed Documents' if the answer resides in those files."
                )
        return ProjectChatResponse(
            answer=(
                f"The selected project documents{src_note} do not contain sufficient evidence to answer "
                f"this question accurately. Please ask about documented scope, deliverables, milestones, "
                f"risks, blockers, or action items.{extra_scope_hint}"
            ),
            intent=intent,
            has_sufficient_evidence=False,
            confidence="insufficient_evidence",
            resolved_query=resolved_query,
            citations=[],
            sources_analyzed=sources_analyzed,
            follow_up_suggestions=[
                "What is the overall project status and health score?",
                "What are the biggest risks right now?",
                "What blockers are delaying delivery?",
            ],
        )

    @staticmethod
    def _rag_excerpts_lines(
        search_hits: list[SearchResult],
        *,
        keywords: set[str],
        exclude_files: set[str] | None = None,
        limit: int = 3,
    ) -> tuple[list[str], list[SourceEvidence]]:
        """Select concise non-redundant RAG document excerpts supporting the query."""
        scored_hits: list[tuple[int, float, SearchResult]] = []
        seen_snips: set[str] = set()
        for hit in search_hits:
            fn = hit.filename or "Unknown"
            if exclude_files and fn in exclude_files:
                continue
            low = (hit.text or "").lower()
            kw_hits = sum(1 for kw in keywords if kw in low) if keywords else 0
            snip_key = f"{fn}:{low[:80]}"
            if snip_key in seen_snips:
                continue
            seen_snips.add(snip_key)
            scored_hits.append((kw_hits, float(hit.similarity), hit))

        scored_hits.sort(key=lambda item: (-item[0], -item[1]))
        lines: list[str] = []
        ev_list: list[SourceEvidence] = []
        for _, sim, hit in scored_hits[:limit]:
            fn = hit.filename or "Unknown"
            excerpt_line = next(
                (ln.strip() for ln in (hit.text or "").splitlines() if len(ln.strip()) >= 16),
                (hit.text or "").strip()[:180],
            )
            lines.append(f"- `{fn}`: {excerpt_line[:220]}")
            ev_list.append(
                SourceEvidence(
                    document_id=hit.document_id,
                    filename=fn,
                    chunk_id=hit.chunk_id,
                    snippet=(hit.text or "").strip()[:280],
                    confidence=max(0.0, min(1.0, sim)),
                )
            )
        return lines, ev_list

    def _build_answer(
        self,
        *,
        intent: IntentType,
        question: str,
        is_followup: bool,
        report: ProjectIntelligenceReport,
        search_hits: list[SearchResult],
        analysis_chunks: list[DocumentChunkContext],
        matched_tokens: set[str],
        raw_keywords: set[str],
        sources_analyzed: list[str],
        intel_source_note: str = "Live Multi-Agent Analysis + Indexed RAG Documents",
    ) -> tuple[str, list[SourceEvidence], bool]:
        scope = report.scope_and_deliverables or report.scope_analysis
        risk = report.risk_and_forecasting or report.risk_analysis
        blocker = report.blockers_and_actions or report.blocker_analysis
        ev_pool: list[SourceEvidence] = []
        q_low = question.lower()

        if intent == "status":
            bd = report.health_breakdown
            lines = [
                f"**{report.project_title}** — Overall Health: **{report.overall_health_score}/100 ({report.project_health})**",
                f"*Intelligence Source: {intel_source_note}*",
            ]
            if bd:
                lines.append(
                    f"- **Project Health Breakdown:** Scope Clarity **{bd.scope_clarity.score}/100** "
                    f"(Weight 20%, contrib {bd.scope_clarity.weighted_contribution}), "
                    f"Timeline Risk **{bd.timeline_risk.score}/100** (Weight 40%, contrib {bd.timeline_risk.weighted_contribution}), "
                    f"Blocker Impact **{bd.blocker_impact.score}/100** (Weight 40%, contrib {bd.blocker_impact.weighted_contribution})."
                )
                drivers = [
                    d for d in (
                        bd.scope_clarity.explanation,
                        bd.timeline_risk.explanation,
                        bd.blocker_impact.explanation,
                    )
                    if d
                ]
                if drivers:
                    lines.append(f"- **Score Drivers:** {' '.join(drivers[:2])}")
            if report.executive_summary:
                lines.append(f"- **Multi-Agent Summary:** {report.executive_summary}")
            if report.key_recommendations:
                lines.append(f"- **Top Priority Action:** {report.key_recommendations[0]}")

            # When asking status about a specific named topic/update, include matching RAG evidence lines too
            status_meta = {"status", "health", "score", "overall", "summary", "overview", "progress"}
            specific_terms = {
                t for t in raw_keywords - status_meta
                if not report.project_title or t not in report.project_title.lower()
            }
            if specific_terms:
                topic_matches: list[tuple[int, str, str, SourceEvidence]] = []
                seen_snip: set[str] = set()
                for src_obj in (search_hits or []):
                    fn = src_obj.filename or "Unknown"
                    for line in (src_obj.text or "").splitlines():
                        clean_l = line.strip()
                        if len(clean_l) < 12:
                            continue
                        low_l = clean_l.lower()
                        score = sum(1 for tok in specific_terms if tok in low_l)
                        if score >= min(2, len(specific_terms)) and clean_l.lower() not in seen_snip:
                            seen_snip.add(clean_l.lower())
                            topic_matches.append((
                                score,
                                clean_l,
                                fn,
                                SourceEvidence(
                                    document_id=src_obj.document_id,
                                    filename=fn,
                                    chunk_id=src_obj.chunk_id,
                                    snippet=clean_l[:260],
                                    confidence=max(0.0, min(1.0, float(src_obj.similarity))),
                                ),
                            ))
                topic_matches.sort(key=lambda item: -item[0])
                if topic_matches:
                    lines.append("**Matching Topic Details (Indexed Documents):**")
                    for _, clean_l, fn, ev_obj in topic_matches[:3]:
                        lines.append(f"- {clean_l} *(Source: {fn})*")
                        ev_pool.append(ev_obj)

            # Collect balanced evidence across Risk, Blocker, Milestone, and Scope sources before appending RAG excerpts
            for r in (risk.risks if risk else [])[:2]:
                ev_pool.extend(r.supporting_evidence or r.evidence)
            for b in (blocker.blockers if blocker else [])[:2]:
                ev_pool.extend(b.supporting_evidence or b.evidence)
            for m in (scope.milestones if scope else [])[:2]:
                ev_pool.extend(m.evidence)
            for d in (scope.expected_deliverables if scope else [])[:1]:
                ev_pool.extend(d.evidence)
            for ev_s in (scope.evidence_snippets if scope else [])[:1]:
                ev_pool.append(ev_s)

            rag_lines, rag_evs = self._rag_excerpts_lines(
                search_hits,
                keywords=raw_keywords or {"status", "milestone", "risk", "blocker"},
                limit=2,
            )
            if rag_lines:
                lines.append("\n**Direct Document Excerpts (RAG):**")
                lines.extend(rag_lines)
                ev_pool.extend(rag_evs)

            return "\n".join(lines), ev_pool, True

        if intent == "risks":
            risks = risk.risks if risk else []
            if not risks:
                return "", [], False
            topic_terms = raw_keywords - RISK_META_STOP
            prioritized_risks = sorted(
                risks,
                key=lambda r: (
                    -sum(
                        1
                        for kw in topic_terms
                        if kw in f"{r.title} {r.description} {r.category} {r.affected_milestone_or_deliverable} {r.potential_impact}".lower()
                    ),
                    -SEVERITY_RANK.get((r.severity or "").lower(), 0),
                    -(
                        float(r.risk_score)
                        if r.risk_score is not None
                        else float((r.probability or 0) * (r.impact or 0))
                    ),
                    -(len(r.related_blocker_ids or []) + (1 if r.related_blocker_id else 0)),
                ),
            )
            lines = [
                f"**Risk Detection Agent Findings** — Identified **{len(risks)}** risk finding(s) "
                f"(Overall Risk Level: **{risk.overall_risk_level}**, Source: *{intel_source_note}*):"
            ]
            for r in prioritized_risks[:7]:
                srcs = ", ".join(r.merged_sources) or ", ".join(
                    dict.fromkeys(e.filename for e in (r.supporting_evidence or []) if e.filename)
                ) or "Source document"
                ev_pool.extend(r.supporting_evidence or r.evidence)
                pi_note = (
                    f" [P:{int(r.probability)}×I:{int(r.impact)}={int(r.risk_score or (r.probability * r.impact))}]"
                    if r.probability is not None and r.impact is not None
                    else ""
                )
                impact_note = (
                    f" Impact: {r.potential_impact}"
                    if r.potential_impact and not r.potential_impact.lower().startswith(r.title.lower()[:20])
                    else ""
                )
                lines.append(
                    f"- **{r.risk_id}** [{r.severity} | {r.category}]{pi_note}: {r.title} — {r.description}{impact_note} *(Source: {srcs})*"
                )
            forecasts = (risk.delayed_milestones_forecast or risk.delivery_forecasts) if risk else []
            if forecasts:
                lines.append(f"- **Delivery Forecasts ({len(forecasts)}):** {forecasts[0].milestone_name} — {forecasts[0].predicted_delay_reason}")
                ev_pool.extend(forecasts[0].supporting_evidence[:1])
            if any(w in q_low for w in ("mitigat", "recommend", "fix")):
                lines.append("**Recommended Mitigations:**")
                for r in prioritized_risks[:4]:
                    lines.append(f"- **{r.risk_id}**: {r.suggested_mitigation}")

            rag_lines, rag_evs = self._rag_excerpts_lines(
                search_hits,
                keywords=topic_terms or {"risk", "delay", "overrun", "bottleneck", "shortage", "latency"},
                limit=2,
            )
            if rag_lines:
                lines.append("\n**Direct Document Excerpts (RAG):**")
                lines.extend(rag_lines)
                ev_pool.extend(rag_evs)
            return "\n".join(lines), ev_pool, True

        if intent == "blockers":
            active = (blocker.blockers or blocker.active_blockers) if blocker else []
            pending_decs = blocker.pending_decisions if blocker else []
            issues = blocker.unresolved_issues if blocker else []
            delayed_acts = blocker.delayed_activities if blocker else []
            explicit_delay_only = any(k in q_low for k in ("delayed activit", "delayed task"))
            if not (active or pending_decs or issues or (delayed_acts and explicit_delay_only)):
                return "", [], False
            blocker_terms = raw_keywords - BLOCKER_META_STOP
            prioritized_blockers = sorted(
                active,
                key=lambda b: (
                    -sum(
                        1
                        for kw in blocker_terms
                        if kw in f"{b.title} {b.description} {b.assigned_owner} {' '.join(b.affected_activities or [])}".lower()
                    ),
                    -SEVERITY_RANK.get((b.severity or "High").lower(), 2),
                ),
            )
            owner_followup = (
                is_followup
                and any(k in q_low for k in ("who owns", "owner", "owners", "assigned", "unassigned"))
                and not any(k in q_low for k in ("decision", "issue", "unresolved"))
            )
            lines = [
                f"**Blocker & Action Item Agent Findings** — Found **{len(active)} active blocker(s)**, "
                f"**{len(pending_decs)} pending decision(s)**, **{len(delayed_acts)} delayed activit{'y' if len(delayed_acts) == 1 else 'ies'}**, "
                f"and **{len(issues)} unresolved issue(s)** (*{intel_source_note}*):"
            ]
            for b in prioritized_blockers:
                ev_list = b.supporting_evidence or b.evidence
                ev_pool.extend(ev_list)
                src = ", ".join(dict.fromkeys(e.filename for e in ev_list if e.filename)) or "Source document"
                owner_label = b.assigned_owner if b.assigned_owner and b.assigned_owner != "Unknown" else "Unassigned"
                affected_str = ", ".join(b.affected_activities) if b.affected_activities else ""
                desc_text = b.description.strip() if b.description and b.description.strip() != b.title.strip() else ""
                impact_parts = [p for p in [
                    f"Impact/Detail: {desc_text}" if desc_text else "",
                    f"Affected delivery/work: {affected_str}" if affected_str else "",
                ] if p]
                impact_suffix = f" ({'; '.join(impact_parts)})" if impact_parts else ""
                lines.append(
                    f"- **{b.blocker_id}** [{b.severity or 'High'}]: {b.title} — Owner: **{owner_label}**{impact_suffix} *(Source: {src})*"
                )
            if delayed_acts and not owner_followup:
                for act in delayed_acts[:3]:
                    ev_pool.extend(act.evidence)
                    src = ", ".join(dict.fromkeys(e.filename for e in act.evidence if e.filename)) or "Source document"
                    lines.append(
                        f"- Delayed **{act.activity_id}**: {act.description} — Reason: {act.reason} *(Source: {src})*"
                    )
            if pending_decs and ("decision" in q_low or not owner_followup):
                for d in pending_decs:
                    ev_pool.extend(d.evidence)
                    src = ", ".join(dict.fromkeys(e.filename for e in d.evidence if e.filename)) or "Source document"
                    lines.append(
                        f"- Decision **{d.decision_id}**: {d.description} (Decision Maker: **{d.decision_maker}**, Deadline: `{d.deadline}`, Source: {src})"
                    )
            if issues and ("issue" in q_low or "unresolved" in q_low or not owner_followup):
                for iss in issues:
                    ev_pool.extend(iss.evidence)
                    src = ", ".join(dict.fromkeys(e.filename for e in iss.evidence if e.filename)) or "Source document"
                    lines.append(
                        f"- Issue **{iss.issue_id}** [{iss.status}]: {iss.title} (Source: {src})"
                    )

            if not owner_followup:
                rag_lines, rag_evs = self._rag_excerpts_lines(
                    search_hits,
                    keywords=blocker_terms or {"blocker", "blocked", "secops", "migration", "pipeline", "decision"},
                    limit=2,
                )
                if rag_lines:
                    lines.append("\n**Direct Document Excerpts (RAG):**")
                    lines.extend(rag_lines)
                    ev_pool.extend(rag_evs)
            return "\n".join(lines), ev_pool, True

        if intent == "milestones":
            milestones = scope.milestones if scope else []
            forecasts = risk.delayed_milestones_forecast if risk else []
            if not (milestones or forecasts):
                return "", [], False
            prioritized_milestones = self._prioritize_by_keywords(
                milestones,
                raw_keywords,
                lambda m: f"{m.milestone_id} {m.name} {m.owner} {m.target_date}",
            )
            lines = [f"Extracted **{len(milestones)} milestone(s)** and **{len(forecasts)} delivery forecast(s)**:"]
            for m in prioritized_milestones:
                ev_pool.extend(m.evidence)
                src = ", ".join(dict.fromkeys(e.filename for e in m.evidence if e.filename)) or "Source document"
                lines.append(
                    f"- **{m.milestone_id}: {m.name}** — Target Date: `{m.target_date}`, Owner: **{m.owner}**, Status: {m.status} (Source: {src})"
                )
            for fc in forecasts[:3]:
                ev_pool.extend(fc.supporting_evidence)
                fc_target = fc.forecasted_date or "Not specified"
                lines.append(
                    f"- Forecast for **{fc.milestone_name}** [{fc.delay_severity}]: Deadline `{fc.actual_deadline}`, "
                    f"Forecast `{fc_target}` — {fc.predicted_delay_reason}"
                )
            return "\n".join(lines), ev_pool, True

        if intent == "deliverables":
            deliverables = scope.expected_deliverables if scope else []
            objectives = scope.objectives if scope else []
            if not (deliverables or objectives):
                return "", [], False
            prioritized_deliverables = self._prioritize_by_keywords(
                deliverables,
                raw_keywords,
                lambda d: f"{d.deliverable_id} {d.name} {d.owner} {d.status}",
            )
            lines = [f"**{report.project_title}** — **{len(deliverables)} deliverable(s)** and **{len(objectives)} objective(s)**:"]
            for d in prioritized_deliverables:
                ev_pool.extend(d.evidence)
                dl = d.deadline if d.deadline != "Not specified" else d.target_date
                lines.append(
                    f"- **{d.deliverable_id}: {d.name}** — Owner: **{d.owner}**, Deadline: `{dl}`, Status: {d.status}"
                )
            if objectives and ("objective" in q_low or "scope" in q_low or not deliverables):
                lines.append("Core Objectives:")
                for obj in objectives[:4]:
                    lines.append(f"- {obj}")
            return "\n".join(lines), ev_pool, True

        if intent == "action_items":
            actions = blocker.action_items if blocker else []
            active_blockers = (blocker.blockers or blocker.active_blockers) if blocker else []

            def _action_owner_value(act) -> str:
                raw_owner = getattr(act, "assigned_person", None)
                if raw_owner is None:
                    raw_owner = getattr(act, "assignee", None)
                cleaned_owner = str(raw_owner).strip() if raw_owner is not None else ""
                if cleaned_owner.lower() in {"", "unassigned", "unknown", "not specified", "none", "null", "n/a", "tbd"}:
                    return "Unassigned"
                return cleaned_owner

            def _is_action_unassigned(act) -> bool:
                return _action_owner_value(act) == "Unassigned"

            today_iso = datetime.now().date().isoformat()

            def _format_action_status(act, deadline_val: str) -> str:
                stored_status = str(getattr(act, "current_status", None) or "Pending").strip()
                is_completed = stored_status.lower() in {"completed", "done", "closed", "resolved"}
                dl_iso = _parse_date_upper_bound(deadline_val)
                if not is_completed and dl_iso and dl_iso < today_iso:
                    return f"{stored_status} (**Overdue**)"
                return stored_status

            unassigned_decs = [
                d for d in (blocker.pending_decisions if blocker else [])
                if (d.decision_maker or "").strip().lower() in {"", "unassigned", "not specified", "unknown"}
            ]
            unassigned_blks = [
                b for b in active_blockers
                if (b.assigned_owner or "").strip().lower() in {"", "unassigned", "not specified", "unknown"}
            ]
            if not (actions or unassigned_blks or unassigned_decs):
                return "", [], False

            wants_unassigned = bool(
                re.search(r"\bunassigned\b", q_low)
                or any(p in q_low for p in ("without owner", "no owner", "lack owner", "lacking owner"))
            )
            wants_assigned = bool(re.search(r"\bassigned\b", q_low))
            if wants_unassigned and not wants_assigned:
                filter_mode = "unassigned_only"
            elif wants_assigned and not wants_unassigned:
                filter_mode = "assigned_only"
            else:
                filter_mode = "all"

            unassigned_count = sum(1 for a in actions if _is_action_unassigned(a))
            assigned_count = len(actions) - unassigned_count

            if filter_mode == "unassigned_only":
                target_actions = [a for a in actions if _is_action_unassigned(a)]
            elif filter_mode == "assigned_only":
                target_actions = [a for a in actions if not _is_action_unassigned(a)]
            else:
                target_actions = list(actions)

            action_terms = raw_keywords - {"action", "actions", "item", "items", "unassigned", "assigned", "currently"}
            prioritized_actions = sorted(
                target_actions,
                key=lambda a: (
                    -sum(
                        1
                        for kw in action_terms
                        if kw in f"{a.action_id} {a.description} {_action_owner_value(a)} {a.priority}".lower()
                    ),
                    -SEVERITY_RANK.get((a.priority or "Medium").lower(), 2),
                ),
            )

            lines: list[str] = []
            if filter_mode == "unassigned_only":
                lines.append(
                    f"**Blocker & Action Item Agent Findings** — Found **{len(prioritized_actions)} unassigned action item(s)** "
                    f"(out of **{len(actions)} total action item(s)**; **{assigned_count} assigned** excluded, *{intel_source_note}*):"
                )
            elif filter_mode == "assigned_only":
                lines.append(
                    f"**Blocker & Action Item Agent Findings** — Found **{len(prioritized_actions)} assigned action item(s)** "
                    f"(out of **{len(actions)} total action item(s)**; **{unassigned_count} unassigned** excluded, *{intel_source_note}*):"
                )
            else:
                lines.append(
                    f"**Blocker & Action Item Agent Findings** — Extracted **{len(actions)} action item(s)** "
                    f"(**{unassigned_count} unassigned**, **{assigned_count} assigned**, *{intel_source_note}*):"
                )

            if prioritized_actions:
                for a in prioritized_actions:
                    ev_list = a.supporting_evidence or a.evidence
                    ev_pool.extend(ev_list)
                    owner_label = _action_owner_value(a)
                    dl = a.deadline if a.deadline and a.deadline != "Not specified" else (a.due_date or "Not specified")
                    status_label = _format_action_status(a, dl)
                    src_files = list(dict.fromkeys(e.filename for e in ev_list if getattr(e, "filename", None)))
                    if not src_files and getattr(a, "source_document", None) and a.source_document != "Unknown":
                        src_files = [a.source_document]
                    src_suffix = f" *(Source: {', '.join(src_files)})*" if src_files else ""
                    lines.append(
                        f"- **{a.action_id}** [{a.priority}]: {a.description} — Owner: **{owner_label}**, "
                        f"Priority: {a.priority}, Deadline: `{dl}`, Status: {status_label}{src_suffix}"
                    )
            elif actions:
                lines.append(
                    f"- No {filter_mode.replace('_only', '')} action items match this filter in the current project."
                )

            show_unassigned_related = (filter_mode == "unassigned_only") or ("unassigned" in q_low)
            if show_unassigned_related and unassigned_blks:
                lines.append(
                    f"\n**Unassigned Active Blockers ({len(unassigned_blks)} — Separate from Action Items):**"
                )
                for b in unassigned_blks:
                    blk_ev = b.supporting_evidence or b.evidence
                    if blk_ev:
                        ev_pool.append(blk_ev[0])
                    src = ", ".join(dict.fromkeys(e.filename for e in blk_ev if getattr(e, "filename", None))) or "Source document"
                    lines.append(f"- **{b.blocker_id}** [{b.severity or 'High'}]: {b.title} — Owner: **Unassigned** *(Source: {src})*")
            if show_unassigned_related and unassigned_decs:
                lines.append(
                    f"\n**Pending Decisions Without Confirmed Decision Maker ({len(unassigned_decs)} — Separate from Action Items):**"
                )
                for d in unassigned_decs:
                    if d.evidence:
                        ev_pool.append(d.evidence[0])
                    lines.append(f"- **{d.decision_id}**: {d.description} — Decision Maker: **{d.decision_maker}**")
            return "\n".join(lines), ev_pool, True

        # Cross-document conflict & variance queries
        if any(k in q_low for k in ("conflict", "contradict", "variance", "discrepanc", "inconsistenc", "conflicting statement")):
            conflicts = self.orchestrator.documentation_agent._detect_conflicts(
                scope, risk, blocker, chunks=analysis_chunks
            ) if self.orchestrator and getattr(self.orchestrator, "documentation_agent", None) else []
            if conflicts:
                lines = [f"Identified **{len(conflicts)}** documented conflict(s) across project sources (no resolution inferred):"]
                for cf in conflicts[:6]:
                    ev_pool.extend(cf.evidence)
                    lines.append(
                        f"- **{cf.conflict_id}** [{cf.conflict_type}] — **{cf.topic}**:\n"
                        f"  - `{cf.source_a}`: {cf.statement_a}\n"
                        f"  - `{cf.source_b}`: {cf.statement_b}\n"
                        f"  - *Verification required:* {cf.resolution_note}"
                    )
                return "\n".join(lines), ev_pool, True

        # General RAG-grounded extractive answer across matched lines in top chunks
        matching_lines: list[tuple[str, str]] = []
        target_terms = raw_keywords or matched_tokens
        chunk_candidates = [
            (h.filename or "Unknown", h.text, SourceEvidence(
                document_id=h.document_id,
                filename=h.filename or "Unknown",
                chunk_id=h.chunk_id,
                snippet=h.text[:260],
                confidence=max(0.0, min(1.0, float(h.similarity))),
            ))
            for h in search_hits
        ] if search_hits else [
            (c.filename, c.text, SourceEvidence(
                document_id=c.document_id,
                filename=c.filename,
                chunk_id=c.chunk_id,
                snippet=c.text[:260],
                confidence=0.85,
            ))
            for c in analysis_chunks
        ]

        for fn, text_block, ev in chunk_candidates:
            for line in text_block.splitlines():
                clean_line = line.strip()
                if len(clean_line) < 12:
                    continue
                low_line = clean_line.lower()
                if any(tok in low_line for tok in target_terms):
                    matching_lines.append((clean_line, fn))
                    ev_pool.append(ev)
                    if len(matching_lines) >= 5:
                        break
            if len(matching_lines) >= 5:
                break

        if not matching_lines:
            return "", [], False

        lines = [f"Relevant evidence from uploaded project documents ({', '.join(sources_analyzed)}):"]
        for snippet_line, fn in matching_lines:
            lines.append(f"- {snippet_line} *(Source: {fn})*")
        return "\n".join(lines), ev_pool, True

    @staticmethod
    def _merge_citations(
        search_hits: list[SearchResult],
        entity_evidences: list[SourceEvidence],
        analysis_chunks: list[DocumentChunkContext],
        *,
        sources_analyzed: list[str] | None = None,
        raw_keywords: set[str] | None = None,
        restrict_hits_to_entity_files: bool = False,
    ) -> list[ChatCitation]:
        citations: list[ChatCitation] = []
        seen: set[tuple[str, str]] = set()
        allowed_files = set(sources_analyzed) if sources_analyzed else None
        kw_set = raw_keywords or set()

        # Index genuine ChromaDB cosine similarities so entity citations never emit placeholder 0.5/0.85 confidence
        sim_by_chunk_id: dict[str, float] = {}
        hits_by_file: dict[str, list[SearchResult]] = {}
        for hit in search_hits:
            fn_h = hit.filename or "Unknown"
            sim_val = round(float(hit.similarity), 4)
            if hit.chunk_id and hit.chunk_id not in sim_by_chunk_id:
                sim_by_chunk_id[hit.chunk_id] = sim_val
            hits_by_file.setdefault(fn_h, []).append(hit)

        entity_files: set[str] = set()
        for ev in entity_evidences:
            fn = ev.filename or "Unknown"
            if allowed_files is not None and fn not in allowed_files:
                continue
            snip = (ev.snippet or "").strip()
            key = (fn, snip[:120].lower())
            if snip and key not in seen:
                seen.add(key)
                entity_files.add(fn)
                resolved_sim: float | None = None
                if ev.chunk_id and ev.chunk_id in sim_by_chunk_id:
                    resolved_sim = sim_by_chunk_id[ev.chunk_id]
                else:
                    snip_probe = snip[:80].lower()
                    for hit in hits_by_file.get(fn, []):
                        if snip_probe and snip_probe in (hit.text or "").lower():
                            resolved_sim = round(float(hit.similarity), 4)
                            break
                if resolved_sim is None and ev.confidence is not None and round(float(ev.confidence), 2) not in {0.5, 0.85}:
                    resolved_sim = round(float(ev.confidence), 4)
                citations.append(
                    ChatCitation(
                        document_id=ev.document_id,
                        filename=fn,
                        chunk_id=ev.chunk_id,
                        snippet=snip[:300],
                        similarity=resolved_sim,
                    )
                )

        # Only supplement with vector hits that strictly stay within active sources and show genuine relevance
        has_entity_citations = len(citations) > 0
        for hit in search_hits:
            fn = hit.filename or "Unknown"
            if allowed_files is not None and fn not in allowed_files:
                continue
            if restrict_hits_to_entity_files and has_entity_citations and fn not in entity_files:
                continue
            sim = round(float(hit.similarity), 4)
            if has_entity_citations:
                low_text = (hit.text or "").lower()
                kw_match = bool(kw_set and any(kw in low_text for kw in kw_set))
                if sim < 0.32 or (kw_set and not kw_match):
                    continue
            snip = (hit.text or "").strip()
            key = (fn, snip[:120].lower())
            if snip and key not in seen:
                seen.add(key)
                citations.append(
                    ChatCitation(
                        document_id=hit.document_id,
                        filename=fn,
                        chunk_id=hit.chunk_id,
                        snippet=snip[:300],
                        similarity=sim,
                    )
                )

        if not citations and analysis_chunks:
            for c in analysis_chunks[:2]:
                citations.append(
                    ChatCitation(
                        document_id=c.document_id,
                        filename=c.filename,
                        chunk_id=c.chunk_id,
                        snippet=c.text[:300].strip(),
                        similarity=None,
                    )
                )
        return citations

    @staticmethod
    def _followups_for(intent: IntentType) -> list[str]:
        mapping: dict[IntentType, list[str]] = {
            "status": [
                "What are the biggest risks driving the Timeline Risk score?",
                "Explain the active blockers and who owns them.",
            ],
            "risks": [
                "What mitigations are recommended for these risks?",
                "Which blockers are linked to these schedule delays?",
            ],
            "blockers": [
                "What action items address these blockers?",
                "Which pending decisions need stakeholder sign-off?",
            ],
            "milestones": [
                "Which milestones are overdue or forecasted to slip?",
                "Who owns each deliverable and milestone?",
            ],
            "deliverables": [
                "What are the target deadlines for each deliverable?",
                "Are any deliverables impacted by active blockers?",
            ],
            "action_items": [
                "Which action items are currently unassigned?",
                "What are the active project blockers?",
            ],
            "progress_submission": [
                "What is the overall project status and health score?",
                "Which action items are currently pending or unassigned?",
            ],
            "general": [
                "What is the overall project status?",
                "What are the biggest risks and blockers?",
            ],
        }
        return mapping.get(intent, mapping["general"])
