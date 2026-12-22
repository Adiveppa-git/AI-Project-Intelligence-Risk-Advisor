import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOCUMENT_TYPE_OPTIONS,
  DEFAULT_DOCUMENT_TYPES,
  buildActionItemsCsv,
  buildCompletedWorkCsv,
  buildDocumentationPayload,
  buildRiskRegisterCsv,
  buildUserStoriesCsv,
  combineDocumentsMarkdown,
  copyMarkdownText,
  countGeneratedDocuments,
  downloadCsvFile,
  downloadMarkdownFile,
  extractValidDocumentIds,
  normalizeDocumentTypes,
  parseMarkdownBlocks,
  reconcileSelectedDocIds,
  resolveDocumentId,
  sanitizeApiError,
  toggleSelectedDocId,
} from '../src/utils/documentationUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Milestone 3 Phase 2.4: Documentation Workspace Tests', () => {
  it('exposes and defaults to the three Milestone 3 documentation types', () => {
    assert.equal(DOCUMENT_TYPE_OPTIONS.length, 3);
    assert.deepEqual(
      DOCUMENT_TYPE_OPTIONS.map((o) => o.id),
      ['user_stories', 'risk_register', 'action_items']
    );
    assert.deepEqual(DEFAULT_DOCUMENT_TYPES, [
      'user_stories',
      'risk_register',
      'action_items',
    ]);
    assert.deepEqual(
      DOCUMENT_TYPE_OPTIONS.map((o) => o.label),
      ['User Stories', 'Risk Register', 'Action Item List']
    );
  });

  it('normalizes selected document types and rejects empty selection cleanly', () => {
    assert.deepEqual(normalizeDocumentTypes(['scope', 'risk_register', 'scope']), [
      'scope',
      'risk_register',
    ]);
    assert.deepEqual(normalizeDocumentTypes(['status_report']), ['status_report']);
    assert.deepEqual(normalizeDocumentTypes([]), []);

    const emptyResult = buildDocumentationPayload({
      mode: 'raw_text',
      text: 'Project Title: ECAP',
      documentTypes: [],
    });
    assert.equal(emptyResult.valid, false);
    assert.ok(emptyResult.error.includes('at least one document type'));
  });

  it('builds valid non-contradictory payload for existing_report mode', () => {
    const sampleReport = {
      report_id: 'rep-1',
      project_title: 'ECAP',
      overall_health_score: 72,
    };

    const res = buildDocumentationPayload({
      mode: 'existing_report',
      report: sampleReport,
      selectedDocIds: ['ignored-doc-id'],
      text: 'ignored raw text',
      documentTypes: ['scope', 'status_report'],
    });

    assert.equal(res.valid, true);
    assert.deepEqual(res.payload, {
      report: sampleReport,
      document_types: ['scope', 'status_report'],
    });
    assert.equal('text' in res.payload, false);
    assert.equal('document_id' in res.payload, false);
    assert.equal('document_ids' in res.payload, false);

    const missingReport = buildDocumentationPayload({
      mode: 'existing_report',
      report: null,
    });
    assert.equal(missingReport.valid, false);
  });

  it('builds valid payload for single-document and multi-document modes', () => {
    const single = buildDocumentationPayload({
      mode: 'uploaded_documents',
      selectedDocIds: ['doc-charter-1'],
      topK: 12,
      query: 'Scope and risks',
      documentTypes: DEFAULT_DOCUMENT_TYPES,
    });
    assert.equal(single.valid, true);
    assert.deepEqual(single.payload, {
      document_id: 'doc-charter-1',
      top_k: 12,
      query: 'Scope and risks',
      document_types: DEFAULT_DOCUMENT_TYPES,
    });
    assert.equal('document_ids' in single.payload, false);

    const multi = buildDocumentationPayload({
      mode: 'uploaded_documents',
      selectedDocIds: ['doc-charter-1', 'doc-csv-2', 'doc-charter-1'],
      topK: 15,
      documentTypes: ['risk_register'],
    });
    assert.equal(multi.valid, true);
    assert.deepEqual(multi.payload, {
      document_ids: ['doc-charter-1', 'doc-csv-2'],
      top_k: 15,
      document_types: ['risk_register'],
    });
    assert.equal('document_id' in multi.payload, false);

    const noneSelected = buildDocumentationPayload({
      mode: 'uploaded_documents',
      selectedDocIds: [],
    });
    assert.equal(noneSelected.valid, false);
    assert.ok(noneSelected.error.includes('indexed document'));
  });

  it('builds valid payload for raw_text mode with optional filename', () => {
    const res = buildDocumentationPayload({
      mode: 'raw_text',
      text: 'Project Title: ECAP\nObjectives:\n- Telemetry ingestion',
      filename: 'ecap.txt',
      documentTypes: ['action_items'],
    });

    assert.equal(res.valid, true);
    assert.deepEqual(res.payload, {
      text: 'Project Title: ECAP\nObjectives:\n- Telemetry ingestion',
      filename: 'ecap.txt',
      document_types: ['action_items'],
    });

    const blankText = buildDocumentationPayload({
      mode: 'raw_text',
      text: '   ',
    });
    assert.equal(blankText.valid, false);
  });

  it('sanitizes HTTP 422 Pydantic validation arrays and hides stack traces', () => {
    const pydanticErr = new Error(
      JSON.stringify([
        {
          loc: ['body'],
          msg: "Value error, At least one usable input source must be provided: 'report', 'text', 'document_id', or 'document_ids'.",
        },
      ])
    );
    const cleaned422 = sanitizeApiError(pydanticErr);
    assert.ok(cleaned422.includes('At least one usable input source must be provided'));
    assert.equal(cleaned422.includes('Value error,'), false);

    const traceErr = new Error(
      'Traceback (most recent call last):\n  File "backend/app/routes.py", line 82, in generate\nRuntimeError: secret'
    );
    const cleaned500 = sanitizeApiError(traceErr);
    assert.equal(cleaned500.includes('Traceback'), false);
    assert.equal(cleaned500.includes('routes.py'), false);
  });

  it('parses Markdown headings, tables, lists, and rules cleanly and combines bundle Markdown', () => {
    const sampleMd = [
      '# Risk Register: ECAP',
      '',
      '- **Overall Risk Level:** High',
      '',
      '## Risk Entries',
      '| Risk ID | Severity | Owner |',
      '|---|---|---|',
      '| RSK-001 | High | David Chen |',
      '',
      '---',
      '1. Review SecOps SLA',
    ].join('\n');

    const blocks = parseMarkdownBlocks(sampleMd);
    assert.equal(blocks[0].type, 'heading');
    assert.equal(blocks[0].level, 1);
    assert.equal(blocks[1].type, 'ul');
    assert.equal(blocks[2].type, 'heading');
    assert.equal(blocks[3].type, 'table');
    assert.deepEqual(blocks[3].headers, ['Risk ID', 'Severity', 'Owner']);
    assert.deepEqual(blocks[3].rows[0], ['RSK-001', 'High', 'David Chen']);
    assert.equal(blocks[4].type, 'hr');
    assert.equal(blocks[5].type, 'ol');

    const bundle = {
      scope_document: { markdown: '# Scope' },
      risk_register: { markdown: '# Risks' },
      action_item_report: null,
      status_report: { markdown: '# Status' },
      user_stories: { markdown: '# User Stories' },
      completed_work_report: null,
    };
    assert.equal(countGeneratedDocuments(bundle), 4);
    assert.equal(
      combineDocumentsMarkdown(bundle),
      '# Scope\n\n---\n\n# Risks\n\n---\n\n# Status\n\n---\n\n# User Stories'
    );

    // CSV builders & download helper
    const riskCsv = buildRiskRegisterCsv({
      entries: [
        {
          risk_id: 'RSK-001',
          title: 'Milestone 2 delay, "Q4"',
          category: 'Schedule',
          severity: 'High',
          likelihood: 'Not specified',
          owner: 'Bob',
          owner_source: 'linked_blocker',
          derived_status: 'Blocked',
          source_status: 'Not specified',
          affected_milestone_or_deliverable: 'Milestone 2',
          mitigation: 'Escalate SecOps',
          merged_sources: ['progress_report.docx'],
        },
      ],
    });
    assert.ok(riskCsv.includes('"Milestone 2 delay, ""Q4"""'));

    const actionCsv = buildActionItemsCsv({
      action_items: [
        { action_id: 'ACT-1', description: 'Fix test', assigned_person: 'Alice', deadline: '2026-10-01', priority: 'High', current_status: 'Pending', source_document: 'notes.txt' },
      ],
    });
    assert.ok(actionCsv.includes('ACT-1'));

    const usCsv = buildUserStoriesCsv({
      source_documents: ['charter.pdf'],
      stories: [
        {
          story_id: 'US-001',
          role: 'DevOps Lead',
          role_source: 'explicit_responsibility',
          title: 'Sync',
          user_story: 'As a DevOps Lead, I want to deliver Sync, so that data stays current.',
          source_type: 'deliverable',
          owner: 'David',
          target_date: '2026-12-01',
          acceptance_criteria: [],
          evidence_status: 'extracted',
          supporting_evidence: [{ filename: 'charter.pdf', snippet: 'Deliverable: Sync' }],
        },
        {
          story_id: 'US-002',
          role: 'Data Analytics Stakeholder',
          role_source: 'derived_stakeholder',
          title: 'Warehouse',
          user_story: 'As a Data Analytics Stakeholder, I want to automate Warehouse, so that analytics stay current.',
          source_type: 'objective',
          owner: 'Unassigned',
          target_date: 'Not specified',
          acceptance_criteria: [],
          evidence_status: 'document_level',
          supporting_evidence: [],
        },
      ],
    });
    assert.ok(usCsv.includes('US-001') && usCsv.includes('Not specified in source documents'));
    assert.ok(usCsv.includes('Verified snippet: charter.pdf'));
    assert.ok(usCsv.includes('Doc ref only (no snippet): charter.pdf'));

    const cwCsv = buildCompletedWorkCsv({
      source_documents: ['tasks.csv'],
      items: [
        {
          item_id: 'TSK-101',
          source_type: 'task',
          title: 'Deploy Kafka',
          owner: 'Alice',
          completed_or_target_date: '2026-08-10',
          evidence_status: 'extracted',
          evidence: [{ filename: 'tasks.csv', snippet: 'TSK-101,Deploy Kafka,Completed' }],
        },
      ],
    });
    assert.ok(cwCsv.includes('TSK-101'));
    assert.ok(cwCsv.includes('Verified snippet: tasks.csv'));
  });

  it('supports copy and download helpers with success and failure feedback', async () => {
    let copiedText = '';
    const okCopy = await copyMarkdownText('# Doc', {
      writeText: async (txt) => {
        copiedText = txt;
      },
    });
    assert.equal(okCopy.ok, true);
    assert.equal(copiedText, '# Doc');

    const emptyCopy = await copyMarkdownText('   ');
    assert.equal(emptyCopy.ok, false);

    let clickedHref = null;
    let downloadName = null;
    const fakeAnchor = {
      href: '',
      download: '',
      click: () => {
        clickedHref = fakeAnchor.href;
        downloadName = fakeAnchor.download;
      },
    };
    const fakeDoc = {
      body: {
        appendChild: () => {},
        removeChild: () => {},
      },
      createElement: () => fakeAnchor,
    };
    const fakeUrl = {
      createObjectURL: () => 'blob:mock-md',
      revokeObjectURL: () => {},
    };

    const dlRes = downloadMarkdownFile('ecap_scope', '# Scope', fakeDoc, fakeUrl);
    assert.equal(dlRes.ok, true);
    assert.equal(dlRes.filename, 'ecap_scope.md');
    assert.equal(clickedHref, 'blob:mock-md');
    assert.equal(downloadName, 'ecap_scope.md');

    const csvDlRes = downloadCsvFile('ecap_risks', 'A,B\r\n1,2', fakeDoc, fakeUrl);
    assert.equal(csvDlRes.ok, true);
    assert.equal(csvDlRes.filename, 'ecap_risks.csv');
  });

  it('wires DocumentationWorkspace navigation, API endpoint, loading/error states, and transparency panels', () => {
    const appSrc = fs.readFileSync(path.join(__dirname, '../src/App.jsx'), 'utf-8');
    const sidebarSrc = fs.readFileSync(path.join(__dirname, '../src/components/Sidebar.jsx'), 'utf-8');
    const headerSrc = fs.readFileSync(path.join(__dirname, '../src/components/Header.jsx'), 'utf-8');
    const apiSrc = fs.readFileSync(path.join(__dirname, '../src/services/api.js'), 'utf-8');
    const pageSrc = fs.readFileSync(
      path.join(__dirname, '../src/pages/DocumentationWorkspace.jsx'),
      'utf-8'
    );
    const evidenceSrc = fs.readFileSync(
      path.join(__dirname, '../src/components/documentation/DocumentationEvidence.jsx'),
      'utf-8'
    );
    const cardSrc = fs.readFileSync(
      path.join(__dirname, '../src/components/documentation/DocumentationCard.jsx'),
      'utf-8'
    );

    assert.ok(sidebarSrc.includes("id: 'documentation'"));
    assert.ok(!sidebarSrc.includes("id: 'documentation_generation'"));
    assert.ok(!sidebarSrc.includes('Milestone 1 — Data & RAG'));
    assert.ok(!sidebarSrc.includes('Milestone 2 — Autonomous Agents'));
    assert.ok(!sidebarSrc.includes('Milestone 3 — Advanced Project Intelligence'));
    assert.ok(sidebarSrc.includes('Project Health Intelligence'));
    assert.ok(sidebarSrc.includes('Documentation Workspace'));
    assert.ok(!sidebarSrc.includes('Project Q&A Assistant'));
    assert.ok(!sidebarSrc.includes('Multi-Agent Analysis'));
    assert.ok(!sidebarSrc.includes('RAG Knowledge Base'));
    for (const navigationItem of [
      'Overview Dashboard',
      'Document Ingestion',
      'Scope & Deliverables',
      'Risk & Forecasting',
      'Blockers & Action Items',
      'Project Health Intelligence',
      'Documentation Workspace',
      'Architecture & Design',
    ]) {
      assert.ok(sidebarSrc.includes(navigationItem), `missing sidebar item: ${navigationItem}`);
    }

    assert.ok(headerSrc.includes('health_intelligence:'));
    assert.ok(headerSrc.includes('documentation:'));
    assert.ok(headerSrc.includes('assistant:'));

    assert.ok(appSrc.includes("case 'health_intelligence'"));
    assert.ok(appSrc.includes("case 'documentation'"));
    assert.ok(appSrc.includes('<DocumentationWorkspace'));
    assert.ok(appSrc.includes('<AssistantChatPage'));
    assert.ok(appSrc.includes('data-testid="assistant-floating-trigger"'));
    assert.ok(appSrc.includes('data-testid="assistant-popup"'));
    assert.ok(appSrc.includes('data-testid="assistant-popup-close"'));
    assert.ok(apiSrc.includes("'/api/agents/generate-documentation'"));
    assert.ok(apiSrc.includes("'/api/agents/chat'"));
    assert.ok(apiSrc.includes("DELETE"));

    const overviewSrc = fs.readFileSync(
      path.join(__dirname, '../src/pages/OverviewDashboard.jsx'),
      'utf-8'
    );
    assert.ok(!overviewSrc.includes('Documentation Workspace'));
    assert.ok(overviewSrc.includes('Key performance indicators'));
    assert.ok(overviewSrc.includes('<OverviewAnalytics reportData={reportData} />'));
    assert.ok(overviewSrc.includes('aria-label="Top risks"'));
    assert.ok(overviewSrc.includes('Blockers &amp; action items'));
    assert.ok(!overviewSrc.includes('Project intelligence &amp; quick access'));
    assert.ok(!overviewSrc.includes('Platform Ready (5/5)'));
    assert.ok(overviewSrc.includes('onOpenAssistant'));
    assert.ok(!overviewSrc.includes("onNavigate('assistant')"));

    // Page & component states
    assert.ok(pageSrc.includes('Generate Documentation'));
    assert.ok(pageSrc.includes('Generating Documentation...'));
    assert.ok(pageSrc.includes('api.generateDocumentation'));
    assert.ok(pageSrc.includes('api.getDocuments'));
    assert.ok(pageSrc.includes('<EvidenceModal'));
    assert.ok(pageSrc.includes('<HealthBreakdownSection'));
    assert.ok(pageSrc.includes('UnavailableSection'));
    assert.ok(evidenceSrc.includes('Conflicting Evidence Across Sources'));
    assert.ok(evidenceSrc.includes('Missing or Unverified Source Information'));
    assert.ok(evidenceSrc.includes('Partial Agent Failures Detected'));
    assert.ok(cardSrc.includes('Copy MD'));
    assert.ok(cardSrc.includes('Download .md'));

    // Stabilization fixes: transparent status formatting, owner provenance distinction, and stale bundle clearing
    assert.ok(pageSrc.includes('function formatSourceStatusLabel(status)'));
    assert.ok(pageSrc.includes("return 'Not specified';"));
    assert.ok(pageSrc.includes("explicit_source: 'Explicit source'"));
    assert.ok(pageSrc.includes("linked_blocker: 'Derived (linked blocker)'"));
    assert.ok(pageSrc.includes("explicit_deliverable: 'Derived (deliverable)'"));
    assert.ok(pageSrc.includes("explicit_milestone: 'Derived (milestone)'"));
    assert.ok(pageSrc.includes('const handleSelectSourceMode = (nextMode) =>'));
    assert.ok(pageSrc.includes('setBundle(null);'));
    assert.ok(
      pageSrc.includes("owner.toLowerCase() === 'unassigned' || owner.toLowerCase() === 'unknown' ? 'Unassigned' : 'Explicit'")
    );
    assert.ok(pageSrc.includes("OWNER_SOURCE_LABELS[r.owner_source] || 'Derived'"));
    assert.ok(pageSrc.includes('Select All Three'));
    assert.ok(pageSrc.includes('Select Documents to Generate ({selectedDocTypes.length}/{DOCUMENT_TYPE_OPTIONS.length})'));
    assert.ok(pageSrc.includes('evidenceStatus={story.evidence_status || null}'));
    assert.ok(evidenceSrc.includes('Verified Source Snippet'));
    assert.ok(evidenceSrc.includes('Doc ref only:'));
    assert.ok(pageSrc.includes('Project-Level Start / End Dates (Explicit in Source)'));
    assert.ok(pageSrc.includes('Deliverable &amp; Milestone Target Window'));
    assert.ok(pageSrc.includes('Derived Status (Rule-Based)'));
    assert.ok(pageSrc.includes('Explicit Likelihood (Source)'));
    assert.ok(pageSrc.includes('data-testid="uploaded-docs-selected-count"'));
    assert.ok(pageSrc.includes('data-testid="select-all-docs-btn"'));
    assert.ok(pageSrc.includes('data-testid="clear-docs-btn"'));
    assert.ok(pageSrc.includes('extractValidDocumentIds'));
    assert.ok(pageSrc.includes('reconcileSelectedDocIds'));
    assert.ok(pageSrc.includes('isPastDueNonCompleted'));
    assert.ok(pageSrc.includes('Past due'));
  });

  it('supports single, multi, Select All (6/6), Clear (0/6), and refresh reconciliation for uploaded documents', () => {
    const sixDocs = [
      { document_id: 'doc-1', filename: 'task_list.csv' },
      { document_id: 'doc-2', filename: 'project_proposal.txt' },
      { document_id: 'doc-3', filename: 'meeting_notes.txt' },
      { document_id: 'doc-4', filename: 'project_charter.pdf' },
      { id: 'doc-5', filename: 'progress_report.docx' },
      { document_id: ' doc-6 ', filename: 'sample_project_report.txt' },
    ];

    assert.equal(resolveDocumentId(sixDocs[4]), 'doc-5');
    assert.equal(resolveDocumentId(sixDocs[5]), 'doc-6');

    const allIds = extractValidDocumentIds(sixDocs);
    assert.deepEqual(allIds, ['doc-1', 'doc-2', 'doc-3', 'doc-4', 'doc-5', 'doc-6']);

    // 0/6 initially -> button disabled with accurate message
    let selected = [];
    const nonePayload = buildDocumentationPayload({
      mode: 'uploaded_documents',
      selectedDocIds: selected,
      documentTypes: DEFAULT_DOCUMENT_TYPES,
    });
    assert.equal(nonePayload.valid, false);
    assert.equal(nonePayload.error, 'Select at least one indexed document to generate documentation.');

    // Toggle 1 document -> 1/6, Generate Documentation enabled with single document_id
    selected = toggleSelectedDocId(selected, resolveDocumentId(sixDocs[0]));
    assert.deepEqual(selected, ['doc-1']);
    const onePayload = buildDocumentationPayload({
      mode: 'uploaded_documents',
      selectedDocIds: selected,
      documentTypes: DEFAULT_DOCUMENT_TYPES,
    });
    assert.equal(onePayload.valid, true);
    assert.equal(onePayload.payload.document_id, 'doc-1');
    assert.equal(onePayload.payload.document_types.length, 3);
    assert.deepEqual(onePayload.payload.document_types, DEFAULT_DOCUMENT_TYPES);

    // Toggle second & third -> 3/6, multi-doc payload
    selected = toggleSelectedDocId(selected, resolveDocumentId(sixDocs[4]));
    selected = toggleSelectedDocId(selected, resolveDocumentId(sixDocs[5]));
    assert.equal(selected.length, 3);
    const multiPayload = buildDocumentationPayload({
      mode: 'uploaded_documents',
      selectedDocIds: selected,
      documentTypes: DEFAULT_DOCUMENT_TYPES,
    });
    assert.equal(multiPayload.valid, true);
    assert.deepEqual(multiPayload.payload.document_ids, ['doc-1', 'doc-5', 'doc-6']);

    // Refresh reconciliation preserves still-present docs and drops deleted docs
    selected = reconcileSelectedDocIds(selected, [sixDocs[0], sixDocs[5]]);
    assert.deepEqual(selected, ['doc-1', 'doc-6']);

    // Select All -> 6/6
    selected = extractValidDocumentIds(sixDocs);
    assert.equal(selected.length, 6);
    const allPayload = buildDocumentationPayload({
      mode: 'uploaded_documents',
      selectedDocIds: selected,
      documentTypes: DEFAULT_DOCUMENT_TYPES,
    });
    assert.equal(allPayload.valid, true);
    assert.equal(allPayload.payload.document_ids.length, 6);

    // Clear -> 0/6, disabled again
    selected = [];
    const clearedPayload = buildDocumentationPayload({
      mode: 'uploaded_documents',
      selectedDocIds: selected,
      documentTypes: DEFAULT_DOCUMENT_TYPES,
    });
    assert.equal(clearedPayload.valid, false);
  });

  it('preserves full wrapping for Risk Register owner names and keeps likelihood separate from derived status', () => {
    const workspaceSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/pages/DocumentationWorkspace.jsx'),
      'utf8',
    );
    assert.match(workspaceSrc, /Explicit Likelihood \(Source\)/);
    assert.match(workspaceSrc, /Derived Status \(Rule-Based\)/);
    assert.match(workspaceSrc, /Owner \(\{OWNER_SOURCE_LABELS\[entry\.owner_source\] \|\| 'Derived'\}\)/);
    assert.match(workspaceSrc, /<span className="font-semibold text-slate-800 break-words">\{entry\.owner \|\| 'Unassigned'\}<\/span>/);
    assert.doesNotMatch(workspaceSrc, /entry\.owner[\s\S]{0,60}truncate/);
    assert.match(workspaceSrc, /Source-supported/);
    assert.match(workspaceSrc, /AI-generated recommendation/);

    const csvText = buildRiskRegisterCsv({
      entries: [
        {
          risk_id: 'RSK-004',
          title: 'Frontend understaffing',
          category: 'Resource',
          severity: 'High',
          likelihood: '4/5 (High)',
          owner: 'Sneha Kulkarni',
          owner_source: 'explicit_source',
          derived_status: 'Open',
          source_status: 'Not specified',
          affected_milestone_or_deliverable: 'Dashboard widgets',
          mitigation: 'Reallocate UI engineers',
          mitigation_source: 'source_supported',
          ai_recommended_mitigation: 'Prioritize critical dashboard widgets',
          merged_sources: ['progress_report.docx'],
        },
        {
          risk_id: 'RSK-099',
          title: 'Unscored gap',
          category: 'Dependency',
          severity: 'Medium',
          likelihood: 'Not specified',
          owner: 'Unassigned',
          owner_source: 'unassigned',
          derived_status: 'Open',
          source_status: 'Not specified',
          affected_milestone_or_deliverable: 'Not specified',
          mitigation: 'Schedule review',
          mitigation_source: 'ai_generated',
          ai_recommended_mitigation: null,
          merged_sources: ['notes.txt'],
        },
      ],
    });
    assert.ok(csvText.includes('Mitigation Source,AI Recommendation'));
    assert.ok(csvText.includes('Source-supported'));
    assert.ok(csvText.includes('AI-generated recommendation'));
    assert.ok(csvText.includes('4/5 (High)'));
  });
});
