import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('latest analysis report restoration', () => {
  it('loads the persisted report on startup and Overview navigation without running analysis', () => {
    const appSrc = fs.readFileSync(
      path.join(__dirname, '../src/App.jsx'),
      'utf-8'
    );
    const apiSrc = fs.readFileSync(
      path.join(__dirname, '../src/services/api.js'),
      'utf-8'
    );

    assert.ok(apiSrc.includes("request('/api/agents/latest-report'"));
    assert.ok(appSrc.includes('const fetchLatestReport = useCallback(async () =>'));
    assert.ok(appSrc.includes('const report = await api.getLatestReport();'));
    assert.ok(appSrc.includes("if (activeTab === 'overview')"));
    assert.ok(appSrc.includes('setTimeout(fetchLatestReport, 0)'));
    assert.ok(!appSrc.includes('setTimeout(fetchLatestReport, 0)\n      api.analyzeProject'));
    assert.ok(appSrc.includes('latestReportLoading'));
    assert.ok(appSrc.includes('latestReportError'));

    const overviewSrc = fs.readFileSync(
      path.join(__dirname, '../src/pages/OverviewDashboard.jsx'),
      'utf-8'
    );
    assert.ok(overviewSrc.includes('data-testid="overview-loading-state"'));
    assert.ok(overviewSrc.includes('data-testid="latest-report-error-banner"'));
    assert.ok(overviewSrc.includes('data-testid="overview-partial-failures-banner"'));
  });
});
