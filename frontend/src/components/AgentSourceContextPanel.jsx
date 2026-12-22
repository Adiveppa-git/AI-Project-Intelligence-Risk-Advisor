import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileText,
  Info,
  RefreshCw,
} from 'lucide-react';
import { getFileFormatBadge } from '../utils/evidenceProvenance';

const ACCENT_THEMES = {
  blue: {
    rail: 'border-l-[3px] border-l-[#2B6CB0]',
    activeTab: 'bg-[#147D70] text-white font-semibold shadow-2xs',
    badge: 'bg-[#E7F4F2] text-[#0F5D53] border-[#9FD5CD]',
    selectedCard: 'bg-[#E7F4F2]/75 border-[#147D70] text-[#172638] ring-1 ring-[#147D70]/35',
    chip: 'bg-[#F3F5F2] text-[#172638] border-[#DCE1DA]',
    loading: 'bg-[#E7F4F2] border-[#9FD5CD] text-[#0F5D53]',
    icon: 'text-[#147D70]',
  },
  amber: {
    rail: 'border-l-[3px] border-l-[#E3A13A]',
    activeTab: 'bg-[#147D70] text-white font-semibold shadow-2xs',
    badge: 'bg-[#FDF6EA] text-[#8F5D0D] border-[#E6C78A]',
    selectedCard: 'bg-[#E7F4F2]/75 border-[#147D70] text-[#172638] ring-1 ring-[#147D70]/35',
    chip: 'bg-[#FDF6EA]/75 text-[#7A520E] border-[#E6C78A]',
    loading: 'bg-[#FDF6EA] border-[#E6C78A] text-[#8F5D0D]',
    icon: 'text-[#C2841D]',
  },
  rose: {
    rail: 'border-l-[3px] border-l-[#D65B55]',
    activeTab: 'bg-[#147D70] text-white font-semibold shadow-2xs',
    badge: 'bg-[#FDF1F0] text-[#A83832] border-[#E8AEAA]',
    selectedCard: 'bg-[#E7F4F2]/75 border-[#147D70] text-[#172638] ring-1 ring-[#147D70]/35',
    chip: 'bg-[#FDF1F0]/75 text-[#8F2F2A] border-[#E8AEAA]',
    loading: 'bg-[#FDF1F0] border-[#E8AEAA] text-[#A83832]',
    icon: 'text-[#D65B55]',
  },
};

export default function AgentSourceContextPanel({
  accent = 'blue',
  sourceMode = 'preset',
  onSourceModeChange,
  presetTitle = '',
  presetFilename = '',
  presetSummary = '',
  hasPresetSource = true,
  indexedDocs = [],
  selectedDocId = null,
  allowAllProjectDocs = false,
  onSelectDocId,
  loadingDocs = false,
  docsError = null,
  onRefreshDocs,
  onNavigate,
  extractionFocus = '',
  extractionItems = [],
  analyzing = false,
  analyzingLabel = 'Analyzing document...',
}) {
  const theme = ACCENT_THEMES[accent] || ACCENT_THEMES.blue;
  const presetFormat = getFileFormatBadge(presetFilename);
  const isAllProjectDocsSelected =
    allowAllProjectDocs && selectedDocId === '__all__' && indexedDocs.length > 0;
  const selectedIndexedDoc =
    indexedDocs.find((d) => d.document_id === selectedDocId) || null;
  const activeSourceName =
    sourceMode === 'indexed'
      ? isAllProjectDocsSelected
        ? `All Project Documents (${indexedDocs.length} files)`
        : selectedIndexedDoc?.filename || 'No document selected'
      : presetFilename || presetTitle || 'No preset selected';

  return (
    <section
      aria-label="Document Context and Source Selection"
      data-testid="agent-source-context-panel"
      className={`bg-white rounded-lg border border-[#DCE1DA] ${theme.rail} shadow-xs overflow-hidden`}
    >
      {/* Compact Header & Source Switcher */}
      <div className="px-4 py-2.5 bg-[#F9FAF8] border-b border-[#E7EBE4] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {sourceMode === 'indexed' ? (
            <Database className={`w-4 h-4 shrink-0 ${theme.icon}`} />
          ) : (
            <FileText className={`w-4 h-4 shrink-0 ${theme.icon}`} />
          )}
          <span className="text-xs font-bold uppercase tracking-[0.04em] text-[#172638]">
            Document Context &amp; Extraction Scope
          </span>
          <span
            className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${theme.badge}`}
          >
            {sourceMode === 'indexed' ? 'Indexed Knowledge Base' : 'Sample Preset'}
          </span>
        </div>

        <div className="inline-flex rounded-md border border-[#D4DAD2] bg-[#EAECE8] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => onSourceModeChange?.('preset')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded transition cursor-pointer ${
              sourceMode === 'preset'
                ? theme.activeTab
                : 'text-[#334155] hover:text-[#172638]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Sample Preset</span>
          </button>
          <button
            type="button"
            onClick={() => onSourceModeChange?.('indexed')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded transition cursor-pointer ${
              sourceMode === 'indexed'
                ? theme.activeTab
                : 'text-[#334155] hover:text-[#172638]'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>Indexed Documents ({indexedDocs.length})</span>
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 space-y-3">
        {sourceMode === 'preset' ? (
          hasPresetSource ? (
            <div className="rounded-md border border-[#DCE1DA] bg-[#F3F5F2]/80 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {presetFormat && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded border uppercase shrink-0 ${presetFormat.color}`}
                    >
                      {presetFormat.ext}
                    </span>
                  )}
                  <span className="text-[13px] font-bold text-[#172638] truncate">
                    {presetTitle || presetFilename}
                  </span>
                  {presetFilename && (
                    <span className="text-xs font-mono text-[#334155]">
                      ({presetFilename})
                    </span>
                  )}
                </div>
                {presetSummary && (
                  <p className="text-xs text-[#334155] leading-relaxed">
                    {presetSummary}
                  </p>
                )}
              </div>
              <span className="text-xs text-[#1E5C40] font-semibold shrink-0 inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#2F7D5B]" />
                Ready to analyze
              </span>
            </div>
          ) : (
            <div
              data-testid="agent-empty-source-state"
              className="rounded-md border border-dashed border-[#C7D0C9] bg-[#F3F5F2]/60 px-4 py-3 text-xs text-[#334155] flex items-center gap-2"
            >
              <Info className="w-4 h-4 text-[#475569] shrink-0" />
              <span>
                No source document selected. Pick a preset above or switch to <strong>Indexed Documents</strong> to analyze an uploaded file.
              </span>
            </div>
          )
        ) : (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#1E293B] font-medium">
                Select one indexed document from the ChromaDB knowledge base:
              </span>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono text-[#334155] tabular-nums">
                  {isAllProjectDocsSelected
                    ? `Selected: All Project Documents (${indexedDocs.length})`
                    : selectedIndexedDoc
                    ? `Selected: ${selectedIndexedDoc.filename}`
                    : '0 selected'}
                </span>
                <button
                  type="button"
                  onClick={onRefreshDocs}
                  disabled={loadingDocs}
                  className="text-xs px-2.5 py-1 rounded bg-[#EAECE8] hover:bg-[#DCE1DA] text-[#172638] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingDocs ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
            </div>

            {docsError && (
              <div className="p-2.5 rounded-md border border-[#EED2A0] bg-[#FDF6EA] text-[#8F5D0D] text-xs flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{docsError}</span>
                </span>
                <button
                  type="button"
                  onClick={onRefreshDocs}
                  className="underline font-semibold cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {indexedDocs.length === 0 ? (
              <div
                data-testid="agent-empty-source-state"
                className="rounded-md border border-dashed border-[#C7D0C9] bg-[#F3F5F2]/60 px-4 py-3 text-xs text-[#334155] flex flex-wrap items-center justify-between gap-2"
              >
                <span className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#475569] shrink-0" />
                  <span>No indexed documents found in the knowledge base. Upload and index documents first.</span>
                </span>
                {typeof onNavigate === 'function' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('upload')}
                    className="font-semibold underline text-[#147D70] hover:text-[#10665B] cursor-pointer"
                  >
                    Go to Document Ingestion
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {allowAllProjectDocs && (
                    <button
                      type="button"
                      data-testid="all-project-docs-option"
                      onClick={() => onSelectDocId?.('__all__')}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-md border text-left text-xs transition cursor-pointer ${
                        isAllProjectDocsSelected
                          ? theme.selectedCard
                          : 'bg-white border-[#DCE1DA] hover:border-[#147D70]/50 text-[#172638]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Database className={`w-3.5 h-3.5 shrink-0 ${theme.icon}`} />
                        <span className="font-bold truncate">All Project Documents</span>
                      </div>
                      <span className="text-[11px] font-mono text-[#0F5D53] font-semibold shrink-0 tabular-nums">
                        {indexedDocs.length} docs
                      </span>
                    </button>
                  )}
                  {indexedDocs.map((doc) => {
                    const isSelected = doc.document_id === selectedDocId;
                    const fmt = getFileFormatBadge(doc.filename);
                    return (
                      <button
                        key={doc.document_id}
                        type="button"
                        onClick={() =>
                          onSelectDocId?.(isSelected ? null : doc.document_id)
                        }
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-md border text-left text-xs transition cursor-pointer ${
                          isSelected
                            ? theme.selectedCard
                            : 'bg-white border-[#DCE1DA] hover:border-[#147D70]/50 text-[#172638]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {fmt && (
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded border uppercase shrink-0 ${fmt.color}`}
                            >
                              {fmt.ext}
                            </span>
                          )}
                          <span className="font-semibold truncate" title={doc.filename}>
                            {doc.filename}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-[#334155] shrink-0 tabular-nums">
                          {doc.chunk_count || 0} ch
                        </span>
                      </button>
                    );
                  })}
                </div>
                {!selectedIndexedDoc && !isAllProjectDocsSelected && (
                  <div
                    data-testid="agent-empty-source-state"
                    className="rounded-md border border-dashed border-[#C7D0C9] bg-[#F3F5F2]/60 px-3 py-2 text-xs text-[#334155] flex items-center gap-2"
                  >
                    <Info className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                    <span>No source document selected — click an indexed document above before running extraction.</span>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Agent Capability / Extraction Summary */}
        <div className="pt-2.5 border-t border-[#ECEFE9] flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-[#172638]">Extracts:</span>
          {extractionFocus && (
            <span className="text-[#334155]">{extractionFocus}</span>
          )}
          {extractionItems.map((item) => (
            <span
              key={item}
              className={`px-2 py-0.5 rounded border font-medium ${theme.chip}`}
            >
              {item}
            </span>
          ))}
        </div>

        {/* Loading Indicator Inside Context Section */}
        {analyzing && (
          <div
            data-testid="agent-context-loading"
            className={`rounded-md border px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-semibold ${theme.loading}`}
          >
            <RefreshCw className={`w-4 h-4 animate-spin shrink-0 ${theme.icon}`} />
            <span>
              {analyzingLabel} <strong className="font-mono">({activeSourceName})</strong>
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
