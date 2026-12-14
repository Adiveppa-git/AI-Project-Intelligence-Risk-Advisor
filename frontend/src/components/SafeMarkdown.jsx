import React, { useMemo } from 'react';
import { parseMarkdownBlocks, tokenizeInlineMarkdown } from '../utils/documentationUtils';

function renderInlineNodes(text) {
  return tokenizeInlineMarkdown(text).map((tok, idx) => {
    if (tok.type === 'bold') {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {tok.value}
        </strong>
      );
    }
    if (tok.type === 'italic') {
      return (
        <em key={idx} className="italic text-slate-600">
          {tok.value}
        </em>
      );
    }
    if (tok.type === 'code') {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-slate-100 text-indigo-700 font-mono text-[11px]"
        >
          {tok.value}
        </code>
      );
    }
    return tok.value;
  });
}

/**
 * Renders verified Markdown blocks safely via React JSX elements without raw HTML injection.
 */
export default function SafeMarkdown({ markdown = '', compact = false }) {
  const blocks = useMemo(() => parseMarkdownBlocks(markdown), [markdown]);

  if (!blocks.length) {
    return null;
  }

  return (
    <div className={compact ? 'space-y-2 text-xs text-slate-800 leading-relaxed' : 'space-y-3 text-xs text-slate-700 leading-relaxed'}>
      {blocks.map((block, idx) => {
        if (block.type === 'hr') {
          return <hr key={idx} className="border-slate-200 my-2.5" />;
        }
        if (block.type === 'heading') {
          if (block.level === 1) {
            return (
              <h2 key={idx} className="text-sm sm:text-base font-bold text-slate-900 pb-1 border-b border-slate-200">
                {renderInlineNodes(block.text)}
              </h2>
            );
          }
          if (block.level === 2) {
            return (
              <h3 key={idx} className="text-xs sm:text-sm font-bold text-slate-800 pt-1">
                {renderInlineNodes(block.text)}
              </h3>
            );
          }
          return (
            <h4 key={idx} className="text-[11px] font-bold uppercase tracking-wider text-slate-600 pt-0.5">
              {renderInlineNodes(block.text)}
            </h4>
          );
        }
        if (block.type === 'table') {
          return (
            <div key={idx} className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-100/80">
                  <tr>
                    {block.headers.map((header, hIdx) => (
                      <th
                        key={hIdx}
                        className="px-3 py-2 text-left text-[11px] font-semibold text-slate-700 whitespace-nowrap"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {block.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50/70">
                      {block.headers.map((_, cIdx) => (
                        <td key={cIdx} className="px-3 py-2 text-slate-700 align-top">
                          {renderInlineNodes(row[cIdx] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={idx} className="list-disc pl-5 space-y-1">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="text-slate-700">
                  {renderInlineNodes(item)}
                </li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={idx} className="list-decimal pl-5 space-y-1">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="text-slate-700">
                  {renderInlineNodes(item)}
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx} className="text-slate-800 leading-relaxed whitespace-pre-line">
            {renderInlineNodes(block.text)}
          </p>
        );
      })}
    </div>
  );
}
