"""Orquestrador do pipeline de coleta, detecção de mudanças por SHA-256 e extração com IA."""

import logging
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Protocol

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
class PipelineSummary:
    """Resumo agregado da execução do pipeline."""

    runs: list[ScraperRunRecord] = field(default_factory=list)
    events: list[PipelineEvent] = field(default_factory=list)


class MonitoringPipeline:
    """Executa adapters, compara hashes SHA-256 e aciona IA apenas quando há mudança."""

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
            itens_encontrados = 0
            status = "ok"
            erro_mensagem: str | None = None

            try:
                items = await adapter.fetch_editais()
                itens_encontrados = len(items)

                for item in items:
                    try:
                        event = await self._process_item(item)
                        if event is not None:
                            summary.events.append(event)
                            if event.event_type == "novo":
                                novos += 1
                            elif event.event_type == "retificacao":
                                retificados += 1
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
                erro_mensagem=erro_mensagem,
                duracao_ms=duracao_ms,
                started_at=started_at,
                finished_at=finished_at,
            )
            self._repo.record_scraper_run(run_record)
            summary.runs.append(run_record)

        return summary

    async def _process_item(self, item: RawEditalItem) -> PipelineEvent | None:
        """Processa um edital individual: ignora se hash igual, cria ou retifica se mudou."""
        content_hash = compute_content_hash(item.titulo, item.raw_summary, item.pdf_url)
        existing = self._repo.get_by_source_url(item.source_url)

        if existing and existing.get("content_hash") == content_hash:
            logger.debug(
                "Edital inalterado (hash idêntico), pulando extração IA",
                extra={"extra_fields": {"url": item.source_url}},
            )
            return None

        # Apenas novos editais ou retificações consomem extração de PDF + tokens Gemini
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
            created = self._repo.create_concurso(item, content_hash, extracted)
            logger.info(
                "Novo concurso registrado",
                extra={"extra_fields": {"id": created.get("id"), "titulo": item.titulo}},
            )
            return PipelineEvent(event_type="novo", concurso=created)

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
        return PipelineEvent(
            event_type="retificacao",
            concurso=updated,
            resumo_mudancas=diff.resumo_mudancas,
        )
