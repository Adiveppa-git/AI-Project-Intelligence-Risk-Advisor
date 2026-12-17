import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const scopePageSource = fs.readFileSync(
  path.resolve(__dirname, '../src/pages/ScopeAgentPage.jsx'),
  'utf8',
);

test('ScopeAgentPage displays Not specified instead of Unknown for absent project title and provides clean empty states', () => {
  assert.match(
    scopePageSource,
    /data\.project_title === 'Unknown'.*\?\s*'Not specified'/s,
  );
  assert.match(scopePageSource, /No specific objectives extracted\./);
  assert.match(scopePageSource, /Not specified — no explicit in-scope items documented\./);
  assert.match(scopePageSource, /Not specified — no explicit project deliverables extracted from this document\./);
  assert.match(scopePageSource, /Not specified — no explicit milestones or target dates found\./);
  assert.match(scopePageSource, /Not specified — no explicit team responsibilities documented\./);
});
