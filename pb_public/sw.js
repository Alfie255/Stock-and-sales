// Minimal service worker: makes the app installable ("Add to Home Screen").
// Requests are passed straight through to the network - full offline support
// (cached UI + queued sales) is a planned follow-up feature.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request));
});
