"""Adaptador de exemplo usando BeautifulSoup4 para portais de concursos."""

import logging
from urllib.parse import urljoin

from bs4 import BeautifulSoup

from concurso_watch.models import RawEditalItem
from concurso_watch.scrapers.base import ResilientHttpClient, ScraperAdapter

logger = logging.getLogger(__name__)


class PortalConcursosExampleAdapter(ScraperAdapter):
    """Adapter de referência que demonstra coleta respeitosa e parsing com BeautifulSoup4.

    Em produção, basta configurar `TARGET_URL` ou criar novos adapters herdando
    de `ScraperAdapter` e registrá-los em `scrapers/registry.py`.
    """

    fonte_nome = "portal_concursos_exemplo"
    base_url = "https://www.pciconcursos.com.br"
    list_url = "https://www.pciconcursos.com.br/concursos/"

    def __init__(self, http_client: ResilientHttpClient, list_url: str | None = None) -> None:
        super().__init__(http_client)
        if list_url:
            self.list_url = list_url

    async def fetch_editais(self) -> list[RawEditalItem]:
        html = await self.http.get_text(self.list_url)
        items = self.parse_html(html)
        logger.info(
            "Coleta finalizada",
            extra={"extra_fields": {"fonte": self.fonte_nome, "itens": len(items)}},
        )
        return items

    def parse_html(self, html: str, limit: int = 20) -> list[RawEditalItem]:
        """Extrai itens estruturados do HTML da página de listagem."""
        soup = BeautifulSoup(html, "html.parser")
        items: list[RawEditalItem] = []

        # Suporta estrutura padrão de cards (.ca) ou artigos genéricos de exemplo
        cards = soup.select("div.ca, article.edital-card")
        for card in cards[:limit]:
            link_tag = card.select_one("a[href]")
            if not link_tag:
                continue

            href = str(link_tag.get("href", "")).strip()
            if not href:
                continue
            source_url = urljoin(self.base_url, href)

            titulo = link_tag.get_text(" ", strip=True)
            if not titulo:
                continue

            uf_tag = card.select_one(".cc, .edital-uf")
            uf_hint = uf_tag.get_text(strip=True)[:2].upper() if uf_tag else None

            detalhe_tag = card.select_one(".cd, .edital-resumo")
            raw_summary = detalhe_tag.get_text(" ", strip=True) if detalhe_tag else card.get_text(" ", strip=True)

            pdf_tag = card.select_one("a[href$='.pdf'], a.pdf-link")
            pdf_url = urljoin(self.base_url, str(pdf_tag["href"])) if pdf_tag and pdf_tag.get("href") else None

            items.append(
                RawEditalItem(
                    source_name=self.fonte_nome,
                    source_url=source_url,
                    pdf_url=pdf_url,
                    titulo=titulo,
                    uf_hint=uf_hint if uf_hint and uf_hint.isalpha() else None,
                    raw_summary=raw_summary,
                )
            )

        return items
