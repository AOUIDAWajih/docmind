"""Evaluation du RAG : python -m eval.run [--llm]

Mesure sur un corpus de test : Recall@k et MRR de la recherche, qualite du refus selon le
seuil de similarite, et (avec --llm) exactitude des reponses et des citations.
"""
import json
import sys
import time
from pathlib import Path
from uuid import UUID

from app.db import connection
from app.ingest.chunking import chunk_pages
from app.ingest.loaders import extract_pages
from app.embeddings import embed
from app.rag import NO_EVIDENCE_MESSAGE, extract_citations, stream_answer
from app.retrieval import hybrid_search

HERE = Path(__file__).parent
EVAL_USER = UUID("00000000-0000-0000-0000-0000000000ee")
KS = (1, 3, 6)


def build_workspace(conn) -> UUID:
    ws = conn.execute(
        "INSERT INTO workspaces (owner_id, name) VALUES (%s, 'eval') RETURNING id", (EVAL_USER,)
    ).fetchone()[0]
    for path in sorted((HERE / "corpus").glob("*.md")):
        chunks = chunk_pages(extract_pages(path.name, path.read_bytes()))
        doc = conn.execute(
            "INSERT INTO documents (workspace_id, filename, status) VALUES (%s, %s, 'ready') RETURNING id",
            (ws, path.name),
        ).fetchone()[0]
        vecs = embed([c.content for c in chunks])
        for c, v in zip(chunks, vecs):
            conn.execute(
                "INSERT INTO chunks (document_id, workspace_id, page, position, content, embedding) "
                "VALUES (%s, %s, %s, %s, %s, %s)",
                (doc, ws, c.page, c.position, c.content, v),
            )
    return ws


def main(use_llm: bool) -> None:
    data = json.loads((HERE / "dataset.json").read_text(encoding="utf-8"))
    with connection() as conn:
        ws = build_workspace(conn)
        try:
            run(conn, ws, data, use_llm)
        finally:
            conn.execute("DELETE FROM workspaces WHERE id = %s", (ws,))


def run(conn, ws, data, use_llm: bool) -> None:
    hits = {k: 0 for k in KS}
    rr_sum = 0.0
    top_sims_ans, top_sims_unans = [], []
    results = []
    for item in data["answerable"]:
        passages = hybrid_search(conn, ws, item["q"], top_k=max(KS))
        rank = next((i for i, p in enumerate(passages, 1) if item["must"] in p.content.lower()), None)
        for k in KS:
            hits[k] += rank is not None and rank <= k
        rr_sum += 1 / rank if rank else 0.0
        top_sims_ans.append(max((p.similarity for p in passages), default=0.0))
        results.append((item, passages, rank))
    for q in data["unanswerable"]:
        passages = hybrid_search(conn, ws, q, top_k=max(KS))
        top_sims_unans.append(max((p.similarity for p in passages), default=0.0))

    n = len(data["answerable"])
    print(f"\n== Recherche ({n} questions, {len(data['unanswerable'])} pieges) ==")
    for k in KS:
        print(f"Recall@{k}: {hits[k] / n:.0%}")
    print(f"MRR: {rr_sum / n:.3f}")
    missed = [it["q"] for it, _, r in results if r is None]
    if missed:
        print("Non retrouvees:", *missed, sep="\n  - ")

    print("\n== Seuil de refus (similarite cosinus max) ==")
    print("seuil | repond aux questions valides | refuse les pieges | exactitude equilibree")
    best = (0.0, 0.0)
    for t in [x / 100 for x in range(10, 61, 5)]:
        answered = sum(s >= t for s in top_sims_ans) / n
        refused = sum(s < t for s in top_sims_unans) / len(top_sims_unans)
        bal = (answered + refused) / 2
        best = max(best, (bal, t))
        print(f"{t:.2f}  | {answered:>10.0%}                   | {refused:>8.0%}          | {bal:.0%}")
    print(f"-> meilleur seuil: {best[1]:.2f} (exactitude {best[0]:.0%})")
    print(f"   similarite min des valides: {min(top_sims_ans):.2f} | max des pieges: {max(top_sims_unans):.2f}")

    if use_llm:
        from app.config import settings
        from app.llm import get_llm

        print("\n== Generation (LLM) ==")
        models = [settings.llm_model, settings.llm_fallback_model]

        def generate(q, passages):
            """Reessaie avec pause puis bascule de modele (les modeles gratuits sont limites)."""
            for attempt in range(3):
                for m in models:
                    try:
                        return "".join(stream_answer(get_llm(m), q, passages))
                    except Exception:
                        time.sleep(8 * (attempt + 1))
            return None

        correct = cited_ok = failed = 0
        for item, passages, _ in results:
            answer = generate(item["q"], passages)
            if answer is None:
                failed += 1
                continue
            cites = extract_citations(answer, passages)
            correct += item["answer"].lower() in answer.lower()
            cited_ok += any(item["must"] in c["passage"].lower() for c in cites)
            time.sleep(3)
        refused_ok = 0
        for q in data["unanswerable"]:
            answer = generate(q, hybrid_search(conn, ws, q))
            if answer is None:
                failed += 1
                continue
            refused_ok += NO_EVIDENCE_MESSAGE[:40].lower() in answer.lower()
            time.sleep(3)
        print(f"Reponses correctes: {correct}/{n}")
        print(f"Citation pointant vers le bon passage: {cited_ok}/{n}")
        print(f"Pieges correctement refuses: {refused_ok}/{len(data['unanswerable'])}")
        if failed:
            print(f"(!) {failed} appels abandonnes: LLM indisponible ou limite atteinte")


if __name__ == "__main__":
    main("--llm" in sys.argv)
