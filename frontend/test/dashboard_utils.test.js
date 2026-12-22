import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildOverviewSummaryText,
  checkAnalysisOutdated,
  formatDeliverableOwner,
  formatResponsibilityEntry,
  getDashboardReportData,
  sortRisksBySeverity,
} from '../src/utils/dashboardUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('overview dashboard data normalization', () => {
  it('does not present project analysis metrics when there is no report', () => {
    const data = getDashboardReportData(null);

    assert.equal(data.hasReport, false);
    assert.equal(data.projectName, null);
    assert.equal(data.healthScore, null);
    assert.equal(data.risks, null);
    assert.equal(data.activeBlockers, null);
    assert.equal(data.pendingActionCount, null);
  });

  it('derives project KPIs and severity counts from the latest report', () => {
    const data = getDashboardReportData({
      project_title: 'Delivery Platform',
      overall_health_score: 72,
      overall_health_status: 'Needs Attention',
      health_breakdown: {
        overall_score: 74,
        classification: 'At Risk',
      },
      risk_and_forecasting: {
        risks: [
          { risk_id: 'R-1', severity: 'High' },
          { risk_id: 'R-2', severity: 'Critical' },
          { risk_id: 'R-3', severity: 'unavailable' },
        ],
      },
      blockers_and_actions: {
        active_blockers: [{ blocker_id: 'B-1' }],
        action_items: [
          { action_id: 'A-1', current_status: 'Pending' },
          { action_id: 'A-2', current_status: 'Completed' },
        ],
      },
    });

    assert.equal(data.hasReport, true);
    assert.equal(data.projectName, 'Delivery Platform');
    assert.equal(data.healthScore, 74);
    assert.equal(data.healthClassification, 'At Risk');
    assert.equal(data.risks.length, 3);
    assert.deepEqual(data.riskSeverityCounts.counts, {
      Critical: 1,
      High: 1,
      Medium: 0,
      Low: 0,
    });
    assert.equal(data.riskSeverityCounts.unspecified, 1);
    assert.equal(data.activeBlockers.length, 1);
    assert.equal(data.pendingActionCount, 1);
  });

  it('does not treat unknown project names or missing action statuses as known data', () => {
    const data = getDashboardReportData({
      project_title: 'Unknown',
      blockers_and_actions: {
        action_items: [{ action_id: 'A-1' }],
      },
    });

    assert.equal(data.projectName, null);
    assert.equal(data.pendingActionCount, null);
  });

  it('sorts risks by reported severity and descending numeric risk score without changing the source list', () => {
    const risks = [
      { risk_id: 'R-1', severity: 'Low', probability: 1, impact: 2, risk_score: 2 },
      { risk_id: 'R-2', severity: 'Critical', probability: 5, impact: 4, risk_score: 20 },
      { risk_id: 'R-3', severity: 'High', probability: 3, impact: 4, risk_score: 12 },
      { risk_id: 'R-4', severity: 'Critical', probability: 5, impact: 5, risk_score: 25 },
      { risk_id: 'R-5', severity: 'High', probability: 4, impact: 5, risk_score: 20 },
    ];

    assert.deepEqual(
      sortRisksBySeverity(risks).map((risk) => risk.risk_id),
      ['R-4', 'R-2', 'R-5', 'R-3', 'R-1']
    );
    assert.deepEqual(risks.map((risk) => risk.risk_id), ['R-1', 'R-2', 'R-3', 'R-4', 'R-5']);
  });

  it('derives scope, action breakdown, unassigned blockers, pending decisions, and outdated analysis status', () => {
    const report = {
      project_title: 'ECAP',
      executive_summary: 'Cloud analytics platform summary.',
      generated_at: '2026-12-10T10:00:00Z',
      scope_and_deliverables: {
        objectives: ['Modernize streaming telemetry'],
        in_scope: ['Kafka'],
        out_of_scope: ['Mobile apps'],
        expected_deliverables: [{ deliverable_id: 'DEL-1', name: 'Pipeline', owner: 'Alice', deadline: '2026-08-15' }],
        milestones: [{ milestone_id: 'M1', name: 'Foundation', target_date: '2026-08-30', status: 'Pending', owner: 'Alice' }],
        team_responsibilities: ['Alice: Streaming'],
      },
      blockers_and_actions: {
        active_blockers: [
          { blocker_id: 'BLK-1', assigned_owner: 'Bob' },
          { blocker_id: 'BLK-2', assigned_owner: 'Unassigned' },
        ],
        pending_decisions: [{ decision_id: 'DEC-1', description: 'Storage tier' }],
        action_items: [
          { action_id: 'A-1', current_status: 'Pending' },
          { action_id: 'A-2', current_status: 'In progress' },
          { action_id: 'A-3', current_status: 'Completed' },
          { action_id: 'A-4', current_status: 'Unresolved' },
        ],
      },
    };

    const data = getDashboardReportData(report);
    assert.equal(data.projectDescription, 'Cloud analytics platform summary.');
    assert.equal(data.unassignedBlockersCount, 1);
    assert.equal(data.unassignedActionsCount, 4);
    assert.equal(data.pendingDecisions.length, 1);
    assert.deepEqual(data.actionStatusCounts, {
      pending: 1,
      inProgress: 1,
      completed: 1,
      unresolved: 1,
      total: 4,
    });
    assert.equal(data.scopeSummary.objectives.length, 1);
    assert.equal(data.scopeSummary.deliverables.length, 1);
    assert.equal(data.milestones.length, 1);

    assert.equal(checkAnalysisOutdated(null, { last_updated_at: '2026-12-11T00:00:00Z' }).isOutdated, false);
    assert.equal(checkAnalysisOutdated(report, { last_updated_at: '2026-12-11T00:00:00Z' }).isOutdated, true);
    assert.equal(checkAnalysisOutdated(report, { last_updated_at: '2026-12-09T00:00:00Z' }, false).isOutdated, false);
    assert.equal(checkAnalysisOutdated(report, { last_updated_at: '2026-12-09T00:00:00Z' }, true).isOutdated, true);
    assert.equal(checkAnalysisOutdated(report, { is_outdated: true, last_updated_at: '2026-12-09T00:00:00Z' }, false).isOutdated, true);
    assert.equal(checkAnalysisOutdated(report, { is_outdated: false, last_updated_at: '2026-12-09T00:00:00Z' }, false).isOutdated, false);
  });

  it('wires Milestone 4 dashboard sections, incremental banners, and live knowledge synchronization', () => {
    const overviewSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/pages/OverviewDashboard.jsx'),
      'utf8'
    );
    const uploadSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/pages/DocumentUpload.jsx'),
      'utf8'
    );
    const appSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/App.jsx'),
      'utf8'
    );

    assert.ok(overviewSrc.includes('Scope &amp; Deliverables'));
    assert.ok(overviewSrc.includes('Milestones &amp; Target Dates'));
    assert.ok(overviewSrc.includes('analysis-outdated-banner'));
    assert.ok(overviewSrc.includes('Analyzed Sources:'));
    assert.ok(overviewSrc.includes('Not specified in the analyzed source document(s).'));
    assert.ok(overviewSrc.includes('formatResponsibilityEntry'));
    assert.ok(overviewSrc.includes('View all'));
    assert.ok(overviewSrc.includes('Unassigned Actions:'));
    assert.ok(overviewSrc.includes('in progress'));
    assert.ok(overviewSrc.includes('P×I Score'));
    assert.ok(!overviewSrc.includes('resp.owner || resp.role}:'));
    assert.ok(uploadSrc.includes('duplicate_unchanged'));
    assert.ok(uploadSrc.includes('incremental-index-result'));
    assert.ok(appSrc.includes('knowledgeVersion'));
    assert.ok(appSrc.includes('preloadedFilename={sharedFilename}'));
    assert.ok(appSrc.includes('pt-3 sm:pt-4 pb-12 sm:pb-14'));
    assert.ok(!appSrc.includes('pb-24'));

    const headerSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/components/Header.jsx'),
      'utf8'
    );
    assert.ok(headerSrc.includes('px-4 sm:px-6 lg:px-8 py-3'));

    const multiAgentSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/pages/MultiAgentPage.jsx'),
      'utf8'
    );
    assert.ok(multiAgentSrc.includes("setSourceMode('documents')"));
    assert.ok(multiAgentSrc.includes("preloadedFilename || 'uploaded_document.txt'"));
    assert.ok(multiAgentSrc.includes('formatDeliverableOwner(m.owner)'));
  });

  it('tracks authentic sourcesAnalyzed filenames without fabricating missing ones', () => {
    const withSources = getDashboardReportData({
      project_title: 'ECAP',
      sources_analyzed: ['project_charter.pdf', 'Unknown', 'task_list.csv'],
    });
    assert.deepEqual(withSources.sourcesAnalyzed, ['project_charter.pdf', 'task_list.csv']);
    assert.deepEqual(getDashboardReportData(null).sourcesAnalyzed, []);
  });

  it('formats team responsibilities cleanly without rendering null or undefined owners', () => {
    const withPersonOnly = formatResponsibilityEntry({
      role_or_person: 'Alice Chen',
      role: null,
      responsibility: 'ingestion pipeline and streaming architecture',
    });
    assert.equal(withPersonOnly.owner, 'Alice Chen');
    assert.equal(withPersonOnly.displayText, 'Alice Chen: ingestion pipeline and streaming architecture');
    assert.ok(!withPersonOnly.displayText.includes('null'));

    const withRoleMatchingTask = formatResponsibilityEntry({
      role_or_person: 'Bob Martinez',
      role: 'Security Lead',
      responsibility: 'Security Lead',
    });
    assert.equal(withRoleMatchingTask.displayText, 'Bob Martinez: Security Lead');

    const withMissingOwner = formatResponsibilityEntry({
      owner: null,
      role: null,
      responsibility: 'Verify staging cutover',
    });
    assert.equal(withMissingOwner.owner, 'Not specified');
    assert.equal(withMissingOwner.displayText, 'Not specified: Verify staging cutover');
    assert.ok(!withMissingOwner.displayText.includes('null'));
  });

  it('formats unknown or missing deliverable owners cleanly as Not specified', () => {
    assert.equal(formatDeliverableOwner('Unknown'), 'Not specified');
    assert.equal(formatDeliverableOwner('unknown'), 'Not specified');
    assert.equal(formatDeliverableOwner(null), 'Not specified');
    assert.equal(formatDeliverableOwner(''), 'Not specified');
    assert.equal(formatDeliverableOwner('Alice Chen'), 'Alice Chen');

    const multiAgentSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/pages/MultiAgentPage.jsx'),
      'utf8'
    );
    const overviewSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/pages/OverviewDashboard.jsx'),
      'utf8'
    );
    const scopePageSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/pages/ScopeAgentPage.jsx'),
      'utf8'
    );
    assert.ok(multiAgentSrc.includes('formatDeliverableOwner(d.owner)'));
    assert.ok(overviewSrc.includes('formatDeliverableOwner(d.owner)'));
    assert.ok(scopePageSrc.includes('formatDeliverableOwner(del.owner)'));
  });

  it('builds dynamic Overview Dashboard summary wording from analysis results without hardcoding values', () => {
    const ecapReport = {
      project_title: 'Enterprise Cloud Analytics Platform (ECAP)',
      overall_health_status: 'Critical',
      scope_and_deliverables: {
        milestones: [{}, {}, {}],
        expected_deliverables: [{}, {}, {}, {}],
      },
      risk_and_forecasting: {
        risks: Array.from({ length: 13 }, (_, i) => ({ risk_id: `R-${i}` })),
        delayed_milestones_forecast: [{}, {}, {}],
      },
      blockers_and_actions: {
        active_blockers: [{}, {}, {}],
        pending_decisions: [{}, {}],
        action_items: [
          ...Array.from({ length: 8 }, () => ({ assigned_person: 'Alice Chen' })),
          ...Array.from({ length: 4 }, () => ({ assigned_person: 'Unassigned' })),
        ],
      },
    };
    assert.equal(
      buildOverviewSummaryText(ecapReport, getDashboardReportData(ecapReport)),
      'Enterprise Cloud Analytics Platform (ECAP) currently has a Critical health rating. The analysis identified 3 milestones, 4 deliverables, 13 active risks, 3 blockers, 12 action items (4 unassigned), and 2 pending decisions. Delivery forecasts indicate potential delays across 3 schedule forecasts.'
    );

    const dynamicReport = {
      project_title: 'Atlas Payments',
      overall_health_status: 'At Risk',
      scope_and_deliverables: {
        milestones: [
          { milestone_id: 'MLS-001', status: 'completed' },
          { milestone_id: 'MLS-002', status: 'delayed' },
          { milestone_id: 'MLS-003', status: 'overdue' },
        ],
        expected_deliverables: [{}],
      },
      risk_and_forecasting: {
        risks: [{ risk_id: 'R-1' }],
        delayed_milestones_forecast: [{}, {}, {}, {}],
      },
      blockers_and_actions: {
        active_blockers: [{}],
        pending_decisions: [{}],
        action_items: [
          { assigned_person: 'Bob Martinez', current_status: 'Pending' },
          { assigned_person: 'Unassigned', current_status: 'In progress' },
        ],
      },
    };
    const dynamicData = getDashboardReportData(dynamicReport);
    assert.equal(dynamicData.unassignedActionsCount, 1);
    assert.equal(
      buildOverviewSummaryText(dynamicReport, dynamicData),
      'Atlas Payments currently has an At Risk health rating. The analysis identified 3 milestones, 1 deliverable, 1 active risk, 1 blocker, 2 action items (1 unassigned), and 1 pending decision. Delivery forecasts indicate 2 milestones delayed or overdue across 4 schedule forecasts.'
    );

    assert.equal(buildOverviewSummaryText(null, getDashboardReportData(null)), null);
    const overviewSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/pages/OverviewDashboard.jsx'),
      'utf8'
    );
    assert.ok(overviewSrc.includes('buildOverviewSummaryText(latestReport, reportData)'));

    assert.equal(getDashboardReportData(null).hasPartialFailures, false);
    assert.deepEqual(getDashboardReportData(null).partialFailures, []);
    const partialData = getDashboardReportData({
      project_title: 'Atlas Payments',
      has_partial_failures: true,
      partial_failures: ['RiskAgent timed out'],
      partial_failure_details: ['RiskAgent timed out', 'ScopeAgent fallback used'],
      scope_and_deliverables: { expected_deliverables: [], milestones: [] },
      risk_and_forecasting: { risks: [] },
      blockers_and_actions: { blockers: [], action_items: [] },
    });
    assert.equal(partialData.hasPartialFailures, true);
    assert.deepEqual(partialData.partialFailures, [
      'RiskAgent timed out',
      'ScopeAgent fallback used',
    ]);
  });
});
