"""Cliente Gemini usando Google AI Studio (Free Tier) com Structured Outputs (Pydantic)."""

import logging

from google import genai
from google.genai import types

from concurso_watch.config import Settings
from concurso_watch.models import (
    DiscoveredEditaisOutput,
    EditalStructuredOutput,
    RawEditalItem,
    RetificacaoDiffOutput,
)

logger = logging.getLogger(__name__)

EXTRACTION_SYSTEM_PROMPT = (
    "Você é um analista especialista em editais de concursos públicos brasileiros. "
    "Extraia apenas fatos presentes no texto fornecido. Se algum campo não estiver explícito, "
    "retorne null. Calcule `confianca_extracao` entre 0.0 e 1.0 refletindo o quão completos "
    "e claros estão os dados no texto."
)

DIFF_SYSTEM_PROMPT = (
    "Você compara duas versões de um mesmo edital de concurso público brasileiro e resume "
    "de forma objetiva e clara o que mudou para o candidato (datas, vagas, requisitos, salários)."
)

DISCOVER_SYSTEM_PROMPT = (
    "Você recebe uma lista compacta de links de um portal brasileiro de concursos públicos. "
    "Selecione APENAS links que apontam para editais ou páginas específicas de concursos "
    "(ignore menus, categorias, login, política de privacidade, redes sociais e notícias vagas). "
    "Mantenha as URLs exatamente como fornecidas."
)


class GeminiExtractor:
    """Wrapper para extração estruturada e resumo semântico de retificações via Gemini."""

    def __init__(self, settings: Settings) -> None:
        self._client = genai.Client(api_key=settings.gemini_api_key)
        self._model = settings.gemini_model

    def extract_edital(self, item: RawEditalItem, document_text: str) -> EditalStructuredOutput:
        """Extrai campos estruturados do edital validados pelo schema Pydantic."""
        prompt = (
            f"Título coletado: {item.titulo}\n"
            f"UF sugerida: {item.uf_hint or 'não informada'}\n"
            f"Resumo da listagem: {item.raw_summary}\n\n"
            f"Texto relevante extraído:\n{document_text[:18000]}"
        )

        response = self._client.models.generate_content(
            model=self._model,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=EXTRACTION_SYSTEM_PROMPT,
                response_mime_type="application/json",
                response_schema=EditalStructuredOutput,
                temperature=0.1,
            ),
        )
        return EditalStructuredOutput.model_validate_json(response.text)

    def summarize_retificacao(
        self, previous_summary: str, new_summary: str
    ) -> RetificacaoDiffOutput:
        """Gera diff semântico explicando o que mudou entre versões do edital."""
        prompt = (
            f"=== VERSÃO ANTERIOR ===\n{previous_summary}\n\n"
            f"=== NOVA VERSÃO ===\n{new_summary}"
        )

        response = self._client.models.generate_content(
            model=self._model,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=DIFF_SYSTEM_PROMPT,
                response_mime_type="application/json",
                response_schema=RetificacaoDiffOutput,
                temperature=0.1,
            ),
        )
        return RetificacaoDiffOutput.model_validate_json(response.text)

    def discover_editais_from_links(
        self, source_name: str, source_url: str, candidate_links: list[dict[str, str]]
    ) -> DiscoveredEditaisOutput:
        """Seleciona links reais de concursos a partir de candidatos extraídos do HTML."""
        lines = [
            (
                f"- titulo: {lnk.get('text', '')[:160]} | url: {lnk.get('url', '')} | "
                f"ctx: {lnk.get('context', '')[:160]}"
            )
            for lnk in candidate_links[:80]
        ]
        prompt = (
            f"Portal: {source_name} ({source_url})\n"
            "Links candidatos:\n" + "\n".join(lines)
        )

        response = self._client.models.generate_content(
            model=self._model,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=DISCOVER_SYSTEM_PROMPT,
                response_mime_type="application/json",
                response_schema=DiscoveredEditaisOutput,
                temperature=0.0,
            ),
        )
        return DiscoveredEditaisOutput.model_validate_json(response.text)
