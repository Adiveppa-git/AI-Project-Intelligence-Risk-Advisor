import React, { useState, useEffect, useCallback } from 'react';
import { 
  Database, 
  Search, 
  Sparkles, 
  FileText, 
  Upload, 
  RefreshCw, 
  AlertCircle, 
  CheckCircle2, 
  Sliders, 
  Maximize2,
  Filter,
} from 'lucide-react';
import Badge from '../components/Badge';
import EvidenceModal from '../components/EvidenceModal';
import { api } from '../services/api';
import { computeDocumentStats } from '../utils/documentUtils';

const QUICK_QUERIES = [
  "What are the main objectives and deliverables of this project?",
  "telemetry pipeline delay and blockers",
  "budget overrun and licensing costs",
  "RBAC gateway milestone and developer constraints",
  "unassigned action items and decisions",
  "data warehouse integration sync owner"
];

export default function RAGPipeline({
  onIndexSuccess,
  onSelectProject,
  knowledgeVersion = 0,
  activeProjectId = null,
  projects = [],
}) {
  const [query, setQuery] = useState('');
  const [topK, setTopK] = useState(3);
  const [scopeOverride, setScopeOverride] = useState(null);
  const [filterSelection, setFilterSelection] = useState(null);
  const [indexedDocs, setIndexedDocs] = useState([]);
  const [projectChunkCount, setProjectChunkCount] = useState(0);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState(null);
  const [status, setStatus] = useState(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [error, setError] = useState(null);
  const [selectedEvidence, setSelectedEvidence] = useState(null);

  // Ingestion state
  const [indexFile, setIndexFile] = useState(null);
  const [indexing, setIndexing] = useState(false);
  const [indexSuccess, setIndexSuccess] = useState(null);

  const selectedProjectScope =
    scopeOverride?.forActiveProject === activeProjectId
      ? scopeOverride.value
      : activeProjectId || 'ALL';
  const effectiveProjectId =
    selectedProjectScope && selectedProjectScope !== 'ALL' ? selectedProjectScope : null;
  const selectedFilter =
    filterSelection?.forScope === selectedProjectScope ? filterSelection.value : 'ALL';
  const activeProjectMeta =
    projects.find((p) => p.project_id === effectiveProjectId) || null;
  const activeScopeLabel = effectiveProjectId
    ? activeProjectMeta?.project_name || effectiveProjectId
    : 'All Indexed Projects';

  const fetchStatus = useCallback(async () => {
    try {
      setLoadingStatus(true);
      const docsPromise = api.getDocuments(
        effectiveProjectId ? { projectId: effectiveProjectId } : {}
      );
      const [statusRes, docsRes] = await Promise.allSettled([
        api.getRAGStatus(),
        docsPromise,
      ]);
      if (statusRes.status === 'fulfilled') {
        setStatus(statusRes.value);
      }
      if (docsRes.status === 'fulfilled') {
        const stats = computeDocumentStats(docsRes.value);
        setIndexedDocs(stats.documents);
        setProjectChunkCount(stats.totalChunks);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingStatus(false);
    }
  }, [effectiveProjectId]);

  useEffect(() => {
    let active = true;
    const docsPromise = api.getDocuments(
      effectiveProjectId ? { projectId: effectiveProjectId } : {}
    );
    Promise.allSettled([api.getRAGStatus(), docsPromise]).then(([statusRes, docsRes]) => {
      if (!active) return;
      if (statusRes.status === 'fulfilled') setStatus(statusRes.value);
      if (docsRes.status === 'fulfilled') {
        const stats = computeDocumentStats(docsRes.value);
        setIndexedDocs(stats.documents);
        setProjectChunkCount(stats.totalChunks);
      }
    });
    return () => {
      active = false;
    };
  }, [effectiveProjectId, knowledgeVersion]);

  const handleSearch = async (searchQuery = query, filter = selectedFilter) => {
    const q = searchQuery.trim();
    if (!q) return;
    try {
      setSearching(true);
      setError(null);
      const payload = {
        query: q,
        top_k: topK,
        ...(effectiveProjectId ? { project_id: effectiveProjectId } : {}),
        ...(filter && filter !== 'ALL' ? { filename: filter } : {}),
      };
      const res = await api.searchRAG(payload);
      setResults(res);
    } catch (err) {
      setError(err.message || 'RAG search failed');
    } finally {
      setSearching(false);
    }
  };

  const handleIndexFile = async () => {
    if (!indexFile) return;
    try {
      setIndexing(true);
      setError(null);
      setIndexSuccess(null);
      const res = await api.indexDocument(indexFile, {
        ...(effectiveProjectId ? { projectId: effectiveProjectId } : {}),
        ...(activeProjectMeta?.project_name ? { projectName: activeProjectMeta.project_name } : {}),
      });
      const docName = res.document?.filename || res.filename || indexFile?.name || 'document';
      const portfolioTotal =
        res.total_chunks ??
        (status?.indexed_chunks ? status.indexed_chunks + res.chunks_created : res.chunks_created);
      setIndexSuccess(
        res.message
          ? `${res.message} Portfolio ChromaDB total: ${portfolioTotal} chunks.`
          : `Successfully indexed ${res.chunks_created} chunks from "${docName}"! Portfolio ChromaDB total: ${portfolioTotal} chunks.`
      );
      setIndexFile(null);
      fetchStatus();
      if (typeof onIndexSuccess === 'function') {
        onIndexSuccess(effectiveProjectId);
      }
    } catch (err) {
      setError(err.message || 'Failed to index file');
    } finally {
      setIndexing(false);
    }
  };

  const getSimilarityBadge = (score) => {
    const num = parseFloat(score);
    if (isNaN(num)) return { label: 'Relevance', variant: 'info' };
    if (num >= 0.50) return { label: `${(num * 100).toFixed(1)}% High Match`, variant: 'low' };
    if (num >= 0.35) return { label: `${(num * 100).toFixed(1)}% Relevant`, variant: 'info' };
    return { label: `${(num * 100).toFixed(1)}% Partial`, variant: 'medium' };
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-[#172638] tracking-tight flex items-center gap-2">
          <Database className="w-6 h-6 text-[#147D70]" />
          RAG Knowledge Base & Vector Retrieval
        </h1>
        <p className="text-sm text-[#334155] mt-1">
          Semantic dense retrieval powered by <strong className="text-[#172638]">ChromaDB</strong> and <strong className="text-[#172638]">sentence-transformers (all-MiniLM-L6-v2)</strong>. Generates 384-dimensional dense vectors to match queries against project documentation via cosine similarity.
        </p>
      </div>

      {/* Vector Store Status & Indexing Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ChromaDB Status Card */}
        <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2">
                <Database className="w-4 h-4 text-[#147D70]" />
                ChromaDB Vector Store
              </h3>
              <button
                onClick={fetchStatus}
                className="text-[#334155] hover:text-[#147D70] transition cursor-pointer"
                title="Refresh Status"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin text-[#147D70]' : ''}`} />
              </button>
            </div>

            <div className="space-y-2 text-xs tabular-nums">
              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[#DCE1DA]">
                <span className="text-[#334155] shrink-0">Active Project Scope</span>
                <span
                  data-testid="rag-active-project-label"
                  className="font-semibold text-[#172638] truncate text-right"
                  title={activeScopeLabel}
                >
                  {activeScopeLabel}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[#DCE1DA]">
                <span className="text-[#334155]">Scope Docs · Chunks</span>
                <span
                  data-testid="rag-project-chunk-count"
                  className="font-mono font-extrabold text-[#0F5D53] text-sm"
                >
                  {indexedDocs.length} docs · {projectChunkCount} chunks
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[#DCE1DA]">
                <span className="text-[#334155]">Portfolio ChromaDB Total</span>
                <span className="font-mono font-bold text-[#172638]">
                  {status?.indexed_chunks ?? 0} chunks ({status?.indexed_documents ?? 0} docs)
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[#DCE1DA]">
                <span className="text-[#334155]">Collection · Model</span>
                <span className="font-mono text-[#147D70] font-semibold">
                  {status?.collection_name || 'project_chunks'} · {status?.embedding_model || 'all-MiniLM-L6-v2'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-[#334155]">Distance Metric</span>
                <span className="font-mono text-[#1E293B]">Cosine Distance (HNSW, 384-dim)</span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[#DCE1DA] flex items-center justify-between">
            <span className="text-xs text-[#334155]">Persistence Directory</span>
            <span className="font-mono text-[11px] text-[#0F5D53] bg-[#F9FAF8] border border-[#DCE1DA] px-2 py-0.5 rounded truncate max-w-[200px]" title={status?.storage_path || 'backend/data/chroma'}>
              {status?.storage_path ? status.storage_path.split('\\').slice(-3).join('/') : 'backend/data/chroma'}
            </span>
          </div>
        </div>

        {/* Ingestion & Chunking Box */}
        <div className="lg:col-span-2 bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2 mb-2">
              <Upload className="w-4 h-4 text-[#147D70]" />
              Index New Document into Knowledge Base
            </h3>
            <p className="text-xs text-[#334155] mb-3">
              Chunks document into boundary-aware segments with sliding overlap, encodes embeddings with <code className="text-[#0F5D53] font-semibold">all-MiniLM-L6-v2</code>, and persists vectors into ChromaDB{effectiveProjectId ? ` for ${activeScopeLabel}` : ''}:
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <input
                type="file"
                accept=".pdf,.docx,.csv,.txt"
                onChange={(e) => setIndexFile(e.target.files[0])}
                className="text-xs text-[#334155] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[#CED5CC] file:text-xs file:font-semibold file:bg-[#F9FAF8] file:text-[#172638] hover:file:bg-[#EFF2EE] cursor-pointer"
              />
              <button
                onClick={handleIndexFile}
                disabled={!indexFile || indexing}
                className="px-4 py-1.5 bg-[#147D70] hover:bg-[#10665B] disabled:opacity-50 text-white font-semibold text-xs rounded-md transition flex items-center gap-1.5 cursor-pointer"
              >
                {indexing ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Chunking & Indexing...
                  </>
                ) : (
                  <>
                    <Database className="w-3.5 h-3.5" />
                    Index File Chunks
                  </>
                )}
              </button>
            </div>
          </div>

          {indexSuccess && (
            <div className="mt-3 p-3 bg-[#ECF5F0] border border-[#A7D7BE] rounded-lg text-[#1E5C40] text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
              <span>{indexSuccess}</span>
            </div>
          )}
        </div>
      </div>

      {/* Semantic Search Interface */}
      <div className="bg-white rounded-lg border border-[#DCE1DA] p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#172638] flex items-center gap-2">
            <Search className="w-5 h-5 text-[#147D70]" />
            Interactive Semantic Search
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {/* Project Scope Selector */}
            {projects.length > 0 && (
              <div className="flex items-center gap-1.5 text-[#334155]">
                <Database className="w-3.5 h-3.5 text-[#147D70]" />
                <span>Project:</span>
                <select
                  data-testid="rag-project-scope-selector"
                  value={selectedProjectScope}
                  onChange={(e) => {
                    const nextScope = e.target.value;
                    setScopeOverride({ forActiveProject: activeProjectId, value: nextScope });
                    setFilterSelection(null);
                    setResults(null);
                    setError(null);
                    if (nextScope !== 'ALL' && typeof onSelectProject === 'function') {
                      onSelectProject(nextScope);
                    }
                  }}
                  className="max-w-[230px] bg-[#F9FAF8] border border-[#CED5CC] rounded-md px-2.5 py-1 text-xs text-[#172638] font-medium focus:ring-1 focus:ring-[#147D70] cursor-pointer"
                >
                  <option value="ALL">All Indexed Documents (Portfolio)</option>
                  {projects.map((p) => (
                    <option key={p.project_id} value={p.project_id}>
                      {p.project_name} ({p.document_count})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Metadata Document Filter */}
            <div className="flex items-center gap-1.5 text-[#334155]">
              <Filter className="w-3.5 h-3.5 text-[#147D70]" />
              <span>File:</span>
              <select
                data-testid="rag-document-filter"
                value={selectedFilter}
                onChange={(e) => {
                  const nextFilter = e.target.value;
                  setFilterSelection({ forScope: selectedProjectScope, value: nextFilter });
                  setResults(null);
                  setError(null);
                  if (query.trim()) handleSearch(query, nextFilter);
                }}
                className="max-w-[220px] bg-[#F9FAF8] border border-[#CED5CC] rounded-md px-2.5 py-1 text-xs text-[#172638] font-medium focus:ring-1 focus:ring-[#147D70] cursor-pointer"
              >
                <option value="ALL">
                  {effectiveProjectId
                    ? `All Project Documents (${indexedDocs.length})`
                    : `All Indexed Documents (${indexedDocs.length})`}
                </option>
                {Array.from(new Set(indexedDocs.map((d) => d.filename).filter(Boolean))).map((fname) => (
                  <option key={fname} value={fname}>
                    {fname}
                  </option>
                ))}
              </select>
            </div>

            {/* Top K Chunks Slider */}
            <div className="flex items-center gap-1.5 text-[#334155]">
              <Sliders className="w-3.5 h-3.5 text-[#147D70]" />
              <span>Top K:</span>
              <span className="font-bold text-[#147D70] font-mono tabular-nums w-4">{topK}</span>
              <input
                type="range"
                min="1"
                max="10"
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                className="w-20 accent-[#147D70] cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Search Input Bar */}
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="Ask a question about deliverables, schedule risks, owners, or blockers..."
              className="w-full pl-10 pr-4 py-2 bg-[#F9FAF8] border border-[#CED5CC] rounded-lg text-sm text-[#172638] placeholder:text-[#64748B] focus:outline-hidden focus:ring-2 focus:ring-[#147D70] focus:bg-white transition"
            />
          </div>
          <button
            onClick={() => handleSearch()}
            disabled={searching || !query.trim()}
            className="px-4 py-2 bg-[#147D70] hover:bg-[#10665B] disabled:opacity-50 text-white font-semibold text-sm rounded-lg transition shadow-xs flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            {searching ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Retrieving...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Semantic Search
              </>
            )}
          </button>
        </div>

        {/* Suggested Queries */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-[#334155] font-semibold">Try asking:</span>
          {QUICK_QUERIES.map((q, i) => (
            <button
              key={i}
              onClick={() => {
                setQuery(q);
                handleSearch(q);
              }}
              className="text-xs bg-[#F9FAF8] hover:bg-[#E7F4F2] hover:text-[#0F5D53] hover:border-[#A7D7BE] text-[#1E293B] px-2.5 py-1 rounded-md border border-[#DCE1DA] transition cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3.5 bg-[#FDF1F0] border border-[#E8AEAA] rounded-lg text-[#991B1B] text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Search Results Display */}
      {results && (
        <div className="bg-white rounded-lg border border-[#DCE1DA] p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#DCE1DA]">
            <div>
              <h3 className="font-bold text-[#172638] text-sm">
                Retrieved Context Results ({results.results?.length || 0} chunks)
              </h3>
              <p className="text-xs text-[#334155] mt-0.5">
                Query: <span className="italic font-semibold text-[#172638]">"{results.query}"</span>
                <span className="ml-2 text-[#0F5D53] font-semibold">• Scope: {activeScopeLabel}</span>
                {selectedFilter !== 'ALL' && (
                  <span className="ml-2 text-[#147D70] font-semibold">• File: {selectedFilter}</span>
                )}
              </p>
            </div>
            <Badge variant="info" size="xs">MiniLM-L6-v2 Embeddings</Badge>
          </div>

          {results.results?.length === 0 ? (
            <div className="text-center py-8 text-[#334155] text-sm">
              No matching chunks found for the current query and filter.
            </div>
          ) : (
            <div className="space-y-3">
              {results.results?.map((item, idx) => {
                const simValue = item.similarity !== undefined ? item.similarity : (1 - item.distance);
                const simBadge = getSimilarityBadge(simValue);
                const docName = item.filename || item.metadata?.filename || 'Document';
                const chunkNum = item.chunk_index !== undefined ? item.chunk_index + 1 : idx + 1;

                return (
                  <div
                    key={item.chunk_id || idx}
                    className="p-4 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] hover:border-[#147D70]/55 transition-all space-y-2 group"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5">
                        <span className="w-6 h-6 rounded-md bg-[#E7F4F2] border border-[#A7D7BE] text-[#0F5D53] font-bold flex items-center justify-center text-xs tabular-nums">
                          #{idx + 1}
                        </span>
                        
                        {/* Filename & Chunk Index */}
                        <div className="flex items-center gap-1.5 font-bold text-[#172638]">
                          <FileText className="w-3.5 h-3.5 text-[#147D70] shrink-0" />
                          <span>{docName}</span>
                          <span className="font-mono text-[#334155] text-xs font-normal">
                            (Chunk #{chunkNum})
                          </span>
                        </div>

                        {/* Chunk ID Pill */}
                        <span 
                          className="font-mono text-[11px] text-[#334155] bg-white border border-[#DCE1DA] px-1.5 py-0.5 rounded truncate max-w-[120px]"
                          title={`Chunk ID: ${item.chunk_id}`}
                        >
                          ID: {item.chunk_id ? `${item.chunk_id.slice(0, 8)}...` : `idx-${idx}`}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right tabular-nums">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[#334155] text-xs">Similarity:</span>
                            <strong className="text-[#0F5D53] font-mono text-xs">{simValue.toFixed(4)}</strong>
                            <Badge variant={simBadge.variant} size="xs">{simBadge.label}</Badge>
                          </div>
                          {item.distance !== undefined && (
                            <span className="text-[11px] text-[#475569] font-mono block">
                              Cosine Distance: {item.distance.toFixed(4)}
                            </span>
                          )}
                        </div>

                        <button
                          onClick={() => setSelectedEvidence({
                            title: `${docName} (Chunk #${chunkNum})`,
                            evidence: item.text,
                            confidence: simValue.toFixed(4),
                            source: `${docName} • Chunk ID: ${item.chunk_id || 'ChromaDB'}`
                          })}
                          className="text-[#172638] hover:text-[#147D70] flex items-center gap-1 font-semibold text-xs px-2.5 py-1 rounded bg-white border border-[#CED5CC] hover:border-[#147D70]/60 transition cursor-pointer"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                          Inspect Chunk
                        </button>
                      </div>
                    </div>

                    <p className="text-[13px] text-[#1E293B] font-sans leading-relaxed whitespace-pre-wrap select-text pl-8">
                      {item.text}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Evidence Modal */}
      <EvidenceModal
        isOpen={!!selectedEvidence}
        onClose={() => setSelectedEvidence(null)}
        title={selectedEvidence?.title}
        evidence={selectedEvidence?.evidence}
        confidence={selectedEvidence?.confidence}
        source={selectedEvidence?.source}
      />
    </div>
  );
}
