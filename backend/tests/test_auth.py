import time
from uuid import UUID, uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import HTTPException

from app import auth
from app.config import settings

URL = "https://example.supabase.co"
PRIVATE = ec.generate_private_key(ec.SECP256R1())
OTHER = ec.generate_private_key(ec.SECP256R1())


def token(sub=None, key=PRIVATE, aud="authenticated", exp=3600, iss=f"{URL}/auth/v1"):
    claims = {"sub": sub or str(uuid4()), "aud": aud, "iss": iss, "exp": int(time.time()) + exp}
    return jwt.encode(claims, key, algorithm="ES256")


@pytest.fixture(autouse=True)
def supabase(monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", URL)
    monkeypatch.setattr(settings, "environment", "development")
    # la cle publique remplace le telechargement du JWKS
    monkeypatch.setattr(auth, "_signing_key", lambda t: PRIVATE.public_key())


def call(header):
    return auth.current_user_id(header)


def test_valid_token_returns_user_id():
    uid = uuid4()
    assert call(f"Bearer {token(sub=str(uid))}") == uid


@pytest.mark.parametrize("header", [None, "", "Bearer", "Basic abc", "Bearer not-a-jwt"])
def test_missing_or_malformed_header_is_rejected(header):
    with pytest.raises(HTTPException) as e:
        call(header)
    assert e.value.status_code == 401


def test_expired_token_is_rejected():
    with pytest.raises(HTTPException):
        call(f"Bearer {token(exp=-10)}")


def test_token_signed_with_another_key_is_rejected():
    with pytest.raises(HTTPException):
        call(f"Bearer {token(key=OTHER)}")


def test_wrong_audience_and_issuer_are_rejected():
    with pytest.raises(HTTPException):
        call(f"Bearer {token(aud='anon')}")
    with pytest.raises(HTTPException):
        call(f"Bearer {token(iss='https://evil.example/auth/v1')}")


def test_dev_user_only_when_supabase_is_not_configured(monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", "")
    assert call(None) == auth.DEV_USER_ID


def test_production_without_supabase_refuses_to_run(monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", "")
    monkeypatch.setattr(settings, "environment", "production")
    with pytest.raises(RuntimeError):
        auth.ensure_auth_configured()
    with pytest.raises(RuntimeError):
        call(None)  # meme sans passer par le demarrage, jamais d'utilisateur de dev
