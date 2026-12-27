import { reportPersistenceIssue, clearPersistenceIssue, describeError } from './utils/persistenceGuard';
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { 
  initializeFirestore,
  memoryLocalCache,
  Firestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  onSnapshot,
  serverTimestamp,
  deleteField
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

// Initialize Firebase App
export const app = initializeApp(firebaseConfig);

// Initialize Cloud Firestore with in-memory local cache & auto-detected transport.
// All app modules already persist offline snapshots in localStorage/storageService IndexedDB;
// avoiding multi-tab IndexedDB target persistence prevents Firestore SDK Watch state desync (ca9/b815)
// and avoiding forced 20s long-polling restarts keeps long-lived Watch streams stable.
const customDbId = (firebaseConfig as any).firestoreDatabaseId && (firebaseConfig as any).firestoreDatabaseId !== '(default)'
  ? (firebaseConfig as any).firestoreDatabaseId
  : undefined;

const firestoreSettings = {
  localCache: memoryLocalCache(),
  experimentalAutoDetectLongPolling: true,
};

export const db: Firestore = customDbId
  ? initializeFirestore(app, firestoreSettings, customDbId)
  : initializeFirestore(app, firestoreSettings);

export const auth = getAuth(app);
export const storage = getStorage(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  };
}

// ---------------------------------------------------------------------------
// Write-quota & fatal SDK assertion guards
// ---------------------------------------------------------------------------
const QUOTA_STEP1_MS = 15 * 60 * 1000;
const QUOTA_STEP2_MS = 2 * 60 * 60 * 1000;
const QUOTA_STORAGE_KEY = 'atc_fs_quota_state_v2';
const QUOTA_SESSION_KEY = 'atc_fs_quota_paused_until';
let quotaPausedUntil = 0;
let quotaHitsToday = 0;
let quotaDayKey = '';
let quotaResetPendingVisible = false;
let quotaResetTimer: ReturnType<typeof setTimeout> | null = null;
let firestoreFatalFailure = false;

function getPacificDayKey(nowMs: number = Date.now()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(nowMs));
    const y = parts.find(p => p.type === 'year')?.value || '2026';
    const m = parts.find(p => p.type === 'month')?.value || '01';
    const d = parts.find(p => p.type === 'day')?.value || '01';
    return `${y}-${m}-${d}`;
  } catch {
    return new Date(nowMs).toISOString().slice(0, 10);
  }
}

function getNextPacificMidnightMs(nowMs: number = Date.now()): number {
  const curDay = getPacificDayKey(nowMs);
  // Step forward in 30-min increments (max 28 hours) until Pacific date rolls over
  let probe = nowMs + 30 * 60 * 1000;
  for (let i = 0; i < 56; i++) {
    if (getPacificDayKey(probe) !== curDay) {
      return probe + 2 * 60 * 1000;
    }
    probe += 30 * 60 * 1000;
  }
  return nowMs + 12 * 60 * 60 * 1000;
}

function persistQuotaState(): void {
  if (typeof window === 'undefined') return;
  try {
    if (quotaPausedUntil <= Date.now() && quotaHitsToday === 0) {
      localStorage.removeItem(QUOTA_STORAGE_KEY);
      sessionStorage.removeItem(QUOTA_SESSION_KEY);
    } else {
      localStorage.setItem(
        QUOTA_STORAGE_KEY,
        JSON.stringify({ pausedUntil: quotaPausedUntil, hits: quotaHitsToday, dayKey: quotaDayKey })
      );
      if (quotaPausedUntil > Date.now()) {
        sessionStorage.setItem(QUOTA_SESSION_KEY, String(quotaPausedUntil));
      } else {
        sessionStorage.removeItem(QUOTA_SESSION_KEY);
      }
    }
  } catch (_) {}
}

function scheduleQuotaResetTimer(delayMs: number): void {
  if (quotaResetTimer) clearTimeout(quotaResetTimer);
  // Clamp setTimeout to 24h max for 32-bit timer safety
  const safeDelay = Math.max(1000, Math.min(delayMs, 24 * 60 * 60 * 1000));
  quotaResetTimer = setTimeout(() => {
    quotaResetTimer = null;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      // Never wake up idle background tabs; wait until user actually brings a tab into focus
      quotaResetPendingVisible = true;
      return;
    }
    quotaPausedUntil = 0;
    persistQuotaState();
    clearPersistenceIssue('cloud:quota');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('anupom:quota-reset'));
    }
  }, safeDelay);
}

// Restore persistent quota cooldown across page refreshes and across browser tabs so
// refreshing or reopening never hammers an exhausted Spark project into a retry loop.
if (typeof window !== 'undefined') {
  try {
    Object.keys(localStorage)
      .filter(k => k.startsWith('anupom_firestore_quota') || k.startsWith('anupom_firestore_quota'))
      .forEach(k => localStorage.removeItem(k));
  } catch (_) {}
  try {
    const todayPt = getPacificDayKey();
    const raw = localStorage.getItem(QUOTA_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.dayKey === todayPt) {
        quotaDayKey = parsed.dayKey;
        quotaHitsToday = Number(parsed.hits || 0);
        const until = Number(parsed.pausedUntil || 0);
        if (Number.isFinite(until) && until > Date.now()) {
          quotaPausedUntil = until;
          scheduleQuotaResetTimer(until - Date.now());
        }
      } else {
        localStorage.removeItem(QUOTA_STORAGE_KEY);
      }
    }
    if (!quotaPausedUntil) {
      const savedUntil = Number(sessionStorage.getItem(QUOTA_SESSION_KEY) || 0);
      if (Number.isFinite(savedUntil) && savedUntil > Date.now()) {
        quotaPausedUntil = Math.min(savedUntil, Date.now() + QUOTA_STEP2_MS);
        quotaDayKey = todayPt;
        quotaHitsToday = Math.max(1, quotaHitsToday);
        scheduleQuotaResetTimer(quotaPausedUntil - Date.now());
      } else if (savedUntil > 0) {
        sessionStorage.removeItem(QUOTA_SESSION_KEY);
      }
    }
  } catch (_) {}

  // Synchronize quota cooldown immediately across all open tabs and resume only when visible
  window.addEventListener('storage', (ev) => {
    if (ev.key !== QUOTA_STORAGE_KEY || !ev.newValue) return;
    try {
      const parsed = JSON.parse(ev.newValue);
      const until = Number(parsed?.pausedUntil || 0);
      if (Number.isFinite(until) && until > Date.now() && until > quotaPausedUntil) {
        quotaPausedUntil = until;
        quotaHitsToday = Math.max(quotaHitsToday, Number(parsed?.hits || 1));
        quotaDayKey = String(parsed?.dayKey || getPacificDayKey());
        scheduleQuotaResetTimer(until - Date.now());
        window.dispatchEvent(new CustomEvent('anupom:quota-exhausted'));
      }
    } catch (_) {}
  });

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && quotaResetPendingVisible) {
        quotaResetPendingVisible = false;
        if (Date.now() >= quotaPausedUntil) {
          quotaPausedUntil = 0;
          persistQuotaState();
          clearPersistenceIssue('cloud:quota');
          window.dispatchEvent(new CustomEvent('anupom:quota-reset'));
        }
      }
    });
  }
}

export function isFirestoreInternalAssertionError(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.message} ${error.stack || ''}` : String(error || '');
  return (
    msg.includes('INTERNAL ASSERTION FAILED') ||
    msg.includes('__PRIVATE_fromVersion') ||
    msg.includes('ID: b815') ||
    msg.includes('ID: ca9')
  );
}

export function isFirestoreFatalFailure(): boolean {
  return firestoreFatalFailure;
}

export function isFirestoreQuotaExhausted(): boolean {
  return firestoreFatalFailure || Date.now() < quotaPausedUntil;
}

export function getFirestoreQuotaRemainingMs(): number {
  return Math.max(0, quotaPausedUntil - Date.now());
}

export function setFirestoreQuotaExhausted(exhausted: boolean): void {
  if (!exhausted) {
    quotaPausedUntil = 0;
    quotaHitsToday = 0;
    quotaResetPendingVisible = false;
    persistQuotaState();
    if (quotaResetTimer) {
      clearTimeout(quotaResetTimer);
      quotaResetTimer = null;
    }
    clearPersistenceIssue('cloud:quota');
    return;
  }

  const now = Date.now();
  const wasActive = now < quotaPausedUntil;
  if (wasActive) return;

  const todayPt = getPacificDayKey(now);
  if (quotaDayKey !== todayPt) {
    quotaDayKey = todayPt;
    quotaHitsToday = 0;
  }
  quotaHitsToday += 1;
  quotaResetPendingVisible = false;

  // Progressive backoff: 15m -> 2h -> pause until next midnight Pacific Time reset
  const cooldownMs =
    quotaHitsToday === 1
      ? QUOTA_STEP1_MS
      : quotaHitsToday === 2
        ? QUOTA_STEP2_MS
        : Math.max(QUOTA_STEP2_MS, getNextPacificMidnightMs(now) - now);

  quotaPausedUntil = now + cooldownMs;
  persistQuotaState();
  const minsLabel = cooldownMs >= 60 * 60 * 1000
    ? `${Math.round(cooldownMs / (60 * 60 * 1000))} hour(s)`
    : `${Math.round(cooldownMs / 60000)} minutes`;
  console.warn(`[Firestore] Quota reached (hit #${quotaHitsToday} today) - reads/writes paused for ${minsLabel} to prevent idle storms.`);
  reportPersistenceIssue(
    'cloud:quota',
    'cloud',
    'Firestore daily usage limit reached (free Spark plan: 50,000 reads / 20,000 writes per day). Live updates and cloud saves are paused cleanly until the daily quota resets (~10-11 AM Qatar time) or the project is upgraded to Blaze.'
  );
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('anupom:quota-exhausted'));
  }

  scheduleQuotaResetTimer(cooldownMs);
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): void {
  if (isFirestoreInternalAssertionError(error)) {
    if (!firestoreFatalFailure) {
      firestoreFatalFailure = true;
      console.warn('[Firestore] SDK Watch state reset detected; pausing cloud listeners cleanly until page reload.');
      reportPersistenceIssue(
        'cloud:fatal',
        'cloud',
        'Cloud live sync paused after a temporary connection state reset. Local data is safe; refresh the page to resume live cloud sync.'
      );
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('anupom:fatal-assertion'));
      }
    }
    return;
  }

  const errMsg = error instanceof Error ? error.message : String(error);
  const code = (error as any)?.code;
  if (
    errMsg.includes('resource-exhausted') || 
    errMsg.includes('Quota limit exceeded') || 
    errMsg.includes('Quota exceeded') || 
    code === 'resource-exhausted'
  ) {
    setFirestoreQuotaExhausted(true);
    return;
  }

  const errInfo: FirestoreErrorInfo = {
    error: errMsg,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous
    },
    operationType,
    path
  };
  console.warn('Firestore Operation Notification:', JSON.stringify(errInfo));
}

if (typeof window !== 'undefined') {
  if (quotaPausedUntil > Date.now()) {
    const remaining = Math.max(1000, quotaPausedUntil - Date.now());
    quotaResetTimer = setTimeout(() => {
      quotaResetTimer = null;
      quotaPausedUntil = 0;
      try { sessionStorage.removeItem(QUOTA_SESSION_KEY); } catch (_) {}
      clearPersistenceIssue('cloud:quota');
      window.dispatchEvent(new CustomEvent('anupom:quota-reset'));
    }, remaining);
  }
  window.addEventListener('anupom:retry-save', () => {
    if (!firestoreFatalFailure) {
      setFirestoreQuotaExhausted(false);
    }
  });
  window.addEventListener('error', (event) => {
    const candidate = event.error || event.message;
    if (isFirestoreInternalAssertionError(candidate)) {
      event.preventDefault();
      handleFirestoreError(candidate, OperationType.LIST, 'sdk_internal');
    }
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (isFirestoreInternalAssertionError(event.reason)) {
      event.preventDefault();
      handleFirestoreError(event.reason, OperationType.LIST, 'sdk_internal');
    }
  });
}

/**
 * Recursively removes all `undefined` values and converts dates to ISO strings
 * to satisfy Firestore's strict constraint that no document fields may be `undefined`.
 */
export function cleanForFirestore<T>(data: T): T {
  if (data === undefined) {
    return null as any;
  }
  if (data === null || typeof data !== 'object') {
    return data;
  }
  if (data instanceof Date) {
    return data.toISOString() as any;
  }
  if (Array.isArray(data)) {
    return data
      .filter((item) => item !== undefined)
      .map((item) => cleanForFirestore(item)) as any;
  }
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) {
      result[key] = cleanForFirestore(value);
    }
  }
  return result as T;
}

export async function ensureFirestoreOnline(): Promise<void> {
  // No-op: never call enableNetwork(db) mid-stream while Watch targets are open,
  // as toggling network state inside Firestore SDK 13.0.0 triggers Watch target
  // version desync (__PRIVATE_fromVersion / ca9).
}

export async function testConnection(): Promise<boolean> {
  if (firestoreFatalFailure || isFirestoreQuotaExhausted()) return false;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'test/connection');
    if (firestoreFatalFailure || isFirestoreQuotaExhausted()) return false;
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (msg.includes('client is offline') || msg.includes('unavailable') || msg.includes('failed to fetch') || msg.includes('deadline-exceeded')) {
      return false;
    }
    // Permission-denied / not-found still proves the Firestore server is reachable
    return true;
  }
}

export const FirestoreSync = {
  /**
   * Saves the consolidated ledger document. Returns true ONLY when Firestore accepted the write.
   * (Previously every error was swallowed, so the UI reported "Live Synced" while nothing was stored.)
   * Firestore rejects any single document larger than 1 MiB – the size is checked and reported.
   */
  lastLedgerSaveErrorCode: '' as string,
  async saveFullLedger(ledger: any, dropKeys: string[] = []): Promise<boolean> {
    if (!auth.currentUser || firestoreFatalFailure || isFirestoreQuotaExhausted()) return false;
    try {
      const ref = doc(db, 'hrm_central_store', 'company_ledger');
      const slim: Record<string, any> = { ...ledger };
      // Arrays now synced one-document-per-record are removed from the ledger doc
      // (keeps it far below Firestore's 1 MiB document limit)
      dropKeys.forEach(k => { delete slim[k]; });
      // Sanitize plain data first; add FieldValue sentinels afterwards so they are not mangled
      const payload: Record<string, any> = cleanForFirestore(slim);

      let approxBytes = 0;
      let top = '';
      try {
        const sizes = Object.entries(payload).map(([k, v]) => [k, JSON.stringify(v ?? null).length] as [string, number]).sort((a, b) => b[1] - a[1]);
        approxBytes = sizes.reduce((s, [, n]) => s + n, 0);
        top = sizes.slice(0, 3).map(([k, n]) => `${k} ${(n / 1024).toFixed(0)}KB`).join(', ');
      } catch (_) { /* size estimate only */ }

      dropKeys.forEach(k => { payload[k] = deleteField(); });
      payload.updatedAt = serverTimestamp();
      await setDoc(ref, payload, { merge: true });
      this.lastLedgerSaveErrorCode = '';
      clearPersistenceIssue('cloud:ledger');
      if (approxBytes > 850_000) {
        reportPersistenceIssue('cloud:ledger-size', 'cloud', `Cloud ledger is ${(approxBytes / 1024).toFixed(0)} KB, close to the 1 MB limit (largest: ${top}). Saves will start failing.`);
      } else {
        clearPersistenceIssue('cloud:ledger-size');
      }
      return true;
    } catch (e: any) {
      const code = String(e?.code || '');
      this.lastLedgerSaveErrorCode = code;
      handleFirestoreError(e, OperationType.WRITE, 'hrm_central_store/company_ledger');
      console.warn('FirestoreSync.saveFullLedger notice:', e?.message || e);
      if (!isFirestoreQuotaExhausted()) {
        if (code === 'permission-denied') {
          reportPersistenceIssue(
            'cloud:ledger',
            'cloud',
            `Company ledger requires Firestore role "admin" or "hr" on your user profile (users/${auth.currentUser?.uid || 'uid'}). Update your role in Firebase Console and sign in again.`
          );
        } else {
          reportPersistenceIssue('cloud:ledger', 'cloud', `Company ledger was NOT saved to the cloud (${describeError(e)}).`);
        }
      }
      return false;
    }
  },
  async loadFullLedger(): Promise<any> {
    if (!auth.currentUser || firestoreFatalFailure || isFirestoreQuotaExhausted()) return null;
    try {
      const snap = await getDoc(doc(db, 'hrm_central_store', 'company_ledger'));
      return snap.exists() ? snap.data() : null;
    } catch (e) {
      handleFirestoreError(e, OperationType.GET, 'hrm_central_store/company_ledger');
      return null;
    }
  },
  subscribeToDocument<T>(collectionName: string, docId: string, onUpdate: (data: T) => void): () => void {
    if (firestoreFatalFailure || isFirestoreQuotaExhausted()) return () => {};
    try {
      let unsub: () => void = () => {};
      unsub = onSnapshot(doc(db, collectionName, docId), (snap) => {
        if (snap.exists()) {
          onUpdate(snap.data() as T);
        }
      }, (err) => {
        handleFirestoreError(err, OperationType.LIST, `${collectionName}/${docId}`);
        console.warn(`Firestore subscription notice for ${collectionName}/${docId}:`, err.message);
      });
      const stopNow = () => {
        try { unsub(); } catch (_) {}
        unsub = () => {};
      };
      if (typeof window !== 'undefined') {
        window.addEventListener('anupom:quota-exhausted', stopNow);
        window.addEventListener('anupom:fatal-assertion', stopNow);
      }
      return () => {
        if (typeof window !== 'undefined') {
          window.removeEventListener('anupom:quota-exhausted', stopNow);
          window.removeEventListener('anupom:fatal-assertion', stopNow);
        }
        stopNow();
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `${collectionName}/${docId}`);
      return () => {};
    }
  }
};
