from datetime import date
from typing import Any

from concurso_watch.dedup import normalize_url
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

    def __init__(self, items: list[RawEditalItem], fonte_nome: str = "fake_portal") -> None:
        self._items = items
        self.fonte_nome = fonte_nome

    async def fetch_editais(self) -> list[RawEditalItem]:
        return self._items


class InMemoryRepo:
    def __init__(self) -> None:
        self.rows: dict[str, dict[str, Any]] = {}
        self.aliases: dict[str, str] = {}  # canonical_url -> concurso_id
        self.fonte_links: list[dict[str, Any]] = []
        self.versions: list[dict[str, Any]] = []
        self.runs: list[ScraperRunRecord] = []
        self.fonte_statuses: list[tuple[str, str, str | None]] = []

    def _find_by_id(self, concurso_id: str) -> dict[str, Any] | None:
        for row in self.rows.values():
            if row["id"] == concurso_id:
                return row
        return None

    def get_by_source_url(self, source_url: str) -> dict[str, Any] | None:
        return self.rows.get(source_url)

    def get_by_canonical_url(
        self, canonical_url: str
    ) -> tuple[dict[str, Any], bool] | None:
        for row in self.rows.values():
            if row.get("canonical_url") == canonical_url:
                return row, False
        concurso_id = self.aliases.get(canonical_url)
        if concurso_id:
            found = self._find_by_id(concurso_id)
            if found:
                return found, True
        return None

    def get_by_canonical_pdf_url(self, canonical_pdf_url: str) -> dict[str, Any] | None:
        for row in self.rows.values():
            if row.get("canonical_pdf_url") == canonical_pdf_url:
                return row
        return None

    def get_dedup_candidates(self, uf: str | None = None) -> list[dict[str, Any]]:
        return list(self.rows.values())

    def link_concurso_fonte(
        self,
        concurso_id: str,
        item: RawEditalItem,
        canonical_url: str,
        canonical_pdf_url: str | None,
        match_reason: str,
        match_score: float,
    ) -> None:
        self.aliases[canonical_url] = concurso_id
        self.fonte_links.append(
            {
                "concurso_id": concurso_id,
                "source_name": item.source_name,
                "source_url": item.source_url,
                "canonical_url": canonical_url,
                "canonical_pdf_url": canonical_pdf_url,
                "match_reason": match_reason,
                "match_score": match_score,
            }
        )

    def enrich_concurso(self, concurso_id: str, patch: dict[str, Any]) -> None:
        row = self._find_by_id(concurso_id)
        if row:
            row.update(patch)

    def create_concurso(
        self, item: RawEditalItem, content_hash: str, extracted: EditalStructuredOutput
    ) -> dict[str, Any]:
        row = {
            "id": f"id-{len(self.rows) + 1}",
            "source_name": item.source_name,
            "source_url": item.source_url,
            "canonical_url": normalize_url(item.source_url),
            "pdf_url": item.pdf_url,
            "canonical_pdf_url": normalize_url(item.pdf_url),
            "content_hash": content_hash,
            "status": "novo",
            "orgao": extracted.orgao,
            "uf": extracted.uf or item.uf_hint,
            "banca": extracted.banca,
            "vagas_totais": extracted.vagas_totais,
            "inscricao_fim": (
                extracted.inscricao_fim.isoformat() if extracted.inscricao_fim else None
            ),
            "data_prova": extracted.data_prova.isoformat() if extracted.data_prova else None,
            "cargos": [c.model_dump(mode="json") for c in extracted.cargos],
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

    def update_fonte_status(
        self, fonte_id: str, status: str, erro_mensagem: str | None
    ) -> None:
        self.fonte_statuses.append((fonte_id, status, erro_mensagem))


class FakePdfExtractor:
    async def download_and_extract(self, pdf_url: str, max_chars: int = 18000) -> str:
        return "Texto extraído do PDF"


class FakeAiExtractor:
    def __init__(self, orgao: str = "Tribunal Regional Federal da 2ª Região") -> None:
        self.extract_calls = 0
        self.diff_calls = 0
        self._orgao = orgao

    def extract_edital(
        self, item: RawEditalItem, document_text: str
    ) -> EditalStructuredOutput:
        self.extract_calls += 1
        return EditalStructuredOutput(
            orgao=self._orgao,
            uf="SP",
            esfera="federal",
            banca="Cebraspe",
            status="aberto",
            escolaridade=["superior"],
            vagas_totais=10,
            inscricao_fim=date(2026, 5, 25),
            data_prova=date(2026, 7, 12),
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
    assert summary1.runs[0].duplicados == 0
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


async def test_pipeline_deduplicates_cross_source_pdf_and_fuzzy_and_skips_alias_ai() -> None:
    repo = InMemoryRepo()
    ai = FakeAiExtractor(orgao="Tribunal Regional Federal da 2ª Região")

    item_site_a = RawEditalItem(
        source_name="site_a",
        source_url="https://www.sitea.com.br/concursos/trf-2-regiao/",
        pdf_url="https://cdn.cebraspe.org.br/editais/trf2.pdf",
        titulo="TRF 2ª Região — Analista",
        raw_summary="10 vagas - Cebraspe",
        uf_hint="SP",
    )
    # Mesmo PDF oficial em outro site (deve deduplicar SEM chamar Gemini)
    item_site_b_pdf = RawEditalItem(
        source_name="site_b",
        source_url="https://siteb.com.br/edital-trf2?utm_source=social",
        pdf_url="http://www.cdn.cebraspe.org.br/editais/trf2.pdf",
        titulo="Outro título qualquer TRF",
        raw_summary="Resumo diferente",
        uf_hint="SP",
    )
    # PDF ausente, mas mesmo concurso (sigla + UF + banca + datas + vagas) -> fuzzy match
    item_site_c_fuzzy = RawEditalItem(
        source_name="site_c",
        source_url="https://sitec.com.br/oportunidade-trf2-2026",
        pdf_url=None,
        titulo="Concurso TRF-2 Analista",
        raw_summary="10 vagas - Cebraspe",
        uf_hint="SP",
    )

    pipeline = MonitoringPipeline(
        adapters=[
            FakeAdapter([item_site_a], fonte_nome="site_a"),
            FakeAdapter([item_site_b_pdf], fonte_nome="site_b"),
            FakeAdapter([item_site_c_fuzzy], fonte_nome="site_c"),
        ],
        repo=repo,
        pdf_extractor=FakePdfExtractor(),
        ai_extractor=ai,
    )

    summary = await pipeline.run()
    assert len(repo.rows) == 1
    assert summary.runs[0].novos == 1
    assert summary.runs[1].duplicados == 1
    assert summary.runs[2].duplicados == 1
    assert len(repo.fonte_links) == 2
    assert repo.fonte_links[0]["match_reason"] == "canonical_pdf_url"
    assert repo.fonte_links[1]["match_reason"].startswith("fuzzy_match")
    # Site A chamou IA (1), Site B NÃO chamou IA (match PDF), Site C chamou IA (2)
    assert ai.extract_calls == 2

    # Na próxima execução, Site C já está em concurso_fontes -> pula Gemini totalmente!
    summary_repeat = await pipeline.run()
    assert ai.extract_calls == 2
    assert summary_repeat.runs[1].duplicados == 1
    assert summary_repeat.runs[2].duplicados == 1
    assert len(summary_repeat.events) == 0
