# Final Internship Project Report
## AI-Driven Enterprise Project Intelligence & Risk Management Platform

---

## 1. Title Page

- **Project Title:** AI-Driven Enterprise Project Intelligence & Risk Management Platform (`AI-Project-Intelligence-Risk-Advisor`)
- **Program:** Infosys Springboard Internship
- **Milestones Completed:** Milestone 1 (Document Ingestion & RAG), Milestone 2 (Autonomous Agents & Orchestration), Milestone 3 (Health Scoring, Documentation Generation & Conversational Assistant), Milestone 4 (Executive Dashboard, Incremental Ingestion, E2E Testing & Final Documentation)
- **Technology Summary:** FastAPI, Python 3.10, Pydantic v2, ChromaDB, Sentence Transformers (`all-MiniLM-L6-v2`), PyMuPDF, `python-docx`, React 19, Vite 8, Tailwind CSS 4

---

## 2. Abstract

Enterprise projects generate large volumes of status updates, charters, meeting transcripts, and task spreadsheets across `.pdf`, `.docx`, `.csv`, and `.txt` formats. Reviewing these files manually obscures hidden blockers, conflicting milestone statuses, budget overruns, and unassigned responsibilities. This project delivers a full-stack **AI-Driven Enterprise Project Intelligence & Risk Management Platform** combining a local Retrieval-Augmented Generation (RAG) knowledge base in ChromaDB with specialized autonomous agents for Scope, Risk, and Blocker extraction, explainable weighted project health scoring, structured stakeholder documentation generation, single-project-isolated conversational Q&A, incremental document indexing with content-hash deduplication, and an executive overview dashboard.

---

## 3. Introduction

Modern software delivery requires continuous visibility into scope clarity, schedule adherence, risk severity, and active blockers. Because project knowledge is spread across static charters, weekly reports, task trackers, and informal meeting notes, stakeholders frequently miss cross-document dependencies until deadlines slip. The platform automates document ingestion, semantic indexing, multi-agent analysis, and executive reporting while maintaining strict source evidence traceability without fabricating missing owners, dates, or numerical scores.

---

## 4. Problem Statement

Project managers and delivery teams face four core operational challenges:
1. Heterogeneous file formats (PDF charters, Word reports, CSV task trackers, TXT meeting logs) are tedious to cross-reference manually.
2. Semantic duplication across documents masks recurring schedule and technical bottlenecks.
3. Missing owners, ambiguous dates, and conflicting status statements go undetected without automated provenance tracking.
4. Adding updated weekly reports often forces manual re-analysis or causes duplicate/stale search chunks without versioned incremental indexing.

---

## 5. Project Objectives

- Ingest and validate `.pdf`, `.docx`, `.csv`, and `.txt` project artifacts safely.
- Build a persistent semantic RAG knowledge base using local `all-MiniLM-L6-v2` embeddings and ChromaDB.
- Extract project scope, deliverables, milestones, risks, forecasts, blockers, pending decisions, and action items using autonomous agents.
- Synthesize findings with failure isolation and compute explainable project health (`Scope Clarity 20%`, `Timeline Risk 40%`, `Blocker Impact 40%`).
- Generate evidence-grounded User Stories, Project Scope Documents, Risk Registers, Action Item Reports, Project Status Reports, and Completed Work Reports.
- Provide a conversational RAG assistant supporting multi-turn follow-ups, citations, and multi-project disambiguation.
- Support incremental document uploads, duplicate detection, versioned replacement, executive dashboard analytics, and full end-to-end automated testing.

---

## 6. Existing System and Limitations

Conventional project management relies on manual spreadsheet consolidation or isolated ticket boards:
- Ticket trackers record individual tasks but omit narrative blockers discussed in meeting minutes.
- Keyword search (`Ctrl+F`) misses semantic equivalents (e.g., `"SecOps approval backlog"` vs `"security compliance review"`).
- Static status reports lack automated linkage between blockers, affected deliverables, and schedule delay forecasts.

---

## 7. Proposed System

The implemented platform unifies:
1. **Validated Multi-Format Ingestion & Incremental Indexing:** SHA-256 content hashing, boundary-aware chunking, duplicate suppression, and version-preserving updates in ChromaDB.
2. **Autonomous Multi-Agent Pipeline:** Dedicated `ScopeAgent`, `RiskAgent`, and `BlockerAgent` orchestrated with failure isolation and deduplication.
3. **Explainable Project Health Scoring:** Deterministic weighted scoring with clamping and factor attribution.
4. **Automated Documentation & Conversational Q&A:** Six structured report outputs (JSON/Markdown/CSV) and citation-backed Q&A with single-project scope protection.
5. **Executive Insights & Risk Summary Dashboard:** Real-time service status, KPIs, 6 visual charts, Top 5 Priority Risks, blocker/action breakdowns, and Scope & Milestone visibility.

---

## 8. System Architecture

```mermaid
flowchart LR
    UI["React 19 Dashboard & Workspaces"] --> API["FastAPI REST API"]
    API --> Ingestion["Document Ingestion & Hashing"]
    API --> RAG["RAG Pipeline (all-MiniLM-L6-v2 + ChromaDB)"]
    API --> Orchestrator["Multi-Agent Orchestrator"]
    Orchestrator --> Scope["Scope Agent"]
    Orchestrator --> Risk["Risk Agent"]
    Orchestrator --> Blocker["Blocker Agent"]
    Orchestrator --> Health["Explainable Health Scoring"]
    Orchestrator --> DocGen["Documentation Agent"]
    Orchestrator --> Chat["Conversational Assistant"]
```

Detailed diagrams and data flows are maintained in [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md).

---

## 9. Technology Stack

| Layer | Component |
|---|---|
| Frontend | React 19, Vite 8, Tailwind CSS 4, Lucide React |
| Backend | Python 3.10.11, FastAPI 0.135+, Uvicorn, Pydantic v2 |
| Parsers | PyMuPDF (`fitz`), `python-docx`, Python `csv`, UTF-8 text |
| Embeddings & Vector Store | `sentence-transformers` (`all-MiniLM-L6-v2`, 384d), `chromadb` persistent client |
| Quality Assurance | `pytest`, `httpx` / `TestClient`, `node --test`, `oxlint` |

---

## 10. Module Description

- `backend/app/api/`: REST route handlers (`routes.py`, `rag_routes.py`, `agent_routes.py`).
- `backend/app/services/`: Ingestion, chunking, embeddings, vector storage, RAG orchestration, agent coordination, report persistence, and conversational Q&A.
- `backend/app/agents/`: `ScopeAgent`, `RiskAgent`, `BlockerAgent`, `DocumentationAgent`, and shared extraction helpers (`agent_utils.py`).
- `backend/app/models/`: Strict Pydantic validation models.
- `frontend/src/pages/` & `components/` & `utils/`: Dashboard, upload, RAG search, agent views, health breakdown, documentation workspace, and Q&A assistant.

---

## 11. Document Ingestion and RAG

- Extracts PDF text via PyMuPDF, Word paragraphs/tables via `python-docx`, structured labeled rows from CSV files, and UTF-8 text (stripping BOM).
- Rejects empty files (`422`), unsupported extensions (`415`), corrupted signatures (`422`), and oversized files > 10 MB (`413`).
- `DocumentChunkingService` splits documents into `1000`-character chunks (`150` overlap) prioritizing paragraph/line/sentence boundaries.
- `RAGPipelineService` embeds chunks locally (`all-MiniLM-L6-v2`), indexes into ChromaDB with cosine distance, supports single/multi-document filtering with per-document representation to avoid top-k starvation, and supports clean per-document and bulk deletion.

---

## 12. Multi-Agent Intelligence

- **ScopeAgent:** Extracts project title, objectives, goals, scope boundaries, deliverables, milestones, target dates, and team responsibilities.
- **RiskAgent:** Classifies Schedule, Dependency, Budget, Resource, Bottleneck, and Delivery risks, creates delay forecasts from explicit deadlines, deduplicates cross-document findings, and recommends mitigations.
- **BlockerAgent:** Identifies active blockers, unresolved issues, pending decisions, delayed activities, and action items while excluding completed tasks from active blockers and preserving `Unassigned` owners.
- **AgentOrchestratorService:** Isolates individual agent exceptions so remaining agents still produce partial results, consolidates cross-agent links, and persists `latest_analysis_report.json`.

---

## 13. Project Health Scoring

Health is computed transparently out of 100 using the approved fixed dimension weights:
- **Scope Clarity (`20%`)**
- **Timeline Risk (`40%`)**
- **Blocker Impact (`40%`)**

Each dimension exposes its raw score, clamped `[0, 100]` score, weighted contribution, and explicit positive/negative drivers so dashboard numbers match the **Project Health Intelligence** breakdown without hidden overrides.

---

## 14. Documentation Generation

`DocumentationAgent` generates evidence-traceable JSON and Markdown (plus frontend CSV downloads) for six artifacts:
1. User Stories (`user_stories`, separating explicit stakeholder stories from clearly tagged derived stories)
2. Project Scope Document (`scope`)
3. Risk Register (`risk_register`)
4. Action Item Report (`action_items`)
5. Project Status Report (`status_report`)
6. Completed Work Report (`completed_work`, strictly preserving zero completed items when no source item is completed)

Missing information and conflicting evidence across documents are reported explicitly rather than guessed or silently overwritten.

---

## 15. Conversational Assistant

`ConversationalAssistantService` (`POST /api/agents/chat` + `AssistantChatPage.jsx` + global `Ask AI` drawer):
- Answers questions over selected or all indexed documents using RAG search + orchestrator synthesis.
- Prevents cross-project data mixing by detecting distinct named projects (`Enterprise Cloud Analytics Platform (ECAP)` vs `Smart Campus Management System`), resolving single-project targets, and requesting disambiguation on ambiguous multi-project queries.
- Isolates multi-turn history per Knowledge Scope, preserves context on valid follow-ups, handles topic-specific status lookups cleanly, renders Markdown safely (`SafeMarkdown.jsx`), provides inspectable verbatim citations (`EvidenceModal.jsx`), and returns `insufficient_evidence` with zero citations on unrelated prompts.

---

## 16. Project Insights Dashboard

`OverviewDashboard.jsx` presents a unified executive view built solely from `latest_analysis_report.json` and live `/health` + `/api/rag/status` endpoints:
- **Executive Project Overview:** Project name, executive description, live Backend/ChromaDB readiness badges, indexed document & chunk counts, latest analysis timestamp, manual **Refresh**, and **Analysis Outdated** alert banner.
- **KPI Cards & Visual Charts (`OverviewAnalytics.jsx`):** Risk severity donut, Project Health dimension breakdown, numeric-only Risk Assessment Matrix, Milestone progress donut, Action Item status donut, and Blocker severity & ownership bar chart.
- **Detailed Tables & Scope Summary:** Top 5 priority risks (category, severity, owner, description, evidence), active blockers + unassigned/action breakdowns + pending decisions, and Scope & Deliverables + Milestones & Target Dates cards with direct navigation links.

---

## 17. Incremental Document Upload

- Computes SHA-256 `content_hash` upon ingestion and stores `content_hash` + `version` in ChromaDB chunk metadata.
- **New document:** Added incrementally without removing existing documents.
- **Exact duplicate:** Returns `duplicate_unchanged` (`duplicate_detected=True`) and skips redundant chunk creation.
- **Updated file with existing filename:** Preserves primary `document_id`, increments `version`, embeds new chunks before mutating ChromaDB, upserts new chunks, and deletes stale chunks cleanly.
- **Live UI Synchronization:** Incrementing `knowledgeVersion` in `App.jsx` automatically updates selectors across Upload, RAG Pipeline, Multi-Agent Analysis, Documentation Workspace, and Project Q&A without full page reload, and alerts users when `latestReport` predates new uploads.

---

## 18. Implementation Details

All API specifications and schema field contracts are documented in [API_DOCUMENTATION.md](./API_DOCUMENTATION.md), and setup/troubleshooting steps are provided in [TECHNICAL_DOCUMENTATION.md](./TECHNICAL_DOCUMENTATION.md) and [USER_GUIDE.md](./USER_GUIDE.md).

---

## 19. Testing and Results

- **Backend (`pytest backend/tests -v --tb=short`):** `208 passed, 0 failed`, covering ingestion, chunking, startup warm-up, RAG filtering/persistence, all three agents, orchestrator failure isolation, health scoring math, documentation generation, conversational Q&A isolation, and the 21-step end-to-end workflow (`test_end_to_end_workflow.py`).
- **Frontend (`npm test`):** `95 passed, 0 failed, 0 skipped` across `14` suites.
- **Frontend Lint (`oxlint`):** `0 warnings, 0 errors` across `49` files.
- **Production Build (`vite build`):** Passed (`2187 modules`).
- **Interactive Browser Verification (Headless Microsoft Edge CDP, `1440x960`):** Verified end-to-end UI flows across Milestones 1–4 against the live running FastAPI backend (`127.0.0.1:8000`) and Vite frontend (`127.0.0.1:5173`), confirming live ECAP metrics (`5 Docs`, `28 Chunks`, `18/100 Critical`), localized contributor names (`Priya Nair`, `Arjun Reddy`, `Sneha Kulkarni`, `Rahul Sharma`), Scope/Risk/Blocker agent execution, Documentation generation, and Q&A Assistant citations with zero console errors.

Full test matrices and execution summaries appear in [TESTING_REPORT.md](./TESTING_REPORT.md) and [FINAL_VERIFICATION_REPORT.md](./FINAL_VERIFICATION_REPORT.md).

---

## 20. Screenshots and Demonstration Evidence

Live step-by-step demonstration instructions appear in [DEMO_GUIDE.md](../DEMO_GUIDE.md). The six application screenshots below were captured directly from the running Vite + FastAPI application via Microsoft Edge (`1440x900`) displaying the indexed Enterprise Cloud Analytics Platform (ECAP) corpus:

![Figure 1: Executive Project Overview Dashboard.](./screenshots/01_overview_dashboard.png)

*Figure 1: Executive Project Overview Dashboard.*

![Figure 2: Document Ingestion and Incremental Upload.](./screenshots/02_document_ingestion.png)

*Figure 2: Document Ingestion and Incremental Upload.*

![Figure 3: Scope & Deliverables Agent Extraction and Deadline Indicators.](./screenshots/03_scope_and_deliverables.png)

*Figure 3: Scope & Deliverables Agent Extraction and Deadline Indicators.*

![Figure 4: Project Health Intelligence and Multi-Agent Analysis.](./screenshots/04_multi_agent_analysis.png)

*Figure 4: Project Health Intelligence and Multi-Agent Analysis.*

![Figure 5: Documentation Workspace and Generated Project Artifacts.](./screenshots/05_documentation_workspace.png)

*Figure 5: Documentation Workspace and Generated Project Artifacts.*

![Figure 6: Conversational Project Q&A Assistant.](./screenshots/06_project_qa_assistant.png)

*Figure 6: Conversational Project Q&A Assistant.*

---

## 21. Limitations

1. Entity extraction agents use deterministic pattern- and chunk-aware heuristics rather than paid external LLMs; highly unconventional prose phrasing may yield lower extraction recall or `"Not specified"` placeholders.
2. Risk Assessment Matrix plotting activates only when numeric probability and impact scores exist in the underlying report; textual-only risk reports honestly display an empty-state explanation.
3. Local single-user file persistence (`backend/data/`) does not implement multi-tenant authentication or role-based access control.

---

## 22. Future Enhancements

- Optional user-supplied local/hosted LLM summarization adapter behind the existing `AgentOrchestratorService` interface while preserving deterministic evidence verification.
- Multi-user authentication and workspace isolation for concurrent enterprise teams.
- Direct webhook/connector sync from issue trackers (e.g., Jira/GitHub Issues) into incremental RAG ingestion.

---

## 23. Conclusion

Across Milestones 1 through 4, the platform successfully delivers an end-to-end, locally deployable, evidence-grounded enterprise project intelligence system—spanning multi-format incremental ingestion, persistent ChromaDB RAG retrieval, autonomous Scope/Risk/Blocker analysis, weighted project health intelligence, structured report generation, project-isolated conversational Q&A, an executive dashboard, comprehensive automated testing (`208` backend + `95` frontend tests passing), live browser verification, and complete technical documentation.

---

## 24. References

- FastAPI Documentation: https://fastapi.tiangolo.com/
- Pydantic v2 Documentation: https://docs.pydantic.dev/
- ChromaDB Documentation: https://docs.trychroma.com/
- Sentence-Transformers (`all-MiniLM-L6-v2`): https://www.sbert.net/
- PyMuPDF Documentation: https://pymupdf.readthedocs.io/
- `python-docx` Documentation: https://python-docx.readthedocs.io/
- React & Vite Documentation: https://react.dev/ , https://vite.dev/
