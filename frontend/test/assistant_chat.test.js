import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildScopedHistory,
  getScopeKey,
  normalizeCitationForModal,
} from '../src/utils/assistantUtils.js';
import {
  parseMarkdownBlocks,
  tokenizeInlineMarkdown,
} from '../src/utils/documentationUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Conversational Assistant Markdown & Scope Isolation', () => {
  it('tokenizes bold, italic, and inline code without interpreting HTML/XSS tags', () => {
    const tokens = tokenizeInlineMarkdown(
      '- **BLK-001** [Critical]: `2026-09-28` *Source: meeting_notes.txt* <script>alert(1)</script>'
    );
    assert.ok(tokens.some((t) => t.type === 'bold' && t.value === 'BLK-001'));
    assert.ok(tokens.some((t) => t.type === 'code' && t.value === '2026-09-28'));
    assert.ok(tokens.some((t) => t.type === 'italic' && t.value === 'Source: meeting_notes.txt'));
    assert.ok(tokens.some((t) => t.type === 'text' && t.value.includes('<script>alert(1)</script>')));
  });

  it('parses assistant Markdown blocks with headings, lists, and preserved line breaks', () => {
    const md = [
      '## Blocker Summary',
      'Line one\nLine two',
      '- **BLK-001**: Blocked by SecOps\n- **BLK-002**: Owner: **Unassigned**',
      '1. Review pending decisions',
    ].join('\n\n');

    const blocks = parseMarkdownBlocks(md);
    assert.equal(blocks[0].type, 'heading');
    assert.equal(blocks[0].level, 2);
    assert.equal(blocks[1].type, 'paragraph');
    assert.equal(blocks[1].text, 'Line one\nLine two');
    assert.equal(blocks[2].type, 'ul');
    assert.equal(blocks[2].items.length, 2);
    assert.equal(blocks[3].type, 'ol');
    assert.equal(blocks[3].items[0], 'Review pending decisions');
  });

  it('isolates conversation history strictly by active document scope', () => {
    assert.equal(getScopeKey([]), '__ALL__');
    assert.equal(getScopeKey(['doc-b', 'doc-a', 'doc-a']), 'doc-a,doc-b');

    const messages = [
      { role: 'user', content: 'ECAP status?', scopeKey: 'ecap-1,ecap-2' },
      { role: 'assistant', content: 'ECAP is 18/100.', scopeKey: 'ecap-1,ecap-2' },
      { role: 'user', content: 'Smart Campus risks?', scopeKey: 'campus-1' },
      { role: 'assistant', content: 'Smart Campus has 4 risks.', scopeKey: 'campus-1' },
    ];

    const campusHistory = buildScopedHistory(messages, ['campus-1']);
    assert.deepEqual(campusHistory, [
      { role: 'user', content: 'Smart Campus risks?' },
      { role: 'assistant', content: 'Smart Campus has 4 risks.' },
    ]);

    const allScopeHistory = buildScopedHistory(messages, []);
    assert.deepEqual(allScopeHistory, []);
  });

  it('preserves exact citation similarity without fabricating fallback scores', () => {
    const normalized = normalizeCitationForModal([
      {
        document_id: 'd1',
        filename: 'meeting_notes.txt',
        chunk_id: 'c1',
        snippet: 'Blocker 1: Ingestion pipeline blocked by SecOps approval',
        similarity: 0.72,
      },
      {
        document_id: 'd2',
        filename: 'task_list.csv',
        chunk_id: 'c2',
        snippet: 'Row 4: Task ID: TSK-104',
        similarity: null,
      },
    ]);

    assert.equal(normalized[0].confidence, 0.72);
    assert.equal(normalized[1].confidence, null);
  });

  it('renders SafeMarkdown strictly for assistant messages while keeping user messages plain text', () => {
    const assistantSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/pages/AssistantChatPage.jsx'),
      'utf8'
    );
    const safeMdSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/components/SafeMarkdown.jsx'),
      'utf8'
    );
    const badgeSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/components/Badge.jsx'),
      'utf8'
    );

    assert.match(assistantSrc, /msg\.role === 'assistant' \? \([\s\S]*<SafeMarkdown markdown=\{msg\.content\} compact \/>/);
    assert.match(assistantSrc, /\) : \(\s*<div className="whitespace-pre-wrap leading-relaxed">\{msg\.content\}<\/div>/);
    assert.ok(assistantSrc.includes('data-testid="assistant-project-badge"'));
    assert.ok(assistantSrc.includes('assistant-multi-project-badge'));
    assert.ok(assistantSrc.includes('data-testid="assistant-multi-project-callout"'));
    assert.ok(assistantSrc.includes('compact = false'));
    assert.ok(assistantSrc.includes('data-testid="assistant-send-btn"'));
    assert.ok(assistantSrc.includes('Inspect Full Evidence'));
    assert.ok(badgeSrc.includes("xs: 'text-[10px]"));
    assert.ok(!safeMdSrc.includes('dangerouslySetInnerHTML'));
  });

  it('guards duplicate submissions synchronously and validates assistant responses', () => {
    const assistantSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/pages/AssistantChatPage.jsx'),
      'utf8'
    );

    assert.ok(assistantSrc.includes('const sendingRef = useRef(false);'));
    assert.ok(assistantSrc.includes('if (!trimmed || sendingRef.current)'));
    assert.ok(assistantSrc.includes('sendingRef.current = true;'));
    assert.ok(assistantSrc.includes('sendingRef.current = false;'));
    assert.ok(assistantSrc.includes("typeof res.answer !== 'string'"));
    assert.ok(assistantSrc.includes('function sanitizeAssistantError(error)'));
    assert.ok(assistantSrc.includes('The assistant could not complete this request.'));
    assert.ok(assistantSrc.includes('const activeDocumentIds ='));
    assert.ok(assistantSrc.includes('uploadedDocs'));
    assert.ok(assistantSrc.includes('doc.document_id'));
    assert.ok(assistantSrc.includes('data-testid="assistant-narrow-scope-notice"'));
    assert.ok(assistantSrc.includes('Search Across All'));
  });
});
