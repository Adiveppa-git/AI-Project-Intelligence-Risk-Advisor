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

export function extractSelectedFiles(fileList) {
  if (!fileList) return [];
  return Array.from(fileList).filter(Boolean);
}

export function validateSelectedFiles(fileList) {
  const selected = extractSelectedFiles(fileList);
  const validFiles = [];
  const rejectedFiles = [];

  for (const item of selected) {
    const name = String(item?.name || '').trim();
    const dotIdx = name.lastIndexOf('.');
    const ext = dotIdx >= 0 ? name.slice(dotIdx).toLowerCase() : '';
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

  const errorMessage =
    rejectedFiles.length > 0
      ? `Unsupported file format for ${rejectedFiles.map((f) => f?.name || 'file').join(', ')}. Supported formats: ${SUPPORTED_FILE_EXTENSIONS.join(', ')}.`
      : null;

  return { validFiles, rejectedFiles, totalBytes, errorMessage };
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
