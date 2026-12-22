import React, { useState, useEffect, useCallback } from 'react';
import { Bot, MessageSquare, X } from 'lucide-react';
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
  const DEFAULT_PROJECT_ID = 'prj-ecap-2026-00';
  const [activeTab, setActiveTab] = useState('overview');
  const [selectedScope, setSelectedScope] = useState(DEFAULT_PROJECT_ID); // '__portfolio__' | project_id
  const [activeProjectId, setActiveProjectId] = useState(DEFAULT_PROJECT_ID);
  const [projects, setProjects] = useState([]);
  const [portfolioSummary, setPortfolioSummary] = useState(null);
  const [portfolioLoading, setPortfolioLoading] = useState(false);
  const [analyzingPortfolio, setAnalyzingPortfolio] = useState(false);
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
  const [dirtyProjectIds, setDirtyProjectIds] = useState(() => new Set());
  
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

    // 3. Agent status check & multi-project portfolio summary
    try {
      const agentRes = await api.getAgentStatus();
      setAgentStats(agentRes);
    } catch {
      // Non-critical background status
    }

    try {
      setPortfolioLoading(true);
      const summaryRes = await api.getPortfolioSummary();
      if (summaryRes && Array.isArray(summaryRes.projects)) {
        setPortfolioSummary(summaryRes);
        setProjects(summaryRes.projects);
      }
    } catch {
      // Non-critical if portfolio endpoint is initializing
    } finally {
      setPortfolioLoading(false);
      if (isManual) setIsRefreshing(false);
    }
  }, []);

  const fetchLatestReport = useCallback(async () => {
    setLatestReportLoading(true);
    setLatestReportError(null);
    try {
      if (!activeProjectId || activeProjectId === DEFAULT_PROJECT_ID) {
        const report = await api.getLatestReport();
        setLatestReport(report);
      } else {
        const report = await api.getLatestReport({ projectId: activeProjectId });
        setLatestReport(report);
      }
    } catch (err) {
      console.warn('Latest analysis report could not be restored:', err.message);
      setLatestReportError(err.message || 'Could not load the latest analysis report.');
    } finally {
      setLatestReportLoading(false);
    }
  }, [activeProjectId]);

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
    const finishedPid = report?.project_id || activeProjectId;
    setDirtyProjectIds((prev) => {
      if (!prev.size) return prev;
      const next = new Set(prev);
      if (finishedPid) next.delete(finishedPid);
      if (next.size === 0 || !finishedPid) return new Set();
      return next;
    });
    fetchGlobalStatus(false);
  }, [fetchGlobalStatus, activeProjectId]);

  const handleKnowledgeChange = useCallback((changedProjectId = null) => {
    setKnowledgeVersion((v) => v + 1);
    if (changedProjectId === '__all__') {
      setSessionKnowledgeDirty(true);
    } else {
      const targetPid = changedProjectId || activeProjectId;
      if (targetPid) {
        setDirtyProjectIds((prev) => new Set(prev).add(targetPid));
      } else {
        setSessionKnowledgeDirty(true);
      }
    }
    fetchGlobalStatus(true);
  }, [fetchGlobalStatus, activeProjectId]);

  const handleSelectScope = useCallback((nextScope) => {
    if (!nextScope) return;
    setSelectedScope(nextScope);
    if (nextScope !== '__portfolio__') {
      setActiveProjectId(nextScope);
    }
  }, []);

  const handleAnalyzePortfolio = useCallback(async () => {
    if (analyzingPortfolio) return;
    try {
      setAnalyzingPortfolio(true);
      const summaryRes = await api.analyzePortfolio({});
      if (summaryRes && Array.isArray(summaryRes.projects)) {
        setPortfolioSummary(summaryRes);
        setProjects(summaryRes.projects);
      }
      await fetchLatestReport();
    } catch (err) {
      console.warn('Portfolio analysis failed:', err?.message);
    } finally {
      setAnalyzingPortfolio(false);
    }
  }, [analyzingPortfolio, fetchLatestReport]);

  const handleRefreshOverview = useCallback(() => {
    fetchGlobalStatus(true);
    fetchLatestReport();
  }, [fetchGlobalStatus, fetchLatestReport]);

  const isActiveProjectDirty = Boolean(
    sessionKnowledgeDirty || dirtyProjectIds.has(activeProjectId)
  );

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
            sessionKnowledgeDirty={isActiveProjectDirty}
            ragStatus={ragStats}
            latestReport={latestReport}
            activeProjectId={activeProjectId}
            projects={projects}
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
            sessionKnowledgeDirty={isActiveProjectDirty}
            ragStatus={ragStats}
            latestReport={latestReport}
            activeProjectId={activeProjectId}
            projects={projects}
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
            activeProjectId={activeProjectId}
            projects={projects}
          />
        );
      case 'upload':
        return (
          <DocumentUpload 
            onNavigate={handleNavigate} 
            onAnalyzeText={handleAnalyzeText} 
            onIndexSuccess={handleKnowledgeChange}
            onSelectProject={handleSelectScope}
            latestReport={latestReport}
            ragStatus={ragStats}
            sessionKnowledgeDirty={sessionKnowledgeDirty}
            activeProjectId={activeProjectId}
            projects={projects}
          />
        );
      case 'rag':
        return (
          <RAGPipeline 
            onIndexSuccess={handleKnowledgeChange}
            onSelectProject={handleSelectScope}
            knowledgeVersion={knowledgeVersion}
            activeProjectId={activeProjectId}
            projects={projects}
          />
        );
      case 'scope':
        return (
          <ScopeAgentPage 
            preloadedText={sharedText}
            knowledgeVersion={knowledgeVersion}
            onNavigate={handleNavigate}
            activeProjectId={activeProjectId}
          />
        );
      case 'risks':
        return (
          <RiskAgentPage 
            preloadedText={sharedText}
            knowledgeVersion={knowledgeVersion}
            onNavigate={handleNavigate}
            activeProjectId={activeProjectId}
          />
        );
      case 'blockers':
        return (
          <BlockerAgentPage 
            preloadedText={sharedText}
            knowledgeVersion={knowledgeVersion}
            onNavigate={handleNavigate}
            activeProjectId={activeProjectId}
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
            sessionKnowledgeDirty={isActiveProjectDirty}
            onRefresh={handleRefreshOverview}
            isRefreshing={isRefreshing}
            selectedScope={selectedScope}
            activeProjectId={activeProjectId}
            projects={projects}
            portfolioSummary={portfolioSummary}
            portfolioLoading={portfolioLoading}
            analyzingPortfolio={analyzingPortfolio}
            onSelectScope={handleSelectScope}
            onAnalyzePortfolio={handleAnalyzePortfolio}
            onOpenAssistant={() => {
              setAssistantInitialized(true);
              setAssistantOpen((open) => !open);
            }}
          />
        );
    }
  };

  return (
    <div className="flex h-screen bg-[#F3F5F2] font-sans antialiased text-[#172638] overflow-hidden">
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
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#F3F5F2]">
        {/* Top Header with live FastAPI and independent ChromaDB status */}
        <Header 
          activeTab={activeTab} 
          connectionStatus={connectionStatus}
          systemStatus={healthStatus}
          ragStatus={ragStats}
          ragError={ragError}
          projects={projects}
          selectedScope={selectedScope}
          onSelectScope={handleSelectScope}
          onNavigate={handleNavigate}
          onToggleSidebar={() => setMobileSidebarOpen((open) => !open)}
          onRefreshStatus={() => fetchGlobalStatus(true)}
          isRefreshing={isRefreshing}
        />

        {/* Scrollable Page Body with balanced top/bottom spacing and clearance for floating Ask AI button */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-12 sm:pb-14">
          <div className="max-w-[1440px] mx-auto">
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
          className={`fixed bottom-[5.25rem] right-3 sm:right-6 z-[60] flex h-[min(42rem,calc(100vh-7rem))] w-[calc(100vw-1.5rem)] max-w-[27rem] flex-col overflow-hidden rounded-xl border border-[#CED5CC] bg-white shadow-2xl ${
            assistantOpen ? '' : 'hidden'
          }`}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-[#24374F] bg-[#172638] px-4 py-3 text-white">
            <div className="flex items-center gap-2 text-sm font-bold">
              <MessageSquare className="h-4 w-4 text-[#5FC7B8]" />
              <span>Project Q&amp;A Assistant</span>
            </div>
            <button
              type="button"
              onClick={() => setAssistantOpen(false)}
              aria-label="Close assistant"
              className="rounded-md p-1.5 text-[#CBD5E1] transition-colors hover:bg-[#22354D] hover:text-white cursor-pointer"
              data-testid="assistant-popup-close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden bg-[#F3F5F2] p-2 sm:p-3">
            <AssistantChatPage
              compact
              knowledgeVersion={knowledgeVersion}
              selectedScope={selectedScope}
              activeProjectId={activeProjectId}
              projects={projects}
              onNavigate={(...args) => {
                setAssistantOpen(false);
                handleNavigate(...args);
              }}
            />
          </div>
        </section>
      )}

      <div className="group fixed bottom-4 right-3 sm:right-6 z-[60] inline-flex max-w-[calc(100vw-1.5rem)] items-center gap-2.5">
        <span className="inline-flex items-center rounded-full border border-[#DCE1DA] bg-white/95 px-3.5 py-1.5 sm:px-4 sm:py-2 text-[13px] sm:text-sm font-semibold tracking-tight text-[#172638] shadow-sm backdrop-blur-xs whitespace-nowrap transition-all duration-200 group-hover:border-[#0F766E]/40 group-hover:bg-white group-hover:shadow-md">
          24×7 AI Assistant
        </span>
        <button
          type="button"
          onClick={() => {
            setAssistantInitialized(true);
            setAssistantOpen((open) => !open);
          }}
          aria-expanded={assistantOpen}
          aria-controls="project-assistant-popup"
          aria-label={assistantOpen ? 'Close Ask AI assistant' : 'Open Ask AI assistant'}
          title="Ask AI"
          className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-white/25 bg-[#0F766E] text-white shadow-lg shadow-[#0F766E]/30 transition-all duration-200 hover:scale-105 hover:bg-[#138A80] active:scale-95 focus:outline-hidden focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2 cursor-pointer"
          data-testid="assistant-floating-trigger"
        >
          <Bot className="h-6 w-6 text-white" />
        </button>
      </div>
    </div>
  );
}
