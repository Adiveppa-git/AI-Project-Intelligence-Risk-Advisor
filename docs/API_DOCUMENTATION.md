# API Documentation — AI Project Intelligence & Risk Advisor

Generated strictly from the implemented FastAPI routers ([routes.py](../backend/app/api/routes.py), [rag_routes.py](../backend/app/api/rag_routes.py), [agent_routes.py](../backend/app/api/agent_routes.py), [main.py](../backend/app/main.py)) and Pydantic models under `backend/app/models/`.

- **Base URL:** `http://127.0.0.1:8000`
- **Authentication:** None required (local development & evaluation server; do not expose directly on untrusted public networks without an API gateway).
- **Content Types:** `application/json` for JSON endpoints; `multipart/form-data` (`file`) for document upload/indexing endpoints.

---

## 1. Health Endpoint

### `GET /health`
Verifies FastAPI service connectivity independently of ChromaDB initialization.

- **Response (`200 OK`):**
  ```json
  { "status": "ok" }
  ```

---

## 2. Document Ingestion & Management Endpoints (`/api/documents*`)

### `POST /api/documents/upload`
Parses and validates a `.pdf`, `.docx`, `.csv`, or `.txt` file without writing to ChromaDB.

- **Request:** `multipart/form-data` with `file` (`<= 10 MB` default limit).
- **Response (`201 Created`):** `IngestedDocument` (`document_id`, `filename`, `file_type`, `file_size_bytes`, `text`, `uploaded_at`, `content_hash`, `version`, `character_count`, `word_count`, `line_count`, `preview`).
- **Errors:**
  - `413 Payload Too Large`: Exceeds size limit.
  - `415 Unsupported Media Type`: Extension not in `.pdf`, `.docx`, `.csv`, `.txt`.
  - `422 Unprocessable Entity`: Empty file, invalid file signature, corrupted archive, or no extractable text.

### `GET /api/documents`
Lists unique documents currently indexed in ChromaDB along with totals and version metadata.

- **Response (`200 OK`):** `UploadedDocumentsResponse`
  ```json
  {
    "documents": [
      {
        "document_id": "uuid",
        "filename": "project_proposal.txt",
        "file_type": "txt",
        "file_size_bytes": 2415,
        "uploaded_at": "2026-12-06T12:00:00+00:00",
        "chunk_count": 3,
        "status": "Indexed",
        "content_hash": "sha256...",
        "version": 1
      }
    ],
    "total_documents": 1,
    "total_chunks": 3
  }
  ```
- **Errors:** `503 Service Unavailable` when ChromaDB fails.

### `DELETE /api/documents/{document_id}`
Deletes a single indexed document and all its ChromaDB chunks without affecting other documents.

- **Response (`200 OK`):**
  ```json
  { "document_id": "...", "deleted": true, "deleted_chunks": 3 }
  ```
- **Errors:** `422` (empty `document_id`), `404` (`document_id` not found), `503` (storage failure).

### `DELETE /api/documents/all`
Deletes every indexed document and chunk from ChromaDB.

- **Response (`200 OK`):** `{ "deleted": true, "partial_failure": false, "deleted_documents": N, "deleted_chunks": M, "failed_documents": [], "remaining_chunks": 0 }`
- **Errors:** `503` / `500` on storage failure.

---

## 3. RAG Pipeline Endpoints (`/api/rag*`)

### `POST /api/rag/index`
Validates, extracts, hashes (`SHA-256`), chunks, embeds (`all-MiniLM-L6-v2`), and incrementally indexes a document in ChromaDB.

- **Request:** `multipart/form-data` with `file`.
- **Duplicate & Update Policies:**
  - Identical content (`same filename + hash` or identical `content_hash`) → `ingestion_status: "duplicate_unchanged"`, `duplicate_detected: true`, zero duplicate chunks added.
  - Updated content for existing filename → preserves `document_id`, increments `version`, replaces stale chunks atomically, `ingestion_status: "updated"`, `replaced_previous_version: true`.
  - New document → `ingestion_status: "indexed"`, preserves all existing documents.
- **Response (`201 Created`):** `IndexDocumentResponse` (`document`, `chunks_created`, `vectors_stored`, `embedding_model`, `total_chunks`, `ingestion_status`, `duplicate_detected`, `replaced_previous_version`, `previous_version`, `message`).
- **Errors:** `413`, `415`, `422` (validation), `503` (`EmbeddingError` / `VectorStoreError`).

### `POST /api/rag/search`
Executes semantic similarity search over indexed chunks.

- **Request Body (`SearchRequest`):**
  ```json
  {
    "query": "telemetry pipeline blockers",
    "top_k": 5,
    "document_id": null,
    "filename": null
  }
  ```
  - `query`: string (`1..4000` chars, non-empty)
  - `top_k`: integer (`1..20`, default `5`)
- **Response (`200 OK`):** `SearchResponse` (`query`, `results[]` with `chunk_id`, `document_id`, `chunk_index`, `filename`, `text`, `metadata`, `distance`, `similarity`).
- **Errors:** `422` (empty query / invalid `top_k`), `503` (`EmbeddingError` / `VectorStoreError`).

### `GET /api/rag/status`
Reports ChromaDB readiness and counts.

- **Response (`200 OK`):** `RAGStatusResponse` (`status`, `collection_name`, `indexed_chunks`, `indexed_documents`, `last_updated_at`, `embedding_model`, `embedding_model_loaded`, `persistent_storage`, `storage_path`, `checked_at`).
- **Errors:** `503` (`VectorStoreError`).

### `GET /api/rag/documents` & `DELETE /api/rag/documents/{document_id}`
Mirror `/api/documents` and `/api/documents/{document_id}` under the `/api/rag` prefix for backward compatibility.

---

## 4. Autonomous Agents, Health Scoring, Documentation & Chat (`/api/agents*`)

### `POST /api/agents/analyze-scope`
### `POST /api/agents/detect-risks`
### `POST /api/agents/identify-blockers`
Execute individual Milestone 2 agents over raw `text` or indexed ChromaDB documents (`document_id`, `filename`, `query`, `top_k` `1..50`).

- **Request (`AgentAnalysisRequest`):** `{ "query": "...", "text": "...", "top_k": 10, "document_id": null, "filename": null }`
- **Responses (`200 OK`):** `ScopeAnalysisResult`, `RiskAnalysisResult`, `BlockerAnalysisResult`.
- **Errors:** `500 Internal Server Error` (sanitized message without stack trace).

### `POST /api/agents/analyze-project`
Runs all three agents with failure isolation, synthesizes cross-agent evidence, computes explainable health scoring (`Scope Clarity 20%`, `Timeline Risk 40%`, `Blocker Impact 40%`), and persists the report to `backend/data/latest_analysis_report.json`.

- **Request (`MultiAgentAnalysisRequest`):** `{ "query": "...", "text": "...", "document_ids": ["..."], "top_k": 15, "filename": null }`
- **Response (`200 OK`):** `ProjectIntelligenceReport` (`project_title`, `executive_summary`, `overall_health_score`, `project_health`, `health_breakdown`, `scope_and_deliverables`, `risk_and_forecasting`, `blockers_and_actions`, `key_recommendations`, `sources_analyzed`, `generated_at`).
- **Errors:** `500 Internal Server Error` if analysis or report persistence fails.

### `GET /api/agents/latest-report`
Returns the last saved `ProjectIntelligenceReport`, or `null` when no analysis has been run yet (never triggers re-analysis).

- **Errors:** `503 Service Unavailable` if persisted file cannot be read (`AnalysisReportStoreError`).

### `GET /api/agents/status`
Returns `AgentStatusResponse` (`status`, `available_agents`, `vector_store_chunks`, `embedding_model`, `orchestrator_ready`, `rag_available`).

### `POST /api/agents/generate-documentation`
Generates structured JSON + Markdown project documentation (`scope`, `risk_register`, `action_items`, `status_report`, `user_stories`, `completed_work`).

- **Request (`DocumentationGenerationRequest`):**
  - Provide exactly one input source: `report` (existing `ProjectIntelligenceReport`), `text`, `document_id`, or `document_ids`.
  - Optional `document_types`: non-empty subset of `["scope", "risk_register", "action_items", "status_report", "user_stories", "completed_work"]`.
- **Response (`200 OK`):** `DocumentationBundleResponse` (`bundle_id`, `generated_at`, `project_title`, `sources_analyzed`, `scope_document`, `risk_register`, `action_item_report`, `status_report`, `user_stories`, `completed_work_report`, `conflicting_evidence`, `missing_information`, `partial_failures`).
- **Errors:** `422 Unprocessable Entity` (empty/contradictory inputs), `500`.

### `POST /api/agents/chat`
Conversational Project Intelligence Q&A grounded strictly in ChromaDB chunks and multi-agent outputs.

- **Request (`ProjectChatRequest`):**
  ```json
  {
    "question": "What is the overall status of Enterprise Cloud Analytics Platform (ECAP)?",
    "conversation_history": [],
    "document_id": null,
    "document_ids": [],
    "top_k": 8,
    "text": null,
    "filename": null
  }
  ```
- **Response (`200 OK`):** `ProjectChatResponse` (`answer`, `intent`, `has_sufficient_evidence`, `confidence`, `resolved_query`, `citations`, `sources_analyzed`, `follow_up_suggestions`, `project_title`, `detected_projects`).
- **Errors:** `422 Unprocessable Entity` (blank `question` or `document_id`/`document_ids`), `503 Service Unavailable` (`EmbeddingError` / `VectorStoreError`), `500`.
