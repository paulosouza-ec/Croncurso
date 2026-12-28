from concurso_watch.notifications.telegram import (
    format_digest_message,
    format_event_message,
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
