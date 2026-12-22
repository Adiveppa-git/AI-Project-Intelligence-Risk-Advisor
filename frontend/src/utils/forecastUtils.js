const MONTHS = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12,
};

function pad2(n) {
  return String(n).padStart(2, '0');
}

function buildValidIso(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year
    || d.getUTCMonth() + 1 !== month
    || d.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Return local calendar date as YYYY-MM-DD for accurate date comparison.
 */
export function getLocalTodayIso(now = new Date()) {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/**
 * Convert standard date labels ("2026-10-15", "October 15, 2026", "November 2026")
 * into an ISO YYYY-MM-DD upper bound without inventing missing dates.
 */
export function parseDateUpperBoundIso(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const s = dateStr.trim();
  const low = s.toLowerCase();
  if (!s || ['not specified', 'date not specified', 'unknown', 'tbd'].includes(low)) {
    return null;
  }

  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    return buildValidIso(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  const cleaned = s.replace(/(\d+)(?:st|nd|rd|th)\b/gi, '$1').replace(/\./g, '').trim();

  // Month DD, YYYY or Month DD YYYY
  const mdyText = cleaned.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (mdyText) {
    const m = MONTHS[mdyText[1].toLowerCase()];
    if (m) return buildValidIso(Number(mdyText[3]), m, Number(mdyText[2]));
  }

  // Month YYYY -> last calendar day of that month
  const myText = cleaned.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (myText) {
    const m = MONTHS[myText[1].toLowerCase()];
    const year = Number(myText[2]);
    if (m && year) {
      const lastDay = new Date(Date.UTC(year, m, 0)).getUTCDate();
      return buildValidIso(year, m, lastDay);
    }
  }

  // MM/DD/YYYY or DD/MM/YYYY
  const slashMatch = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    if (first > 12) return buildValidIso(year, second, first);
    return buildValidIso(year, first, second);
  }

  return null;
}

export function formatForecastExplanation(rawExplanation) {
  if (!rawExplanation || typeof rawExplanation !== 'string') return '';
  let text = rawExplanation.trim();

  // Unwrap legacy wrapper: "Schedule delay documented: '- Schedule delay: ...'"
  const nestedMatch = text.match(/^Schedule delay documented:\s*['"]?(.+?)['"]?$/i);
  if (nestedMatch) {
    text = nestedMatch[1].trim();
  }

  text = text.replace(/^(?:[-*•–—]\s*)+/, '').trim();
  if (/^schedule\s+delay\s*:/i.test(text)) {
    text = `Schedule delay:${text.slice(text.indexOf(':') + 1)}`;
  }
  return text;
}

/**
 * Evaluate a Backend DelayedMilestoneForecast for safe display on RiskAgentPage.
 * Never invents completion statuses or new forecast dates; marks past-due target +
 * past-due forecast pairs clearly as historical information.
 */
export function evaluateDeliveryForecast(forecast, referenceDateIso = getLocalTodayIso()) {
  const f = forecast || {};
  const rawTarget = typeof f.actual_deadline === 'string' ? f.actual_deadline.trim() : '';
  const hasTarget = Boolean(rawTarget && rawTarget !== 'Not specified' && rawTarget !== 'Date not specified');
  const targetLabel = hasTarget ? rawTarget : 'Date not specified';

  const rawForecast = typeof f.forecasted_date === 'string' ? f.forecasted_date.trim() : '';
  const hasSeparateForecast = Boolean(
    rawForecast
    && rawForecast !== 'Not specified'
    && rawForecast !== 'Date not specified'
    && rawForecast.toLowerCase() !== rawTarget.toLowerCase(),
  );

  const explanation = formatForecastExplanation(f.predicted_delay_reason || f.notes || f.rationale || '');
  const isConfirmedCompleted = /\b(?:resolved|completed|recovered)\b/i.test(explanation);

  const targetIso = hasTarget ? parseDateUpperBoundIso(rawTarget) : null;
  const forecastIso = hasSeparateForecast ? parseDateUpperBoundIso(rawForecast) : null;

  const isTargetPast = Boolean(targetIso && targetIso < referenceDateIso);
  const isForecastPast = Boolean(forecastIso && forecastIso < referenceDateIso);
  const isBothPast = !isConfirmedCompleted && isTargetPast && isForecastPast;

  return {
    hasTarget,
    targetLabel,
    hasSeparateForecast,
    historicalForecast: isBothPast ? rawForecast : null,
    upcomingForecast: hasSeparateForecast && !isBothPast ? rawForecast : null,
    isBothPast,
    showAsUpcomingForecast: hasSeparateForecast && !isBothPast,
    statusLabel: isBothPast ? 'Overdue – revised delivery date not available' : null,
    explanation,
  };
}
