// Hält die App-Dateien offline verfügbar; immer zuerst frisch aus dem Netz, Cache nur ohne Verbindung.
const C = 'kb-v14', FILES = ['./', 'index.html', 'icon.svg', 'manifest.json'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request.url, cp)); } return r; })
    .catch(() => caches.match(e.request.url).then(r => r || caches.match(e.request.url, { ignoreSearch: true }))));
});
