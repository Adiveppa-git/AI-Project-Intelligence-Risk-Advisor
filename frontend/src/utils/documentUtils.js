// Document formatting and statistics helpers for Document Ingestion

export function formatUploadDate(dateVal) {
  if (!dateVal || dateVal === 'Unknown' || dateVal === 'None' || dateVal === 'null') return null;
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return null;
  }
}

export function formatFileSize(bytes) {
  if (typeof bytes !== 'number' || isNaN(bytes) || bytes <= 0) return null;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function computeDocumentStats(res) {
  const docsList = Array.isArray(res) ? res : (res?.documents || []);
  const totalChunks = typeof res?.total_chunks === 'number'
    ? res.total_chunks
    : docsList.reduce((acc, d) => acc + (d.chunk_count || 0), 0);
  const totalDocuments = typeof res?.total_documents === 'number'
    ? res.total_documents
    : docsList.length;

  return {
    documents: docsList,
    totalDocuments,
    totalChunks,
  };
}

export const SUPPORTED_FILE_EXTENSIONS = ['.pdf', '.docx', '.csv', '.txt'];

export function getFileExtension(filename) {
  const name = String(filename || '').trim();
  const dotIdx = name.lastIndexOf('.');
  return dotIdx >= 0 ? name.slice(dotIdx).toLowerCase() : '';
}

export function getFileSelectionKey(fileItem) {
  const name = String(fileItem?.name || '').trim().toLowerCase();
  const size = typeof fileItem?.size === 'number' && Number.isFinite(fileItem.size) ? fileItem.size : 0;
  return `${name}::${size}`;
}

export function extractSelectedFiles(fileList) {
  if (!fileList) return [];
  return Array.from(fileList).filter(Boolean);
}

export function validateSelectedFiles(fileList, existingFiles = []) {
  const selected = extractSelectedFiles(fileList);
  const existingKeys = new Set(extractSelectedFiles(existingFiles).map(getFileSelectionKey));
  const seenKeys = new Set(existingKeys);
  const validFiles = [];
  const rejectedFiles = [];
  const duplicateFiles = [];

  for (const item of selected) {
    const key = getFileSelectionKey(item);
    if (seenKeys.has(key)) {
      duplicateFiles.push(item);
      continue;
    }
    seenKeys.add(key);

    const ext = getFileExtension(item?.name);
    if (SUPPORTED_FILE_EXTENSIONS.includes(ext)) {
      validFiles.push(item);
    } else {
      rejectedFiles.push(item);
    }
  }

  const totalBytes = validFiles.reduce(
    (sum, item) => sum + (typeof item?.size === 'number' && Number.isFinite(item.size) ? item.size : 0),
    0
  );

  const errorParts = [];
  if (rejectedFiles.length > 0) {
    errorParts.push(
      `Unsupported file format for ${rejectedFiles.map((f) => f?.name || 'file').join(', ')}. Supported formats: ${SUPPORTED_FILE_EXTENSIONS.join(', ')}.`
    );
  }
  if (duplicateFiles.length > 0) {
    errorParts.push(
      `Duplicate file selection ignored for ${duplicateFiles.map((f) => f?.name || 'file').join(', ')}.`
    );
  }
  const errorMessage = errorParts.length > 0 ? errorParts.join(' ') : null;

  return { validFiles, rejectedFiles, duplicateFiles, totalBytes, errorMessage };
}

export function createInitialBatchProgress(mode, files) {
  const list = extractSelectedFiles(files);
  return {
    mode,
    active: list.length > 0,
    total: list.length,
    completed: 0,
    succeeded: 0,
    failed: 0,
    totalChunksCreated: 0,
    percent: 0,
    currentFilename: null,
    items: list.map((item, index) => ({
      index,
      filename: item?.name || 'document',
      extension: getFileExtension(item?.name),
      fileSizeBytes: typeof item?.size === 'number' && Number.isFinite(item.size) ? item.size : 0,
      status: 'pending',
      chunksCreated: null,
      ingestionStatus: null,
      version: null,
      message: null,
      error: null,
      data: null,
    })),
  };
}

export function applyBatchProgressStart(progressState, { filename, index }) {
  if (!progressState) return progressState;
  return {
    ...progressState,
    active: true,
    currentFilename: filename,
    items: progressState.items.map((entry, idx) =>
      idx === index ? { ...entry, status: 'processing', error: null } : entry
    ),
  };
}

export function applyBatchProgressComplete(progressState, resultEntry, { index }) {
  if (!progressState) return progressState;
  const isOk = Boolean(resultEntry?.ok);
  const data = resultEntry?.data || null;
  const ingestionStatus = data?.ingestion_status || null;
  const chunksCreated =
    typeof data?.chunks_created === 'number' && Number.isFinite(data.chunks_created)
      ? data.chunks_created
      : null;
  const nextStatus = !isOk
    ? 'failed'
    : progressState.mode === 'index'
    ? ingestionStatus === 'duplicate_unchanged'
      ? 'duplicate'
      : 'indexed'
    : 'extracted';

  const completed = progressState.completed + 1;
  const succeeded = progressState.succeeded + (isOk ? 1 : 0);
  const failed = progressState.failed + (isOk ? 0 : 1);
  const totalChunksCreated =
    progressState.totalChunksCreated + (isOk && chunksCreated !== null ? chunksCreated : 0);
  const percent = progressState.total > 0 ? Math.round((completed / progressState.total) * 100) : 0;

  return {
    ...progressState,
    active: completed < progressState.total,
    completed,
    succeeded,
    failed,
    totalChunksCreated,
    percent,
    currentFilename: completed < progressState.total ? progressState.currentFilename : null,
    items: progressState.items.map((entry, idx) =>
      idx === index
        ? {
            ...entry,
            status: nextStatus,
            chunksCreated,
            ingestionStatus,
            version: data?.document?.version ?? null,
            message: data?.message || null,
            error: isOk ? null : resultEntry?.error || 'Operation failed',
            data,
          }
        : entry
    ),
  };
}

export function getUploadedDocumentDetails(doc) {
  if (!doc || typeof doc !== 'object') return null;

  const fmt = typeof doc.file_type === 'string' && doc.file_type.trim() ? doc.file_type.trim().toLowerCase() : null;
  const formattedSize =
    formatFileSize(doc.file_size_bytes) ||
    (typeof doc.file_size_bytes === 'number' && doc.file_size_bytes === 0 ? '0 B' : null);
  const extractedAt = formatUploadDate(doc.uploaded_at || doc.created_at);
  const metadataEntries = [];

  if (doc.detected_title) metadataEntries.push({ label: 'Detected Title', value: String(doc.detected_title) });
  if (doc.project_name) metadataEntries.push({ label: 'Project Name', value: String(doc.project_name) });
  if (doc.document_type) metadataEntries.push({ label: 'Document Type', value: String(doc.document_type) });
  if (Array.isArray(doc.detected_dates) && doc.detected_dates.length > 0) {
    metadataEntries.push({ label: 'Detected Dates', value: doc.detected_dates.join(', ') });
  }
  if (doc.metadata && typeof doc.metadata === 'object' && !Array.isArray(doc.metadata)) {
    for (const [key, val] of Object.entries(doc.metadata)) {
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        metadataEntries.push({ label: key, value: Array.isArray(val) ? val.join(', ') : String(val) });
      }
    }
  }

  const processingError =
    (typeof doc.error === 'string' && doc.error.trim()) ||
    (typeof doc.processing_error === 'string' && doc.processing_error.trim()) ||
    null;

  return {
    filename: doc.filename || 'Not available',
    format: fmt ? `.${fmt}` : 'Not available',
    size: formattedSize || 'Not available',
    status: doc.status || 'Not available',
    chunkCount: typeof doc.chunk_count === 'number' ? doc.chunk_count : null,
    extractedAt: extractedAt || 'Not available',
    documentId: doc.document_id || null,
    version: typeof doc.version === 'number' ? doc.version : null,
    contentHash: typeof doc.content_hash === 'string' && doc.content_hash.trim() ? doc.content_hash.trim() : null,
    metadataEntries,
    processingError,
  };
}

export async function runSequentialFileOperations(files, operation, callbacks = {}) {
  const queue = extractSelectedFiles(files);
  const { onItemStart, onItemComplete } = callbacks || {};
  const results = [];
  const successes = [];
  const failures = [];
  let lastSuccess = null;

  for (let index = 0; index < queue.length; index += 1) {
    const item = queue[index];
    const filename = item.name || 'document';
    if (typeof onItemStart === 'function') {
      onItemStart({ filename, index, total: queue.length });
    }
    try {
      const data = await operation(item);
      const entry = {
        filename,
        fileSizeBytes: typeof item.size === 'number' ? item.size : 0,
        ok: true,
        data,
        error: null,
      };
      results.push(entry);
      successes.push(entry);
      lastSuccess = data;
      if (typeof onItemComplete === 'function') {
        onItemComplete(entry, { index, total: queue.length });
      }
    } catch (err) {
      const entry = {
        filename,
        fileSizeBytes: typeof item.size === 'number' ? item.size : 0,
        ok: false,
        data: null,
        error: err?.message || 'Operation failed',
      };
      results.push(entry);
      failures.push(entry);
      if (typeof onItemComplete === 'function') {
        onItemComplete(entry, { index, total: queue.length });
      }
    }
  }

  return { results, successes, failures, lastSuccess };
}
