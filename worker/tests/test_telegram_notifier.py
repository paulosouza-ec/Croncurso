from datetime import UTC, datetime

from concurso_watch.config import Settings
from concurso_watch.models import ScraperRunRecord
from concurso_watch.notifications.telegram import (
    TelegramNotifier,
    format_digest_message,
    format_event_message,
    format_scraper_issues_message,
    matches_alert_filters,
)
from concurso_watch.pipeline import PipelineEvent


def test_matches_alert_filters_combined() -> None:
    concurso = {
        "titulo": "Analista de Sistemas - TRF 3",
        "orgao": "Tribunal Regional Federal",
        "uf": "SP",
        "esfera": "federal",
        "banca": "FCC",
        "escolaridade": ["superior"],
        "remuneracao_max": 14000.0,
        "resumo_ia": "Vagas para TI e infraestrutura.",
    }

    assert matches_alert_filters(concurso, {}) is True
    assert matches_alert_filters(
        concurso,
        {
            "ufs": ["SP", "RJ"],
            "esferas": ["federal"],
            "escolaridade": ["superior"],
            "salario_min": 10000,
            "palavras_chave": ["ti"],
        },
    ) is True
    assert matches_alert_filters(concurso, {"ufs": ["MG"]}) is False
    assert matches_alert_filters(concurso, {"salario_min": 20000}) is False
    assert matches_alert_filters(concurso, {"escolaridade": ["medio"]}) is False


def test_format_event_message_escapes_html_and_shows_retificacao() -> None:
    event = PipelineEvent(
        event_type="retificacao",
        concurso={
            "titulo": "Edital <01/2026>",
            "orgao": "Ministério da Fazenda",
            "uf": "DF",
            "banca": "Cebraspe",
            "vagas_totais": 40,
            "remuneracao_texto": "R$ 15.000,00",
            "inscricao_fim": "2026-06-30",
            "source_url": "https://example.com/edital",
            "pdf_url": "https://example.com/edital.pdf",
        },
        resumo_mudancas="Prova adiada para 15/08.",
    )

    msg = format_event_message(event)
    assert "RETIFICAÇÃO DE EDITAL" in msg
    assert "Edital &lt;01/2026&gt;" in msg
    assert "Prova adiada para 15/08." in msg
    assert "Edital PDF" in msg


def test_format_digest_message_lists_concursos() -> None:
    msg = format_digest_message(
        "Área Fiscal",
        [
            {
                "titulo": "SEFAZ SP",
                "uf": "SP",
                "status": "novo",
                "source_url": "https://example.com/sefaz",
            }
        ],
    )
    assert "Digest Diário — Área Fiscal" in msg
    assert "SEFAZ SP" in msg


def _make_run(**kwargs: object) -> ScraperRunRecord:
    now = datetime.now(UTC)
    defaults: dict[str, object] = {
        "fonte_nome": "src",
        "status": "ok",
        "itens_encontrados": 0,
        "started_at": now,
        "finished_at": now,
    }
    defaults.update(kwargs)
    return ScraperRunRecord(**defaults)  # type: ignore[arg-type]


def test_format_scraper_issues_message_escapes_html() -> None:
    runs = [
        _make_run(
            fonte_nome="portal_<teste>",
            status="erro",
            itens_encontrados=0,
            erro_mensagem="HTTP 503 <unavailable>",
        ),
        _make_run(
            fonte_nome="banca_fgv",
            status="parcial",
            itens_encontrados=10,
            novos=2,
            retificados=1,
        ),
    ]

    msg = format_scraper_issues_message(runs)
    assert "ALERTA DE SAÚDE DOS SCRAPERS" in msg
    assert "portal_&lt;teste&gt;" in msg
    assert "HTTP 503 &lt;unavailable&gt;" in msg
    assert "banca_fgv" in msg
    assert "[PARCIAL]" in msg


async def test_notify_admin_scraper_issues_sends_only_on_failures() -> None:
    settings = Settings(
        SUPABASE_URL="https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY="service-key",
        GEMINI_API_KEY="gemini-key",
        TELEGRAM_BOT_TOKEN="123:abc",
        TELEGRAM_ADMIN_CHAT_ID="999888",
    )
    notifier = TelegramNotifier(settings)
    sent: list[tuple[str, str]] = []

    async def fake_send(chat_id: str, text: str) -> None:
        sent.append((chat_id, text))

    notifier.send_message = fake_send  # type: ignore[method-assign]

    # Execução apenas com ok -> não envia alerta
    assert await notifier.notify_admin_scraper_issues(
        [_make_run(fonte_nome="ok_src", status="ok", itens_encontrados=5)]
    ) is False
    assert sent == []

    # Execução com erro -> envia alerta ao chat admin
    assert await notifier.notify_admin_scraper_issues(
        [
            _make_run(fonte_nome="ok_src", status="ok", itens_encontrados=5),
            _make_run(
                fonte_nome="bad_src",
                status="erro",
                itens_encontrados=0,
                erro_mensagem="timeout",
            ),
        ]
    ) is True
    assert len(sent) == 1
    assert sent[0][0] == "999888"
    assert "bad_src" in sent[0][1]
    assert "ok_src" not in sent[0][1]


async def test_notify_admin_scraper_issues_skips_when_admin_chat_empty() -> None:
    settings = Settings(
        SUPABASE_URL="https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY="service-key",
        GEMINI_API_KEY="gemini-key",
        TELEGRAM_BOT_TOKEN="123:abc",
        TELEGRAM_ADMIN_CHAT_ID="",
    )
    notifier = TelegramNotifier(settings)
    assert await notifier.notify_admin_scraper_issues(
        [_make_run(fonte_nome="bad_src", status="erro")]
    ) is False
