import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  Concurso,
  ConcursoFiltros,
  ConcursoVersao,
} from '../../models/concurso.model';
import { SupabaseService } from '../../services/supabase.service';
import { ConcursoDetalheModalComponent } from '../concurso-detalhe-modal/concurso-detalhe-modal.component';
import { RetificacaoTimelineComponent } from '../retificacao-timeline/retificacao-timeline.component';

const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO', 'BR',
];

@Component({
  selector: 'app-concurso-feed',
  standalone: true,
  imports: [CommonModule, FormsModule, RetificacaoTimelineComponent, ConcursoDetalheModalComponent],
  template: `
    <section class="space-y-6">
      <!-- Barra de Filtros Combinados -->
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div class="grid grid-cols-1 gap-3 md:grid-cols-6">
          <div class="md:col-span-2">
            <label class="block text-xs font-medium text-slate-600 mb-1 dark:text-slate-300">Busca</label>
            <input
              type="text"
              [(ngModel)]="filtros.query"
              (ngModelChange)="loadConcursos()"
              placeholder="Órgão, cargo, banca..."
              data-testid="search-input"
              class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-400"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-600 mb-1 dark:text-slate-300">UF</label>
            <select
              [(ngModel)]="filtros.uf"
              (ngModelChange)="loadConcursos()"
              data-testid="uf-select"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Todas</option>
              @for (uf of ufs; track uf) {
                <option [value]="uf">{{ uf }}</option>
              }
            </select>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-600 mb-1 dark:text-slate-300">Esfera</label>
            <select
              [(ngModel)]="filtros.esfera"
              (ngModelChange)="loadConcursos()"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Todas</option>
              <option value="federal">Federal</option>
              <option value="estadual">Estadual</option>
              <option value="municipal">Municipal</option>
              <option value="distrital">Distrital</option>
            </select>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-600 mb-1 dark:text-slate-300">Escolaridade</label>
            <select
              [(ngModel)]="filtros.escolaridade"
              (ngModelChange)="loadConcursos()"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Todas</option>
              <option value="fundamental">Fundamental</option>
              <option value="medio">Médio</option>
              <option value="tecnico">Técnico</option>
              <option value="superior">Superior</option>
            </select>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-600 mb-1 dark:text-slate-300">Status</label>
            <select
              [(ngModel)]="filtros.status"
              (ngModelChange)="loadConcursos()"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Todos</option>
              <option value="novo">Novo</option>
              <option value="aberto">Aberto</option>
              <option value="retificado">Retificado</option>
              <option value="em_andamento">Em andamento</option>
              <option value="encerrado">Encerrado</option>
            </select>
          </div>
        </div>

        <div class="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <div class="flex flex-wrap items-center gap-4">
            <span>{{ concursos().length }} concurso(s) exibido(s)</span>

            <!-- Faixa Salarial (Range Slider clean) -->
            <div class="flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1 border border-slate-200/80 dark:border-slate-700 dark:bg-slate-800">
              <span class="font-medium text-slate-600 dark:text-slate-300">Salário:</span>
              <input
                type="range"
                min="0"
                max="30000"
                step="500"
                [ngModel]="filtros.salarioMin"
                (ngModelChange)="onSalarioMinChange($event)"
                aria-label="Salário mínimo"
                class="h-1.5 w-20 cursor-pointer accent-brand-600"
              />
              <span class="font-semibold text-slate-700 tabular-nums dark:text-slate-200">
                R$ {{ (filtros.salarioMin / 1000).toFixed(1).replace('.0', '') }}k
              </span>
              <span class="text-slate-400 dark:text-slate-500">–</span>
              <input
                type="range"
                min="0"
                max="30000"
                step="500"
                [ngModel]="filtros.salarioMax"
                (ngModelChange)="onSalarioMaxChange($event)"
                aria-label="Salário máximo"
                class="h-1.5 w-20 cursor-pointer accent-brand-600"
              />
              <span class="font-semibold text-slate-700 tabular-nums dark:text-slate-200">
                {{ filtros.salarioMax >= 30000 ? 'R$ 30k+' : 'R$ ' + (filtros.salarioMax / 1000).toFixed(1).replace('.0', '') + 'k' }}
              </span>
            </div>
          </div>

          <div class="flex items-center gap-3">
            <select
              [(ngModel)]="filtros.sort"
              (ngModelChange)="loadConcursos()"
              aria-label="Ordenar concursos"
              data-testid="sort-select"
              class="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="recentes">Mais recentes</option>
              <option value="maior_salario">Maior salário</option>
              <option value="mais_vagas">Mais vagas</option>
              <option value="inscricao_proxima">Inscrição mais próxima</option>
            </select>
            <button
              type="button"
              (click)="resetFiltros()"
              class="font-medium text-brand-600 hover:underline dark:text-indigo-400"
            >
              Limpar filtros
            </button>
          </div>
        </div>
      </div>

      <!-- Lista de Concursos -->
      @if (loading()) {
        <div class="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          Carregando editais monitorados...
        </div>

        @if (hasMore()) {
          <div class="flex justify-center pt-2">
            <button
              type="button"
              (click)="loadMore()"
              [disabled]="loadingMore()"
              data-testid="load-more-btn"
              class="rounded-xl border border-slate-300 bg-white px-6 py-2.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {{ loadingMore() ? 'Carregando...' : 'Carregar mais concursos' }}
            </button>
          </div>
        }
      } @else if (concursos().length === 0) {
        <div class="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
          Nenhum concurso corresponde aos filtros selecionados.
        </div>

        @if (hasMore()) {
          <div class="flex justify-center pt-2">
            <button
              type="button"
              (click)="loadMore()"
              [disabled]="loadingMore()"
              data-testid="load-more-btn"
              class="rounded-xl border border-slate-300 bg-white px-6 py-2.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {{ loadingMore() ? 'Carregando...' : 'Carregar mais concursos' }}
            </button>
          </div>
        }
      } @else {
        <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
          @for (c of concursos(); track c.id) {
            <article
              data-testid="concurso-card"
              class="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-brand-500/40 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/50"
            >
              <div>
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-2">
                    <span
                      class="rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase"
                      [ngClass]="statusBadgeClass(c.status)"
                    >
                      {{ c.status }}
                    </span>
                    @if (c.uf) {
                      <span class="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {{ c.uf }}
                      </span>
                    }
                    @if (c.esfera) {
                      <span class="text-xs capitalize text-slate-500 dark:text-slate-400">{{ c.esfera }}</span>
                    }
                  </div>

                  @if (c.confianca_extracao !== null) {
                    <span
                      class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
                      [ngClass]="
                        c.confianca_extracao >= 0.85
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                      "
                      title="Confiança da extração estruturada via Gemini"
                    >
                      IA {{ (c.confianca_extracao * 100).toFixed(0) }}%
                    </span>
                  }
                </div>

                <h3 class="mt-3 text-base font-bold text-slate-900 leading-snug dark:text-slate-100">
                  {{ c.titulo }}
                </h3>
                <p class="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  {{ c.orgao }} • Banca: <strong class="text-slate-700 dark:text-slate-200">{{ c.banca || 'A definir' }}</strong>
                </p>

                @if (c.resumo_ia) {
                  <p class="mt-3 text-sm text-slate-600 line-clamp-3 dark:text-slate-300">
                    {{ c.resumo_ia }}
                  </p>
                }

                <div class="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/70">
                  <div>
                    <span class="block text-slate-400">Vagas</span>
                    <span class="font-semibold text-slate-800 dark:text-slate-100">{{ c.vagas_totais ?? 'N/I' }}</span>
                  </div>
                  <div>
                    <span class="block text-slate-400">Remuneração</span>
                    <span class="font-semibold text-slate-800 dark:text-slate-100">{{ c.remuneracao_texto || 'Consultar' }}</span>
                  </div>
                  <div>
                    <span class="block text-slate-400">Inscrições até</span>
                    <span class="font-semibold text-slate-800 dark:text-slate-100">
                      {{ c.inscricao_fim ? (c.inscricao_fim | date: 'dd/MM/yyyy') : 'Consultar' }}
                    </span>
                  </div>
                </div>
              </div>

              <div class="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <div class="flex items-center gap-3 text-xs font-medium">
                  @if (c.pdf_url) {
                    <a
                      [href]="c.pdf_url"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="text-brand-600 hover:underline dark:text-indigo-400"
                    >
                      Edital PDF ↗
                    </a>
                  }
                  <a
                    [href]="c.source_url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="text-slate-600 hover:underline dark:text-slate-400"
                  >
                    Página Oficial ↗
                  </a>
                </div>

                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    (click)="toggleChecklist(c)"
                    data-testid="toggle-checklist-btn"
                    class="rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition"
                    [ngClass]="
                      savedIds().has(c.id)
                        ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    "
                  >
                    {{ savedIds().has(c.id) ? '★ Salvo' : '☆ Salvar' }}
                  </button>
                  <button
                    type="button"
                    (click)="detailConcurso.set(c)"
                    data-testid="open-details-btn"
                    class="rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-indigo-100 dark:bg-indigo-950/70 dark:text-indigo-300 dark:hover:bg-indigo-900/70"
                  >
                    Ver Cargos
                  </button>
                  <button
                    type="button"
                    (click)="openTimeline(c)"
                    data-testid="open-timeline-btn"
                    class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Histórico / Retificações
                  </button>
                </div>
              </div>
            </article>
          }
        </div>

        @if (hasMore()) {
          <div class="flex justify-center pt-2">
            <button
              type="button"
              (click)="loadMore()"
              [disabled]="loadingMore()"
              data-testid="load-more-btn"
              class="rounded-xl border border-slate-300 bg-white px-6 py-2.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {{ loadingMore() ? 'Carregando...' : 'Carregar mais concursos' }}
            </button>
          </div>
        }
      }
    </section>

    <app-concurso-detalhe-modal
      [concurso]="detailConcurso()"
      (closed)="detailConcurso.set(null)"
      (openTimeline)="openTimeline($event)"
    />

    <app-retificacao-timeline
      [concurso]="selectedConcurso()"
      [versoes]="versoes()"
      [loading]="loadingVersoes()"
      (closed)="selectedConcurso.set(null)"
    />
  `,
})
export class ConcursoFeedComponent implements OnInit {
  private readonly supabase = inject(SupabaseService);

  readonly ufs = UFS;
  readonly concursos = signal<Concurso[]>([]);
  readonly loading = signal<boolean>(true);
  readonly loadingMore = signal<boolean>(false);
  readonly hasMore = signal<boolean>(false);
  readonly savedIds = signal<Set<string>>(new Set());
  readonly detailConcurso = signal<Concurso | null>(null);
  readonly selectedConcurso = signal<Concurso | null>(null);
  readonly versoes = signal<ConcursoVersao[]>([]);
  readonly loadingVersoes = signal<boolean>(false);

  filtros: ConcursoFiltros = {
    query: '',
    uf: '',
    esfera: '',
    banca: '',
    escolaridade: '',
    status: '',
    salarioMin: 0,
    salarioMax: 30000,
    sort: 'recentes',
    page: 0,
    pageSize: 60,
  };

  async ngOnInit(): Promise<void> {
    await Promise.all([this.loadConcursos(), this.loadSavedIds()]);
  }

  async loadSavedIds(): Promise<void> {
    if (!this.supabase.isDemoMode() && !this.supabase.currentUser()) return;
    try {
      const list = await this.supabase.listMeusConcursos();
      this.savedIds.set(new Set(list.map((i) => i.concurso_id)));
    } catch {
      // Ignora se ainda não autenticado
    }
  }

  async toggleChecklist(concurso: Concurso): Promise<void> {
    if (!this.supabase.isDemoMode() && !this.supabase.currentUser()) {
      alert('Faça login para salvar concursos no seu checklist.');
      return;
    }
    const current = new Set(this.savedIds());
    if (current.has(concurso.id)) {
      await this.supabase.removeMeuConcurso(concurso.id);
      current.delete(concurso.id);
    } else {
      await this.supabase.upsertMeuConcurso(concurso.id, 'vou_prestar', '');
      current.add(concurso.id);
    }
    this.savedIds.set(current);
  }

  async loadConcursos(): Promise<void> {
    this.filtros.page = 0;
    this.loading.set(true);
    try {
      const res = await this.supabase.listConcursos(this.filtros);
      this.concursos.set(res.items);
      this.hasMore.set(res.hasMore);
    } finally {
      this.loading.set(false);
    }
  }

  async loadMore(): Promise<void> {
    this.filtros.page += 1;
    this.loadingMore.set(true);
    try {
      const res = await this.supabase.listConcursos(this.filtros);
      this.concursos.update((prev) => [...prev, ...res.items]);
      this.hasMore.set(res.hasMore);
    } finally {
      this.loadingMore.set(false);
    }
  }

  onSalarioMinChange(val: number): void {
    this.filtros.salarioMin = Math.min(val, this.filtros.salarioMax);
    void this.loadConcursos();
  }

  onSalarioMaxChange(val: number): void {
    this.filtros.salarioMax = Math.max(val, this.filtros.salarioMin);
    void this.loadConcursos();
  }

  resetFiltros(): void {
    this.filtros = {
      query: '',
      uf: '',
      esfera: '',
      banca: '',
      escolaridade: '',
      status: '',
      salarioMin: 0,
      salarioMax: 30000,
      sort: 'recentes',
      page: 0,
      pageSize: 60,
    };
    void this.loadConcursos();
  }

  async openTimeline(concurso: Concurso): Promise<void> {
    this.selectedConcurso.set(concurso);
    this.loadingVersoes.set(true);
    try {
      const data = await this.supabase.listVersoes(concurso.id);
      this.versoes.set(data);
    } finally {
      this.loadingVersoes.set(false);
    }
  }

  statusBadgeClass(status: string): string {
    switch (status) {
      case 'novo':
        return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300';
      case 'retificado':
        return 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300';
      case 'aberto':
        return 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300';
      case 'encerrado':
        return 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
      default:
        return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
    }
  }
}
