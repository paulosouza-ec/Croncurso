import { CommonModule } from '@angular/common';
import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SupabaseService } from '../../services/supabase.service';

type AuthMode = 'login' | 'signup' | 'magic';

@Component({
  selector: 'app-auth-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (open()) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
        (click)="closed.emit()"
      >
        <div
          class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          (click)="$event.stopPropagation()"
        >
          <div class="flex items-start justify-between">
            <div>
              <h2 class="text-lg font-bold text-slate-900">
                @switch (mode()) {
                  @case ('login') { Entrar na sua conta }
                  @case ('signup') { Criar nova conta }
                  @case ('magic') { Acesso sem senha (Magic Link) }
                }
              </h2>
              <p class="mt-0.5 text-xs text-slate-500">
                Gerencie seus perfis de interesse e alertas no Telegram.
              </p>
            </div>
            <button
              type="button"
              (click)="closed.emit()"
              class="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Fechar"
            >
              ✕
            </button>
          </div>

          <!-- Seletor de Modo -->
          <div class="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              (click)="setMode('login')"
              class="rounded-lg py-1.5 transition"
              [ngClass]="mode() === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'"
            >
              Entrar
            </button>
            <button
              type="button"
              (click)="setMode('signup')"
              class="rounded-lg py-1.5 transition"
              [ngClass]="mode() === 'signup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'"
            >
              Cadastrar
            </button>
            <button
              type="button"
              (click)="setMode('magic')"
              class="rounded-lg py-1.5 transition"
              [ngClass]="mode() === 'magic' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'"
            >
              Magic Link
            </button>
          </div>

          @if (isDemoMode()) {
            <div class="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              Você está no <strong>Modo Demo</strong> (sem Supabase configurado). Conecte suas chaves em
              <code>environment.ts</code> para autenticar usuários reais.
            </div>
          }

          <form class="mt-4 space-y-3" (ngSubmit)="submit()">
            <div>
              <label class="block text-xs font-medium text-slate-700 mb-1">E-mail</label>
              <input
                type="email"
                required
                [(ngModel)]="email"
                name="email"
                placeholder="voce@exemplo.com"
                data-testid="auth-email-input"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>

            @if (mode() !== 'magic') {
              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">Senha</label>
                <input
                  type="password"
                  required
                  minlength="6"
                  [(ngModel)]="password"
                  name="password"
                  placeholder="Mínimo 6 caracteres"
                  data-testid="auth-password-input"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                />
              </div>
            }

            <button
              type="submit"
              [disabled]="loading() || isDemoMode()"
              data-testid="auth-submit-btn"
              class="w-full rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              @if (loading()) {
                Processando...
              } @else {
                @switch (mode()) {
                  @case ('login') { Entrar }
                  @case ('signup') { Criar Conta }
                  @case ('magic') { Enviar Link Mágico }
                }
              }
            </button>
          </form>

          @if (message()) {
            <p class="mt-3 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-700">
              {{ message() }}
            </p>
          }
          @if (error()) {
            <p class="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">
              {{ error() }}
            </p>
          }
        </div>
      </div>
    }
  `,
})
export class AuthModalComponent {
  private readonly supabase = inject(SupabaseService);

  readonly open = input<boolean>(false);
  readonly closed = output<void>();

  readonly isDemoMode = this.supabase.isDemoMode;
  readonly mode = signal<AuthMode>('login');
  readonly loading = signal<boolean>(false);
  readonly message = signal<string>('');
  readonly error = signal<string>('');

  email = '';
  password = '';

  setMode(newMode: AuthMode): void {
    this.mode.set(newMode);
    this.message.set('');
    this.error.set('');
  }

  async submit(): Promise<void> {
    if (!this.email.trim()) return;
    this.loading.set(true);
    this.message.set('');
    this.error.set('');

    try {
      if (this.mode() === 'login') {
        await this.supabase.signInWithPassword(this.email.trim(), this.password);
        this.closed.emit();
      } else if (this.mode() === 'signup') {
        await this.supabase.signUpWithPassword(this.email.trim(), this.password);
        this.message.set('Conta criada! Verifique seu e-mail para confirmar o cadastro.');
      } else {
        await this.supabase.signInWithMagicLink(this.email.trim());
        this.message.set('Link mágico enviado! Verifique sua caixa de entrada.');
      }
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Falha na autenticação.');
    } finally {
      this.loading.set(false);
    }
  }
}
