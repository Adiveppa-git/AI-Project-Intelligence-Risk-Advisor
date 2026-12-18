import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { evaluateDeadlineStatus } from '../src/utils/scopeDeadlineUtils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const scopePageSource = fs.readFileSync(
  path.resolve(__dirname, '../src/pages/ScopeAgentPage.jsx'),
  'utf8',
);
const deadlineUtilsSource = fs.readFileSync(
  path.resolve(__dirname, '../src/utils/scopeDeadlineUtils.js'),
  'utf8',
);

const REF_DATE = '2026-12-18';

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

test('ScopeAgentPage hides visible input document panel while preserving presets and analysis trigger', () => {
  assert.doesNotMatch(scopePageSource, /Project Scope Input Document/);
  assert.doesNotMatch(scopePageSource, /<textarea\b/);
  assert.doesNotMatch(scopePageSource, /characters\s*•/);
  assert.match(scopePageSource, /SAMPLE_DATASETS\.slice\(0, 2\)/);
  assert.match(scopePageSource, /Analyze Project Scope/);
  assert.match(scopePageSource, /setInputText\(s\.text\)/);
});

test('1. Past deadline with no source status shows Overdue – Status Not Confirmed and preserves Status Not Confirmed', () => {
  const res = evaluateDeadlineStatus(
    { name: 'Cloud Telemetry Pipeline', deadline: '2026-08-15', status: 'unknown' },
    REF_DATE,
  );
  assert.equal(res.displayDate, '2026-08-15');
  assert.equal(res.sourceStatusLabel, 'Status Not Confirmed');
  assert.equal(res.deadlineState, 'overdue');
  assert.equal(res.indicatorLabel, 'Overdue – Status Not Confirmed');
  assert.match(res.badgeClass, /rose/);
});

test('2. Past deadline with explicit In Progress status shows both facts clearly (In Progress · Overdue)', () => {
  const res = evaluateDeadlineStatus(
    { name: 'Unified RBAC Gateway', deadline: '2026-09-30', status: 'In progress' },
    REF_DATE,
  );
  assert.equal(res.displayDate, '2026-09-30');
  assert.equal(res.sourceStatusLabel, 'In Progress');
  assert.equal(res.deadlineState, 'overdue');
  assert.equal(res.indicatorLabel, 'In Progress · Overdue');
  assert.match(res.badgeClass, /rose/);
});

test('3. Past deadline with explicit Completed status stays Completed (green) without marking Overdue', () => {
  const res = evaluateDeadlineStatus(
    { name: 'Kafka Ingestion Brokers', deadline: '2026-08-10', status: 'Completed' },
    REF_DATE,
  );
  assert.equal(res.displayDate, '2026-08-10');
  assert.equal(res.sourceStatusLabel, 'Completed');
  assert.equal(res.deadlineState, 'completed');
  assert.equal(res.indicatorLabel, 'Completed');
  assert.match(res.badgeClass, /emerald/);
});

test('4. Future deadline shows Upcoming with neutral styling and preserves source status', () => {
  const res = evaluateDeadlineStatus(
    { name: 'Next-Gen Audit Pipeline', target_date: '2027-02-15', status: 'pending' },
    REF_DATE,
  );
  assert.equal(res.displayDate, '2027-02-15');
  assert.equal(res.sourceStatusLabel, 'Pending');
  assert.equal(res.deadlineState, 'upcoming');
  assert.equal(res.indicatorLabel, 'Upcoming');
  assert.match(res.badgeClass, /slate/);
});

test('5. Deadline due today shows Due Today without fabricating completion', () => {
  const res = evaluateDeadlineStatus(
    { name: 'Release Sign-off', deadline: '2026-12-18', status: 'In Progress' },
    REF_DATE,
  );
  assert.equal(res.displayDate, '2026-12-18');
  assert.equal(res.sourceStatusLabel, 'In Progress');
  assert.equal(res.deadlineState, 'due_today');
  assert.equal(res.indicatorLabel, 'Due Today');
});

test('6. Missing target date shows Not Specified cleanly without inventing dates', () => {
  const res = evaluateDeadlineStatus(
    { name: 'Ad-hoc Security Audit', target_date: 'Not specified', status: '' },
    REF_DATE,
  );
  assert.equal(res.displayDate, 'Not specified');
  assert.equal(res.sourceStatusLabel, 'Status Not Confirmed');
  assert.equal(res.deadlineState, 'not_specified');
  assert.equal(res.indicatorLabel, 'Not Specified');
});

test('7. Invalid target date safely reports Not Specified while keeping original label visible', () => {
  const res = evaluateDeadlineStatus(
    { name: 'Legacy Cleanup', deadline: '2026-02-30', status: 'unknown' },
    REF_DATE,
  );
  assert.equal(res.displayDate, '2026-02-30');
  assert.equal(res.sourceStatusLabel, 'Status Not Confirmed');
  assert.equal(res.deadlineState, 'not_specified');
  assert.equal(res.indicatorLabel, 'Not Specified');
});

test('8. Milestone deadline classification never assumes completion on past deadlines and wires UI cleanly', () => {
  const pastPendingMilestone = evaluateDeadlineStatus(
    { name: 'Milestone 1: Architectural Foundation', target_date: '2026-08-30', status: 'pending' },
    REF_DATE,
  );
  assert.equal(pastPendingMilestone.displayDate, '2026-08-30');
  assert.equal(pastPendingMilestone.sourceStatusLabel, 'Pending');
  assert.equal(pastPendingMilestone.deadlineState, 'overdue');
  assert.equal(pastPendingMilestone.indicatorLabel, 'Overdue – Status Not Confirmed');

  const futureMilestone = evaluateDeadlineStatus(
    { name: 'Milestone 4: Phase 2 Launch', target_date: '2027-03-01', status: 'pending' },
    REF_DATE,
  );
  assert.equal(futureMilestone.deadlineState, 'upcoming');
  assert.equal(futureMilestone.indicatorLabel, 'Upcoming');

  const completedMilestone = evaluateDeadlineStatus(
    { name: 'Milestone 0: Kickoff', target_date: '2026-06-01', status: 'completed' },
    REF_DATE,
  );
  assert.equal(completedMilestone.deadlineState, 'completed');
  assert.equal(completedMilestone.indicatorLabel, 'Completed');

  // Verify production helper uses runtime getLocalTodayIso() and never hardcodes Dec 18, 2026
  assert.match(deadlineUtilsSource, /getLocalTodayIso\(\)/);
  assert.doesNotMatch(deadlineUtilsSource, /2026-12-18/);
  assert.match(scopePageSource, /evaluateDeadlineStatus\(del\)/);
  assert.match(scopePageSource, /evaluateDeadlineStatus\(m\)/);
  assert.match(scopePageSource, /deliverable-deadline-indicator/);
  assert.match(scopePageSource, /milestone-deadline-indicator/);
});
