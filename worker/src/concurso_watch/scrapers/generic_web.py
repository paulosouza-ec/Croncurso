"""Adaptador genérico para fontes customizadas cadastradas pelos usuários."""

from __future__ import annotations

import logging
import re
from typing import Protocol
from urllib.parse import urljoin, urlparse

from bs4 import BeautifulSoup, Tag

from concurso_watch.dedup import normalize_url, validate_public_http_url
from concurso_watch.models import DiscoveredEditaisOutput, FonteScraping, RawEditalItem
from concurso_watch.scrapers.base import ResilientHttpClient, ScraperAdapter

logger = logging.getLogger(__name__)

_VALID_UFS = {
    "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO",
    "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI",
    "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO", "BR",
}

_CONCURSO_KEYWORDS_RE = re.compile(
    r"\b("
    r"concurso|edital|processo seletivo|sele[cç][aã]o p[uú]blica|"
    r"vagas?|inscri[cç][oõ]es|retifica[cç][aã]o|tribunal|prefeitura|"
    r"secretaria|minist[eé]rio|pol[ií]cia|sefaz|inss|receita|banco central|"
    r"detran|ibge|tj[a-z]{2}|trf|trt|tre|mp[a-z]{2}|defensoria|c[aâ]mara"
    r")\b",
    re.IGNORECASE,
)

_IGNORE_HREF_RE = re.compile(
    r"(login|cadastro|entrar|contato|sobre|privacidade|termos|cookie|categoria|tag|"
    r"page/|/pagina/|whatsapp|telegram|instagram|facebook|twitter|youtube|linkedin|"
    r"mailto:|javascript:|#$)",
    re.IGNORECASE,
)


class LinkDiscoveryAiProtocol(Protocol):
    def discover_editais_from_links(
        self, source_name: str, source_url: str, candidate_links: list[dict[str, str]]
    ) -> DiscoveredEditaisOutput: ...


def slugify_source_name(name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "_", name.strip().lower()).strip("_")
    return cleaned[:48] or "fonte_custom"


class GenericWebScraperAdapter(ScraperAdapter):
    """Coleta editais de qualquer site HTML usando seletores CSS, heurística ou fallback IA."""

    def __init__(
        self,
        http_client: ResilientHttpClient,
        fonte: FonteScraping,
        ai_extractor: LinkDiscoveryAiProtocol | None = None,
        max_items: int = 20,
    ) -> None:
        super().__init__(http_client)
        self.fonte = fonte
        self.fonte_nome = slugify_source_name(fonte.nome)
        self.list_url = fonte.url
        self.base_url = self._derive_base_url(fonte.url)
        self._ai = ai_extractor
        self._max_items = max_items

    @staticmethod
    def _derive_base_url(url: str) -> str:
        parsed = urlparse(url)
        return f"{parsed.scheme}://{parsed.netloc}"

    async def fetch_editais(self) -> list[RawEditalItem]:
        # Valida contra SSRF inclusive resolvendo DNS antes de fazer a requisição
        safe_url = validate_public_http_url(self.list_url, resolve_dns=True)
        html = await self.http.get_text(safe_url)
        items = self.parse_html(html, limit=self._max_items)
        logger.info(
            "Coleta genérica finalizada",
            extra={"extra_fields": {"fonte": self.fonte_nome, "itens": len(items)}},
        )
        return items

    def parse_html(self, html: str, limit: int = 20) -> list[RawEditalItem]:
        soup = BeautifulSoup(html, "html.parser")

        # 1. Seletores CSS explícitos configurados pelo usuário
        if self.fonte.css_card_selector:
            items = self._parse_with_selectors(soup, limit)
            if items:
                return items

        # 2. Padrões estruturados comuns de portais brasileiros de concursos
        common_items = self._parse_common_cards(soup, limit)
        if common_items:
            return common_items

        # 3. Extração heurística de links relevantes (+ refinamento IA opcional)
        candidates = self._extract_candidate_links(soup)
        if not candidates:
            return []

        if self._ai is not None:
            try:
                discovered = self._ai.discover_editais_from_links(
                    source_name=self.fonte.nome,
                    source_url=self.list_url,
                    candidate_links=candidates,
                )
                allowed_urls = {c["url"] for c in candidates}
                ai_items: list[RawEditalItem] = []
                seen_norm: set[str] = set()
                for entry in discovered.editais:
                    resolved = urljoin(self.list_url, entry.url.strip())
                    if resolved not in allowed_urls:
                        continue
                    norm = normalize_url(resolved)
                    if not norm or norm in seen_norm:
                        continue
                    seen_norm.add(norm)
                    uf_hint = entry.uf_hint.upper()[:2] if entry.uf_hint else None
                    if uf_hint and uf_hint not in _VALID_UFS:
                        uf_hint = None
                    ai_items.append(
                        RawEditalItem(
                            source_name=self.fonte_nome,
                            source_url=resolved,
                            pdf_url=self._safe_pdf_url(entry.pdf_url),
                            titulo=entry.titulo.strip(),
                            uf_hint=uf_hint,
                            raw_summary=entry.resumo.strip() or entry.titulo.strip(),
                        )
                    )
                    if len(ai_items) >= limit:
                        break
                if ai_items:
                    return ai_items
            except Exception as exc:
                logger.warning(
                    "Fallback IA de descoberta de links falhou; usando heurística",
                    extra={"extra_fields": {"fonte": self.fonte_nome, "erro": str(exc)}},
                )

        return self._candidates_to_items(candidates, limit)

    def _parse_with_selectors(self, soup: BeautifulSoup, limit: int) -> list[RawEditalItem]:
        card_selector = (self.fonte.css_card_selector or "").strip()
        if not card_selector:
            return []
        cards = soup.select(card_selector)
        return self._cards_to_items(
            cards,
            limit=limit,
            link_selector=self.fonte.css_link_selector or "a[href]",
            titulo_selector=self.fonte.css_titulo_selector,
            resumo_selector=self.fonte.css_resumo_selector,
            uf_selector=self.fonte.css_uf_selector,
        )

    def _parse_common_cards(self, soup: BeautifulSoup, limit: int) -> list[RawEditalItem]:
        known_selectors = (
            ("div.ca", "a[href]", None, ".cd", ".cc"),
            (
                "article.edital-card",
                "a[href]",
                "h2, h3, a[href]",
                ".edital-resumo, p",
                ".edital-uf",
            ),
            (
                ".concurso-item, .edital-item, .card-concurso",
                "a[href]",
                "h2, h3, .titulo, a[href]",
                ".resumo, .descricao, p",
                ".uf, .estado",
            ),
        )
        for card_sel, link_sel, title_sel, summary_sel, uf_sel in known_selectors:
            cards = soup.select(card_sel)
            if cards:
                items = self._cards_to_items(cards, limit, link_sel, title_sel, summary_sel, uf_sel)
                if items:
                    return items
        return []

    def _cards_to_items(
        self,
        cards: list[Tag],
        limit: int,
        link_selector: str,
        titulo_selector: str | None,
        resumo_selector: str | None,
        uf_selector: str | None,
    ) -> list[RawEditalItem]:
        items: list[RawEditalItem] = []
        seen_norm: set[str] = set()

        for card in cards:
            link_tag = (
                card.select_one(link_selector) if link_selector else card.select_one("a[href]")
            )
            if not link_tag and card.name == "a" and card.get("href"):
                link_tag = card
            if not link_tag:
                continue

            href = str(link_tag.get("href", "")).strip()
            if not href or _IGNORE_HREF_RE.search(href):
                continue

            source_url = urljoin(self.list_url, href)
            norm = normalize_url(source_url)
            if not norm or norm in seen_norm:
                continue

            title_tag = card.select_one(titulo_selector) if titulo_selector else link_tag
            titulo = (title_tag or link_tag).get_text(" ", strip=True)
            if not titulo or len(titulo) < 6:
                continue

            uf_hint = None
            if uf_selector:
                uf_tag = card.select_one(uf_selector)
                if uf_tag:
                    raw_uf = uf_tag.get_text(strip=True)[:2].upper()
                    if raw_uf in _VALID_UFS:
                        uf_hint = raw_uf

            summary_tag = card.select_one(resumo_selector) if resumo_selector else None
            raw_summary = (
                summary_tag.get_text(" ", strip=True)
                if summary_tag
                else card.get_text(" ", strip=True)
            )[:600]

            pdf_tag = card.select_one("a[href$='.pdf'], a[href*='.pdf?'], a.pdf-link")
            raw_pdf = (
                urljoin(self.list_url, str(pdf_tag["href"]))
                if pdf_tag and pdf_tag.get("href")
                else None
            )
            pdf_url = self._safe_pdf_url(raw_pdf)

            seen_norm.add(norm)
            items.append(
                RawEditalItem(
                    source_name=self.fonte_nome,
                    source_url=source_url,
                    pdf_url=pdf_url,
                    titulo=titulo[:220],
                    uf_hint=uf_hint,
                    raw_summary=raw_summary,
                )
            )
            if len(items) >= limit:
                break

        return items

    def _extract_candidate_links(self, soup: BeautifulSoup) -> list[dict[str, str]]:
        # Remove áreas de navegação/rodapé/scripts para reduzir ruído
        for noisy in soup.select("script, style, noscript, nav, footer, header, aside"):
            noisy.decompose()

        candidates: list[dict[str, str]] = []
        seen_norm: set[str] = set()
        list_norm = normalize_url(self.list_url)

        for anchor in soup.select("a[href]"):
            href = str(anchor.get("href", "")).strip()
            if not href or _IGNORE_HREF_RE.search(href):
                continue

            resolved = urljoin(self.list_url, href)
            norm = normalize_url(resolved)
            if not norm or norm == list_norm or norm in seen_norm:
                continue

            text = anchor.get_text(" ", strip=True)
            if len(text) < 12 or len(text) > 220:
                continue

            parent_text = ""
            if anchor.parent:
                parent_text = anchor.parent.get_text(" ", strip=True)[:350]

            combined = f"{text} {href} {parent_text}"
            is_pdf = ".pdf" in href.lower()
            if not is_pdf and not _CONCURSO_KEYWORDS_RE.search(combined):
                continue

            seen_norm.add(norm)
            candidates.append(
                {
                    "text": text,
                    "url": resolved,
                    "context": parent_text,
                    "pdf_url": resolved if is_pdf else "",
                }
            )
            if len(candidates) >= 80:
                break

        return candidates

    def _candidates_to_items(
        self, candidates: list[dict[str, str]], limit: int
    ) -> list[RawEditalItem]:
        items: list[RawEditalItem] = []
        for cand in candidates[:limit]:
            uf_match = re.search(r"\b([A-Z]{2})\b", f"{cand['text']} {cand['context']}")
            uf_hint = uf_match.group(1) if uf_match and uf_match.group(1) in _VALID_UFS else None
            items.append(
                RawEditalItem(
                    source_name=self.fonte_nome,
                    source_url=cand["url"],
                    pdf_url=self._safe_pdf_url(cand.get("pdf_url") or None),
                    titulo=cand["text"][:220],
                    uf_hint=uf_hint,
                    raw_summary=(cand["context"] or cand["text"])[:600],
                )
            )
        return items

    @staticmethod
    def _safe_pdf_url(pdf_url: str | None) -> str | None:
        if not pdf_url:
            return None
        try:
            return validate_public_http_url(pdf_url, resolve_dns=False)
        except ValueError:
            return None
