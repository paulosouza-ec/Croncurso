"""Motor de normalização de URL, proteção SSRF e deduplicação cross-source."""

from __future__ import annotations

import ipaddress
import re
import socket
import unicodedata
from dataclasses import dataclass
from datetime import date
from difflib import SequenceMatcher
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from concurso_watch.models import EditalStructuredOutput, RawEditalItem

# Parâmetros de rastreamento descartados na canonicalização da URL
_TRACKING_PARAM_PREFIXES = ("utm_", "mtm_", "pk_", "ga_")
_TRACKING_PARAMS = {
    "fbclid",
    "gclid",
    "gbraid",
    "wbraid",
    "msclkid",
    "mc_cid",
    "mc_eid",
    "ref",
    "ref_src",
    "source",
    "share",
}

# Stopwords e termos genéricos removidos ao comparar nomes de órgãos/títulos
_ORGAO_STOPWORDS = {
    "a",
    "ao",
    "aos",
    "as",
    "da",
    "das",
    "de",
    "do",
    "dos",
    "e",
    "em",
    "na",
    "nas",
    "no",
    "nos",
    "o",
    "os",
    "para",
    "por",
    "municipal",
    "publico",
    "publica",
    "governo",
    "estado",
    "municipio",
    "orgao",
    "concurso",
    "processo",
    "seletivo",
    "edital",
    "abertura",
    "simplificado",
}

_TITLE_STOPWORDS = _ORGAO_STOPWORDS | {
    "vaga",
    "vagas",
    "abre",
    "abertas",
    "aberto",
    "inscricoes",
    "inscricao",
    "nivel",
    "medio",
    "superior",
    "fundamental",
    "tecnico",
    "ate",
    "com",
    "salario",
    "remuneracao",
    "divulga",
    "publica",
    "lanca",
}

_ROMAN_TO_NUM = {
    "i": "1",
    "ii": "2",
    "iii": "3",
    "iv": "4",
    "v": "5",
    "vi": "6",
    "vii": "7",
    "viii": "8",
    "ix": "9",
    "x": "10",
}

_BLOCKED_HOSTNAMES = {"localhost", "localhost.localdomain", "metadata.google.internal"}


@dataclass(frozen=True)
class DeduplicationMatch:
    """Resultado de uma detecção de duplicidade entre o item coletado e um concurso existente."""

    existing: dict[str, Any]
    reason: str  # "canonical_url" | "canonical_pdf_url" | "fuzzy_match"
    score: float


def normalize_url(url: str | None) -> str | None:
    """Normaliza uma URL para deduplicação consistente entre diferentes fontes.

    Remove esquema (http/https), prefixo `www.`, fragmento (`#...`), parâmetros de
    rastreamento (utm_*, fbclid, etc.), ordena os query params restantes e remove
    barras finais do path.
    """
    if not url:
        return None
    raw = url.strip()
    if not raw:
        return None

    parsed = urlparse(raw)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        return None

    host = parsed.netloc.lower()
    if host.startswith("www."):
        host = host[4:]
    # Remove portas padrão explícitas
    if host.endswith(":80") and parsed.scheme.lower() == "http":
        host = host[:-3]
    elif host.endswith(":443") and parsed.scheme.lower() == "https":
        host = host[:-4]

    path = re.sub(r"/{2,}", "/", parsed.path or "")
    if path != "/":
        path = path.rstrip("/")
    else:
        path = ""

    filtered_params = [
        (k.lower(), v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=False)
        if k.lower() not in _TRACKING_PARAMS
        and not k.lower().startswith(_TRACKING_PARAM_PREFIXES)
    ]
    filtered_params.sort()
    query = urlencode(filtered_params)

    canonical = f"{host}{path}"
    if query:
        canonical = f"{canonical}?{query}"
    return canonical


def validate_public_http_url(url: str, resolve_dns: bool = False) -> str:
    """Valida que a URL é HTTP/HTTPS pública e não aponta para rede interna/loopback (anti-SSRF)."""
    raw = (url or "").strip()
    parsed = urlparse(raw)
    if parsed.scheme.lower() not in ("http", "https"):
        raise ValueError("Apenas URLs com protocolo http:// ou https:// são permitidas.")

    hostname = (parsed.hostname or "").strip().lower()
    if not hostname:
        raise ValueError("URL inválida: hostname ausente.")
    if hostname in _BLOCKED_HOSTNAMES or hostname.endswith(".local"):
        raise ValueError(f"Host bloqueado por segurança: {hostname}")

    # Rejeita literais de IP privados, loopback, link-local, reservados ou multicast
    is_ip_literal = False
    try:
        ip = ipaddress.ip_address(hostname)
        is_ip_literal = True
    except ValueError:
        ip = None

    if is_ip_literal and ip is not None:
        if not ip.is_global:
            raise ValueError(f"Endereço IP não público bloqueado: {hostname}")
    elif resolve_dns:
        try:
            infos = socket.getaddrinfo(hostname, None)
        except socket.gaierror as dns_exc:
            raise ValueError(f"Não foi possível resolver o host: {hostname}") from dns_exc
        for info in infos:
            addr_str = info[4][0]
            resolved_ip = ipaddress.ip_address(addr_str)
            if not resolved_ip.is_global:
                raise ValueError(
                    f"Host {hostname} resolve para IP não público ({addr_str})."
                )

    # Normaliza o esquema/host preservando o path/query originais
    cleaned = urlunparse(
        (
            parsed.scheme.lower(),
            parsed.netloc.lower(),
            parsed.path or "/",
            parsed.params,
            parsed.query,
            "",
        )
    )
    return cleaned


def strip_accents(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text or "")
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


def normalize_entity_text(text: str | None) -> str:
    """Remove acentos, pontuação e normaliza ordinais/espaços."""
    if not text:
        return ""
    cleaned = strip_accents(text).lower()
    # Normaliza "2ª", "2º", "2a" -> "2"
    cleaned = re.sub(r"\b(\d+)\s*[aoªº]\b", r"\1", cleaned)
    cleaned = re.sub(r"[^a-z0-9\s]", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def _tokenize_orgao(text: str | None) -> list[str]:
    norm = normalize_entity_text(text)
    tokens: list[str] = []
    for tok in norm.split():
        if tok in _ORGAO_STOPWORDS:
            continue
        tokens.append(_ROMAN_TO_NUM.get(tok, tok))
    return tokens


def _tokenize_title(text: str | None) -> set[str]:
    norm = normalize_entity_text(text)
    tokens: set[str] = set()
    for tok in norm.split():
        if len(tok) <= 1 and not tok.isdigit():
            continue
        if tok in _TITLE_STOPWORDS:
            continue
        tokens.add(_ROMAN_TO_NUM.get(tok, tok))
    return tokens


def build_orgao_acronym(orgao: str | None) -> str:
    """Gera sigla a partir do nome extenso do órgão (ex: TRF da 2ª Região -> 'trf2')."""
    tokens = _tokenize_orgao(orgao)
    if len(tokens) < 2:
        return ""
    alpha_tokens = [t for t in tokens if t.isalpha() and t not in {"regiao", "unidade", "secao"}]
    num_tokens = [t for t in tokens if t.isdigit()]
    if len(alpha_tokens) < 2:
        return ""
    acronym = "".join(t[0] for t in alpha_tokens)
    if num_tokens:
        return f"{acronym}{num_tokens[0]}"
    return acronym


def compute_dedup_key(
    orgao: str | None, uf: str | None, ref_date: date | None = None
) -> str | None:
    """Chave não-única de agrupamento/auditoria: `<orgao_norm>|<uf>|<ano>`."""
    orgao_tokens = _tokenize_orgao(orgao)
    if not orgao_tokens:
        return None
    uf_norm = (uf or "BR").strip().upper()[:2]
    year_str = str(ref_date.year) if ref_date else "nd"
    return f"{'_'.join(orgao_tokens)}|{uf_norm}|{year_str}"


def _parse_iso_date(value: Any) -> date | None:
    if isinstance(value, date):
        return value
    if not value or not isinstance(value, str):
        return None
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        return None


def _jaccard(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def compute_orgao_similarity(orgao_a: str | None, orgao_b: str | None) -> float:
    """Calcula similaridade (0.0 a 1.0) entre órgãos, considerando siglas e abreviações."""
    norm_a = " ".join(_tokenize_orgao(orgao_a))
    norm_b = " ".join(_tokenize_orgao(orgao_b))
    if not norm_a or not norm_b:
        return 0.0
    if norm_a == norm_b:
        return 1.0

    # Verifica equivalência por sigla (ex: "trf 2" vs "Tribunal Regional Federal da 2ª Região")
    compact_a = re.sub(r"[^a-z0-9]", "", norm_a)
    compact_b = re.sub(r"[^a-z0-9]", "", norm_b)
    acr_a = build_orgao_acronym(orgao_a)
    acr_b = build_orgao_acronym(orgao_b)
    # Também aceita sigla sem dígito caso ambos mencionem o mesmo dígito em outro trecho
    if (acr_a and acr_a == compact_b) or (acr_b and acr_b == compact_a):
        return 0.94
    if acr_a and compact_b.startswith(acr_a) and len(acr_a) >= 3:
        return 0.88
    if acr_b and compact_a.startswith(acr_b) and len(acr_b) >= 3:
        return 0.88
    # Caso especial: "trf 2" (tokens ['trf', '2']) vs acr 'trf2'
    if (acr_a and compact_b in {acr_a, f"{acr_a}regiao"}) or (
        acr_b and compact_a in {acr_b, f"{acr_b}regiao"}
    ):
        return 0.92

    tok_a = set(norm_a.split())
    tok_b = set(norm_b.split())
    jacc = _jaccard(tok_a, tok_b)
    ratio = SequenceMatcher(None, norm_a, norm_b).ratio()

    # Subconjunto forte (ex: "sefaz sp" dentro de "sefaz sp fazenda planejamento")
    nums_a = {t for t in tok_a if t.isdigit()}
    nums_b = {t for t in tok_b if t.isdigit()}
    if nums_a and nums_b and nums_a != nums_b:
        # Ex: TRF-2 vs TRF-3 nunca são o mesmo órgão
        return min(jacc, ratio) * 0.4

    return max(jacc, ratio)


def score_duplicate_candidate(
    item: RawEditalItem,
    extracted: EditalStructuredOutput,
    candidate: dict[str, Any],
) -> tuple[float, str]:
    """Calcula a pontuação de duplicidade (0.0 a 1.0) entre o edital e um candidato do banco."""
    cand_pdf = normalize_url(candidate.get("canonical_pdf_url") or candidate.get("pdf_url"))
    item_pdf = normalize_url(item.pdf_url)
    if cand_pdf and item_pdf and cand_pdf == item_pdf:
        return 1.0, "canonical_pdf_url"

    # UF conflitante (quando ambas são UFs específicas diferentes, ex: SP vs RJ) rejeita match
    uf_new = (extracted.uf or item.uf_hint or "").strip().upper()[:2]
    uf_cand = (candidate.get("uf") or "").strip().upper()[:2]
    if uf_new and uf_cand and uf_new != "BR" and uf_cand != "BR" and uf_new != uf_cand:
        return 0.0, "uf_conflict"

    orgao_sim = compute_orgao_similarity(extracted.orgao, candidate.get("orgao"))
    # Se o nome do órgão extraído veio genérico, também testa título contra órgão/título
    title_sim = _jaccard(
        _tokenize_title(item.titulo),
        _tokenize_title(candidate.get("titulo")),
    )

    if orgao_sim < 0.55 and title_sim < 0.65:
        return 0.0, "orgao_mismatch"

    score = 0.0
    signals: list[str] = []

    # Peso base do órgão (até 0.45)
    score += orgao_sim * 0.45
    if orgao_sim >= 0.85:
        signals.append("orgao")

    # UF igual (0.10)
    if uf_new and uf_cand and uf_new == uf_cand:
        score += 0.10
        signals.append("uf")

    # Banca organizadora (0.12)
    banca_new = normalize_entity_text(extracted.banca or item.banca_hint)
    banca_cand = normalize_entity_text(candidate.get("banca"))
    if banca_new and banca_cand:
        banca_sim = SequenceMatcher(None, banca_new, banca_cand).ratio()
        if banca_sim >= 0.8 or banca_new in banca_cand or banca_cand in banca_new:
            score += 0.12
            signals.append("banca")
        else:
            score -= 0.12

    # Datas de prova e término de inscrição (sinais muito fortes)
    prova_new = extracted.data_prova
    prova_cand = _parse_iso_date(candidate.get("data_prova"))
    if prova_new and prova_cand:
        diff_days = abs((prova_new - prova_cand).days)
        if diff_days == 0:
            score += 0.25
            signals.append("data_prova")
        elif diff_days <= 7:
            score += 0.12
            signals.append("data_prova_proxima")
        elif diff_days > 60:
            score -= 0.28

    insc_new = extracted.inscricao_fim
    insc_cand = _parse_iso_date(candidate.get("inscricao_fim"))
    if insc_new and insc_cand:
        diff_days = abs((insc_new - insc_cand).days)
        if diff_days == 0:
            score += 0.18
            signals.append("inscricao_fim")
        elif diff_days <= 14:
            score += 0.08
            signals.append("inscricao_fim_proxima")
        elif diff_days > 90:
            score -= 0.22

    # Vagas totais (0.10)
    vagas_new = extracted.vagas_totais
    vagas_cand = candidate.get("vagas_totais")
    if vagas_new is not None and vagas_cand is not None and vagas_new > 0:
        if vagas_new == vagas_cand:
            score += 0.10
            signals.append("vagas")
        elif abs(vagas_new - int(vagas_cand)) / max(vagas_new, int(vagas_cand)) <= 0.1:
            score += 0.04

    # Cargos / título (0.18) - ajuda a distinguir editais distintos do mesmo órgão no mesmo ano
    cargos_new = " ".join(c.nome for c in extracted.cargos)
    raw_cargos_cand = candidate.get("cargos") or []
    cargos_cand = " ".join(
        c.get("nome", "") for c in raw_cargos_cand if isinstance(c, dict)
    )
    cargo_tokens_new = _tokenize_title(f"{item.titulo} {cargos_new}")
    cargo_tokens_cand = _tokenize_title(f"{candidate.get('titulo') or ''} {cargos_cand}")
    cargo_sim = _jaccard(cargo_tokens_new, cargo_tokens_cand)
    score += cargo_sim * 0.18
    if cargo_sim >= 0.4:
        signals.append("cargos")

    # Sem nenhuma confirmação além do órgão, exige similaridade de título/cargos alta
    if not ({"data_prova", "inscricao_fim", "banca", "vagas"} & set(signals)):
        if cargo_sim < 0.45 and title_sim < 0.55:
            score = min(score, 0.65)

    final_score = max(0.0, min(1.0, round(score, 3)))
    reason = f"fuzzy_match:{'+'.join(signals)}" if signals else "fuzzy_match"
    return final_score, reason


def find_best_duplicate(
    item: RawEditalItem,
    extracted: EditalStructuredOutput,
    candidates: list[dict[str, Any]],
    threshold: float = 0.78,
) -> DeduplicationMatch | None:
    """Retorna o melhor candidato duplicado acima do threshold configurado."""
    best_match: DeduplicationMatch | None = None

    for candidate in candidates:
        score, reason = score_duplicate_candidate(item, extracted, candidate)
        if score >= threshold and (best_match is None or score > best_match.score):
            best_match = DeduplicationMatch(existing=candidate, reason=reason, score=score)

    return best_match


def build_enrichment_patch(
    existing: dict[str, Any],
    item: RawEditalItem,
    extracted: EditalStructuredOutput,
) -> dict[str, Any]:
    """Preenche apenas campos ausentes no registro principal usando dados da fonte secundária."""
    patch: dict[str, Any] = {}

    if not existing.get("pdf_url") and item.pdf_url:
        patch["pdf_url"] = item.pdf_url
        patch["canonical_pdf_url"] = normalize_url(item.pdf_url)

    scalar_candidates: dict[str, Any] = {
        "uf": extracted.uf or item.uf_hint,
        "esfera": extracted.esfera,
        "banca": extracted.banca or item.banca_hint,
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
    }
    for key, new_val in scalar_candidates.items():
        if existing.get(key) in (None, "") and new_val not in (None, ""):
            patch[key] = new_val

    if not existing.get("cargos") and extracted.cargos:
        patch["cargos"] = [c.model_dump(mode="json") for c in extracted.cargos]

    if not existing.get("escolaridade") and extracted.escolaridade:
        patch["escolaridade"] = extracted.escolaridade

    return patch
