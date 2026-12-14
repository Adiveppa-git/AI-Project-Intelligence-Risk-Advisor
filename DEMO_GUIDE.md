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
3. **Architecture Overview:** Click **Architecture** in the sidebar to show the 4-layer architecture (React UI → FastAPI API → Multi-Agent Orchestrator → Local Sentence-Transformer + ChromaDB RAG).
4. **Multi-Format Upload (PDF, DOCX, CSV, TXT):** Open **Document Ingestion**. Upload/index `project_charter.pdf`, `progress_report.docx`, `task_list.csv`, and `meeting_notes.txt` sequentially, showing **Extract Document Metadata** and **Direct Index into RAG**, plus duplicate detection if re-uploaded identically.
5. **RAG Knowledge Base:** Navigate to **RAG Knowledge Base**. Show persistent ChromaDB status, `all-MiniLM-L6-v2` embedding model, document count, and chunk count.
6. **Semantic Search:** Run `"telemetry pipeline delay and blockers"` (Top K = 3), inspecting matching chunks across `progress_report.docx`, `meeting_notes.txt`, and `task_list.csv` in **Inspect Evidence**.
7. **Scope Agent:** Open **Scope Agent**, run on ECAP text or documents, and show extracted title (`Enterprise Cloud Analytics Platform (ECAP)`), objectives, in/out-of-scope boundaries, deliverables (`DEL-001..`), milestones (`2026-08-30`, `2026-10-15`, `2026-12-10`), and owners (`Alice Chen`, `Bob Martinez`, `Carol Vance`, `David Kim`).
8. **Risk Agent:** Open **Risk Agent**, run detection, and show categorized Schedule, Dependency, Budget (`22%` infrastructure overrun), Resource, and Bottleneck risks plus delay forecasts.
9. **Blocker Agent:** Open **Blocker Agent**, run extraction, and highlight active blockers (`BLK-001` SecOps approval owned by `Bob Martinez`, `BLK-002` staging database migration `Unassigned`, `BLK-003` staging OOM crashes `Unassigned`), pending decisions (`ClickHouse vs Snowflake`, `Kafka partition sizing`), unresolved issues, and filtered completed tasks (`TSK-101`).
10. **Multi-Agent Orchestrator:** Open **Multi-Agent Analysis**, switch to **Indexed Documents**, select the ECAP files, and click **Run Multi-Agent Analysis** to show cross-agent synthesis and deduplication.
11. **Project Health Intelligence:** Open the **Health Breakdown** tab (or **Project Health Intelligence** page). Explain the approved weighted formula (`Scope Clarity 20%`, `Timeline Risk 40%`, `Blocker Impact 40%`), penalties, negative raw-score clamping to `0/100`, and explainable positive/negative drivers.
12. **Generate User Stories:** Open **Documentation Workspace**, select the Latest Analysis or ECAP documents, check **User Stories**, and show explicit stakeholder stories vs clearly labeled derived stories without invented acceptance criteria.
13. **Generate Risk Register:** Inspect the **Risk Register** tab and export its CSV / Markdown.
14. **Generate Action Items:** Inspect **Action Item Report** and **Completed Work Report** (verifying `TSK-101` vs non-completed deliverables).
15. **Conversational Q&A:** Open **Project Q&A** (or **Ask AI**), select the ECAP documents, and ask:
    - *"What is the overall status of Enterprise Cloud Analytics Platform (ECAP)?"*
    - *"Explain active blockers and who owns them."* -> Expect `BLK-001` (`Bob Martinez`), `BLK-002` (`Unassigned`), `BLK-003` (`Unassigned`) with formatted Markdown and verbatim citations.
    - *"What unresolved issues and pending decisions exist?"* -> Expect `DEC-001`, `DEC-002`, and `ISS-001..ISS-004`.
    - *"What is the secret aerospace launch rocket propellant formula?"* -> Expect honest **Insufficient Evidence** response with zero citations.
16. **Incremental Upload:** Return to **Document Ingestion** and upload an additional `.txt`/`.docx` update (e.g., `weekly_update.txt` mentioning a newly added milestone review date or vendor SSL dependency) without deleting existing documents. Show **Uploaded Documents** incrementing cleanly while keeping prior files intact, plus the **Outdated Analysis** banner.
17. **Retrieve Newly Uploaded Info:** Open **RAG Knowledge Base** and **Project Q&A** (without refreshing the browser page) to show the new file appears automatically in selectors and answers queries citing the new file.
18. **Updated Executive Dashboard:** Re-run **Multi-Agent Analysis** including the new document, then open **Overview Dashboard** to display the updated KPIs, timestamp, all 6 charts, Top 5 risks, blocker/action status summary, and Scope & Milestone cards.
19. **Conclusion & Cleanup:** Summarize the end-to-end grounded intelligence workflow (and optionally delete only the test update file via its trash icon to keep the demo workspace clean).
