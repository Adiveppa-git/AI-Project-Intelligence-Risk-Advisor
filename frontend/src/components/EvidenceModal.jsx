import React from 'react';
import { X, FileText, FileQuestion } from 'lucide-react';
import Badge from './Badge';
import {
  getFileFormatBadge,
  resolveSourceFilename,
} from '../utils/evidenceProvenance';

export default function EvidenceModal({
  isOpen,
  onClose,
  evidence = [],
  title = 'Supporting Document Evidence',
  source,
  filename: modalFilename,
  confidence: modalConfidence,
}) {
  if (!isOpen) return null;

  const evidenceList = Array.isArray(evidence) ? evidence : (evidence ? [evidence] : []);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#172638]/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-xl max-w-2xl w-full shadow-2xl border border-[#CED5CC] overflow-hidden transform transition-all animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-[#24374F] bg-[#172638] text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-[#147D70] text-white flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-semibold text-white text-sm">
                {typeof title === 'string' ? title : 'Supporting Document Evidence'}
              </h3>
              <p className="text-xs text-[#CBD5E1]">
                {evidenceList.length} evidence item{evidenceList.length === 1 ? '' : 's'} recorded from source files
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-[#CBD5E1] hover:text-white hover:bg-[#22354D] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 max-h-[60vh] overflow-y-auto space-y-3 bg-[#F3F5F2]">
          {evidenceList.length === 0 ? (
            <p className="text-sm text-[#475569] text-center py-6">No specific source excerpts recorded.</p>
          ) : (
            evidenceList.map((ev, idx) => {
              const isString = typeof ev === 'string';
              const displayFilename = resolveSourceFilename(ev, modalFilename, source);
              const isAvailable = displayFilename !== 'Source filename unavailable';
              const formatBadge = isAvailable ? getFileFormatBadge(displayFilename) : null;

              // Only display confidence when explicitly provided as a finite number by the backend
              const rawConfidence = (!isString && typeof ev?.confidence === 'number' && !isNaN(ev.confidence))
                ? ev.confidence
                : (typeof modalConfidence === 'number' && !isNaN(modalConfidence) ? modalConfidence : null);

              const chunkId = !isString && typeof ev?.chunk_id === 'string' ? ev.chunk_id : null;
              const activityId = !isString ? (ev?.activity_id || ev?.id) : null;
              const reason = !isString ? ev?.reason : null;

              // Preserve verbatim snippet text exactly as supplied, or report doc-ref-only status cleanly
              let snippetText = '';
              if (isString) {
                snippetText = ev.trim();
              } else if (ev && typeof ev === 'object') {
                if (typeof ev.snippet === 'string' && ev.snippet.trim() && ev.snippet.trim().toLowerCase() !== 'not specified') {
                  snippetText = ev.snippet;
                } else if (typeof ev.text === 'string' && ev.text.trim()) {
                  snippetText = ev.text;
                } else if (typeof ev.description === 'string' && ev.description.trim()) {
                  snippetText = ev.description;
                } else if (typeof ev.reason === 'string' && ev.reason.trim()) {
                  snippetText = `Reason: ${ev.reason}`;
                } else {
                  snippetText = 'Document reference only — no verbatim supporting excerpt extracted.';
                }
              }
              if (!snippetText) {
                snippetText = 'Document reference only — no verbatim supporting excerpt extracted.';
              }

              return (
                <div
                  key={idx}
                  className="p-4 rounded-xl border border-[#DCE1DA] bg-white hover:border-[#147D70]/50 transition-colors space-y-2 shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      {isAvailable ? (
                        <div className="flex items-center gap-1.5 font-semibold text-[#116459]">
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span className="font-mono text-xs">{displayFilename}</span>
                          {formatBadge && (
                            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border uppercase tracking-wider ${formatBadge.color}`}>
                              {formatBadge.ext}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 font-normal text-[#475569] italic">
                          <FileQuestion className="w-3.5 h-3.5 shrink-0 text-[#475569]" />
                          <span>Source filename unavailable</span>
                        </div>
                      )}

                      {activityId && (
                        <span className="font-mono text-[10px] text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded font-bold">
                          {activityId}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-[#334155]">
                      {rawConfidence !== null && rawConfidence !== undefined && (
                        <Badge variant="primary" size="sm">
                          Confidence: {(rawConfidence > 1 ? rawConfidence : rawConfidence * 100).toFixed(0)}%
                        </Badge>
                      )}
                      {chunkId && (
                        <span className="font-mono text-[#475569] text-[10px]">
                          ID: {chunkId.slice(0, 8)}...
                        </span>
                      )}
                    </div>
                  </div>

                  {reason && ev?.snippet && (
                    <p className="text-xs text-[#334155] font-medium">
                      <span className="text-[#172638] font-semibold">Reason: </span>{reason}
                    </p>
                  )}

                  <div className="bg-[#F8FAFC] p-3.5 rounded-lg border border-[#DCE1DA] text-xs text-[#1E293B] font-mono whitespace-pre-wrap leading-relaxed">
                    {snippetText}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="px-6 py-3 bg-[#F9FAF8] border-t border-[#DCE1DA] flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-[#172638] bg-white border border-[#CED5CC] rounded-md hover:bg-[#EAECE8] transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
