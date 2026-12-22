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
  overdue: 'Overdue',
  blocked: 'Blocked',
  at_risk: 'At Risk',
  'at risk': 'At Risk',
};

const DEADLINE_INDICATOR_STYLES = {
  overdue: 'bg-rose-50 text-rose-700 border-rose-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  due_today: 'bg-amber-50 text-amber-800 border-amber-200',
  upcoming: 'bg-slate-100 text-slate-700 border-slate-200',
  not_specified: 'bg-slate-50 text-slate-600 border-slate-200',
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
      sourceStatusLabel: 'Completion Unconfirmed',
      sourceBadgeVariant: 'default',
    };
  }

  const isCompleted = COMPLETION_POSITIVE_RE.test(trimmed) && !COMPLETION_NEGATIVE_RE.test(trimmed);
  const label = EXPLICIT_STATUS_LABELS[low] || trimmed;

  let sourceBadgeVariant = 'medium';
  if (isCompleted) {
    sourceBadgeVariant = 'completed';
  } else if (low === 'overdue' || low.startsWith('overdue')) {
    sourceBadgeVariant = 'overdue';
  } else if (low.includes('delay') || low.includes('at risk') || low.includes('block')) {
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
 * Collect unique valid source filenames attached to a deliverable/milestone without
 * leaking unrelated preset filenames.
 */
export function resolveScopeItemSourceNames(item, fallbackSources = []) {
  const fromEvidence = Array.isArray(item?.evidence)
    ? item.evidence
        .map((ev) => (typeof ev?.filename === 'string' ? ev.filename.trim() : ''))
        .filter((name) => name && name.toLowerCase() !== 'unknown')
    : [];
  const uniqueEvidence = [...new Set(fromEvidence)];
  if (uniqueEvidence.length > 0) {
    return uniqueEvidence;
  }
  const directSource =
    typeof item?.source_document === 'string' ? item.source_document.trim() : '';
  if (directSource && directSource.toLowerCase() !== 'unknown') {
    return [directSource];
  }
  return Array.isArray(fallbackSources)
    ? [...new Set(fallbackSources.map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean))]
    : [];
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
      : 'Past Target Date';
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

/**
 * Derive a single normalized status badge for a milestone card without duplicate pills
 * and without auto-marking past-due unconfirmed milestones as Completed.
 */
export function getMilestoneBadgeFromDeadline(deadlineInfo) {
  if (!deadlineInfo) {
    return { label: 'Completion Unconfirmed', variant: 'default' };
  }
  if (deadlineInfo.isCompleted) {
    return { label: 'Completed', variant: 'completed' };
  }
  const srcLabel = deadlineInfo.sourceStatusLabel;
  if (srcLabel === 'Delayed') {
    return { label: 'Delayed', variant: 'delayed' };
  }
  if (srcLabel === 'Overdue') {
    return { label: 'Overdue', variant: 'overdue' };
  }
  if (srcLabel === 'In Progress') {
    return { label: 'In Progress', variant: 'in_progress' };
  }
  if (deadlineInfo.deadlineState === 'overdue') {
    return { label: 'Overdue', variant: 'overdue' };
  }
  if (srcLabel === 'Pending') {
    return { label: 'Pending', variant: 'pending' };
  }
  return { label: 'Completion Unconfirmed', variant: 'default' };
}

/**
 * Derive a single standardized status badge for a deliverable row plus concise date note
 * so Target Date and Status never display redundant or contradictory badges.
 */
export function getDeliverableBadgeFromDeadline(deadlineInfo) {
  if (!deadlineInfo) {
    return { label: 'Completion Unconfirmed', variant: 'default', dateNote: null };
  }
  if (deadlineInfo.isCompleted) {
    return { label: 'Completed', variant: 'completed', dateNote: null };
  }
  const srcLabel = deadlineInfo.sourceStatusLabel;
  const isOverdue = deadlineInfo.deadlineState === 'overdue';

  if (srcLabel === 'Overdue') {
    return { label: 'Overdue', variant: 'overdue', dateNote: null };
  }
  if (srcLabel === 'Delayed') {
    return {
      label: isOverdue ? 'Delayed · Overdue' : 'Delayed',
      variant: 'delayed',
      dateNote: null,
    };
  }
  if (srcLabel === 'In Progress') {
    return {
      label: isOverdue ? 'In Progress · Overdue' : 'In Progress',
      variant: isOverdue ? 'overdue' : 'in_progress',
      dateNote: null,
    };
  }
  if (srcLabel === 'Pending') {
    return {
      label: isOverdue ? 'Pending · Overdue' : 'Pending',
      variant: isOverdue ? 'overdue' : 'pending',
      dateNote: null,
    };
  }

  let dateNote = null;
  if (isOverdue) dateNote = 'Past target date';
  else if (deadlineInfo.deadlineState === 'due_today') dateNote = 'Due today';
  else if (deadlineInfo.deadlineState === 'upcoming') dateNote = 'Upcoming';

  return {
    label: 'Completion Unconfirmed',
    variant: 'default',
    dateNote,
  };
}

/**
 * Merge duplicate role-based and responsibility-based entries for the same team member
 * into one consolidated record showing role, name, responsibility, and deliverable.
 */
export function consolidateTeamResponsibilities(responsibilities) {
  if (!Array.isArray(responsibilities) || responsibilities.length === 0) {
    return [];
  }

  const cleanStr = (val) => {
    if (typeof val !== 'string') return '';
    const trimmed = val.trim();
    if (!trimmed || ['unknown', 'not specified', 'none', 'n/a', 'null', 'undefined'].includes(trimmed.toLowerCase())) {
      return '';
    }
    return trimmed;
  };

  const consolidated = [];
  const byKey = new Map();

  for (const item of responsibilities) {
    if (!item || typeof item !== 'object') continue;
    const member =
      cleanStr(item.member) ||
      cleanStr(item.person) ||
      (cleanStr(item.role_or_person) &&
      cleanStr(item.role_or_person).toLowerCase() !== cleanStr(item.role).toLowerCase()
        ? cleanStr(item.role_or_person)
        : '') ||
      cleanStr(item.name);
    const role = cleanStr(item.role);
    const rawResp = cleanStr(item.responsibility);
    const rawDeliv = cleanStr(item.deliverable);

    const key = member
      ? `member:${member.toLowerCase()}`
      : role
      ? `role:${role.toLowerCase()}`
      : rawResp
      ? `resp:${rawResp.toLowerCase()}`
      : null;
    if (!key) continue;

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        member: member || null,
        roles: [],
        responsibilities: [],
        deliverables: [],
      };
      byKey.set(key, entry);
      consolidated.push(entry);
    }

    if (role && !entry.roles.some((r) => r.toLowerCase() === role.toLowerCase())) {
      entry.roles.push(role);
    }
    if (
      rawResp &&
      (!role || rawResp.toLowerCase() !== role.toLowerCase()) &&
      !entry.roles.some((r) => r.toLowerCase() === rawResp.toLowerCase()) &&
      !entry.responsibilities.some((r) => r.toLowerCase() === rawResp.toLowerCase())
    ) {
      entry.responsibilities.push(rawResp);
    }
    if (
      rawDeliv &&
      (!rawResp || rawDeliv.toLowerCase() !== rawResp.toLowerCase()) &&
      (!role || rawDeliv.toLowerCase() !== role.toLowerCase()) &&
      !entry.deliverables.some((d) => d.toLowerCase() === rawDeliv.toLowerCase())
    ) {
      entry.deliverables.push(rawDeliv);
    }
  }

  return consolidated.map((entry) => ({
    member: entry.member || 'Unassigned',
    role: entry.roles.join(' / ') || null,
    responsibility:
      entry.responsibilities.length > 0
        ? entry.responsibilities
            .map((r) => r.charAt(0).toUpperCase() + r.slice(1))
            .join('; ')
        : null,
    deliverable: entry.deliverables.join(', ') || null,
  }));
}
