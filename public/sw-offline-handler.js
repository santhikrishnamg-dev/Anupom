// Fallback handler for offline document navigations & reliable prompt-driven activation
let skipWaitingRequested = false;

self.addEventListener('message', (event) => {
  if (event?.data && event.data.type === 'SKIP_WAITING') {
    skipWaitingRequested = true;
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  if (skipWaitingRequested && self.clients && typeof self.clients.claim === 'function') {
    event.waitUntil(self.clients.claim());
  }

  if (typeof workbox !== 'undefined' && workbox.routing && typeof workbox.routing.setCatchHandler === 'function') {
    workbox.routing.setCatchHandler(async ({ request }) => {
      if (request && request.destination === 'document') {
        const offlineResp = await caches.match('/offline.html', { ignoreSearch: true });
        if (offlineResp) return offlineResp;
      }
      return Response.error();
    });
  }
});
