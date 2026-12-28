from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from .auth import ensure_auth_configured
from .config import settings
from .routes import router

ensure_auth_configured()

_prod = settings.environment == "production"
_origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
if _prod and ("*" in _origins or not _origins):
    raise RuntimeError("CORS_ORIGINS doit lister les origines autorisees (pas '*') en production")

# En production, pas de documentation interactive ni de schema publics
app = FastAPI(
    title="DocMind AI",
    version="0.1.0",
    docs_url=None if _prod else "/docs",
    redoc_url=None if _prod else "/redoc",
    openapi_url=None if _prod else "/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    if _prod:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


app.include_router(router)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
