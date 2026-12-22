import React, { useState } from 'react';
import { 
  AlertOctagon, 
  Sparkles, 
  CheckSquare, 
  HelpCircle, 
  Clock, 
  Users, 
  Maximize2, 
  RefreshCw, 
  AlertCircle,
  Code,
  UserX
} from 'lucide-react';
import Badge from '../components/Badge';
import AgentSourceContextPanel from '../components/AgentSourceContextPanel';
import EvidenceModal from '../components/EvidenceModal';
import { api } from '../services/api';
import { SAMPLE_DATASETS } from '../services/sampleData';
import { renderSafeText, getAssigneeName, isItemUnassigned } from '../utils/safeRender';
import {
  evaluateActionItemDeadline,
  evaluateDelayedActivityContext,
  evaluatePendingDecisionDeadline,
  extractSourceReferenceDate,
} from '../utils/blockerUtils';
import { useAgentSourceSelection } from '../utils/useAgentSourceSelection';

const BLOCKER_PRESET_SUMMARIES = {
  meeting_notes: 'Sprint 14 retrospective & technical sync notes logging active blockers, pending architectural decisions, delayed activities, and assigned/unassigned action items.',
  task_list: 'Structured sprint task matrix tracking task owners, dependencies, blockers, priorities, current execution status, and target deadlines.',
};

export default function BlockerAgentPage({
  preloadedText,
  preloadedData = null,
  knowledgeVersion = 0,
  onNavigate,
  activeProjectId = null,
}) {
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
    defaultPreset: SAMPLE_DATASETS[1],
    preloadedText,
    knowledgeVersion,
    projectId: activeProjectId,
  });
  const [analyzing, setAnalyzing] = useState(false);
  const [data, setData] = useState(preloadedData);
  const [error, setError] = useState(null);
  const [selectedEvidence, setSelectedEvidence] = useState(null);
  const [showRaw, setShowRaw] = useState(false);

  const activePreset = SAMPLE_DATASETS.find((s) => s.filename === selectedFilename) || null;

  const handleAnalyze = async () => {
    if (!hasSource) return;
    try {
      setAnalyzing(true);
      setError(null);
      const res = await api.identifyBlockers(buildAnalysisPayload());
      setData(res);
    } catch (err) {
      setError(err.message || 'Blocker analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const blockersList = data?.active_blockers || data?.blockers || [];
  const pendingDecisionsList = data?.pending_decisions || [];
  const actionItemsList = data?.action_items || [];
  const delayedActivitiesList = data?.delayed_activities || [];
  const unresolvedIssuesList = data?.unresolved_issues || data?.unresolved_questions || [];

  const unassignedCount = data?.unassigned_action_items_count ?? (
    actionItemsList.filter(isItemUnassigned).length || 0
  );
  const sourceReferenceDate = data?.reference_date || extractSourceReferenceDate(inputText);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-[#172638] tracking-tight flex items-center gap-2">
          <AlertOctagon className="w-6 h-6 text-[#DC2626]" />
          Blocker & Action Item Identification Agent
        </h1>
        <p className="text-sm text-[#334155] mt-1">
          Specialized agent that isolates active delivery blockers, extracts pending executive decisions with designated decision-makers, catalogs unresolved questions, and flags unassigned action items.
        </p>
      </div>

      {/* Preset & Analysis Controls */}
      <div className="bg-white rounded-lg border border-[#DCE1DA] px-4 py-2.5 shadow-xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#334155]">Presets:</span>
            <button
              onClick={() => {
                selectPreset(SAMPLE_DATASETS[1]);
                setData(null);
                setError(null);
              }}
              className={`text-xs px-2.5 py-1 rounded transition cursor-pointer font-semibold border ${
                sourceMode === 'preset' && selectedFilename === SAMPLE_DATASETS[1].filename
                  ? 'bg-[#FDF1F0] text-[#A83832] border-[#E8AEAA]'
                  : 'bg-[#F9FAF8] hover:bg-[#EFF2EE] hover:text-[#A83832] text-[#1E293B] border-[#CED5CC]'
              }`}
            >
              Sprint Retrospective Notes (TXT)
            </button>
            <button
              onClick={() => {
                selectPreset(SAMPLE_DATASETS[3]);
                setData(null);
                setError(null);
              }}
              className={`text-xs px-2.5 py-1 rounded transition cursor-pointer font-semibold border ${
                sourceMode === 'preset' && selectedFilename === SAMPLE_DATASETS[3].filename
                  ? 'bg-[#FDF1F0] text-[#A83832] border-[#E8AEAA]'
                  : 'bg-[#F9FAF8] hover:bg-[#EFF2EE] hover:text-[#A83832] text-[#1E293B] border-[#CED5CC]'
              }`}
            >
              Task Matrix (CSV)
            </button>
          </div>

          <button
            onClick={handleAnalyze}
            disabled={analyzing || !hasSource}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#147D70] hover:bg-[#10665B] disabled:opacity-50 text-white font-semibold text-sm rounded-lg transition shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            {analyzing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Identifying Blockers...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Extract Blockers & Actions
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
        accent="rose"
        sourceMode={sourceMode}
        onSourceModeChange={(nextMode) => {
          setSourceMode(nextMode);
          setData(null);
          setError(null);
        }}
        presetTitle={activePreset?.title || selectedFilename}
        presetFilename={selectedFilename}
        presetSummary={
          BLOCKER_PRESET_SUMMARIES[activePreset?.id] ||
          (preloadedText ? 'Custom preloaded document text ready for blocker and action-item extraction.' : '')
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
          'Active Blockers & Severity',
          'Pending Decisions & Makers',
          'Delayed Activities & Issues',
          'Action Items & Ownership',
        ]}
        analyzing={analyzing}
        analyzingLabel="Identifying active blockers, pending decisions, delayed activities, and action items"
      />

      {/* Analysis Results */}
      {data && (
        <div>
          <div className="space-y-5">
            {/* Summary Metric Pills */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
            <div className="bg-white rounded-lg border border-[#DCE1DA] border-l-[3px] border-l-[#DC2626] p-4 shadow-sm">
              <span className="text-xs font-bold text-[#334155] uppercase tracking-wider">Active Blockers</span>
              <div className="flex items-center justify-between mt-1">
                <span className="text-2xl font-extrabold text-[#A83832]">{blockersList.length}</span>
                <AlertOctagon className="w-5 h-5 text-[#DC2626]" />
              </div>
            </div>

            <div className="bg-white rounded-lg border border-[#DCE1DA] border-l-[3px] border-l-[#147D70] p-4 shadow-sm">
              <span className="text-xs font-bold text-[#334155] uppercase tracking-wider">Pending Decisions</span>
              <div className="flex items-center justify-between mt-1">
                <span className="text-2xl font-extrabold text-[#0F5D53]">{pendingDecisionsList.length}</span>
                <HelpCircle className="w-5 h-5 text-[#147D70]" />
              </div>
            </div>

            <div className="bg-white rounded-lg border border-[#DCE1DA] border-l-[3px] border-l-[#2563EB] p-4 shadow-sm">
              <span className="text-xs font-bold text-[#334155] uppercase tracking-wider">Action Items</span>
              <div className="flex items-center justify-between mt-1">
                <span className="text-2xl font-extrabold text-[#172638]">{actionItemsList.length}</span>
                <CheckSquare className="w-5 h-5 text-[#2563EB]" />
              </div>
            </div>

            <div className={`rounded-lg border border-l-[3px] p-4 shadow-sm ${
              unassignedCount > 0 ? 'bg-[#FDF6EA] border-[#E6C78A] border-l-[#D97706]' : 'bg-white border-[#DCE1DA] border-l-[#059669]'
            }`}>
              <span className={`text-xs font-bold uppercase tracking-wider ${unassignedCount > 0 ? 'text-[#8F5D0D]' : 'text-[#334155]'}`}>
                Unassigned Items
              </span>
              <div className="flex items-center justify-between mt-1">
                <span className={`text-2xl font-extrabold ${unassignedCount > 0 ? 'text-[#8F5D0D]' : 'text-[#172638]'}`}>
                  {unassignedCount}
                </span>
                <UserX className={`w-5 h-5 ${unassignedCount > 0 ? 'text-[#D97706]' : 'text-[#059669]'}`} />
              </div>
            </div>
          </div>

          {/* Active Blockers Section */}
          <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm space-y-4">
            <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2">
              <AlertOctagon className="w-4 h-4 text-[#DC2626]" />
              Active Blockers ({blockersList.length})
            </h3>

            {blockersList.length === 0 ? (
              <p className="text-xs text-[#475569] italic">No critical blockers detected.</p>
            ) : (
              <div className="space-y-3">
                {blockersList.map((blk, idx) => {
                  const blockerId = blk?.blocker_id || blk?.id || `BLK-${idx + 1}`;
                  const title = blk?.title || blk?.description || `Blocker ${idx + 1}`;
                  const description = blk?.title && blk?.description && blk?.title !== blk?.description ? blk.description : null;
                  const ownerName = getAssigneeName(blk);
                  const evidenceList = blk?.supporting_evidence || blk?.evidence || [];
                  const affectedList = Array.isArray(blk?.affected_activities) ? blk.affected_activities : [];

                  return (
                    <div
                      key={blockerId || idx}
                      className="p-4 rounded-lg border border-[#E8AEAA] border-l-[4px] border-l-[#DC2626] bg-[#FDF1F0]/60 hover:bg-[#FDF1F0] transition space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#A83832] bg-white border border-[#E8AEAA] px-2 py-0.5 rounded">
                            {blockerId}
                          </span>
                          <span className="font-bold text-[#172638] text-[15px]">{renderSafeText(title)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={blk?.severity?.toLowerCase() || 'critical'} size="xs">
                            {(blk?.severity || blk?.status || 'ACTIVE').toUpperCase()}
                          </Badge>
                          {ownerName && ownerName.toLowerCase() !== 'unassigned' && (
                            <span className="text-xs text-[#1E293B] flex items-center gap-1 bg-white px-2.5 py-0.5 rounded border border-[#DCE1DA]">
                              <Users className="w-3 h-3 text-[#147D70]" />
                              {ownerName}
                            </span>
                          )}
                        </div>
                      </div>

                      {description && (
                        <p className="text-[13px] text-[#1E293B]">{renderSafeText(description)}</p>
                      )}

                      {blk?.impact && (
                        <p className="text-xs text-[#1E293B]">
                          <strong className="text-[#A83832]">Impact: </strong>{renderSafeText(blk.impact)}
                        </p>
                      )}

                      {/* Affected Activities */}
                      {affectedList.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-[#334155]">
                          <span className="text-[#334155] font-bold text-xs">Affected:</span>
                          {affectedList.map((actItem, actIdx) => (
                            <span
                              key={actItem?.activity_id || actIdx}
                              className="bg-white border border-[#E8AEAA] text-[#A83832] px-2 py-0.5 rounded text-xs font-medium"
                            >
                              {renderSafeText(actItem)}
                            </span>
                          ))}
                        </div>
                      )}

                      {evidenceList.length > 0 && (
                        <div className="pt-2 border-t border-[#E8AEAA]/70 flex justify-end">
                          <button
                            onClick={() => setSelectedEvidence({
                              title: renderSafeText(title) || 'Blocker Evidence',
                              evidence: evidenceList,
                              filename: selectedFilename,
                              source: blk?.source_document || selectedFilename,
                              confidence: typeof blk?.confidence === 'number' ? blk.confidence : undefined,
                            })}
                            className="text-xs text-[#147D70] hover:text-[#10665B] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Maximize2 className="w-3 h-3" />
                            Inspect Verbatim Evidence
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Pending Decisions & Delayed Activities */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Pending Decisions with Decision Makers */}
            <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm space-y-3">
              <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-[#147D70]" />
                Pending Decisions & Designated Decision Makers ({pendingDecisionsList.length})
              </h3>
              <div className="space-y-2.5">
                {pendingDecisionsList.length ? (
                  pendingDecisionsList.map((dec, i) => {
                    const decId = dec?.decision_id || dec?.id || `DEC-${i + 1}`;
                    const decText = dec?.description || dec?.title || dec?.decision || (typeof dec === 'string' ? dec : decId);
                    const makerName = getAssigneeName(dec);
                    const evidenceList = dec?.evidence || dec?.supporting_evidence || [];
                    const decisionInfo = evaluatePendingDecisionDeadline(dec);

                    return (
                      <div key={decId || i} className="p-3.5 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] text-xs space-y-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex items-start gap-2 font-bold text-[#172638] min-w-0 flex-1 text-[13px]">
                            <span className="font-mono text-xs text-[#1D4ED8] bg-[#EFF6FB] border border-[#BFDBFE] px-2 py-0.5 rounded font-bold shrink-0">
                              {decId}
                            </span>
                            <span className="break-words">{renderSafeText(decText)}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <Badge variant={decisionInfo.isResolved ? 'Completed' : 'Pending'} size="xs">
                              {decisionInfo.statusLabel}
                            </Badge>
                            {makerName && makerName.toLowerCase() !== 'unknown' && makerName.toLowerCase() !== 'unassigned' ? (
                              <span className="font-semibold text-[#0F5D53] bg-[#E7F4F2] px-2 py-0.5 rounded border border-[#A7D7BE] text-xs">
                                Owner: {makerName}
                              </span>
                            ) : (
                              <span className="text-[#8F5D0D] bg-[#FDF6EA] px-2 py-0.5 rounded text-xs border border-[#E6C78A]">
                                Pending Owner
                              </span>
                            )}
                          </div>
                        </div>
                        {dec?.context && <p className="text-[#334155] text-xs">{renderSafeText(dec.context)}</p>}
                        {(decisionInfo.hasDeadline || evidenceList.length > 0) && (
                          <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {decisionInfo.hasDeadline && (
                                <span className={`text-xs font-mono tabular-nums ${decisionInfo.isOverdue ? 'text-[#A83832] font-bold' : 'text-[#334155]'}`}>
                                  Needed by: {decisionInfo.deadlineLabel}
                                </span>
                              )}
                              {decisionInfo.isOverdue && (
                                <Badge variant="overdue" size="xs" data-testid="decision-overdue-badge">
                                  Overdue
                                </Badge>
                              )}
                            </div>
                            {evidenceList.length > 0 && (
                              <button
                                onClick={() => setSelectedEvidence({
                                  title: renderSafeText(decText) || 'Decision Evidence',
                                  evidence: evidenceList,
                                  filename: selectedFilename,
                                  source: dec?.source_document || selectedFilename,
                                  confidence: typeof dec?.confidence === 'number' ? dec.confidence : undefined,
                                })}
                                className="text-xs text-[#147D70] hover:text-[#10665B] font-semibold flex items-center gap-1 cursor-pointer ml-auto"
                              >
                                <Maximize2 className="w-3 h-3" /> Verbatim Evidence
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <p className="text-xs text-[#475569] italic">No pending decisions identified.</p>
                )}
              </div>
            </div>

            {/* Delayed Activities & Unresolved Questions */}
            <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm space-y-3">
              <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#D97706]" />
                Delayed Activities & Unresolved Questions ({delayedActivitiesList.length + unresolvedIssuesList.length})
              </h3>
              <div className="space-y-2.5">
                {delayedActivitiesList.map((act, i) => {
                  const actId = act?.activity_id || act?.id || `ACT-DLY-${i + 1}`;
                  const actDesc = act?.description || act?.activity || act?.name || act?.title || (typeof act === 'string' ? act : actId);
                  const reason = act?.reason || act?.delay_reason;
                  const evidenceList = act?.evidence || act?.supporting_evidence || [];
                  const activityContext = evaluateDelayedActivityContext(act, sourceReferenceDate);

                  return (
                    <div key={actId || i} className="p-3.5 rounded-lg border border-[#E6C78A] bg-[#FDF6EA]/75 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-start justify-between gap-2 font-bold text-[#172638]">
                        <div className="flex items-start gap-2 min-w-0 flex-1 text-[13px]">
                          <span className="font-mono text-xs text-[#8F5D0D] bg-white border border-[#E6C78A] px-2 py-0.5 rounded font-bold shrink-0">
                            {actId}
                          </span>
                          <span className="break-words">{renderSafeText(actDesc)}</span>
                        </div>
                        <Badge variant="medium" size="xs">DELAYED</Badge>
                      </div>
                      {reason && (
                        <p className="text-[#1E293B] text-xs">
                          <strong className="text-[#8F5D0D]">Reason: </strong>{renderSafeText(reason)}
                        </p>
                      )}
                      <div className="pt-0.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-[#334155] font-mono" data-testid="delayed-activity-date-context">
                          {activityContext.contextLabel}
                        </span>
                        {evidenceList.length > 0 && (
                          <button
                            onClick={() => setSelectedEvidence({
                              title: renderSafeText(actDesc) || 'Delayed Activity Evidence',
                              evidence: evidenceList,
                              filename: selectedFilename,
                              source: act?.source_document || selectedFilename,
                              confidence: typeof act?.confidence === 'number' ? act.confidence : undefined,
                            })}
                            className="text-xs text-[#8F5D0D] hover:text-[#172638] font-semibold flex items-center gap-1 cursor-pointer ml-auto"
                          >
                            <Maximize2 className="w-3 h-3" /> Verbatim Evidence
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {unresolvedIssuesList.map((q, i) => {
                  const qId = q?.issue_id || q?.id || `ISS-${i + 1}`;
                  const qText = q?.title || q?.question || q?.description || (typeof q === 'string' ? q : qId);
                  const evidenceList = q?.evidence || q?.supporting_evidence || [];

                  return (
                    <div key={qId || i} className="p-3.5 rounded-lg border border-[#DCE1DA] bg-[#F9FAF8] text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-bold text-[#172638] text-[13px]">
                          <span className="font-mono text-xs text-[#147D70] bg-white border border-[#DCE1DA] px-2 py-0.5 rounded font-bold shrink-0">
                            {qId}
                          </span>
                          <span>{renderSafeText(qText)}</span>
                        </div>
                        {q?.status && (
                          <Badge variant="info" size="xs">
                            {renderSafeText(q.status).toUpperCase()}
                          </Badge>
                        )}
                      </div>
                      {evidenceList.length > 0 && (
                        <div className="pt-1 flex justify-end">
                          <button
                            onClick={() => setSelectedEvidence({
                              title: renderSafeText(qText) || 'Unresolved Issue Evidence',
                              evidence: evidenceList,
                              filename: selectedFilename,
                              source: q?.source_document || selectedFilename,
                              confidence: typeof q?.confidence === 'number' ? q.confidence : undefined,
                            })}
                            className="text-xs text-[#147D70] hover:text-[#10665B] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Maximize2 className="w-3 h-3" /> Verbatim Evidence
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {delayedActivitiesList.length === 0 && unresolvedIssuesList.length === 0 && (
                  <p className="text-xs text-[#475569] italic">No delayed activities or unresolved questions identified.</p>
                )}
              </div>
            </div>
          </div>

          {/* Action Items Table */}
          <div className="bg-white rounded-lg border border-[#DCE1DA] p-5 shadow-sm">
            <h3 className="font-bold text-[#172638] text-sm flex items-center gap-2 mb-3.5">
              <CheckSquare className="w-4 h-4 text-[#059669]" />
              Action Items & Assigned Follow-ups ({actionItemsList.length})
            </h3>

            <div className="overflow-x-auto border border-[#DCE1DA] rounded-md">
              <table className="w-full text-left text-[13px] tabular-nums">
                <thead className="bg-[#EFF2EE]">
                  <tr className="border-b border-[#DCE1DA] text-[#1E293B] uppercase tracking-wider font-bold text-xs">
                    <th className="py-2.5 px-3">ID</th>
                    <th className="py-2.5 px-3">Action Description</th>
                    <th className="py-2.5 px-3">Assignee</th>
                    <th className="py-2.5 px-3">Due Date</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Priority</th>
                    <th className="py-2.5 px-3 text-right">Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE1DA]">
                  {actionItemsList.map((item, idx) => {
                    const itemId = item?.action_id || item?.id || `ACT-${idx + 1}`;
                    const itemDesc = item?.description || item?.action || (typeof item === 'string' ? item : itemId);
                    const unassigned = isItemUnassigned(item);
                    const assignee = getAssigneeName(item);
                    const deadlineInfo = evaluateActionItemDeadline(item);
                    const evidenceList = item?.supporting_evidence || item?.evidence || [];

                    return (
                      <tr key={itemId || idx} className="hover:bg-[#F9FAF8] transition">
                        <td className="py-3 px-3 font-mono text-xs text-[#147D70] font-bold">
                          {itemId}
                        </td>
                        <td className="py-3 px-3 font-semibold text-[#172638]">
                          {renderSafeText(itemDesc)}
                        </td>
                        <td className="py-3 px-3">
                          {unassigned ? (
                            <span className="inline-flex items-center gap-1 font-bold text-[#8F5D0D] bg-[#FDF6EA] border border-[#E6C78A] px-2.5 py-0.5 rounded-md text-xs">
                              <UserX className="w-3 h-3" /> Unassigned
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-[#1E293B] bg-[#F9FAF8] border border-[#DCE1DA] px-2.5 py-0.5 rounded-md text-xs">
                              <Users className="w-3 h-3 text-[#147D70]" /> {assignee}
                            </span>
                          )}
                        </td>
                        <td className={`py-3 px-3 font-mono text-xs whitespace-nowrap ${deadlineInfo.isOverdue ? 'text-[#A83832] font-bold' : 'text-[#334155]'}`}>
                          {deadlineInfo.dueDateLabel}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Badge variant={deadlineInfo.statusVariant} size="xs">
                              {deadlineInfo.displayStatus}
                            </Badge>
                            {deadlineInfo.isOverdue && (
                              <Badge variant="overdue" size="xs" data-testid="action-overdue-badge">
                                Overdue
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <Badge variant={item?.priority?.toLowerCase() || 'medium'} size="xs">
                            {(item?.priority || 'NORMAL').toUpperCase()}
                          </Badge>
                        </td>
                        <td className="py-3 px-3 text-right">
                          {evidenceList.length > 0 && (
                            <button
                              onClick={() => setSelectedEvidence({
                                title: renderSafeText(itemDesc),
                                evidence: evidenceList,
                                filename: item?.source_document || selectedFilename,
                                source: item?.source_document || selectedFilename,
                                confidence: typeof item?.confidence === 'number' ? item.confidence : undefined,
                              })}
                              className="p-1.5 text-[#334155] hover:text-[#147D70] hover:bg-[#EFF2EE] rounded transition cursor-pointer"
                              title="Inspect Evidence"
                            >
                              <Maximize2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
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
