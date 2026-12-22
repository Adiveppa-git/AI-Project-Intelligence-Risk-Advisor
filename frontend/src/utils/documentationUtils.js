/**
 * Utilities for Milestone 3 Phase 2.4 Documentation Workspace:
 * - Payload validation & construction for POST /api/agents/generate-documentation
 * - Safe HTTP 422 / error sanitization (never exposing stack traces)
 * - Deterministic Markdown parsing & combined export helpers
 */

export const DOCUMENT_TYPE_OPTIONS = [
  {
    id: 'user_stories',
    label: 'User Stories',
    shortLabel: 'User Stories',
    description: 'Agile user stories grounded in deliverables, objectives, in-scope items, and source acceptance constraints.',
  },
  {
    id: 'risk_register',
    label: 'Risk Register',
    shortLabel: 'Risk Register',
    description: 'Categorized risks, severity, explicit likelihood, linked owners, status, and mitigations.',
  },
  {
    id: 'action_items',
    label: 'Action Item List',
    shortLabel: 'Action Item List',
    description: 'Structured action items, assignees, priorities, deadlines, and pending decisions.',
  },
];

export const DEFAULT_DOCUMENT_TYPES = ['user_stories', 'risk_register', 'action_items'];

const VALID_TYPE_SET = new Set([
  ...DEFAULT_DOCUMENT_TYPES,
  'scope',
  'status_report',
  'completed_work',
]);

/**
 * Normalize and validate selected document types.
 */
export function normalizeDocumentTypes(selectedTypes) {
  if (!Array.isArray(selectedTypes)) return [];
  const seen = new Set();
  const out = [];
  for (const t of selectedTypes) {
    if (typeof t === 'string' && VALID_TYPE_SET.has(t) && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

/**
 * Resolve a non-empty normalized document identifier from an uploaded/indexed document object.
 */
export function resolveDocumentId(doc) {
  if (!doc || typeof doc !== 'object') return '';
  const candidate = doc.document_id ?? doc.id ?? doc.doc_id ?? '';
  return typeof candidate === 'string' ? candidate.trim() : String(candidate || '').trim();
}

/**
 * Extract unique, valid document IDs from a list of uploaded/indexed documents.
 */
export function extractValidDocumentIds(docs) {
  if (!Array.isArray(docs)) return [];
  const seen = new Set();
  const out = [];
  for (const doc of docs) {
    const id = resolveDocumentId(doc);
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/**
 * Toggle a normalized document ID in the selection array without duplicates or empty IDs.
 */
export function toggleSelectedDocId(prevIds, rawDocId) {
  const docId = typeof rawDocId === 'string' ? rawDocId.trim() : String(rawDocId || '').trim();
  const current = Array.isArray(prevIds)
    ? Array.from(new Set(prevIds.filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim())))
    : [];
  if (!docId) return current;
  return current.includes(docId) ? current.filter((id) => id !== docId) : [...current, docId];
}

/**
 * Reconcile previously selected IDs against a refreshed uploaded-documents list.
 */
export function reconcileSelectedDocIds(prevIds, docs) {
  const validSet = new Set(extractValidDocumentIds(docs));
  if (!Array.isArray(prevIds) || validSet.size === 0) return [];
  const out = [];
  const seen = new Set();
  for (const raw of prevIds) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (id && validSet.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/**
 * Build a validated DocumentationGenerationRequest payload for one of three mutually exclusive source modes:
 * - 'existing_report'
 * - 'uploaded_documents'
 * - 'raw_text'
 */
export function buildDocumentationPayload({
  mode,
  report = null,
  selectedDocIds = [],
  text = '',
  filename = '',
  topK = 15,
  query = '',
  documentTypes = DEFAULT_DOCUMENT_TYPES,
}) {
  const cleanTypes = normalizeDocumentTypes(documentTypes);
  if (cleanTypes.length === 0) {
    return {
      valid: false,
      error: 'Select at least one document type before generating documentation.',
    };
  }

  if (mode === 'existing_report') {
    if (!report || typeof report !== 'object') {
      return {
        valid: false,
        error: 'No existing project analysis report is available. Run Multi-Agent Analysis first or choose another source mode.',
      };
    }
    return {
      valid: true,
      payload: {
        report,
        document_types: cleanTypes,
      },
    };
  }

  if (mode === 'uploaded_documents') {
    const cleanIds = Array.from(
      new Set(
        (Array.isArray(selectedDocIds) ? selectedDocIds : [])
          .filter((id) => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim())
      )
    );

    if (cleanIds.length === 0) {
      return {
        valid: false,
        error: 'Select at least one indexed document to generate documentation.',
      };
    }

    const numericTopK = Number.isFinite(Number(topK))
      ? Math.max(1, Math.min(50, Math.round(Number(topK))))
      : 15;

    const payload = {
      top_k: numericTopK,
      document_types: cleanTypes,
    };

    if (cleanIds.length === 1) {
      payload.document_id = cleanIds[0];
    } else {
      payload.document_ids = cleanIds;
    }

    if (typeof query === 'string' && query.trim()) {
      payload.query = query.trim();
    }

    return { valid: true, payload };
  }

  if (mode === 'raw_text') {
    if (typeof text !== 'string' || !text.trim()) {
      return {
        valid: false,
        error: 'Enter project text before generating documentation.',
      };
    }

    const payload = {
      text: text.trim(),
      document_types: cleanTypes,
    };

    if (typeof filename === 'string' && filename.trim()) {
      payload.filename = filename.trim();
    }

    return { valid: true, payload };
  }

  return {
    valid: false,
    error: `Unsupported source selection mode: ${String(mode || 'unknown')}.`,
  };
}

/**
 * Sanitize backend HTTP / validation errors so users see actionable text and never raw stack traces.
 */
export function sanitizeApiError(error) {
  if (!error) return 'An unexpected error occurred while generating documentation.';
  const rawMessage = typeof error === 'string' ? error : error.message || '';
  const trimmed = rawMessage.trim();
  if (!trimmed) return 'Documentation generation failed. Please verify your inputs and retry.';

  // Strip raw Python stack traces if ever returned unexpectedly
  if (trimmed.includes('Traceback (most recent call last)') || /File "[^"]+\.py", line \d+/.test(trimmed)) {
    return 'Documentation generation failed due to an unexpected server error. Please try again.';
  }

  // Parse Pydantic JSON array validation details if serialized by api.js
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const msgs = parsed
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const loc = Array.isArray(item.loc)
              ? item.loc.filter((part) => part !== 'body').join('.')
              : '';
            const msg = typeof item.msg === 'string' ? item.msg.replace(/^Value error,\s*/i, '') : '';
            if (loc && msg) return `${loc}: ${msg}`;
            return msg || null;
          })
          .filter(Boolean);
        if (msgs.length > 0) {
          return msgs.join(' | ');
        }
      }
    } catch {
      // Fall through to clean text check
    }
  }

  return trimmed.replace(/^Value error,\s*/i, '');
}

/**
 * Combine generated Markdown sections from all non-null documents in bundle order.
 */
export function combineDocumentsMarkdown(bundle) {
  if (!bundle || typeof bundle !== 'object') return '';
  const parts = [
    bundle.scope_document?.markdown,
    bundle.risk_register?.markdown,
    bundle.action_item_report?.markdown,
    bundle.status_report?.markdown,
    bundle.user_stories?.markdown,
    bundle.completed_work_report?.markdown,
  ]
    .filter((md) => typeof md === 'string' && md.trim().length > 0)
    .map((md) => md.trim());

  return parts.join('\n\n---\n\n');
}

/**
 * Parse Markdown text into safe structured blocks (headings, tables, lists, paragraphs) for preview rendering.
 */
export function parseMarkdownBlocks(markdown) {
  if (typeof markdown !== 'string' || !markdown.trim()) return [];
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // ATX Headings (# to ####)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    // Markdown pipe table (header + separator |---|---| + rows)
    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|[\s:|-]+\|/.test(lines[i + 1].trim())
    ) {
      const splitRow = (rowStr) =>
        rowStr
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split(/(?<!\\)\|/)
          .map((cell) => cell.replace(/\\\|/g, '|').trim());

      const headers = splitRow(trimmed);
      i += 2; // Skip header and separator lines
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitRow(lines[i].trim()));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Unordered list (- or *)
    if (/^[-*]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list (1. 2. ...)
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (gather contiguous non-special lines)
    const paraLines = [trimmed];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('|') &&
      !/^---+$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
  }

  return blocks;
}

/**
 * Tokenize lightweight inline Markdown (**bold**, *italic*, `code`) into safe plain-text descriptors.
 * Never evaluates HTML or dangerouslySetInnerHTML payloads.
 */
export function tokenizeInlineMarkdown(text) {
  if (typeof text !== 'string' || !text) return [];
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g).filter(Boolean);
  return parts.map((part) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return { type: 'bold', value: part.slice(2, -2) };
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return { type: 'italic', value: part.slice(1, -1) };
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return { type: 'code', value: part.slice(1, -1) };
    }
    return { type: 'text', value: part };
  });
}

/**
 * Copy Markdown text to clipboard cleanly with status result.
 */
export async function copyMarkdownText(markdown, clipboardObj = null) {
  if (typeof markdown !== 'string' || !markdown.trim()) {
    return { ok: false, error: 'No Markdown content is available to copy.' };
  }
  const navClip =
    clipboardObj || (typeof navigator !== 'undefined' ? navigator.clipboard : null);
  if (!navClip || typeof navClip.writeText !== 'function') {
    return { ok: false, error: 'Clipboard access is unavailable in this browser context.' };
  }
  try {
    await navClip.writeText(markdown);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to copy Markdown to clipboard.' };
  }
}

/**
 * Trigger a client-side Markdown (.md) file download with no extra backend endpoint.
 */
export function downloadMarkdownFile(filename, markdown, docObj = null, urlObj = null) {
  if (typeof markdown !== 'string' || !markdown.trim()) {
    return { ok: false, error: 'No Markdown content is available to download.' };
  }
  const targetDoc = docObj || (typeof document !== 'undefined' ? document : null);
  const targetUrl = urlObj || (typeof URL !== 'undefined' ? URL : null);
  if (!targetDoc || !targetUrl || typeof targetUrl.createObjectURL !== 'function') {
    return { ok: false, error: 'File download is unavailable in this environment.' };
  }
  try {
    const safeName = (filename || 'documentation.md').replace(/[^a-zA-Z0-9._-]/g, '_');
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const objectUrl = targetUrl.createObjectURL(blob);
    const link = targetDoc.createElement('a');
    link.href = objectUrl;
    link.download = safeName.endsWith('.md') ? safeName : `${safeName}.md`;
    targetDoc.body?.appendChild(link);
    link.click();
    targetDoc.body?.removeChild(link);
    targetUrl.revokeObjectURL?.(objectUrl);
    return { ok: true, filename: link.download };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to download Markdown file.' };
  }
}

export function escapeCsvCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(headers, rows) {
  if (!Array.isArray(headers) || headers.length === 0) return '';
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = (Array.isArray(rows) ? rows : []).map((row) =>
    headers.map((_, idx) => escapeCsvCell(row?.[idx] ?? '')).join(',')
  );
  return [headerLine, ...dataLines].join('\r\n');
}

export function buildRiskRegisterCsv(riskDoc) {
  if (!riskDoc?.entries?.length) return '';
  return buildCsvContent(
    ['Risk ID', 'Title', 'Category', 'Severity', 'Likelihood', 'Owner', 'Owner Source', 'Derived Status', 'Source Status', 'Affected Item', 'Mitigation', 'Mitigation Source', 'AI Recommendation', 'Sources'],
    riskDoc.entries.map((r) => [
      r.risk_id,
      r.title,
      r.category,
      r.severity,
      r.likelihood || 'Not specified',
      r.owner || 'Unassigned',
      r.owner_source || 'unassigned',
      r.derived_status || r.status,
      r.source_status || 'Not specified',
      r.affected_milestone_or_deliverable || 'Not specified',
      r.mitigation || 'Not specified',
      r.mitigation_source === 'source_supported'
        ? 'Source-supported'
        : r.mitigation_source === 'ai_generated'
        ? 'AI-generated recommendation'
        : 'Not specified',
      r.ai_recommended_mitigation || '',
      (r.merged_sources || []).join('; '),
    ])
  );
}

export function buildActionItemsCsv(actionDoc) {
  if (!actionDoc?.action_items?.length) return '';
  return buildCsvContent(
    ['Action ID', 'Description', 'Owner', 'Deadline', 'Priority', 'Status', 'Source Document'],
    actionDoc.action_items.map((a) => [
      a.action_id,
      a.description,
      a.assigned_person || a.assignee || 'Unassigned',
      a.deadline && a.deadline !== 'Not specified' ? a.deadline : a.due_date || 'Not specified',
      a.priority || 'Medium',
      a.current_status || 'Pending',
      a.source_document || 'Unknown',
    ])
  );
}

function resolveCsvEvidenceLabel(evidenceList, fallbackDocs = [], evidenceStatus = null) {
  const list = Array.isArray(evidenceList) ? evidenceList : [];
  const hasSnippet = list.some((ev) => {
    const snip = typeof ev?.snippet === 'string' ? ev.snippet.trim().toLowerCase() : '';
    return Boolean(snip && snip !== 'not specified' && snip !== 'n/a' && snip !== 'none');
  });
  const docs = Array.from(
    new Set([
      ...list.map((e) => e?.filename).filter((f) => f && f !== 'Unknown'),
      ...(Array.isArray(fallbackDocs) ? fallbackDocs.filter((f) => f && f !== 'Unknown') : []),
    ])
  );
  if (hasSnippet && evidenceStatus !== 'document_level') {
    return docs.length ? `Verified snippet: ${docs.join('; ')}` : 'Verified snippet';
  }
  if (docs.length || evidenceStatus === 'document_level') {
    return docs.length ? `Doc ref only (no snippet): ${docs.join('; ')}` : 'Doc ref only (no snippet)';
  }
  return 'Unverified (no source snippet)';
}

export function buildUserStoriesCsv(storiesDoc) {
  if (!storiesDoc?.stories?.length) return '';
  return buildCsvContent(
    ['Story ID', 'Role', 'Role Source', 'Title', 'User Story', 'Source Type', 'Owner', 'Target Date', 'Acceptance Criteria', 'Evidence Provenance'],
    storiesDoc.stories.map((s) => [
      s.story_id,
      s.role,
      s.role_source,
      s.title,
      s.user_story,
      s.source_type,
      s.owner || 'Unassigned',
      s.target_date || 'Not specified',
      s.acceptance_criteria?.length ? s.acceptance_criteria.join(' | ') : 'Not specified in source documents',
      resolveCsvEvidenceLabel(s.supporting_evidence, storiesDoc.source_documents, s.evidence_status),
    ])
  );
}

export function buildCompletedWorkCsv(completedDoc) {
  if (!completedDoc?.items?.length) return '';
  return buildCsvContent(
    ['Item ID', 'Type', 'Title', 'Owner', 'Completed / Target Date', 'Evidence Provenance'],
    completedDoc.items.map((c) => [
      c.item_id,
      c.source_type,
      c.title,
      c.owner || 'Unknown',
      c.completed_or_target_date || 'Not specified',
      resolveCsvEvidenceLabel(c.evidence, completedDoc.source_documents, c.evidence_status),
    ])
  );
}

export function downloadCsvFile(filename, csvText, docObj = null, urlObj = null) {
  if (typeof csvText !== 'string' || !csvText.trim()) {
    return { ok: false, error: 'No tabular data is available for CSV export.' };
  }
  const targetDoc = docObj || (typeof document !== 'undefined' ? document : null);
  const targetUrl = urlObj || (typeof URL !== 'undefined' ? URL : null);
  if (!targetDoc || !targetUrl || typeof targetUrl.createObjectURL !== 'function') {
    return { ok: false, error: 'CSV download is unavailable in this environment.' };
  }
  try {
    const safeName = (filename || 'export.csv').replace(/[^a-zA-Z0-9._-]/g, '_');
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
    const objectUrl = targetUrl.createObjectURL(blob);
    const link = targetDoc.createElement('a');
    link.href = objectUrl;
    link.download = safeName.endsWith('.csv') ? safeName : `${safeName}.csv`;
    targetDoc.body?.appendChild(link);
    link.click();
    targetDoc.body?.removeChild(link);
    targetUrl.revokeObjectURL?.(objectUrl);
    return { ok: true, filename: link.download };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to download CSV file.' };
  }
}

/**
 * Count how many documents inside a DocumentationBundleResponse were populated.
 */
export function countGeneratedDocuments(bundle) {
  if (!bundle || typeof bundle !== 'object') return 0;
  return [
    bundle.scope_document,
    bundle.risk_register,
    bundle.action_item_report,
    bundle.status_report,
    bundle.user_stories,
    bundle.completed_work_report,
  ].filter(Boolean).length;
}
