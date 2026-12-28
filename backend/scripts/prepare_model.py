"""A l'image Docker : telecharge le modele d'embeddings et le convertit pour qu'il tienne en 512 Mo.

Un modele ONNX normal est lu puis copie en memoire (2 x 235 Mo). Stocke en "donnees externes",
il est projete en memoire (mmap) : seules les lignes de vocabulaire utilisees sont chargees.
"""
import os
import sys

import onnx
from huggingface_hub import hf_hub_download, snapshot_download

REPO = "Qdrant/paraphrase-multilingual-MiniLM-L12-v2-onnx-Q"
target = sys.argv[1] if len(sys.argv) > 1 else "/opt/models/embedder"

path = snapshot_download(
    REPO,
    local_dir=target,
    allow_patterns=["model_optimized.onnx", "config.json"],
)
# Vocabulaire SentencePiece (5 Mo) du modele d'origine
hf_hub_download(
    "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
    "sentencepiece.bpe.model",
    local_dir=target,
)
src = os.path.join(path, "model_optimized.onnx")
model = onnx.load(src)
os.remove(src)
onnx.save_model(
    model,
    os.path.join(path, "model.onnx"),
    save_as_external_data=True,
    all_tensors_to_one_file=True,
    location="model.onnx.data",
    size_threshold=1024,
)
print("ready:", sorted(os.listdir(path)))
