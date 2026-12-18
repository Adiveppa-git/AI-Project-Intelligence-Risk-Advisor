import { getLocalTodayIso, parseDateUpperBoundIso } from './forecastUtils.js';

const COMPLETION_POSITIVE_RE = /\b(?:completed|complete|done)\b/i;
const COMPLETION_NEGATIVE_RE = /\b(?:not\s+complet\w*|incomplete|unconfirmed|pending\s+completion)\b/i;

const EXPLICIT_STATUS_LABELS = {
  in_progress: 'In Progress',
  'in progress': 'In Progress',
  pending: 'Pending',
  completed: 'Completed',
  complete: 'Completed',
  done: 'Completed',
  delayed: 'Delayed',
  blocked: 'Blocked',
  at_risk: 'At Risk',
  'at risk': 'At Risk',
};

const DEADLINE_INDICATOR_STYLES = {
  overdue: 'bg-rose-50 text-rose-700 border-rose-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  due_today: 'bg-amber-50 text-amber-800 border-amber-200',
  upcoming: 'bg-slate-100 text-slate-700 border-slate-200',
  not_specified: 'bg-slate-50 text-slate-500 border-slate-200',
};

/**
 * Resolve raw source status while keeping unconfirmed/missing values distinct
 * from confirmed completion or explicit progress states.
 */
function normalizeSourceStatus(rawStatus) {
  const trimmed = typeof rawStatus === 'string' ? rawStatus.trim() : '';
  const low = trimmed.toLowerCase();

  if (!trimmed || ['unknown', 'not specified', 'none', 'n/a', 'null', 'undefined'].includes(low)) {
    return {
      hasSourceStatus: false,
      isCompleted: false,
      isInProgress: false,
      isExplicitActiveState: false,
      sourceStatusLabel: 'Status Not Confirmed',
      sourceBadgeVariant: 'default',
    };
  }

  const isCompleted = COMPLETION_POSITIVE_RE.test(trimmed) && !COMPLETION_NEGATIVE_RE.test(trimmed);
  const label = EXPLICIT_STATUS_LABELS[low] || trimmed;

  let sourceBadgeVariant = 'medium';
  if (isCompleted) {
    sourceBadgeVariant = 'completed';
  } else if (low.includes('delay') || low.includes('at risk') || low.includes('block') || low.includes('overdue')) {
    sourceBadgeVariant = 'delayed';
  } else if (low.includes('progress')) {
    sourceBadgeVariant = 'in_progress';
  } else if (low === 'pending') {
    sourceBadgeVariant = 'pending';
  }

  const isInProgress = !isCompleted && low.includes('progress');
  const isExplicitActiveState =
    !isCompleted && (isInProgress || low.includes('delay') || low.includes('block') || low.includes('at risk'));

  return {
    hasSourceStatus: true,
    isCompleted,
    isInProgress,
    isExplicitActiveState,
    sourceStatusLabel: label,
    sourceBadgeVariant,
  };
}

/**
 * Safely parse a deliverable or milestone target date to YYYY-MM-DD,
 * returning null for missing or invalid dates without fabricating values.
 */
export function parseScopeTargetDateIso(rawDate) {
  if (!rawDate || typeof rawDate !== 'string') return null;
  const trimmed = rawDate.trim();
  if (!trimmed) return null;

  const isoPrefixMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (isoPrefixMatch) {
    return parseDateUpperBoundIso(isoPrefixMatch[1]);
  }
  return parseDateUpperBoundIso(trimmed);
}

/**
 * Resolve the visible original date label for a deliverable or milestone
 * without inventing missing dates.
 */
export function resolveRawTargetDate(item) {
  if (!item || typeof item !== 'object') return '';
  if (typeof item.deadline === 'string' && item.deadline.trim() && item.deadline.trim().toLowerCase() !== 'not specified') {
    return item.deadline.trim();
  }
  if (typeof item.target_date === 'string' && item.target_date.trim() && item.target_date.trim().toLowerCase() !== 'not specified') {
    return item.target_date.trim();
  }
  if (typeof item.date === 'string' && item.date.trim() && item.date.trim().toLowerCase() !== 'not specified') {
    return item.date.trim();
  }
  return '';
}

/**
 * Compute date-aware derived deadline state while strictly preserving the
 * original extracted source status and target date.
 *
 * Uses the runtime system's local current date by default; tests may pass
 * referenceDateIso (YYYY-MM-DD) for deterministic verification.
 */
export function evaluateDeadlineStatus(item, referenceDateIso = getLocalTodayIso()) {
  const statusInfo = normalizeSourceStatus(item?.status);
  const rawDate = resolveRawTargetDate(item);
  const displayDate = rawDate || (item?.target_date === 'Not specified' || item?.deadline === 'Not specified' ? 'Not specified' : 'TBD');
  const targetIso = parseScopeTargetDateIso(rawDate);

  if (statusInfo.isCompleted) {
    return {
      ...statusInfo,
      rawDate,
      displayDate,
      targetIso,
      deadlineState: 'completed',
      indicatorLabel: 'Completed',
      badgeClass: DEADLINE_INDICATOR_STYLES.completed,
    };
  }

  if (!targetIso) {
    return {
      ...statusInfo,
      rawDate,
      displayDate,
      targetIso: null,
      deadlineState: 'not_specified',
      indicatorLabel: 'Not Specified',
      badgeClass: DEADLINE_INDICATOR_STYLES.not_specified,
    };
  }

  if (targetIso < referenceDateIso) {
    const indicatorLabel = statusInfo.isExplicitActiveState
      ? `${statusInfo.sourceStatusLabel} · Overdue`
      : 'Overdue – Status Not Confirmed';
    return {
      ...statusInfo,
      rawDate,
      displayDate,
      targetIso,
      deadlineState: 'overdue',
      indicatorLabel,
      badgeClass: DEADLINE_INDICATOR_STYLES.overdue,
    };
  }

  if (targetIso === referenceDateIso) {
    return {
      ...statusInfo,
      rawDate,
      displayDate,
      targetIso,
      deadlineState: 'due_today',
      indicatorLabel: 'Due Today',
      badgeClass: DEADLINE_INDICATOR_STYLES.due_today,
    };
  }

  return {
    ...statusInfo,
    rawDate,
    displayDate,
    targetIso,
    deadlineState: 'upcoming',
    indicatorLabel: 'Upcoming',
    badgeClass: DEADLINE_INDICATOR_STYLES.upcoming,
  };
}
