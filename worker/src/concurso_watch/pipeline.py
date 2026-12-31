"""Orquestrador do pipeline de coleta, detecção de mudanças por SHA-256 e extração com IA."""

import logging
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Protocol

from concurso_watch.dedup import (
    build_enrichment_patch,
    find_best_duplicate,
    normalize_url,
)
from concurso_watch.hashing import compute_content_hash
from concurso_watch.models import (
    EditalStructuredOutput,
    RawEditalItem,
    RetificacaoDiffOutput,
    ScraperRunRecord,
)
from concurso_watch.scrapers.base import ScraperAdapter

logger = logging.getLogger(__name__)


class RepositoryProtocol(Protocol):
    def get_by_source_url(self, source_url: str) -> dict[str, Any] | None: ...
    def get_by_canonical_url(
        self, canonical_url: str
    ) -> tuple[dict[str, Any], bool] | None: ...
    def get_by_canonical_pdf_url(self, canonical_pdf_url: str) -> dict[str, Any] | None: ...
    def get_dedup_candidates(self, uf: str | None = None) -> list[dict[str, Any]]: ...
    def link_concurso_fonte(
        self,
        concurso_id: str,
        item: RawEditalItem,
        canonical_url: str,
        canonical_pdf_url: str | None,
        match_reason: str,
        match_score: float,
    ) -> None: ...
    def enrich_concurso(self, concurso_id: str, patch: dict[str, Any]) -> None: ...
    def create_concurso(
        self, item: RawEditalItem, content_hash: str, extracted: EditalStructuredOutput
    ) -> dict[str, Any]: ...
    def update_retificacao(
        self,
        existing: dict[str, Any],
        item: RawEditalItem,
        new_hash: str,
        extracted: EditalStructuredOutput,
        resumo_mudancas: str,
        diff_meta: dict[str, Any],
    ) -> dict[str, Any]: ...
    def record_scraper_run(self, run: ScraperRunRecord) -> None: ...
    def update_fonte_status(
        self, fonte_id: str, status: str, erro_mensagem: str | None
    ) -> None: ...


class PdfExtractorProtocol(Protocol):
    async def download_and_extract(self, pdf_url: str, max_chars: int = 18000) -> str: ...


class AiExtractorProtocol(Protocol):
    def extract_edital(
        self, item: RawEditalItem, document_text: str
    ) -> EditalStructuredOutput: ...
    def summarize_retificacao(
        self, previous_summary: str, new_summary: str
    ) -> RetificacaoDiffOutput: ...


@dataclass
class PipelineEvent:
    """Evento gerado para notificação posterior (Fase 3: Telegram)."""

    event_type: str  # "novo" | "retificacao"
    concurso: dict[str, Any]
    resumo_mudancas: str | None = None


@dataclass
class _ItemOutcome:
    status: str  # "novo" | "retificacao" | "duplicado" | "inalterado"
    event: PipelineEvent | None = None


@dataclass
class PipelineSummary:
    """Resumo agregado da execução do pipeline."""

    runs: list[ScraperRunRecord] = field(default_factory=list)
    events: list[PipelineEvent] = field(default_factory=list)


class MonitoringPipeline:
    """Executa adapters, deduplica cross-source e aciona IA apenas quando necessário."""

    def __init__(
        self,
        adapters: list[ScraperAdapter],
        repo: RepositoryProtocol,
        pdf_extractor: PdfExtractorProtocol,
        ai_extractor: AiExtractorProtocol,
    ) -> None:
        self._adapters = adapters
        self._repo = repo
        self._pdf = pdf_extractor
        self._ai = ai_extractor

    async def run(self) -> PipelineSummary:
        summary = PipelineSummary()

        for adapter in self._adapters:
            started_at = datetime.now(timezone.utc)
            t0 = time.monotonic()
            novos = 0
            retificados = 0
            duplicados = 0
            itens_encontrados = 0
            status = "ok"
            erro_mensagem: str | None = None

            try:
                items = await adapter.fetch_editais()
                itens_encontrados = len(items)

                for item in items:
                    try:
                        outcome = await self._process_item(item)
                        if outcome.status == "novo":
                            novos += 1
                        elif outcome.status == "retificacao":
                            retificados += 1
                        elif outcome.status == "duplicado":
                            duplicados += 1
                        if outcome.event is not None:
                            summary.events.append(outcome.event)
                    except Exception as item_exc:
                        status = "parcial"
                        logger.exception(
                            "Falha ao processar item",
                            extra={"extra_fields": {"url": item.source_url, "erro": str(item_exc)}},
                        )

            except Exception as exc:
                status = "erro"
                erro_mensagem = str(exc)
                logger.exception(
                    "Falha na execução do adapter",
                    extra={"extra_fields": {"fonte": adapter.fonte_nome, "erro": erro_mensagem}},
                )

            finished_at = datetime.now(timezone.utc)
            duracao_ms = int((time.monotonic() - t0) * 1000)

            run_record = ScraperRunRecord(
                fonte_nome=adapter.fonte_nome,
                status=status,  # type: ignore[arg-type]
                itens_encontrados=itens_encontrados,
                novos=novos,
                retificados=retificados,
                duplicados=duplicados,
                erro_mensagem=erro_mensagem,
                duracao_ms=duracao_ms,
                started_at=started_at,
                finished_at=finished_at,
            )
            self._repo.record_scraper_run(run_record)
            fonte_meta = getattr(adapter, "fonte", None)
            fonte_id = getattr(fonte_meta, "id", None)
            if fonte_id:
                try:
                    self._repo.update_fonte_status(fonte_id, status, erro_mensagem)
                except Exception:
                    logger.warning(
                        "Não foi possível atualizar status da fonte customizada",
                        extra={"extra_fields": {"fonte_id": fonte_id}},
                    )
            summary.runs.append(run_record)

        return summary

    async def _process_item(self, item: RawEditalItem) -> _ItemOutcome:
        """Processa um edital com 3 camadas de deduplicação antes de criar novo registro."""
        content_hash = compute_content_hash(item.titulo, item.raw_summary, item.pdf_url)
        canonical_url = normalize_url(item.source_url) or item.source_url.strip().lower()
        canonical_pdf_url = normalize_url(item.pdf_url)

        # Camada 1: URL canônica já cadastrada (primária em concursos ou alias em concurso_fontes)
        existing: dict[str, Any] | None = None
        is_alias = False
        url_lookup = self._repo.get_by_canonical_url(canonical_url)
        if url_lookup is not None:
            existing, is_alias = url_lookup
        else:
            existing = self._repo.get_by_source_url(item.source_url)

        if existing and is_alias:
            logger.debug(
                "Edital já vinculado como fonte secundária, pulando extração IA",
                extra={"extra_fields": {"url": item.source_url, "concurso_id": existing.get("id")}},
            )
            return _ItemOutcome(status="duplicado")

        if existing and existing.get("content_hash") == content_hash:
            logger.debug(
                "Edital inalterado (hash idêntico), pulando extração IA",
                extra={"extra_fields": {"url": item.source_url}},
            )
            return _ItemOutcome(status="inalterado")

        # Camada 2: Mesmo PDF oficial já conhecido em outra fonte (zero custo de IA)
        if existing is None and canonical_pdf_url:
            pdf_match = self._repo.get_by_canonical_pdf_url(canonical_pdf_url)
            if pdf_match is not None:
                self._repo.link_concurso_fonte(
                    concurso_id=pdf_match["id"],
                    item=item,
                    canonical_url=canonical_url,
                    canonical_pdf_url=canonical_pdf_url,
                    match_reason="canonical_pdf_url",
                    match_score=1.0,
                )
                logger.info(
                    "Duplicidade evitada via PDF oficial idêntico",
                    extra={
                        "extra_fields": {
                            "concurso_id": pdf_match.get("id"),
                            "source_url": item.source_url,
                            "pdf_url": item.pdf_url,
                        }
                    },
                )
                return _ItemOutcome(status="duplicado")

        # Apenas novos candidatos ou retificações consomem extração de PDF + tokens Gemini
        document_text = item.raw_summary
        if item.pdf_url:
            try:
                pdf_text = await self._pdf.download_and_extract(item.pdf_url)
                if pdf_text.strip():
                    document_text = pdf_text
            except Exception as pdf_exc:
                logger.warning(
                    "Falha ao baixar/extrair PDF, usando resumo da página",
                    extra={"extra_fields": {"pdf_url": item.pdf_url, "erro": str(pdf_exc)}},
                )

        extracted = self._ai.extract_edital(item, document_text)

        if existing is None:
            # Camada 3: Deduplicação semântica/multi-sinal cross-source
            candidates = self._repo.get_dedup_candidates(uf=extracted.uf or item.uf_hint)
            match = find_best_duplicate(item, extracted, candidates)
            if match is not None:
                enrichment = build_enrichment_patch(match.existing, item, extracted)
                if enrichment:
                    self._repo.enrich_concurso(match.existing["id"], enrichment)
                self._repo.link_concurso_fonte(
                    concurso_id=match.existing["id"],
                    item=item,
                    canonical_url=canonical_url,
                    canonical_pdf_url=canonical_pdf_url,
                    match_reason=match.reason,
                    match_score=match.score,
                )
                logger.info(
                    "Duplicidade evitada via match multi-sinal",
                    extra={
                        "extra_fields": {
                            "concurso_id": match.existing.get("id"),
                            "source_name": item.source_name,
                            "source_url": item.source_url,
                            "reason": match.reason,
                            "score": match.score,
                        }
                    },
                )
                return _ItemOutcome(status="duplicado")

            created = self._repo.create_concurso(item, content_hash, extracted)
            logger.info(
                "Novo concurso registrado",
                extra={"extra_fields": {"id": created.get("id"), "titulo": item.titulo}},
            )
            return _ItemOutcome(
                status="novo",
                event=PipelineEvent(event_type="novo", concurso=created),
            )

        previous_summary = existing.get("resumo_ia") or ""
        diff = self._ai.summarize_retificacao(previous_summary, extracted.resumo_ia)
        diff_meta = {
            "campos_afetados": diff.campos_afetados,
            "impacto": diff.impacto,
            "hash_anterior": existing.get("content_hash"),
        }
        updated = self._repo.update_retificacao(
            existing=existing,
            item=item,
            new_hash=content_hash,
            extracted=extracted,
            resumo_mudancas=diff.resumo_mudancas,
            diff_meta=diff_meta,
        )
        logger.info(
            "Retificação registrada",
            extra={"extra_fields": {"id": updated.get("id"), "titulo": item.titulo}},
        )
        return _ItemOutcome(
            status="retificacao",
            event=PipelineEvent(
                event_type="retificacao",
                concurso=updated,
                resumo_mudancas=diff.resumo_mudancas,
            ),
        )
