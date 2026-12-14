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
      scope_clarity: { name: 'Scope Clarity', score: 80, weight: 0.2 },
      timeline_risk: { name: 'Timeline Risk', score: 60, weight: 0.4 },
      blocker_impact: { name: 'Blocker Impact', score: 50, weight: 0.4 },
    });

    assert.equal(data.hasScores, true);
    assert.deepEqual(
      data.dimensions.map(({ score, weightDisplay }) => [score, weightDisplay]),
      [[80, '20%'], [60, '40%'], [50, '40%']]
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

  it('counts milestone progress without inferring missing or at-risk statuses', () => {
    const data = getMilestoneProgressChartData([
      { status: 'completed' },
      { status: 'pending' },
      { status: 'delayed' },
      { status: 'in_progress' },
      { status: 'at risk' },
      {},
    ]);

    assert.deepEqual(data.counts, {
      Completed: 1,
      Pending: 1,
      Delayed: 1,
      'In Progress': 1,
    });
    assert.equal(data.unclassified, 2);
    assert.equal(getMilestoneProgressChartData(null), null);
    assert.equal(getMilestoneProgressChartData([]).total, 0);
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
});
