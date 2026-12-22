import React, { useState, useMemo } from 'react';
import { 
  ShieldAlert, 
  Sparkles, 
  AlertTriangle, 
  TrendingDown, 
  Clock, 
  DollarSign, 
  Cpu, 
  Users, 
  Maximize2, 
  RefreshCw, 
  AlertCircle,
  Code
} from 'lucide-react';
import Badge from '../components/Badge';
import AgentSourceContextPanel from '../components/AgentSourceContextPanel';
import EvidenceModal from '../components/EvidenceModal';
import { api } from '../services/api';
import { SAMPLE_DATASETS } from '../services/sampleData';
import { evaluateDeliveryForecast } from '../utils/forecastUtils';
import { useAgentSourceSelection } from '../utils/useAgentSourceSelection';

const RISK_PRESET_SUMMARIES = {
  progress_report: 'Q3 monthly progress report detailing schedule slips, budget overruns, resource constraints, technical bottlenecks, and delivery risks.',
  charter: 'Official ECAP project charter containing baseline architecture requirements, governance approvals, deliverables, and milestone target dates.',
};

export default function RiskAgentPage({ preloadedText, knowledgeVersion = 0, onNavigate, activeProjectId = null }) {
  const {
    sourceMode,
    setSourceMode,
    inputText,
    selectedFilename,
    indexedDocs,
    selectedDocId,
    setSelectedDocId,
    loadingDocs,
    docsError,
    fetchIndexedDocs,
    selectPreset,
    hasSource,
    buildAnalysisPayload,
  } = useAgentSourceSelection({
    defaultPreset: SAMPLE_DATASETS[2],
    preloadedText,
    knowledgeVersion,
    projectId: activeProjectId,
  });
  const [analyzing, setAnalyzing] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [selectedEvidence, setSelectedEvidence] = useState(null);
  const [showRaw, setShowRaw] = useState(false);

  const activePreset = SAMPLE_DATASETS.find((s) => s.filename === selectedFilename) || null;

  // Compute category counts directly from the final risks array to guarantee strict consistency
  const categoryCounts = useMemo(() => {
    if (!data?.risks) return {};
    return data.risks.reduce((acc, r) => {
      const cat = r.category || 'Other';
      acc[cat] = (acc[cat] || 0) + 1;
      return acc;
    }, {});
  }, [data]);

  const handleAnalyze = async () => {
    if (!hasSource) return;
    try {
      setAnalyzing(true);
      setError(null);
      const res = await api.detectRisks(buildAnalysisPayload());
      setData(res);
    } catch (err) {
      setError(err.message || 'Risk analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const getCategoryIcon = (category = '') => {
    const c = category.toLowerCase();
    if (c.includes('sched')) return <Clock className="w-4 h-4 text-[#D97706]" />;
    if (c.includes('budg')) return <DollarSign className="w-4 h-4 text-[#DC2626]" />;
    if (c.includes('depend')) return <Cpu className="w-4 h-4 text-[#147D70]" />;
    if (c.includes('resourc')) return <Users className="w-4 h-4 text-[#2563EB]" />;
    return <AlertTriangle className="w-4 h-4 text-[#EA580C]" />;
  };

  return (
    <div className="space-y-4 w-full max-w-full min-w-0">
      {/* Header */}
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-[#172638] tracking-tight flex flex-wrap items-center gap-2 break-words">
          <ShieldAlert className="w-6 h-6 text-[#D97706] shrink-0" />
          <span>Risk Detection & Delivery Forecasting Agent</span>
        </h1>
        <p className="text-sm text-[#334155] mt-1 break-words">
          Specialized risk detection classifier that extracts individual risk findings across 6 core categories: <strong>Schedule, Budget, Dependency, Resource, Bottleneck, and Delivery</strong>. Generates delivery forecasts and flags critical resource bottlenecks.
        </p>
      </div>

      {/* Preset & Analysis Controls */}
      <div className="bg-white rounded-lg border border-[#DCE1DA] px-4 py-2.5 shadow-sm space-y-2.5 w-full max-w-full min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-[#334155]">Presets:</span>
            <button
              onClick={() => {
                selectPreset(SAMPLE_DATASETS[2]);
                setData(null);
                setError(null);
              }}
              className={`text-xs px-2.5 py-1 rounded transition font-semibold cursor-pointer border ${
                sourceMode === 'preset' && selectedFilename === SAMPLE_DATASETS[2].filename
                  ? 'bg-[#FDF6EA] text-[#8F5D0D] border-[#E6C78A]'
                  : 'bg-[#F9FAF8] hover:bg-[#EFF2EE] hover:text-[#8F5D0D] text-[#1E293B] border-[#CED5CC]'
              }`}
            >
              Risk &amp; Progress Report (DOCX)
            </button>
            <button
              onClick={() => {
                selectPreset(SAMPLE_DATASETS[0]);
                setData(null);
                setError(null);
              }}
              className={`text-xs px-2.5 py-1 rounded transition font-semibold cursor-pointer border ${
                sourceMode === 'preset' && selectedFilename === SAMPLE_DATASETS[0].filename
                  ? 'bg-[#FDF6EA] text-[#8F5D0D] border-[#E6C78A]'
                  : 'bg-[#F9FAF8] hover:bg-[#EFF2EE] hover:text-[#8F5D0D] text-[#1E293B] border-[#CED5CC]'
              }`}
            >
              Enterprise Charter
            </button>
          </div>

          <button
            onClick={handleAnalyze}
            disabled={analyzing || !hasSource}
            className="px-4 py-2 bg-[#147D70] hover:bg-[#10665B] disabled:opacity-50 text-white font-semibold text-sm rounded-lg transition shadow-xs flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            {analyzing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Detecting Risks...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Detect Risks & Forecast Delivery
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="p-3.5 bg-[#FDF1F0] border border-[#E8AEAA] rounded-lg text-[#991B1B] text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Compact Document Context & Extraction Scope Panel */}
      <AgentSourceContextPanel
        accent="amber"
        sourceMode={sourceMode}
        onSourceModeChange={(nextMode) => {
          setSourceMode(nextMode);
          setData(null);
          setError(null);
        }}
        presetTitle={activePreset?.title || selectedFilename}
        presetFilename={selectedFilename}
        presetSummary={
          RISK_PRESET_SUMMARIES[activePreset?.id] ||
          (preloadedText ? 'Custom preloaded document text ready for risk detection and forecasting.' : '')
        }
        hasPresetSource={Boolean(typeof inputText === 'string' && inputText.trim())}
        indexedDocs={indexedDocs}
        selectedDocId={selectedDocId}
        onSelectDocId={(id) => {
          setSelectedDocId(id);
          setData(null);
          setError(null);
        }}
        loadingDocs={loadingDocs}
        docsError={docsError}
        onRefreshDocs={fetchIndexedDocs}
        onNavigate={onNavigate}
        extractionItems={[
          '6 Risk Categories',
          'Severity & Probability/Impact',
          'Delivery & Overdue Forecasts',
          'Resource Bottlenecks',
        ]}
        analyzing={analyzing}
        analyzingLabel="Detecting project risks, severity scores, and delivery schedule forecasts"
      />

      {/* Analysis Results */}
      {data && (
        <div>
          <div className="space-y-5 min-w-0 w-full max-w-full">
            {/* Top Risk Level & Delivery Concerns Banner */}
          <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm space-y-4 w-full max-w-full min-w-0">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 min-w-0">
              <div className="space-y-1.5 min-w-0 flex-1">
                <span className="text-xs font-bold text-[#147D70] uppercase tracking-wider">Overall Risk Assessment</span>
                <div className="flex flex-wrap items-center gap-3">
                  <Badge variant={data.overall_risk_level?.toLowerCase()} size="lg">
                    {data.overall_risk_level?.toUpperCase()} RISK
                  </Badge>
                  <span className="text-sm font-bold text-[#172638] tabular-nums">
                    {data.risks?.length || 0} Individual Risk Findings Identified
                  </span>
                </div>
                {data.delivery_concerns_summary && (
                  <p className="text-[13px] text-[#1E293B] mt-1 font-medium leading-relaxed break-words">
                    {data.delivery_concerns_summary}
                  </p>
                )}
              </div>

              {/* Potential Bottlenecks Pill */}
              {data.potential_bottlenecks?.length > 0 && (
                <div className="bg-[#FDF6EA] border border-[#E6C78A] border-l-[3px] border-l-[#D97706] rounded-lg p-3.5 w-full md:w-auto md:max-w-md min-w-0 text-xs break-words">
                  <span className="font-bold text-[#8F5D0D] flex items-center gap-1.5 mb-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                    <span>Identified Bottlenecks & Constraints</span>
                  </span>
                  <ul className="space-y-1 text-[#1E293B]">
                    {data.potential_bottlenecks.map((b, i) => (
                      <li key={i} className="break-words">
                        • {String(b || '').replace(/^(?:[-*•–—]+\s+)+/, '')}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Category Breakdown Chips */}
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#DCE1DA] text-xs text-[#334155] tabular-nums">
              <span className="font-bold text-[#172638]">Active Risk Categories:</span>
              {(categoryCounts['Schedule'] || 0) > 0 && (
                <span className="bg-[#FDF6EA] text-[#8F5D0D] px-2.5 py-0.5 rounded-md border border-[#E6C78A] font-semibold">
                  {categoryCounts['Schedule']} Schedule
                </span>
              )}
              {(categoryCounts['Budget'] || 0) > 0 && (
                <span className="bg-[#FDF1F0] text-[#A83832] px-2.5 py-0.5 rounded-md border border-[#E8AEAA] font-semibold">
                  {categoryCounts['Budget']} Budget
                </span>
              )}
              {(categoryCounts['Dependency'] || 0) > 0 && (
                <span className="bg-[#E7F4F2] text-[#0F5D53] px-2.5 py-0.5 rounded-md border border-[#A7D7BE] font-semibold">
                  {categoryCounts['Dependency']} Dependency
                </span>
              )}
              {(categoryCounts['Resource'] || 0) > 0 && (
                <span className="bg-[#EFF6FB] text-[#1D4ED8] px-2.5 py-0.5 rounded-md border border-[#BFDBFE] font-semibold">
                  {categoryCounts['Resource']} Resource
                </span>
              )}
              {(categoryCounts['Bottleneck'] || 0) > 0 && (
                <span className="bg-[#FCEFE9] text-[#A14B22] px-2.5 py-0.5 rounded-md border border-[#E7BAA5] font-semibold">
                  {categoryCounts['Bottleneck']} Bottleneck
                </span>
              )}
              {(categoryCounts['Delivery'] || 0) > 0 && (
                <span className="bg-[#ECF5F0] text-[#1E5C40] px-2.5 py-0.5 rounded-md border border-[#A7D7BE] font-semibold">
                  {categoryCounts['Delivery']} Delivery
                </span>
              )}
            </div>
          </div>

          {/* Categorized Risk Findings List */}
          <div className="space-y-3 min-w-0 max-w-full">
            <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#D97706] shrink-0" />
              Detailed Risk Findings by Category
            </h3>

            <div className="grid grid-cols-1 gap-3 min-w-0 max-w-full">
              {data.risks?.map((risk, idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-lg border border-[#DCE1DA] p-5 hover:border-[#147D70]/60 transition-all shadow-sm space-y-3 min-w-0 w-full max-w-full overflow-hidden"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                      <span className="shrink-0">{getCategoryIcon(risk.category)}</span>
                      <span className="font-bold text-[#172638] text-[15px] break-words min-w-0">{risk.title}</span>
                      <span className="font-mono text-xs text-[#147D70] bg-[#E7F4F2] border border-[#A7D7BE] px-2 py-0.5 rounded font-bold shrink-0">
                        {risk.risk_id || risk.id || `RSK-${idx + 1}`}
                      </span>
                      {(risk.related_blocker_id || risk.related_blocker_ids?.length > 0) && (
                        <span className="font-mono text-xs text-[#A83832] bg-[#FDF1F0] border border-[#E8AEAA] px-2 py-0.5 rounded font-bold shrink-0">
                          Blocker: {risk.related_blocker_id || risk.related_blocker_ids[0]}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 max-w-full shrink-0 tabular-nums">
                      {typeof risk.probability === 'number' && typeof risk.impact === 'number' && (
                        <span className="font-mono text-xs text-[#8F5D0D] bg-[#FDF6EA] border border-[#E6C78A] px-2 py-0.5 rounded font-bold shrink-0">
                          P:{risk.probability} × I:{risk.impact} = {typeof risk.risk_score === 'number' ? risk.risk_score : risk.probability * risk.impact}
                        </span>
                      )}
                      {risk.owner && (
                        <span className="text-xs text-[#1E293B] bg-[#F9FAF8] border border-[#DCE1DA] px-2 py-0.5 rounded max-w-full break-words font-medium">
                          Owner: {risk.owner}
                        </span>
                      )}
                      <Badge variant="info" size="xs">{risk.category?.toUpperCase()}</Badge>
                      <Badge variant={risk.severity?.toLowerCase()} size="xs">
                        {risk.severity?.toUpperCase()}
                      </Badge>
                    </div>
                  </div>

                  <p className="text-[13px] text-[#1E293B] leading-relaxed break-words">
                    {risk.description}
                  </p>

                  {/* Multi-document Provenance Tag */}
                  {risk.merged_sources?.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#334155] font-mono min-w-0">
                      <span className="text-[#334155] font-sans">Merged across {risk.merged_sources.length} sources:</span>
                      {risk.merged_sources.map((src, si) => (
                        <span key={si} className="bg-[#F9FAF8] border border-[#DCE1DA] text-[#172638] px-2 py-0.5 rounded text-[11px] break-all">
                          {src}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Potential Impact */}
                  {risk.potential_impact && (
                    <div className="text-xs text-[#1E293B] bg-[#F9FAF8] p-3 rounded-md border border-[#DCE1DA] min-w-0 break-words">
                      <span className="font-bold text-[#8F5D0D]">Potential Impact: </span>
                      <span>{risk.potential_impact}</span>
                    </div>
                  )}

                  {/* Verbatim Evidence & Mitigation */}
                  <div className="pt-2.5 border-t border-[#DCE1DA] flex flex-wrap items-center justify-between gap-3 text-xs min-w-0">
                    <div className="flex flex-wrap sm:flex-nowrap items-start gap-2 text-[#334155] min-w-0 flex-1 max-w-full">
                      <span className="font-bold text-[#1E5C40] shrink-0">Mitigation:</span>
                      <span className="text-[#1E293B] font-medium break-words min-w-0">
                        {risk.suggested_mitigation || risk.mitigation || 'Review and track risk mitigation with team lead.'}
                      </span>
                    </div>
                    {(risk.supporting_evidence?.length > 0 || risk.evidence?.length > 0) && (
                      <button
                        onClick={() => setSelectedEvidence({
                          title: risk.title,
                          evidence: risk.supporting_evidence || risk.evidence,
                          filename: risk?.source_document || selectedFilename,
                          source: risk?.source_document || selectedFilename,
                          confidence: typeof risk?.confidence === 'number' ? risk.confidence : undefined,
                        })}
                        className="sm:mr-32 text-[#147D70] hover:text-[#10665B] font-semibold inline-flex items-center gap-1 text-xs shrink-0 whitespace-nowrap cursor-pointer"
                      >
                        <Maximize2 className="w-3 h-3 shrink-0" />
                        Verbatim Source Evidence
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Delivery Forecasts */}
          {(data.delayed_milestones_forecast?.length > 0 || data.delivery_forecasts?.length > 0) && (
            <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm space-y-3 min-w-0 w-full max-w-full">
              <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-[#147D70] shrink-0" />
                Delivery Forecasts & Confidence
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0">
                {(data.delayed_milestones_forecast || data.delivery_forecasts).map((f, i) => {
                  const forecastDisplay = evaluateDeliveryForecast(f);
                  return (
                  <div key={i} className="min-w-0 w-full max-w-full p-3.5 bg-[#F9FAF8] rounded-lg border border-[#DCE1DA] text-xs space-y-2 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#172638] min-w-0">
                      <span className="text-[#172638] font-bold break-words min-w-0 text-[13px]">{f.milestone_name || f.deliverable || f.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        {f.delay_severity && (
                          <Badge variant={f.delay_severity.toLowerCase()} size="xs">
                            {f.delay_severity}
                          </Badge>
                        )}
                      </div>
                    </div>
                    {forecastDisplay.statusLabel && (
                      <div>
                        <Badge variant="critical" size="xs">
                          {forecastDisplay.statusLabel}
                        </Badge>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#334155] font-mono min-w-0 tabular-nums">
                      {forecastDisplay.hasTarget ? (
                        <span className="break-words">
                          {forecastDisplay.isBothPast ? 'Original Target:' : 'Target:'}{' '}
                          <strong className="text-[#172638]">{forecastDisplay.targetLabel}</strong>
                        </span>
                      ) : (
                        <span className="break-words font-medium text-[#334155]">
                          Target date not specified
                        </span>
                      )}
                      {forecastDisplay.historicalForecast && (
                        <span className="text-[#334155] break-words">
                          Historical Forecast:{' '}
                          <strong className="text-[#172638]">{forecastDisplay.historicalForecast}</strong> (elapsed)
                        </span>
                      )}
                      {forecastDisplay.showAsUpcomingForecast && forecastDisplay.upcomingForecast && (
                        <span className="break-words">Forecast: <strong className="text-[#147D70]">{forecastDisplay.upcomingForecast}</strong></span>
                      )}
                    </div>
                    <p className="text-[#1E293B] text-xs leading-relaxed break-words">{forecastDisplay.explanation}</p>
                    {f.confidence !== undefined && (
                      <div className="text-[11px] text-[#475569] tabular-nums">
                        Confidence: {(f.confidence * 100).toFixed(0)}%
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
            </div>
          )}
          </div>

          {/* Raw JSON Debug */}
          <div className="mt-2.5 flex justify-end">
            <button
              onClick={() => setShowRaw(!showRaw)}
              className="text-xs text-[#334155] hover:text-[#147D70] flex items-center gap-1 cursor-pointer"
            >
              <Code className="w-3.5 h-3.5" />
              {showRaw ? 'Hide Raw JSON' : 'View Raw API Response'}
            </button>
          </div>

          {showRaw && (
            <pre className="mt-2.5 w-full max-w-full min-w-0 p-4 bg-[#F8FAFC] border border-[#DCE1DA] text-[#172638] rounded-lg text-xs font-mono overflow-x-auto whitespace-pre-wrap break-words">
              {JSON.stringify(data, null, 2)}
            </pre>
          )}
        </div>
      )}

      {/* Evidence Modal */}
      <EvidenceModal
        isOpen={!!selectedEvidence}
        onClose={() => setSelectedEvidence(null)}
        title={selectedEvidence?.title}
        evidence={selectedEvidence?.evidence}
        confidence={selectedEvidence?.confidence}
        filename={selectedEvidence?.filename}
        source={selectedEvidence?.source}
      />
    </div>
  );
}
