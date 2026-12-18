import React, { useState } from 'react';
import {
  getActionItemStatusChartData,
  getBlockerOverviewChartData,
  getHealthChartData,
  getMilestoneProgressChartData,
  getRiskAssessmentMatrixData,
  getRiskSeverityChartData,
  MATRIX_BIN_COUNT,
} from '../utils/dashboardChartUtils.js';

const SEVERITY_COLORS = {
  Critical: '#e11d48',
  High: '#f97316',
  Medium: '#f59e0b',
  Low: '#3b82f6',
};

const STATUS_COLORS = {
  Completed: '#10b981',
  Pending: '#f59e0b',
  Delayed: '#ef4444',
  'In Progress': '#6366f1',
  Unresolved: '#64748b',
};

const OWNERSHIP_COLORS = {
  Assigned: '#4f46e5',
  Unassigned: '#94a3b8',
  'Not provided': '#cbd5e1',
};

function formatValue(value) {
  return Number.isInteger(value) ? String(value) : Number(value.toFixed(2)).toString();
}

function ChartEmptyState({ detail }) {
  return (
    <div className="w-full rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
      <p className="text-sm font-semibold text-slate-700">Data not available</p>
      <p className="mx-auto mt-1 max-w-xs text-xs leading-5 text-slate-500">{detail}</p>
    </div>
  );
}

function ChartCard({ title, description, children }) {
  return (
    <section
      aria-label={title}
      className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    >
      <header className="min-h-12">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <p className="mt-1 text-xs leading-5 text-slate-500">{description}</p>
      </header>
      <div className="mt-4 flex min-h-[15rem] items-center">{children}</div>
    </section>
  );
}

function Legend({ items }) {
  return (
    <ul className="grid w-full grid-cols-2 gap-x-3 gap-y-2 lg:grid-cols-1">
      {items.map(({ label, value, color }) => (
        <li key={label} className="flex min-w-0 items-center gap-2 text-xs">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 shrink-0 rounded-sm"
            style={{ backgroundColor: color }}
          />
          <span className="min-w-0 flex-1 truncate text-slate-600">{label}</span>
          <span className="font-semibold tabular-nums text-slate-800">{value}</span>
        </li>
      ))}
    </ul>
  );
}

function DonutChart({ title, segments, total }) {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const hasValues = total > 0;
  const arcs = hasValues
    ? segments.reduce(
        (result, segment) => {
          const arcLength = (segment.value / total) * circumference;
          return {
            offset: result.offset + arcLength,
            segments: [...result.segments, { ...segment, arcLength, offset: result.offset }],
          };
        },
        { offset: 0, segments: [] }
      ).segments
    : [];

  return (
    <div className="flex w-full flex-col items-center gap-4 lg:flex-row lg:justify-center">
      <div className="relative h-36 w-36 shrink-0">
        <svg
          viewBox="0 0 128 128"
          role="img"
          aria-label={`${title}; total ${total}`}
          className="h-full w-full -rotate-90"
        >
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="16"
          />
          {arcs.map((segment) => (
            <circle
              key={segment.label}
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke={segment.color}
              strokeWidth="16"
              strokeDasharray={`${segment.arcLength} ${circumference - segment.arcLength}`}
              strokeDashoffset={-segment.offset}
            >
              <title>{`${segment.label}: ${segment.value}`}</title>
            </circle>
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold tabular-nums text-slate-900">{total}</span>
          <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
            Classified
          </span>
        </div>
      </div>
      <Legend items={segments} />
    </div>
  );
}

function RiskSeverityChart({ risks, hasReport }) {
  const data = getRiskSeverityChartData(risks);
  if (!data) {
    return (
      <ChartEmptyState
        detail={hasReport ? 'Risk severity data is not included in this report.' : 'Run an analysis to view risk severity.'}
      />
    );
  }

  const segments = Object.entries(data.counts).map(([label, value]) => ({
    label,
    value,
    color: SEVERITY_COLORS[label],
  }));
  return (
    <div className="w-full">
      <DonutChart title="Risk severity distribution" segments={segments} total={data.total - data.unclassified} />
      {data.unclassified > 0 && (
        <p className="mt-3 text-center text-[11px] text-slate-500">
          Severity not available for {data.unclassified} risk{data.unclassified === 1 ? '' : 's'}.
        </p>
      )}
      {data.total === 0 && (
        <p className="mt-3 text-center text-xs text-slate-500">No risks were reported.</p>
      )}
    </div>
  );
}

function HealthAnalysisChart({ healthBreakdown }) {
  const data = getHealthChartData(healthBreakdown);
  if (!data || !data.hasScores) {
    return (
      <ChartEmptyState detail="Scope, timeline, and blocker health scores are not available in the latest report." />
    );
  }

  return (
    <div className="w-full space-y-5">
      {data.dimensions.map((dimension) => (
        <div key={dimension.name}>
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs">
            <span className="font-semibold text-slate-700">{dimension.name}</span>
            <span className="text-slate-500">
              <span className="font-semibold tabular-nums text-slate-800">
                {dimension.scoreDisplay}/100
              </span>
              <span className="mx-1.5 text-slate-300">·</span>
              Weight {dimension.weightDisplay}
            </span>
          </div>
          <div
            role="img"
            aria-label={`${dimension.name}: ${dimension.scoreDisplay} out of 100; weight ${dimension.weightDisplay}`}
            className="h-3 overflow-hidden rounded-full bg-slate-100"
            title={`${dimension.name}: ${dimension.scoreDisplay}/100, weight ${dimension.weightDisplay}`}
          >
            {dimension.score !== null && (
              <div
                className="h-full rounded-full bg-indigo-600"
                style={{ width: `${dimension.progressPercent}%` }}
              />
            )}
          </div>
        </div>
      ))}
      {data.unavailableCount > 0 && (
        <p className="text-[11px] text-slate-500">
          {data.unavailableCount} dimension score{data.unavailableCount === 1 ? '' : 's'} not available.
        </p>
      )}
    </div>
  );
}

function RiskAssessmentMatrix({ risks, hasReport }) {
  const [selectedCellKey, setSelectedCellKey] = useState(null);
  const data = getRiskAssessmentMatrixData(risks);
  if (!data) {
    return (
      <ChartEmptyState
        detail={
          hasReport
            ? 'The report does not include numeric probability and impact values for its risks.'
            : 'Run an analysis to check for reported probability and impact values.'
        }
      />
    );
  }

  const impactOrder = Array.from({ length: MATRIX_BIN_COUNT }, (_, index) => MATRIX_BIN_COUNT - index - 1);
  const selectedCell = selectedCellKey
    ? data.cells.find(
        (item) => `${item.probabilityIndex}-${item.impactIndex}` === selectedCellKey && item.count > 0
      )
    : null;
  const activePreviewCell =
    selectedCell ||
    [...data.cells]
      .filter((item) => item.count > 0)
      .sort((a, b) => (b.impactIndex + b.probabilityIndex) - (a.impactIndex + a.probabilityIndex))[0] ||
    null;

  return (
    <div className="w-full">
      <div className="mb-2 flex items-center justify-between gap-2 text-[10px] text-slate-500">
        <span>Impact (1–5)</span>
        <span>
          {data.isDiscreteScale
            ? `Scale 1 → 5 (${data.points.length} scored risks)`
            : `${formatValue(data.impactRange.max)} → ${formatValue(data.impactRange.min)}`}
        </span>
      </div>
      <div className="flex items-stretch gap-2">
        <div className="grid grid-rows-5 text-[9px] tabular-nums text-slate-500">
          {impactOrder.map((index) => (
            <span key={index} className="flex items-center justify-end">
              {formatValue(data.impactBins[index].max)}
            </span>
          ))}
        </div>
        <div className="grid flex-1 grid-cols-5 gap-1" role="group" aria-label="Risk probability and impact heatmap">
          {impactOrder.flatMap((impactIndex) =>
            Array.from({ length: MATRIX_BIN_COUNT }, (_, probabilityIndex) => {
              const cellKey = `${probabilityIndex}-${impactIndex}`;
              const cell = data.cells.find(
                (item) =>
                  item.impactIndex === impactIndex &&
                  item.probabilityIndex === probabilityIndex
              );
              const opacity =
                cell.count === 0 ? 0 : 0.16 + 0.72 * (cell.count / data.maxCellCount);
              const riskSummary =
                cell.risks && cell.risks.length > 0
                  ? cell.risks.map((r) => `${r.riskId} (${r.title})`).join('; ')
                  : 'No risks';
              const isSelected = selectedCellKey === cellKey;
              return (
                <button
                  type="button"
                  key={cellKey}
                  disabled={cell.count === 0}
                  onClick={() =>
                    cell.count > 0 && setSelectedCellKey((prev) => (prev === cellKey ? null : cellKey))
                  }
                  aria-label={`Probability ${formatValue(data.probabilityBins[probabilityIndex].min)} to ${formatValue(data.probabilityBins[probabilityIndex].max)}, impact ${formatValue(data.impactBins[impactIndex].min)} to ${formatValue(data.impactBins[impactIndex].max)}: ${cell.count} risks (${riskSummary})`}
                  title={`Probability ${formatValue(data.probabilityBins[probabilityIndex].min)}–${formatValue(data.probabilityBins[probabilityIndex].max)} · Impact ${formatValue(data.impactBins[impactIndex].min)}–${formatValue(data.impactBins[impactIndex].max)} · ${cell.count} risk${cell.count === 1 ? '' : 's'}: ${riskSummary}`}
                  className={`flex aspect-square items-center justify-center rounded-md border text-[10px] font-semibold tabular-nums text-slate-800 transition ${
                    isSelected
                      ? 'border-rose-700 ring-2 ring-rose-300'
                      : 'border-slate-200'
                  } ${cell.count > 0 ? 'cursor-pointer hover:border-rose-400' : 'cursor-default'}`}
                  style={{ backgroundColor: `rgba(225, 29, 72, ${opacity})` }}
                >
                  {cell.count || '—'}
                </button>
              );
            })
          )}
        </div>
      </div>
      <div className="mt-2 flex justify-between pl-8 text-[9px] tabular-nums text-slate-500">
        <span>{data.isDiscreteScale ? '1' : formatValue(data.probabilityRange.min)}</span>
        <span>Probability (reported)</span>
        <span>{data.isDiscreteScale ? '5' : formatValue(data.probabilityRange.max)}</span>
      </div>
      {activePreviewCell && activePreviewCell.risks?.length > 0 && (
        <div className="mt-2.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-700">
          <div className="flex items-center justify-between gap-2 font-semibold text-slate-800">
            <span>
              {selectedCell ? 'Selected' : 'Highest-score'} cell (P:{formatValue(data.probabilityBins[activePreviewCell.probabilityIndex].max)}, I:{formatValue(data.impactBins[activePreviewCell.impactIndex].max)})
            </span>
            <span className="font-mono text-[10px] text-rose-700">
              {activePreviewCell.count} risk{activePreviewCell.count === 1 ? '' : 's'}
            </span>
          </div>
          <ul className="mt-1 space-y-0.5 text-[10px] text-slate-600">
            {activePreviewCell.risks.map((item) => (
              <li key={item.riskId} className="truncate">
                <span className="font-mono font-semibold text-slate-800">{item.riskId}</span>
                {': '}
                {item.title}
                {' · '}
                <span className="font-mono">Score {item.riskScore}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.unclassified > 0 && (
        <p className="mt-2 text-[11px] text-slate-500">
          {data.unclassified} risk{data.unclassified === 1 ? '' : 's'} omitted because both values were not supplied.
        </p>
      )}
      <p className="mt-1 text-[10px] text-slate-400">
        Cell intensity represents the number of risks within the reported value ranges. Click any populated cell to inspect plotted risks.
      </p>
    </div>
  );
}

function StatusDistributionChart({ data, title, noItemsMessage }) {
  if (!data) return <ChartEmptyState detail="Status data is not included in the latest report." />;

  const segments = Object.entries(data.counts).map(([label, value]) => ({
    label,
    value,
    color: STATUS_COLORS[label] || '#64748b',
  }));
  return (
    <div className="w-full">
      <DonutChart title={title} segments={segments} total={data.total - data.unclassified} />
      {data.unclassified > 0 && (
        <p className="mt-3 text-center text-[11px] text-slate-500">
          Status not available for {data.unclassified} item{data.unclassified === 1 ? '' : 's'}.
        </p>
      )}
      {data.total === 0 && (
        <p className="mt-3 text-center text-xs text-slate-500">{noItemsMessage}</p>
      )}
    </div>
  );
}

function MilestoneProgressChart({ milestones }) {
  const data = getMilestoneProgressChartData(milestones);
  return (
    <StatusDistributionChart
      data={data}
      title="Milestone progress"
      noItemsMessage="Not specified in the analyzed source document(s)."
    />
  );
}

function ActionItemStatusChart({ actionItems }) {
  const data = getActionItemStatusChartData(actionItems);
  return (
    <StatusDistributionChart
      data={data}
      title="Action item status"
      noItemsMessage="No action items were reported."
    />
  );
}

function BlockerOverviewChart({ blockers }) {
  const data = getBlockerOverviewChartData(blockers);
  if (!data) {
    return <ChartEmptyState detail="Active blocker data is not included in the latest report." />;
  }

  const maxRowTotal = Math.max(
    1,
    ...data.rows.map((row) => row.Assigned + row.Unassigned + row['Not provided'])
  );
  const hasSeverityData = data.total === 0 || data.total > data.unclassifiedSeverity;

  return (
    <div className="w-full">
      {hasSeverityData ? (
        <>
          <ul className="mb-4 flex flex-wrap gap-x-4 gap-y-2" aria-label="Blocker ownership legend">
            {Object.entries(OWNERSHIP_COLORS).map(([label, color]) => (
              <li key={label} className="flex items-center gap-1.5 text-[11px] text-slate-600">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: color }}
                />
                {label}
              </li>
            ))}
          </ul>
          <div className="space-y-3">
            {data.rows.map((row) => {
              const rowTotal = row.Assigned + row.Unassigned + row['Not provided'];
              return (
                <div key={row.severity} className="grid grid-cols-[4.5rem_1fr_2rem] items-center gap-2 text-xs">
                  <span className="text-slate-600">{row.severity}</span>
                  <div
                    className="flex h-4 overflow-hidden rounded bg-slate-100"
                    role="img"
                    aria-label={`${row.severity} blockers: ${row.Assigned} assigned, ${row.Unassigned} unassigned, ${row['Not provided']} ownership not provided`}
                  >
                    {Object.entries(OWNERSHIP_COLORS).map(([label, color]) => {
                      const count = row[label];
                      const width = (count / maxRowTotal) * 100;
                      return count > 0 ? (
                        <span
                          key={label}
                          title={`${row.severity}: ${count} ${label.toLowerCase()}`}
                          className="h-full"
                          style={{
                            width: `${width}%`,
                            backgroundColor: color,
                          }}
                        />
                      ) : null;
                    })}
                  </div>
                  <span className="text-right font-semibold tabular-nums text-slate-700">
                    {rowTotal}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <ChartEmptyState detail="Blocker severity values are not available in the latest report." />
      )}
      {data.unclassifiedSeverity > 0 && (
        <p className="mt-3 text-[11px] text-slate-500">
          Severity not available for {data.unclassifiedSeverity} blocker
          {data.unclassifiedSeverity === 1 ? '' : 's'}.
        </p>
      )}
      {data.total === 0 && (
        <p className="mt-3 text-center text-xs text-slate-500">No active blockers were reported.</p>
      )}
    </div>
  );
}

export default function OverviewAnalytics({ reportData }) {
  return (
    <section aria-label="Project analytics">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <ChartCard
          title="Risk Severity Distribution"
          description="Reported risks by severity."
        >
          <RiskSeverityChart risks={reportData.risks} hasReport={reportData.hasReport} />
        </ChartCard>

        <ChartCard
          title="Project Health Analysis"
          description="Reported dimension scores and scoring weights."
        >
          <HealthAnalysisChart healthBreakdown={reportData.healthBreakdown} />
        </ChartCard>

        <ChartCard
          title="Risk Assessment Matrix"
          description="Probability versus impact using numeric values supplied by the report."
        >
          <RiskAssessmentMatrix risks={reportData.risks} hasReport={reportData.hasReport} />
        </ChartCard>

        <ChartCard
          title="Milestone Progress"
          description="Milestone counts grouped by reported progress status."
        >
          <MilestoneProgressChart milestones={reportData.milestones} />
        </ChartCard>

        <ChartCard
          title="Action Item Status"
          description="Action items grouped by their reported status."
        >
          <ActionItemStatusChart actionItems={reportData.actionItems} />
        </ChartCard>

        <ChartCard
          title="Blocker Overview"
          description="Active blockers by reported severity and ownership."
        >
          <BlockerOverviewChart blockers={reportData.activeBlockers} />
        </ChartCard>
      </div>
    </section>
  );
}
