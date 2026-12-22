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
import PortfolioOverviewPanel from '../components/PortfolioOverviewPanel';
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
      className={`inline-flex items-center gap-1 font-semibold text-[#147D70] transition hover:text-[#10665B] cursor-pointer ${className}`}
    >
      {children}
      <ChevronRight className="h-3.5 w-3.5" />
    </button>
  );
}

function EmptyState({ children }) {
  return (
    <div className="rounded-lg border border-dashed border-[#DCE1DA] bg-[#F9FAF8] px-4 py-6 text-center text-sm text-[#334155]">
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
  selectedScope = 'prj-ecap-2026-00',
  activeProjectId = 'prj-ecap-2026-00',
  projects = [],
  portfolioSummary = null,
  portfolioLoading = false,
  analyzingPortfolio = false,
  onSelectScope,
  onAnalyzePortfolio,
}) {
  const [showAllObjectives, setShowAllObjectives] = useState(false);
  const [showAllInScope, setShowAllInScope] = useState(false);
  const [showAllOutOfScope, setShowAllOutOfScope] = useState(false);
  const [showAllDeliverables, setShowAllDeliverables] = useState(false);
  const [showAllResponsibilities, setShowAllResponsibilities] = useState(false);

  if (selectedScope === '__portfolio__') {
    return (
      <div className="space-y-5" data-testid="overview-dashboard">
        <PortfolioOverviewPanel
          portfolioSummary={portfolioSummary}
          loading={portfolioLoading}
          analyzingPortfolio={analyzingPortfolio}
          onSelectProject={(projectId) => onSelectScope?.(projectId)}
          onAnalyzePortfolio={onAnalyzePortfolio}
          onOpenAssistant={onOpenAssistant}
        />
      </div>
    );
  }

  const activeProjectMeta = projects.find((p) => p.project_id === activeProjectId) || null;
  const effectiveRagStatus = activeProjectMeta
    ? {
        status: ragStatus?.status || 'ready',
        indexed_documents: activeProjectMeta.document_count,
        indexed_chunks: activeProjectMeta.chunk_count,
        last_updated_at: activeProjectMeta.last_indexed_at || null,
        is_outdated: Boolean(activeProjectMeta.is_outdated),
      }
    : ragStatus;

  const reportData = getDashboardReportData(latestReport);
  const outdatedInfo = checkAnalysisOutdated(latestReport, effectiveRagStatus, sessionKnowledgeDirty);
  const healthStyle = getClassificationStyle(reportData.healthClassification);
  const riskCount = reportData.risks?.length ?? null;
  const blockerCount = reportData.activeBlockers?.length ?? null;
  const documentChunks =
    typeof effectiveRagStatus?.indexed_chunks === 'number' && Number.isFinite(effectiveRagStatus.indexed_chunks)
      ? effectiveRagStatus.indexed_chunks
      : null;
  const documentCount =
    typeof effectiveRagStatus?.indexed_documents === 'number' && Number.isFinite(effectiveRagStatus.indexed_documents)
      ? effectiveRagStatus.indexed_documents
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
  const pendingActionCounts = reportData.actionStatusCounts?.pending ?? reportData.pendingActionCount;
  const inProgressActionCount = reportData.actionStatusCounts?.inProgress ?? 0;
  const actionSubtext =
    reportData.pendingActionCount !== null
      ? inProgressActionCount > 0
        ? `${pendingActionCounts} pending · ${inProgressActionCount} in progress`
        : `${pendingActionCounts} pending`
      : reportData.hasReport
      ? 'Status unavailable'
      : 'No actions yet';
  const healthValue =
    reportData.healthScore !== null ? `${Math.round(reportData.healthScore)}/100` : '—';
  const projectName = reportData.projectName || activeProjectMeta?.project_name || null;

  return (
    <div className="space-y-5" data-testid="overview-dashboard">
      <section className="overflow-hidden rounded-lg border border-[#DCE1DA] bg-white shadow-sm">
        <div className="grid grid-cols-1 xl:grid-cols-12">
          {/* Executive Brief Left */}
          <div className="min-w-0 p-5 sm:p-6 xl:col-span-8 flex flex-col justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#147D70]">
                  <span className="h-2 w-2 rounded-xs bg-[#147D70]" />
                  Project intelligence
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {projectName && (
                    <p className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-[#DCE1DA] bg-[#F9FAF8] px-3 py-1 text-xs font-bold text-[#172638]">
                      <Target className="h-3.5 w-3.5 shrink-0 text-[#147D70]" />
                      <span className="truncate">{projectName}</span>
                    </p>
                  )}
                  {projects.length > 1 && typeof onSelectScope === 'function' && (
                    <button
                      type="button"
                      onClick={() => onSelectScope('__portfolio__')}
                      className="inline-flex items-center gap-1 rounded-md border border-[#A7D7BE] bg-[#E7F4F2] px-2.5 py-1 text-xs font-semibold text-[#0F5D53] hover:bg-[#D5ECE8] transition cursor-pointer"
                    >
                      Portfolio ({projects.length})
                    </button>
                  )}
                </div>
              </div>
              <h2 className="mt-2 text-xl font-extrabold tracking-tight text-[#172638] sm:text-2xl">
                AI-Driven Project Risk &amp; Delivery Advisor
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-[#1E293B]">
                {buildOverviewSummaryText(latestReport, reportData) ||
                  'Analyze project documents to understand scope, delivery risks, blockers, and project health.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#DCE1DA]">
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

          {/* Navy Command Action Strip Right */}
          <div className="bg-[#172638] text-white p-5 sm:p-6 xl:col-span-4 border-t xl:border-t-0 xl:border-l border-white/15 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-3.5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#CBD5E1] block">
                  Command Posture
                </span>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-2xl font-extrabold tracking-tight tabular-nums text-white">
                    {healthValue}
                  </span>
                  <span className="text-xs font-semibold text-[#E2E8F0]">
                    {reportData.healthClassification || (latestReport ? 'Assessed' : 'Unassessed')}
                  </span>
                </div>
              </div>
              {reportData.healthClassification && (
                <Badge variant={reportData.healthClassification} size="sm">
                  {reportData.healthClassification}
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => onNavigate('orchestrator')}
                className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md bg-[#147D70] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#10665B] focus:outline-none focus:ring-2 focus:ring-[#2DB8A6] cursor-pointer"
              >
                <Bot className="h-4 w-4" />
                Run Complete AI Analysis
              </button>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('upload')}
                  className="flex-1 min-w-[125px] inline-flex items-center justify-center gap-1.5 rounded-md border border-white/20 bg-[#1F344D] px-2.5 py-2 text-xs font-semibold text-white transition hover:bg-[#27405D] cursor-pointer whitespace-nowrap"
                >
                  <UploadCloud className="h-3.5 w-3.5 shrink-0 text-[#5FC7B8]" />
                  <span>Upload Document</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenAssistant}
                  className="flex-1 min-w-[125px] inline-flex items-center justify-center gap-1.5 rounded-md border border-white/20 bg-[#1F344D] px-2.5 py-2 text-xs font-semibold text-white transition hover:bg-[#27405D] cursor-pointer whitespace-nowrap"
                >
                  <Activity className="h-3.5 w-3.5 shrink-0 text-[#5FC7B8]" />
                  <span>Open Project Q&amp;A</span>
                </button>
                {typeof onRefresh === 'function' && (
                  <button
                    type="button"
                    onClick={onRefresh}
                    disabled={isRefreshing}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/20 bg-[#1F344D] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#27405D] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    title="Refresh live service status and latest analysis"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 shrink-0 text-[#5FC7B8] ${isRefreshing ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {latestReportLoading && !latestReport && (
        <section
          data-testid="overview-loading-state"
          className="flex items-center justify-between gap-3 rounded-lg border border-[#A7D7BE] bg-[#ECF5F0] px-5 py-3 text-sm text-[#0F5D53]"
        >
          <div className="flex items-center gap-2.5">
            <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-[#147D70]" />
            <div>
              <p className="font-bold">Loading latest project intelligence report...</p>
              <p className="text-xs text-[#1E5C40]">Synchronizing persisted analysis and knowledge base metrics.</p>
            </div>
          </div>
        </section>
      )}

      {latestReportError && (
        <section
          data-testid="latest-report-error-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E8AEAA] bg-[#FDF1F0] px-5 py-3 text-sm text-[#991B1B]"
        >
          <div className="flex items-start gap-2.5">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
            <div>
              <p className="font-bold">Could not load latest analysis report</p>
              <p className="text-xs text-[#7F1D1D]">{latestReportError}</p>
            </div>
          </div>
          {typeof onRefresh === 'function' && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#DC2626] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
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
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E6C78A] bg-[#FDF6EA] px-5 py-3 text-sm text-[#8F5D0D]"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
            <div>
              <p className="font-bold">Partial analysis completed with agent warnings</p>
              {reportData.partialFailures.length > 0 ? (
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-[#78350F]">
                  {reportData.partialFailures.map((detail, idx) => (
                    <li key={idx}>{detail}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[#78350F]">
                  One or more specialized agents reported partial failures; available intelligence is shown below.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('health_intelligence')}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D97706] bg-white px-3 py-1.5 text-xs font-semibold text-[#8F5D0D] transition hover:bg-[#FEF3C7] cursor-pointer"
          >
            Inspect Analysis
          </button>
        </section>
      )}

      {outdatedInfo.isOutdated && (
        <section
          data-testid="analysis-outdated-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E6C78A] bg-[#FDF6EA] px-5 py-3 text-sm text-[#8F5D0D]"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
            <div>
              <p className="font-bold">Latest analysis may be outdated</p>
              <p className="text-xs text-[#78350F]">{outdatedInfo.reason}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('orchestrator')}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#D97706] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#B45309] cursor-pointer"
          >
            <Bot className="h-3.5 w-3.5" />
            Re-run Analysis
          </button>
        </section>
      )}

      <section aria-label="Key project performance indicators">
        <div className="mb-2.5 flex items-end justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-[0.06em] text-[#172638]">Key performance indicators</h2>
            <p className="mt-0.5 text-xs text-[#334155]">
              Values come from the latest analysis and live service status.
            </p>
          </div>
          {latestReport && (
            <span className="hidden items-center gap-1.5 text-xs text-[#059669] font-semibold sm:inline-flex">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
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
            color={healthStyle.label === 'Healthy' ? 'emerald' : healthStyle.label === 'Needs Attention' ? 'amber' : healthStyle.label === 'At Risk' || healthStyle.label === 'Critical' ? 'rose' : 'teal'}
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
            color={ragError ? 'amber' : 'teal'}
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
        className="rounded-lg border border-[#DCE1DA] bg-white shadow-sm"
        aria-label="Top risks"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE1DA] px-5 py-3.5 bg-[#F9FAF8]">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-[0.04em] text-[#172638]">Top risks</h2>
            <p className="mt-0.5 text-xs text-[#334155]">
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
            <table
              data-testid="risk-register-table"
              className="w-full min-w-[1180px] table-fixed text-left text-[13px]"
            >
              <colgroup>
                <col className="w-[96px]" />
                <col className="w-[220px]" />
                <col className="w-[100px]" />
                <col className="w-[90px]" />
                <col className="w-[118px]" />
                <col className="w-[136px]" />
                <col className="w-[260px]" />
                <col className="w-[160px]" />
              </colgroup>
              <thead className="bg-[#EFF2EE] text-xs uppercase tracking-wide text-[#1E293B] border-b border-[#DCE1DA]">
                <tr>
                  <th className="whitespace-nowrap px-3.5 py-3 font-bold">Risk ID</th>
                  <th className="whitespace-nowrap px-3.5 py-3 font-bold">Risk</th>
                  <th className="whitespace-nowrap px-3.5 py-3 font-bold">Category</th>
                  <th className="whitespace-nowrap px-3.5 py-3 font-bold">Severity</th>
                  <th className="whitespace-nowrap px-3.5 py-3 font-bold">P×I Score</th>
                  <th className="whitespace-nowrap px-3.5 py-3 font-bold">Owner</th>
                  <th className="whitespace-nowrap px-3.5 py-3 font-bold">Description</th>
                  <th className="whitespace-nowrap px-3.5 py-3 font-bold">Source Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE1DA]">
                {sortedRisks.slice(0, 5).map((risk, index) => {
                  const sourceFiles = Array.isArray(risk.merged_sources) && risk.merged_sources.length > 0
                    ? risk.merged_sources
                    : Array.isArray(risk.supporting_evidence)
                    ? [...new Set(risk.supporting_evidence.map((e) => e?.filename).filter(Boolean))]
                    : [];
                  const hasPI =
                    typeof risk.probability === 'number' &&
                    Number.isFinite(risk.probability) &&
                    typeof risk.impact === 'number' &&
                    Number.isFinite(risk.impact);
                  const numericScore =
                    typeof risk.risk_score === 'number' && Number.isFinite(risk.risk_score)
                      ? risk.risk_score
                      : hasPI
                      ? risk.probability * risk.impact
                      : null;
                  return (
                    <tr key={risk.risk_id || risk.id || `${risk.title || 'risk'}-${index}`} className="align-top hover:bg-[#F9FAF8] transition-colors">
                      <td className="whitespace-nowrap px-3.5 py-3 text-xs font-mono font-bold text-[#147D70]">
                        <div>{risk.risk_id || risk.id || '—'}</div>
                        {Array.isArray(risk.related_blocker_ids) && risk.related_blocker_ids.length > 0 && (
                          <div className="mt-0.5 whitespace-normal text-[10px] font-semibold text-[#A83832]">
                            Linked: {risk.related_blocker_ids.join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-3 font-semibold leading-5 text-[#172638] break-words">
                        {risk.title || '—'}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-3 text-xs font-medium text-[#334155]">
                        {risk.category || '—'}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-3">
                        {risk.severity ? (
                          <Badge variant={risk.severity} size="xs">{risk.severity}</Badge>
                        ) : (
                          <span className="text-xs text-[#475569]">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-3 font-mono text-xs tabular-nums text-[#1E293B]">
                        {hasPI ? (
                          <span title={`Probability ${risk.probability} × Impact ${risk.impact}`}>
                            {risk.probability} × {risk.impact} = <strong className="text-[#172638]">{numericScore}</strong>
                          </span>
                        ) : numericScore !== null ? (
                          <span>Score <strong className="text-[#172638]">{numericScore}</strong></span>
                        ) : (
                          <span className="text-[#475569]">—</span>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-xs font-medium leading-5 text-[#1E293B] break-words">
                        {risk.owner || risk.assigned_owner || 'Not specified'}
                      </td>
                      <td className="px-3.5 py-3 text-[13px] leading-5 text-[#1E293B] break-words">
                        {risk.description || '—'}
                      </td>
                      <td className="px-3.5 py-3 text-xs font-mono leading-5 text-[#334155]">
                        {sourceFiles.length > 0 ? (
                          <div className="space-y-1">
                            {sourceFiles.map((file) => (
                              <div key={file} className="break-words [overflow-wrap:anywhere]">
                                {file}
                              </div>
                            ))}
                          </div>
                        ) : (
                          '—'
                        )}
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

      <section className="rounded-lg border border-[#DCE1DA] bg-white shadow-sm" aria-label="Blockers and action items">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE1DA] px-5 py-3.5 bg-[#F9FAF8]">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-[0.04em] text-[#172638]">Blockers &amp; action items</h2>
            <p className="mt-0.5 text-xs text-[#334155]">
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
                    {typeof reportData.unassignedActionsCount === 'number' && (
                      <Badge variant={reportData.unassignedActionsCount > 0 ? 'warning' : 'Completed'} size="xs">
                        Unassigned Actions: {reportData.unassignedActionsCount}
                      </Badge>
                    )}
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
            <table className="w-full min-w-[700px] text-left text-[13px]">
              <thead className="bg-[#EFF2EE] text-xs uppercase tracking-wide text-[#1E293B] border-b border-[#DCE1DA]">
                <tr>
                  <th className="px-5 py-3 font-bold">Blocker ID</th>
                  <th className="px-5 py-3 font-bold">Description</th>
                  <th className="px-5 py-3 font-bold">Owner</th>
                  <th className="px-5 py-3 font-bold">Severity</th>
                  <th className="px-5 py-3 font-bold">Status</th>
                  <th className="px-5 py-3 font-bold">Source Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE1DA]">
                {reportData.activeBlockers.slice(0, 5).map((blocker, index) => {
                  const blockerSources = Array.isArray(blocker.supporting_evidence)
                    ? [...new Set(blocker.supporting_evidence.map((e) => e?.filename).filter(Boolean))]
                    : Array.isArray(blocker.evidence)
                    ? [...new Set(blocker.evidence.map((e) => e?.filename).filter(Boolean))]
                    : [];
                  const linkedRisks = Array.isArray(blocker.related_risk_ids) && blocker.related_risk_ids.length > 0
                    ? blocker.related_risk_ids
                    : blocker.related_risk_id
                    ? [blocker.related_risk_id]
                    : [];
                  return (
                  <tr key={blocker.blocker_id || blocker.id || index} className="align-top hover:bg-[#F9FAF8] transition-colors">
                    <td className="whitespace-nowrap px-5 py-3 text-xs font-mono font-bold text-[#A83832]">
                      <div>{blocker.blocker_id || blocker.id || '—'}</div>
                      {linkedRisks.length > 0 && (
                        <div className="mt-0.5 text-[10px] font-semibold text-[#147D70]">
                          Linked: {linkedRisks.join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="max-w-md px-5 py-3">
                      <p className="font-semibold text-[#172638]">
                        {blocker.title || blocker.description || '—'}
                      </p>
                      {blocker.title && blocker.description && (
                        <p className="mt-0.5 line-clamp-2 text-xs text-[#334155]">
                          {blocker.description}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-xs font-medium text-[#1E293B]">
                      {blocker.owner || blocker.assigned_owner || '—'}
                    </td>
                    <td className="px-5 py-3">
                      {blocker.severity ? (
                        <Badge variant={blocker.severity} size="xs">{blocker.severity}</Badge>
                      ) : (
                        <span className="text-xs text-[#475569]">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      {blocker.status ? (
                        <Badge variant={blocker.status} size="xs">{blocker.status}</Badge>
                      ) : (
                        <span className="text-xs text-[#475569]">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-xs font-mono text-[#334155]">
                      {blockerSources.length > 0 ? blockerSources.join(', ') : '—'}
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
              {reportData.activeBlockers
                ? 'No active blockers were reported.'
                : latestReport
                ? 'Blocker data is not included in the latest report.'
                : 'Run an analysis to view blockers and their owners.'}
            </EmptyState>
          </div>
        )}
        {reportData.pendingDecisions?.length > 0 && (
          <div className="border-t border-[#DCE1DA] bg-[#FDF6EA]/60 px-5 py-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#8F5D0D] mb-2">
              Pending Decisions ({reportData.pendingDecisions.length})
            </h3>
            <ul className="space-y-1.5 text-[13px] text-[#1E293B]">
              {reportData.pendingDecisions.slice(0, 4).map((dec, idx) => (
                <li key={dec.decision_id || idx} className="flex flex-wrap items-baseline justify-between gap-2">
                  <span>
                    <strong className="font-mono text-[#172638]">{dec.decision_id || `DEC-${idx + 1}`}:</strong>{' '}
                    {dec.description || dec.decision}
                  </span>
                  <span className="text-xs text-[#334155]">
                    Decision Maker: {dec.decision_maker || 'Not specified'} · Deadline: {dec.deadline || 'Not specified'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-label="Scope and milestone summary">
        <div className="rounded-lg border border-[#DCE1DA] bg-white shadow-sm">
          <div className="flex items-start justify-between gap-3 border-b border-[#DCE1DA] px-5 py-3.5 bg-[#F9FAF8]">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.04em] text-[#172638]">
                <FileCheck2 className="h-4 w-4 text-[#147D70]" />
                Scope &amp; Deliverables
              </h2>
              <p className="mt-0.5 text-xs text-[#334155]">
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
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#334155]">
                      Objectives ({reportData.scopeSummary.objectives.length})
                    </h3>
                    {reportData.scopeSummary.objectives.length > 4 && (
                      <button
                        type="button"
                        onClick={() => setShowAllObjectives((v) => !v)}
                        className="text-xs font-semibold text-[#147D70] hover:text-[#10665B] cursor-pointer"
                      >
                        {showAllObjectives
                          ? 'Show fewer'
                          : `Showing 4 of ${reportData.scopeSummary.objectives.length} · View all`}
                      </button>
                    )}
                  </div>
                  {reportData.scopeSummary.objectives.length > 0 ? (
                    <ul className="list-disc pl-4 space-y-1 text-[13px] text-[#1E293B]">
                      {(showAllObjectives
                        ? reportData.scopeSummary.objectives
                        : reportData.scopeSummary.objectives.slice(0, 4)
                      ).map((obj, idx) => (
                        <li key={idx}>{obj}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#475569]">Not specified in the analyzed source document(s).</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-md border border-[#A7D7BE] bg-[#ECF5F0]/70 p-3">
                    <div className="flex items-center justify-between gap-2 font-bold text-[#1E5C40] mb-1.5">
                      <span>In-Scope ({reportData.scopeSummary.inScope.length})</span>
                      {reportData.scopeSummary.inScope.length > 3 && (
                        <button
                          type="button"
                          onClick={() => setShowAllInScope((v) => !v)}
                          className="text-[11px] font-semibold text-[#147D70] hover:underline cursor-pointer"
                        >
                          {showAllInScope ? 'Show fewer' : `View all ${reportData.scopeSummary.inScope.length}`}
                        </button>
                      )}
                    </div>
                    {reportData.scopeSummary.inScope.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-1 text-[#1E293B]">
                        {(showAllInScope
                          ? reportData.scopeSummary.inScope
                          : reportData.scopeSummary.inScope.slice(0, 3)
                        ).map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[#475569]">Not specified</p>
                    )}
                  </div>
                  <div className="rounded-md border border-[#DCE1DA] bg-[#F9FAF8] p-3">
                    <div className="flex items-center justify-between gap-2 font-bold text-[#172638] mb-1.5">
                      <span>Out-of-Scope ({reportData.scopeSummary.outOfScope.length})</span>
                      {reportData.scopeSummary.outOfScope.length > 3 && (
                        <button
                          type="button"
                          onClick={() => setShowAllOutOfScope((v) => !v)}
                          className="text-[11px] font-semibold text-[#147D70] hover:underline cursor-pointer"
                        >
                          {showAllOutOfScope ? 'Show fewer' : `View all ${reportData.scopeSummary.outOfScope.length}`}
                        </button>
                      )}
                    </div>
                    {reportData.scopeSummary.outOfScope.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-1 text-[#334155]">
                        {(showAllOutOfScope
                          ? reportData.scopeSummary.outOfScope
                          : reportData.scopeSummary.outOfScope.slice(0, 3)
                        ).map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[#475569]">Not specified</p>
                    )}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#334155]">
                      Deliverables ({reportData.scopeSummary.deliverables.length})
                    </h3>
                    {reportData.scopeSummary.deliverables.length > 5 && (
                      <button
                        type="button"
                        onClick={() => setShowAllDeliverables((v) => !v)}
                        className="text-xs font-semibold text-[#147D70] hover:text-[#10665B] cursor-pointer"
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
                        <li key={d.deliverable_id || idx} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#DCE1DA] bg-[#F9FAF8] px-3 py-2">
                          <span className="font-semibold text-[#172638]">
                            {d.deliverable_id ? `${d.deliverable_id}: ` : ''}{d.name}
                          </span>
                          <span className="text-xs text-[#334155] tabular-nums">
                            {formatDeliverableOwner(d.owner)} · {d.deadline || d.target_date || 'Not specified'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#475569]">No deliverables reported.</p>
                  )}
                </div>

                {reportData.scopeSummary.teamResponsibilities.length > 0 && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#334155]">
                        Assigned Responsibilities ({reportData.scopeSummary.teamResponsibilities.length})
                      </h3>
                      {reportData.scopeSummary.teamResponsibilities.length > 4 && (
                        <button
                          type="button"
                          onClick={() => setShowAllResponsibilities((v) => !v)}
                          className="text-xs font-semibold text-[#147D70] hover:text-[#10665B] cursor-pointer"
                        >
                          {showAllResponsibilities
                            ? 'Show fewer'
                            : `Showing 4 of ${reportData.scopeSummary.teamResponsibilities.length} · View all`}
                        </button>
                      )}
                    </div>
                    <ul className="space-y-1 text-[13px] text-[#1E293B]">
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

        <div className="rounded-lg border border-[#DCE1DA] bg-white shadow-sm">
          <div className="flex items-start justify-between gap-3 border-b border-[#DCE1DA] px-5 py-3.5 bg-[#F9FAF8]">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.04em] text-[#172638]">
                <ListChecks className="h-4 w-4 text-[#147D70]" />
                Milestones &amp; Target Dates
              </h2>
              <p className="mt-0.5 text-xs text-[#334155]">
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
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#DCE1DA] bg-[#F9FAF8] px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#172638] text-[13px]">
                          {m.milestone_id ? `${m.milestone_id}: ` : ''}{m.name}
                        </p>
                        <p className="text-xs text-[#334155] mt-0.5 tabular-nums">
                          Target: <span className="font-mono text-[#147D70]">{m.target_date || 'Not specified'}</span> · Owner: {m.owner && m.owner !== 'Unknown' ? m.owner : 'Not specified'}
                        </p>
                        {sourceNames.length > 0 && (
                          <p className="text-[11px] text-[#475569] font-mono mt-0.5 truncate" title={sourceNames.join(', ')}>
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
