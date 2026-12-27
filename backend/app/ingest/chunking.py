from dataclasses import dataclass

from langchain_text_splitters import RecursiveCharacterTextSplitter


@dataclass
class Chunk:
    page: int
    position: int
    content: str


def chunk_pages(
    pages: list[tuple[int, str]], chunk_size: int = 900, overlap: int = 150
) -> list[Chunk]:
    """Decoupe chaque page en chunks en gardant le numero de page (pour les citations)."""
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=chunk_size,
        chunk_overlap=overlap,
        separators=["\n\n", "\n", ". ", " ", ""],
    )
    chunks: list[Chunk] = []
    for page, text in pages:
        for piece in splitter.split_text(text):
            piece = piece.strip()
            if piece:
                chunks.append(Chunk(page=page, position=len(chunks), content=piece))
    return chunks
