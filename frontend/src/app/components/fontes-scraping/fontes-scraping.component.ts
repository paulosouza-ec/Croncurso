import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FonteScraping } from '../../models/concurso.model';
import { SupabaseService } from '../../services/supabase.service';

@Component({
  selector: 'app-fontes-scraping',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <!-- Formulário para adicionar novo site -->
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h3 class="text-base font-bold text-slate-900 dark:text-slate-100">Adicionar Site de Concursos</h3>
        <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Cadastre portais ou páginas de bancas para coleta automática no próximo ciclo do worker.
        </p>

        <div class="mt-3 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-[11px] text-sky-900 leading-relaxed dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-200">
          <strong>Anti-duplicidade em 3 camadas:</strong> URL canônica normalizada, PDF oficial
          idêntico e comparação inteligente de órgão (com siglas), UF, banca, datas, vagas e cargos.
        </div>

        @if (!isDemoMode() && !currentUser()) {
          <div class="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center dark:border-slate-700 dark:bg-slate-800/60">
            <p class="text-xs text-slate-600 dark:text-slate-300">
              Faça login para cadastrar novos sites e gerenciar suas fontes.
            </p>
            <button
              type="button"
              (click)="openAuthRequested.emit()"
              class="mt-3 w-full rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              Entrar ou Criar Conta
            </button>
          </div>
        } @else {
          <form class="mt-4 space-y-3" (ngSubmit)="adicionarFonte()">
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Nome do site</label>
              <input
                type="text"
                required
                [(ngModel)]="nome"
                name="nome"
                placeholder="Ex: Folha Dirigida / CEBRASPE"
                data-testid="fonte-nome-input"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-400"
              />
            </div>

            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">URL da listagem de concursos</label>
              <input
                type="url"
                required
                [(ngModel)]="url"
                name="url"
                placeholder="https://exemplo.com.br/concursos/"
                data-testid="fonte-url-input"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-400"
              />
            </div>

            <button
              type="button"
              (click)="showAdvanced.set(!showAdvanced())"
              class="text-xs font-semibold text-brand-600 hover:underline dark:text-indigo-400"
            >
              {{ showAdvanced() ? 'Ocultar seletores CSS' : '+ Configuração avançada (seletores CSS opcionais)' }}
            </button>

            @if (showAdvanced()) {
              <div class="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
                <p class="text-[11px] text-slate-500 dark:text-slate-400">
                  Deixe em branco para usar detecção automática + fallback com IA.
                </p>
                <input
                  type="text"
                  [(ngModel)]="cssCardSelector"
                  name="cssCardSelector"
                  placeholder="Card (ex: article.edital-card)"
                  class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-400"
                />
                <input
                  type="text"
                  [(ngModel)]="cssLinkSelector"
                  name="cssLinkSelector"
                  placeholder="Link (ex: a.titulo-link)"
                  class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-400"
                />
                <input
                  type="text"
                  [(ngModel)]="cssTituloSelector"
                  name="cssTituloSelector"
                  placeholder="Título (ex: h2, h3)"
                  class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-400"
                />
                <div class="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    [(ngModel)]="cssResumoSelector"
                    name="cssResumoSelector"
                    placeholder="Resumo (ex: .resumo)"
                    class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-400"
                  />
                  <input
                    type="text"
                    [(ngModel)]="cssUfSelector"
                    name="cssUfSelector"
                    placeholder="UF (ex: .uf)"
                    class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-400"
                  />
                </div>
              </div>
            }

            @if (errorMsg()) {
              <div class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300">
                {{ errorMsg() }}
              </div>
            }

            @if (successMsg()) {
              <div class="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300">
                {{ successMsg() }}
              </div>
            }

            <button
              type="submit"
              [disabled]="saving()"
              data-testid="fonte-submit-btn"
              class="w-full rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {{ saving() ? 'Adicionando...' : 'Cadastrar Site' }}
            </button>
          </form>
        }
      </div>

      <!-- Lista de sites cadastrados -->
      <div class="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h3 class="text-base font-bold text-slate-900 dark:text-slate-100">
              Fontes Monitoradas ({{ fontes().length }})
            </h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              URLs repetidas são bloqueadas automaticamente no cadastro.
            </p>
          </div>
          <button
            type="button"
            (click)="loadFontes()"
            class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Atualizar
          </button>
        </div>

        <div class="mt-4 space-y-3">
          @for (fonte of fontes(); track fonte.id) {
            <div class="rounded-xl border border-slate-200 p-4 hover:bg-slate-50/60 transition dark:border-slate-800 dark:hover:bg-slate-800/40">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="text-sm font-bold text-slate-900 dark:text-slate-100">{{ fonte.nome }}</span>
                    <span
                      class="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase"
                      [ngClass]="
                        fonte.ativo
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      "
                    >
                      {{ fonte.ativo ? 'Ativa' : 'Pausada' }}
                    </span>
                    <span class="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {{ fonte.tipo === 'seletor_css' ? 'Seletor CSS' : 'Automático + IA' }}
                    </span>
                    @if (fonte.ultimo_status) {
                      <span
                        class="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase"
                        [ngClass]="{
                          'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300': fonte.ultimo_status === 'ok',
                          'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300': fonte.ultimo_status === 'parcial',
                          'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300': fonte.ultimo_status === 'erro'
                        }"
                      >
                        Última coleta: {{ fonte.ultimo_status }}
                      </span>
                    }
                  </div>
                  <a
                    [href]="fonte.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="mt-1 block truncate font-mono text-xs text-brand-600 hover:underline dark:text-indigo-400"
                  >
                    {{ fonte.url }} ↗
                  </a>
                  @if (fonte.ultimo_erro) {
                    <p class="mt-1 text-xs text-red-600 font-mono dark:text-red-400">
                      Erro: {{ fonte.ultimo_erro }}
                    </p>
                  }
                  @if (fonte.ultima_execucao_at) {
                    <p class="mt-1 text-[11px] text-slate-400">
                      Última execução: {{ fonte.ultima_execucao_at | date: 'dd/MM/yyyy HH:mm' }}
                    </p>
                  }
                </div>

                @if (canManage(fonte)) {
                  <div class="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      (click)="toggleFonte(fonte)"
                      class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      {{ fonte.ativo ? 'Pausar' : 'Ativar' }}
                    </button>
                    <button
                      type="button"
                      (click)="removerFonte(fonte)"
                      class="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/70 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/50"
                    >
                      Remover
                    </button>
                  </div>
                }
              </div>
            </div>
          } @empty {
            <div class="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Nenhuma fonte customizada cadastrada ainda. Adicione o primeiro site ao lado.
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export class FontesScrapingComponent implements OnInit {
  private readonly supabase = inject(SupabaseService);
  readonly openAuthRequested = output<void>();

  readonly isDemoMode = this.supabase.isDemoMode;
  readonly currentUser = this.supabase.currentUser;
  readonly fontes = signal<FonteScraping[]>([]);
  readonly saving = signal<boolean>(false);
  readonly showAdvanced = signal<boolean>(false);
  readonly errorMsg = signal<string>('');
  readonly successMsg = signal<string>('');

  nome = '';
  url = '';
  cssCardSelector = '';
  cssLinkSelector = '';
  cssTituloSelector = '';
  cssResumoSelector = '';
  cssUfSelector = '';

  async ngOnInit(): Promise<void> {
    await this.loadFontes();
  }

  async loadFontes(): Promise<void> {
    try {
      this.fontes.set(await this.supabase.listFontesScraping());
    } catch {
      this.errorMsg.set('Não foi possível carregar as fontes cadastradas.');
    }
  }

  canManage(fonte: FonteScraping): boolean {
    if (this.isDemoMode()) return true;
    const userId = this.currentUser()?.id;
    return !!userId && fonte.user_id === userId;
  }

  private validateUrl(raw: string): string | null {
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return 'Informe uma URL começando com http:// ou https://.';
      }
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host.endsWith('.local') ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^169\.254\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host)
      ) {
        return 'Por segurança, endereços locais ou privados não são permitidos.';
      }
      return null;
    } catch {
      return 'URL inválida. Verifique o endereço digitado.';
    }
  }

  async adicionarFonte(): Promise<void> {
    this.errorMsg.set('');
    this.successMsg.set('');

    const nomeTrim = this.nome.trim();
    if (nomeTrim.length < 3) {
      this.errorMsg.set('Informe um nome com pelo menos 3 caracteres.');
      return;
    }
    const urlError = this.validateUrl(this.url);
    if (urlError) {
      this.errorMsg.set(urlError);
      return;
    }

    const hasSelector = !!this.cssCardSelector.trim();
    this.saving.set(true);
    try {
      const created = await this.supabase.createFonteScraping({
        nome: nomeTrim,
        url: this.url.trim(),
        tipo: hasSelector ? 'seletor_css' : 'auto',
        css_card_selector: this.cssCardSelector,
        css_link_selector: this.cssLinkSelector,
        css_titulo_selector: this.cssTituloSelector,
        css_resumo_selector: this.cssResumoSelector,
        css_uf_selector: this.cssUfSelector,
      });
      this.fontes.update((list) => [created, ...list]);
      this.nome = '';
      this.url = '';
      this.cssCardSelector = '';
      this.cssLinkSelector = '';
      this.cssTituloSelector = '';
      this.cssResumoSelector = '';
      this.cssUfSelector = '';
      this.successMsg.set(
        'Site cadastrado! Ele será coletado no próximo ciclo automático (com deduplicação ativa).'
      );
    } catch (err: unknown) {
      const e = err as { code?: string; message?: string };
      if (e?.code === '23505' || (e?.message ?? '').includes('já está cadastrado')) {
        this.errorMsg.set('Este site já está cadastrado no monitoramento.');
      } else {
        this.errorMsg.set(e?.message || 'Erro ao cadastrar o site.');
      }
    } finally {
      this.saving.set(false);
    }
  }

  async toggleFonte(fonte: FonteScraping): Promise<void> {
    const nextAtivo = !fonte.ativo;
    try {
      await this.supabase.toggleFonteScraping(fonte.id, nextAtivo);
      this.fontes.update((list) =>
        list.map((f) => (f.id === fonte.id ? { ...f, ativo: nextAtivo } : f))
      );
    } catch {
      this.errorMsg.set('Não foi possível atualizar o status da fonte.');
    }
  }

  async removerFonte(fonte: FonteScraping): Promise<void> {
    try {
      await this.supabase.deleteFonteScraping(fonte.id);
      this.fontes.update((list) => list.filter((f) => f.id !== fonte.id));
    } catch {
      this.errorMsg.set('Não foi possível remover a fonte.');
    }
  }
}
