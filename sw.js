// Service worker de Kiwi : l'appli s'installe sur l'écran d'accueil et se
// charge vite. Le code du site est toujours pris en ligne en priorité
// (pour que tout le monde ait la même version), le cache sert de secours.
const VERSION = 'kiwi-16';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'assets/icons/apple-touch-icon.png',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/maskable-512.png',
  'assets/kiwi.svg',
  'css/style.css',
  'js/ambience.js',
  'js/app.js',
  'js/avatar.js',
  'js/config.js',
  'js/content.js',
  'js/dom.js',
  'js/fx.js',
  'js/games/cards.js',
  'js/games/connect4.js',
  'js/games/draw.js',
  'js/games/index.js',
  'js/games/loyer.js',
  'js/games/geo.js',
  'js/games/luxe.js',
  'js/games/patate.js',
  'js/geo/slippy.js',
  'js/geo/world.js',
  'js/geo/street.js',
  'js/geo/pano.js',
  'js/geo/gmaps.js',
  'js/geo/mly.js',
  'js/luxe/catalogue.js',
  'js/loyer/sources.js',
  'js/loyer/map.js',
  'css/pages.css',
  'legal.html',
  'js/games/onde.js',
  'js/games/pilepoil.js',
  'js/games/quiz.js',
  'js/games/undercover.js',
  'js/games/wolf.js',
  'js/nav.js',
  'js/pwa.js',
  'js/qr.js',
  'js/room.js',
  'js/sfx.js',
  'js/store.js',
  'js/supa.js',
  'js/ui.js',
  'js/views/home.js',
  'js/views/join.js',
  'js/views/profile.js',
  'js/views/room.js',
  'js/views/settings.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const CDN = ['cdn.jsdelivr.net', 'fonts.bunny.net'];

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Polices et bibliothèque Supabase : le cache d'abord, mis à jour en arrière-plan.
  if (CDN.includes(url.hostname)) {
    e.respondWith(caches.open(VERSION).then(async (c) => {
      const hit = await c.match(req);
      const net = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }

  // Fichiers du site : le réseau d'abord, le cache si on est hors-ligne.
  if (url.origin === self.location.origin) {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
      return res;
    }).catch(async () => (await caches.match(req)) || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())));
  }
  // Le reste (Supabase…) passe directement par le réseau.
});
