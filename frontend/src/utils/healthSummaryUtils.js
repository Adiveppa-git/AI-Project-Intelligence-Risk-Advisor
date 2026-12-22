const ORDERED_RISK_CATEGORIES = [
  'Schedule',
  'Budget',
  'Dependency',
  'Resource',
  'Delivery',
  'Bottleneck',
];

/**
 * Dynamically count risks by category from the live findings array so totals
 * always reconcile strictly with risks.length.
 */
export function buildRiskCategoryBreakdown(risks = []) {
  const list = Array.isArray(risks) ? risks : [];
  const counts = {};
  for (const r of list) {
    const rawCat = typeof r?.category === 'string' ? r.category.trim() : '';
    const cat = rawCat || 'Other';
    counts[cat] = (counts[cat] || 0) + 1;
  }

  const ordered = ORDERED_RISK_CATEGORIES.filter((c) => (counts[c] || 0) > 0);
  const extras = Object.keys(counts).filter(
    (c) => !ORDERED_RISK_CATEGORIES.includes(c) && counts[c] > 0,
  );
  const entries = [...ordered, ...extras].map((category) => ({
    category,
    count: counts[category],
  }));

  return {
    total: list.length,
    counts,
    entries,
  };
}

/**
 * Format the complete risk findings sentence dynamically across all active categories.
 */
export function formatRiskSynthesisSentence(risks = []) {
  const { total, entries } = buildRiskCategoryBreakdown(risks);
  if (total === 0 || entries.length === 0) {
    return 'Detected 0 risk finding(s).';
  }

  const parts = entries.map((e) => `${e.count} ${e.category}`);
  let breakdown = '';
  if (parts.length >= 3) {
    breakdown = `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`;
  } else if (parts.length === 2) {
    breakdown = `${parts[0]} and ${parts[1]}`;
  } else {
    breakdown = parts[0];
  }

  return `Detected ${total} risk finding(s): ${breakdown}.`;
}

/**
 * Reconcile the Executive Synthesis paragraph dynamically against the live
 * risk findings and schedule forecasts without inventing missing data.
 */
export function formatExecutiveSynthesis(
  executiveSummary,
  risks = [],
  delayedForecasts = [],
  milestones = null,
) {
  const rawSummary = typeof executiveSummary === 'string' ? executiveSummary.trim() : '';
  const hasRisksArray = Array.isArray(risks);
  const hasForecastsArray = Array.isArray(delayedForecasts);
  const delayedMilestonesCount = Array.isArray(milestones)
    ? milestones.filter((m) => {
        const s = String(m?.status || '').trim().toLowerCase();
        return s === 'delayed' || s === 'overdue';
      }).length
    : null;

  if (!rawSummary) {
    return hasRisksArray && risks.length > 0 ? formatRiskSynthesisSentence(risks) : '';
  }

  let updated = rawSummary;
  if (hasRisksArray) {
    const riskSentence = formatRiskSynthesisSentence(risks);
    if (/Detected \d+ (?:active risk|risk finding)\(s\)[^.]*\./.test(updated)) {
      updated = updated.replace(/Detected \d+ (?:active risk|risk finding)\(s\)[^.]*\./, riskSentence);
    }
  }

  if (hasForecastsArray && delayedForecasts.length > 0) {
    const forecastNoun = delayedForecasts.length === 1 ? 'schedule forecast' : 'schedule forecasts';
    const replacement =
      delayedMilestonesCount !== null && delayedMilestonesCount > 0
        ? `Delivery forecasting indicates ${delayedMilestonesCount} ${
            delayedMilestonesCount === 1 ? 'milestone' : 'milestones'
          } delayed or overdue across ${delayedForecasts.length} ${forecastNoun}.`
        : `Delivery forecasting warns of potential delays across ${delayedForecasts.length} ${forecastNoun}.`;
    updated = updated.replace(
      /Delivery forecasting warns of potential delays (?:on \d+ milestone\(s\)|across \d+ schedule forecast\(s\))\./,
      replacement,
    );
  }

  return updated;
}

/**
 * Count only genuine project milestone forecast entries (excluding deliverables
 * and delayed activities when mixed in schedule forecasts).
 */
export function countGenuineMilestoneForecasts(forecasts = []) {
  if (!Array.isArray(forecasts)) return 0;
  return forecasts.filter((f) => {
    const label = String(f?.milestone_name || f?.name || '').trim();
    return /^milestone(?:\s+\d+|\b)/i.test(label);
  }).length;
}
