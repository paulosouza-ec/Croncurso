"""Registro central de adaptadores de coleta habilitados (nativos + dinâmicos)."""

import logging

from concurso_watch.dedup import normalize_url
from concurso_watch.models import FonteScraping
from concurso_watch.scrapers.base import ResilientHttpClient, ScraperAdapter
from concurso_watch.scrapers.generic_web import (
    GenericWebScraperAdapter,
    LinkDiscoveryAiProtocol,
)
from concurso_watch.scrapers.pci_example import PortalConcursosExampleAdapter

logger = logging.getLogger(__name__)


def build_adapters(
    http_client: ResilientHttpClient,
    custom_fontes: list[FonteScraping] | None = None,
    ai_extractor: LinkDiscoveryAiProtocol | None = None,
) -> list[ScraperAdapter]:
    """Instancia os adapters nativos e os adapters dinâmicos cadastrados pelos usuários."""
    builtin: list[ScraperAdapter] = [
        PortalConcursosExampleAdapter(http_client),
    ]
    adapters: list[ScraperAdapter] = list(builtin)
    seen_urls: set[str] = set()

    for adapter in builtin:
        list_url = getattr(adapter, "list_url", None)
        norm = normalize_url(list_url)
        if norm:
            seen_urls.add(norm)

    for fonte in custom_fontes or []:
        if not fonte.ativo:
            continue
        norm = fonte.canonical_url or normalize_url(fonte.url)
        if not norm or norm in seen_urls:
            logger.info(
                "Ignorando fonte customizada duplicada",
                extra={"extra_fields": {"fonte": fonte.nome, "url": fonte.url}},
            )
            continue
        seen_urls.add(norm)
        adapters.append(
            GenericWebScraperAdapter(
                http_client=http_client,
                fonte=fonte,
                ai_extractor=ai_extractor,
            )
        )

    return adapters
