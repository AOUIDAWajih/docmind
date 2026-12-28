from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .auth import ensure_auth_configured
from .config import settings
from .routes import router

ensure_auth_configured()

app = FastAPI(title="DocMind AI", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",")],
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(router)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
