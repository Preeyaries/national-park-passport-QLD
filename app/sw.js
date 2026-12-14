// Service worker: lets the installed app open and work without signal.
// Bump VERSION whenever the list of app files changes.
const VERSION = 'v3';
const SHELL = 'shell-' + VERSION, RUNTIME = 'runtime-' + VERSION;
const SHELL_FILES = ['./', 'index.html', 'css/styles.css', 'js/data.js', 'js/verify.js', 'js/config.js', 'js/cloud.js', 'js/app.js', 'js/share.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
const LIBS = /^https:\/\/(unpkg\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;
const MEDIA = /^https:\/\/([a-c]\.)?tile\.openstreetmap\.org\/|^https:\/\/(upload|thumb)\.wikimedia\.org\//;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== SHELL && k !== RUNTIME).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request, url = req.url;
  if (req.method !== 'GET') return;
  // Live data always goes to the network: Supabase, and the Wikipedia API (the app caches its answers itself)
  if (url.includes('.supabase.co') || url.includes('/w/api.php')) return;
  if (req.mode === 'navigate'){ e.respondWith(networkFirst(req, SHELL, 'index.html')); return; }
  if (new URL(url).origin === location.origin){ e.respondWith(networkFirst(req, SHELL)); return; }
  if (LIBS.test(url)){ e.respondWith(staleWhileRevalidate(req)); return; }
  if (MEDIA.test(url)){ e.respondWith(cacheFirst(req)); return; }
});

// App files: always fresh when online, the saved copy when offline
async function networkFirst(req, cacheName, fallback){
  try {
    const res = await fetch(req);
    if (res.ok) (await caches.open(cacheName)).put(req, res.clone());
    return res;
  } catch(err){
    const hit = await caches.match(req, {ignoreSearch:true}) || (fallback && await caches.match(fallback));
    if (hit) return hit;
    throw err;
  }
}
// Libraries and fonts: answer from the cache at once, refresh it in the background
async function staleWhileRevalidate(req){
  const cache = await caches.open(RUNTIME), hit = await cache.match(req);
  const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') cache.put(req, res.clone()); return res; }).catch(() => hit);
  return hit || net;
}
// Map tiles and park photos already seen: keep them, up to a limit
async function cacheFirst(req){
  const cache = await caches.open(RUNTIME), hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque'){ await cache.put(req, res.clone()); trim(cache, 400); }
  return res;
}
async function trim(cache, max){
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}
