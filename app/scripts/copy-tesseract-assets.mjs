/**
 * copy-tesseract-assets.mjs — Phase 5B Part B.
 *
 * Copies the installed Tesseract.js worker, all tesseract.js-core runtime
 * variants (the engine feature-detects SIMD at runtime, so every variant is
 * required), and the English trained-data into app/public/tesseract/.
 * Fails the build if any expected file is missing. No network access.
 *
 * Run automatically before `vite build` (see package.json).
 */
import { cpSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const appRoot = resolve(import.meta.dirname, '..');

function pkgVersion(name) {
  const pkg = JSON.parse(readFileSync(require.resolve(`${name}/package.json`), 'utf8'));
  return { path: resolve(require.resolve(`${name}/package.json`), '..'), version: pkg.version };
}

const tesseract = pkgVersion('tesseract.js');
const core = pkgVersion('tesseract.js-core');
const engData = pkgVersion('@tesseract.js-data/eng');

const outRoot = join(appRoot, 'public', 'tesseract');
const outWorker = join(outRoot, 'worker');
const outCore = join(outRoot, 'core');
const outLang = join(outRoot, 'lang');
for (const dir of [outWorker, outCore, outLang]) mkdirSync(dir, { recursive: true });

// 1. Worker (browser worker script from the installed tesseract.js dist)
//    plus the UMD entry (used by the standalone e2e harness page).
const workerSrc = join(tesseract.path, 'dist', 'worker.min.js');
cpSync(workerSrc, join(outWorker, 'worker.min.js'));
const umdSrc = join(tesseract.path, 'dist', 'tesseract.min.js');
cpSync(umdSrc, join(outRoot, 'tesseract.min.js'));

// 2. Core: ALL runtime + wasm variants (engine selects by capability).
const coreFiles = [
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
for (const f of coreFiles) {
  cpSync(join(core.path, f), join(outCore, f));
}

// 3. English trained data (compressed, standard quality variant).
const engSrc = join(engData.path, '4.0.0_best_int', 'eng.traineddata.gz');
cpSync(engSrc, join(outLang, 'eng.traineddata.gz'));

// 4. Verify every expected file exists and is non-empty.
const expected = [
  join(outWorker, 'worker.min.js'),
  join(outRoot, 'tesseract.min.js'),
  ...coreFiles.map((f) => join(outCore, f)),
  join(outLang, 'eng.traineddata.gz'),
];
const missing = expected.filter((f) => !existsSync(f) || statSync(f).size === 0);
if (missing.length > 0) {
  console.error('[copy-tesseract-assets] MISSING/EMPTY assets:');
  for (const f of missing) console.error('  -', f);
  process.exit(1);
}

console.log(
  `[copy-tesseract-assets] OK — tesseract.js ${tesseract.version}, ` +
  `tesseract.js-core ${core.version}, eng data ${engData.version} ` +
  `(${expected.length} files verified)`,
);
