import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { renderSafeText } from '../src/utils/safeRender.js';
import { SAMPLE_DATASETS } from '../src/services/sampleData.js';
import {
  evaluateActionItemDeadline,
  evaluateDelayedActivityContext,
  evaluatePendingDecisionDeadline,
  extractSourceReferenceDate,
} from '../src/utils/blockerUtils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const blockerPageSource = fs.readFileSync(
  path.resolve(__dirname, '../src/pages/BlockerAgentPage.jsx'),
  'utf8',
);
const blockerUtilsSource = fs.readFileSync(
  path.resolve(__dirname, '../src/utils/blockerUtils.js'),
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

test('BlockerAgentPage action-item table displays current_status separately from priority', () => {
  assert.match(blockerPageSource, /<th[^>]*>Status<\/th>/);
  assert.match(blockerPageSource, /evaluateActionItemDeadline\(item\)/);
  assert.match(blockerUtilsSource, /item\?\.current_status \|\| item\?\.status/);
  assert.match(blockerPageSource, /\(item\?\.priority \|\| 'NORMAL'\)\.toUpperCase\(\)/);
});

test('BlockerAgentPage heading, two-column balance, overdue indicators, and delayed activity date context work without fabricating data', () => {
  // 1. Heading changed from "Critical Active Blockers" to "Active Blockers"
  assert.doesNotMatch(blockerPageSource, /Critical Active Blockers/);
  assert.match(blockerPageSource, /Active Blockers \(\{blockersList\.length\}\)/);

  // 2. Two-column panel layout prevents vertical card stretching
  assert.match(blockerPageSource, /grid grid-cols-1 lg:grid-cols-2 gap-6 items-start/);

  // 3. Action item overdue indicator preserves Pending status and original deadline
  const overduePendingAction = evaluateActionItemDeadline(
    { action_id: 'ACT-001', current_status: 'Pending', deadline: '2026-09-20', assigned_person: 'Arjun Reddy' },
    '2026-12-22',
  );
  assert.equal(overduePendingAction.displayStatus, 'Pending');
  assert.equal(overduePendingAction.dueDateLabel, '2026-09-20');
  assert.equal(overduePendingAction.isCompleted, false);
  assert.equal(overduePendingAction.isOverdue, true);

  const completedAction = evaluateActionItemDeadline(
    { action_id: 'ACT-002', current_status: 'Completed', deadline: '2026-09-20' },
    '2026-12-22',
  );
  assert.equal(completedAction.displayStatus, 'Completed');
  assert.equal(completedAction.isCompleted, true);
  assert.equal(completedAction.isOverdue, false);

  const undatedAction = evaluateActionItemDeadline(
    { action_id: 'ACT-003', current_status: 'Pending', deadline: 'Not specified' },
    '2026-12-22',
  );
  assert.equal(undatedAction.dueDateLabel, 'TBD');
  assert.equal(undatedAction.isOverdue, false);

  // 4. Pending decision overdue indicator preserves Pending state and original deadline
  const overdueDecision = evaluatePendingDecisionDeadline(
    { decision_id: 'DEC-001', decision_maker: 'Rahul Sharma', deadline: '2026-09-25' },
    '2026-12-22',
  );
  assert.equal(overdueDecision.statusLabel, 'Pending');
  assert.equal(overdueDecision.hasDeadline, true);
  assert.equal(overdueDecision.deadlineLabel, '2026-09-25');
  assert.equal(overdueDecision.isOverdue, true);

  // 5. Delayed activity source reference date preserves reported 10-day duration and never invents missing dates
  const meetingDate = extractSourceReferenceDate('# Meeting Notes: Sprint 14\nDate: 2026-09-18\nAttendees: Priya Nair');
  assert.equal(meetingDate, '2026-09-18');
  assert.equal(extractSourceReferenceDate('No explicit date header in this CSV file.'), null);

  const withSourceDate = evaluateDelayedActivityContext(
    { activity_id: 'ACT-DLY-001', description: 'Database migration staging run is delayed by 10 days due to schema syntax incompatibilities' },
    meetingDate,
  );
  assert.equal(withSourceDate.referenceDate, '2026-09-18');
  assert.equal(withSourceDate.reportedDuration, '10 days');
  assert.match(withSourceDate.contextLabel, /Source date: 2026-09-18/);
  assert.match(withSourceDate.contextLabel, /10 days/);

  const withoutSourceDate = evaluateDelayedActivityContext(
    { activity_id: 'ACT-DLY-001', description: 'Database migration staging run is delayed by 10 days due to schema syntax incompatibilities' },
    null,
  );
  assert.equal(withoutSourceDate.referenceDate, null);
  assert.match(withoutSourceDate.contextLabel, /10 days/);
  assert.match(withoutSourceDate.contextLabel, /source date not specified/);

  assert.match(blockerPageSource, /data-testid="action-overdue-badge"/);
  assert.match(blockerPageSource, /data-testid="decision-overdue-badge"/);
  assert.match(blockerPageSource, /data-testid="delayed-activity-date-context"/);
});

test('BlockerAgentPage renders Active Blockers (3), Overdue badges, and 2026-09-18 delayed context in actual React HTML', async () => {
  const frontendDir = path.resolve(__dirname, '..');
  const require = createRequire(path.join(frontendDir, 'package.json'));
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const { rolldown } = require('rolldown');

  const tmpBundle = path.join(os.tmpdir(), `blocker_page_ssr_${process.pid}_${Date.now()}.cjs`);
  const bundle = await rolldown({
    input: path.join(frontendDir, 'src/pages/BlockerAgentPage.jsx'),
    external: ['react', 'react-dom', 'lucide-react'],
    transform: { define: { 'import.meta': '{}' } },
  });

  try {
    await bundle.write({ file: tmpBundle, format: 'cjs', exports: 'default' });
    await bundle.close();

    const moduleNode = require('node:module');
    const prevNodePath = process.env.NODE_PATH;
    process.env.NODE_PATH = path.join(frontendDir, 'node_modules');
    moduleNode.Module._initPaths();
    let BlockerAgentPage;
    try {
      BlockerAgentPage = require(tmpBundle);
    } finally {
      process.env.NODE_PATH = prevNodePath || '';
      moduleNode.Module._initPaths();
    }

    const mockApiData = {
      active_blockers: [
        { blocker_id: 'BLK-001', title: 'SecOps OAuth blocker', severity: 'Critical', assigned_owner: 'Arjun Reddy', supporting_evidence: [{ snippet: 'Blocker 1' }] },
        { blocker_id: 'BLK-002', title: 'Database migration scripts failing', severity: 'High', assigned_owner: 'Unassigned', supporting_evidence: [{ snippet: 'Blocker 2' }] },
        { blocker_id: 'BLK-003', title: 'Staging OOM crashes', severity: 'Critical', assigned_owner: 'Unassigned', supporting_evidence: [{ snippet: 'Blocker 3' }] },
      ],
      pending_decisions: [
        { decision_id: 'DEC-001', description: 'Warm storage tier', decision_maker: 'Rahul Sharma', deadline: '2026-09-25', evidence: [{ snippet: 'Decision 1' }] },
        { decision_id: 'DEC-002', description: 'Kafka retention sign-off', decision_maker: 'Priya Nair', deadline: '2026-09-28', evidence: [{ snippet: 'Decision 2' }] },
      ],
      delayed_activities: [
        { activity_id: 'ACT-DLY-001', description: 'Database migration staging run is delayed by 10 days', reason: 'schema mismatch', evidence: [{ snippet: 'Activity 1' }] },
        { activity_id: 'ACT-DLY-002', description: 'Frontend telemetry chart rendering is behind schedule', reason: 'missing API spec', evidence: [{ snippet: 'Activity 2' }] },
      ],
      unresolved_issues: [
        { issue_id: 'ISS-001', title: 'Cross-region latency spikes', status: 'unresolved', evidence: [{ snippet: 'Issue 1' }] },
      ],
      action_items: [
        { action_id: 'ACT-001', description: 'Submit SecOps exception', assigned_person: 'Arjun Reddy', deadline: '2026-09-20', priority: 'Critical', current_status: 'Pending', supporting_evidence: [{ snippet: 'A1' }] },
        { action_id: 'ACT-002', description: 'Profile worker memory', assigned_person: 'Priya Nair', deadline: '2026-09-24', priority: 'High', current_status: 'Pending', supporting_evidence: [{ snippet: 'A2' }] },
        { action_id: 'ACT-003', description: 'Investigate migration', assigned_person: 'Unassigned', deadline: '2026-09-22', priority: 'High', current_status: 'Pending', supporting_evidence: [{ snippet: 'A3' }] },
        { action_id: 'ACT-004', description: 'Mock dashboard models', assigned_person: 'Sneha Kulkarni', deadline: '2026-09-28', priority: 'Medium', current_status: 'Pending', supporting_evidence: [{ snippet: 'A4' }] },
        { action_id: 'ACT-005', description: 'Configure pod restarts', assigned_person: 'Rahul Sharma', deadline: '2026-09-26', priority: 'Medium', current_status: 'Pending', supporting_evidence: [{ snippet: 'A5' }] },
        { action_id: 'ACT-006', description: 'Clean up test accounts', assigned_person: 'Unassigned', deadline: '2026-09-30', priority: 'Low', current_status: 'Pending', supporting_evidence: [{ snippet: 'A6' }] },
      ],
      unassigned_action_items_count: 2,
    };

    const html = renderToStaticMarkup(
      React.createElement(BlockerAgentPage, {
        preloadedText: SAMPLE_DATASETS[1].text,
        preloadedData: mockApiData,
      }),
    );

    assert.ok(html.includes('Active Blockers (3)'));
    assert.ok(!html.includes('Critical Active Blockers'));
    assert.equal((html.match(/data-testid="action-overdue-badge"/g) || []).length, 6);
    assert.equal((html.match(/data-testid="decision-overdue-badge"/g) || []).length, 2);
    assert.equal((html.match(/>Overdue</g) || []).length, 8);
    assert.equal((html.match(/>Pending</g) || []).length, 8);
    assert.equal((html.match(/data-testid="delayed-activity-date-context"/g) || []).length, 2);
    assert.equal((html.match(/Source date: 2026-09-18/g) || []).length, 2);
    assert.ok(html.includes('10 days reported'));
    assert.ok(html.includes('items-start'));
    assert.match(html, /class="[^"]*px-4 py-2 bg-\[#147D70\][^"]*text-sm rounded-lg[^"]*whitespace-nowrap shrink-0[^"]*"[^>]*>.*Extract Blockers &amp; Actions/);
    assert.match(blockerPageSource, /className="space-y-4"/);
    assert.match(blockerPageSource, /px-4 py-2\.5 shadow-xs space-y-2\.5/);
    assert.match(blockerPageSource, /mt-2\.5 flex justify-end/);
    assert.match(blockerPageSource, /<AgentSourceContextPanel/);
  } finally {
    if (fs.existsSync(tmpBundle)) {
      fs.unlinkSync(tmpBundle);
    }
  }
});
