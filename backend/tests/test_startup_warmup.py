"""Regression tests for FastAPI lifespan warm-up and shared RAG singleton reuse."""

import types
import sys
import pytest
from fastapi.testclient import TestClient

import app.api.agent_routes as agent_routes
import app.api.rag_routes as rag_routes
import app.api.routes as doc_routes
from app.main import app
from app.services.embeddings import EmbeddingError, SentenceTransformerEmbeddingService
from app.services.rag_pipeline import RAGPipelineService


def test_shared_rag_singleton_across_routes() -> None:
    """Routes and orchestrator reuse one shared RAGPipelineService instance without duplicate models."""
    assert rag_routes.rag_service is doc_routes.rag_service
    assert agent_routes.orchestrator.rag_service is rag_routes.rag_service


def test_embedding_service_prefers_local_cache_and_falls_back_when_uncached(monkeypatch) -> None:
    """_load_model tries local_files_only=True first and falls back cleanly for fresh installs."""
    calls: list[dict] = []

    class FakeModel:
        def encode(self, texts, **_kwargs):
            return [[1.0, 0.0, 0.0] for _ in texts]

    def fake_sentence_transformer(model_name, **kwargs):
        calls.append({"model_name": model_name, **kwargs})
        if kwargs.get("local_files_only"):
            raise OSError("not cached yet")
        return FakeModel()

    fake_mod = types.ModuleType("sentence_transformers")
    fake_mod.SentenceTransformer = fake_sentence_transformer
    monkeypatch.setitem(sys.modules, "sentence_transformers", fake_mod)

    svc = SentenceTransformerEmbeddingService("sentence-transformers/all-MiniLM-L6-v2")
    assert svc.is_loaded is False
    svc.warm_up()
    assert svc.is_loaded is True
    assert len(calls) == 2
    assert calls[0] == {
        "model_name": "sentence-transformers/all-MiniLM-L6-v2",
        "device": "cpu",
        "local_files_only": True,
    }
    assert calls[1] == {
        "model_name": "sentence-transformers/all-MiniLM-L6-v2",
        "device": "cpu",
    }

    # Repeated warm-up reuses the already loaded model
    svc.warm_up()
    assert len(calls) == 2


def test_lifespan_warms_up_shared_rag_and_avoids_q1_model_init(tmp_path, monkeypatch) -> None:
    """Entering FastAPI lifespan pre-initializes ChromaDB and loads the shared model once."""
    load_count = 0

    class FakeModel:
        def encode(self, texts, **_kwargs):
            return [[0.5, 0.5, 0.5] for _ in texts]

    def fake_load_model(self):
        nonlocal load_count
        if self._model is None:
            load_count += 1
            self._model = FakeModel()
        return self._model

    rag = RAGPipelineService(storage_path=tmp_path / "lifespan-chroma")
    monkeypatch.setattr(SentenceTransformerEmbeddingService, "_load_model", fake_load_model)
    monkeypatch.setattr(doc_routes, "rag_service", rag)
    monkeypatch.setattr(rag_routes, "rag_service", rag)
    monkeypatch.setattr("app.main.rag_service", rag)
    monkeypatch.setattr(agent_routes.orchestrator, "rag_service", rag)

    assert rag.embedding_service.is_loaded is False
    assert rag.vector_store.is_initialized is False

    with TestClient(app) as client:
        assert load_count == 1
        assert rag.embedding_service.is_loaded is True
        assert rag.vector_store.is_initialized is True

        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"
        assert health.json()["embedding_model_loaded"] is True
        assert health.json()["vector_store_initialized"] is True

        chat_res = client.post("/api/agents/chat", json={"question": "What is the project status?"})
        assert chat_res.status_code == 200
        assert load_count == 1


def test_lifespan_reports_startup_error_instead_of_silent_ready(tmp_path, monkeypatch) -> None:
    """If required initialization fails during startup, lifespan raises and health does not report ok."""
    rag = RAGPipelineService(storage_path=tmp_path / "broken-chroma")

    def broken_warm_up(self):
        raise EmbeddingError("Model weights unavailable")

    monkeypatch.setattr(rag, "warm_up", types.MethodType(broken_warm_up, rag))
    monkeypatch.setattr("app.main.rag_service", rag)

    with pytest.raises(RuntimeError, match="RAG initialization"):
        with TestClient(app):
            pass

    app.state.startup_error = "Model weights unavailable"
    client = TestClient(app)
    try:
        health = client.get("/health")
        assert health.status_code == 503
        assert health.json()["status"] == "error"
    finally:
        app.state.startup_error = None
        app.state.startup_ready = False
