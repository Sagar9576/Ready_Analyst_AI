from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Ready Analyst AI"
    app_env: str = "development"
    environment: str = ""  # Optional alias for app_env (e.g. ENVIRONMENT=production)
    secret_key: str = "Ready Analyst-dev-secret-key-change-in-production-64chars"
    jwt_secret_key: str = ""  # Optional alias for secret_key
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
    frontend_url: str = ""  # Deployed frontend URL (e.g. https://ready-analyst-ai.vercel.app)
    cors_origins: str = "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173"

    # Optional server-side initial administrator provisioning (unset by default; never uses default credentials)
    bootstrap_admin_email: str = ""
    bootstrap_admin_password: str = ""
    bootstrap_admin_name: str = "Platform Administrator"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def effective_env(self) -> str:
        return (self.environment or self.app_env or "development").strip().lower()

    @property
    def effective_secret_key(self) -> str:
        return self.jwt_secret_key.strip() if self.jwt_secret_key.strip() else self.secret_key

    @property
    def normalized_database_url(self) -> str:
        url = (self.database_url or "").strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg2://" + url[len("postgres://") :]
        if url.startswith("postgresql://") and "+psycopg2" not in url.split("://", 1)[0]:
            return "postgresql+psycopg2://" + url[len("postgresql://") :]
        return url

    @property
    def is_sqlite(self) -> bool:
        return self.normalized_database_url.startswith("sqlite")

    @property
    def database_backend(self) -> str:
        url = self.normalized_database_url.lower()
        if url.startswith("postgresql"):
            return "postgresql"
        if url.startswith("sqlite"):
            return "sqlite"
        return "other"

    @property
    def cors_origin_list(self) -> List[str]:
        origins = [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]
        if self.frontend_url.strip():
            f_url = self.frontend_url.strip().rstrip("/")
            if f_url not in origins:
                origins.append(f_url)
        return origins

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
    if s.jwt_secret_key.strip():
        s.secret_key = s.jwt_secret_key.strip()
    if s.environment.strip():
        s.app_env = s.environment.strip()
    if s.effective_env == "production":
        sk = s.effective_secret_key
        if not sk or "change" in sk.lower() or "dev" in sk.lower() or len(sk) < 32:
            raise RuntimeError("Production requires a strong SECRET_KEY / JWT_SECRET_KEY (>= 32 random chars).")
    return s
