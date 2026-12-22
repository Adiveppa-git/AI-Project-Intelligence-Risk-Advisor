import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertOctagon,
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Database,
  Download,
  FileCheck2,
  FileText,
  FolderOpen,
  Layers,
  ListChecks,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
  User,
} from 'lucide-react';
import Badge from '../components/Badge';
import EvidenceModal from '../components/EvidenceModal';
import HealthBreakdownSection from '../components/HealthBreakdownSection';
import DocumentationCard from '../components/documentation/DocumentationCard';
import DocumentationEvidence, { EvidenceTrigger } from '../components/documentation/DocumentationEvidence';
import { api } from '../services/api';
import { SAMPLE_DATASETS } from '../services/sampleData';
import { computeDocumentStats } from '../utils/documentUtils';
import { getFileFormatBadge } from '../utils/evidenceProvenance';
import { getClassificationStyle } from '../utils/healthBreakdownUtils';
import { getAssigneeName, renderSafeText } from '../utils/safeRender';
import {
  DOCUMENT_TYPE_OPTIONS,
  DEFAULT_DOCUMENT_TYPES,
  buildActionItemsCsv,
  buildCompletedWorkCsv,
  buildDocumentationPayload,
  buildRiskRegisterCsv,
  buildUserStoriesCsv,
  combineDocumentsMarkdown,
  copyMarkdownText,
  countGeneratedDocuments,
  downloadMarkdownFile,
  extractValidDocumentIds,
  reconcileSelectedDocIds,
  resolveDocumentId,
  sanitizeApiError,
  toggleSelectedDocId,
} from '../utils/documentationUtils';

const OWNER_SOURCE_LABELS = {
  explicit_source: 'Explicit source',
  linked_blocker: 'Derived (linked blocker)',
  explicit_deliverable: 'Derived (deliverable)',
  explicit_milestone: 'Derived (milestone)',
  unassigned: 'Unassigned',
};

function formatSourceStatusLabel(status) {
  const raw = typeof status === 'string' ? status.trim() : '';
  if (!raw || raw.toLowerCase() === 'unknown') {
    return 'Not specified';
  }
  return raw;
}

function isPastDueNonCompleted(dateStr, statusStr, referenceDateIso) {
  const cleanDate = typeof dateStr === 'string' ? dateStr.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return false;
  const lowStatus = typeof statusStr === 'string' ? statusStr.trim().toLowerCase() : '';
  if (lowStatus === 'completed') return false;
  const refIso = referenceDateIso || new Date().toISOString().slice(0, 10);
  return cleanDate < refIso;
}

export default function DocumentationWorkspace({
  latestReport = null,
  preloadedText = '',
  onNavigate,
  entryView = 'workspace',
  knowledgeVersion = 0,
  activeProjectId = null,
}) {
  // Source selection state ('existing_report' | 'uploaded_documents' | 'raw_text')
  const [sourceMode, setSourceMode] = useState(
    latestReport ? 'existing_report' : 'uploaded_documents'
  );
  const [selectedDocTypes, setSelectedDocTypes] = useState(DEFAULT_DOCUMENT_TYPES);

  // Uploaded documents mode state
  const [uploadedDocs, setUploadedDocs] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [docsError, setDocsError] = useState(null);
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [topK, setTopK] = useState(15);
  const [docQuery, setDocQuery] = useState('');

  // Raw text mode state
  const [rawText, setRawText] = useState(preloadedText || '');
  const [rawFilename, setRawFilename] = useState('');

  // Generation & output state (bundle is preserved if a later submission fails)
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState(null);
  const [bundle, setBundle] = useState(null);
  const [successInfo, setSuccessInfo] = useState(null);

  // Export feedback state
  const [combinedCopyState, setCombinedCopyState] = useState(null);
  const [combinedDownloadState, setCombinedDownloadState] = useState(null);
  const [exportError, setExportError] = useState(null);

  // Evidence inspection modal
  const [modalState, setModalState] = useState({
    isOpen: false,
    evidence: [],
    title: 'Supporting Document Evidence',
    filename: null,
  });

  const fetchUploadedDocs = useCallback(async () => {
    try {
      setLoadingDocs(true);
      setDocsError(null);
      const res = await api.getDocuments(activeProjectId ? { projectId: activeProjectId } : {});
      const stats = computeDocumentStats(res);
      setUploadedDocs(stats.documents);
      setSelectedDocIds((prev) => reconcileSelectedDocIds(prev, stats.documents));
    } catch (err) {
      setDocsError(sanitizeApiError(err));
    } finally {
      setLoadingDocs(false);
    }
  }, [activeProjectId]);

  useEffect(() => {
    let active = true;
    api
      .getDocuments(activeProjectId ? { projectId: activeProjectId } : {})
      .then((res) => {
        if (!active) return;
        const stats = computeDocumentStats(res);
        setUploadedDocs(stats.documents);
        setSelectedDocIds((prev) => reconcileSelectedDocIds(prev, stats.documents));
        setDocsError(null);
      })
      .catch((err) => {
        if (!active) return;
        setDocsError(sanitizeApiError(err));
      });
    return () => {
      active = false;
    };
  }, [activeProjectId]);

  useEffect(() => {
    if (knowledgeVersion <= 0) return;
    const timer = setTimeout(() => {
      fetchUploadedDocs();
    }, 0);
    return () => clearTimeout(timer);
  }, [knowledgeVersion, fetchUploadedDocs]);

  const handleToggleDocId = (docId) => {
    const normalizedId = typeof docId === 'string' ? docId.trim() : String(docId || '').trim();
    if (!normalizedId) return;
    setError(null);
    setSelectedDocIds((prev) => toggleSelectedDocId(prev, normalizedId));
  };

  const handleToggleDocType = (typeId) => {
    setError(null);
    setSelectedDocTypes((prev) =>
      prev.includes(typeId) ? prev.filter((t) => t !== typeId) : [...prev, typeId]
    );
  };

  const handleSelectSourceMode = (nextMode) => {
    if (nextMode === sourceMode) return;
    setSourceMode(nextMode);
    setError(null);
    setBundle(null);
    setSuccessInfo(null);
  };

  const handleOpenEvidence = (evidence, title, fallbackFilename = null) => {
    setModalState({
      isOpen: true,
      evidence: Array.isArray(evidence) ? evidence : evidence ? [evidence] : [],
      title: title || 'Supporting Document Evidence',
      filename: fallbackFilename,
    });
  };

  const handleGenerate = async () => {
    if (generating) return;

    const built = buildDocumentationPayload({
      mode: sourceMode,
      report: latestReport,
      selectedDocIds: normalizedSelectedDocIds,
      text: rawText,
      filename: rawFilename,
      topK,
      query: docQuery,
      documentTypes: selectedDocTypes,
    });

    if (!built.valid) {
      setError(built.error);
      setSuccessInfo(null);
      return;
    }

    try {
      setGenerating(true);
      setError(null);
      setSuccessInfo(null);
      const finalPayload =
        sourceMode === 'uploaded_documents' && activeProjectId
          ? { ...built.payload, project_id: activeProjectId }
          : built.payload;
      const response = await api.generateDocumentation(finalPayload);
      setBundle(response);
      setSuccessInfo({
        bundleId: response.bundle_id,
        count: countGeneratedDocuments(response),
        generatedAt: response.generated_at,
      });
    } catch (err) {
      // Preserve any previously generated bundle while showing clean error guidance
      setSuccessInfo(null);
      setError(sanitizeApiError(err));
    } finally {
      setGenerating(false);
    }
  };

  const combinedMarkdown = combineDocumentsMarkdown(bundle);
  const projectSlug = (bundle?.project_title || 'project')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'project';

  const handleCopyAll = async () => {
    const res = await copyMarkdownText(combinedMarkdown);
    if (res.ok) {
      setCombinedCopyState('copied');
      setExportError(null);
      setTimeout(() => setCombinedCopyState(null), 2200);
    } else {
      setExportError(res.error);
    }
  };

  const handleDownloadAll = () => {
    const res = downloadMarkdownFile(`${projectSlug}_documentation_bundle.md`, combinedMarkdown);
    if (res.ok) {
      setCombinedDownloadState('downloaded');
      setExportError(null);
      setTimeout(() => setCombinedDownloadState(null), 2200);
    } else {
      setExportError(res.error);
    }
  };

  const normalizedSelectedDocIds = extractValidDocumentIds(
    selectedDocIds.map((id) => ({ document_id: id }))
  ).filter((id) => uploadedDocs.length === 0 || uploadedDocs.some((d) => resolveDocumentId(d) === id));

  const validationPreview = buildDocumentationPayload({
    mode: sourceMode,
    report: latestReport,
    selectedDocIds: normalizedSelectedDocIds,
    text: rawText,
    filename: rawFilename,
    topK,
    query: docQuery,
    documentTypes: selectedDocTypes,
  });

  const [fallbackDateIso] = useState(() => new Date().toISOString().slice(0, 10));
  const scopeDoc = bundle?.scope_document || null;
  const riskDoc = bundle?.risk_register || null;
  const actionDoc = bundle?.action_item_report || null;
  const statusDoc = bundle?.status_report || null;
  const userStoriesDoc = bundle?.user_stories || null;
  const completedWorkDoc = bundle?.completed_work_report || null;
  const assessmentDateIso =
    typeof bundle?.generated_at === 'string' && /^\d{4}-\d{2}-\d{2}/.test(bundle.generated_at)
      ? bundle.generated_at.slice(0, 10)
      : fallbackDateIso;

  return (
    <div className="space-y-6" data-testid="documentation-workspace-page">
      {/* A. Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#172638] tracking-tight flex items-center gap-2.5">
            <FileText className="w-6 h-6 text-[#147D70]" />
            <span>
              {entryView === 'generate' ? 'Documentation Generation' : 'Documentation Workspace'}
            </span>
          </h1>
          <p className="text-sm text-[#334155] mt-1">
            {entryView === 'generate'
              ? 'Select an analyzed report, indexed documents, or raw text to synthesize evidence-grounded project deliverables.'
              : 'Generate structured, evidence-grounded project documents from your analyzed project data.'}
          </p>
        </div>

        {successInfo && (
          <div
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#ECF5F0] border border-[#A7D7BE] text-xs font-semibold text-[#1E5C40] shrink-0"
            data-testid="generation-success-indicator"
          >
            <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
            <span>
              Generated {successInfo.count} document{successInfo.count === 1 ? '' : 's'}
            </span>
          </div>
        )}
      </div>

      {/* Configuration Card: Source Mode + Document Type Selection + Generate Button */}
      <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 sm:p-6 shadow-sm space-y-6">
        {/* B. Source Selection */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#172638]">
              1. Select Documentation Source
            </h2>
            <span className="text-xs text-[#334155]">
              Choose one source mode per generation request
            </span>
          </div>

          {/* Source Mode Selector Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => handleSelectSourceMode('existing_report')}
              className={`p-3.5 rounded-lg border text-left transition-all cursor-pointer ${
                sourceMode === 'existing_report'
                  ? 'border-[#147D70] bg-[#E7F4F2]/75 ring-1 ring-[#147D70]/35'
                  : 'border-[#DCE1DA] bg-[#F9FAF8] hover:bg-[#EFF2EE] hover:border-[#147D70]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#172638] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#147D70]" />
                  Existing Project Analysis
                </span>
                {latestReport ? (
                  <Badge variant="success" size="sm">Ready</Badge>
                ) : (
                  <Badge variant="secondary" size="sm">None yet</Badge>
                )}
              </div>
              <p className="text-xs text-[#334155] mt-1 leading-snug">
                Reuse an existing Multi-Agent Intelligence Report without rerunning agents.
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleSelectSourceMode('uploaded_documents')}
              className={`p-3.5 rounded-lg border text-left transition-all cursor-pointer ${
                sourceMode === 'uploaded_documents'
                  ? 'border-[#147D70] bg-[#E7F4F2]/75 ring-1 ring-[#147D70]/35'
                  : 'border-[#DCE1DA] bg-[#F9FAF8] hover:bg-[#EFF2EE] hover:border-[#147D70]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#172638] flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-[#147D70]" />
                  Uploaded Documents
                </span>
                <Badge variant="primary" size="sm" data-testid="uploaded-docs-selected-count">
                  {normalizedSelectedDocIds.length}/{uploadedDocs.length}
                </Badge>
              </div>
              <p className="text-xs text-[#334155] mt-1 leading-snug">
                Select one or multiple indexed RAG documents (charters, notes, CSV tasks).
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleSelectSourceMode('raw_text')}
              className={`p-3.5 rounded-lg border text-left transition-all cursor-pointer ${
                sourceMode === 'raw_text'
                  ? 'border-[#147D70] bg-[#E7F4F2]/75 ring-1 ring-[#147D70]/35'
                  : 'border-[#DCE1DA] bg-[#F9FAF8] hover:bg-[#EFF2EE] hover:border-[#147D70]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#172638] flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#147D70]" />
                  Raw Text Input
                </span>
                <Badge variant="secondary" size="sm">Direct</Badge>
              </div>
              <p className="text-xs text-[#334155] mt-1 leading-snug">
                Paste project charter, risk logs, or CSV tasks directly for live synthesis.
              </p>
            </button>
          </div>

          {/* Mode-specific Source Controls */}
          {sourceMode === 'existing_report' && (
            <div className="p-4 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8]">
              {latestReport ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[#172638]">
                        {latestReport.project_title || 'Analyzed Project Report'}
                      </span>
                      <Badge variant={latestReport.project_health || 'Healthy'} size="sm">
                        {latestReport.project_health} ({latestReport.overall_health_score}/100)
                      </Badge>
                    </div>
                    <p className="text-xs text-[#334155]">
                      Sources: {latestReport.sources_analyzed?.join(', ') || 'Direct text analysis'} · Will synthesize directly from this report without rerunning agents.
                    </p>
                  </div>
                  {typeof onNavigate === 'function' && (
                    <button
                      type="button"
                      onClick={() => onNavigate('orchestrator')}
                      className="text-xs font-semibold text-[#147D70] hover:text-[#10665B] shrink-0 cursor-pointer"
                    >
                      View in Orchestrator
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex items-start gap-2.5 text-[#1E293B]">
                    <AlertCircle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-[#172638]">
                        No active Multi-Agent Analysis report found in this session.
                      </p>
                      <p className="text-xs text-[#334155] mt-0.5">
                        Run an analysis in Multi-Agent Analysis first, or switch to Uploaded Documents / Raw Text.
                      </p>
                    </div>
                  </div>
                  {typeof onNavigate === 'function' && (
                    <button
                      type="button"
                      onClick={() => onNavigate('orchestrator')}
                      className="px-3 py-1.5 rounded-md bg-[#147D70] hover:bg-[#10665B] text-white text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      Go to Multi-Agent Analysis
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {sourceMode === 'uploaded_documents' && (
            <div className="p-4 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#172638]">
                  Indexed Knowledge Base Documents ({uploadedDocs.length})
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {uploadedDocs.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setSelectedDocIds(extractValidDocumentIds(uploadedDocs));
                        }}
                        data-testid="select-all-docs-btn"
                        className="text-xs font-semibold text-[#147D70] hover:text-[#10665B] cursor-pointer"
                      >
                        Select All ({uploadedDocs.length})
                      </button>
                      <span className="text-[#CBD5E1]">|</span>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setSelectedDocIds([]);
                        }}
                        data-testid="clear-docs-btn"
                        className="text-xs font-semibold text-[#334155] hover:text-[#172638] cursor-pointer"
                      >
                        Clear
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={fetchUploadedDocs}
                    disabled={loadingDocs}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#CED5CC] bg-white hover:bg-[#EFF2EE] text-xs font-semibold text-[#172638] cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 text-[#147D70] ${loadingDocs ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>
              </div>

              {docsError && (
                <div className="p-2.5 rounded-lg bg-[#FDF1F0] border border-[#E8AEAA] text-xs text-[#991B1B] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
                  <span>{docsError}</span>
                </div>
              )}

              {loadingDocs && uploadedDocs.length === 0 ? (
                <p className="text-xs text-[#334155] py-3">Loading indexed documents...</p>
              ) : uploadedDocs.length === 0 ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 text-xs text-[#334155]">
                  <div className="flex items-center gap-2">
                    <FolderOpen className="w-4 h-4 text-[#147D70]" />
                    <span>No indexed documents are currently available in ChromaDB.</span>
                  </div>
                  {typeof onNavigate === 'function' && (
                    <button
                      type="button"
                      onClick={() => onNavigate('upload')}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[#CED5CC] hover:bg-[#EFF2EE] text-xs font-semibold text-[#172638] cursor-pointer"
                    >
                      Upload & Index Documents
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-52 overflow-y-auto pr-1">
                  {uploadedDocs.map((doc, idx) => {
                    const docId = resolveDocumentId(doc);
                    const inputId = `doc-source-checkbox-${docId || idx}`;
                    const isChecked = Boolean(docId) && normalizedSelectedDocIds.includes(docId);
                    const formatBadge = getFileFormatBadge(doc.filename);
                    return (
                      <label
                        key={docId || `${doc.filename || 'doc'}-${idx}`}
                        htmlFor={inputId}
                        data-testid={`doc-option-${docId || idx}`}
                        className={`flex items-start gap-2.5 p-2.5 rounded-md border text-xs cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-[#E7F4F2] border-[#147D70] shadow-xs'
                            : 'bg-white border-[#DCE1DA] hover:bg-[#EFF2EE]'
                        }`}
                      >
                        <input
                          id={inputId}
                          type="checkbox"
                          checked={isChecked}
                          disabled={!docId}
                          onChange={() => handleToggleDocId(docId)}
                          data-testid={`doc-checkbox-${docId || idx}`}
                          className="mt-0.5 accent-[#147D70] cursor-pointer"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-[#172638] truncate" title={doc.filename}>
                              {doc.filename}
                            </span>
                            {formatBadge && (
                              <span className={`text-[9px] font-mono font-bold px-1 py-0.2 rounded border uppercase ${formatBadge.color}`}>
                                {formatBadge.ext}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#334155] font-mono truncate mt-0.5">
                            {doc.chunk_count ?? 0} chunks · {docId ? `${docId.slice(0, 8)}...` : 'No ID'}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#334155] mb-1">
                    Optional Focus Query
                  </label>
                  <input
                    type="text"
                    value={docQuery}
                    onChange={(e) => setDocQuery(e.target.value)}
                    placeholder="e.g., Extract deliverables, milestones, schedule risks, and completed CSV tasks"
                    className="w-full px-3 py-1.5 rounded-md border border-[#CED5CC] bg-white text-xs text-[#172638] placeholder:text-[#64748B] focus:outline-hidden focus:ring-2 focus:ring-[#147D70]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">
                    Retrieval Chunks (top_k): <span className="font-mono font-bold text-[#147D70]">{topK}</span>
                  </label>
                  <input
                    type="range"
                    min="1"
                    max="30"
                    value={topK}
                    onChange={(e) => setTopK(Number(e.target.value))}
                    className="w-full accent-[#147D70] cursor-pointer mt-1.5"
                  />
                </div>
              </div>
            </div>
          )}

          {sourceMode === 'raw_text' && (
            <div className="p-4 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                  <label htmlFor="raw-filename-input" className="text-xs font-semibold text-[#334155] shrink-0">
                    Optional Filename:
                  </label>
                  <input
                    id="raw-filename-input"
                    type="text"
                    value={rawFilename}
                    onChange={(e) => setRawFilename(e.target.value)}
                    placeholder="e.g., project_charter.txt"
                    className="px-2.5 py-1 rounded-md border border-[#CED5CC] bg-white text-xs font-mono text-[#172638] placeholder:text-[#64748B] focus:outline-hidden focus:ring-2 focus:ring-[#147D70] max-w-xs w-full"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-[#334155]">Load input text:</span>
                  {SAMPLE_DATASETS.slice(0, 3).map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => {
                        setRawText(sample.text);
                        setRawFilename(sample.filename);
                        setError(null);
                      }}
                      className="px-2.5 py-1 rounded bg-white border border-[#CED5CC] hover:bg-[#E7F4F2] hover:text-[#0F5D53] hover:border-[#A7D7BE] text-xs font-semibold text-[#1E293B] cursor-pointer"
                    >
                      {sample.format}
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={6}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Paste project proposal, meeting notes, status updates, or CSV task lines..."
                className="w-full p-3.5 rounded-lg border border-[#CED5CC] bg-white text-xs font-mono text-[#172638] placeholder:text-[#64748B] focus:outline-hidden focus:ring-2 focus:ring-[#147D70] leading-relaxed"
              />
            </div>
          )}
        </div>

        {/* C. Document Type Selection */}
        <div className="space-y-3 pt-2 border-t border-[#DCE1DA]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#172638]">
              2. Select Documents to Generate ({selectedDocTypes.length}/{DOCUMENT_TYPE_OPTIONS.length})
            </h2>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setSelectedDocTypes(DEFAULT_DOCUMENT_TYPES)}
                className="font-semibold text-[#147D70] hover:text-[#10665B] cursor-pointer"
              >
                Select All Three
              </button>
              <span className="text-[#CBD5E1]">|</span>
              <button
                type="button"
                onClick={() => setSelectedDocTypes([])}
                className="font-semibold text-[#334155] hover:text-[#172638] cursor-pointer"
              >
                Clear All
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {DOCUMENT_TYPE_OPTIONS.map((opt) => {
              const checked = selectedDocTypes.includes(opt.id);
              return (
                <label
                  key={opt.id}
                  data-testid={`doc-type-option-${opt.id}`}
                  className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-all ${
                    checked
                      ? 'border-[#147D70] bg-[#E7F4F2]/75 shadow-xs'
                      : 'border-[#DCE1DA] bg-[#F9FAF8] hover:bg-[#EFF2EE]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleToggleDocType(opt.id)}
                    className="mt-0.5 accent-[#147D70] cursor-pointer"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#172638]">{opt.label}</div>
                    <p className="text-xs text-[#334155] mt-0.5 leading-snug">
                      {opt.description}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>

          {selectedDocTypes.length === 0 && (
            <p className="text-xs text-[#A83832] font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Select at least one document type to enable generation.</span>
            </p>
          )}
        </div>

        {/* D. Generate Documentation Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#DCE1DA]">
          <div className="text-xs text-[#334155]">
            {!validationPreview.valid ? (
              <span className="text-[#8F5D0D] font-medium">{validationPreview.error}</span>
            ) : (
              <span>
                Ready to synthesize{' '}
                <strong className="text-[#172638]">{selectedDocTypes.length}</strong>{' '}
                document{selectedDocTypes.length === 1 ? '' : 's'} via{' '}
                <span className="font-mono font-semibold text-[#147D70]">
                  {sourceMode.replace('_', ' ')}
                </span>
                .
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating || !validationPreview.valid}
            data-testid="generate-documentation-btn"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#147D70] hover:bg-[#10665B] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer shrink-0"
          >
            {generating ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Generating Documentation...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Generate Documentation</span>
              </>
            )}
          </button>
        </div>

        {error && (
          <div
            className="p-3.5 rounded-lg bg-[#FDF1F0] border border-[#E8AEAA] text-xs text-[#991B1B] flex items-start gap-2"
            role="alert"
            data-testid="documentation-error-alert"
          >
            <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Generated Documents Workspace Output */}
      {bundle && (
        <div className="space-y-6" data-testid="documentation-bundle-results">
          {/* Bundle Metadata & Combined Markdown Export Strip */}
          <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-[#172638]">
                  {bundle.project_title || 'Project Documentation Bundle'}
                </h2>
                <Badge variant="primary" size="sm">
                  {countGeneratedDocuments(bundle)} Generated
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#334155]">
                <span>Sources analyzed:</span>
                {Array.isArray(bundle.sources_analyzed) && bundle.sources_analyzed.length > 0 ? (
                  bundle.sources_analyzed.map((src, idx) => (
                    <Badge key={idx} variant="secondary" size="sm">
                      {src}
                    </Badge>
                  ))
                ) : (
                  <span className="italic text-[#475569]">None reported</span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyAll}
                disabled={!combinedMarkdown}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#CED5CC] bg-[#F9FAF8] hover:bg-[#EFF2EE] disabled:opacity-50 text-xs font-semibold text-[#172638] cursor-pointer"
              >
                {combinedCopyState === 'copied' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#059669]" />
                    <span className="text-[#1E5C40]">Copied Combined MD</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#147D70]" />
                    <span>Copy All Markdown</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadAll}
                disabled={!combinedMarkdown}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#147D70] hover:bg-[#10665B] disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
              >
                {combinedDownloadState === 'downloaded' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#A7F3D0]" />
                    <span>Downloaded Bundle</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Combined .md</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {exportError && (
            <div className="p-3 rounded-lg bg-[#FDF1F0] border border-[#E8AEAA] text-xs text-[#991B1B] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
              <span>{exportError}</span>
            </div>
          )}

          {/* Evidence Conflicts, Missing Info & Partial Failures */}
          <DocumentationEvidence
            conflictingEvidence={bundle.conflicting_evidence}
            missingInformation={bundle.missing_information}
            partialFailures={bundle.partial_failures}
            onInspectEvidence={handleOpenEvidence}
          />

          {/* 1. Project Scope Document */}
          {scopeDoc && (
            <DocumentationCard
              docKey="scope"
              title="Project Scope Document"
              subtitle={
                scopeDoc.start_date !== 'Not specified' || scopeDoc.end_date !== 'Not specified'
                  ? `Project Start/End (Explicit): ${scopeDoc.start_date || 'Not specified'} to ${scopeDoc.end_date || 'Not specified'}`
                  : scopeDoc.deliverable_milestone_date_range && scopeDoc.deliverable_milestone_date_range !== 'Not specified'
                  ? `Project Start/End: Not specified in source · Deliverable/Milestone Dates: ${scopeDoc.deliverable_milestone_date_range}`
                  : 'Project Start/End: Not specified in source'
              }
              icon={Target}
              accentClass="bg-[#EFF6FB] text-[#1D4ED8] border-[#BFDBFE]"
              badge={
                <Badge variant="low" size="sm">
                  {(scopeDoc.deliverables || []).length} Deliverables
                </Badge>
              }
              markdown={scopeDoc.markdown}
              downloadFilename={`${projectSlug}_project_scope.md`}
              missingInformation={scopeDoc.missing_information}
            >
              <div className="space-y-5 text-xs">
                {/* Explicit Project-Level Dates vs Deliverable/Milestone Target Window */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#334155] block">
                      Project-Level Start / End Dates (Explicit in Source)
                    </span>
                    <div className="font-mono font-bold text-[#172638]">
                      {scopeDoc.start_date || 'Not specified'} to {scopeDoc.end_date || 'Not specified'}
                    </div>
                    <p className="text-xs text-[#334155]">
                      {scopeDoc.start_date === 'Not specified' || scopeDoc.end_date === 'Not specified'
                        ? 'Explicit project start/end dates omitted from source (kept as Not specified, never inferred).'
                        : 'Explicitly confirmed in source charter.'}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-md border border-[#A7D7BE] bg-[#E7F4F2]/75 space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F5D53] block">
                      Deliverable &amp; Milestone Target Window
                    </span>
                    <div className="font-mono font-bold text-[#172638]">
                      {scopeDoc.deliverable_milestone_date_range || 'Not specified'}
                    </div>
                    <p className="text-xs text-[#1E293B]">
                      {scopeDoc.deliverable_milestone_date_range && scopeDoc.deliverable_milestone_date_range !== 'Not specified'
                        ? 'Span across extracted deliverable deadlines & milestone target dates (distinct from project start/end).'
                        : 'No deliverable or milestone target dates extracted.'}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Objectives */}
                  <TraceStatementList
                    title="Objectives"
                    items={scopeDoc.objectives}
                    emptyMessage="No project objectives were extracted from source documents."
                    onInspect={handleOpenEvidence}
                  />
                  {/* Goals */}
                  <TraceStatementList
                    title="Goals"
                    items={scopeDoc.goals}
                    emptyMessage="No project goals were extracted from source documents."
                    onInspect={handleOpenEvidence}
                  />
                  {/* In-Scope */}
                  <TraceStatementList
                    title="In-Scope Boundaries"
                    items={scopeDoc.in_scope}
                    emptyMessage="No in-scope boundaries specified in source documents."
                    onInspect={handleOpenEvidence}
                  />
                  {/* Out-of-Scope */}
                  <TraceStatementList
                    title="Out-of-Scope Exclusions"
                    items={scopeDoc.out_of_scope}
                    emptyMessage="No out-of-scope exclusions specified in source documents."
                    onInspect={handleOpenEvidence}
                  />
                </div>

                {/* Deliverables */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#334155]">
                    Deliverables ({(scopeDoc.deliverables || []).length})
                  </h3>
                  {scopeDoc.deliverables?.length > 0 ? (
                    <div className="overflow-x-auto rounded-lg border border-[#DCE1DA]">
                      <table className="min-w-full divide-y divide-[#DCE1DA] text-xs">
                        <thead className="bg-[#EFF2EE]">
                          <tr>
                            <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">ID</th>
                            <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Deliverable</th>
                            <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Owner</th>
                            <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Deadline</th>
                            <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Source Status</th>
                            <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Evidence</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#DCE1DA] bg-white">
                          {scopeDoc.deliverables.map((d, idx) => {
                            const statusLabel = formatSourceStatusLabel(d.status);
                            const dl = d.deadline !== 'Not specified' ? d.deadline : d.target_date || 'Not specified';
                            const pastDue = isPastDueNonCompleted(dl, d.status, assessmentDateIso);
                            return (
                            <tr key={d.deliverable_id || idx} className="hover:bg-[#F9FAF8]">
                              <td className="px-3 py-2 font-mono font-bold text-[#147D70]">{d.deliverable_id}</td>
                              <td className="px-3 py-2 font-semibold text-[#172638]">{renderSafeText(d.name)}</td>
                              <td className="px-3 py-2 text-[#1E293B]">{d.owner || 'Unknown'}</td>
                              <td className="px-3 py-2 font-mono text-[#334155]">
                                <span>{dl}</span>
                                {pastDue && (
                                  <span className="ml-1.5 inline-block text-[10px] font-sans font-semibold px-1.5 py-0.2 rounded bg-[#FDF6EA] text-[#8F5D0D] border border-[#E6C78A]">
                                    Past due
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2">
                                <Badge variant={statusLabel === 'Not specified' ? 'secondary' : d.status} size="sm">
                                  {statusLabel}
                                </Badge>
                              </td>
                              <td className="px-3 py-2">
                                <EvidenceTrigger
                                  evidence={d.evidence}
                                  sourceDocuments={scopeDoc.source_documents}
                                  label={d.name}
                                  onInspect={handleOpenEvidence}
                                />
                              </td>
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <UnavailableSection message="No expected deliverables extracted from source documents." />
                  )}
                </div>

                {/* Milestones & Important Deadlines */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#334155]">
                      Milestones ({(scopeDoc.milestones || []).length})
                    </h3>
                    {scopeDoc.milestones?.length > 0 ? (
                      <div className="space-y-2">
                        {scopeDoc.milestones.map((m, idx) => (
                          <div key={m.milestone_id || idx} className="p-3 rounded-md border border-[#DCE1DA] bg-[#F9FAF8] space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-[#172638]">
                                <span className="font-mono text-[#147D70] mr-1.5">{m.milestone_id}</span>
                                {m.name}
                              </span>
                              <Badge variant={m.status || 'pending'} size="sm">{m.status || 'pending'}</Badge>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#334155]">
                              <span>
                                Owner: <strong className="text-[#172638]">{m.owner || 'Unknown'}</strong> · Target:{' '}
                                <span className="font-mono tabular-nums text-[#147D70]">{m.target_date || 'Not specified'}</span>
                                {isPastDueNonCompleted(m.target_date, m.status, assessmentDateIso) && (
                                  <span className="ml-1.5 inline-block text-[10px] font-semibold px-1.5 py-0.2 rounded bg-[#FDF6EA] text-[#8F5D0D] border border-[#E6C78A]">
                                    Past due
                                  </span>
                                )}
                              </span>
                              <EvidenceTrigger
                                evidence={m.evidence}
                                sourceDocuments={scopeDoc.source_documents}
                                label={m.name}
                                onInspect={handleOpenEvidence}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <UnavailableSection message="No milestones extracted from source documents." />
                    )}
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#334155]">
                        Important Deadlines ({(scopeDoc.important_deadlines || []).length})
                      </h3>
                      {scopeDoc.important_deadlines?.length > 0 ? (
                        <div className="space-y-1.5">
                          {scopeDoc.important_deadlines.map((dl, idx) => (
                            <div key={idx} className="p-2.5 rounded-md border border-[#DCE1DA] bg-[#F9FAF8] flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-semibold text-[#172638]">{dl.title}</span>
                                <span className="text-xs text-[#334155] ml-2">Owner: {dl.owner || 'Unknown'}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono tabular-nums text-[#147D70] font-bold">{dl.date}</span>
                                <EvidenceTrigger
                                  evidence={dl.evidence}
                                  label={dl.title}
                                  onInspect={handleOpenEvidence}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <UnavailableSection message="No separate important deadlines extracted." />
                      )}
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#334155]">
                        Team Responsibilities ({(scopeDoc.responsibilities || []).length})
                      </h3>
                      {scopeDoc.responsibilities?.length > 0 ? (
                        <div className="space-y-1.5">
                          {scopeDoc.responsibilities.map((r, idx) => (
                            <div key={idx} className="p-2.5 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <strong className="text-[#172638]">{r.role_or_person}:</strong>{' '}
                                <span className="text-[#1E293B]">{r.responsibility}</span>
                              </div>
                              <EvidenceTrigger
                                evidence={r.evidence}
                                label={r.role_or_person}
                                onInspect={handleOpenEvidence}
                              />
                            </div>
                          ))}
                        </div>
                      ) : (
                        <UnavailableSection message="No team responsibilities extracted." />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </DocumentationCard>
          )}

          {/* 2. Risk Register */}
          {riskDoc && (
            <DocumentationCard
              docKey="risk_register"
              title="Risk Register"
              subtitle={`${riskDoc.total_risks || 0} identified risk finding(s)`}
              icon={AlertTriangle}
              accentClass="bg-[#FDF6EA] text-[#8F5D0D] border-[#E6C78A]"
              badge={
                <Badge variant={riskDoc.overall_risk_level || 'Low'} size="sm">
                  Overall: {riskDoc.overall_risk_level || 'Low'}
                </Badge>
              }
              markdown={riskDoc.markdown}
              downloadFilename={`${projectSlug}_risk_register.md`}
              csvContent={buildRiskRegisterCsv(riskDoc)}
              csvFilename={`${projectSlug}_risk_register.csv`}
              missingInformation={riskDoc.missing_information}
            >
              <div className="space-y-4 text-xs">
                {riskDoc.category_breakdown && Object.keys(riskDoc.category_breakdown).length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#334155]">
                      Categories:
                    </span>
                    {Object.entries(riskDoc.category_breakdown).map(([cat, count]) => (
                      <Badge key={cat} variant="secondary" size="sm">
                        {cat}: {count}
                      </Badge>
                    ))}
                  </div>
                )}

                {riskDoc.entries?.length > 0 ? (
                  <div className="space-y-3">
                    {riskDoc.entries.map((entry, idx) => (
                      <div
                        key={entry.risk_id || idx}
                        className="p-4 rounded-xl border border-[#DCE1DA] bg-[#F9FAF8] space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-[#147D70] bg-white border border-[#DCE1DA] px-2 py-0.5 rounded">
                              {entry.risk_id}
                            </span>
                            <Badge variant={entry.severity} size="sm">{entry.severity}</Badge>
                            <Badge variant="secondary" size="sm">{entry.category}</Badge>
                            <h3 className="font-bold text-[#172638] text-sm">{entry.title}</h3>
                          </div>
                          <EvidenceTrigger
                            evidence={entry.supporting_evidence}
                            sourceDocuments={entry.merged_sources}
                            label={`${entry.risk_id}: ${entry.title}`}
                            onInspect={handleOpenEvidence}
                          />
                        </div>

                        <p className="text-[#1E293B] leading-relaxed">{entry.description}</p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                          <div className="p-2.5 rounded-lg bg-white border border-[#DCE1DA] min-w-0">
                            <span className="text-[#334155] text-[11px] block">Explicit Likelihood (Source)</span>
                            <span className="font-semibold text-[#172638] break-words">{entry.likelihood || 'Not specified'}</span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-white border border-[#DCE1DA] min-w-0">
                            <span className="text-[#334155] text-[11px] block">Owner ({OWNER_SOURCE_LABELS[entry.owner_source] || 'Derived'})</span>
                            <span className="font-semibold text-slate-800 break-words">{entry.owner || 'Unassigned'}</span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-white border border-[#DCE1DA] min-w-0">
                            <span className="text-[#334155] text-[11px] block">Source Status (Explicit)</span>
                            <span className="font-semibold text-[#172638] break-words">{entry.source_status || 'Not specified'}</span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-white border border-[#DCE1DA] min-w-0" title={entry.status_rationale}>
                            <span className="text-[#334155] text-[11px] block">Derived Status (Rule-Based)</span>
                            <span className={`font-semibold break-words ${entry.derived_status === 'Blocked' ? 'text-[#A83832]' : 'text-[#8F5D0D]'}`}>
                              {entry.derived_status || entry.status || 'Open'}
                            </span>
                            {entry.status_rationale && (
                              <span className="block text-[11px] text-[#475569] mt-0.5 leading-tight">
                                {entry.status_rationale}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                          <div className="p-2.5 rounded-lg bg-white border border-[#DCE1DA]">
                            <span className="font-bold text-[#8F5D0D]">Potential Impact: </span>
                            <span className="text-[#1E293B]">{entry.potential_impact || 'Not specified'}</span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-white border border-[#DCE1DA] space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="font-bold text-[#1E5C40]">Mitigation / Response:</span>
                              {entry.mitigation_source === 'source_supported' && (
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#ECF5F0] text-[#1E5C40] border border-[#A7D7BE]">
                                  Source-supported
                                </span>
                              )}
                              {entry.mitigation_source === 'ai_generated' && (
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#E7F4F2] text-[#0F5D53] border border-[#A7D7BE]">
                                  AI-generated recommendation
                                </span>
                              )}
                            </div>
                            <div className="text-[#1E293B]">{entry.mitigation || 'Not specified'}</div>
                            {entry.ai_recommended_mitigation && (
                              <div className="pt-1 border-t border-[#DCE1DA] text-[11px] text-[#334155]">
                                <span className="font-bold text-[#147D70]">AI-generated recommendation: </span>
                                <span>{entry.ai_recommended_mitigation}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <UnavailableSection message="No active risks were detected in the analyzed sources." />
                )}
              </div>
            </DocumentationCard>
          )}

          {/* 3. Action Item Report */}
          {actionDoc && (
            <DocumentationCard
              docKey="action_items"
              title="Action Item List"
              subtitle={`Total: ${actionDoc.total_actions || 0} · Open: ${actionDoc.open_count || 0} · Completed: ${actionDoc.completed_count || 0} · Unassigned: ${actionDoc.unassigned_count || 0}`}
              icon={ListChecks}
              accentClass="bg-[#ECF5F0] text-[#1E5C40] border-[#A7D7BE]"
              badge={
                <Badge variant="primary" size="sm">
                  {actionDoc.total_actions || 0} Actions
                </Badge>
              }
              markdown={actionDoc.markdown}
              downloadFilename={`${projectSlug}_action_items.md`}
              csvContent={buildActionItemsCsv(actionDoc)}
              csvFilename={`${projectSlug}_action_items.csv`}
              missingInformation={actionDoc.missing_information}
            >
              <div className="space-y-4 text-xs">
                {actionDoc.action_items?.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-[#DCE1DA]">
                    <table className="min-w-full divide-y divide-[#DCE1DA] text-xs">
                      <thead className="bg-[#EFF2EE]">
                        <tr>
                          <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">ID</th>
                          <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Action Item</th>
                          <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Assigned Owner</th>
                          <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Deadline</th>
                          <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Priority</th>
                          <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Status</th>
                          <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Evidence</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DCE1DA] bg-white">
                        {actionDoc.action_items.map((item, idx) => {
                          const owner = getAssigneeName(item) || 'Unassigned';
                          const deadline =
                            item.deadline && item.deadline !== 'Not specified'
                              ? item.deadline
                              : item.due_date || 'Not specified';
                          const evidence = item.supporting_evidence?.length
                            ? item.supporting_evidence
                            : item.evidence || [];
                          return (
                            <tr key={item.action_id || idx} className="hover:bg-[#F9FAF8]">
                              <td className="px-3 py-2 font-mono font-bold text-[#147D70]">{item.action_id}</td>
                              <td className="px-3 py-2 font-semibold text-[#172638]">
                                {renderSafeText(item.description || item.action)}
                              </td>
                              <td className="px-3 py-2 text-[#1E293B]">
                                <span className="font-semibold">{owner}</span>
                                <span className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded border ${
                                  owner.toLowerCase() === 'unassigned' || owner.toLowerCase() === 'unknown'
                                    ? 'bg-[#FDF6EA] text-[#8F5D0D] border-[#E6C78A]'
                                    : 'bg-[#F9FAF8] text-[#334155] border-[#CED5CC]'
                                }`}>
                                  {owner.toLowerCase() === 'unassigned' || owner.toLowerCase() === 'unknown' ? 'Unassigned' : 'Explicit'}
                                </span>
                              </td>
                              <td className="px-3 py-2 font-mono text-[#334155]">
                                <span>{deadline}</span>
                                {isPastDueNonCompleted(deadline, item.current_status, assessmentDateIso) && (
                                  <span className="ml-1.5 inline-block text-[10px] font-sans font-semibold px-1.5 py-0.2 rounded bg-[#FDF6EA] text-[#8F5D0D] border border-[#E6C78A]">
                                    Past due
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2">
                                <Badge variant={item.priority || 'Medium'} size="sm">{item.priority || 'Medium'}</Badge>
                              </td>
                              <td className="px-3 py-2">
                                <Badge variant={item.current_status || 'Pending'} size="sm">{item.current_status || 'Pending'}</Badge>
                              </td>
                              <td className="px-3 py-2">
                                <EvidenceTrigger
                                  evidence={evidence}
                                  sourceDocuments={item.source_document !== 'Unknown' ? [item.source_document] : []}
                                  label={item.action_id || 'Action Item'}
                                  onInspect={handleOpenEvidence}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <UnavailableSection message="No action items were extracted from the analyzed sources." />
                )}

                {actionDoc.pending_decisions?.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#334155]">
                      Pending Decisions ({actionDoc.pending_decisions.length})
                    </h3>
                    <div className="space-y-2">
                      {actionDoc.pending_decisions.map((dec, idx) => (
                        <div key={dec.decision_id || idx} className="p-3 rounded-md border border-[#DCE1DA] bg-[#F9FAF8] flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-bold text-[#147D70] mr-2">{dec.decision_id}</span>
                            <span className="text-[#172638] font-semibold">{renderSafeText(dec.description || dec.title)}</span>
                            <span className="text-xs text-[#334155] ml-2">
                              Decision Maker: <strong className="text-[#172638]">{dec.decision_maker || 'Unknown'}</strong> · Deadline: {dec.deadline || 'Not specified'}
                            </span>
                          </div>
                          <EvidenceTrigger
                            evidence={dec.evidence}
                            label={dec.decision_id}
                            onInspect={handleOpenEvidence}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </DocumentationCard>
          )}

          {/* 4. Project Status Report */}
          {statusDoc && (
            <DocumentationCard
              docKey="status_report"
              title="Project Status Report"
              subtitle={`Generated ${statusDoc.generated_at ? new Date(statusDoc.generated_at).toLocaleString() : 'N/A'}`}
              icon={ClipboardList}
              accentClass="bg-[#EFF2EE] text-[#172638] border-[#CED5CC]"
              badge={
                <Badge variant={statusDoc.project_health || 'Healthy'} size="sm">
                  {statusDoc.project_health} ({statusDoc.overall_health_score}/100)
                </Badge>
              }
              markdown={statusDoc.markdown}
              downloadFilename={`${projectSlug}_status_report.md`}
              missingInformation={statusDoc.missing_information}
            >
              <div className="space-y-5 text-xs">
                {/* Overall Health Banner */}
                {(() => {
                  const healthStyle = getClassificationStyle(statusDoc.project_health || 'Healthy');
                  return (
                    <div className="p-4 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] flex flex-col sm:flex-row sm:items-center gap-4">
                      <div className={`w-16 h-16 rounded-lg border flex flex-col items-center justify-center shrink-0 tabular-nums ${healthStyle.bg} ${healthStyle.border}`}>
                        <span className={`text-xl font-black ${healthStyle.text}`}>
                          {statusDoc.overall_health_score}
                        </span>
                        <span className="text-[10px] font-bold uppercase text-[#334155]">/ 100</span>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[#172638]">Overall Project Health:</span>
                          <Badge variant={statusDoc.project_health || 'Healthy'} size="sm">
                            {statusDoc.project_health}
                          </Badge>
                        </div>
                        <p className="text-[#1E293B] leading-relaxed">
                          {statusDoc.executive_summary || 'Executive summary unavailable.'}
                        </p>
                      </div>
                    </div>
                  );
                })()}

                {/* Reuse HealthBreakdownSection when available */}
                <HealthBreakdownSection
                  healthBreakdown={statusDoc.health_breakdown}
                  overallStatus={statusDoc.project_health}
                  overallScore={statusDoc.overall_health_score}
                />

                {/* Completed Work (includes Phase 2.2 CSV completed task extraction) */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#334155] flex items-center gap-1.5">
                    <FileCheck2 className="w-3.5 h-3.5 text-[#059669]" />
                    <span>Completed Work ({(statusDoc.completed_work || []).length})</span>
                  </h3>
                  {statusDoc.completed_work?.length > 0 ? (
                    <div className="overflow-x-auto rounded-lg border border-[#DCE1DA]">
                      <table className="min-w-full divide-y divide-[#DCE1DA] text-xs">
                        <thead className="bg-[#EFF2EE]">
                          <tr>
                            <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">ID</th>
                            <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Completed Item</th>
                            <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Source Type</th>
                            <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Owner</th>
                            <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Date</th>
                            <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Evidence</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#DCE1DA] bg-white">
                          {statusDoc.completed_work.map((cw, idx) => (
                            <tr key={`${cw.item_id}-${idx}`} className="hover:bg-[#F9FAF8]">
                              <td className="px-3 py-2 font-mono font-bold text-[#1E5C40]">{cw.item_id}</td>
                              <td className="px-3 py-2 font-semibold text-[#172638]">{cw.title}</td>
                              <td className="px-3 py-2">
                                <Badge variant="completed" size="sm">{cw.source_type}</Badge>
                              </td>
                              <td className="px-3 py-2 text-[#1E293B]">{cw.owner || 'Unknown'}</td>
                              <td className="px-3 py-2 font-mono text-[#334155]">{cw.completed_or_target_date || 'Not specified'}</td>
                              <td className="px-3 py-2">
                                <EvidenceTrigger
                                  evidence={cw.evidence}
                                  sourceDocuments={statusDoc.source_documents}
                                  evidenceStatus={cw.evidence_status || null}
                                  label={cw.title}
                                  onInspect={handleOpenEvidence}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <UnavailableSection message="No completed deliverables, milestones, action items, or CSV tasks reported." />
                  )}
                </div>

                {/* Top Risks & Active Blockers */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#334155] flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-[#D97706]" />
                      <span>Top Risks ({(statusDoc.top_risks || []).length})</span>
                    </h3>
                    {statusDoc.top_risks?.length > 0 ? (
                      <div className="space-y-2">
                        {statusDoc.top_risks.map((r, idx) => (
                          <div key={r.risk_id || idx} className="p-3 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-[#172638]">
                                <span className="font-mono text-[#147D70] mr-1.5">{r.risk_id}</span>
                                {r.title}
                              </span>
                              <Badge variant={r.severity} size="sm">{r.severity}</Badge>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#334155]">
                              <span className="min-w-0 break-words">
                                Owner: <strong className="break-words text-[#172638]">{r.owner || 'Unassigned'}</strong>{' '}
                                <span className="text-[#475569]">({OWNER_SOURCE_LABELS[r.owner_source] || 'Derived'})</span> · Derived: <strong className="text-[#8F5D0D]">{r.derived_status || r.status}</strong> · Source: <strong className="text-[#1E293B]">{r.source_status || 'Not specified'}</strong>
                              </span>
                              <EvidenceTrigger
                                evidence={r.supporting_evidence}
                                sourceDocuments={r.merged_sources}
                                label={r.title}
                                onInspect={handleOpenEvidence}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <UnavailableSection message="No active risks included in status summary." />
                    )}
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#334155] flex items-center gap-1.5">
                      <AlertOctagon className="w-3.5 h-3.5 text-[#DC2626]" />
                      <span>Active Blockers ({(statusDoc.active_blockers || []).length})</span>
                    </h3>
                    {statusDoc.active_blockers?.length > 0 ? (
                      <div className="space-y-2">
                        {statusDoc.active_blockers.map((b, idx) => (
                          <div key={b.blocker_id || idx} className="p-3 rounded-lg border border-[#E8AEAA] bg-[#FDF1F0]/65 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-[#172638]">
                                <span className="font-mono text-[#A83832] mr-1.5">{b.blocker_id}</span>
                                {renderSafeText(b.title || b.description)}
                              </span>
                              <Badge variant={b.severity || 'High'} size="sm">{b.severity || 'High'}</Badge>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#1E293B]">
                              <span className="flex items-center gap-1">
                                <User className="w-3 h-3 text-[#147D70]" />
                                <span>{b.assigned_owner || b.owner || 'Unassigned'}</span>
                              </span>
                              <EvidenceTrigger
                                evidence={b.supporting_evidence?.length ? b.supporting_evidence : b.evidence}
                                label={b.blocker_id || b.title}
                                onInspect={handleOpenEvidence}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <UnavailableSection message="No active blockers reported." />
                    )}
                  </div>
                </div>

                {/* Delayed Activities & Key Recommendations */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#334155] flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#D97706]" />
                      <span>Delayed Activities ({(statusDoc.delayed_activities || []).length})</span>
                    </h3>
                    {Array.isArray(statusDoc.delayed_activities) && statusDoc.delayed_activities.length > 0 ? (
                      <div className="space-y-2">
                        {statusDoc.delayed_activities.map((act, idx) => (
                          <div key={idx} className="p-2.5 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8]">
                            <p className="font-semibold text-[#172638]">{renderSafeText(act)}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <UnavailableSection message="Not reported separately in ProjectStatusReport payload (see Top Risks & Conflicting Evidence for milestone delay forecasts)." />
                    )}
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#334155] flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5 text-[#147D70]" />
                      <span>Key Recommendations ({(statusDoc.recommendations || []).length})</span>
                    </h3>
                    {statusDoc.recommendations?.length > 0 ? (
                      <ol className="list-decimal pl-5 space-y-1.5 p-3 rounded-lg border border-[#A7D7BE] bg-[#E7F4F2]/75 text-[#172638]">
                        {statusDoc.recommendations.map((rec, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {rec}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <UnavailableSection message="No key recommendations provided in the source report." />
                    )}
                  </div>
                </div>
              </div>
            </DocumentationCard>
          )}

          {/* 5. User Stories */}
          {userStoriesDoc && (
            <DocumentationCard
              docKey="user_stories"
              title="User Stories"
              subtitle={`Derived from deliverables, objectives, in-scope boundaries, and milestones (${userStoriesDoc.total_stories} stories)`}
              icon={Sparkles}
              accentClass="bg-[#E7F4F2] text-[#0F5D53] border-[#A7D7BE]"
              badge={
                <Badge variant="info" size="sm">
                  {userStoriesDoc.total_stories} Stor{userStoriesDoc.total_stories === 1 ? 'y' : 'ies'}
                </Badge>
              }
              markdown={userStoriesDoc.markdown}
              downloadFilename={`${projectSlug}_user_stories.md`}
              csvContent={buildUserStoriesCsv(userStoriesDoc)}
              csvFilename={`${projectSlug}_user_stories.csv`}
              missingInformation={userStoriesDoc.missing_information}
            >
              {userStoriesDoc.stories?.length > 0 ? (
                <div className="space-y-3 text-xs">
                  {userStoriesDoc.stories.map((story) => (
                    <div
                      key={story.story_id}
                      className="p-3.5 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#0F5D53] bg-[#E7F4F2] border border-[#A7D7BE] px-2 py-0.5 rounded">
                            {story.story_id}
                          </span>
                          <span className="font-bold text-[#172638] text-[13px]">{story.title}</span>
                          <Badge variant="secondary" size="sm">
                            {story.source_type}
                          </Badge>
                        </div>
                        <EvidenceTrigger
                          evidence={story.supporting_evidence}
                          sourceDocuments={userStoriesDoc.source_documents}
                          evidenceStatus={story.evidence_status || null}
                          label={story.story_id}
                          onInspect={handleOpenEvidence}
                        />
                      </div>
                      <p className="text-[#172638] leading-relaxed bg-white p-3 rounded-lg border border-[#DCE1DA]">
                        {story.user_story}
                      </p>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-[#334155]">
                        <span>
                          Role: <strong className="text-[#147D70]">{story.role}</strong>{' '}
                          ({story.role_source === 'explicit_responsibility' ? 'Explicit source role' : 'Derived stakeholder'})
                        </span>
                        <span>
                          Owner: <strong className="text-[#172638]">{story.owner || 'Unassigned'}</strong>
                        </span>
                        <span>
                          Target Date: <strong className="font-mono text-[#147D70]">{story.target_date || 'Not specified'}</strong>
                        </span>
                      </div>
                      <div className="pt-1.5 border-t border-[#DCE1DA]">
                        <span className="text-xs font-bold text-[#334155] block mb-1">
                          Source-Verified Acceptance Constraints:
                        </span>
                        {story.acceptance_criteria?.length > 0 ? (
                          <ul className="list-disc pl-4 space-y-0.5 text-xs text-[#1E293B]">
                            {story.acceptance_criteria.map((ac, i) => (
                              <li key={i}>{ac}</li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-xs text-[#475569] italic">
                            Not specified in source documents (not fabricated).
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <UnavailableSection message="No scope deliverables, objectives, or milestones were available to derive user stories." />
              )}
            </DocumentationCard>
          )}

          {/* 6. Completed Work Report */}
          {completedWorkDoc && (
            <DocumentationCard
              docKey="completed_work"
              title="Completed Work Report"
              subtitle={`Verified completed deliverables, milestones, action items, and CSV tasks (${completedWorkDoc.total_completed} items)`}
              icon={FileCheck2}
              accentClass="bg-[#ECF5F0] text-[#1E5C40] border-[#A7D7BE]"
              badge={
                <Badge variant="completed" size="sm">
                  {completedWorkDoc.total_completed} Completed
                </Badge>
              }
              markdown={completedWorkDoc.markdown}
              downloadFilename={`${projectSlug}_completed_work.md`}
              csvContent={buildCompletedWorkCsv(completedWorkDoc)}
              csvFilename={`${projectSlug}_completed_work.csv`}
              missingInformation={completedWorkDoc.missing_information}
            >
              {completedWorkDoc.items?.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-[#DCE1DA] text-xs">
                  <table className="min-w-full divide-y divide-[#DCE1DA]">
                    <thead className="bg-[#EFF2EE]">
                      <tr>
                        <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">ID</th>
                        <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Completed Item</th>
                        <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Source Type</th>
                        <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Owner</th>
                        <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Date</th>
                        <th className="px-3 py-2.5 text-left font-bold text-[#1E293B]">Evidence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE1DA] bg-white">
                      {completedWorkDoc.items.map((cw, idx) => (
                        <tr key={`${cw.item_id}-${idx}`} className="hover:bg-[#F9FAF8]">
                          <td className="px-3 py-2 font-mono font-bold text-[#1E5C40]">{cw.item_id}</td>
                          <td className="px-3 py-2 font-semibold text-[#172638]">{cw.title}</td>
                          <td className="px-3 py-2">
                            <Badge variant="completed" size="sm">{cw.source_type}</Badge>
                          </td>
                          <td className="px-3 py-2 text-[#1E293B]">{cw.owner || 'Unknown'}</td>
                          <td className="px-3 py-2 font-mono text-[#334155]">{cw.completed_or_target_date || 'Not specified'}</td>
                          <td className="px-3 py-2">
                            <EvidenceTrigger
                              evidence={cw.evidence}
                              sourceDocuments={completedWorkDoc.source_documents}
                              evidenceStatus={cw.evidence_status || null}
                              label={cw.title}
                              onInspect={handleOpenEvidence}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <UnavailableSection message="No completed deliverables, milestones, action items, or CSV tasks reported in analyzed sources." />
              )}
            </DocumentationCard>
          )}
        </div>
      )}

      {/* Shared Evidence Modal */}
      <EvidenceModal
        isOpen={modalState.isOpen}
        onClose={() => setModalState((prev) => ({ ...prev, isOpen: false }))}
        evidence={modalState.evidence}
        title={modalState.title}
        filename={modalState.filename}
      />
    </div>
  );
}

function UnavailableSection({ message }) {
  return (
    <div className="p-3 rounded-lg border border-dashed border-[#CED5CC] bg-[#F9FAF8] text-xs text-[#334155] italic">
      {message}
    </div>
  );
}

function TraceStatementList({ title, items = [], emptyMessage, onInspect }) {
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-bold uppercase tracking-wider text-[#334155] flex items-center gap-1.5">
        <Layers className="w-3.5 h-3.5 text-[#147D70]" />
        <span>{title} ({Array.isArray(items) ? items.length : 0})</span>
      </h3>
      {Array.isArray(items) && items.length > 0 ? (
        <ul className="space-y-2">
          {items.map((item, idx) => (
            <li
              key={idx}
              className="p-2.5 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] flex flex-wrap items-start justify-between gap-2"
            >
              <span className="text-[#172638] leading-relaxed flex-1 min-w-[160px]">
                {renderSafeText(item?.text ?? item)}
              </span>
              <EvidenceTrigger
                evidence={item?.evidence || []}
                sourceDocuments={item?.source_documents || []}
                evidenceStatus={item?.evidence_status || null}
                label={title}
                onInspect={onInspect}
              />
            </li>
          ))}
        </ul>
      ) : (
        <UnavailableSection message={emptyMessage} />
      )}
    </div>
  );
}
