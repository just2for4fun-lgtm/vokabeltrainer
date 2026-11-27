/* Service Worker: macht die App vollständig offline-fähig.

   - App-Dateien (HTML/CSS/JS/Schriften/Icons) werden beim Installieren
     vorgeladen und danach immer aus dem Cache geliefert (schnell, offline).
   - Vokabel-Decks (decks/…) werden "Netz zuerst" geladen, damit neue oder
     korrigierte CSV-Dateien ohne Versionswechsel ankommen; ohne Netz kommt
     die zuletzt gespeicherte Fassung aus dem Cache.

   WICHTIG beim Ändern von App-Dateien: VERSION erhöhen, sonst sehen bereits
   installierte Geräte die Änderung nicht. */

const VERSION = '2.5.0';
const APP_CACHE = 'vt-app-' + VERSION;
const DECK_CACHE = 'vt-decks';

const APP_FILES = [
  './',
  'index.html',
  'manifest.json',
  'styles/fonts.css',
  'styles/tokens.css',
  'styles/base.css',
  'styles/components.css',
  'styles/views.css',
  'fonts/inter-latin.woff2',
  'fonts/inter-latin-ext.woff2',
  'fonts/spacegrotesk-latin.woff2',
  'fonts/spacegrotesk-latin-ext.woff2',
  'js/app.js',
  'js/pwa.js',
  'js/core/algorithm.js',
  'js/core/answer-check.js',
  'js/core/catalog.js',
  'js/core/load-balance.js',
  'js/core/session.js',
  'js/data/backup.js',
  'js/data/builtin-decks.js',
  'js/data/csv-parser.js',
  'js/data/deck-model.js',
  'js/data/deck-store.js',
  'js/data/drive-backup.js',
  'js/data/history.js',
  'js/data/storage.js',
  'js/ui/assess-view.js',
  'js/ui/dom.js',
  'js/ui/import-view.js',
  'js/ui/learn-view.js',
  'js/ui/manage-panel.js',
  'js/ui/start-view.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png'
];

const DECK_FILES = [
  'decks/decks.json',
  'decks/Vokabeln_Lektion_1-36_korrigiert.csv',
  'decks/Basiswortschatz_Caesar_korrigiert.csv'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const app = await caches.open(APP_CACHE);
    await app.addAll(APP_FILES.map(u => new Request(u, { cache: 'reload' })));
    const decks = await caches.open(DECK_CACHE);
    await Promise.all(DECK_FILES.map(u =>
      fetch(u, { cache: 'reload' }).then(r => r.ok && decks.put(u, r)).catch(() => {})
    ));
    // Beim allerersten Installieren sofort aktiv werden; Updates warten auf den Nutzer.
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('vt-app-') && k !== APP_CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  const msg = event.data || {};
  if (msg.type === 'SKIP_WAITING') self.skipWaiting();
  if (msg.type === 'GET_VERSION' && event.ports[0]) event.ports[0].postMessage({ version: VERSION });
});

function timeout(ms){ return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)); }

async function networkFirst(request){
  const cache = await caches.open(DECK_CACHE);
  try {
    const res = await Promise.race([fetch(request, { cache: 'no-cache' }), timeout(4000)]);
    if (res && res.ok) { cache.put(request, res.clone()); return res; }
    throw new Error('HTTP ' + (res && res.status));
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request){
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const res = await fetch(request);
  if (res && res.ok && new URL(request.url).origin === self.location.origin){
    const cache = await caches.open(APP_CACHE);
    cache.put(request, res.clone());
  }
  return res;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const scopePath = new URL(self.registration.scope).pathname;
  const rel = url.pathname.startsWith(scopePath) ? url.pathname.slice(scopePath.length) : url.pathname;

  if (rel.startsWith('decks/')){
    event.respondWith(networkFirst(req));
    return;
  }
  if (req.mode === 'navigate'){
    // jede Seitenanfrage innerhalb der App bekommt die App-Seite (auch offline)
    event.respondWith(caches.match('index.html').then(r => r || fetch(req)));
    return;
  }
  event.respondWith(cacheFirst(req));
});
