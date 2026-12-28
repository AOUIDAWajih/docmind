from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql://docmind:docmind@localhost:5432/docmind"
    # Fournisseur LLM : openrouter | huggingface | gemini (a decider plus tard)
    llm_provider: str = "openrouter"
    llm_model: str = "google/gemma-4-31b-it:free"
    llm_fallback_model: str = "openrouter/free"
    # Seuil de similarite cosinus sous lequel on refuse de repondre (a calibrer avec l'evaluation)
    min_similarity: float = 0.15
    openrouter_api_key: str = ""
    hf_token: str = ""
    # Embeddings locaux multilingues (384 dimensions)
    embedding_model: str = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
    embedding_dim: int = 384
    # Dossier du modele ONNX prepare a la construction de l'image (scripts/prepare_model.py)
    embedding_dir: str = "/opt/models/embedder"
    cors_origins: str = "http://localhost:3000"
    # Quotas par utilisateur (protegent le quota LLM et la base une fois le site public)
    max_workspaces: int = 10
    max_documents_per_workspace: int = 20
    daily_message_limit: int = 50
    # Passages par document : borne le temps de calcul (~1 passage/s sur 0,15 CPU gratuit)
    max_chunks_per_document: int = 1500
    # development | production. En production, SUPABASE_URL est obligatoire.
    environment: str = "development"
    supabase_url: str = ""


settings = Settings()
