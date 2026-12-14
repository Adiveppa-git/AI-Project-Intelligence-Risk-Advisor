import { normalizeHealthBreakdown } from './healthBreakdownUtils.js';

export const RISK_SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];
export const MATRIX_BIN_COUNT = 5;

const PLACEHOLDER_VALUES = new Set(['', 'unknown', 'not specified', 'n/a', 'null', 'undefined']);

function getKnownString(value) {
  if (typeof value !== 'string') return null;
  const clean = value.trim();
  return PLACEHOLDER_VALUES.has(clean.toLowerCase()) ? null : clean;
}

function createStatusCounts(items, labels, getStatus) {
  if (!Array.isArray(items)) return null;

  const counts = Object.fromEntries(labels.map((label) => [label, 0]));
  let unclassified = 0;

  for (const item of items) {
    const category = getStatus(item);
    if (category && Object.hasOwn(counts, category)) {
      counts[category] += 1;
    } else {
      unclassified += 1;
    }
  }

  return { counts, total: items.length, unclassified };
}

function classifyStatus(status) {
  const normalized = getKnownString(status)?.toLowerCase().replace(/[\s-]+/g, '_');
  if (!normalized) return null;
  if (
    ['completed', 'complete', 'done', 'delivered'].includes(normalized) ||
    normalized.startsWith('completed_')
  ) {
    return 'Completed';
  }
  if (['delayed', 'delay', 'overdue'].includes(normalized) || normalized.startsWith('overdue_')) {
    return 'Delayed';
  }
  if (['in_progress', 'active'].includes(normalized) || normalized.startsWith('in_progress_')) {
    return 'In Progress';
  }
  if (normalized === 'pending') return 'Pending';
  if (normalized === 'unresolved') return 'Unresolved';
  return null;
}

export function getRiskSeverityChartData(risks) {
  if (!Array.isArray(risks)) return null;
  const counts = Object.fromEntries(RISK_SEVERITIES.map((severity) => [severity, 0]));
  let unclassified = 0;

  for (const risk of risks) {
    const severity = getKnownString(risk?.severity);
    const canonical = RISK_SEVERITIES.find(
      (candidate) => candidate.toLowerCase() === severity?.toLowerCase()
    );
    if (canonical) counts[canonical] += 1;
    else unclassified += 1;
  }

  return { counts, total: risks.length, unclassified };
}

export function getHealthChartData(healthBreakdown) {
  if (!healthBreakdown || typeof healthBreakdown !== 'object') return null;

  const normalized = normalizeHealthBreakdown(healthBreakdown);
  const dimensions = normalized.dimensions.map((dimension) => ({
    name: dimension.name,
    score: dimension.score,
    progressPercent: dimension.progressPercent,
    weight: dimension.weight,
    scoreDisplay: dimension.scoreDisplay,
    weightDisplay: dimension.weightPercentDisplay,
    status: dimension.status,
  }));

  return {
    dimensions,
    hasScores: dimensions.some((dimension) => dimension.score !== null),
    unavailableCount: dimensions.filter((dimension) => dimension.score === null).length,
  };
}

function getNumericRange(values) {
  return {
    min: Math.min(...values),
    max: Math.max(...values),
  };
}

function getBinIndex(value, range) {
  if (range.min === range.max) return Math.floor(MATRIX_BIN_COUNT / 2);
  return Math.min(
    MATRIX_BIN_COUNT - 1,
    Math.floor(((value - range.min) / (range.max - range.min)) * MATRIX_BIN_COUNT)
  );
}

function getBinRange(index, range) {
  if (range.min === range.max) return range;
  const step = (range.max - range.min) / MATRIX_BIN_COUNT;
  return {
    min: range.min + step * index,
    max: index === MATRIX_BIN_COUNT - 1 ? range.max : range.min + step * (index + 1),
  };
}

export function getRiskAssessmentMatrixData(risks) {
  if (!Array.isArray(risks)) return null;

  const points = risks.flatMap((risk, riskIndex) => {
    if (
      typeof risk?.probability !== 'number' ||
      !Number.isFinite(risk.probability) ||
      typeof risk?.impact !== 'number' ||
      !Number.isFinite(risk.impact)
    ) {
      return [];
    }
    return [{ riskIndex, probability: risk.probability, impact: risk.impact }];
  });

  if (points.length === 0) return null;

  const probabilityRange = getNumericRange(points.map((point) => point.probability));
  const impactRange = getNumericRange(points.map((point) => point.impact));
  const cells = Array.from({ length: MATRIX_BIN_COUNT * MATRIX_BIN_COUNT }, (_, index) => ({
    probabilityIndex: index % MATRIX_BIN_COUNT,
    impactIndex: Math.floor(index / MATRIX_BIN_COUNT),
    count: 0,
  }));

  for (const point of points) {
    const probabilityIndex = getBinIndex(point.probability, probabilityRange);
    const impactIndex = getBinIndex(point.impact, impactRange);
    cells[impactIndex * MATRIX_BIN_COUNT + probabilityIndex].count += 1;
  }

  return {
    cells,
    points,
    probabilityRange,
    impactRange,
    probabilityBins: Array.from({ length: MATRIX_BIN_COUNT }, (_, index) =>
      getBinRange(index, probabilityRange)
    ),
    impactBins: Array.from({ length: MATRIX_BIN_COUNT }, (_, index) =>
      getBinRange(index, impactRange)
    ),
    unclassified: risks.length - points.length,
    maxCellCount: Math.max(...cells.map((cell) => cell.count)),
  };
}

export function getMilestoneProgressChartData(milestones) {
  return createStatusCounts(
    milestones,
    ['Completed', 'Pending', 'Delayed', 'In Progress'],
    (milestone) => classifyStatus(milestone?.status)
  );
}

export function getActionItemStatusChartData(actionItems) {
  return createStatusCounts(
    actionItems,
    ['Completed', 'Pending', 'In Progress', 'Unresolved'],
    (item) => classifyStatus(item?.current_status ?? item?.status)
  );
}

function getBlockerSeverity(blocker) {
  const severity = getKnownString(blocker?.severity);
  return RISK_SEVERITIES.find(
    (candidate) => candidate.toLowerCase() === severity?.toLowerCase()
  ) || null;
}

function getOwnershipStatus(blocker) {
  const owner =
    getKnownString(blocker?.owner) ||
    getKnownString(blocker?.assigned_owner) ||
    getKnownString(blocker?.assigned_person);
  if (!owner) return 'Not provided';
  return owner.toLowerCase() === 'unassigned' ? 'Unassigned' : 'Assigned';
}

export function getBlockerOverviewChartData(blockers) {
  if (!Array.isArray(blockers)) return null;

  const rows = RISK_SEVERITIES.map((severity) => ({
    severity,
    Assigned: 0,
    Unassigned: 0,
    'Not provided': 0,
  }));
  let unclassifiedSeverity = 0;

  for (const blocker of blockers) {
    const severity = getBlockerSeverity(blocker);
    if (!severity) {
      unclassifiedSeverity += 1;
      continue;
    }
    const row = rows.find((item) => item.severity === severity);
    row[getOwnershipStatus(blocker)] += 1;
  }

  return {
    rows,
    total: blockers.length,
    unclassifiedSeverity,
    ownershipUnknown: rows.reduce((sum, row) => sum + row['Not provided'], 0),
  };
}
