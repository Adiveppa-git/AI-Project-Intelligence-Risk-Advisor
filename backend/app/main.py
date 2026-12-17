from contextlib import asynccontextmanager
import logging
from typing import Any

from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.agent_routes import router as agent_router
from app.api.rag_routes import rag_service, router as rag_router
from app.api.routes import router

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app_instance: FastAPI):
    """Pre-initialize shared ChromaDB collection and embedding model once at application startup."""
    app_instance.state.startup_ready = False
    app_instance.state.startup_error = None
    app_instance.state.startup_metrics = {}
    try:
        metrics = rag_service.warm_up()
        app_instance.state.startup_ready = True
        app_instance.state.startup_metrics = metrics
        logger.info(
            "Startup warm-up complete in %.1f ms (vector=%.1f ms, model=%.1f ms, chunks=%s)",
            metrics["total_warmup_ms"],
            metrics["vector_init_ms"],
            metrics["model_init_ms"],
            metrics["indexed_chunks"],
        )
    except Exception as exc:
        app_instance.state.startup_ready = False
        app_instance.state.startup_error = str(exc)
        logger.exception("Required startup initialization failed: %s", exc)
        raise RuntimeError(
            f"Application startup failed during RAG initialization: {exc}"
        ) from exc
    yield


app = FastAPI(
    title="AI Project Intelligence & Risk Advisor",
    version="0.2.0",
    description="AI-Driven Enterprise Project Intelligence & Risk Management Platform with Multi-Agent Orchestration.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix="/api")
app.include_router(rag_router, prefix="/api")
app.include_router(agent_router, prefix="/api")


@app.get("/health", tags=["health"])
async def health() -> Any:
    startup_error = getattr(app.state, "startup_error", None)
    if startup_error:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "status": "error",
                "detail": startup_error,
                "embedding_model_loaded": rag_service.embedding_service.is_loaded,
                "vector_store_initialized": rag_service.vector_store.is_initialized,
            },
        )
    return {
        "status": "ok",
        "embedding_model_loaded": rag_service.embedding_service.is_loaded,
        "vector_store_initialized": rag_service.vector_store.is_initialized,
    }
