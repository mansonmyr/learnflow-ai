/**
 * PWA tests (Phase 5D D1): manifest validity, icon presence, service worker
 * cache boundaries (app shell + static assets only; no user data paths).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const appRoot = resolve(__dirname, '..');

function readPublic(name: string): string {
  return readFileSync(join(appRoot, 'public', name), 'utf8');
}

describe('web app manifest', () => {
  it('is valid JSON with required installability fields', () => {
    const manifest = JSON.parse(readPublic('manifest.webmanifest'));
    expect(manifest.name).toContain('LearnFlow');
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
    const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
  });

  it('icons exist as non-empty PNGs', () => {
    for (const size of [192, 512]) {
      const p = join(appRoot, 'public', `icon-${size}.png`);
      expect(existsSync(p), `icon-${size}.png`).toBe(true);
      expect(statSync(p).size).toBeGreaterThan(500);
    }
  });

  it('index.html links the manifest + theme color + apple icon', () => {
    const html = readFileSync(join(appRoot, 'index.html'), 'utf8');
    expect(html).toContain('manifest.webmanifest');
    expect(html).toContain('theme-color');
    expect(html).toContain('apple-touch-icon');
  });
});

describe('service worker cache boundaries', () => {
  const sw = readPublic('sw.js');

  it('caches only the app shell and static assets — never user data or auth', () => {
    // Positive: shell + assets + tesseract runtime
    expect(sw).toContain("url.pathname.startsWith('/assets/')");
    expect(sw).toContain("url.pathname.startsWith('/tesseract/')");
    // Negative: no Firestore/Firebase/auth/API paths may be cached
    expect(sw).not.toMatch(/firestore|firebaseio|identitytoolkit|securetoken/i);
    expect(sw).not.toMatch(/\/courses|focusSessions|studyBlocks/i); // user data paths
    // Non-GET (writes) never cached
    expect(sw).toContain("req.method !== 'GET'");
    // Cross-origin passthrough untouched
    expect(sw).toContain("url.origin !== self.location.origin");
  });

  it('update strategy: shell is network-first (no indefinitely stale app)', () => {
    expect(sw).toContain("req.mode === 'navigate'");
    expect(sw).toContain('network-first');
  });

  it('old caches deleted on activate', () => {
    expect(sw).toContain("caches.delete(k)");
  });
});

describe('SW registration', () => {
  it('registers only in production builds', () => {
    const main = readFileSync(join(appRoot, 'src', 'main.tsx'), 'utf8');
    expect(main).toContain("import.meta.env.PROD");
    expect(main).toContain("serviceWorker.register('/sw.js')");
  });
});
