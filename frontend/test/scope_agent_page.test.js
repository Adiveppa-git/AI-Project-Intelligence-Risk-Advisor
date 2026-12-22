import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  consolidateTeamResponsibilities,
  evaluateDeadlineStatus,
  getDeliverableBadgeFromDeadline,
  getMilestoneBadgeFromDeadline,
  resolveScopeItemSourceNames,
} from '../src/utils/scopeDeadlineUtils.js';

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
  assert.match(scopePageSource, /selectPreset\(s\)/);
  assert.match(scopePageSource, /<AgentSourceContextPanel/);
  assert.match(scopePageSource, /px-4 py-2\.5/);
  assert.match(scopePageSource, /flex flex-wrap items-center justify-between gap-3/);
  assert.match(scopePageSource, /px-4 py-2 bg-\[#147D70\]/);
});

test('1. Past target date with unconfirmed completion shows Past Target Date and Completion Unconfirmed', () => {
  const res = evaluateDeadlineStatus(
    { name: 'Cloud Telemetry Pipeline', deadline: '2026-08-15', status: 'unknown' },
    REF_DATE,
  );
  assert.equal(res.displayDate, '2026-08-15');
  assert.equal(res.sourceStatusLabel, 'Completion Unconfirmed');
  assert.equal(res.deadlineState, 'overdue');
  assert.equal(res.indicatorLabel, 'Past Target Date');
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

test('6. Missing target date shows Completion Unconfirmed and Not Specified cleanly without inventing dates', () => {
  const res = evaluateDeadlineStatus(
    { name: 'Ad-hoc Security Audit', target_date: 'Not specified', status: '' },
    REF_DATE,
  );
  assert.equal(res.displayDate, 'Not specified');
  assert.equal(res.sourceStatusLabel, 'Completion Unconfirmed');
  assert.equal(res.deadlineState, 'not_specified');
  assert.equal(res.indicatorLabel, 'Not Specified');
});

test('7. Invalid target date safely reports Not Specified while keeping original label visible', () => {
  const res = evaluateDeadlineStatus(
    { name: 'Legacy Cleanup', deadline: '2026-02-30', status: 'unknown' },
    REF_DATE,
  );
  assert.equal(res.displayDate, '2026-02-30');
  assert.equal(res.sourceStatusLabel, 'Completion Unconfirmed');
  assert.equal(res.deadlineState, 'not_specified');
  assert.equal(res.indicatorLabel, 'Not Specified');
});

test('8. Milestone and Pending deliverable deadline classification preserves source status and uses Past Target Date', () => {
  const pastPendingDeliverable = evaluateDeadlineStatus(
    { name: 'Budget Optimization', deadline: '2026-10-05', status: 'pending' },
    REF_DATE,
  );
  assert.equal(pastPendingDeliverable.displayDate, '2026-10-05');
  assert.equal(pastPendingDeliverable.sourceStatusLabel, 'Pending');
  assert.equal(pastPendingDeliverable.deadlineState, 'overdue');
  assert.equal(pastPendingDeliverable.indicatorLabel, 'Past Target Date');

  const pastPendingMilestone = evaluateDeadlineStatus(
    { name: 'Milestone 1: Architectural Foundation', target_date: '2026-08-30', status: 'pending' },
    REF_DATE,
  );
  assert.equal(pastPendingMilestone.displayDate, '2026-08-30');
  assert.equal(pastPendingMilestone.sourceStatusLabel, 'Pending');
  assert.equal(pastPendingMilestone.deadlineState, 'overdue');
  assert.equal(pastPendingMilestone.indicatorLabel, 'Past Target Date');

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
  assert.match(scopePageSource, /className="space-y-4"/);
  assert.match(scopePageSource, /mt-2\.5 flex justify-end/);
});

test('AgentSourceContextPanel renders preset, indexed KB selection, empty state, and loading state cleanly', async () => {
  const frontendDir = path.resolve(__dirname, '..');
  const require = createRequire(path.join(frontendDir, 'package.json'));
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const { rolldown } = require('rolldown');

  const tmpBundle = path.join(os.tmpdir(), `agent_ctx_ssr_${process.pid}_${Date.now()}.cjs`);
  const bundle = await rolldown({
    input: path.join(frontendDir, 'src/components/AgentSourceContextPanel.jsx'),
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
    let AgentSourceContextPanel;
    try {
      AgentSourceContextPanel = require(tmpBundle);
    } finally {
      process.env.NODE_PATH = prevNodePath || '';
      moduleNode.Module._initPaths();
    }

    const presetHtml = renderToStaticMarkup(
      React.createElement(AgentSourceContextPanel, {
        accent: 'blue',
        sourceMode: 'preset',
        presetTitle: 'Enterprise Cloud Analytics Platform (ECAP)',
        presetFilename: 'project_charter_ecap.pdf',
        presetSummary: 'Official ECAP project charter containing objectives and deliverables.',
        hasPresetSource: true,
        indexedDocs: [{ document_id: 'd1', filename: 'project_charter.pdf', chunk_count: 6 }],
        extractionItems: ['Project Title & Objectives', 'Deliverables & Owners'],
        analyzing: true,
        analyzingLabel: 'Analyzing project scope',
      })
    );
    assert.ok(presetHtml.includes('Document Context &amp; Extraction Scope'));
    assert.ok(presetHtml.includes('Enterprise Cloud Analytics Platform (ECAP)'));
    assert.ok(presetHtml.includes('Indexed Documents (1)'));
    assert.ok(presetHtml.includes('data-testid="agent-context-loading"'));
    assert.ok(presetHtml.includes('Analyzing project scope'));

    const allDocsHtml = renderToStaticMarkup(
      React.createElement(AgentSourceContextPanel, {
        accent: 'blue',
        sourceMode: 'indexed',
        indexedDocs: [
          { document_id: 'd1', filename: 'project_charter.pdf', chunk_count: 6 },
          { document_id: 'd2', filename: 'progress_report.docx', chunk_count: 5 },
        ],
        selectedDocId: '__all__',
        allowAllProjectDocs: true,
        extractionItems: ['Project Title & Objectives'],
      })
    );
    assert.ok(allDocsHtml.includes('data-testid="all-project-docs-option"'));
    assert.ok(allDocsHtml.includes('All Project Documents'));
    assert.ok(allDocsHtml.includes('Selected: All Project Documents (2)'));

    const emptyIndexedHtml = renderToStaticMarkup(
      React.createElement(AgentSourceContextPanel, {
        accent: 'rose',
        sourceMode: 'indexed',
        indexedDocs: [{ document_id: 'd1', filename: 'meeting_notes.txt', chunk_count: 5 }],
        selectedDocId: null,
        extractionItems: ['Active Blockers & Severity'],
      })
    );
    assert.ok(emptyIndexedHtml.includes('meeting_notes.txt'));
    assert.ok(emptyIndexedHtml.includes('data-testid="agent-empty-source-state"'));
  } finally {
    fs.rmSync(tmpBundle, { force: true });
  }
});

test('ScopeAgentPage synchronizes Overdue/Delayed/Completed/Unconfirmed labels, separates modes, and balances layout', () => {
  const overdueMilestone = evaluateDeadlineStatus(
    { name: 'Milestone 3: Production Rollout', target_date: '2026-12-10', status: 'overdue' },
    '2026-12-22',
  );
  assert.equal(overdueMilestone.sourceStatusLabel, 'Overdue');
  assert.equal(overdueMilestone.sourceBadgeVariant, 'overdue');
  assert.equal(overdueMilestone.indicatorLabel, 'Past Target Date');

  const delayedMilestone = evaluateDeadlineStatus(
    { name: 'Milestone 2: Security Sign-off', target_date: '2026-10-15', status: 'delayed' },
    '2026-12-22',
  );
  assert.equal(delayedMilestone.sourceStatusLabel, 'Delayed');
  assert.equal(delayedMilestone.sourceBadgeVariant, 'delayed');
  assert.equal(delayedMilestone.indicatorLabel, 'Delayed · Overdue');

  const evidenceSources = resolveScopeItemSourceNames(
    {
      name: 'Cloud Telemetry Pipeline',
      evidence: [{ filename: 'progress_report.docx' }, { filename: 'project_charter.pdf' }],
    },
    ['should_not_use.txt'],
  );
  assert.deepEqual(evidenceSources, ['progress_report.docx', 'project_charter.pdf']);
  assert.deepEqual(
    resolveScopeItemSourceNames({ name: 'Isolated', evidence: [] }, ['task_list.csv']),
    ['task_list.csv'],
  );

  // Verify ScopeAgentPage wires mode isolation, explicit analysis trigger, source attribution, and 12-col balanced header cards
  assert.match(scopePageSource, /allowAllProjectDocs:\s*true/);
  assert.doesNotMatch(scopePageSource, /api\.getLatestReport/);
  assert.match(scopePageSource, /data-testid="scope-initial-state"/);
  assert.match(scopePageSource, /Select your source documents and click/);
  assert.match(scopePageSource, /lg:grid-cols-12/);
  assert.match(scopePageSource, /lg:col-span-5/);
  assert.match(scopePageSource, /lg:col-span-7/);
  assert.match(scopePageSource, /data-testid="scope-source-documents"/);
  assert.match(scopePageSource, /resolveScopeItemSourceNames/);
});

test('ScopeAgentPage renders clean initial state without auto-populating results before Analyze Project Scope click', async () => {
  const frontendDir = path.resolve(__dirname, '..');
  const require = createRequire(path.join(frontendDir, 'package.json'));
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const { rolldown } = require('rolldown');

  const tmpBundle = path.join(os.tmpdir(), `scope_page_ssr_${process.pid}_${Date.now()}.cjs`);
  const bundle = await rolldown({
    input: path.join(frontendDir, 'src/pages/ScopeAgentPage.jsx'),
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
    let ScopeAgentPage;
    try {
      ScopeAgentPage = require(tmpBundle);
    } finally {
      process.env.NODE_PATH = prevNodePath || '';
      moduleNode.Module._initPaths();
    }

    const html = renderToStaticMarkup(
      React.createElement(ScopeAgentPage, {
        activeProjectId: 'prj-hc-2026-02',
      })
    );
    assert.ok(html.includes('Scope &amp; Deliverable Extraction Agent'));
    assert.ok(html.includes('Analyze Project Scope'));
    assert.ok(html.includes('data-testid="agent-source-context-panel"'));
    assert.ok(html.includes('data-testid="scope-initial-state"'));
    assert.ok(html.includes('Select your source documents and click'));
    assert.ok(!html.includes('Authoritative Expected Deliverables'));
    assert.ok(!html.includes('Project Milestones &amp; Key Deadlines'));
    assert.ok(!html.includes('Team Responsibilities &amp; Ownership'));
  } finally {
    fs.rmSync(tmpBundle, { force: true });
  }
});

test('ScopeAgentPage consolidates team responsibilities and renders single standardized badges for milestones and deliverables', () => {
  const msDone = getMilestoneBadgeFromDeadline(
    evaluateDeadlineStatus({ name: 'M1', target_date: '2026-08-30', status: 'completed' }, '2026-12-22')
  );
  assert.deepEqual(msDone, { label: 'Completed', variant: 'completed' });

  const msDelayed = getMilestoneBadgeFromDeadline(
    evaluateDeadlineStatus({ name: 'M2', target_date: '2026-10-15', status: 'delayed' }, '2026-12-22')
  );
  assert.deepEqual(msDelayed, { label: 'Delayed', variant: 'delayed' });

  const msOverdue = getMilestoneBadgeFromDeadline(
    evaluateDeadlineStatus({ name: 'M3', target_date: '2026-12-10', status: 'pending' }, '2026-12-22')
  );
  assert.deepEqual(msOverdue, { label: 'Overdue', variant: 'overdue' });

  const msInProg = getMilestoneBadgeFromDeadline(
    evaluateDeadlineStatus({ name: 'M4', target_date: '2027-02-01', status: 'in_progress' }, '2026-12-22')
  );
  assert.deepEqual(msInProg, { label: 'In Progress', variant: 'in_progress' });

  const delDone = getDeliverableBadgeFromDeadline(
    evaluateDeadlineStatus({ name: 'D1', deadline: '2026-08-15', status: 'completed' }, '2026-12-22')
  );
  assert.deepEqual(delDone, { label: 'Completed', variant: 'completed', dateNote: null });

  const delInProgOverdue = getDeliverableBadgeFromDeadline(
    evaluateDeadlineStatus({ name: 'D2', deadline: '2026-11-20', status: 'in_progress' }, '2026-12-22')
  );
  assert.deepEqual(delInProgOverdue, {
    label: 'In Progress · Overdue',
    variant: 'overdue',
    dateNote: null,
  });

  const delPendingOverdue = getDeliverableBadgeFromDeadline(
    evaluateDeadlineStatus({ name: 'D3', deadline: '2026-10-05', status: 'pending' }, '2026-12-22')
  );
  assert.deepEqual(delPendingOverdue, {
    label: 'Pending · Overdue',
    variant: 'overdue',
    dateNote: null,
  });

  const delUnconfirmed = getDeliverableBadgeFromDeadline(
    evaluateDeadlineStatus({ name: 'D4', deadline: '2026-12-01', status: 'unknown' }, '2026-12-22')
  );
  assert.deepEqual(delUnconfirmed, {
    label: 'Completion Unconfirmed',
    variant: 'default',
    dateNote: 'Past target date',
  });

  const rawEcapTeam = [
    {
      role_or_person: 'Priya Nair',
      responsibility: 'Project Lead',
      role: 'Project Lead',
      member: 'Priya Nair',
      deliverable: 'Cloud Telemetry Ingestion Pipeline',
    },
    {
      role_or_person: 'Priya Nair',
      responsibility: 'ingestion pipeline and streaming architecture',
      role: null,
      member: 'Priya Nair',
      deliverable: 'ingestion pipeline and streaming architecture',
    },
    {
      role_or_person: 'Arjun Reddy',
      responsibility: 'Security Lead',
      role: 'Security Lead',
      member: 'Arjun Reddy',
      deliverable: 'Unified RBAC Security Gateway',
    },
    {
      role_or_person: 'Arjun Reddy',
      responsibility: 'security gateway and access control',
      role: null,
      member: 'Arjun Reddy',
      deliverable: 'security gateway and access control',
    },
  ];
  const consolidated = consolidateTeamResponsibilities(rawEcapTeam);
  assert.equal(consolidated.length, 2);
  assert.deepEqual(consolidated[0], {
    member: 'Priya Nair',
    role: 'Project Lead',
    responsibility: 'Ingestion pipeline and streaming architecture',
    deliverable: 'Cloud Telemetry Ingestion Pipeline',
  });
  assert.deepEqual(consolidated[1], {
    member: 'Arjun Reddy',
    role: 'Security Lead',
    responsibility: 'Security gateway and access control',
    deliverable: 'Unified RBAC Security Gateway',
  });

  assert.match(scopePageSource, /consolidateTeamResponsibilities/);
  assert.match(scopePageSource, /getMilestoneBadgeFromDeadline/);
  assert.match(scopePageSource, /getDeliverableBadgeFromDeadline/);
  assert.match(scopePageSource, /data-testid="team-responsibility-card"/);
});
