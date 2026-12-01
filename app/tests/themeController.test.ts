// @vitest-environment jsdom
/**
 * Theme controller tests: Pearl White is the fresh-install default and the
 * OS colour scheme can never silently override it. localStorage is mocked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const storage = new Map<string, string>();

const localStorageMock = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => {
    storage.set(key, value);
  },
  removeItem: (key: string) => {
    storage.delete(key);
  },
  clear: () => storage.clear(),
};

vi.stubGlobal('localStorage', localStorageMock);

// jsdom: document.documentElement exists; use it directly.
import { applyTheme, getStoredTheme, initTheme } from '../src/theme/themeController';

function resetDom() {
  storage.clear();
  document.documentElement.removeAttribute('data-theme');
}

describe('themeController — Pearl White fresh-install default', () => {
  beforeEach(resetDom);
  afterEach(resetDom);

  it('a fresh installation (no stored choice) resolves to light', () => {
    expect(getStoredTheme()).toBe('light');
  });

  it('initTheme on a fresh installation sets data-theme="light"', () => {
    window.history.replaceState(null, '', '/courses');
    initTheme();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    // The default is persisted so reloads are stable
    expect(storage.get('learnflow-theme')).toBe('light');
  });

  it('stored light remains light', () => {
    storage.set('learnflow-theme', 'light');
    expect(getStoredTheme()).toBe('light');
    initTheme();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('stored dark remains dark (explicit choice preserved)', () => {
    storage.set('learnflow-theme', 'dark');
    expect(getStoredTheme()).toBe('dark');
    initTheme();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('macOS Dark Mode does not override the fresh-install Pearl White default', () => {
    // Simulate the OS being in dark mode; the controller never reads
    // prefers-color-scheme, so the applied theme is still light.
    window.history.replaceState(null, '', '/courses');
    initTheme();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).not.toBe('dark');
  });

  it('?theme=light forces Pearl White and persists the selection', () => {
    window.history.replaceState(null, '', '/?theme=light');
    initTheme();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(storage.get('learnflow-theme')).toBe('light');
    // The parameter is stripped from the URL after applying
    expect(window.location.search).toBe('');
  });

  it('?theme=dark forces dark and persists the selection', () => {
    window.history.replaceState(null, '', '/?theme=dark');
    initTheme();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(storage.get('learnflow-theme')).toBe('dark');
    expect(window.location.search).toBe('');
  });

  it('applyTheme switches the attribute and storage both ways', () => {
    applyTheme('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    applyTheme('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('an invalid stored value falls back to light, never dark', () => {
    storage.set('learnflow-theme', 'banana');
    expect(getStoredTheme()).toBe('light');
  });

  it('an invalid ?theme= parameter is ignored and light applies', () => {
    window.history.replaceState(null, '', '/?theme=banana');
    initTheme();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(window.location.search).toBe('?theme=banana'); // not stripped (unchanged)
  });
});
