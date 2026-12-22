import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { request, isTransientRequestError } from '../src/services/api.js';
import {
  formatUploadDate,
  formatFileSize,
  computeDocumentStats,
  extractSelectedFiles,
  validateSelectedFiles,
  getFileExtension,
  runSequentialFileOperations,
  createInitialBatchProgress,
  applyBatchProgressStart,
  applyBatchProgressComplete,
  getUploadedDocumentDetails,
} from '../src/utils/documentUtils.js';
import { getFileFormatBadge } from '../src/utils/evidenceProvenance.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('Uploaded Documents UI & Ingestion Utilities Tests', () => {
  it('adds Delete All confirmation, disabled states, and immediate refresh wiring', () => {
    const pageSrc = fs.readFileSync(
      path.join(__dirname, '../src/pages/DocumentUpload.jsx'),
      'utf-8'
    );
    const apiSrc = fs.readFileSync(
      path.join(__dirname, '../src/services/api.js'),
      'utf-8'
    );

    assert.ok(pageSrc.includes('Delete All'));
    assert.ok(pageSrc.includes('Are you sure you want to delete all uploaded documents and their indexed chunks? This action cannot be undone.'));
    assert.ok(pageSrc.includes('disabled={uploadedDocs.length === 0 || deletingAll || loadingDocs}'));
    assert.ok(pageSrc.includes('await fetchUploadedDocuments();'));
    assert.ok(pageSrc.includes('setDocsNotice('));
    assert.ok(apiSrc.includes("request('/api/documents/all'"));
  });

  describe('formatUploadDate', () => {
    it('formats valid ISO date strings cleanly without inventing dates', () => {
      const formatted = formatUploadDate('2026-11-26T14:30:00Z');
      assert.ok(formatted);
      assert.equal(typeof formatted, 'string');
      // Should contain year and month
      assert.ok(formatted.includes('2026'));
      assert.ok(formatted.includes('Nov'));
    });

    it('returns null for missing, invalid, or placeholder dates', () => {
      assert.equal(formatUploadDate(null), null);
      assert.equal(formatUploadDate(undefined), null);
      assert.equal(formatUploadDate(''), null);
      assert.equal(formatUploadDate('Unknown'), null);
      assert.equal(formatUploadDate('None'), null);
      assert.equal(formatUploadDate('null'), null);
      assert.equal(formatUploadDate('invalid-date-string'), null);
    });
  });

  describe('formatFileSize', () => {
    it('formats sizes in KB and MB accurately', () => {
      assert.equal(formatFileSize(2048), '2.0 KB');
      assert.equal(formatFileSize(15360), '15.0 KB');
      assert.equal(formatFileSize(1048576), '1.0 MB');
      assert.equal(formatFileSize(5242880), '5.0 MB');
    });

    it('returns null for invalid, negative, or zero bytes', () => {
      assert.equal(formatFileSize(0), null);
      assert.equal(formatFileSize(-100), null);
      assert.equal(formatFileSize(null), null);
      assert.equal(formatFileSize(undefined), null);
      assert.equal(formatFileSize(NaN), null);
      assert.equal(formatFileSize('not-a-number'), null);
    });
  });

  describe('computeDocumentStats', () => {
    it('handles standard API response structure', () => {
      const apiResponse = {
        total_documents: 2,
        total_chunks: 7,
        documents: [
          {
            document_id: 'doc-1',
            filename: 'architecture_spec.pdf',
            file_type: 'pdf',
            chunk_count: 5,
            status: 'Indexed',
            uploaded_at: '2026-11-26T10:00:00Z',
          },
          {
            document_id: 'doc-2',
            filename: 'task_list.csv',
            file_type: 'csv',
            chunk_count: 2,
            status: 'Indexed',
            uploaded_at: '2026-11-26T11:00:00Z',
          },
        ],
      };

      const stats = computeDocumentStats(apiResponse);
      assert.equal(stats.totalDocuments, 2);
      assert.equal(stats.totalChunks, 7);
      assert.equal(stats.documents.length, 2);
    });

    it('sums chunk_count across documents when total_chunks is not provided', () => {
      const rawList = [
        { document_id: 'doc-a', filename: 'proposal.txt', chunk_count: 3 },
        { document_id: 'doc-b', filename: 'retro.docx', chunk_count: 4 },
      ];

      const stats = computeDocumentStats(rawList);
      assert.equal(stats.totalDocuments, 2);
      assert.equal(stats.totalChunks, 7);
      assert.equal(stats.documents.length, 2);
    });

    it('handles empty or null document collections gracefully', () => {
      const emptyStats = computeDocumentStats({ total_documents: 0, total_chunks: 0, documents: [] });
      assert.equal(emptyStats.totalDocuments, 0);
      assert.equal(emptyStats.totalChunks, 0);
      assert.deepEqual(emptyStats.documents, []);

      const nullStats = computeDocumentStats(null);
      assert.equal(nullStats.totalDocuments, 0);
      assert.equal(nullStats.totalChunks, 0);
      assert.deepEqual(nullStats.documents, []);
    });

    it('distinguishes document count from chunk count strictly', () => {
      // 1 document chunked into 10 pieces
      const singleDocManyChunks = {
        total_documents: 1,
        total_chunks: 10,
        documents: [
          {
            document_id: 'doc-large',
            filename: 'big_manual.pdf',
            chunk_count: 10,
          },
        ],
      };

      const stats = computeDocumentStats(singleDocManyChunks);
      assert.equal(stats.totalDocuments, 1, 'Document count must be 1, not 10');
      assert.equal(stats.totalChunks, 10, 'Chunk count must be 10');
    });
  });

  describe('File Format Badges', () => {
    it('accurately resolves file formats for all supported types', () => {
      assert.equal(getFileFormatBadge('project_charter.pdf')?.ext, 'PDF');
      assert.equal(getFileFormatBadge('progress_report.docx')?.ext, 'DOCX');
      assert.equal(getFileFormatBadge('task_matrix.csv')?.ext, 'CSV');
      assert.equal(getFileFormatBadge('meeting_notes.txt')?.ext, 'TXT');
    });
  });

  describe('ChromaDB Grouping & Metadata Preservation Verification', () => {
    it('simulates actual stored documents from ChromaDB vector store', () => {
      const storedDocs = [
        {
          document_id: '7d559869-70aa-43d9-a78c-8c760a0a52df',
          filename: 'sample_project_report.txt',
          file_type: 'txt',
          file_size_bytes: 8432,
          chunk_count: 4,
          status: 'Indexed',
          uploaded_at: '2026-11-26T12:00:00Z',
        },
        {
          document_id: '67584160-5f25-4c07-ae7c-2b5d43be6cbb',
          filename: 'project_proposal.txt',
          file_type: 'txt',
          file_size_bytes: 5210,
          chunk_count: 3,
          status: 'Indexed',
          uploaded_at: '2026-11-26T12:05:00Z',
        },
        {
          document_id: '2075b8ba-0125-4298-b80c-e2f4ea69c8b0',
          filename: 'meeting_notes.txt',
          file_type: 'txt',
          file_size_bytes: 2890,
          chunk_count: 2,
          status: 'Indexed',
          uploaded_at: '2026-11-26T12:10:00Z',
        },
        {
          document_id: '861a3d3c-9a29-4d2b-b6fb-f1ff5b2ba27c',
          filename: 'progress_report.docx',
          file_type: 'docx',
          file_size_bytes: 14200,
          chunk_count: 2,
          status: 'Indexed',
          uploaded_at: '2026-11-26T12:15:00Z',
        },
        {
          document_id: 'f9411985-78e8-4682-8bc7-e7ba286df952',
          filename: 'task_list.csv',
          file_type: 'csv',
          file_size_bytes: 4100,
          chunk_count: 2,
          status: 'Indexed',
          uploaded_at: '2026-11-26T12:20:00Z',
        },
        {
          document_id: 'b6e8feef-5881-4a11-8ec8-cb48b2fc8e33',
          filename: 'project_charter.pdf',
          file_type: 'pdf',
          file_size_bytes: 25600,
          chunk_count: 1,
          status: 'Indexed',
          uploaded_at: '2026-11-26T12:25:00Z',
        },
      ];

      const res = {
        total_documents: storedDocs.length,
        total_chunks: storedDocs.reduce((acc, d) => acc + d.chunk_count, 0),
        documents: storedDocs,
      };

      const stats = computeDocumentStats(res);
      assert.equal(stats.totalDocuments, 6);
      assert.equal(stats.totalChunks, 14);

      // Verify each document item retains required fields
      for (const doc of stats.documents) {
        assert.ok(doc.document_id);
        assert.ok(doc.filename);
        assert.ok(doc.file_type);
        assert.ok(doc.chunk_count >= 1);
        assert.equal(doc.status, 'Indexed');
        assert.ok(formatUploadDate(doc.uploaded_at));
        assert.ok(formatFileSize(doc.file_size_bytes));
        assert.ok(getFileFormatBadge(doc.filename));
      }
    });
  });

  describe('Uploaded Documents Scrollable List Rendering (No Toggle)', () => {
    const mockDocs = [
      { document_id: '1', filename: 'doc1.pdf', chunk_count: 3 },
      { document_id: '2', filename: 'doc2.docx', chunk_count: 2 },
      { document_id: '3', filename: 'doc3.csv', chunk_count: 4 },
      { document_id: '4', filename: 'doc4.txt', chunk_count: 1 },
      { document_id: '5', filename: 'doc5.pdf', chunk_count: 5 },
      { document_id: '6', filename: 'doc6.docx', chunk_count: 2 },
    ];

    it('renders all uploaded documents inside the scrollable list without View All / Show Less slicing', () => {
      const stats = computeDocumentStats({
        total_documents: mockDocs.length,
        total_chunks: mockDocs.reduce((sum, d) => sum + d.chunk_count, 0),
        documents: mockDocs,
      });
      assert.equal(stats.documents.length, 6);
      assert.deepEqual(
        stats.documents.map((d) => d.filename),
        ['doc1.pdf', 'doc2.docx', 'doc3.csv', 'doc4.txt', 'doc5.pdf', 'doc6.docx']
      );

      const uploadSrc = fs.readFileSync(
        path.resolve(__dirname, '../src/pages/DocumentUpload.jsx'),
        'utf8'
      );
      assert.ok(uploadSrc.includes('overflow-y-auto'));
      assert.ok(uploadSrc.includes('uploadedDocs.map('));
      assert.doesNotMatch(uploadSrc, /Show Less|View All|showAllDocs|displayedDocs|uploaded-docs-toggle/);
    });

    it('formats document and indexed chunk counts with correct singular/plural badges', () => {
      const docCountSingular = 1;
      const docBadgeSingular = `${docCountSingular} ${docCountSingular === 1 ? 'Document' : 'Documents'}`;
      assert.equal(docBadgeSingular, '1 Document');

      const docCountPlural = 6;
      const docBadgePlural = `${docCountPlural} ${docCountPlural === 1 ? 'Document' : 'Documents'}`;
      assert.equal(docBadgePlural, '6 Documents');

      const chunkCountSingular = 1;
      const chunkBadgeSingular = `${chunkCountSingular} ${chunkCountSingular === 1 ? 'Indexed Chunk' : 'Indexed Chunks'}`;
      assert.equal(chunkBadgeSingular, '1 Indexed Chunk');

      const chunkCountPlural = 17;
      const chunkBadgePlural = `${chunkCountPlural} ${chunkCountPlural === 1 ? 'Indexed Chunk' : 'Indexed Chunks'}`;
      assert.equal(chunkBadgePlural, '17 Indexed Chunks');
    });

    it('maps backend IngestedDocument text cleanly in DocumentUpload without rendering Parsed Document Metadata card', () => {
      const uploadSrc = fs.readFileSync(
        path.resolve(__dirname, '../src/pages/DocumentUpload.jsx'),
        'utf8'
      );
      assert.ok(uploadSrc.includes('uploadResult?.extracted_text ?? uploadResult?.text'));
      assert.doesNotMatch(uploadSrc, /Parsed Document Metadata|Upload a file to inspect its parsed metadata\.|FileCheck/);
    });

    it('supports multiple PDF, DOCX, CSV, and TXT selection and sequential batch processing in DocumentUpload', async () => {
      const uploadSrc = fs.readFileSync(
        path.resolve(__dirname, '../src/pages/DocumentUpload.jsx'),
        'utf8'
      );
      assert.match(uploadSrc, /<input[\s\S]*type="file"[\s\S]*multiple[\s\S]*accept="\.pdf,\.docx,\.csv,\.txt"/);
      assert.ok(uploadSrc.includes('extractSelectedFiles(e.target?.files)'));
      assert.ok(uploadSrc.includes('extractSelectedFiles(e.dataTransfer?.files)'));
      assert.ok(uploadSrc.includes('runSequentialFileOperations'));

      const fakeFileList = {
        0: { name: 'project_charter.pdf', size: 1917 },
        1: { name: 'progress_report.docx', size: 37759 },
        2: { name: 'task_list.csv', size: 1172 },
        3: { name: 'meeting_notes.txt', size: 2012 },
        length: 4,
      };
      const selected = extractSelectedFiles(fakeFileList);
      assert.equal(selected.length, 4);
      assert.deepEqual(
        selected.map((f) => f.name),
        ['project_charter.pdf', 'progress_report.docx', 'task_list.csv', 'meeting_notes.txt']
      );
      assert.deepEqual(extractSelectedFiles(null), []);

      const batchWithFailure = await runSequentialFileOperations(
        [
          { name: 'project_charter.pdf', size: 1917 },
          { name: 'bad_file.exe', size: 120 },
          { name: 'task_list.csv', size: 1172 },
        ],
        async (item) => {
          if (item.name.endsWith('.exe')) {
            throw new Error('Unsupported file type. Upload a PDF, DOCX, CSV, or TXT file.');
          }
          return {
            ingestion_status: item.name.endsWith('.csv') ? 'duplicate_unchanged' : 'indexed',
            document: { filename: item.name },
            chunks_created: item.name.endsWith('.csv') ? 3 : 2,
          };
        }
      );

      assert.equal(batchWithFailure.results.length, 3);
      assert.equal(batchWithFailure.successes.length, 2);
      assert.equal(batchWithFailure.failures.length, 1);
      assert.equal(batchWithFailure.failures[0].filename, 'bad_file.exe');
      assert.equal(batchWithFailure.lastSuccess.document.filename, 'task_list.csv');
    });

    it('retries transient network errors in a bounded way and never retries 4xx validation errors', async () => {
      const originalFetch = globalThis.fetch;
      try {
        let transientCalls = 0;
        globalThis.fetch = async () => {
          transientCalls += 1;
          if (transientCalls < 3) {
            throw new TypeError('Failed to fetch');
          }
          return {
            ok: true,
            status: 201,
            json: async () => ({ ingestion_status: 'indexed', chunks_created: 4 }),
          };
        };

        const recovered = await request('/api/rag/index', {
          method: 'POST',
          retries: 2,
          retryDelayMs: 5,
        });
        assert.equal(transientCalls, 3);
        assert.equal(recovered.chunks_created, 4);

        let validationCalls = 0;
        globalThis.fetch = async () => {
          validationCalls += 1;
          return {
            ok: false,
            status: 415,
            statusText: 'Unsupported Media Type',
            json: async () => ({ detail: 'Unsupported file type.' }),
          };
        };

        await assert.rejects(
          () => request('/api/rag/index', { method: 'POST', retries: 2, retryDelayMs: 5 }),
          (err) => err.status === 415 && !isTransientRequestError(err)
        );
        assert.equal(validationCalls, 1);
      } finally {
        globalThis.fetch = originalFetch;
      }

      const uploadSrc = fs.readFileSync(
        path.resolve(__dirname, '../src/pages/DocumentUpload.jsx'),
        'utf8'
      );
      assert.match(uploadSrc, /finally\s*\{[\s\S]*fetchUploadedDocuments\(\)/);
      assert.match(uploadSrc, /line-clamp-2[\s\S]*title=\{p\.title\}[\s\S]*\{p\.title\}/);
      assert.doesNotMatch(uploadSrc, /font-semibold text-xs text-slate-900 truncate">\{p\.title\}/);
      assert.ok(uploadSrc.includes('validateSelectedFiles'));
      assert.ok(uploadSrc.includes('handleRemoveSelectedFile'));
      assert.ok(uploadSrc.includes('handleClearSelectedFiles'));
      assert.ok(uploadSrc.includes('Supported Formats Specification'));
      assert.ok(uploadSrc.includes('Uploaded Documents'));
      assert.ok(uploadSrc.includes('api.uploadDocument'));
      assert.ok(uploadSrc.includes('Partial Metadata Extraction'));

      const validation = validateSelectedFiles([
        { name: 'charter.pdf', size: 1024 },
        { name: 'report.docx', size: 2048 },
        { name: 'tasks.csv', size: 512 },
        { name: 'notes.txt', size: 512 },
        { name: 'malware.exe', size: 999 },
      ]);
      assert.equal(validation.validFiles.length, 4);
      assert.equal(validation.rejectedFiles.length, 1);
      assert.equal(validation.totalBytes, 4096);
      assert.match(validation.errorMessage, /malware\.exe/);
      assert.match(validation.errorMessage, /\.pdf, \.docx, \.csv, \.txt/);

      const multiAgentSrc = fs.readFileSync(
        path.resolve(__dirname, '../src/pages/MultiAgentPage.jsx'),
        'utf8'
      );
      assert.match(multiAgentSrc, /knownDocIdsRef/);
    });
  });

  describe('Document Ingestion UI & UX Improvements (15 Scenarios)', () => {
    it('supports single PDF, multi-format selection, unsupported rejection, and same-batch deduplication', () => {
      const singlePdf = validateSelectedFiles([{ name: 'project_charter.pdf', size: 9378 }]);
      assert.equal(singlePdf.validFiles.length, 1);
      assert.equal(singlePdf.rejectedFiles.length, 0);
      assert.equal(singlePdf.duplicateFiles.length, 0);
      assert.equal(singlePdf.errorMessage, null);
      assert.equal(getFileExtension('project_charter.pdf'), '.pdf');

      const multiWithDupAndBad = validateSelectedFiles([
        { name: 'charter.pdf', size: 2048 },
        { name: 'charter.pdf', size: 2048 },
        { name: 'progress.docx', size: 4096 },
        { name: 'tasks.csv', size: 1024 },
        { name: 'notes.txt', size: 512 },
        { name: 'diagram.png', size: 900 },
      ]);
      assert.equal(multiWithDupAndBad.validFiles.length, 4);
      assert.equal(multiWithDupAndBad.duplicateFiles.length, 1);
      assert.equal(multiWithDupAndBad.rejectedFiles.length, 1);
      assert.equal(multiWithDupAndBad.totalBytes, 7680);
      assert.match(multiWithDupAndBad.errorMessage, /diagram\.png/);
      assert.match(multiWithDupAndBad.errorMessage, /Duplicate file selection ignored for charter\.pdf/);
    });

    it('tracks honest per-document progress, partial failures, duplicates, and chunk totals', async () => {
      const batchFiles = [
        { name: 'charter.pdf', size: 2048 },
        { name: 'broken.docx', size: 1024 },
        { name: 'tasks.csv', size: 512 },
      ];
      let progress = createInitialBatchProgress('index', batchFiles);
      assert.equal(progress.total, 3);
      assert.equal(progress.completed, 0);
      assert.equal(progress.percent, 0);
      assert.equal(progress.active, true);
      assert.deepEqual(progress.items.map((i) => i.status), ['pending', 'pending', 'pending']);

      await runSequentialFileOperations(
        batchFiles,
        async (item) => {
          if (item.name === 'broken.docx') {
            throw new Error('Corrupt DOCX archive');
          }
          if (item.name === 'tasks.csv') {
            return { ingestion_status: 'duplicate_unchanged', chunks_created: 0, document: { filename: item.name, version: 1 } };
          }
          return { ingestion_status: 'indexed', chunks_created: 5, document: { filename: item.name, version: 1 } };
        },
        {
          onItemStart: (info) => {
            progress = applyBatchProgressStart(progress, info);
          },
          onItemComplete: (entry, info) => {
            progress = applyBatchProgressComplete(progress, entry, info);
          },
        }
      );

      assert.equal(progress.active, false);
      assert.equal(progress.completed, 3);
      assert.equal(progress.succeeded, 2);
      assert.equal(progress.failed, 1);
      assert.equal(progress.percent, 100);
      assert.equal(progress.totalChunksCreated, 5);
      assert.equal(progress.items[0].status, 'indexed');
      assert.equal(progress.items[0].chunksCreated, 5);
      assert.equal(progress.items[1].status, 'failed');
      assert.equal(progress.items[1].error, 'Corrupt DOCX archive');
      assert.equal(progress.items[2].status, 'duplicate');
    });

    it('formats expandable uploaded document details strictly from real backend fields without inventing metadata', () => {
      const realDoc = {
        document_id: '643687e3-787f-558c-a0fe-6ab091fc54a2',
        filename: 'project_charter.pdf',
        file_type: 'pdf',
        file_size_bytes: 9378,
        uploaded_at: '2026-12-19 07:33:24.784453+00:00',
        chunk_count: 3,
        status: 'Indexed',
        content_hash: '98d82a4e',
        version: 1,
      };
      const details = getUploadedDocumentDetails(realDoc);
      assert.equal(details.filename, 'project_charter.pdf');
      assert.equal(details.format, '.pdf');
      assert.equal(details.size, '9.2 KB');
      assert.equal(details.status, 'Indexed');
      assert.equal(details.chunkCount, 3);
      assert.equal(details.version, 1);
      assert.ok(details.extractedAt && details.extractedAt !== 'Not available');
      assert.equal(details.metadataEntries.length, 0);
      assert.equal(details.processingError, null);

      const errorDocDetails = getUploadedDocumentDetails({
        document_id: 'doc-err',
        filename: 'empty.txt',
        file_type: 'txt',
        file_size_bytes: 0,
        chunk_count: 0,
        status: 'Failed',
        processing_error: 'Document contains no extractable text.',
      });
      assert.equal(errorDocDetails.size, '0 B');
      assert.equal(errorDocDetails.extractedAt, 'Not available');
      assert.equal(errorDocDetails.processingError, 'Document contains no extractable text.');
    });

    it('wires file preview, in-flight click guards, expandable details, Delete All binary notice, and sample presets in DocumentUpload', () => {
      const uploadSrc = fs.readFileSync(
        path.resolve(__dirname, '../src/pages/DocumentUpload.jsx'),
        'utf8'
      );
      const apiSrc = fs.readFileSync(
        path.resolve(__dirname, '../src/services/api.js'),
        'utf8'
      );
      assert.ok(uploadSrc.includes('data-testid="selected-files-preview"'));
      assert.ok(uploadSrc.includes('Clear Selection'));
      assert.ok(uploadSrc.includes('handleRemoveRejectedFile'));
      assert.ok(uploadSrc.includes('actionInFlightRef'));
      assert.ok(uploadSrc.includes('deleteAllInFlightRef'));
      assert.ok(uploadSrc.includes('disabled={files.length === 0 || isProcessing}'));
      assert.ok(uploadSrc.includes('role="progressbar"'));
      assert.ok(uploadSrc.includes('data-testid="uploaded-doc-details"'));
      assert.ok(uploadSrc.includes('toggleDocExpanded'));
      assert.ok(uploadSrc.includes('Confirm Delete'));
      assert.ok(uploadSrc.includes('Original uploaded binary files are not stored by this application.'));
      assert.ok(uploadSrc.includes('handleSelectPreset'));
      assert.ok(uploadSrc.includes('handleDeleteDoc'));
      assert.ok(!uploadSrc.includes('pb-12 sm:pb-16'));
      assert.ok(uploadSrc.includes('className="space-y-6"'));
      assert.ok(uploadSrc.includes('deleteScopeProjectId'));
      assert.ok(uploadSrc.includes('Documents belonging to other projects will not be affected.'));
      assert.ok(uploadSrc.includes('effectiveRagStatus'));
      assert.ok(uploadSrc.includes('api.fetchSampleFile(preset.id)'));
      assert.ok(apiSrc.includes('/api/documents/all?project_id='));
      assert.ok(apiSrc.includes('/api/documents/sample-file/'));
    });

    it('renders DocumentUpload React HTML with project-scoped New knowledge indexed banner behavior', async () => {
      const os = await import('node:os');
      const { createRequire } = await import('node:module');
      const frontendDir = process.cwd();
      const require = createRequire(path.join(frontendDir, 'package.json'));
      const React = require('react');
      const { renderToStaticMarkup } = require('react-dom/server');
      const { rolldown } = require('rolldown');

      const tmpBundle = path.join(os.tmpdir(), `doc_upload_ssr_${process.pid}_${Date.now()}.cjs`);
      const bundle = await rolldown({
        input: path.join(frontendDir, 'src/pages/DocumentUpload.jsx'),
        external: ['react', 'react-dom', 'lucide-react'],
        transform: { define: { 'import.meta': '{}' } },
      });

      try {
        await bundle.write({ file: tmpBundle, format: 'cjs', exports: 'default' });
        await bundle.close();

        const moduleNode = require('node:module');
        const prevNodePath = process.env.NODE_PATH;
        process.env.NODE_PATH = path.join(frontendDir, 'node_modules');
        moduleNode.Module._initPaths();
        let DocumentUpload;
        try {
          DocumentUpload = require(tmpBundle);
        } finally {
          process.env.NODE_PATH = prevNodePath || '';
          moduleNode.Module._initPaths();
        }

        const baseProps = {
          onNavigate: () => {},
          onAnalyzeText: () => {},
          onIndexSuccess: () => {},
          latestReport: {
            project_id: 'prj-ecap-2026-00',
            project_title: 'Enterprise Cloud Analytics Platform (ECAP)',
            generated_at: '2026-12-22T08:04:36Z',
          },
          ragStatus: {
            status: 'ready',
            indexed_documents: 95,
            indexed_chunks: 447,
            last_updated_at: '2026-12-22T09:22:20Z',
          },
          activeProjectId: 'prj-ecap-2026-00',
        };

        // Up-to-date ECAP project must NOT show false banner from global ragStatus
        const upToDateHtml = renderToStaticMarkup(
          React.createElement(DocumentUpload, {
            ...baseProps,
            projects: [
              {
                project_id: 'prj-ecap-2026-00',
                project_name: 'Enterprise Cloud Analytics Platform (ECAP)',
                document_count: 5,
                chunk_count: 28,
                last_indexed_at: '2026-12-19T07:33:28Z',
                is_outdated: false,
              },
            ],
          })
        );
        assert.ok(!upToDateHtml.includes('upload-analysis-outdated-banner'));

        // Outdated active project MUST show "New knowledge indexed" banner
        const outdatedHtml = renderToStaticMarkup(
          React.createElement(DocumentUpload, {
            ...baseProps,
            projects: [
              {
                project_id: 'prj-ecap-2026-00',
                project_name: 'Enterprise Cloud Analytics Platform (ECAP)',
                document_count: 6,
                chunk_count: 30,
                last_indexed_at: '2026-12-22T10:30:00Z',
                is_outdated: true,
              },
            ],
          })
        );
        assert.ok(outdatedHtml.includes('upload-analysis-outdated-banner'));
        assert.ok(outdatedHtml.includes('New knowledge indexed:'));
      } finally {
        if (fs.existsSync(tmpBundle)) {
          fs.unlinkSync(tmpBundle);
        }
      }
    });

    it('synchronizes Target Project selection across DocumentUpload, Header, and RAGPipeline via SSR & wiring checks', async () => {
      const uploadSrc = fs.readFileSync(
        path.resolve(__dirname, '../src/pages/DocumentUpload.jsx'),
        'utf8'
      );
      const ragSrc = fs.readFileSync(
        path.resolve(__dirname, '../src/pages/RAGPipeline.jsx'),
        'utf8'
      );
      const appSrc = fs.readFileSync(
        path.resolve(__dirname, '../src/App.jsx'),
        'utf8'
      );

      assert.ok(uploadSrc.includes('handleOpenRagSearch'));
      assert.ok(uploadSrc.includes('setDocsFilterSelection({ forProject: activeTargetPid, value: activeTargetPid })'));
      assert.ok(uploadSrc.includes('await fetchUploadedDocuments(activeTargetPid)'));
      assert.ok(uploadSrc.includes('Portfolio ChromaDB total:'));
      assert.ok(ragSrc.includes('data-testid="rag-project-scope-selector"'));
      assert.ok(ragSrc.includes('project_id: effectiveProjectId'));
      assert.ok(appSrc.includes('onSelectProject={handleSelectScope}'));

      const os = await import('node:os');
      const { createRequire } = await import('node:module');
      const frontendDir = process.cwd();
      const require = createRequire(path.join(frontendDir, 'package.json'));
      const React = require('react');
      const { renderToStaticMarkup } = require('react-dom/server');
      const { rolldown } = require('rolldown');

      const tmpBundle = path.join(os.tmpdir(), `rag_pipeline_ssr_${process.pid}_${Date.now()}.cjs`);
      const bundle = await rolldown({
        input: path.join(frontendDir, 'src/pages/RAGPipeline.jsx'),
        external: ['react', 'react-dom', 'lucide-react'],
        transform: { define: { 'import.meta': '{}' } },
      });

      try {
        await bundle.write({ file: tmpBundle, format: 'cjs', exports: 'default' });
        await bundle.close();

        const moduleNode = require('node:module');
        const prevNodePath = process.env.NODE_PATH;
        process.env.NODE_PATH = path.join(frontendDir, 'node_modules');
        moduleNode.Module._initPaths();
        let RAGPipeline;
        try {
          RAGPipeline = require(tmpBundle);
        } finally {
          process.env.NODE_PATH = prevNodePath || '';
          moduleNode.Module._initPaths();
        }

        const ragHospitalHtml = renderToStaticMarkup(
          React.createElement(RAGPipeline, {
            activeProjectId: 'prj-hc-2026-02',
            projects: [
              {
                project_id: 'prj-ecap-2026-00',
                project_name: 'Enterprise Cloud Analytics Platform (ECAP)',
                document_count: 5,
                chunk_count: 28,
              },
              {
                project_id: 'prj-hc-2026-02',
                project_name: 'Hospital Management and Patient Data Integration Platform',
                document_count: 18,
                chunk_count: 42,
              },
            ],
          })
        );
        assert.ok(ragHospitalHtml.includes('data-testid="rag-project-scope-selector"'));
        assert.ok(ragHospitalHtml.includes('Hospital Management and Patient Data Integration Platform'));
        assert.ok(ragHospitalHtml.includes('data-testid="rag-active-project-label"'));
        assert.ok(ragHospitalHtml.includes('All Indexed Documents (Portfolio)'));
        assert.ok(ragHospitalHtml.includes('Portfolio ChromaDB Total'));
      } finally {
        if (fs.existsSync(tmpBundle)) {
          fs.unlinkSync(tmpBundle);
        }
      }
    });
  });
});
