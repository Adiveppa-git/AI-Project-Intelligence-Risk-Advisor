import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  Upload, 
  FileText, 
  CheckCircle2, 
  AlertCircle, 
  Sparkles, 
  Copy, 
  Check, 
  Database, 
  RefreshCw,
  FolderOpen,
  Trash2,
  X,
  ChevronDown,
  ChevronUp,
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
  getFileExtension,
  runSequentialFileOperations,
  createInitialBatchProgress,
  applyBatchProgressStart,
  applyBatchProgressComplete,
  getUploadedDocumentDetails,
} from '../utils/documentUtils';

export default function DocumentUpload({
  onNavigate,
  onAnalyzeText,
  onIndexSuccess,
  onSelectProject,
  latestReport = null,
  ragStatus = null,
  sessionKnowledgeDirty = false,
  activeProjectId = 'prj-ecap-2026-00',
  projects = [],
}) {
  const [targetProjectSelection, setTargetProjectSelection] = useState(null);
  const [docsFilterSelection, setDocsFilterSelection] = useState(null);
  const targetProjectId =
    targetProjectSelection?.forProject === activeProjectId
      ? targetProjectSelection.value
      : activeProjectId || 'prj-ecap-2026-00';
  const docsProjectFilter =
    docsFilterSelection?.forProject === activeProjectId
      ? docsFilterSelection.value
      : activeProjectId || 'all';
  const [files, setFiles] = useState([]);
  const [rejectedFiles, setRejectedFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);
  const [indexResult, setIndexResult] = useState(null);
  const [batchProgress, setBatchProgress] = useState(null);
  const [batchScopeSummary, setBatchScopeSummary] = useState(null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState(null);
  const actionInFlightRef = useRef(false);
  const deleteAllInFlightRef = useRef(false);

  // Uploaded and indexed documents state
  const [uploadedDocs, setUploadedDocs] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [docsError, setDocsError] = useState(null);
  const [totalChunksCount, setTotalChunksCount] = useState(0);
  const [expandedDocIds, setExpandedDocIds] = useState({});
  const [deletingDocId, setDeletingDocId] = useState(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [deleteAllError, setDeleteAllError] = useState(null);
  const [deleteAllConfirmationOpen, setDeleteAllConfirmationOpen] = useState(false);
  const [docsNotice, setDocsNotice] = useState(null);
  const [isDragging, setIsDragging] = useState(false);

  const targetProjectMeta = projects.find((p) => p.project_id === targetProjectId) || null;

  const fetchUploadedDocuments = useCallback(async (overrideFilter = undefined) => {
    try {
      setLoadingDocs(true);
      setDocsError(null);
      const effectiveFilter = overrideFilter !== undefined ? overrideFilter : docsProjectFilter;
      const queryOpts = effectiveFilter && effectiveFilter !== 'all'
        ? { projectId: effectiveFilter }
        : {};
      const res = await api.getDocuments(queryOpts);
      const stats = computeDocumentStats(res);
      setUploadedDocs(stats.documents);
      setTotalChunksCount(stats.totalChunks);
      return stats;
    } catch (err) {
      setDocsError(err.message || 'Failed to retrieve uploaded documents list');
      return null;
    } finally {
      setLoadingDocs(false);
    }
  }, [docsProjectFilter]);

  useEffect(() => {
    let active = true;
    const queryOpts = docsProjectFilter && docsProjectFilter !== 'all'
      ? { projectId: docsProjectFilter }
      : {};
    api
      .getDocuments(queryOpts)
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
  }, [docsProjectFilter]);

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

  const applySelectedFiles = (
    selectedFiles,
    preset = null,
    validationError = null,
    invalidFiles = []
  ) => {
    setFiles(selectedFiles);
    setRejectedFiles(invalidFiles);
    setUploadResult(null);
    setIndexResult(null);
    setBatchProgress(null);
    setError(validationError);
    setSelectedPreset(preset);
  };

  const handleRemoveSelectedFile = (removeIdx) => {
    if (actionInFlightRef.current || uploading || indexing) return;
    setFiles((prev) => prev.filter((_, idx) => idx !== removeIdx));
    setSelectedPreset(null);
    setUploadResult(null);
    setIndexResult(null);
    setBatchProgress(null);
    if (rejectedFiles.length === 0) {
      setError(null);
    }
  };

  const handleRemoveRejectedFile = (removeIdx) => {
    if (actionInFlightRef.current || uploading || indexing) return;
    const nextRejected = rejectedFiles.filter((_, idx) => idx !== removeIdx);
    setRejectedFiles(nextRejected);
    setError(
      nextRejected.length > 0
        ? `Unsupported file format for ${nextRejected.map((f) => f?.name || 'file').join(', ')}. Supported formats: .pdf, .docx, .csv, .txt.`
        : null
    );
  };

  const handleClearSelectedFiles = () => {
    if (actionInFlightRef.current || uploading || indexing) return;
    applySelectedFiles([], null, null, []);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (actionInFlightRef.current || uploading || indexing) return;
    const dropped = extractSelectedFiles(e.dataTransfer?.files);
    if (dropped.length > 0) {
      const { validFiles, rejectedFiles: invalidFiles, errorMessage } = validateSelectedFiles(dropped);
      applySelectedFiles(validFiles, null, errorMessage, invalidFiles);
    }
  };

  const handleFileChange = (e) => {
    if (actionInFlightRef.current || uploading || indexing) return;
    const selected = extractSelectedFiles(e.target?.files);
    if (e.target) {
      e.target.value = '';
    }
    if (selected.length > 0) {
      const { validFiles, rejectedFiles: invalidFiles, errorMessage } = validateSelectedFiles(selected);
      applySelectedFiles(validFiles, null, errorMessage, invalidFiles);
    }
  };

  const handleUpload = async () => {
    if (actionInFlightRef.current || uploading || indexing || files.length === 0) return;
    actionInFlightRef.current = true;
    try {
      setUploading(true);
      setError(null);
      setUploadResult(null);
      setIndexResult(null);
      setBatchProgress(createInitialBatchProgress('upload', files));

      const batch = await runSequentialFileOperations(
        files,
        (item) =>
          api.uploadDocument(item, {
            projectId: targetProjectId,
            projectName: targetProjectMeta?.project_name || undefined,
          }),
        {
          onItemStart: (info) => {
            setBatchProgress((prev) => applyBatchProgressStart(prev, info));
          },
          onItemComplete: (entry, info) => {
            setBatchProgress((prev) => applyBatchProgressComplete(prev, entry, info));
          },
        }
      );

      if (batch.lastSuccess) {
        setUploadResult(batch.lastSuccess);
      }
      if (batch.failures.length > 0) {
        setError(
          batch.failures.map((f) => `${f.filename}: ${f.error}`).join(' | ')
        );
      }
    } catch (err) {
      setError(err.message || 'Failed to upload document');
    } finally {
      actionInFlightRef.current = false;
      setUploading(false);
    }
  };

  const handleOpenRagSearch = () => {
    if (typeof onSelectProject === 'function' && targetProjectId) {
      onSelectProject(targetProjectId);
    }
    onNavigate('rag');
  };

  const handleIndexRAG = async () => {
    if (actionInFlightRef.current || uploading || indexing || files.length === 0) return;
    actionInFlightRef.current = true;
    const activeTargetPid = targetProjectId;
    const activeTargetName =
      projects.find((p) => p.project_id === activeTargetPid)?.project_name ||
      activeTargetPid;
    let indexedAny = false;
    try {
      setIndexing(true);
      setError(null);
      setIndexResult(null);
      setBatchScopeSummary(null);
      setBatchProgress(createInitialBatchProgress('index', files));

      const batch = await runSequentialFileOperations(
        files,
        (item) =>
          api.indexDocument(item, {
            projectId: activeTargetPid,
            projectName: targetProjectMeta?.project_name || undefined,
          }),
        {
          onItemStart: (info) => {
            setBatchProgress((prev) => applyBatchProgressStart(prev, info));
          },
          onItemComplete: (entry, info) => {
            setBatchProgress((prev) => applyBatchProgressComplete(prev, entry, info));
          },
        }
      );

      indexedAny = batch.succeeded > 0;
      if (files.length === 1 && batch.lastSuccess) {
        setIndexResult(batch.lastSuccess);
      }
      if (batch.failures.length > 0) {
        setError(
          batch.failures.map((f) => `${f.filename}: ${f.error}`).join(' | ')
        );
      }

      if (indexedAny) {
        setTargetProjectSelection({ forProject: activeTargetPid, value: activeTargetPid });
        setDocsFilterSelection({ forProject: activeTargetPid, value: activeTargetPid });
        if (typeof onSelectProject === 'function') {
          onSelectProject(activeTargetPid);
        }
        const syncedStats = await fetchUploadedDocuments(activeTargetPid);
        setBatchScopeSummary({
          projectId: activeTargetPid,
          projectName: activeTargetName,
          projectChunks: syncedStats?.totalChunks ?? null,
          projectDocs: syncedStats?.documents?.length ?? null,
          portfolioChunks:
            typeof batch.lastSuccess?.total_chunks === 'number'
              ? batch.lastSuccess.total_chunks
              : ragStatus?.indexed_chunks ?? null,
        });
      } else {
        await fetchUploadedDocuments();
      }
    } catch (err) {
      setError(err.message || 'Failed to index document in vector store');
      await fetchUploadedDocuments();
    } finally {
      if (indexedAny && typeof onIndexSuccess === 'function') {
        onIndexSuccess(activeTargetPid);
      }
      actionInFlightRef.current = false;
      setIndexing(false);
    }
  };

  const handleSelectPreset = async (preset) => {
    if (actionInFlightRef.current || uploading || indexing) return;
    const isBinarySample = ['charter', 'meeting_notes', 'progress_report', 'task_list'].includes(preset?.id);
    if (isBinarySample) {
      try {
        setError(null);
        const { blob, contentType } = await api.fetchSampleFile(preset.id);
        const realFile = new File([blob], preset.filename, { type: contentType });
        applySelectedFiles([realFile], preset, null, []);
        return;
      } catch (err) {
        if (preset.type === 'pdf' || preset.type === 'docx') {
          setError(err?.message || `Could not load ${preset.filename} sample bytes from backend.`);
          return;
        }
      }
    }
    const blob = new Blob([preset.text], { type: 'text/plain' });
    const virtualFile = new File([blob], preset.filename, { type: 'text/plain' });
    applySelectedFiles([virtualFile], preset, null, []);
  };

  const toggleDocExpanded = (docId) => {
    if (!docId) return;
    setExpandedDocIds((prev) => ({
      ...prev,
      [docId]: !prev[docId],
    }));
  };

  const handleDeleteDoc = async (doc) => {
    if (!doc?.document_id || deletingDocId) return;
    try {
      setDeletingDocId(doc.document_id);
      setDocsError(null);
      setDocsNotice(null);
      await api.deleteDocument(doc.document_id);
      if (typeof onIndexSuccess === 'function') {
        onIndexSuccess(doc.project_id || docsProjectFilter);
      }
      await fetchUploadedDocuments();
      setDocsNotice(`${doc.filename} was deleted successfully.`);
    } catch (err) {
      setDocsError(err.message || `Failed to delete ${doc.filename}`);
    } finally {
      setDeletingDocId(null);
    }
  };

  const deleteScopeProjectId =
    docsProjectFilter && docsProjectFilter !== 'all'
      ? docsProjectFilter
      : activeProjectId || null;
  const deleteScopeProjectMeta =
    projects.find((p) => p.project_id === deleteScopeProjectId) || null;
  const deleteScopeProjectName =
    deleteScopeProjectMeta?.project_name || deleteScopeProjectId || 'Selected Project';
  const deleteScopeDocs = deleteScopeProjectId
    ? uploadedDocs.filter(
        (d) => !d.project_id || d.project_id === deleteScopeProjectId
      )
    : uploadedDocs;
  const deleteScopeChunksCount = deleteScopeDocs.reduce(
    (sum, d) => sum + (d.chunk_count || 0),
    0
  );

  const handleDeleteAllDocuments = async () => {
    if (
      deleteAllInFlightRef.current ||
      deletingAll ||
      uploadedDocs.length === 0 ||
      deleteScopeDocs.length === 0
    ) {
      return;
    }
    deleteAllInFlightRef.current = true;
    try {
      setDeletingAll(true);
      setDeleteAllError(null);
      setDocsError(null);
      setDocsNotice(null);
      const result = await api.deleteAllDocuments(
        deleteScopeProjectId ? { projectId: deleteScopeProjectId } : {}
      );
      setExpandedDocIds({});
      if (typeof onIndexSuccess === 'function') {
        onIndexSuccess(deleteScopeProjectId || '__all__');
      }
      await fetchUploadedDocuments();
      setDeleteAllConfirmationOpen(false);

      if (result.partial_failure) {
        setDocsError(
          `Deleted ${result.deleted_documents} document(s) and ${result.deleted_chunks} chunk(s) from ${deleteScopeProjectName}. ${result.failed_documents.length} document(s) could not be deleted; ${result.remaining_chunks} total chunk(s) remain.`
        );
      } else {
        setDocsNotice(
          `Deleted ${result.deleted_documents} document(s) and ${result.deleted_chunks} indexed chunk(s) from ${deleteScopeProjectName}.`
        );
      }
    } catch (err) {
      const msg = err.message || 'Failed to delete all uploaded documents';
      setDeleteAllError(msg);
      setDocsError(msg);
    } finally {
      deleteAllInFlightRef.current = false;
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
  const isProcessing = uploading || indexing;
  const totalSelectedBytes = files.reduce((acc, item) => acc + (item.size || 0), 0);
  const activeText = uploadResult?.extracted_text ?? uploadResult?.text ?? selectedPreset?.text;
  const docFilename = indexResult?.document?.filename || indexResult?.filename || file?.name || 'document';
  const activeProjectMeta = projects.find((p) => p.project_id === activeProjectId) || null;
  const effectiveRagStatus = activeProjectMeta
    ? {
        status: ragStatus?.status || 'ready',
        indexed_documents: activeProjectMeta.document_count,
        indexed_chunks: activeProjectMeta.chunk_count,
        last_updated_at: activeProjectMeta.last_indexed_at || null,
        is_outdated: Boolean(activeProjectMeta.is_outdated),
      }
    : ragStatus;
  const outdatedInfo = checkAnalysisOutdated(latestReport, effectiveRagStatus, sessionKnowledgeDirty);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#172638] tracking-tight flex items-center gap-2">
          <Upload className="w-5 h-5 text-[#147D70]" />
          Multi-Format Document Ingestion
        </h1>
        <p className="text-xs sm:text-sm text-[#334155] mt-1">
          Upload project documents in <strong className="text-[#172638]">PDF, DOCX, CSV, or TXT</strong> format. The FastAPI backend extracts text, analyzes metadata, and generates clean parsed representations for RAG indexing and autonomous agent analysis.
        </p>
      </div>

      {/* Responsive Two-Column Ingestion Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 lg:items-start">
        {/* Left Column (~65% on Desktop): Presets, Dropzone, Actions, Preview */}
        <div className="lg:col-span-2 flex flex-col gap-4 min-h-0">
          {/* Preset Selector */}
          <div className="bg-white rounded-lg border border-[#DCE1DA] p-4 shadow-sm shrink-0">
            <h3 className="text-xs font-bold text-[#172638] uppercase tracking-[0.08em] mb-1 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#147D70]" />
              Load Realistic Enterprise Sample Document
            </h3>
            <p className="text-xs text-[#334155] mb-2.5">
              Select a sample document below to simulate realistic enterprise project files:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2.5">
              {SAMPLE_DATASETS.map((p) => {
                const isSelected = selectedPreset?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={isProcessing}
                    onClick={() => handleSelectPreset(p)}
                    title={p.title}
                    className={`flex flex-col p-2.5 rounded-md border text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'border-[#147D70] bg-[#ECF5F0]/80 ring-1 ring-[#147D70]/30'
                        : 'border-[#DCE1DA] bg-[#F9FAF8] hover:border-[#147D70]/60 hover:bg-[#EFF2EE]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase border ${
                        p.type === 'pdf' ? 'bg-[#FDF1F0] text-[#A83832] border-[#E8AEAA]' :
                        p.type === 'docx' ? 'bg-[#EFF6FB] text-[#1D4ED8] border-[#BFDBFE]' :
                        p.type === 'csv' ? 'bg-[#ECF5F0] text-[#1E5C40] border-[#A7D7BE]' :
                        'bg-[#EFF2EE] text-[#334155] border-[#CED5CC]'
                      }`}>
                        {p.type}
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#147D70]" />}
                    </div>
                    <div className="font-semibold text-xs text-[#172638] leading-snug line-clamp-2 break-words" title={p.title}>
                      {p.title}
                    </div>
                    <div className="text-[11px] text-[#475569] truncate mt-auto pt-1" title={p.filename}>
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
            className={`rounded-lg border-2 border-dashed transition-all p-4 sm:p-5 text-center flex flex-col items-center justify-center min-h-[164px] ${
              isDragging 
                ? 'border-[#147D70] bg-[#ECF5F0] ring-2 ring-[#147D70]/25' 
                : 'border-[#CED5CC] hover:border-[#147D70] bg-white'
            }`}
          >
            <div className="w-10 h-10 rounded-md bg-[#E7F4F2] border border-[#A7D7BE] text-[#147D70] flex items-center justify-center mb-2 shrink-0">
              <FolderOpen className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-[#172638] text-xs sm:text-sm">
              {files.length > 1
                ? `${files.length} valid files ready`
                : file
                ? file.name
                : 'Choose files or select a preset above'}
            </h3>
            <p className="text-xs text-[#334155] mt-0.5 max-w-sm">
              Supported file formats: <code className="text-[#0F5D53] font-semibold">.pdf, .docx, .csv, .txt</code>
            </p>
            {projects.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2 text-xs">
                <label htmlFor="upload-target-project" className="font-semibold text-[#172638]">
                  Target Project:
                </label>
                <select
                  id="upload-target-project"
                  data-testid="upload-target-project"
                  value={targetProjectId}
                  onChange={(e) =>
                    setTargetProjectSelection({
                      forProject: activeProjectId,
                      value: e.target.value,
                    })
                  }
                  disabled={isProcessing}
                  className="max-w-[280px] rounded-md border border-[#CED5CC] bg-[#F9FAF8] px-2.5 py-1 text-xs font-semibold text-[#172638] focus:outline-hidden focus:ring-1 focus:ring-[#147D70] cursor-pointer"
                >
                  {projects.map((p) => (
                    <option key={p.project_id} value={p.project_id}>
                      {p.project_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {(files.length > 0 || rejectedFiles.length > 0) && (
              <div
                data-testid="selected-files-preview"
                className="mt-3 w-full max-w-2xl rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] text-left overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE1DA] bg-[#EFF2EE] px-3 py-1.5 text-xs">
                  <span className="font-bold text-[#172638]">
                    Selected Files Preview ({files.length} valid
                    {rejectedFiles.length > 0 ? `, ${rejectedFiles.length} unsupported` : ''})
                  </span>
                  {files.length > 0 && (
                    <span className="font-mono text-[#0F5D53] font-semibold">
                      {formatFileSize(totalSelectedBytes) || `${totalSelectedBytes} B`} total
                    </span>
                  )}
                </div>
                <ul className="max-h-44 overflow-y-auto divide-y divide-[#DCE1DA] bg-white">
                  {files.map((item, idx) => {
                    const ext = getFileExtension(item.name).replace('.', '');
                    const fmtVariant = ['pdf', 'docx', 'csv', 'txt'].includes(ext) ? ext : 'default';
                    const sizeText = formatFileSize(item.size) || `${item.size ?? 0} B`;
                    return (
                      <li
                        key={`${item.name}-${idx}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-3.5 h-3.5 text-[#147D70] shrink-0" />
                          <span className="font-semibold text-[#172638] truncate" title={item.name}>
                            {item.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Badge variant={fmtVariant} size="xs">
                            {ext ? `.${ext}` : 'FILE'}
                          </Badge>
                          <span className="font-mono text-[11px] text-[#334155]">{sizeText}</span>
                          <Badge variant="Completed" size="xs">Valid</Badge>
                          <button
                            type="button"
                            disabled={isProcessing}
                            onClick={() => handleRemoveSelectedFile(idx)}
                            aria-label={`Remove ${item.name}`}
                            title={`Remove ${item.name}`}
                            className="p-0.5 rounded text-[#475569] hover:text-[#DC2626] hover:bg-[#FDF1F0] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                  {rejectedFiles.map((item, idx) => {
                    const ext = getFileExtension(item.name);
                    const sizeText = formatFileSize(item.size) || `${item.size ?? 0} B`;
                    return (
                      <li
                        key={`rejected-${item.name}-${idx}`}
                        className="flex items-center justify-between gap-2 bg-[#FDF1F0] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <AlertCircle className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
                          <span className="font-semibold text-[#A83832] truncate" title={item.name}>
                            {item.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Badge variant="default" size="xs">
                            {ext || 'unknown'}
                          </Badge>
                          <span className="font-mono text-[11px] text-[#7F1D1D]">{sizeText}</span>
                          <Badge variant="Critical" size="xs">Unsupported</Badge>
                          <button
                            type="button"
                            disabled={isProcessing}
                            onClick={() => handleRemoveRejectedFile(idx)}
                            aria-label={`Remove unsupported ${item.name}`}
                            title={`Dismiss ${item.name}`}
                            className="p-0.5 rounded text-[#A83832] hover:text-[#7F1D1D] hover:bg-[#FEE2E2] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 shrink-0">
              <label
                className={`px-3.5 py-1.5 bg-[#F9FAF8] text-[#172638] font-semibold text-xs rounded-lg transition border border-[#CED5CC] ${
                  isProcessing ? 'opacity-50 cursor-not-allowed pointer-events-none' : 'cursor-pointer hover:bg-[#EFF2EE] hover:border-[#147D70]/50'
                }`}
              >
                Browse Files
                <input
                  type="file"
                  multiple
                  disabled={isProcessing}
                  accept=".pdf,.docx,.csv,.txt"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              {(files.length > 0 || rejectedFiles.length > 0) && (
                <button
                  type="button"
                  onClick={handleClearSelectedFiles}
                  disabled={isProcessing}
                  className="px-3 py-1.5 bg-white hover:bg-[#EFF2EE] disabled:opacity-50 text-[#334155] font-semibold text-xs rounded-lg transition border border-[#CED5CC] flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear Selection
                </button>
              )}

              <button
                type="button"
                onClick={handleUpload}
                disabled={files.length === 0 || isProcessing}
                className="px-3.5 py-1.5 bg-[#F9FAF8] hover:bg-[#EFF2EE] border border-[#CED5CC] disabled:opacity-50 disabled:cursor-not-allowed text-[#172638] font-semibold text-xs rounded-md transition shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                {uploading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#147D70]" />
                    {files.length > 1 ? `Parsing ${files.length} Documents...` : 'Parsing Document...'}
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5 text-[#147D70]" />
                    Extract Document Metadata
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleIndexRAG}
                disabled={files.length === 0 || isProcessing}
                className="px-3.5 py-1.5 bg-[#147D70] hover:bg-[#10665B] disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-xs rounded-md transition shadow-xs flex items-center gap-1.5 cursor-pointer"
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
            <div className="p-3.5 bg-[#FDF1F0] border border-[#E8AEAA] rounded-xl text-[#991B1B] text-xs flex items-start gap-2.5 shrink-0">
              <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Operation Failed</p>
                <p className="mt-0.5 text-[#7F1D1D]">{error}</p>
              </div>
            </div>
          )}

          {batchProgress && (batchProgress.active || batchProgress.total > 1) && (
            <div
              data-testid={batchProgress.total > 1 ? 'batch-operation-result' : 'batch-progress-panel'}
              className={`p-3.5 rounded-xl text-xs space-y-2.5 shrink-0 border ${
                batchProgress.active
                  ? 'bg-[#E7F4F2] border-[#A7D7BE] text-[#172638]'
                  : batchProgress.failed === batchProgress.total
                  ? 'bg-[#FDF1F0] border-[#E8AEAA] text-[#991B1B]'
                  : batchProgress.failed > 0
                  ? 'bg-[#FDF6EA] border-[#E6C78A] text-[#8F5D0D]'
                  : 'bg-[#ECF5F0] border-[#A7D7BE] text-[#1E5C40]'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5">
                  {batchProgress.active ? (
                    <RefreshCw className="w-4 h-4 shrink-0 mt-0.5 animate-spin text-[#147D70]" />
                  ) : batchProgress.failed === batchProgress.total ? (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
                  )}
                  <div>
                    <p className="font-bold text-[#172638]">
                      {batchProgress.active
                        ? batchProgress.mode === 'index'
                          ? `Indexing Documents (${batchProgress.completed}/${batchProgress.total} processed)`
                          : `Extracting Metadata (${batchProgress.completed}/${batchProgress.total} processed)`
                        : batchProgress.mode === 'index'
                        ? batchProgress.failed === batchProgress.total
                          ? `Batch RAG Indexing Failed (0/${batchProgress.total} succeeded)`
                          : batchProgress.failed > 0
                          ? `Partial RAG Indexing (${batchProgress.succeeded}/${batchProgress.total} succeeded, ${batchProgress.failed} failed)`
                          : `Batch RAG Indexing Complete (${batchProgress.succeeded}/${batchProgress.total} succeeded)`
                        : batchProgress.failed === batchProgress.total
                        ? `Metadata Extraction Failed (0/${batchProgress.total} succeeded)`
                        : batchProgress.failed > 0
                        ? `Partial Metadata Extraction (${batchProgress.succeeded}/${batchProgress.total} succeeded, ${batchProgress.failed} failed)`
                        : `Metadata Extraction Succeeded (${batchProgress.succeeded}/${batchProgress.total} files)`}
                    </p>
                    <p className="text-xs text-[#334155] mt-0.5">
                      {batchProgress.active && batchProgress.currentFilename
                        ? `Processing ${batchProgress.currentFilename}...`
                        : `${batchProgress.succeeded} succeeded · ${batchProgress.failed} failed`}
                      {batchProgress.mode === 'index' && !batchProgress.active && batchProgress.succeeded > 0 && (
                        <>
                          {' · '}
                          <strong>{batchProgress.totalChunksCreated}</strong> indexed chunks in batch
                          {batchScopeSummary && typeof batchScopeSummary.projectChunks === 'number' ? (
                            <>
                              {' · '}
                              <span>{batchScopeSummary.projectName}: <strong>{batchScopeSummary.projectChunks}</strong> chunks</span>
                              {typeof batchScopeSummary.portfolioChunks === 'number' && (
                                <> · Portfolio ChromaDB total: {batchScopeSummary.portfolioChunks} chunks</>
                              )}
                            </>
                          ) : totalChunksCount > 0 ? (
                            ` · Knowledge base total: ${totalChunksCount} chunks`
                          ) : null}
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#172638]">
                    {batchProgress.percent}%
                  </span>
                  {!batchProgress.active && batchProgress.mode === 'index' && batchProgress.succeeded > 0 && (
                    <button
                      type="button"
                      onClick={handleOpenRagSearch}
                      className="px-3 py-1 bg-[#147D70] hover:bg-[#10665B] text-white rounded text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Open RAG Search
                    </button>
                  )}
                </div>
              </div>

              <div
                role="progressbar"
                aria-label="Document batch processing progress"
                aria-valuenow={batchProgress.percent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2.5 w-full overflow-hidden rounded-full bg-white border border-[#DCE1DA]"
              >
                <div
                  className={`h-full transition-all duration-200 ${
                    batchProgress.active
                      ? 'bg-[#147D70]'
                      : batchProgress.failed === batchProgress.total
                      ? 'bg-[#DC2626]'
                      : batchProgress.failed > 0
                      ? 'bg-[#D97706]'
                      : 'bg-[#059669]'
                  }`}
                  style={{ width: `${batchProgress.percent}%` }}
                />
              </div>

              <div className="space-y-1 pl-1">
                {batchProgress.items.map((item, idx) => (
                  <div key={`${item.filename}-${idx}`} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono truncate text-[#172638]">{item.filename}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge
                        variant={
                          item.status === 'failed'
                            ? 'Critical'
                            : item.status === 'duplicate'
                            ? 'Pending'
                            : item.status === 'processing'
                            ? 'in_progress'
                            : item.status === 'pending'
                            ? 'secondary'
                            : 'Completed'
                        }
                        size="xs"
                      >
                        {item.status === 'processing'
                          ? 'Processing'
                          : item.status === 'pending'
                          ? 'Pending'
                          : item.status === 'failed'
                          ? 'Failed'
                          : item.status === 'duplicate'
                          ? 'Duplicate'
                          : item.status === 'extracted'
                          ? 'Extracted'
                          : 'Indexed'}
                      </Badge>
                      <span className="font-medium text-[#1E293B]">
                        {item.status === 'pending'
                          ? 'Waiting'
                          : item.status === 'processing'
                          ? 'Processing...'
                          : item.status === 'failed'
                          ? `Failed (${item.error})`
                          : batchProgress.mode === 'index'
                          ? item.ingestionStatus === 'duplicate_unchanged'
                            ? 'Duplicate (Unchanged)'
                            : item.ingestionStatus === 'updated'
                            ? `Updated v${item.version ?? 2} (${item.chunksCreated ?? 0} chunks)`
                            : `Indexed (${item.chunksCreated ?? 0} chunks)`
                          : `Extracted (${item.data?.text?.length ?? 0} chars${formatFileSize(item.fileSizeBytes) ? ` · ${formatFileSize(item.fileSizeBytes)}` : ''})`}
                      </span>
                      {item.status === 'extracted' && batchProgress.mode === 'upload' && item.data && (
                        <button
                          type="button"
                          onClick={() => setUploadResult(item.data)}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer border ${
                            uploadResult?.document_id === item.data.document_id
                              ? 'bg-[#147D70] text-white border-[#147D70]'
                              : 'bg-white text-[#172638] border-[#CED5CC] hover:bg-[#EFF2EE]'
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
                  ? 'bg-[#FDF6EA] border-[#E6C78A] text-[#8F5D0D]'
                  : 'bg-[#ECF5F0] border-[#A7D7BE] text-[#1E5C40]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    indexResult.ingestion_status === 'duplicate_unchanged'
                      ? 'text-[#D97706]'
                      : 'text-[#059669]'
                  }`}
                />
                <div>
                  <p className="font-bold">
                    {indexResult.ingestion_status === 'duplicate_unchanged'
                      ? 'Duplicate Document Detected — Existing Index Preserved'
                      : indexResult.ingestion_status === 'updated'
                      ? `Updated Document Indexed (v${indexResult.previous_version ?? 1} → v${indexResult.document?.version ?? 2})`
                      : 'Successfully Indexed Incrementally into ChromaDB'}
                  </p>
                  <p className="mt-0.5 text-[#1E293B]">
                    {indexResult.message || (
                      <>
                        Indexed <strong>{indexResult.chunks_created}</strong> semantic chunks from <em>{docFilename}</em>.
                      </>
                    )}
                    {indexResult.total_chunks !== undefined && (
                      <span className="ml-1 font-medium">
                        {batchScopeSummary && typeof batchScopeSummary.projectChunks === 'number'
                          ? `${batchScopeSummary.projectName}: ${batchScopeSummary.projectChunks} chunks · Portfolio ChromaDB total: `
                          : 'Portfolio ChromaDB total: '}
                        <strong>{indexResult.total_chunks}</strong>.
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <button
                onClick={handleOpenRagSearch}
                className={`px-3 py-1 text-white rounded text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  indexResult.ingestion_status === 'duplicate_unchanged'
                    ? 'bg-[#D97706] hover:bg-[#B45309]'
                    : 'bg-[#147D70] hover:bg-[#10665B]'
                }`}
              >
                Open RAG Search
              </button>
            </div>
          )}

          {outdatedInfo.isOutdated && (
            <div
              data-testid="upload-analysis-outdated-banner"
              className="p-3 bg-[#FDF6EA] border border-[#E6C78A] rounded-lg text-[#1E293B] text-xs flex items-center justify-between gap-2 shrink-0"
            >
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D97706] shrink-0" />
                <span>
                  <strong className="text-[#8F5D0D]">New knowledge indexed:</strong> Existing Multi-Agent &amp; Dashboard reports do not reflect recent changes yet.
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('orchestrator')}
                className="px-3 py-1 bg-[#D97706] hover:bg-[#B45309] text-white rounded-md font-semibold whitespace-nowrap cursor-pointer"
              >
                Run Fresh Analysis
              </button>
            </div>
          )}

          {/* Extracted Text Preview */}
          {activeText && (
            <div className="bg-white rounded-lg border border-[#DCE1DA] p-4 shadow-sm shrink-0">
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#147D70]" />
                  Extracted Document Text Preview
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCopyText}
                    className="text-xs text-[#172638] hover:text-[#147D70] flex items-center gap-1 font-medium px-2.5 py-1 rounded bg-[#F9FAF8] border border-[#CED5CC] hover:bg-[#EFF2EE] transition cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-[#059669]" /> : <Copy className="w-3.5 h-3.5 text-[#147D70]" />}
                    {copied ? 'Copied' : 'Copy Text'}
                  </button>
                  <button
                    onClick={() =>
                      onAnalyzeText(
                        activeText,
                        uploadResult?.filename || selectedPreset?.filename || file?.name || null
                      )
                    }
                    className="text-xs bg-[#147D70] hover:bg-[#10665B] text-white flex items-center gap-1 font-medium px-3 py-1 rounded-md transition cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Analyze with Multi-Agent
                  </button>
                </div>
              </div>

              <div className="bg-[#F8FAFC] border border-[#DCE1DA] rounded-md p-3.5 font-mono text-xs text-[#1E293B] max-h-72 overflow-y-auto whitespace-pre-wrap leading-relaxed select-text">
                {activeText}
              </div>
            </div>
          )}
        </div>

        {/* Right Column (~35% on Desktop): Specifications & Uploaded Documents */}
        <div className="flex flex-col gap-4 min-h-0">
          {/* Highlighted Supported Formats Specification */}
          <div className="bg-white rounded-lg border border-[#DCE1DA] overflow-hidden shadow-sm shrink-0">
            <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#F9FAF8] border-b border-[#DCE1DA] text-[#172638]">
              <h4 className="text-xs font-bold tracking-[0.06em] flex items-center gap-1.5 uppercase">
                <FileText className="w-3.5 h-3.5 text-[#147D70] shrink-0" />
                Supported Formats Specification
              </h4>
              <span className="text-[11px] text-[#0F5D53] font-semibold bg-[#E7F4F2] px-2 py-0.5 rounded border border-[#A7D7BE]">
                4 Formats
              </span>
            </div>

            <div className="p-3 grid grid-cols-2 gap-2 bg-white">
              {/* PDF */}
              <div className="bg-[#F9FAF8] p-2.5 rounded-md border border-[#DCE1DA] flex items-center justify-between gap-1.5">
                <div className="min-w-0">
                  <span className="font-bold text-xs text-[#172638] block">PDF</span>
                  <span className="text-[11px] text-[#334155] font-mono block truncate">PyMuPDF</span>
                </div>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-[#FDF1F0] text-[#A83832] border border-[#E8AEAA] shrink-0">
                  .pdf
                </span>
              </div>

              {/* DOCX */}
              <div className="bg-[#F9FAF8] p-2.5 rounded-md border border-[#DCE1DA] flex items-center justify-between gap-1.5">
                <div className="min-w-0">
                  <span className="font-bold text-xs text-[#172638] block">DOCX</span>
                  <span className="text-[11px] text-[#334155] font-mono block truncate">python-docx</span>
                </div>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-[#EFF6FB] text-[#1D4ED8] border border-[#BFDBFE] shrink-0">
                  .docx
                </span>
              </div>

              {/* CSV */}
              <div className="bg-[#F9FAF8] p-2.5 rounded-md border border-[#DCE1DA] flex items-center justify-between gap-1.5">
                <div className="min-w-0">
                  <span className="font-bold text-xs text-[#172638] block">CSV</span>
                  <span className="text-[11px] text-[#334155] font-mono block truncate">Tabular records</span>
                </div>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-[#ECF5F0] text-[#1E5C40] border border-[#A7D7BE] shrink-0">
                  .csv
                </span>
              </div>

              {/* TXT */}
              <div className="bg-[#F9FAF8] p-2.5 rounded-md border border-[#DCE1DA] flex items-center justify-between gap-1.5">
                <div className="min-w-0">
                  <span className="font-bold text-xs text-[#172638] block">TXT</span>
                  <span className="text-[11px] text-[#334155] font-mono block truncate">Direct UTF-8</span>
                </div>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-[#EFF2EE] text-[#334155] border border-[#CED5CC] shrink-0">
                  .txt
                </span>
              </div>
            </div>
          </div>

          {/* Uploaded Documents Panel */}
          <div className="bg-white rounded-lg border border-[#DCE1DA] p-3.5 sm:p-4 shadow-sm flex flex-col min-h-0 space-y-3">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE1DA] pb-2.5 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#172638] tracking-tight flex items-center gap-1.5">
                  <Database className="w-4 h-4 text-[#147D70] shrink-0" />
                  <span>Uploaded Documents</span>
                </h3>
                <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                  <Badge variant="primary" size="xs">
                    {uploadedDocs.length} {uploadedDocs.length === 1 ? 'Document' : 'Documents'}
                  </Badge>
                  <Badge variant="secondary" size="xs">
                    {totalChunksCount} {totalChunksCount === 1 ? 'Indexed Chunk' : 'Indexed Chunks'}
                  </Badge>
                </div>
                {projects.length > 0 && (
                  <div className="mt-2">
                    <label htmlFor="uploaded-docs-project-filter" className="sr-only">
                      Filter uploaded documents by project
                    </label>
                    <select
                      id="uploaded-docs-project-filter"
                      data-testid="uploaded-docs-project-filter"
                      value={docsProjectFilter}
                      onChange={(e) =>
                        setDocsFilterSelection({
                          forProject: activeProjectId,
                          value: e.target.value,
                        })
                      }
                      className="w-full max-w-[240px] rounded-md border border-[#CED5CC] bg-[#F9FAF8] px-2 py-1 text-[11px] font-semibold text-[#172638] focus:outline-hidden focus:ring-1 focus:ring-[#147D70] cursor-pointer"
                    >
                      <option value="all">All Indexed Projects</option>
                      {projects.map((p) => (
                        <option key={p.project_id} value={p.project_id}>
                          {p.project_name} ({p.document_count})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={fetchUploadedDocuments}
                  disabled={loadingDocs || deletingAll}
                  className="flex items-center gap-1 text-xs font-semibold text-[#172638] hover:text-[#147D70] bg-[#F9FAF8] hover:bg-[#EFF2EE] border border-[#CED5CC] px-2.5 py-1.5 rounded-md transition disabled:opacity-50 cursor-pointer shadow-2xs"
                  title="Refresh uploaded documents list"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#147D70] ${loadingDocs ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteAllError(null);
                    setDeleteAllConfirmationOpen(true);
                  }}
                  disabled={uploadedDocs.length === 0 || deletingAll || loadingDocs}
                  className="flex items-center gap-1 text-xs font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] px-2.5 py-1.5 rounded-md transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-2xs"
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
              <div className="p-2.5 bg-[#ECF5F0] border border-[#A7D7BE] rounded-lg text-[#1E5C40] text-xs flex items-center gap-1.5 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                <span>{docsNotice}</span>
              </div>
            )}

            {/* Error Banner */}
            {docsError && (
              <div className="p-2.5 bg-[#FDF6EA] border border-[#E6C78A] rounded-lg text-[#8F5D0D] text-xs flex items-center justify-between gap-2 shrink-0">
                <span className="flex items-center gap-1.5 truncate">
                  <AlertCircle className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                  <span className="truncate">{docsError}</span>
                </span>
                <button
                  onClick={fetchUploadedDocuments}
                  className="text-[#8F5D0D] underline font-semibold text-xs hover:text-[#172638] shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Vertically Scrollable Document List */}
            <div className="min-h-0 max-h-[340px] overflow-y-auto space-y-2 pr-1 pb-2 divide-y divide-[#DCE1DA]">
              {loadingDocs && uploadedDocs.length === 0 ? (
                <div className="py-8 text-center text-[#334155] text-xs">
                  <RefreshCw className="w-5 h-5 animate-spin mx-auto text-[#147D70] mb-2" />
                  Loading indexed documents...
                </div>
              ) : uploadedDocs.length === 0 ? (
                <div className="py-8 text-center">
                  <div className="w-9 h-9 rounded-lg bg-[#EFF2EE] border border-[#DCE1DA] text-[#147D70] mx-auto flex items-center justify-center mb-1.5">
                    <FolderOpen className="w-4 h-4" />
                  </div>
                  <div className="text-xs font-bold text-[#172638]">No Documents Uploaded Yet</div>
                  <p className="text-xs text-[#334155] max-w-xs mx-auto mt-0.5">
                    Upload and index files above to see them cataloged here.
                  </p>
                </div>
              ) : (
                uploadedDocs.map((doc, idx) => {
                  const fmt = (doc.file_type || '').toLowerCase();
                  const fmtVariant = ['pdf', 'docx', 'csv', 'txt'].includes(fmt) ? fmt : 'default';
                  const formattedDate = formatUploadDate(doc.uploaded_at);
                  const formattedSize = formatFileSize(doc.file_size_bytes);
                  const docKey = doc.document_id || `${doc.filename}-${idx}`;
                  const isExpanded = Boolean(expandedDocIds[docKey]);
                  const details = isExpanded ? getUploadedDocumentDetails(doc) : null;

                  return (
                    <div
                      key={docKey}
                      className="pt-2.5 first:pt-0 p-2.5 rounded-md border border-[#DCE1DA] hover:border-[#147D70]/50 hover:bg-white transition-all space-y-2 bg-[#F9FAF8]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-[#147D70] shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="font-bold text-xs text-[#172638] truncate" title={doc.filename}>
                              {doc.filename}
                            </div>
                            {(doc.project_name || doc.project_id) && (
                              <div className="text-[10px] font-semibold text-[#0F5D53] truncate mt-0.5" title={doc.project_name || doc.project_id}>
                                {doc.project_name || doc.project_id}
                              </div>
                            )}
                            <div className="flex items-center gap-1.5 text-[11px] text-[#334155] mt-0.5 font-mono flex-wrap tabular-nums">
                              {doc.version > 1 && (
                                <span className="px-1.5 py-0.2 rounded bg-[#E7F4F2] text-[#0F5D53] border border-[#A7D7BE] font-semibold">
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

                      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-[#DCE1DA]">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-[#172638] bg-[#EFF2EE] border border-[#DCE1DA] px-2 py-0.5 rounded-md text-[11px]">
                          {doc.chunk_count}
                          <span className="font-sans font-normal text-[11px] text-[#334155]">
                            {doc.chunk_count === 1 ? 'chunk' : 'chunks'}
                          </span>
                        </span>

                        <div className="flex items-center gap-1.5">
                          <Badge variant="Completed" size="xs">
                            <CheckCircle2 className="w-3 h-3 text-[#059669] inline mr-1" />
                            {doc.status || 'Indexed'}
                          </Badge>
                          <button
                            type="button"
                            onClick={() => toggleDocExpanded(docKey)}
                            aria-expanded={isExpanded}
                            aria-label={`Toggle details for ${doc.filename}`}
                            title={isExpanded ? 'Hide document details' : 'Show document details'}
                            data-testid={`toggle-doc-details-${docKey}`}
                            className="p-1 text-[#334155] hover:text-[#147D70] hover:bg-[#EFF2EE] rounded transition cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {doc.document_id && (
                            <button
                              type="button"
                              onClick={() => handleDeleteDoc(doc)}
                              disabled={deletingDocId === doc.document_id || deletingAll}
                              className="p-1 text-[#475569] hover:text-[#DC2626] hover:bg-[#FDF1F0] rounded transition cursor-pointer disabled:opacity-50"
                              title={`Delete ${doc.filename} from vector store`}
                              aria-label={`Delete ${doc.filename}`}
                            >
                              {deletingDocId === doc.document_id ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#DC2626]" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {isExpanded && details && (
                        <div
                          data-testid="uploaded-doc-details"
                          className="rounded-lg border border-[#DCE1DA] bg-white p-2.5 text-[11px] space-y-1.5"
                        >
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                            <div>
                              <span className="text-[#475569] block text-[10px]">Filename</span>
                              <span className="font-semibold text-[#172638] break-all">{details.filename}</span>
                            </div>
                            <div>
                              <span className="text-[#475569] block text-[10px]">Format</span>
                              <span className="font-mono font-semibold text-[#147D70]">{details.format}</span>
                            </div>
                            <div>
                              <span className="text-[#475569] block text-[10px]">File Size</span>
                              <span className="font-mono text-[#1E293B]">{details.size}</span>
                            </div>
                            <div>
                              <span className="text-[#475569] block text-[10px]">Status</span>
                              <span className="font-semibold text-[#059669]">{details.status}</span>
                            </div>
                            <div>
                              <span className="text-[#475569] block text-[10px]">Indexed Chunks</span>
                              <span className="font-mono text-[#1E293B]">
                                {details.chunkCount !== null ? details.chunkCount : 'Not available'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#475569] block text-[10px]">Extraction / Index Timestamp</span>
                              <span className="text-[#1E293B]">{details.extractedAt}</span>
                            </div>
                            {details.version !== null && (
                              <div>
                                <span className="text-[#475569] block text-[10px]">Version</span>
                                <span className="font-mono text-[#1E293B]">v{details.version}</span>
                              </div>
                            )}
                            {details.documentId && (
                              <div>
                                <span className="text-[#475569] block text-[10px]">Document ID</span>
                                <span className="font-mono text-[10px] text-[#334155] break-all">
                                  {details.documentId}
                                </span>
                              </div>
                            )}
                          </div>
                          {details.contentHash && (
                            <div>
                              <span className="text-[#475569] block text-[10px]">Content Hash</span>
                              <span className="font-mono text-[10px] text-[#334155] break-all">
                                {details.contentHash}
                              </span>
                            </div>
                          )}
                          {details.metadataEntries.length > 0 ? (
                            <div className="pt-1 border-t border-[#DCE1DA] space-y-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-[#147D70] block">
                                Available Metadata
                              </span>
                              {details.metadataEntries.map((entry) => (
                                <div key={entry.label} className="flex justify-between gap-2">
                                  <span className="text-[#334155]">{entry.label}</span>
                                  <span className="font-medium text-[#172638] text-right break-all">
                                    {entry.value}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="pt-1 border-t border-[#DCE1DA] text-[10px] text-[#475569]">
                              Additional parsed header metadata is not stored in the knowledge-base index record.
                            </p>
                          )}
                          {details.processingError && (
                            <div className="p-2 rounded border border-[#E8AEAA] bg-[#FDF1F0] text-[#991B1B] text-[11px]">
                              <strong>Processing Error:</strong> {details.processingError}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {deleteAllConfirmationOpen && (
              <div
                className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/45 p-4"
                role="dialog"
                aria-modal="true"
                aria-labelledby="delete-all-documents-title"
                aria-describedby="delete-all-documents-description"
              >
                <div className="w-full max-w-md rounded-xl border border-[#DCE1DA] bg-white p-5 shadow-2xl">
                  <h3 id="delete-all-documents-title" className="text-base font-bold text-[#172638]">
                    Delete all uploaded documents?
                  </h3>
                  <p id="delete-all-documents-description" className="mt-2 text-sm leading-6 text-[#334155]">
                    Are you sure you want to delete all uploaded documents and their indexed chunks? This action cannot be undone. This will remove{' '}
                    <strong className="text-[#172638]">{deleteScopeDocs.length}</strong> indexed document record{deleteScopeDocs.length === 1 ? '' : 's'} and{' '}
                    <strong className="text-[#172638]">{deleteScopeChunksCount}</strong> indexed chunk{deleteScopeChunksCount === 1 ? '' : 's'} from{' '}
                    <strong className="text-[#0F5D53]">{deleteScopeProjectName}</strong>. Documents belonging to other projects will not be affected. Original uploaded binary files are not stored by this application.
                  </p>
                  {deleteAllError && (
                    <div className="mt-3 rounded-lg border border-[#E8AEAA] bg-[#FDF1F0] px-3 py-2 text-xs text-[#991B1B]">
                      {deleteAllError}
                    </div>
                  )}
                  <div className="mt-5 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteAllError(null);
                        setDeleteAllConfirmationOpen(false);
                      }}
                      disabled={deletingAll}
                      className="rounded-lg border border-[#CED5CC] bg-[#F9FAF8] px-3.5 py-2 text-sm font-semibold text-[#172638] transition hover:bg-[#EFF2EE] disabled:opacity-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteAllDocuments}
                      disabled={deletingAll || deleteScopeDocs.length === 0}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
                    >
                      {deletingAll && <RefreshCw className="h-4 w-4 animate-spin" />}
                      Confirm Delete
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
