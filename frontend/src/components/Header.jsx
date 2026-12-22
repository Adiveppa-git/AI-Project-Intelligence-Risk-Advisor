import React from 'react';
import {
  Database,
  Cpu,
  FolderKanban,
  Menu,
  RefreshCw,
} from 'lucide-react';

export default function Header({
  activeTab,
  systemStatus,
  connectionStatus, // 'online' | 'connecting' | 'offline'
  ragStatus,
  ragError,
  projects = [],
  selectedScope = 'prj-ecap-2026-00',
  onSelectScope,
  onRunAnalysis,
  onToggleSidebar,
  onRefreshStatus,
  isRefreshing = false,
  analyzing = false,
}) {
  const titles = {
    overview: {
      eyebrow: 'Executive Intelligence',
      title: 'Executive Project Overview',
      subtitle: 'Project intelligence, delivery performance and risk monitoring.',
    },
    upload: {
      eyebrow: 'Project Data',
      title: 'Document Ingestion Pipeline',
      subtitle: 'Upload and parse project charters, specs, notes, and task lists (PDF, DOCX, CSV, TXT)',
    },
    rag: {
      eyebrow: 'Knowledge Vector Index',
      title: 'RAG Knowledge Base & Vector Retrieval',
      subtitle: 'Semantic search, ChromaDB vector indexing, and boundary-aware chunking',
    },
    scope: {
      eyebrow: 'Specialized Agent · 01',
      title: 'Scope & Deliverable Extraction Agent',
      subtitle: 'Authoritative extraction of deliverables, milestones, boundaries, and team roles',
    },
    risks: {
      eyebrow: 'Specialized Agent · 02',
      title: 'Risk Detection & Delivery Forecasting Agent',
      subtitle: 'Detection of schedule slips, budget constraints, technical bottlenecks, and delivery forecast',
    },
    blockers: {
      eyebrow: 'Specialized Agent · 03',
      title: 'Blocker & Action Item Identification Agent',
      subtitle: 'Extraction of active impediments, pending architectural decisions, and owned actions',
    },
    orchestrator: {
      eyebrow: 'Multi-Agent Orchestrator',
      title: 'Multi-Agent Autonomous Orchestrator',
      subtitle: 'Unified enterprise analysis combining all three agents into an executive briefing',
    },
    health_intelligence: {
      eyebrow: 'Project Intelligence',
      title: 'Project Health Intelligence',
      subtitle: 'Explainable multi-dimensional health scoring across Scope Clarity, Timeline Risk, and Blocker Impact',
    },
    documentation: {
      eyebrow: 'Project Intelligence',
      title: 'Documentation Workspace',
      subtitle: 'Generate User Stories, a Risk Register, and a structured Action Item List.',
    },
    assistant: {
      eyebrow: 'Conversational Intelligence',
      title: 'Conversational Project Intelligence Assistant',
      subtitle: 'Ask multi-turn questions about uploaded documents, status, risks, blockers, and milestones',
    },
    architecture: {
      eyebrow: 'System Design',
      title: 'System Architecture & Technical Design',
      subtitle: 'RAG pipeline dataflow, multi-agent coordination pattern, and schema lineage',
    },
  };

  const current = titles[activeTab] || titles.overview;

  let effectiveStatus = connectionStatus;
  if (!effectiveStatus) {
    if (systemStatus?.status === 'ok' || systemStatus?.status === 'ready') {
      effectiveStatus = 'online';
    } else if (systemStatus === null) {
      effectiveStatus = 'offline';
    } else {
      effectiveStatus = 'connecting';
    }
  }

  const isOnline = effectiveStatus === 'online';
  const isConnecting = effectiveStatus === 'connecting';

  return (
    <header className="sticky top-0 z-30 bg-[#F9FAF8]/95 backdrop-blur-xs border-b border-[#DCE1DA] px-4 sm:px-6 lg:px-8 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Open navigation menu"
            className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#D4DAD2] bg-white text-[#172638] transition hover:bg-[#EAECE8] focus:outline-none focus:ring-2 focus:ring-[#147D70] md:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#116459]">
              {current.eyebrow}
            </span>
          </div>
          <h1 className="text-[18px] sm:text-[20px] font-bold tracking-tight text-[#172638] leading-snug">
            {current.title}
          </h1>
          <p className="text-[13px] text-[#334155] truncate">{current.subtitle}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {Array.isArray(projects) && projects.length > 0 && typeof onSelectScope === 'function' && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-[#CED5CC] shadow-2xs">
            <FolderKanban className="w-3.5 h-3.5 text-[#147D70] shrink-0" />
            <label htmlFor="header-project-selector" className="sr-only">
              Active Project or Portfolio Scope
            </label>
            <select
              id="header-project-selector"
              data-testid="active-project-selector"
              value={selectedScope}
              onChange={(e) => onSelectScope(e.target.value)}
              className="max-w-[230px] sm:max-w-[280px] bg-transparent text-xs font-semibold text-[#172638] focus:outline-hidden cursor-pointer truncate"
            >
              <option value="__portfolio__">
                Portfolio Overview ({projects.length} Projects)
              </option>
              {projects.map((p) => {
                const scoreLabel = p.analyzed && p.overall_health_score !== null
                  ? `${p.overall_health_score}/100`
                  : 'Not Analyzed';
                return (
                  <option key={p.project_id} value={p.project_id}>
                    {p.project_name} ({scoreLabel})
                  </option>
                );
              })}
            </select>
          </div>
        )}

        {/* Backend Connectivity Telemetry */}
        <div
          className={`flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-semibold transition-colors ${
            isOnline
              ? 'bg-[#ECF5F0] border-[#BBE0CD] text-[#1B533A]'
              : isConnecting
              ? 'bg-[#FDF6EA] border-[#EED2A0] text-[#8A580B]'
              : 'bg-[#FDF1F0] border-[#F0C4C1] text-[#9E2A25]'
          }`}
          title={
            isOnline
              ? 'FastAPI backend is online and reachable at :8000'
              : isConnecting
              ? 'Checking connection to FastAPI backend...'
              : 'Cannot connect to FastAPI backend at :8000'
          }
        >
          <span className="relative flex h-2 w-2">
            <span
              className={`relative inline-flex rounded-full h-2 w-2 ${
                isOnline
                  ? 'bg-[#2F7D5B]'
                  : isConnecting
                  ? 'bg-[#E3A13A]'
                  : 'bg-[#D65B55]'
              }`}
            />
          </span>
          <span className="tabular-nums">
            FastAPI:{' '}
            {isOnline ? 'Online (8000)' : isConnecting ? 'Connecting...' : 'Offline'}
          </span>
        </div>

        {/* Independent ChromaDB Index Telemetry */}
        {ragStatus && ragStatus.indexed_chunks !== undefined ? (
          <div
            className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-[#DCE1DA] text-xs text-[#172638] font-semibold tabular-nums shadow-2xs"
            title="Total indexed chunks across all projects in ChromaDB"
          >
            <Database className="w-3.5 h-3.5 text-[#147D70]" />
            <span>Portfolio ChromaDB: {ragStatus.indexed_chunks ?? 0} Chunks</span>
          </div>
        ) : ragError ? (
          <div
            className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#EAECE8] border border-[#D4DAD2] text-xs text-[#334155] font-semibold"
            title={`ChromaDB initializing or temporarily unavailable (${ragError})`}
          >
            <Database className="w-3.5 h-3.5 text-[#475569]" />
            <span>ChromaDB: Initializing</span>
          </div>
        ) : null}

        {activeTab === 'overview' && onRefreshStatus && (
          <button
            type="button"
            onClick={onRefreshStatus}
            disabled={isRefreshing}
            aria-label="Refresh dashboard status"
            title="Refresh dashboard status"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#D4DAD2] bg-white px-3 text-xs font-semibold text-[#1E293B] transition hover:bg-[#EAECE8] disabled:cursor-wait disabled:opacity-60 cursor-pointer shadow-2xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#147D70] ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{isRefreshing ? 'Refreshing' : 'Refresh'}</span>
          </button>
        )}

        {onRunAnalysis && (
          <button
            onClick={onRunAnalysis}
            disabled={analyzing}
            className="flex items-center gap-2 px-3.5 py-1.5 bg-[#147D70] hover:bg-[#10665B] disabled:opacity-60 text-white rounded-md text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <Cpu className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
            <span>{analyzing ? 'Analyzing Platform...' : 'Run Multi-Agent Analysis'}</span>
          </button>
        )}
      </div>
    </header>
  );
}
