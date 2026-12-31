"""Ponto de entrada CLI do worker de monitoramento e notificações."""

import argparse
import asyncio
import logging
from datetime import datetime, timedelta, timezone

from concurso_watch.ai.gemini_extractor import GeminiExtractor
from concurso_watch.config import get_settings
from concurso_watch.db.supabase_repo import SupabaseRepository
from concurso_watch.logging_config import setup_logging
from concurso_watch.notifications.telegram import TelegramNotifier
from concurso_watch.pdf.extractor import PdfExtractor
from concurso_watch.pipeline import MonitoringPipeline
from concurso_watch.scrapers.base import ResilientHttpClient
from concurso_watch.scrapers.registry import build_adapters

logger = logging.getLogger(__name__)


async def async_main(mode: str = "monitor") -> None:
    settings = get_settings()
    setup_logging(settings.log_level)

    repo = SupabaseRepository(settings)
    notifier = TelegramNotifier(settings)
    alerts = repo.get_active_alerts() if notifier.is_configured else []

    if mode in ("monitor", "all"):
        http_client = ResilientHttpClient(settings)
        pdf_extractor = PdfExtractor(http_client)
        ai_extractor = GeminiExtractor(settings)

        try:
            custom_fontes = repo.get_active_fontes_scraping()
        except Exception as exc:
            logger.warning(
                "Não foi possível carregar fontes customizadas; seguindo apenas com nativas",
                extra={"extra_fields": {"erro": str(exc)}},
            )
            custom_fontes = []

        adapters = build_adapters(
            http_client=http_client,
            custom_fontes=custom_fontes,
            ai_extractor=ai_extractor,
        )

        pipeline = MonitoringPipeline(
            adapters=adapters,
            repo=repo,
            pdf_extractor=pdf_extractor,
            ai_extractor=ai_extractor,
        )
        summary = await pipeline.run()

        sent_immediate = await notifier.dispatch_immediate_alerts(
            events=summary.events,
            alerts=alerts,
            mark_sent_cb=repo.mark_alert_sent,
        )
        admin_notified = await notifier.notify_admin_scraper_issues(summary.runs)
        logger.info(
            "Monitoramento concluído",
            extra={
                "extra_fields": {
                    "fontes_executadas": len(summary.runs),
                    "eventos_gerados": len(summary.events),
                    "alertas_telegram_enviados": sent_immediate,
                    "alerta_admin_enviado": admin_notified,
                }
            },
        )

    if mode in ("digest", "all"):
        since_iso = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
        recent = repo.get_recent_concursos_since(since_iso)
        sent_digest = await notifier.dispatch_daily_digest(
            recent_concursos=recent,
            alerts=alerts,
            mark_sent_cb=repo.mark_alert_sent,
        )
        logger.info(
            "Digest diário concluído",
            extra={"extra_fields": {"digests_enviados": sent_digest}},
        )

    if mode in ("monitor", "all"):
        status_updates = repo.refresh_statuses_by_date()
        logger.info(
            "Status atualizados por data",
            extra={"extra_fields": status_updates},
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="ConcursoWatch Worker")
    parser.add_argument(
        "--mode",
        choices=["monitor", "digest", "all"],
        default="monitor",
        help="Modo de execução: monitor (coleta+imediato), digest (resumo 24h) ou all",
    )
    args = parser.parse_args()
    asyncio.run(async_main(mode=args.mode))


if __name__ == "__main__":
    main()
