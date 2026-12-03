/**
 * Shared Tesseract.js runtime configuration (Phase 5B §B4).
 *
 * Both screenshot OCR and scanned-PDF OCR MUST use this module so worker,
 * core and language assets always resolve to the self-hosted copies under
 * `{base}/tesseract/` — never the jsDelivr CDN or tessdata.projectnaptha.com.
 *
 * corePath is a DIRECTORY: tesseract.js-core's getCore feature-detects
 * SIMD/relaxed-SIMD at runtime and loads the matching variant
 * (tesseract-core[-simd|-relaxedsimd][-lstm].wasm.js) from that directory.
 * workerBlobURL stays true (default) — the worker is fetched same-origin and
 * instantiated as a blob, which works on Chromium and Safari.
 */

/** Base URL of the deployed app (Vite-injected; '/' in dev, subpath-safe in prod). */
const BASE_URL = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');

export const TESSERACT_BASE = `${BASE_URL}/tesseract`;

export const TESSERACT_WORKER_OPTIONS = {
  workerPath: `${TESSERACT_BASE}/worker/worker.min.js`,
  corePath: `${TESSERACT_BASE}/core`,
  langPath: `${TESSERACT_BASE}/lang`,
  // Same-origin static worker: fetch the script and instantiate via blob URL
  // (default behaviour; keep explicit for clarity and cross-browser testing).
  workerBlobURL: true,
  language: 'eng',
} as const;

/** Options object suitable for tesseract.js createWorker(). */
export function tesseractWorkerOptions(): Record<string, unknown> {
  return { ...TESSERACT_WORKER_OPTIONS };
}
