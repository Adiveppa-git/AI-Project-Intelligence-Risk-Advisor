import math
import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models.document import IngestedDocument
from app.services.embeddings import (
    DEFAULT_EMBEDDING_MODEL,
    SentenceTransformerEmbeddingService,
)
from app.services.rag_pipeline import RAGPipelineService
from app.services.vector_store import ChromaVectorStore, VectorStoreError


@pytest.fixture(scope="module")
def embedding_service() -> SentenceTransformerEmbeddingService:
    return SentenceTransformerEmbeddingService(DEFAULT_EMBEDDING_MODEL)


def make_document(filename: str, text: str) -> IngestedDocument:
    from datetime import datetime, timezone

    return IngestedDocument(
        document_id=str(uuid.uuid4()),
        filename=filename,
        file_type="txt",
        file_size_bytes=len(text.encode("utf-8")),
        text=text,
        uploaded_at=datetime.now(timezone.utc),
    )


def test_actual_sentence_transformer_generates_normalized_embeddings(
    embedding_service: SentenceTransformerEmbeddingService,
) -> None:
    vectors = embedding_service.embed_documents(
        ["The release is delayed by integration testing."]
    )
    assert len(vectors) == 1
    assert len(vectors[0]) == 384
    assert all(math.isfinite(value) for value in vectors[0])
    assert math.isclose(math.sqrt(sum(value * value for value in vectors[0])), 1.0, rel_tol=1e-4)
    assert embedding_service.is_loaded
    assert len(embedding_service.embed_query("When is the release?")) == 384


def test_embeddings_reject_empty_inputs(
    embedding_service: SentenceTransformerEmbeddingService,
) -> None:
    assert embedding_service.embed_documents([]) == []
    with pytest.raises(ValueError, match="cannot be empty"):
        embedding_service.embed_query(" \t")
    with pytest.raises(ValueError, match="cannot be empty"):
        embedding_service.embed_documents([""])


def test_indexing_is_idempotent_and_semantic_search_persists(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
) -> None:
    storage_path = tmp_path / "chroma"
    service = RAGPipelineService(
        chunk_size=160,
        chunk_overlap=20,
        storage_path=storage_path,
    )
    service.embedding_service = embedding_service
    document = make_document(
        "delivery.txt",
        "The release is delayed because database migration tests failed. "
        "The platform team must repair the failing integration test before launch.",
    )
    indexed, count = service.index_document(document)
    assert count > 0
    first_count = service.vector_store.count()
    reindexed, count_again = service.index_document(document)
    assert reindexed.document_id == indexed.document_id
    assert count_again == count
    assert service.vector_store.count() == first_count

    results = service.search("Why might the software launch be late?", top_k=1)
    assert results
    assert results[0].document_id == indexed.document_id
    assert "database migration tests failed" in results[0].text
    assert results[0].similarity <= 1.0
    assert results[0].metadata["filename"] == "delivery.txt"

    reopened = ChromaVectorStore(storage_path)
    assert reopened.count() == first_count
    query_vector = embedding_service.embed_query("What testing problem delays release?")
    persisted_results = reopened.search(query_vector, top_k=1)
    assert persisted_results[0].document_id == indexed.document_id


def test_multiple_documents_and_document_deletion(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
) -> None:
    service = RAGPipelineService(
        chunk_size=300,
        chunk_overlap=30,
        storage_path=tmp_path / "multiple-docs",
    )
    service.embedding_service = embedding_service
    first, _ = service.index_document(
        make_document(
            "onboarding.txt",
            "Employee onboarding includes identity verification and profile setup.",
        )
    )
    second, _ = service.index_document(
        make_document(
            "payments.txt",
            "Payment reconciliation compares invoices with completed transactions.",
        )
    )
    assert service.vector_store.count() == 2
    matches = service.search("How are invoices reconciled?", top_k=2)
    assert matches[0].document_id == second.document_id
    assert first.document_id != second.document_id
    assert service.vector_store.delete_document(first.document_id) == 1
    assert service.vector_store.count() == 1


def test_empty_query_and_empty_collection(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
) -> None:
    service = RAGPipelineService(storage_path=tmp_path / "empty")
    service.embedding_service = embedding_service
    assert service.vector_store.count() == 0
    assert service.search("a meaningful query") == []
    with pytest.raises(ValueError, match="query cannot be empty"):
        service.search("  ")


def test_rag_api_indexes_searches_and_reports_status(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    import app.api.rag_routes as rag_routes

    service = RAGPipelineService(storage_path=tmp_path / "api-chroma")
    service.embedding_service = embedding_service
    monkeypatch.setattr(rag_routes, "rag_service", service)
    client = TestClient(app)

    indexed = client.post(
        "/api/rag/index",
        files={
            "file": (
                "release-notes.txt",
                b"The release is delayed because database migration tests failed.",
                "text/plain",
            )
        },
    )
    assert indexed.status_code == 201
    indexed_body = indexed.json()
    assert indexed_body["vectors_stored"] == indexed_body["chunks_created"] == 1

    searched = client.post(
        "/api/rag/search",
        json={"query": "Why is the launch late?", "top_k": 1},
    )
    assert searched.status_code == 200
    assert "database migration tests failed" in searched.json()["results"][0]["text"]
    assert searched.json()["results"][0]["document_id"] == indexed_body["document"]["document_id"]

    status_response = client.get("/api/rag/status")
    assert status_response.status_code == 200
    assert status_response.json()["indexed_chunks"] == 1
    assert status_response.json()["embedding_model_loaded"] is True

    empty_query = client.post(
        "/api/rag/search",
        json={"query": " \t", "top_k": 1},
    )
    assert empty_query.status_code == 422


def test_list_documents_groups_chunks_and_preserves_metadata(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
) -> None:
    storage_path = tmp_path / "list-chroma"
    service = RAGPipelineService(
        chunk_size=100,
        chunk_overlap=20,
        storage_path=storage_path,
    )
    service.embedding_service = embedding_service

    # 1. Empty store check
    empty_docs = service.list_documents()
    assert empty_docs == []
    assert service.vector_store.get_indexed_documents() == []

    # 2. Index first document (long text => multiple chunks)
    doc1 = make_document(
        "architecture_spec.pdf",
        "The Enterprise Cloud Analytics Platform modernizes telemetry collection. "
        "It provides real-time event streaming via Kafka brokers and RBAC gateway security. "
        "Integration testing occurs on staging Kubernetes clusters before production rollout.",
    )
    doc1.file_type = "pdf"
    indexed1, chunks1 = service.index_document(doc1)
    assert chunks1 >= 2, "Expected at least 2 chunks for document 1"

    # 3. Index second document (short text => 1 chunk)
    doc2 = make_document(
        "sprint_notes.txt",
        "Sprint 14 meeting notes: Blocker on SecOps approval for OAuth tokens.",
    )
    doc2.file_type = "txt"
    indexed2, chunks2 = service.index_document(doc2)
    assert chunks2 == 1, "Expected 1 chunk for document 2"

    # Total chunks in vector store is sum of chunks
    total_stored_chunks = service.vector_store.count()
    assert total_stored_chunks == chunks1 + chunks2

    # 4. Verify list_documents groups by document_id
    docs = service.list_documents()
    # Distinct documents count MUST be 2, NOT total chunks
    assert len(docs) == 2, f"Expected 2 documents, got {len(docs)}"

    doc1_entry = next((d for d in docs if d["document_id"] == indexed1.document_id), None)
    assert doc1_entry is not None
    assert doc1_entry["filename"] == "architecture_spec.pdf"
    assert doc1_entry["file_type"] == "pdf"
    assert doc1_entry["chunk_count"] == chunks1
    assert doc1_entry["status"] == "Indexed"
    assert doc1_entry["uploaded_at"] is not None

    doc2_entry = next((d for d in docs if d["document_id"] == indexed2.document_id), None)
    assert doc2_entry is not None
    assert doc2_entry["filename"] == "sprint_notes.txt"
    assert doc2_entry["file_type"] == "txt"
    assert doc2_entry["chunk_count"] == 1
    assert doc2_entry["status"] == "Indexed"


def test_list_documents_api_endpoints(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    import app.api.routes as doc_routes
    import app.api.rag_routes as rag_routes

    service = RAGPipelineService(
        chunk_size=120,
        chunk_overlap=20,
        storage_path=tmp_path / "api-list-chroma",
    )
    service.embedding_service = embedding_service
    monkeypatch.setattr(doc_routes, "rag_service", service)
    monkeypatch.setattr(rag_routes, "rag_service", service)

    client = TestClient(app)

    # 1. Check empty state returns 200 with empty list
    res_empty = client.get("/api/documents")
    assert res_empty.status_code == 200
    assert res_empty.json()["total_documents"] == 0
    assert res_empty.json()["total_chunks"] == 0
    assert res_empty.json()["documents"] == []

    # 2. Index a document via API
    res_index = client.post(
        "/api/rag/index",
        files={
            "file": (
                "project_charter.txt",
                b"Enterprise Cloud Analytics Platform charter specification.",
                "text/plain",
            )
        },
    )
    assert res_index.status_code == 201

    # 3. Query GET /api/documents
    res_docs = client.get("/api/documents")
    assert res_docs.status_code == 200
    data = res_docs.json()
    assert data["total_documents"] == 1
    assert data["total_chunks"] >= 1
    doc_item = data["documents"][0]
    assert doc_item["filename"] == "project_charter.txt"
    assert doc_item["chunk_count"] >= 1
    assert doc_item["status"] == "Indexed"

    # 4. Query GET /api/rag/documents (matches /api/documents)
    res_rag_docs = client.get("/api/rag/documents")
    assert res_rag_docs.status_code == 200
    assert res_rag_docs.json() == data


def test_rag_single_multi_unfiltered_and_unknown_filename_filtering(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
) -> None:
    service = RAGPipelineService(
        chunk_size=400,
        chunk_overlap=30,
        storage_path=tmp_path / "filter-chroma",
    )
    service.embedding_service = embedding_service

    doc1, _ = service.index_document(
        make_document(
            "charter.txt",
            "Milestone 1 delivery target is October 2026 for cloud telemetry platform.",
        )
    )
    doc2, _ = service.index_document(
        make_document(
            "risk_notes.txt",
            "Schedule delay risk: cloud telemetry platform requires firewall approval.",
        )
    )
    doc3, _ = service.index_document(
        make_document(
            "unrelated_budget.txt",
            "Annual office catering and facilities procurement schedule update.",
        )
    )

    # Single-document filtering
    single_res = service.search("cloud telemetry schedule", top_k=5, document_id=doc1.document_id)
    assert len(single_res) >= 1
    assert {r.document_id for r in single_res} == {doc1.document_id}
    assert {r.filename for r in single_res} == {"charter.txt"}

    # Multi-document filtering (must include doc1 & doc2 and exclude doc3)
    multi_res = service.search(
        "cloud telemetry approval schedule",
        top_k=5,
        document_ids=[doc1.document_id, doc2.document_id],
    )
    assert {r.document_id for r in multi_res} == {doc1.document_id, doc2.document_id}
    assert doc3.document_id not in {r.document_id for r in multi_res}
    assert {r.filename for r in multi_res} == {"charter.txt", "risk_notes.txt"}

    # Sentinel filename="Unknown" must NOT filter out real indexed chunks
    unknown_fn_res = service.search("cloud telemetry approval", top_k=5, filename="Unknown")
    assert len(unknown_fn_res) >= 2
    assert {"charter.txt", "risk_notes.txt"}.issubset({r.filename for r in unknown_fn_res})

    # Unfiltered search accesses all indexed documents
    unfiltered_res = service.search("schedule update telemetry facilities", top_k=10)
    assert {r.document_id for r in unfiltered_res} == {
        doc1.document_id,
        doc2.document_id,
        doc3.document_id,
    }

    # Explicit valid filename filter returns only that filename's chunks
    filename_res = service.search("telemetry", top_k=5, filename="charter.txt")
    assert len(filename_res) >= 1
    assert {r.filename for r in filename_res} == {"charter.txt"}

    # Invalid / non-existent document_id returns empty cleanly instead of crashing
    assert service.search("telemetry", top_k=5, document_id="does-not-exist-xyz") == []

    # Subset containing one matching doc + one non-existent doc never leaks doc3
    subset_res = service.search(
        "cloud telemetry approval",
        top_k=5,
        document_ids=[doc1.document_id, "does-not-exist-xyz"],
    )
    assert {r.document_id for r in subset_res} == {doc1.document_id}
    assert doc3.document_id not in {r.document_id for r in subset_res}


def test_multi_document_search_prevents_global_top_k_starvation(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
) -> None:
    service = RAGPipelineService(
        chunk_size=120,
        chunk_overlap=20,
        storage_path=tmp_path / "balanced-multidoc-chroma",
    )
    service.embedding_service = embedding_service

    # Heavy document with 3 strongly matching telemetry chunks + 4 smaller distinct docs
    heavy_text = (
        "Telemetry pipeline schedule milestone 1 status update.\n"
        "Telemetry pipeline schedule milestone 2 status update.\n"
        "Telemetry pipeline schedule milestone 3 status update.\n"
    )
    heavy_doc, _ = service.index_document(make_document("heavy_proposal.txt", heavy_text))
    d2, _ = service.index_document(make_document("charter.pdf", "Project charter governance Lead Alice Chen."))
    d3, _ = service.index_document(make_document("notes.txt", "Sprint meeting notes: SecOps blocker active."))
    d4, _ = service.index_document(make_document("tasks.csv", "Row 1: Task ID: TSK-101; Status: Completed."))

    selected_ids = [heavy_doc.document_id, d2.document_id, d3.document_id, d4.document_id]
    # Even with tight top_k=4 across 4 selected docs, every selected document must be represented
    hits = service.search("Telemetry pipeline schedule milestone", top_k=4, document_ids=selected_ids)
    assert len(hits) == 4
    assert {h.document_id for h in hits} == set(selected_ids)


def test_delete_document_api_endpoints(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    import app.api.routes as doc_routes
    import app.api.rag_routes as rag_routes

    service = RAGPipelineService(
        chunk_size=120,
        chunk_overlap=20,
        storage_path=tmp_path / "api-delete-chroma",
    )
    service.embedding_service = embedding_service
    monkeypatch.setattr(doc_routes, "rag_service", service)
    monkeypatch.setattr(rag_routes, "rag_service", service)

    client = TestClient(app)

    idx_res = client.post(
        "/api/rag/index",
        files={"file": ("delete_me.txt", b"Telemetry delete verification document.", "text/plain")},
    )
    assert idx_res.status_code == 201
    doc_id = idx_res.json()["document"]["document_id"]

    assert client.get("/api/documents").json()["total_documents"] == 1

    del_res = client.delete(f"/api/documents/{doc_id}")
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True
    assert del_res.json()["deleted_chunks"] >= 1
    assert client.get("/api/documents").json()["total_documents"] == 0

    # Deleting again via /api/rag/documents returns 404
    missing_res = client.delete(f"/api/rag/documents/{doc_id}")
    assert missing_res.status_code == 404

    # Whitespace document_id rejected with 422
    bad_res = client.delete("/api/documents/%20%20")
    assert bad_res.status_code == 422


def test_delete_all_documents_api_removes_all_chunks_and_allows_reindexing(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    import app.api.routes as doc_routes
    import app.api.rag_routes as rag_routes

    service = RAGPipelineService(
        chunk_size=120,
        chunk_overlap=20,
        storage_path=tmp_path / "api-delete-all-chroma",
    )
    service.embedding_service = embedding_service
    monkeypatch.setattr(doc_routes, "rag_service", service)
    monkeypatch.setattr(rag_routes, "rag_service", service)
    client = TestClient(app)

    first = client.post(
        "/api/rag/index",
        files={"file": ("first.txt", b"First project document for bulk deletion.", "text/plain")},
    )
    second = client.post(
        "/api/rag/index",
        files={"file": ("second.txt", b"Second project document for bulk deletion.", "text/plain")},
    )
    assert first.status_code == 201
    assert second.status_code == 201
    assert service.vector_store.count() >= 2

    delete_res = client.delete("/api/documents/all")
    assert delete_res.status_code == 200
    delete_data = delete_res.json()
    assert delete_data["deleted"] is True
    assert delete_data["partial_failure"] is False
    assert delete_data["deleted_documents"] == 2
    assert delete_data["deleted_chunks"] >= 2
    assert delete_data["failed_documents"] == []
    assert delete_data["remaining_chunks"] == 0
    assert service.vector_store.count() == 0
    assert client.get("/api/documents").json()["total_documents"] == 0

    empty_res = client.delete("/api/documents/all")
    assert empty_res.status_code == 200
    assert empty_res.json()["deleted"] is True
    assert empty_res.json()["deleted_documents"] == 0
    assert empty_res.json()["deleted_chunks"] == 0
    assert empty_res.json()["remaining_chunks"] == 0

    reindexed = client.post(
        "/api/rag/index",
        files={"file": ("after-delete.txt", b"A new document indexes successfully after bulk deletion.", "text/plain")},
    )
    assert reindexed.status_code == 201
    reindexed_id = reindexed.json()["document"]["document_id"]
    assert service.vector_store.count() >= 1

    individual_delete = client.delete(f"/api/documents/{reindexed_id}")
    assert individual_delete.status_code == 200
    assert individual_delete.json()["deleted_chunks"] >= 1
    assert service.vector_store.count() == 0


def test_delete_all_documents_reports_partial_failures(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
) -> None:
    service = RAGPipelineService(
        chunk_size=120,
        chunk_overlap=20,
        storage_path=tmp_path / "partial-delete-chroma",
    )
    service.embedding_service = embedding_service
    first, _ = service.index_document(
        make_document("first.txt", "First document remains available for deletion.")
    )
    second, _ = service.index_document(
        make_document("second.txt", "Second document is configured to fail deletion.")
    )
    original_delete = service.vector_store.delete_document

    def delete_with_one_failure(document_id: str) -> int:
        if document_id == second.document_id:
            raise VectorStoreError("forced delete failure")
        return original_delete(document_id)

    service.vector_store.delete_document = delete_with_one_failure
    result = service.delete_all_documents()

    assert result["deleted_documents"] == 1
    assert result["deleted_chunks"] >= 1
    assert result["failed_documents"] == [second.document_id]
    assert result["remaining_chunks"] >= 1
    assert service.vector_store.count() >= 1
    assert service.vector_store.count() == len(service.get_chunks(document_id=second.document_id))
    assert not service.get_chunks(document_id=first.document_id)


def test_concurrent_five_format_indexing_and_health_checks_succeed_cleanly(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
    monkeypatch,
) -> None:
    """All 5 sample ECAP documents index reliably under concurrent/batch requests while /health remains responsive."""
    from concurrent.futures import ThreadPoolExecutor
    from pathlib import Path
    import app.api.routes as doc_routes
    import app.api.rag_routes as rag_routes

    service = RAGPipelineService(
        chunk_size=1000,
        chunk_overlap=150,
        storage_path=tmp_path / "concurrent-ecap-chroma",
    )
    service.embedding_service = embedding_service
    monkeypatch.setattr(doc_routes, "rag_service", service)
    monkeypatch.setattr(rag_routes, "rag_service", service)

    sample_dir = Path(__file__).resolve().parents[1] / "sample_data"
    specs = [
        ("meeting_notes.txt", "text/plain"),
        ("project_charter.pdf", "application/pdf"),
        ("project_proposal.txt", "text/plain"),
        ("progress_report.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        ("task_list.csv", "text/csv"),
    ]
    payloads = [(fn, mime, (sample_dir / fn).read_bytes()) for fn, mime in specs]

    def upload_one(item):
        fn, mime, content = item
        with TestClient(app) as local_client:
            return local_client.post("/api/rag/index", files={"file": (fn, content, mime)})

    with ThreadPoolExecutor(max_workers=5) as pool:
        responses = list(pool.map(upload_one, payloads))

    assert all(r.status_code == 201 for r in responses), [r.text for r in responses]
    docs_res = TestClient(app).get("/api/documents").json()
    assert docs_res["total_documents"] == 5
    assert docs_res["total_chunks"] == service.vector_store.count()
    assert {d["filename"] for d in docs_res["documents"]} == {s[0] for s in specs}

    # Re-uploading an identical file must not create duplicate chunks
    dup_res = TestClient(app).post(
        "/api/rag/index",
        files={"file": ("meeting_notes.txt", (sample_dir / "meeting_notes.txt").read_bytes(), "text/plain")},
    )
    assert dup_res.status_code == 201
    assert dup_res.json()["ingestion_status"] == "duplicate_unchanged"
    assert TestClient(app).get("/api/documents").json()["total_chunks"] == docs_res["total_chunks"]


def test_retrieve_for_analysis_covers_full_scoped_corpus_without_duplicates(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
) -> None:
    """Multi-agent analysis retrieval covers all scoped chunks cleanly without duplicates or noise leaks."""
    service = RAGPipelineService(
        chunk_size=120,
        chunk_overlap=20,
        storage_path=tmp_path / "analysis-retrieval-chroma",
    )
    service.embedding_service = embedding_service

    # Register spanning 4 chunks + charter + unrelated noise document
    long_register = "\n".join(
        f"Row {i}: Record ID: MS-0{i}; Record Type: Milestone; Title: Stage Gate {i}; Planned Date: 2026-10-{10+i:02d}; Status: Pending"
        for i in range(1, 7)
    )
    reg_doc, reg_chunks = service.index_document(make_document("13_deliverable_and_milestone_register.csv", long_register))
    charter_doc, ch_chunks = service.index_document(make_document("01_project_charter.pdf", "Project Title: Banking Platform\nObjectives:\n- Modernize core ledger."))
    noise_doc, _ = service.index_document(make_document("cafeteria_menu.txt", "Monday lunch menu: vegetable biryani and curd rice."))

    assert reg_chunks >= 3
    scoped = service.retrieve_for_analysis(
        "project scope milestones risks blockers",
        top_k=2,
        document_ids=[reg_doc.document_id, charter_doc.document_id],
        max_chunks=150,
    )
    chunk_ids = [c.chunk_id for c in scoped]
    assert len(chunk_ids) == len(set(chunk_ids))  # zero duplicate chunk IDs
    assert len(scoped) == reg_chunks + ch_chunks
    assert noise_doc.document_id not in {c.document_id for c in scoped}

    # Unscoped analysis excludes unrelated noise document via relevance threshold
    unscoped = service.retrieve_for_analysis("Banking Platform milestones objectives", top_k=5, max_chunks=150)
    assert noise_doc.document_id not in {c.document_id for c in unscoped}


def test_identical_filename_project_aware_isolation_and_versioning(
    embedding_service: SentenceTransformerEmbeddingService,
    tmp_path,
) -> None:
    """Verify all 5 identical-filename cases: update, coexist, deduplicate, missing identity, and ECAP compat."""
    service = RAGPipelineService(
        chunk_size=1000,
        chunk_overlap=150,
        storage_path=tmp_path / "identical-fn-chroma",
    )
    service.embedding_service = embedding_service

    # 1. Index Project A charter
    bank_v1 = make_document(
        "01_project_charter.pdf",
        "- Project ID: PRJ-BF-2026-01\n- Project Title: Enterprise Digital Banking Modernization Platform\nCore DB2 ledger scope v1.",
    )
    d_bank_1, _, meta_1 = service.index_document_with_result(bank_v1)
    assert meta_1["ingestion_status"] == "indexed"

    # Case 3: Same project + identical content -> deduplicate (duplicate_unchanged)
    _, _, meta_dup = service.index_document_with_result(
        make_document("01_project_charter.pdf", bank_v1.text)
    )
    assert meta_dup["duplicate_detected"] is True
    assert meta_dup["ingestion_status"] == "duplicate_unchanged"
    assert len(service.list_documents()) == 1

    # Case 2: Different project + identical filename -> coexists cleanly without overwriting Project A
    ecom_doc = make_document(
        "01_project_charter.pdf",
        "- Project ID: PRJ-EC-2026-03\n- Project Title: Omnichannel Retail Intelligence and Order Management Platform\nRetail BOPIS checkout scope.",
    )
    d_ecom, _, meta_ecom = service.index_document_with_result(ecom_doc)
    assert meta_ecom["ingestion_status"] == "indexed"
    assert meta_ecom["replaced_previous_version"] is False
    assert d_ecom.document_id != d_bank_1.document_id
    assert len(service.list_documents()) == 2

    # Case 1: Same project + same filename + changed content -> updates ONLY Project A cleanly
    bank_v2 = make_document(
        "01_project_charter.pdf",
        "- Project ID: PRJ-BF-2026-01\n- Project Title: Enterprise Digital Banking Modernization Platform\nUpdated core DB2 ledger scope v2.",
    )
    d_bank_2, _, meta_bank_v2 = service.index_document_with_result(bank_v2)
    assert meta_bank_v2["ingestion_status"] == "updated"
    assert meta_bank_v2["replaced_previous_version"] is True
    assert meta_bank_v2["previous_version"] == 1
    assert d_bank_2.document_id == d_bank_1.document_id
    docs_now = {d["document_id"]: d for d in service.list_documents()}
    assert len(docs_now) == 2
    assert docs_now[d_bank_1.document_id]["version"] == 2
    assert docs_now[d_ecom.document_id]["version"] == 1

    # Case 4: Missing project identity preserves filename-based fallback without guessing
    anon_v1 = make_document("notes.txt", "Generic meeting summary line one.")
    anon_v2 = make_document("notes.txt", "Generic meeting summary updated line two.")
    a1, _, _ = service.index_document_with_result(anon_v1)
    a2, _, meta_a2 = service.index_document_with_result(anon_v2)
    assert a1.document_id == a2.document_id
    assert meta_a2["ingestion_status"] == "updated"
    assert meta_a2["replaced_previous_version"] is True

    # Case 5: ECAP incremental upload compatibility on existing sample document
    from pathlib import Path
    from app.services.document_ingestion import DocumentIngestionService
    ecap_sample = (Path(__file__).resolve().parents[1] / "sample_data" / "project_charter.pdf").read_bytes()
    ecap_v1 = DocumentIngestionService().ingest("project_charter.pdf", ecap_sample)
    e1, _, _ = service.index_document_with_result(ecap_v1)
    ecap_v2 = ecap_v1.model_copy(update={"text": ecap_v1.text + "\nUpdated Milestone 3 status check.", "content_hash": None})
    e2, _, meta_e2 = service.index_document_with_result(ecap_v2)
    assert e1.document_id == e2.document_id
    assert meta_e2["ingestion_status"] == "updated"


