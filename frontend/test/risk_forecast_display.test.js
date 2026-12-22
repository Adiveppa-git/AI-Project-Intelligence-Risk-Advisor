import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  evaluateDeliveryForecast,
  formatForecastExplanation,
  parseDateUpperBoundIso,
} from '../src/utils/forecastUtils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const riskPageSource = fs.readFileSync(
  path.resolve(__dirname, '../src/pages/RiskAgentPage.jsx'),
  'utf8',
);

test('parseDateUpperBoundIso parses ISO, month-year upper bounds, and placeholders accurately', () => {
  assert.equal(parseDateUpperBoundIso('2026-10-15'), '2026-10-15');
  assert.equal(parseDateUpperBoundIso('October 15, 2026'), '2026-10-15');
  assert.equal(parseDateUpperBoundIso('November 2026'), '2026-11-30');
  assert.equal(parseDateUpperBoundIso('Date not specified'), null);
  assert.equal(parseDateUpperBoundIso('Not specified'), null);
});

test('evaluateDeliveryForecast flags elapsed target and elapsed slip window without presenting old forecast as upcoming', () => {
  const m2 = {
    milestone_name: 'Milestone 2 (Security Sign-off & Warehouse Integration)',
    actual_deadline: '2026-10-15',
    forecasted_date: 'November 2026',
    predicted_delay_reason:
      'Past-due delayed deadline: Original target date 2026-10-15 (and source slip window November 2026) has passed relative to 2026-12-16 without confirmed completion.',
    delay_severity: 'Critical',
    confidence: 0.88,
  };

  const res = evaluateDeliveryForecast(m2, '2026-12-16');

  assert.equal(res.isBothPast, true);
  assert.equal(res.showAsUpcomingForecast, false);
  assert.equal(res.upcomingForecast, null);
  assert.equal(res.statusLabel, 'Overdue – revised delivery date not available');
  assert.equal(res.targetLabel, '2026-10-15');
  assert.equal(res.historicalForecast, 'November 2026');
  assert.match(res.explanation, /Past-due delayed deadline/);
});

test('evaluateDeliveryForecast keeps future slip window as active forecast when not yet elapsed', () => {
  const futureForecast = {
    milestone_name: 'Milestone 3 (Production Rollout)',
    actual_deadline: '2026-12-20',
    forecasted_date: 'January 2027',
    predicted_delay_reason: 'Target 2026-12-20 at risk of slipping into January 2027.',
    delay_severity: 'High',
  };

  const res = evaluateDeliveryForecast(futureForecast, '2026-12-16');
  assert.equal(res.isBothPast, false);
  assert.equal(res.showAsUpcomingForecast, true);
  assert.equal(res.upcomingForecast, 'January 2027');
  assert.equal(res.statusLabel, null);
});

test('evaluateDeliveryForecast treats overdue target with future slip window as active forecast', () => {
  const pastTargetFutureSlip = {
    milestone_name: 'Milestone 2',
    actual_deadline: '2026-10-15',
    forecasted_date: 'January 2027',
    predicted_delay_reason: 'Original target 2026-10-15 passed; projected slip into January 2027.',
    delay_severity: 'Critical',
  };

  const res = evaluateDeliveryForecast(pastTargetFutureSlip, '2026-12-16');
  assert.equal(res.isBothPast, false);
  assert.equal(res.showAsUpcomingForecast, true);
  assert.equal(res.upcomingForecast, 'January 2027');
  assert.equal(res.statusLabel, null);
});

test('evaluateDeliveryForecast handles missing dates safely without inventing dates', () => {
  const noDates = {
    milestone_name: 'OAuth Gateway',
    actual_deadline: 'Date not specified',
    forecasted_date: 'Date not specified',
    predicted_delay_reason: 'Schedule delay documented.',
    delay_severity: 'High',
  };

  const res = evaluateDeliveryForecast(noDates, '2026-12-16');
  assert.equal(res.hasTarget, false);
  assert.equal(res.targetLabel, 'Date not specified');
  assert.equal(res.hasSeparateForecast, false);
  assert.equal(res.isBothPast, false);
  assert.equal(res.showAsUpcomingForecast, false);
  assert.equal(res.statusLabel, null);
  assert.equal(
    formatForecastExplanation(
      "Schedule delay documented: '- Schedule delay: Security compliance review backlog is directly blocking the deployment of the OAuth Gateway.'",
    ),
    'Schedule delay: Security compliance review backlog is directly blocking the deployment of the OAuth Gateway.',
  );
});

test('RiskAgentPage wires evaluateDeliveryForecast and displays historical forecast cleanly', () => {
  assert.match(riskPageSource, /evaluateDeliveryForecast/);
  assert.match(riskPageSource, /Original Target:/);
  assert.match(riskPageSource, /Historical Forecast:/);
  assert.match(riskPageSource, /Target date not specified/);
  assert.match(riskPageSource, /forecastDisplay\.statusLabel/);
});

test('RiskAgentPage hides visible input panel while preserving presets and risk analysis trigger', () => {
  assert.doesNotMatch(riskPageSource, /Project Risk Log \/ Status Report/);
  assert.doesNotMatch(riskPageSource, /<textarea\b/);
  assert.doesNotMatch(riskPageSource, /characters\s*•/);
  assert.match(riskPageSource, /Risk &amp; Progress Report \(DOCX\)/);
  assert.match(riskPageSource, /<AgentSourceContextPanel/);
  assert.match(riskPageSource, /Enterprise Charter/);
  assert.match(riskPageSource, /Detect Risks & Forecast Delivery/);
  assert.match(riskPageSource, /px-4 py-2\.5/);
  assert.match(riskPageSource, /flex flex-wrap items-center justify-between gap-3/);
  assert.match(riskPageSource, /px-4 py-2 bg-\[#147D70\]/);
});

test('RiskAgentPage introduction lists all six supported categories matching backend taxonomy and summary chips', () => {
  assert.match(
    riskPageSource,
    /6 core categories:\s*<strong>Schedule, Budget, Dependency, Resource, Bottleneck, and Delivery<\/strong>/,
  );
  assert.match(riskPageSource, /Generates delivery forecasts and flags critical resource bottlenecks\./);
  // Category summary chips include all six categories and derive counts strictly from data.risks
  assert.match(riskPageSource, /categoryCounts\['Bottleneck'\]/);
  assert.match(riskPageSource, /\{categoryCounts\['Bottleneck'\]\} Bottleneck/);
  assert.match(riskPageSource, /\{categoryCounts\['Schedule'\]\} Schedule/);
  assert.match(riskPageSource, /\{categoryCounts\['Budget'\]\} Budget/);
  assert.match(riskPageSource, /\{categoryCounts\['Dependency'\]\} Dependency/);
  assert.match(riskPageSource, /\{categoryCounts\['Resource'\]\} Resource/);
  assert.match(riskPageSource, /\{categoryCounts\['Delivery'\]\} Delivery/);
  assert.match(riskPageSource, /risk\.category\?\.toUpperCase\(\)/);
});

test('RiskAgentPage prevents horizontal overflow and keeps category badges and Verbatim Source buttons visible', () => {
  assert.match(riskPageSource, /space-y-4 w-full max-w-full min-w-0/);
  assert.match(riskPageSource, /mt-2\.5 flex justify-end/);
  assert.doesNotMatch(riskPageSource, /pb-12 sm:pb-16/);
  assert.match(riskPageSource, /min-w-0 w-full max-w-full overflow-hidden/);
  assert.match(riskPageSource, /flex flex-wrap items-center gap-2 min-w-0 flex-1/);
  assert.match(riskPageSource, /break-words min-w-0/);
  assert.match(
    riskPageSource,
    /sm:mr-32 text-\[#147D70\] hover:text-\[#10665B\] font-semibold inline-flex items-center gap-1 text-xs shrink-0 whitespace-nowrap/,
  );
  assert.ok(riskPageSource.includes("replace(/^(?:[-*•–—]+\\s+)+/, '')"));
  assert.match(riskPageSource, /w-full max-w-full min-w-0 p-4 bg-\[#F8FAFC\]/);
});
