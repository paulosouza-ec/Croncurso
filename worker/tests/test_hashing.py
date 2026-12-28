from concurso_watch.hashing import compute_content_hash, normalize_text


def test_normalize_text_ignores_whitespace_and_case() -> None:
    a = "  Edital   Nº 01/2026 \n  Tribunal  "
    b = "edital nº 01/2026 tribunal"
    assert normalize_text(a) == normalize_text(b)


def test_compute_content_hash_is_deterministic_and_64_chars() -> None:
    h1 = compute_content_hash("Concurso TRF", "10 vagas", "https://ex.com/a.pdf")
    h2 = compute_content_hash("  concurso   trf ", "10  vagas", "https://ex.com/a.pdf")
    h3 = compute_content_hash("Concurso TRF", "12 vagas", "https://ex.com/a.pdf")

    assert len(h1) == 64
    assert h1 == h2
    assert h1 != h3
