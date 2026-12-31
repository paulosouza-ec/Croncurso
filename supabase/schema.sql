-- ============================================================================
-- ConcursoWatch - Schema Inicial (PostgreSQL / Supabase Free Tier)
-- ============================================================================
-- Execute este script no SQL Editor do Supabase ou via Supabase CLI.
-- ============================================================================

-- Extensões úteis (já disponíveis no Supabase)
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- ============================================================================
-- 1. Tabela principal: concursos
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.concursos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_name TEXT NOT NULL,
    source_url TEXT NOT NULL UNIQUE,
    canonical_url TEXT,
    pdf_url TEXT,
    canonical_pdf_url TEXT,
    dedup_key TEXT,
    content_hash CHAR(64) NOT NULL,

    titulo TEXT NOT NULL,
    orgao TEXT NOT NULL,
    uf VARCHAR(10),
    esfera TEXT CHECK (esfera IN ('federal', 'estadual', 'municipal', 'distrital')),
    banca TEXT,
    status TEXT NOT NULL DEFAULT 'novo'
        CHECK (status IN ('novo', 'aberto', 'retificado', 'em_andamento', 'encerrado', 'suspenso', 'cancelado')),

    -- Dados estruturados extraídos via Gemini Structured Outputs
    cargos JSONB NOT NULL DEFAULT '[]'::jsonb,
    escolaridade TEXT[] NOT NULL DEFAULT '{}'::text[],
    remuneracao_min NUMERIC(12, 2),
    remuneracao_max NUMERIC(12, 2),
    remuneracao_texto TEXT,
    vagas_totais INTEGER CHECK (vagas_totais IS NULL OR vagas_totais >= 0),

    inscricao_inicio DATE,
    inscricao_fim DATE,
    data_prova DATE,

    confianca_extracao NUMERIC(3, 2)
        CHECK (confianca_extracao IS NULL OR (confianca_extracao >= 0 AND confianca_extracao <= 1)),
    resumo_ia TEXT,
    raw_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    -- Vetor de busca textual em português (mantido por trigger)
    search_vector TSVECTOR,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. Histórico de versões e retificações: concurso_versoes
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.concurso_versoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    concurso_id UUID NOT NULL REFERENCES public.concursos(id) ON DELETE CASCADE,
    versao INTEGER NOT NULL DEFAULT 1,
    content_hash CHAR(64) NOT NULL,
    tipo_evento TEXT NOT NULL
        CHECK (tipo_evento IN ('edital_inicial', 'retificacao', 'atualizacao')),
    resumo_mudancas TEXT,
    raw_diff_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    pdf_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (concurso_id, versao)
);

-- ============================================================================
-- 3. Perfis de interesse e alertas Telegram: alertas_usuarios
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.alertas_usuarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    nome_perfil TEXT NOT NULL,
    filtros JSONB NOT NULL DEFAULT '{}'::jsonb,
    telegram_chat_id TEXT NOT NULL,
    tipo_alerta TEXT NOT NULL DEFAULT 'imediato'
        CHECK (tipo_alerta IN ('imediato', 'digest_diario')),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    ultimo_envio_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. Observabilidade dos scrapers: scraper_runs
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.scraper_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fonte_nome TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('ok', 'erro', 'parcial')),
    itens_encontrados INTEGER NOT NULL DEFAULT 0,
    novos INTEGER NOT NULL DEFAULT 0,
    retificados INTEGER NOT NULL DEFAULT 0,
    duplicados INTEGER NOT NULL DEFAULT 0,
    erro_mensagem TEXT,
    duracao_ms INTEGER CHECK (duracao_ms IS NULL OR duracao_ms >= 0),
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ
);

-- Compatibilidade idempotente para bancos existentes antes da feature de fontes/dedup
ALTER TABLE public.concursos
    ADD COLUMN IF NOT EXISTS canonical_url TEXT,
    ADD COLUMN IF NOT EXISTS canonical_pdf_url TEXT,
    ADD COLUMN IF NOT EXISTS dedup_key TEXT;

ALTER TABLE public.scraper_runs
    ADD COLUMN IF NOT EXISTS duplicados INTEGER NOT NULL DEFAULT 0;

-- ============================================================================
-- 4b. Fontes customizadas de scraping: fontes_scraping
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.fontes_scraping (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    nome TEXT NOT NULL,
    url TEXT NOT NULL,
    canonical_url TEXT NOT NULL UNIQUE,
    tipo TEXT NOT NULL DEFAULT 'auto'
        CHECK (tipo IN ('auto', 'seletor_css')),
    css_card_selector TEXT,
    css_link_selector TEXT,
    css_titulo_selector TEXT,
    css_resumo_selector TEXT,
    css_uf_selector TEXT,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    ultimo_status TEXT CHECK (ultimo_status IS NULL OR ultimo_status IN ('ok', 'erro', 'parcial')),
    ultimo_erro TEXT,
    ultima_execucao_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4c. Vínculo de fontes secundárias (evita duplicidade cross-source): concurso_fontes
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.concurso_fontes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    concurso_id UUID NOT NULL REFERENCES public.concursos(id) ON DELETE CASCADE,
    source_name TEXT NOT NULL,
    source_url TEXT NOT NULL,
    canonical_url TEXT NOT NULL UNIQUE,
    pdf_url TEXT,
    canonical_pdf_url TEXT,
    match_reason TEXT NOT NULL DEFAULT 'fuzzy',
    match_score NUMERIC(4, 3),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Função SQL simples para normalizar URLs antigas no backfill (remove protocolo, www., fragmento e barra final; preserva query)
CREATE OR REPLACE FUNCTION public.normalize_url_basic(raw_url TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT NULLIF(
        regexp_replace(
            regexp_replace(
                regexp_replace(
                    lower(btrim(COALESCE(raw_url, ''))),
                    '^https?://(www\.)?',
                    ''
                ),
                '#.*$',
                ''
            ),
            '/+(\?|$)',
            '\1'
        ),
        ''
    );
$$;

-- Backfill seguro para concursos existentes sem canonical_url (evita conflito de índice único)
WITH ranked AS (
    SELECT
        id,
        public.normalize_url_basic(source_url) AS norm_url,
        ROW_NUMBER() OVER (
            PARTITION BY public.normalize_url_basic(source_url)
            ORDER BY created_at ASC, id ASC
        ) AS rn
    FROM public.concursos
    WHERE source_url IS NOT NULL
)
UPDATE public.concursos c
SET canonical_url = r.norm_url
FROM ranked r
WHERE c.id = r.id
  AND c.canonical_url IS NULL
  AND r.norm_url IS NOT NULL
  AND r.rn = 1
  AND NOT EXISTS (
      SELECT 1 FROM public.concursos c2 WHERE c2.canonical_url = r.norm_url
  );

UPDATE public.concursos
SET canonical_pdf_url = public.normalize_url_basic(pdf_url)
WHERE canonical_pdf_url IS NULL
  AND pdf_url IS NOT NULL;

-- ============================================================================
-- 5. Índices de performance e busca textual
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_concursos_uf ON public.concursos (uf);
CREATE INDEX IF NOT EXISTS idx_concursos_status ON public.concursos (status);
CREATE INDEX IF NOT EXISTS idx_concursos_banca ON public.concursos (banca);
CREATE INDEX IF NOT EXISTS idx_concursos_esfera ON public.concursos (esfera);
CREATE INDEX IF NOT EXISTS idx_concursos_updated_at ON public.concursos (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_concursos_escolaridade_gin ON public.concursos USING GIN (escolaridade);
CREATE INDEX IF NOT EXISTS idx_concursos_search_gin ON public.concursos USING GIN (search_vector);

CREATE INDEX IF NOT EXISTS idx_concurso_versoes_concurso_created
    ON public.concurso_versoes (concurso_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_alertas_usuarios_ativos
    ON public.alertas_usuarios (tipo_alerta, ativo)
    WHERE ativo = TRUE;

CREATE INDEX IF NOT EXISTS idx_scraper_runs_fonte_started
    ON public.scraper_runs (fonte_nome, started_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_concursos_canonical_url_uidx
    ON public.concursos (canonical_url)
    WHERE canonical_url IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_concursos_canonical_pdf_url
    ON public.concursos (canonical_pdf_url)
    WHERE canonical_pdf_url IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_concursos_dedup_key
    ON public.concursos (dedup_key)
    WHERE dedup_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fontes_scraping_ativo
    ON public.fontes_scraping (ativo, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_concurso_fontes_concurso_id
    ON public.concurso_fontes (concurso_id);

CREATE INDEX IF NOT EXISTS idx_concurso_fontes_canonical_pdf
    ON public.concurso_fontes (canonical_pdf_url)
    WHERE canonical_pdf_url IS NOT NULL;

-- ============================================================================
-- 6. Functions & Triggers (updated_at + Full-Text Search)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_concursos_updated_at ON public.concursos;
CREATE TRIGGER trg_concursos_updated_at
    BEFORE UPDATE ON public.concursos
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_alertas_usuarios_updated_at ON public.alertas_usuarios;
CREATE TRIGGER trg_alertas_usuarios_updated_at
    BEFORE UPDATE ON public.alertas_usuarios
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_fontes_scraping_updated_at ON public.fontes_scraping;
CREATE TRIGGER trg_fontes_scraping_updated_at
    BEFORE UPDATE ON public.fontes_scraping
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.extract_cargos_text(cargos_json JSONB)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT COALESCE(string_agg(COALESCE(elem->>'nome', ''), ' '), '')
    FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(cargos_json) = 'array' THEN cargos_json ELSE '[]'::jsonb END
    ) AS elem;
$$;

CREATE OR REPLACE FUNCTION public.concursos_update_search_vector()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.search_vector :=
        setweight(to_tsvector('portuguese', unaccent(COALESCE(NEW.titulo, ''))), 'A') ||
        setweight(to_tsvector('portuguese', unaccent(COALESCE(NEW.orgao, ''))), 'A') ||
        setweight(to_tsvector('portuguese', unaccent(COALESCE(NEW.banca, ''))), 'B') ||
        setweight(to_tsvector('portuguese', unaccent(public.extract_cargos_text(NEW.cargos))), 'B') ||
        setweight(to_tsvector('portuguese', unaccent(COALESCE(NEW.resumo_ia, ''))), 'C');
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_concursos_search_vector ON public.concursos;
CREATE TRIGGER trg_concursos_search_vector
    BEFORE INSERT OR UPDATE OF titulo, orgao, banca, cargos, resumo_ia
    ON public.concursos
    FOR EACH ROW
    EXECUTE FUNCTION public.concursos_update_search_vector();

-- Atualiza o search_vector de registros existentes caso falte indexação de cargos
UPDATE public.concursos
SET search_vector =
    setweight(to_tsvector('portuguese', unaccent(COALESCE(titulo, ''))), 'A') ||
    setweight(to_tsvector('portuguese', unaccent(COALESCE(orgao, ''))), 'A') ||
    setweight(to_tsvector('portuguese', unaccent(COALESCE(banca, ''))), 'B') ||
    setweight(to_tsvector('portuguese', unaccent(public.extract_cargos_text(cargos))), 'B') ||
    setweight(to_tsvector('portuguese', unaccent(COALESCE(resumo_ia, ''))), 'C')
WHERE search_vector IS DISTINCT FROM (
    setweight(to_tsvector('portuguese', unaccent(COALESCE(titulo, ''))), 'A') ||
    setweight(to_tsvector('portuguese', unaccent(COALESCE(orgao, ''))), 'A') ||
    setweight(to_tsvector('portuguese', unaccent(COALESCE(banca, ''))), 'B') ||
    setweight(to_tsvector('portuguese', unaccent(public.extract_cargos_text(cargos))), 'B') ||
    setweight(to_tsvector('portuguese', unaccent(COALESCE(resumo_ia, ''))), 'C')
);

-- ============================================================================
-- 7. Row Level Security (RLS)
-- ============================================================================
ALTER TABLE public.concursos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.concurso_versoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alertas_usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scraper_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fontes_scraping ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.concurso_fontes ENABLE ROW LEVEL SECURITY;

-- Leitura pública para o feed e painel de saúde (frontend usa anon key)
DROP POLICY IF EXISTS "Public read concursos" ON public.concursos;
CREATE POLICY "Public read concursos"
    ON public.concursos FOR SELECT
    USING (true);

DROP POLICY IF EXISTS "Public read concurso_versoes" ON public.concurso_versoes;
CREATE POLICY "Public read concurso_versoes"
    ON public.concurso_versoes FOR SELECT
    USING (true);

DROP POLICY IF EXISTS "Public read scraper_runs" ON public.scraper_runs;
CREATE POLICY "Public read scraper_runs"
    ON public.scraper_runs FOR SELECT
    USING (true);

DROP POLICY IF EXISTS "Public read concurso_fontes" ON public.concurso_fontes;
CREATE POLICY "Public read concurso_fontes"
    ON public.concurso_fontes FOR SELECT
    USING (true);

-- Fontes customizadas: todos podem visualizar para evitar cadastro repetido;
-- usuários autenticados podem adicionar e gerenciar as próprias fontes.
DROP POLICY IF EXISTS "Public read fontes_scraping" ON public.fontes_scraping;
CREATE POLICY "Public read fontes_scraping"
    ON public.fontes_scraping FOR SELECT
    USING (true);

DROP POLICY IF EXISTS "Authenticated users insert fontes_scraping" ON public.fontes_scraping;
CREATE POLICY "Authenticated users insert fontes_scraping"
    ON public.fontes_scraping FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own fontes_scraping" ON public.fontes_scraping;
CREATE POLICY "Users update own fontes_scraping"
    ON public.fontes_scraping FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own fontes_scraping" ON public.fontes_scraping;
CREATE POLICY "Users delete own fontes_scraping"
    ON public.fontes_scraping FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

-- Alertas: usuários autenticados gerenciam seus próprios perfis
DROP POLICY IF EXISTS "Users manage own alerts" ON public.alertas_usuarios;
CREATE POLICY "Users manage own alerts"
    ON public.alertas_usuarios FOR ALL
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 8. Checklist de Estudo do Candidato: candidato_concursos
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.candidato_concursos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    concurso_id UUID NOT NULL REFERENCES public.concursos(id) ON DELETE CASCADE,
    status_candidato TEXT NOT NULL DEFAULT 'vou_prestar'
        CHECK (status_candidato IN ('vou_prestar', 'isencao_solicitada', 'inscrito', 'estudando', 'realizado')),
    anotacoes TEXT DEFAULT '',
    checklist_estudo JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, concurso_id)
);

-- Garante compatibilidade para bancos já criados antes da coluna checklist_estudo
ALTER TABLE public.candidato_concursos
    ADD COLUMN IF NOT EXISTS checklist_estudo JSONB NOT NULL DEFAULT '[]'::jsonb;

DROP TRIGGER IF EXISTS trg_candidato_concursos_updated_at ON public.candidato_concursos;
CREATE TRIGGER trg_candidato_concursos_updated_at
    BEFORE UPDATE ON public.candidato_concursos
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.candidato_concursos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own study checklist" ON public.candidato_concursos;
CREATE POLICY "Users manage own study checklist"
    ON public.candidato_concursos FOR ALL
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);
