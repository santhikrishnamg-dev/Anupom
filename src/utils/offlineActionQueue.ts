/**
 * IndexedDB-backed Offline Action Queue with idempotency deduplication.
 * Ensures offline write actions are queued safely without auth tokens and
 * replayed exactly once when connectivity returns.
 */

const DB_NAME = 'anupom_pwa_offline_queue';
const DB_VERSION = 1;
const STORE_NAME = 'queued_actions';
const QUEUE_CHANGED_EVENT = 'anupom:offline-queue-changed';

export interface QueuedOfflineAction {
  idempotencyKey: string;
  endpoint: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body: string;
  label: string;
  createdAt: number;
  attempts: number;
}

let flushInProgress = false;

function notifyQueueChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(QUEUE_CHANGED_EVENT));
  }
}

function isQueueableEndpoint(endpoint: string): boolean {
  const clean = endpoint.trim();
  if (!clean.startsWith('/api/')) return false;
  // Never persist auth credentials, session bridge, or periodic heartbeats in IndexedDB
  if (clean.startsWith('/api/auth/')) return false;
  if (clean.startsWith('/api/activities/heartbeat')) return false;
  if (clean.startsWith('/api/sync/cloud-backup')) return false;
  return true;
}

function openQueueDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'idempotencyKey' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open offline queue DB'));
  });
}

export function createIdempotencyKey(prefix = 'act'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function enqueueOfflineAction(input: {
  idempotencyKey?: string;
  endpoint: string;
  method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  payload?: unknown;
  label?: string;
}): Promise<{ queued: boolean; idempotencyKey: string }> {
  const endpoint = input.endpoint.trim();
  const idempotencyKey = input.idempotencyKey || createIdempotencyKey();

  if (!isQueueableEndpoint(endpoint)) {
    return { queued: false, idempotencyKey };
  }

  const record: QueuedOfflineAction = {
    idempotencyKey,
    endpoint,
    method: input.method || 'POST',
    body: typeof input.payload === 'string' ? input.payload : JSON.stringify(input.payload ?? {}),
    label: input.label || 'Offline update',
    createdAt: Date.now(),
    attempts: 0,
  };

  try {
    const db = await openQueueDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      // Use add() or check-before-put so duplicate idempotencyKeys never overwrite or duplicate
      const getReq = store.get(idempotencyKey);
      getReq.onsuccess = () => {
        if (!getReq.result) {
          store.add(record);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Queue transaction failed'));
    });
    db.close();
    notifyQueueChanged();
    return { queued: true, idempotencyKey };
  } catch {
    return { queued: false, idempotencyKey };
  }
}

export async function listOfflineActions(): Promise<QueuedOfflineAction[]> {
  try {
    const db = await openQueueDB();
    const items = await new Promise<QueuedOfflineAction[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as QueuedOfflineAction[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export async function getOfflineQueueCount(): Promise<number> {
  const items = await listOfflineActions();
  return items.length;
}

async function removeOfflineAction(idempotencyKey: string): Promise<void> {
  try {
    const db = await openQueueDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(idempotencyKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

async function bumpActionAttempt(action: QueuedOfflineAction): Promise<void> {
  try {
    const db = await openQueueDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        ...action,
        attempts: action.attempts + 1,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function flushOfflineActionQueue(): Promise<{ processed: number; remaining: number }> {
  if (flushInProgress || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { processed: 0, remaining: await getOfflineQueueCount() };
  }

  flushInProgress = true;
  let processed = 0;

  try {
    const items = await listOfflineActions();
    for (const item of items) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;

      try {
        // Uses window.fetch (wrapped by initApiAuthFetch to attach fresh ID token dynamically)
        const res = await fetch(item.endpoint, {
          method: item.method,
          headers: {
            'Content-Type': 'application/json',
            'X-Idempotency-Key': item.idempotencyKey,
          },
          body: item.method === 'DELETE' ? undefined : item.body,
        });

        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        const isStaticHost =
          res.status === 405 || res.status === 501 || (res.ok && contentType.includes('text/html'));

        if (res.ok || isStaticHost || (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429)) {
          await removeOfflineAction(item.idempotencyKey);
          processed += 1;
        } else {
          await bumpActionAttempt(item);
        }
      } catch {
        await bumpActionAttempt(item);
        break;
      }
    }
  } finally {
    flushInProgress = false;
    notifyQueueChanged();
  }

  const remaining = await getOfflineQueueCount();
  return { processed, remaining };
}

export async function clearOfflineActionQueue(): Promise<void> {
  try {
    const db = await openQueueDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
  notifyQueueChanged();
}

export function subscribeOfflineQueue(callback: (count: number) => void): () => void {
  let active = true;
  const syncCount = () => {
    getOfflineQueueCount().then((count) => {
      if (active) callback(count);
    });
  };
  syncCount();
  const handleQueueChange = () => syncCount();
  const handleOnline = () => {
    flushOfflineActionQueue().then(() => syncCount());
  };
  window.addEventListener(QUEUE_CHANGED_EVENT, handleQueueChange);
  window.addEventListener('online', handleOnline);

  return () => {
    active = false;
    window.removeEventListener(QUEUE_CHANGED_EVENT, handleQueueChange);
    window.removeEventListener('online', handleOnline);
  };
}
