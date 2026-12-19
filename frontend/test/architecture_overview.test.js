import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const archSrc = fs.readFileSync(
  path.resolve(__dirname, '../src/pages/ArchitectureOverview.jsx'),
  'utf8',
);

test('ArchitectureOverview accurately documents pipeline, RAG config, orchestration, and API contracts', () => {
  // 1 & 2. Pipeline and RAG technical facts
  assert.match(archSrc, /1000 characters/);
  assert.match(archSrc, /150 character overlap/);
  assert.match(archSrc, /all-MiniLM-L6-v2/);
  assert.match(archSrc, /384-dimensional/);
  assert.match(archSrc, /hnsw:space = "cosine"/);

  // 3. Multi-agent orchestration matches actual implementation (no nonexistent ThreadPoolExecutor claim, 6 risk categories, 20/40/40 scoring)
  assert.doesNotMatch(archSrc, /ThreadPoolExecutor/);
  assert.doesNotMatch(archSrc, /5-Category Classifier/);
  assert.match(archSrc, /6-Category Classifier/);
  assert.match(archSrc, /Schedule, Budget, Dependency, Resource, Bottleneck, or Delivery/);
  assert.match(archSrc, /has_partial_failures = True/);
  assert.match(archSrc, /20% Scope Clarity, 40% Timeline Risk, 40% Blocker Impact/);

  // 4. Data Models & API Endpoints match FastAPI backend routes and request/response models
  assert.doesNotMatch(archSrc, /Pydantic Schemas & REST API Endpoints/);
  assert.match(archSrc, /API Endpoints &amp; Request\/Response Contracts/);

  const expectedContracts = [
    '/health',
    '/api/documents/upload',
    '/api/documents',
    '/api/documents/all',
    '/api/documents/&#123;document_id&#125;',
    '/api/rag/index',
    '/api/rag/search',
    '/api/rag/status',
    '/api/rag/documents',
    '/api/rag/documents/&#123;document_id&#125;',
    '/api/agents/analyze-scope',
    '/api/agents/detect-risks',
    '/api/agents/identify-blockers',
    '/api/agents/analyze-project',
    '/api/agents/latest-report',
    '/api/agents/generate-documentation',
    '/api/agents/chat',
    '/api/agents/status',
    'IngestedDocument',
    'UploadedDocumentsResponse',
    'IndexDocumentResponse',
    'SearchRequest',
    'SearchResponse',
    'RAGStatusResponse',
    'ScopeAnalysisResult',
    'RiskAnalysisResult',
    'BlockerAnalysisResult',
    'ProjectIntelligenceReport',
    'DocumentationGenerationRequest',
    'DocumentationBundleResponse',
    'ProjectChatRequest',
    'ProjectChatResponse',
    'AgentStatusResponse',
  ];
  for (const token of expectedContracts) {
    assert.ok(archSrc.includes(token), `Missing verified API contract token: ${token}`);
  }

  // Nonexistent schema names removed
  assert.doesNotMatch(archSrc, /DocumentUploadResponse|RAGIndexResponse|RAGSearchRequest|RAGSearchResponse|ScopeExtractionResponse|RiskAnalysisResponse|BlockerAnalysisResponse|DeleteDocumentResponse/);
});
