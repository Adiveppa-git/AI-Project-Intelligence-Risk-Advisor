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
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-[#2F7D5B]/35 bg-[#ECF5F0] hover:bg-[#DDF0E6] text-[11px] font-semibold text-[#1E5C40] transition-colors cursor-pointer"
        title="Verified supporting excerpt extracted from source document — click to inspect snippet"
      >
        <FileSearch className="w-3 h-3 shrink-0 text-[#2F7D5B]" />
        <span className="text-[10px] font-bold uppercase tracking-wide text-[#2F7D5B]">Snippet:</span>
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
        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border border-sky-200 bg-sky-50 text-[11px] font-semibold text-sky-800"
        title="Document reference only — no narrow verbatim source excerpt was linked to this item"
      >
        <Info className="w-3 h-3 shrink-0" />
        <span>Doc ref only: {docDisplay}</span>
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border border-[#DCE1DA] bg-[#F8FAFC] text-[11px] font-medium text-[#334155]"
      title="No explicit supporting snippet or document attribution extracted"
    >
      <HelpCircle className="w-3 h-3 shrink-0 text-[#475569]" />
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
        <div className="p-4 rounded-lg border border-[#D65B55]/30 bg-[#FDF1F0] space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#A43832]">
            <ShieldAlert className="w-4 h-4 text-[#D65B55] shrink-0" />
            <span>Partial Agent Failures Detected ({failures.length})</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs text-[#7E2823]">
            {failures.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Conflicting Evidence Panel */}
      {conflicts.length > 0 && (
        <div
          className="bg-white rounded-lg border border-[#E3A13A]/50 p-5 shadow-xs space-y-3"
          data-testid="conflicting-evidence-panel"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E3A13A]/25">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-[#FEF7EA] border border-[#E3A13A]/35 text-[#8F5D0D] flex items-center justify-center">
                <GitCompare className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#172638]">
                  Conflicting Evidence Across Sources
                </h3>
                <p className="text-xs text-[#334155]">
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
                className="p-3.5 rounded-lg border border-[#E3A13A]/40 bg-[#FEF7EA]/60 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[#8F5D0D] bg-[#FEF7EA] border border-[#E3A13A]/40 px-1.5 py-0.5 rounded text-xs">
                      {conflict.conflict_id || `CONF-${idx + 1}`}
                    </span>
                    <span className="font-bold text-[#172638]">{conflict.topic}</span>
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
                  <div className="p-3 rounded-md bg-white border border-[#DCE1DA] space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#334155]">
                      Source A: <span className="font-mono text-[#147D70]">{conflict.source_a || 'Unknown'}</span>
                    </div>
                    <p className="text-[#1E293B] leading-relaxed">{conflict.statement_a}</p>
                  </div>
                  <div className="p-3 rounded-md bg-white border border-[#DCE1DA] space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#334155]">
                      Source B: <span className="font-mono text-[#147D70]">{conflict.source_b || 'Unknown'}</span>
                    </div>
                    <p className="text-[#1E293B] leading-relaxed">{conflict.statement_b}</p>
                  </div>
                </div>

                {conflict.resolution_note && (
                  <p className="text-xs text-[#78490A]">
                    <span className="font-bold">Verification Note:</span> {conflict.resolution_note}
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
          className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-xs space-y-2.5"
          data-testid="missing-information-panel"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#E3A13A] shrink-0" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#172638]">
                Missing or Unverified Source Information ({missing.length})
              </h3>
            </div>
            <span className="text-xs text-[#334155]">
              Distinguishes missing from source, not extracted, derived, and conflicting · No values fabricated
            </span>
          </div>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 text-xs text-[#334155] list-disc pl-5">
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
