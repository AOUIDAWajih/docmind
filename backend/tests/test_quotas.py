"""Tests des quotas avec une base de donnees reelle (la meme que le reste du projet en dev)."""
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.auth import current_user_id
from app.config import settings
from app.db import connection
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


def test_workspace_quota(user, monkeypatch):
    monkeypatch.setattr(settings, "max_workspaces", 2)
    assert client.post("/workspaces", json={"name": "a"}).status_code == 201
    assert client.post("/workspaces", json={"name": "b"}).status_code == 201
    r = client.post("/workspaces", json={"name": "c"})
    assert r.status_code == 429


def test_document_quota_is_checked_before_any_processing(user, monkeypatch):
    monkeypatch.setattr(settings, "max_documents_per_workspace", 1)
    ws = client.post("/workspaces", json={"name": "a"}).json()["id"]
    assert client.post(f"/workspaces/{ws}/documents", files={"file": ("a.txt", b"Bonjour le monde")}).status_code == 201
    r = client.post(f"/workspaces/{ws}/documents", files={"file": ("b.txt", b"Autre texte")})
    assert r.status_code == 429


def test_daily_message_quota(user, monkeypatch):
    monkeypatch.setattr(settings, "daily_message_limit", 1)
    ws = client.post("/workspaces", json={"name": "a"}).json()["id"]
    first = client.post(f"/workspaces/{ws}/chat", json={"question": "Bonjour ?"})
    assert first.status_code == 200  # sans document : refus, mais la question est comptee
    second = client.post(f"/workspaces/{ws}/chat", json={"question": "Encore ?"})
    assert second.status_code == 429


def test_cannot_exceed_quota_by_using_another_users_workspace(user):
    other = client.post("/workspaces", json={"name": "mine"}).json()["id"]
    app.dependency_overrides[current_user_id] = lambda: uuid4()
    r = client.post(f"/workspaces/{other}/documents", files={"file": ("a.txt", b"x")})
    assert r.status_code == 404
