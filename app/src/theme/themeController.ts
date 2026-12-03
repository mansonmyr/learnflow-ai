/**
 * Theme control: Pearl White is the default appearance on fresh
 * installation — regardless of the operating system's colour scheme.
 * Dark remains available but is never adopted silently.
 *
 * Precedence:
 * 1. ?theme=light|dark URL parameter (forces and persists the choice).
 * 2. Stored explicit choice (localStorage 'learnflow-theme').
 * 3. Fresh installation / no stored choice: Pearl White (light).
 *
 * The choice is applied as data-theme on <html>, which overrides the OS
 * prefers-color-scheme media query in CSS.
 */

const STORAGE_KEY = 'learnflow-theme';
export type ThemeChoice = 'light' | 'dark';

/** Read the stored explicit choice; 'light' when none exists (fresh install). */
export function getStoredTheme(): ThemeChoice {
  const value = localStorage.getItem(STORAGE_KEY);
  return value === 'dark' ? 'dark' : 'light';
}

export function applyTheme(choice: ThemeChoice) {
  document.documentElement.setAttribute('data-theme', choice);
  localStorage.setItem(STORAGE_KEY, choice);
}

/** Restore the stored choice at startup; ?theme=light|dark wins and persists. */
export function initTheme() {
  const url = new URL(window.location.href);
  const param = url.searchParams.get('theme');
  if (param === 'light' || param === 'dark') {
    applyTheme(param);
    url.searchParams.delete('theme');
    window.history.replaceState(null, '', url.toString());
    return;
  }
  applyTheme(getStoredTheme());
}
