import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, output, signal } from '@angular/core';
import { ScraperRun } from '../../models/concurso.model';
import { SupabaseService } from '../../services/supabase.service';
import { FontesScrapingComponent } from '../fontes-scraping/fontes-scraping.component';

@Component({
  selector: 'app-scraper-health',
  standalone: true,
  imports: [CommonModule, FontesScrapingComponent],
  template: `
    <section class="space-y-8">
      <app-fontes-scraping (openAuthRequested)="openAuthRequested.emit()" />

      <div class="space-y-4">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-base font-bold text-slate-900 dark:text-slate-100">Painel de Saúde das Fontes</h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              Telemetria das execuções periódicas do worker no GitHub Actions (cron 12h).
            </p>
          </div>
          <button
            type="button"
            (click)="loadRuns()"
            class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Atualizar
          </button>
        </div>

        <div class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div class="overflow-x-auto">
            <table class="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
              <thead class="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th class="px-4 py-3">Fonte</th>
                  <th class="px-4 py-3">Status</th>
                  <th class="px-4 py-3">Encontrados</th>
                  <th class="px-4 py-3">Novos</th>
                  <th class="px-4 py-3">Retificados</th>
                  <th class="px-4 py-3">Duplicados</th>
                  <th class="px-4 py-3">Duração</th>
                  <th class="px-4 py-3">Execução</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                @for (run of runs(); track run.id) {
                  <tr class="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td class="px-4 py-3 font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {{ run.fonte_nome }}
                    </td>
                    <td class="px-4 py-3">
                      <span
                        class="rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase"
                        [ngClass]="{
                          'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300': run.status === 'ok',
                          'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300': run.status === 'parcial',
                          'bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300': run.status === 'erro'
                        }"
                      >
                        {{ run.status }}
                      </span>
                    </td>
                    <td class="px-4 py-3 text-slate-700 dark:text-slate-300">{{ run.itens_encontrados }}</td>
                    <td class="px-4 py-3 font-medium text-emerald-700 dark:text-emerald-400">{{ run.novos }}</td>
                    <td class="px-4 py-3 font-medium text-amber-700 dark:text-amber-400">{{ run.retificados }}</td>
                    <td class="px-4 py-3 font-medium text-slate-500 dark:text-slate-400">{{ run.duplicados ?? 0 }}</td>
                    <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                      {{ run.duracao_ms !== null ? run.duracao_ms + ' ms' : '-' }}
                    </td>
                    <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                      {{ run.started_at | date: 'dd/MM/yyyy HH:mm' }}
                    </td>
                  </tr>
                  @if (run.erro_mensagem) {
                    <tr class="bg-red-50/50 dark:bg-red-950/30">
                      <td colspan="8" class="px-4 py-2 text-xs font-mono text-red-700 dark:text-red-300">
                        Erro: {{ run.erro_mensagem }}
                      </td>
                    </tr>
                  }
                } @empty {
                  <tr>
                    <td colspan="8" class="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      Nenhuma execução registrada ainda.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  `,
})
export class ScraperHealthComponent implements OnInit {
  private readonly supabase = inject(SupabaseService);
  readonly openAuthRequested = output<void>();
  readonly runs = signal<ScraperRun[]>([]);

  async ngOnInit(): Promise<void> {
    await this.loadRuns();
  }

  async loadRuns(): Promise<void> {
    this.runs.set(await this.supabase.listScraperRuns());
  }
}
