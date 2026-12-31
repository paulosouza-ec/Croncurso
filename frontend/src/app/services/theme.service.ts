import { Injectable, effect, signal } from '@angular/core';

const THEME_STORAGE_KEY = 'croncurso_theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly isDark = signal<boolean>(this.readInitialTheme());

  constructor() {
    effect(() => {
      const dark = this.isDark();
      document.documentElement.classList.toggle('dark', dark);
    });

    if (typeof window !== 'undefined' && window.matchMedia) {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      media.addEventListener?.('change', (event) => {
        try {
          if (!localStorage.getItem(THEME_STORAGE_KEY)) {
            this.isDark.set(event.matches);
          }
        } catch {
          // Ignora indisponibilidade de localStorage
        }
      });
    }
  }

  toggle(): void {
    const next = !this.isDark();
    this.isDark.set(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light');
    } catch {
      // Ignora erro de quota/privacidade no localStorage
    }
  }

  private readInitialTheme(): boolean {
    if (typeof document !== 'undefined') {
      if (document.documentElement.classList.contains('dark')) {
        return true;
      }
    }
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // Ignora indisponibilidade de localStorage
    }
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  }
}
