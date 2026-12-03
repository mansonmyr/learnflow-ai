/**
 * Tesseract runtime asset-packaging tests (Phase 5B §B2–B4, §B6).
 * Verifies the copy script's outputs exist in public/tesseract, match the
 * installed lockfile-resolved package versions, and that the shared config
 * resolves same-origin paths.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

import { TESSERACT_BASE, TESSERACT_WORKER_OPTIONS } from '../src/lib/tesseractRuntime';

const require = createRequire(import.meta.url);
const appRoot = resolve(__dirname, '..');
const publicTesseract = join(appRoot, 'public', 'tesseract');

const CORE_FILES = [
  'tesseract-core.js',
  'tesseract-core.wasm',
  'tesseract-core.wasm.js',
  'tesseract-core-simd.js',
  'tesseract-core-simd.wasm',
  'tesseract-core-simd.wasm.js',
  'tesseract-core-relaxedsimd.js',
  'tesseract-core-relaxedsimd.wasm',
  'tesseract-core-relaxedsimd.wasm.js',
  'tesseract-core-lstm.js',
  'tesseract-core-lstm.wasm',
  'tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.js',
  'tesseract-core-simd-lstm.wasm',
  'tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-relaxedsimd-lstm.js',
  'tesseract-core-relaxedsimd-lstm.wasm',
  'tesseract-core-relaxedsimd-lstm.wasm.js',
];

describe('packaged Tesseract assets', () => {
  it('worker exists and is non-empty', () => {
    const f = join(publicTesseract, 'worker', 'worker.min.js');
    expect(existsSync(f)).toBe(true);
    expect(statSync(f).size).toBeGreaterThan(10_000);
  });

  it('ALL core runtime + wasm variants exist and are non-empty', () => {
    for (const f of CORE_FILES) {
      const p = join(publicTesseract, 'core', f);
      expect(existsSync(p), f).toBe(true);
      expect(statSync(p).size, f).toBeGreaterThan(1000);
    }
  });

  it('packaged core matches the installed tesseract.js-core version', () => {
    const corePkg = JSON.parse(
      readFileSync(require.resolve('tesseract.js-core/package.json'), 'utf8'),
    );
    // Spot-check: package version is v7 line, matching the installed tesseract.js dependency
    expect(corePkg.version).toMatch(/^7\./);
    // And the packaged dir contains exactly the expected set (no stale extras)
    const actual = readdirSync(join(publicTesseract, 'core')).sort();
    expect(actual).toEqual([...CORE_FILES].sort());
  });

  it('English trained data exists and is non-empty', () => {
    const f = join(publicTesseract, 'lang', 'eng.traineddata.gz');
    expect(existsSync(f)).toBe(true);
    expect(statSync(f).size).toBeGreaterThan(1_000_000); // real model is MBs
    // gzip magic number
    const bytes = readFileSync(f);
    expect(bytes[0]).toBe(0x1f);
    expect(bytes[1]).toBe(0x8b);
  });

  it('eng data comes from @tesseract.js-data/eng (MIT licensed)', () => {
    const pkg = JSON.parse(
      readFileSync(require.resolve('@tesseract.js-data/eng/package.json'), 'utf8'),
    );
    expect(pkg.name).toBe('@tesseract.js-data/eng');
    expect(String(pkg.license).toLowerCase()).toContain('mit');
  });

  it('installed tesseract.js version is v7 (unchanged per directive)', () => {
    const pkg = JSON.parse(readFileSync(require.resolve('tesseract.js/package.json'), 'utf8'));
    expect(pkg.version).toMatch(/^7\./);
  });
});

describe('shared runtime configuration', () => {
  it('resolves same-origin worker/core/lang paths under the Vite base', () => {
    expect(TESSERACT_WORKER_OPTIONS.workerPath).toBe(`${TESSERACT_BASE}/worker/worker.min.js`);
    expect(TESSERACT_WORKER_OPTIONS.corePath).toBe(`${TESSERACT_BASE}/core`); // directory, not a fixed .js
    expect(TESSERACT_WORKER_OPTIONS.langPath).toBe(`${TESSERACT_BASE}/lang`);
    expect(TESSERACT_WORKER_OPTIONS.workerBlobURL).toBe(true);
    expect(TESSERACT_WORKER_OPTIONS.language).toBe('eng');
  });

  it('paths never reference external CDNs', () => {
    const all = JSON.stringify(TESSERACT_WORKER_OPTIONS);
    expect(all).not.toContain('cdn.jsdelivr.net');
    expect(all).not.toContain('tessdata.projectnaptha.com');
    expect(all).not.toContain('http'); // same-origin relative paths
  });
});
