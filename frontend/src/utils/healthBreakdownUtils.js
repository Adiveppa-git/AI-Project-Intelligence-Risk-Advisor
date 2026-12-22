/**
 * Utilities for safely normalizing and styling Milestone 3 multi-dimensional
 * Project Health Breakdown responses from /api/agents/analyze-project.
 *
 * Strictly derives colors from classification labels (Healthy, Needs Attention,
 * At Risk, Critical) and never invents missing backend scores or factors.
 */

export const HEALTH_CLASSIFICATION_STYLES = {
  Healthy: {
    label: 'Healthy',
    badgeVariant: 'Healthy',
    text: 'text-emerald-700',
    accentText: 'text-emerald-600',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    bar: 'bg-emerald-600',
    track: 'bg-emerald-100',
  },
  'Needs Attention': {
    label: 'Needs Attention',
    badgeVariant: 'Needs Attention',
    text: 'text-amber-800',
    accentText: 'text-amber-600',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    bar: 'bg-amber-500',
    track: 'bg-amber-100',
  },
  'At Risk': {
    label: 'At Risk',
    badgeVariant: 'At Risk',
    text: 'text-orange-800',
    accentText: 'text-orange-600',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    bar: 'bg-orange-500',
    track: 'bg-orange-100',
  },
  Critical: {
    label: 'Critical',
    badgeVariant: 'Critical',
    text: 'text-rose-700',
    accentText: 'text-rose-600',
    bg: 'bg-rose-50',
    border: 'border-rose-200',
    bar: 'bg-rose-600',
    track: 'bg-rose-100',
  },
  Unavailable: {
    label: 'Unavailable',
    badgeVariant: 'default',
    text: 'text-slate-700',
    accentText: 'text-slate-600',
    bg: 'bg-slate-50',
    border: 'border-slate-200',
    bar: 'bg-slate-400',
    track: 'bg-slate-200',
  },
};

const DIMENSION_DEFINITIONS = [
  { key: 'scope_clarity', fallbackName: 'Scope Clarity' },
  { key: 'timeline_risk', fallbackName: 'Timeline Risk' },
  { key: 'blocker_impact', fallbackName: 'Blocker Impact' },
];

/**
 * Resolve visual styling strictly from the health classification string.
 * Does NOT derive classification from numeric score thresholds.
 *
 * @param {string|null|undefined} classification
 */
export function getClassificationStyle(classification) {
  if (!classification || typeof classification !== 'string') {
    return HEALTH_CLASSIFICATION_STYLES.Unavailable;
  }
  const normalized = classification.trim().toLowerCase();
  if (normalized === 'healthy') return HEALTH_CLASSIFICATION_STYLES.Healthy;
  if (normalized === 'needs attention') return HEALTH_CLASSIFICATION_STYLES['Needs Attention'];
  if (normalized === 'at risk') return HEALTH_CLASSIFICATION_STYLES['At Risk'];
  if (normalized === 'critical') return HEALTH_CLASSIFICATION_STYLES.Critical;
  return HEALTH_CLASSIFICATION_STYLES.Unavailable;
}

/**
 * Normalize a single HealthDimensionScore object safely without fabricating values.
 *
 * @param {object|null|undefined} rawDim
 * @param {string} fallbackName
 */
export function normalizeDimension(rawDim, fallbackName) {
  if (!rawDim || typeof rawDim !== 'object') {
    return {
      isAvailable: false,
      name: fallbackName,
      score: null,
      scoreDisplay: 'N/A',
      progressPercent: 0,
      weight: null,
      weightPercentDisplay: 'N/A',
      weightedContribution: null,
      contributionDisplay: 'N/A',
      status: 'Unavailable',
      style: HEALTH_CLASSIFICATION_STYLES.Unavailable,
      positiveFactors: [],
      negativeFactors: [],
      explanation: 'Dimension scoring data is unavailable in this response.',
    };
  }

  const hasScore = typeof rawDim.score === 'number' && Number.isFinite(rawDim.score);
  const clampedScore = hasScore ? Math.max(0, Math.min(100, Math.round(rawDim.score))) : null;

  const hasWeight = typeof rawDim.weight === 'number' && Number.isFinite(rawDim.weight);
  const weightPercentDisplay = hasWeight ? `${Math.round(rawDim.weight * 100)}%` : 'N/A';

  const hasContrib =
    typeof rawDim.weighted_contribution === 'number' && Number.isFinite(rawDim.weighted_contribution);
  const contributionDisplay = hasContrib ? `${rawDim.weighted_contribution.toFixed(2)} pts` : 'N/A';

  const status = typeof rawDim.status === 'string' && rawDim.status.trim()
    ? rawDim.status.trim()
    : 'Unavailable';

  const positiveFactors = Array.isArray(rawDim.positive_factors)
    ? rawDim.positive_factors.filter((item) => typeof item === 'string' && item.trim())
    : [];

  const negativeFactors = Array.isArray(rawDim.negative_factors)
    ? rawDim.negative_factors.filter((item) => typeof item === 'string' && item.trim())
    : [];

  const explanation =
    typeof rawDim.explanation === 'string' && rawDim.explanation.trim()
      ? rawDim.explanation.trim()
      : 'No explanation provided for this dimension.';

  const clampMatch = /raw calculated score\s+(-?\d+)\/100\s+was clamped at the 0\/100 zero-floor/i.exec(
    explanation
  );
  const isClampedZeroFloor = Boolean(clampMatch);
  const rawCalculatedScore = clampMatch ? Number(clampMatch[1]) : null;

  return {
    isAvailable: true,
    name: typeof rawDim.name === 'string' && rawDim.name.trim() ? rawDim.name.trim() : fallbackName,
    score: clampedScore,
    scoreDisplay: clampedScore !== null ? String(clampedScore) : 'N/A',
    progressPercent: clampedScore !== null ? clampedScore : 0,
    weight: hasWeight ? rawDim.weight : null,
    weightPercentDisplay,
    weightedContribution: hasContrib ? rawDim.weighted_contribution : null,
    contributionDisplay,
    status,
    style: getClassificationStyle(status),
    positiveFactors,
    negativeFactors,
    explanation,
    isClampedZeroFloor,
    rawCalculatedScore,
  };
}

/**
 * Normalize the complete health_breakdown payload from /api/agents/analyze-project.
 * Returns isAvailable: false when health_breakdown is null or missing.
 *
 * @param {object|null|undefined} healthBreakdown
 * @param {string|null|undefined} fallbackClassification
 * @param {number|null|undefined} fallbackScore
 */
export function normalizeHealthBreakdown(
  healthBreakdown,
  fallbackClassification = null,
  fallbackScore = null
) {
  if (!healthBreakdown || typeof healthBreakdown !== 'object') {
    return {
      isAvailable: false,
      overallScore: typeof fallbackScore === 'number' && Number.isFinite(fallbackScore) ? fallbackScore : null,
      classification: fallbackClassification || 'Unavailable',
      overallStyle: getClassificationStyle(fallbackClassification),
      scoringRationale: null,
      dimensions: [],
      totalContributionDisplay: 'N/A',
    };
  }

  const dimensions = DIMENSION_DEFINITIONS.map(({ key, fallbackName }) =>
    normalizeDimension(healthBreakdown[key], fallbackName)
  );

  const overallScore =
    typeof healthBreakdown.overall_score === 'number' && Number.isFinite(healthBreakdown.overall_score)
      ? healthBreakdown.overall_score
      : typeof fallbackScore === 'number' && Number.isFinite(fallbackScore)
      ? fallbackScore
      : null;

  const classification =
    typeof healthBreakdown.classification === 'string' && healthBreakdown.classification.trim()
      ? healthBreakdown.classification.trim()
      : fallbackClassification || 'Unavailable';

  const scoringRationale =
    typeof healthBreakdown.scoring_rationale === 'string' && healthBreakdown.scoring_rationale.trim()
      ? healthBreakdown.scoring_rationale.trim()
      : 'Weighted scoring rationale unavailable.';

  const availableContribs = dimensions
    .map((d) => d.weightedContribution)
    .filter((v) => typeof v === 'number' && Number.isFinite(v));
  const totalContribution =
    availableContribs.length === dimensions.length
      ? availableContribs.reduce((sum, v) => sum + v, 0)
      : null;

  return {
    isAvailable: true,
    overallScore,
    classification,
    overallStyle: getClassificationStyle(classification),
    scoringRationale,
    dimensions,
    totalContributionDisplay:
      totalContribution !== null ? `${totalContribution.toFixed(2)} pts` : 'N/A',
  };
}
