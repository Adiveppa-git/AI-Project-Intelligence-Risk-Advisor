import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderSafeText } from '../src/utils/safeRender.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const blockerPageSource = fs.readFileSync(
  path.resolve(__dirname, '../src/pages/BlockerAgentPage.jsx'),
  'utf8',
);

test('BlockerAgentPage hides visible input document panel while preserving presets and analysis trigger', () => {
  assert.doesNotMatch(blockerPageSource, /Meeting Notes \/ Standup \/ Incident Report/);
  assert.doesNotMatch(blockerPageSource, /<textarea\b/);
  assert.doesNotMatch(blockerPageSource, /characters\s*•/);
  assert.match(blockerPageSource, /Sprint Retrospective Notes \(TXT\)/);
  assert.match(blockerPageSource, /Task Matrix \(CSV\)/);
  assert.match(blockerPageSource, /Extract Blockers & Actions/);
  assert.match(blockerPageSource, /api\.identifyBlockers/);
});

test('BlockerAgentPage renders unresolved question titles without unintended leading ? prefix while preserving real question marks', () => {
  assert.doesNotMatch(blockerPageSource, /<span>\?\s*\{renderSafeText\(qText\)\}<\/span>/);
  assert.match(blockerPageSource, /<span>\{renderSafeText\(qText\)\}<\/span>/);

  // Issue statements remain plain without fabricated leading '?'
  assert.equal(
    renderSafeText({
      issue_id: 'ISS-001',
      title: 'Intermittent network latency spikes exceeding 1200ms when querying cross-region replicas.',
    }),
    'Intermittent network latency spikes exceeding 1200ms when querying cross-region replicas.',
  );
  assert.equal(
    renderSafeText({
      issue_id: 'ISS-002',
      title: 'Incomplete test coverage on token refresh failure modes.',
    }),
    'Incomplete test coverage on token refresh failure modes.',
  );

  // Legitimate question marks inside or ending actual questions are preserved intact
  assert.equal(
    renderSafeText({ question: 'How will cross-region failover be verified? Any ETA?' }),
    'How will cross-region failover be verified? Any ETA?',
  );
});
