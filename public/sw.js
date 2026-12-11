// Service Worker: App-Hülle zwischenspeichern, damit die Fahrtenübersicht schnell lädt.
// Daten (Supabase, Routing, Karten) gehen immer übers Netz.
const CACHE = 'mitfahr-v1';
const BASIS = self.registration.scope;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([BASIS])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Unveränderliche Build-Dateien: aus dem Cache
  if (url.pathname.includes('/_next/static/')) {
    e.respondWith(
      caches.match(e.request).then(
        (r) => r || fetch(e.request).then((res) => {
          const kopie = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, kopie));
          return res;
        }),
      ),
    );
    return;
  }
  // Seiten: zuerst Netz, offline aus dem Cache
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const kopie = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, kopie));
          return res;
        })
        .catch(() => caches.match(e.request).then((r) => r || caches.match(BASIS))),
    );
  }
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((liste) => {
      for (const c of liste) if ('focus' in c) return c.focus();
      return self.clients.openWindow(BASIS);
    }),
  );
});
