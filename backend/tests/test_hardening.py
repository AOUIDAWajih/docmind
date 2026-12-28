"""Protections contre les abus : taille des fichiers, longueurs, isolation, en-tetes."""
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app import routes
from app.auth import current_user_id
from app.db import connection
from app.ingest import loaders
from app.main import app

client = TestClient(app)


@pytest.fixture
def user():
    uid = uuid4()
    app.dependency_overrides[current_user_id] = lambda: uid
    yield uid
    app.dependency_overrides.clear()
    with connection() as conn:
        conn.execute("DELETE FROM workspaces WHERE owner_id = %s", (uid,))


def _ws():
    return client.post("/workspaces", json={"name": "a"}).json()["id"]


def test_workspace_name_length_is_bounded(user):
    assert client.post("/workspaces", json={"name": ""}).status_code == 422
    assert client.post("/workspaces", json={"name": "x" * 101}).status_code == 422


def test_oversized_upload_is_rejected(user, monkeypatch):
    monkeypatch.setattr(routes, "MAX_UPLOAD_BYTES", 1000)
    r = client.post(f"/workspaces/{_ws()}/documents", files={"file": ("a.txt", b"x" * 1001)})
    assert r.status_code == 413


def test_too_many_chunks_is_rejected(user, monkeypatch):
    monkeypatch.setattr(routes.settings, "max_chunks_per_document", 1)
    text = ("Une phrase assez longue pour remplir un passage. " * 80).encode()
    r = client.post(f"/workspaces/{_ws()}/documents", files={"file": ("a.txt", text)})
    assert r.status_code == 413


def test_text_cap_is_enforced(monkeypatch):
    monkeypatch.setattr(loaders, "MAX_TEXT_CHARS", 10)
    with pytest.raises(loaders.DocumentTooLarge):
        loaders.extract_pages("a.txt", b"x" * 11)


def test_unsupported_type_is_415(user):
    r = client.post(f"/workspaces/{_ws()}/documents", files={"file": ("a.exe", b"MZ")})
    assert r.status_code == 415


def test_security_headers_present():
    r = client.get("/health")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["cache-control"] == "no-store"


def test_cors_rejects_unknown_origin():
    r = client.options(
        "/workspaces",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"},
    )
    assert "access-control-allow-origin" not in r.headers


def test_other_user_cannot_touch_workspace(user):
    ws = _ws()
    app.dependency_overrides[current_user_id] = lambda: uuid4()  # un autre utilisateur
    assert client.get(f"/workspaces/{ws}/documents").status_code == 404
    assert client.post(f"/workspaces/{ws}/chat", json={"question": "?"}).status_code == 404
    assert client.delete(f"/workspaces/{ws}/documents/{uuid4()}").status_code == 404
