export type Esfera = 'federal' | 'estadual' | 'municipal' | 'distrital';
export type StatusConcurso =
  | 'novo'
  | 'aberto'
  | 'retificado'
  | 'em_andamento'
  | 'encerrado'
  | 'suspenso'
  | 'cancelado';

export interface Cargo {
  nome: string;
  vagas: number | null;
  escolaridade: string | null;
  remuneracao: number | null;
}

export interface Concurso {
  id: string;
  source_name: string;
  source_url: string;
  pdf_url: string | null;
  content_hash: string;
  titulo: string;
  orgao: string;
  uf: string | null;
  esfera: Esfera | null;
  banca: string | null;
  status: StatusConcurso;
  cargos: Cargo[];
  escolaridade: string[];
  remuneracao_min: number | null;
  remuneracao_max: number | null;
  remuneracao_texto: string | null;
  vagas_totais: number | null;
  inscricao_inicio: string | null;
  inscricao_fim: string | null;
  data_prova: string | null;
  confianca_extracao: number | null;
  resumo_ia: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConcursoVersao {
  id: string;
  concurso_id: string;
  versao: number;
  content_hash: string;
  tipo_evento: 'edital_inicial' | 'retificacao' | 'atualizacao';
  resumo_mudancas: string | null;
  raw_diff_meta: {
    campos_afetados?: string[];
    impacto?: 'alto' | 'medio' | 'baixo';
    hash_anterior?: string;
  };
  pdf_url: string | null;
  created_at: string;
}

export interface AlertaFiltros {
  ufs?: string[];
  esferas?: string[];
  bancas?: string[];
  escolaridade?: string[];
  salario_min?: number | null;
  palavras_chave?: string[];
}

export interface AlertaUsuario {
  id: string;
  nome_perfil: string;
  filtros: AlertaFiltros;
  telegram_chat_id: string;
  tipo_alerta: 'imediato' | 'digest_diario';
  ativo: boolean;
  ultimo_envio_at: string | null;
  created_at: string;
}

export interface ScraperRun {
  id: string;
  fonte_nome: string;
  status: 'ok' | 'erro' | 'parcial';
  itens_encontrados: number;
  novos: number;
  retificados: number;
  duplicados?: number;
  erro_mensagem: string | null;
  duracao_ms: number | null;
  started_at: string;
  finished_at: string | null;
}

export interface FonteScraping {
  id: string;
  user_id: string | null;
  nome: string;
  url: string;
  canonical_url: string;
  tipo: 'auto' | 'seletor_css';
  css_card_selector: string | null;
  css_link_selector: string | null;
  css_titulo_selector: string | null;
  css_resumo_selector: string | null;
  css_uf_selector: string | null;
  ativo: boolean;
  ultimo_status: 'ok' | 'erro' | 'parcial' | null;
  ultimo_erro: string | null;
  ultima_execucao_at: string | null;
  created_at: string;
}

export interface CreateFonteScrapingPayload {
  nome: string;
  url: string;
  tipo: 'auto' | 'seletor_css';
  css_card_selector?: string | null;
  css_link_selector?: string | null;
  css_titulo_selector?: string | null;
  css_resumo_selector?: string | null;
  css_uf_selector?: string | null;
}

export interface ConcursoFonte {
  id: string;
  concurso_id: string;
  source_name: string;
  source_url: string;
  canonical_url: string;
  pdf_url: string | null;
  match_reason: string;
  match_score: number | null;
  created_at: string;
}

export type OrdenacaoConcurso =
  | 'recentes'
  | 'maior_salario'
  | 'mais_vagas'
  | 'inscricao_proxima';

export interface ConcursoFiltros {
  query: string;
  uf: string;
  esfera: string;
  banca: string;
  escolaridade: string;
  status: string;
  salarioMin: number;
  salarioMax: number;
  sort: OrdenacaoConcurso;
  page: number;
  pageSize: number;
}

export type StatusCandidato =
  | 'vou_prestar'
  | 'isencao_solicitada'
  | 'inscrito'
  | 'estudando'
  | 'realizado';

export interface ChecklistItem {
  id: string;
  texto: string;
  concluido: boolean;
}

export interface CandidatoConcurso {
  id: string;
  concurso_id: string;
  status_candidato: StatusCandidato;
  anotacoes: string;
  checklist_estudo?: ChecklistItem[];
  updated_at: string;
  concurso?: Concurso;
}
