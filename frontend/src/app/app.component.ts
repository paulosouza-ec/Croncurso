import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { AlertasPerfilComponent } from './components/alertas-perfil/alertas-perfil.component';
import { AuthModalComponent } from './components/auth-modal/auth-modal.component';
import { ConcursoFeedComponent } from './components/concurso-feed/concurso-feed.component';
import { MeusEstudosComponent } from './components/meus-estudos/meus-estudos.component';
import { ScraperHealthComponent } from './components/scraper-health/scraper-health.component';
import { SupabaseService } from './services/supabase.service';
import { ThemeService } from './services/theme.service';

type ActiveTab = 'feed' | 'estudos' | 'alertas' | 'saude';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    ConcursoFeedComponent,
    MeusEstudosComponent,
    AlertasPerfilComponent,
    ScraperHealthComponent,
    AuthModalComponent,
  ],
  template: `
    <div class="min-h-screen flex flex-col bg-slate-50 transition-colors duration-200 dark:bg-slate-950">
      <!-- Header -->
      <header class="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div class="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div class="flex items-center gap-3">
            <img
              src="assets/croncurso-logo.png"
              alt="CronCurso"
              class="h-9 w-9 rounded-xl object-contain"
            />
            <div>
              <h1 class="text-base font-bold text-slate-900 leading-tight dark:text-slate-100">CronCurso</h1>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">Monitoramento de Editais &amp; Retificações com IA</p>
            </div>
          </div>

          <nav class="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              (click)="activeTab.set('feed')"
              data-testid="tab-feed"
              class="rounded-lg px-3 py-1.5 text-xs font-semibold transition"
              [ngClass]="
                activeTab() === 'feed'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              "
            >
              Feed de Concursos
            </button>
            <button
              type="button"
              (click)="activeTab.set('estudos')"
              data-testid="tab-estudos"
              class="rounded-lg px-3 py-1.5 text-xs font-semibold transition"
              [ngClass]="
                activeTab() === 'estudos'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              "
            >
              Meus Estudos
            </button>
            <button
              type="button"
              (click)="activeTab.set('alertas')"
              data-testid="tab-alertas"
              class="rounded-lg px-3 py-1.5 text-xs font-semibold transition"
              [ngClass]="
                activeTab() === 'alertas'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              "
            >
              Perfis de Alerta
            </button>
            <button
              type="button"
              (click)="activeTab.set('saude')"
              data-testid="tab-saude"
              class="rounded-lg px-3 py-1.5 text-xs font-semibold transition"
              [ngClass]="
                activeTab() === 'saude'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              "
            >
              Saúde das Fontes
            </button>
          </nav>

          <div class="flex items-center gap-2">
            <button
              type="button"
              (click)="toggleTheme()"
              data-testid="theme-toggle-btn"
              [attr.aria-label]="isDark() ? 'Ativar modo claro' : 'Ativar modo escuro'"
              [title]="isDark() ? 'Ativar modo claro' : 'Ativar modo escuro'"
              class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-300 dark:hover:bg-slate-700 dark:hover:text-amber-200"
            >
              @if (isDark()) {
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              } @else {
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                </svg>
              }
            </button>

            <span
              class="rounded-full px-2.5 py-1 text-[11px] font-semibold"
              [ngClass]="
                isDemoMode()
                  ? 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70'
              "
            >
              {{ isDemoMode() ? 'Modo Demo (Local)' : 'Supabase Conectado' }}
            </span>

            @if (currentUser(); as user) {
              <span class="hidden sm:inline text-xs text-slate-600 dark:text-slate-300">{{ user.email }}</span>
              <button
                type="button"
                (click)="signOut()"
                class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Sair
              </button>
            } @else {
              <button
                type="button"
                (click)="authModalOpen.set(true)"
                data-testid="open-auth-btn"
                class="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
              >
                Entrar / Cadastrar
              </button>
            }
          </div>
        </div>
      </header>

      <!-- Main Content -->
      <main class="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        @switch (activeTab()) {
          @case ('feed') {
            <app-concurso-feed />
          }
          @case ('estudos') {
            <app-meus-estudos
              (openAuthRequested)="authModalOpen.set(true)"
              (goToFeedRequested)="activeTab.set('feed')"
            />
          }
          @case ('alertas') {
            <app-alertas-perfil (openAuthRequested)="authModalOpen.set(true)" />
          }
          @case ('saude') {
            <app-scraper-health (openAuthRequested)="authModalOpen.set(true)" />
          }
        }
      </main>

      <app-auth-modal
        [open]="authModalOpen()"
        (closed)="authModalOpen.set(false)"
      />
    </div>
  `,
})
export class AppComponent {
  private readonly supabase = inject(SupabaseService);
  private readonly theme = inject(ThemeService);
  readonly isDemoMode = this.supabase.isDemoMode;
  readonly currentUser = this.supabase.currentUser;
  readonly isDark = this.theme.isDark;
  readonly activeTab = signal<ActiveTab>('feed');
  readonly authModalOpen = signal<boolean>(false);

  toggleTheme(): void {
    this.theme.toggle();
  }

  async signOut(): Promise<void> {
    await this.supabase.signOut();
  }
}
