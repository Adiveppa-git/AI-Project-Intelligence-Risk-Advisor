"""Persistent storage for latest and per-project multi-agent analysis reports."""

import json
import os
import tempfile
from pathlib import Path

from app.models.agent_models import ProjectIntelligenceReport
from app.services.project_registry import ECAP_PROJECT_ID, normalize_project_id


class AnalysisReportStoreError(RuntimeError):
    """The latest analysis report could not be read or persisted."""


class AnalysisReportStore:
    def __init__(
        self,
        storage_path: str | Path | None = None,
        reports_dir: str | Path | None = None,
    ) -> None:
        self.storage_path = Path(
            storage_path
            or os.getenv("LATEST_ANALYSIS_REPORT_PATH")
            or Path(__file__).resolve().parents[2] / "data" / "latest_analysis_report.json"
        )
        self.reports_dir = Path(reports_dir) if reports_dir else self.storage_path.parent / "reports"

    def _project_report_path(self, project_id: str) -> Path:
        norm_pid = normalize_project_id(project_id)
        if not norm_pid:
            raise AnalysisReportStoreError("Invalid project_id for persisted report lookup.")
        return self.reports_dir / f"{norm_pid}.json"

    @staticmethod
    def _write_atomic_json(path: Path, report: ProjectIntelligenceReport) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = json.dumps(
            report.model_dump(mode="json"),
            ensure_ascii=False,
            indent=2,
        )
        temp_path: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=path.parent,
                prefix=f".{path.name}.",
                suffix=".tmp",
                delete=False,
            ) as temp_file:
                temp_path = Path(temp_file.name)
                temp_file.write(payload)
                temp_file.write("\n")
                temp_file.flush()
                os.fsync(temp_file.fileno())
            os.replace(temp_path, path)
        except OSError as exc:
            if temp_path is not None:
                temp_path.unlink(missing_ok=True)
            raise AnalysisReportStoreError(
                f"Could not persist the latest analysis report to '{path}'."
            ) from exc

    @staticmethod
    def _read_report(path: Path) -> ProjectIntelligenceReport:
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
            return ProjectIntelligenceReport.model_validate(payload)
        except (OSError, json.JSONDecodeError, ValueError) as exc:
            raise AnalysisReportStoreError(
                f"Could not read the latest analysis report from '{path}'."
            ) from exc

    def load(self, project_id: str | None = None) -> ProjectIntelligenceReport | None:
        norm_pid = normalize_project_id(project_id)
        if norm_pid:
            project_path = self._project_report_path(norm_pid)
            if project_path.exists():
                report = self._read_report(project_path)
                if not report.project_id:
                    report.project_id = norm_pid
                return report
            # Backward compatibility: ECAP's original persisted report lives at latest_analysis_report.json
            if norm_pid == ECAP_PROJECT_ID and self.storage_path.exists():
                legacy = self._read_report(self.storage_path)
                legacy_pid = normalize_project_id(legacy.project_id) or normalize_project_id(legacy.project_title)
                if legacy_pid in (None, ECAP_PROJECT_ID):
                    legacy.project_id = ECAP_PROJECT_ID
                    return legacy
            return None

        if not self.storage_path.exists():
            return None
        return self._read_report(self.storage_path)

    def save(self, report: ProjectIntelligenceReport, project_id: str | None = None) -> None:
        norm_pid = normalize_project_id(project_id or report.project_id)
        if norm_pid:
            report_to_save = report.model_copy(update={"project_id": norm_pid})
            self._write_atomic_json(self._project_report_path(norm_pid), report_to_save)
            # Preserve latest_analysis_report.json for ECAP and unscoped legacy usage without overwriting ECAP with other projects
            if norm_pid == ECAP_PROJECT_ID:
                self._write_atomic_json(self.storage_path, report_to_save)
            return

        self._write_atomic_json(self.storage_path, report)

    def list_reports(self) -> dict[str, ProjectIntelligenceReport]:
        """Load all persisted per-project reports (including ECAP legacy report if present)."""
        reports: dict[str, ProjectIntelligenceReport] = {}
        if self.reports_dir.exists():
            for path in sorted(self.reports_dir.glob("*.json")):
                try:
                    report = self._read_report(path)
                except AnalysisReportStoreError:
                    continue
                pid = normalize_project_id(report.project_id) or normalize_project_id(path.stem)
                if pid:
                    if not report.project_id:
                        report.project_id = pid
                    reports[pid] = report

        if ECAP_PROJECT_ID not in reports and self.storage_path.exists():
            try:
                legacy = self._read_report(self.storage_path)
                legacy_pid = normalize_project_id(legacy.project_id) or normalize_project_id(legacy.project_title)
                if legacy_pid in (None, ECAP_PROJECT_ID):
                    legacy.project_id = ECAP_PROJECT_ID
                    reports[ECAP_PROJECT_ID] = legacy
            except AnalysisReportStoreError:
                pass
        return reports
