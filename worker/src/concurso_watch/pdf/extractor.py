"""Extrator local de texto de editais PDF (pypdf + fallback pdfplumber) com filtro de seções."""

import io
import logging
import re

import pdfplumber
from pypdf import PdfReader

from concurso_watch.scrapers.base import ResilientHttpClient

logger = logging.getLogger(__name__)

RELEVANT_KEYWORDS = (
    "cargo",
    "cargos",
    "vaga",
    "vagas",
    "remuneração",
    "remuneracao",
    "salário",
    "salario",
    "vencimento",
    "inscrição",
    "inscricao",
    "inscrições",
    "inscricoes",
    "prova",
    "escolaridade",
    "requisito",
    "banca",
    "retificação",
    "retificacao",
    "cronograma",
)


class PdfExtractor:
    """Baixa e extrai texto de PDFs localmente antes de enviar apenas o essencial à IA."""

    def __init__(self, http_client: ResilientHttpClient) -> None:
        self._http = http_client

    async def download_and_extract(self, pdf_url: str, max_chars: int = 18000) -> str:
        """Baixa um PDF e retorna as seções mais relevantes limitadas a `max_chars`."""
        pdf_bytes = await self._http.get_bytes(pdf_url)
        full_text = self.extract_text_from_bytes(pdf_bytes)
        return self.select_relevant_sections(full_text, max_chars=max_chars)

    def extract_text_from_bytes(self, pdf_bytes: bytes) -> str:
        """Extrai texto usando pypdf e faz fallback para pdfplumber se necessário."""
        text = self._extract_with_pypdf(pdf_bytes)
        if len(text.strip()) < 200:
            logger.info("Fallback para pdfplumber devido a pouco texto extraído pelo pypdf")
            fallback = self._extract_with_pdfplumber(pdf_bytes)
            if len(fallback.strip()) > len(text.strip()):
                text = fallback
        return text

    @staticmethod
    def _extract_with_pypdf(pdf_bytes: bytes) -> str:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        pages: list[str] = []
        for idx, page in enumerate(reader.pages):
            page_text = page.extract_text() or ""
            if page_text.strip():
                pages.append(f"[PÁGINA {idx + 1}]\n{page_text}")
        return "\n\n".join(pages)

    @staticmethod
    def _extract_with_pdfplumber(pdf_bytes: bytes) -> str:
        pages: list[str] = []
        with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
            for idx, page in enumerate(pdf.pages):
                page_text = page.extract_text() or ""
                if page_text.strip():
                    pages.append(f"[PÁGINA {idx + 1}]\n{page_text}")
        return "\n\n".join(pages)

    @staticmethod
    def select_relevant_sections(full_text: str, max_chars: int = 18000) -> str:
        """Prioriza parágrafos/blocos com palavras-chave de edital para economizar tokens."""
        if len(full_text) <= max_chars:
            return full_text

        blocks = re.split(r"\n{2,}", full_text)
        scored_blocks: list[tuple[int, int, str]] = []

        for idx, block in enumerate(blocks):
            lowered = block.lower()
            score = sum(1 for kw in RELEVANT_KEYWORDS if kw in lowered)
            # Primeiros blocos (cabeçalho do edital) recebem bônus
            if idx < 5:
                score += 3
            scored_blocks.append((score, idx, block))

        # Seleciona blocos mais relevantes mantendo a ordem original de leitura
        scored_blocks.sort(key=lambda x: (-x[0], x[1]))
        selected: list[tuple[int, str]] = []
        total_len = 0

        for _, idx, block in scored_blocks:
            if total_len + len(block) + 2 > max_chars:
                continue
            selected.append((idx, block))
            total_len += len(block) + 2
            if total_len >= max_chars:
                break

        selected.sort(key=lambda x: x[0])
        return "\n\n".join(block for _, block in selected)
