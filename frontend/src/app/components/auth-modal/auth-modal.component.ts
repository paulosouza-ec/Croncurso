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
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm dark:bg-slate-950/75"
        (click)="closed.emit()"
      >
        <div
          class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          (click)="$event.stopPropagation()"
        >
          <div class="flex items-start justify-between">
            <div>
              <h2 class="text-lg font-bold text-slate-900 dark:text-slate-100">
                @switch (mode()) {
                  @case ('login') { Entrar na sua conta }
                  @case ('signup') { Criar nova conta }
                  @case ('magic') { Acesso sem senha (Magic Link) }
                }
              </h2>
              <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Gerencie seus perfis de interesse e alertas no Telegram.
              </p>
            </div>
            <button
              type="button"
              (click)="closed.emit()"
              class="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Fechar"
            >
              ✕
            </button>
          </div>

          <!-- Seletor de Modo -->
          <div class="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-xs font-semibold dark:bg-slate-800">
            <button
              type="button"
              (click)="setMode('login')"
              class="rounded-lg py-1.5 transition"
              [ngClass]="mode() === 'login' ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'"
            >
              Entrar
            </button>
            <button
              type="button"
              (click)="setMode('signup')"
              class="rounded-lg py-1.5 transition"
              [ngClass]="mode() === 'signup' ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'"
            >
              Cadastrar
            </button>
            <button
              type="button"
              (click)="setMode('magic')"
              class="rounded-lg py-1.5 transition"
              [ngClass]="mode() === 'magic' ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'"
            >
              Magic Link
            </button>
          </div>

          @if (isDemoMode()) {
            <div class="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200">
              Você está no <strong>Modo Demo</strong> (sem Supabase configurado). Conecte suas chaves em
              <code>environment.ts</code> para autenticar usuários reais.
            </div>
          }

          <button
            type="button"
            (click)="loginWithGoogle()"
            [disabled]="loading() || isDemoMode()"
            data-testid="auth-google-btn"
            class="mt-4 flex w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <svg class="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            Continuar com Google
          </button>

          <div class="my-4 flex items-center gap-3 text-xs text-slate-400">
            <div class="h-px flex-1 bg-slate-200 dark:bg-slate-800"></div>
            <span>ou</span>
            <div class="h-px flex-1 bg-slate-200 dark:bg-slate-800"></div>
          </div>

          <form class="mt-4 space-y-3" (ngSubmit)="submit()">
            <div>
              <label class="block text-xs font-medium text-slate-700 mb-1 dark:text-slate-300">E-mail</label>
              <input
                type="email"
                required
                [(ngModel)]="email"
                name="email"
                placeholder="voce@exemplo.com"
                data-testid="auth-email-input"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-400"
              />
            </div>

            @if (mode() !== 'magic') {
              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1 dark:text-slate-300">Senha</label>
                <input
                  type="password"
                  required
                  minlength="6"
                  [(ngModel)]="password"
                  name="password"
                  placeholder="Mínimo 6 caracteres"
                  data-testid="auth-password-input"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-400"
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
            <p class="mt-3 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              {{ message() }}
            </p>
          }
          @if (error()) {
            <p class="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/60 dark:text-red-300">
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

  async loginWithGoogle(): Promise<void> {
    this.loading.set(true);
    this.message.set('');
    this.error.set('');
    try {
      await this.supabase.signInWithGoogle();
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Erro ao conectar com Google.');
      this.loading.set(false);
    }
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
