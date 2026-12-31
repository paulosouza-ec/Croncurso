import { CommonModule } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { Concurso, ConcursoVersao } from '../../models/concurso.model';

@Component({
  selector: 'app-retificacao-timeline',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (concurso(); as item) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-end bg-slate-900/60 backdrop-blur-sm dark:bg-slate-950/75"
        (click)="closed.emit()"
      >
        <div
          class="h-full w-full max-w-xl overflow-y-auto bg-white p-6 shadow-2xl dark:border-l dark:border-slate-800 dark:bg-slate-900"
          (click)="$event.stopPropagation()"
        >
          <div class="flex items-start justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <span class="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-indigo-400">
                Histórico de Versões &amp; Retificações
              </span>
              <h2 class="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">{{ item.titulo }}</h2>
              <p class="text-sm text-slate-500 dark:text-slate-400">{{ item.orgao }} • {{ item.uf || 'Nacional' }}</p>
            </div>
            <button
              type="button"
              (click)="closed.emit()"
              class="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Fechar histórico"
            >
              ✕
            </button>
          </div>

          <div class="mt-6">
            @if (loading()) {
              <div class="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Carregando linha do tempo...
              </div>
            } @else if (versoes().length === 0) {
              <div class="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Nenhuma versão registrada para este concurso.
              </div>
            } @else {
              <ol class="relative border-l-2 border-slate-200 ml-3 space-y-6 dark:border-slate-700">
                @for (v of versoes(); track v.id) {
                  <li class="ml-6">
                    <span
                      class="absolute -left-[9px] flex h-4 w-4 items-center justify-center rounded-full ring-4 ring-white dark:ring-slate-900"
                      [ngClass]="
                        v.tipo_evento === 'retificacao'
                          ? 'bg-amber-500'
                          : 'bg-brand-600'
                      "
                    ></span>

                    <div class="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex items-center gap-2">
                          <span class="text-xs font-bold text-slate-700 dark:text-slate-200">Versão {{ v.versao }}</span>
                          <span
                            class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                            [ngClass]="
                              v.tipo_evento === 'retificacao'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300'
                            "
                          >
                            {{ v.tipo_evento === 'retificacao' ? 'Retificação' : 'Edital Inicial' }}
                          </span>
                          @if (v.raw_diff_meta.impacto; as impacto) {
                            <span class="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                              Impacto: {{ impacto }}
                            </span>
                          }
                        </div>
                        <time class="text-xs text-slate-500 dark:text-slate-400">
                          {{ v.created_at | date: 'dd/MM/yyyy HH:mm' }}
                        </time>
                      </div>

                      <p class="mt-2 text-sm text-slate-700 dark:text-slate-300">
                        {{ v.resumo_mudancas || 'Sem resumo de alterações registrado.' }}
                      </p>

                      @if (v.raw_diff_meta.campos_afetados?.length) {
                        <div class="mt-3 flex flex-wrap gap-1.5">
                          @for (campo of v.raw_diff_meta.campos_afetados; track campo) {
                            <span class="rounded bg-white px-2 py-0.5 text-xs font-mono text-slate-600 border border-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                              {{ campo }}
                            </span>
                          }
                        </div>
                      }

                      <div class="mt-3 flex items-center justify-between text-xs text-slate-400">
                        <span class="font-mono">SHA-256: {{ v.content_hash.slice(0, 12) }}...</span>
                        @if (v.pdf_url) {
                          <a
                            [href]="v.pdf_url"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="font-medium text-brand-600 hover:underline dark:text-indigo-400"
                          >
                            Abrir PDF desta versão ↗
                          </a>
                        }
                      </div>
                    </div>
                  </li>
                }
              </ol>
            }
          </div>
        </div>
      </div>
    }
  `,
})
export class RetificacaoTimelineComponent {
  readonly concurso = input<Concurso | null>(null);
  readonly versoes = input<ConcursoVersao[]>([]);
  readonly loading = input<boolean>(false);
  readonly closed = output<void>();
}
