/**
 * Build a deterministic scope key representing the currently active document selection.
 */
export function getScopeKey(selectedDocIds = []) {
  if (!Array.isArray(selectedDocIds) || selectedDocIds.length === 0) {
    return '__ALL__';
  }
  const normalized = [...new Set(selectedDocIds.map((id) => String(id).trim()).filter(Boolean))].sort();
  return normalized.length > 0 ? normalized.join(',') : '__ALL__';
}

/**
 * Filter conversation history strictly to turns belonging to the current document scope
 * so switching projects does not leak stale project context into follow-up questions.
 */
export function buildScopedHistory(messages = [], selectedDocIds = [], limit = 8) {
  if (!Array.isArray(messages) || messages.length === 0) return [];
  const activeKey = getScopeKey(selectedDocIds);
  return messages
    .filter(
      (m) =>
        m &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0 &&
        (m.scopeKey ? m.scopeKey === activeKey : activeKey === '__ALL__')
    )
    .slice(-Math.max(1, limit))
    .map((m) => ({ role: m.role, content: m.content }));
}

/**
 * Normalize backend chat citations for EvidenceModal without fabricating missing confidence scores.
 */
export function normalizeCitationForModal(citations = []) {
  if (!Array.isArray(citations)) return [];
  return citations.map((c) => ({
    document_id: c?.document_id ?? null,
    filename: c?.filename || 'Unknown',
    chunk_id: c?.chunk_id ?? null,
    snippet: c?.snippet || '',
    confidence:
      typeof c?.similarity === 'number' && !Number.isNaN(c.similarity)
        ? Math.max(0, Math.min(1, c.similarity))
        : null,
  }));
}
