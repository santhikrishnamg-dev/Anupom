/**
 * Drop-in replacement for Firestore's onSnapshot() that RECONNECTS after an error.
 *
 * A Firestore live listener that reports an error (daily quota reached, permission refused, expired
 * token, network failure) is TERMINATED by the SDK – it never delivers another update. Most listeners in
 * the app only logged the error, so after ONE temporary problem that browser stopped receiving live data
 * from other users until the page was reloaded (and tabs left open for days stayed dead after the
 * problem was already over).
 *
 * This wrapper keeps the same signature, still calls the caller's own error callback, and then
 * re-attaches the listener with a growing delay (15 s, 30 s, 60 s … max 10 min). It reconnects at
 * once when the browser comes back online or a user signs in. The delay resets after the first
 * healthy snapshot.
 *
 * Usage:  import { onSnapshot } from '../utils/resilientSnapshot';   (instead of from 'firebase/firestore')
 */
import {
  onSnapshot as fsOnSnapshot,
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
  FirestoreError,
  Query,
  QuerySnapshot,
  SnapshotListenOptions,
  Unsubscribe
} from 'firebase/firestore';
import {
  auth,
  handleFirestoreError,
  OperationType,
  isFirestoreQuotaExhausted,
  isFirestoreFatalFailure,
  isFirestoreInternalAssertionError,
  getFirestoreQuotaRemainingMs
} from '../firebase';

const BASE_MS = 15_000;
const MAX_MS = 10 * 60_000;
const jitterMs = () => 500 + Math.floor(Math.random() * 4000);

export function onSnapshot<T = DocumentData>(
  ref: DocumentReference<T>,
  next: (snapshot: DocumentSnapshot<T>) => void,
  error?: (error: FirestoreError) => void
): Unsubscribe;
export function onSnapshot<T = DocumentData>(
  ref: DocumentReference<T>,
  options: SnapshotListenOptions,
  next: (snapshot: DocumentSnapshot<T>) => void,
  error?: (error: FirestoreError) => void
): Unsubscribe;
export function onSnapshot<T = DocumentData>(
  ref: Query<T>,
  next: (snapshot: QuerySnapshot<T>) => void,
  error?: (error: FirestoreError) => void
): Unsubscribe;
export function onSnapshot<T = DocumentData>(
  ref: Query<T>,
  options: SnapshotListenOptions,
  next: (snapshot: QuerySnapshot<T>) => void,
  error?: (error: FirestoreError) => void
): Unsubscribe;
export function onSnapshot(ref: any, ...args: any[]): Unsubscribe {
  // normalise (ref, [options], next, [error])
  let options: SnapshotListenOptions | undefined;
  let idx = 0;
  if (typeof args[0] !== 'function') { options = args[0]; idx = 1; }
  const next: (s: any) => void = args[idx];
  const userError: ((e: FirestoreError) => void) | undefined = args[idx + 1];

  let cancelled = false;
  let errored = false;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingVisibleReconnect = false;
  let unsub: Unsubscribe = () => {};

  const clearTimer = () => { if (timer) { clearTimeout(timer); timer = null; } };

  const scheduleConnect = (delayMs: number) => {
    if (cancelled || isFirestoreFatalFailure()) return;
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      if (cancelled || isFirestoreFatalFailure()) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        pendingVisibleReconnect = true;
        return;
      }
      connect();
    }, delayMs);
  };

  const connect = () => {
    if (cancelled || isFirestoreFatalFailure()) return;
    clearTimer();
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && errored) {
      pendingVisibleReconnect = true;
      return;
    }
    pendingVisibleReconnect = false;
    try { unsub(); } catch (_) { /* already terminated */ }
    if (isFirestoreQuotaExhausted()) {
      errored = true;
      scheduleConnect(Math.max(BASE_MS, getFirestoreQuotaRemainingMs() + jitterMs()));
      return;
    }
    errored = false;
    const onNext = (snap: any) => {
      attempt = 0;
      errored = false;
      next(snap);
    };
    const onError = (err: FirestoreError) => {
      if (cancelled) return;
      errored = true;
      // marks quota cooldown or fatal assertion immediately
      handleFirestoreError(err, OperationType.LIST, String((ref as any)?.path || (ref as any)?._query?.path?.canonicalString?.() || 'listener'));
      try { userError?.(err); } catch (_) { /* caller's handler must not stop the reconnect */ }

      if (isFirestoreFatalFailure() || isFirestoreInternalAssertionError(err)) {
        clearTimer();
        return;
      }

      const isPerm = err?.code === 'permission-denied' || String(err?.message || '').toLowerCase().includes('permission');
      if (isPerm && !auth.currentUser) {
        // Wait for sign-in instead of spinning unauthenticated Watch retries
        return;
      }

      if (isFirestoreQuotaExhausted()) {
        scheduleConnect(Math.max(BASE_MS, getFirestoreQuotaRemainingMs() + jitterMs()));
        return;
      }

      const delay = Math.min(MAX_MS, BASE_MS * 2 ** attempt) + jitterMs();
      attempt += 1;
      scheduleConnect(delay);
    };
    try {
      unsub = options
        ? (fsOnSnapshot as any)(ref, options, onNext, onError)
        : (fsOnSnapshot as any)(ref, onNext, onError);
    } catch (e: any) {
      onError(e);
    }
  };

  const reconnectIfErrored = () => {
    if (!errored || cancelled || isFirestoreFatalFailure() || isFirestoreQuotaExhausted()) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      pendingVisibleReconnect = true;
      return;
    }
    scheduleConnect(jitterMs());
  };
  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible' && pendingVisibleReconnect && !cancelled && !isFirestoreFatalFailure() && !isFirestoreQuotaExhausted()) {
      pendingVisibleReconnect = false;
      scheduleConnect(jitterMs());
    }
  };
  const pauseForQuota = () => {
    if (cancelled) return;
    errored = true;
    clearTimer();
    try { unsub(); } catch (_) { /* already terminated */ }
    unsub = () => {};
    if (!isFirestoreFatalFailure()) {
      scheduleConnect(Math.max(BASE_MS, getFirestoreQuotaRemainingMs() + jitterMs()));
    }
  };
  const stopForFatal = () => {
    clearTimer();
    pendingVisibleReconnect = false;
    try { unsub(); } catch (_) { /* already terminated */ }
    unsub = () => {};
  };
  let unsubAuth: () => void = () => {};
  if (typeof window !== 'undefined') {
    window.addEventListener('online', reconnectIfErrored);
    window.addEventListener('anupom:retry-save', reconnectIfErrored);
    window.addEventListener('anupom:quota-reset', reconnectIfErrored);
    window.addEventListener('anupom:quota-exhausted', pauseForQuota);
    window.addEventListener('anupom:fatal-assertion', stopForFatal);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    try { unsubAuth = auth.onAuthStateChanged((u) => { if (u) reconnectIfErrored(); }); } catch (_) { /* ignore */ }
  }

  scheduleConnect(40);

  return () => {
    cancelled = true;
    clearTimer();
    try { unsub(); } catch (_) { /* ignore */ }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', reconnectIfErrored);
      window.removeEventListener('anupom:retry-save', reconnectIfErrored);
      window.removeEventListener('anupom:quota-reset', reconnectIfErrored);
      window.removeEventListener('anupom:quota-exhausted', pauseForQuota);
      window.removeEventListener('anupom:fatal-assertion', stopForFatal);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    }
    try { unsubAuth(); } catch (_) { /* ignore */ }
  };
}
