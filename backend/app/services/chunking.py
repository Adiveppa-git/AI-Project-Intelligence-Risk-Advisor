import re
from uuid import NAMESPACE_URL, uuid5

from app.models.rag import DocumentChunk


class DocumentChunkingService:
    def __init__(self, chunk_size: int = 1000, chunk_overlap: int = 150) -> None:
        if chunk_size <= 0:
            raise ValueError("chunk_size must be greater than zero")
        if chunk_overlap < 0:
            raise ValueError("chunk_overlap cannot be negative")
        if chunk_overlap >= chunk_size:
            raise ValueError("chunk_overlap must be smaller than chunk_size")
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap

    def chunk_document(self, document: dict) -> list[DocumentChunk]:
        text = str(document.get("text", ""))
        document_id = str(document.get("document_id", ""))
        if not text.strip() or not document_id:
            return []

        base_metadata = {
            key: value
            for key, value in document.items()
            if key not in {"text", "document_id"}
        }
        chunks: list[DocumentChunk] = []
        start = 0
        while start < len(text):
            end = min(start + self.chunk_size, len(text))
            if end < len(text):
                end = self._find_boundary(text, start, end)

            chunk_text = text[start:end].strip()
            if chunk_text:
                index = len(chunks)
                chunk_id = str(uuid5(NAMESPACE_URL, f"{document_id}:{index}"))
                chunks.append(
                    DocumentChunk(
                        chunk_id=chunk_id,
                        document_id=document_id,
                        chunk_index=index,
                        text=chunk_text,
                        metadata={
                            **base_metadata,
                            "start_char": start,
                            "end_char": end,
                        },
                    )
                )

            if end >= len(text):
                break

            next_start = max(start + 1, end - self.chunk_overlap)
            if self.chunk_overlap:
                # Prefer starting overlap on a complete line boundary when multi-line text exists
                nl_pos = text.find("\n", next_start, end)
                if nl_pos != -1 and nl_pos + 1 < end:
                    next_start = nl_pos + 1
                    while next_start < end and text[next_start] in ("\r", "\n"):
                        next_start += 1
                else:
                    prev_nl = text.rfind("\n", start + 1, next_start)
                    if prev_nl != -1 and prev_nl + 1 < end:
                        next_start = prev_nl + 1
                    else:
                        next_start = self._next_word_boundary(text, next_start, end)
            if next_start <= start or next_start >= end:
                next_start = end
            start = next_start
        return chunks

    def _find_boundary(self, text: str, start: int, target_end: int) -> int:
        minimum_end = start + max(1, int(self.chunk_size * 0.6))
        window = text[minimum_end:target_end]
        # Prefer paragraph, then line, then sentence, then space to avoid splitting structured lines mid-item
        for sep in ("\n\n", "\n", ". ", "? ", "! ", " "):
            if sep == ". ":
                search_end = len(window)
                while True:
                    boundary = window.rfind(sep, 0, search_end)
                    if boundary < 0:
                        break
                    abs_period_end = minimum_end + boundary + 1
                    ctx = text[max(0, abs_period_end - 6) : abs_period_end]
                    if re.search(r"(?:^|\b)(?:Dr|Mr|Mrs|Ms|Prof)\.$", ctx):
                        search_end = boundary
                        continue
                    return minimum_end + boundary + len(sep)
            else:
                boundary = window.rfind(sep)
                if boundary >= 0:
                    return minimum_end + boundary + len(sep)
        return target_end

    @staticmethod
    def _next_word_boundary(text: str, start: int, end: int) -> int:
        while start < end and not text[start - 1 : start].isspace() and not text[start].isspace():
            start += 1
        while start < end and text[start].isspace():
            start += 1
        return start
