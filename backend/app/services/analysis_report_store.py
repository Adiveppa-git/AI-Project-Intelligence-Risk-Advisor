"""Persistent storage for the latest successful multi-agent analysis report."""

import json
import os
import tempfile
from pathlib import Path

from app.models.agent_models import ProjectIntelligenceReport


class AnalysisReportStoreError(RuntimeError):
    """The latest analysis report could not be read or persisted."""


class AnalysisReportStore:
    def __init__(self, storage_path: str | Path | None = None) -> None:
        self.storage_path = Path(
            storage_path
            or os.getenv("LATEST_ANALYSIS_REPORT_PATH")
            or Path(__file__).resolve().parents[2] / "data" / "latest_analysis_report.json"
        )

    def load(self) -> ProjectIntelligenceReport | None:
        if not self.storage_path.exists():
            return None

        try:
            payload = json.loads(self.storage_path.read_text(encoding="utf-8"))
            return ProjectIntelligenceReport.model_validate(payload)
        except (OSError, json.JSONDecodeError, ValueError) as exc:
            raise AnalysisReportStoreError(
                f"Could not read the latest analysis report from '{self.storage_path}'."
            ) from exc

    def save(self, report: ProjectIntelligenceReport) -> None:
        try:
            self.storage_path.parent.mkdir(parents=True, exist_ok=True)
            payload = json.dumps(
                report.model_dump(mode="json"),
                ensure_ascii=False,
                indent=2,
            )

            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=self.storage_path.parent,
                prefix=f".{self.storage_path.name}.",
                suffix=".tmp",
                delete=False,
            ) as temp_file:
                temp_path = Path(temp_file.name)
                temp_file.write(payload)
                temp_file.write("\n")
                temp_file.flush()
                os.fsync(temp_file.fileno())

            os.replace(temp_path, self.storage_path)
        except OSError as exc:
            if "temp_path" in locals():
                temp_path.unlink(missing_ok=True)
            raise AnalysisReportStoreError(
                f"Could not persist the latest analysis report to '{self.storage_path}'."
            ) from exc
