# System Architecture — AI-Driven Enterprise Project Intelligence & Risk Management Platform

## 1. Overall System Architecture

The platform is a full-stack modular web application combining a **React + Vite + Tailwind CSS** frontend, a **FastAPI + Pydantic** REST API layer, a **Retrieval-Augmented Generation (RAG)** pipeline backed by **Sentence Transformers (`all-MiniLM-L6-v2`)** and persistent **ChromaDB**, specialized **Autonomous Agents** (`ScopeAgent`, `RiskAgent`, `BlockerAgent`, `DocumentationAgent`), a **Project Health Scoring** module, a **Conversational Project Intelligence Assistant**, and an **Executive Overview Dashboard**.

```mermaid
flowchart TB
    subgraph Client["Frontend Layer (React 19 + Vite 8 + Tailwind CSS 4)"]
        UI_Dash["Overview Dashboard & SVG/CSS Charts"]
        UI_Up["Multi-Format Document Upload & Incremental Ingestion"]
        UI_RAG["RAG Knowledge Base & Semantic Search"]
        UI_Agents["Scope / Risk / Blocker / Multi-Agent Pages"]
        UI_Health["Project Health Intelligence"]
        UI_Docs["Documentation Workspace (Markdown & CSV)"]
        UI_Chat["Project Q&A Assistant + Ask AI Drawer"]
    end

    subgraph API["FastAPI REST API Layer (/health, /api/*)"]
        R_Docs["Document Routes (/api/documents/*)"]
        R_RAG["RAG Routes (/api/rag/*)"]
        R_Agents["Agent & Chat Routes (/api/agents/*)"]
    end

    subgraph Core["Intelligence & Persistence Services"]
        Ingest["DocumentIngestionService (PyMuPDF, python-docx, csv, UTF-8)"]
        Chunk["DocumentChunkingService (Boundary-aware chunks)"]
        Embed["SentenceTransformerEmbeddingService (all-MiniLM-L6-v2, 384d)"]
        VStore["ChromaVectorStore (Persistent ChromaDB, cosine HNSW)"]
        RAG["RAGPipelineService (Incremental hash/version management & top-k)"]
        Orch["AgentOrchestratorService (Failure isolation, dedupe, health, docs)"]
        Scope["ScopeAgent"]
        Risk["RiskAgent"]
        Blocker["BlockerAgent"]
        DocGen["DocumentationAgent"]
        ChatSvc["ConversationalAssistantService"]
        ReportStore["AnalysisReportStore (latest_analysis_report.json)"]
    end

    Client -->|HTTP + JSON / Multipart| API
    R_Docs --> Ingest
    R_Docs --> RAG
    R_RAG --> Ingest
    R_RAG --> RAG
    R_Agents --> Orch
    R_Agents --> ReportStore

    RAG --> Chunk
    RAG --> Embed
    RAG --> VStore
    Orch --> RAG
    Orch --> Scope
    Orch --> Risk
    Orch --> Blocker
    Orch --> DocGen
    Orch --> ChatSvc
    ChatSvc --> RAG
    ChatSvc --> Orch
```

---

## 2. Frontend Architecture

Implemented under `frontend/src/`:
- **Shell & State Coordination (`App.jsx`, `Sidebar.jsx`, `Header.jsx`)**:
  - Polls `GET /health`, `GET /api/rag/status`, and `GET /api/agents/status` independently so ChromaDB initialization issues do not misreport FastAPI as offline.
  - Persists & restores `latestReport` via `GET /api/agents/latest-report`.
  - Broadcasts `knowledgeVersion` and `sessionKnowledgeDirty` across `OverviewDashboard`, `DocumentUpload`, `RAGPipeline`, `MultiAgentPage`, `DocumentationWorkspace`, and the persistent `Ask AI` drawer (`AssistantChatPage`) whenever documents are indexed or deleted, refreshing selectors without a page reload.
- **Executive Dashboard (`OverviewDashboard.jsx`, `OverviewAnalytics.jsx`, `dashboardUtils.js`, `dashboardChartUtils.js`)**:
  - Renders Executive Overview pills (Backend status, ChromaDB status, Knowledge Base document & chunk counts, Latest Analysis timestamp, Analysis Outdated banner), KPI StatCards, 6 pure-SVG/CSS analytics visualizations (`RiskSeverityChart`, `HealthAnalysisChart`, `RiskAssessmentMatrix`, `MilestoneProgressChart`, `ActionItemStatusChart`, `BlockerOverviewChart`), Top 5 Risks table (with category, severity, owner, description, evidence), Blockers & Action Item summary (including unassigned blocker counts, action item status breakdown, pending decisions), and Scope & Milestone summary cards.
  - Never fabricates missing scores, statuses, or numeric probability/impact grid cells.
- **Safe Markdown & Evidence Inspection (`SafeMarkdown.jsx`, `EvidenceModal.jsx`)**:
  - Renders assistant replies and documentation previews safely using React JSX nodes without `dangerouslySetInnerHTML`.
  - Opens verbatim source excerpts (`filename`, `chunk_id`, `confidence`/`similarity`) in `EvidenceModal`.

---

## 3. Backend Architecture & FastAPI API Layer

Implemented under `backend/app/`:
- **`main.py`**: Initializes FastAPI (`0.2.0`), configures CORS, mounts `/health`, `/api` (`routes.py`), `/api/rag` (`rag_routes.py`), and `/api/agents` (`agent_routes.py`).
- **Pydantic Schemas (`backend/app/models/`)**: Strictly typed contracts for ingested documents (`IngestedDocument`, `UploadedDocumentItem`), RAG search/index (`IndexDocumentResponse`, `SearchRequest`, `SearchResponse`, `RAGStatusResponse`), agents (`ScopeAnalysisResult`, `RiskAnalysisResult`, `BlockerAnalysisResult`, `ProjectIntelligenceReport`, `HealthScoreBreakdown`), documentation generation (`DocumentationGenerationRequest`, `DocumentationBundleResponse`), and conversational Q&A (`ProjectChatRequest`, `ProjectChatResponse`).

---

## 4. Incremental Ingestion & RAG Data Flow

```mermaid
sequenceDiagram
    actor User
    participant UI as DocumentUpload / RAGPipeline
    participant API as FastAPI (/api/rag/index)
    participant Ingest as DocumentIngestionService
    participant RAG as RAGPipelineService
    participant Chroma as ChromaVectorStore

    User->>UI: Upload PDF / DOCX / CSV / TXT
    UI->>API: POST /api/rag/index (multipart file)
    API->>Ingest: Validate size/signature & extract text + SHA-256 content_hash
    Ingest-->>API: IngestedDocument (content_hash)
    API->>RAG: index_document_with_result(document)
    RAG->>Chroma: list_documents() (check existing filename & content_hash)
    alt Exact duplicate (same filename + hash, or identical content_hash)
        RAG-->>API: duplicate_unchanged (0 new chunks)
    else Existing filename + new content_hash
        RAG->>RAG: Preserve document_id, bump version, chunk & embed first
        RAG->>Chroma: upsert new chunks + delete stale chunk IDs
        RAG-->>API: updated (replaced_previous_version=True)
    else New filename + new content_hash
        RAG->>RAG: Assign deterministic UUID5, chunk & embed
        RAG->>Chroma: upsert chunks (preserves all existing documents)
        RAG-->>API: indexed (incremental addition)
    end
    API-->>UI: 201 IndexDocumentResponse (ingestion_status, total_chunks)
    UI->>UI: Increment knowledgeVersion -> refresh selectors & mark analysis outdated
```

---

## 5. Multi-Agent, Health Scoring, Documentation & Chat Architecture

- **Scope Agent (`ScopeAgent`)**: Extracts explicit project title, objectives, goals, in/out-of-scope boundaries, expected deliverables, milestones, deadlines, responsibilities, and owners with chunk-grounded evidence.
- **Risk Agent (`RiskAgent`)**: Identifies Schedule, Dependency, Budget, Resource, Bottleneck, and Delivery risks, classifies severities, calculates forecast delays against explicit dates, generates mitigations, and links risks to blockers.
- **Blocker Agent (`BlockerAgent`)**: Extracts active blockers, unresolved issues, pending decisions, delayed activities, and action items while filtering completed tasks out of active work and preserving `Unassigned` when no owner exists.
- **Agent Orchestrator (`AgentOrchestratorService`)**:
  - Executes all three agents with per-agent `try/except` failure isolation (`partial_failure`, `errors`).
  - Merges cross-agent evidence provenance and calculates explainable weighted project health using approved weights:
    - **Scope Clarity**: `20%`
    - **Timeline Risk**: `40%`
    - **Blocker Impact**: `40%`
  - Persists successful consolidated reports atomically to `backend/data/latest_analysis_report.json` via `AnalysisReportStore`.
- **Documentation Generation (`DocumentationAgent`)**: Produces structured JSON and formatted Markdown (plus frontend CSV exports) for `scope_document`, `risk_register`, `action_item_report`, `status_report`, `user_stories`, and `completed_work_report`, clearly distinguishing explicit source roles/statuses from derived entries and reporting missing/conflicting evidence.
- **Conversational Assistant (`ConversationalAssistantService`)**: Grounded Q&A over selected or all indexed documents. Detects multi-project ambiguity (refusing silent blending of unrelated projects), isolates follow-up conversation context by project, falls back cleanly on secondary intents when primary entity counts are empty, renders safe Markdown, and returns `insufficient_evidence` with zero fabricated citations when evidence is lacking.
