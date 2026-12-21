# Testing Report — AI Project Intelligence & Risk Advisor

## 1. Test Environment

- **Operating System:** Windows
- **Backend Runtime:** Python `3.10.11` (`backend\.venv\Scripts\python.exe`), `pytest 8.4.2`, `anyio 4.16.0`, FastAPI `TestClient`
- **Frontend Runtime:** Node.js (`node --test`), `oxlint`, Vite `8.4.0`
- **Vector Store Isolation:** Automated RAG and E2E suites use isolated temporary `tmp_path` ChromaDB directories and `AnalysisReportStore` files via `monkeypatch`, leaving the user's local `backend/data/chroma` and `backend/data/latest_analysis_report.json` untouched.

---

## 2. Test Strategy

1. **Unit & Contract Tests:** Validate document extraction, chunk boundaries, content hashing, Scope/Risk/Blocker extraction, health scoring math (`20%` / `40%` / `40%`), Documentation generation schemas, safe Markdown parsing, and dashboard data normalization.
2. **Integration & API Tests:** Validate FastAPI HTTP endpoints (`POST /api/documents/upload`, `POST /api/rag/index`, `POST /api/rag/search`, `GET /api/rag/status`, `DELETE /api/documents/{id}`, `POST /api/agents/*`, `GET /api/agents/latest-report`, `POST /api/agents/generate-documentation`, `POST /api/agents/chat`).
3. **End-to-End Workflow Scenario (`backend/tests/test_end_to_end_workflow.py`):** Exercises the complete 21-step lifecycle from an empty store through multi-format upload (PDF, DOCX, CSV, TXT), multi-agent analysis, documentation generation, conversational Q&A, `"All Indexed Documents"` milestone retrieval regression, incremental DOCX upload, semantic retrieval of the new file, report refresh, and selective single-document deletion.

---

## 3. Executed Test Cases & Actual Results

### 3.1 Backend Test Suite (`pytest backend/tests -v --tb=short`)
- **Command:** `backend\.venv\Scripts\python.exe -m pytest backend/tests -v --tb=short`
- **Result:** **208 passed, 0 failed**, `1` Starlette `BlockingPortal` deprecation warning.
- **Breakdown by Test Module:**
  - `test_agent_api.py` (Scope, Risk, Blocker, Orchestrator API endpoints & file inputs) — **All passed**
  - `test_agent_orchestrator.py` (Multi-agent synthesis, failure isolation, health score weights, dedupe) — **All passed**
  - `test_blocker_agent.py` (Blockers, issues, pending decisions, delayed activities, CSV tasks, heading exclusion, completed task exclusion) — **All passed**
  - `test_chunking.py` (Line/paragraph boundary preservation & metadata) — **All passed**
  - `test_conversational_assistant.py` (Status, risks, blockers, owner follow-ups, multi-project isolation, empty KB, 422, 503, insufficient evidence) — **All passed**
  - `test_document_ingestion.py` (PDF, DOCX, CSV, TXT extraction, BOM, empty/corrupted/unsupported/signature rejections) — **All passed**
  - `test_documentation_agent.py` & `test_documentation_api.py` (All 6 doc types, Markdown, missing/conflicting evidence, completed work, validation errors) — **All passed**
  - `test_end_to_end_workflow.py` (Incremental upload, identical duplicate skipping, filename-versioned replacement, rollback safety, 21-step E2E scenario, partial agent failure isolation) — **3 passed, 0 failed**
  - `test_health_scoring.py` (Scope Clarity `20%`, Timeline Risk `40%`, Blocker Impact `40%`, clamping, safety escalation) — **All passed**
  - `test_latest_report_api.py` (Atomic report persistence & retrieval without re-running analysis) — **All passed**
  - `test_rag_integration.py` (Real `all-MiniLM-L6-v2` embeddings, ChromaDB persistence, single/multi-doc filters, top-k anti-starvation, delete & delete-all) — **All passed**
  - `test_risk_agent.py` (Schedule/Dependency/Budget/Resource/Bottleneck/Delivery risks, severity, numeric P/I scores, date forecasts, deduplication) — **All passed**
  - `test_scope_agent.py` (Project title, objectives, in/out-of-scope boundaries, deliverables, milestones, owners, Sprint preset handling) — **All passed**
  - `test_startup_warmup.py` (FastAPI lifespan initialization, cached embedding pre-load, shared singleton reuse) — **All passed**

### 3.2 Frontend Test Suite, Lint & Production Build
- **Unit Tests (`npm --prefix frontend test`):** **95 passed, 0 failed, 0 skipped** across `14` suites:
  - `architecture_overview.test.js` (Pipeline, RAG specs, orchestration & API contract documentation verification)
  - `assistant_chat.test.js` (Markdown tokenization, block parsing, scope-isolated history, citation normalization, submission guard)
  - `blocker_agent_page.test.js` & `blocker_render.test.js` (Safe text rendering, question prefix hygiene, assignee normalization, evidence modal provenance, MultiAgent date/risk rendering)
  - `dashboard_charts.test.js` (Severity counts, health chart weights, numeric-only matrix, milestone & action statuses, blocker ownership)
  - `dashboard_utils.test.js` (KPI derivation, unknown-label handling, risk sorting, scope/action/blocker breakdown, partial failures, outdated-analysis check)
  - `documentation_workspace.test.js` (Doc types, request builders, 422 sanitization, Markdown parsing, CSV exports, multi-doc selection)
  - `health_breakdown.test.js` (Weighted dimension cards, executive synthesis reconciliation, positive/negative drivers, classification styling)
  - `latest_report.test.js` (Latest report restoration, Overview loading/error/partial-failure banners)
  - `risk_forecast_display.test.js` & `scope_agent_page.test.js` (Six-category taxonomy, past-date forecast handling, date-aware deadline badges)
  - `uploaded_docs.test.js` (Upload date/size formatting, multi-file upload, bounded retry, ChromaDB grouping, Delete All confirmation)
- **Lint (`npm --prefix frontend run lint` / `oxlint`):** **0 warnings, 0 errors** across `49` files.
- **Production Build (`npm --prefix frontend run build` / `vite build`):** **Passed** (`2187 modules transformed`).

---

## 4. End-to-End Scenario Verification Summary

| Scenario Step | Verified Behavior | Actual Result |
|---|---|---|
| Clean isolated startup | `0` indexed docs, `latest-report` returns `null` | Passed |
| Multi-format incremental upload | PDF, DOCX, CSV, TXT indexed sequentially (`total_documents == 4`) | Passed |
| Duplicate upload protection | Same filename+hash & renamed copy return `duplicate_unchanged`, `0` duplicate chunks added | Passed |
| Updated document replacement | Updated filename bumps `version` to `2`, preserves `document_id`, removes stale chunks | Passed |
| Multi-agent analysis & persistence | Extracts ECAP scope/risks/blockers, computes `20/40/40` health, persists `latest-report` | Passed |
| Documentation bundle generation | Generates `scope`, `risk_register`, `action_items`, `status_report`, `user_stories`, `completed_work` | Passed |
| All Indexed Docs chat regression | `"List all milestones and target deadlines."` returns HTTP `200` with citations | Passed |
| Incremental 5th DOCX upload & Q&A | New phrase `"Quantum Telemetry Gateway v2 cutover"` searchable & cited via Q&A without re-upload of prior 4 files | Passed |
| Selective deletion | Deleting only the 5th doc leaves original 4 files intact (`total_documents == 4`) | Passed |
| Partial agent failure isolation | Forced `RiskAgent` error degrades risk summary safely while keeping Scope & Blocker results | Passed |

---

## 5. Known Limitations

1. Live interactive browser verification was executed using headless Microsoft Edge CDP (`http://127.0.0.1:5173`) across Overview Dashboard, Scope & Deliverables, Risk & Forecasting, Blockers & Action Items, Project Health Intelligence, Documentation Workspace, and Project Q&A Assistant (`0` console errors); multi-file browser picker uploads and destructive `Delete All` confirmation flows are covered via Node unit tests (`uploaded_docs.test.js`) and isolated FastAPI `TestClient` / API E2E runs so production ECAP data in `backend/data/` remains undisturbed.
2. When documents from multiple unrelated projects share `All Indexed Documents` in Project Q&A without specifying a project, the assistant refuses silent cross-project merging and prompts for project disambiguation—this is intentional safety behavior.
