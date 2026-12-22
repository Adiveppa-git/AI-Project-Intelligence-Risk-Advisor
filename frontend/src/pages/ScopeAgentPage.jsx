import React, { useMemo, useState } from 'react';
import {
  FileCheck2,
  Sparkles,
  Users,
  Calendar,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  Maximize2,
  Code
} from 'lucide-react';
import Badge from '../components/Badge';
import AgentSourceContextPanel from '../components/AgentSourceContextPanel';
import EvidenceModal from '../components/EvidenceModal';
import { api } from '../services/api';
import { SAMPLE_DATASETS } from '../services/sampleData';
import { formatDeliverableOwner } from '../utils/dashboardUtils';
import {
  consolidateTeamResponsibilities,
  evaluateDeadlineStatus,
  getDeliverableBadgeFromDeadline,
  getMilestoneBadgeFromDeadline,
  resolveScopeItemSourceNames,
} from '../utils/scopeDeadlineUtils';
import { useAgentSourceSelection } from '../utils/useAgentSourceSelection';

const SCOPE_PRESET_SUMMARIES = {
  charter: 'Official ECAP project charter containing project objectives, deliverables, milestones, scope boundaries, and leadership governance.',
  meeting_notes: 'Sprint 14 technical sync notes capturing engineering blockers, pending architecture decisions, and immediate action follow-ups.',
};

export default function ScopeAgentPage({ preloadedText, knowledgeVersion = 0, onNavigate, activeProjectId = null }) {
  const {
    sourceMode,
    setSourceMode,
    inputText,
    selectedFilename,
    indexedDocs,
    selectedDocId,
    setSelectedDocId,
    selectedIndexedDoc,
    loadingDocs,
    docsError,
    fetchIndexedDocs,
    selectPreset,
    hasSource,
    buildAnalysisPayload,
  } = useAgentSourceSelection({
    defaultPreset: SAMPLE_DATASETS[0],
    preloadedText,
    knowledgeVersion,
    projectId: activeProjectId,
    defaultSourceMode: preloadedText ? 'preset' : (activeProjectId ? 'indexed' : 'preset'),
    allowAllProjectDocs: true,
  });

  const activeSourceKey =
    sourceMode === 'indexed'
      ? `indexed:${activeProjectId || 'all'}:${selectedDocId || 'none'}:${knowledgeVersion}`
      : `preset:${selectedFilename || 'custom'}`;

  const [analyzing, setAnalyzing] = useState(false);
  const [resultState, setResultState] = useState(null);
  const [errorState, setErrorState] = useState(null);
  const [selectedEvidence, setSelectedEvidence] = useState(null);
  const [showRaw, setShowRaw] = useState(false);

  const data = resultState && resultState.key === activeSourceKey ? resultState.data : null;
  const error = errorState && errorState.key === activeSourceKey ? errorState.message : null;
  const isLoading = analyzing;

  const activePreset = SAMPLE_DATASETS.find((s) => s.filename === selectedFilename) || null;

  const handleAnalyze = async () => {
    if (analyzing || !hasSource) return;
    const triggerKey = activeSourceKey;
    try {
      setAnalyzing(true);
      setResultState(null);
      setErrorState(null);
      setSelectedEvidence(null);
      const res = await api.analyzeScope(buildAnalysisPayload());
      setResultState({ key: triggerKey, data: res });
    } catch (err) {
      setErrorState({
        key: triggerKey,
        message: err.message || 'Scope analysis failed',
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const resultSources = useMemo(() => {
    if (!data) return [];
    const fromData = Array.isArray(data.source_documents)
      ? data.source_documents.map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean)
      : [];
    if (fromData.length > 0) return [...new Set(fromData)];
    if (sourceMode === 'preset' && selectedFilename) return [selectedFilename];
    if (sourceMode === 'indexed' && selectedIndexedDoc?.filename) {
      return [selectedIndexedDoc.filename];
    }
    return [];
  }, [data, sourceMode, selectedFilename, selectedIndexedDoc]);

  const modeFallbackSources = useMemo(() => {
    if (sourceMode === 'preset') {
      return selectedFilename ? [selectedFilename] : [];
    }
    if (selectedIndexedDoc?.filename) {
      return [selectedIndexedDoc.filename];
    }
    return resultSources;
  }, [sourceMode, selectedFilename, selectedIndexedDoc, resultSources]);

  const consolidatedResponsibilities = useMemo(
    () => consolidateTeamResponsibilities(data?.team_responsibilities),
    [data]
  );

  const hasValidStartDate =
    Boolean(data?.start_date) && data.start_date !== 'Not specified' && data.start_date !== 'Unknown';
  const hasValidEndDate =
    Boolean(data?.end_date) && data.end_date !== 'Not specified' && data.end_date !== 'Unknown';

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold text-[#172638] tracking-tight flex items-center gap-2">
          <FileCheck2 className="w-6 h-6 text-[#147D70]" />
          Scope & Deliverable Extraction Agent
        </h1>
        <p className="text-sm text-[#334155] mt-1">
          Specialized agent that parses project titles, core objectives, in/out scope boundaries, milestones, and extracts authoritative deliverables while maintaining team ownership correlations.
        </p>
      </div>

      {/* Preset & Analysis Controls */}
      <div className="bg-white rounded-lg border border-[#DCE1DA] px-4 py-2.5 shadow-sm space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#334155]">Presets:</span>
            {SAMPLE_DATASETS.slice(0, 2).map((s) => {
              const isActive = sourceMode === 'preset' && selectedFilename === s.filename;
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    selectPreset(s);
                    setResultState(null);
                    setSelectedEvidence(null);
                    setErrorState(null);
                  }}
                  className={`text-xs px-2.5 py-1 rounded transition font-semibold cursor-pointer border ${isActive
                    ? 'bg-[#E7F4F2] text-[#0F5D53] border-[#A7D7BE]'
                    : 'bg-[#F9FAF8] hover:bg-[#EFF2EE] hover:text-[#147D70] text-[#1E293B] border-[#CED5CC]'
                    }`}
                >
                  {s.title.split(' ')[0]}
                </button>
              );
            })}
          </div>

          <button
            onClick={handleAnalyze}
            disabled={isLoading || !hasSource}
            className="px-4 py-2 bg-[#147D70] hover:bg-[#10665B] disabled:opacity-50 text-white font-semibold text-sm rounded-lg transition shadow-xs flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            {isLoading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Extracting Scope...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Analyze Project Scope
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
        accent="blue"
        sourceMode={sourceMode}
        onSourceModeChange={(nextMode) => {
          setSourceMode(nextMode);
          setResultState(null);
          setSelectedEvidence(null);
          setErrorState(null);
        }}
        presetTitle={activePreset?.title || selectedFilename}
        presetFilename={selectedFilename}
        presetSummary={
          SCOPE_PRESET_SUMMARIES[activePreset?.id] ||
          (preloadedText ? 'Custom preloaded document text ready for scope extraction.' : '')
        }
        hasPresetSource={Boolean(typeof inputText === 'string' && inputText.trim())}
        indexedDocs={indexedDocs}
        selectedDocId={selectedDocId}
        allowAllProjectDocs
        onSelectDocId={(id) => {
          setSelectedDocId(id);
          setResultState(null);
          setSelectedEvidence(null);
          setErrorState(null);
        }}
        loadingDocs={loadingDocs}
        docsError={docsError}
        onRefreshDocs={fetchIndexedDocs}
        onNavigate={onNavigate}
        extractionItems={[
          'Project Title & Objectives',
          'In/Out-of-Scope Boundaries',
          'Deliverables & Owners',
          'Milestones & Target Dates',
        ]}
        analyzing={isLoading}
        analyzingLabel="Analyzing project scope, deliverables, milestones, and team responsibilities"
      />

      {/* Initial State Before Explicit Analysis */}
      {!data && !error && !isLoading && (
        <div
          data-testid="scope-initial-state"
          className="bg-white rounded-lg border border-dashed border-[#C7D0C9] px-5 py-6 text-center shadow-2xs"
        >
          <p className="text-sm text-[#334155]">
            Select your source documents and click <strong className="text-[#172638] font-semibold">Analyze Project Scope</strong> to extract project scope, milestones, deliverables, and team responsibilities.
          </p>
        </div>
      )}

      {/* Extraction Results */}
      {data && (
        <div>
          <div className="space-y-5">
            {/* Top Title & Objectives Row */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div className="lg:col-span-5 bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm flex flex-col justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#147D70] uppercase tracking-wider">Project Title</span>
                    <Badge variant={sourceMode === 'indexed' ? 'primary' : 'info'} size="xs">
                      {sourceMode === 'indexed' ? 'Indexed Project Scope' : 'Sample Preset'}
                    </Badge>
                  </div>
                  <h2 className="text-lg font-extrabold text-[#172638] mt-1.5 leading-snug">
                    {!data.project_title || data.project_title === 'Unknown' || data.project_title === 'Untitled Project'
                      ? 'Not specified'
                      : data.project_title}
                  </h2>
                </div>

                <div className="pt-3 border-t border-[#ECEFE9] space-y-2 text-xs">
                  {(hasValidStartDate || hasValidEndDate) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#334155] font-mono">
                      {hasValidStartDate && <span>Start: <strong className="text-[#172638]">{data.start_date}</strong></span>}
                      {hasValidEndDate && <span>Target End: <strong className="text-[#172638]">{data.end_date}</strong></span>}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5" data-testid="scope-source-documents">
                    <span className="font-semibold text-[#334155]">Sources:</span>
                    {resultSources.length > 0 ? (
                      resultSources.map((src) => (
                        <span
                          key={src}
                          className="font-mono text-[11px] bg-[#F3F5F2] border border-[#DCE1DA] text-[#172638] px-2 py-0.5 rounded"
                        >
                          {src}
                        </span>
                      ))
                    ) : (
                      <span className="text-[#475569] italic">Not specified</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm">
                <span className="text-xs font-bold text-[#147D70] uppercase tracking-wider">
                  Core Objectives ({data.objectives?.length || 0})
                </span>
                <div className="mt-2 space-y-1.5">
                  {data.objectives?.length ? (
                    data.objectives.map((obj, i) => (
                      <p key={i} className="text-[13px] text-[#1E293B] leading-relaxed">• {obj}</p>
                    ))
                  ) : (
                    <p className="text-xs text-[#475569] italic">No specific objectives extracted.</p>
                  )}
                </div>
              </div>
            </div>

            {/* In-Scope vs Out-of-Scope Columns */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-[#ECF5F0]/75 rounded-lg border border-[#A7D7BE] border-l-[3px] border-l-[#059669] p-5 shadow-sm">
                <div className="flex items-center gap-2 text-[#1E5C40] font-bold text-sm mb-3">
                  <CheckCircle2 className="w-4 h-4 text-[#059669]" />
                  In-Scope Deliverables & Features ({data.in_scope?.length || 0})
                </div>
                <ul className="space-y-1.5 text-[13px] text-[#1E293B]">
                  {data.in_scope?.length ? (
                    data.in_scope.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-[#059669] font-bold">✓</span>
                        <span>{item}</span>
                      </li>
                    ))
                  ) : (
                    <li className="italic text-[#1E5C40]/80">Not specified — no explicit in-scope items documented.</li>
                  )}
                </ul>
              </div>

              <div className="bg-white rounded-lg border border-[#DCE1DA] border-l-[3px] border-l-[#64748B] p-5 shadow-sm">
                <div className="flex items-center gap-2 text-[#172638] font-bold text-sm mb-3">
                  <XCircle className="w-4 h-4 text-[#475569]" />
                  Out-of-Scope Exclusions ({data.out_of_scope?.length || 0})
                </div>
                <ul className="space-y-1.5 text-[13px] text-[#334155]">
                  {data.out_of_scope?.length ? (
                    data.out_of_scope.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-[#475569] font-bold">✕</span>
                        <span>{item}</span>
                      </li>
                    ))
                  ) : (
                    <li className="italic text-[#475569]">No explicit out-of-scope exclusions documented.</li>
                  )}
                </ul>
              </div>
            </div>

            {/* Expected Deliverables Table */}
            <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3.5">
                <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-[#147D70]" />
                  Authoritative Expected Deliverables ({data.expected_deliverables?.length || 0})
                </h3>
                <Badge variant="low" size="xs">Preserved Source Names</Badge>
              </div>

              <div className="overflow-x-auto border border-[#DCE1DA] rounded-md">
                <table className="w-full text-left text-[13px] tabular-nums">
                  <thead className="bg-[#EFF2EE]">
                    <tr className="border-b border-[#DCE1DA] text-[#1E293B] uppercase tracking-wider font-bold text-xs">
                      <th className="py-2.5 px-3">Deliverable Name</th>
                      <th className="py-2.5 px-3">Owner Assigned</th>
                      <th className="py-2.5 px-3">Target Date</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Evidence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE1DA]">
                    {data.expected_deliverables?.length ? (
                      data.expected_deliverables.map((del, i) => {
                        const deadlineInfo = evaluateDeadlineStatus(del);
                        const delBadge = getDeliverableBadgeFromDeadline(deadlineInfo);
                        const delSources = resolveScopeItemSourceNames(del, modeFallbackSources);
                        return (
                          <tr key={del.deliverable_id || i} className="hover:bg-[#F9FAF8] transition">
                            <td className="py-3 px-3">
                              <div className="font-bold text-[#172638]">{del.name}</div>
                              {delSources.length > 0 && (
                                <div className="text-[11px] font-mono text-[#475569] mt-0.5">
                                  Source: {delSources.join(', ')}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              {formatDeliverableOwner(del.owner) !== 'Not specified' ? (
                                <span className="inline-flex items-center gap-1.5 font-medium text-[#1E293B] bg-[#F9FAF8] border border-[#DCE1DA] px-2.5 py-0.5 rounded-md text-xs">
                                  <Users className="w-3.5 h-3.5 text-[#147D70]" />
                                  {formatDeliverableOwner(del.owner)}
                                </span>
                              ) : (
                                <span className="text-[#475569] italic text-xs">Not specified</span>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[#172638] font-mono text-xs">
                                  {deadlineInfo.displayDate}
                                </span>
                                {delBadge.dateNote && (
                                  <span className="text-[11px] font-medium text-[#64748B]">
                                    ({delBadge.dateNote})
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <Badge
                                data-testid="deliverable-deadline-indicator"
                                variant={delBadge.variant}
                                size="xs"
                              >
                                {delBadge.label}
                              </Badge>
                            </td>
                            <td className="py-3 px-3 text-right">
                              {del.evidence && del.evidence.length > 0 && (
                                <button
                                  onClick={() => setSelectedEvidence({
                                    title: del.name,
                                    evidence: del.evidence,
                                    filename: delSources[0],
                                    source: delSources.join(', '),
                                    confidence: typeof del?.confidence === 'number' ? del.confidence : undefined,
                                  })}
                                  className="p-1.5 text-[#334155] hover:text-[#147D70] hover:bg-[#EFF2EE] rounded transition cursor-pointer"
                                  title="Inspect source evidence"
                                >
                                  <Maximize2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={5} className="py-4 px-3 text-center text-[#475569] italic">
                          Not specified — no explicit project deliverables extracted from this document.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Milestones & Team Responsibilities Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Milestones */}
              <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm space-y-3">
                <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#147D70]" />
                  Project Milestones & Key Deadlines ({data.milestones?.length || 0})
                </h3>
                <div className="space-y-2.5">
                  {data.milestones?.length ? (
                    data.milestones.map((m, idx) => {
                      const deadlineInfo = evaluateDeadlineStatus(m);
                      const milestoneBadge = getMilestoneBadgeFromDeadline(deadlineInfo);
                      const milestoneSources = resolveScopeItemSourceNames(m, modeFallbackSources);
                      return (
                        <div key={m.milestone_id || idx} className="p-3 rounded-md border border-[#DCE1DA] bg-[#F9FAF8] text-xs space-y-1.5">
                          <div className="flex items-start justify-between gap-2 font-bold text-[#172638] text-[13px]">
                            <span>{m.name || m.title}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="font-mono tabular-nums text-[#147D70] text-xs">{deadlineInfo.displayDate}</span>
                              {m.evidence && m.evidence.length > 0 && (
                                <button
                                  onClick={() => setSelectedEvidence({
                                    title: m.name || m.title,
                                    evidence: m.evidence,
                                    filename: milestoneSources[0],
                                    source: milestoneSources.join(', '),
                                    confidence: typeof m?.confidence === 'number' ? m.confidence : undefined,
                                  })}
                                  className="p-1 text-[#334155] hover:text-[#147D70] hover:bg-[#EFF2EE] rounded transition cursor-pointer"
                                  title="Inspect milestone source evidence"
                                >
                                  <Maximize2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <Badge
                              data-testid="milestone-deadline-indicator"
                              variant={milestoneBadge.variant}
                              size="xs"
                            >
                              {milestoneBadge.label}
                            </Badge>
                            {formatDeliverableOwner(m.owner) !== 'Not specified' && (
                              <span className="text-xs text-[#334155] font-medium">
                                {formatDeliverableOwner(m.owner)}
                              </span>
                            )}
                          </div>
                          {milestoneSources.length > 0 && (
                            <p className="text-[11px] font-mono text-[#475569] truncate" title={milestoneSources.join(', ')}>
                              Sources: {milestoneSources.join(', ')}
                            </p>
                          )}
                          {m.description && <p className="text-[#334155] text-xs">{m.description}</p>}
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-xs text-[#475569] italic py-2">
                      Not specified — no explicit milestones or target dates found.
                    </p>
                  )}
                </div>
              </div>

              {/* Responsibilities */}
              <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm space-y-3">
                <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#059669]" />
                  Team Responsibilities & Ownership ({consolidatedResponsibilities.length})
                </h3>
                <div className="space-y-2">
                  {consolidatedResponsibilities.length ? (
                    consolidatedResponsibilities.map((resp, idx) => (
                      <div
                        key={resp.member || idx}
                        data-testid="team-responsibility-card"
                        className="p-3 rounded-md border border-[#DCE1DA] bg-[#F9FAF8] text-xs flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-[#172638] text-[13px]">
                            {resp.role ? (
                              <>
                                <span>{resp.role}</span>
                                <span className="font-normal text-[#475569] mx-1.5">—</span>
                                <span className="text-[#147D70] font-semibold">{resp.member}</span>
                              </>
                            ) : (
                              resp.member
                            )}
                          </p>
                          {resp.responsibility && (
                            <p className="text-[#334155] text-xs mt-0.5">
                              {resp.responsibility}
                            </p>
                          )}
                        </div>
                        {resp.deliverable && (
                          <Badge variant="info" size="xs">{resp.deliverable}</Badge>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-[#475569] italic py-2">
                      Not specified — no explicit team responsibilities documented.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Raw JSON Debug toggle */}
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
