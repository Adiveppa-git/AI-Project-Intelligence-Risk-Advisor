import React, { useState } from 'react';
import { 
  Layers, 
  Database, 
  Bot, 
  Workflow, 
  Code,
} from 'lucide-react';
import Badge from '../components/Badge';

export default function ArchitectureOverview() {
  const [activeSection, setActiveSection] = useState('pipeline');

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <Workflow className="w-6 h-6 text-indigo-600" />
          Technical Architecture & System Design
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          High-level and low-level technical design of the <strong>AI-Driven Enterprise Project Intelligence & Risk Management Platform</strong>. Documents ingestion mechanisms, dense vector representations, agent decomposition, and data models.
        </p>
      </div>

      {/* Navigation Pills */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          onClick={() => setActiveSection('pipeline')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
            activeSection === 'pipeline'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          1. End-to-End Pipeline
        </button>
        <button
          onClick={() => setActiveSection('ingestion')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
            activeSection === 'ingestion'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          2. Document Ingestion & RAG
        </button>
        <button
          onClick={() => setActiveSection('agents')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
            activeSection === 'agents'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          3. Multi-Agent Orchestration
        </button>
        <button
          onClick={() => setActiveSection('models')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
            activeSection === 'models'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          4. Data Models & API Schemas
        </button>
      </div>

      {/* Section 1: End-to-End Pipeline */}
      {activeSection === 'pipeline' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <Layers className="w-5 h-5 text-indigo-600" />
              Unified Architectural Blueprint
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              The platform connects enterprise document sources to autonomous reasoning agents via a low-latency RAG vector store and a FastAPI microservice backend:
            </p>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-2">
              <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/40 text-xs space-y-2">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-xs">1</span>
                <h4 className="font-bold text-blue-900">Document Ingestion</h4>
                <p className="text-slate-600 leading-relaxed text-[11px]">
                  PDF (PyMuPDF), DOCX (python-docx), CSV (csv.reader), TXT. Extracts normalized text, SHA-256 hash, size, char count, and metadata.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/40 text-xs space-y-2">
                <span className="w-6 h-6 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center text-xs">2</span>
                <h4 className="font-bold text-indigo-900">Dense Embedding & RAG</h4>
                <p className="text-slate-600 leading-relaxed text-[11px]">
                  Chunked at 1000 chars (150 overlap). Encoded with <code>all-MiniLM-L6-v2</code> into ChromaDB vector index.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-purple-200 bg-purple-50/40 text-xs space-y-2">
                <span className="w-6 h-6 rounded-full bg-purple-600 text-white font-bold flex items-center justify-center text-xs">3</span>
                <h4 className="font-bold text-purple-900">Orchestrated Agent Analysis</h4>
                <p className="text-slate-600 leading-relaxed text-[11px]">
                  Scope, Blocker, and Risk (with scope context) agents run in sequence with per-agent failure isolation and fallbacks.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 text-xs space-y-2">
                <span className="w-6 h-6 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center text-xs">4</span>
                <h4 className="font-bold text-emerald-900">Synthesis & Dashboard</h4>
                <p className="text-slate-600 leading-relaxed text-[11px]">
                  Weighted health scoring (10–99), executive summary, prioritized recommendations, and interactive React UI.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Section 2: Ingestion & RAG */}
      {activeSection === 'ingestion' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <Database className="w-4 h-4 text-indigo-600" />
              Document Processing & Vector Search Details
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <h4 className="font-bold text-slate-800">Chunking & Token Strategy</h4>
                <p className="text-slate-600 leading-relaxed text-[11px]">
                  Documents are split into boundary-aware chunks of <strong>1000 characters</strong> with a <strong>150 character overlap</strong>. This preserves complete logical records across lines, sentences, and deliverables without diluting semantic meaning.
                </p>
                <div className="font-mono text-[10px] bg-slate-200/70 p-2 rounded text-slate-700">
                  chunk_size = 1000 | chunk_overlap = 150<br />
                  prefer boundaries: \n\n → \n → sentence → space
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <h4 className="font-bold text-slate-800">Vector Embeddings (all-MiniLM-L6-v2)</h4>
                <p className="text-slate-600 leading-relaxed text-[11px]">
                  384-dimensional normalized vectors produced on CPU by <code>sentence-transformers/all-MiniLM-L6-v2</code>. Cosine distance queries rank indexed chunks against user and agent queries.
                </p>
                <div className="font-mono text-[10px] bg-slate-200/70 p-2 rounded text-slate-700">
                  hnsw:space = "cosine" | dim = 384 (normalized)<br />
                  similarity = clamp(1.0 - distance, -1.0, 1.0)
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Section 3: Agents */}
      {activeSection === 'agents' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <Bot className="w-4 h-4 text-purple-600" />
              Multi-Agent Orchestrator Architecture
            </h3>

            <div className="space-y-3 text-xs">
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span>1. Scope & Deliverable Extraction Agent</span>
                  <Badge variant="info" size="xs">Deterministic Parsing</Badge>
                </div>
                <p className="text-slate-600 text-[11px]">
                  Extracts project title, goals, in/out scope items, and authoritative deliverables. Cross-references team responsibility clauses to correlate owners to their exact original deliverable names.
                </p>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span>2. Risk Detection & Delivery Forecasting Agent</span>
                  <Badge variant="medium" size="xs">6-Category Classifier</Badge>
                </div>
                <p className="text-slate-600 text-[11px]">
                  Classifies individual risks into Schedule, Budget, Dependency, Resource, Bottleneck, or Delivery categories. Extracts Probability × Impact scores when present and generates schedule delivery forecasts.
                </p>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span>3. Blocker & Action Item Agent</span>
                  <Badge variant="high" size="xs">Owner & Decision Tracker</Badge>
                </div>
                <p className="text-slate-600 text-[11px]">
                  Extracts active blockers with severity and impact, pending decisions with designated decision-makers, unresolved questions, delayed activities, and unassigned action item alerts.
                </p>
              </div>

              <div className="p-4 rounded-lg border border-purple-200 bg-purple-50/50 space-y-1.5">
                <div className="flex items-center justify-between font-bold text-purple-900">
                  <span>4. Multi-Agent Orchestrator & Health Calculator</span>
                  <Badge variant="low" size="xs">Failure Isolation & Scoring</Badge>
                </div>
                <p className="text-slate-700 text-[11px]">
                  Runs Scope, Blocker, and Risk (with scope context) agents with per-agent <code>try/except</code> failure isolation; on exception, populates fallback structures and sets <code>has_partial_failures = True</code>. Calculates weighted health (20% Scope Clarity, 40% Timeline Risk, 40% Blocker Impact; zero-floor clamped per dimension, rounded and clamped to [10, 99]).
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Section 4: Data Models */}
      {activeSection === 'models' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <Code className="w-4 h-4 text-emerald-600" />
              API Endpoints &amp; Request/Response Contracts
            </h3>

            <div className="overflow-x-auto text-xs">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 font-semibold uppercase text-[10px]">
                    <th className="py-2 px-3">Method</th>
                    <th className="py-2 px-3">Endpoint Route</th>
                    <th className="py-2 px-3">Request Contract</th>
                    <th className="py-2 px-3">Response Contract</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                  <tr>
                    <td className="py-2 px-3 text-emerald-600 font-bold">GET</td>
                    <td className="py-2 px-3">/health</td>
                    <td className="py-2 px-3 text-slate-400">-</td>
                    <td className="py-2 px-3 text-slate-700">JSON (status, embedding_model_loaded, vector_store_initialized)</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-blue-600 font-bold">POST</td>
                    <td className="py-2 px-3">/api/documents/upload</td>
                    <td className="py-2 px-3 text-slate-700">FormData (file: UploadFile)</td>
                    <td className="py-2 px-3 text-slate-700">IngestedDocument</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-emerald-600 font-bold">GET</td>
                    <td className="py-2 px-3">/api/documents</td>
                    <td className="py-2 px-3 text-slate-400">-</td>
                    <td className="py-2 px-3 text-slate-700">UploadedDocumentsResponse</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-rose-600 font-bold">DELETE</td>
                    <td className="py-2 px-3">/api/documents/all</td>
                    <td className="py-2 px-3 text-slate-400">-</td>
                    <td className="py-2 px-3 text-slate-700">JSON (deleted, partial_failure, deleted_count, ...)</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-rose-600 font-bold">DELETE</td>
                    <td className="py-2 px-3">/api/documents/&#123;document_id&#125;</td>
                    <td className="py-2 px-3 text-slate-400">Path Param (document_id)</td>
                    <td className="py-2 px-3 text-slate-700">JSON (document_id, deleted, deleted_chunks)</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-blue-600 font-bold">POST</td>
                    <td className="py-2 px-3">/api/rag/index</td>
                    <td className="py-2 px-3 text-slate-700">FormData (file: UploadFile)</td>
                    <td className="py-2 px-3 text-slate-700">IndexDocumentResponse</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-blue-600 font-bold">POST</td>
                    <td className="py-2 px-3">/api/rag/search</td>
                    <td className="py-2 px-3 text-slate-700">SearchRequest</td>
                    <td className="py-2 px-3 text-slate-700">SearchResponse</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-emerald-600 font-bold">GET</td>
                    <td className="py-2 px-3">/api/rag/status</td>
                    <td className="py-2 px-3 text-slate-400">-</td>
                    <td className="py-2 px-3 text-slate-700">RAGStatusResponse</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-emerald-600 font-bold">GET</td>
                    <td className="py-2 px-3">/api/rag/documents</td>
                    <td className="py-2 px-3 text-slate-400">-</td>
                    <td className="py-2 px-3 text-slate-700">UploadedDocumentsResponse</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-rose-600 font-bold">DELETE</td>
                    <td className="py-2 px-3">/api/rag/documents/&#123;document_id&#125;</td>
                    <td className="py-2 px-3 text-slate-400">Path Param (document_id)</td>
                    <td className="py-2 px-3 text-slate-700">JSON (document_id, deleted, deleted_chunks)</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-blue-600 font-bold">POST</td>
                    <td className="py-2 px-3">/api/agents/analyze-scope</td>
                    <td className="py-2 px-3 text-slate-700">AgentAnalysisRequest</td>
                    <td className="py-2 px-3 text-slate-700">ScopeAnalysisResult</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-blue-600 font-bold">POST</td>
                    <td className="py-2 px-3">/api/agents/detect-risks</td>
                    <td className="py-2 px-3 text-slate-700">AgentAnalysisRequest</td>
                    <td className="py-2 px-3 text-slate-700">RiskAnalysisResult</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-blue-600 font-bold">POST</td>
                    <td className="py-2 px-3">/api/agents/identify-blockers</td>
                    <td className="py-2 px-3 text-slate-700">AgentAnalysisRequest</td>
                    <td className="py-2 px-3 text-slate-700">BlockerAnalysisResult</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-blue-600 font-bold">POST</td>
                    <td className="py-2 px-3">/api/agents/analyze-project</td>
                    <td className="py-2 px-3 text-slate-700">MultiAgentAnalysisRequest</td>
                    <td className="py-2 px-3 text-slate-700">ProjectIntelligenceReport</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-emerald-600 font-bold">GET</td>
                    <td className="py-2 px-3">/api/agents/latest-report</td>
                    <td className="py-2 px-3 text-slate-400">-</td>
                    <td className="py-2 px-3 text-slate-700">ProjectIntelligenceReport | null</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-blue-600 font-bold">POST</td>
                    <td className="py-2 px-3">/api/agents/generate-documentation</td>
                    <td className="py-2 px-3 text-slate-700">DocumentationGenerationRequest</td>
                    <td className="py-2 px-3 text-slate-700">DocumentationBundleResponse</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-blue-600 font-bold">POST</td>
                    <td className="py-2 px-3">/api/agents/chat</td>
                    <td className="py-2 px-3 text-slate-700">ProjectChatRequest</td>
                    <td className="py-2 px-3 text-slate-700">ProjectChatResponse</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-emerald-600 font-bold">GET</td>
                    <td className="py-2 px-3">/api/agents/status</td>
                    <td className="py-2 px-3 text-slate-400">-</td>
                    <td className="py-2 px-3 text-slate-700">AgentStatusResponse</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
