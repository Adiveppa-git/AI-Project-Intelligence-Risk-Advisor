"""Shared pytest safeguards keeping persistent user report storage isolated from test runs."""

from pathlib import Path

import pytest

import app.api.agent_routes as agent_routes
from app.services.analysis_report_store import AnalysisReportStore


@pytest.fixture(autouse=True)
def _isolate_default_report_store(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Prevent tests calling /api/agents/analyze-project from overwriting backend/data/latest_analysis_report.json."""
    monkeypatch.setattr(
        agent_routes,
        "report_store",
        AnalysisReportStore(tmp_path / "test_latest_analysis_report.json"),
    )
