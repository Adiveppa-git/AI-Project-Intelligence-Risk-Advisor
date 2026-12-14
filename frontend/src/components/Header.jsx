import React from 'react';
import {
  Database,
  Cpu,
  Menu,
  RefreshCw,
} from 'lucide-react';

export default function Header({
  activeTab,
  systemStatus,
  connectionStatus, // 'online' | 'connecting' | 'offline'
  ragStatus,
  ragError,
  onRunAnalysis,
  onToggleSidebar,
  onRefreshStatus,
  isRefreshing = false,
  analyzing = false,
}) {
  const titles = {
    overview: {
      title: 'Executive Project Overview',
      subtitle: 'Project intelligence, delivery performance and risk monitoring.',
    },
    upload: {
      title: 'Document Ingestion Pipeline',
      subtitle: 'Upload and parse project charters, specs, notes, and task lists (PDF, DOCX, CSV, TXT)',
    },
    rag: {
      title: 'RAG Knowledge Base & Vector Retrieval',
      subtitle: 'Semantic search, ChromaDB vector indexing, and boundary-aware chunking',
    },
    scope: {
      title: 'Scope & Deliverable Extraction Agent',
      subtitle: 'Authoritative extraction of deliverables, milestones, boundaries, and team roles',
    },
    risks: {
      title: 'Risk Detection & Delivery Forecasting Agent',
      subtitle: 'Detection of schedule slips, budget constraints, technical bottlenecks, and delivery forecast',
    },
    blockers: {
      title: 'Blocker & Action Item Identification Agent',
      subtitle: 'Extraction of active impediments, pending architectural decisions, and owned actions',
    },
    orchestrator: {
      title: 'Multi-Agent Autonomous Orchestrator',
      subtitle: 'Unified enterprise analysis combining all three agents into an executive briefing',
    },
    health_intelligence: {
      title: 'Project Health Intelligence',
      subtitle: 'Explainable multi-dimensional health scoring across Scope Clarity, Timeline Risk, and Blocker Impact',
    },
    documentation: {
      title: 'Documentation Workspace',
      subtitle: 'Generate User Stories, a Risk Register, and a structured Action Item List.',
    },
    assistant: {
      title: 'Conversational Project Intelligence Assistant',
      subtitle: 'Ask multi-turn questions about uploaded documents, status, risks, blockers, and milestones',
    },
    architecture: {
      title: 'System Architecture & Technical Design',
      subtitle: 'RAG pipeline dataflow, multi-agent coordination pattern, and schema lineage',
    },
  };

  const current = titles[activeTab] || titles.overview;

  // Derive explicit connection state:
  // Priority: explicit connectionStatus prop ('online' | 'connecting' | 'offline')
  // Fallback: evaluate systemStatus from GET /health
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
    <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-8 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Open navigation menu"
            className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 md:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
        )}
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-800">
            {current.title}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">{current.subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {/* Backend Connectivity Status Pill - depends directly on GET /health */}
        <div
          className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium transition-colors ${
            isOnline
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
              : isConnecting
              ? 'bg-amber-50/70 border-amber-200 text-amber-800'
              : 'bg-rose-50/70 border-rose-200 text-rose-800'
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
            {isOnline && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 bg-emerald-400" />
            )}
            {isConnecting && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 bg-amber-400" />
            )}
            <span
              className={`relative inline-flex rounded-full h-2 w-2 ${
                isOnline
                  ? 'bg-emerald-500'
                  : isConnecting
                  ? 'bg-amber-500'
                  : 'bg-rose-500'
              }`}
            />
          </span>
          <span>
            FastAPI:{' '}
            {isOnline ? 'Online (8000)' : isConnecting ? 'Connecting...' : 'Offline'}
          </span>
        </div>

        {/* Vector DB Stats Pill - handled independently so RAG status does not affect FastAPI status */}
        {ragStatus && ragStatus.indexed_chunks !== undefined ? (
          <div className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-50 border border-indigo-100 text-xs text-indigo-700 font-medium">
            <Database className="w-3.5 h-3.5" />
            <span>ChromaDB: {ragStatus.indexed_chunks ?? 0} Chunks</span>
          </div>
        ) : ragError ? (
          <div
            className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 border border-slate-200 text-xs text-slate-500 font-medium"
            title={`ChromaDB initializing or temporarily unavailable (${ragError})`}
          >
            <Database className="w-3.5 h-3.5 text-slate-400" />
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
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{isRefreshing ? 'Refreshing' : 'Refresh'}</span>
          </button>
        )}

        {/* Action Button: Run Complete Analysis */}
        {onRunAnalysis && (
          <button
            onClick={onRunAnalysis}
            disabled={analyzing}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:opacity-60 text-white rounded-xl text-xs font-semibold shadow-sm shadow-indigo-200 transition-all cursor-pointer"
          >
            <Cpu className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
            <span>{analyzing ? 'Analyzing Platform...' : 'Run Multi-Agent Analysis'}</span>
          </button>
        )}
      </div>
    </header>
  );
}
