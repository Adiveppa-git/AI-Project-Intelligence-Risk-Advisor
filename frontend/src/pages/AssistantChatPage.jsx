import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Database,
  FileSearch,
  HelpCircle,
  MessageSquare,
  RefreshCw,
  Send,
  Trash2,
  User,
} from 'lucide-react';
import Badge from '../components/Badge';
import EvidenceModal from '../components/EvidenceModal';
import SafeMarkdown from '../components/SafeMarkdown';
import { api } from '../services/api';
import {
  buildScopedHistory,
  getScopeKey,
  normalizeCitationForModal,
} from '../utils/assistantUtils';
import { computeDocumentStats } from '../utils/documentUtils';
import { sanitizeApiError } from '../utils/documentationUtils';
import { getFileFormatBadge } from '../utils/evidenceProvenance';

const STARTER_QUESTIONS = [
  'What is the overall project status and health score?',
  'What are the biggest risks right now?',
  'Explain active blockers and who owns them.',
  'List all milestones and target deadlines.',
  'What deliverables and action items are unassigned?',
];

function sanitizeAssistantError(error) {
  if (error?.status === 503) {
    return 'The project knowledge service is temporarily unavailable. Please try again shortly.';
  }

  const message = sanitizeApiError(error);
  if (message.includes('Conversational assistant failed due to an internal processing error')) {
    return 'The assistant could not complete this request. Please retry or narrow the selected documents.';
  }
  return message;
}

export default function AssistantChatPage({
  onNavigate,
  compact = false,
  knowledgeVersion = 0,
  selectedScope = null,
  activeProjectId = null,
  projects = [],
}) {
  const globalScope =
    selectedScope === '__portfolio__'
      ? '__portfolio__'
      : activeProjectId || '__all__';
  const [chatScopeOverride, setChatScopeOverride] = useState(null);
  const chatScope =
    chatScopeOverride?.forGlobal === globalScope
      ? chatScopeOverride.value
      : globalScope;
  const [uploadedDocs, setUploadedDocs] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [docsError, setDocsError] = useState(null);
  const [selectedDocIds, setSelectedDocIds] = useState([]); // empty => All Indexed Documents
  const [topK, setTopK] = useState(8);

  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  const [modalState, setModalState] = useState({
    isOpen: false,
    evidence: [],
    title: 'Source Evidence Citations',
    filename: null,
  });

  const endRef = useRef(null);
  const sendingRef = useRef(false);

  const effectiveChatProjectId =
    chatScope && chatScope !== '__portfolio__' && chatScope !== '__all__'
      ? chatScope
      : null;

  const fetchDocuments = useCallback(async () => {
    try {
      setLoadingDocs(true);
      setDocsError(null);
      const res = await api.getDocuments(
        effectiveChatProjectId ? { projectId: effectiveChatProjectId } : {}
      );
      const stats = computeDocumentStats(res);
      setUploadedDocs(stats.documents);
      const validIds = new Set(stats.documents.map((d) => d.document_id));
      setSelectedDocIds((prev) => prev.filter((id) => validIds.has(id)));
    } catch (err) {
      setDocsError(sanitizeApiError(err));
    } finally {
      setLoadingDocs(false);
    }
  }, [effectiveChatProjectId]);

  useEffect(() => {
    let active = true;
    api
      .getDocuments(effectiveChatProjectId ? { projectId: effectiveChatProjectId } : {})
      .then((res) => {
        if (!active) return;
        const stats = computeDocumentStats(res);
        setUploadedDocs(stats.documents);
        setSelectedDocIds((prev) => {
          const validIds = new Set(stats.documents.map((d) => d.document_id));
          return prev.filter((id) => validIds.has(id));
        });
        setDocsError(null);
      })
      .catch((err) => {
        if (!active) return;
        setDocsError(sanitizeApiError(err));
      });
    return () => {
      active = false;
    };
  }, [effectiveChatProjectId]);

  useEffect(() => {
    if (knowledgeVersion <= 0) return;
    const timer = setTimeout(() => {
      fetchDocuments();
    }, 0);
    return () => clearTimeout(timer);
  }, [knowledgeVersion, fetchDocuments]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleToggleDoc = (docId) => {
    setError(null);
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleClearScope = () => {
    setError(null);
    setSelectedDocIds([]);
  };

  const handleClearConversation = () => {
    setMessages([]);
    setError(null);
  };

  const handleSend = async (overrideText = null, overrideSelectedIds = null) => {
    const trimmed = (typeof overrideText === 'string' ? overrideText : question).trim();
    if (!trimmed || sendingRef.current) {
      if (!trimmed) setError('Enter a question before sending.');
      return;
    }

    const effectiveSelectedIds = Array.isArray(overrideSelectedIds) ? overrideSelectedIds : selectedDocIds;
    if (Array.isArray(overrideSelectedIds)) {
      setSelectedDocIds(overrideSelectedIds);
    }

    const activeScopeKey = `${chatScope}:${getScopeKey(effectiveSelectedIds)}`;
    const userMsg = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
      scopeKey: activeScopeKey,
    };

    const historyPayload = buildScopedHistory(
      messages,
      [chatScope, ...effectiveSelectedIds],
      8
    );
    const activeDocumentIds =
      effectiveSelectedIds.length > 0
        ? effectiveSelectedIds
        : uploadedDocs
            .map((doc) => doc.document_id)
            .filter((docId) => typeof docId === 'string' && docId.trim())
            .map((docId) => docId.trim());

    setMessages((prev) => [...prev, userMsg]);
    if (typeof overrideText !== 'string') {
      setQuestion('');
    }
    setError(null);
    sendingRef.current = true;
    setSending(true);

    try {
      const isPortfolioScope = chatScope === '__portfolio__';
      const payload = {
        question: trimmed,
        conversation_history: historyPayload,
        top_k: topK,
        ...(isPortfolioScope
          ? { scope_mode: 'portfolio' }
          : effectiveChatProjectId
          ? {
              project_id: effectiveChatProjectId,
              scope_mode: 'project',
              ...(effectiveSelectedIds.length === 1
                ? { document_id: effectiveSelectedIds[0] }
                : effectiveSelectedIds.length > 1
                ? { document_ids: effectiveSelectedIds }
                : {}),
            }
          : activeDocumentIds.length === 1
          ? { document_id: activeDocumentIds[0] }
          : activeDocumentIds.length > 1
          ? { document_ids: activeDocumentIds }
          : {}),
      };

      const res = await api.chatWithProject(payload);
      if (!res || typeof res.answer !== 'string' || !res.answer.trim()) {
        throw new Error('The assistant returned an invalid response. Please try again.');
      }
      const assistantMsg = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: res.answer,
        scopeKey: activeScopeKey,
        intent: res.intent,
        hasSufficientEvidence: res.has_sufficient_evidence,
        confidence: res.confidence,
        resolvedQuery: res.resolved_query,
        citations: res.citations || [],
        sourcesAnalyzed: res.sources_analyzed || [],
        followUpSuggestions: res.follow_up_suggestions || [],
        projectTitle: res.project_title || null,
        detectedProjects: res.detected_projects || [],
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(sanitizeAssistantError(err));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const openCitationModal = (citations, title = 'Supporting Document Citations') => {
    const mapped = normalizeCitationForModal(citations);
    setModalState({
      isOpen: true,
      evidence: mapped,
      title,
      filename: mapped[0]?.filename || null,
    });
  };

  const scopeLabel =
    selectedDocIds.length === 0
      ? `All Indexed Documents (${uploadedDocs.length})`
      : `${selectedDocIds.length} Selected Document${selectedDocIds.length === 1 ? '' : 's'}`;

  return (
    <div
      className={compact ? 'flex h-full min-h-0 flex-col gap-3' : 'space-y-6'}
      data-testid="assistant-chat-page"
    >
      {/* Page Header */}
      {compact && messages.length > 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleClearConversation}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CED5CC] bg-[#F9FAF8] px-2.5 py-1.5 text-xs font-semibold text-[#172638] hover:bg-[#EFF2EE] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5 text-[#147D70]" />
            <span>Clear Conversation</span>
          </button>
        </div>
      )}
      {!compact && (
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#172638] tracking-tight flex items-center gap-2.5">
              <MessageSquare className="w-6 h-6 text-[#147D70]" />
              <span>Conversational Project Intelligence Assistant</span>
            </h1>
            <p className="text-sm text-[#334155] mt-1">
              Ask multi-turn questions about uploaded project documents, status, risks, blockers, milestones, and deliverables. Responses are grounded strictly in ChromaDB RAG evidence and never fabricate missing facts.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearConversation}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#CED5CC] bg-white hover:bg-[#EFF2EE] text-xs font-semibold text-[#172638] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 text-[#147D70]" />
                <span>Clear Conversation</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Document Context Bar */}
      <div className={`bg-white rounded-lg border border-[#DCE1DA] ${
        compact ? 'shrink-0 p-3 shadow-sm' : 'p-4 shadow-sm'
      } space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#172638]">
            <Database className="w-4 h-4 text-[#147D70]" />
            <span>Knowledge Scope:</span>
            <Badge variant="info" size="sm">{scopeLabel}</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {projects.length > 0 && (
              <select
                aria-label="Assistant Project Scope"
                data-testid="assistant-project-scope-select"
                value={chatScope}
                onChange={(e) => {
                  setChatScopeOverride({
                    forGlobal: globalScope,
                    value: e.target.value,
                  });
                  setSelectedDocIds([]);
                  setError(null);
                }}
                className="max-w-[200px] rounded-md border border-[#CED5CC] bg-[#F9FAF8] px-2 py-1 text-xs font-semibold text-[#172638] focus:outline-hidden focus:ring-1 focus:ring-[#147D70] cursor-pointer"
              >
                <option value="__portfolio__">Portfolio-Wide Analysis</option>
                {projects.map((p) => (
                  <option key={p.project_id} value={p.project_id}>
                    {p.project_name}
                  </option>
                ))}
                <option value="__all__">All Indexed Documents</option>
              </select>
            )}
            <label className="text-[#334155] flex items-center gap-1.5">
              <span>Top K:</span>
              <input
                type="number"
                min={1}
                max={25}
                value={topK}
                onChange={(e) => setTopK(Math.max(1, Math.min(25, Number(e.target.value) || 8)))}
                className="w-14 px-2 py-1 rounded-md border border-[#CED5CC] bg-[#F9FAF8] font-mono tabular-nums text-xs text-[#172638] focus:outline-hidden focus:ring-1 focus:ring-[#147D70]"
              />
            </label>
            {selectedDocIds.length > 0 && (
              <button
                type="button"
                onClick={handleClearScope}
                className="px-2.5 py-1 rounded-md bg-[#F9FAF8] hover:bg-[#EFF2EE] border border-[#CED5CC] text-[#172638] font-semibold cursor-pointer"
              >
                Use All Documents
              </button>
            )}
            <button
              type="button"
              onClick={fetchDocuments}
              disabled={loadingDocs}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F9FAF8] hover:bg-[#EFF2EE] border border-[#CED5CC] text-[#172638] font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 text-[#147D70] ${loadingDocs ? 'animate-spin' : ''}`} />
              <span>Refresh Docs</span>
            </button>
          </div>
        </div>

        {docsError && (
          <div className="p-2.5 rounded-md bg-[#FDF1F0] border border-[#E8AEAA] text-xs text-[#991B1B] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
            <span>{docsError}</span>
          </div>
        )}

        {uploadedDocs.length === 0 ? (
          <div className="p-3 rounded-md border border-dashed border-[#CED5CC] bg-[#F9FAF8] text-xs text-[#334155] flex flex-wrap items-center justify-between gap-2">
            <span>No documents are currently indexed in ChromaDB.</span>
            {typeof onNavigate === 'function' && (
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="text-[#147D70] hover:text-[#10665B] font-semibold underline cursor-pointer"
              >
                Upload &amp; Index Documents
              </button>
            )}
          </div>
        ) : (
          <div className={`flex flex-wrap gap-2 ${compact ? 'max-h-24 overflow-y-auto' : ''}`}>
            {uploadedDocs.map((doc) => {
              const selected = selectedDocIds.includes(doc.document_id);
              const fmt = getFileFormatBadge(doc.filename);
              return (
                <button
                  key={doc.document_id}
                  type="button"
                  onClick={() => handleToggleDoc(doc.document_id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs transition cursor-pointer ${
                    selected
                      ? 'bg-[#E7F4F2] border-[#147D70] text-[#0F5D53] font-semibold'
                      : 'bg-[#F9FAF8] border-[#DCE1DA] hover:border-[#147D70]/50 text-[#1E293B]'
                  }`}
                >
                  <span className="truncate max-w-[180px]" title={doc.filename}>
                    {doc.filename}
                  </span>
                  {fmt && (
                    <span className="text-[9px] font-mono uppercase px-1 py-0.5 rounded bg-white border border-[#DCE1DA] text-[#334155]">
                      {fmt.ext}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {selectedDocIds.length > 0 && uploadedDocs.length > selectedDocIds.length && (
          <div
            data-testid="assistant-narrow-scope-notice"
            className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-[#FDF6EA] border border-[#E6C78A] text-xs text-[#8F5D0D]"
          >
            <span>
              Scope filtered to <strong>{selectedDocIds.length}</strong> of {uploadedDocs.length} indexed documents — evidence from unselected documents is excluded.
            </span>
            <button
              type="button"
              onClick={handleClearScope}
              className="font-semibold underline text-[#78350F] hover:text-[#172638] cursor-pointer shrink-0"
            >
              Reset to All ({uploadedDocs.length})
            </button>
          </div>
        )}
      </div>

      {/* Chat Transcript Container */}
      <div className={`bg-white rounded-lg border border-[#DCE1DA] shadow-sm flex flex-col ${
        compact ? 'min-h-0 flex-1' : 'min-h-[420px]'
      }`}>
        <div className={`flex-1 space-y-4 overflow-y-auto ${
          compact ? 'min-h-0 p-3' : 'max-h-[520px] p-5'
        }`}>
          {messages.length === 0 ? (
            <div className={`${compact ? 'py-2 space-y-2.5' : 'py-10 space-y-4'} text-center max-w-xl mx-auto`}>
              <div className={`${compact ? 'w-10 h-10' : 'w-12 h-12'} rounded-xl bg-[#E7F4F2] text-[#147D70] mx-auto flex items-center justify-center border border-[#A7D7BE]`}>
                <Bot className={compact ? 'w-5 h-5' : 'w-6 h-6'} />
              </div>
              <div className="space-y-1">
                <h2 className={`${compact ? 'text-sm' : 'text-base'} font-bold text-[#172638]`}>
                  Ask Anything About Your Project Corpus
                </h2>
                <p className="text-xs text-[#334155] leading-relaxed">
                  Every answer traces directly back to indexed document chunks and Scope/Risk/Blocker agent evidence. Follow-up questions preserve conversation context automatically.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {STARTER_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSend(q)}
                    className="px-3 py-1.5 rounded-lg border border-[#A7D7BE] bg-[#F9FAF8] hover:bg-[#E7F4F2] hover:border-[#147D70] text-xs font-semibold text-[#0F5D53] transition cursor-pointer text-left"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <div className="w-8 h-8 rounded-lg bg-[#E7F4F2] border border-[#A7D7BE] text-[#147D70] flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div
                  className={`max-w-3xl rounded-xl p-4 text-xs space-y-3 ${
                    msg.role === 'user'
                      ? 'bg-[#147D70] text-white font-medium rounded-br-xs shadow-2xs'
                      : 'bg-[#F9FAF8] border border-[#DCE1DA] text-[#1E293B] rounded-bl-xs'
                  }`}
                >
                  {msg.role === 'assistant' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#DCE1DA]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {msg.projectTitle && (
                          <span data-testid="assistant-project-badge">
                            <Badge variant="primary" size="xs">
                              Project: {msg.projectTitle}
                            </Badge>
                          </span>
                        )}
                        <Badge variant="info" size="xs">
                          Intent: {String(msg.intent || 'general').replace('_', ' ')}
                        </Badge>
                        {msg.hasSufficientEvidence ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ECF5F0] border border-[#A7D7BE] text-[#1E5C40] text-[10px] font-semibold">
                            <CheckCircle2 className="w-3 h-3 text-[#059669]" />
                            Evidence-Grounded ({msg.confidence})
                          </span>
                        ) : (
                          <span
                            data-testid={msg.detectedProjects?.length > 1 ? 'assistant-multi-project-badge' : 'assistant-insufficient-badge'}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FDF6EA] border border-[#E6C78A] text-[#8F5D0D] text-[10px] font-semibold"
                          >
                            <HelpCircle className="w-3 h-3 text-[#D97706]" />
                            {msg.detectedProjects?.length > 1 ? 'Multiple Projects Detected' : 'Insufficient Evidence'}
                          </span>
                        )}
                      </div>

                      {msg.sourcesAnalyzed?.length > 0 && (
                        <span className="text-[11px] text-[#147D70] font-mono font-semibold">
                          Sources: {msg.sourcesAnalyzed.join(', ')}
                        </span>
                      )}
                    </div>
                  )}

                  {msg.role === 'assistant' ? (
                    <div className="space-y-2.5" data-testid="assistant-markdown-body">
                      <SafeMarkdown markdown={msg.content} compact />
                      {msg.detectedProjects?.length > 1 && !msg.hasSufficientEvidence && (
                        <div
                          data-testid="assistant-multi-project-callout"
                          className="p-2.5 rounded-lg bg-[#FDF6EA] border border-[#E6C78A] text-xs text-[#8F5D0D] space-y-1.5"
                        >
                          <div className="font-bold">
                            Multiple Projects Detected ({msg.detectedProjects.join(' vs ')})
                          </div>
                          <p className="text-[#78350F]">
                            Select one project&apos;s documents in Knowledge Scope above or pick a project prompt below so findings and citations stay isolated.
                          </p>
                        </div>
                      )}
                      {!msg.hasSufficientEvidence && (!msg.detectedProjects || msg.detectedProjects.length <= 1) && selectedDocIds.length > 0 && uploadedDocs.length > selectedDocIds.length && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              const prevUser = [...messages].reverse().find((m) => m.role === 'user');
                              if (prevUser?.content) {
                                handleSend(prevUser.content, []);
                              } else {
                                handleClearScope();
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#E7F4F2] hover:bg-[#147D70] border border-[#A7D7BE] text-xs font-semibold text-[#0F5D53] hover:text-white cursor-pointer"
                          >
                            Search Across All {uploadedDocs.length} Indexed Documents
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
                  )}

                  {msg.role === 'assistant' && msg.citations?.length > 0 && (
                    <div className="pt-2 border-t border-[#DCE1DA] space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#334155]">
                          Supporting Citations ({msg.citations.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => openCitationModal(msg.citations)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#147D70] hover:text-[#10665B] cursor-pointer"
                        >
                          <FileSearch className="w-3 h-3" />
                          <span>Inspect Full Evidence</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {msg.citations.slice(0, 4).map((cit, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => openCitationModal([cit], `Citation — ${cit.filename}`)}
                            className="p-2.5 rounded-md border border-[#DCE1DA] bg-white hover:border-[#147D70]/60 text-left transition cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-[#147D70] mb-0.5">
                              <span className="truncate">{cit.filename}</span>
                              {typeof cit.similarity === 'number' && (
                                <span className="font-mono tabular-nums text-[#334155] shrink-0">
                                  {(cit.similarity * 100).toFixed(0)}%
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#1E293B] line-clamp-2">
                              {cit.snippet}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {msg.role === 'assistant' && msg.followUpSuggestions?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {msg.followUpSuggestions.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => handleSend(sug)}
                          className="px-2.5 py-1 rounded-md bg-white border border-[#CED5CC] hover:border-[#147D70] hover:text-[#147D70] text-xs text-[#1E293B] transition cursor-pointer"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {msg.role === 'user' && (
                  <div className="w-8 h-8 rounded-lg bg-[#EFF2EE] border border-[#DCE1DA] text-[#147D70] flex items-center justify-center shrink-0 mt-0.5">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            ))
          )}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-[#147D70] font-semibold py-2">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Retrieving document evidence and synthesizing grounded response...</span>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Input Composer */}
        <div className={`border-t border-[#DCE1DA] bg-[#F9FAF8] rounded-b-lg space-y-2.5 ${
          compact ? 'p-3' : 'p-4'
        }`}>
          {error && (
            <div
              className="p-2.5 rounded-md bg-[#FDF1F0] border border-[#E8AEAA] text-xs text-[#991B1B] flex items-center gap-2"
              data-testid="assistant-error-banner"
            >
              <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Ask about project status, biggest risks, blockers, owners, milestones, or follow up..."
              className="min-w-0 flex-1 px-3 py-2.5 bg-white border border-[#CED5CC] rounded-lg text-sm text-[#172638] placeholder:text-[#64748B] focus:outline-hidden focus:ring-2 focus:ring-[#147D70]"
              data-testid="assistant-question-input"
            />
            <button
              type="button"
              onClick={() => handleSend()}
              disabled={sending || !question.trim()}
              className="inline-flex shrink-0 items-center gap-2 px-4 py-2.5 rounded-lg bg-[#147D70] hover:bg-[#10665B] disabled:opacity-50 text-white text-sm font-semibold transition cursor-pointer shadow-xs"
              data-testid="assistant-send-btn"
            >
              {sending ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>Ask</span>
            </button>
          </div>
        </div>
      </div>

      <EvidenceModal
        isOpen={modalState.isOpen}
        onClose={() => setModalState((prev) => ({ ...prev, isOpen: false }))}
        evidence={modalState.evidence}
        title={modalState.title}
        filename={modalState.filename}
      />
    </div>
  );
}
