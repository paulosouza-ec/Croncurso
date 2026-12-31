from datetime import date

import pytest

from concurso_watch.dedup import (
    build_enrichment_patch,
    build_orgao_acronym,
    compute_dedup_key,
    compute_orgao_similarity,
    find_best_duplicate,
    normalize_url,
    validate_public_http_url,
)
from concurso_watch.models import CargoExtracao, EditalStructuredOutput, RawEditalItem


def test_normalize_url_removes_scheme_www_tracking_fragment_and_trailing_slash() -> None:
    u1 = "https://www.PCIConcursos.com.br/concursos/trf-2/?utm_source=tg&fbclid=abc&page=2#topo"
    u2 = "http://pciconcursos.com.br/concursos/trf-2?page=2"
    assert normalize_url(u1) == normalize_url(u2) == "pciconcursos.com.br/concursos/trf-2?page=2"


def test_normalize_url_preserves_meaningful_query_params_sorted() -> None:
    u1 = "https://banca.org.br/edital?b=2&a=1&utm_campaign=x"
    u2 = "https://banca.org.br/edital/?a=1&b=2"
    assert normalize_url(u1) == normalize_url(u2) == "banca.org.br/edital?a=1&b=2"


@pytest.mark.parametrize(
    "bad_url",
    [
        "file:///etc/passwd",
        "ftp://example.com/concursos",
        "http://localhost/admin",
        "http://127.0.0.1:8000/status",
        "http://169.254.169.254/latest/meta-data",
        "http://10.0.0.5/interno",
        "http://192.168.1.10/painel",
        "http://172.16.0.1/api",
        "http://meu-servidor.local/concursos",
    ],
)
def test_validate_public_http_url_blocks_unsafe_targets(bad_url: str) -> None:
    with pytest.raises(ValueError):
        validate_public_http_url(bad_url, resolve_dns=False)


def test_validate_public_http_url_allows_public_https() -> None:
    cleaned = validate_public_http_url("https://www.cebraspe.org.br/concursos/#abertos")
    assert cleaned == "https://www.cebraspe.org.br/concursos/"


def test_orgao_similarity_handles_acronyms_and_rejects_different_numbers() -> None:
    assert build_orgao_acronym("Tribunal Regional Federal da 2ª Região") == "trf2"
    assert compute_orgao_similarity("Tribunal Regional Federal da 2ª Região", "TRF-2") >= 0.88
    assert compute_orgao_similarity("TRF 2ª Região", "TRF 3ª Região") < 0.5


def test_compute_dedup_key() -> None:
    key = compute_dedup_key("Prefeitura Municipal de Campinas", "sp", date(2026, 5, 10))
    assert key == "prefeitura_campinas|SP|2026"


def test_find_best_duplicate_matches_cross_source_same_edital() -> None:
    existing = {
        "id": "conc-1",
        "source_name": "pci",
        "source_url": "https://www.pciconcursos.com.br/concursos/trf-2-regiao",
        "pdf_url": None,
        "canonical_pdf_url": None,
        "titulo": "TRF 2ª Região — Analista e Técnico Judiciário",
        "orgao": "Tribunal Regional Federal da 2ª Região",
        "uf": "RJ",
        "banca": "Instituto AOCP",
        "vagas_totais": 43,
        "inscricao_fim": "2026-05-25",
        "data_prova": "2026-07-12",
        "cargos": [{"nome": "Analista Judiciário TI"}],
    }
    item = RawEditalItem(
        source_name="outro_portal",
        source_url="https://outroportal.com.br/noticias/concurso-trf2-2026",
        pdf_url="https://cdn.institutoaocp.org.br/edital-trf2.pdf",
        titulo="Concurso TRF-2 abre 43 vagas para Analista e Técnico",
        uf_hint="RJ",
    )
    extracted = EditalStructuredOutput(
        orgao="TRF 2ª Região",
        uf="RJ",
        esfera="federal",
        banca="AOCP",
        status="aberto",
        cargos=[CargoExtracao(nome="Analista Judiciário TI", vagas=18)],
        escolaridade=["superior"],
        vagas_totais=43,
        inscricao_fim=date(2026, 5, 25),
        data_prova=date(2026, 7, 12),
        resumo_ia="Resumo do concurso TRF-2.",
        confianca_extracao=0.9,
    )

    match = find_best_duplicate(item, extracted, [existing])
    assert match is not None
    assert match.existing["id"] == "conc-1"
    assert match.score >= 0.78

    patch = build_enrichment_patch(existing, item, extracted)
    assert patch["pdf_url"] == "https://cdn.institutoaocp.org.br/edital-trf2.pdf"
    assert patch["canonical_pdf_url"] == "cdn.institutoaocp.org.br/edital-trf2.pdf"


def test_find_best_duplicate_does_not_merge_different_exams_same_orgao_and_uf() -> None:
    existing = {
        "id": "conc-saude",
        "titulo": "Prefeitura de Campinas — Médico e Enfermeiro (Saúde)",
        "orgao": "Prefeitura Municipal de Campinas",
        "uf": "SP",
        "banca": "Vunesp",
        "vagas_totais": 120,
        "inscricao_fim": "2026-03-10",
        "data_prova": "2026-04-20",
        "cargos": [{"nome": "Médico Clínico"}, {"nome": "Enfermeiro"}],
    }
    item = RawEditalItem(
        source_name="outro_portal",
        source_url="https://outroportal.com.br/campinas-educacao-2026",
        titulo="Prefeitura de Campinas abre concurso para Professores",
        uf_hint="SP",
    )
    extracted = EditalStructuredOutput(
        orgao="Prefeitura de Campinas",
        uf="SP",
        esfera="municipal",
        banca="FCC",
        status="aberto",
        cargos=[CargoExtracao(nome="Professor de Matemática", vagas=40)],
        escolaridade=["superior"],
        vagas_totais=40,
        inscricao_fim=date(2026, 8, 15),
        data_prova=date(2026, 10, 11),
        resumo_ia="Concurso para área de educação.",
        confianca_extracao=0.9,
    )

    assert find_best_duplicate(item, extracted, [existing]) is None
