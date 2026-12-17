"""All runtime settings come from environment variables (see .env.example at the repo root)."""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # ---- Database -------------------------------------------------------
    database_url: str = "postgresql://jansetu:jansetu@db:5432/jansetu"

    # ---- Param 2 Embedding (the ONLY AI model used by JanSetu) ---------
    # Put your key in the root .env file as PARAM_API_KEY=...
    param_api_key: str = ""
    # Full URL of the embeddings endpoint, exactly as given in the BharatGen API email.
    param_api_url: str = "https://api.bharatgen.com/v1/embeddings"
    param_model: str = "param-2-embedding"
    # How the key is sent. Default: "Authorization: Bearer <key>".
    param_auth_header: str = "Authorization"
    param_auth_prefix: str = "Bearer "
    # JSON field that carries the list of texts in the request body ("input" for OpenAI-style APIs).
    param_input_field: str = "input"
    # Optional prefixes some embedding models expect (e.g. "query: " / "passage: "). Empty by default.
    param_query_prefix: str = ""
    param_passage_prefix: str = ""
    param_batch_size: int = 32
    param_timeout_s: float = 60.0

    # If no PARAM_API_KEY is set, JanSetu runs with a non-AI character-hash vectoriser so the
    # UI can be developed offline. It is clearly flagged in the UI as DEV MODE.
    allow_dev_fallback: bool = True

    # ---- App ------------------------------------------------------------
    cors_origins: str = "*"
    dup_threshold_default: float = 0.86
    review_margin_default: float = 0.04


settings = Settings()
