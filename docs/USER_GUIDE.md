# User Guide — AI Project Intelligence & Risk Advisor

This guide explains how to start the platform, upload project documents incrementally, run autonomous analysis, inspect health and risks, generate reports, and ask questions safely.

---

## 1. Starting the Application

1. **Start the Backend API (Terminal 1):**
   ```powershell
   $env:PYTHONPATH = "backend"
   .\backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
   ```
   Wait until `Uvicorn running on http://127.0.0.1:8000` appears. API interactive docs are available at `http://127.0.0.1:8000/docs`.

2. **Start the Frontend UI (Terminal 2):**
   ```powershell
   cd frontend
   npm run dev -- --host 127.0.0.1 --port 5173
   ```
   Open `http://127.0.0.1:5173` in your browser.

---

## 2. Uploading & Indexing Project Documents

1. Open **Document Ingestion** from the left sidebar.
2. Select one of the enterprise sample presets or choose/drag-and-drop a `.pdf`, `.docx`, `.csv`, or `.txt` file (up to 10 MB).
3. *(Optional)* Click **Extract Document Metadata** to preview extracted text, character/word/line counts, and file metadata (`Extracted At`) before indexing.
4. Click **Direct Index into RAG** to chunk, embed (`all-MiniLM-L6-v2`), and persist the document in ChromaDB.
5. Check the **Uploaded Documents** panel on the right to verify the file name, version badge, chunk count, and `Indexed` status.

---

## 3. Incremental Uploads, Updates & Duplicate Handling

You can add new documents (such as weekly progress updates or sprint meeting notes) at any time without deleting existing files:
- **Brand-new filename + new content:** Added incrementally alongside existing documents. All Knowledge Base counts and selectors across **Overview Dashboard**, **Project Health Intelligence**, **Documentation Workspace**, and **Project Q&A** (**Ask AI**) refresh automatically.
- **Exact duplicate upload (same content):** Detected using SHA-256 content hashing. Existing indexed chunks and document IDs are preserved without creating duplicate chunks, and an amber notice explains that indexing was skipped.
- **Updated file with existing filename:** Replaces only that filename's stale chunks, increments the document version (`v1 -> v2`), preserves its primary `document_id`, and leaves all other documents untouched.
- **Outdated analysis notice:** If documents are added, updated, or deleted after the last multi-agent run, an **Outdated Analysis** banner appears on **Document Ingestion**, **Overview Dashboard**, and **Project Health Intelligence** reminding you to re-run analysis.

---

## 4. Searching the ChromaDB Knowledge Base

1. From **Overview Dashboard**, click the **Knowledge base >** trend link on the **Indexed Knowledge Chunks** KPI card (or check **Document Ingestion** and **Architecture & Design** for vector store details).
2. Inspect **ChromaDB Vector Store** readiness, collection name (`project_chunks`), embedding model, document count, and chunk count.
3. Enter a semantic search query (or choose a quick query), set `Top K` (`1–20`), and optionally filter by **All Indexed Documents** or a specific filename.
4. Review matching chunks, similarity scores, and full evidence modals.

---

## 5. Running Multi-Agent Analysis & Reviewing Health

1. Open **Project Health Intelligence** in the sidebar (or click **Run Complete AI Analysis** on **Overview Dashboard**).
2. Choose **Text / Sample Corpus** or **Indexed Documents** (select one or multiple uploaded documents).
3. Click **Run Complete Multi-Agent Analysis**.
4. Review:
   - **Executive Summary & Health Score (`/100`)**: Classified as `Healthy`, `Needs Attention`, `At Risk`, or `Critical`.
   - **Project Health Breakdown**: Dimension scores, weights (`Scope Clarity 20%`, `Timeline Risk 40%`, `Blocker Impact 40%`), weighted contributions, penalties, clamping explanations, and positive/negative drivers.
   - **Scope, Risks, Blockers, Action Items & Pending Decisions**: Dedicated tabs inside **Project Health Intelligence** plus individual **Scope & Deliverables**, **Risk & Forecasting**, and **Blockers & Action Items** sidebar pages.
5. Successful multi-agent runs are automatically saved (`latest_analysis_report.json`) and reflected on the **Overview Dashboard**.

---

## 6. Generating Structured Project Documentation

1. Open **Documentation Workspace** in the sidebar.
2. Select a source mode:
   - **Latest Analysis Report** (reuses the latest multi-agent run)
   - **Selected Indexed Documents** (select one, multiple, `Select All`, or `Clear`)
   - **Raw Text Input**
3. Select any combination of output document types (`Project Scope Document`, `Risk Register`, `Action Item Report`, `Project Status Report`, `User Stories`, `Completed Work Report`).
4. Click **Generate Documentation**.
5. Switch between **Structured View** and **Markdown Preview**, inspect **Evidence** and **Missing / Conflicting Information** disclosures, copy Markdown, download individual `.md` or `.csv` files, or download the combined Markdown bundle.

---

## 7. Using the Conversational Project Intelligence Assistant

1. Click **Ask AI** (bottom-right floating button) or **Open Project Q&A** on **Overview Dashboard**.
2. In **Knowledge Scope**, either keep **All Indexed Documents** or click specific documents belonging to one project.
3. Ask questions about project status, health, risks, blockers, owners, pending decisions, unresolved issues, milestones, deliverables, or newly uploaded documents.
4. **Multiple-Project Safety:** If documents from multiple distinct projects are present in scope and your question does not name one, the assistant displays a **Multiple Projects Detected** notice asking you to select one project or name it explicitly—preventing silent mixing of unrelated projects.
5. **Follow-ups & Citations:** Follow-up questions stay isolated to the active project scope. Click any citation card or **Inspect Full Evidence** to inspect verbatim excerpts. Unrelated questions return an **Insufficient Evidence** reply without fabricated facts or spurious citations.

---

## 8. Monitoring the Executive Overview Dashboard & Deleting Documents

- Open **Overview Dashboard** for live Backend/ChromaDB readiness badges, document and chunk totals, analysis timestamp, all 6 visual charts, Top 5 Priority Risks, Blockers & Action Item status breakdown, Pending Decisions, and Scope & Milestone summaries. Click **Refresh** at any time to sync with the backend.
- To remove a single obsolete file safely without affecting other indexed files, open **Document Ingestion**, locate the document in **Uploaded Documents**, and click its trash icon. Use **Delete All** only when you intentionally want to clear the entire local ChromaDB collection (requires modal confirmation).
