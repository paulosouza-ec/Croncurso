from concurso_watch.config import Settings
from concurso_watch.models import (
    DiscoveredEditalLink,
    DiscoveredEditaisOutput,
    FonteScraping,
)
from concurso_watch.scrapers.base import ResilientHttpClient
from concurso_watch.scrapers.generic_web import GenericWebScraperAdapter
from concurso_watch.scrapers.registry import build_adapters


def _dummy_settings() -> Settings:
    return Settings(
        SUPABASE_URL="https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY="dummy-key",
        GEMINI_API_KEY="dummy-gemini",
    )


class FakeDiscoveryAi:
    def __init__(self, urls_to_pick: list[str]) -> None:
        self._urls = urls_to_pick
        self.calls = 0

    def discover_editais_from_links(
        self, source_name: str, source_url: str, candidate_links: list[dict[str, str]]
    ) -> DiscoveredEditaisOutput:
        self.calls += 1
        return DiscoveredEditaisOutput(
            editais=[
                DiscoveredEditalLink(
                    url=url,
                    titulo="Concurso SEFAZ-MG 2026 — Auditor Fiscal",
                    uf_hint="MG",
                    resumo="50 vagas - Nível Superior",
                )
                for url in self._urls
            ]
        )


def test_generic_adapter_with_custom_css_selectors() -> None:
    html = """
    <html><body>
      <div class="lista-edital">
        <a class="link" href="/editais/sefaz-mg">SEFAZ-MG Auditor Fiscal</a>
        <span class="estado">MG</span>
        <p class="desc">50 vagas - R$ 25.000,00</p>
        <a href="/pdfs/sefaz-mg.pdf">PDF</a>
      </div>
      <div class="lista-edital">
        <a class="link" href="/editais/sefaz-mg?utm_source=feed">Duplicado no HTML</a>
      </div>
    </body></html>
    """
    fonte = FonteScraping(
        id="f-1",
        nome="Portal Teste",
        url="https://portalteste.org.br/concursos",
        tipo="seletor_css",
        css_card_selector=".lista-edital",
        css_link_selector="a.link",
        css_resumo_selector=".desc",
        css_uf_selector=".estado",
    )
    adapter = GenericWebScraperAdapter(ResilientHttpClient(_dummy_settings()), fonte)
    items = adapter.parse_html(html)

    assert len(items) == 1
    assert items[0].source_name == "portal_teste"
    assert items[0].source_url == "https://portalteste.org.br/editais/sefaz-mg"
    assert items[0].pdf_url == "https://portalteste.org.br/pdfs/sefaz-mg.pdf"
    assert items[0].uf_hint == "MG"


def test_generic_adapter_auto_heuristic_and_ai_fallback() -> None:
    html = """
    <html><body>
      <nav><a href="/login">Entrar no sistema</a></nav>
      <main>
        <div class="post">
          <a href="/2026/concurso-sefaz-mg-auditor">
            Concurso SEFAZ-MG abre 50 vagas para Auditor Fiscal
          </a>
        </div>
        <div class="post">
          <a href="/sobre">Sobre o portal de notícias</a>
        </div>
      </main>
    </body></html>
    """
    fonte = FonteScraping(
        id="f-2",
        nome="Blog Concursos",
        url="https://blogconcursos.com.br/",
        tipo="auto",
    )
    fake_ai = FakeDiscoveryAi(
        urls_to_pick=[
            "https://blogconcursos.com.br/2026/concurso-sefaz-mg-auditor",
            "https://site-inventado-pela-ia.com/fake",
        ]
    )
    adapter = GenericWebScraperAdapter(
        ResilientHttpClient(_dummy_settings()), fonte, ai_extractor=fake_ai
    )
    items = adapter.parse_html(html)

    assert fake_ai.calls == 1
    assert len(items) == 1  # URL inventada pela IA é descartada
    assert items[0].source_url == "https://blogconcursos.com.br/2026/concurso-sefaz-mg-auditor"
    assert items[0].uf_hint == "MG"


def test_build_adapters_skips_duplicate_and_inactive_custom_sources() -> None:
    http = ResilientHttpClient(_dummy_settings())
    fontes = [
        FonteScraping(
            id="dup",
            nome="PCI Duplicado",
            url="https://pciconcursos.com.br/concursos",
            ativo=True,
        ),
        FonteScraping(
            id="off",
            nome="Fonte Pausada",
            url="https://pausada.com.br/concursos",
            ativo=False,
        ),
        FonteScraping(
            id="ok",
            nome="Nova Banca",
            url="https://novabanca.org.br/editais",
            ativo=True,
        ),
    ]
    adapters = build_adapters(http, custom_fontes=fontes)
    assert len(adapters) == 2
    assert adapters[1].fonte_nome == "nova_banca"
