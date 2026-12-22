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
        <h1 className="text-2xl font-bold text-[#172638] tracking-tight flex items-center gap-2">
          <Workflow className="w-6 h-6 text-[#147D70]" />
          Technical Architecture & System Design
        </h1>
        <p className="text-sm text-[#334155] mt-1">
          High-level and low-level technical design of the <strong className="text-[#172638]">AI-Driven Enterprise Project Intelligence & Risk Management Platform</strong>. Documents ingestion mechanisms, dense vector representations, agent decomposition, and data models.
        </p>
      </div>

      {/* Navigation Pills */}
      <div className="flex flex-wrap gap-2 border-b border-[#DCE1DA] pb-3">
        <button
          onClick={() => setActiveSection('pipeline')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
            activeSection === 'pipeline'
              ? 'bg-[#147D70] text-white shadow-xs'
              : 'bg-white text-[#1E293B] hover:bg-[#EFF2EE] border border-[#DCE1DA]'
          }`}
        >
          1. End-to-End Pipeline
        </button>
        <button
          onClick={() => setActiveSection('ingestion')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
            activeSection === 'ingestion'
              ? 'bg-[#147D70] text-white shadow-xs'
              : 'bg-white text-[#1E293B] hover:bg-[#EFF2EE] border border-[#DCE1DA]'
          }`}
        >
          2. Document Ingestion & RAG
        </button>
        <button
          onClick={() => setActiveSection('agents')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
            activeSection === 'agents'
              ? 'bg-[#147D70] text-white shadow-xs'
              : 'bg-white text-[#1E293B] hover:bg-[#EFF2EE] border border-[#DCE1DA]'
          }`}
        >
          3. Multi-Agent Orchestration
        </button>
        <button
          onClick={() => setActiveSection('models')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
            activeSection === 'models'
              ? 'bg-[#147D70] text-white shadow-xs'
              : 'bg-white text-[#1E293B] hover:bg-[#EFF2EE] border border-[#DCE1DA]'
          }`}
        >
          4. Data Models & API Schemas
        </button>
      </div>

      {/* Section 1: End-to-End Pipeline */}
      {activeSection === 'pipeline' && (
        <div className="space-y-6">
          <div className="bg-white rounded-lg border border-[#DCE1DA] p-6 shadow-sm space-y-4">
            <h3 className="font-bold text-[#172638] text-base flex items-center gap-2">
              <Layers className="w-5 h-5 text-[#147D70]" />
              Unified Architectural Blueprint
            </h3>
            <p className="text-xs text-[#334155] leading-relaxed">
              The platform connects enterprise document sources to autonomous reasoning agents via a low-latency RAG vector store and a FastAPI microservice backend:
            </p>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-2">
              <div className="p-4 rounded-lg border border-[#BFDBFE] border-t-[3px] border-t-[#2563EB] bg-[#EFF6FB]/75 text-xs space-y-2">
                <span className="w-6 h-6 rounded-md bg-[#2563EB] text-white font-bold flex items-center justify-center text-xs tabular-nums">1</span>
                <h4 className="font-bold text-[#172638]">Document Ingestion</h4>
                <p className="text-[#1E293B] leading-relaxed text-xs">
                  PDF (PyMuPDF), DOCX (python-docx), CSV (csv.reader), TXT. Extracts normalized text, SHA-256 hash, size, char count, and metadata.
                </p>
              </div>

              <div className="p-4 rounded-lg border border-[#A7D7BE] border-t-[3px] border-t-[#147D70] bg-[#E7F4F2]/75 text-xs space-y-2">
                <span className="w-6 h-6 rounded-md bg-[#147D70] text-white font-bold flex items-center justify-center text-xs tabular-nums">2</span>
                <h4 className="font-bold text-[#172638]">Dense Embedding & RAG</h4>
                <p className="text-[#1E293B] leading-relaxed text-xs">
                  Chunked at 1000 chars (150 overlap). Encoded with <code className="text-[#0F5D53] font-semibold">all-MiniLM-L6-v2</code> into ChromaDB vector index.
                </p>
              </div>

              <div className="p-4 rounded-lg border border-[#CED5CC] border-t-[3px] border-t-[#172638] bg-[#F9FAF8] text-xs space-y-2">
                <span className="w-6 h-6 rounded-md bg-[#172638] text-white font-bold flex items-center justify-center text-xs tabular-nums">3</span>
                <h4 className="font-bold text-[#172638]">Orchestrated Agent Analysis</h4>
                <p className="text-[#1E293B] leading-relaxed text-xs">
                  Scope, Blocker, and Risk (with scope context) agents run in sequence with per-agent failure isolation and fallbacks.
                </p>
              </div>

              <div className="p-4 rounded-lg border border-[#A7D7BE] border-t-[3px] border-t-[#059669] bg-[#ECF5F0]/75 text-xs space-y-2">
                <span className="w-6 h-6 rounded-md bg-[#059669] text-white font-bold flex items-center justify-center text-xs tabular-nums">4</span>
                <h4 className="font-bold text-[#172638]">Synthesis & Dashboard</h4>
                <p className="text-[#1E293B] leading-relaxed text-xs">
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
          <div className="bg-white rounded-lg border border-[#DCE1DA] p-6 shadow-sm space-y-4">
            <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2">
              <Database className="w-4 h-4 text-[#147D70]" />
              Document Processing & Vector Search Details
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-[#F9FAF8] rounded-lg border border-[#DCE1DA] space-y-2">
                <h4 className="font-bold text-[#172638]">Chunking & Token Strategy</h4>
                <p className="text-[#1E293B] leading-relaxed text-xs">
                  Documents are split into boundary-aware chunks of <strong className="text-[#172638]">1000 characters</strong> with a <strong className="text-[#172638]">150 character overlap</strong>. This preserves complete logical records across lines, sentences, and deliverables without diluting semantic meaning.
                </p>
                <div className="font-mono text-xs bg-[#EFF2EE] border border-[#DCE1DA] p-2.5 rounded text-[#0F5D53] font-medium">
                  chunk_size = 1000 | chunk_overlap = 150<br />
                  prefer boundaries: \n\n → \n → sentence → space
                </div>
              </div>

              <div className="p-4 bg-[#F9FAF8] rounded-lg border border-[#DCE1DA] space-y-2">
                <h4 className="font-bold text-[#172638]">Vector Embeddings (all-MiniLM-L6-v2)</h4>
                <p className="text-[#1E293B] leading-relaxed text-xs">
                  384-dimensional normalized vectors produced on CPU by <code className="text-[#0F5D53] font-semibold">sentence-transformers/all-MiniLM-L6-v2</code>. Cosine distance queries rank indexed chunks against user and agent queries.
                </p>
                <div className="font-mono text-xs bg-[#EFF2EE] border border-[#DCE1DA] p-2.5 rounded text-[#0F5D53] font-medium">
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
          <div className="bg-white rounded-lg border border-[#DCE1DA] p-6 shadow-sm space-y-4">
            <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#147D70]" />
              Multi-Agent Orchestrator Architecture
            </h3>

            <div className="space-y-3 text-xs">
              <div className="p-4 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] space-y-1.5">
                <div className="flex items-center justify-between font-bold text-[#172638]">
                  <span>1. Scope & Deliverable Extraction Agent</span>
                  <Badge variant="info" size="xs">Deterministic Parsing</Badge>
                </div>
                <p className="text-[#1E293B] text-xs">
                  Extracts project title, goals, in/out scope items, and authoritative deliverables. Cross-references team responsibility clauses to correlate owners to their exact original deliverable names.
                </p>
              </div>

              <div className="p-4 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] space-y-1.5">
                <div className="flex items-center justify-between font-bold text-[#172638]">
                  <span>2. Risk Detection & Delivery Forecasting Agent</span>
                  <Badge variant="medium" size="xs">6-Category Classifier</Badge>
                </div>
                <p className="text-[#1E293B] text-xs">
                  Classifies individual risks into Schedule, Budget, Dependency, Resource, Bottleneck, or Delivery categories. Extracts Probability × Impact scores when present and generates schedule delivery forecasts.
                </p>
              </div>

              <div className="p-4 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] space-y-1.5">
                <div className="flex items-center justify-between font-bold text-[#172638]">
                  <span>3. Blocker & Action Item Agent</span>
                  <Badge variant="high" size="xs">Owner & Decision Tracker</Badge>
                </div>
                <p className="text-[#1E293B] text-xs">
                  Extracts active blockers with severity and impact, pending decisions with designated decision-makers, unresolved questions, delayed activities, and unassigned action item alerts.
                </p>
              </div>

              <div className="p-4 rounded-lg border border-[#A7D7BE] border-l-[3px] border-l-[#147D70] bg-[#E7F4F2]/75 space-y-1.5">
                <div className="flex items-center justify-between font-bold text-[#172638]">
                  <span>4. Multi-Agent Orchestrator & Health Calculator</span>
                  <Badge variant="low" size="xs">Failure Isolation & Scoring</Badge>
                </div>
                <p className="text-[#1E293B] text-xs">
                  Runs Scope, Blocker, and Risk (with scope context) agents with per-agent <code className="text-[#0F5D53] font-semibold">try/except</code> failure isolation; on exception, populates fallback structures and sets <code className="text-[#0F5D53] font-semibold">has_partial_failures = True</code>. Calculates weighted health (20% Scope Clarity, 40% Timeline Risk, 40% Blocker Impact; zero-floor clamped per dimension, rounded and clamped to [10, 99]).
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Section 4: Data Models */}
      {activeSection === 'models' && (
        <div className="space-y-4">
          <div className="bg-white rounded-lg border border-[#DCE1DA] p-6 shadow-sm space-y-4">
            <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2">
              <Code className="w-4 h-4 text-[#059669]" />
              API Endpoints &amp; Request/Response Contracts
            </h3>

            <div className="overflow-x-auto text-xs border border-[#DCE1DA] rounded-md bg-white">
              <table className="w-full text-left">
                <thead className="bg-[#EFF2EE]">
                  <tr className="border-b border-[#DCE1DA] text-[#1E293B] font-bold uppercase text-xs">
                    <th className="py-2.5 px-3">Method</th>
                    <th className="py-2.5 px-3">Endpoint Route</th>
                    <th className="py-2.5 px-3">Request Contract</th>
                    <th className="py-2.5 px-3">Response Contract</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE1DA] font-mono text-xs">
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#059669] font-bold">GET</td>
                    <td className="py-2 px-3 text-[#172638]">/health</td>
                    <td className="py-2 px-3 text-[#475569]">-</td>
                    <td className="py-2 px-3 text-[#1E293B]">JSON (status, embedding_model_loaded, vector_store_initialized)</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#147D70] font-bold">POST</td>
                    <td className="py-2 px-3 text-[#172638]">/api/documents/upload</td>
                    <td className="py-2 px-3 text-[#1E293B]">FormData (file: UploadFile)</td>
                    <td className="py-2 px-3 text-[#1E293B]">IngestedDocument</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#059669] font-bold">GET</td>
                    <td className="py-2 px-3 text-[#172638]">/api/documents</td>
                    <td className="py-2 px-3 text-[#475569]">-</td>
                    <td className="py-2 px-3 text-[#1E293B]">UploadedDocumentsResponse</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#DC2626] font-bold">DELETE</td>
                    <td className="py-2 px-3 text-[#172638]">/api/documents/all</td>
                    <td className="py-2 px-3 text-[#475569]">-</td>
                    <td className="py-2 px-3 text-[#1E293B]">JSON (deleted, partial_failure, deleted_count, ...)</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#DC2626] font-bold">DELETE</td>
                    <td className="py-2 px-3 text-[#172638]">/api/documents/&#123;document_id&#125;</td>
                    <td className="py-2 px-3 text-[#475569]">Path Param (document_id)</td>
                    <td className="py-2 px-3 text-[#1E293B]">JSON (document_id, deleted, deleted_chunks)</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#147D70] font-bold">POST</td>
                    <td className="py-2 px-3 text-[#172638]">/api/rag/index</td>
                    <td className="py-2 px-3 text-[#1E293B]">FormData (file: UploadFile)</td>
                    <td className="py-2 px-3 text-[#1E293B]">IndexDocumentResponse</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#147D70] font-bold">POST</td>
                    <td className="py-2 px-3 text-[#172638]">/api/rag/search</td>
                    <td className="py-2 px-3 text-[#1E293B]">SearchRequest</td>
                    <td className="py-2 px-3 text-[#1E293B]">SearchResponse</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#059669] font-bold">GET</td>
                    <td className="py-2 px-3 text-[#172638]">/api/rag/status</td>
                    <td className="py-2 px-3 text-[#475569]">-</td>
                    <td className="py-2 px-3 text-[#1E293B]">RAGStatusResponse</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#059669] font-bold">GET</td>
                    <td className="py-2 px-3 text-[#172638]">/api/rag/documents</td>
                    <td className="py-2 px-3 text-[#475569]">-</td>
                    <td className="py-2 px-3 text-[#1E293B]">UploadedDocumentsResponse</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#DC2626] font-bold">DELETE</td>
                    <td className="py-2 px-3 text-[#172638]">/api/rag/documents/&#123;document_id&#125;</td>
                    <td className="py-2 px-3 text-[#475569]">Path Param (document_id)</td>
                    <td className="py-2 px-3 text-[#1E293B]">JSON (document_id, deleted, deleted_chunks)</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#147D70] font-bold">POST</td>
                    <td className="py-2 px-3 text-[#172638]">/api/agents/analyze-scope</td>
                    <td className="py-2 px-3 text-[#1E293B]">AgentAnalysisRequest</td>
                    <td className="py-2 px-3 text-[#1E293B]">ScopeAnalysisResult</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#147D70] font-bold">POST</td>
                    <td className="py-2 px-3 text-[#172638]">/api/agents/detect-risks</td>
                    <td className="py-2 px-3 text-[#1E293B]">AgentAnalysisRequest</td>
                    <td className="py-2 px-3 text-[#1E293B]">RiskAnalysisResult</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#147D70] font-bold">POST</td>
                    <td className="py-2 px-3 text-[#172638]">/api/agents/identify-blockers</td>
                    <td className="py-2 px-3 text-[#1E293B]">AgentAnalysisRequest</td>
                    <td className="py-2 px-3 text-[#1E293B]">BlockerAnalysisResult</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#147D70] font-bold">POST</td>
                    <td className="py-2 px-3 text-[#172638]">/api/agents/analyze-project</td>
                    <td className="py-2 px-3 text-[#1E293B]">MultiAgentAnalysisRequest</td>
                    <td className="py-2 px-3 text-[#1E293B]">ProjectIntelligenceReport</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#059669] font-bold">GET</td>
                    <td className="py-2 px-3 text-[#172638]">/api/agents/latest-report</td>
                    <td className="py-2 px-3 text-[#475569]">-</td>
                    <td className="py-2 px-3 text-[#1E293B]">ProjectIntelligenceReport | null</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#147D70] font-bold">POST</td>
                    <td className="py-2 px-3 text-[#172638]">/api/agents/generate-documentation</td>
                    <td className="py-2 px-3 text-[#1E293B]">DocumentationGenerationRequest</td>
                    <td className="py-2 px-3 text-[#1E293B]">DocumentationBundleResponse</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#147D70] font-bold">POST</td>
                    <td className="py-2 px-3 text-[#172638]">/api/agents/chat</td>
                    <td className="py-2 px-3 text-[#1E293B]">ProjectChatRequest</td>
                    <td className="py-2 px-3 text-[#1E293B]">ProjectChatResponse</td>
                  </tr>
                  <tr className="hover:bg-[#F9FAF8]">
                    <td className="py-2 px-3 text-[#059669] font-bold">GET</td>
                    <td className="py-2 px-3 text-[#172638]">/api/agents/status</td>
                    <td className="py-2 px-3 text-[#475569]">-</td>
                    <td className="py-2 px-3 text-[#1E293B]">AgentStatusResponse</td>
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
