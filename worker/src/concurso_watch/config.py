"""Configurações do worker carregadas via variáveis de ambiente."""

from functools import lru_cache
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configurações tipadas e validadas para o pipeline de monitoramento."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Supabase
    supabase_url: str = Field(..., alias="SUPABASE_URL")
    supabase_service_role_key: str = Field(..., alias="SUPABASE_SERVICE_ROLE_KEY")

    # Google Gemini (Google AI Studio - Free Tier)
    gemini_api_key: str = Field(..., alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="gemini-3.5-flash-lite", alias="GEMINI_MODEL")

    # Telegram (usado na Fase 3)
    telegram_bot_token: str = Field(default="", alias="TELEGRAM_BOT_TOKEN")
    telegram_admin_chat_id: str = Field(default="", alias="TELEGRAM_ADMIN_CHAT_ID")

    # Scraper / HTTP
    scraper_user_agent: str = Field(
        default="ConcursoWatchBot/1.0 (+https://github.com/your-org/concurso-web)",
        alias="SCRAPER_USER_AGENT",
    )
    scraper_request_timeout_sec: float = Field(
        default=20.0, alias="SCRAPER_REQUEST_TIMEOUT_SEC"
    )
    scraper_max_retries: int = Field(default=3, alias="SCRAPER_MAX_RETRIES")
    scraper_rate_limit_delay_sec: float = Field(
        default=1.5, alias="SCRAPER_RATE_LIMIT_DELAY_SEC"
    )
    log_level: str = Field(default="INFO", alias="LOG_LEVEL")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Retorna instância singleton das configurações."""
    return Settings()  # type: ignore[call-arg]
