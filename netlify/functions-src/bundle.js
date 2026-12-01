/**
 * Bundles netlify/functions-src/read-course-page.mts into
 * netlify/functions/read-course-page.cjs (self-contained, zero imports)
 * using esbuild. Run: node netlify/functions-src/bundle.js
 */
const esbuild = require('esbuild');
const path = require('path');

esbuild.build({
  entryPoints: [path.join(__dirname, 'read-course-page.mts')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  outfile: path.join(__dirname, '..', 'functions', 'read-course-page.mjs'),
  external: ['firebase-admin'], // provided by the deploy env's node_modules
  logLevel: 'info',
}).then(() => console.log('function bundle written'));
