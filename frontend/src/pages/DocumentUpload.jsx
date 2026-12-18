import React, { useState, useEffect, useCallback } from 'react';
import { 
  Upload, 
  FileText, 
  CheckCircle2, 
  AlertCircle, 
  Sparkles, 
  Copy, 
  Check, 
  Database, 
  FileCheck,
  RefreshCw,
  FolderOpen,
  Trash2,
  X,
} from 'lucide-react';
import Badge from '../components/Badge';
import { api } from '../services/api';
import { SAMPLE_DATASETS } from '../services/sampleData';
import { checkAnalysisOutdated } from '../utils/dashboardUtils';
import {
  formatUploadDate,
  formatFileSize,
  computeDocumentStats,
  extractSelectedFiles,
  validateSelectedFiles,
  runSequentialFileOperations,
} from '../utils/documentUtils';

export default function DocumentUpload({
  onNavigate,
  onAnalyzeText,
  onIndexSuccess,
  latestReport = null,
  ragStatus = null,
  sessionKnowledgeDirty = false,
}) {
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);
  const [indexResult, setIndexResult] = useState(null);
  const [batchResult, setBatchResult] = useState(null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState(null);

  // Uploaded and indexed documents state
  const [uploadedDocs, setUploadedDocs] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [docsError, setDocsError] = useState(null);
  const [totalChunksCount, setTotalChunksCount] = useState(0);
  const [showAllDocs, setShowAllDocs] = useState(false);
  const [deletingDocId, setDeletingDocId] = useState(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [deleteAllConfirmationOpen, setDeleteAllConfirmationOpen] = useState(false);
  const [docsNotice, setDocsNotice] = useState(null);
  const [isDragging, setIsDragging] = useState(false);

  const fetchUploadedDocuments = useCallback(async () => {
    try {
      setLoadingDocs(true);
      setDocsError(null);
      const res = await api.getDocuments();
      const stats = computeDocumentStats(res);
      setUploadedDocs(stats.documents);
      setTotalChunksCount(stats.totalChunks);
    } catch (err) {
      setDocsError(err.message || 'Failed to retrieve uploaded documents list');
    } finally {
      setLoadingDocs(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .getDocuments()
      .then((res) => {
        if (!active) return;
        const stats = computeDocumentStats(res);
        setUploadedDocs(stats.documents);
        setTotalChunksCount(stats.totalChunks);
        setDocsError(null);
      })
      .catch((err) => {
        if (!active) return;
        setDocsError(err.message || 'Failed to retrieve uploaded documents list');
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const applySelectedFiles = (selectedFiles, preset = null, validationError = null) => {
    setFiles(selectedFiles);
    setUploadResult(null);
    setIndexResult(null);
    setBatchResult(null);
    setError(validationError);
    setSelectedPreset(preset);
  };

  const handleRemoveSelectedFile = (removeIdx) => {
    setFiles((prev) => prev.filter((_, idx) => idx !== removeIdx));
    setSelectedPreset(null);
    setUploadResult(null);
    setIndexResult(null);
    setBatchResult(null);
    setError(null);
  };

  const handleClearSelectedFiles = () => {
    applySelectedFiles([], null, null);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const dropped = extractSelectedFiles(e.dataTransfer?.files);
    if (dropped.length > 0) {
      const { validFiles, errorMessage } = validateSelectedFiles(dropped);
      applySelectedFiles(validFiles, null, errorMessage);
    }
  };

  const handleFileChange = (e) => {
    const selected = extractSelectedFiles(e.target?.files);
    if (e.target) {
      e.target.value = '';
    }
    if (selected.length > 0) {
      const { validFiles, errorMessage } = validateSelectedFiles(selected);
      applySelectedFiles(validFiles, null, errorMessage);
    }
  };

  const handleUpload = async () => {
    if (files.length === 0) return;
    try {
      setUploading(true);
      setError(null);
      setUploadResult(null);
      setIndexResult(null);
      setBatchResult(null);

      if (files.length === 1) {
        const res = await api.uploadDocument(files[0]);
        setUploadResult(res);
      } else {
        const batch = await runSequentialFileOperations(files, (item) => api.uploadDocument(item));
        if (batch.lastSuccess) {
          setUploadResult(batch.lastSuccess);
        }
        setBatchResult({ mode: 'upload', ...batch });
        if (batch.failures.length > 0) {
          setError(
            batch.failures.map((f) => `${f.filename}: ${f.error}`).join(' | ')
          );
        }
      }
    } catch (err) {
      setError(err.message || 'Failed to upload document');
    } finally {
      setUploading(false);
    }
  };

  const handleIndexRAG = async () => {
    if (files.length === 0) return;
    try {
      setIndexing(true);
      setError(null);
      setBatchResult(null);
      setIndexResult(null);

      if (files.length === 1) {
        const res = await api.indexDocument(files[0]);
        setIndexResult(res);
      } else {
        const batch = await runSequentialFileOperations(
          files,
          (item) => api.indexDocument(item),
          {
            onItemComplete: () => {
              // Refresh live batch state from confirmed backend results without claiming unconfirmed files
            },
          }
        );
        setBatchResult({ mode: 'index', ...batch });
        if (batch.failures.length > 0) {
          setError(
            batch.failures.map((f) => `${f.filename}: ${f.error}`).join(' | ')
          );
        }
      }
    } catch (err) {
      setError(err.message || 'Failed to index document in vector store');
    } finally {
      if (typeof onIndexSuccess === 'function') {
        onIndexSuccess();
      }
      await fetchUploadedDocuments();
      setIndexing(false);
    }
  };

  const handleSelectPreset = (preset) => {
    // Create a virtual text file from preset content
    const blob = new Blob([preset.text], { type: 'text/plain' });
    const virtualFile = new File([blob], preset.filename, { type: 'text/plain' });
    applySelectedFiles([virtualFile], preset);
  };

  const handleDeleteDoc = async (doc) => {
    if (!doc?.document_id || deletingDocId) return;
    try {
      setDeletingDocId(doc.document_id);
      setDocsError(null);
      setDocsNotice(null);
      await api.deleteDocument(doc.document_id);
      if (typeof onIndexSuccess === 'function') {
        onIndexSuccess();
      }
      await fetchUploadedDocuments();
      setDocsNotice(`${doc.filename} was deleted successfully.`);
    } catch (err) {
      setDocsError(err.message || `Failed to delete ${doc.filename}`);
    } finally {
      setDeletingDocId(null);
    }
  };

  const handleDeleteAllDocuments = async () => {
    if (deletingAll || uploadedDocs.length === 0) return;
    try {
      setDeletingAll(true);
      setDocsError(null);
      setDocsNotice(null);
      const result = await api.deleteAllDocuments();
      if (typeof onIndexSuccess === 'function') {
        onIndexSuccess();
      }
      await fetchUploadedDocuments();
      setDeleteAllConfirmationOpen(false);

      if (result.partial_failure) {
        setDocsError(
          `Deleted ${result.deleted_documents} document(s) and ${result.deleted_chunks} chunk(s). ${result.failed_documents.length} document(s) could not be deleted; ${result.remaining_chunks} chunk(s) remain.`
        );
      } else {
        setDocsNotice(
          `Deleted ${result.deleted_documents} document(s) and ${result.deleted_chunks} indexed chunk(s).`
        );
      }
    } catch (err) {
      setDocsError(err.message || 'Failed to delete all uploaded documents');
      setDeleteAllConfirmationOpen(false);
    } finally {
      setDeletingAll(false);
    }
  };

  const handleCopyText = () => {
    const textToCopy = uploadResult?.extracted_text ?? uploadResult?.text ?? selectedPreset?.text;
    if (textToCopy) {
      navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const file = files[0] || null;
  const totalSelectedBytes = files.reduce((acc, item) => acc + (item.size || 0), 0);
  const activeText = uploadResult?.extracted_text ?? uploadResult?.text ?? selectedPreset?.text;
  const docFilename = indexResult?.document?.filename || indexResult?.filename || file?.name || 'document';
  const displayedDocs = showAllDocs ? uploadedDocs : uploadedDocs.slice(0, 3);
  const outdatedInfo = checkAnalysisOutdated(latestReport, ragStatus, sessionKnowledgeDirty);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <Upload className="w-6 h-6 text-blue-600" />
          Multi-Format Document Ingestion
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Upload project documents in <strong>PDF, DOCX, CSV, or TXT</strong> format. The FastAPI backend extracts text, analyzes metadata, and generates clean parsed representations for RAG indexing and autonomous agent analysis.
        </p>
      </div>

      {/* Responsive Two-Column Ingestion Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 lg:items-start">
        {/* Left Column (~65% on Desktop): Presets, Dropzone, Actions, Preview */}
        <div className="lg:col-span-2 flex flex-col gap-4 min-h-0">
          {/* Preset Selector */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs shrink-0">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              Load Realistic Enterprise Sample Document
            </h3>
            <p className="text-xs text-slate-500 mb-2.5">
              Select a sample document below to simulate realistic enterprise project files:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
              {SAMPLE_DATASETS.map((p) => {
                const isSelected = selectedPreset?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectPreset(p)}
                    title={p.title}
                    className={`flex flex-col p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/70 shadow-xs'
                        : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${
                        p.type === 'pdf' ? 'bg-red-100 text-red-700' :
                        p.type === 'docx' ? 'bg-blue-100 text-blue-700' :
                        p.type === 'csv' ? 'bg-emerald-100 text-emerald-700' :
                        'bg-slate-200 text-slate-700'
                      }`}>
                        {p.type}
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-indigo-600" />}
                    </div>
                    <div className="font-semibold text-xs text-slate-900 leading-snug line-clamp-2 break-words" title={p.title}>
                      {p.title}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-auto pt-1" title={p.filename}>
                      {p.filename}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dropzone & Action Box */}
          <div 
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`rounded-xl border-2 border-dashed transition-all p-4 sm:p-5 text-center flex flex-col items-center justify-center min-h-[170px] ${
              isDragging 
                ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-500/20' 
                : 'border-slate-300 hover:border-blue-500 bg-white'
            }`}
          >
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center mb-2 shrink-0">
              <FolderOpen className="w-4 h-4" />
            </div>
            <h3 className="font-semibold text-slate-800 text-xs sm:text-sm">
              {files.length > 1
                ? `${files.length} files selected`
                : file
                ? file.name
                : 'Choose files or select a preset above'}
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5 max-w-sm">
              Supported file formats: <code className="text-blue-600 font-semibold">.pdf, .docx, .csv, .txt</code>
            </p>
            {files.length === 1 && file && (
              <div className="mt-1.5 text-[11px] text-slate-600 font-mono bg-slate-100 px-2.5 py-0.5 rounded-full shrink-0">
                {(file.size / 1024).toFixed(1)} KB • {file.type || 'text/plain'}
              </div>
            )}
            {files.length > 1 && (
              <div className="mt-2 flex flex-col items-center gap-1.5 w-full max-w-lg">
                <div className="text-[11px] text-slate-600 font-mono bg-slate-100 px-2.5 py-0.5 rounded-full">
                  {files.length} files • {(totalSelectedBytes / 1024).toFixed(1)} KB total
                </div>
                <div className="flex flex-wrap justify-center gap-1.5 max-h-24 overflow-y-auto px-1">
                  {files.map((item, idx) => (
                    <span
                      key={`${item.name}-${idx}`}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-700 bg-slate-50 border border-slate-200 pl-2 pr-1 py-0.5 rounded-md font-mono max-w-[240px]"
                      title={item.name}
                    >
                      <span className="truncate">{item.name}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveSelectedFile(idx)}
                        aria-label={`Remove ${item.name}`}
                        title={`Remove ${item.name}`}
                        className="p-0.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 shrink-0">
              <label className="cursor-pointer px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg transition border border-slate-300">
                Browse Files
                <input
                  type="file"
                  multiple
                  accept=".pdf,.docx,.csv,.txt"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              {files.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearSelectedFiles}
                  disabled={uploading || indexing}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-600 font-semibold text-xs rounded-lg transition border border-slate-300 flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear Selection
                </button>
              )}

              <button
                onClick={handleUpload}
                disabled={files.length === 0 || uploading}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-xs rounded-lg transition shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                {uploading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    {files.length > 1 ? `Parsing ${files.length} Documents...` : 'Parsing Document...'}
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    Extract Document Metadata
                  </>
                )}
              </button>

              <button
                onClick={handleIndexRAG}
                disabled={files.length === 0 || indexing}
                className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-xs rounded-lg transition shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                {indexing ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    {files.length > 1 ? `Indexing ${files.length} Documents...` : 'Indexing into ChromaDB...'}
                  </>
                ) : (
                  <>
                    <Database className="w-3.5 h-3.5" />
                    Direct Index into RAG
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Feedback Alerts */}
          {error && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-start gap-2.5 shrink-0">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Operation Failed</p>
                <p className="mt-0.5">{error}</p>
              </div>
            </div>
          )}

          {batchResult && batchResult.results.length > 1 && (
            <div
              data-testid="batch-operation-result"
              className={`p-3.5 rounded-xl text-xs space-y-2 shrink-0 border ${
                batchResult.failures.length === batchResult.results.length
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : batchResult.failures.length > 0
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">
                      {batchResult.mode === 'index'
                        ? batchResult.failures.length === batchResult.results.length
                          ? `Batch RAG Indexing Failed (0/${batchResult.results.length} succeeded)`
                          : batchResult.failures.length > 0
                          ? `Partial RAG Indexing (${batchResult.successes.length}/${batchResult.results.length} succeeded, ${batchResult.failures.length} failed)`
                          : `Batch RAG Indexing Complete (${batchResult.successes.length}/${batchResult.results.length} succeeded)`
                        : batchResult.failures.length === batchResult.results.length
                        ? `Metadata Extraction Failed (0/${batchResult.results.length} succeeded)`
                        : batchResult.failures.length > 0
                        ? `Partial Metadata Extraction (${batchResult.successes.length}/${batchResult.results.length} succeeded, ${batchResult.failures.length} failed)`
                        : `Metadata Extraction Succeeded (${batchResult.successes.length}/${batchResult.results.length} files)`}
                    </p>
                  </div>
                </div>
                {batchResult.mode === 'index' && batchResult.successes.length > 0 && (
                  <button
                    onClick={() => onNavigate('rag')}
                    className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Open RAG Search
                  </button>
                )}
              </div>
              <div className="space-y-1 pl-6">
                {batchResult.results.map((item, idx) => (
                  <div key={`${item.filename}-${idx}`} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono truncate">{item.filename}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-medium">
                        {!item.ok
                          ? `Failed (${item.error})`
                          : batchResult.mode === 'index'
                          ? item.data?.ingestion_status === 'duplicate_unchanged'
                            ? 'Duplicate (Unchanged)'
                            : item.data?.ingestion_status === 'updated'
                            ? `Updated v${item.data?.document?.version ?? 2} (${item.data?.chunks_created ?? 0} chunks)`
                            : `Indexed (${item.data?.chunks_created ?? 0} chunks)`
                          : `Extracted (${item.data?.text?.length ?? 0} chars${formatFileSize(item.fileSizeBytes) ? ` · ${formatFileSize(item.fileSizeBytes)}` : ''})`}
                      </span>
                      {item.ok && batchResult.mode === 'upload' && item.data && (
                        <button
                          type="button"
                          onClick={() => setUploadResult(item.data)}
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer border ${
                            uploadResult?.document_id === item.data.document_id
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {uploadResult?.document_id === item.data.document_id ? 'Inspecting' : 'Inspect'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {indexResult && (
            <div
              data-testid="incremental-index-result"
              className={`p-3.5 rounded-xl text-xs flex items-start justify-between gap-2.5 shrink-0 border ${
                indexResult.ingestion_status === 'duplicate_unchanged'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    indexResult.ingestion_status === 'duplicate_unchanged'
                      ? 'text-amber-600'
                      : 'text-emerald-600'
                  }`}
                />
                <div>
                  <p className="font-semibold">
                    {indexResult.ingestion_status === 'duplicate_unchanged'
                      ? 'Duplicate Document Detected — Existing Index Preserved'
                      : indexResult.ingestion_status === 'updated'
                      ? `Updated Document Indexed (v${indexResult.previous_version ?? 1} → v${indexResult.document?.version ?? 2})`
                      : 'Successfully Indexed Incrementally into ChromaDB'}
                  </p>
                  <p className="mt-0.5">
                    {indexResult.message || (
                      <>
                        Indexed <strong>{indexResult.chunks_created}</strong> semantic chunks from <em>{docFilename}</em>.
                      </>
                    )}
                    {indexResult.total_chunks !== undefined && (
                      <span className="ml-1 font-medium">
                        Total knowledge base chunks: <strong>{indexResult.total_chunks}</strong>.
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <button
                onClick={() => onNavigate('rag')}
                className={`px-3 py-1 text-white rounded text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  indexResult.ingestion_status === 'duplicate_unchanged'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                Open RAG Search
              </button>
            </div>
          )}

          {outdatedInfo.isOutdated && (
            <div
              data-testid="upload-analysis-outdated-banner"
              className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-indigo-900 text-xs flex items-center justify-between gap-2 shrink-0"
            >
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>
                  <strong>New knowledge indexed:</strong> Existing Multi-Agent &amp; Dashboard reports do not reflect recent changes yet.
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('orchestrator')}
                className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-semibold whitespace-nowrap cursor-pointer"
              >
                Run Fresh Analysis
              </button>
            </div>
          )}

          {/* Extracted Text Preview */}
          {activeText && (
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs shrink-0">
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600" />
                  Extracted Document Text Preview
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCopyText}
                    className="text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1 font-medium px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy Text'}
                  </button>
                  <button
                    onClick={() =>
                      onAnalyzeText(
                        activeText,
                        uploadResult?.filename || selectedPreset?.filename || file?.name || null
                      )
                    }
                    className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1 font-medium px-3 py-1 rounded transition cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Analyze with Multi-Agent
                  </button>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 font-mono text-xs text-slate-800 max-h-72 overflow-y-auto whitespace-pre-wrap leading-relaxed select-text">
                {activeText}
              </div>
            </div>
          )}
        </div>

        {/* Right Column (~35% on Desktop): Metadata, Specifications, Uploaded Documents */}
        <div className="flex flex-col gap-4 min-h-0">
          {/* Parsed Document Metadata */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 shadow-xs shrink-0">
            <h3 className="text-xs font-bold text-slate-800 mb-2 flex items-center gap-1.5 uppercase tracking-wider">
              <FileCheck className="w-3.5 h-3.5 text-emerald-600" />
              Parsed Document Metadata
            </h3>
            {uploadResult ? (
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs pt-0.5">
                <div className="col-span-2 flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500 text-[11px]">Filename</span>
                  <span className="font-semibold text-slate-800 truncate max-w-[180px]" title={uploadResult.filename}>
                    {uploadResult.filename}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500 text-[11px]">Format</span>
                  <Badge variant="info" size="xs">.{uploadResult.file_type}</Badge>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500 text-[11px]">File Size</span>
                  <span className="font-mono font-bold text-slate-800 text-[11px]">
                    {formatFileSize(uploadResult.file_size_bytes) || (typeof uploadResult.file_size_bytes === 'number' ? `${uploadResult.file_size_bytes} B` : 'Not specified')}
                  </span>
                </div>
                <div className="col-span-2 flex items-center justify-between gap-2 py-1 border-b border-slate-100">
                  <span className="text-slate-500 text-[11px] shrink-0">Detected Title</span>
                  <span className="font-semibold text-slate-800 truncate max-w-[200px]" title={uploadResult.detected_title || 'Not detected'}>
                    {uploadResult.detected_title || 'Not detected'}
                  </span>
                </div>
                <div className="col-span-2 flex items-center justify-between gap-2 py-1 border-b border-slate-100">
                  <span className="text-slate-500 text-[11px] shrink-0">Project Name</span>
                  <span className="font-medium text-slate-800 truncate max-w-[200px]" title={uploadResult.project_name || 'Not detected'}>
                    {uploadResult.project_name || 'Not detected'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500 text-[11px]">Doc Type</span>
                  <span className="font-medium text-slate-700 truncate max-w-[110px]" title={uploadResult.document_type || 'Not specified'}>
                    {uploadResult.document_type || 'Not specified'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500 text-[11px]">Document ID</span>
                  <span className="font-mono text-slate-700 text-[10px] truncate max-w-[80px]" title={uploadResult.document_id}>
                    {uploadResult.document_id}
                  </span>
                </div>
                <div className="col-span-2 flex items-center justify-between gap-2 py-1 border-b border-slate-100">
                  <span className="text-slate-500 text-[11px] shrink-0">Detected Dates</span>
                  <span className="font-mono text-slate-700 text-[10px] truncate max-w-[210px]" title={uploadResult.detected_dates?.join(', ') || 'None detected'}>
                    {uploadResult.detected_dates?.length ? uploadResult.detected_dates.join(', ') : 'None detected'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500 text-[11px]">Characters</span>
                  <span className="font-mono font-bold text-slate-800 text-[11px]">
                    {(uploadResult.character_count ?? uploadResult.text?.length ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500 text-[11px]">Words</span>
                  <span className="font-mono font-bold text-slate-800 text-[11px]">
                    {(
                      uploadResult.word_count ??
                      (uploadResult.text?.trim() ? uploadResult.text.trim().split(/\s+/).length : 0)
                    ).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-slate-500 text-[11px]">Lines</span>
                  <span className="font-mono font-bold text-slate-800 text-[11px]">
                    {(
                      uploadResult.line_count ??
                      (uploadResult.text ? uploadResult.text.split(/\r?\n/).length : 0)
                    ).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-slate-500 text-[11px]">Extracted At</span>
                  <span className="text-slate-600 text-[10px]">
                    {(() => {
                      const rawTs = uploadResult.created_at || uploadResult.uploaded_at;
                      const dt = rawTs ? new Date(rawTs) : null;
                      return dt && !Number.isNaN(dt.getTime())
                        ? dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : '—';
                    })()}
                  </span>
                </div>
              </div>
            ) : (
              <div className="py-2.5 px-3 text-center text-slate-400 text-xs italic bg-slate-50/70 rounded-lg border border-dashed border-slate-200">
                Upload a file to inspect its parsed metadata.
              </div>
            )}
          </div>

          {/* Highlighted Supported Formats Specification */}
          <div className="bg-gradient-to-br from-blue-50/70 to-indigo-50/40 rounded-xl border border-blue-200/90 p-3.5 shadow-xs shrink-0 space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-blue-900 tracking-tight flex items-center gap-1.5 uppercase">
                <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                Supported Formats Specification
              </h4>
              <span className="text-[10px] text-blue-600 font-semibold bg-blue-100/70 px-2 py-0.5 rounded-full border border-blue-200">
                4 Formats
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {/* PDF */}
              <div className="bg-white p-2 rounded-lg border border-blue-100 shadow-2xs flex items-center justify-between gap-1.5">
                <div className="min-w-0">
                  <span className="font-bold text-xs text-slate-800 block">PDF</span>
                  <span className="text-[10px] text-slate-500 font-mono block truncate">PyMuPDF</span>
                </div>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
                  .pdf
                </span>
              </div>

              {/* DOCX */}
              <div className="bg-white p-2 rounded-lg border border-blue-100 shadow-2xs flex items-center justify-between gap-1.5">
                <div className="min-w-0">
                  <span className="font-bold text-xs text-slate-800 block">DOCX</span>
                  <span className="text-[10px] text-slate-500 font-mono block truncate">python-docx</span>
                </div>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-blue-100 text-blue-700 border border-blue-200 shrink-0">
                  .docx
                </span>
              </div>

              {/* CSV */}
              <div className="bg-white p-2 rounded-lg border border-blue-100 shadow-2xs flex items-center justify-between gap-1.5">
                <div className="min-w-0">
                  <span className="font-bold text-xs text-slate-800 block">CSV</span>
                  <span className="text-[10px] text-slate-500 font-mono block truncate">Tabular records</span>
                </div>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0">
                  .csv
                </span>
              </div>

              {/* TXT */}
              <div className="bg-white p-2 rounded-lg border border-blue-100 shadow-2xs flex items-center justify-between gap-1.5">
                <div className="min-w-0">
                  <span className="font-bold text-xs text-slate-800 block">TXT</span>
                  <span className="text-[10px] text-slate-500 font-mono block truncate">Direct UTF-8</span>
                </div>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                  .txt
                </span>
              </div>
            </div>
          </div>

          {/* Uploaded Documents Panel */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 shadow-xs flex flex-col min-h-0 space-y-3">
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 tracking-tight flex items-center gap-1.5 truncate">
                  <Database className="w-4 h-4 text-indigo-600 shrink-0" />
                  Uploaded Documents
                </h3>
                <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                  <Badge variant="primary" size="xs">
                    {uploadedDocs.length} {uploadedDocs.length === 1 ? 'Document' : 'Documents'}
                  </Badge>
                  <Badge variant="secondary" size="xs">
                    {totalChunksCount} {totalChunksCount === 1 ? 'Indexed Chunk' : 'Indexed Chunks'}
                  </Badge>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={fetchUploadedDocuments}
                  disabled={loadingDocs || deletingAll}
                  className="flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 px-2.5 py-1.5 rounded-lg transition disabled:opacity-50 cursor-pointer shadow-2xs"
                  title="Refresh uploaded documents list"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-slate-600 ${loadingDocs ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteAllConfirmationOpen(true)}
                  disabled={uploadedDocs.length === 0 || deletingAll || loadingDocs}
                  className="flex items-center gap-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 border border-rose-700 px-2.5 py-1.5 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-2xs"
                  title="Delete all uploaded documents and indexed chunks"
                >
                  {deletingAll ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  Delete All
                </button>
              </div>
            </div>

            {docsNotice && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs flex items-center gap-1.5 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{docsNotice}</span>
              </div>
            )}

            {/* Error Banner */}
            {docsError && (
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs flex items-center justify-between gap-2 shrink-0">
                <span className="flex items-center gap-1.5 truncate">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="truncate">{docsError}</span>
                </span>
                <button
                  onClick={fetchUploadedDocuments}
                  className="text-amber-800 underline font-semibold text-xs hover:text-amber-900 shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Vertically Scrollable Document List */}
            <div className="min-h-0 max-h-[420px] overflow-y-auto space-y-2 pr-1 divide-y divide-slate-100">
              {loadingDocs && uploadedDocs.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-xs">
                  <RefreshCw className="w-5 h-5 animate-spin mx-auto text-indigo-500 mb-2" />
                  Loading indexed documents...
                </div>
              ) : uploadedDocs.length === 0 ? (
                <div className="py-8 text-center">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center mb-1.5">
                    <FolderOpen className="w-4 h-4" />
                  </div>
                  <div className="text-xs font-semibold text-slate-700">No Documents Uploaded Yet</div>
                  <p className="text-[11px] text-slate-400 max-w-xs mx-auto mt-0.5">
                    Upload and index files above to see them cataloged here.
                  </p>
                </div>
              ) : (
                displayedDocs.map((doc, idx) => {
                  const fmt = (doc.file_type || '').toLowerCase();
                  const fmtVariant = ['pdf', 'docx', 'csv', 'txt'].includes(fmt) ? fmt : 'default';
                  const formattedDate = formatUploadDate(doc.uploaded_at);
                  const formattedSize = formatFileSize(doc.file_size_bytes);

                  return (
                    <div
                      key={doc.document_id || idx}
                      className="pt-2.5 first:pt-0 p-2.5 rounded-lg border border-slate-100 hover:border-slate-300 hover:bg-slate-50/70 transition-all space-y-2 bg-white"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="font-semibold text-xs text-slate-800 truncate" title={doc.filename}>
                              {doc.filename}
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mt-0.5 font-mono flex-wrap">
                              {doc.version > 1 && (
                                <span className="px-1 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold">
                                  v{doc.version}
                                </span>
                              )}
                              {formattedSize && <span>{formattedSize}</span>}
                              {formattedSize && formattedDate && <span>•</span>}
                              {formattedDate && <span>{formattedDate}</span>}
                            </div>
                          </div>
                        </div>
                        <Badge variant={fmtVariant} size="xs">
                          {fmt ? `.${fmt}` : 'FILE'}
                        </Badge>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-100">
                        <span className="inline-flex items-center gap-1 font-mono font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md text-[11px]">
                          {doc.chunk_count}
                          <span className="font-sans font-normal text-[10px] text-slate-500">
                            {doc.chunk_count === 1 ? 'chunk' : 'chunks'}
                          </span>
                        </span>

                        <div className="flex items-center gap-1.5">
                          <Badge variant="Completed" size="xs">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600 inline mr-1" />
                            {doc.status || 'Indexed'}
                          </Badge>
                          {doc.document_id && (
                            <button
                              type="button"
                              onClick={() => handleDeleteDoc(doc)}
                              disabled={deletingDocId === doc.document_id}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition cursor-pointer disabled:opacity-50"
                              title={`Delete ${doc.filename} from vector store`}
                              aria-label={`Delete ${doc.filename}`}
                            >
                              {deletingDocId === doc.document_id ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin text-rose-600" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* View All / Show More Toggle */}
            {uploadedDocs.length > 3 && (
              <button
                type="button"
                onClick={() => setShowAllDocs((prev) => !prev)}
                className="w-full py-1.5 px-3 text-center text-xs font-semibold text-indigo-600 hover:text-indigo-800 bg-indigo-50/70 hover:bg-indigo-100/70 border border-indigo-200/60 rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 shrink-0 shadow-2xs"
              >
                {showAllDocs ? (
                  <>Show Less (Top 3)</>
                ) : (
                  <>View All ({uploadedDocs.length} Documents) • +{uploadedDocs.length - 3} more</>
                )}
              </button>
            )}

            {deleteAllConfirmationOpen && (
              <div
                className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/50 p-4"
                role="dialog"
                aria-modal="true"
                aria-labelledby="delete-all-documents-title"
                aria-describedby="delete-all-documents-description"
              >
                <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
                  <h3 id="delete-all-documents-title" className="text-base font-bold text-slate-900">
                    Delete all uploaded documents?
                  </h3>
                  <p id="delete-all-documents-description" className="mt-2 text-sm leading-6 text-slate-600">
                    Are you sure you want to delete all uploaded documents and their indexed chunks? This action cannot be undone.
                  </p>
                  <div className="mt-5 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDeleteAllConfirmationOpen(false)}
                      disabled={deletingAll}
                      className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteAllDocuments}
                      disabled={deletingAll}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-700 bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
                    >
                      {deletingAll && <RefreshCw className="h-4 w-4 animate-spin" />}
                      Delete All
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
