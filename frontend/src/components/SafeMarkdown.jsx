import React, { useMemo } from 'react';
import { parseMarkdownBlocks, tokenizeInlineMarkdown } from '../utils/documentationUtils';

function renderInlineNodes(text) {
  return tokenizeInlineMarkdown(text).map((tok, idx) => {
    if (tok.type === 'bold') {
      return (
        <strong key={idx} className="font-bold text-[#172638]">
          {tok.value}
        </strong>
      );
    }
    if (tok.type === 'italic') {
      return (
        <em key={idx} className="italic text-[#334155]">
          {tok.value}
        </em>
      );
    }
    if (tok.type === 'code') {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-[#E7F4F2] text-[#0F5D53] border border-[#9FD5CD] font-mono text-[11.5px]"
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
    <div className={compact ? 'space-y-2 text-[13px] text-[#1E293B] leading-relaxed' : 'space-y-3 text-[13.5px] text-[#1E293B] leading-relaxed'}>
      {blocks.map((block, idx) => {
        if (block.type === 'hr') {
          return <hr key={idx} className="border-[#DCE1DA] my-2.5" />;
        }
        if (block.type === 'heading') {
          if (block.level === 1) {
            return (
              <h2 key={idx} className="text-[15px] sm:text-base font-bold text-[#172638] pb-1 border-b border-[#DCE1DA]">
                {renderInlineNodes(block.text)}
              </h2>
            );
          }
          if (block.level === 2) {
            return (
              <h3 key={idx} className="text-sm font-bold text-[#172638] pt-1">
                {renderInlineNodes(block.text)}
              </h3>
            );
          }
          return (
            <h4 key={idx} className="text-xs font-bold uppercase tracking-wider text-[#147D70] pt-0.5">
              {renderInlineNodes(block.text)}
            </h4>
          );
        }
        if (block.type === 'table') {
          return (
            <div key={idx} className="overflow-x-auto rounded-lg border border-[#DCE1DA] bg-white">
              <table className="min-w-full divide-y divide-[#DCE1DA] text-xs">
                <thead className="bg-[#EFF2EE]">
                  <tr>
                    {block.headers.map((header, hIdx) => (
                      <th
                        key={hIdx}
                        className="px-3 py-2 text-left text-xs font-bold text-[#172638] whitespace-nowrap"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EBE4]">
                  {block.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-[#F9FAF8]">
                      {block.headers.map((_, cIdx) => (
                        <td key={cIdx} className="px-3 py-2 text-[#1E293B] align-top">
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
                <li key={itemIdx} className="text-[#1E293B]">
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
                <li key={itemIdx} className="text-[#1E293B]">
                  {renderInlineNodes(item)}
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx} className="text-[#1E293B] leading-relaxed whitespace-pre-line">
            {renderInlineNodes(block.text)}
          </p>
        );
      })}
    </div>
  );
}
