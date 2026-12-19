import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  Sparkles, 
  ShieldAlert, 
  FileCheck2, 
  AlertOctagon, 
  CheckCircle2, 
  AlertTriangle, 
  RefreshCw, 
  Sliders, 
  Copy, 
  Check, 
  Code,
  TrendingUp,
  HelpCircle,
  AlertCircle,
  Database,
  FileText,
} from 'lucide-react';
import Badge from '../components/Badge';
import HealthBreakdownSection from '../components/HealthBreakdownSection';
import { api } from '../services/api';
import { SAMPLE_DATASETS } from '../services/sampleData';
import { checkAnalysisOutdated, formatDeliverableOwner } from '../utils/dashboardUtils';
import { computeDocumentStats } from '../utils/documentUtils';
import { renderSafeText } from '../utils/safeRender';
import { getClassificationStyle } from '../utils/healthBreakdownUtils';
import { formatExecutiveSynthesis } from '../utils/healthSummaryUtils';

function formatDeliverableStatus(status) {
  const raw = typeof status === 'string' ? status.trim() : '';
  if (!raw || raw.toLowerCase() === 'unknown') {
    return { label: 'Not specified', variant: 'default' };
  }
  const low = raw.toLowerCase();
  if (low.includes('complete') || low === 'done' || low === 'delivered') {
    return { label: raw, variant: 'healthy' };
  }
  if (low.includes('delay') || low.includes('at risk') || low.includes('overdue')) {
    return { label: raw, variant: 'delayed' };
  }
  if (low.includes('progress') || low === 'active') {
    return { label: raw, variant: 'in_progress' };
  }
  if (low === 'pending') {
    return { label: raw, variant: 'pending' };
  }
  return { label: raw, variant: 'medium' };
}

export default function MultiAgentPage({
  preloadedText,
  preloadedFilename = null,
  onNavigate,
  onAnalysisComplete,
  focusView = 'orchestrator',
  knowledgeVersion = 0,
  sessionKnowledgeDirty = false,
  ragStatus = null,
  latestReport = null,
}) {
  // Default to full integrated corpus preset (index 4) if available, otherwise index 0
  const defaultDoc = SAMPLE_DATASETS.find(d => d.id === 'unified_corpus') || SAMPLE_DATASETS[0];
  const hasExplicitPreload = Boolean(typeof preloadedText === 'string' && preloadedText.trim());
  const [sourceMode, setSourceMode] = useState('text'); // 'text' | 'documents'
  const [inputText, setInputText] = useState(hasExplicitPreload ? preloadedText : defaultDoc.text);
  const [selectedFilename, setSelectedFilename] = useState(
    hasExplicitPreload ? (preloadedFilename || 'uploaded_document.txt') : defaultDoc.filename
  );
  const [uploadedDocs, setUploadedDocs] = useState([]);
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [userEditedInput, setUserEditedInput] = useState(hasExplicitPreload);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [topK, setTopK] = useState(8);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState('summary');
  const [showRaw, setShowRaw] = useState(false);
  const knownDocIdsRef = useRef(new Set());

  const fetchUploadedDocs = useCallback(async () => {
    try {
      setLoadingDocs(true);
      const res = await api.getDocuments();
      const stats = computeDocumentStats(res);
      const validIds = stats.documents.map((d) => d.document_id).filter(Boolean);
      const validIdSet = new Set(validIds);
      const knownPrevSet = knownDocIdsRef.current;
      knownDocIdsRef.current = validIdSet;
      setUploadedDocs(stats.documents);

      if (stats.documents.length > 0) {
        if (!userEditedInput || sourceMode === 'documents') {
          setSourceMode('documents');
          setSelectedDocIds((prev) => {
            if (!userEditedInput || prev.length === 0) return validIds;
            const kept = prev.filter((id) => validIdSet.has(id));
            // Keep existing selection intact while automatically picking up newly indexed documents
            const newlyIndexed = validIds.filter((id) => !knownPrevSet.has(id));
            return [...new Set([...kept, ...newlyIndexed])];
          });
        } else {
          setSelectedDocIds((prev) => prev.filter((id) => validIdSet.has(id)));
        }
      } else {
        setSelectedDocIds([]);
      }
    } catch {
      // Non-blocking when user stays on text/sample corpus mode
    } finally {
      setLoadingDocs(false);
    }
  }, [userEditedInput, sourceMode]);

  useEffect(() => {
    let active = true;
    api
      .getDocuments()
      .then((res) => {
        if (!active) return;
        const stats = computeDocumentStats(res);
        const validIds = stats.documents.map((d) => d.document_id).filter(Boolean);
        knownDocIdsRef.current = new Set(validIds);
        setUploadedDocs(stats.documents);
        if (!hasExplicitPreload && stats.documents.length > 0) {
          setSourceMode('documents');
          setSelectedDocIds(validIds);
        }
      })
      .catch(() => {
        // Non-blocking when user stays on text/sample corpus mode
      });
    return () => {
      active = false;
    };
  }, [hasExplicitPreload]);

  useEffect(() => {
    if (knowledgeVersion <= 0) return;
    const timer = setTimeout(() => {
      fetchUploadedDocs();
    }, 0);
    return () => clearTimeout(timer);
  }, [knowledgeVersion, fetchUploadedDocs]);

  const handleSourceModeChange = (nextMode) => {
    if (nextMode === sourceMode) return;
    setUserEditedInput(true);
    setSourceMode(nextMode);
    if (nextMode === 'documents' && selectedDocIds.length === 0 && uploadedDocs.length > 0) {
      setSelectedDocIds(uploadedDocs.map((d) => d.document_id).filter(Boolean));
    }
    setResult(null);
    setError(null);
  };

  const handleToggleDocId = (docId) => {
    setUserEditedInput(true);
    setResult(null);
    setError(null);
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleRunAnalysis = async () => {
    const isDocMode = sourceMode === 'documents';
    if (isDocMode && selectedDocIds.length === 0) return;
    if (!isDocMode && !inputText.trim()) return;
    try {
      setAnalyzing(true);
      setError(null);
      const res = isDocMode
        ? await api.analyzeProject({
            document_ids: selectedDocIds,
            top_k: Math.min(50, Math.max(topK, 25, selectedDocIds.length * 5)),
          })
        : await api.analyzeProject({
            text: inputText,
            top_k: topK,
            filename: selectedFilename,
          });
      setResult(res);
      if (typeof onAnalysisComplete === 'function') {
        onAnalysisComplete(res);
      }
      setActiveTab('summary');
    } catch (err) {
      setResult(null);
      setError(err.message || 'Complete analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  // Extract structured findings safely with dual-schema compatibility
  const scope = result?.scope_and_deliverables || result?.scope_analysis || {};
  const risk = result?.risk_and_forecasting || result?.risk_analysis || {};
  const blocker = result?.blockers_and_actions || result?.blocker_analysis || {};

  const deliverables = scope.expected_deliverables || [];
  const milestones = scope.milestones || [];
  const objectives = scope.objectives || [];
  const inScope = scope.in_scope || [];
  const outOfScope = scope.out_of_scope || [];
  const projectTitle = scope.project_title || result?.project_title || 'Project Intelligence Analysis';

  const risks = risk.risks || [];
  const riskLevel = risk.overall_risk_level || 'Low';
  const riskSummary = risk.delivery_concerns_summary || 'No critical delivery concerns detected based on evidence.';
  const delayedForecasts = risk.delayed_milestones_forecast || risk.delivery_forecasts || [];
  const dependencyGaps = risk.dependency_gaps || [];

  const blockers = blocker.active_blockers || blocker.blockers || [];
  const actionItems = blocker.action_items || [];
  const pendingDecisions = blocker.pending_decisions || [];
  const delayedActivities = blocker.delayed_activities || [];
  const unresolvedIssues = blocker.unresolved_issues || blocker.unresolved_questions || [];
  const sourcesAnalyzed = result?.sources_analyzed || [];

  const isSamplePresetActive =
    sourceMode === 'text' && SAMPLE_DATASETS.some((s) => s.filename === selectedFilename);

  const partialFailures = result?.partial_failures || result?.partial_failure_details || [];
  const hasFailures = partialFailures.length > 0 || Boolean(result?.has_partial_failures);

  const healthStatus =
    result?.health_breakdown?.classification ||
    result?.project_health ||
    result?.overall_health_status ||
    'Healthy';

  // Compute a valid health score ensuring it is never NaN, null, or undefined
  const healthScore =
    typeof result?.health_breakdown?.overall_score === 'number' && !isNaN(result.health_breakdown.overall_score)
      ? result.health_breakdown.overall_score
      : typeof result?.overall_health_score === 'number' && !isNaN(result.overall_health_score)
      ? result.overall_health_score
      : (healthStatus === 'Healthy' ? 92 : healthStatus === 'Needs Attention' ? 75 : healthStatus === 'At Risk' ? 52 : 32);

  const overallHealthStyle = getClassificationStyle(healthStatus);

  // Safe assessment date formatting (preserves backend ISO date + human timestamp without inventing dates)
  const rawDate = result?.generated_at || result?.timestamp;
  const parsedDate = rawDate ? new Date(rawDate) : null;
  const validDate = parsedDate && !isNaN(parsedDate.getTime()) ? parsedDate : null;
  const assessmentIsoDate = validDate ? validDate.toISOString().slice(0, 10) : 'Not specified';
  const displayTime = validDate ? validDate.toLocaleTimeString() : 'Completed';
  const displayFullDate = validDate ? `${assessmentIsoDate} (${validDate.toLocaleString()})` : 'Latest run';

  const reconciledExecutiveSummary = formatExecutiveSynthesis(
    result?.executive_summary,
    risks,
    delayedForecasts,
  );

  const handleCopyReport = () => {
    if (!result) return;
    const bd = result.health_breakdown;
    const breakdownText = bd
      ? `\nHEALTH DIMENSIONS:\n- Scope Clarity: ${bd.scope_clarity?.score ?? 'N/A'}/100 (${bd.scope_clarity?.status || 'N/A'}, Weight: ${typeof bd.scope_clarity?.weight === 'number' ? Math.round(bd.scope_clarity.weight * 100) + '%' : 'N/A'})\n- Timeline Risk: ${bd.timeline_risk?.score ?? 'N/A'}/100 (${bd.timeline_risk?.status || 'N/A'}, Weight: ${typeof bd.timeline_risk?.weight === 'number' ? Math.round(bd.timeline_risk.weight * 100) + '%' : 'N/A'})\n- Blocker Impact: ${bd.blocker_impact?.score ?? 'N/A'}/100 (${bd.blocker_impact?.status || 'N/A'}, Weight: ${typeof bd.blocker_impact?.weight === 'number' ? Math.round(bd.blocker_impact.weight * 100) + '%' : 'N/A'})\nRationale: ${bd.scoring_rationale || 'N/A'}\n`
      : '';
    const report = `AI PROJECT RISK ADVISOR - EXECUTIVE REPORT
Project: ${projectTitle}
Sources Analyzed: ${sourcesAnalyzed.join(', ') || selectedFilename}
Project Health Score: ${healthScore}/100 (${healthStatus})
Assessment Date: ${displayFullDate}
${breakdownText}
EXECUTIVE SUMMARY:
${reconciledExecutiveSummary || 'Executive summary unavailable.'}

KEY RECOMMENDATIONS:
${result.key_recommendations?.map((r, i) => `${i + 1}. ${r}`).join('\n') || 'None'}

SCOPE DELIVERABLES (${deliverables.length} items):
${deliverables.map(d => `- ${d.name} (Owner: ${formatDeliverableOwner(d.owner)}, Deadline: ${d.deadline || d.target_date || 'Not specified'}, Source Execution Status: ${formatDeliverableStatus(d.status).label})`).join('\n') || 'None'}

PROJECT DELIVERY MILESTONES (${milestones.length} items):
${milestones.map(m => `- ${m.name} (Owner: ${m.owner || 'Unknown'}, Target Date: ${m.target_date || 'Not specified'}, Status: ${formatDeliverableStatus(m.status).label})`).join('\n') || 'None'}

IDENTIFIED RISKS (${riskLevel.toUpperCase()} RISK, ${risks.length} findings):
${risks.map(r => `[${(r.category || 'General').toUpperCase()}] ${r.title} - ${r.description}`).join('\n') || 'None'}

SCHEDULE FORECASTS & OVERDUE WARNINGS (${delayedForecasts.length} forecasts):
${delayedForecasts.map(f => `- ${f.milestone_name} [${f.delay_severity}]: Source Target ${f.actual_deadline || 'Not specified'} | Forecast ${f.forecasted_date || 'Not specified'} — ${f.predicted_delay_reason}`).join('\n') || 'None'}

BLOCKERS (${blockers.length} active):
${blockers.map(b => `[${(b.severity || 'High').toUpperCase()}] ${renderSafeText(b.title || b.description)}`).join('\n') || 'None'}

ACTION ITEMS (${actionItems.length} items):
${actionItems.map(a => `- ${a.description} (Owner: ${a.assigned_person || a.assignee || 'Unassigned'}, Priority: ${a.priority || 'Medium'}, Deadline: ${a.deadline || a.due_date || 'Not specified'})`).join('\n') || 'None'}

PENDING DECISIONS (${pendingDecisions.length} decisions):
${pendingDecisions.map(d => `- ${d.description || d.title} (Decision Maker: ${d.decision_maker || 'Unknown'}, Deadline: ${d.deadline || 'Not specified'})`).join('\n') || 'None'}
`;
    navigator.clipboard.writeText(report);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  // Styling derived from overall classification via getClassificationStyle

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <Sparkles className="w-6 h-6 text-indigo-600" />
          {focusView === 'health' ? 'Project Health Intelligence' : 'Autonomous Multi-Agent Orchestrator'}
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          {focusView === 'health' ? (
            <>
              Evaluates <strong>Scope Clarity, Timeline Risk, and Blocker Impact</strong> with weighted contributions and explainable positive/negative drivers via the Multi-Agent Orchestrator.
            </>
          ) : (
            <>
              Executes the <strong>Scope Agent, Risk Agent, and Blocker Agent</strong> concurrently. Aggregates findings, computes a standardized 0-100 project health score, and synthesizes executive recommendations with partial failure resilience.
            </>
          )}
        </p>
      </div>

      {checkAnalysisOutdated(latestReport, ragStatus, sessionKnowledgeDirty).isOutdated && !result && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Knowledge base documents changed since the previous saved analysis. Run a fresh analysis below to incorporate the latest documents.
          </span>
        </div>
      )}

      {/* Input Box */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-sm font-bold text-slate-800 flex items-center gap-2">
              Project Input Source
            </label>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => handleSourceModeChange('text')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                  sourceMode === 'text'
                    ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Text / Sample Corpus</span>
              </button>
              <button
                type="button"
                onClick={() => handleSourceModeChange('documents')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                  sourceMode === 'documents'
                    ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                <span>Indexed Documents ({uploadedDocs.length})</span>
              </button>
            </div>
          </div>

          {sourceMode === 'text' ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 font-medium">Sample Presets (Demo):</span>
              {SAMPLE_DATASETS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => {
                    setUserEditedInput(true);
                    setInputText(s.text);
                    setSelectedFilename(s.filename);
                    setResult(null);
                    setError(null);
                  }}
                  className={`text-xs px-2.5 py-1 rounded transition cursor-pointer font-medium ${
                    s.id === 'unified_corpus'
                      ? 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs'
                      : 'bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-600'
                  }`}
                  title={`Sample Demonstration Corpus: ${s.name}`}
                >
                  {s.id === 'unified_corpus' ? '★ SAMPLE ECAP CORPUS (Demo)' : `${s.format} Demo`}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setSelectedDocIds(uploadedDocs.map((d) => d.document_id).filter(Boolean));
                }}
                className="text-xs px-2.5 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-medium cursor-pointer"
              >
                Select All ({uploadedDocs.length})
              </button>
              <button
                type="button"
                onClick={fetchUploadedDocs}
                disabled={loadingDocs}
                className="text-xs px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer inline-flex items-center gap-1"
              >
                <RefreshCw className={`w-3 h-3 ${loadingDocs ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          )}
        </div>

        {sourceMode === 'text' ? (
          <textarea
            rows={7}
            value={inputText}
            onChange={(e) => {
              setUserEditedInput(true);
              setInputText(e.target.value);
              setResult(null);
            }}
            placeholder="Paste comprehensive project documentation, charters, meeting notes, risk logs, or multi-format text..."
            className="w-full p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 focus:bg-white leading-relaxed transition"
          />
        ) : (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
            {uploadedDocs.length === 0 ? (
              <div className="py-4 text-center text-xs text-slate-500">
                No indexed documents found in ChromaDB.{' '}
                {typeof onNavigate === 'function' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('upload')}
                    className="text-indigo-600 underline font-semibold cursor-pointer"
                  >
                    Upload &amp; index documents first
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {uploadedDocs.map((doc) => {
                  const checked = selectedDocIds.includes(doc.document_id);
                  return (
                    <label
                      key={doc.document_id}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border text-xs cursor-pointer transition ${
                        checked
                          ? 'bg-indigo-50/70 border-indigo-400 text-indigo-900'
                          : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleDocId(doc.document_id)}
                          className="accent-indigo-600 rounded cursor-pointer"
                        />
                        <span className="font-medium truncate" title={doc.filename}>
                          {doc.filename}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-slate-500 shrink-0">
                        {doc.chunk_count}c
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex items-center gap-3 text-xs text-slate-600">
            <Sliders className="w-3.5 h-3.5" />
            <span>RAG Context Chunks (top_k):</span>
            <input
              type="range"
              min="1"
              max="15"
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
              className="w-20 accent-indigo-600 cursor-pointer"
            />
            <span className="font-mono font-bold text-indigo-600">{topK}</span>
            <span className="text-slate-400 text-[11px] ml-2">
              {sourceMode === 'documents'
                ? `${selectedDocIds.length} live indexed document(s) selected`
                : (
                  <>
                    Source:{' '}
                    <span className="font-mono text-slate-600">{selectedFilename}</span>{' '}
                    {isSamplePresetActive && (
                      <span className="ml-1 inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                        Sample / Demo Corpus
                      </span>
                    )}
                  </>
                )}
            </span>
          </div>

          <button
            onClick={handleRunAnalysis}
            disabled={analyzing || (sourceMode === 'documents' ? selectedDocIds.length === 0 : !inputText.trim())}
            className="px-6 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 text-white font-semibold text-sm rounded-xl transition shadow-md flex items-center gap-2 cursor-pointer"
          >
            {analyzing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Orchestrating 3 Agents in Parallel...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-yellow-300" />
                Run Complete Multi-Agent Analysis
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

      {/* Loading & Empty Guidance States */}
      {analyzing && (
        <div
          className="bg-white rounded-xl border border-indigo-200 p-8 shadow-xs text-center space-y-2.5"
          data-testid="multi-agent-loading-state"
        >
          <RefreshCw className="w-7 h-7 animate-spin text-indigo-600 mx-auto" />
          <p className="text-sm font-bold text-slate-800">
            Running Scope, Risk, and Blocker Agents...
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Synthesizing deliverables, project delivery milestones, overdue forecasts, blockers, and explainable 20% / 40% / 40% project health scores from backend responses.
          </p>
        </div>
      )}

      {!result && !analyzing && !error && (
        <div
          className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center space-y-2"
          data-testid="multi-agent-empty-state"
        >
          <p className="text-sm font-semibold text-slate-700">
            Ready to Analyze {sourceMode === 'documents' ? 'Selected Indexed Documents' : isSamplePresetActive ? 'Sample Demonstration Corpus (ECAP)' : 'Submitted Project Text'}
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            Click <strong>Run Complete Multi-Agent Analysis</strong> above to evaluate live backend findings, deliverables, overdue target dates, and the multi-dimensional Project Health Breakdown.
          </p>
        </div>
      )}

      {/* Synthesis Results Display */}
      {result && (
        <div className="space-y-6">
          {/* Executive Overview Banner */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              {/* Health Score Dial */}
              <div className="flex items-center gap-4">
                <div className={`w-20 h-20 rounded-2xl flex flex-col items-center justify-center border shadow-xs shrink-0 ${overallHealthStyle.bg} ${overallHealthStyle.border}`}>
                  <span className={`text-2xl font-black ${overallHealthStyle.accentText}`}>
                    {healthScore}
                  </span>
                  <span className="text-[10px] font-bold text-slate-500 uppercase">/ 100</span>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={healthStatus} size="md">
                      {healthStatus.toUpperCase()}
                    </Badge>
                    {sourceMode === 'documents' ? (
                      <Badge variant="info" size="xs">LIVE INDEXED DOCUMENTS</Badge>
                    ) : isSamplePresetActive ? (
                      <Badge variant="warning" size="xs">SAMPLE / DEMO CORPUS</Badge>
                    ) : (
                      <Badge variant="secondary" size="xs">SUBMITTED TEXT</Badge>
                    )}
                    <span className="text-xs text-slate-500 font-mono">
                      Assessment: {assessmentIsoDate !== 'Not specified' ? `${assessmentIsoDate} · ${displayTime}` : displayTime}
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-slate-900 mt-1 break-words">
                    {projectTitle}
                  </h2>
                  {sourcesAnalyzed.length > 0 && (
                    <p className="text-[11px] text-slate-500 font-mono mt-0.5 break-all">
                      Sources: {sourcesAnalyzed.join(', ')}
                    </p>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2">
                <button
                  onClick={handleCopyReport}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg transition flex items-center gap-1.5 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied Full Report' : 'Copy Executive Report'}
                </button>
              </div>
            </div>

            {/* Partial Failures Notification if any */}
            {hasFailures && (
              <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-amber-900 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Partial failure detected during multi-agent orchestration. Resilient fallback was applied: {partialFailures.join(', ')}
                </span>
              </div>
            )}

            {/* Executive Summary Paragraph */}
            <div>
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                Executive Synthesis
              </h3>
              <p className="text-sm text-slate-800 leading-relaxed font-sans">
                {reconciledExecutiveSummary || result.executive_summary}
              </p>
            </div>

            {/* Key Recommendations */}
            {result.key_recommendations?.length > 0 && (
              <div className="bg-indigo-50/60 rounded-xl border border-indigo-100 p-4 space-y-2">
                <h4 className="text-xs font-bold text-indigo-900 uppercase tracking-wider flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-indigo-600" />
                  Key Strategic Recommendations
                </h4>
                <ul className="space-y-1.5 text-xs text-indigo-950">
                  {result.key_recommendations.map((rec, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="font-bold text-indigo-600">#{i + 1}</span>
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Explainable Multi-Dimensional Project Health Breakdown */}
          <HealthBreakdownSection
            healthBreakdown={result.health_breakdown}
            overallStatus={healthStatus}
            overallScore={healthScore}
          />

          {/* Deep-Dive Agent Navigation Tabs */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex border-b border-slate-200 gap-4 overflow-x-auto">
              <button
                onClick={() => setActiveTab('summary')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition whitespace-nowrap cursor-pointer ${
                  activeTab === 'summary'
                    ? 'border-indigo-600 text-indigo-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Synthesized Overview
              </button>
              <button
                onClick={() => setActiveTab('scope')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'scope'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                Scope Agent Findings ({deliverables.length})
              </button>
              <button
                onClick={() => setActiveTab('risks')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'risks'
                    ? 'border-amber-600 text-amber-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Risk Agent Findings ({risks.length})
              </button>
              <button
                onClick={() => setActiveTab('blockers')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'blockers'
                    ? 'border-rose-600 text-rose-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <AlertOctagon className="w-3.5 h-3.5" />
                Blocker Agent Findings ({blockers.length})
              </button>
            </div>

            {/* Tab Contents */}
            {activeTab === 'summary' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/30 text-xs space-y-2">
                  <div className="flex items-center justify-between font-bold text-blue-900">
                    <span>Scope Extraction</span>
                    <Badge variant="low" size="xs">{deliverables.length} Deliverables</Badge>
                  </div>
                  <p className="text-slate-700">
                    <strong>Project:</strong> {projectTitle}
                  </p>
                  <p className="text-slate-600">
                    {deliverables.length} Deliverables, {milestones.length} Milestones, {inScope.length} In-scope items.
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/30 text-xs space-y-2">
                  <div className="flex items-center justify-between font-bold text-amber-900">
                    <span>Risk Forecast</span>
                    <Badge variant={riskLevel.toLowerCase() === 'critical' ? 'critical' : riskLevel.toLowerCase() === 'high' ? 'critical' : 'warning'} size="xs">
                      {riskLevel.toUpperCase()}
                    </Badge>
                  </div>
                  <p className="text-slate-700 font-medium">
                    {risks.length} Risk Findings across core categories.
                  </p>
                  <p className="text-slate-600 text-[11px] leading-relaxed">
                    {riskSummary}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/30 text-xs space-y-2">
                  <div className="flex items-center justify-between font-bold text-rose-900">
                    <span>Blockers & Actions</span>
                    <Badge variant={blockers.length > 0 ? 'critical' : 'healthy'} size="xs">
                      {blockers.length} BLOCKERS
                    </Badge>
                  </div>
                  <p className="text-slate-700">
                    {actionItems.length} Action Items, {pendingDecisions.length} Decisions, {delayedActivities.length} Delayed.
                  </p>
                  <p className="text-slate-600 text-[11px]">
                    Owners and designated decision-makers cross-referenced without hallucination.
                  </p>
                </div>
              </div>
            )}

            {activeTab === 'scope' && (
              <div className="space-y-5 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-800 pb-2 border-b border-slate-100">
                  <span>Analyzed Project Scope: <strong className="text-blue-700">{projectTitle}</strong></span>
                  <span className="text-slate-500 font-mono">
                    {deliverables.length} Deliverables • {milestones.length} Project Milestones • {objectives.length} Objectives
                  </span>
                </div>

                {/* Deliverables Table with explicit column headers explaining 'Not specified' */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Project Deliverables ({deliverables.length})
                    </h4>
                    <span className="text-[11px] text-slate-500">
                      &quot;Not specified&quot; means execution status was omitted in the source document (not fabricated).
                    </span>
                  </div>
                  {deliverables.length === 0 ? (
                    <p className="text-xs text-slate-400 italic py-4 text-center">No deliverables found in the provided input.</p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                      <table className="w-full min-w-[640px] text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[11px] uppercase tracking-wider">
                          <tr>
                            <th className="py-2 px-3">ID</th>
                            <th className="py-2 px-3">Deliverable</th>
                            <th className="py-2 px-3">Target Deadline</th>
                            <th className="py-2 px-3">Assigned Owner</th>
                            <th className="py-2 px-3 text-right">Execution Status (Source)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {deliverables.map((d, i) => {
                            const statusBadge = formatDeliverableStatus(d.status);
                            const dl = d.deadline && d.deadline !== 'Not specified' ? d.deadline : d.target_date || 'Not specified';
                            return (
                              <tr key={d.deliverable_id || i} className="hover:bg-slate-50/70">
                                <td className="py-2.5 px-3 font-mono text-[11px] text-blue-700 font-bold whitespace-nowrap">
                                  {d.deliverable_id || `DEL-${i + 1}`}
                                </td>
                                <td className="py-2.5 px-3 font-medium text-slate-800">{d.name}</td>
                                <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">{dl}</td>
                                <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{formatDeliverableOwner(d.owner)}</td>
                                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                  <Badge variant={statusBadge.variant} size="xs">
                                    {statusBadge.label}
                                  </Badge>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Analyzed Project Delivery Milestones (distinct from Platform Development Milestones) */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Project Delivery Milestones ({milestones.length})
                    </h4>
                    <span className="text-[11px] text-slate-500">
                      Dates and statuses reflect this analyzed enterprise project, independent of platform build status.
                    </span>
                  </div>
                  {milestones.length === 0 ? (
                    <p className="text-xs text-slate-400 italic py-3 text-center">No project milestones found in source documents.</p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                      <table className="w-full min-w-[600px] text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[11px] uppercase tracking-wider">
                          <tr>
                            <th className="py-2 px-3">ID</th>
                            <th className="py-2 px-3">Project Milestone</th>
                            <th className="py-2 px-3">Target Date (Source)</th>
                            <th className="py-2 px-3">Assigned Owner</th>
                            <th className="py-2 px-3 text-right">Status (Source)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {milestones.map((m, i) => {
                            const mBadge = formatDeliverableStatus(m.status);
                            return (
                              <tr key={m.milestone_id || i} className="hover:bg-slate-50/70">
                                <td className="py-2.5 px-3 font-mono text-[11px] text-indigo-700 font-bold whitespace-nowrap">
                                  {m.milestone_id || `MS-${i + 1}`}
                                </td>
                                <td className="py-2.5 px-3 font-medium text-slate-800">{m.name}</td>
                                <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">{m.target_date || 'Not specified'}</td>
                                <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{m.owner || 'Unknown'}</td>
                                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                  <Badge variant={mBadge.variant} size="xs">
                                    {mBadge.label}
                                  </Badge>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Scope Boundaries & Objectives */}
                {(objectives.length > 0 || inScope.length > 0 || outOfScope.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-1">
                    <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5">
                      <span className="font-bold text-slate-700 uppercase text-[11px]">Objectives ({objectives.length})</span>
                      {objectives.length > 0 ? (
                        <ul className="space-y-1 text-slate-600 list-disc pl-4">
                          {objectives.map((o, idx) => <li key={idx}>{o}</li>)}
                        </ul>
                      ) : <p className="text-slate-400 italic">None extracted.</p>}
                    </div>
                    <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5">
                      <span className="font-bold text-slate-700 uppercase text-[11px]">In-Scope ({inScope.length})</span>
                      {inScope.length > 0 ? (
                        <ul className="space-y-1 text-slate-600 list-disc pl-4">
                          {inScope.map((s, idx) => <li key={idx}>{s}</li>)}
                        </ul>
                      ) : <p className="text-slate-400 italic">None extracted.</p>}
                    </div>
                    <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5">
                      <span className="font-bold text-slate-700 uppercase text-[11px]">Out-of-Scope ({outOfScope.length})</span>
                      {outOfScope.length > 0 ? (
                        <ul className="space-y-1 text-slate-600 list-disc pl-4">
                          {outOfScope.map((o, idx) => <li key={idx}>{o}</li>)}
                        </ul>
                      ) : <p className="text-slate-400 italic">None extracted.</p>}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'risks' && (
              <div className="space-y-4 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-800 pb-2 border-b border-slate-100">
                  <span>Overall Risk Level: <Badge variant={riskLevel.toLowerCase() === 'critical' ? 'critical' : 'warning'} size="xs">{riskLevel.toUpperCase()}</Badge></span>
                  <span className="text-slate-500 font-mono">
                    {risks.length} Risk Findings • {delayedForecasts.length} Schedule Forecasts • {dependencyGaps.length} Dependency Gaps
                  </span>
                </div>

                {/* Schedule Forecasts & Overdue Delivery Warnings anchored to Assessment Date */}
                {delayedForecasts.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-indigo-900 uppercase tracking-wider">
                        Schedule Forecasts &amp; Overdue Delivery Warnings ({delayedForecasts.length})
                      </h4>
                      <span className="text-[11px] text-slate-500 font-mono">
                        Assessed: {assessmentIsoDate} (Target dates preserved verbatim from source)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {delayedForecasts.map((fc, idx) => (
                        <div key={idx} className="p-3 rounded-lg border border-slate-200 bg-slate-50/80 text-xs space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">{fc.milestone_name || fc.name}</span>
                            <div className="flex items-center gap-1.5">
                              {fc.status_label && (
                                <Badge variant={fc.delay_severity?.toLowerCase() === 'critical' ? 'critical' : 'warning'} size="xs">
                                  {fc.status_label}
                                </Badge>
                              )}
                              {fc.delay_severity && (
                                <Badge variant={fc.delay_severity.toLowerCase()} size="xs">
                                  {fc.delay_severity}
                                </Badge>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-slate-600">
                            <span>Source Target: <strong>{fc.actual_deadline || 'Date not specified'}</strong></span>
                            {fc.forecasted_date && fc.forecasted_date !== fc.actual_deadline && (
                              <span>Forecast: <strong className="text-indigo-700">{fc.forecasted_date}</strong></span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 leading-relaxed">{fc.predicted_delay_reason}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {risks.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-4 text-center">No active risk findings detected.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5">
                    {risks.map((r, i) => (
                      <div key={r.risk_id || i} className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-slate-800">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[10px] text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded font-bold">
                              {r.risk_id || `RSK-${i + 1}`}
                            </span>
                            <span>{r.title}</span>
                            {r.category && (
                              <Badge variant="info" size="xs">{r.category}</Badge>
                            )}
                            {(r.related_blocker_id || r.related_blocker_ids?.length > 0) && (
                              <span className="font-mono text-[10px] text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded font-bold">
                                Blocker: {r.related_blocker_id || r.related_blocker_ids[0]}
                              </span>
                            )}
                          </div>
                          <Badge variant={r.severity?.toLowerCase() === 'critical' ? 'critical' : r.severity?.toLowerCase() === 'high' ? 'warning' : 'medium'} size="xs">
                            {r.severity}
                          </Badge>
                        </div>
                        <p className="text-slate-600 text-[11px] leading-relaxed">{r.description}</p>
                        {r.suggested_mitigation && (
                          <p className="text-[11px] text-slate-700 bg-white p-2 rounded border border-slate-100">
                            <strong>Mitigation:</strong> {r.suggested_mitigation}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'blockers' && (
              <div className="space-y-4 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-800 pb-2 border-b border-slate-100">
                  <span>Blockers & Action Execution</span>
                  <span className="text-slate-500 font-mono">
                    {blockers.length} Blockers • {actionItems.length} Actions • {pendingDecisions.length} Decisions • {delayedActivities.length} Delayed • {unresolvedIssues.length} Issues
                  </span>
                </div>

                {/* Active Blockers */}
                {blockers.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-rose-800 uppercase tracking-wider flex items-center gap-1.5">
                      <AlertOctagon className="w-3.5 h-3.5 text-rose-600" />
                      Active Blockers ({blockers.length})
                    </h4>
                    <div className="grid grid-cols-1 gap-2">
                      {blockers.map((b, i) => (
                        <div key={b?.blocker_id || b?.id || i} className="p-3 bg-rose-50/50 rounded-lg border border-rose-200 text-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-slate-800">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[10px] text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded font-bold">
                                {b?.blocker_id || `BLK-${i + 1}`}
                              </span>
                              <span>{renderSafeText(b?.title || b?.description || `Blocker ${i + 1}`)}</span>
                              {(b?.related_risk_id || b?.related_risk_ids?.length > 0) && (
                                <span className="font-mono text-[10px] text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded font-bold">
                                  Risk: {b?.related_risk_id || b?.related_risk_ids[0]}
                                </span>
                              )}
                            </div>
                            <Badge variant={b?.severity?.toLowerCase() === 'critical' ? 'critical' : 'high'} size="xs">
                              {b?.severity || b?.impact_severity || 'HIGH'}
                            </Badge>
                          </div>
                          {b?.description && b?.title && <p className="text-slate-600 text-[11px]">{renderSafeText(b.description)}</p>}
                          {b?.assigned_owner && b.assigned_owner !== 'Unassigned' && (
                            <span className="text-[10px] text-slate-500">Owner: {b.assigned_owner}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Action Items */}
                {actionItems.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Action Items ({actionItems.length})
                    </h4>
                    <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                      <table className="w-full min-w-[600px] text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[11px]">
                          <tr>
                            <th className="py-2 px-3">Action Description</th>
                            <th className="py-2 px-3">Assignee</th>
                            <th className="py-2 px-3">Deadline</th>
                            <th className="py-2 px-3 text-right">Priority</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {actionItems.map((act, i) => (
                            <tr key={act.action_id || i} className="hover:bg-slate-50/50">
                              <td className="py-2 px-3 font-medium text-slate-800">{act.description}</td>
                              <td className="py-2 px-3 text-slate-600 font-mono whitespace-nowrap">{act.assigned_person || act.assignee || 'Unassigned'}</td>
                              <td className="py-2 px-3 text-slate-500 font-mono whitespace-nowrap">{act.deadline || act.due_date || 'Not specified'}</td>
                              <td className="py-2 px-3 text-right whitespace-nowrap">
                                <Badge variant={act.priority?.toLowerCase() === 'critical' ? 'critical' : 'medium'} size="xs">
                                  {act.priority || 'Medium'}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Pending Decisions */}
                {pendingDecisions.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <h4 className="text-xs font-bold text-indigo-900 uppercase tracking-wider flex items-center gap-1.5">
                      <HelpCircle className="w-3.5 h-3.5 text-indigo-600" />
                      Pending Decisions ({pendingDecisions.length})
                    </h4>
                    <div className="grid grid-cols-1 gap-2">
                      {pendingDecisions.map((dec, i) => (
                        <div key={dec.decision_id || i} className="p-3 bg-indigo-50/40 rounded-lg border border-indigo-200 text-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-slate-800">
                            <span>{dec.description || dec.title}</span>
                            <span className="text-indigo-700 font-mono text-[11px]">{dec.deadline || 'Not specified'}</span>
                          </div>
                          <p className="text-slate-600 text-[11px]">Decision Maker: <strong>{dec.decision_maker || 'Unknown'}</strong></p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Delayed Activities & Unresolved Issues */}
                {(delayedActivities.length > 0 || unresolvedIssues.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 text-xs">
                    {delayedActivities.length > 0 && (
                      <div className="p-3.5 rounded-lg border border-amber-200 bg-amber-50/40 space-y-1.5">
                        <h4 className="font-bold text-amber-900 uppercase text-[11px]">Delayed Activities ({delayedActivities.length})</h4>
                        <ul className="space-y-1 text-slate-700 list-disc pl-4">
                          {delayedActivities.map((act, idx) => (
                            <li key={act.activity_id || idx}>{renderSafeText(act)}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {unresolvedIssues.length > 0 && (
                      <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1.5">
                        <h4 className="font-bold text-slate-800 uppercase text-[11px]">Unresolved Issues ({unresolvedIssues.length})</h4>
                        <ul className="space-y-1 text-slate-700 list-disc pl-4">
                          {unresolvedIssues.map((iss, idx) => (
                            <li key={iss.issue_id || idx}>{renderSafeText(iss)}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Raw JSON Toggle */}
          <div className="pt-2 flex justify-end">
            <button
              onClick={() => setShowRaw(!showRaw)}
              className="text-xs text-slate-400 hover:text-slate-600 flex items-center gap-1 cursor-pointer"
            >
              <Code className="w-3.5 h-3.5" />
              {showRaw ? 'Hide Raw JSON' : 'View Raw API Response'}
            </button>
          </div>

          {showRaw && (
            <pre className="p-4 bg-slate-900 text-slate-100 rounded-xl text-xs font-mono overflow-x-auto">
              {JSON.stringify(result, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
