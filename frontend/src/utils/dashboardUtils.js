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
  if (ragStatus?.is_outdated === true) {
    return {
      isOutdated: true,
      reason: 'This project has newer or updated documents in ChromaDB since the latest analysis report.',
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
      hasPartialFailures: false,
      partialFailures: [],
    };
  }

  const partialFailureSources = [
    ...(Array.isArray(report.partial_failure_details) ? report.partial_failure_details : []),
    ...(Array.isArray(report.partial_failures) ? report.partial_failures : []),
  ]
    .map((entry) => getMeaningfulString(entry))
    .filter(Boolean);
  const partialFailures = [...new Set(partialFailureSources)];
  const hasPartialFailures = Boolean(report.has_partial_failures || partialFailures.length > 0);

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
  const unassignedActionsCount = actionItems
    ? actionItems.filter((item) => {
        const owner = String(
          item?.assigned_person ?? item?.assignee ?? item?.assigned_owner ?? item?.owner ?? ''
        )
          .trim()
          .toLowerCase();
        return !owner || owner === 'unassigned' || owner === 'unknown' || owner === 'not specified';
      }).length
    : null;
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
    hasPartialFailures,
    partialFailures,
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
    unassignedActionsCount,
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

function getNumericRiskScore(risk) {
  if (typeof risk?.risk_score === 'number' && Number.isFinite(risk.risk_score)) {
    return risk.risk_score;
  }
  if (
    typeof risk?.probability === 'number' &&
    Number.isFinite(risk.probability) &&
    typeof risk?.impact === 'number' &&
    Number.isFinite(risk.impact)
  ) {
    return risk.probability * risk.impact;
  }
  return -1;
}

export function sortRisksBySeverity(risks) {
  const severityOrder = new Map(VALID_SEVERITIES.map((severity, index) => [severity.toLowerCase(), index]));
  return [...risks].sort((a, b) => {
    const severityA = getMeaningfulString(a?.severity)?.toLowerCase();
    const severityB = getMeaningfulString(b?.severity)?.toLowerCase();
    const rankDiff =
      (severityOrder.get(severityA) ?? VALID_SEVERITIES.length) -
      (severityOrder.get(severityB) ?? VALID_SEVERITIES.length);
    if (rankDiff !== 0) {
      return rankDiff;
    }
    return getNumericRiskScore(b) - getNumericRiskScore(a);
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

function pluralizeCount(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function buildOverviewSummaryText(report, reportData) {
  if (!reportData?.hasReport) {
    return null;
  }

  const projectTitle = reportData.projectName || 'The analyzed project';
  const healthLabel = reportData.healthClassification;
  const sentences = [];

  if (healthLabel) {
    const article = /^[aeiou]/i.test(healthLabel) ? 'an' : 'a';
    sentences.push(`${projectTitle} currently has ${article} ${healthLabel} health rating.`);
  } else if (reportData.projectDescription) {
    sentences.push(reportData.projectDescription);
  }

  const findings = [];
  if (Array.isArray(reportData.milestones)) {
    findings.push(pluralizeCount(reportData.milestones.length, 'milestone'));
  }
  if (Array.isArray(reportData.scopeSummary?.deliverables)) {
    findings.push(pluralizeCount(reportData.scopeSummary.deliverables.length, 'deliverable'));
  }
  if (Array.isArray(reportData.risks)) {
    findings.push(pluralizeCount(reportData.risks.length, 'active risk'));
  }
  if (Array.isArray(reportData.activeBlockers)) {
    findings.push(pluralizeCount(reportData.activeBlockers.length, 'blocker'));
  }
  if (Array.isArray(reportData.actionItems)) {
    const totalActions = reportData.actionItems.length;
    const unassignedActions = reportData.actionItems.filter((item) => {
      const owner = String(
        item?.assigned_person ?? item?.assignee ?? item?.assigned_owner ?? item?.owner ?? ''
      )
        .trim()
        .toLowerCase();
      return !owner || owner === 'unassigned' || owner === 'unknown' || owner === 'not specified';
    }).length;
    const actionLabel = pluralizeCount(totalActions, 'action item');
    findings.push(unassignedActions > 0 ? `${actionLabel} (${unassignedActions} unassigned)` : actionLabel);
  }
  if (Array.isArray(reportData.pendingDecisions)) {
    findings.push(pluralizeCount(reportData.pendingDecisions.length, 'pending decision'));
  }

  if (findings.length > 0) {
    const formattedFindings =
      findings.length === 1
        ? findings[0]
        : `${findings.slice(0, -1).join(', ')}, and ${findings[findings.length - 1]}`;
    sentences.push(`The analysis identified ${formattedFindings}.`);
  }

  const riskSection = report?.risk_and_forecasting || report?.risk_analysis || {};
  const forecasts = Array.isArray(riskSection.delayed_milestones_forecast)
    ? riskSection.delayed_milestones_forecast
    : Array.isArray(riskSection.delivery_forecasts)
    ? riskSection.delivery_forecasts
    : [];
  const delayedMilestones = Array.isArray(reportData.milestones)
    ? reportData.milestones.filter((m) => {
        const s = String(m?.status || '').trim().toLowerCase();
        return s === 'delayed' || s === 'overdue';
      })
    : [];
  const hasExplicitMilestoneStatus =
    Array.isArray(reportData.milestones) &&
    reportData.milestones.some((m) => Boolean(getMeaningfulString(m?.status)));

  if (hasExplicitMilestoneStatus && delayedMilestones.length > 0 && forecasts.length > 0) {
    sentences.push(
      `Delivery forecasts indicate ${delayedMilestones.length} ${
        delayedMilestones.length === 1 ? 'milestone' : 'milestones'
      } delayed or overdue across ${pluralizeCount(forecasts.length, 'schedule forecast')}.`
    );
  } else if (hasExplicitMilestoneStatus && delayedMilestones.length > 0) {
    sentences.push(
      `Delivery status indicates ${delayedMilestones.length} ${
        delayedMilestones.length === 1 ? 'milestone' : 'milestones'
      } delayed or overdue.`
    );
  } else if (forecasts.length > 0) {
    sentences.push(
      `Delivery forecasts indicate potential delays across ${pluralizeCount(forecasts.length, 'schedule forecast')}.`
    );
  }

  return sentences.join(' ') || reportData.projectDescription || null;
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
