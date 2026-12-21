# Demonstration Guide — AI-Driven Enterprise Project Intelligence & Risk Management Platform

This script provides a step-by-step live demonstration flow grounded strictly in the repository's ECAP demonstration dataset (`backend/sample_data/`).

---

## Pre-Demo Verification Checklist
1. Backend running at `http://127.0.0.1:8000` (`$env:PYTHONPATH = "backend"; .\backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000`).
2. Frontend running at `http://127.0.0.1:5173` (`cd frontend; npm run dev -- --host 127.0.0.1 --port 5173`).
3. Keep `backend/sample_data/` files ready: `project_charter.pdf`, `progress_report.docx`, `task_list.csv`, `meeting_notes.txt`, and `project_proposal.txt`.

---

## Demonstration Sequence (19 Steps)

1. **Introduction:** Open **Overview Dashboard** (`http://127.0.0.1:5173`). Show live service status (`Backend: Online`, `ChromaDB: Ready`) and explain the goal: turning fragmented project documents into evidence-backed executive intelligence.
2. **Problem Being Solved:** Explain how manual review across PDF charters, Word reports, CSV task trackers, and TXT meeting notes misses hidden blockers, conflicting statuses, and schedule slippages.
3. **Architecture Overview:** Click **Architecture & Design** in the sidebar to show the 4-layer architecture (React UI → FastAPI API → Multi-Agent Orchestrator → Local Sentence-Transformer (`all-MiniLM-L6-v2`) + ChromaDB RAG).
4. **Multi-Format Upload (PDF, DOCX, CSV, TXT):** Open **Document Ingestion**. Upload/index `project_charter.pdf`, `progress_report.docx`, `task_list.csv`, and `meeting_notes.txt` (multi-file selection or individually), showing **Extract Document Metadata** (`Extracted At`) and **Direct Index into RAG**, plus duplicate detection if re-uploaded identically.
5. **ChromaDB Knowledge Base Verification:** From **Document Ingestion** (right-side **Uploaded Documents** panel) or **Overview Dashboard** (`Knowledge base >` link), show persistent ChromaDB readiness, document count (`5 Documents`), and chunk count (`28 Chunks`).
6. **Semantic Search (via Knowledge base >):** Run `"telemetry pipeline delay and blockers"` (Top K = 3), inspecting matching chunks across `progress_report.docx`, `meeting_notes.txt`, and `task_list.csv` in **Inspect Evidence**.
7. **Scope Agent:** Open **Scope & Deliverables**, run on the Enterprise or Sprint preset, and show extracted title (`Enterprise Cloud Analytics Platform (ECAP)`), objectives, in/out-of-scope boundaries, deliverables (`DEL-001..`), milestones (`2026-08-30`, `2026-10-15`, `2026-12-10`), date-aware overdue indicators, and owners (`Priya Nair`, `Arjun Reddy`, `Sneha Kulkarni`, `Rahul Sharma`).
8. **Risk Agent:** Open **Risk & Forecasting**, run detection, and show categorized Schedule, Dependency, Budget (`22%` infrastructure overrun), Resource, Bottleneck, and Delivery risks, numeric `1-5` Probability/Impact scores, and delay forecasts.
9. **Blocker Agent:** Open **Blockers & Action Items**, run extraction, and highlight active blockers (`BLK-001` SecOps approval owned by `Arjun Reddy`, `BLK-002` staging database migration `Unassigned`, `BLK-003` staging OOM crashes owned by `Rahul Sharma`), pending decisions (`ClickHouse vs Snowflake`, `Kafka partition sizing`), unresolved issues, and filtered completed tasks (`TSK-101`).
10. **Project Health Intelligence & Multi-Agent Analysis:** Open **Project Health Intelligence** in the sidebar (or click **Run Complete AI Analysis** from **Overview Dashboard**), switch to **Indexed Documents**, select the ECAP files, and click **Run Complete Multi-Agent Analysis** to show cross-agent synthesis and deduplication.
11. **Health Breakdown Details:** Review the **Synthesized Overview** and **Health Breakdown** panels in **Project Health Intelligence**. Explain the approved weighted formula (`Scope Clarity 20%`, `Timeline Risk 40%`, `Blocker Impact 40%`), penalties, negative raw-score clamping to `0/100`, and explainable positive/negative drivers (`18/100 Critical` on ECAP).
12. **Generate User Stories:** Open **Documentation Workspace**, select **Existing Project Analysis** or **Uploaded Documents**, keep **User Stories** checked, and show explicit stakeholder stories vs clearly labeled derived stories without invented acceptance criteria.
13. **Generate Risk Register:** Inspect the **Risk Register** tab and export its CSV / Markdown.
14. **Generate Action Items:** Inspect **Action Item List** (plus **Completed Work** in the combined/status view verifying `TSK-101` vs non-completed deliverables).
15. **Conversational Q&A:** Click the floating **Ask AI** button (or **Open Project Q&A** on **Overview Dashboard**), select the ECAP documents, and ask:
    - *"What is the overall status of Enterprise Cloud Analytics Platform (ECAP)?"*
    - *"Explain active blockers and who owns them."* -> Expect `BLK-001` (`Arjun Reddy`), `BLK-002` (`Unassigned`), `BLK-003` (`Rahul Sharma`) with formatted Markdown and verbatim citations.
    - *"What unresolved issues and pending decisions exist?"* -> Expect `DEC-001`, `DEC-002`, and `ISS-001..ISS-004`.
    - *"What is the secret aerospace launch rocket propellant formula?"* -> Expect honest **Insufficient Evidence** response with zero citations.
16. **Incremental Upload:** Return to **Document Ingestion** and upload an additional `.txt`/`.docx` update (e.g., `weekly_update.txt` mentioning a newly added milestone review date or vendor SSL dependency) without deleting existing documents. Show **Uploaded Documents** incrementing cleanly while keeping prior files intact, plus the **Latest analysis may be outdated** banner.
17. **Retrieve Newly Uploaded Info:** Open **Project Q&A** (**Ask AI**) without refreshing the browser page to show the new file appears automatically in Knowledge Scope selectors and answers queries citing the new file.
18. **Updated Executive Dashboard:** Re-run **Run Complete Multi-Agent Analysis** in **Project Health Intelligence** including the new document, then open **Overview Dashboard** to display the updated KPIs, timestamp, all 6 charts (including the discrete 1–5 Risk Assessment Matrix), Top 5 risks, blocker/action status summary, and Scope & Milestone cards.
19. **Conclusion & Cleanup:** Summarize the end-to-end grounded intelligence workflow (and optionally delete only the test update file via its trash icon to keep the demo workspace clean).
