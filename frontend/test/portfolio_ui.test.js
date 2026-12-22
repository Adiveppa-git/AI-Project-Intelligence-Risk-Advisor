import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSrc = (relPath) =>
  fs.readFileSync(path.join(__dirname, '..', relPath), 'utf-8');

describe('Multi-Project & Portfolio Enterprise UI Wiring', () => {
  it('supports project_id and portfolio endpoints in api.js while preserving legacy ECAP calls', () => {
    const apiSrc = readSrc('src/services/api.js');
    assert.ok(apiSrc.includes("formData.append('project_id', projectId)"));
    assert.ok(apiSrc.includes("formData.append('project_name', projectName)"));
    assert.ok(apiSrc.includes('/api/documents?project_id='));
    assert.ok(apiSrc.includes("request('/api/agents/latest-report'"));
    assert.ok(apiSrc.includes('/api/agents/latest-report?project_id='));
    assert.ok(apiSrc.includes("request('/api/agents/projects'"));
    assert.ok(apiSrc.includes("request('/api/agents/portfolio-summary'"));
    assert.ok(apiSrc.includes("request('/api/agents/analyze-portfolio'"));
  });

  it('wires global active project & portfolio selector across Header, App, and OverviewDashboard', () => {
    const appSrc = readSrc('src/App.jsx');
    const headerSrc = readSrc('src/components/Header.jsx');
    const overviewSrc = readSrc('src/pages/OverviewDashboard.jsx');
    const portfolioSrc = readSrc('src/components/PortfolioOverviewPanel.jsx');

    assert.ok(appSrc.includes("const DEFAULT_PROJECT_ID = 'prj-ecap-2026-00';"));
    assert.ok(appSrc.includes('api.getPortfolioSummary()'));
    assert.ok(appSrc.includes('api.analyzePortfolio({})'));
    assert.ok(appSrc.includes('24×7 AI Assistant'));

    assert.ok(headerSrc.includes('data-testid="active-project-selector"'));
    assert.ok(headerSrc.includes('value="__portfolio__"'));

    assert.ok(overviewSrc.includes("if (selectedScope === '__portfolio__')"));
    assert.ok(overviewSrc.includes('<PortfolioOverviewPanel'));

    assert.ok(portfolioSrc.includes('data-testid="portfolio-overview-panel"'));
    assert.ok(portfolioSrc.includes("'Not Analyzed'"));
    assert.ok(portfolioSrc.includes('onSelectProject?.(proj.project_id)'));
  });

  it('associates uploads, agent analyses, documentation, and Q&A with selected project scope', () => {
    const uploadSrc = readSrc('src/pages/DocumentUpload.jsx');
    const chatSrc = readSrc('src/pages/AssistantChatPage.jsx');
    const multiSrc = readSrc('src/pages/MultiAgentPage.jsx');
    const docSrc = readSrc('src/pages/DocumentationWorkspace.jsx');
    const hookSrc = readSrc('src/utils/useAgentSourceSelection.js');

    assert.ok(uploadSrc.includes('data-testid="upload-target-project"'));
    assert.ok(uploadSrc.includes('data-testid="uploaded-docs-project-filter"'));
    assert.ok(uploadSrc.includes('projectId: targetProjectId'));
    assert.ok(uploadSrc.includes('onSelectProject(activeTargetPid)'));

    assert.ok(chatSrc.includes('data-testid="assistant-project-scope-select"'));
    assert.ok(chatSrc.includes("scope_mode: 'portfolio'"));
    assert.ok(chatSrc.includes('project_id: effectiveChatProjectId'));

    assert.ok(multiSrc.includes('project_id: activeProjectId'));
    assert.ok(docSrc.includes('project_id: activeProjectId'));
    assert.ok(hookSrc.includes('projectId = null'));
  });
});
