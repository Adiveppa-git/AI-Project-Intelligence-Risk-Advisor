import { getLocalTodayIso, parseDateUpperBoundIso } from './forecastUtils.js';

const COMPLETED_STATUS_RE = /^(?:completed|complete|done|resolved|closed)$/i;
const RESOLVED_DECISION_RE = /^(?:approved|decided|completed|resolved|closed)$/i;

function isPlaceholderValue(value) {
  if (typeof value !== 'string') return true;
  const trimmed = value.trim().toLowerCase();
  return !trimmed || ['unknown', 'not specified', 'date not specified', 'none', 'n/a', 'null', 'undefined', 'tbd'].includes(trimmed);
}

/**
 * Extract an explicit source document header date (e.g., "Date: 2026-09-18")
 * when present in the analyzed input text. Returns null if absent.
 */
export function extractSourceReferenceDate(text) {
  if (!text || typeof text !== 'string') return null;
  const lines = text.split(/\r?\n/);
  // Prefer Meeting/Report Date headers anywhere, or generic Date: header in document preamble
  for (const line of lines) {
    const m = line.match(/^\s*(?:Meeting\s*Date|Report(?:ing)?\s*Date)\s*[:=-]\s*(.+?)\s*$/i);
    if (!m) continue;
    const candidate = m[1].split('|')[0].trim();
    if (parseDateUpperBoundIso(candidate)) {
      return candidate;
    }
  }
  let afterMeetingHeading = false;
  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    if (/^\s*#*\s*Meeting\s*Notes\b/i.test(line)) {
      afterMeetingHeading = true;
      continue;
    }
    if (idx < 25 || afterMeetingHeading) {
      const m = line.match(/^\s*Date\s*[:=-]\s*(.+?)\s*$/i);
      if (m) {
        const candidate = m[1].split('|')[0].trim();
        if (parseDateUpperBoundIso(candidate)) {
          return candidate;
        }
      }
    }
    if (afterMeetingHeading && line.trim()) {
      afterMeetingHeading = false;
    }
  }
  return null;
}

/**
 * Evaluate an action item's original status and due date without mutating source
 * values or inferring completion.
 */
export function evaluateActionItemDeadline(item, referenceDateIso = getLocalTodayIso()) {
  const rawStatus = item?.current_status || item?.status;
  const displayStatus = !isPlaceholderValue(rawStatus) ? rawStatus.trim() : 'Not specified';
  const normalizedStatus = displayStatus.toLowerCase().replace(/[\s-]+/g, '_');
  const statusVariant = normalizedStatus === 'in_progress' ? 'in_progress' : displayStatus;
  const isCompleted = COMPLETED_STATUS_RE.test(displayStatus);

  const rawDueDate = item?.deadline || item?.due_date || item?.target_date || '';
  const hasDueDate = !isPlaceholderValue(rawDueDate);
  const dueDateLabel = hasDueDate ? rawDueDate.trim() : 'TBD';
  const dueIso = hasDueDate ? parseDateUpperBoundIso(dueDateLabel) : null;
  const isOverdue = !isCompleted && Boolean(dueIso && dueIso < referenceDateIso);

  return {
    displayStatus,
    statusVariant,
    hasDueDate,
    dueDateLabel,
    isCompleted,
    isOverdue,
  };
}

/**
 * Evaluate a pending decision's status and required-by deadline without
 * modifying its owner, original deadline, or decision state.
 */
export function evaluatePendingDecisionDeadline(decision, referenceDateIso = getLocalTodayIso()) {
  const rawStatus = decision?.status;
  const hasExplicitStatus = !isPlaceholderValue(rawStatus);
  const statusLabel = hasExplicitStatus ? rawStatus.trim() : 'Pending';
  const isResolved = RESOLVED_DECISION_RE.test(statusLabel);

  const rawDeadline = typeof decision?.deadline === 'string' ? decision.deadline.trim() : '';
  const hasDeadline = !isPlaceholderValue(rawDeadline);
  const deadlineLabel = hasDeadline ? rawDeadline : null;
  const deadlineIso = hasDeadline ? parseDateUpperBoundIso(rawDeadline) : null;
  const isOverdue = !isResolved && Boolean(deadlineIso && deadlineIso < referenceDateIso);

  return {
    statusLabel,
    isResolved,
    hasDeadline,
    deadlineLabel,
    isOverdue,
  };
}

/**
 * Build an accurate historical context label for a delayed activity using only
 * explicit source dates and reported durations. Never invents missing dates.
 */
export function evaluateDelayedActivityContext(activity, sourceReferenceDate = null) {
  const explicitDate =
    activity?.reported_date ||
    activity?.reference_date ||
    activity?.source_date ||
    activity?.date ||
    null;
  const resolvedDate = !isPlaceholderValue(explicitDate)
    ? explicitDate.trim()
    : !isPlaceholderValue(sourceReferenceDate)
    ? sourceReferenceDate.trim()
    : null;

  const text = `${activity?.description || activity?.activity || activity?.name || ''}`;
  const durationMatch = text.match(/\b(\d+\s+(?:calendar\s+)?(?:day|days|week|weeks))\b/i);
  const reportedDuration = durationMatch ? durationMatch[1] : null;

  let contextLabel = '';
  if (resolvedDate && reportedDuration) {
    contextLabel = `Source date: ${resolvedDate} · Historical delay (${reportedDuration} reported)`;
  } else if (resolvedDate) {
    contextLabel = `Source date: ${resolvedDate} · Reported historical delay`;
  } else if (reportedDuration) {
    contextLabel = `Historical delay (${reportedDuration} reported; source date not specified)`;
  } else {
    contextLabel = 'Historical delay (source reference date not specified)';
  }

  return {
    referenceDate: resolvedDate,
    reportedDuration,
    contextLabel,
  };
}
