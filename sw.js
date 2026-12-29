// Service Worker: hält die App-Dateien bereit, damit sie schnell startet
// und sich wie eine App installieren lässt. Daten kommen immer frisch aus der Datenbank.
const CACHE = 'narrengilde-v15';
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/config.js', 'js/vendor/supabase-2.120.0.js',
  'logo.png', 'manifest.webmanifest', 'fonts/barlow-condensed-600.woff2', 'fonts/barlow-condensed-700.woff2', 'fonts/inter-var.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Datenbank-Anfragen nie zwischenspeichern
  // Erst das Netz (damit Änderungen sofort ankommen), bei Funkloch der Zwischenspeicher.
  // no-cache: der Browser fragt immer beim Server nach, ob es eine neuere Fassung gibt
  e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => { if (!r.ok) return r; const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
