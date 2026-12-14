import React from 'react';
import {
  AlertTriangle,
  FileSearch,
  GitCompare,
  HelpCircle,
  Info,
  ShieldAlert,
} from 'lucide-react';
import Badge from '../Badge';
import { getFileFormatBadge, isValidFilename } from '../../utils/evidenceProvenance';

function hasVerifiedSnippetText(ev) {
  if (typeof ev === 'string') {
    const clean = ev.trim().toLowerCase();
    return Boolean(clean && clean !== 'not specified' && clean !== 'n/a' && clean !== 'none');
  }
  const snip = typeof ev?.snippet === 'string' ? ev.snippet.trim() : '';
  return Boolean(snip && snip.toLowerCase() !== 'not specified' && snip.toLowerCase() !== 'n/a' && snip.toLowerCase() !== 'none');
}

/**
 * Compact badge + inspect button clarifying verified source snippet vs. document reference vs. missing status.
 */
export function EvidenceTrigger({
  evidence = [],
  sourceDocuments = [],
  evidenceStatus = null,
  label = 'Evidence',
  onInspect,
}) {
  const evidenceList = Array.isArray(evidence) ? evidence : [];
  const validFiles = Array.from(
    new Set([
      ...evidenceList.map((ev) => ev?.filename).filter(isValidFilename),
      ...(Array.isArray(sourceDocuments) ? sourceDocuments.filter(isValidFilename) : []),
    ])
  );

  const verifiedSnippets = evidenceList.filter(hasVerifiedSnippetText);
  const count = verifiedSnippets.length;
  const primaryFile = validFiles[0] || null;
  const formatBadge = primaryFile ? getFileFormatBadge(primaryFile) : null;

  if (count > 0 && evidenceStatus !== 'document_level' && typeof onInspect === 'function') {
    return (
      <button
        type="button"
        onClick={() => onInspect(verifiedSnippets, `${label} — Verified Source Snippet`, primaryFile)}
        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-[11px] font-medium text-emerald-800 transition-colors cursor-pointer"
        title="Verified supporting excerpt extracted from source document — click to inspect snippet"
      >
        <FileSearch className="w-3 h-3 shrink-0 text-emerald-700" />
        <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Snippet:</span>
        <span>
          {primaryFile ? primaryFile : `${count} snippet${count === 1 ? '' : 's'}`}
        </span>
        {formatBadge && (
          <span className="text-[9px] font-mono font-bold uppercase opacity-80">
            {formatBadge.ext}
          </span>
        )}
      </button>
    );
  }

  if (validFiles.length > 0 || evidenceStatus === 'document_level') {
    const docDisplay = validFiles[0] || 'Source document';
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-sky-200 bg-sky-50 text-[11px] font-medium text-sky-700"
        title="Document reference only — no narrow verbatim source excerpt was linked to this item"
      >
        <Info className="w-3 h-3 shrink-0" />
        <span>Doc ref only: {docDisplay}</span>
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 text-[11px] text-slate-500"
      title="No explicit supporting snippet or document attribution extracted"
    >
      <HelpCircle className="w-3 h-3 shrink-0 text-slate-400" />
      <span>Unverified / No snippet</span>
    </span>
  );
}

/**
 * Displays data-transparency disclosures:
 * - Conflicting evidence across sources (with side-by-side statements & evidence inspect trigger)
 * - Missing / unverified information notices
 * - Partial agent failure advisories
 */
export default function DocumentationEvidence({
  conflictingEvidence = [],
  missingInformation = [],
  partialFailures = [],
  onInspectEvidence,
}) {
  const conflicts = Array.isArray(conflictingEvidence) ? conflictingEvidence : [];
  const missing = Array.isArray(missingInformation) ? missingInformation : [];
  const failures = Array.isArray(partialFailures) ? partialFailures : [];

  if (conflicts.length === 0 && missing.length === 0 && failures.length === 0) {
    return null;
  }

  return (
    <section
      className="space-y-4"
      aria-label="Evidence Transparency, Conflicts, and Missing Information"
      data-testid="documentation-transparency-section"
    >
      {/* Partial Failures Warning */}
      {failures.length > 0 && (
        <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/70 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-rose-900">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span>Partial Agent Failures Detected ({failures.length})</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs text-rose-800">
            {failures.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Conflicting Evidence Panel */}
      {conflicts.length > 0 && (
        <div
          className="bg-white rounded-xl border border-amber-200 p-5 shadow-xs space-y-3"
          data-testid="conflicting-evidence-panel"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-amber-100">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                <GitCompare className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Conflicting Evidence Across Sources
                </h3>
                <p className="text-[11px] text-slate-500">
                  Divergent source statements are preserved transparently without silent overwrites.
                </p>
              </div>
            </div>
            <Badge variant="warning" size="sm">
              {conflicts.length} Conflict{conflicts.length === 1 ? '' : 's'}
            </Badge>
          </div>

          <div className="space-y-3">
            {conflicts.map((conflict, idx) => (
              <div
                key={conflict.conflict_id || idx}
                className="p-3.5 rounded-xl border border-amber-200/80 bg-amber-50/40 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded text-[11px]">
                      {conflict.conflict_id || `CONF-${idx + 1}`}
                    </span>
                    <span className="font-semibold text-slate-900">{conflict.topic}</span>
                    {conflict.conflict_type && (
                      <Badge variant="secondary" size="sm">
                        {String(conflict.conflict_type).replace(/_/g, ' ')}
                      </Badge>
                    )}
                  </div>
                  <EvidenceTrigger
                    evidence={conflict.evidence || []}
                    sourceDocuments={[conflict.source_a, conflict.source_b]}
                    label={`Conflict: ${conflict.topic || conflict.conflict_id}`}
                    onInspect={onInspectEvidence}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Source A: <span className="font-mono text-indigo-700">{conflict.source_a || 'Unknown'}</span>
                    </div>
                    <p className="text-slate-700 leading-relaxed">{conflict.statement_a}</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Source B: <span className="font-mono text-indigo-700">{conflict.source_b || 'Unknown'}</span>
                    </div>
                    <p className="text-slate-700 leading-relaxed">{conflict.statement_b}</p>
                  </div>
                </div>

                {conflict.resolution_note && (
                  <p className="text-[11px] text-amber-900">
                    <span className="font-semibold">Verification Note:</span> {conflict.resolution_note}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Missing / Unverified Information Panel */}
      {missing.length > 0 && (
        <div
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-2.5"
          data-testid="missing-information-panel"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Missing or Unverified Source Information ({missing.length})
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">
              Distinguishes missing from source, not extracted, derived, and conflicting · No values fabricated
            </span>
          </div>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 text-xs text-slate-600 list-disc pl-5">
            {missing.map((gap, idx) => (
              <li key={idx} className="leading-relaxed">
                {gap}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
