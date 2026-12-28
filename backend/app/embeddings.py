"""Embeddings locaux multilingues (384 dimensions), gratuits, sans torch.

ONNX Runtime + SentencePiece, avec le modele stocke en donnees externes (voir scripts/prepare_model.py) :
l'ensemble tient dans ~350 Mo de RAM, donc sur un hebergeur gratuit de 512 Mo.
Meme modele et meme pooling (moyenne + normalisation L2) que fastembed : vecteurs compatibles.
"""
import os
import threading
from functools import lru_cache

import numpy as np

from .config import settings

_BATCH = 8
_MAX_TOKENS = 512
_BOS, _PAD, _EOS, _UNK = 0, 1, 2, 3
_lock = threading.Lock()


@lru_cache(maxsize=1)
def _load():
    import onnxruntime as ort
    import sentencepiece as spm

    d = settings.embedding_dir
    # SentencePiece (5 Mo) plutot que `tokenizers` (tokenizer.json : ~300 Mo de RAM pour 250 000 mots)
    tok = spm.SentencePieceProcessor(model_file=os.path.join(d, "sentencepiece.bpe.model"))
    so = ort.SessionOptions()
    so.enable_cpu_mem_arena = False  # evite de garder la memoire reservee entre deux requetes
    so.enable_mem_pattern = False
    so.intra_op_num_threads = 1
    session = ort.InferenceSession(
        os.path.join(d, "model.onnx"), so, providers=["CPUExecutionProvider"]
    )
    return tok, session, {i.name for i in session.get_inputs()}


def _encode(tok, text: str) -> list[int]:
    """Identifiants XLM-R : decalage fairseq (+1, <unk> -> 3), encadres par <s>=0 et </s>=2."""
    ids = [(i + 1) if i else _UNK for i in tok.encode(text)][: _MAX_TOKENS - 2]
    return [_BOS, *ids, _EOS]


def _embed_batch(texts: list[str]) -> np.ndarray:
    tok, session, names = _load()
    rows = [_encode(tok, t) for t in texts]
    width = max(len(r) for r in rows)
    ids = np.array([r + [_PAD] * (width - len(r)) for r in rows], dtype=np.int64)
    mask = np.array([[1] * len(r) + [0] * (width - len(r)) for r in rows], dtype=np.int64)
    feed = {"input_ids": ids, "attention_mask": mask}
    if "token_type_ids" in names:
        feed["token_type_ids"] = np.zeros_like(ids)
    hidden = session.run(None, feed)[0]  # (lot, tokens, 384)
    m = mask[..., None].astype(np.float32)
    pooled = (hidden * m).sum(axis=1) / np.maximum(m.sum(axis=1), 1e-9)
    return pooled / np.maximum(np.linalg.norm(pooled, axis=1, keepdims=True), 1e-12)


def embed(texts: list[str]) -> list[list[float]]:
    out: list[list[float]] = []
    with _lock:  # une seule inference a la fois : borne la memoire
        for i in range(0, len(texts), _BATCH):
            out.extend(v.tolist() for v in _embed_batch(texts[i : i + _BATCH]))
    return out
