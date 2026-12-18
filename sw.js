// Offline support for the installed app. Network first, so updates show up as soon as you're online;
// the cached copy is used when offline. Only this site's own files are cached - never interview data.
const CACHE = 'interviewspace-v15';
const SHELL = ['./', 'index.html', 'style.css?v=15', 'app.js?v=15', 'core.mjs?v=15', 'lead.mjs?v=15', 'general-bank.mjs?v=15',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all(SHELL.map(url => cache.add(url).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok && response.type === 'basic') { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put(event.request, copy)); }
    return response;
  }).catch(() => caches.match(event.request, {ignoreSearch:event.request.mode === 'navigate'}).then(hit => hit || caches.match('index.html'))));
});
