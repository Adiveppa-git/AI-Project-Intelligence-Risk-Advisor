import React from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Scale,
  ShieldAlert,
  Target,
} from 'lucide-react';
import Badge from './Badge';
import { normalizeHealthBreakdown } from '../utils/healthBreakdownUtils';

const DIMENSION_ICONS = {
  'Scope Clarity': Target,
  'Timeline Risk': Clock,
  'Blocker Impact': ShieldAlert,
};

export default function HealthBreakdownSection({
  healthBreakdown,
  overallStatus,
  overallScore,
}) {
  const summary = normalizeHealthBreakdown(healthBreakdown, overallStatus, overallScore);

  if (!summary.isAvailable) {
    return (
      <div
        className="bg-white rounded-xl border border-[#DCE1DA] p-5 shadow-xs flex items-start gap-3"
        data-testid="health-breakdown-unavailable"
      >
        <div className="w-9 h-9 rounded-lg bg-[#EFF2EF] text-[#334155] flex items-center justify-center shrink-0">
          <Info className="w-4 h-4" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-[#172638]">
            Multi-Dimensional Health Breakdown Unavailable
          </h3>
          <p className="text-xs text-[#334155] leading-relaxed">
            Detailed dimension scores (Scope Clarity, Timeline Risk, and Blocker Impact) were not provided in this analysis response. Run a new analysis against the updated backend to inspect explainable dimension metrics.
          </p>
        </div>
      </div>
    );
  }

  return (
    <section
      className="bg-white rounded-lg border border-[#DCE1DA] p-5 sm:p-6 shadow-xs space-y-5"
      aria-label="Explainable Multi-Dimensional Project Health Breakdown"
      data-testid="health-breakdown-section"
    >
      {/* Section Header & Overall Weighted Rationale */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#E7EBE4]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Activity className={`w-4 h-4 ${summary.overallStyle.accentText} shrink-0`} />
            <h3 className="text-[15px] font-bold text-[#172638] tracking-tight">
              Explainable Project Health Breakdown
            </h3>
            <Badge variant={summary.overallStyle.badgeVariant} size="sm">
              {summary.classification.toUpperCase()}
            </Badge>
          </div>
          <p className="text-[13px] text-[#1E293B] leading-relaxed">
            {summary.scoringRationale}
          </p>
          <p className="text-xs text-[#334155] leading-relaxed">
            Formula: <strong className="text-[#172638]">Scope Clarity (20%)</strong> + <strong className="text-[#172638]">Timeline Risk (40%)</strong> +{' '}
            <strong className="text-[#172638]">Blocker Impact (40%)</strong>. Scope Clarity adds up to 100 pts (Title 10, Objectives/Goals 20, Scope Boundaries 20, Deliverables 25, Milestones 25; pending deliverables capped at -10). Timeline Risk &amp; Blocker Impact start at 100/100 (or 50/100 if an agent is unavailable) and subtract capped category penalties (Timeline caps: Schedule -55, Forecasts -30, Activities -18, Dependencies/Delivery -30, Budget/Resource/Bottlenecks -36; Blocker caps: Active Blockers -65, Unassigned Actions -20, Pending Decisions -15, Unresolved Issues -10); negative raw scores clamp to the <strong className="text-[#172638]">0/100 zero-floor</strong> before weighting, and the weighted sum is rounded and clamped to [10, 99].
          </p>
        </div>

        {/* Dimension Contribution Pill Summary */}
        <div className="bg-[#F3F5F2] border border-[#DCE1DA] rounded-lg px-4 py-3 shrink-0 space-y-2">
          <div className="flex items-center justify-between gap-4 text-[11px] font-bold text-[#334155] uppercase tracking-wider">
            <span className="flex items-center gap-1.5">
              <Scale className="w-3.5 h-3.5 text-[#147D70]" />
              Weighted Contribution Summary
            </span>
            <span className={`font-mono font-extrabold tabular-nums ${summary.overallStyle.text}`}>
              {summary.overallScore !== null ? `${summary.overallScore} / 100` : 'N/A'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#1E293B]">
            {summary.dimensions.map((dim, idx) => (
              <React.Fragment key={dim.name}>
                {idx > 0 && <span className="text-[#475569]">+</span>}
                <span className="bg-white border border-[#DCE1DA] px-2 py-0.5 rounded-md">
                  {dim.name.split(' ')[0]}:{' '}
                  <strong className={dim.style.text}>{dim.contributionDisplay}</strong>
                </span>
              </React.Fragment>
            ))}
            <span className="text-[#475569]">=</span>
            <span className={`px-2.5 py-0.5 rounded-md font-bold border ${summary.overallStyle.bg} ${summary.overallStyle.border} ${summary.overallStyle.text}`}>
              {summary.totalContributionDisplay}
            </span>
          </div>
        </div>
      </div>

      {/* Three Dimension Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {summary.dimensions.map((dim) => {
          const Icon = DIMENSION_ICONS[dim.name] || Activity;

          return (
            <div
              key={dim.name}
              data-testid={`health-dimension-${dim.name.toLowerCase().replace(/\s+/g, '-')}`}
              className="rounded-xl border border-[#DCE1DA] bg-[#F9FAF8] p-4 flex flex-col justify-between space-y-3.5"
            >
              {/* Top Metric & Visual Indicator */}
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${dim.style.bg} ${dim.style.border} ${dim.style.accentText}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-[13px] font-bold text-[#172638] truncate">{dim.name}</h4>
                      <span className="text-xs font-mono text-[#334155] block">
                        Weight: {dim.weightPercentDisplay} • +{dim.contributionDisplay}
                      </span>
                    </div>
                  </div>
                  <Badge variant={dim.style.badgeVariant} size="sm">
                    {dim.status}
                  </Badge>
                </div>

                {/* Score & Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-semibold text-[#334155]">Unweighted Dimension Score</span>
                    <div className="flex items-baseline gap-0.5 font-mono">
                      <span className={`text-xl font-black ${dim.style.text}`}>
                        {dim.scoreDisplay}
                      </span>
                      <span className="text-xs text-[#475569] font-semibold">/ 100</span>
                    </div>
                  </div>
                  <div
                    className={`w-full h-2.5 rounded-full overflow-hidden ${dim.style.track}`}
                    role="progressbar"
                    aria-valuenow={dim.progressPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${dim.name} score`}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${dim.style.bar}`}
                      style={{ width: `${dim.progressPercent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#334155] bg-white px-2.5 py-1.5 rounded border border-[#DCE1DA]">
                    <span>Weighted Contribution:</span>
                    <span className="font-bold text-[#172638]">
                      {dim.scoreDisplay} × {dim.weightPercentDisplay} = {dim.contributionDisplay}
                    </span>
                  </div>
                </div>

                {/* Human-readable Explanation */}
                <div className="space-y-1.5">
                  {dim.isClampedZeroFloor && dim.rawCalculatedScore !== null && (
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-100 border border-rose-200 text-[11px] font-mono font-bold text-rose-800">
                        <span>Raw calculated score {dim.rawCalculatedScore}/100</span>
                        <span>→</span>
                        <span>Clamped to 0/100 floor</span>
                      </div>
                      <p className="text-[11px] text-rose-800 leading-snug">
                        0/100 indicates penalty saturation at the floor (total deductions exceeded the 100-pt baseline), not missing data.
                      </p>
                    </div>
                  )}
                  <p className="text-xs text-[#1E293B] leading-relaxed bg-white p-3 rounded-lg border border-[#DCE1DA]">
                    {dim.explanation}
                  </p>
                </div>
              </div>

              {/* Explainability: Positive & Negative Factors */}
              <div className="space-y-2.5 pt-2.5 border-t border-[#DCE1DA] text-xs">
                {/* Positive Factors */}
                <div className="space-y-1">
                  <div className="font-bold text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Positive Factors ({dim.positiveFactors.length})</span>
                  </div>
                  {dim.positiveFactors.length > 0 ? (
                    <ul className="space-y-1 pl-4 text-emerald-950">
                      {dim.positiveFactors.map((factor, idx) => (
                        <li key={idx} className="list-disc leading-snug">
                          {factor}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[#475569] italic pl-4">
                      No positive strengths recorded for this dimension.
                    </p>
                  )}
                </div>

                {/* Negative Factors */}
                <div className="space-y-1">
                  <div className="font-bold text-rose-800 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    <span>Risk &amp; Gap Factors ({dim.negativeFactors.length})</span>
                  </div>
                  {dim.negativeFactors.length > 0 ? (
                    <ul className="space-y-1 pl-4 text-rose-950">
                      {dim.negativeFactors.map((factor, idx) => (
                        <li key={idx} className="list-disc leading-snug">
                          {factor}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[#475569] italic pl-4">
                      No negative risk or gap factors identified.
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
