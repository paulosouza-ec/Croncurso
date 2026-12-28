from concurso_watch.config import Settings
from concurso_watch.scrapers.base import ResilientHttpClient
from concurso_watch.scrapers.pci_example import PortalConcursosExampleAdapter

SAMPLE_HTML = """
<html>
  <body>
    <div class="ca">
      <a href="/concursos/trf-2-regiao">TRF 2ª Região abre edital para Analista</a>
      <div class="cc">RJ</div>
      <div class="cd">30 vagas - Nível Superior - R$ 13.994,78</div>
      <a class="pdf-link" href="/arquivos/edital-trf2.pdf">Edital PDF</a>
    </div>
    <div class="ca">
      <a href="https://externo.gov.br/edital-prefeitura">Prefeitura Municipal</a>
      <div class="cc">SP</div>
      <div class="cd">15 vagas - Nível Médio</div>
    </div>
  </body>
</html>
"""


def _dummy_settings() -> Settings:
    return Settings(
        SUPABASE_URL="https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY="dummy-key",
        GEMINI_API_KEY="dummy-gemini",
    )


def test_portal_example_adapter_parses_html_cards() -> None:
    adapter = PortalConcursosExampleAdapter(ResilientHttpClient(_dummy_settings()))
    items = adapter.parse_html(SAMPLE_HTML)

    assert len(items) == 2
    assert items[0].titulo == "TRF 2ª Região abre edital para Analista"
    assert items[0].uf_hint == "RJ"
    assert items[0].source_url == "https://www.pciconcursos.com.br/concursos/trf-2-regiao"
    assert items[0].pdf_url == "https://www.pciconcursos.com.br/arquivos/edital-trf2.pdf"
    assert items[1].uf_hint == "SP"
    assert items[1].pdf_url is None
