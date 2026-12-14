import React, { useState } from 'react';
import { Code, Eye, FileText } from 'lucide-react';
import SafeMarkdown from '../SafeMarkdown';

export default function DocumentationPreview({ markdown = '', title = 'Markdown Preview' }) {
  const [showRawSource, setShowRawSource] = useState(false);

  if (!markdown || !markdown.trim()) {
    return (
      <div className="p-6 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-center space-y-1.5">
        <FileText className="w-6 h-6 text-slate-400 mx-auto" />
        <p className="text-xs font-medium text-slate-600">Markdown preview unavailable</p>
        <p className="text-[11px] text-slate-400">No Markdown content was returned for this document.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="documentation-markdown-preview">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {title}
        </span>
        <button
          type="button"
          onClick={() => setShowRawSource((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-600 cursor-pointer transition-colors"
        >
          {showRawSource ? (
            <>
              <Eye className="w-3.5 h-3.5 text-indigo-600" />
              <span>Formatted View</span>
            </>
          ) : (
            <>
              <Code className="w-3.5 h-3.5 text-slate-500" />
              <span>Raw Markdown</span>
            </>
          )}
        </button>
      </div>

      {showRawSource ? (
        <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed whitespace-pre-wrap max-h-[460px] overflow-y-auto">
          {markdown}
        </pre>
      ) : (
        <div className="p-4 sm:p-5 rounded-xl bg-slate-50/50 border border-slate-200/80 max-h-[520px] overflow-y-auto">
          <SafeMarkdown markdown={markdown} />
        </div>
      )}
    </div>
  );
}
