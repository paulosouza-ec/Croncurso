import { CommonModule } from '@angular/common';
import { Component, effect, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CandidatoConcurso, StatusCandidato } from '../../models/concurso.model';
import { SupabaseService } from '../../services/supabase.service';

const STATUS_OPTIONS: { value: StatusCandidato; label: string }[] = [
  { value: 'vou_prestar', label: 'Vou prestar' },
  { value: 'isencao_solicitada', label: 'Isenção solicitada' },
  { value: 'inscrito', label: 'Inscrito' },
  { value: 'estudando', label: 'Estudando' },
  { value: 'realizado', label: 'Realizado' },
];

@Component({
  selector: 'app-meus-estudos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (!isDemoMode() && !currentUser()) {
      <div class="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <h2 class="text-base font-bold text-slate-900">Faça login para acessar seu Checklist</h2>
        <p class="mt-1 text-xs text-slate-500">
          Acompanhe seus concursos, status de inscrição e anotações de estudo com segurança.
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
      <section class="space-y-4">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-base font-bold text-slate-900">Meus Estudos &amp; Checklist</h2>
            <p class="text-xs text-slate-500">
              Organize os editais que você vai prestar e registre seu progresso.
            </p>
          </div>
          <span class="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            {{ itens().length }} salvo(s)
          </span>
        </div>

        @if (loading()) {
          <div class="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Carregando seu checklist...
          </div>
        } @else if (itens().length === 0) {
          <div class="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            Nenhum concurso salvo ainda. Clique em <strong>★ Salvar</strong> em qualquer edital no Feed!
          </div>
        } @else {
          <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
            @for (item of itens(); track item.id) {
              <article class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <h3 class="text-sm font-bold text-slate-900 leading-snug">
                      {{ item.concurso?.titulo || 'Concurso salvo' }}
                    </h3>
                    <p class="mt-0.5 text-xs text-slate-500">
                      {{ item.concurso?.orgao }} • {{ item.concurso?.uf || 'Nacional' }}
                    </p>
                  </div>
                  <button
                    type="button"
                    (click)="remover(item.concurso_id)"
                    class="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    Remover
                  </button>
                </div>

                <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                  <div>
                    <label class="block font-medium text-slate-600 mb-1">Status</label>
                    <select
                      [ngModel]="item.status_candidato"
                      (ngModelChange)="atualizar(item, $event, item.anotacoes)"
                      class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-brand-500 focus:outline-none"
                    >
                      @for (opt of statusOptions; track opt.value) {
                        <option [value]="opt.value">{{ opt.label }}</option>
                      }
                    </select>
                  </div>
                  <div class="rounded-lg bg-slate-50 px-3 py-1.5 flex flex-col justify-center">
                    <span class="text-slate-400">Data da Prova</span>
                    <span class="font-semibold text-slate-800">
                      {{ item.concurso?.data_prova ? (item.concurso?.data_prova | date: 'dd/MM/yyyy') : 'A definir' }}
                    </span>
                  </div>
                </div>

                <div>
                  <label class="block text-xs font-medium text-slate-600 mb-1">Anotações de estudo</label>
                  <textarea
                    rows="2"
                    [(ngModel)]="item.anotacoes"
                    (blur)="atualizar(item, item.status_candidato, item.anotacoes)"
                    placeholder="Ex: Focar em Direito Administrativo e Português..."
                    class="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-brand-500 focus:outline-none"
                  ></textarea>
                </div>
              </article>
            }
          </div>
        }
      </section>
    }
  `,
})
export class MeusEstudosComponent {
  private readonly supabase = inject(SupabaseService);

  readonly isDemoMode = this.supabase.isDemoMode;
  readonly currentUser = this.supabase.currentUser;
  readonly openAuthRequested = output<void>();

  readonly statusOptions = STATUS_OPTIONS;
  readonly itens = signal<CandidatoConcurso[]>([]);
  readonly loading = signal<boolean>(false);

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
    try {
      this.itens.set(await this.supabase.listMeusConcursos());
    } finally {
      this.loading.set(false);
    }
  }

  async atualizar(
    item: CandidatoConcurso,
    status: StatusCandidato,
    anotacoes: string
  ): Promise<void> {
    const updated = await this.supabase.upsertMeuConcurso(item.concurso_id, status, anotacoes);
    this.itens.update((list) => list.map((i) => (i.concurso_id === item.concurso_id ? updated : i)));
  }

  async remover(concursoId: string): Promise<void> {
    await this.supabase.removeMeuConcurso(concursoId);
    this.itens.update((list) => list.filter((i) => i.concurso_id !== concursoId));
  }
}
