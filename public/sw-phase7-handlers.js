// Phase 7 Service Worker handlers: Web Push notifications + Web Share Target POST receiver

const SHARE_DB_NAME = 'anupom_pwa_share_inbox';
const SHARE_DB_VERSION = 1;
const SHARE_STORE_NAME = 'shared_payloads';

function openShareInboxDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SHARE_DB_NAME, SHARE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SHARE_STORE_NAME)) {
        db.createObjectStore(SHARE_STORE_NAME, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveSharedPayloadToIDB(payload) {
  const db = await openShareInboxDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(SHARE_STORE_NAME, 'readwrite');
    tx.objectStore(SHARE_STORE_NAME).add(payload);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let data = {};
  try {
    data = event.data.json();
  } catch {
    data = { title: 'Anupom HRMIS', body: event.data.text() };
  }

  const title = data.title || 'Anupom HRMIS';
  const options = {
    body: data.body || 'You have a new HR notification.',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: data.tag || 'anupom-hr-alert',
    renotify: Boolean(data.renotify),
    data: {
      url: typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/?tab=dashboard',
    },
  };

  event.waitUntil(
    (async () => {
      if (typeof data.badgeCount === 'number' && self.navigator && 'setAppBadge' in self.navigator) {
        try {
          if (data.badgeCount > 0) {
            await self.navigator.setAppBadge(data.badgeCount);
          } else if ('clearAppBadge' in self.navigator) {
            await self.navigator.clearAppBadge();
          }
        } catch {
          // ignore unsupported platforms
        }
      }
      await self.registration.showNotification(title, options);
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = event.notification?.data?.url || '/?tab=dashboard';
  const targetUrl = typeof rawUrl === 'string' && rawUrl.startsWith('/') ? rawUrl : '/?tab=dashboard';

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientList) {
        if ('focus' in client) {
          await client.focus();
          if ('navigate' in client && targetUrl !== '/') {
            try {
              await client.navigate(targetUrl);
            } catch {
              // ignore navigation errors on already focused SPA tab
            }
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'POST') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin || url.searchParams.get('share-target') !== '1') {
    return;
  }

  event.respondWith(
    (async () => {
      try {
        const formData = await req.formData();
        const title = String(formData.get('title') || '').trim();
        const text = String(formData.get('text') || '').trim();
        const sharedUrl = String(formData.get('url') || '').trim();
        const rawFiles = formData.getAll('files');
        const files = [];

        for (const item of rawFiles) {
          if (item && typeof item === 'object' && 'arrayBuffer' in item) {
            const buffer = await item.arrayBuffer();
            files.push({
              name: item.name || 'shared-file',
              type: item.type || 'application/octet-stream',
              size: item.size || buffer.byteLength,
              buffer,
            });
          }
        }

        await saveSharedPayloadToIDB({
          receivedAt: Date.now(),
          source: 'share-target',
          title,
          text,
          url: sharedUrl,
          files,
        });
      } catch {
        // Proceed cleanly to app inbox view even if multipart parsing fails
      }

      return Response.redirect('/?tab=documents&shared=1', 303);
    })()
  );
});
