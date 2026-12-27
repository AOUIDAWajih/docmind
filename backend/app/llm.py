"""Acces au LLM via une API compatible OpenAI (OpenRouter, Hugging Face router...)."""
from langchain_openai import ChatOpenAI

from .config import settings

_BASE_URLS = {
    "openrouter": "https://openrouter.ai/api/v1",
    "huggingface": "https://router.huggingface.co/v1",
}


def get_llm(model: str | None = None) -> ChatOpenAI:
    provider = settings.llm_provider
    key = settings.hf_token if provider == "huggingface" else settings.openrouter_api_key
    if not key:
        raise RuntimeError("Cle API LLM manquante dans .env")
    return ChatOpenAI(
        model=model or settings.llm_model,
        api_key=key,
        base_url=_BASE_URLS[provider],
        temperature=0,
        streaming=True,
        max_retries=1,
        timeout=60,
    )
