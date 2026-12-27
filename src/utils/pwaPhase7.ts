/**
 * Phase 7 Optional PWA Capabilities:
 * - Web Push / Notification permission (strictly user-action triggered)
 * - App Badging (syncs actionable pending approval count to app icon)
 * - Share Target & File Handling payload intake
 */

const SHARE_DB_NAME = 'anupom_pwa_share_inbox';
const SHARE_DB_VERSION = 1;
const SHARE_STORE_NAME = 'shared_payloads';

export interface ReceivedPWAFileItem {
  name: string;
  type: string;
  size: number;
  file: File;
}

export interface ReceivedSharePayload {
  source: 'share-target' | 'file-handler';
  receivedAt: number;
  title?: string;
  text?: string;
  url?: string;
  files: ReceivedPWAFileItem[];
}

export interface PushEnableResult {
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
  message: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

async function resolveVapidPublicKey(): Promise<string> {
  const clientKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();
  if (clientKey) return clientKey;
  try {
    const res = await fetch('/api/push/vapid-public-key');
    if (!res.ok) return '';
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) return '';
    const data = await res.json();
    return typeof data?.publicKey === 'string' ? data.publicKey.trim() : '';
  } catch {
    return '';
  }
}

/**
 * Must ONLY be called inside an explicit user click/tap handler.
 */
export async function enableUserPushNotifications(): Promise<PushEnableResult> {
  if (!isNotificationSupported()) {
    return {
      permission: 'unsupported',
      subscribed: false,
      message: 'Notifications are not supported in this browser.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      permission,
      subscribed: false,
      message:
        permission === 'denied'
          ? 'Notifications are blocked in browser settings.'
          : 'Notification permission prompt was dismissed.',
    };
  }

  let subscribed = false;
  if ('serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.ready;
      const vapidKey = await resolveVapidPublicKey();
      if (vapidKey && 'pushManager' in registration) {
        let sub = await registration.pushManager.getSubscription();
        if (!sub) {
          const applicationServerKey = urlBase64ToUint8Array(vapidKey);
          sub = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
          });
        }
        await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: sub.toJSON() }),
        }).catch(() => {});
        subscribed = true;
      }
    } catch {
      // Local Service Worker notifications remain available even without VAPID push server
    }
  }

  return {
    permission,
    subscribed,
    message: subscribed
      ? 'Push alerts enabled and registered for this device.'
      : 'Alerts enabled for pending approvals and HR reminders.',
  };
}

export async function showServiceWorkerAlert(input: {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}): Promise<boolean> {
  if (getNotificationPermission() !== 'granted') return false;
  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification(input.title, {
        body: input.body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: input.tag || 'anupom-hr-alert',
        data: { url: input.url || '/?tab=dashboard' },
      });
      return true;
    }
    new Notification(input.title, {
      body: input.body,
      icon: '/pwa-192x192.png',
      tag: input.tag || 'anupom-hr-alert',
    });
    return true;
  } catch {
    return false;
  }
}

export async function unsubscribeWebPush(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg || !('pushManager' in reg)) return;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      const endpoint = sub.endpoint;
      await sub.unsubscribe().catch(() => {});
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint }),
      }).catch(() => {});
    }
  } catch {
    // ignore
  }
}

export async function syncAppBadge(count: number): Promise<void> {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (contents?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (count > 0 && typeof nav.setAppBadge === 'function') {
      await nav.setAppBadge(Math.floor(count));
    } else if (count <= 0 && typeof nav.clearAppBadge === 'function') {
      await nav.clearAppBadge();
    }
  } catch {
    // Ignore on unsupported OS/browsers
  }
}

function openShareInboxDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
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

export async function consumeSharedInboxPayloads(): Promise<ReceivedSharePayload[]> {
  try {
    const db = await openShareInboxDB();
    const rawRows = await new Promise<any[]>((resolve, reject) => {
      const tx = db.transaction(SHARE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(SHARE_STORE_NAME);
      const getAllReq = store.getAll();
      getAllReq.onsuccess = () => {
        const result = getAllReq.result || [];
        store.clear();
        resolve(result);
      };
      getAllReq.onerror = () => reject(getAllReq.error);
    });
    db.close();

    return rawRows.map((row) => ({
      source: 'share-target' as const,
      receivedAt: Number(row.receivedAt) || Date.now(),
      title: row.title || undefined,
      text: row.text || undefined,
      url: row.url || undefined,
      files: Array.isArray(row.files)
        ? row.files.map((f: any) => {
            const file = new File([f.buffer], f.name || 'shared-file', {
              type: f.type || 'application/octet-stream',
            });
            return {
              name: file.name,
              type: file.type,
              size: file.size,
              file,
            };
          })
        : [],
    }));
  } catch {
    return [];
  }
}

export async function clearShareInbox(): Promise<void> {
  try {
    const db = await openShareInboxDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SHARE_STORE_NAME, 'readwrite');
      tx.objectStore(SHARE_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export function registerFileLaunchConsumer(
  onReceiveFiles: (payload: ReceivedSharePayload) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const win = window as Window & {
    launchQueue?: {
      setConsumer: (consumer: (launchParams: { files?: Array<{ getFile: () => Promise<File> }> }) => void) => void;
    };
  };

  if (!win.launchQueue || typeof win.launchQueue.setConsumer !== 'function') {
    return () => {};
  }

  let active = true;
  win.launchQueue.setConsumer(async (launchParams) => {
    if (!active || !launchParams?.files?.length) return;
    const files: ReceivedPWAFileItem[] = [];
    for (const handle of launchParams.files) {
      try {
        const file = await handle.getFile();
        files.push({
          name: file.name,
          type: file.type || 'application/octet-stream',
          size: file.size,
          file,
        });
      } catch {
        // ignore unreadable handles
      }
    }
    if (active && files.length > 0) {
      onReceiveFiles({
        source: 'file-handler',
        receivedAt: Date.now(),
        files,
      });
    }
  });

  return () => {
    active = false;
  };
}
