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

export function extractSelectedFiles(fileList) {
  if (!fileList) return [];
  return Array.from(fileList).filter(Boolean);
}

export async function runSequentialFileOperations(files, operation) {
  const queue = extractSelectedFiles(files);
  const results = [];
  const successes = [];
  const failures = [];
  let lastSuccess = null;

  for (const item of queue) {
    try {
      const data = await operation(item);
      const entry = {
        filename: item.name || 'document',
        fileSizeBytes: typeof item.size === 'number' ? item.size : 0,
        ok: true,
        data,
        error: null,
      };
      results.push(entry);
      successes.push(entry);
      lastSuccess = data;
    } catch (err) {
      const entry = {
        filename: item.name || 'document',
        fileSizeBytes: typeof item.size === 'number' ? item.size : 0,
        ok: false,
        data: null,
        error: err?.message || 'Operation failed',
      };
      results.push(entry);
      failures.push(entry);
    }
  }

  return { results, successes, failures, lastSuccess };
}
