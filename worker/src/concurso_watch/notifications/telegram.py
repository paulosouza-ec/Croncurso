"""Notificador Telegram com matching de perfis de interesse e suporte a digest diário."""

import html
import logging
from datetime import datetime, timezone
from typing import Any

import httpx
from tenacity import (
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

from concurso_watch.config import Settings
from concurso_watch.pipeline import PipelineEvent

logger = logging.getLogger(__name__)


def matches_alert_filters(concurso: dict[str, Any], filtros: dict[str, Any]) -> bool:
    """Verifica se um concurso atende aos critérios JSONB de um perfil de alerta."""
    if not filtros:
        return True

    ufs = [u.upper() for u in filtros.get("ufs", []) if u]
    if ufs:
        concurso_uf = (concurso.get("uf") or "").upper()
        if concurso_uf not in ufs and concurso_uf != "BR":
            return False

    esferas = [e.lower() for e in filtros.get("esferas", []) if e]
    if esferas:
        if (concurso.get("esfera") or "").lower() not in esferas:
            return False

    bancas = [b.lower() for b in filtros.get("bancas", []) if b]
    if bancas:
        concurso_banca = (concurso.get("banca") or "").lower()
        if not any(b in concurso_banca for b in bancas):
            return False

    escolaridades = {e.lower() for e in filtros.get("escolaridade", []) if e}
    if escolaridades:
        concurso_esc = {e.lower() for e in (concurso.get("escolaridade") or [])}
        if not (escolaridades & concurso_esc):
            return False

    salario_min = filtros.get("salario_min")
    if salario_min is not None:
        rem_max = concurso.get("remuneracao_max") or concurso.get("remuneracao_min")
        if rem_max is None or float(rem_max) < float(salario_min):
            return False

    keywords = [k.lower() for k in filtros.get("palavras_chave", []) if k]
    if keywords:
        searchable = " ".join(
            [
                str(concurso.get("titulo") or ""),
                str(concurso.get("orgao") or ""),
                str(concurso.get("resumo_ia") or ""),
                str(concurso.get("cargos") or ""),
            ]
        ).lower()
        if not any(kw in searchable for kw in keywords):
            return False

    return True


def format_event_message(event: PipelineEvent) -> str:
    """Formata mensagem HTML segura para envio no Telegram."""
    c = event.concurso
    is_ret = event.event_type == "retificacao"
    badge = "🔄 <b>RETIFICAÇÃO DE EDITAL</b>" if is_ret else "📢 <b>NOVO CONCURSO DETECTADO</b>"

    titulo = html.escape(str(c.get("titulo") or "Concurso Público"))
    orgao = html.escape(str(c.get("orgao") or "Não informado"))
    uf = html.escape(str(c.get("uf") or "N/I"))
    banca = html.escape(str(c.get("banca") or "A definir"))
    vagas = c.get("vagas_totais")
    vagas_str = str(vagas) if vagas is not None else "N/I"
    rem_str = html.escape(str(c.get("remuneracao_texto") or "Consultar edital"))
    insc_fim = html.escape(str(c.get("inscricao_fim") or "Consultar edital"))
    resumo = html.escape(str(c.get("resumo_ia") or ""))
    source_url = html.escape(str(c.get("source_url") or ""))
    pdf_url = c.get("pdf_url")

    lines = [
        badge,
        "",
        f"<b>{titulo}</b>",
        f"🏛 <b>Órgão:</b> {orgao} ({uf})",
        f"📝 <b>Banca:</b> {banca}",
        f"👥 <b>Vagas:</b> {vagas_str} | 💰 <b>Remuneração:</b> {rem_str}",
        f"📅 <b>Inscrições até:</b> {insc_fim}",
    ]

    if is_ret and event.resumo_mudancas:
        mudancas = html.escape(event.resumo_mudancas)
        lines.extend(["", f"⚠️ <b>O que mudou:</b> {mudancas}"])
    elif resumo:
        lines.extend(["", f"ℹ️ {resumo}"])

    links = [f'<a href="{source_url}">Página Oficial</a>']
    if pdf_url:
        links.append(f'<a href="{html.escape(str(pdf_url))}">Edital PDF</a>')
    lines.extend(["", "🔗 " + " | ".join(links)])

    return "\n".join(lines)


def format_digest_message(nome_perfil: str, concursos: list[dict[str, Any]]) -> str:
    """Formata resumo diário (digest) agrupando concursos compatíveis."""
    header = f"🗞 <b>Digest Diário — {html.escape(nome_perfil)}</b>\n<i>{len(concursos)} oportunidade(s) nas últimas 24h</i>\n"
    items: list[str] = []
    for c in concursos[:15]:
        titulo = html.escape(str(c.get("titulo") or "Concurso"))
        uf = html.escape(str(c.get("uf") or "N/I"))
        status = html.escape(str(c.get("status") or "novo").upper())
        url = html.escape(str(c.get("source_url") or ""))
        items.append(f'• [{status}] <b>{titulo}</b> ({uf}) — <a href="{url}">Abrir</a>')
    return header + "\n" + "\n".join(items)


def format_scraper_issues_message(runs: list[Any]) -> str:
    """Formata alerta administrativo quando um ou mais scrapers falham ou ficam parciais."""
    lines = [
        "⚠️ <b>ALERTA DE SAÚDE DOS SCRAPERS</b>",
        f"<i>{len(runs)} fonte(s) com falha ou execução parcial</i>",
        "",
    ]
    for run in runs:
        fonte = html.escape(str(getattr(run, "fonte_nome", "desconhecida")))
        status = html.escape(str(getattr(run, "status", "erro")).upper())
        encontrados = getattr(run, "itens_encontrados", 0)
        novos = getattr(run, "novos", 0)
        retificados = getattr(run, "retificados", 0)
        erro = getattr(run, "erro_mensagem", None)

        lines.append(
            f"• <b>{fonte}</b> — [{status}] "
            f"(encontrados: {encontrados}, novos: {novos}, retificados: {retificados})"
        )
        if erro:
            lines.append(f"  <code>{html.escape(str(erro)[:400])}</code>")

    return "\n".join(lines)


class TelegramNotifier:
    """Cliente assíncrono para envio de alertas via Telegram Bot API."""

    def __init__(self, settings: Settings) -> None:
        self._token = settings.telegram_bot_token
        self._admin_chat_id = (settings.telegram_admin_chat_id or "").strip()
        self._timeout = settings.scraper_request_timeout_sec

    @property
    def is_configured(self) -> bool:
        return bool(self._token and self._token.strip())

    @property
    def has_admin_chat(self) -> bool:
        return self.is_configured and bool(self._admin_chat_id)

    async def send_message(self, chat_id: str, text: str) -> None:
        """Envia mensagem HTML para um chat_id do Telegram com retry exponencial."""
        if not self.is_configured:
            logger.warning("TELEGRAM_BOT_TOKEN não configurado; envio ignorado.")
            return

        url = f"https://api.telegram.org/bot{self._token}/sendMessage"
        payload = {
            "chat_id": chat_id,
            "text": text,
            "parse_mode": "HTML",
            "disable_web_page_preview": True,
        }

        @retry(
            retry=retry_if_exception_type((httpx.TimeoutException, httpx.TransportError, httpx.HTTPStatusError)),
            stop=stop_after_attempt(3),
            wait=wait_exponential(multiplier=1, min=2, max=10),
            reraise=True,
        )
        async def _post() -> None:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(url, json=payload)
                resp.raise_for_status()

        await _post()

    async def dispatch_immediate_alerts(
        self,
        events: list[PipelineEvent],
        alerts: list[dict[str, Any]],
        mark_sent_cb: Any | None = None,
    ) -> int:
        """Envia alertas imediatos para todos os perfis compatíveis com cada evento."""
        if not events or not alerts or not self.is_configured:
            return 0

        sent_count = 0
        for alert in alerts:
            if alert.get("tipo_alerta") != "imediato" or not alert.get("ativo", True):
                continue

            filtros = alert.get("filtros") or {}
            chat_id = str(alert.get("telegram_chat_id") or "").strip()
            if not chat_id:
                continue

            matched_any = False
            for event in events:
                if matches_alert_filters(event.concurso, filtros):
                    msg = format_event_message(event)
                    try:
                        await self.send_message(chat_id, msg)
                        sent_count += 1
                        matched_any = True
                    except Exception as exc:
                        logger.exception(
                            "Erro ao enviar alerta Telegram",
                            extra={"extra_fields": {"alert_id": alert.get("id"), "erro": str(exc)}},
                        )

            if matched_any and mark_sent_cb and alert.get("id"):
                mark_sent_cb(alert["id"])

        return sent_count

    async def notify_admin_scraper_issues(self, runs: list[Any]) -> bool:
        """Envia alerta ao TELEGRAM_ADMIN_CHAT_ID quando algum scraper falha ou termina parcial."""
        issues = [r for r in runs if getattr(r, "status", None) in ("erro", "parcial")]
        if not issues or not self.has_admin_chat:
            return False

        msg = format_scraper_issues_message(issues)
        try:
            await self.send_message(self._admin_chat_id, msg)
            return True
        except Exception as exc:
            logger.exception(
                "Erro ao enviar alerta administrativo de falha de scraper",
                extra={"extra_fields": {"erro": str(exc)}},
            )
            return False

    async def dispatch_daily_digest(
        self,
        recent_concursos: list[dict[str, Any]],
        alerts: list[dict[str, Any]],
        mark_sent_cb: Any | None = None,
    ) -> int:
        """Envia digest diário para usuários inscritos em `digest_diario`."""
        if not recent_concursos or not alerts or not self.is_configured:
            return 0

        sent_count = 0
        now_utc = datetime.now(timezone.utc)

        for alert in alerts:
            if alert.get("tipo_alerta") != "digest_diario" or not alert.get("ativo", True):
                continue

            # Evita enviar mais de um digest no mesmo dia UTC
            ultimo_envio = alert.get("ultimo_envio_at")
            if isinstance(ultimo_envio, str) and ultimo_envio[:10] == now_utc.date().isoformat():
                continue

            filtros = alert.get("filtros") or {}
            chat_id = str(alert.get("telegram_chat_id") or "").strip()
            if not chat_id:
                continue

            matched = [c for c in recent_concursos if matches_alert_filters(c, filtros)]
            if not matched:
                continue

            msg = format_digest_message(alert.get("nome_perfil") or "Seu Perfil", matched)
            try:
                await self.send_message(chat_id, msg)
                sent_count += 1
                if mark_sent_cb and alert.get("id"):
                    mark_sent_cb(alert["id"])
            except Exception as exc:
                logger.exception(
                    "Erro ao enviar digest diário Telegram",
                    extra={"extra_fields": {"alert_id": alert.get("id"), "erro": str(exc)}},
                )

        return sent_count
