"""Interface base (Strategy/Adapter) e cliente HTTP resiliente para scrapers."""

import asyncio
import logging
from abc import ABC, abstractmethod

import httpx
from tenacity import (
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

from concurso_watch.config import Settings
from concurso_watch.models import RawEditalItem

logger = logging.getLogger(__name__)


class ResilientHttpClient:
    """Cliente HTTP assíncrono com User-Agent explícito, rate limit e backoff exponencial."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._headers = {
            "User-Agent": settings.scraper_user_agent,
            "Accept": "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8",
            "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8",
        }

    async def get_text(self, url: str) -> str:
        """Realiza GET com retry/backoff e retorna o corpo como texto."""
        response = await self._request_with_retry(url)
        return response.text

    async def get_bytes(self, url: str) -> bytes:
        """Realiza GET com retry/backoff e retorna o corpo em bytes (ex: PDFs)."""
        response = await self._request_with_retry(url)
        return response.content

    async def _request_with_retry(self, url: str) -> httpx.Response:
        @retry(
            retry=retry_if_exception_type((httpx.TimeoutException, httpx.TransportError, httpx.HTTPStatusError)),
            stop=stop_after_attempt(self._settings.scraper_max_retries),
            wait=wait_exponential(multiplier=1, min=2, max=16),
            reraise=True,
        )
        async def _do_get() -> httpx.Response:
            await asyncio.sleep(self._settings.scraper_rate_limit_delay_sec)
            async with httpx.AsyncClient(
                timeout=self._settings.scraper_request_timeout_sec,
                headers=self._headers,
                follow_redirects=True,
            ) as client:
                resp = await client.get(url)
                if resp.status_code in (429, 500, 502, 503, 504):
                    resp.raise_for_status()
                resp.raise_for_status()
                return resp

        logger.debug("HTTP GET", extra={"extra_fields": {"url": url}})
        return await _do_get()


class ScraperAdapter(ABC):
    """Contrato Strategy/Adapter para adicionar novas bancas ou portais de editais."""

    fonte_nome: str

    def __init__(self, http_client: ResilientHttpClient) -> None:
        self.http = http_client

    @abstractmethod
    async def fetch_editais(self) -> list[RawEditalItem]:
        """Coleta e retorna a lista normalizada de editais encontrados na fonte."""
        raise NotImplementedError
