/**
 * Theme control: Pearl White is the default appearance; dark remains
 * available. The choice is stored in localStorage and applied as
 * data-theme on <html>, overriding the OS preference when set.
 */

const STORAGE_KEY = 'learnflow-theme';
export type ThemeChoice = 'auto' | 'light' | 'dark';

export function getStoredTheme(): ThemeChoice {
  const value = localStorage.getItem(STORAGE_KEY);
  return value === 'light' || value === 'dark' ? value : 'auto';
}

export function applyTheme(choice: ThemeChoice) {
  if (choice === 'auto') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.setAttribute('data-theme', choice);
  }
  if (choice !== 'auto') {
    localStorage.setItem(STORAGE_KEY, choice);
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

/** Restore the stored choice at startup; ?theme=light|dark wins once. */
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
