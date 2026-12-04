// Service worker minimal : coquille de l'application en cache (faible débit), réseau d'abord pour les pages et l'API.
const CACHE = 'ujam-v3';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/logo.png', '/favicon.png']))); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (r.mode === 'navigate') { e.respondWith(fetch(r).catch(() => caches.match('/'))); return; }
  // Réseau d'abord pour les assets hachés (evite les stale assets après déploiement)
  if (/\/assets\//.test(u.pathname)) {
    e.respondWith(fetch(r).then((res) => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then((x) => x.put(r, c)); } return res; }).catch(() => caches.match(r)));
    return;
  }
  e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((res) => { if (res.ok && /\.(js|css|woff2?|png|jpg|webp|svg)$/.test(u.pathname)) { const c = res.clone(); caches.open(CACHE).then((x) => x.put(r, c)); } return res; })));
});
