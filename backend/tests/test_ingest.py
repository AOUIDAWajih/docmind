import pytest

from app.ingest.chunking import chunk_pages
from app.ingest.loaders import UnsupportedFileType, extract_pages


def test_txt_extraction():
    assert extract_pages("a.txt", b"Bonjour le monde") == [(1, "Bonjour le monde")]


def test_empty_text_is_dropped():
    assert extract_pages("a.md", b"   \n ") == []


def test_unsupported_type():
    with pytest.raises(UnsupportedFileType):
        extract_pages("a.exe", b"x")


def test_chunks_keep_page_and_order():
    pages = [(1, "mot " * 600), (2, "autre " * 600)]
    chunks = chunk_pages(pages, chunk_size=500, overlap=50)
    assert len(chunks) > 2
    assert [c.position for c in chunks] == list(range(len(chunks)))
    assert {c.page for c in chunks} == {1, 2}
    assert all(len(c.content) <= 500 for c in chunks)
