import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getActionItemStatusChartData,
  getBlockerOverviewChartData,
  getHealthChartData,
  getMilestoneProgressChartData,
  getRiskAssessmentMatrixData,
  getRiskSeverityChartData,
} from '../src/utils/dashboardChartUtils.js';

describe('overview dashboard chart data', () => {
  it('creates severity counts only from reported risk severities', () => {
    const data = getRiskSeverityChartData([
      { severity: 'Critical' },
      { severity: 'High' },
      { severity: 'Medium' },
      { severity: 'Low' },
      { severity: 'not specified' },
    ]);

    assert.deepEqual(data.counts, { Critical: 1, High: 1, Medium: 1, Low: 1 });
    assert.equal(data.total, 5);
    assert.equal(data.unclassified, 1);
    assert.equal(getRiskSeverityChartData(null), null);
    assert.equal(getRiskSeverityChartData([]).total, 0);
  });

  it('keeps health chart values and weights from the reported breakdown', () => {
    const data = getHealthChartData({
      overall_score: 18,
      classification: 'Critical',
      scope_clarity: { name: 'Scope Clarity', score: 90, weight: 0.2, weighted_contribution: 18.0 },
      timeline_risk: { name: 'Timeline Risk', score: 0, weight: 0.4, weighted_contribution: 0.0 },
      blocker_impact: { name: 'Blocker Impact', score: 0, weight: 0.4, weighted_contribution: 0.0 },
    });

    assert.equal(data.hasScores, true);
    assert.equal(data.overallScore, 18);
    assert.equal(data.classification, 'Critical');
    assert.deepEqual(
      data.dimensions.map(({ score, weightDisplay, contributionDisplay }) => [score, weightDisplay, contributionDisplay]),
      [[90, '20%', '18.00 pts'], [0, '40%', '0.00 pts'], [0, '40%', '0.00 pts']]
    );
    assert.equal(getHealthChartData(null), null);
    assert.equal(
      getHealthChartData({ scope_clarity: {}, timeline_risk: {}, blocker_impact: {} }).hasScores,
      false
    );
  });

  it('builds a matrix only from numeric probability and impact values', () => {
    const data = getRiskAssessmentMatrixData([
      { risk_id: 'R-1', probability: 10, impact: 20 },
      { risk_id: 'R-2', probability: 90, impact: 80 },
      { risk_id: 'R-3', probability: 'High', impact: 'Critical' },
    ]);

    assert.equal(data.points.length, 2);
    assert.equal(data.unclassified, 1);
    assert.equal(data.cells.reduce((sum, cell) => sum + cell.count, 0), 2);
    assert.equal(data.probabilityRange.min, 10);
    assert.equal(data.probabilityRange.max, 90);
    assert.equal(getRiskAssessmentMatrixData([{ severity: 'Critical' }]), null);
    assert.equal(getRiskAssessmentMatrixData(null), null);
  });

  it('counts milestone progress with distinct delayed and overdue statuses without inferring missing statuses', () => {
    const data = getMilestoneProgressChartData([
      { status: 'completed' },
      { status: 'pending' },
      { status: 'delayed' },
      { status: 'overdue' },
      { status: 'in_progress' },
      { status: 'at risk' },
      {},
    ]);

    assert.deepEqual(data.counts, {
      Completed: 1,
      'In Progress': 1,
      Pending: 1,
      Delayed: 1,
      Overdue: 1,
    });
    assert.equal(data.unclassified, 2);
    assert.equal(getMilestoneProgressChartData(null), null);
    assert.equal(getMilestoneProgressChartData([]).total, 0);

    const ecapMilestones = getMilestoneProgressChartData([
      { milestone_id: 'MLS-001', status: 'completed' },
      { milestone_id: 'MLS-002', status: 'delayed' },
      { milestone_id: 'MLS-003', status: 'overdue' },
    ]);
    assert.deepEqual(ecapMilestones.counts, {
      Completed: 1,
      'In Progress': 0,
      Pending: 0,
      Delayed: 1,
      Overdue: 1,
    });
    assert.equal(ecapMilestones.total, 3);
  });

  it('counts action status categories and leaves unrecognized statuses separate', () => {
    const data = getActionItemStatusChartData([
      { current_status: 'Completed' },
      { current_status: 'Pending' },
      { current_status: 'In progress' },
      { current_status: 'Unresolved' },
      { current_status: 'Unknown' },
    ]);

    assert.deepEqual(data.counts, {
      Completed: 1,
      Pending: 1,
      'In Progress': 1,
      Unresolved: 1,
    });
    assert.equal(data.unclassified, 1);
    assert.equal(getActionItemStatusChartData(undefined), null);
    assert.equal(getActionItemStatusChartData([]).total, 0);
  });

  it('shows blocker severity against reported ownership without assuming missing owners', () => {
    const data = getBlockerOverviewChartData([
      { severity: 'Critical', assigned_owner: 'Alex' },
      { severity: 'Critical', assigned_owner: 'Unassigned' },
      { severity: 'High' },
      { severity: 'not specified', assigned_owner: 'Jordan' },
    ]);
    const critical = data.rows.find((row) => row.severity === 'Critical');
    const high = data.rows.find((row) => row.severity === 'High');

    assert.equal(critical.Assigned, 1);
    assert.equal(critical.Unassigned, 1);
    assert.equal(high['Not provided'], 1);
    assert.equal(data.ownershipUnknown, 1);
    assert.equal(data.unclassifiedSeverity, 1);
    assert.equal(getBlockerOverviewChartData(null), null);
    assert.equal(getBlockerOverviewChartData([]).total, 0);
  });

  it('maps discrete 1-5 risk scores with Risk IDs and preserves UI wiring', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const matrix = getRiskAssessmentMatrixData([
      { risk_id: 'RSK-002', title: 'SecOps OAuth blocker', severity: 'Critical', probability: 5, impact: 5, risk_score: 25, owner: 'Bob Martinez' },
      { risk_id: 'RSK-014', title: 'Snowflake doc cleanup', severity: 'Low', probability: 1, impact: 2, risk_score: 2, owner: 'Alice Chen' },
    ]);

    assert.equal(matrix.isDiscreteScale, true);
    assert.equal(matrix.points.length, 2);
    assert.equal(matrix.points[0].riskId, 'RSK-002');
    assert.equal(matrix.points[0].riskScore, 25);

    const highCell = matrix.cells.find((c) => c.probabilityIndex === 4 && c.impactIndex === 4);
    assert.equal(highCell.count, 1);
    assert.equal(highCell.risks[0].riskId, 'RSK-002');
    assert.equal(highCell.risks[0].title, 'SecOps OAuth blocker');

    const lowCell = matrix.cells.find((c) => c.probabilityIndex === 0 && c.impactIndex === 1);
    assert.equal(lowCell.count, 1);
    assert.equal(lowCell.risks[0].riskId, 'RSK-014');

    const analyticsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/OverviewAnalytics.jsx'),
      'utf8'
    );
    assert.match(analyticsSrc, /riskSummary/);
    assert.match(analyticsSrc, /Highest-score/);
    assert.match(analyticsSrc, /Overdue:/);
    assert.match(analyticsSrc, /flex h-full min-w-0 flex-col/);
    assert.match(analyticsSrc, /max-w-\[232px\]/);
    assert.match(analyticsSrc, /Weighted Score/);

    const overviewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/OverviewDashboard.jsx'),
      'utf8'
    );
    assert.match(overviewSrc, /effectiveRagStatus/);
    assert.match(overviewSrc, /related_blocker_ids/);
    assert.match(overviewSrc, /Source Evidence/);

    const riskPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/RiskAgentPage.jsx'),
      'utf8'
    );
    assert.match(riskPageSrc, /risk\.probability/);
    assert.match(riskPageSrc, /risk\.risk_score/);
    assert.match(riskPageSrc, /Owner: \{risk\.owner\}/);
  });

  it('renders OverviewDashboard React HTML cleanly with project-scoped counts and zero false outdated warning', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { createRequire } = await import('node:module');

    const frontendDir = process.cwd();
    const require = createRequire(path.join(frontendDir, 'package.json'));
    const React = require('react');
    const { renderToStaticMarkup } = require('react-dom/server');
    const { rolldown } = require('rolldown');

    const tmpBundle = path.join(os.tmpdir(), `overview_ssr_${process.pid}_${Date.now()}.cjs`);
    const bundle = await rolldown({
      input: path.join(frontendDir, 'src/pages/OverviewDashboard.jsx'),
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
      let OverviewDashboard;
      try {
        OverviewDashboard = require(tmpBundle);
      } finally {
        process.env.NODE_PATH = prevNodePath || '';
        moduleNode.Module._initPaths();
      }

      const ecapReport = {
        project_id: 'prj-ecap-2026-00',
        project_title: 'Enterprise Cloud Analytics Platform (ECAP)',
        generated_at: '2026-12-22T08:04:36.210340Z',
        overall_health_score: 18,
        overall_health_status: 'Critical',
        project_health: 'Critical',
        sources_analyzed: ['meeting_notes.txt', 'progress_report.docx', 'project_charter.pdf', 'project_proposal.txt', 'task_list.csv'],
        health_breakdown: {
          overall_score: 18,
          classification: 'Critical',
          scope_clarity: { name: 'Scope Clarity', score: 90, weight: 0.2, weighted_contribution: 18.0 },
          timeline_risk: { name: 'Timeline Risk', score: 0, weight: 0.4, weighted_contribution: 0.0 },
          blocker_impact: { name: 'Blocker Impact', score: 0, weight: 0.4, weighted_contribution: 0.0 },
        },
        scope_and_deliverables: {
          project_title: 'Enterprise Cloud Analytics Platform (ECAP)',
          objectives: ['Build telemetry pipeline'],
          expected_deliverables: [{ deliverable_id: 'DEL-001', name: 'Cloud Telemetry Pipeline', owner: 'Priya Nair', deadline: '2026-08-15' }],
          milestones: [
            { milestone_id: 'MLS-001', name: 'Foundation', status: 'completed', target_date: '2026-08-30', owner: 'Priya Nair' },
            { milestone_id: 'MLS-002', name: 'Security Sign-off', status: 'delayed', target_date: '2026-10-15', owner: 'Arjun Reddy' },
            { milestone_id: 'MLS-003', name: 'Production Rollout', status: 'overdue', target_date: '2026-12-10', owner: 'Rahul Sharma' },
          ],
        },
        risk_and_forecasting: {
          risks: [
            { risk_id: 'RSK-002', title: 'OAuth Gateway deployment blocked by SecOps approval', category: 'Schedule', severity: 'Critical', probability: 5, impact: 5, risk_score: 25, owner: 'Arjun Reddy', description: 'Blocked by SecOps', related_blocker_ids: ['BLK-001'], supporting_evidence: [{ filename: 'meeting_notes.txt', snippet: 'SecOps' }] },
          ],
        },
        blockers_and_actions: {
          active_blockers: [
            { blocker_id: 'BLK-001', title: 'Ingestion pipeline blocked by SecOps approval', severity: 'Critical', assigned_owner: 'Arjun Reddy', status: 'active', related_risk_ids: ['RSK-002'], supporting_evidence: [{ filename: 'meeting_notes.txt', snippet: 'Blocker 1' }] },
          ],
          pending_decisions: [{ decision_id: 'DEC-001', description: 'ClickHouse vs Snowflake', decision_maker: 'Rahul Sharma', deadline: '2026-09-25' }],
          action_items: [
            { action_id: 'ACT-001', current_status: 'Pending', assigned_person: 'Arjun Reddy' },
            { action_id: 'ACT-002', current_status: 'In progress', assigned_person: 'Priya Nair' },
          ],
        },
      };

      const html = renderToStaticMarkup(
        React.createElement(OverviewDashboard, {
          onNavigate: () => {},
          onOpenAssistant: () => {},
          latestReport: ecapReport,
          connectionStatus: 'online',
          ragStatus: { status: 'ready', indexed_documents: 95, indexed_chunks: 447, last_updated_at: '2026-12-22 09:22:20+00:00' },
          activeProjectId: 'prj-ecap-2026-00',
          projects: [
            {
              project_id: 'prj-ecap-2026-00',
              project_name: 'Enterprise Cloud Analytics Platform (ECAP)',
              document_count: 5,
              chunk_count: 28,
              last_indexed_at: '2026-12-19 07:33:28+00:00',
              is_outdated: false,
            },
          ],
        })
      );

      assert.ok(!html.includes('analysis-outdated-banner'));
      assert.ok(html.includes('5 Docs · 28 Chunks'));
      assert.ok(html.includes('18/100'));
      assert.ok(html.includes('Weighted Score (20% Scope + 40% Timeline + 40% Blocker)'));
      assert.ok(html.includes('RSK-002'));
      assert.ok(html.includes('Linked: BLK-001'));
      assert.ok(html.includes('BLK-001'));
      assert.ok(html.includes('Linked: RSK-002'));
      assert.ok(html.includes('data-testid="risk-register-table"'));
      assert.ok(html.includes('table-fixed'));
      assert.ok(html.includes('min-w-[1180px]'));

      // Switch to Supply Chain report with long risk titles, 4 x 5 = 20 P×I score, and underscore-heavy filenames
      const supplyChainReport = {
        ...ecapReport,
        project_id: 'prj-sc-2026-04',
        project_title: 'Intelligent Supply Chain Visibility and Logistics Optimization Platform',
        risk_and_forecasting: {
          risks: [
            {
              risk_id: 'RSK-002',
              title: 'NH-44 highway LTE cellular handoff drops cause delayed cold-chain excursions — Cause: Missing offline',
              category: 'Bottleneck',
              severity: 'Critical',
              probability: 4,
              impact: 5,
              risk_score: 20,
              owner: 'Harish Menon',
              description: 'RSK-002 [Bottleneck | P:4 x I:5=20 Critical]: NH-44 highway LTE cellular handoff drops cause delayed cold-chain excursions during long-haul refrigerated segments.',
              merged_sources: ['03_technical_architecture_specification.pdf', '15_risk_register.csv'],
            },
          ],
        },
      };
      const scHtml = renderToStaticMarkup(
        React.createElement(OverviewDashboard, {
          onNavigate: () => {},
          onOpenAssistant: () => {},
          latestReport: supplyChainReport,
          connectionStatus: 'online',
          ragStatus: { status: 'ready', indexed_documents: 95, indexed_chunks: 447 },
          activeProjectId: 'prj-sc-2026-04',
          projects: [
            {
              project_id: 'prj-sc-2026-04',
              project_name: 'Intelligent Supply Chain Visibility and Logistics Optimization Platform',
              document_count: 18,
              chunk_count: 81,
              is_outdated: false,
            },
          ],
        })
      );
      assert.ok(scHtml.includes('4 × 5 = '));
      assert.ok(scHtml.includes('>20</strong>'));
      assert.ok(scHtml.includes('03_technical_architecture_specification.pdf'));
      assert.ok(scHtml.includes('15_risk_register.csv'));
      assert.ok(scHtml.includes('table-fixed'));
      assert.ok(scHtml.includes('[overflow-wrap:anywhere]'));
    } finally {
      if (fs.existsSync(tmpBundle)) {
        fs.unlinkSync(tmpBundle);
      }
    }
  });
});
