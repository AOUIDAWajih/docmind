"""Embeddings multilingues (384 dimensions), gratuits.

- local  : ONNX via fastembed, dans le processus (developpement, machines avec >= 1 Go de RAM)
- remote : API d'inference Hugging Face, meme modele (hebergeurs gratuits limites a 512 Mo de RAM)
"""
import time
from functools import lru_cache

import httpx

from .config import settings

_BATCH = 16
_RETRYABLE = {429, 500, 502, 503, 504}


@lru_cache(maxsize=1)
def _model():
    from fastembed import TextEmbedding

    return TextEmbedding(model_name=settings.embedding_model)


def _remote_url() -> str:
    return (
        "https://router.huggingface.co/hf-inference/models/"
        f"{settings.embedding_model}/pipeline/feature-extraction"
    )


def _embed_remote(texts: list[str]) -> list[list[float]]:
    if not settings.hf_token:
        raise RuntimeError("HF_TOKEN manquant (EMBEDDING_BACKEND=remote)")
    headers = {"Authorization": f"Bearer {settings.hf_token}"}
    vectors: list[list[float]] = []
    for i in range(0, len(texts), _BATCH):
        batch = texts[i : i + _BATCH]
        for attempt in range(4):
            r = httpx.post(
                _remote_url(),
                headers=headers,
                json={"inputs": batch, "options": {"wait_for_model": True}},
                timeout=60,
            )
            if r.status_code in _RETRYABLE and attempt < 3:
                time.sleep(2 * (attempt + 1))
                continue
            r.raise_for_status()
            break
        data = r.json()
        if len(data) != len(batch) or any(len(v) != settings.embedding_dim for v in data):
            raise RuntimeError("Reponse d'embeddings inattendue")
        vectors.extend([float(x) for x in v] for v in data)
    return vectors


def embed(texts: list[str]) -> list[list[float]]:
    if settings.embedding_backend == "remote":
        return _embed_remote(texts)
    return [v.tolist() for v in _model().embed(texts)]
