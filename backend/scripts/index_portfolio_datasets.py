"""Non-destructive ECAP metadata backfill and idempotent 6-project portfolio loader."""

import argparse
from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.models.agent_models import MultiAgentAnalysisRequest
from app.services.agent_orchestrator import AgentOrchestratorService
from app.services.analysis_report_store import AnalysisReportStore
from app.services.document_ingestion import DocumentIngestionService
from app.services.project_registry import (
    ECAP_BASELINE_FILENAMES,
    ECAP_PROJECT_ID,
    ECAP_PROJECT_NAME,
    PORTFOLIO_PROJECTS,
    normalize_project_id,
)
from app.services.rag_pipeline import RAGPipelineService


def backfill_ecap(rag: RAGPipelineService, store: AnalysisReportStore) -> dict[str, int]:
    """Tag existing ECAP chunks in-place without modifying embeddings, text, or chunk IDs."""
    docs = rag.list_documents()
    updated_docs = 0
    updated_chunks = 0
    ecap_set = {fn.casefold() for fn in ECAP_BASELINE_FILENAMES}

    for doc in docs:
        fn = str(doc.get("filename") or "").strip()
        if fn.casefold() not in ecap_set:
            continue
        cur_pid = normalize_project_id(doc.get("project_id"))
        if cur_pid and cur_pid != ECAP_PROJECT_ID:
            continue
        if cur_pid == ECAP_PROJECT_ID and doc.get("project_name") == ECAP_PROJECT_NAME:
            continue
        count = rag.assign_project_to_document(
            str(doc["document_id"]),
            ECAP_PROJECT_ID,
            ECAP_PROJECT_NAME,
        )
        updated_docs += 1
        updated_chunks += count

    # Preserve ECAP's existing persisted report under per-project reports too without altering metrics
    legacy_ecap = store.load(project_id=None)
    if legacy_ecap is not None:
        legacy_pid = normalize_project_id(legacy_ecap.project_id) or normalize_project_id(legacy_ecap.project_title)
        if legacy_pid in (None, ECAP_PROJECT_ID):
            store.save(legacy_ecap, project_id=ECAP_PROJECT_ID)

    return {
        "updated_documents": updated_docs,
        "updated_chunks": updated_chunks,
        "ecap_documents_total": len(rag.list_documents(project_id=ECAP_PROJECT_ID)),
        "ecap_chunks_total": sum(
            int(d.get("chunk_count") or 0)
            for d in rag.list_documents(project_id=ECAP_PROJECT_ID)
        ),
    }


def index_additional_projects(
    rag: RAGPipelineService,
    store: AnalysisReportStore,
    *,
    analyze: bool = True,
) -> list[dict[str, object]]:
    """Index the 5 additional validated industry datasets (90 documents) idempotently."""
    sample_root = BACKEND_DIR / "sample_data"
    ingestion = DocumentIngestionService()
    orchestrator = AgentOrchestratorService(rag_service=rag, report_store=store)
    results: list[dict[str, object]] = []

    for spec in PORTFOLIO_PROJECTS:
        if spec.project_id == ECAP_PROJECT_ID:
            continue
        folder = sample_root / spec.sample_dir
        if not folder.exists():
            raise FileNotFoundError(f"Expected sample dataset folder not found: {folder}")

        files = sorted(
            p for p in folder.iterdir()
            if p.is_file() and p.suffix.lower() in {".pdf", ".docx", ".csv", ".txt"}
        )
        counts = {"indexed": 0, "updated": 0, "duplicate_unchanged": 0}
        for file_path in files:
            doc = ingestion.ingest(file_path.name, file_path.read_bytes())
            doc = doc.model_copy(
                update={
                    "project_id": spec.project_id,
                    "project_name": spec.project_name,
                }
            )
            _, _, meta = rag.index_document_with_result(doc)
            status_key = str(meta.get("ingestion_status") or "indexed")
            counts[status_key] = counts.get(status_key, 0) + 1

        proj_docs = rag.list_documents(project_id=spec.project_id)
        proj_chunks = sum(int(d.get("chunk_count") or 0) for d in proj_docs)

        health_score = None
        health_label = None
        if analyze:
            report = orchestrator.analyze_project(
                MultiAgentAnalysisRequest(
                    project_id=spec.project_id,
                    document_ids=[str(d["document_id"]) for d in proj_docs],
                    top_k=30,
                )
            )
            store.save(report, project_id=spec.project_id)
            health_score = report.overall_health_score
            health_label = report.project_health

        results.append(
            {
                "project_id": spec.project_id,
                "project_name": spec.project_name,
                "files_processed": len(files),
                "ingestion_counts": counts,
                "indexed_documents": len(proj_docs),
                "indexed_chunks": proj_chunks,
                "health_score": health_score,
                "project_health": health_label,
            }
        )

    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="Backfill ECAP metadata and index 6-project portfolio.")
    parser.add_argument("--backfill-ecap-only", action="store_true", help="Only backfill ECAP metadata in place.")
    parser.add_argument("--no-analyze", action="store_true", help="Skip multi-agent report generation after indexing.")
    args = parser.parse_args()

    rag = RAGPipelineService()
    rag.warm_up()
    store = AnalysisReportStore()

    ecap_summary = backfill_ecap(rag, store)
    print("ECAP_BACKFILL:", ecap_summary)

    if not args.backfill_ecap_only:
        portfolio_summary = index_additional_projects(rag, store, analyze=not args.no_analyze)
        for item in portfolio_summary:
            print("PROJECT:", item)
        print("TOTAL_CHUNKS_IN_STORE:", rag.vector_store.count())
        print("TOTAL_DOCUMENTS_IN_STORE:", len(rag.list_documents()))


if __name__ == "__main__":
    main()
