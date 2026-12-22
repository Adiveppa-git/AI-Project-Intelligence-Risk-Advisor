
// API Client for AI Project Intelligence & Risk Advisor Backend

const BASE_URL =
  import.meta.env?.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

const RETRYABLE_HTTP_STATUSES = new Set([502, 503, 504]);

export function isTransientRequestError(error) {
  if (!error) return false;
  if (error.isNetworkError || error.isTimeoutError) return true;
  if (typeof error.status === 'number' && RETRYABLE_HTTP_STATUSES.has(error.status)) {
    return true;
  }
  const msg = String(error.message || '');
  return (
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('ECONNREFUSED') ||
    msg.includes('ECONNRESET') ||
    msg.includes('network timeout') ||
    msg.includes('The operation was aborted')
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Centralized API request handler with bounded retries for transient network errors
 * and optional request timeout. Never retries permanent 4xx validation errors.
 */
async function requestOnce(endpoint, options = {}) {
  const url = `${BASE_URL}${endpoint}`;
  const {
    timeoutMs = 45000,
    retries: _ignoredRetries,
    retryDelayMs: _ignoredDelay,
    buildBody,
    ...restOptions
  } = options;

  const headers = { ...(restOptions.headers || {}) };
  const body = typeof buildBody === 'function' ? buildBody() : restOptions.body;

  if (
    body &&
    !(body instanceof FormData) &&
    !headers['Content-Type']
  ) {
    headers['Content-Type'] = 'application/json';
  }

  let timeoutId = null;
  let controller = null;
  let signal = restOptions.signal;

  if (!signal && typeof AbortController !== 'undefined' && timeoutMs > 0) {
    controller = new AbortController();
    signal = controller.signal;
    timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  }

  try {
    const response = await fetch(url, {
      ...restOptions,
      body,
      headers,
      signal,
    });

    if (!response.ok) {
      let errorDetail = `HTTP ${response.status} ${response.statusText}`;

      try {
        const errorJson = await response.json();

        if (errorJson.detail) {
          errorDetail =
            typeof errorJson.detail === 'string'
              ? errorJson.detail
              : JSON.stringify(errorJson.detail);
        }
      } catch {
        // Keep the default HTTP error message
      }

      const err = new Error(errorDetail);
      err.status = response.status;
      throw err;
    }

    return await response.json();
  } catch (error) {
    if (error?.name === 'AbortError' && controller?.signal?.aborted) {
      const timeoutErr = new Error(
        `Request to ${BASE_URL}${endpoint} timed out after ${Math.round(timeoutMs / 1000)}s.`
      );
      timeoutErr.isTimeoutError = true;
      timeoutErr.isNetworkError = true;
      throw timeoutErr;
    }

    if (
      error?.message &&
      (
        error.message.includes('Failed to fetch') ||
        error.message.includes('NetworkError') ||
        error.message.includes('fetch failed') ||
        error.message.includes('ECONNRESET') ||
        error.message.includes('ECONNREFUSED')
      )
    ) {
      const netErr = new Error(
        `Cannot connect to backend server at ${BASE_URL}. Please ensure FastAPI is running.`
      );

      netErr.isNetworkError = true;
      throw netErr;
    }

    throw error;
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}

export async function request(endpoint, options = {}) {
  const maxRetries = Number.isInteger(options.retries) && options.retries > 0 ? options.retries : 0;
  const retryDelayMs = typeof options.retryDelayMs === 'number' && options.retryDelayMs >= 0 ? options.retryDelayMs : 350;

  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await requestOnce(endpoint, options);
    } catch (error) {
      lastError = error;
      if (attempt >= maxRetries || !isTransientRequestError(error)) {
        throw error;
      }
      await sleep(retryDelayMs * (attempt + 1));
    }
  }
  throw lastError;
}

// API methods
export const api = {
  // Health & System
  getHealth: (options = {}) =>
    request('/health', { retries: 1, retryDelayMs: 250, timeoutMs: 8000, ...options }),

  // Milestone 1: Document Ingestion
  uploadDocument: (file, options = {}) => {
    const { projectId, projectName, ...restOptions } = options || {};
    return request('/api/documents/upload', {
      method: 'POST',
      retries: 2,
      timeoutMs: 60000,
      buildBody: () => {
        const formData = new FormData();
        formData.append('file', file);
        if (projectId) formData.append('project_id', projectId);
        if (projectName) formData.append('project_name', projectName);
        return formData;
      },
      ...restOptions,
    });
  },

  getDocuments: (options = {}) => {
    const { projectId, ...restOptions } = options || {};
    const endpoint = projectId
      ? `/api/documents?project_id=${encodeURIComponent(projectId)}`
      : '/api/documents';
    return request(endpoint, { retries: 1, retryDelayMs: 250, ...restOptions });
  },

  deleteDocument: (documentId, options = {}) =>
    request(`/api/documents/${encodeURIComponent(documentId)}`, {
      method: 'DELETE',
      ...options,
    }),

  deleteAllDocuments: (options = {}) => {
    const { projectId, ...restOptions } = options || {};
    if (!projectId) {
      return request('/api/documents/all', {
        method: 'DELETE',
        ...restOptions,
      });
    }
    return request(
      `/api/documents/all?project_id=${encodeURIComponent(projectId)}`,
      {
        method: 'DELETE',
        ...restOptions,
      }
    );
  },

  fetchSampleFile: async (sampleId) => {
    const res = await fetch(
      `${BASE_URL}/api/documents/sample-file/${encodeURIComponent(sampleId)}`
    );
    if (!res.ok) {
      throw new Error(`Could not load sample file '${sampleId}' (HTTP ${res.status}).`);
    }
    const contentType = res.headers.get('content-type') || 'application/octet-stream';
    const blob = await res.blob();
    return { blob, contentType };
  },

  // Milestone 1: RAG Pipeline
  indexDocument: (file, options = {}) => {
    const { projectId, projectName, ...restOptions } = options || {};
    return request('/api/rag/index', {
      method: 'POST',
      retries: 2,
      timeoutMs: 120000,
      buildBody: () => {
        const formData = new FormData();
        formData.append('file', file);
        if (projectId) formData.append('project_id', projectId);
        if (projectName) formData.append('project_name', projectName);
        return formData;
      },
      ...restOptions,
    });
  },

  searchRAG: (queryOrPayload, top_k = 5, options = {}) => {
    let body;

    if (
      typeof queryOrPayload === 'object' &&
      queryOrPayload !== null
    ) {
      body = JSON.stringify(queryOrPayload);
    } else {
      body = JSON.stringify({
        query: queryOrPayload,
        top_k,
      });
    }

    return request('/api/rag/search', {
      method: 'POST',
      body,
      ...options,
    });
  },

  getRAGStatus: (options = {}) =>
    request('/api/rag/status', { retries: 1, retryDelayMs: 250, ...options }),

  // Milestone 2: Autonomous Agents
  analyzeScope: (
    { query, text, top_k = 10, document_id, document_ids, project_id, filename },
    options = {}
  ) =>
    request('/api/agents/analyze-scope', {
      method: 'POST',
      body: JSON.stringify({
        query,
        text,
        top_k,
        document_id,
        document_ids: document_ids || [],
        ...(project_id ? { project_id } : {}),
        filename,
      }),
      ...options,
    }),

  detectRisks: (
    { query, text, top_k = 10, document_id, document_ids, project_id, filename },
    options = {}
  ) =>
    request('/api/agents/detect-risks', {
      method: 'POST',
      body: JSON.stringify({
        query,
        text,
        top_k,
        document_id,
        document_ids: document_ids || [],
        ...(project_id ? { project_id } : {}),
        filename,
      }),
      ...options,
    }),

  identifyBlockers: (
    { query, text, top_k = 10, document_id, document_ids, project_id, filename },
    options = {}
  ) =>
    request('/api/agents/identify-blockers', {
      method: 'POST',
      body: JSON.stringify({
        query,
        text,
        top_k,
        document_id,
        document_ids: document_ids || [],
        ...(project_id ? { project_id } : {}),
        filename,
      }),
      ...options,
    }),

  // Milestone 2: Multi-Agent Orchestrator
  analyzeProject: (
    { query, text, top_k = 15, document_ids, project_id, filename },
    options = {}
  ) =>
    request('/api/agents/analyze-project', {
      method: 'POST',
      timeoutMs: 120000,
      body: JSON.stringify({
        query,
        text,
        top_k,
        document_ids: document_ids || [],
        ...(project_id ? { project_id } : {}),
        filename,
      }),
      ...options,
    }),

  getLatestReport: (options = {}) => {
    const { projectId, ...restOptions } = options || {};
    if (!projectId) {
      return request('/api/agents/latest-report', restOptions);
    }
    return request(
      `/api/agents/latest-report?project_id=${encodeURIComponent(projectId)}`,
      restOptions
    );
  },

  getProjects: (options = {}) =>
    request('/api/agents/projects', { retries: 1, retryDelayMs: 250, ...options }),

  getPortfolioSummary: (options = {}) =>
    request('/api/agents/portfolio-summary', { retries: 1, retryDelayMs: 250, ...options }),

  analyzePortfolio: (payload = {}, options = {}) =>
    request('/api/agents/analyze-portfolio', {
      method: 'POST',
      timeoutMs: 180000,
      body: JSON.stringify(payload || {}),
      ...options,
    }),

  getAgentStatus: (options = {}) =>
    request('/api/agents/status', options),

  // Milestone 3: Documentation Generation
  generateDocumentation: (payload, options = {}) =>
    request('/api/agents/generate-documentation', {
      method: 'POST',
      body: JSON.stringify(payload),
      ...options,
    }),

  // Milestone 3: Conversational Project Intelligence Assistant
  chatWithProject: (payload, options = {}) =>
    request('/api/agents/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
      ...options,
    }),
};

export default api;
