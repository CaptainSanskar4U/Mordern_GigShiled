// GigShield Scoped Offline Service Worker
// Precaches the app shell and Emergency SOS page so 112 dialing & verified contacts
// remain accessible offline, while keeping /api/* requests strictly network-only.
const CACHE_NAME = 'gigshield-sos-shell-v2';
const PRECACHE_URLS = [
  '/',
  '/sos',
  '/manifest.webmanifest',
  '/brand/gigshield-mark.svg',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache authenticated API routes
  if (url.pathname.startsWith('/api/')) return;

  // Navigation requests: network-first, fall back to cached /sos or app shell offline
  if (req.mode === 'navigate') {
    if (url.pathname.startsWith('/landing/')) {
      event.respondWith(fetch(req).catch(() => new Response('Offline', { status: 503 })));
      return;
    }
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && (url.pathname === '/' || url.pathname === '/sos')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = (await caches.match(req)) || (await caches.match('/sos')) || (await caches.match('/'));
          return cached || new Response('Offline — dial 112 directly from your phone dialer.', { status: 503 });
        })
    );
    return;
  }

  // Static assets (JS/CSS/SVG/PNG/webmanifest): stale-while-revalidate (skip Vite dev internals)
  if (
    !url.pathname.startsWith('/node_modules/') &&
    !url.pathname.startsWith('/@') &&
    /\.(js|css|svg|png|jpg|webp|woff2|webmanifest)$/i.test(url.pathname)
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const network = fetch(req)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || network;
      })
    );
  }
});
