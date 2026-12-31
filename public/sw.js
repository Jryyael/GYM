/* Push & Network-First Navigation Service Worker for BLACK HORSE (/mi-gym) — zero HTML caching */

const SW_CACHE_VERSION = 'bh-pwa-assets-v2-20261230';
const PRECACHE_ASSETS = [
  '/icon-app-192.png?v=2',
  '/icon-app-512.png?v=2',
  '/apple-touch-icon.png?v=2',
  '/favicon-32.png?v=2',
  '/manifest.json?v=2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(SW_CACHE_VERSION);
          await cache.addAll(PRECACHE_ASSETS);
        } catch {
          // ignore precache fetch failure
        }
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys().catch(() => []);
        await Promise.all(
          keys
            .filter((k) => k !== SW_CACHE_VERSION)
            .map((k) => caches.delete(k).catch(() => false))
        );
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event?.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Network-first / no-store para rutas HTML (nunca cachea index.html ni vistas SPA)
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  const acceptHeader = req.headers.get('accept') || '';
  const isHtmlRequest =
    req.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname.endsWith('.html') ||
    acceptHeader.includes('text/html');
  if (!isHtmlRequest) return;

  event.respondWith(
    fetch(new Request(req, { cache: 'no-store' })).catch(() => fetch(req))
  );
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'BLACK HORSE · GymFlow OS',
    body: '¡Es hora de entrenar y mantener tu racha activa!',
    url: '/mi-gym',
    tag: 'blackhorse-reminder',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          ...payload,
          ...parsed,
        };
      }
    } catch {
      const textBody = event.data.text();
      if (textBody) {
        payload.body = textBody;
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icon-app-192.png?v=2',
      badge: '/favicon-32.png?v=2',
      tag: payload.tag || 'blackhorse-reminder',
      renotify: true,
      vibrate: [120, 60, 120],
      data: {
        url: payload.url || '/mi-gym',
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification && event.notification.data && event.notification.data.url) || '/mi-gym';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if (client.url && client.url.includes('/mi-gym') && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
