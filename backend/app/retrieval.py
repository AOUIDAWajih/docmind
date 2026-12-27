"""Recherche hybride : vecteurs (pgvector) + full-text (Postgres), fusion par RRF."""
import re
from dataclasses import dataclass
from uuid import UUID

from .embeddings import embed


@dataclass
class Passage:
    chunk_id: UUID
    document_id: UUID
    filename: str
    page: int | None
    content: str
    similarity: float  # similarite cosinus avec la question (0 si trouve par mots-cles seulement)
    score: float = 0.0  # score RRF


def rrf(rank_lists: list[list], k: int = 60) -> dict:
    """Reciprocal Rank Fusion : combine plusieurs classements sans normaliser les scores."""
    scores: dict = {}
    for ranking in rank_lists:
        for rank, key in enumerate(ranking):
            scores[key] = scores.get(key, 0.0) + 1.0 / (k + rank + 1)
    return scores


def to_or_query(question: str) -> str:
    """Transforme la question en requete tsquery 'mot | mot' (tolerante, sans injection)."""
    words = {w.lower() for w in re.findall(r"[^\W_]{3,}", question)}
    return " | ".join(sorted(words))


_COLS = "c.id, c.document_id, d.filename, c.page, c.content"


def hybrid_search(conn, workspace_id: UUID, question: str, top_k: int = 6, pool: int = 20) -> list[Passage]:
    qvec = embed([question])[0]

    vec_rows = conn.execute(
        f"SELECT {_COLS}, 1 - (c.embedding <=> %s::vector) AS sim "
        "FROM chunks c JOIN documents d ON d.id = c.document_id "
        "WHERE c.workspace_id = %s ORDER BY c.embedding <=> %s::vector LIMIT %s",
        (qvec, workspace_id, qvec, pool),
    ).fetchall()

    fts_rows = []
    tsq = to_or_query(question)
    if tsq:
        fts_rows = conn.execute(
            f"SELECT {_COLS} FROM chunks c JOIN documents d ON d.id = c.document_id "
            "WHERE c.workspace_id = %s AND c.tsv @@ to_tsquery('simple', %s) "
            "ORDER BY ts_rank(c.tsv, to_tsquery('simple', %s)) DESC LIMIT %s",
            (workspace_id, tsq, tsq, pool),
        ).fetchall()

    passages: dict[UUID, Passage] = {}
    for r in vec_rows:
        passages[r[0]] = Passage(r[0], r[1], r[2], r[3], r[4], float(r[5]))
    for r in fts_rows:
        passages.setdefault(r[0], Passage(r[0], r[1], r[2], r[3], r[4], 0.0))

    scores = rrf([[r[0] for r in vec_rows], [r[0] for r in fts_rows]])
    for cid, s in scores.items():
        passages[cid].score = s
    return sorted(passages.values(), key=lambda p: p.score, reverse=True)[:top_k]
