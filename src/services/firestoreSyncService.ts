import { useEffect, useRef, useMemo, useCallback } from 'react';
import { 
  collection, 
  doc, 
  setDoc, 
  deleteDoc, 
  onSnapshot, 
  getDocs,
  query,
  where,
  writeBatch, 
  serverTimestamp,
  Query,
  QuerySnapshot,
  DocumentData
} from 'firebase/firestore';
import {
  db,
  auth,
  cleanForFirestore,
  handleFirestoreError,
  OperationType,
  isFirestoreQuotaExhausted,
  isFirestoreFatalFailure,
  isFirestoreInternalAssertionError,
  getFirestoreQuotaRemainingMs,
  ensureFirestoreOnline
} from '../firebase';
import { onSnapshot as resilientOnSnapshot } from '../utils/resilientSnapshot';
import { reportPersistenceIssue, clearPersistenceIssue, describeError } from '../utils/persistenceGuard';

export type SyncStatus = 'synced' | 'syncing' | 'offline';

export interface SyncStatusInfo {
  status: SyncStatus;
  message: string;
  lastSyncedAt: Date | null;
}

/**
 * Saves a single document to its entity collection with serverTimestamp()
 */
export async function saveEntityRecord<T extends { id: string }>(
  collectionName: string, 
  record: T
): Promise<void> {
  if (isFirestoreQuotaExhausted()) return;
  if (!record || !record.id) return;
  const docRef = doc(db, collectionName, String(record.id));
  try {
    const sanitized = cleanForFirestore({
      ...record,
      _updatedAt: Date.now(),
      _deleted: false,
      updatedAt: serverTimestamp()
    });
    await setDoc(docRef, sanitized, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${collectionName}/${record.id}`);
    if (isFirestoreQuotaExhausted()) return;
    throw error;
  }
}

/**
 * Deletes a single document from its entity collection
 */
export async function deleteEntityRecord(
  collectionName: string, 
  id: string
): Promise<void> {
  if (isFirestoreQuotaExhausted()) return;
  if (!id) return;
  const docRef = doc(db, collectionName, String(id));
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${collectionName}/${id}`);
    if (isFirestoreQuotaExhausted()) return;
    throw error;
  }
}

/**
 * Subscribes to an entire collection in real time
 */
export function subscribeToCollection<T extends { id: string }>(
  collectionName: string,
  onUpdate: (items: T[]) => void,
  onError?: (error: Error) => void
): () => void {
  const colRef = collection(db, collectionName);
  try {
    return resilientOnSnapshot(
      colRef,
      (snapshot: QuerySnapshot<DocumentData>) => {
        const items: T[] = [];
        snapshot.forEach((docSnap) => {
          const data: any = docSnap.data();
          if (data?._deleted === true || data?.probe === true || docSnap.id.startsWith('_health_probe_')) return;
          items.push({ id: docSnap.id, ...data } as T);
        });
        onUpdate(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, collectionName);
        console.warn(`[Firestore] Snapshot note for collection "${collectionName}":`, error.message);
        if (onError) onError(error);
      }
    );
  } catch (err: any) {
    handleFirestoreError(err, OperationType.LIST, collectionName);
    console.warn(`[Firestore] Subscribe error for collection "${collectionName}":`, err.message);
    return () => {};
  }
}

/**
 * Batch write records in chunks of 400 (well within Firestore 500 operation limit)
 */
export async function batchSaveCollection<T extends { id: string }>(
  collectionName: string,
  items: T[],
  onProgress?: (processed: number, total: number) => void
): Promise<number> {
  if (isFirestoreQuotaExhausted()) return 0;
  if (!items || items.length === 0) return 0;
  const CHUNK_SIZE = 400;
  let totalSaved = 0;

  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    if (isFirestoreQuotaExhausted()) break;
    const chunk = items.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);

    chunk.forEach((item) => {
      if (item && item.id) {
        const docRef = doc(db, collectionName, String(item.id));
        const sanitized = cleanForFirestore({
          ...item,
          _updatedAt: Date.now(),
          _deleted: false,
          updatedAt: serverTimestamp()
        });
        batch.set(docRef, sanitized, { merge: true });
      }
    });

    try {
      await batch.commit();
      totalSaved += chunk.length;
      if (onProgress) {
        onProgress(totalSaved, items.length);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, collectionName);
      break;
    }
  }

  return totalSaved;
}

/**
 * Loads all records from a Firestore collection as an array of typed objects
 */
export async function loadCollectionRecords<T extends { id: string }>(
  collectionName: string
): Promise<T[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const colRef = collection(db, collectionName);
    const snap = await getDocs(colRef);
    const items: T[] = [];
    snap.forEach((docSnap) => {
      const data: any = docSnap.data();
      if (data?._deleted === true || data?.probe === true || docSnap.id.startsWith('_health_probe_')) return;
      items.push({ id: docSnap.id, ...data } as T);
    });
    return items;
  } catch (err: any) {
    handleFirestoreError(err, OperationType.LIST, collectionName);
    console.warn(`[Firestore] loadCollectionRecords error for "${collectionName}":`, err.message);
    return [];
  }
}

/**
 * Dedicated Petty Cash Statement sync to Firestore
 */
export async function savePettyCashStatementToCloud(statement: any): Promise<void> {
  if (!statement || !statement.id) return;
  await saveEntityRecord('petty_cash_statements', statement);
}

export async function deletePettyCashStatementFromCloud(statementId: string): Promise<void> {
  if (!statementId) return;
  await deleteEntityRecord('petty_cash_statements', statementId);
}

export async function batchSavePettyCashStatementsToCloud(statements: any[]): Promise<number> {
  if (!Array.isArray(statements) || statements.length === 0) return 0;
  return await batchSaveCollection('petty_cash_statements', statements);
}

export async function loadPettyCashStatementsFromCloud(): Promise<any[]> {
  return await loadCollectionRecords('petty_cash_statements');
}

export function subscribeToPettyCashStatements(
  onUpdate: (statements: any[]) => void,
  onError?: (err: Error) => void
): () => void {
  return subscribeToCollection('petty_cash_statements', onUpdate, onError);
}

/**
 * Persists all system modules to dedicated Firestore collections
 */
export async function syncAllModulesToFirestore(ledger: any): Promise<Record<string, number>> {
  if (isFirestoreQuotaExhausted()) return {};
  if (!ledger || typeof ledger !== 'object') return {};
  const report: Record<string, number> = {};

  const collectionMap: Array<{ key: string; col: string }> = [
    { key: 'pettyCashStatements', col: 'petty_cash_statements' },
    { key: 'employees', col: 'employees' },
    { key: 'projects', col: 'projects' },
    { key: 'projectRevenues', col: 'project_revenues' },
    { key: 'dailyProgressReports', col: 'daily_progress_reports' },
    { key: 'workLocations', col: 'work_locations' },
    { key: 'departments', col: 'departments' },
    { key: 'designations', col: 'designations' },
    { key: 'branches', col: 'branches' },
    { key: 'holidays', col: 'holidays' },
    { key: 'leaveRequests', col: 'leave_requests' },
    { key: 'leaveSalarySettlements', col: 'leave_salary_settlements' },
    { key: 'visaRequisitions', col: 'visa_requisitions' },
    { key: 'loans', col: 'loans' },
    { key: 'purchaseRequests', col: 'purchase_requests' },
    { key: 'purchaseOrders', col: 'purchase_orders' },
    { key: 'vendors', col: 'vendors' },
    { key: 'assets', col: 'assets' },
    { key: 'inventoryItems', col: 'inventory_items' },
    { key: 'attendanceRecords', col: 'attendance_records' },
    { key: 'onboardingCandidates', col: 'onboarding_candidates' },
    { key: 'kpiTemplates', col: 'kpi_templates' },
    { key: 'fleetServiceRules', col: 'fleet_service_rules' },
    { key: 'fleetServiceRecords', col: 'fleet_service_records' },
    { key: 'fleetMaintenanceRecords', col: 'fleet_maintenance_records' },
    { key: 'fleetPartReplacements', col: 'fleet_part_replacements' },
    { key: 'fleetAccidentCases', col: 'fleet_accident_cases' },
    { key: 'fleetFines', col: 'fleet_fines' },
    { key: 'fleetFuelEntries', col: 'fleet_fuel_entries' }
  ];

  for (const item of collectionMap) {
    if (isFirestoreQuotaExhausted()) break;
    const list = ledger[item.key];
    if (Array.isArray(list) && list.length > 0) {
      try {
        const saved = await batchSaveCollection(item.col, list);
        report[item.col] = saved;
      } catch (err: any) {
        console.warn(`[Firestore] Sync error for ${item.col}:`, err?.message || err);
      }
    }
  }

  return report;
}

// ===========================================================================
// LIVE PER-RECORD SYNC HOOK (merged here so no new file is needed)
// ===========================================================================

/**
 * Real-time, one-document-per-record sync for an array-based module (leave, attendance,
 * projects, vendors ...). This is the same model the Procurement app uses and replaces
 * the "one giant ledger document" path that was silently failing / being ignored.
 *
 *  - Every record lives in its own Firestore doc: <collection>/<record.id>
 *  - Local edits are diffed (by content signature) and pushed in batches (debounced)
 *  - Deletes are written as tombstones ({_deleted:true}) so no browser can resurrect them
 *  - Remote changes arrive through onSnapshot and are merged into React state live
 *  - First connection: cloud wins on conflicts; local-only records are uploaded (migration)
 */

const TOMB = '__deleted__';
const PUSH_DEBOUNCE_MS = 400;
const RETRY_MS = 25_000;
const REATTACH_BASE_MS = 15_000;
const REATTACH_MAX_MS = 10 * 60_000;

// ---------------------------------------------------------------------------------------------
// Live-sync statistics – run  anupomSyncStats()  in the browser console to see, per collection,
// whether the live listener is connected and how many documents were read / written since the page
// was opened. A collection with thousands of reads or writes in minutes is what exhausts the free
// Firestore quota (50,000 reads / 20,000 writes per day) and then stops live updates for everyone.
// ---------------------------------------------------------------------------------------------
interface SyncStat { state: 'connecting' | 'live' | 'error' | 'idle'; reads: number; writes: number; reconnects: number; lastError: string; lastEventAt: number; }
const syncStats: Record<string, SyncStat> = {};
const statOf = (col: string): SyncStat =>
  (syncStats[col] ||= { state: 'idle', reads: 0, writes: 0, reconnects: 0, lastError: '', lastEventAt: 0 });

if (typeof window !== 'undefined') {
  (window as any).anupomSyncStats = () => {
    const rows = Object.entries(syncStats).map(([collection, v]) => ({
      collection, state: v.state, docsRead: v.reads, docsWritten: v.writes, reconnects: v.reconnects,
      lastError: v.lastError, lastEvent: v.lastEventAt ? new Date(v.lastEventAt).toLocaleTimeString() : ''
    }));
    // eslint-disable-next-line no-console
    console.table(rows);
    return rows;
  };
}
const READY_WATCHDOG_MS = 45_000;
const QUIET_RETRY_MS = 12_000;
const SERVER_FALLBACK_TIMEOUT_MS = 20_000;
const BATCH_SIZE = 400;

// Stagger initial Firestore collection listener attachments asynchronously so StrictMode
// immediate unmounts cancel cleanly before Watch targets are opened, and 30+ modules
// subscribing on sign-in never saturate long-polling/WebChannel Watch handshakes.
const STARTUP_WAVE_SIZE = 3;
const STARTUP_WAVE_DELAY_MS = 280;
const listenerStartQueue: Array<() => void> = [];
let listenerQueueTimer: ReturnType<typeof setTimeout> | null = null;

// Limit concurrent getDocsFromServer fallback calls so tail collections never starve each other.
const MAX_CONCURRENT_SERVER_GETS = 2;
let activeServerGets = 0;
const serverGetWaiters: Array<() => void> = [];

async function withServerGetSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeServerGets >= MAX_CONCURRENT_SERVER_GETS) {
    await new Promise<void>((resolve) => {
      serverGetWaiters.push(resolve);
    });
  }
  activeServerGets++;
  try {
    return await task();
  } finally {
    activeServerGets = Math.max(0, activeServerGets - 1);
    const next = serverGetWaiters.shift();
    if (next) next();
  }
}

function drainListenerStartQueue(): void {
  listenerQueueTimer = null;
  if (listenerStartQueue.length === 0) return;
  const batch = listenerStartQueue.splice(0, STARTUP_WAVE_SIZE);
  batch.forEach((fn) => {
    try { fn(); } catch (_) {}
  });
  if (listenerStartQueue.length > 0) {
    listenerQueueTimer = setTimeout(drainListenerStartQueue, STARTUP_WAVE_DELAY_MS);
  }
}

function enqueueListenerStart(task: () => void): () => void {
  listenerStartQueue.push(task);
  if (!listenerQueueTimer) {
    listenerQueueTimer = setTimeout(drainListenerStartQueue, 60);
  }
  return () => {
    const idx = listenerStartQueue.indexOf(task);
    if (idx >= 0) listenerStartQueue.splice(idx, 1);
  };
}

const SYNC_META_PREFIX = '__fs_sync_meta:';
const DELTA_SAFETY_OVERLAP_MS = 120_000;
const FULL_RESYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;

interface SyncCacheMeta {
  uid: string;
  syncedAt: number;
  count: number;
}

function readSyncCacheMeta(col: string): SyncCacheMeta | null {
  try {
    const raw = localStorage.getItem(`${SYNC_META_PREFIX}${col}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.uid === 'string' &&
      typeof parsed.syncedAt === 'number' &&
      typeof parsed.count === 'number'
    ) {
      return parsed as SyncCacheMeta;
    }
  } catch (_) {}
  return null;
}

function writeSyncCacheMeta(col: string, count: number): void {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    localStorage.setItem(
      `${SYNC_META_PREFIX}${col}`,
      JSON.stringify({ uid, syncedAt: Date.now(), count })
    );
  } catch (_) {}
}

function clearSyncCacheMeta(col: string): void {
  try {
    localStorage.removeItem(`${SYNC_META_PREFIX}${col}`);
  } catch (_) {}
}

export interface CollectionSyncOptions<T> {
  /** Firestore collection name (must be allowed in firestore.rules) */
  col: string;
  items: T[];
  setItems: (next: T[]) => void;
  /** localStorage key to mirror remote changes into (keeps offline cache fresh) */
  storageKey?: string;
  /** Called once the first server snapshot has been reconciled */
  onReady?: (col: string) => void;
  /** When false the hook stays idle (e.g. before login) */
  enabled?: boolean;
  /** When true the hook syncs reads from cloud into state/local cache without pushing writes back to Firestore */
  readOnly?: boolean;
  /** When true, cloud state replaces local state on initial load without uploading local-only records */
  cloudWinsOnFirstLoad?: boolean;
  /** When true and cloud collection is completely empty (0 docs, 0 tombstones), keep initial/default local items without uploading them */
  keepLocalWhenCloudEmpty?: boolean;
  /** 'live' opens a real-time listener; 'fetch' pulls once on mount (push-only afterwards) to save idle Watch overhead */
  listenMode?: 'live' | 'fetch';
  /** Format used when reading/writing storageKey: 'array' (default) or 'map' (for useRecordMapSync) */
  localStorageFormat?: 'array' | 'map';
  /** Enable incremental _updatedAt > sinceMs delta queries when localStorage cache is valid (default: true when storageKey is provided) */
  deltaSync?: boolean;
  /** Optional fallback hook invoked on permission-denied instead of surfacing a persistence error banner */
  onPermissionDenied?: (col: string, op: 'read' | 'write') => void;
  /** Document IDs managed elsewhere in this collection that must neither be loaded nor tombstoned */
  ignoreDocIds?: string[];
  /** Predicate to ignore non-managed documents in this collection without tombstoning them */
  ignoreDoc?: (id: string, data: any) => boolean;
}

const DEFAULT_META_STRIP_KEYS = new Set(['_updatedAt', '_deleted', 'updatedAt', '_syncedAt', 'syncedAt', 'syncedBy']);

function canonicalizeForSig(value: unknown, stripKeys: Set<string>, isRoot = false): unknown {
  if (value === null || value === undefined) return value;
  const t = typeof value;
  if (t === 'number') return Number.isFinite(value as number) ? value : null;
  if (t === 'string' || t === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeForSig(item, stripKeys, false));
  }
  if (t === 'object') {
    const anyVal = value as any;
    if (typeof anyVal.toMillis === 'function') {
      return anyVal.toMillis();
    }
    if (typeof anyVal.seconds === 'number' && typeof anyVal.nanoseconds === 'number' && Object.keys(anyVal).length <= 2) {
      return anyVal.seconds * 1000 + Math.round(anyVal.nanoseconds / 1e6);
    }
    const keys = Object.keys(anyVal)
      .filter((k) => !(isRoot && stripKeys.has(k)) && k !== '_updatedAt' && k !== '_deleted' && k !== 'updatedAt')
      .sort();
    const out: Record<string, unknown> = {};
    for (const k of keys) {
      const v = anyVal[k];
      if (v === undefined) continue;
      out[k] = canonicalizeForSig(v, stripKeys, false);
    }
    return out;
  }
  return String(value);
}

export function canonicalStableStringify(item: unknown, stripKeys: Set<string> = DEFAULT_META_STRIP_KEYS): string {
  try {
    return JSON.stringify(canonicalizeForSig(item, stripKeys, true));
  } catch (_) {
    return String(Math.random());
  }
}

function sigOf(item: any): string {
  return canonicalStableStringify(item, DEFAULT_META_STRIP_KEYS);
}

function docIdOf(id: any): string {
  const clean = String(id).replace(/\//g, '_').trim();
  if (!clean || clean === '.' || clean === '..') return 'doc_root';
  if (/^__.*__$/.test(clean)) return `sys_${clean.replace(/^__+|__+$/g, '') || 'reserved'}`;
  return clean;
}

function stripMeta<T>(data: any, fallbackId: string): T {
  const { _updatedAt, _deleted, updatedAt, ...rest } = data || {};
  if (rest.id === undefined || rest.id === null) rest.id = fallbackId;
  return rest as T;
}

const quotaDelayMs = () => Math.max(REATTACH_BASE_MS, getFirestoreQuotaRemainingMs() + 500 + Math.floor(Math.random() * 4000));

export function useCollectionSync<T extends { id?: any }>(opts: CollectionSyncOptions<T>): void {
  const {
    col,
    items,
    setItems,
    storageKey,
    onReady,
    enabled = true,
    readOnly = false,
    cloudWinsOnFirstLoad = false,
    keepLocalWhenCloudEmpty = false,
    listenMode = 'live',
    localStorageFormat = 'array',
    deltaSync = true,
    onPermissionDenied,
    ignoreDocIds,
    ignoreDoc
  } = opts;

  const itemsRef = useRef<T[]>(items);
  itemsRef.current = items;
  const setItemsRef = useRef(setItems);
  setItemsRef.current = setItems;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const onPermissionDeniedRef = useRef(onPermissionDenied);
  onPermissionDeniedRef.current = onPermissionDenied;
  const ignoreDocRef = useRef(ignoreDoc);
  ignoreDocRef.current = ignoreDoc;
  const ignoreDocIdsKey = (ignoreDocIds || []).join('\u0000');
  const ignoreDocIdsSet = useMemo(() => new Set(ignoreDocIds || []), [ignoreDocIdsKey]);

  // Captured synchronously during initial render BEFORE effects persist seed defaults to localStorage.
  const hadSavedLocalAtMountRef = useRef<boolean | null>(null);
  if (hadSavedLocalAtMountRef.current === null) {
    try {
      hadSavedLocalAtMountRef.current = Boolean(storageKey && typeof window !== 'undefined' && localStorage.getItem(storageKey) !== null);
    } catch (_) {
      hadSavedLocalAtMountRef.current = false;
    }
  }

  const sigs = useRef<Map<string, string>>(new Map());
  const ready = useRef(false);
  const lastHydratedUidRef = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushRef = useRef<() => void>(() => {});

  const persistLocal = (list: T[]): boolean => {
    if (!storageKey) return false;
    try {
      if (localStorageFormat === 'map') {
        const out: Record<string, any> = {};
        for (const entry of list as any[]) {
          if (entry && entry.id !== undefined && entry.record !== undefined) {
            out[String(entry.id)] = entry.record;
          }
        }
        localStorage.setItem(storageKey, JSON.stringify(out));
      } else {
        localStorage.setItem(storageKey, JSON.stringify(list));
      }
      clearPersistenceIssue(`browser:${storageKey}`);
      return true;
    } catch (e) {
      clearSyncCacheMeta(col);
      reportPersistenceIssue(`browser:${storageKey}`, 'browser', `Could not store "${storageKey}" in this browser (storage full?). ${describeError(e)}`);
      return false;
    }
  };

  // ---------------------------------------------------------------- push local diffs
  flushRef.current = () => {
    if (!ready.current || readOnly || !auth.currentUser) return;
    if (isFirestoreQuotaExhausted()) {
      scheduleRetry(quotaDelayMs());
      return;
    }
    const current = itemsRef.current || [];
    const curIds = new Set<string>();
    const writes: Array<{ id: string; sig: string; payload: any }> = [];
    const now = Date.now();

    for (const it of current) {
      if (!it || it.id === undefined || it.id === null || it.id === '') continue;
      const id = docIdOf(it.id);
      if (ignoreDocIdsSet.has(id)) continue;
      curIds.add(id);
      const sig = sigOf(it);
      if (sigs.current.get(id) !== sig) {
        writes.push({ id, sig, payload: cleanForFirestore({ ...it, id: String(it.id), _updatedAt: now, _deleted: false }) });
      }
    }
    sigs.current.forEach((sig, id) => {
      if (ignoreDocIdsSet.has(id)) return;
      if (!curIds.has(id) && sig !== TOMB) {
        writes.push({ id, sig: TOMB, payload: { id, _deleted: true, _updatedAt: now } });
      }
    });
    if (writes.length === 0) return;

    // optimistic: mark as synced so the echo of our own write is ignored
    const previous = new Map<string, string | undefined>();
    writes.forEach(w => { previous.set(w.id, sigs.current.get(w.id)); sigs.current.set(w.id, w.sig); });

    (async () => {
      try {
        for (let i = 0; i < writes.length; i += BATCH_SIZE) {
          if (isFirestoreQuotaExhausted()) {
            throw Object.assign(new Error('Quota exceeded'), { code: 'resource-exhausted' });
          }
          const batch = writeBatch(db);
          writes.slice(i, i + BATCH_SIZE).forEach(w => batch.set(doc(db, col, w.id), w.payload));
          await batch.commit();
        }
        { const st = statOf(col); st.writes += writes.length; st.lastEventAt = Date.now(); }
        if (storageKey) {
          persistLocal(current);
          writeSyncCacheMeta(col, current.length);
        }
        clearPersistenceIssue(`cloud:${col}`);
        clearPersistenceIssue('cloud:quota');
      } catch (err: any) {
        const isPerm = err?.code === 'permission-denied' || String(err?.message || '').toLowerCase().includes('permission');
        // roll back signatures so the next flush retries these records
        writes.forEach(w => {
          const prev = previous.get(w.id);
          if (prev === undefined) sigs.current.delete(w.id); else sigs.current.set(w.id, prev);
        });
        if (isPerm && onPermissionDeniedRef.current && auth.currentUser) {
          clearPersistenceIssue(`cloud:${col}`);
          onPermissionDeniedRef.current(col, 'write');
          return;
        }
        handleFirestoreError(err, OperationType.WRITE, col);
        if (isFirestoreQuotaExhausted()) {
          clearPersistenceIssue(`cloud:${col}`);
          scheduleRetry(quotaDelayMs());
          return;
        }
        if (!(isPerm && (!auth.currentUser || readOnly))) {
          reportPersistenceIssue(`cloud:${col}`, 'cloud', `"${col}" was NOT saved to the cloud (${describeError(err)}). Will keep retrying.`);
        }
        if (!isPerm) scheduleRetry();
      }
    })();
  };

  function scheduleRetry(delayMs = RETRY_MS) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current(), delayMs);
  }

  // ---------------------------------------------------------------- live listener
  useEffect(() => {
    if (!enabled) {
      ready.current = false;
      lastHydratedUidRef.current = null;
      clearPersistenceIssue(`cloud:${col}`);
      return;
    }
    let cancelled = false;
    let unsub: () => void = () => {};
    let listenerErrored = false;
    let reconcilingFromServer = false;
    let pendingVisibleReconnect = false;
    let readyWatchdog: ReturnType<typeof setTimeout> | null = null;
    let retryConnectTimer: ReturnType<typeof setTimeout> | null = null;
    let reattachTimer: ReturnType<typeof setTimeout> | null = null;
    let reattachAttempt = 0;
    statOf(col).state = 'connecting';

    const shouldIgnoreDoc = (id: string, data: any) =>
      ignoreDocIdsSet.has(id) || Boolean(ignoreDocRef.current?.(id, data));

    // Determine whether we can safely query only documents modified since the last verified sync.
    let deltaSinceMs: number | null = null;
    const currentUid = auth.currentUser?.uid || null;
    if (deltaSync && storageKey && (hadSavedLocalAtMountRef.current || (ready.current && lastHydratedUidRef.current === currentUid)) && currentUid) {
      const meta = readSyncCacheMeta(col);
      if (
        meta &&
        meta.uid === currentUid &&
        meta.syncedAt > 0 &&
        Date.now() - meta.syncedAt < FULL_RESYNC_INTERVAL_MS
      ) {
        try {
          const raw = localStorage.getItem(storageKey);
          if (raw !== null) {
            const parsed = JSON.parse(raw);
            const curList = itemsRef.current || [];
            const cachedCount =
              localStorageFormat === 'map'
                ? (parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? Object.keys(parsed).length : -1)
                : (Array.isArray(parsed) ? parsed.length : -1);
            if (cachedCount === meta.count && curList.length === meta.count) {
              deltaSinceMs = Math.max(1, meta.syncedAt - DELTA_SAFETY_OVERLAP_MS);
            }
          }
        } catch (_) {}
      }
    }

    const baseColRef = collection(db, col);
    const activeTarget: Query<DocumentData> = deltaSinceMs !== null
      ? query(baseColRef, where('_updatedAt', '>', deltaSinceMs))
      : baseColRef;

    const reconcileServerSnapshot = (snap: QuerySnapshot<DocumentData>) => {
      if (cancelled || ready.current) return;
      if (readyWatchdog) {
        clearTimeout(readyWatchdog);
        readyWatchdog = null;
      }
      if (retryConnectTimer) {
        clearTimeout(retryConnectTimer);
        retryConnectTimer = null;
      }

      { const st = statOf(col); st.reads += snap.size; st.state = 'live'; st.lastEventAt = Date.now(); }

      let next: T[] = [];
      if (deltaSinceMs !== null) {
        // Incremental delta merge on top of verified local cache
        const mergedMap = new Map<string, T>();
        for (const loc of itemsRef.current || []) {
          if (!loc || loc.id === undefined || loc.id === null) continue;
          const id = docIdOf(loc.id);
          if (ignoreDocIdsSet.has(id)) continue;
          mergedMap.set(id, loc);
          sigs.current.set(id, sigOf(loc));
        }
        snap.forEach(d => {
          const data: any = d.data();
          if (shouldIgnoreDoc(d.id, data)) return;
          if (data?._deleted === true || data?.probe === true || d.id.startsWith('_health_probe_')) {
            sigs.current.set(d.id, TOMB);
            mergedMap.delete(d.id);
            return;
          }
          const rec = stripMeta<T>(data, d.id);
          sigs.current.set(d.id, sigOf(rec));
          mergedMap.set(d.id, rec);
        });
        next = Array.from(mergedMap.values());
      } else {
        const cloud = new Map<string, any>();
        const tombs = new Set<string>();
        snap.forEach(d => {
          const data: any = d.data();
          if (shouldIgnoreDoc(d.id, data)) return;
          if (data?._deleted === true || data?.probe === true || d.id.startsWith('_health_probe_')) {
            tombs.add(d.id);
            sigs.current.set(d.id, TOMB);
            return;
          }
          cloud.set(d.id, stripMeta<T>(data, d.id));
        });

        if (cloud.size === 0 && tombs.size === 0 && keepLocalWhenCloudEmpty && (itemsRef.current || []).length > 0) {
          // Retain built-in/default records locally without uploading them to Firestore
          next = [...(itemsRef.current || [])];
          next.forEach(loc => {
            if (!loc || loc.id === undefined || loc.id === null) return;
            const id = docIdOf(loc.id);
            if (!ignoreDocIdsSet.has(id)) sigs.current.set(id, sigOf(loc));
          });
        } else {
          cloud.forEach((rec, id) => { next.push(rec); sigs.current.set(id, sigOf(rec)); });
          // Never auto-upload INITIAL_* seed defaults on a fresh browser that had no saved storageKey
          const allowLocalMigration = !cloudWinsOnFirstLoad && (!storageKey || Boolean(hadSavedLocalAtMountRef.current));
          if (allowLocalMigration) {
            for (const loc of itemsRef.current || []) {
              if (!loc || loc.id === undefined || loc.id === null) continue;
              const id = docIdOf(loc.id);
              if (ignoreDocIdsSet.has(id)) continue;
              if (cloud.has(id) || tombs.has(id)) continue;
              next.push(loc); // local-only -> will be uploaded by the first flush (migration)
            }
          }
        }
      }

      ready.current = true;
      lastHydratedUidRef.current = auth.currentUser?.uid || null;
      clearPersistenceIssue(`cloud:${col}`);
      const changed = JSON.stringify(next.map(sigOf)) !== JSON.stringify((itemsRef.current || []).map(sigOf));
      if (changed) {
        itemsRef.current = next;
        setItemsRef.current(next);
        if (persistLocal(next) && storageKey) {
          writeSyncCacheMeta(col, next.length);
        }
      } else if (storageKey) {
        // Ensure local cache and sync meta are aligned even when list didn't change
        const existingMeta = readSyncCacheMeta(col);
        if (!existingMeta || existingMeta.uid !== auth.currentUser?.uid || snap.size > 0 || deltaSinceMs === null) {
          if (persistLocal(next)) {
            writeSyncCacheMeta(col, next.length);
          }
        }
      }
      onReadyRef.current?.(col);
      flushRef.current();
    };

    const reconcileViaServerGet = async (reportIfOffline: boolean): Promise<boolean> => {
      if (cancelled || ready.current || listenerErrored || isFirestoreQuotaExhausted() || isFirestoreFatalFailure()) return ready.current;
      if (!auth.currentUser) return false;
      if (reconcilingFromServer) return false;
      reconcilingFromServer = true;
      try {
        const serverSnap = await withServerGetSlot(async () => {
          if (cancelled || ready.current || isFirestoreQuotaExhausted() || isFirestoreFatalFailure()) {
            throw Object.assign(new Error('Already reconciled'), { code: 'aborted' });
          }
          // memoryLocalCache() already routes getDocs() to Firestore cleanly without Watch-barrier backoff stalls.
          return await Promise.race([
            getDocs(activeTarget),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(Object.assign(new Error('Cloud sync verification timed out'), { code: 'deadline-exceeded' })), SERVER_FALLBACK_TIMEOUT_MS)
            )
          ]);
        });
        if (cancelled || ready.current) return ready.current;
        listenerErrored = false;
        reconcileServerSnapshot(serverSnap);
        return true;
      } catch (err: any) {
        if (cancelled || ready.current || err?.code === 'aborted') return ready.current;
        const isPerm = err?.code === 'permission-denied' || String(err?.message || '').toLowerCase().includes('permission');
        if (isPerm) {
          listenerErrored = true;
          if (!auth.currentUser) return false;
          if (onPermissionDeniedRef.current) {
            clearPersistenceIssue(`cloud:${col}`);
            onPermissionDeniedRef.current(col, 'read');
            return false;
          }
          handleFirestoreError(err, OperationType.LIST, col);
          reportPersistenceIssue(`cloud:${col}`, 'cloud', `Cannot connect to "${col}" (${describeError(err)}). Changes in this module are saved only in this browser.`);
          return false;
        }
        handleFirestoreError(err, OperationType.LIST, col);
        if (isFirestoreQuotaExhausted() || isFirestoreFatalFailure()) {
          clearPersistenceIssue(`cloud:${col}`);
          return false;
        }
        if (auth.currentUser) {
          const isTimeout = err?.code === 'deadline-exceeded';
          const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
          // Do not flood per-collection error banners on transient fetch timeouts while Firestore
          // SDK is congested or backing off — only alert if the browser is genuinely offline.
          if (isBrowserOffline && (reportIfOffline || !isTimeout)) {
            reportPersistenceIssue(`cloud:${col}`, 'cloud', `"${col}" has not connected to the cloud database yet (offline or blocked). Changes are kept in this browser only.`);
          } else {
            clearPersistenceIssue(`cloud:${col}`);
          }
          if (retryConnectTimer) clearTimeout(retryConnectTimer);
          const nextDelay = isTimeout ? Math.min(REATTACH_MAX_MS, RETRY_MS * 2) : (reportIfOffline ? RETRY_MS : QUIET_RETRY_MS);
          retryConnectTimer = setTimeout(() => {
            if (!cancelled && !ready.current && !isFirestoreQuotaExhausted() && !isFirestoreFatalFailure()) {
              void reconcileViaServerGet(true);
            }
          }, nextDelay);
        }
        return false;
      } finally {
        reconcilingFromServer = false;
      }
    };

    const scheduleReattach = (forcedDelayMs?: number) => {
      if (cancelled || reattachTimer || isFirestoreFatalFailure()) return;
      const delay = forcedDelayMs !== undefined
        ? forcedDelayMs
        : (isFirestoreQuotaExhausted()
            ? quotaDelayMs()
            : Math.min(REATTACH_MAX_MS, REATTACH_BASE_MS * 2 ** reattachAttempt) + 500 + Math.floor(Math.random() * 2500));
      if (forcedDelayMs === undefined && !isFirestoreQuotaExhausted()) {
        reattachAttempt += 1;
      }
      reattachTimer = setTimeout(() => {
        reattachTimer = null;
        if (cancelled || isFirestoreFatalFailure()) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          pendingVisibleReconnect = true;
          return;
        }
        reconnectNow();
      }, delay);
    };

    const reconnectNow = () => {
      if (cancelled || isFirestoreFatalFailure()) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        pendingVisibleReconnect = true;
        return;
      }
      pendingVisibleReconnect = false;
      if (isFirestoreQuotaExhausted()) {
        listenerErrored = true;
        scheduleReattach(quotaDelayMs());
        return;
      }
      if (reattachTimer) { clearTimeout(reattachTimer); reattachTimer = null; }
      try { unsub(); } catch (_) { /* already terminated */ }
      unsub = () => {};
      listenerErrored = false;
      statOf(col).reconnects += 1;
      statOf(col).state = 'connecting';
      attachListener();
    };

    const attachListener = () => {
      if (cancelled || isFirestoreFatalFailure()) return;
      if (isFirestoreQuotaExhausted()) {
        listenerErrored = true;
        statOf(col).state = 'error';
        statOf(col).lastError = 'resource-exhausted';
        scheduleReattach(quotaDelayMs());
        return;
      }
      if (listenMode === 'fetch') {
        if (ready.current && lastHydratedUidRef.current === (auth.currentUser?.uid || null)) {
          statOf(col).state = 'idle';
          return;
        }
        void reconcileViaServerGet(false);
        return;
      }
      // If switching from 'fetch' -> 'live' after hydration, advance delta query from last sync time
      // so we don't re-read every document in the collection unnecessarily.
      const attachTarget: Query<DocumentData> = (() => {
        if (storageKey && auth.currentUser?.uid) {
          const meta = readSyncCacheMeta(col);
          if (
            meta &&
            meta.uid === auth.currentUser.uid &&
            meta.syncedAt > 0 &&
            Date.now() - meta.syncedAt < FULL_RESYNC_INTERVAL_MS &&
            deltaSync
          ) {
            return query(baseColRef, where('_updatedAt', '>', Math.max(1, meta.syncedAt - DELTA_SAFETY_OVERLAP_MS)));
          }
        }
        return activeTarget;
      })();
      try {
        unsub = onSnapshot(
          attachTarget,
          { includeMetadataChanges: true },
          snap => {
            if (cancelled) return;
            listenerErrored = false;
            reattachAttempt = 0;
            if (!snap.metadata.fromCache) {
              const st = statOf(col);
              st.state = 'live'; st.lastEventAt = Date.now(); st.reads += snap.docChanges().length;
              clearPersistenceIssue('cloud:quota');
            }
            // ---- first reconcile: wait for the real server answer
            if (!ready.current) {
              if (snap.metadata.fromCache) return;
              reconcileServerSnapshot(snap);
              return;
            }
            // Ignore pure cache replay metadata events once server state is already reconciled
            if (snap.metadata.fromCache && !snap.metadata.hasPendingWrites && snap.docChanges().length === 0) return;

            // ---- live changes from any other browser
            let list = itemsRef.current || [];
            let changed = false;
            snap.docChanges().forEach(ch => {
              const data: any = ch.doc.data();
              const id = ch.doc.id;
              if (shouldIgnoreDoc(id, data)) return;
              const isGone = ch.type === 'removed' || data?._deleted === true || data?.probe === true || id.startsWith('_health_probe_');
              if (isGone) {
                if (sigs.current.get(id) === TOMB && !list.some(x => x && docIdOf(x.id) === id)) return;
                sigs.current.set(id, TOMB);
                if (list.some(x => x && docIdOf(x.id) === id)) {
                  list = list.filter(x => !(x && docIdOf(x.id) === id));
                  changed = true;
                }
                return;
              }
              const rec = stripMeta<T>(data, id);
              const sig = sigOf(rec);
              if (sigs.current.get(id) === sig) return; // our own echo / no real change
              sigs.current.set(id, sig);
              const idx = list.findIndex(x => x && docIdOf(x.id) === id);
              list = idx >= 0 ? list.map((x, i) => (i === idx ? rec : x)) : [...list, rec];
              changed = true;
            });
            if (changed) {
              itemsRef.current = list;
              setItemsRef.current(list);
              if (persistLocal(list) && storageKey) {
                writeSyncCacheMeta(col, list.length);
              }
            }
          },
          err => {
            if (cancelled) return;
            listenerErrored = true;
            if (readyWatchdog) {
              clearTimeout(readyWatchdog);
              readyWatchdog = null;
            }
            if (retryConnectTimer) {
              clearTimeout(retryConnectTimer);
              retryConnectTimer = null;
            }
            const isPerm = err?.code === 'permission-denied' || String(err?.message || '').toLowerCase().includes('permission');
            { const st = statOf(col); st.state = 'error'; st.lastError = String(err?.code || err?.message || 'error').slice(0, 60); st.lastEventAt = Date.now(); }
            if (isPerm && !auth.currentUser) {
              // Wait cleanly for sign-in (onAuthStateChanged)
              return;
            }
            if (isPerm && onPermissionDeniedRef.current) {
              clearPersistenceIssue(`cloud:${col}`);
              onPermissionDeniedRef.current(col, 'read');
              return;
            }
            handleFirestoreError(err, OperationType.LIST, col);
            if (isFirestoreFatalFailure() || isFirestoreInternalAssertionError(err)) {
              clearPersistenceIssue(`cloud:${col}`);
              return;
            }
            if (isFirestoreQuotaExhausted()) {
              clearPersistenceIssue(`cloud:${col}`);
              scheduleReattach(quotaDelayMs());
              return;
            }
            scheduleReattach();
            console.warn(`[RecordSync] listener problem on "${col}":`, err.message);
            reportPersistenceIssue(`cloud:${col}`, 'cloud', `Cannot connect to "${col}" (${describeError(err)}). Live updates for this module are paused; reconnecting automatically.`);
          }
        );
      } catch (e: any) {
        listenerErrored = true;
        handleFirestoreError(e, OperationType.LIST, col);
        if (isFirestoreFatalFailure() || isFirestoreInternalAssertionError(e)) {
          return;
        }
        if (isFirestoreQuotaExhausted()) {
          scheduleReattach(quotaDelayMs());
        } else {
          console.warn(`[RecordSync] could not attach listener for "${col}":`, e?.message || e);
          scheduleReattach();
        }
      }
      // Quietly verify via serialized server get before surfacing an offline alert if Watch is delayed.
      if (!ready.current && !listenerErrored && !isFirestoreQuotaExhausted() && !isFirestoreFatalFailure()) {
        readyWatchdog = setTimeout(() => {
          if (!cancelled && !ready.current && !listenerErrored && !isFirestoreQuotaExhausted() && !isFirestoreFatalFailure() && auth.currentUser) {
            void reconcileViaServerGet(false);
          }
        }, READY_WATCHDOG_MS);
      }
    };

    const cancelQueuedStart = enqueueListenerStart(attachListener);

    // Push only when dirty (sigs differ) on tab hide; resume any deferred reconnect only when visible
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' || document.visibilityState === undefined) {
        if (!isFirestoreQuotaExhausted()) {
          flushRef.current();
        }
      } else if (
        document.visibilityState === 'visible' &&
        pendingVisibleReconnect &&
        !cancelled &&
        !isFirestoreFatalFailure() &&
        !isFirestoreQuotaExhausted()
      ) {
        pendingVisibleReconnect = false;
        enqueueListenerStart(reconnectNow);
      }
    };
    const flushOnPageHide = () => {
      if (!isFirestoreQuotaExhausted()) flushRef.current();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', flushOnPageHide as any);
    const retryNow = () => {
      if (isFirestoreQuotaExhausted() || isFirestoreFatalFailure()) return;
      if (listenerErrored) { reconnectNow(); return; }
      void ensureFirestoreOnline().finally(() => {
        if (!cancelled && !ready.current && !isFirestoreQuotaExhausted() && !isFirestoreFatalFailure()) {
          void reconcileViaServerGet(true);
        } else if (!cancelled && !isFirestoreQuotaExhausted() && !isFirestoreFatalFailure()) {
          flushRef.current();
        }
      });
    };
    const handleQuotaExhausted = () => {
      if (cancelled) return;
      listenerErrored = true;
      if (readyWatchdog) { clearTimeout(readyWatchdog); readyWatchdog = null; }
      if (retryConnectTimer) { clearTimeout(retryConnectTimer); retryConnectTimer = null; }
      try { unsub(); } catch (_) {}
      unsub = () => {};
      clearPersistenceIssue(`cloud:${col}`);
      statOf(col).state = 'error';
      statOf(col).lastError = 'resource-exhausted';
      if (!isFirestoreFatalFailure()) {
        scheduleReattach(quotaDelayMs());
      }
    };
    const handleFatalAssertion = () => {
      if (readyWatchdog) { clearTimeout(readyWatchdog); readyWatchdog = null; }
      if (retryConnectTimer) { clearTimeout(retryConnectTimer); retryConnectTimer = null; }
      if (reattachTimer) { clearTimeout(reattachTimer); reattachTimer = null; }
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      pendingVisibleReconnect = false;
      try { unsub(); } catch (_) {}
      unsub = () => {};
      clearPersistenceIssue(`cloud:${col}`);
    };
    const handleQuotaReset = () => {
      if (cancelled || isFirestoreQuotaExhausted() || isFirestoreFatalFailure()) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        pendingVisibleReconnect = true;
        return;
      }
      if (reattachTimer) { clearTimeout(reattachTimer); reattachTimer = null; }
      if (listenerErrored) {
        enqueueListenerStart(reconnectNow);
      } else {
        flushRef.current();
      }
    };
    window.addEventListener('anupom:retry-save', retryNow);
    window.addEventListener('online', retryNow);
    window.addEventListener('anupom:quota-exhausted', handleQuotaExhausted);
    window.addEventListener('anupom:fatal-assertion', handleFatalAssertion);
    window.addEventListener('anupom:quota-reset', handleQuotaReset);
    // sign-in (or token refresh after sign-in) may be what a refused listener was waiting for
    const unsubAuth = auth.onAuthStateChanged((u) => { if (u && listenerErrored && !isFirestoreQuotaExhausted() && !isFirestoreFatalFailure()) reconnectNow(); });

    return () => {
      cancelled = true;
      unsubAuth();
      if (reattachTimer) clearTimeout(reattachTimer);
      cancelQueuedStart();
      try { unsub(); } catch (_) {}
      if (readyWatchdog) clearTimeout(readyWatchdog);
      if (retryConnectTimer) clearTimeout(retryConnectTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', flushOnPageHide as any);
      window.removeEventListener('anupom:retry-save', retryNow);
      window.removeEventListener('online', retryNow);
      window.removeEventListener('anupom:quota-exhausted', handleQuotaExhausted);
      window.removeEventListener('anupom:fatal-assertion', handleFatalAssertion);
      window.removeEventListener('anupom:quota-reset', handleQuotaReset);
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [col, enabled, readOnly, listenMode]);

  // ---------------------------------------------------------------- push on local change
  useEffect(() => {
    if (!enabled || readOnly || !ready.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current(), isFirestoreQuotaExhausted() ? quotaDelayMs() : PUSH_DEBOUNCE_MS);
  }, [items, enabled, readOnly]);
}


// ---------------------------------------------------------------------------------------------
// Key/value maps (e.g. payrollAdjustments keyed "May_2026_<empId>") synced one document per key.
// Uses the same engine as useCollectionSync: cloud + local-only records are merged on first load,
// local edits are pushed per record, deletions are tombstoned, failures are retried and reported.
// ---------------------------------------------------------------------------------------------

interface MapEntry<V> { id: string; record: V; }

export interface RecordMapSyncOptions<V> {
  col: string;
  map: Record<string, V>;
  setMap: (next: Record<string, V>) => void;
  /** localStorage key for incremental delta caching across reloads and tab switches */
  storageKey?: string;
  onReady?: (col: string) => void;
  enabled?: boolean;
  readOnly?: boolean;
  cloudWinsOnFirstLoad?: boolean;
  keepLocalWhenCloudEmpty?: boolean;
  listenMode?: 'live' | 'fetch';
  ignoreDocIds?: string[];
  ignoreDoc?: (id: string, data: any) => boolean;
}

export function useRecordMapSync<V>(opts: RecordMapSyncOptions<V>): void {
  const {
    col,
    map,
    setMap,
    storageKey,
    onReady,
    enabled = true,
    readOnly = false,
    cloudWinsOnFirstLoad = false,
    keepLocalWhenCloudEmpty = false,
    listenMode = 'live',
    ignoreDocIds,
    ignoreDoc
  } = opts;

  const items = useMemo<MapEntry<V>[]>(
    () => Object.entries(map || {}).map(([id, record]) => ({ id, record })),
    [map]
  );

  const setMapRef = useRef(setMap);
  setMapRef.current = setMap;

  const setItems = useCallback((next: MapEntry<V>[]) => {
    const out: Record<string, V> = {};
    (next || []).forEach((e) => {
      if (e && e.id !== undefined && e.record !== undefined) out[String(e.id)] = e.record;
    });
    setMapRef.current(out);
  }, []);

  // Automatically ignore non-MapEntry docs (e.g., app_settings/tenant_license) so they are never tombstoned
  const combinedIgnoreDoc = useCallback(
    (id: string, data: any) => {
      const isLiveMapDoc = data?.record !== undefined || data?._deleted === true || data?.probe === true || id.startsWith('_health_probe_');
      if (!isLiveMapDoc) return true;
      return Boolean(ignoreDoc?.(id, data));
    },
    [ignoreDoc]
  );

  useCollectionSync<MapEntry<V>>({
    col,
    items,
    setItems,
    storageKey,
    localStorageFormat: 'map',
    onReady,
    enabled,
    readOnly,
    cloudWinsOnFirstLoad,
    keepLocalWhenCloudEmpty,
    listenMode,
    ignoreDocIds,
    ignoreDoc: combinedIgnoreDoc
  });
}
