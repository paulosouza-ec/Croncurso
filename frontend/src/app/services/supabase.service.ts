import { Injectable, signal } from '@angular/core';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import {
  AlertaUsuario,
  CandidatoConcurso,
  ChecklistItem,
  Concurso,
  ConcursoFiltros,
  ConcursoFonte,
  ConcursoVersao,
  CreateFonteScrapingPayload,
  FonteScraping,
  ScraperRun,
  StatusCandidato,
} from '../models/concurso.model';

const DEMO_CONCURSOS: Concurso[] = [
  {
    id: 'demo-1',
    source_name: 'portal_concursos_exemplo',
    source_url: 'https://www.pciconcursos.com.br/concursos/trf-2-regiao',
    pdf_url: 'https://www.pciconcursos.com.br/arquivos/edital-trf2.pdf',
    content_hash: 'a1b2c3d4e5f60000111122223333444455556666777788889999aaaabbbbcccc',
    titulo: 'TRF 2ª Região — Analista e Técnico Judiciário (TI e Direito)',
    orgao: 'Tribunal Regional Federal da 2ª Região',
    uf: 'RJ',
    esfera: 'federal',
    banca: 'Instituto AOCP',
    status: 'retificado',
    cargos: [
      { nome: 'Analista Judiciário - TI', vagas: 18, escolaridade: 'superior', remuneracao: 13994.78 },
      { nome: 'Técnico Judiciário - Apoio Especializado', vagas: 25, escolaridade: 'superior', remuneracao: 8529.65 },
    ],
    escolaridade: ['superior'],
    remuneracao_min: 8529.65,
    remuneracao_max: 13994.78,
    remuneracao_texto: 'R$ 8.529,65 a R$ 13.994,78',
    vagas_totais: 43,
    inscricao_inicio: '2026-04-10',
    inscricao_fim: '2026-05-25',
    data_prova: '2026-07-12',
    confianca_extracao: 0.96,
    resumo_ia: 'Concurso federal para o TRF-2 com 43 vagas imediatas e cadastro reserva para áreas de Tecnologia da Informação e Direito.',
    created_at: '2026-12-26T10:00:00Z',
    updated_at: '2026-12-28T12:00:00Z',
  },
  {
    id: 'demo-2',
    source_name: 'portal_concursos_exemplo',
    source_url: 'https://www.pciconcursos.com.br/concursos/sefaz-sp',
    pdf_url: 'https://www.pciconcursos.com.br/arquivos/edital-sefaz-sp.pdf',
    content_hash: 'f6e5d4c3b2a10000111122223333444455556666777788889999aaaabbbbcccc',
    titulo: 'SEFAZ-SP — Auditor Fiscal da Receita Estadual',
    orgao: 'Secretaria da Fazenda e Planejamento de São Paulo',
    uf: 'SP',
    esfera: 'estadual',
    banca: 'FCC',
    status: 'novo',
    cargos: [
      { nome: 'Auditor Fiscal - Gestão Tributária', vagas: 120, escolaridade: 'superior', remuneracao: 21500.0 },
    ],
    escolaridade: ['superior'],
    remuneracao_min: 21500.0,
    remuneracao_max: 21500.0,
    remuneracao_texto: 'R$ 21.500,00 + produtividade',
    vagas_totais: 120,
    inscricao_inicio: '2026-05-02',
    inscricao_fim: '2026-06-05',
    data_prova: '2026-08-23',
    confianca_extracao: 0.92,
    resumo_ia: 'Edital estadual com 120 vagas para Auditor Fiscal em São Paulo, exigindo formação superior em qualquer área.',
    created_at: '2026-12-28T06:00:00Z',
    updated_at: '2026-12-28T06:00:00Z',
  },
  {
    id: 'demo-3',
    source_name: 'portal_concursos_exemplo',
    source_url: 'https://www.pciconcursos.com.br/concursos/banco-central-ti',
    pdf_url: 'https://www.pciconcursos.com.br/arquivos/edital-bcb.pdf',
    content_hash: '11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff',
    titulo: 'Banco Central do Brasil — Analista (Tecnologia da Informação)',
    orgao: 'Banco Central do Brasil',
    uf: 'DF',
    esfera: 'federal',
    banca: 'Cebraspe',
    status: 'aberto',
    cargos: [
      { nome: 'Analista - Ciência de Dados e IA', vagas: 50, escolaridade: 'superior', remuneracao: 20924.8 },
    ],
    escolaridade: ['superior'],
    remuneracao_min: 20924.8,
    remuneracao_max: 20924.8,
    remuneracao_texto: 'R$ 20.924,80',
    vagas_totais: 50,
    inscricao_inicio: '2026-04-01',
    inscricao_fim: '2026-05-15',
    data_prova: '2026-06-28',
    confianca_extracao: 0.88,
    resumo_ia: 'Seleção nacional com lotação em Brasília para especialistas em Ciência de Dados, Engenharia de Software e Segurança Cibernética.',
    created_at: '2026-12-25T14:00:00Z',
    updated_at: '2026-12-27T18:00:00Z',
  },
];

const DEMO_VERSOES: Record<string, ConcursoVersao[]> = {
  'demo-1': [
    {
      id: 'v-1',
      concurso_id: 'demo-1',
      versao: 1,
      content_hash: '0000111122223333444455556666777788889999aaaabbbbccccddddeeeeffff',
      tipo_evento: 'edital_inicial',
      resumo_mudancas: 'Publicação inicial do edital com inscrições até 10/05/2026.',
      raw_diff_meta: {},
      pdf_url: 'https://www.pciconcursos.com.br/arquivos/edital-trf2.pdf',
      created_at: '2026-12-26T10:00:00Z',
    },
    {
      id: 'v-2',
      concurso_id: 'demo-1',
      versao: 2,
      content_hash: 'a1b2c3d4e5f60000111122223333444455556666777788889999aaaabbbbcccc',
      tipo_evento: 'retificacao',
      resumo_mudancas: 'Prazo de inscrição prorrogado de 10/05 para 25/05/2026 e inclusão de 3 vagas imediatas para Analista de TI.',
      raw_diff_meta: { campos_afetados: ['inscricao_fim', 'vagas_totais'], impacto: 'alto' },
      pdf_url: 'https://www.pciconcursos.com.br/arquivos/edital-trf2-ret1.pdf',
      created_at: '2026-12-28T12:00:00Z',
    },
  ],
};

const DEMO_SCRAPER_RUNS: ScraperRun[] = [
  {
    id: 'run-1',
    fonte_nome: 'portal_concursos_exemplo',
    status: 'ok',
    itens_encontrados: 20,
    novos: 1,
    retificados: 1,
    duplicados: 18,
    erro_mensagem: null,
    duracao_ms: 2840,
    started_at: '2026-12-28T12:00:00Z',
    finished_at: '2026-12-28T12:00:03Z',
  },
  {
    id: 'run-2',
    fonte_nome: 'diario_oficial_uniao_exemplo',
    status: 'ok',
    itens_encontrados: 12,
    novos: 0,
    retificados: 0,
    duplicados: 4,
    erro_mensagem: null,
    duracao_ms: 1920,
    started_at: '2026-12-28T06:00:00Z',
    finished_at: '2026-12-28T06:00:02Z',
  },
];

const DEMO_CONCURSO_FONTES: Record<string, ConcursoFonte[]> = {
  'demo-1': [
    {
      id: 'cf-demo-1',
      concurso_id: 'demo-1',
      source_name: 'qconcursos_exemplo',
      source_url: 'https://www.qconcursos.com/concursos/trf-2-regiao-2026',
      canonical_url: 'qconcursos.com/concursos/trf-2-regiao-2026',
      pdf_url: 'https://www.pciconcursos.com.br/arquivos/edital-trf2.pdf',
      match_reason: 'canonical_pdf_url',
      match_score: 1.0,
      created_at: '2026-12-27T12:00:00Z',
    },
  ],
};

const DEMO_ALERTS_KEY = 'concursowatch_demo_alerts';
const DEMO_CHECKLIST_KEY = 'croncurso_demo_checklist';
const DEMO_FONTES_KEY = 'croncurso_demo_fontes_scraping';
const LOCAL_STUDY_TASKS_KEY = 'croncurso_study_tasks_v1';

const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'ref',
  'ref_src',
  'source',
  'share',
]);

function normalizeCanonicalUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  let host = parsed.hostname.toLowerCase();
  if (host.startsWith('www.')) {
    host = host.slice(4);
  }
  const port = parsed.port;
  const hostWithPort =
    port && !(parsed.protocol === 'http:' && port === '80') && !(parsed.protocol === 'https:' && port === '443')
      ? `${host}:${port}`
      : host;
  let path = parsed.pathname.replace(/\/{2,}/g, '/');
  if (path !== '/') {
    path = path.replace(/\/+$/, '');
  } else {
    path = '';
  }
  const params = Array.from(parsed.searchParams.entries())
    .map(([k, v]) => [k.toLowerCase(), v] as [string, string])
    .filter(
      ([k]) =>
        !TRACKING_PARAMS.has(k) &&
        !k.startsWith('utm_') &&
        !k.startsWith('mtm_') &&
        !k.startsWith('pk_') &&
        !k.startsWith('ga_')
    )
    .sort(([a], [b]) => a.localeCompare(b));
  const query = new URLSearchParams(params).toString();
  return query ? `${hostWithPort}${path}?${query}` : `${hostWithPort}${path}`;
}

@Injectable({ providedIn: 'root' })
export class SupabaseService {
  private readonly client: SupabaseClient | null = null;
  readonly isDemoMode = signal<boolean>(true);
  readonly currentUser = signal<User | null>(null);

  constructor() {
    const url = environment.supabaseUrl?.trim();
    const key = environment.supabaseAnonKey?.trim();
    if (url && key && !url.includes('your-project-ref')) {
      this.client = createClient(url, key);
      this.isDemoMode.set(false);
      void this.initAuth();
    }
  }

  private async initAuth(): Promise<void> {
    if (!this.client) return;
    const { data } = await this.client.auth.getSession();
    this.currentUser.set(data.session?.user ?? null);
    this.client.auth.onAuthStateChange((_event, session) => {
      this.currentUser.set(session?.user ?? null);
    });
  }

  async signInWithGoogle(): Promise<void> {
    if (!this.client) return;
    const { error } = await this.client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) throw error;
  }

  async signInWithPassword(email: string, password: string): Promise<void> {
    if (!this.client) return;
    const { error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }

  async signUpWithPassword(email: string, password: string): Promise<void> {
    if (!this.client) return;
    const { error } = await this.client.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) throw error;
  }

  async signInWithMagicLink(email: string): Promise<void> {
    if (!this.client) return;
    const { error } = await this.client.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) throw error;
  }

  async signOut(): Promise<void> {
    if (!this.client) return;
    await this.client.auth.signOut();
    this.currentUser.set(null);
  }

  async listConcursos(filtros: ConcursoFiltros): Promise<{ items: Concurso[]; hasMore: boolean }> {
    const from = filtros.page * filtros.pageSize;
    const to = from + filtros.pageSize - 1;

    if (!this.client) {
      const all = this.filterDemoConcursos(filtros);
      return { items: all.slice(from, to + 1), hasMore: to + 1 < all.length };
    }

    let query = this.client.from('concursos').select('*');

    switch (filtros.sort) {
      case 'maior_salario':
        query = query.order('remuneracao_max', { ascending: false, nullsFirst: false });
        break;
      case 'mais_vagas':
        query = query.order('vagas_totais', { ascending: false, nullsFirst: false });
        break;
      case 'inscricao_proxima':
        query = query.order('inscricao_fim', { ascending: true, nullsFirst: false });
        break;
      default:
        query = query.order('updated_at', { ascending: false });
    }

    query = query.range(from, to);

    if (filtros.uf) {
      query = query.eq('uf', filtros.uf);
    }
    if (filtros.esfera) {
      query = query.eq('esfera', filtros.esfera);
    }
    if (filtros.status) {
      query = query.eq('status', filtros.status);
    }
    if (filtros.banca) {
      query = query.ilike('banca', `%${filtros.banca}%`);
    }
    if (filtros.escolaridade) {
      query = query.contains('escolaridade', [filtros.escolaridade]);
    }
    if (filtros.salarioMin > 0) {
      query = query.gte('remuneracao_max', filtros.salarioMin);
    }
    if (filtros.salarioMax < 30000) {
      query = query.lte('remuneracao_min', filtros.salarioMax);
    }
    if (filtros.query.trim()) {
      const normalized = filtros.query
        .trim()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/-/g, ' ');
      query = query.textSearch('search_vector', normalized, {
        type: 'websearch',
        config: 'portuguese',
      });
    }

    const { data, error } = await query;
    if (error) {
      throw error;
    }
    const items = (data as Concurso[]) ?? [];
    return { items, hasMore: items.length === filtros.pageSize };
  }

  async listVersoes(concursoId: string): Promise<ConcursoVersao[]> {
    if (!this.client) {
      return DEMO_VERSOES[concursoId] ?? [
        {
          id: `v-${concursoId}`,
          concurso_id: concursoId,
          versao: 1,
          content_hash: '0000000000000000',
          tipo_evento: 'edital_inicial',
          resumo_mudancas: 'Publicação inicial do edital.',
          raw_diff_meta: {},
          pdf_url: null,
          created_at: new Date().toISOString(),
        },
      ];
    }

    const { data, error } = await this.client
      .from('concurso_versoes')
      .select('*')
      .eq('concurso_id', concursoId)
      .order('versao', { ascending: false });

    if (error) {
      throw error;
    }
    return (data as ConcursoVersao[]) ?? [];
  }

  async listScraperRuns(): Promise<ScraperRun[]> {
    if (!this.client) {
      return DEMO_SCRAPER_RUNS;
    }

    const { data, error } = await this.client
      .from('scraper_runs')
      .select('*')
      .order('started_at', { ascending: false })
      .limit(30);

    if (error) {
      throw error;
    }
    return (data as ScraperRun[]) ?? [];
  }

  async listFontesScraping(): Promise<FonteScraping[]> {
    if (!this.client) {
      const raw = localStorage.getItem(DEMO_FONTES_KEY);
      if (raw) {
        return JSON.parse(raw) as FonteScraping[];
      }
      const initial: FonteScraping[] = [
        {
          id: 'fonte-demo-1',
          user_id: null,
          nome: 'PCI Concursos (Nativa)',
          url: 'https://www.pciconcursos.com.br/concursos/',
          canonical_url: 'pciconcursos.com.br/concursos',
          tipo: 'auto',
          css_card_selector: 'div.ca',
          css_link_selector: 'a[href]',
          css_titulo_selector: null,
          css_resumo_selector: '.cd',
          css_uf_selector: '.cc',
          ativo: true,
          ultimo_status: 'ok',
          ultimo_erro: null,
          ultima_execucao_at: '2026-12-28T12:00:03Z',
          created_at: '2026-12-20T10:00:00Z',
        },
      ];
      localStorage.setItem(DEMO_FONTES_KEY, JSON.stringify(initial));
      return initial;
    }

    const { data, error } = await this.client
      .from('fontes_scraping')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      throw error;
    }
    return (data as FonteScraping[]) ?? [];
  }

  async createFonteScraping(payload: CreateFonteScrapingPayload): Promise<FonteScraping> {
    const canonicalUrl = normalizeCanonicalUrl(payload.url);
    const cleaned = {
      nome: payload.nome.trim(),
      url: payload.url.trim(),
      canonical_url: canonicalUrl,
      tipo: payload.tipo,
      css_card_selector: payload.css_card_selector?.trim() || null,
      css_link_selector: payload.css_link_selector?.trim() || null,
      css_titulo_selector: payload.css_titulo_selector?.trim() || null,
      css_resumo_selector: payload.css_resumo_selector?.trim() || null,
      css_uf_selector: payload.css_uf_selector?.trim() || null,
      ativo: true,
    };

    if (!this.client) {
      const current = await this.listFontesScraping();
      if (current.some((f) => f.canonical_url === canonicalUrl)) {
        const dupError = new Error('Este site já está cadastrado no monitoramento.');
        (dupError as Error & { code?: string }).code = '23505';
        throw dupError;
      }
      const created: FonteScraping = {
        ...cleaned,
        id: `fonte-${Date.now()}`,
        user_id: null,
        ultimo_status: null,
        ultimo_erro: null,
        ultima_execucao_at: null,
        created_at: new Date().toISOString(),
      };
      localStorage.setItem(DEMO_FONTES_KEY, JSON.stringify([created, ...current]));
      return created;
    }

    const userId = this.currentUser()?.id;
    const { data, error } = await this.client
      .from('fontes_scraping')
      .insert({ ...cleaned, user_id: userId })
      .select()
      .single();

    if (error) {
      throw error;
    }
    return data as FonteScraping;
  }

  async toggleFonteScraping(id: string, ativo: boolean): Promise<void> {
    if (!this.client) {
      const current = await this.listFontesScraping();
      const updated = current.map((f) => (f.id === id ? { ...f, ativo } : f));
      localStorage.setItem(DEMO_FONTES_KEY, JSON.stringify(updated));
      return;
    }

    const { error } = await this.client
      .from('fontes_scraping')
      .update({ ativo })
      .eq('id', id);
    if (error) {
      throw error;
    }
  }

  async deleteFonteScraping(id: string): Promise<void> {
    if (!this.client) {
      const current = await this.listFontesScraping();
      const updated = current.filter((f) => f.id !== id);
      localStorage.setItem(DEMO_FONTES_KEY, JSON.stringify(updated));
      return;
    }

    const { error } = await this.client.from('fontes_scraping').delete().eq('id', id);
    if (error) {
      throw error;
    }
  }

  async listConcursoFontes(concursoId: string): Promise<ConcursoFonte[]> {
    if (!this.client) {
      return DEMO_CONCURSO_FONTES[concursoId] ?? [];
    }

    const { data, error } = await this.client
      .from('concurso_fontes')
      .select('*')
      .eq('concurso_id', concursoId)
      .order('created_at', { ascending: false });

    if (error) {
      return [];
    }
    return (data as ConcursoFonte[]) ?? [];
  }

  async listAlertas(): Promise<AlertaUsuario[]> {
    if (!this.client) {
      const raw = localStorage.getItem(DEMO_ALERTS_KEY);
      if (raw) {
        return JSON.parse(raw) as AlertaUsuario[];
      }
      const initial: AlertaUsuario[] = [
        {
          id: 'alert-demo-1',
          nome_perfil: 'TI Federal (SP/DF/RJ)',
          filtros: {
            ufs: ['SP', 'DF', 'RJ'],
            esferas: ['federal'],
            escolaridade: ['superior'],
            salario_min: 10000,
            palavras_chave: ['TI', 'Dados'],
          },
          telegram_chat_id: '123456789',
          tipo_alerta: 'imediato',
          ativo: true,
          ultimo_envio_at: null,
          created_at: '2026-12-27T10:00:00Z',
        },
      ];
      localStorage.setItem(DEMO_ALERTS_KEY, JSON.stringify(initial));
      return initial;
    }

    const { data, error } = await this.client
      .from('alertas_usuarios')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      throw error;
    }
    return (data as AlertaUsuario[]) ?? [];
  }

  async createAlerta(
    payload: Omit<AlertaUsuario, 'id' | 'ultimo_envio_at' | 'created_at'>
  ): Promise<AlertaUsuario> {
    if (!this.client) {
      const current = await this.listAlertas();
      const created: AlertaUsuario = {
        ...payload,
        id: `alert-${Date.now()}`,
        ultimo_envio_at: null,
        created_at: new Date().toISOString(),
      };
      localStorage.setItem(DEMO_ALERTS_KEY, JSON.stringify([created, ...current]));
      return created;
    }

    const userId = this.currentUser()?.id;
    const { data, error } = await this.client
      .from('alertas_usuarios')
      .insert({ ...payload, user_id: userId })
      .select()
      .single();

    if (error) {
      throw error;
    }
    return data as AlertaUsuario;
  }

  async toggleAlerta(id: string, ativo: boolean): Promise<void> {
    if (!this.client) {
      const current = await this.listAlertas();
      const updated = current.map((a) => (a.id === id ? { ...a, ativo } : a));
      localStorage.setItem(DEMO_ALERTS_KEY, JSON.stringify(updated));
      return;
    }

    const { error } = await this.client
      .from('alertas_usuarios')
      .update({ ativo })
      .eq('id', id);
    if (error) {
      throw error;
    }
  }

  async deleteAlerta(id: string): Promise<void> {
    if (!this.client) {
      const current = await this.listAlertas();
      const updated = current.filter((a) => a.id !== id);
      localStorage.setItem(DEMO_ALERTS_KEY, JSON.stringify(updated));
      return;
    }

    const { error } = await this.client.from('alertas_usuarios').delete().eq('id', id);
    if (error) {
      throw error;
    }
  }

  async listMeusConcursos(): Promise<CandidatoConcurso[]> {
    if (!this.client) {
      const raw = localStorage.getItem(DEMO_CHECKLIST_KEY);
      const list = raw ? (JSON.parse(raw) as CandidatoConcurso[]) : [];
      return list.map((item) => ({
        ...item,
        checklist_estudo: Array.isArray(item.checklist_estudo) ? item.checklist_estudo : [],
        concurso: DEMO_CONCURSOS.find((c) => c.id === item.concurso_id),
      }));
    }

    const { data, error } = await this.client
      .from('candidato_concursos')
      .select('*, concurso:concursos(*)')
      .order('updated_at', { ascending: false });

    if (error) throw error;
    const localTasks = this.readLocalStudyTasks();
    return ((data as CandidatoConcurso[]) ?? []).map((item) => ({
      ...item,
      checklist_estudo: Array.isArray(item.checklist_estudo)
        ? item.checklist_estudo
        : localTasks[item.concurso_id] ?? [],
    }));
  }

  async upsertMeuConcurso(
    concursoId: string,
    status_candidato: StatusCandidato,
    anotacoes = '',
    checklist_estudo?: ChecklistItem[]
  ): Promise<CandidatoConcurso> {
    if (!this.client) {
      const current = await this.listMeusConcursos();
      const idx = current.findIndex((i) => i.concurso_id === concursoId);
      const existingTasks = idx >= 0 ? current[idx].checklist_estudo ?? [] : [];
      const updatedItem: CandidatoConcurso = {
        id: idx >= 0 ? current[idx].id : `chk-${Date.now()}`,
        concurso_id: concursoId,
        status_candidato,
        anotacoes,
        checklist_estudo: checklist_estudo ?? existingTasks,
        updated_at: new Date().toISOString(),
        concurso: DEMO_CONCURSOS.find((c) => c.id === concursoId),
      };
      const next = idx >= 0 ? current.map((i, n) => (n === idx ? updatedItem : i)) : [updatedItem, ...current];
      localStorage.setItem(
        DEMO_CHECKLIST_KEY,
        JSON.stringify(next.map(({ concurso: _c, ...rest }) => rest))
      );
      return updatedItem;
    }

    const userId = this.currentUser()?.id;
    const payload: Record<string, unknown> = {
      user_id: userId,
      concurso_id: concursoId,
      status_candidato,
      anotacoes,
    };
    if (checklist_estudo !== undefined) {
      payload['checklist_estudo'] = checklist_estudo;
      this.writeLocalStudyTasks(concursoId, checklist_estudo);
    }

    let { data, error } = await this.client
      .from('candidato_concursos')
      .upsert(payload, { onConflict: 'user_id,concurso_id' })
      .select('*, concurso:concursos(*)')
      .single();

    // Fallback seguro caso o banco ainda não tenha aplicado a coluna checklist_estudo
    if (error && checklist_estudo !== undefined && `${error.code ?? ''} ${error.message ?? ''}`.includes('checklist_estudo')) {
      delete payload['checklist_estudo'];
      ({ data, error } = await this.client
        .from('candidato_concursos')
        .upsert(payload, { onConflict: 'user_id,concurso_id' })
        .select('*, concurso:concursos(*)')
        .single());
    }

    if (error) throw error;
    const saved = data as CandidatoConcurso;
    const localTasks = this.readLocalStudyTasks();
    return {
      ...saved,
      checklist_estudo: Array.isArray(saved.checklist_estudo)
        ? saved.checklist_estudo
        : checklist_estudo ?? localTasks[concursoId] ?? [],
    };
  }

  async removeMeuConcurso(concursoId: string): Promise<void> {
    if (!this.client) {
      const current = await this.listMeusConcursos();
      const next = current.filter((i) => i.concurso_id !== concursoId);
      localStorage.setItem(
        DEMO_CHECKLIST_KEY,
        JSON.stringify(next.map(({ concurso: _c, ...rest }) => rest))
      );
      return;
    }

    const { error } = await this.client
      .from('candidato_concursos')
      .delete()
      .eq('concurso_id', concursoId);
    if (error) throw error;
    this.removeLocalStudyTasks(concursoId);
  }

  private readLocalStudyTasks(): Record<string, ChecklistItem[]> {
    try {
      const raw = localStorage.getItem(LOCAL_STUDY_TASKS_KEY);
      return raw ? (JSON.parse(raw) as Record<string, ChecklistItem[]>) : {};
    } catch {
      return {};
    }
  }

  private writeLocalStudyTasks(concursoId: string, tasks: ChecklistItem[]): void {
    try {
      const current = this.readLocalStudyTasks();
      current[concursoId] = tasks;
      localStorage.setItem(LOCAL_STUDY_TASKS_KEY, JSON.stringify(current));
    } catch {
      // Ignora erro de quota no localStorage
    }
  }

  private removeLocalStudyTasks(concursoId: string): void {
    try {
      const current = this.readLocalStudyTasks();
      delete current[concursoId];
      localStorage.setItem(LOCAL_STUDY_TASKS_KEY, JSON.stringify(current));
    } catch {
      // Ignora erro no localStorage
    }
  }

  private filterDemoConcursos(filtros: ConcursoFiltros): Concurso[] {
    const q = filtros.query.trim().toLowerCase();
    const filtered = DEMO_CONCURSOS.filter((c) => {
      if (filtros.uf && c.uf !== filtros.uf) return false;
      if (filtros.esfera && c.esfera !== filtros.esfera) return false;
      if (filtros.status && c.status !== filtros.status) return false;
      if (filtros.banca && !(c.banca ?? '').toLowerCase().includes(filtros.banca.toLowerCase())) {
        return false;
      }
      if (filtros.escolaridade && !c.escolaridade.includes(filtros.escolaridade)) {
        return false;
      }
      if (filtros.salarioMin > 0 && (c.remuneracao_max ?? 0) < filtros.salarioMin) {
        return false;
      }
      if (filtros.salarioMax < 30000 && (c.remuneracao_min ?? Number.MAX_SAFE_INTEGER) > filtros.salarioMax) {
        return false;
      }
      if (q) {
        const cargosText = c.cargos.map((cargo) => cargo.nome).join(' ');
        const hay = `${c.titulo} ${c.orgao} ${c.banca ?? ''} ${cargosText} ${c.resumo_ia ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      switch (filtros.sort) {
        case 'maior_salario':
          return (b.remuneracao_max ?? 0) - (a.remuneracao_max ?? 0);
        case 'mais_vagas':
          return (b.vagas_totais ?? 0) - (a.vagas_totais ?? 0);
        case 'inscricao_proxima':
          return (a.inscricao_fim ?? '9999-12-31').localeCompare(b.inscricao_fim ?? '9999-12-31');
        default:
          return b.updated_at.localeCompare(a.updated_at);
      }
    });
  }
}
