/* Star Nav offline cache: everything the app needs, fetched once. Bump
   VERSION when any file changes so phones pick up the new set. */
const VERSION = 'starnav-1';
const FILES = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-512.png',
  'js/app.js', 'js/i18n.js', 'js/ui.js', 'js/exif.js', 'js/camera.js', 'js/handview.js', 'js/hand.js', 'js/worker.js',
  'js/astro.js', 'js/catalog.js', 'js/detect.js', 'js/solve.js', 'js/locate.js', 'js/dov.js', 'js/budget.js', 'js/synth.js',
  'data/stars.json', 'data/eop.json', 'data/dov_th.json', 'data/dov_th.bin', 'data/dov_sim.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
