from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Ready Analyst AI"
    app_env: str = "development"
    secret_key: str = "Ready Analyst-dev-secret-key-change-in-production-64chars"
    access_token_expire_minutes: int = 1440

    database_url: str = "sqlite:///./storage/Ready Analyst.db"
    redis_url: str = "redis://localhost:6379/0"
    enable_in_process_scheduler: bool = True

    llm_provider: str = "ollama"  # ollama (free local) | gemini (optional) | none
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.2"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.0-flash"

    storage_dir: str = "./storage"
    max_upload_size_mb: int = 50
    cors_origins: str = "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def storage_path(self) -> Path:
        p = Path(self.storage_dir).resolve()
        p.mkdir(parents=True, exist_ok=True)
        (p / "uploads").mkdir(parents=True, exist_ok=True)
        (p / "cleaned").mkdir(parents=True, exist_ok=True)
        (p / "transformed").mkdir(parents=True, exist_ok=True)
        (p / "reports").mkdir(parents=True, exist_ok=True)
        return p


@lru_cache()
def get_settings() -> Settings:
    s = Settings()
    if s.app_env.lower() == "production":
        if not s.secret_key or "change" in s.secret_key.lower() or "dev" in s.secret_key.lower() or len(s.secret_key) < 32:
            raise RuntimeError("Production requires a strong SECRET_KEY environment variable (>= 32 random chars).")
    return s
