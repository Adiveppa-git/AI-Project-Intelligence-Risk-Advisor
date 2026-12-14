import React, { useState } from 'react';
import { Check, Copy, Download, Eye, FileCode, AlertCircle } from 'lucide-react';
import DocumentationPreview from './DocumentationPreview';
import { copyMarkdownText, downloadCsvFile, downloadMarkdownFile } from '../../utils/documentationUtils';

export default function DocumentationCard({
  docKey,
  title,
  subtitle,
  icon: Icon,
  accentClass = 'bg-indigo-50 text-indigo-600 border-indigo-100',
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
      className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden"
      data-testid={`documentation-card-${docKey}`}
    >
      {/* Card Header */}
      <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          {Icon && (
            <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${accentClass}`}>
              <Icon className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">{title}</h2>
              {badge}
            </div>
            {subtitle && (
              <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>

        {/* Actions: View Switcher + Copy + Download */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('structured')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'structured'
                  ? 'bg-indigo-50 text-indigo-700 font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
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
                  ? 'bg-indigo-50 text-indigo-700 font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
          >
            {copyState === 'copied' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                <span>Copy MD</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            disabled={!hasMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
          >
            {downloadState === 'downloaded' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700">Downloaded</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Download .md</span>
              </>
            )}
          </button>

          {hasCsv && (
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
            >
              {csvState === 'downloaded' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700">CSV Saved</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Download .csv</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Copy/Download Error Banner */}
      {actionMessage && (
        <div className="mx-5 mt-4 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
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
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
            <p className="font-semibold text-slate-700">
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
