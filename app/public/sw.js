/* LearnFlow AI service worker — conservative app-shell caching.
 *
 * Caches ONLY: the app shell (index.html) and immutable static assets
 * (/assets/*, /tesseract/*, icons, manifest). Never caches: authenticated
 * API responses, private sync-protocol traffic (the SDK's channels never
 * pass through this fetch handler — cross-origin requests are explicitly
 * passed through untouched), user course content, auth tokens.
 *
 * Update strategy: versioned static assets are cache-first (immutable by
 * content hash); the shell is network-first with cache fallback so users
 * get updates on next load, never an indefinitely stale app. On activate,
 * old caches are deleted.
 */

const CACHE_VERSION = 'learnflow-v1';
const SHELL_URL = '/';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll([SHELL_URL, '/manifest.webmanifest', '/favicon.svg']))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/tesseract/') ||
    url.pathname === '/icon-192.png' ||
    url.pathname === '/icon-512.png' ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/favicon.svg'
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return; // never cache writes
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // SDK/CDN cross-origin traffic: passthrough untouched

  // Immutable build assets + OCR runtime: cache-first.
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // App shell (SPA navigations): network-first so updates land on the next
  // load; offline falls back to the cached shell (read-only app shell).
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(SHELL_URL, copy));
          return res;
        })
        .catch(() => caches.match(SHELL_URL)),
    );
  }
  // Everything else (same-origin GETs like Firebase auth config): network only.
});
