# Technical Documentation — AI-Driven Enterprise Project Intelligence & Risk Management Platform

## 1. Project Overview

Enterprise project documentation is distributed across heterogeneous files—charters (`.pdf`), progress reports (`.docx`), meeting notes (`.txt`), and task trackers (`.csv`). The **AI Project Intelligence & Risk Advisor** ingests these documents incrementally into a local semantic vector database, executes autonomous analysis agents, calculates explainable multi-dimensional health scores, generates stakeholder reports, supports conversational Q&A, and presents insights through an executive dashboard.

## 2. Problem Statement & Objectives

- **Problem:** Manual consolidation of multi-format enterprise documents fails to surface schedule slippages, dependency bottlenecks, duplicate risks across files, unassigned blockers, and outdated analysis states accurately with traceable evidence.
- **Objectives:**
  1. Support validated multi-format ingestion (PDF, DOCX, CSV, TXT) and incremental indexing with safe duplicate/update handling.
  2. Index semantic chunks locally using `all-MiniLM-L6-v2` and persistent ChromaDB.
  3. Extract scope, deliverables, milestones, risks, forecasts, blockers, pending decisions, and action items via autonomous agents with failure isolation.
  4. Provide explainable project health scoring (`20%` Scope Clarity, `40%` Timeline Risk, `40%` Blocker Impact).
  5. Generate evidence-grounded project documentation (User Stories, Scope Document, Risk Register, Action Item Report, Status Report, Completed Work Report).
  6. Enable strictly grounded conversational Q&A with single-project context isolation.
  7. Deliver an executive overview dashboard synchronized with backend reports and live vector-store status.

## 3. Technologies Used

- **Frontend:** React 19, Vite 8, Tailwind CSS 4, Lucide React, Node test runner (`node --test`), `oxlint`.
- **Backend:** Python 3.10+, FastAPI 0.135+, Uvicorn, Pydantic v2, Pytest, HTTPX.
- **Document Processing:** PyMuPDF (`fitz`), `python-docx`, Python `csv`, UTF-8 decoding with BOM handling.
- **AI / RAG:** `sentence-transformers` (`all-MiniLM-L6-v2`, 384-dim cosine vectors), `chromadb` persistent client.

## 4. Software & Environment Requirements

- Python `3.10+` with virtual environment at `backend/.venv`.
- Node.js `18+` / `20+` with `npm`.
- Local disk write access for `backend/data/chroma/` and `backend/data/latest_analysis_report.json`.
- Initial model download cache for `sentence-transformers/all-MiniLM-L6-v2` (cached locally after first load).

## 5. Project Structure

```text
AI-Project-Intelligence-Risk-Advisor/
├── backend/
│   ├── app/
│   │   ├── api/            # FastAPI routers (routes.py, rag_routes.py, agent_routes.py)
│   │   ├── agents/         # ScopeAgent, RiskAgent, BlockerAgent, DocumentationAgent, agent_utils
│   │   ├── models/         # Pydantic schemas for docs, RAG, agents, documentation, chat
│   │   ├── services/       # Ingestion, chunking, embeddings, ChromaDB store, orchestrator, chat, report store
│   │   └── main.py         # FastAPI entry point & CORS config
│   ├── data/               # Persistent ChromaDB directory & latest_analysis_report.json
│   ├── sample_data/        # Realistic ECAP corpus (PDF, DOCX, CSV, TXT) & sample_project_report.txt
│   └── tests/              # Pytest unit, API, RAG, agent & E2E integration suites
├── frontend/
│   ├── src/
│   │   ├── components/     # Badge, StatCard, Sidebar, Header, EvidenceModal, OverviewAnalytics, SafeMarkdown, etc.
│   │   ├── pages/          # OverviewDashboard, DocumentUpload, RAGPipeline, Agent pages, DocumentationWorkspace, AssistantChatPage
│   │   ├── services/       # api.js HTTP client, sampleData.js presets
│   │   └── utils/          # Pure helpers for dashboard, charts, documentation, assistant scope, provenance
│   └── test/               # Node test suites
├── docs/                   # Architecture, technical, API, user, testing & internship final report
├── DEMO_GUIDE.md           # Step-by-step live demonstration script
└── README.md               # Repository overview & quickstart
```

## 6. Setup & Configuration

- **Backend setup:**
  ```powershell
  cd backend
  python -m venv .venv
  .\.venv\Scripts\python.exe -m pip install -r requirements.txt
  ```
- **Environment variables (optional; defaults shown):**
  - `RAG_CHUNK_SIZE=1000`, `RAG_CHUNK_OVERLAP=150`
  - `RAG_EMBEDDING_MODEL=all-MiniLM-L6-v2`
  - `RAG_VECTOR_DB_PATH=backend/data/chroma`
  - `RAG_COLLECTION_NAME=project_chunks`
  - `LATEST_ANALYSIS_REPORT_PATH=backend/data/latest_analysis_report.json`
  - Frontend `VITE_API_BASE_URL=http://127.0.0.1:8000`
  - Never commit secrets or API tokens in `.env` files.

## 7. Core Workflows

1. **Incremental Upload & Versioning Workflow:** `DocumentIngestionService.ingest()` extracts text and computes a SHA-256 `content_hash`. `RAGPipelineService.index_document_with_result()` preserves existing documents, skips duplicate content without creating duplicate chunks (`duplicate_unchanged`), updates modified files of the same filename in place while bumping `version` and deleting stale chunks (`updated`), and embeds before vector writes so failures leave existing records intact. Frontend increments `knowledgeVersion` to refresh all UI selectors and flag any stale analysis.
2. **RAG Workflow:** Line- and paragraph-aware `DocumentChunkingService` splits documents (`1000` chars, `150` overlap), computes normalized 384-dim embeddings, persists chunks in ChromaDB (`hnsw:space: cosine`), and prevents multi-document starvation via per-document representative retrieval during multi-ID queries.
3. **Multi-Agent & Health Scoring Workflow:** `AgentOrchestratorService` executes `ScopeAgent`, `RiskAgent`, and `BlockerAgent`, deduplicates overlapping findings, links blockers to risks, scores health using `0.20 * Scope Clarity + 0.40 * Timeline Risk + 0.40 * Blocker Impact` (with critical safety rules preserved), and persists `latest_analysis_report.json`.
4. **Dashboard Workflow:** `App.jsx` fetches `/health`, `/api/rag/status`, and `/api/agents/latest-report`, passes live state into `OverviewDashboard.jsx`, renders KPIs, 6 visual charts, Top 5 risks, blocker/action breakdowns, scope/milestone summaries, and surfaces an outdated-analysis banner whenever the knowledge base changes after `generated_at`.

## 8. Running Tests

- **Backend:** `$env:PYTHONPATH = "backend"; .\backend\.venv\Scripts\python.exe -m pytest backend/tests -v`
- **Frontend:** `cd frontend; npm test; npm run lint; npm run build`

## 9. Troubleshooting

- **Backend offline indicator in Header:** Ensure `uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000` is running.
- **ChromaDB 503 status:** Verify write permissions on `backend/data/chroma` and restart `uvicorn` if a SQLite lock was interrupted.
- **Hugging Face rate-limit warning on startup:** Informational only when verifying cached `all-MiniLM-L6-v2` weights; embeddings run locally.
- **Multi-project clarification in Project Q&A:** Select a single project's documents in Knowledge Scope or name the target project (e.g., `ECAP` or `Smart Campus Management System`) in the question.
