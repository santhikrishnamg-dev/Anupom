import { clearOfflineActionQueue } from './offlineActionQueue';
import { clearShareInbox, syncAppBadge, unsubscribeWebPush } from './pwaPhase7';

const AUTH_STORAGE_PREFIXES = ['anupom_auth_', 'anupom_session_', 'anupom_token_'];

/**
 * Clears user-specific runtime caches, offline action queue IndexedDB,
 * share inbox IndexedDB, app badge, push subscription, and client auth/session
 * tokens on logout so shared devices never leak private HR data across sessions.
 */
export async function clearUserPWADataOnLogout(): Promise<void> {
  // 1. Clear queued offline actions and shared-file inbox from IndexedDB
  await Promise.allSettled([
    clearOfflineActionQueue(),
    clearShareInbox(),
    syncAppBadge(0),
    unsubscribeWebPush(),
  ]);

  // 2. Clear user-specific & runtime CacheStorage entries (preserve static app shell precache)
  if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
    try {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => !key.startsWith('workbox-precache'))
          .map((key) => caches.delete(key))
      );
    } catch {
      // Ignore cache cleanup errors
    }
  }

  // 3. Clear sensitive session & token entries in sessionStorage / localStorage
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('anupom_auth_session_v2');
      sessionStorage.removeItem('anupom_server_backup_unavailable');
      Object.keys(sessionStorage).forEach((k) => {
        if (AUTH_STORAGE_PREFIXES.some((p) => k.startsWith(p))) {
          sessionStorage.removeItem(k);
        }
      });
    }
  } catch {
    // ignore
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('anupom_auth_session_v2');
      Object.keys(localStorage).forEach((k) => {
        if (AUTH_STORAGE_PREFIXES.some((p) => k.startsWith(p))) {
          localStorage.removeItem(k);
        }
      });
    }
  } catch {
    // ignore
  }
}
