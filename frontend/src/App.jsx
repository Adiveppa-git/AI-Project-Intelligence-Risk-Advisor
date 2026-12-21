import React, { useState, useEffect, useCallback } from 'react';
import { MessageSquare, X } from 'lucide-react';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import OverviewDashboard from './pages/OverviewDashboard';
import DocumentUpload from './pages/DocumentUpload';
import RAGPipeline from './pages/RAGPipeline';
import ScopeAgentPage from './pages/ScopeAgentPage';
import RiskAgentPage from './pages/RiskAgentPage';
import BlockerAgentPage from './pages/BlockerAgentPage';
import MultiAgentPage from './pages/MultiAgentPage';
import DocumentationWorkspace from './pages/DocumentationWorkspace';
import AssistantChatPage from './pages/AssistantChatPage';
import ArchitectureOverview from './pages/ArchitectureOverview';
import { api } from './services/api';

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantInitialized, setAssistantInitialized] = useState(false);
  const [sharedText, setSharedText] = useState('');
  const [sharedFilename, setSharedFilename] = useState(null);
  const [latestReport, setLatestReport] = useState(null);
  const [latestReportLoading, setLatestReportLoading] = useState(true);
  const [latestReportError, setLatestReportError] = useState(null);
  const [knowledgeVersion, setKnowledgeVersion] = useState(0);
  const [sessionKnowledgeDirty, setSessionKnowledgeDirty] = useState(false);
  
  // Independent Connection & Service States
  const [connectionStatus, setConnectionStatus] = useState('connecting'); // 'connecting' | 'online' | 'offline'
  const [healthStatus, setHealthStatus] = useState(null);
  const [ragStats, setRagStats] = useState(null);
  const [ragError, setRagError] = useState(null);
  const [agentStats, setAgentStats] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Unified global status fetcher:
  // - Evaluates GET /health independently to control FastAPI Online / Connecting / Offline
  // - Evaluates GET /api/rag/status independently so 503 during initialization does NOT mark FastAPI as offline
  // - Centralized polling avoids redundant, repeated calls across components
  const fetchGlobalStatus = useCallback(async (isManual = false) => {
    if (isManual) setIsRefreshing(true);

    // 1. Health check strictly determines FastAPI connection state
    try {
      const healthRes = await api.getHealth();
      if (healthRes && (healthRes.status === 'ok' || healthRes.status === 'ready' || typeof healthRes === 'object')) {
        setHealthStatus(healthRes);
        setConnectionStatus('online');
      } else {
        setHealthStatus(null);
        setConnectionStatus('offline');
      }
    } catch (err) {
      console.warn("FastAPI health check failed:", err.message);
      setHealthStatus(null);
      setConnectionStatus('offline');
    }

    // 2. RAG status check is decoupled from FastAPI connectivity
    try {
      const ragRes = await api.getRAGStatus();
      setRagStats(ragRes);
      setRagError(null);
    } catch (err) {
      // 503 when vector store is initializing or recovering
      setRagStats(null);
      setRagError(err.message || 'RAG status 503');
    }

    // 3. Agent status check
    try {
      const agentRes = await api.getAgentStatus();
      setAgentStats(agentRes);
    } catch {
      // Non-critical background status
    } finally {
      if (isManual) setIsRefreshing(false);
    }
  }, []);

  const fetchLatestReport = useCallback(async () => {
    setLatestReportLoading(true);
    setLatestReportError(null);
    try {
      const report = await api.getLatestReport();
      setLatestReport(report);
    } catch (err) {
      console.warn('Latest analysis report could not be restored:', err.message);
      setLatestReportError(err.message || 'Could not load the latest analysis report.');
    } finally {
      setLatestReportLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial fetch on application load via microtask to avoid synchronous setState in effect
    const initialTimer = setTimeout(() => {
      fetchGlobalStatus();
    }, 0);

    // Single periodic poll every 30 seconds to avoid unnecessary repeated requests
    const interval = setInterval(() => {
      fetchGlobalStatus(false);
    }, 30000);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [fetchGlobalStatus]);

  useEffect(() => {
    if (activeTab === 'overview') {
      const initialTimer = setTimeout(fetchLatestReport, 0);
      return () => clearTimeout(initialTimer);
    }
  }, [activeTab, fetchLatestReport]);

  const handleNavigate = (tab, textToPass = null, filenameToPass = null) => {
    if (textToPass) {
      setSharedText(textToPass);
      setSharedFilename(filenameToPass);
    } else if (tab === 'orchestrator' || tab === 'health_intelligence') {
      setSharedText('');
      setSharedFilename(null);
    }
    setMobileSidebarOpen(false);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRunSampleAnalysis = (sample) => {
    setSharedText(sample.text);
    setSharedFilename(sample.filename || null);
    setActiveTab('orchestrator');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAnalyzeText = (text, filename = null) => {
    setSharedText(text);
    setSharedFilename(filename);
    setActiveTab('orchestrator');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAnalysisComplete = useCallback((report) => {
    setLatestReport(report);
    setLatestReportLoading(false);
    setLatestReportError(null);
    setSessionKnowledgeDirty(false);
    fetchGlobalStatus(false);
  }, [fetchGlobalStatus]);

  const handleKnowledgeChange = useCallback(() => {
    setKnowledgeVersion((v) => v + 1);
    setSessionKnowledgeDirty(true);
    fetchGlobalStatus(true);
  }, [fetchGlobalStatus]);

  const handleRefreshOverview = useCallback(() => {
    fetchGlobalStatus(true);
    fetchLatestReport();
  }, [fetchGlobalStatus, fetchLatestReport]);

  // Explicit, authoritative page component mapping for all 9 views
  const renderActivePage = () => {
    switch (activeTab) {
      case 'orchestrator':
        return (
          <MultiAgentPage 
            preloadedText={sharedText}
            preloadedFilename={sharedFilename}
            onNavigate={handleNavigate}
            onAnalysisComplete={handleAnalysisComplete}
            knowledgeVersion={knowledgeVersion}
            sessionKnowledgeDirty={sessionKnowledgeDirty}
            ragStatus={ragStats}
            latestReport={latestReport}
          />
        );
      case 'health_intelligence':
        return (
          <MultiAgentPage
            preloadedText={sharedText}
            preloadedFilename={sharedFilename}
            onNavigate={handleNavigate}
            onAnalysisComplete={handleAnalysisComplete}
            focusView="health"
            knowledgeVersion={knowledgeVersion}
            sessionKnowledgeDirty={sessionKnowledgeDirty}
            ragStatus={ragStats}
            latestReport={latestReport}
          />
        );
      case 'documentation':
        return (
          <DocumentationWorkspace
            latestReport={latestReport}
            preloadedText={sharedText}
            onNavigate={handleNavigate}
            entryView="workspace"
            knowledgeVersion={knowledgeVersion}
          />
        );
      case 'upload':
        return (
          <DocumentUpload 
            onNavigate={handleNavigate} 
            onAnalyzeText={handleAnalyzeText} 
            onIndexSuccess={handleKnowledgeChange}
            latestReport={latestReport}
            ragStatus={ragStats}
            sessionKnowledgeDirty={sessionKnowledgeDirty}
          />
        );
      case 'rag':
        return (
          <RAGPipeline 
            onIndexSuccess={handleKnowledgeChange}
            knowledgeVersion={knowledgeVersion}
          />
        );
      case 'scope':
        return (
          <ScopeAgentPage 
            preloadedText={sharedText} 
          />
        );
      case 'risks':
        return (
          <RiskAgentPage 
            preloadedText={sharedText} 
          />
        );
      case 'blockers':
        return (
          <BlockerAgentPage 
            preloadedText={sharedText} 
          />
        );
      case 'architecture':
        return <ArchitectureOverview />;
      case 'overview':
      default:
        return (
          <OverviewDashboard 
            onNavigate={handleNavigate} 
            onRunSampleAnalysis={handleRunSampleAnalysis}
            connectionStatus={connectionStatus}
            ragStatus={ragStats}
            ragError={ragError}
            agentStatus={agentStats}
            latestReport={latestReport}
            latestReportLoading={latestReportLoading}
            latestReportError={latestReportError}
            sessionKnowledgeDirty={sessionKnowledgeDirty}
            onRefresh={handleRefreshOverview}
            isRefreshing={isRefreshing}
            onOpenAssistant={() => {
              setAssistantInitialized(true);
              setAssistantOpen((open) => !open);
            }}
          />
        );
    }
  };

  return (
    <div className="flex h-screen bg-slate-50 font-sans antialiased text-slate-900 overflow-hidden">
      {/* Sidebar Navigation */}
      <Sidebar 
        activeTab={activeTab} 
        setActiveTab={handleNavigate}
        onSelectTab={handleNavigate}
        onNavigate={handleNavigate}
        mobileOpen={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Header with live FastAPI and independent ChromaDB status */}
        <Header 
          activeTab={activeTab} 
          connectionStatus={connectionStatus}
          systemStatus={healthStatus}
          ragStatus={ragStats}
          ragError={ragError}
          onNavigate={handleNavigate}
          onToggleSidebar={() => setMobileSidebarOpen((open) => !open)}
          onRefreshStatus={() => fetchGlobalStatus(true)}
          isRefreshing={isRefreshing}
        />

        {/* Scrollable Page Body */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto">
            {renderActivePage()}
          </div>
        </main>
      </div>

      {assistantInitialized && (
        <section
          id="project-assistant-popup"
          role="dialog"
          aria-label="Project Q&A Assistant"
          aria-hidden={!assistantOpen}
          data-testid="assistant-popup"
          className={`fixed bottom-[5.25rem] right-3 sm:right-6 z-[60] flex h-[min(42rem,calc(100vh-7rem))] w-[calc(100vw-1.5rem)] max-w-[26rem] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl ${
            assistantOpen ? '' : 'hidden'
          }`}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <MessageSquare className="h-4 w-4 text-indigo-600" />
              <span>Project Q&amp;A Assistant</span>
            </div>
            <button
              type="button"
              onClick={() => setAssistantOpen(false)}
              aria-label="Close assistant"
              className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-800"
              data-testid="assistant-popup-close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden p-2 sm:p-3">
            <AssistantChatPage
              compact
              knowledgeVersion={knowledgeVersion}
              onNavigate={(...args) => {
                setAssistantOpen(false);
                handleNavigate(...args);
              }}
            />
          </div>
        </section>
      )}

      <button
        type="button"
        onClick={() => {
          setAssistantInitialized(true);
          setAssistantOpen((open) => !open);
        }}
        aria-expanded={assistantOpen}
        aria-controls="project-assistant-popup"
        aria-label={assistantOpen ? 'Close Ask AI assistant' : 'Open Ask AI assistant'}
        className="fixed bottom-4 right-3 sm:right-6 z-[60] inline-flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-900/20 transition-colors hover:bg-indigo-700 focus:outline-hidden focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2"
        data-testid="assistant-floating-trigger"
      >
        <MessageSquare className="h-4 w-4" />
        <span>Ask AI</span>
      </button>
    </div>
  );
}
