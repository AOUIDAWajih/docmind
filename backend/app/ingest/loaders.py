"""Extraction du texte par page depuis PDF, DOCX, TXT et Markdown."""
import io

from docx import Document as DocxDocument
from pypdf import PdfReader

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md"}
MAX_PAGES = 300
MAX_TEXT_CHARS = 2_000_000  # borne le texte extrait (anti documents piegeux)


class UnsupportedFileType(ValueError):
    pass


class DocumentTooLarge(ValueError):
    pass


def _ext(filename: str) -> str:
    return "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""


def extract_pages(filename: str, data: bytes) -> list[tuple[int, str]]:
    """Retourne une liste de (numero_de_page, texte). Les formats sans pages -> page 1."""
    ext = _ext(filename)
    if ext == ".pdf":
        reader = PdfReader(io.BytesIO(data))
        if len(reader.pages) > MAX_PAGES:
            raise DocumentTooLarge(f"Trop de pages (max {MAX_PAGES})")
        pages = [(i + 1, (p.extract_text() or "").strip()) for i, p in enumerate(reader.pages)]
    elif ext == ".docx":
        doc = DocxDocument(io.BytesIO(data))
        text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
        pages = [(1, text)]
    elif ext in {".txt", ".md"}:
        pages = [(1, data.decode("utf-8", errors="replace"))]
    else:
        raise UnsupportedFileType(f"Type non supporte: {ext or filename}")
    pages = [(n, t) for n, t in pages if t.strip()]
    if sum(len(t) for _, t in pages) > MAX_TEXT_CHARS:
        raise DocumentTooLarge("Document trop long")
    return pages
