"""Utilitários de normalização de texto e geração de hash SHA-256."""

import hashlib
import re
import unicodedata


def normalize_text(text: str) -> str:
    """Normaliza espaços, quebras de linha e forma Unicode para hash determinístico."""
    normalized = unicodedata.normalize("NFKC", text or "")
    normalized = re.sub(r"\s+", " ", normalized).strip().lower()
    return normalized


def compute_content_hash(*parts: str | None) -> str:
    """Gera hash SHA-256 (64 chars hex) a partir das partes normalizadas do edital."""
    joined = "|".join(normalize_text(p or "") for p in parts)
    return hashlib.sha256(joined.encode("utf-8")).hexdigest()
