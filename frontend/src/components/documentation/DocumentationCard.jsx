import React, { useState } from 'react';
import { Check, Copy, Download, Eye, FileCode, AlertCircle } from 'lucide-react';
import DocumentationPreview from './DocumentationPreview';
import { copyMarkdownText, downloadCsvFile, downloadMarkdownFile } from '../../utils/documentationUtils';

export default function DocumentationCard({
  docKey,
  title,
  subtitle,
  icon: Icon,
  accentClass = 'bg-[#EBF4F2] text-[#11685D] border-[#147D70]/25',
  badge,
  markdown = '',
  downloadFilename = 'document.md',
  csvContent = '',
  csvFilename = 'export.csv',
  missingInformation = [],
  children,
}) {
  const [viewMode, setViewMode] = useState('structured'); // 'structured' | 'markdown'
  const [copyState, setCopyState] = useState(null); // null | 'copied' | 'error'
  const [downloadState, setDownloadState] = useState(null); // null | 'downloaded' | 'error'
  const [csvState, setCsvState] = useState(null); // null | 'downloaded' | 'error'
  const [actionMessage, setActionMessage] = useState(null);

  const hasMarkdown = typeof markdown === 'string' && markdown.trim().length > 0;
  const hasCsv = typeof csvContent === 'string' && csvContent.trim().length > 0;

  const handleCopy = async () => {
    const res = await copyMarkdownText(markdown);
    if (res.ok) {
      setCopyState('copied');
      setActionMessage(null);
      setTimeout(() => setCopyState(null), 2200);
    } else {
      setCopyState('error');
      setActionMessage(res.error);
      setTimeout(() => setCopyState(null), 3000);
    }
  };

  const handleDownload = () => {
    const res = downloadMarkdownFile(downloadFilename, markdown);
    if (res.ok) {
      setDownloadState('downloaded');
      setActionMessage(null);
      setTimeout(() => setDownloadState(null), 2200);
    } else {
      setDownloadState('error');
      setActionMessage(res.error);
      setTimeout(() => setDownloadState(null), 3000);
    }
  };

  const handleDownloadCsv = () => {
    const res = downloadCsvFile(csvFilename, csvContent);
    if (res.ok) {
      setCsvState('downloaded');
      setActionMessage(null);
      setTimeout(() => setCsvState(null), 2200);
    } else {
      setCsvState('error');
      setActionMessage(res.error);
      setTimeout(() => setCsvState(null), 3000);
    }
  };

  return (
    <article
      className="bg-white rounded-lg border border-[#DCE1DA] shadow-xs overflow-hidden"
      data-testid={`documentation-card-${docKey}`}
    >
      {/* Card Header */}
      <div className="px-5 py-4 border-b border-[#DCE1DA] bg-[#F9FAF8] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          {Icon && (
            <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${accentClass}`}>
              <Icon className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#172638]">{title}</h2>
              {badge}
            </div>
            {subtitle && (
              <p className="text-xs text-[#334155] mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>

        {/* Actions: View Switcher + Copy + Download */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-[#DCE1DA] bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('structured')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'structured'
                  ? 'bg-[#172638] text-white font-semibold'
                  : 'text-[#334155] hover:text-[#172638]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Structured</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('markdown')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'markdown'
                  ? 'bg-[#172638] text-white font-semibold'
                  : 'text-[#334155] hover:text-[#172638]'
              }`}
            >
              <FileCode className="w-3.5 h-3.5" />
              <span>Markdown Preview</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!hasMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#DCE1DA] bg-white hover:bg-[#F3F5F2] disabled:opacity-50 text-xs font-semibold text-[#1E293B] transition-colors cursor-pointer"
          >
            {copyState === 'copied' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#2F7D5B]" />
                <span className="text-[#1E5C40]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-[#475569]" />
                <span>Copy MD</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            disabled={!hasMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#DCE1DA] bg-white hover:bg-[#F3F5F2] disabled:opacity-50 text-xs font-semibold text-[#1E293B] transition-colors cursor-pointer"
          >
            {downloadState === 'downloaded' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#2F7D5B]" />
                <span className="text-[#1E5C40]">Downloaded</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5 text-[#475569]" />
                <span>Download .md</span>
              </>
            )}
          </button>

          {hasCsv && (
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#DCE1DA] bg-white hover:bg-[#F3F5F2] text-xs font-semibold text-[#1E293B] transition-colors cursor-pointer"
            >
              {csvState === 'downloaded' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#2F7D5B]" />
                  <span className="text-[#1E5C40]">CSV Saved</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5 text-[#147D70]" />
                  <span>Download .csv</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Copy/Download Error Banner */}
      {actionMessage && (
        <div className="mx-5 mt-4 p-2.5 rounded-md bg-[#FDF1F0] border border-[#D65B55]/30 text-xs text-[#A43832] flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{actionMessage}</span>
        </div>
      )}

      {/* Card Body */}
      <div className="p-5 space-y-4">
        {viewMode === 'markdown' ? (
          <DocumentationPreview markdown={markdown} title={`${title} — Markdown`} />
        ) : (
          children
        )}

        {/* Per-document Missing Information disclosure */}
        {Array.isArray(missingInformation) && missingInformation.length > 0 && (
          <div className="p-3 rounded-md bg-[#F9FAF8] border border-[#DCE1DA] text-xs text-[#334155] space-y-1">
            <p className="font-bold text-[#172638]">
              Document Gaps ({missingInformation.length}):
            </p>
            <ul className="list-disc pl-4 space-y-0.5">
              {missingInformation.map((gap, idx) => (
                <li key={idx}>{gap}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </article>
  );
}
