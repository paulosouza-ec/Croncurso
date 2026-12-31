import { CommonModule } from '@angular/common';
import { Component, effect, inject, input, output, signal } from '@angular/core';
import { Concurso, ConcursoFonte } from '../../models/concurso.model';
import { SupabaseService } from '../../services/supabase.service';

@Component({
  selector: 'app-concurso-detalhe-modal',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (concurso(); as item) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm dark:bg-slate-950/75"
        (click)="closed.emit()"
      >
        <div
          class="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          (click)="$event.stopPropagation()"
        >
          <!-- Cabeçalho -->
          <div class="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <span class="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold uppercase text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300">
                  {{ item.status }}
                </span>
                @if (item.uf) {
                  <span class="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {{ item.uf }}
                  </span>
                }
                @if (item.esfera) {
                  <span class="text-xs capitalize text-slate-500 dark:text-slate-400">{{ item.esfera }}</span>
                }
                @if (item.confianca_extracao !== null) {
                  <span class="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    IA {{ (item.confianca_extracao * 100).toFixed(0) }}%
                  </span>
                }
              </div>
              <h2 class="mt-2 text-lg font-bold text-slate-900 dark:text-slate-100">{{ item.titulo }}</h2>
              <p class="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                {{ item.orgao }} • Banca: <strong class="text-slate-700 dark:text-slate-200">{{ item.banca || 'A definir' }}</strong>
              </p>
            </div>
            <button
              type="button"
              (click)="closed.emit()"
              class="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Fechar detalhes"
            >
              ✕
            </button>
          </div>

          <!-- Resumo IA -->
          @if (item.resumo_ia) {
            <div class="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
              {{ item.resumo_ia }}
            </div>
          }

          <!-- Datas e Totais -->
          <div class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div class="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40">
              <span class="block text-slate-400">Vagas Totais</span>
              <span class="mt-0.5 block text-sm font-bold text-slate-900 dark:text-slate-100">{{ item.vagas_totais ?? 'N/I' }}</span>
            </div>
            <div class="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40">
              <span class="block text-slate-400">Início Inscrições</span>
              <span class="mt-0.5 block text-sm font-bold text-slate-900 dark:text-slate-100">
                {{ item.inscricao_inicio ? (item.inscricao_inicio | date: 'dd/MM/yyyy') : 'Consultar' }}
              </span>
            </div>
            <div class="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40">
              <span class="block text-slate-400">Fim Inscrições</span>
              <span class="mt-0.5 block text-sm font-bold text-slate-900 dark:text-slate-100">
                {{ item.inscricao_fim ? (item.inscricao_fim | date: 'dd/MM/yyyy') : 'Consultar' }}
              </span>
            </div>
            <div class="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40">
              <span class="block text-slate-400">Data da Prova</span>
              <span class="mt-0.5 block text-sm font-bold text-slate-900 dark:text-slate-100">
                {{ item.data_prova ? (item.data_prova | date: 'dd/MM/yyyy') : 'A definir' }}
              </span>
            </div>
          </div>

          <!-- Tabela de Cargos -->
          <div class="mt-6">
            <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">
              Cargos Extraídos ({{ item.cargos.length }})
            </h3>

            @if (item.cargos.length === 0) {
              <div class="mt-2 rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Nenhum cargo detalhado foi extraído para este edital. Consulte o PDF oficial.
              </div>
            } @else {
              <div class="mt-2 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                <div class="overflow-x-auto">
                  <table class="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
                    <thead class="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                      <tr>
                        <th class="px-4 py-2.5">Cargo</th>
                        <th class="px-4 py-2.5">Escolaridade</th>
                        <th class="px-4 py-2.5">Vagas</th>
                        <th class="px-4 py-2.5">Remuneração</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                      @for (cargo of item.cargos; track $index) {
                        <tr class="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td class="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{{ cargo.nome }}</td>
                          <td class="px-4 py-2.5 capitalize text-slate-600 dark:text-slate-300">{{ cargo.escolaridade || 'N/I' }}</td>
                          <td class="px-4 py-2.5 text-slate-700 dark:text-slate-200">{{ cargo.vagas ?? 'CR' }}</td>
                          <td class="px-4 py-2.5 font-semibold text-emerald-700 dark:text-emerald-400">
                            {{ cargo.remuneracao !== null ? (cargo.remuneracao | currency: 'BRL':'symbol':'1.2-2') : 'Consultar' }}
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            }
          </div>

          <!-- Fontes secundárias deduplicadas -->
          @if (fontesSecundarias().length > 0) {
            <div class="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
              <p class="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Também encontrado em ({{ fontesSecundarias().length }})
              </p>
              <div class="mt-2 flex flex-wrap gap-2">
                @for (fonte of fontesSecundarias(); track fonte.id) {
                  <a
                    [href]="fonte.source_url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-brand-400 hover:text-brand-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-400 dark:hover:text-indigo-300"
                  >
                    <span>{{ fonte.source_name }}</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                }
              </div>
            </div>
          }

          <!-- Rodapé -->
          <div class="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div class="flex items-center gap-4 text-xs font-semibold">
              @if (item.pdf_url) {
                <a
                  [href]="item.pdf_url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-brand-600 hover:underline dark:text-indigo-400"
                >
                  Abrir Edital PDF ↗
                </a>
              }
              <a
                [href]="item.source_url"
                target="_blank"
                rel="noopener noreferrer"
                class="text-slate-600 hover:underline dark:text-slate-400"
              >
                Página Oficial ↗
              </a>
            </div>

            <button
              type="button"
              (click)="closed.emit(); openTimeline.emit(item)"
              class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Histórico / Retificações
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ConcursoDetalheModalComponent {
  private readonly supabase = inject(SupabaseService);
  readonly concurso = input<Concurso | null>(null);
  readonly closed = output<void>();
  readonly openTimeline = output<Concurso>();
  readonly fontesSecundarias = signal<ConcursoFonte[]>([]);

  constructor() {
    effect(() => {
      const current = this.concurso();
      if (!current) {
        this.fontesSecundarias.set([]);
        return;
      }
      void this.supabase
        .listConcursoFontes(current.id)
        .then((rows) => this.fontesSecundarias.set(rows))
        .catch(() => this.fontesSecundarias.set([]));
    });
  }
}
