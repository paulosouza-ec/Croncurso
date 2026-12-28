import { CommonModule } from '@angular/common';
import { Component, effect, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertaUsuario } from '../../models/concurso.model';
import { SupabaseService } from '../../services/supabase.service';

@Component({
  selector: 'app-alertas-perfil',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (!isDemoMode() && !currentUser()) {
      <div class="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <h2 class="text-base font-bold text-slate-900">Faça login para gerenciar seus alertas</h2>
        <p class="mt-1 text-xs text-slate-500">
          Seus perfis de alerta são protegidos por Row Level Security (RLS) no Supabase.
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
      <div class="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <!-- Formulário de Novo Perfil -->
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 class="text-base font-bold text-slate-900">Novo Perfil de Alerta (Telegram)</h2>
        <p class="mt-1 text-xs text-slate-500">
          Receba notificações gratuitas assim que um edital ou retificação compatível for detectado.
        </p>

        <form class="mt-4 space-y-3" (ngSubmit)="criarAlerta()">
          <div>
            <label class="block text-xs font-medium text-slate-700 mb-1">Nome do Perfil</label>
            <input
              type="text"
              required
              [(ngModel)]="nomePerfil"
              name="nomePerfil"
              placeholder="Ex: TI Federal / Tribunais"
              data-testid="alert-name-input"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 mb-1">Telegram Chat ID</label>
            <input
              type="text"
              required
              [(ngModel)]="telegramChatId"
              name="telegramChatId"
              placeholder="Ex: 123456789"
              data-testid="alert-chatid-input"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
            />
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-xs font-medium text-slate-700 mb-1">UFs (separadas por vírgula)</label>
              <input
                type="text"
                [(ngModel)]="ufsRaw"
                name="ufsRaw"
                placeholder="SP, DF, RJ"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-700 mb-1">Frequência</label>
              <select
                [(ngModel)]="tipoAlerta"
                name="tipoAlerta"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
              >
                <option value="imediato">Imediato</option>
                <option value="digest_diario">Digest Diário</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-xs font-medium text-slate-700 mb-1">Salário mínimo (R$)</label>
              <input
                type="number"
                [(ngModel)]="salarioMin"
                name="salarioMin"
                placeholder="8000"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-700 mb-1">Palavras-chave</label>
              <input
                type="text"
                [(ngModel)]="keywordsRaw"
                name="keywordsRaw"
                placeholder="TI, Dados, Fiscal"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            [disabled]="saving()"
            data-testid="alert-submit-btn"
            class="w-full rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {{ saving() ? 'Salvando...' : 'Salvar Perfil de Alerta' }}
          </button>
        </form>
      </div>

      <!-- Lista de Perfis Salvos -->
      <div class="lg:col-span-2 space-y-3">
        <h2 class="text-base font-bold text-slate-900">Perfis Cadastrados ({{ alertas().length }})</h2>

        @if (alertas().length === 0) {
          <div class="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Nenhum perfil de alerta cadastrado ainda.
          </div>
        } @else {
          @for (a of alertas(); track a.id) {
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div>
                <div class="flex items-center gap-2">
                  <h3 class="font-bold text-slate-900">{{ a.nome_perfil }}</h3>
                  <span
                    class="rounded-full px-2 py-0.5 text-xs font-medium"
                    [ngClass]="a.ativo ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'"
                  >
                    {{ a.ativo ? 'Ativo' : 'Pausado' }}
                  </span>
                  <span class="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                    {{ a.tipo_alerta === 'imediato' ? 'Imediato' : 'Digest Diário' }}
                  </span>
                </div>
                <p class="mt-1 text-xs text-slate-500 font-mono">
                  Telegram Chat ID: {{ a.telegram_chat_id }}
                </p>
                <div class="mt-2 flex flex-wrap gap-1.5 text-xs text-slate-600">
                  @if (a.filtros.ufs?.length) {
                    <span class="rounded bg-slate-100 px-2 py-0.5">UFs: {{ a.filtros.ufs?.join(', ') }}</span>
                  }
                  @if (a.filtros.salario_min) {
                    <span class="rounded bg-slate-100 px-2 py-0.5">Min: R$ {{ a.filtros.salario_min }}</span>
                  }
                  @if (a.filtros.palavras_chave?.length) {
                    <span class="rounded bg-slate-100 px-2 py-0.5">
                      Tags: {{ a.filtros.palavras_chave?.join(', ') }}
                    </span>
                  }
                </div>
              </div>

              <div class="flex items-center gap-2">
                <button
                  type="button"
                  (click)="toggleAtivo(a)"
                  class="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {{ a.ativo ? 'Pausar' : 'Ativar' }}
                </button>
                <button
                  type="button"
                  (click)="remover(a.id)"
                  class="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                >
                  Excluir
                </button>
              </div>
            </div>
          }
        }
      </div>
    </div>
    }
  `,
})
export class AlertasPerfilComponent {
  private readonly supabase = inject(SupabaseService);

  readonly isDemoMode = this.supabase.isDemoMode;
  readonly currentUser = this.supabase.currentUser;
  readonly openAuthRequested = output<void>();
  readonly alertas = signal<AlertaUsuario[]>([]);
  readonly saving = signal<boolean>(false);

  nomePerfil = '';
  telegramChatId = '';
  ufsRaw = '';
  tipoAlerta: 'imediato' | 'digest_diario' = 'imediato';
  salarioMin: number | null = null;
  keywordsRaw = '';

  constructor() {
    effect(() => {
      const demo = this.isDemoMode();
      const user = this.currentUser();
      if (demo || user) {
        void this.loadAlertas();
      } else {
        this.alertas.set([]);
      }
    });
  }

  async loadAlertas(): Promise<void> {
    this.alertas.set(await this.supabase.listAlertas());
  }

  async criarAlerta(): Promise<void> {
    if (!this.nomePerfil.trim() || !this.telegramChatId.trim()) return;
    this.saving.set(true);
    try {
      const parseList = (raw: string) =>
        raw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

      await this.supabase.createAlerta({
        nome_perfil: this.nomePerfil.trim(),
        telegram_chat_id: this.telegramChatId.trim(),
        tipo_alerta: this.tipoAlerta,
        ativo: true,
        filtros: {
          ufs: parseList(this.ufsRaw).map((u) => u.toUpperCase()),
          salario_min: this.salarioMin,
          palavras_chave: parseList(this.keywordsRaw),
        },
      });
      this.nomePerfil = '';
      this.telegramChatId = '';
      this.ufsRaw = '';
      this.salarioMin = null;
      this.keywordsRaw = '';
      await this.loadAlertas();
    } finally {
      this.saving.set(false);
    }
  }

  async toggleAtivo(alerta: AlertaUsuario): Promise<void> {
    await this.supabase.toggleAlerta(alerta.id, !alerta.ativo);
    await this.loadAlertas();
  }

  async remover(id: string): Promise<void> {
    await this.supabase.deleteAlerta(id);
    await this.loadAlertas();
  }
}
