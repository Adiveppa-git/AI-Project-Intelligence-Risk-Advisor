import csv
import hashlib
import io
import re
import zipfile
from datetime import datetime, timezone
from pathlib import PurePath
from uuid import uuid4

import pymupdf as fitz
from docx import Document
from docx.opc.exceptions import PackageNotFoundError
from lxml.etree import XMLSyntaxError

from app.models.document import IngestedDocument


class DocumentIngestionError(ValueError):
    """A user-provided document is unsupported, invalid, or has no text."""


SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".csv", ".txt"}
DEFAULT_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024
MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024


class DocumentIngestionService:
    def __init__(self, max_file_size_bytes: int = DEFAULT_MAX_FILE_SIZE_BYTES) -> None:
        if max_file_size_bytes <= 0:
            raise ValueError("max_file_size_bytes must be positive")
        self.max_file_size_bytes = max_file_size_bytes

    def ingest(self, filename: str | None, content: bytes) -> IngestedDocument:
        safe_filename = PurePath(filename or "").name
        extension = PurePath(safe_filename).suffix.lower()
        if not safe_filename or extension not in SUPPORTED_EXTENSIONS:
            raise DocumentIngestionError(
                "Unsupported file type. Upload a PDF, DOCX, CSV, or TXT file."
            )
        if not content:
            raise DocumentIngestionError("The uploaded file is empty.")
        if len(content) > self.max_file_size_bytes:
            raise DocumentIngestionError(
                f"File exceeds the {self.max_file_size_bytes}-byte size limit."
            )

        text = self._extract(extension, content)
        if not text.strip():
            raise DocumentIngestionError(
                "The document contains no extractable text."
            )

        metadata = self._extract_document_metadata(extension.lstrip("."), text)

        return IngestedDocument(
            document_id=str(uuid4()),
            filename=safe_filename,
            file_type=extension.lstrip("."),
            file_size_bytes=len(content),
            text=text,
            uploaded_at=datetime.now(timezone.utc),
            content_hash=hashlib.sha256(text.encode("utf-8")).hexdigest(),
            version=1,
            character_count=len(text),
            detected_title=metadata["detected_title"],
            project_name=metadata["project_name"],
            document_type=metadata["document_type"],
            detected_dates=metadata["detected_dates"],
        )

    @staticmethod
    def _extract_document_metadata(file_type: str, text: str) -> dict[str, object]:
        """Extract genuine document metadata only when explicitly present in source text."""
        project_match = re.search(
            r"(?im)^[#*\s-]*Project(?:\s+(?:Title|Name))?\s*[:=-]\s*([^\n|]+)$",
            text,
        )
        project_name = project_match.group(1).strip() if project_match else None
        if project_name and project_name.lower() in {"unknown", "not specified", "n/a", "none"}:
            project_name = None

        doc_type_match = re.search(
            r"(?im)^[#*\s-]*Document\s*Type\s*[:=-]\s*([^\n|]+)$",
            text,
        )
        document_type = doc_type_match.group(1).strip() if doc_type_match else None
        if not document_type:
            first_block = "\n".join(text.splitlines()[:8]).lower()
            for label, keywords in [
                ("Project Charter", ("project charter",)),
                ("Progress Report", ("progress report",)),
                ("Status Report", ("status report",)),
                ("Meeting Notes", ("meeting notes",)),
                ("Project Proposal", ("project proposal",)),
                ("Task Matrix", ("task id:", "task name:")),
            ]:
                if any(kw in first_block for kw in keywords):
                    document_type = label
                    break

        detected_title: str | None = None
        for raw_line in text.splitlines()[:10]:
            line = raw_line.strip().lstrip("#").strip()
            if not line or line.startswith("Row "):
                continue
            title_kv = re.match(
                r"^(?:Document\s+Title|Title)\s*[:=-]\s*(.+)$",
                line,
                re.IGNORECASE,
            )
            if title_kv:
                cand = title_kv.group(1).strip()
                if cand and cand.lower() not in {"unknown", "not specified"}:
                    detected_title = cand
                    break
            proj_kv = re.match(
                r"^Project(?:\s+(?:Title|Name))?\s*[:=-]\s*([^\n|]+)$",
                line,
                re.IGNORECASE,
            )
            if proj_kv:
                cand = proj_kv.group(1).strip()
                if cand and cand.lower() not in {"unknown", "not specified"}:
                    detected_title = cand
                    break
            if raw_line.lstrip().startswith("#") or (
                len(line) <= 120
                and ":" not in line
                and "|" not in line
                and not line.startswith(("-", "*", "•"))
                and file_type != "csv"
            ):
                detected_title = line
                break

        dates: list[str] = []
        for d in re.findall(r"\b\d{4}-\d{2}-\d{2}\b", text):
            if d not in dates:
                dates.append(d)
                if len(dates) >= 8:
                    break

        return {
            "detected_title": detected_title,
            "project_name": project_name,
            "document_type": document_type,
            "detected_dates": dates,
        }

    def _extract(self, extension: str, content: bytes) -> str:
        if extension == ".pdf":
            return self._extract_pdf(content)
        if extension == ".docx":
            return self._extract_docx(content)
        if extension == ".csv":
            return self._extract_csv(content)
        return self._extract_txt(content)

    @staticmethod
    def _extract_pdf(content: bytes) -> str:
        if not content.startswith(b"%PDF-"):
            raise DocumentIngestionError(
                "The file extension is PDF, but the content is not a PDF document."
            )
        try:
            with fitz.open(stream=content, filetype="pdf") as pdf:
                text = "\n".join(page.get_text() for page in pdf)
        except (fitz.FileDataError, fitz.EmptyFileError, ValueError) as exc:
            raise DocumentIngestionError("The PDF document is invalid or unreadable.") from exc
        return text.strip()

    @staticmethod
    def _extract_docx(content: bytes) -> str:
        try:
            with zipfile.ZipFile(io.BytesIO(content)) as archive:
                if "[Content_Types].xml" not in archive.namelist() or "word/document.xml" not in archive.namelist():
                    raise DocumentIngestionError(
                        "The file extension is DOCX, but the content is not a valid Word document."
                    )
                if sum(info.file_size for info in archive.infolist()) > MAX_DOCX_UNCOMPRESSED_BYTES:
                    raise DocumentIngestionError(
                        "The DOCX document expands beyond the allowed processing limit."
                    )
            document = Document(io.BytesIO(content))
        except DocumentIngestionError:
            raise
        except (
            zipfile.BadZipFile,
            KeyError,
            ValueError,
            OSError,
            RuntimeError,
            PackageNotFoundError,
            XMLSyntaxError,
        ) as exc:
            raise DocumentIngestionError(
                "The DOCX document is invalid or unreadable."
            ) from exc

        parts = [paragraph.text for paragraph in document.paragraphs]
        for table in document.tables:
            for row in table.rows:
                parts.append(" | ".join(cell.text for cell in row.cells))
        return "\n".join(part for part in parts if part.strip()).strip()

    @staticmethod
    def _decode_text(content: bytes) -> str:
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise DocumentIngestionError(
                "The document must contain valid UTF-8 text."
            ) from exc
        if "\x00" in text:
            raise DocumentIngestionError("The document contains invalid binary data.")
        return text

    def _extract_csv(self, content: bytes) -> str:
        raw_text = self._decode_text(content)
        try:
            rows = list(csv.reader(io.StringIO(raw_text, newline=""), strict=True))
        except csv.Error as exc:
            raise DocumentIngestionError("The CSV document is malformed.") from exc
        rows = [row for row in rows if any(cell.strip() for cell in row)]
        if not rows:
            return ""

        header = rows[0]
        if len(rows) == 1:
            return " | ".join(cell.strip() for cell in header)
        lines = []
        for row_number, row in enumerate(rows[1:], start=1):
            fields = [
                f"{header[index].strip() if index < len(header) and header[index].strip() else f'Column {index + 1}'}: {value.strip()}"
                for index, value in enumerate(row)
            ]
            lines.append(f"Row {row_number}: " + "; ".join(fields))
        return "\n".join(lines)

    def _extract_txt(self, content: bytes) -> str:
        return self._decode_text(content).strip()
