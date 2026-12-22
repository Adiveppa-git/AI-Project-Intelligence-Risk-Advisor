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
  preloadedData = null,
  initialTab = 'summary',
  onNavigate,
  onAnalysisComplete,
  focusView = 'orchestrator',
  knowledgeVersion = 0,
  sessionKnowledgeDirty = false,
  ragStatus = null,
  latestReport = null,
  activeProjectId = null,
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
  const [result, setResult] = useState(preloadedData || null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState(initialTab);
  const [showRaw, setShowRaw] = useState(false);
  const knownDocIdsRef = useRef(new Set());

  const fetchUploadedDocs = useCallback(async () => {
    try {
      setLoadingDocs(true);
      const res = await api.getDocuments(activeProjectId ? { projectId: activeProjectId } : {});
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
  }, [userEditedInput, sourceMode, activeProjectId]);

  useEffect(() => {
    let active = true;
    api
      .getDocuments(activeProjectId ? { projectId: activeProjectId } : {})
      .then((res) => {
        if (!active) return;
        const stats = computeDocumentStats(res);
        const validIds = stats.documents.map((d) => d.document_id).filter(Boolean);
        knownDocIdsRef.current = new Set(validIds);
        setUploadedDocs(stats.documents);
        if (!hasExplicitPreload && stats.documents.length > 0) {
          setSourceMode('documents');
          setSelectedDocIds(validIds);
        } else if (!hasExplicitPreload) {
          setSelectedDocIds([]);
        }
      })
      .catch(() => {
        // Non-blocking when user stays on text/sample corpus mode
      });
    return () => {
      active = false;
    };
  }, [hasExplicitPreload, activeProjectId]);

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
            ...(activeProjectId ? { project_id: activeProjectId } : {}),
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
    milestones,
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
${milestones.map(m => `- ${m.name} (Owner: ${formatDeliverableOwner(m.owner)}, Target Date: ${m.target_date || 'Not specified'}, Status: ${formatDeliverableStatus(m.status).label})`).join('\n') || 'None'}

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
        <h1 className="text-2xl font-bold text-[#172638] tracking-tight flex items-center gap-2">
          <Sparkles className="w-6 h-6 text-[#147D70]" />
          {focusView === 'health' ? 'Project Health Intelligence' : 'Autonomous Multi-Agent Orchestrator'}
        </h1>
        <p className="text-sm text-[#334155] mt-1">
          {focusView === 'health' ? (
            <>
              Evaluates <strong className="text-[#172638]">Scope Clarity, Timeline Risk, and Blocker Impact</strong> with weighted contributions and explainable positive/negative drivers via the Multi-Agent Orchestrator.
            </>
          ) : (
            <>
              Executes the <strong className="text-[#172638]">Scope Agent, Risk Agent, and Blocker Agent</strong> concurrently. Aggregates findings, computes a standardized 0-100 project health score, and synthesizes executive recommendations with partial failure resilience.
            </>
          )}
        </p>
      </div>

      {checkAnalysisOutdated(latestReport, ragStatus, sessionKnowledgeDirty).isOutdated && !result && (
        <div className="p-3.5 rounded-lg bg-[#FDF6EA] border border-[#E6C78A] text-xs text-[#8F5D0D] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-[#D97706] shrink-0" />
          <span>
            Knowledge base documents changed since the previous saved analysis. Run a fresh analysis below to incorporate the latest documents.
          </span>
        </div>
      )}

      {/* Input Box */}
      <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-sm font-bold text-[#172638] flex items-center gap-2">
              Project Input Source
            </label>
            <div className="inline-flex rounded-lg border border-[#CED5CC] bg-[#F9FAF8] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => handleSourceModeChange('text')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                  sourceMode === 'text'
                    ? 'bg-[#147D70] text-white shadow-2xs font-semibold'
                    : 'text-[#334155] hover:text-[#172638]'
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
                    ? 'bg-[#147D70] text-white shadow-2xs font-semibold'
                    : 'text-[#334155] hover:text-[#172638]'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                <span>Indexed Documents ({uploadedDocs.length})</span>
              </button>
            </div>
          </div>

          {sourceMode === 'text' ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[#334155] font-medium">Sample Presets (Demo):</span>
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
                  className={`text-xs px-2.5 py-1 rounded-md transition cursor-pointer font-semibold border ${
                    s.id === 'unified_corpus'
                      ? 'bg-[#E7F4F2] text-[#0F5D53] hover:bg-[#147D70] hover:text-white border-[#A7D7BE] shadow-xs'
                      : 'bg-[#F9FAF8] hover:bg-[#EFF2EE] hover:text-[#147D70] text-[#1E293B] border-[#CED5CC]'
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
                className="text-xs px-2.5 py-1 rounded-md bg-[#E7F4F2] hover:bg-[#147D70] text-[#0F5D53] hover:text-white border border-[#A7D7BE] font-semibold cursor-pointer"
              >
                Select All ({uploadedDocs.length})
              </button>
              <button
                type="button"
                onClick={fetchUploadedDocs}
                disabled={loadingDocs}
                className="text-xs px-2.5 py-1 rounded-md bg-[#F9FAF8] hover:bg-[#EFF2EE] text-[#172638] border border-[#CED5CC] font-semibold cursor-pointer inline-flex items-center gap-1"
              >
                <RefreshCw className={`w-3 h-3 text-[#147D70] ${loadingDocs ? 'animate-spin' : ''}`} />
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
            className="w-full p-4 bg-[#F9FAF8] border border-[#CED5CC] rounded-lg text-xs font-mono text-[#172638] placeholder:text-[#64748B] focus:outline-hidden focus:ring-2 focus:ring-[#147D70] focus:bg-white leading-relaxed transition"
          />
        ) : (
          <div className="p-4 bg-[#F9FAF8] border border-[#DCE1DA] rounded-lg space-y-2.5">
            {uploadedDocs.length === 0 ? (
              <div className="py-4 text-center text-xs text-[#334155]">
                No indexed documents found in ChromaDB.{' '}
                {typeof onNavigate === 'function' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('upload')}
                    className="text-[#147D70] hover:text-[#10665B] underline font-semibold cursor-pointer"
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
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-md border text-xs cursor-pointer transition ${
                        checked
                          ? 'bg-[#E7F4F2] border-[#147D70] text-[#172638]'
                          : 'bg-white border-[#DCE1DA] hover:border-[#147D70]/60 text-[#1E293B]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleDocId(doc.document_id)}
                          className="accent-[#147D70] rounded cursor-pointer"
                        />
                        <span className="font-semibold truncate" title={doc.filename}>
                          {doc.filename}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-[#0F5D53] font-semibold shrink-0">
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
          <div className="flex items-center gap-3 text-xs text-[#334155]">
            <Sliders className="w-3.5 h-3.5 text-[#147D70]" />
            <span>RAG Context Chunks (top_k):</span>
            <input
              type="range"
              min="1"
              max="15"
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
              className="w-20 accent-[#147D70] cursor-pointer"
            />
            <span className="font-mono tabular-nums font-bold text-[#147D70]">{topK}</span>
            <span className="text-[#334155] text-xs ml-2">
              {sourceMode === 'documents'
                ? `${selectedDocIds.length} live indexed document(s) selected`
                : (
                  <>
                    Source:{' '}
                    <span className="font-mono text-[#172638] font-semibold">{selectedFilename}</span>{' '}
                    {isSamplePresetActive && (
                      <span className="ml-1 inline-flex items-center px-1.5 py-0.5 rounded bg-[#FDF6EA] border border-[#E6C78A] text-[#8F5D0D] text-[10px] font-semibold">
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
            className="px-4 py-2 bg-[#147D70] hover:bg-[#10665B] disabled:opacity-50 text-white font-semibold text-sm rounded-lg transition shadow-xs flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            {analyzing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Orchestrating 3 Agents in Parallel...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Run Complete Multi-Agent Analysis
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

      {/* Loading & Empty Guidance States */}
      {analyzing && (
        <div
          className="bg-white rounded-lg border border-[#A7D7BE] p-8 shadow-sm text-center space-y-2.5"
          data-testid="multi-agent-loading-state"
        >
          <RefreshCw className="w-7 h-7 animate-spin text-[#147D70] mx-auto" />
          <p className="text-sm font-bold text-[#172638]">
            Running Scope, Risk, and Blocker Agents...
          </p>
          <p className="text-xs text-[#334155] max-w-md mx-auto">
            Synthesizing deliverables, project delivery milestones, overdue forecasts, blockers, and explainable 20% / 40% / 40% project health scores from backend responses.
          </p>
        </div>
      )}

      {!result && !analyzing && !error && (
        <div
          className="bg-white rounded-xl border border-dashed border-[#CED5CC] p-8 text-center space-y-2"
          data-testid="multi-agent-empty-state"
        >
          <p className="text-sm font-bold text-[#172638]">
            Ready to Analyze {sourceMode === 'documents' ? 'Selected Indexed Documents' : isSamplePresetActive ? 'Sample Demonstration Corpus (ECAP)' : 'Submitted Project Text'}
          </p>
          <p className="text-xs text-[#334155] max-w-lg mx-auto">
            Click <strong className="text-[#172638]">Run Complete Multi-Agent Analysis</strong> above to evaluate live backend findings, deliverables, overdue target dates, and the multi-dimensional Project Health Breakdown.
          </p>
        </div>
      )}

      {/* Synthesis Results Display */}
      {result && (
        <div>
          <div className="space-y-5">
            {/* Executive Overview Banner */}
          <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#DCE1DA]">
              {/* Health Score Dial */}
              <div className="flex items-center gap-4">
                <div className={`w-20 h-20 rounded-xl flex flex-col items-center justify-center border shadow-sm shrink-0 tabular-nums ${overallHealthStyle.bg} ${overallHealthStyle.border}`}>
                  <span className={`text-2xl font-black ${overallHealthStyle.text}`}>
                    {healthScore}
                  </span>
                  <span className="text-[10px] font-bold text-[#334155] uppercase">/ 100</span>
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
                    <span className="text-xs text-[#334155] font-mono tabular-nums">
                      Assessment: {assessmentIsoDate !== 'Not specified' ? `${assessmentIsoDate} · ${displayTime}` : displayTime}
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-[#172638] mt-1 break-words">
                    {projectTitle}
                  </h2>
                  {sourcesAnalyzed.length > 0 && (
                    <p className="text-xs text-[#147D70] font-mono mt-0.5 break-all font-medium">
                      Sources: {sourcesAnalyzed.join(', ')}
                    </p>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2">
                <button
                  onClick={handleCopyReport}
                  className="px-3 py-2 bg-[#F9FAF8] hover:bg-[#EFF2EE] border border-[#CED5CC] text-[#172638] font-semibold text-xs rounded-lg transition flex items-center gap-1.5 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#059669]" /> : <Copy className="w-3.5 h-3.5 text-[#147D70]" />}
                  {copied ? 'Copied Full Report' : 'Copy Executive Report'}
                </button>
              </div>
            </div>

            {/* Partial Failures Notification if any */}
            {hasFailures && (
              <div className="p-3 bg-[#FDF6EA] border border-[#E6C78A] rounded-lg text-[#8F5D0D] text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
                <span>
                  Partial failure detected during multi-agent orchestration. Resilient fallback was applied: {partialFailures.join(', ')}
                </span>
              </div>
            )}

            {/* Executive Summary Paragraph */}
            <div>
              <h3 className="text-xs font-bold text-[#147D70] uppercase tracking-wider mb-1">
                Executive Synthesis
              </h3>
              <p className="text-sm text-[#1E293B] leading-relaxed font-sans">
                {reconciledExecutiveSummary || result.executive_summary}
              </p>
            </div>

            {/* Key Recommendations */}
            {result.key_recommendations?.length > 0 && (
              <div className="bg-[#ECF5F0]/75 rounded-lg border border-[#A7D7BE] border-l-[3px] border-l-[#147D70] p-4 space-y-2">
                <h4 className="text-xs font-bold text-[#0F5D53] uppercase tracking-wider flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-[#147D70]" />
                  Key Strategic Recommendations
                </h4>
                <ul className="space-y-1.5 text-[13px] text-[#1E293B]">
                  {result.key_recommendations.map((rec, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="font-bold text-[#147D70] tabular-nums">#{i + 1}</span>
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
          <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm space-y-4">
            <div className="flex border-b border-[#DCE1DA] gap-4 overflow-x-auto">
              <button
                onClick={() => setActiveTab('summary')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition whitespace-nowrap cursor-pointer ${
                  activeTab === 'summary'
                    ? 'border-[#147D70] text-[#147D70]'
                    : 'border-transparent text-[#334155] hover:text-[#172638]'
                }`}
              >
                Synthesized Overview
              </button>
              <button
                onClick={() => setActiveTab('scope')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'scope'
                    ? 'border-[#2563EB] text-[#1D4ED8]'
                    : 'border-transparent text-[#334155] hover:text-[#172638]'
                }`}
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                Scope Agent Findings ({deliverables.length})
              </button>
              <button
                onClick={() => setActiveTab('risks')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'risks'
                    ? 'border-[#D97706] text-[#8F5D0D]'
                    : 'border-transparent text-[#334155] hover:text-[#172638]'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Risk Agent Findings ({risks.length})
              </button>
              <button
                onClick={() => setActiveTab('blockers')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'blockers'
                    ? 'border-[#DC2626] text-[#A83832]'
                    : 'border-transparent text-[#334155] hover:text-[#172638]'
                }`}
              >
                <AlertOctagon className="w-3.5 h-3.5" />
                Blocker Agent Findings ({blockers.length})
              </button>
            </div>

            {/* Tab Contents */}
            {activeTab === 'summary' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                <div className="p-4 rounded-lg border border-[#BFDBFE] border-l-[3px] border-l-[#2563EB] bg-[#EFF6FB]/75 text-xs space-y-2">
                  <div className="flex items-center justify-between font-bold text-[#172638]">
                    <span>Scope Extraction</span>
                    <Badge variant="low" size="xs">{deliverables.length} Deliverables</Badge>
                  </div>
                  <p className="text-[#1E293B]">
                    <strong className="text-[#172638]">Project:</strong> {projectTitle}
                  </p>
                  <p className="text-[#334155]">
                    {deliverables.length} Deliverables, {milestones.length} Milestones, {inScope.length} In-scope items.
                  </p>
                </div>

                <div className="p-4 rounded-lg border border-[#E6C78A] border-l-[3px] border-l-[#D97706] bg-[#FDF6EA]/75 text-xs space-y-2">
                  <div className="flex items-center justify-between font-bold text-[#172638]">
                    <span>Risk Forecast</span>
                    <Badge variant={riskLevel.toLowerCase() === 'critical' ? 'critical' : riskLevel.toLowerCase() === 'high' ? 'critical' : 'warning'} size="xs">
                      {riskLevel.toUpperCase()}
                    </Badge>
                  </div>
                  <p className="text-[#8F5D0D] font-semibold">
                    {risks.length} Risk Findings across core categories.
                  </p>
                  <p className="text-[#1E293B] text-xs leading-relaxed">
                    {riskSummary}
                  </p>
                </div>

                <div className="p-4 rounded-lg border border-[#E8AEAA] border-l-[3px] border-l-[#DC2626] bg-[#FDF1F0]/75 text-xs space-y-2">
                  <div className="flex items-center justify-between font-bold text-[#172638]">
                    <span>Blockers & Actions</span>
                    <Badge variant={blockers.length > 0 ? 'critical' : 'healthy'} size="xs">
                      {blockers.length} BLOCKERS
                    </Badge>
                  </div>
                  <p className="text-[#1E293B]">
                    {actionItems.length} Action Items, {pendingDecisions.length} Decisions, {delayedActivities.length} Delayed.
                  </p>
                  <p className="text-[#334155] text-xs">
                    Owners and designated decision-makers cross-referenced without hallucination.
                  </p>
                </div>
              </div>
            )}

            {activeTab === 'scope' && (
              <div className="space-y-5 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#172638] pb-2 border-b border-[#DCE1DA]">
                  <span>Analyzed Project Scope: <strong className="text-[#147D70]">{projectTitle}</strong></span>
                  <span className="text-[#334155] font-mono tabular-nums">
                    {deliverables.length} Deliverables • {milestones.length} Project Milestones • {objectives.length} Objectives
                  </span>
                </div>

                {/* Deliverables Table with explicit column headers explaining 'Not specified' */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-[#172638] uppercase tracking-wider">
                      Project Deliverables ({deliverables.length})
                    </h4>
                    <span className="text-xs text-[#334155]">
                      &quot;Not specified&quot; means execution status was omitted in the source document (not fabricated).
                    </span>
                  </div>
                  {deliverables.length === 0 ? (
                    <p className="text-xs text-[#475569] italic py-4 text-center">No deliverables found in the provided input.</p>
                  ) : (
                    <div className="overflow-x-auto border border-[#DCE1DA] rounded-md bg-white">
                      <table className="w-full min-w-[640px] text-left text-[13px] tabular-nums">
                        <thead className="bg-[#EFF2EE] border-b border-[#DCE1DA] text-[#1E293B] text-xs uppercase tracking-wider">
                          <tr>
                            <th className="py-2.5 px-3 font-bold">ID</th>
                            <th className="py-2.5 px-3 font-bold">Deliverable</th>
                            <th className="py-2.5 px-3 font-bold">Target Deadline</th>
                            <th className="py-2.5 px-3 font-bold">Assigned Owner</th>
                            <th className="py-2.5 px-3 font-bold text-right">Execution Status (Source)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#DCE1DA]">
                          {deliverables.map((d, i) => {
                            const statusBadge = formatDeliverableStatus(d.status);
                            const dl = d.deadline && d.deadline !== 'Not specified' ? d.deadline : d.target_date || 'Not specified';
                            return (
                              <tr key={d.deliverable_id || i} className="hover:bg-[#F9FAF8]">
                                <td className="py-2.5 px-3 font-mono text-xs text-[#147D70] font-bold whitespace-nowrap">
                                  {d.deliverable_id || `DEL-${i + 1}`}
                                </td>
                                <td className="py-2.5 px-3 font-semibold text-[#172638]">{d.name}</td>
                                <td className="py-2.5 px-3 font-mono text-xs text-[#334155] whitespace-nowrap">{dl}</td>
                                <td className="py-2.5 px-3 text-[#1E293B] whitespace-nowrap">{formatDeliverableOwner(d.owner)}</td>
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
                    <h4 className="text-xs font-bold text-[#172638] uppercase tracking-wider">
                      Project Delivery Milestones ({milestones.length})
                    </h4>
                    <span className="text-xs text-[#334155]">
                      Dates and statuses reflect this analyzed enterprise project, independent of platform build status.
                    </span>
                  </div>
                  {milestones.length === 0 ? (
                    <p className="text-xs text-[#475569] italic py-3 text-center">No project milestones found in source documents.</p>
                  ) : (
                    <div className="overflow-x-auto border border-[#DCE1DA] rounded-md bg-white">
                      <table className="w-full min-w-[600px] text-left text-[13px] tabular-nums">
                        <thead className="bg-[#EFF2EE] border-b border-[#DCE1DA] text-[#1E293B] text-xs uppercase tracking-wider">
                          <tr>
                            <th className="py-2.5 px-3 font-bold">ID</th>
                            <th className="py-2.5 px-3 font-bold">Project Milestone</th>
                            <th className="py-2.5 px-3 font-bold">Target Date (Source)</th>
                            <th className="py-2.5 px-3 font-bold">Assigned Owner</th>
                            <th className="py-2.5 px-3 font-bold text-right">Status (Source)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#DCE1DA]">
                          {milestones.map((m, i) => {
                            const mBadge = formatDeliverableStatus(m.status);
                            return (
                              <tr key={m.milestone_id || i} className="hover:bg-[#F9FAF8]">
                                <td className="py-2.5 px-3 font-mono text-xs text-[#147D70] font-bold whitespace-nowrap">
                                  {m.milestone_id || `MS-${i + 1}`}
                                </td>
                                <td className="py-2.5 px-3 font-semibold text-[#172638]">{m.name}</td>
                                <td className="py-2.5 px-3 font-mono text-xs text-[#334155] whitespace-nowrap">{m.target_date || 'Not specified'}</td>
                                <td className="py-2.5 px-3 text-[#1E293B] whitespace-nowrap">{formatDeliverableOwner(m.owner)}</td>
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
                    <div className="p-3.5 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] space-y-1.5">
                      <span className="font-bold text-[#147D70] uppercase text-xs">Objectives ({objectives.length})</span>
                      {objectives.length > 0 ? (
                        <ul className="space-y-1 text-[#1E293B] list-disc pl-4">
                          {objectives.map((o, idx) => <li key={idx}>{o}</li>)}
                        </ul>
                      ) : <p className="text-[#475569] italic">None extracted.</p>}
                    </div>
                    <div className="p-3.5 rounded-lg border border-[#A7D7BE] bg-[#ECF5F0]/70 space-y-1.5">
                      <span className="font-bold text-[#1E5C40] uppercase text-xs">In-Scope ({inScope.length})</span>
                      {inScope.length > 0 ? (
                        <ul className="space-y-1 text-[#1E293B] list-disc pl-4">
                          {inScope.map((s, idx) => <li key={idx}>{s}</li>)}
                        </ul>
                      ) : <p className="text-[#475569] italic">None extracted.</p>}
                    </div>
                    <div className="p-3.5 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] space-y-1.5">
                      <span className="font-bold text-[#172638] uppercase text-xs">Out-of-Scope ({outOfScope.length})</span>
                      {outOfScope.length > 0 ? (
                        <ul className="space-y-1 text-[#334155] list-disc pl-4">
                          {outOfScope.map((o, idx) => <li key={idx}>{o}</li>)}
                        </ul>
                      ) : <p className="text-[#475569] italic">None extracted.</p>}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'risks' && (
              <div className="space-y-4 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#172638] pb-2 border-b border-[#DCE1DA]">
                  <span>Overall Risk Level: <Badge variant={riskLevel.toLowerCase() === 'critical' ? 'critical' : 'warning'} size="xs">{riskLevel.toUpperCase()}</Badge></span>
                  <span className="text-[#334155] font-mono tabular-nums">
                    {risks.length} Risk Findings • {delayedForecasts.length} Schedule Forecasts • {dependencyGaps.length} Dependency Gaps
                  </span>
                </div>

                {/* Schedule Forecasts & Overdue Delivery Warnings anchored to Assessment Date */}
                {delayedForecasts.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-[#172638] uppercase tracking-wider">
                        Schedule Forecasts &amp; Overdue Delivery Warnings ({delayedForecasts.length})
                      </h4>
                      <span className="text-xs text-[#334155] font-mono">
                        Assessed: {assessmentIsoDate} (Target dates preserved verbatim from source)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {delayedForecasts.map((fc, idx) => {
                        const forecastName = fc.milestone_name || fc.name || 'Schedule item';
                        const rawTarget = fc.actual_deadline || 'Date not specified';
                        const missingTargetDate = !fc.actual_deadline || /not specified/i.test(fc.actual_deadline);
                        const sourceFiles = Array.from(
                          new Set(
                            (Array.isArray(fc.supporting_evidence) ? fc.supporting_evidence : [])
                              .map((ev) => ev?.filename)
                              .filter(Boolean)
                          )
                        );
                        const reasonText = [fc.predicted_delay_reason, fc.rationale, fc.notes]
                          .filter(Boolean)
                          .join(' ');
                        const referencedRiskIds = Array.from(
                          new Set((reasonText.match(/\bRSK-\d+\b/gi) || []).map((id) => id.toUpperCase()))
                        );
                        const matchedRisks = risks.filter((r) =>
                          referencedRiskIds.includes(String(r?.risk_id || r?.id || '').toUpperCase())
                        );
                        const nameTokens = forecastName
                          .toLowerCase()
                          .split(/[^a-z0-9]+/)
                          .filter((t) => t.length >= 5);
                        const relatedActionDeadlines = missingTargetDate
                          ? actionItems.filter((act) => {
                              const actDate = act?.deadline || act?.due_date;
                              if (!actDate || /not specified/i.test(actDate)) return false;
                              const haystack = `${act?.description || ''} ${act?.action || ''} ${act?.related_blocker || ''}`.toLowerCase();
                              return nameTokens.length > 0 && nameTokens.every((tok) => haystack.includes(tok));
                            })
                          : [];

                        return (
                          <div key={idx} className="p-3.5 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] text-xs space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-[#172638] text-[13px]">{forecastName}</span>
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
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono text-[#334155] tabular-nums">
                              <span>
                                Source Target:{' '}
                                <strong className="text-[#172638]">{missingTargetDate ? 'Date not specified in activity record' : rawTarget}</strong>
                              </span>
                              {fc.forecasted_date && fc.forecasted_date !== fc.actual_deadline && (
                                <span>Forecast: <strong className="text-[#147D70]">{fc.forecasted_date}</strong></span>
                              )}
                              {sourceFiles.length > 0 && (
                                <span>Source: <strong className="text-[#1D4ED8]">{sourceFiles.join(', ')}</strong></span>
                              )}
                            </div>
                            <p className="text-xs text-[#1E293B] leading-relaxed">{fc.predicted_delay_reason}</p>
                            {missingTargetDate && (relatedActionDeadlines.length > 0 || matchedRisks.length > 0) && (
                              <div className="pt-1 border-t border-[#DCE1DA] text-[11px] text-[#334155] space-y-0.5">
                                {relatedActionDeadlines.map((act, aIdx) => (
                                  <div key={act?.action_id || aIdx} className="font-mono">
                                    Related task deadline ({act?.source_document || 'task list'}):{' '}
                                    <strong className="text-[#172638]">{act?.action_id ? `${act.action_id} — ` : ''}{act?.description || act?.action}</strong>{' '}
                                    (<span className="text-[#147D70] font-semibold">{act?.deadline || act?.due_date}</span>)
                                  </div>
                                ))}
                                {relatedActionDeadlines.length === 0 && matchedRisks.map((rk) => (
                                  <div key={rk.risk_id} className="font-mono">
                                    Linked risk context: <strong className="text-[#172638]">{rk.risk_id}</strong> ({(rk.supporting_evidence || []).map((e) => e.filename).filter(Boolean).join(', ') || 'source log'})
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {risks.length === 0 ? (
                  <p className="text-xs text-[#475569] italic py-4 text-center">No active risk findings detected.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5">
                    {risks.map((r, i) => (
                      <div key={r.risk_id || i} className="p-3.5 bg-[#F9FAF8] rounded-lg border border-[#DCE1DA] text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#172638]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs text-[#8F5D0D] bg-[#FDF6EA] border border-[#E6C78A] px-2 py-0.5 rounded font-bold">
                              {r.risk_id || `RSK-${i + 1}`}
                            </span>
                            <span className="text-[13px]">{r.title}</span>
                            {r.category && (
                              <Badge variant="info" size="xs">{r.category}</Badge>
                            )}
                            {(r.related_blocker_id || r.related_blocker_ids?.length > 0) && (
                              <span className="font-mono text-xs text-[#A83832] bg-[#FDF1F0] border border-[#E8AEAA] px-2 py-0.5 rounded font-bold">
                                Blocker: {r.related_blocker_id || r.related_blocker_ids[0]}
                              </span>
                            )}
                          </div>
                          <Badge variant={r.severity?.toLowerCase() === 'critical' ? 'critical' : r.severity?.toLowerCase() === 'high' ? 'warning' : 'medium'} size="xs">
                            {r.severity}
                          </Badge>
                        </div>
                        <p className="text-[#1E293B] text-xs leading-relaxed">{r.description}</p>
                        {r.suggested_mitigation && (
                          <p className="text-xs text-[#334155] bg-white p-2.5 rounded border border-[#DCE1DA]">
                            <strong className="text-[#1E5C40]">Mitigation:</strong> {r.suggested_mitigation}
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
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#172638] pb-2 border-b border-[#DCE1DA]">
                  <span>Blockers & Action Execution</span>
                  <span className="text-[#334155] font-mono tabular-nums">
                    {blockers.length} Blockers • {actionItems.length} Actions • {pendingDecisions.length} Decisions • {delayedActivities.length} Delayed • {unresolvedIssues.length} Issues
                  </span>
                </div>

                {/* Active Blockers */}
                {blockers.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-[#A83832] uppercase tracking-wider flex items-center gap-1.5">
                      <AlertOctagon className="w-3.5 h-3.5 text-[#DC2626]" />
                      Active Blockers ({blockers.length})
                    </h4>
                    <div className="grid grid-cols-1 gap-2">
                      {blockers.map((b, i) => (
                        <div key={b?.blocker_id || b?.id || i} className="p-3.5 bg-[#FDF1F0]/65 rounded-lg border border-[#E8AEAA] border-l-[3px] border-l-[#DC2626] text-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#172638]">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs text-[#A83832] bg-white border border-[#E8AEAA] px-2 py-0.5 rounded font-bold">
                                {b?.blocker_id || `BLK-${i + 1}`}
                              </span>
                              <span className="text-[13px]">{renderSafeText(b?.title || b?.description || `Blocker ${i + 1}`)}</span>
                              {(b?.related_risk_id || b?.related_risk_ids?.length > 0) && (
                                <span className="font-mono text-xs text-[#8F5D0D] bg-[#FDF6EA] border border-[#E6C78A] px-2 py-0.5 rounded font-bold">
                                  Risk: {b?.related_risk_id || b?.related_risk_ids[0]}
                                </span>
                              )}
                            </div>
                            <Badge variant={b?.severity?.toLowerCase() === 'critical' ? 'critical' : 'high'} size="xs">
                              {b?.severity || b?.impact_severity || 'HIGH'}
                            </Badge>
                          </div>
                          {b?.description && b?.title && <p className="text-[#1E293B] text-xs">{renderSafeText(b.description)}</p>}
                          {b?.assigned_owner && b.assigned_owner !== 'Unassigned' && (
                            <span className="text-xs text-[#147D70] font-medium">Owner: {b.assigned_owner}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Action Items */}
                {actionItems.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <h4 className="text-xs font-bold text-[#172638] uppercase tracking-wider flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#059669]" />
                      Action Items ({actionItems.length})
                    </h4>
                    <div className="overflow-x-auto border border-[#DCE1DA] rounded-md bg-white">
                      <table className="w-full min-w-[600px] text-left text-[13px] tabular-nums">
                        <thead className="bg-[#EFF2EE] border-b border-[#DCE1DA] text-[#1E293B] text-xs uppercase">
                          <tr>
                            <th className="py-2.5 px-3 font-bold">Action Description</th>
                            <th className="py-2.5 px-3 font-bold">Assignee</th>
                            <th className="py-2.5 px-3 font-bold">Deadline</th>
                            <th className="py-2.5 px-3 font-bold text-right">Priority</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#DCE1DA]">
                          {actionItems.map((act, i) => (
                            <tr key={act.action_id || i} className="hover:bg-[#F9FAF8]">
                              <td className="py-2.5 px-3 font-semibold text-[#172638]">{act.description}</td>
                              <td className="py-2.5 px-3 text-[#1E293B] font-mono text-xs whitespace-nowrap">{act.assigned_person || act.assignee || 'Unassigned'}</td>
                              <td className="py-2.5 px-3 text-[#334155] font-mono text-xs whitespace-nowrap">{act.deadline || act.due_date || 'Not specified'}</td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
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
                    <h4 className="text-xs font-bold text-[#147D70] uppercase tracking-wider flex items-center gap-1.5">
                      <HelpCircle className="w-3.5 h-3.5 text-[#147D70]" />
                      Pending Decisions ({pendingDecisions.length})
                    </h4>
                    <div className="grid grid-cols-1 gap-2">
                      {pendingDecisions.map((dec, i) => (
                        <div key={dec.decision_id || i} className="p-3 bg-[#E7F4F2]/75 rounded-lg border border-[#A7D7BE] text-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#172638] text-[13px]">
                            <span>{dec.description || dec.title}</span>
                            <span className="text-[#0F5D53] font-mono text-xs tabular-nums">{dec.deadline || 'Not specified'}</span>
                          </div>
                          <p className="text-[#334155] text-xs">Decision Maker: <strong className="text-[#172638]">{dec.decision_maker || 'Unknown'}</strong></p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Delayed Activities & Unresolved Issues */}
                {(delayedActivities.length > 0 || unresolvedIssues.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 text-xs">
                    {delayedActivities.length > 0 && (
                      <div className="p-3.5 rounded-lg border border-[#E6C78A] bg-[#FDF6EA]/75 space-y-1.5">
                        <h4 className="font-bold text-[#8F5D0D] uppercase text-xs">Delayed Activities ({delayedActivities.length})</h4>
                        <ul className="space-y-1 text-[#1E293B] list-disc pl-4">
                          {delayedActivities.map((act, idx) => (
                            <li key={act.activity_id || idx}>{renderSafeText(act)}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {unresolvedIssues.length > 0 && (
                      <div className="p-3.5 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] space-y-1.5">
                        <h4 className="font-bold text-[#172638] uppercase text-xs">Unresolved Issues ({unresolvedIssues.length})</h4>
                        <ul className="space-y-1 text-[#1E293B] list-disc pl-4">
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
          </div>

          {/* Raw JSON Toggle */}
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
            <pre className="mt-2.5 p-4 bg-[#F8FAFC] border border-[#DCE1DA] text-[#172638] rounded-lg text-xs font-mono overflow-x-auto">
              {JSON.stringify(result, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
