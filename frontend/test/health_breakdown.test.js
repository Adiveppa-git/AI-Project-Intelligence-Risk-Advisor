import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  getClassificationStyle,
  normalizeDimension,
  normalizeHealthBreakdown,
} from '../src/utils/healthBreakdownUtils.js';
import {
  buildRiskCategoryBreakdown,
  countGenuineMilestoneForecasts,
  formatExecutiveSynthesis,
} from '../src/utils/healthSummaryUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Milestone 3 Phase 1.2: Health Breakdown Frontend Integration Tests', () => {
  const sampleApiResponse = {
    project_title: 'Enterprise Cloud Analytics Platform (ECAP)',
    project_health: 'Critical',
    overall_health_score: 15,
    overall_health_status: 'Critical',
    health_breakdown: {
      scope_clarity: {
        name: 'Scope Clarity',
        score: 77,
        weight: 0.2,
        weighted_contribution: 15.4,
        status: 'Needs Attention',
        positive_factors: [
          'Project title identified (Enterprise Cloud Analytics Platform (ECAP)).',
          '4 expected deliverables extracted.',
        ],
        negative_factors: ['No project objectives or goals identified.'],
        explanation: 'Scope Clarity scored 77/100 (Needs Attention).',
      },
      timeline_risk: {
        name: 'Timeline Risk',
        score: 0,
        weight: 0.4,
        weighted_contribution: 0.0,
        status: 'Critical',
        positive_factors: [],
        negative_factors: [
          '3 schedule risk(s) detected (0 Critical, 3 High; -42 pts).',
          'Operational delivery risks (1 Budget, 2 Resource, 4 Bottleneck; -36 pts).',
        ],
        explanation: 'Timeline Risk scored 0/100 (Critical).',
      },
      blocker_impact: {
        name: 'Blocker Impact',
        score: 0,
        weight: 0.4,
        weighted_contribution: 0.0,
        status: 'Critical',
        positive_factors: [],
        negative_factors: ['3 active blocker(s) detected (-64 pts).'],
        explanation: 'Blocker Impact scored 0/100 (Critical).',
      },
      overall_score: 15,
      classification: 'Critical',
      scoring_rationale:
        'Overall Health Score = 15/100 (Critical), derived from weighted dimensions: Scope Clarity 77/100 × 20% (15.40) + Timeline Risk 0/100 × 40% (0.00) + Blocker Impact 0/100 × 40% (0.00) = 15.40 (rounded & clamped to [10, 99]).',
    },
  };

  it('maps all three dimension cards with exact scores, weights, and weighted contributions', () => {
    const normalized = normalizeHealthBreakdown(
      sampleApiResponse.health_breakdown,
      sampleApiResponse.project_health,
      sampleApiResponse.overall_health_score
    );

    assert.equal(normalized.isAvailable, true);
    assert.equal(normalized.overallScore, 15);
    assert.equal(normalized.classification, 'Critical');
    assert.equal(normalized.totalContributionDisplay, '15.40 pts');
    assert.equal(normalized.dimensions.length, 3);

    const [scope, timeline, blocker] = normalized.dimensions;

    assert.equal(scope.name, 'Scope Clarity');
    assert.equal(scope.score, 77);
    assert.equal(scope.scoreDisplay, '77');
    assert.equal(scope.weightPercentDisplay, '20%');
    assert.equal(scope.contributionDisplay, '15.40 pts');
    assert.equal(scope.status, 'Needs Attention');

    assert.equal(timeline.name, 'Timeline Risk');
    assert.equal(timeline.score, 0);
    assert.equal(timeline.scoreDisplay, '0');
    assert.equal(timeline.weightPercentDisplay, '40%');
    assert.equal(timeline.contributionDisplay, '0.00 pts');
    assert.equal(timeline.status, 'Critical');

    assert.equal(blocker.name, 'Blocker Impact');
    assert.equal(blocker.score, 0);
    assert.equal(blocker.scoreDisplay, '0');
    assert.equal(blocker.weightPercentDisplay, '40%');
    assert.equal(blocker.contributionDisplay, '0.00 pts');
    assert.equal(blocker.status, 'Critical');
  });

  it('preserves positive and negative factors and cleanly represents empty lists', () => {
    const normalized = normalizeHealthBreakdown(sampleApiResponse.health_breakdown);
    const [scope, timeline] = normalized.dimensions;

    assert.equal(scope.positiveFactors.length, 2);
    assert.equal(scope.negativeFactors.length, 1);
    assert.ok(scope.positiveFactors[0].includes('ECAP'));
    assert.ok(scope.negativeFactors[0].includes('objectives'));

    assert.deepEqual(timeline.positiveFactors, []);
    assert.equal(timeline.negativeFactors.length, 2);
  });

  it('derives visual color styling strictly from classification rather than score thresholds', () => {
    // High numeric score (93/100) escalated to At Risk due to Critical Budget risk
    const escalated = normalizeHealthBreakdown(
      {
        scope_clarity: {
          name: 'Scope Clarity',
          score: 100,
          weight: 0.2,
          weighted_contribution: 20.0,
          status: 'Healthy',
        },
        timeline_risk: {
          name: 'Timeline Risk',
          score: 82,
          weight: 0.4,
          weighted_contribution: 32.8,
          status: 'Healthy',
        },
        blocker_impact: {
          name: 'Blocker Impact',
          score: 100,
          weight: 0.4,
          weighted_contribution: 40.0,
          status: 'Healthy',
        },
        overall_score: 93,
        classification: 'At Risk',
        scoring_rationale: 'Escalated to At Risk due to active Critical Budget risk.',
      },
      'At Risk',
      93
    );

    assert.equal(escalated.overallScore, 93);
    assert.equal(escalated.classification, 'At Risk');
    assert.equal(escalated.overallStyle.badgeVariant, 'At Risk');
    assert.ok(escalated.overallStyle.text.includes('orange'));
    assert.ok(!escalated.overallStyle.text.includes('emerald'));

    assert.equal(getClassificationStyle('Healthy').badgeVariant, 'Healthy');
    assert.equal(getClassificationStyle('Needs Attention').badgeVariant, 'Needs Attention');
    assert.equal(getClassificationStyle('At Risk').badgeVariant, 'At Risk');
    assert.equal(getClassificationStyle('Critical').badgeVariant, 'Critical');
    assert.equal(getClassificationStyle(null).label, 'Unavailable');
  });

  it('handles null or undefined health_breakdown gracefully without inventing dimension scores', () => {
    const nullBreakdown = normalizeHealthBreakdown(null, 'Needs Attention', 74);
    assert.equal(nullBreakdown.isAvailable, false);
    assert.equal(nullBreakdown.overallScore, 74);
    assert.equal(nullBreakdown.classification, 'Needs Attention');
    assert.deepEqual(nullBreakdown.dimensions, []);
    assert.equal(nullBreakdown.scoringRationale, null);
    assert.equal(nullBreakdown.totalContributionDisplay, 'N/A');

    const undefinedBreakdown = normalizeHealthBreakdown(undefined);
    assert.equal(undefinedBreakdown.isAvailable, false);
    assert.equal(undefinedBreakdown.overallScore, null);
    assert.equal(undefinedBreakdown.classification, 'Unavailable');
  });

  it('handles missing optional properties inside a dimension without crashing or fabricating values', () => {
    const partialDim = normalizeDimension(
      {
        name: 'Scope Clarity',
        score: 64,
        // weight, weighted_contribution, status, positive_factors, negative_factors, explanation omitted
      },
      'Scope Clarity'
    );

    assert.equal(partialDim.isAvailable, true);
    assert.equal(partialDim.score, 64);
    assert.equal(partialDim.weightPercentDisplay, 'N/A');
    assert.equal(partialDim.contributionDisplay, 'N/A');
    assert.equal(partialDim.status, 'Unavailable');
    assert.deepEqual(partialDim.positiveFactors, []);
    assert.deepEqual(partialDim.negativeFactors, []);
    assert.equal(partialDim.explanation, 'No explanation provided for this dimension.');

    const missingDim = normalizeDimension(null, 'Timeline Risk');
    assert.equal(missingDim.isAvailable, false);
    assert.equal(missingDim.name, 'Timeline Risk');
    assert.equal(missingDim.score, null);
    assert.equal(missingDim.scoreDisplay, 'N/A');
    assert.equal(missingDim.status, 'Unavailable');
  });

  it('verifies MultiAgentPage and HealthBreakdownSection integrate all required UI states and preserve M2 functionality', () => {
    const multiAgentSrc = fs.readFileSync(
      path.join(__dirname, '../src/pages/MultiAgentPage.jsx'),
      'utf-8'
    );
    const sectionSrc = fs.readFileSync(
      path.join(__dirname, '../src/components/HealthBreakdownSection.jsx'),
      'utf-8'
    );

    // HealthBreakdownSection integration & fallback UI
    assert.ok(multiAgentSrc.includes('<HealthBreakdownSection'));
    assert.ok(multiAgentSrc.includes('result.health_breakdown'));
    assert.ok(multiAgentSrc.includes('getClassificationStyle(healthStatus)'));
    assert.ok(multiAgentSrc.includes('<Badge variant={healthStatus}'));

    // Existing MultiAgentPage M2 tabs and functionality preserved
    assert.ok(multiAgentSrc.includes("setActiveTab('summary')"));
    assert.ok(multiAgentSrc.includes("setActiveTab('scope')"));
    assert.ok(multiAgentSrc.includes("setActiveTab('risks')"));
    assert.ok(multiAgentSrc.includes("setActiveTab('blockers')"));
    assert.ok(multiAgentSrc.includes('handleCopyReport'));
    assert.ok(multiAgentSrc.includes('View Raw API Response'));

    // Empty-factor states and unavailable fallback rendered cleanly in HealthBreakdownSection
    assert.ok(sectionSrc.includes('Multi-Dimensional Health Breakdown Unavailable'));
    assert.ok(sectionSrc.includes('No positive strengths recorded for this dimension.'));
    assert.ok(sectionSrc.includes('No negative risk or gap factors identified.'));
    assert.ok(sectionSrc.includes('Weighted Contribution Summary'));

    // Phase 1.3 stabilization checks: deliverable unknown -> 'Not specified' and stale result clearing
    const scopePageSrc = fs.readFileSync(
      path.join(__dirname, '../src/pages/ScopeAgentPage.jsx'),
      'utf-8'
    );
    assert.ok(multiAgentSrc.includes('function formatDeliverableStatus(status)'));
    assert.ok(multiAgentSrc.includes("return { label: 'Not specified', variant: 'default' };"));
    assert.ok(multiAgentSrc.includes('setResult(null);'));
    assert.ok(!multiAgentSrc.includes("d.status || 'Pending'"));
    assert.ok(scopePageSrc.includes('evaluateDeadlineStatus(del)'));
    assert.ok(!scopePageSrc.includes("del.status || 'Active'"));

    // Raw zero-floor clamping detection, milestone distinction, demo labels, and responsive states
    const clampedDim = normalizeDimension(
      {
        name: 'Timeline Risk',
        score: 0,
        weight: 0.4,
        weighted_contribution: 0.0,
        status: 'Critical',
        explanation:
          'Timeline Risk scored 0/100 (Critical); raw calculated score -10/100 was clamped at the 0/100 zero-floor.',
      },
      'Timeline Risk'
    );
    assert.equal(clampedDim.isClampedZeroFloor, true);
    assert.equal(clampedDim.rawCalculatedScore, -10);

    const overviewSrc = fs.readFileSync(
      path.join(__dirname, '../src/pages/OverviewDashboard.jsx'),
      'utf-8'
    );
    const sidebarSrc = fs.readFileSync(
      path.join(__dirname, '../src/components/Sidebar.jsx'),
      'utf-8'
    );
    assert.ok(!overviewSrc.includes('ALL MILESTONES COMPLETE'));
    assert.ok(!sidebarSrc.includes('All 3 Milestones Complete'));
    assert.ok(!overviewSrc.includes('Platform Build Progress'));
    assert.ok(!overviewSrc.includes('PLATFORM FEATURES READY'));
    assert.ok(!sidebarSrc.includes('Platform Modules'));

    assert.ok(sectionSrc.includes('Scope Clarity (20%)'));
    assert.ok(sectionSrc.includes('Timeline Risk (40%)'));
    assert.ok(sectionSrc.includes('Blocker Impact (40%)'));
    assert.ok(sectionSrc.includes('0/100 zero-floor'));
    assert.ok(sectionSrc.includes('Raw calculated score'));

    assert.ok(multiAgentSrc.includes('Execution Status (Source)'));
    assert.ok(multiAgentSrc.includes('Project Delivery Milestones'));
    assert.ok(multiAgentSrc.includes('Schedule Forecasts &amp; Overdue Delivery Warnings'));
    assert.ok(multiAgentSrc.includes('{delayedForecasts.length} Schedule Forecasts'));
    assert.ok(!multiAgentSrc.includes('Milestone Forecasts'));
    assert.ok(!multiAgentSrc.includes('Overdue Milestone Warnings'));
    assert.ok(multiAgentSrc.includes('formatExecutiveSynthesis('));
    assert.ok(multiAgentSrc.includes('SAMPLE / DEMO CORPUS'));
    assert.ok(multiAgentSrc.includes('multi-agent-loading-state'));
    assert.ok(multiAgentSrc.includes('multi-agent-empty-state'));
    assert.ok(sectionSrc.includes('Timeline caps: Schedule -55'));
    assert.ok(sectionSrc.includes('Blocker caps: Active Blockers -65'));
    assert.ok(sectionSrc.includes('Unweighted Dimension Score'));
    assert.ok(sectionSrc.includes('Weighted Contribution:'));
  });

  it('reconciles Executive Synthesis across all six risk categories without hardcoding and counts only genuine milestone forecasts', () => {
    const sampleRisks = [
      ...Array.from({ length: 3 }, (_, i) => ({ risk_id: `RSK-${i + 1}`, category: 'Schedule' })),
      { risk_id: 'RSK-4', category: 'Budget' },
      ...Array.from({ length: 2 }, (_, i) => ({ risk_id: `RSK-${i + 5}`, category: 'Dependency' })),
      ...Array.from({ length: 2 }, (_, i) => ({ risk_id: `RSK-${i + 7}`, category: 'Resource' })),
      ...Array.from({ length: 2 }, (_, i) => ({ risk_id: `RSK-${i + 9}`, category: 'Delivery' })),
      ...Array.from({ length: 4 }, (_, i) => ({ risk_id: `RSK-${i + 11}`, category: 'Bottleneck' })),
    ];
    const sampleForecasts = [
      { milestone_name: 'RBAC Security Gateway', actual_deadline: '2026-09-30' },
      { milestone_name: 'Milestone 2 (Security Sign-off & Warehouse Integration)', actual_deadline: '2026-10-15' },
      { milestone_name: 'Database migration', actual_deadline: 'Date not specified' },
      { milestone_name: 'Milestone 3: Production Rollout & User Acceptance', actual_deadline: '2026-12-10' },
    ];

    const breakdown = buildRiskCategoryBreakdown(sampleRisks);
    const categorySum = breakdown.entries.reduce((sum, entry) => sum + entry.count, 0);
    assert.equal(breakdown.total, 14);
    assert.equal(categorySum, sampleRisks.length);
    assert.deepEqual(breakdown.counts, {
      Schedule: 3,
      Budget: 1,
      Dependency: 2,
      Resource: 2,
      Delivery: 2,
      Bottleneck: 4,
    });

    const rawLegacySummary =
      "Consolidated Project Intelligence Report for 'Enterprise Cloud Analytics Platform (ECAP)'. Overall Project Health: Critical. Identified 3 milestone(s) and 8 deliverable(s). Detected 14 active risk(s) (3 schedule, 1 budget). Found 3 blocker(s), 17 action item(s) (4 unassigned), and 2 pending decision(s). Delivery forecasting warns of potential delays on 4 milestone(s).";

    const reconciled = formatExecutiveSynthesis(rawLegacySummary, sampleRisks, sampleForecasts);
    assert.ok(
      reconciled.includes(
        'Detected 14 risk finding(s): 3 Schedule, 1 Budget, 2 Dependency, 2 Resource, 2 Delivery, and 4 Bottleneck.'
      )
    );
    assert.ok(reconciled.includes('across 4 schedule forecasts.'));
    assert.ok(!reconciled.includes('(3 schedule, 1 budget)'));
    assert.ok(!reconciled.includes('on 4 milestone(s).'));

    const sampleMilestones = [
      { milestone_id: 'MLS-001', status: 'completed' },
      { milestone_id: 'MLS-002', status: 'delayed' },
      { milestone_id: 'MLS-003', status: 'overdue' },
    ];
    const reconciledWithMilestones = formatExecutiveSynthesis(
      rawLegacySummary,
      sampleRisks,
      sampleForecasts,
      sampleMilestones,
    );
    assert.ok(
      reconciledWithMilestones.includes('2 milestones delayed or overdue across 4 schedule forecasts.')
    );

    // Genuine milestone filter counts only actual milestone entries (2 of 4 here)
    assert.equal(countGenuineMilestoneForecasts(sampleForecasts), 2);
  });

  it('renders zero-floor penalty saturation explanation and forecast source traceability in real React SSR HTML', async () => {
    const frontendDir = path.resolve(__dirname, '..');
    const require = createRequire(path.join(frontendDir, 'package.json'));
    const React = require('react');
    const { renderToStaticMarkup } = require('react-dom/server');
    const { rolldown } = require('rolldown');

    const tmpBundle = path.join(os.tmpdir(), `multi_agent_health_ssr_${process.pid}_${Date.now()}.cjs`);
    const bundle = await rolldown({
      input: path.join(frontendDir, 'src/pages/MultiAgentPage.jsx'),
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
      let MultiAgentPage;
      try {
        MultiAgentPage = require(tmpBundle);
      } finally {
        process.env.NODE_PATH = prevNodePath || '';
        moduleNode.Module._initPaths();
      }

      const preloadedData = {
        project_title: 'Enterprise Cloud Analytics Platform (ECAP)',
        project_health: 'Critical',
        overall_health_score: 18,
        overall_health_status: 'Critical',
        executive_summary:
          "Consolidated Project Intelligence Report for 'Enterprise Cloud Analytics Platform (ECAP)'. Overall Project Health: Critical.",
        health_breakdown: {
          scope_clarity: {
            name: 'Scope Clarity',
            score: 90,
            weight: 0.2,
            weighted_contribution: 18.0,
            status: 'Healthy',
            positive_factors: ['Identified 8 distinct project objective(s).'],
            negative_factors: ['3 pending deliverable(s) require scope/delivery completion (-9 pts).'],
            explanation: 'Scope Clarity scored 90/100 (Healthy).',
          },
          timeline_risk: {
            name: 'Timeline Risk',
            score: 0,
            weight: 0.4,
            weighted_contribution: 0.0,
            status: 'Critical',
            positive_factors: [],
            negative_factors: ['3 schedule risk(s) detected (0 Critical, 3 High; -42 pts).'],
            explanation:
              'Timeline Risk scored 0/100 (Critical); raw calculated score -38/100 was clamped at the 0/100 zero-floor.',
          },
          blocker_impact: {
            name: 'Blocker Impact',
            score: 0,
            weight: 0.4,
            weighted_contribution: 0.0,
            status: 'Critical',
            positive_factors: [],
            negative_factors: ['3 active blocker(s) detected (-65 pts; cap -65 max).'],
            explanation:
              'Blocker Impact scored 0/100 (Critical); raw calculated score -5/100 was clamped at the 0/100 zero-floor.',
          },
          overall_score: 18,
          classification: 'Critical',
          scoring_rationale:
            'Overall Health Score = 18/100 (Critical), derived from weighted dimensions: Scope Clarity 90/100 × 20% (18.00) + Timeline Risk 0/100 × 40% (0.00) + Blocker Impact 0/100 × 40% (0.00) = 18.00.',
        },
        risk_analysis: {
          overall_risk_level: 'Critical',
          risks: [
            {
              risk_id: 'RSK-007',
              title: 'Database migration staging run delayed',
              category: 'Bottleneck',
              severity: 'High',
              supporting_evidence: [{ filename: 'meeting_notes.txt' }, { filename: 'task_list.csv' }],
            },
          ],
          delayed_milestones_forecast: [
            {
              milestone_name: 'Database migration',
              actual_deadline: 'Date not specified',
              forecasted_date: 'Date not specified',
              delay_severity: 'Medium',
              predicted_delay_reason:
                "Schedule risk/delay indicator detected: 'Activity: Database migration staging run is delayed by 10 days (Risk ID: RSK-007).' Target date not stated in source.",
              supporting_evidence: [{ filename: 'meeting_notes.txt', snippet: 'Activity: Database migration...' }],
            },
          ],
        },
        blocker_analysis: {
          action_items: [
            {
              action_id: 'ACT-009',
              description: 'Execute Staging Database Migration',
              deadline: '2026-09-30',
              source_document: 'task_list.csv',
            },
          ],
        },
      };

      const healthHtml = renderToStaticMarkup(
        React.createElement(MultiAgentPage, {
          focusView: 'health',
          preloadedData,
        })
      );
      assert.ok(healthHtml.includes('3 pending deliverable(s) require scope/delivery completion (-9 pts).'));
      assert.ok(healthHtml.includes('0/100 indicates penalty saturation at the floor'));

      const risksHtml = renderToStaticMarkup(
        React.createElement(MultiAgentPage, {
          focusView: 'health',
          preloadedData,
          initialTab: 'risks',
        })
      );
      assert.ok(risksHtml.includes('Date not specified in activity record'));
      assert.ok(risksHtml.includes('meeting_notes.txt'));
      assert.ok(risksHtml.includes('Related task deadline (task_list.csv):'));
      assert.ok(risksHtml.includes('ACT-009 — Execute Staging Database Migration'));
      assert.ok(risksHtml.includes('2026-09-30'));
      assert.ok(healthHtml.includes('mt-2.5 flex justify-end'));
      assert.ok(!healthHtml.includes('pb-12 sm:pb-16'));
    } finally {
      fs.rmSync(tmpBundle, { force: true });
    }
  });
});
