import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw, X, Sparkles } from 'lucide-react';

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
const VISIBILITY_CHECK_THROTTLE_MS = 5 * 60 * 1000;
const CONTROLLER_CHANGE_TIMEOUT_MS = 2000;

function getWaitingUpdateWorker(reg: ServiceWorkerRegistration | null | undefined): ServiceWorker | null {
  if (!reg || !reg.waiting) return null;
  if (reg.waiting.state !== 'installed') return null;

  // Only treat as an available update when an older active worker or controller already exists
  const hasExistingActiveApp =
    Boolean(typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) ||
    Boolean(reg.active && reg.active !== reg.waiting);

  return hasExistingActiveApp ? reg.waiting : null;
}

export const PWAUpdatePrompt: React.FC = () => {
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const lastUpdateCheckAtRef = useRef<number>(0);
  const refreshInFlightRef = useRef<boolean>(false);

  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissedWorker, setDismissedWorker] = useState<ServiceWorker | null>(null);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const syncWaitingState = useCallback((reg: ServiceWorkerRegistration | null | undefined) => {
    const validWaiting = getWaitingUpdateWorker(reg);
    setWaitingWorker(validWaiting);
    return validWaiting;
  }, []);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      registrationRef.current = registration;
      lastUpdateCheckAtRef.current = Date.now();
      syncWaitingState(registration);
    },
    onNeedRefresh() {
      // Only show prompt if an actual waiting SW is genuinely installed
      const reg = registrationRef.current;
      if (syncWaitingState(reg)) return;

      // Workbox emits `installed` ~200ms before `waiting`; re-verify asynchronously
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        window.setTimeout(() => {
          const currentReg = registrationRef.current;
          if (currentReg) {
            if (!syncWaitingState(currentReg)) {
              setNeedRefresh(false);
            }
          } else {
            navigator.serviceWorker
              .getRegistration()
              .then((resolvedReg) => {
                registrationRef.current = resolvedReg ?? null;
                if (!syncWaitingState(resolvedReg)) {
                  setNeedRefresh(false);
                }
              })
              .catch(() => {
                setNeedRefresh(false);
              });
          }
        }, 280);
      }
    },
    onRegisterError(error) {
      console.warn('Service Worker registration notice:', error);
    },
  });

  // Keep waitingWorker tightly synchronized with browser ServiceWorkerRegistration lifecycle
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    let isMounted = true;
    let attachedReg: ServiceWorkerRegistration | null = null;
    let attachedInstalling: ServiceWorker | null = null;
    let attachedWaiting: ServiceWorker | null = null;

    const handleWaitingStateChange = () => {
      if (!isMounted) return;
      const valid = syncWaitingState(attachedReg);
      if (!valid) setNeedRefresh(false);
    };

    const handleInstallingStateChange = () => {
      if (!isMounted || !attachedReg) return;
      const valid = syncWaitingState(attachedReg);
      if (valid) {
        attachedWaiting?.removeEventListener('statechange', handleWaitingStateChange);
        attachedWaiting = valid;
        attachedWaiting.addEventListener('statechange', handleWaitingStateChange);
      }
    };

    const handleUpdateFound = () => {
      if (!attachedReg) return;
      attachedInstalling?.removeEventListener('statechange', handleInstallingStateChange);
      attachedInstalling = attachedReg.installing;
      attachedInstalling?.addEventListener('statechange', handleInstallingStateChange);
    };

    const attachToRegistration = (reg: ServiceWorkerRegistration | null | undefined) => {
      if (!isMounted || !reg) return;
      if (attachedReg !== reg) {
        attachedReg?.removeEventListener('updatefound', handleUpdateFound);
        attachedReg = reg;
        registrationRef.current = reg;
        attachedReg.addEventListener('updatefound', handleUpdateFound);
      }

      const valid = syncWaitingState(reg);
      if (valid && attachedWaiting !== valid) {
        attachedWaiting?.removeEventListener('statechange', handleWaitingStateChange);
        attachedWaiting = valid;
        attachedWaiting.addEventListener('statechange', handleWaitingStateChange);
      }

      if (reg.installing && attachedInstalling !== reg.installing) {
        attachedInstalling?.removeEventListener('statechange', handleInstallingStateChange);
        attachedInstalling = reg.installing;
        attachedInstalling.addEventListener('statechange', handleInstallingStateChange);
      }
    };

    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        attachToRegistration(reg ?? registrationRef.current);
      })
      .catch(() => {});

    const handleControllerChange = () => {
      if (!isMounted) return;
      setWaitingWorker(null);
      setNeedRefresh(false);
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    const checkForUpdates = (force = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const now = Date.now();
      if (!force && now - lastUpdateCheckAtRef.current < VISIBILITY_CHECK_THROTTLE_MS) return;

      const reg = registrationRef.current ?? attachedReg;
      if (!reg) return;
      lastUpdateCheckAtRef.current = now;
      reg.update().catch(() => {});
    };

    const intervalId = window.setInterval(() => checkForUpdates(true), UPDATE_CHECK_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates(false);
      }
    };
    const handleOnline = () => checkForUpdates(false);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      attachedReg?.removeEventListener('updatefound', handleUpdateFound);
      attachedInstalling?.removeEventListener('statechange', handleInstallingStateChange);
      attachedWaiting?.removeEventListener('statechange', handleWaitingStateChange);
    };
  }, [setNeedRefresh, syncWaitingState]);

  // If VitePWA flagged needRefresh while registrationRef became available, re-verify
  useEffect(() => {
    if (!needRefresh) return;
    if (registrationRef.current) {
      syncWaitingState(registrationRef.current);
    } else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          registrationRef.current = reg ?? null;
          if (!syncWaitingState(reg)) {
            setNeedRefresh(false);
          }
        })
        .catch(() => {
          setNeedRefresh(false);
        });
    }
  }, [needRefresh, setNeedRefresh, syncWaitingState]);

  const handleRefresh = useCallback(async () => {
    if (refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    setIsRefreshing(true);

    let reloaded = false;
    let fallbackTimer: number | null = null;
    let activeWaitingRef: ServiceWorker | null = null;

    const executeReload = () => {
      if (reloaded) return;
      reloaded = true;
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', executeReload);
      }
      if (activeWaitingRef) {
        activeWaitingRef.removeEventListener('statechange', handleStateChangeReload);
      }
      window.location.reload();
    };

    function handleStateChangeReload(this: ServiceWorker) {
      if (this.state === 'activated') {
        executeReload();
      }
    }

    try {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
        executeReload();
        return;
      }

      navigator.serviceWorker.addEventListener('controllerchange', executeReload);

      const reg = registrationRef.current ?? (await navigator.serviceWorker.getRegistration()) ?? null;
      const targetWaiting = reg?.waiting ?? waitingWorker;

      if (!targetWaiting) {
        await reg?.update().catch(() => {});
        executeReload();
        return;
      }

      activeWaitingRef = targetWaiting;
      targetWaiting.addEventListener('statechange', handleStateChangeReload);

      // Guaranteed fallback: if controllerchange/activated does not complete in time, never leave Refresh dead
      fallbackTimer = window.setTimeout(async () => {
        if (reloaded) return;
        try {
          const latestReg = await navigator.serviceWorker.getRegistration();
          if (latestReg?.waiting && latestReg.waiting.state === 'installed') {
            latestReg.waiting.postMessage({ type: 'SKIP_WAITING' });
            await new Promise((resolve) => window.setTimeout(resolve, 350));
            const stillReg = await navigator.serviceWorker.getRegistration();
            if (stillReg?.waiting && stillReg.waiting.state === 'installed') {
              // Prior cached SW failed to skipWaiting — unregister so reload fetches the clean latest build
              await stillReg.unregister().catch(() => {});
            }
          }
        } catch {
          // Proceed to reload regardless
        }
        executeReload();
      }, CONTROLLER_CHANGE_TIMEOUT_MS);

      // Trigger skipWaiting both directly on the waiting ServiceWorker and via vite-plugin-pwa hook
      try {
        targetWaiting.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        // Ignore postMessage errors if worker already transitioned
      }
      try {
        await updateServiceWorker(true);
      } catch {
        // Fallback timer / direct postMessage above handles reload
      }
    } catch {
      executeReload();
    }
  }, [updateServiceWorker, waitingWorker]);

  const handleDismiss = useCallback(() => {
    if (waitingWorker) {
      setDismissedWorker(waitingWorker);
    }
    setNeedRefresh(false);
  }, [setNeedRefresh, waitingWorker]);

  // Show ONLY when a real update is genuinely waiting and not dismissed for this build
  const hasConfirmedUpdate = Boolean(waitingWorker && waitingWorker !== dismissedWorker);
  if (!hasConfirmedUpdate) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(var(--app-bottom-nav-height,4rem)+0.75rem)] md:bottom-4 right-3 left-3 sm:left-auto sm:right-4 z-[80] sm:max-w-sm rounded-2xl bg-slate-900/95 backdrop-blur-md border border-cyan-400/50 shadow-2xl p-3.5 text-slate-100 flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0">
          <Sparkles className="w-4 h-4 text-cyan-300" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold text-white leading-snug">New version available</p>
          <p className="text-[11px] text-slate-300 leading-snug">Refresh to load the latest update.</p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="min-h-[44px] px-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-75 disabled:cursor-wait text-slate-950 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow"
        >
          <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>{isRefreshing ? 'Updating...' : 'Refresh'}</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          disabled={isRefreshing}
          className="min-h-[44px] min-w-[44px] rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-50 flex items-center justify-center transition cursor-pointer"
          aria-label="Dismiss update notification"
          title="Dismiss"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
