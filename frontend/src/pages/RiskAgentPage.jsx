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
import EvidenceModal from '../components/EvidenceModal';
import { api } from '../services/api';
import { SAMPLE_DATASETS } from '../services/sampleData';
import { evaluateDeliveryForecast } from '../utils/forecastUtils';

export default function RiskAgentPage({ preloadedText }) {
  const [inputText, setInputText] = useState(preloadedText || SAMPLE_DATASETS[2].text);
  const [selectedFilename, setSelectedFilename] = useState(SAMPLE_DATASETS[2].filename);
  const [analyzing, setAnalyzing] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [selectedEvidence, setSelectedEvidence] = useState(null);
  const [showRaw, setShowRaw] = useState(false);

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
    if (!inputText.trim()) return;
    try {
      setAnalyzing(true);
      setError(null);
      const res = await api.detectRisks({ text: inputText, filename: selectedFilename });
      setData(res);
    } catch (err) {
      setError(err.message || 'Risk analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const getCategoryIcon = (category = '') => {
    const c = category.toLowerCase();
    if (c.includes('sched')) return <Clock className="w-4 h-4 text-amber-500" />;
    if (c.includes('budg')) return <DollarSign className="w-4 h-4 text-rose-500" />;
    if (c.includes('depend')) return <Cpu className="w-4 h-4 text-purple-500" />;
    if (c.includes('resourc')) return <Users className="w-4 h-4 text-blue-500" />;
    return <AlertTriangle className="w-4 h-4 text-orange-500" />;
  };

  return (
    <div className="space-y-6 w-full max-w-full min-w-0">
      {/* Header */}
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex flex-wrap items-center gap-2 break-words">
          <ShieldAlert className="w-6 h-6 text-amber-600 shrink-0" />
          <span>Risk Detection & Delivery Forecasting Agent</span>
        </h1>
        <p className="text-sm text-slate-500 mt-1 break-words">
          Specialized risk detection classifier that extracts individual risk findings across 6 core categories: <strong>Schedule, Budget, Dependency, Resource, Bottleneck, and Delivery</strong>. Generates delivery forecasts and flags critical resource bottlenecks.
        </p>
      </div>

      {/* Preset & Analysis Controls */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3 w-full max-w-full min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-xs font-medium text-slate-500">Presets:</span>
            <button
              onClick={() => {
                setInputText(SAMPLE_DATASETS[2].text);
                setSelectedFilename(SAMPLE_DATASETS[2].filename);
                setData(null);
                setError(null);
              }}
              className={`text-xs px-2.5 py-1 rounded transition font-medium ${
                selectedFilename === SAMPLE_DATASETS[2].filename
                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                  : 'bg-slate-100 hover:bg-amber-50 hover:text-amber-700 text-slate-600'
              }`}
            >
              Risk & Progress Report (DOCX)
            </button>
            <button
              onClick={() => {
                setInputText(SAMPLE_DATASETS[0].text);
                setSelectedFilename(SAMPLE_DATASETS[0].filename);
                setData(null);
                setError(null);
              }}
              className={`text-xs px-2.5 py-1 rounded transition font-medium ${
                selectedFilename === SAMPLE_DATASETS[0].filename
                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                  : 'bg-slate-100 hover:bg-amber-50 hover:text-amber-700 text-slate-600'
              }`}
            >
              Enterprise Charter
            </button>
          </div>

          <button
            onClick={handleAnalyze}
            disabled={analyzing || !inputText.trim()}
            className="px-6 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-semibold text-sm rounded-xl transition shadow-xs flex items-center gap-2"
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
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Analysis Results */}
      {data && (
        <div className="space-y-6 min-w-0 w-full max-w-full">
          {/* Top Risk Level & Delivery Concerns Banner */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4 w-full max-w-full min-w-0">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 min-w-0">
              <div className="space-y-1 min-w-0 flex-1">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Overall Risk Assessment</span>
                <div className="flex flex-wrap items-center gap-3">
                  <Badge variant={data.overall_risk_level?.toLowerCase()} size="lg">
                    {data.overall_risk_level?.toUpperCase()} RISK
                  </Badge>
                  <span className="text-sm font-semibold text-slate-800">
                    {data.risks?.length || 0} Individual Risk Findings Identified
                  </span>
                </div>
                {data.delivery_concerns_summary && (
                  <p className="text-xs text-slate-600 mt-1 font-medium leading-relaxed break-words">
                    {data.delivery_concerns_summary}
                  </p>
                )}
              </div>

              {/* Potential Bottlenecks Pill */}
              {data.potential_bottlenecks?.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 w-full md:w-auto md:max-w-md min-w-0 text-xs break-words">
                  <span className="font-bold text-amber-800 flex items-center gap-1.5 mb-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Identified Bottlenecks & Constraints</span>
                  </span>
                  <ul className="space-y-1 text-amber-900">
                    {data.potential_bottlenecks.map((b, i) => (
                      <li key={i} className="break-words">• {b}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Category Breakdown Chips */}
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 text-xs text-slate-600">
              <span className="font-semibold text-slate-500">Active Risk Categories:</span>
              {(categoryCounts['Schedule'] || 0) > 0 && (
                <span className="bg-amber-50 text-amber-700 px-2.5 py-0.5 rounded-full border border-amber-200 font-medium">
                  {categoryCounts['Schedule']} Schedule
                </span>
              )}
              {(categoryCounts['Budget'] || 0) > 0 && (
                <span className="bg-rose-50 text-rose-700 px-2.5 py-0.5 rounded-full border border-rose-200 font-medium">
                  {categoryCounts['Budget']} Budget
                </span>
              )}
              {(categoryCounts['Dependency'] || 0) > 0 && (
                <span className="bg-purple-50 text-purple-700 px-2.5 py-0.5 rounded-full border border-purple-200 font-medium">
                  {categoryCounts['Dependency']} Dependency
                </span>
              )}
              {(categoryCounts['Resource'] || 0) > 0 && (
                <span className="bg-blue-50 text-blue-700 px-2.5 py-0.5 rounded-full border border-blue-200 font-medium">
                  {categoryCounts['Resource']} Resource
                </span>
              )}
              {(categoryCounts['Bottleneck'] || 0) > 0 && (
                <span className="bg-orange-50 text-orange-700 px-2.5 py-0.5 rounded-full border border-orange-200 font-medium">
                  {categoryCounts['Bottleneck']} Bottleneck
                </span>
              )}
              {(categoryCounts['Delivery'] || 0) > 0 && (
                <span className="bg-emerald-50 text-emerald-700 px-2.5 py-0.5 rounded-full border border-emerald-200 font-medium">
                  {categoryCounts['Delivery']} Delivery
                </span>
              )}
            </div>
          </div>

          {/* Categorized Risk Findings List */}
          <div className="space-y-3 min-w-0 max-w-full">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              Detailed Risk Findings by Category
            </h3>

            <div className="grid grid-cols-1 gap-3 min-w-0 max-w-full">
              {data.risks?.map((risk, idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-xl border border-slate-200 p-5 hover:border-amber-300 transition-all shadow-xs space-y-3 min-w-0 w-full max-w-full overflow-hidden"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                      <span className="shrink-0">{getCategoryIcon(risk.category)}</span>
                      <span className="font-bold text-slate-900 text-sm break-words min-w-0">{risk.title}</span>
                      <span className="font-mono text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded shrink-0">
                        {risk.risk_id || risk.id || `RSK-${idx + 1}`}
                      </span>
                      {(risk.related_blocker_id || risk.related_blocker_ids?.length > 0) && (
                        <span className="font-mono text-[10px] text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded font-bold shrink-0">
                          Blocker: {risk.related_blocker_id || risk.related_blocker_ids[0]}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 max-w-full shrink-0">
                      {typeof risk.probability === 'number' && typeof risk.impact === 'number' && (
                        <span className="font-mono text-[10px] text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded font-semibold shrink-0">
                          P:{risk.probability} × I:{risk.impact} = {typeof risk.risk_score === 'number' ? risk.risk_score : risk.probability * risk.impact}
                        </span>
                      )}
                      {risk.owner && (
                        <span className="text-[10px] text-slate-600 bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded max-w-full break-words">
                          Owner: {risk.owner}
                        </span>
                      )}
                      <Badge variant="info" size="xs">{risk.category?.toUpperCase()}</Badge>
                      <Badge variant={risk.severity?.toLowerCase()} size="xs">
                        {risk.severity?.toUpperCase()}
                      </Badge>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed break-words">
                    {risk.description}
                  </p>

                  {/* Multi-document Provenance Tag */}
                  {risk.merged_sources?.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 font-mono min-w-0">
                      <span className="text-slate-400 font-sans">Merged across {risk.merged_sources.length} sources:</span>
                      {risk.merged_sources.map((src, si) => (
                        <span key={si} className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded text-[10px] break-all">
                          {src}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Potential Impact */}
                  {risk.potential_impact && (
                    <div className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100 min-w-0 break-words">
                      <span className="font-semibold text-slate-700">Potential Impact: </span>
                      <span>{risk.potential_impact}</span>
                    </div>
                  )}

                  {/* Verbatim Evidence & Mitigation */}
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs min-w-0">
                    <div className="flex flex-wrap sm:flex-nowrap items-start gap-2 text-slate-600 min-w-0 flex-1 max-w-full">
                      <span className="font-semibold text-slate-700 shrink-0">Mitigation:</span>
                      <span className="text-slate-800 font-medium break-words min-w-0">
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
                        className="text-amber-600 hover:text-amber-800 font-semibold inline-flex items-center gap-1 text-[11px] shrink-0 whitespace-nowrap"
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
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3 min-w-0 w-full max-w-full">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-indigo-600 shrink-0" />
                Delivery Forecasts & Confidence
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0">
                {(data.delayed_milestones_forecast || data.delivery_forecasts).map((f, i) => {
                  const forecastDisplay = evaluateDeliveryForecast(f);
                  return (
                  <div key={i} className="min-w-0 w-full max-w-full p-3.5 bg-slate-50 rounded-lg border border-slate-200 text-xs space-y-2 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-slate-800 min-w-0">
                      <span className="text-slate-900 font-bold break-words min-w-0">{f.milestone_name || f.deliverable || f.name}</span>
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
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 font-mono min-w-0">
                      <span className="break-words">
                        {forecastDisplay.isBothPast ? 'Original Target:' : 'Target:'}{' '}
                        <strong className="text-slate-700">{forecastDisplay.targetLabel}</strong>
                      </span>
                      {forecastDisplay.historicalForecast && (
                        <span className="text-slate-500 break-words">
                          Historical Forecast:{' '}
                          <strong className="text-slate-700">{forecastDisplay.historicalForecast}</strong> (elapsed)
                        </span>
                      )}
                      {forecastDisplay.showAsUpcomingForecast && forecastDisplay.upcomingForecast && (
                        <span className="break-words">Forecast: <strong className="text-indigo-600">{forecastDisplay.upcomingForecast}</strong></span>
                      )}
                    </div>
                    <p className="text-slate-600 text-[11px] leading-relaxed break-words">{forecastDisplay.explanation}</p>
                    {f.confidence !== undefined && (
                      <div className="text-[10px] text-slate-400">
                        Confidence: {(f.confidence * 100).toFixed(0)}%
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Raw JSON Debug */}
          <div className="pt-2 flex justify-end">
            <button
              onClick={() => setShowRaw(!showRaw)}
              className="text-xs text-slate-400 hover:text-slate-600 flex items-center gap-1"
            >
              <Code className="w-3.5 h-3.5" />
              {showRaw ? 'Hide Raw JSON' : 'View Raw API Response'}
            </button>
          </div>

          {showRaw && (
            <pre className="w-full max-w-full min-w-0 p-4 bg-slate-900 text-slate-100 rounded-xl text-xs font-mono overflow-x-auto whitespace-pre-wrap break-words">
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
