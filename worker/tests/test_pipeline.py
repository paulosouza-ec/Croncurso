from typing import Any

from concurso_watch.models import (
    EditalStructuredOutput,
    RawEditalItem,
    RetificacaoDiffOutput,
    ScraperRunRecord,
)
from concurso_watch.pipeline import MonitoringPipeline
from concurso_watch.scrapers.base import ScraperAdapter


class FakeAdapter(ScraperAdapter):
    fonte_nome = "fake_portal"

    def __init__(self, items: list[RawEditalItem]) -> None:
        self._items = items

    async def fetch_editais(self) -> list[RawEditalItem]:
        return self._items


class InMemoryRepo:
    def __init__(self) -> None:
        self.rows: dict[str, dict[str, Any]] = {}
        self.versions: list[dict[str, Any]] = []
        self.runs: list[ScraperRunRecord] = []

    def get_by_source_url(self, source_url: str) -> dict[str, Any] | None:
        return self.rows.get(source_url)

    def create_concurso(
        self, item: RawEditalItem, content_hash: str, extracted: EditalStructuredOutput
    ) -> dict[str, Any]:
        row = {
            "id": f"id-{len(self.rows) + 1}",
            "source_url": item.source_url,
            "content_hash": content_hash,
            "status": "novo",
            "resumo_ia": extracted.resumo_ia,
            "titulo": item.titulo,
        }
        self.rows[item.source_url] = row
        self.versions.append({"concurso_id": row["id"], "versao": 1, "hash": content_hash})
        return row

    def update_retificacao(
        self,
        existing: dict[str, Any],
        item: RawEditalItem,
        new_hash: str,
        extracted: EditalStructuredOutput,
        resumo_mudancas: str,
        diff_meta: dict[str, Any],
    ) -> dict[str, Any]:
        existing["content_hash"] = new_hash
        existing["status"] = "retificado"
        existing["resumo_ia"] = extracted.resumo_ia
        self.versions.append(
            {
                "concurso_id": existing["id"],
                "versao": len(self.versions) + 1,
                "hash": new_hash,
                "resumo_mudancas": resumo_mudancas,
            }
        )
        return existing

    def record_scraper_run(self, run: ScraperRunRecord) -> None:
        self.runs.append(run)


class FakePdfExtractor:
    async def download_and_extract(self, pdf_url: str, max_chars: int = 18000) -> str:
        return "Texto extraído do PDF"


class FakeAiExtractor:
    def __init__(self) -> None:
        self.extract_calls = 0
        self.diff_calls = 0

    def extract_edital(
        self, item: RawEditalItem, document_text: str
    ) -> EditalStructuredOutput:
        self.extract_calls += 1
        return EditalStructuredOutput(
            orgao="Tribunal Regional Federal",
            uf="SP",
            esfera="federal",
            banca="Cebraspe",
            status="aberto",
            escolaridade=["superior"],
            vagas_totais=10,
            resumo_ia=f"Resumo de {item.titulo}: {item.raw_summary}",
            confianca_extracao=0.95,
        )

    def summarize_retificacao(
        self, previous_summary: str, new_summary: str
    ) -> RetificacaoDiffOutput:
        self.diff_calls += 1
        return RetificacaoDiffOutput(
            resumo_mudancas="Prazo de inscrição prorrogado.",
            campos_afetados=["inscricao_fim"],
            impacto="alto",
        )


async def test_pipeline_skips_unchanged_and_tracks_retificacao() -> None:
    item_v1 = RawEditalItem(
        source_name="fake_portal",
        source_url="https://example.com/edital-1",
        titulo="Concurso TRF",
        raw_summary="10 vagas - inscrições até 10/05",
    )
    repo = InMemoryRepo()
    ai = FakeAiExtractor()
    pipeline = MonitoringPipeline(
        adapters=[FakeAdapter([item_v1])],
        repo=repo,
        pdf_extractor=FakePdfExtractor(),
        ai_extractor=ai,
    )

    # 1ª execução: novo concurso
    summary1 = await pipeline.run()
    assert summary1.runs[0].novos == 1
    assert ai.extract_calls == 1
    assert len(summary1.events) == 1
    assert summary1.events[0].event_type == "novo"

    # 2ª execução com mesmo conteúdo: deve ignorar sem chamar Gemini
    summary2 = await pipeline.run()
    assert summary2.runs[0].novos == 0
    assert summary2.runs[0].retificados == 0
    assert ai.extract_calls == 1
    assert len(summary2.events) == 0

    # 3ª execução com conteúdo alterado: deve gerar retificação
    item_v2 = RawEditalItem(
        source_name="fake_portal",
        source_url="https://example.com/edital-1",
        titulo="Concurso TRF",
        raw_summary="10 vagas - inscrições prorrogadas até 25/05",
    )
    pipeline_v2 = MonitoringPipeline(
        adapters=[FakeAdapter([item_v2])],
        repo=repo,
        pdf_extractor=FakePdfExtractor(),
        ai_extractor=ai,
    )
    summary3 = await pipeline_v2.run()
    assert summary3.runs[0].retificados == 1
    assert ai.extract_calls == 2
    assert ai.diff_calls == 1
    assert summary3.events[0].event_type == "retificacao"
    assert summary3.events[0].resumo_mudancas == "Prazo de inscrição prorrogado."
