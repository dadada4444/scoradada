// Service worker : permet d'utiliser l'appli sans connexion internet.
// Pensez à changer VERSION à chaque mise à jour importante.
const VERSION = 'scoradada-v24';

const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/app.js',
  'js/store.js',
  'js/ui.js',
  'js/ai.js',
  'js/games/index.js',
  'js/games/common.js',
  'js/games/skullking.js',
  'js/games/barbu.js',
  'js/games/ttr.js',
  'js/games/ttr-map.js',
  'js/games/tarot.js',
  'js/games/flip7.js',
  'js/games/millesabords.js',
  'js/games/diceforge.js',
  'js/pages/partie.js',
  'js/pages/results.js',
  'js/pages/players.js',
  'img/cards.svg',
  'img/pirates.svg',
  'img/trains.svg',
  'img/dice.svg',
  'img/tarot.svg',
  'img/flip7.svg',
  'img/sabords.svg',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Réseau d'abord (pour avoir les mises à jour), sinon la copie locale.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    // no-cache : on redemande toujours au serveur (GitHub garde sinon 10 min une ancienne copie)
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html'))),
  );
});
