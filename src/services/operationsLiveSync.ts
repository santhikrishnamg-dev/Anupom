/**
 * Live Firestore Sync & Paginated Query Layer (Task 2).
 *
 * - Real-time onSnapshot listeners scoped by periodKey (and clientId where safe)
 *   so approved hours appear in Payroll and Monthly Invoice immediately without refresh.
 * - Cursor-based pagination (orderBy(documentId()) + startAfter(lastDoc) + limit(pageSize))
 *   to avoid fixed 500/1000 record caps that silently drop records.
 * - Never writes inside onSnapshot callbacks.
 * - Strict sync status tracking: browser-only unsynced records MUST be filtered out
 *   before feeding Payroll or Monthly Invoice.
 */
import {
  collection,
  documentId,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  where,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import { auth, db, isFirestoreQuotaExhausted } from '../firebase';
import type {
  ClientRecord,
  ClientSiteRecord,
  DesignationRateRecord,
  EmployeeAssignmentRecord,
  EmployeeRateHistoryRecord,
  MonthlyInvoiceRecord,
  OtherChargeRateRecord,
  ShiftTemplateRecord,
  TimesheetRecord,
} from '../types/operationsTypes';

export class OpsCloudSyncError extends Error {
  readonly code = 'NOT_SYNCED';
  readonly reason: 'offline' | 'unauthenticated' | 'quota' | 'write_failed';

  constructor(message: string, reason: 'offline' | 'unauthenticated' | 'quota' | 'write_failed' = 'write_failed') {
    super(message);
    this.name = 'OpsCloudSyncError';
    this.reason = reason;
  }
}

export interface OpsSyncState {
  status: 'synced' | 'unsynced' | 'syncing';
  lastSyncedAt?: string;
  lastError?: string;
}

let currentSyncState: OpsSyncState = {
  status: typeof navigator !== 'undefined' && !navigator.onLine ? 'unsynced' : 'synced',
  lastError: typeof navigator !== 'undefined' && !navigator.onLine ? 'Offline — changes are Not synced.' : undefined,
};

const syncListeners = new Set<(state: OpsSyncState) => void>();

function notifySyncListeners(): void {
  for (const listener of syncListeners) {
    try {
      listener(currentSyncState);
    } catch {
      // ignore subscriber errors
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => {
    setOpsSyncError('Offline — changes are Not synced.');
  });
  window.addEventListener('online', () => {
    if (currentSyncState.lastError?.startsWith('Offline')) {
      markOpsSynced();
    }
  });
}

export function getOpsSyncState(): OpsSyncState {
  return currentSyncState;
}

export function subscribeOpsSyncState(cb: (state: OpsSyncState) => void): () => void {
  syncListeners.add(cb);
  cb(currentSyncState);
  return () => {
    syncListeners.delete(cb);
  };
}

export function markOpsSynced(): void {
  currentSyncState = {
    status: 'synced',
    lastSyncedAt: new Date().toISOString(),
    lastError: undefined,
  };
  notifySyncListeners();
}

export function setOpsSyncError(message: string): void {
  currentSyncState = {
    status: 'unsynced',
    lastSyncedAt: currentSyncState.lastSyncedAt,
    lastError: message,
  };
  notifySyncListeners();
}

/**
 * Excludes browser-only unsynced records so Payroll and Monthly Invoice NEVER
 * consume data that failed to save to Firestore.
 */
export function filterSyncedRecords<T extends { syncStatus?: 'synced' | 'unsynced' }>(records: T[]): T[] {
  return (records || []).filter(r => r && r.syncStatus !== 'unsynced');
}

export interface PaginatedSubscriptionHandle {
  unsubscribe: () => void;
  loadMore: () => void;
}

/**
 * Fetches ALL matching documents across pages using startAfter(lastDoc) cursor pagination.
 * Never truncates silently at 500 or 1000 documents.
 */
export async function fetchAllPages<T>(
  colName: string,
  extraConstraints: QueryConstraint[] = [],
  pageSize: number = 200
): Promise<T[]> {
  if (!auth.currentUser) {
    throw new OpsCloudSyncError('Not synced — sign in required to read cloud records.', 'unauthenticated');
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new OpsCloudSyncError('Not synced — you are offline.', 'offline');
  }
  if (isFirestoreQuotaExhausted()) {
    throw new OpsCloudSyncError('Not synced — Firestore quota temporarily paused.', 'quota');
  }

  const results: T[] = [];
  let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
  const safeSize = Math.max(10, Math.min(500, Math.floor(pageSize)));

  while (true) {
    const constraints: QueryConstraint[] = [
      ...extraConstraints,
      orderBy(documentId()),
      ...(lastDoc ? [startAfter(lastDoc)] : []),
      limit(safeSize),
    ];
    const snap = await getDocs(query(collection(db, colName), ...constraints));
    for (const d of snap.docs) {
      results.push(d.data() as T);
    }
    if (snap.docs.length < safeSize) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }

  markOpsSynced();
  return results;
}

/**
 * Checks whether a timesheet involves a given clientId on ANY line (including secondary
 * clients on multi-client sheets) or as its primary client.
 */
export function timesheetMatchesClient(ts: TimesheetRecord, clientId?: string): boolean {
  if (!clientId) return true;
  if (ts.primaryClientId === clientId) return true;
  if (ts.clientApprovals && Object.prototype.hasOwnProperty.call(ts.clientApprovals, clientId)) return true;
  return (ts.lines || []).some(l => l.clientId === clientId);
}

/**
 * Live Firestore onSnapshot subscription for Timesheets filtered by periodKey (and optionally
 * clientId client-side so multi-client sheets where clientId is a secondary line are NEVER dropped).
 * Uses cursor-based pagination (pageSize increments via loadMore()) instead of fixed 500/1000 caps.
 */
export function subscribeTimesheetsByPeriod(params: {
  periodKey: string;
  clientId?: string;
  pageSize?: number;
  onData: (rows: TimesheetRecord[], meta: { hasMore: boolean; loadedCount: number; fromCache: boolean }) => void;
  onError?: (err: Error) => void;
}): PaginatedSubscriptionHandle {
  const { periodKey, clientId, onData, onError } = params;
  const basePageSize = Math.max(25, Math.min(500, params.pageSize || 100));

  let active = true;
  let currentLimit = basePageSize;
  let unsubInner: (() => void) | null = null;

  const startListener = () => {
    if (unsubInner) {
      unsubInner();
      unsubInner = null;
    }
    if (!active) return;

    if (!auth.currentUser) {
      const err = new OpsCloudSyncError('Not synced — sign in required for live timesheets.', 'unauthenticated');
      setOpsSyncError(err.message);
      onError?.(err);
      onData([], { hasMore: false, loadedCount: 0, fromCache: true });
      return;
    }
    if (isFirestoreQuotaExhausted()) {
      const err = new OpsCloudSyncError('Not synced — Firestore quota temporarily paused.', 'quota');
      setOpsSyncError(err.message);
      onError?.(err);
      return;
    }

    const constraints: QueryConstraint[] = [];
    if (periodKey) {
      constraints.push(where('periodKey', '==', periodKey));
    }
    constraints.push(orderBy(documentId()));
    constraints.push(limit(currentLimit + 1));

    const q = query(collection(db, 'timesheets'), ...constraints);
    unsubInner = onSnapshot(
      q,
      { includeMetadataChanges: true },
      snap => {
        if (!active) return;
        const hasMore = snap.docs.length > currentLimit;
        const pageDocs = hasMore ? snap.docs.slice(0, currentLimit) : snap.docs;
        const fromCache = snap.metadata.fromCache && snap.metadata.hasPendingWrites;

        const rawRows: TimesheetRecord[] = pageDocs.map(d => {
          const data = d.data() as TimesheetRecord;
          const isLocalPending = d.metadata.hasPendingWrites;
          return {
            ...data,
            id: data.id || d.id,
            syncStatus: isLocalPending ? 'unsynced' : 'synced',
          };
        });

        const filtered = clientId ? rawRows.filter(ts => timesheetMatchesClient(ts, clientId)) : rawRows;
        filtered.sort((a, b) =>
          String(a.empNo || a.employeeId || '').localeCompare(String(b.empNo || b.employeeId || ''))
        );

        if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) {
          markOpsSynced();
        }
        onData(filtered, { hasMore, loadedCount: pageDocs.length, fromCache });
      },
      err => {
        if (!active) return;
        const syncErr = new OpsCloudSyncError(
          `Not synced — live timesheets error: ${err?.message || 'connection failed'}`,
          'write_failed'
        );
        setOpsSyncError(syncErr.message);
        onError?.(syncErr);
      }
    );
  };

  startListener();

  return {
    unsubscribe: () => {
      active = false;
      if (unsubInner) {
        unsubInner();
        unsubInner = null;
      }
    },
    loadMore: () => {
      currentLimit += basePageSize;
      startListener();
    },
  };
}

/**
 * Live Firestore onSnapshot subscription for Monthly Invoices filtered by periodKey and optional clientId.
 * Uses cursor-based pagination (loadMore()) without a silent hard cap.
 */
export function subscribeMonthlyInvoicesByPeriod(params: {
  periodKey?: string;
  clientId?: string;
  pageSize?: number;
  onData: (rows: MonthlyInvoiceRecord[], meta: { hasMore: boolean; loadedCount: number; fromCache: boolean }) => void;
  onError?: (err: Error) => void;
}): PaginatedSubscriptionHandle {
  const { periodKey, clientId, onData, onError } = params;
  const basePageSize = Math.max(25, Math.min(500, params.pageSize || 100));

  let active = true;
  let currentLimit = basePageSize;
  let unsubInner: (() => void) | null = null;

  const startListener = () => {
    if (unsubInner) {
      unsubInner();
      unsubInner = null;
    }
    if (!active) return;

    if (!auth.currentUser) {
      const err = new OpsCloudSyncError('Not synced — sign in required for live invoices.', 'unauthenticated');
      setOpsSyncError(err.message);
      onError?.(err);
      onData([], { hasMore: false, loadedCount: 0, fromCache: true });
      return;
    }
    if (isFirestoreQuotaExhausted()) {
      const err = new OpsCloudSyncError('Not synced — Firestore quota temporarily paused.', 'quota');
      setOpsSyncError(err.message);
      onError?.(err);
      return;
    }

    const constraints: QueryConstraint[] = [];
    if (periodKey) constraints.push(where('periodKey', '==', periodKey));
    if (clientId) constraints.push(where('clientId', '==', clientId));
    constraints.push(orderBy(documentId()));
    constraints.push(limit(currentLimit + 1));

    const q = query(collection(db, 'monthly_invoices'), ...constraints);
    unsubInner = onSnapshot(
      q,
      { includeMetadataChanges: true },
      snap => {
        if (!active) return;
        const hasMore = snap.docs.length > currentLimit;
        const pageDocs = hasMore ? snap.docs.slice(0, currentLimit) : snap.docs;
        const fromCache = snap.metadata.fromCache && snap.metadata.hasPendingWrites;

        const rows = pageDocs
          .map(d => {
            const data = d.data() as MonthlyInvoiceRecord;
            return { ...data, id: data.id || d.id };
          })
          .sort((a, b) => String(b.invoiceNo || '').localeCompare(String(a.invoiceNo || '')));

        if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) {
          markOpsSynced();
        }
        onData(rows, { hasMore, loadedCount: pageDocs.length, fromCache });
      },
      err => {
        if (!active) return;
        const syncErr = new OpsCloudSyncError(
          `Not synced — live invoices error: ${err?.message || 'connection failed'}`,
          'write_failed'
        );
        setOpsSyncError(syncErr.message);
        onError?.(syncErr);
      }
    );
  };

  startListener();

  return {
    unsubscribe: () => {
      active = false;
      if (unsubInner) {
        unsubInner();
        unsubInner = null;
      }
    },
    loadMore: () => {
      currentLimit += basePageSize;
      startListener();
    },
  };
}

/**
 * Live Firestore onSnapshot subscriptions for client register catalogs (clients, sites,
 * designation rates, assignments, and employee rate history).
 */
export function subscribeClientCatalog(callbacks: {
  onClients?: (rows: ClientRecord[]) => void;
  onSites?: (rows: ClientSiteRecord[]) => void;
  onRates?: (rows: DesignationRateRecord[]) => void;
  onAssignments?: (rows: EmployeeAssignmentRecord[]) => void;
  onRateHistory?: (rows: EmployeeRateHistoryRecord[]) => void;
  onError?: (err: Error) => void;
}): () => void {
  if (!auth.currentUser || isFirestoreQuotaExhausted()) {
    return () => {};
  }

  const unsubs: Array<() => void> = [];
  const handleErr = (label: string) => (err: Error) => {
    setOpsSyncError(`Not synced — ${label}: ${err?.message || 'listener failed'}`);
    callbacks.onError?.(err);
  };

  if (callbacks.onClients) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'clients'), orderBy(documentId())),
        snap => callbacks.onClients!(snap.docs.map(d => d.data() as ClientRecord)),
        handleErr('clients')
      )
    );
  }
  if (callbacks.onSites) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'client_sites'), orderBy(documentId())),
        snap => callbacks.onSites!(snap.docs.map(d => d.data() as ClientSiteRecord)),
        handleErr('client_sites')
      )
    );
  }
  if (callbacks.onRates) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'client_designation_rates'), orderBy(documentId())),
        snap => callbacks.onRates!(snap.docs.map(d => d.data() as DesignationRateRecord)),
        handleErr('client_designation_rates')
      )
    );
  }
  if (callbacks.onAssignments) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'employee_assignments'), orderBy(documentId())),
        snap => callbacks.onAssignments!(snap.docs.map(d => d.data() as EmployeeAssignmentRecord)),
        handleErr('employee_assignments')
      )
    );
  }
  if (callbacks.onRateHistory) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'employee_rate_history'), orderBy(documentId())),
        snap => callbacks.onRateHistory!(snap.docs.map(d => d.data() as EmployeeRateHistoryRecord)),
        handleErr('employee_rate_history')
      )
    );
  }

  return () => {
    for (const u of unsubs) {
      try {
        u();
      } catch {
        // ignore unsubscribe errors
      }
    }
  };
}

/**
 * Live Firestore onSnapshot subscription for Shift Templates.
 */
export function subscribeShiftTemplates(params: {
  onData: (rows: ShiftTemplateRecord[]) => void;
  onError?: (err: Error) => void;
}): () => void {
  if (!auth.currentUser || isFirestoreQuotaExhausted()) {
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'shift_templates'), orderBy(documentId())),
    snap => {
      const rows = snap.docs
        .map(d => d.data() as ShiftTemplateRecord)
        .sort((a, b) => String(b.effectiveFrom || '').localeCompare(String(a.effectiveFrom || '')));
      params.onData(rows);
    },
    err => {
      const syncErr = new OpsCloudSyncError(
        `Not synced — shift_templates: ${err?.message || 'listener failed'}`,
        'write_failed'
      );
      setOpsSyncError(syncErr.message);
      params.onError?.(syncErr);
    }
  );
}

/**
 * Live Firestore onSnapshot subscription for Other Charges (rentals & recharges).
 */
export function subscribeOtherCharges(params: {
  clientId?: string;
  onData: (rows: OtherChargeRateRecord[]) => void;
  onError?: (err: Error) => void;
}): () => void {
  if (!auth.currentUser || isFirestoreQuotaExhausted()) {
    return () => {};
  }
  const constraints: QueryConstraint[] = [];
  if (params.clientId) {
    constraints.push(where('clientId', '==', params.clientId));
  }
  constraints.push(orderBy(documentId()));

  return onSnapshot(
    query(collection(db, 'other_charges'), ...constraints),
    snap => {
      const rows = snap.docs
        .map(d => d.data() as OtherChargeRateRecord)
        .sort(
          (a, b) =>
            String(b.billingPeriodKey || '').localeCompare(String(a.billingPeriodKey || '')) ||
            String(a.description || '').localeCompare(String(b.description || ''))
        );
      params.onData(rows);
    },
    err => {
      const syncErr = new OpsCloudSyncError(
        `Not synced — other_charges: ${err?.message || 'listener failed'}`,
        'write_failed'
      );
      setOpsSyncError(syncErr.message);
      params.onError?.(syncErr);
    }
  );
}
