import React, { useState } from 'react';
import { Code, Eye, FileText } from 'lucide-react';
import SafeMarkdown from '../SafeMarkdown';

export default function DocumentationPreview({ markdown = '', title = 'Markdown Preview' }) {
  const [showRawSource, setShowRawSource] = useState(false);

  if (!markdown || !markdown.trim()) {
    return (
      <div className="p-6 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] text-center space-y-1.5">
        <FileText className="w-6 h-6 text-[#475569] mx-auto" />
        <p className="text-xs font-semibold text-[#172638]">Markdown preview unavailable</p>
        <p className="text-xs text-[#475569]">No Markdown content was returned for this document.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="documentation-markdown-preview">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#DCE1DA]">
        <span className="text-xs font-bold uppercase tracking-wider text-[#147D70]">
          {title}
        </span>
        <button
          type="button"
          onClick={() => setShowRawSource((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DCE1DA] bg-white hover:bg-[#F3F5F2] text-xs font-semibold text-[#1E293B] cursor-pointer transition-colors"
        >
          {showRawSource ? (
            <>
              <Eye className="w-3.5 h-3.5 text-[#147D70]" />
              <span>Formatted View</span>
            </>
          ) : (
            <>
              <Code className="w-3.5 h-3.5 text-[#475569]" />
              <span>Raw Markdown</span>
            </>
          )}
        </button>
      </div>

      {showRawSource ? (
        <pre className="p-4 rounded-xl bg-[#F8FAFC] border border-[#DCE1DA] text-[#172638] text-xs font-mono overflow-x-auto leading-relaxed whitespace-pre-wrap max-h-[460px] overflow-y-auto">
          {markdown}
        </pre>
      ) : (
        <div className="p-4 sm:p-5 rounded-xl bg-[#F9FAF8] border border-[#DCE1DA] max-h-[520px] overflow-y-auto">
          <SafeMarkdown markdown={markdown} />
        </div>
      )}
    </div>
  );
}
