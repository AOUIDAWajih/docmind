"""Authentification : verifie le JWT Supabase (signature ES256 via JWKS, audience, expiration)."""
from functools import lru_cache
from uuid import UUID

import jwt
from fastapi import Header, HTTPException
from jwt import PyJWKClient

from .config import settings

# Utilisateur fictif, uniquement quand Supabase n'est pas configure (developpement local).
DEV_USER_ID = UUID("00000000-0000-0000-0000-000000000001")


def issuer() -> str:
    return f"{settings.supabase_url.rstrip('/')}/auth/v1"


@lru_cache(maxsize=1)
def _jwks_client() -> PyJWKClient:
    return PyJWKClient(f"{issuer()}/.well-known/jwks.json", cache_keys=True, lifespan=3600)


def _signing_key(token: str):
    return _jwks_client().get_signing_key_from_jwt(token).key


def ensure_auth_configured() -> None:
    """A appeler au demarrage : en production, refuser de tourner sans authentification."""
    if settings.environment == "production" and not settings.supabase_url:
        raise RuntimeError("SUPABASE_URL est obligatoire en production (auth desactivee sinon)")


def current_user_id(authorization: str | None = Header(default=None)) -> UUID:
    if not settings.supabase_url:
        ensure_auth_configured()
        return DEV_USER_ID

    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(401, "Connexion requise")
    try:
        claims = jwt.decode(
            token,
            _signing_key(token),
            algorithms=["ES256", "RS256"],
            audience="authenticated",
            issuer=issuer(),
            options={"require": ["exp", "sub"]},
        )
        return UUID(claims["sub"])
    except Exception:
        # Meme message pour toute cause : on ne renseigne pas un attaquant.
        raise HTTPException(401, "Session invalide ou expiree")
