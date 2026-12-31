"""Repositório Supabase para concursos, histórico de versões e logs de scraper."""

from datetime import date, datetime, timedelta, timezone
from typing import Any

from supabase import Client, create_client

from concurso_watch.config import Settings
from concurso_watch.models import (
    EditalStructuredOutput,
    RawEditalItem,
    ScraperRunRecord,
)


class SupabaseRepository:
    """Camada de acesso a dados no Supabase usando service_role."""

    def __init__(self, settings: Settings) -> None:
        self._client: Client = create_client(
            settings.supabase_url,
            settings.supabase_service_role_key,
        )

    def get_by_source_url(self, source_url: str) -> dict[str, Any] | None:
        """Busca um concurso existente pela URL de origem."""
        resp = (
            self._client.table("concursos")
            .select("*")
            .eq("source_url", source_url)
            .limit(1)
            .execute()
        )
        rows = resp.data or []
        return rows[0] if rows else None

    def get_latest_version_number(self, concurso_id: str) -> int:
        """Retorna o número da última versão registrada para o concurso."""
        resp = (
            self._client.table("concurso_versoes")
            .select("versao")
            .eq("concurso_id", concurso_id)
            .order("versao", desc=True)
            .limit(1)
            .execute()
        )
        rows = resp.data or []
        return int(rows[0]["versao"]) if rows else 0

    def create_concurso(
        self,
        item: RawEditalItem,
        content_hash: str,
        extracted: EditalStructuredOutput,
    ) -> dict[str, Any]:
        """Insere um novo concurso e sua versão inicial (versao=1)."""
        payload = self._build_concurso_payload(item, content_hash, extracted, status_override="novo")
        resp = self._client.table("concursos").insert(payload).execute()
        created = resp.data[0]

        self._client.table("concurso_versoes").insert(
            {
                "concurso_id": created["id"],
                "versao": 1,
                "content_hash": content_hash,
                "tipo_evento": "edital_inicial",
                "resumo_mudancas": "Publicação inicial do edital.",
                "raw_diff_meta": {"titulo": item.titulo},
                "pdf_url": item.pdf_url,
            }
        ).execute()

        return created

    def update_retificacao(
        self,
        existing: dict[str, Any],
        item: RawEditalItem,
        new_hash: str,
        extracted: EditalStructuredOutput,
        resumo_mudancas: str,
        diff_meta: dict[str, Any],
    ) -> dict[str, Any]:
        """Atualiza o concurso como `retificado` e grava nova versão no histórico."""
        concurso_id = existing["id"]
        next_version = self.get_latest_version_number(concurso_id) + 1

        payload = self._build_concurso_payload(
            item, new_hash, extracted, status_override="retificado"
        )
        resp = (
            self._client.table("concursos")
            .update(payload)
            .eq("id", concurso_id)
            .execute()
        )
        updated = resp.data[0]

        self._client.table("concurso_versoes").insert(
            {
                "concurso_id": concurso_id,
                "versao": next_version,
                "content_hash": new_hash,
                "tipo_evento": "retificacao",
                "resumo_mudancas": resumo_mudancas,
                "raw_diff_meta": diff_meta,
                "pdf_url": item.pdf_url,
            }
        ).execute()

        return updated

    def record_scraper_run(self, run: ScraperRunRecord) -> None:
        """Persiste telemetria da execução do scraper em `scraper_runs`."""
        self._client.table("scraper_runs").insert(
            run.model_dump(mode="json")
        ).execute()

    def get_active_alerts(self) -> list[dict[str, Any]]:
        """Retorna todos os perfis de alerta ativos."""
        resp = (
            self._client.table("alertas_usuarios")
            .select("*")
            .eq("ativo", True)
            .execute()
        )
        return resp.data or []

    def mark_alert_sent(self, alert_id: str) -> None:
        """Atualiza o timestamp do último envio de alerta."""
        from datetime import datetime, timezone

        self._client.table("alertas_usuarios").update(
            {"ultimo_envio_at": datetime.now(timezone.utc).isoformat()}
        ).eq("id", alert_id).execute()

    def refresh_statuses_by_date(self, today: date | None = None) -> dict[str, int]:
        """Atualiza automaticamente status expirados com base nas datas (horário de Brasília)."""
        if today is None:
            today = datetime.now(timezone(timedelta(hours=-3))).date()
        today_iso = today.isoformat()

        # 1. Data da prova já passou -> encerrado (nunca sobrescreve suspenso/cancelado)
        encerrados_resp = (
            self._client.table("concursos")
            .update({"status": "encerrado"})
            .lt("data_prova", today_iso)
            .in_("status", ["novo", "aberto", "retificado", "em_andamento"])
            .execute()
        )
        encerrados_count = len(encerrados_resp.data or [])

        # 2. Inscrições encerradas (prova futura ou indefinida) -> em_andamento
        em_andamento_resp = (
            self._client.table("concursos")
            .update({"status": "em_andamento"})
            .lt("inscricao_fim", today_iso)
            .or_(f"data_prova.gte.{today_iso},data_prova.is.null")
            .in_("status", ["novo", "aberto", "retificado"])
            .execute()
        )
        em_andamento_count = len(em_andamento_resp.data or [])

        return {
            "encerrados": encerrados_count,
            "em_andamento": em_andamento_count,
        }

    def get_recent_concursos_since(self, since_iso: str) -> list[dict[str, Any]]:
        """Lista concursos atualizados desde `since_iso` para geração de digest diário."""
        resp = (
            self._client.table("concursos")
            .select("*")
            .gte("updated_at", since_iso)
            .order("updated_at", desc=True)
            .execute()
        )
        return resp.data or []

    @staticmethod
    def _build_concurso_payload(
        item: RawEditalItem,
        content_hash: str,
        extracted: EditalStructuredOutput,
        status_override: str | None = None,
    ) -> dict[str, Any]:
        return {
            "source_name": item.source_name,
            "source_url": item.source_url,
            "pdf_url": item.pdf_url,
            "content_hash": content_hash,
            "titulo": item.titulo,
            "orgao": extracted.orgao,
            "uf": extracted.uf or item.uf_hint,
            "esfera": extracted.esfera,
            "banca": extracted.banca or item.banca_hint,
            "status": status_override or extracted.status,
            "cargos": [c.model_dump(mode="json") for c in extracted.cargos],
            "escolaridade": extracted.escolaridade,
            "remuneracao_min": extracted.remuneracao_min,
            "remuneracao_max": extracted.remuneracao_max,
            "remuneracao_texto": extracted.remuneracao_texto,
            "vagas_totais": extracted.vagas_totais,
            "inscricao_inicio": (
                extracted.inscricao_inicio.isoformat() if extracted.inscricao_inicio else None
            ),
            "inscricao_fim": (
                extracted.inscricao_fim.isoformat() if extracted.inscricao_fim else None
            ),
            "data_prova": extracted.data_prova.isoformat() if extracted.data_prova else None,
            "confianca_extracao": extracted.confianca_extracao,
            "resumo_ia": extracted.resumo_ia,
            "raw_metadata": {"raw_summary": item.raw_summary},
        }
