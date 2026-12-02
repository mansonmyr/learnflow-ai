/**
 * Bundles netlify/functions-src/read-course-page.mts into
 * netlify/functions/read-course-page.cjs (self-contained, zero imports)
 * using esbuild. Run: node netlify/functions-src/bundle.js
 */
const fs = require('fs');
const esbuild = require('esbuild');
const path = require('path');

const outRoot = path.join(__dirname, '..', 'functions', 'read-course-page.mjs');
const outApp = path.join(__dirname, '..', '..', 'app', 'netlify', 'functions', 'read-course-page.mjs');

esbuild.build({
  entryPoints: [path.join(__dirname, 'read-course-page.mts')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  outfile: outRoot,
  external: ['firebase-admin'], // provided by the deploy env's node_modules
  logLevel: 'info',
}).then(() => {
  fs.mkdirSync(path.dirname(outApp), { recursive: true });
  fs.copyFileSync(outRoot, outApp);
  console.log('function bundle written to root and app/netlify/functions');
});
