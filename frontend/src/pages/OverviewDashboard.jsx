import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Clock3,
  Database,
  FileCheck2,
  ListChecks,
  RefreshCw,
  ShieldAlert,
  Target,
  UploadCloud,
} from 'lucide-react';
import Badge from '../components/Badge';
import OverviewAnalytics from '../components/OverviewAnalytics';
import StatCard from '../components/StatCard';
import { getClassificationStyle } from '../utils/healthBreakdownUtils';
import {
  buildOverviewSummaryText,
  checkAnalysisOutdated,
  formatDeliverableOwner,
  formatResponsibilityEntry,
  getDashboardReportData,
  sortRisksBySeverity,
} from '../utils/dashboardUtils';
import { formatUploadDate } from '../utils/documentUtils';

function NavigationLink({ onClick, children, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 font-semibold text-indigo-700 transition hover:text-indigo-900 ${className}`}
    >
      {children}
      <ChevronRight className="h-3.5 w-3.5" />
    </button>
  );
}

function EmptyState({ children }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-500">
      {children}
    </div>
  );
}

function formatMetric(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '—';
}

export default function OverviewDashboard({
  onNavigate,
  onOpenAssistant,
  latestReport,
  latestReportLoading = false,
  latestReportError = null,
  connectionStatus = 'connecting',
  ragStatus,
  ragError,
  sessionKnowledgeDirty = false,
  onRefresh,
  isRefreshing = false,
}) {
  const [showAllObjectives, setShowAllObjectives] = useState(false);
  const [showAllInScope, setShowAllInScope] = useState(false);
  const [showAllOutOfScope, setShowAllOutOfScope] = useState(false);
  const [showAllDeliverables, setShowAllDeliverables] = useState(false);
  const [showAllResponsibilities, setShowAllResponsibilities] = useState(false);

  const reportData = getDashboardReportData(latestReport);
  const outdatedInfo = checkAnalysisOutdated(latestReport, ragStatus, sessionKnowledgeDirty);
  const healthStyle = getClassificationStyle(reportData.healthClassification);
  const riskCount = reportData.risks?.length ?? null;
  const blockerCount = reportData.activeBlockers?.length ?? null;
  const documentChunks =
    typeof ragStatus?.indexed_chunks === 'number' && Number.isFinite(ragStatus.indexed_chunks)
      ? ragStatus.indexed_chunks
      : null;
  const documentCount =
    typeof ragStatus?.indexed_documents === 'number' && Number.isFinite(ragStatus.indexed_documents)
      ? ragStatus.indexed_documents
      : null;
  const sortedRisks = reportData.risks ? sortRisksBySeverity(reportData.risks) : [];
  const formattedAnalysisDate = formatUploadDate(reportData.generatedAt);
  const backendStatusLabel =
    connectionStatus === 'online'
      ? 'Online'
      : connectionStatus === 'offline'
      ? 'Offline'
      : 'Connecting';
  const chromaStatusLabel = ragError
    ? 'Unavailable'
    : ragStatus?.status === 'ready'
    ? 'Ready'
    : 'Checking';

  const riskSubtext = reportData.risks
    ? reportData.riskSeverityCounts
      ? `${reportData.riskSeverityCounts.counts.Critical} critical · ${reportData.riskSeverityCounts.counts.High} high`
      : 'Severity breakdown unavailable'
    : reportData.hasReport
    ? 'Risk data not included in this report'
    : 'Run an analysis to view active risks';
  const blockerSubtext = reportData.activeBlockers
    ? 'From latest analysis'
    : reportData.hasReport
    ? 'Blocker data unavailable'
    : 'Run analysis for blockers';
  const actionSubtext =
    reportData.pendingActionCount !== null
      ? 'Awaiting action'
      : reportData.hasReport
      ? 'Status unavailable'
      : 'No actions yet';
  const healthValue =
    reportData.healthScore !== null ? `${Math.round(reportData.healthScore)}/100` : '—';
  const projectName = reportData.projectName;

  return (
    <div className="space-y-5" data-testid="overview-dashboard">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0 max-w-3xl">
            <p className="mb-2 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-indigo-700">
              <span className="h-2 w-2 rounded-full bg-indigo-600" />
              Project intelligence
            </p>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              AI-Driven Project Risk &amp; Delivery Advisor
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              {buildOverviewSummaryText(latestReport, reportData) ||
                'Analyze project documents to understand scope, delivery risks, blockers, and project health.'}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {projectName && (
                <p className="inline-flex max-w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-700">
                  <Target className="h-4 w-4 shrink-0 text-indigo-600" />
                  <span className="truncate">{projectName}</span>
                </p>
              )}
              <Badge variant={connectionStatus === 'online' ? 'Completed' : connectionStatus === 'offline' ? 'Critical' : 'Pending'} size="sm">
                Backend: {backendStatusLabel}
              </Badge>
              <Badge variant={ragError ? 'Critical' : ragStatus?.status === 'ready' ? 'Completed' : 'Pending'} size="sm">
                ChromaDB: {chromaStatusLabel}
              </Badge>
              <Badge variant="primary" size="sm">
                Knowledge Base: {documentCount !== null ? `${documentCount} Docs` : '—'} · {documentChunks !== null ? `${documentChunks} Chunks` : '—'}
              </Badge>
              {reportData.hasReport && (
                <Badge
                  variant={
                    documentCount !== null && reportData.sourcesAnalyzed.length < documentCount
                      ? 'Pending'
                      : 'info'
                  }
                  size="sm"
                  title={reportData.sourcesAnalyzed.join(', ') || 'No sources listed'}
                >
                  Analyzed Sources: {reportData.sourcesAnalyzed.length}
                </Badge>
              )}
              <Badge variant={reportData.hasReport ? 'info' : 'secondary'} size="sm">
                {formattedAnalysisDate
                  ? `Latest Analysis: ${formattedAnalysisDate}`
                  : reportData.hasReport
                  ? 'Latest Analysis Available'
                  : latestReportLoading
                  ? 'Checking Latest Analysis...'
                  : latestReportError
                  ? 'Analysis Load Failed'
                  : 'No Analysis Run Yet'}
              </Badge>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('orchestrator')}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              <Bot className="h-4 w-4" />
              Run Complete AI Analysis
            </button>
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              <UploadCloud className="h-4 w-4" />
              Upload Document
            </button>
            <button
              type="button"
              onClick={onOpenAssistant}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-800 transition hover:bg-indigo-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              <Activity className="h-4 w-4" />
              Open Project Q&amp;A
            </button>
            {typeof onRefresh === 'function' && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                title="Refresh live service status and latest analysis"
              >
                <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            )}
          </div>
        </div>
      </section>

      {latestReportLoading && !latestReport && (
        <section
          data-testid="overview-loading-state"
          className="flex items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-5 py-3.5 text-sm text-indigo-900"
        >
          <div className="flex items-center gap-2.5">
            <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-indigo-600" />
            <div>
              <p className="font-semibold">Loading latest project intelligence report...</p>
              <p className="text-xs text-indigo-700">Synchronizing persisted analysis and knowledge base metrics.</p>
            </div>
          </div>
        </section>
      )}

      {latestReportError && (
        <section
          data-testid="latest-report-error-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3.5 text-sm text-rose-900"
        >
          <div className="flex items-start gap-2.5">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold">Could not load latest analysis report</p>
              <p className="text-xs text-rose-700">{latestReportError}</p>
            </div>
          </div>
          {typeof onRefresh === 'function' && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              Retry
            </button>
          )}
        </section>
      )}

      {reportData.hasPartialFailures && (
        <section
          data-testid="overview-partial-failures-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-900"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">Partial analysis completed with agent warnings</p>
              {reportData.partialFailures.length > 0 ? (
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-amber-800">
                  {reportData.partialFailures.map((detail, idx) => (
                    <li key={idx}>{detail}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-amber-800">
                  One or more specialized agents reported partial failures; available intelligence is shown below.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('health_intelligence')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
          >
            Inspect Analysis
          </button>
        </section>
      )}

      {outdatedInfo.isOutdated && (
        <section
          data-testid="analysis-outdated-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-900"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">Latest analysis may be outdated</p>
              <p className="text-xs text-amber-800">{outdatedInfo.reason}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('orchestrator')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700"
          >
            <Bot className="h-3.5 w-3.5" />
            Re-run Analysis
          </button>
        </section>
      )}

      <section aria-label="Key project performance indicators">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Key performance indicators</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Values come from the latest analysis and live service status.
            </p>
          </div>
          {latestReport && (
            <span className="hidden items-center gap-1.5 text-xs text-slate-500 sm:inline-flex">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Latest analysis available
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard
            title="Overall Project Health"
            value={healthValue}
            subtext={reportData.healthClassification || (latestReport ? 'Classification unavailable' : 'No analysis yet')}
            icon={Activity}
            color={healthStyle.accentText === 'text-emerald-600' ? 'emerald' : healthStyle.accentText === 'text-amber-600' ? 'amber' : healthStyle.accentText === 'text-orange-600' || healthStyle.accentText === 'text-rose-600' ? 'rose' : 'indigo'}
            trend={
              <NavigationLink onClick={() => onNavigate('health_intelligence')}>
                Health details
              </NavigationLink>
            }
          />
          <StatCard
            title="Active Risks"
            value={formatMetric(riskCount)}
            subtext={riskSubtext}
            icon={ShieldAlert}
            color="amber"
            trend={
              <NavigationLink onClick={() => onNavigate('risks')}>
                Risk register
              </NavigationLink>
            }
          />
          <StatCard
            title="Active Blockers"
            value={formatMetric(blockerCount)}
            subtext={blockerSubtext}
            icon={CircleAlert}
            color="rose"
            trend={
              <NavigationLink onClick={() => onNavigate('blockers')}>
                View blockers
              </NavigationLink>
            }
          />
          <StatCard
            title="Pending Action Items"
            value={formatMetric(reportData.pendingActionCount)}
            subtext={actionSubtext}
            icon={Clock3}
            color="blue"
            trend={
              <NavigationLink onClick={() => onNavigate('blockers')}>
                View actions
              </NavigationLink>
            }
          />
          <StatCard
            title="Indexed Knowledge Chunks"
            value={formatMetric(documentChunks)}
            subtext={
              ragError
                ? 'Index status unavailable'
                : documentChunks === null
                ? 'ChromaDB unavailable'
                : `${documentCount !== null ? `${documentCount} docs in ChromaDB` : 'ChromaDB index active'}`
            }
            icon={Database}
            color={ragError ? 'amber' : 'indigo'}
            trend={
              <NavigationLink onClick={() => onNavigate('rag')}>
                Knowledge base
              </NavigationLink>
            }
          />
        </div>
      </section>

      <OverviewAnalytics reportData={reportData} />

      <section
        className="rounded-2xl border border-slate-200 bg-white shadow-sm"
        aria-label="Top risks"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Top risks</h2>
            <p className="mt-1 text-xs text-slate-500">
              Highest-severity findings from the latest analysis.
            </p>
            {reportData.riskSeverityCounts && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge variant="default" size="xs">Total: {reportData.risks.length}</Badge>
                <Badge variant="Critical" size="xs">Critical: {reportData.riskSeverityCounts.counts.Critical}</Badge>
                <Badge variant="High" size="xs">High: {reportData.riskSeverityCounts.counts.High}</Badge>
                <Badge variant="Medium" size="xs">Medium: {reportData.riskSeverityCounts.counts.Medium}</Badge>
                <Badge variant="Low" size="xs">Low: {reportData.riskSeverityCounts.counts.Low}</Badge>
              </div>
            )}
          </div>
          <NavigationLink onClick={() => onNavigate('risks')} className="text-xs">
            View all risks
          </NavigationLink>
        </div>
        {reportData.risks?.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Risk ID</th>
                  <th className="px-5 py-3 font-semibold">Risk</th>
                  <th className="px-5 py-3 font-semibold">Category</th>
                  <th className="px-5 py-3 font-semibold">Severity</th>
                  <th className="px-5 py-3 font-semibold">Owner</th>
                  <th className="px-5 py-3 font-semibold">Description</th>
                  <th className="px-5 py-3 font-semibold">Source Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedRisks.slice(0, 5).map((risk, index) => {
                  const sourceFiles = Array.isArray(risk.merged_sources) && risk.merged_sources.length > 0
                    ? risk.merged_sources
                    : Array.isArray(risk.supporting_evidence)
                    ? [...new Set(risk.supporting_evidence.map((e) => e?.filename).filter(Boolean))]
                    : [];
                  return (
                    <tr key={risk.risk_id || risk.id || `${risk.title || 'risk'}-${index}`}>
                      <td className="whitespace-nowrap px-5 py-3 text-xs font-semibold text-slate-700">
                        {risk.risk_id || risk.id || '—'}
                      </td>
                      <td className="px-5 py-3 font-medium text-slate-800">
                        {risk.title || '—'}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">
                        {risk.category || '—'}
                      </td>
                      <td className="px-5 py-3">
                        {risk.severity ? (
                          <Badge variant={risk.severity} size="xs">{risk.severity}</Badge>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">
                        {risk.owner || risk.assigned_owner || 'Not specified'}
                      </td>
                      <td className="max-w-md px-5 py-3 text-xs leading-5 text-slate-600">
                        {risk.description || '—'}
                      </td>
                      <td className="px-5 py-3 text-xs font-mono text-slate-500">
                        {sourceFiles.length > 0 ? sourceFiles.join(', ') : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-5">
            <EmptyState>
              {reportData.risks
                ? 'No risks were reported in the latest analysis.'
                : latestReport
                ? 'Risk data is not included in the latest report.'
                : 'Run an analysis to view project risks.'}
            </EmptyState>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label="Blockers and action items">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Blockers &amp; action items</h2>
            <p className="mt-1 text-xs text-slate-500">
              Active blockers, unassigned ownership, pending decisions, and action item statuses.
            </p>
            {(reportData.activeBlockers || reportData.actionStatusCounts) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {reportData.activeBlockers && (
                  <Badge variant="Critical" size="xs">
                    Unassigned Blockers: {reportData.unassignedBlockersCount ?? 0}
                  </Badge>
                )}
                {reportData.pendingDecisions && (
                  <Badge variant="Pending" size="xs">
                    Pending Decisions: {reportData.pendingDecisions.length}
                  </Badge>
                )}
                {reportData.actionStatusCounts && (
                  <>
                    <Badge variant="Pending" size="xs">Pending Actions: {reportData.actionStatusCounts.pending}</Badge>
                    <Badge variant="in_progress" size="xs">In Progress: {reportData.actionStatusCounts.inProgress}</Badge>
                    <Badge variant="Completed" size="xs">Completed: {reportData.actionStatusCounts.completed}</Badge>
                    <Badge variant="unresolved" size="xs">Unresolved: {reportData.actionStatusCounts.unresolved}</Badge>
                  </>
                )}
              </div>
            )}
          </div>
          <NavigationLink onClick={() => onNavigate('blockers')} className="text-xs">
            View all
          </NavigationLink>
        </div>
        {reportData.activeBlockers?.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Blocker ID</th>
                  <th className="px-5 py-3 font-semibold">Description</th>
                  <th className="px-5 py-3 font-semibold">Owner</th>
                  <th className="px-5 py-3 font-semibold">Severity</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportData.activeBlockers.slice(0, 5).map((blocker, index) => (
                  <tr key={blocker.blocker_id || blocker.id || index} className="align-top">
                    <td className="whitespace-nowrap px-5 py-3 text-xs font-semibold text-slate-700">
                      {blocker.blocker_id || blocker.id || '—'}
                    </td>
                    <td className="max-w-md px-5 py-3">
                      <p className="font-medium text-slate-800">
                        {blocker.title || blocker.description || '—'}
                      </p>
                      {blocker.title && blocker.description && (
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                          {blocker.description}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">
                      {blocker.owner || blocker.assigned_owner || '—'}
                    </td>
                    <td className="px-5 py-3">
                      {blocker.severity ? (
                        <Badge variant={blocker.severity} size="xs">{blocker.severity}</Badge>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      {blocker.status ? (
                        <Badge variant={blocker.status} size="xs">{blocker.status}</Badge>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-5">
            <EmptyState>
              {reportData.activeBlockers
                ? 'No active blockers were reported.'
                : latestReport
                ? 'Blocker data is not included in the latest report.'
                : 'Run an analysis to view blockers and their owners.'}
            </EmptyState>
          </div>
        )}
        {reportData.pendingDecisions?.length > 0 && (
          <div className="border-t border-slate-100 bg-slate-50/50 px-5 py-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              Pending Decisions ({reportData.pendingDecisions.length})
            </h3>
            <ul className="space-y-1.5 text-xs text-slate-700">
              {reportData.pendingDecisions.slice(0, 4).map((dec, idx) => (
                <li key={dec.decision_id || idx} className="flex flex-wrap items-baseline justify-between gap-2">
                  <span>
                    <strong className="font-mono text-slate-800">{dec.decision_id || `DEC-${idx + 1}`}:</strong>{' '}
                    {dec.description || dec.decision}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Decision Maker: {dec.decision_maker || 'Not specified'} · Deadline: {dec.deadline || 'Not specified'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-label="Scope and milestone summary">
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <FileCheck2 className="h-4 w-4 text-indigo-600" />
                Scope &amp; Deliverables
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Objectives, scope boundaries, deliverables, and team responsibilities.
              </p>
            </div>
            <NavigationLink onClick={() => onNavigate('scope')} className="text-xs">
              Scope details
            </NavigationLink>
          </div>
          <div className="p-5 space-y-4">
            {reportData.scopeSummary ? (
              <>
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Objectives ({reportData.scopeSummary.objectives.length})
                    </h3>
                    {reportData.scopeSummary.objectives.length > 4 && (
                      <button
                        type="button"
                        onClick={() => setShowAllObjectives((v) => !v)}
                        className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                      >
                        {showAllObjectives
                          ? 'Show fewer'
                          : `Showing 4 of ${reportData.scopeSummary.objectives.length} · View all`}
                      </button>
                    )}
                  </div>
                  {reportData.scopeSummary.objectives.length > 0 ? (
                    <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                      {(showAllObjectives
                        ? reportData.scopeSummary.objectives
                        : reportData.scopeSummary.objectives.slice(0, 4)
                      ).map((obj, idx) => (
                        <li key={idx}>{obj}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-slate-400">Not specified in the analyzed source document(s).</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3">
                    <div className="flex items-center justify-between gap-2 font-bold text-emerald-900 mb-1">
                      <span>In-Scope ({reportData.scopeSummary.inScope.length})</span>
                      {reportData.scopeSummary.inScope.length > 3 && (
                        <button
                          type="button"
                          onClick={() => setShowAllInScope((v) => !v)}
                          className="text-[10px] font-semibold text-emerald-800 hover:underline cursor-pointer"
                        >
                          {showAllInScope ? 'Show fewer' : `View all ${reportData.scopeSummary.inScope.length}`}
                        </button>
                      )}
                    </div>
                    {reportData.scopeSummary.inScope.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                        {(showAllInScope
                          ? reportData.scopeSummary.inScope
                          : reportData.scopeSummary.inScope.slice(0, 3)
                        ).map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-slate-400">Not specified</p>
                    )}
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-2 font-bold text-slate-800 mb-1">
                      <span>Out-of-Scope ({reportData.scopeSummary.outOfScope.length})</span>
                      {reportData.scopeSummary.outOfScope.length > 3 && (
                        <button
                          type="button"
                          onClick={() => setShowAllOutOfScope((v) => !v)}
                          className="text-[10px] font-semibold text-indigo-700 hover:underline cursor-pointer"
                        >
                          {showAllOutOfScope ? 'Show fewer' : `View all ${reportData.scopeSummary.outOfScope.length}`}
                        </button>
                      )}
                    </div>
                    {reportData.scopeSummary.outOfScope.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-0.5 text-slate-600">
                        {(showAllOutOfScope
                          ? reportData.scopeSummary.outOfScope
                          : reportData.scopeSummary.outOfScope.slice(0, 3)
                        ).map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-slate-400">Not specified</p>
                    )}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Deliverables ({reportData.scopeSummary.deliverables.length})
                    </h3>
                    {reportData.scopeSummary.deliverables.length > 5 && (
                      <button
                        type="button"
                        onClick={() => setShowAllDeliverables((v) => !v)}
                        className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                      >
                        {showAllDeliverables
                          ? 'Show fewer'
                          : `Showing 5 of ${reportData.scopeSummary.deliverables.length} · View all`}
                      </button>
                    )}
                  </div>
                  {reportData.scopeSummary.deliverables.length > 0 ? (
                    <ul className="space-y-1.5 text-xs">
                      {(showAllDeliverables
                        ? reportData.scopeSummary.deliverables
                        : reportData.scopeSummary.deliverables.slice(0, 5)
                      ).map((d, idx) => (
                        <li key={d.deliverable_id || idx} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-1.5">
                          <span className="font-medium text-slate-800">
                            {d.deliverable_id ? `${d.deliverable_id}: ` : ''}{d.name}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {formatDeliverableOwner(d.owner)} · {d.deadline || d.target_date || 'Not specified'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-slate-400">No deliverables reported.</p>
                  )}
                </div>

                {reportData.scopeSummary.teamResponsibilities.length > 0 && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Assigned Responsibilities ({reportData.scopeSummary.teamResponsibilities.length})
                      </h3>
                      {reportData.scopeSummary.teamResponsibilities.length > 4 && (
                        <button
                          type="button"
                          onClick={() => setShowAllResponsibilities((v) => !v)}
                          className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                        >
                          {showAllResponsibilities
                            ? 'Show fewer'
                            : `Showing 4 of ${reportData.scopeSummary.teamResponsibilities.length} · View all`}
                        </button>
                      )}
                    </div>
                    <ul className="space-y-1 text-xs text-slate-600">
                      {(showAllResponsibilities
                        ? reportData.scopeSummary.teamResponsibilities
                        : reportData.scopeSummary.teamResponsibilities.slice(0, 4)
                      ).map((resp, idx) => (
                        <li key={idx}>• {formatResponsibilityEntry(resp).displayText}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : (
              <EmptyState>Run an analysis to view extracted scope, deliverables, and responsibilities.</EmptyState>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <ListChecks className="h-4 w-4 text-indigo-600" />
                Milestones &amp; Target Dates
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Milestones, explicit target dates, owners, and documented statuses.
              </p>
            </div>
            <NavigationLink onClick={() => onNavigate('scope')} className="text-xs">
              View milestones
            </NavigationLink>
          </div>
          <div className="p-5">
            {reportData.milestones?.length > 0 ? (
              <div className="space-y-2">
                {reportData.milestones.map((m, idx) => {
                  const sourceNames = Array.isArray(m.evidence)
                    ? [...new Set(m.evidence.map((e) => e?.filename).filter(Boolean))]
                    : [];
                  return (
                    <div
                      key={m.milestone_id || idx}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/50 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-800">
                          {m.milestone_id ? `${m.milestone_id}: ` : ''}{m.name}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Target: <span className="font-mono">{m.target_date || 'Not specified'}</span> · Owner: {m.owner && m.owner !== 'Unknown' ? m.owner : 'Not specified'}
                        </p>
                        {sourceNames.length > 0 && (
                          <p className="text-[10px] text-slate-400 font-mono mt-0.5 truncate" title={sourceNames.join(', ')}>
                            Sources: {sourceNames.join(', ')}
                          </p>
                        )}
                      </div>
                      <Badge variant={m.status || 'Pending'} size="xs">
                        {m.status || 'Not specified'}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState>
                {reportData.milestones
                  ? 'Not specified in the analyzed source document(s).'
                  : 'Run an analysis to view milestones, target dates, and statuses.'}
              </EmptyState>
            )}
          </div>
        </div>
      </section>

    </div>
  );
}
