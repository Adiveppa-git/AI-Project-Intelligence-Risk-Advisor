const VALID_SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];
const UNKNOWN_LABELS = new Set(['', 'unknown', 'not specified', 'n/a', 'null', 'undefined']);

function getMeaningfulString(value) {
  if (typeof value !== 'string') return null;
  const clean = value.trim();
  return UNKNOWN_LABELS.has(clean.toLowerCase()) ? null : clean;
}

function getHealthScore(report, breakdown) {
  if (typeof breakdown?.overall_score === 'number' && Number.isFinite(breakdown.overall_score)) {
    return breakdown.overall_score;
  }
  return typeof report?.overall_health_score === 'number' &&
    Number.isFinite(report.overall_health_score)
    ? report.overall_health_score
    : null;
}

function getHealthClassification(report, breakdown) {
  return (
    getMeaningfulString(breakdown?.classification) ||
    getMeaningfulString(report?.project_health) ||
    getMeaningfulString(report?.overall_health_status) ||
    null
  );
}

function getRiskSeverityCounts(risks) {
  const counts = Object.fromEntries(VALID_SEVERITIES.map((severity) => [severity, 0]));
  let unspecified = 0;

  for (const risk of risks) {
    const rawSeverity = getMeaningfulString(risk?.severity);
    const severity = VALID_SEVERITIES.find(
      (candidate) => candidate.toLowerCase() === rawSeverity?.toLowerCase()
    );
    if (severity) {
      counts[severity] += 1;
    } else {
      unspecified += 1;
    }
  }

  return { counts, unspecified };
}

function computeActionStatusCounts(actionItems) {
  if (!Array.isArray(actionItems)) return null;
  const counts = {
    pending: 0,
    inProgress: 0,
    completed: 0,
    unresolved: 0,
    total: actionItems.length,
  };
  for (const item of actionItems) {
    const raw = getMeaningfulString(item?.current_status ?? item?.status)?.toLowerCase() || '';
    if (raw === 'completed' || raw === 'done') counts.completed += 1;
    else if (raw === 'in progress' || raw === 'in_progress') counts.inProgress += 1;
    else if (raw === 'unresolved' || raw === 'blocked') counts.unresolved += 1;
    else if (raw === 'pending' || raw === 'open' || raw === 'todo') counts.pending += 1;
  }
  return counts;
}

export function checkAnalysisOutdated(latestReport, ragStatus, sessionKnowledgeDirty = false) {
  if (!latestReport || typeof latestReport !== 'object') {
    return { isOutdated: false, reason: null };
  }
  if (sessionKnowledgeDirty) {
    return {
      isOutdated: true,
      reason: 'Documents were uploaded, updated, or deleted since the latest analysis.',
    };
  }
  const reportTime = latestReport.generated_at ? Date.parse(latestReport.generated_at) : NaN;
  const ragTime = ragStatus?.last_updated_at ? Date.parse(ragStatus.last_updated_at) : NaN;
  if (!Number.isNaN(reportTime) && !Number.isNaN(ragTime) && ragTime > reportTime) {
    return {
      isOutdated: true,
      reason: 'The ChromaDB knowledge base has newer document updates than the latest analysis report.',
    };
  }
  return { isOutdated: false, reason: null };
}

export function getDashboardReportData(report) {
  if (!report || typeof report !== 'object') {
    return {
      hasReport: false,
      projectName: null,
      projectDescription: null,
      generatedAt: null,
      sourcesAnalyzed: [],
      healthBreakdown: null,
      healthScore: null,
      healthClassification: null,
      milestones: null,
      risks: null,
      riskSeverityCounts: null,
      activeBlockers: null,
      unassignedBlockersCount: null,
      pendingDecisions: null,
      actionItems: null,
      actionStatusCounts: null,
      pendingActionCount: null,
      scopeSummary: null,
    };
  }

  const scope = report.scope_and_deliverables || report.scope_analysis || {};
  const riskAnalysis = report.risk_and_forecasting || report.risk_analysis || {};
  const blockerAnalysis = report.blockers_and_actions || report.blocker_analysis || {};
  const healthBreakdown =
    report.health_breakdown && typeof report.health_breakdown === 'object'
      ? report.health_breakdown
      : null;
  const risks = Array.isArray(riskAnalysis.risks) ? riskAnalysis.risks : null;
  const activeBlockers = Array.isArray(blockerAnalysis.active_blockers)
    ? blockerAnalysis.active_blockers
    : Array.isArray(blockerAnalysis.blockers)
    ? blockerAnalysis.blockers
    : null;
  const unassignedBlockersCount = activeBlockers
    ? activeBlockers.filter((b) => {
        const own = (b?.owner || b?.assigned_owner || '').trim().toLowerCase();
        return !own || own === 'unassigned' || own === 'unknown' || own === 'not specified';
      }).length
    : null;
  const pendingDecisions = Array.isArray(blockerAnalysis.pending_decisions)
    ? blockerAnalysis.pending_decisions
    : null;
  const actionItems = Array.isArray(blockerAnalysis.action_items)
    ? blockerAnalysis.action_items
    : null;
  const actionStatusCounts = computeActionStatusCounts(actionItems);
  const statuses = actionItems?.map((item) =>
    getMeaningfulString(item?.current_status ?? item?.status)?.toLowerCase() || null
  );
  const pendingActionCount =
    statuses && statuses.every((status) => status !== null)
      ? statuses.filter((status) => status === 'pending').length
      : actionItems?.length === 0
      ? 0
      : null;

  const hasScopeFields =
    Array.isArray(scope.objectives) ||
    Array.isArray(scope.expected_deliverables) ||
    Array.isArray(scope.in_scope) ||
    Array.isArray(scope.out_of_scope) ||
    Array.isArray(scope.team_responsibilities);

  return {
    hasReport: true,
    projectName:
      getMeaningfulString(scope.project_title) || getMeaningfulString(report.project_title),
    projectDescription:
      getMeaningfulString(report.executive_summary) ||
      getMeaningfulString(scope.objectives?.[0]) ||
      null,
    generatedAt: getMeaningfulString(report.generated_at),
    sourcesAnalyzed: Array.isArray(report.sources_analyzed)
      ? report.sources_analyzed.map((s) => getMeaningfulString(s)).filter(Boolean)
      : [],
    healthBreakdown,
    healthScore: getHealthScore(report, healthBreakdown),
    healthClassification: getHealthClassification(report, healthBreakdown),
    milestones: Array.isArray(scope.milestones) ? scope.milestones : null,
    risks,
    riskSeverityCounts: risks ? getRiskSeverityCounts(risks) : null,
    activeBlockers,
    unassignedBlockersCount,
    pendingDecisions,
    actionItems,
    actionStatusCounts,
    pendingActionCount,
    scopeSummary: hasScopeFields
      ? {
          objectives: Array.isArray(scope.objectives) ? scope.objectives : [],
          inScope: Array.isArray(scope.in_scope) ? scope.in_scope : [],
          outOfScope: Array.isArray(scope.out_of_scope) ? scope.out_of_scope : [],
          deliverables: Array.isArray(scope.expected_deliverables) ? scope.expected_deliverables : [],
          teamResponsibilities: Array.isArray(scope.team_responsibilities)
            ? scope.team_responsibilities
            : [],
          assignedOwners: Array.isArray(scope.assigned_owners) ? scope.assigned_owners : [],
        }
      : null,
  };
}

export function sortRisksBySeverity(risks) {
  const severityOrder = new Map(VALID_SEVERITIES.map((severity, index) => [severity.toLowerCase(), index]));
  return [...risks].sort((a, b) => {
    const severityA = getMeaningfulString(a?.severity)?.toLowerCase();
    const severityB = getMeaningfulString(b?.severity)?.toLowerCase();
    return (severityOrder.get(severityA) ?? VALID_SEVERITIES.length) -
      (severityOrder.get(severityB) ?? VALID_SEVERITIES.length);
  });
}

export function getSeverityColor(severity) {
  const colors = {
    critical: 'bg-rose-500',
    high: 'bg-orange-500',
    medium: 'bg-amber-500',
    low: 'bg-blue-500',
  };
  return colors[getMeaningfulString(severity)?.toLowerCase()] || 'bg-slate-400';
}

export function formatDeliverableOwner(owner) {
  return getMeaningfulString(owner) || 'Not specified';
}

export function formatResponsibilityEntry(resp) {
  if (typeof resp === 'string') {
    const clean = getMeaningfulString(resp);
    return {
      owner: 'Not specified',
      responsibility: clean || 'Not specified',
      displayText: clean || 'Not specified',
    };
  }
  if (!resp || typeof resp !== 'object') {
    return {
      owner: 'Not specified',
      responsibility: 'Not specified',
      displayText: 'Not specified',
    };
  }
  const owner =
    getMeaningfulString(resp.role_or_person) ||
    getMeaningfulString(resp.member) ||
    getMeaningfulString(resp.person) ||
    getMeaningfulString(resp.owner) ||
    getMeaningfulString(resp.role) ||
    getMeaningfulString(resp.name) ||
    'Not specified';
  const roleLabel = getMeaningfulString(resp.role);
  const task =
    getMeaningfulString(resp.responsibility) ||
    getMeaningfulString(resp.task) ||
    roleLabel ||
    'Not specified';
  const displayText =
    roleLabel &&
    roleLabel.toLowerCase() !== owner.toLowerCase() &&
    task.toLowerCase() !== roleLabel.toLowerCase()
      ? `${owner} (${roleLabel}): ${task}`
      : task.toLowerCase() === owner.toLowerCase()
      ? owner
      : `${owner}: ${task}`;
  return {
    owner,
    responsibility: task,
    displayText,
  };
}
