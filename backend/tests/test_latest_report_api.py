"""Tests for persistence of the latest successful multi-agent report."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.api import agent_routes
from app.main import app
from app.services.analysis_report_store import AnalysisReportStore

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated_report_store(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> AnalysisReportStore:
    store = AnalysisReportStore(tmp_path / "latest_analysis_report.json")
    monkeypatch.setattr(agent_routes, "report_store", store)
    return store


def _analysis_payload(project_title: str) -> dict[str, str]:
    return {
        "text": f"""
        Project Title: {project_title}
        Objectives:
        - Deliver a reliable reporting platform.
        Milestones:
        - Milestone 1: Release beta - Target Date: 2026-10-15 (Owner: Alice Chen)
        Current Blockers:
        - Database migration scripts are failing on staging.
        Action Items:
        - Alice Chen to fix database migration by 2026-10-01 (Priority: Critical)
        """
    }


def test_latest_report_returns_null_when_none_has_been_generated() -> None:
    response = client.get("/api/agents/latest-report")

    assert response.status_code == 200
    assert response.json() is None


def test_successful_analysis_is_restored_and_replaced_by_newer_analysis(
    isolated_report_store: AnalysisReportStore,
) -> None:
    first = client.post("/api/agents/analyze-project", json=_analysis_payload("First Platform"))
    assert first.status_code == 200
    first_report = first.json()

    restored = client.get("/api/agents/latest-report")
    assert restored.status_code == 200
    assert restored.json()["report_id"] == first_report["report_id"]
    assert restored.json()["project_title"] == "First Platform"

    reloaded_store = AnalysisReportStore(isolated_report_store.storage_path)
    reloaded = reloaded_store.load()
    assert reloaded is not None
    assert reloaded.report_id == first_report["report_id"]

    newer = client.post("/api/agents/analyze-project", json=_analysis_payload("Newer Platform"))
    assert newer.status_code == 200
    newer_report = newer.json()

    restored = client.get("/api/agents/latest-report")
    assert restored.status_code == 200
    assert restored.json()["report_id"] == newer_report["report_id"]
    assert restored.json()["project_title"] == "Newer Platform"
    assert restored.json()["report_id"] != first_report["report_id"]


def test_failed_analysis_does_not_replace_latest_report(
    isolated_report_store: AnalysisReportStore,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    initial = client.post("/api/agents/analyze-project", json=_analysis_payload("Stable Platform"))
    assert initial.status_code == 200
    initial_report = initial.json()

    def fail_analysis(_request: object) -> None:
        raise RuntimeError("forced analysis failure")

    monkeypatch.setattr(agent_routes.orchestrator, "analyze_project", fail_analysis)
    failed = client.post("/api/agents/analyze-project", json=_analysis_payload("Failed Platform"))

    assert failed.status_code == 500
    restored = client.get("/api/agents/latest-report")
    assert restored.status_code == 200
    assert restored.json()["report_id"] == initial_report["report_id"]
    assert restored.json()["project_title"] == "Stable Platform"
