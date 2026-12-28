from concurso_watch.pdf.extractor import PdfExtractor


def test_select_relevant_sections_prioritizes_edital_keywords() -> None:
    noise = ("Texto genérico de rodapé administrativo sem dados importantes.\n\n") * 20
    important = "DOS CARGOS E VAGAS: Analista de TI - 10 vagas - Remuneração R$ 12.000,00 - Nível Superior."
    full_text = f"EDITAL Nº 01/2026\n\n{noise}\n\n{important}"

    selected = PdfExtractor.select_relevant_sections(full_text, max_chars=400)

    assert "EDITAL Nº 01/2026" in selected
    assert "DOS CARGOS E VAGAS" in selected
    assert len(selected) <= 400
