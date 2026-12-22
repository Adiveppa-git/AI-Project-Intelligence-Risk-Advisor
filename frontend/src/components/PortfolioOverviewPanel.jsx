import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Building2,
  Database,
  FolderKanban,
  Layers,
  ListChecks,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import Badge from './Badge';
import StatCard from './StatCard';
import { getClassificationStyle } from '../utils/healthBreakdownUtils';

const SEVERITY_ORDER = ['Critical', 'High', 'Medium', 'Low'];

const SEVERITY_COLORS = {
  Critical: '#DC2626',
  High: '#EA580C',
  Medium: '#D97706',
  Low: '#2563EB',
};

export default function PortfolioOverviewPanel({
  portfolioSummary,
  loading = false,
  analyzingPortfolio = false,
  onSelectProject,
  onAnalyzePortfolio,
  onOpenAssistant,
}) {
  if (loading && !portfolioSummary) {
    return (
      <div
        data-testid="portfolio-loading-state"
        className="rounded-lg border border-[#A7D7BE] bg-[#ECF5F0] px-5 py-4 text-sm text-[#0F5D53] flex items-center gap-2.5"
      >
        <RefreshCw className="h-4 w-4 animate-spin text-[#147D70]" />
        <span className="font-semibold">Loading enterprise portfolio metrics...</span>
      </div>
    );
  }

  if (!portfolioSummary) {
    return (
      <div
        data-testid="portfolio-empty-state"
        className="rounded-lg border border-dashed border-[#DCE1DA] bg-white px-6 py-8 text-center text-sm text-[#334155]"
      >
        Portfolio summary is currently unavailable. Please ensure the FastAPI backend is online.
      </div>
    );
  }

  const projects = Array.isArray(portfolioSummary.projects) ? portfolioSummary.projects : [];
  const totalRisks = portfolioSummary.total_risks || 0;
  const sevDist = portfolioSummary.risk_severity_distribution || {};
  const catDist = portfolioSummary.risk_category_distribution || {};
  const healthDist = portfolioSummary.health_distribution || {};
  const maxCatCount = Math.max(1, ...Object.values(catDist).map((v) => Number(v) || 0));

  return (
    <div className="space-y-5" data-testid="portfolio-overview-panel">
      {/* Executive Portfolio Command Header */}
      <section className="overflow-hidden rounded-lg border border-[#DCE1DA] bg-white shadow-sm">
        <div className="grid grid-cols-1 xl:grid-cols-12">
          <div className="p-5 sm:p-6 xl:col-span-8 flex flex-col justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#147D70]">
                <span className="h-2 w-2 rounded-xs bg-[#147D70]" />
                Multi-Project Enterprise Portfolio
              </p>
              <h2 className="mt-2 text-xl font-extrabold tracking-tight text-[#172638] sm:text-2xl">
                Enterprise Portfolio Intelligence &amp; Risk Comparison
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-[#1E293B]">
                Monitoring <strong className="text-[#172638]">{portfolioSummary.indexed_projects_count}</strong> indexed enterprise projects (
                <strong className="text-[#172638]">{portfolioSummary.analyzed_projects_count}</strong> analyzed,{' '}
                <strong className="text-[#172638]">{portfolioSummary.unanalyzed_projects_count}</strong> unanalyzed) across{' '}
                <strong className="text-[#172638]">{portfolioSummary.total_documents}</strong> documents and{' '}
                <strong className="text-[#172638]">{portfolioSummary.total_chunks}</strong> ChromaDB chunks.
                Each project runs isolated retrieval and multi-agent scoring without cross-project evidence mixing.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#DCE1DA]">
              <Badge variant="Healthy" size="sm">
                Healthy: {healthDist.Healthy || 0}
              </Badge>
              <Badge variant="Needs Attention" size="sm">
                Needs Attention: {healthDist['Needs Attention'] || 0}
              </Badge>
              <Badge variant="At Risk" size="sm">
                At Risk: {healthDist['At Risk'] || 0}
              </Badge>
              <Badge variant="Critical" size="sm">
                Critical: {healthDist.Critical || 0}
              </Badge>
              {(healthDist['Not Analyzed'] || 0) > 0 && (
                <Badge variant="secondary" size="sm">
                  Not Analyzed: {healthDist['Not Analyzed']}
                </Badge>
              )}
            </div>
          </div>

          <div className="bg-[#172638] text-white p-5 sm:p-6 xl:col-span-4 border-t xl:border-t-0 xl:border-l border-white/15 flex flex-col justify-between gap-4">
            <div className="border-b border-white/15 pb-3.5">
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#CBD5E1] block">
                Portfolio Average Health
              </span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-extrabold tracking-tight tabular-nums text-white">
                  {portfolioSummary.average_health_score !== null && portfolioSummary.average_health_score !== undefined
                    ? `${portfolioSummary.average_health_score}/100`
                    : '—'}
                </span>
                <span className="text-xs font-semibold text-[#CBD5E1]">
                  across {portfolioSummary.analyzed_projects_count} analyzed project{portfolioSummary.analyzed_projects_count === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {typeof onAnalyzePortfolio === 'function' && (
                <button
                  type="button"
                  onClick={onAnalyzePortfolio}
                  disabled={analyzingPortfolio || portfolioSummary.indexed_projects_count === 0}
                  className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md bg-[#147D70] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#10665B] disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`h-4 w-4 ${analyzingPortfolio ? 'animate-spin' : ''}`} />
                  <span>{analyzingPortfolio ? 'Analyzing Portfolio...' : 'Refresh All Project Analyses'}</span>
                </button>
              )}
              {typeof onOpenAssistant === 'function' && (
                <button
                  type="button"
                  onClick={onOpenAssistant}
                  className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md border border-white/20 bg-[#1F344D] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#27405D] cursor-pointer"
                >
                  <Bot className="h-4 w-4 text-[#5FC7B8]" />
                  <span>Ask Portfolio Q&amp;A</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Portfolio KPI Strip */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          title="Portfolio Projects"
          value={String(portfolioSummary.total_projects || 0)}
          subtext={`${portfolioSummary.analyzed_projects_count} analyzed · ${portfolioSummary.indexed_projects_count} indexed`}
          icon={FolderKanban}
          color="teal"
        />
        <StatCard
          title="Average Health Score"
          value={
            portfolioSummary.average_health_score !== null && portfolioSummary.average_health_score !== undefined
              ? `${portfolioSummary.average_health_score}/100`
              : '—'
          }
          subtext="Computed strictly from analyzed projects"
          icon={Activity}
          color="emerald"
        />
        <StatCard
          title="Portfolio Risks"
          value={String(totalRisks)}
          subtext={`${sevDist.Critical || 0} critical · ${sevDist.High || 0} high`}
          icon={AlertTriangle}
          color="amber"
        />
        <StatCard
          title="Active Blockers"
          value={String(portfolioSummary.total_active_blockers || 0)}
          subtext="Summed across analyzed projects"
          icon={ShieldAlert}
          color="rose"
        />
        <StatCard
          title="Portfolio Milestones"
          value={String(portfolioSummary.total_milestones || 0)}
          subtext={`${portfolioSummary.total_overdue_milestones || 0} overdue`}
          icon={ListChecks}
          color="blue"
        />
      </section>

      {/* Project Comparison Cards */}
      <section className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-[0.06em] text-[#172638]">
              Project-by-Project Health &amp; Delivery Posture
            </h3>
            <p className="mt-0.5 text-xs text-[#334155]">
              Select any project card to switch the entire workspace into that project&apos;s isolated dashboard, documents, agents, and Q&amp;A.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {projects.map((proj) => {
            const healthStyle = getClassificationStyle(proj.analyzed ? proj.project_health : null);
            return (
              <div
                key={proj.project_id}
                data-testid={`portfolio-project-card-${proj.project_id}`}
                className="rounded-lg border border-[#DCE1DA] bg-white p-4 shadow-sm hover:border-[#147D70]/60 transition flex flex-col justify-between gap-3.5"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {proj.domain && (
                          <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#147D70]">
                            {proj.domain}
                          </span>
                        )}
                        <span className="text-[11px] font-mono text-[#475569]">
                          · {proj.project_id}
                        </span>
                      </div>
                      <h4 className="mt-1 text-[15px] font-bold text-[#172638] leading-snug">
                        {proj.project_name}
                      </h4>
                      {proj.organization && (
                        <p className="mt-0.5 text-xs text-[#475569] flex items-center gap-1">
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                          <span className="truncate">{proj.organization}</span>
                        </p>
                      )}
                    </div>
                    <Badge
                      variant={proj.analyzed ? proj.project_health : 'secondary'}
                      size="xs"
                    >
                      {proj.project_health || 'Not Analyzed'}
                    </Badge>
                  </div>

                  {/* Health Score + Dimensions */}
                  <div className="rounded-md border border-[#DCE1DA] bg-[#F9FAF8] p-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-[#334155]">Health Score</span>
                      <span
                        className="text-lg font-extrabold tabular-nums"
                        style={{ color: proj.analyzed ? healthStyle.textColor || '#172638' : '#475569' }}
                      >
                        {proj.analyzed && proj.overall_health_score !== null
                          ? `${proj.overall_health_score}/100`
                          : 'Not Analyzed'}
                      </span>
                    </div>
                    {proj.analyzed && (
                      <div className="mt-2 grid grid-cols-3 gap-2 pt-2 border-t border-[#DCE1DA] text-[11px] text-[#334155] tabular-nums">
                        <div>
                          <span className="block text-[10px] text-[#64748B]">Scope</span>
                          <span className="font-bold text-[#172638]">{proj.scope_clarity_score ?? '—'}/100</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-[#64748B]">Timeline</span>
                          <span className="font-bold text-[#172638]">{proj.timeline_risk_score ?? '—'}/100</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-[#64748B]">Blocker</span>
                          <span className="font-bold text-[#172638]">{proj.blocker_impact_score ?? '—'}/100</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Metrics Grid */}
                  <div className="grid grid-cols-4 gap-2 text-center text-xs">
                    <div className="rounded border border-[#DCE1DA] bg-[#F9FAF8] py-1.5 px-1">
                      <span className="block text-[10px] text-[#475569]">Docs</span>
                      <span className="font-bold text-[#172638] tabular-nums">{proj.document_count}</span>
                    </div>
                    <div className="rounded border border-[#DCE1DA] bg-[#F9FAF8] py-1.5 px-1">
                      <span className="block text-[10px] text-[#475569]">Risks</span>
                      <span className="font-bold text-[#172638] tabular-nums">
                        {proj.analyzed ? proj.risk_count : '—'}
                      </span>
                    </div>
                    <div className="rounded border border-[#DCE1DA] bg-[#F9FAF8] py-1.5 px-1">
                      <span className="block text-[10px] text-[#475569]">Blockers</span>
                      <span className="font-bold text-[#172638] tabular-nums">
                        {proj.analyzed ? proj.active_blocker_count : '—'}
                      </span>
                    </div>
                    <div className="rounded border border-[#DCE1DA] bg-[#F9FAF8] py-1.5 px-1">
                      <span className="block text-[10px] text-[#475569]">Milestones</span>
                      <span className="font-bold text-[#172638] tabular-nums">
                        {proj.analyzed ? proj.milestone_count : '—'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#DCE1DA]">
                  <span className="text-[11px] font-mono text-[#475569] inline-flex items-center gap-1 tabular-nums">
                    <Database className="h-3 w-3 text-[#147D70]" />
                    {proj.chunk_count} chunks
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectProject?.(proj.project_id)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#147D70] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#10665B] transition cursor-pointer"
                  >
                    <span>Open Project</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Portfolio Risk Comparison Bars */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border border-[#DCE1DA] bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold uppercase tracking-[0.04em] text-[#172638] flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#D97706]" />
            Portfolio Risk Severity Distribution
          </h3>
          <p className="mt-0.5 text-xs text-[#334155]">
            Aggregated across {portfolioSummary.analyzed_projects_count} analyzed projects.
          </p>
          <div className="mt-4 space-y-3">
            {SEVERITY_ORDER.map((sev) => {
              const count = Number(sevDist[sev] || 0);
              const pct = totalRisks > 0 ? Math.round((count / totalRisks) * 100) : 0;
              return (
                <div key={sev} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#172638]">
                    <span>{sev}</span>
                    <span className="tabular-nums text-[#334155]">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#EAECE8] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: SEVERITY_COLORS[sev],
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-lg border border-[#DCE1DA] bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold uppercase tracking-[0.04em] text-[#172638] flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#147D70]" />
            Portfolio Risk Category Distribution
          </h3>
          <p className="mt-0.5 text-xs text-[#334155]">
            Combined findings by enterprise risk category.
          </p>
          <div className="mt-4 space-y-3">
            {Object.keys(catDist).length === 0 ? (
              <p className="text-xs text-[#475569]">No analyzed risk categories available yet.</p>
            ) : (
              Object.entries(catDist)
                .sort((a, b) => Number(b[1]) - Number(a[1]))
                .map(([cat, val]) => {
                  const count = Number(val || 0);
                  const pct = Math.round((count / maxCatCount) * 100);
                  return (
                    <div key={cat} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-semibold text-[#172638]">
                        <span>{cat}</span>
                        <span className="tabular-nums text-[#334155]">{count}</span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-[#EAECE8] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#147D70] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
