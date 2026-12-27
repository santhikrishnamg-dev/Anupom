import React, { useEffect, useState } from 'react';
import { WifiOff, RefreshCw, CheckCircle2 } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { flushOfflineActionQueue, subscribeOfflineQueue } from '../utils/offlineActionQueue';

export const OfflineStatusIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [queuedCount, setQueuedCount] = useState(0);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeOfflineQueue((count) => {
      setQueuedCount(count);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!isOnline) {
      setSyncMessage(null);
      return;
    }
    if (queuedCount > 0) {
      setSyncMessage(`Back online — Syncing ${queuedCount} queued action${queuedCount > 1 ? 's' : ''}...`);
      flushOfflineActionQueue().then(({ processed }) => {
        if (processed > 0) {
          setSyncMessage(`Synced ${processed} offline action${processed > 1 ? 's' : ''}`);
          setTimeout(() => setSyncMessage(null), 3500);
        } else {
          setSyncMessage(null);
        }
      });
    }
  }, [isOnline, queuedCount]);

  if (isOnline && !syncMessage && queuedCount === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-[calc(var(--app-bottom-nav-height,4rem)+0.75rem)] md:bottom-4 left-3 right-3 sm:right-auto sm:left-4 z-[75] sm:max-w-sm rounded-xl px-3.5 py-2.5 text-xs font-semibold shadow-xl border backdrop-blur-md flex items-center gap-2.5 ${
        !isOnline
          ? 'bg-amber-950/95 border-amber-400/50 text-amber-200'
          : 'bg-emerald-950/95 border-emerald-400/50 text-emerald-200'
      }`}
    >
      {!isOnline ? (
        <>
          <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="leading-snug">
            Offline Mode — Cached data active
            {queuedCount > 0 ? ` (${queuedCount} queued)` : ''}
          </span>
        </>
      ) : syncMessage ? (
        <>
          {queuedCount > 0 ? (
            <RefreshCw className="w-4 h-4 text-emerald-300 animate-spin shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          )}
          <span className="leading-snug">{syncMessage}</span>
        </>
      ) : null}
    </div>
  );
};
