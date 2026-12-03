/**
 * Bundles netlify/functions-src/*.mts into self-contained ESM function
 * bundles using esbuild. Run: node netlify/functions-src/bundle.js
 */
const fs = require('fs');
const esbuild = require('esbuild');
const path = require('path');

const entries = ['read-course-page.mts', 'web-research.mts'];

for (const entry of entries) {
  const outRoot = path.join(__dirname, '..', 'functions', entry.replace(/\.mts$/, '.mjs'));
  const outApp = path.join(__dirname, '..', '..', 'app', 'netlify', 'functions', entry.replace(/\.mts$/, '.mjs'));

  esbuild
    .build({
      entryPoints: [path.join(__dirname, entry)],
      bundle: true,
      platform: 'node',
      target: 'node20',
      format: 'esm',
      outfile: outRoot,
      external: ['firebase-admin'], // provided by the deploy env's node_modules
      logLevel: 'info',
    })
    .then(() => {
      fs.mkdirSync(path.dirname(outApp), { recursive: true });
      fs.copyFileSync(outRoot, outApp);
      console.log(`function bundle written: ${entry} -> root + app/netlify/functions`);
    });
}
