"""Registro central de adaptadores de coleta habilitados."""

from concurso_watch.scrapers.base import ResilientHttpClient, ScraperAdapter
from concurso_watch.scrapers.pci_example import PortalConcursosExampleAdapter


def build_adapters(http_client: ResilientHttpClient) -> list[ScraperAdapter]:
    """Instancia todos os adapters ativos no pipeline."""
    return [
        PortalConcursosExampleAdapter(http_client),
    ]
