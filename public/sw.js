/* Minimal Push-ONLY Service Worker for BLACK HORSE (/mi-gym) — zero fetch/data caching */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys().catch(() => []);
        await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
      }
      await self.clients.claim();
    })()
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
      icon: '/logo-jso.png',
      badge: '/favicon.svg',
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
