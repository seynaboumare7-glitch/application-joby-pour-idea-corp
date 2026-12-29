/* Ouverture de l'application même quand le réseau est coupé.
   Seuls les fichiers du site sont gardés sur le téléphone : jamais les profils ni les coordonnées, qui viennent d'une autre adresse. */
const CACHE = 'joby-2';
const FICHIERS = ['/', '/style.css', '/config.js', '/supabase.js', '/js/base.js', '/js/acces.js', '/js/profils.js', '/js/acheteurs.js', '/js/candidat.js', '/js/admin.js', '/js/compte.js', '/js/demarrage.js', '/js/appli.js', '/manifest.webmanifest', '/icones/icone-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !FICHIERS.includes(u.pathname)) return;
  e.respondWith(fetch(e.request).then(r => {   // toujours la dernière version si le réseau répond
    if (r.ok) { const copie = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(u.pathname, copie))); }
    return r;
  }).catch(() => caches.match(u.pathname).then(r => r || Response.error())));
});
