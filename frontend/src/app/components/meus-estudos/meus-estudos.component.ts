import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CandidatoConcurso,
  ChecklistItem,
  Concurso,
  ConcursoVersao,
  StatusCandidato,
} from '../../models/concurso.model';
import { SupabaseService } from '../../services/supabase.service';
import {
  DeadlineInfo,
  buildConcursoCalendarEvents,
  buildGoogleCalendarUrl,
  buildIcsContent,
  diffDaysFromToday,
  downloadTextFile,
  getInscricaoDeadline,
  getProvaDeadline,
} from '../../utils/calendar.util';
import { ConcursoDetalheModalComponent } from '../concurso-detalhe-modal/concurso-detalhe-modal.component';
import { RetificacaoTimelineComponent } from '../retificacao-timeline/retificacao-timeline.component';

type ViewMode = 'cards' | 'kanban';
type StudySort = 'proxima_prova' | 'inscricao_proxima' | 'atualizados' | 'maior_salario';

interface StatusMeta {
  value: StatusCandidato;
  label: string;
  badgeClass: string;
  columnBorderClass: string;
}

const STATUS_OPTIONS: StatusMeta[] = [
  {
    value: 'vou_prestar',
    label: 'Vou prestar',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    columnBorderClass: 'border-t-slate-400 dark:border-t-slate-500',
  },
  {
    value: 'isencao_solicitada',
    label: 'Isenção solicitada',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
    columnBorderClass: 'border-t-amber-500',
  },
  {
    value: 'inscrito',
    label: 'Inscrito',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70',
    columnBorderClass: 'border-t-indigo-500',
  },
  {
    value: 'estudando',
    label: 'Estudando',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
    columnBorderClass: 'border-t-emerald-500',
  },
  {
    value: 'realizado',
    label: 'Realizado',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/70',
    columnBorderClass: 'border-t-purple-500',
  },
];

const QUICK_TASK_SUGGESTIONS = [
  'Ler edital completo',
  'Fazer inscrição / pagar taxa',
  'Português',
  'Raciocínio Lógico',
  'Direito Constitucional',
  'Direito Administrativo',
  'Conhecimentos Específicos',
];

@Component({
  selector: 'app-meus-estudos',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ConcursoDetalheModalComponent,
    RetificacaoTimelineComponent,
  ],
  template: `
    @if (!isDemoMode() && !currentUser()) {
      <div class="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 class="text-base font-bold text-slate-900 dark:text-slate-100">Faça login para acessar Meus Estudos</h2>
        <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Organize seus concursos, checklist de matérias, prazos de prova e anotações com segurança.
        </p>
        <button
          type="button"
          (click)="openAuthRequested.emit()"
          class="mt-4 w-full rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
        >
          Entrar ou Criar Conta
        </button>
      </div>
    } @else {
      <section class="space-y-5">
        <!-- Cabeçalho -->
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 class="text-lg font-bold text-slate-900 dark:text-slate-100">Meus Estudos &amp; Planejamento</h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              Acompanhe prazos, status de inscrição, checklist de preparação e anotações por edital.
            </p>
          </div>

          @if (itens().length > 0) {
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                (click)="exportAllIcs()"
                class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                title="Baixar arquivo de calendário com todas as inscrições e provas"
              >
                📅 Exportar Agenda (.ics)
              </button>
              <button
                type="button"
                (click)="exportCsv()"
                class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                title="Exportar planilha CSV com seus concursos salvos"
              >
                ⬇ Exportar CSV
              </button>
            </div>
          }
        </div>

        @if (errorMessage()) {
          <div class="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300">
            <span>{{ errorMessage() }}</span>
            <button type="button" (click)="errorMessage.set('')" class="font-semibold hover:underline">
              Fechar
            </button>
          </div>
        }

        <!-- Cards de Resumo (KPIs) -->
        @if (itens().length > 0) {
          <div class="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <span class="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Salvos</span>
              <span class="mt-1 block text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {{ summary().total }}
              </span>
            </div>
            <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <span class="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Inscrição Pendente</span>
              <span class="mt-1 block text-2xl font-bold text-amber-600 tabular-nums dark:text-amber-400">
                {{ summary().pendentes }}
              </span>
            </div>
            <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <span class="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Inscritos / Estudando</span>
              <span class="mt-1 block text-2xl font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                {{ summary().ativos }}
              </span>
            </div>
            <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <span class="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Provas Realizadas</span>
              <span class="mt-1 block text-2xl font-bold text-purple-600 tabular-nums dark:text-purple-400">
                {{ summary().realizados }}
              </span>
            </div>
            <div class="col-span-2 lg:col-span-1 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 shadow-sm dark:border-indigo-800/70 dark:bg-indigo-950/40">
              <span class="block text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">Próxima Prova</span>
              @if (summary().proximaProva; as prox) {
                <span class="mt-1 block text-sm font-bold text-indigo-950 truncate dark:text-indigo-100" [title]="prox.titulo">
                  {{ prox.label }}
                </span>
                <span class="mt-0.5 block text-[11px] text-indigo-700 truncate dark:text-indigo-300">
                  {{ prox.titulo }}
                </span>
              } @else {
                <span class="mt-1 block text-sm font-semibold text-indigo-900 dark:text-indigo-200">Nenhuma agendada</span>
              }
            </div>
          </div>

          <!-- Barra de Filtros, Busca, Ordenação e Alternância Cards/Kanban -->
          <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3 dark:border-slate-800 dark:bg-slate-900">
            <!-- Chips de Status -->
            <div class="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                (click)="statusFilter.set('todos')"
                class="rounded-full px-3 py-1 text-xs font-semibold transition"
                [ngClass]="
                  statusFilter() === 'todos'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                "
              >
                Todos ({{ itens().length }})
              </button>
              @for (opt of statusOptions; track opt.value) {
                <button
                  type="button"
                  (click)="statusFilter.set(opt.value)"
                  class="rounded-full px-3 py-1 text-xs font-semibold transition"
                  [ngClass]="
                    statusFilter() === opt.value
                      ? 'bg-brand-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  "
                >
                  {{ opt.label }} ({{ countByStatus(opt.value) }})
                </button>
              }
            </div>

            <div class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div class="flex flex-1 flex-wrap items-center gap-2 min-w-[240px]">
                <input
                  type="text"
                  [ngModel]="searchTerm()"
                  (ngModelChange)="searchTerm.set($event)"
                  placeholder="Filtrar por órgão, cargo, banca ou anotação..."
                  class="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-400"
                />
                <select
                  [ngModel]="sortBy()"
                  (ngModelChange)="sortBy.set($event)"
                  aria-label="Ordenar Meus Estudos"
                  class="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="proxima_prova">Próxima prova</option>
                  <option value="inscricao_proxima">Inscrição mais próxima</option>
                  <option value="atualizados">Atualizados recentemente</option>
                  <option value="maior_salario">Maior salário</option>
                </select>
              </div>

              <div class="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-xs dark:bg-slate-800">
                <button
                  type="button"
                  (click)="viewMode.set('cards')"
                  class="rounded-md px-2.5 py-1 font-semibold transition"
                  [ngClass]="
                    viewMode() === 'cards'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  "
                >
                  Cards
                </button>
                <button
                  type="button"
                  (click)="viewMode.set('kanban')"
                  class="rounded-md px-2.5 py-1 font-semibold transition"
                  [ngClass]="
                    viewMode() === 'kanban'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  "
                >
                  Kanban
                </button>
              </div>
            </div>
          </div>
        }

        @if (loading()) {
          <div class="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            Carregando seu planejamento de estudos...
          </div>
        } @else if (itens().length === 0) {
          <div class="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3 dark:border-slate-700 dark:bg-slate-900">
            <div class="text-3xl">📚</div>
            <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">Nenhum concurso salvo ainda</h3>
            <p class="mx-auto max-w-sm text-xs text-slate-500 dark:text-slate-400">
              Explore o Feed de Concursos e clique em <strong>☆ Salvar</strong> nos editais do seu interesse para acompanhar prazos, matérias e anotações aqui.
            </p>
            <button
              type="button"
              (click)="goToFeedRequested.emit()"
              class="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              Ir para o Feed de Concursos
            </button>
          </div>
        } @else if (filteredItens().length === 0) {
          <div class="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 space-y-2 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
            <p>Nenhum concurso corresponde ao filtro atual.</p>
            <button
              type="button"
              (click)="resetLocalFilters()"
              class="font-semibold text-brand-600 hover:underline dark:text-indigo-400"
            >
              Limpar busca e filtro de status
            </button>
          </div>
        } @else if (viewMode() === 'kanban') {
          <!-- Visualização Kanban -->
          <div class="overflow-x-auto pb-2">
            <div class="grid min-w-[960px] grid-cols-5 gap-3">
              @for (col of statusOptions; track col.value) {
                <div
                  class="flex flex-col rounded-2xl border border-slate-200 border-t-4 bg-slate-100/70 p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-900/70"
                  [ngClass]="col.columnBorderClass"
                >
                  <div class="flex items-center justify-between px-1">
                    <h3 class="text-xs font-bold text-slate-800 dark:text-slate-100">{{ col.label }}</h3>
                    <span class="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-slate-600 shadow-sm dark:bg-slate-800 dark:text-slate-300">
                      {{ getKanbanItems(col.value).length }}
                    </span>
                  </div>

                  @if (getKanbanItems(col.value).length === 0) {
                    <div class="rounded-xl border border-dashed border-slate-300/80 p-4 text-center text-[11px] text-slate-400 dark:border-slate-700 dark:text-slate-500">
                      Nenhum edital nesta etapa
                    </div>
                  }

                  @for (item of getKanbanItems(col.value); track item.id) {
                    @let prova = getProvaInfo(item.concurso?.data_prova);
                    @let progress = getChecklistProgress(item);
                    <article class="rounded-xl border border-slate-200 bg-white p-3 shadow-sm space-y-2 dark:border-slate-800 dark:bg-slate-900">
                      <div class="flex items-start justify-between gap-1.5">
                        <button
                          type="button"
                          (click)="openDetails(item)"
                          class="text-left text-xs font-bold text-slate-900 hover:text-brand-600 leading-snug dark:text-slate-100 dark:hover:text-indigo-400"
                        >
                          {{ item.concurso?.titulo || 'Concurso salvo' }}
                        </button>
                        @if (item.concurso?.status === 'retificado') {
                          <span class="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                            Retif.
                          </span>
                        }
                      </div>

                      <p class="text-[11px] text-slate-500 truncate dark:text-slate-400">
                        {{ item.concurso?.orgao }} • {{ item.concurso?.uf || 'BR' }}
                      </p>

                      <div class="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                        @if (item.concurso?.data_prova) {
                          <span class="rounded-full px-2 py-0.5" [ngClass]="deadlineBadgeClass(prova.urgency)">
                            Prova: {{ prova.label }}
                          </span>
                        }
                        @if (progress.total > 0) {
                          <span class="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            ✓ {{ progress.done }}/{{ progress.total }}
                          </span>
                        }
                      </div>

                      <select
                        [ngModel]="item.status_candidato"
                        (ngModelChange)="atualizarStatus(item, $event)"
                        aria-label="Mover status"
                        class="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        @for (opt of statusOptions; track opt.value) {
                          <option [value]="opt.value">{{ opt.label }}</option>
                        }
                      </select>
                    </article>
                  }
                </div>
              }
            </div>
          </div>
        } @else {
          <!-- Visualização em Cards -->
          <div class="grid grid-cols-1 gap-4 xl:grid-cols-2">
            @for (item of filteredItens(); track item.id) {
              @let insc = getInscricaoInfo(item.concurso?.inscricao_fim);
              @let prova = getProvaInfo(item.concurso?.data_prova);
              @let progress = getChecklistProgress(item);
              @let tasks = getTasks(item);
              @let isChecklistOpen = expandedChecklistIds().has(item.concurso_id);

              <article
                class="flex flex-col rounded-2xl border bg-white p-5 shadow-sm space-y-4 transition dark:bg-slate-900"
                [ngClass]="
                  insc.urgency === 'critical' || prova.urgency === 'critical'
                    ? 'border-red-300 ring-1 ring-red-100 dark:border-red-800 dark:ring-red-950/60'
                    : item.concurso?.status === 'retificado'
                      ? 'border-amber-200 dark:border-amber-800/70'
                      : 'border-slate-200 dark:border-slate-800'
                "
              >
                <!-- Cabeçalho do Card -->
                <div class="flex items-start justify-between gap-3">
                  <div class="space-y-1 min-w-0">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span
                        class="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                        [ngClass]="getStatusMeta(item.status_candidato).badgeClass"
                      >
                        {{ getStatusMeta(item.status_candidato).label }}
                      </span>
                      @if (item.concurso?.uf) {
                        <span class="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {{ item.concurso?.uf }}
                        </span>
                      }
                      @if (item.concurso?.status === 'retificado') {
                        <button
                          type="button"
                          (click)="openTimeline(item)"
                          class="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:hover:bg-amber-900/70"
                          title="Clique para ver o que mudou na retificação"
                        >
                          ⚠ Retificado — ver mudanças
                        </button>
                      }
                    </div>

                    <h3 class="text-sm font-bold text-slate-900 leading-snug dark:text-slate-100">
                      {{ item.concurso?.titulo || 'Concurso salvo' }}
                    </h3>
                    <p class="text-xs text-slate-500 dark:text-slate-400">
                      {{ item.concurso?.orgao }}
                      @if (item.concurso?.banca) {
                        • Banca: <strong class="text-slate-700 dark:text-slate-200">{{ item.concurso?.banca }}</strong>
                      }
                    </p>
                  </div>

                  <!-- Remover com confirmação inline -->
                  <div class="shrink-0">
                    @if (confirmRemoveId() === item.concurso_id) {
                      <div class="flex items-center gap-1">
                        <button
                          type="button"
                          (click)="remover(item.concurso_id)"
                          class="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          (click)="confirmRemoveId.set(null)"
                          class="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          Cancelar
                        </button>
                      </div>
                    } @else {
                      <button
                        type="button"
                        (click)="confirmRemoveId.set(item.concurso_id)"
                        class="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/70 dark:text-red-400 dark:hover:bg-red-950/50"
                      >
                        Remover
                      </button>
                    }
                  </div>
                </div>

                <!-- Status + Prazos com Contagem Regressiva -->
                <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-xs">
                  <div>
                    <label class="block font-medium text-slate-600 mb-1 dark:text-slate-300">Meu Status</label>
                    <select
                      [ngModel]="item.status_candidato"
                      (ngModelChange)="atualizarStatus(item, $event)"
                      class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      @for (opt of statusOptions; track opt.value) {
                        <option [value]="opt.value">{{ opt.label }}</option>
                      }
                    </select>
                  </div>

                  <div class="rounded-xl bg-slate-50 px-3 py-2 flex flex-col justify-center gap-0.5 dark:bg-slate-800/70">
                    <span class="text-[11px] text-slate-400">Fim das Inscrições</span>
                    <span class="font-bold text-slate-800 dark:text-slate-100">
                      {{ item.concurso?.inscricao_fim ? (item.concurso?.inscricao_fim | date: 'dd/MM/yyyy') : 'Consultar' }}
                    </span>
                    <span
                      class="w-fit rounded-full px-2 py-0.5 text-[10px] font-semibold"
                      [ngClass]="deadlineBadgeClass(insc.urgency)"
                    >
                      {{ insc.label }}
                    </span>
                  </div>

                  <div class="rounded-xl bg-slate-50 px-3 py-2 flex flex-col justify-center gap-0.5 dark:bg-slate-800/70">
                    <span class="text-[11px] text-slate-400">Data da Prova</span>
                    <span class="font-bold text-slate-800 dark:text-slate-100">
                      {{ item.concurso?.data_prova ? (item.concurso?.data_prova | date: 'dd/MM/yyyy') : 'A definir' }}
                    </span>
                    <span
                      class="w-fit rounded-full px-2 py-0.5 text-[10px] font-semibold"
                      [ngClass]="deadlineBadgeClass(prova.urgency)"
                    >
                      {{ prova.label }}
                    </span>
                  </div>
                </div>

                <!-- Checklist de Preparação / Matérias -->
                <div class="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                  <button
                    type="button"
                    (click)="toggleChecklistPanel(item.concurso_id)"
                    class="flex w-full items-center justify-between gap-2 text-left"
                  >
                    <div class="flex items-center gap-2">
                      <span class="text-xs font-bold text-slate-800 dark:text-slate-100">
                        Checklist de Preparação
                      </span>
                      <span class="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 border border-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                        {{ progress.done }}/{{ progress.total }}
                        @if (progress.total > 0) {
                          • {{ progress.percent }}%
                        }
                      </span>
                    </div>
                    <span class="text-[11px] font-semibold text-brand-600 dark:text-indigo-400">
                      {{ isChecklistOpen ? 'Recolher ▲' : 'Gerenciar ▼' }}
                    </span>
                  </button>

                  <!-- Barra de progresso -->
                  <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <div
                      class="h-full rounded-full bg-emerald-500 transition-all duration-300"
                      [style.width.%]="progress.percent"
                    ></div>
                  </div>

                  @if (isChecklistOpen) {
                    <div class="space-y-2 pt-1">
                      @if (tasks.length === 0) {
                        <p class="text-[11px] text-slate-500 dark:text-slate-400">
                          Adicione etapas ou matérias abaixo para acompanhar seu avanço neste edital.
                        </p>
                      } @else {
                        <ul class="space-y-1.5">
                          @for (task of tasks; track task.id) {
                            <li class="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 border border-slate-200/80 dark:border-slate-700 dark:bg-slate-900">
                              <label class="flex flex-1 items-center gap-2 text-xs cursor-pointer min-w-0">
                                <input
                                  type="checkbox"
                                  [checked]="task.concluido"
                                  (change)="toggleTask(item, task.id)"
                                  class="h-3.5 w-3.5 rounded accent-emerald-600"
                                />
                                <span
                                  class="truncate"
                                  [ngClass]="
                                    task.concluido
                                      ? 'text-slate-400 line-through dark:text-slate-500'
                                      : 'text-slate-800 dark:text-slate-100'
                                  "
                                >
                                  {{ task.texto }}
                                </span>
                              </label>
                              <button
                                type="button"
                                (click)="removeTask(item, task.id)"
                                class="text-slate-400 hover:text-red-600 text-xs px-1 dark:hover:text-red-400"
                                aria-label="Remover tarefa"
                              >
                                ✕
                              </button>
                            </li>
                          }
                        </ul>
                      }

                      <!-- Adicionar nova tarefa -->
                      <div class="flex items-center gap-2">
                        <input
                          type="text"
                          [ngModel]="draftTasks()[item.concurso_id] || ''"
                          (ngModelChange)="setDraftTask(item.concurso_id, $event)"
                          (keyup.enter)="addTask(item)"
                          placeholder="Nova matéria ou tarefa..."
                          class="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-400"
                        />
                        <button
                          type="button"
                          (click)="addTask(item)"
                          class="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                        >
                          Adicionar
                        </button>
                      </div>

                      <!-- Sugestões rápidas -->
                      <div class="flex flex-wrap items-center gap-1 pt-0.5">
                        <span class="text-[10px] font-medium text-slate-400 mr-0.5">Rápido:</span>
                        @for (sug of getAvailableSuggestions(item); track sug) {
                          <button
                            type="button"
                            (click)="addTask(item, sug)"
                            class="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:border-brand-500 hover:text-brand-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-400 dark:hover:text-indigo-300"
                          >
                            + {{ sug }}
                          </button>
                        }
                      </div>
                    </div>
                  }
                </div>

                <!-- Anotações de estudo com feedback de salvamento -->
                <div class="space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <label class="text-xs font-medium text-slate-600 dark:text-slate-300">Anotações de estudo</label>
                    <div class="flex items-center gap-2 text-[11px]">
                      @if (saveState()[item.concurso_id] === 'saving') {
                        <span class="text-slate-400">Salvando...</span>
                      } @else if (saveState()[item.concurso_id] === 'saved') {
                        <span class="font-semibold text-emerald-600 dark:text-emerald-400">Salvo ✓</span>
                      }
                      @if (isNoteDirty(item)) {
                        <button
                          type="button"
                          (click)="saveNotes(item)"
                          class="font-semibold text-brand-600 hover:underline dark:text-indigo-400"
                        >
                          Salvar notas
                        </button>
                      }
                    </div>
                  </div>
                  <textarea
                    rows="2"
                    [ngModel]="getDraftNote(item)"
                    (ngModelChange)="setDraftNote(item.concurso_id, $event)"
                    (blur)="saveNotes(item)"
                    placeholder="Ex: Focar em Direito Administrativo, revisar provas anteriores da banca..."
                    class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-400"
                  ></textarea>
                </div>

                <!-- Barra de Ações Rápidas -->
                <div class="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div class="flex flex-wrap items-center gap-2 text-xs font-medium">
                    @if (item.concurso?.pdf_url) {
                      <a
                        [href]="item.concurso?.pdf_url"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="text-brand-600 hover:underline dark:text-indigo-400"
                      >
                        Edital PDF ↗
                      </a>
                    }
                    @if (item.concurso?.source_url) {
                      <a
                        [href]="item.concurso?.source_url"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="text-slate-600 hover:underline dark:text-slate-400"
                      >
                        Página Oficial ↗
                      </a>
                    }
                  </div>

                  <div class="flex flex-wrap items-center gap-1.5">
                    @if (getGoogleCalendarLink(item); as gcalUrl) {
                      <a
                        [href]="gcalUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        title="Adicionar próxima data ao Google Calendar"
                      >
                        + Google Agenda
                      </a>
                    }
                    @if (hasCalendarDates(item)) {
                      <button
                        type="button"
                        (click)="exportItemIcs(item)"
                        class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        title="Baixar datas deste concurso em .ics"
                      >
                        .ics
                      </button>
                    }
                    @if (item.concurso) {
                      <button
                        type="button"
                        (click)="openDetails(item)"
                        class="rounded-lg bg-brand-50 px-2.5 py-1.5 text-[11px] font-semibold text-brand-700 hover:bg-indigo-100 dark:bg-indigo-950/70 dark:text-indigo-300 dark:hover:bg-indigo-900/70"
                      >
                        Ver Cargos
                      </button>
                      <button
                        type="button"
                        (click)="openTimeline(item)"
                        class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        Histórico
                      </button>
                    }
                  </div>
                </div>
              </article>
            }
          </div>
        }
      </section>

      <app-concurso-detalhe-modal
        [concurso]="detailConcurso()"
        (closed)="detailConcurso.set(null)"
        (openTimeline)="openTimelineByConcurso($event)"
      />

      <app-retificacao-timeline
        [concurso]="timelineConcurso()"
        [versoes]="versoes()"
        [loading]="loadingVersoes()"
        (closed)="timelineConcurso.set(null)"
      />
    }
  `,
})
export class MeusEstudosComponent {
  private readonly supabase = inject(SupabaseService);

  readonly isDemoMode = this.supabase.isDemoMode;
  readonly currentUser = this.supabase.currentUser;
  readonly openAuthRequested = output<void>();
  readonly goToFeedRequested = output<void>();

  readonly statusOptions = STATUS_OPTIONS;
  readonly itens = signal<CandidatoConcurso[]>([]);
  readonly loading = signal<boolean>(false);
  readonly errorMessage = signal<string>('');

  // Controles de visualização e filtro
  readonly viewMode = signal<ViewMode>('cards');
  readonly statusFilter = signal<StatusCandidato | 'todos'>('todos');
  readonly searchTerm = signal<string>('');
  readonly sortBy = signal<StudySort>('proxima_prova');

  // Estados por card
  readonly expandedChecklistIds = signal<Set<string>>(new Set());
  readonly confirmRemoveId = signal<string | null>(null);
  readonly draftNotes = signal<Record<string, string>>({});
  readonly draftTasks = signal<Record<string, string>>({});
  readonly saveState = signal<Record<string, 'idle' | 'saving' | 'saved'>>({});

  // Modais existentes
  readonly detailConcurso = signal<Concurso | null>(null);
  readonly timelineConcurso = signal<Concurso | null>(null);
  readonly versoes = signal<ConcursoVersao[]>([]);
  readonly loadingVersoes = signal<boolean>(false);

  readonly summary = computed(() => {
    const list = this.itens();
    let pendentes = 0;
    let ativos = 0;
    let realizados = 0;
    let proximaProva: { titulo: string; days: number; label: string } | null = null;

    for (const item of list) {
      if (item.status_candidato === 'vou_prestar' || item.status_candidato === 'isencao_solicitada') {
        pendentes += 1;
      } else if (item.status_candidato === 'inscrito' || item.status_candidato === 'estudando') {
        ativos += 1;
      } else if (item.status_candidato === 'realizado') {
        realizados += 1;
      }

      const days = diffDaysFromToday(item.concurso?.data_prova);
      if (days !== null && days >= 0 && item.status_candidato !== 'realizado') {
        if (!proximaProva || days < proximaProva.days) {
          proximaProva = {
            titulo: item.concurso?.titulo || 'Concurso',
            days,
            label: days === 0 ? 'Hoje!' : days === 1 ? 'Amanhã!' : `Em ${days} dias`,
          };
        }
      }
    }

    return { total: list.length, pendentes, ativos, realizados, proximaProva };
  });

  readonly filteredItens = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const filter = this.statusFilter();
    const sort = this.sortBy();

    const filtered = this.itens().filter((item) => {
      if (filter !== 'todos' && item.status_candidato !== filter) {
        return false;
      }
      if (!term) return true;
      const c = item.concurso;
      const hay = [
        c?.titulo ?? '',
        c?.orgao ?? '',
        c?.banca ?? '',
        c?.uf ?? '',
        item.anotacoes ?? '',
        ...(c?.cargos ?? []).map((cargo) => cargo.nome),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(term);
    });

    return [...filtered].sort((a, b) => {
      switch (sort) {
        case 'inscricao_proxima':
          return (a.concurso?.inscricao_fim ?? '9999-12-31').localeCompare(
            b.concurso?.inscricao_fim ?? '9999-12-31'
          );
        case 'maior_salario':
          return (b.concurso?.remuneracao_max ?? 0) - (a.concurso?.remuneracao_max ?? 0);
        case 'atualizados':
          return (b.updated_at ?? '').localeCompare(a.updated_at ?? '');
        default: {
          const da = diffDaysFromToday(a.concurso?.data_prova);
          const db = diffDaysFromToday(b.concurso?.data_prova);
          const scoreA = da === null ? 100_000 : da < 0 ? 50_000 + Math.abs(da) : da;
          const scoreB = db === null ? 100_000 : db < 0 ? 50_000 + Math.abs(db) : db;
          return scoreA - scoreB;
        }
      }
    });
  });

  constructor() {
    effect(() => {
      if (this.isDemoMode() || this.currentUser()) {
        void this.load();
      } else {
        this.itens.set([]);
      }
    });
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const list = await this.supabase.listMeusConcursos();
      this.itens.set(list);
      const notesMap: Record<string, string> = {};
      for (const item of list) {
        notesMap[item.concurso_id] = item.anotacoes ?? '';
      }
      this.draftNotes.set(notesMap);
    } catch {
      this.errorMessage.set('Não foi possível carregar seus concursos salvos. Tente novamente.');
    } finally {
      this.loading.set(false);
    }
  }

  countByStatus(status: StatusCandidato): number {
    return this.itens().filter((i) => i.status_candidato === status).length;
  }

  getKanbanItems(status: StatusCandidato): CandidatoConcurso[] {
    return this.filteredItens().filter((i) => i.status_candidato === status);
  }

  getStatusMeta(status: StatusCandidato): StatusMeta {
    return STATUS_OPTIONS.find((s) => s.value === status) ?? STATUS_OPTIONS[0];
  }

  getInscricaoInfo(dateStr: string | null | undefined): DeadlineInfo {
    return getInscricaoDeadline(dateStr);
  }

  getProvaInfo(dateStr: string | null | undefined): DeadlineInfo {
    return getProvaDeadline(dateStr);
  }

  deadlineBadgeClass(urgency: DeadlineInfo['urgency']): string {
    switch (urgency) {
      case 'critical':
        return 'bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300';
      case 'warning':
        return 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300';
      case 'normal':
        return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
      case 'past':
        return 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400';
      default:
        return 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';
    }
  }

  resetLocalFilters(): void {
    this.statusFilter.set('todos');
    this.searchTerm.set('');
  }

  // --- Checklist de tarefas/matérias ---
  getTasks(item: CandidatoConcurso): ChecklistItem[] {
    return Array.isArray(item.checklist_estudo) ? item.checklist_estudo : [];
  }

  getChecklistProgress(item: CandidatoConcurso): { done: number; total: number; percent: number } {
    const tasks = this.getTasks(item);
    const total = tasks.length;
    const done = tasks.filter((t) => t.concluido).length;
    return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
  }

  toggleChecklistPanel(concursoId: string): void {
    this.expandedChecklistIds.update((prev) => {
      const next = new Set(prev);
      if (next.has(concursoId)) {
        next.delete(concursoId);
      } else {
        next.add(concursoId);
      }
      return next;
    });
  }

  setDraftTask(concursoId: string, value: string): void {
    this.draftTasks.update((prev) => ({ ...prev, [concursoId]: value }));
  }

  getAvailableSuggestions(item: CandidatoConcurso): string[] {
    const existing = new Set(this.getTasks(item).map((t) => t.texto.toLowerCase()));
    return QUICK_TASK_SUGGESTIONS.filter((s) => !existing.has(s.toLowerCase())).slice(0, 5);
  }

  async addTask(item: CandidatoConcurso, preset?: string): Promise<void> {
    const raw = (preset ?? this.draftTasks()[item.concurso_id] ?? '').trim();
    if (!raw) return;

    const newTask: ChecklistItem = {
      id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      texto: raw,
      concluido: false,
    };
    const nextTasks = [...this.getTasks(item), newTask];
    if (!preset) {
      this.setDraftTask(item.concurso_id, '');
    }
    await this.persistItem(item, item.status_candidato, this.getDraftNote(item), nextTasks);
  }

  async toggleTask(item: CandidatoConcurso, taskId: string): Promise<void> {
    const nextTasks = this.getTasks(item).map((t) =>
      t.id === taskId ? { ...t, concluido: !t.concluido } : t
    );
    await this.persistItem(item, item.status_candidato, this.getDraftNote(item), nextTasks);
  }

  async removeTask(item: CandidatoConcurso, taskId: string): Promise<void> {
    const nextTasks = this.getTasks(item).filter((t) => t.id !== taskId);
    await this.persistItem(item, item.status_candidato, this.getDraftNote(item), nextTasks);
  }

  // --- Status & Anotações ---
  getDraftNote(item: CandidatoConcurso): string {
    const map = this.draftNotes();
    return Object.prototype.hasOwnProperty.call(map, item.concurso_id)
      ? map[item.concurso_id]
      : item.anotacoes ?? '';
  }

  setDraftNote(concursoId: string, value: string): void {
    this.draftNotes.update((prev) => ({ ...prev, [concursoId]: value }));
    this.saveState.update((prev) => ({ ...prev, [concursoId]: 'idle' }));
  }

  isNoteDirty(item: CandidatoConcurso): boolean {
    return this.getDraftNote(item) !== (item.anotacoes ?? '');
  }

  async atualizarStatus(item: CandidatoConcurso, status: StatusCandidato): Promise<void> {
    await this.persistItem(item, status, this.getDraftNote(item), this.getTasks(item));
  }

  async saveNotes(item: CandidatoConcurso): Promise<void> {
    const note = this.getDraftNote(item);
    if (note === (item.anotacoes ?? '')) return;
    await this.persistItem(item, item.status_candidato, note, this.getTasks(item));
  }

  private async persistItem(
    item: CandidatoConcurso,
    status: StatusCandidato,
    anotacoes: string,
    tasks: ChecklistItem[]
  ): Promise<void> {
    this.errorMessage.set('');
    this.saveState.update((prev) => ({ ...prev, [item.concurso_id]: 'saving' }));
    try {
      const updated = await this.supabase.upsertMeuConcurso(
        item.concurso_id,
        status,
        anotacoes,
        tasks
      );
      this.itens.update((list) =>
        list.map((i) => (i.concurso_id === item.concurso_id ? updated : i))
      );
      this.draftNotes.update((prev) => ({ ...prev, [item.concurso_id]: updated.anotacoes ?? '' }));
      this.saveState.update((prev) => ({ ...prev, [item.concurso_id]: 'saved' }));
    } catch {
      this.saveState.update((prev) => ({ ...prev, [item.concurso_id]: 'idle' }));
      this.errorMessage.set('Erro ao salvar alterações. Verifique sua conexão e tente novamente.');
    }
  }

  async remover(concursoId: string): Promise<void> {
    this.errorMessage.set('');
    try {
      await this.supabase.removeMeuConcurso(concursoId);
      this.itens.update((list) => list.filter((i) => i.concurso_id !== concursoId));
      this.confirmRemoveId.set(null);
    } catch {
      this.errorMessage.set('Não foi possível remover o concurso.');
    }
  }

  // --- Agenda & Exportação ---
  hasCalendarDates(item: CandidatoConcurso): boolean {
    return Boolean(item.concurso?.inscricao_fim || item.concurso?.data_prova);
  }

  getGoogleCalendarLink(item: CandidatoConcurso): string | null {
    if (!item.concurso) return null;
    const events = buildConcursoCalendarEvents(item.concurso);
    if (events.length === 0) return null;
    // Prioriza a data da prova se existir; caso contrário usa o fim da inscrição
    const preferred = events.find((e) => e.uid.startsWith('prova-')) ?? events[0];
    return buildGoogleCalendarUrl(preferred);
  }

  exportItemIcs(item: CandidatoConcurso): void {
    if (!item.concurso) return;
    const events = buildConcursoCalendarEvents(item.concurso);
    if (events.length === 0) return;
    const slug = item.concurso.titulo
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 40);
    downloadTextFile(`croncurso-${slug}.ics`, buildIcsContent(events), 'text/calendar;charset=utf-8');
  }

  exportAllIcs(): void {
    const events = this.itens().flatMap((item) =>
      item.concurso ? buildConcursoCalendarEvents(item.concurso) : []
    );
    if (events.length === 0) {
      this.errorMessage.set('Nenhum dos concursos salvos possui data de inscrição ou prova definida.');
      return;
    }
    downloadTextFile('croncurso-meus-estudos.ics', buildIcsContent(events), 'text/calendar;charset=utf-8');
  }

  exportCsv(): void {
    const escape = (val: unknown): string =>
      `"${String(val ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;

    const header = [
      'Título',
      'Órgão',
      'UF',
      'Banca',
      'Meu Status',
      'Fim Inscrição',
      'Data da Prova',
      'Progresso Checklist',
      'Anotações',
      'Link Oficial',
    ].join(';');

    const rows = this.itens().map((item) => {
      const progress = this.getChecklistProgress(item);
      return [
        escape(item.concurso?.titulo),
        escape(item.concurso?.orgao),
        escape(item.concurso?.uf),
        escape(item.concurso?.banca),
        escape(this.getStatusMeta(item.status_candidato).label),
        escape(item.concurso?.inscricao_fim),
        escape(item.concurso?.data_prova),
        escape(`${progress.done}/${progress.total} (${progress.percent}%)`),
        escape(item.anotacoes),
        escape(item.concurso?.source_url),
      ].join(';');
    });

    downloadTextFile(
      'croncurso-meus-estudos.csv',
      '\uFEFF' + [header, ...rows].join('\r\n'),
      'text/csv;charset=utf-8'
    );
  }

  // --- Modais de detalhes e histórico ---
  openDetails(item: CandidatoConcurso): void {
    if (item.concurso) {
      this.detailConcurso.set(item.concurso);
    }
  }

  openTimeline(item: CandidatoConcurso): void {
    if (item.concurso) {
      void this.openTimelineByConcurso(item.concurso);
    }
  }

  async openTimelineByConcurso(concurso: Concurso): Promise<void> {
    this.timelineConcurso.set(concurso);
    this.loadingVersoes.set(true);
    try {
      this.versoes.set(await this.supabase.listVersoes(concurso.id));
    } finally {
      this.loadingVersoes.set(false);
    }
  }
}
