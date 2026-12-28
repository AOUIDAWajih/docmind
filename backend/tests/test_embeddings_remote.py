import httpx
import pytest

from app import embeddings
from app.config import settings


def _fake_post(calls, status_sequence=None):
    seq = list(status_sequence or [])

    def post(url, headers=None, json=None, timeout=None):
        calls.append((url, headers, json))
        status = seq.pop(0) if seq else 200
        body = [[0.1] * 384 for _ in json["inputs"]] if status == 200 else {"error": "x"}
        return httpx.Response(status, json=body, request=httpx.Request("POST", url))

    return post


@pytest.fixture(autouse=True)
def remote(monkeypatch):
    monkeypatch.setattr(settings, "embedding_backend", "remote")
    monkeypatch.setattr(settings, "hf_token", "test-token")
    monkeypatch.setattr(embeddings.time, "sleep", lambda s: None)


def test_remote_batches_and_authenticates(monkeypatch):
    calls = []
    monkeypatch.setattr(embeddings.httpx, "post", _fake_post(calls))
    out = embeddings.embed([f"texte {i}" for i in range(40)])
    assert len(out) == 40 and len(out[0]) == 384
    assert len(calls) == 3  # 16 + 16 + 8
    assert calls[0][1]["Authorization"] == "Bearer test-token"
    assert "paraphrase-multilingual-MiniLM-L12-v2" in calls[0][0]


def test_remote_retries_on_rate_limit(monkeypatch):
    calls = []
    monkeypatch.setattr(embeddings.httpx, "post", _fake_post(calls, [429, 503]))
    assert len(embeddings.embed(["a"])) == 1
    assert len(calls) == 3


def test_remote_gives_up_after_retries(monkeypatch):
    calls = []
    monkeypatch.setattr(embeddings.httpx, "post", _fake_post(calls, [429, 429, 429, 429]))
    with pytest.raises(httpx.HTTPStatusError):
        embeddings.embed(["a"])


def test_remote_requires_token(monkeypatch):
    monkeypatch.setattr(settings, "hf_token", "")
    with pytest.raises(RuntimeError):
        embeddings.embed(["a"])


def test_remote_rejects_wrong_dimension(monkeypatch):
    def post(url, headers=None, json=None, timeout=None):
        return httpx.Response(200, json=[[0.0] * 10], request=httpx.Request("POST", url))

    monkeypatch.setattr(embeddings.httpx, "post", post)
    with pytest.raises(RuntimeError):
        embeddings.embed(["a"])
