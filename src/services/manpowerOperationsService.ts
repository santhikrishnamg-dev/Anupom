/**
 * Persistent data service for:
 * - clients
 * - client_sites
 * - client_designation_rates
 * - employee_assignments
 * - employee_rate_history
 * - timesheets
 * - timesheet_settings
 * - payroll_settings
 * - monthly_invoices
 * - monthly_invoice_credit_notes
 *
 * Uses Firestore (firebase-applet-config.json database) with safe anupom_ localStorage
 * caching, quota-awareness, and full JSON backup/restore snapshot support.
 */
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isFirestoreQuotaExhausted, OperationType } from '../firebase';
import type { AccCustomer } from './accounting/accountingTypes';
import type {
  ClientRecord,
  ClientSiteRecord,
  DesignationRateRecord,
  EmployeeAssignmentRecord,
  EmployeeRateHistoryRecord,
  MonthlyInvoiceCreditNoteRecord,
  MonthlyInvoiceRecord,
  OperationsBackupSnapshot,
  OtherChargeRateRecord,
  PayrollSettings,
  ShiftTemplateRecord,
  TimesheetRecord,
  TimesheetSettings,
} from '../types/operationsTypes';
import { findMatchingAccCustomer, roundMoney2 } from '../utils/clientRegisterUtils';
import { DEFAULT_TIMESHEET_SETTINGS } from '../utils/timesheetEngine';
import { DEFAULT_PAYROLL_SETTINGS } from '../utils/hourlyPayrollEngine';
import {
  fetchAllPages,
  markOpsSynced,
  OpsCloudSyncError,
  setOpsSyncError,
} from './operationsLiveSync';

export const OPS_COLLECTIONS = {
  clients: 'clients',
  clientSites: 'client_sites',
  clientDesignationRates: 'client_designation_rates',
  employeeAssignments: 'employee_assignments',
  employeeRateHistory: 'employee_rate_history',
  timesheets: 'timesheets',
  timesheetSettings: 'timesheet_settings',
  shiftTemplates: 'shift_templates',
  otherCharges: 'other_charges',
  payrollSettings: 'payroll_settings',
  monthlyInvoices: 'monthly_invoices',
  monthlyInvoiceCreditNotes: 'monthly_invoice_credit_notes',
} as const;

export const OPS_STORAGE_KEYS = {
  clients: 'anupom_clients_v1',
  clientSites: 'anupom_client_sites_v1',
  clientDesignationRates: 'anupom_client_designation_rates_v1',
  employeeAssignments: 'anupom_employee_assignments_v1',
  employeeRateHistory: 'anupom_employee_rate_history_v1',
  timesheets: 'anupom_timesheets_v1',
  timesheetSettings: 'anupom_timesheet_settings_v1',
  shiftTemplates: 'anupom_shift_templates_v1',
  otherCharges: 'anupom_other_charges_v1',
  payrollSettings: 'anupom_payroll_settings_v1',
  monthlyInvoices: 'anupom_monthly_invoices_v1',
  monthlyInvoiceCreditNotes: 'anupom_monthly_invoice_credit_notes_v1',
} as const;

const CHANGE_EVENT = 'anupom:operations-updated';

function emitOpsChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  }
}

export function subscribeOperationsUpdates(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb();
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
}

function cleanForFirestore<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) {
    return obj.map(item => cleanForFirestore(item)) as unknown as T;
  }
  if (typeof obj === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = cleanForFirestore(v);
      }
    }
    return out as T;
  }
  return obj;
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

// ============================================================================
// LOCAL CACHE READERS (safe synchronous access for HRContext backup / modals)
// ============================================================================

export function getCachedClients(): ClientRecord[] {
  return readLocal<ClientRecord[]>(OPS_STORAGE_KEYS.clients, []);
}

export function getCachedClientSites(): ClientSiteRecord[] {
  return readLocal<ClientSiteRecord[]>(OPS_STORAGE_KEYS.clientSites, []);
}

export function getCachedDesignationRates(): DesignationRateRecord[] {
  return readLocal<DesignationRateRecord[]>(OPS_STORAGE_KEYS.clientDesignationRates, []);
}

export function getCachedEmployeeAssignments(): EmployeeAssignmentRecord[] {
  return readLocal<EmployeeAssignmentRecord[]>(OPS_STORAGE_KEYS.employeeAssignments, []);
}

export function getCachedEmployeeRateHistory(): EmployeeRateHistoryRecord[] {
  return readLocal<EmployeeRateHistoryRecord[]>(OPS_STORAGE_KEYS.employeeRateHistory, []);
}

export function getCachedTimesheets(): TimesheetRecord[] {
  return readLocal<TimesheetRecord[]>(OPS_STORAGE_KEYS.timesheets, []);
}

export function getCachedTimesheetSettings(): TimesheetSettings {
  const stored = readLocal<Partial<TimesheetSettings> | null>(OPS_STORAGE_KEYS.timesheetSettings, null);
  return { ...DEFAULT_TIMESHEET_SETTINGS, ...(stored || {}), id: 'default' };
}

export function getCachedShiftTemplates(): ShiftTemplateRecord[] {
  return readLocal<ShiftTemplateRecord[]>(OPS_STORAGE_KEYS.shiftTemplates, []);
}

export function getCachedOtherCharges(): OtherChargeRateRecord[] {
  return readLocal<OtherChargeRateRecord[]>(OPS_STORAGE_KEYS.otherCharges, []);
}

export function getCachedPayrollSettings(): PayrollSettings {
  const stored = readLocal<Partial<PayrollSettings> | null>(OPS_STORAGE_KEYS.payrollSettings, null);
  return { ...DEFAULT_PAYROLL_SETTINGS, ...(stored || {}), id: 'default' };
}

export function getCachedMonthlyInvoices(): MonthlyInvoiceRecord[] {
  return readLocal<MonthlyInvoiceRecord[]>(OPS_STORAGE_KEYS.monthlyInvoices, []);
}

export function getCachedMonthlyInvoiceCreditNotes(): MonthlyInvoiceCreditNoteRecord[] {
  return readLocal<MonthlyInvoiceCreditNoteRecord[]>(OPS_STORAGE_KEYS.monthlyInvoiceCreditNotes, []);
}

export function exportOperationsBackupSnapshot(): OperationsBackupSnapshot {
  return {
    clients: getCachedClients(),
    clientSites: getCachedClientSites(),
    clientDesignationRates: getCachedDesignationRates(),
    employeeAssignments: getCachedEmployeeAssignments(),
    employeeRateHistory: getCachedEmployeeRateHistory(),
    timesheets: getCachedTimesheets(),
    timesheetSettings: getCachedTimesheetSettings(),
    shiftTemplates: getCachedShiftTemplates(),
    otherCharges: getCachedOtherCharges(),
    payrollSettings: getCachedPayrollSettings(),
    monthlyInvoices: getCachedMonthlyInvoices(),
    monthlyInvoiceCreditNotes: getCachedMonthlyInvoiceCreditNotes(),
  };
}

export function importOperationsBackupSnapshot(data: Partial<OperationsBackupSnapshot> | null | undefined): void {
  if (!data || typeof data !== 'object') return;
  if (Array.isArray(data.clients)) writeLocal(OPS_STORAGE_KEYS.clients, data.clients);
  if (Array.isArray(data.clientSites)) writeLocal(OPS_STORAGE_KEYS.clientSites, data.clientSites);
  if (Array.isArray(data.clientDesignationRates)) {
    writeLocal(OPS_STORAGE_KEYS.clientDesignationRates, data.clientDesignationRates);
  }
  if (Array.isArray(data.employeeAssignments)) {
    writeLocal(OPS_STORAGE_KEYS.employeeAssignments, data.employeeAssignments);
  }
  if (Array.isArray(data.employeeRateHistory)) {
    writeLocal(OPS_STORAGE_KEYS.employeeRateHistory, data.employeeRateHistory);
  }
  if (Array.isArray(data.timesheets)) writeLocal(OPS_STORAGE_KEYS.timesheets, data.timesheets);
  if (Array.isArray(data.shiftTemplates)) writeLocal(OPS_STORAGE_KEYS.shiftTemplates, data.shiftTemplates);
  if (Array.isArray(data.otherCharges)) writeLocal(OPS_STORAGE_KEYS.otherCharges, data.otherCharges);
  if (data.timesheetSettings && typeof data.timesheetSettings === 'object') {
    writeLocal(OPS_STORAGE_KEYS.timesheetSettings, {
      ...DEFAULT_TIMESHEET_SETTINGS,
      ...data.timesheetSettings,
      id: 'default',
    });
  }
  if (data.payrollSettings && typeof data.payrollSettings === 'object') {
    writeLocal(OPS_STORAGE_KEYS.payrollSettings, {
      ...DEFAULT_PAYROLL_SETTINGS,
      ...data.payrollSettings,
      id: 'default',
    });
  }
  if (Array.isArray(data.monthlyInvoices)) {
    writeLocal(OPS_STORAGE_KEYS.monthlyInvoices, data.monthlyInvoices);
  }
  if (Array.isArray(data.monthlyInvoiceCreditNotes)) {
    writeLocal(OPS_STORAGE_KEYS.monthlyInvoiceCreditNotes, data.monthlyInvoiceCreditNotes);
  }
  emitOpsChange();
}

// ============================================================================
// FIRESTORE LOADERS (cursor-paginated via startAfter — NO silent 500/1000 cap)
// ============================================================================

async function fetchCollectionBounded<T>(colName: string, storageKey: string, pageSize = 250): Promise<T[]> {
  if (!auth.currentUser || isFirestoreQuotaExhausted() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    const cached = readLocal<T[]>(storageKey, []);
    setOpsSyncError('Not synced — showing cached data (offline or cloud unavailable).');
    return cached;
  }
  try {
    const rows = await fetchAllPages<T>(colName, [], pageSize);
    writeLocal(storageKey, rows);
    markOpsSynced();
    return rows;
  } catch (err) {
    console.warn(`[OperationsService] Fallback to local cache for ${colName}:`, err);
    setOpsSyncError(`Not synced — could not load ${colName} from cloud.`);
    return readLocal<T[]>(storageKey, []);
  }
}

export async function loadClients(): Promise<ClientRecord[]> {
  return fetchCollectionBounded<ClientRecord>(OPS_COLLECTIONS.clients, OPS_STORAGE_KEYS.clients, 500);
}

export async function loadClientSites(): Promise<ClientSiteRecord[]> {
  return fetchCollectionBounded<ClientSiteRecord>(OPS_COLLECTIONS.clientSites, OPS_STORAGE_KEYS.clientSites, 1000);
}

export async function loadDesignationRates(): Promise<DesignationRateRecord[]> {
  return fetchCollectionBounded<DesignationRateRecord>(
    OPS_COLLECTIONS.clientDesignationRates,
    OPS_STORAGE_KEYS.clientDesignationRates,
    1500
  );
}

export async function loadEmployeeAssignments(): Promise<EmployeeAssignmentRecord[]> {
  return fetchCollectionBounded<EmployeeAssignmentRecord>(
    OPS_COLLECTIONS.employeeAssignments,
    OPS_STORAGE_KEYS.employeeAssignments,
    1500
  );
}

export async function loadEmployeeRateHistory(): Promise<EmployeeRateHistoryRecord[]> {
  return fetchCollectionBounded<EmployeeRateHistoryRecord>(
    OPS_COLLECTIONS.employeeRateHistory,
    OPS_STORAGE_KEYS.employeeRateHistory,
    1500
  );
}

export async function loadTimesheets(): Promise<TimesheetRecord[]> {
  return fetchCollectionBounded<TimesheetRecord>(OPS_COLLECTIONS.timesheets, OPS_STORAGE_KEYS.timesheets, 1000);
}

export async function loadTimesheetSettings(): Promise<TimesheetSettings> {
  if (!auth.currentUser || isFirestoreQuotaExhausted()) {
    return getCachedTimesheetSettings();
  }
  try {
    const snap = await getDocs(query(collection(db, OPS_COLLECTIONS.timesheetSettings), limit(5)));
    const found = snap.docs.find(d => d.id === 'default');
    if (found) {
      const merged: TimesheetSettings = {
        ...DEFAULT_TIMESHEET_SETTINGS,
        ...(found.data() as Partial<TimesheetSettings>),
        id: 'default',
      };
      writeLocal(OPS_STORAGE_KEYS.timesheetSettings, merged);
      return merged;
    }
    return getCachedTimesheetSettings();
  } catch (err) {
    console.warn('[OperationsService] Fallback to local cache for timesheet_settings:', err);
    return getCachedTimesheetSettings();
  }
}

export async function loadPayrollSettings(): Promise<PayrollSettings> {
  if (!auth.currentUser || isFirestoreQuotaExhausted()) {
    return getCachedPayrollSettings();
  }
  try {
    const snap = await getDocs(query(collection(db, OPS_COLLECTIONS.payrollSettings), limit(5)));
    const found = snap.docs.find(d => d.id === 'default');
    if (found) {
      const merged: PayrollSettings = {
        ...DEFAULT_PAYROLL_SETTINGS,
        ...(found.data() as Partial<PayrollSettings>),
        id: 'default',
      };
      writeLocal(OPS_STORAGE_KEYS.payrollSettings, merged);
      return merged;
    }
    return getCachedPayrollSettings();
  } catch (err) {
    console.warn('[OperationsService] Fallback to local cache for payroll_settings:', err);
    return getCachedPayrollSettings();
  }
}

export async function loadMonthlyInvoices(): Promise<MonthlyInvoiceRecord[]> {
  return fetchCollectionBounded<MonthlyInvoiceRecord>(
    OPS_COLLECTIONS.monthlyInvoices,
    OPS_STORAGE_KEYS.monthlyInvoices,
    1000
  );
}

export async function loadMonthlyInvoiceCreditNotes(): Promise<MonthlyInvoiceCreditNoteRecord[]> {
  return fetchCollectionBounded<MonthlyInvoiceCreditNoteRecord>(
    OPS_COLLECTIONS.monthlyInvoiceCreditNotes,
    OPS_STORAGE_KEYS.monthlyInvoiceCreditNotes,
    1000
  );
}

export async function loadAccCustomersSafe(): Promise<AccCustomer[]> {
  if (!auth.currentUser || isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, 'acc_customers'), limit(500)));
    return snap.docs.map(d => d.data() as AccCustomer);
  } catch {
    return [];
  }
}

// ============================================================================
// FIRESTORE MUTATIONS (strictly cloud-confirmed — NEVER lie about saved/approved)
// ============================================================================

function checkCloudWriteReady(label: string): OpsCloudSyncError | null {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return new OpsCloudSyncError(`Not synced — offline. ${label} was NOT saved to the cloud.`, 'offline');
  }
  if (!auth.currentUser) {
    return new OpsCloudSyncError(`Not synced — sign in required to save ${label}.`, 'unauthenticated');
  }
  if (isFirestoreQuotaExhausted()) {
    return new OpsCloudSyncError(`Not synced — Firestore quota temporarily paused while saving ${label}.`, 'quota');
  }
  return null;
}

function mergeById<T extends { id: string }>(currentList: T[], item: T): T[] {
  const idx = currentList.findIndex(x => x.id === item.id);
  return idx >= 0 ? currentList.map(x => (x.id === item.id ? item : x)) : [item, ...currentList];
}

async function persistDoc<T extends { id: string }>(
  colName: string,
  storageKey: string,
  record: T,
  currentList: T[],
  options?: { markTimesheetSyncStatus?: boolean }
): Promise<T[]> {
  const cleaned = cleanForFirestore(record);
  const writeErr = checkCloudWriteReady(colName);
  if (writeErr) {
    if (options?.markTimesheetSyncStatus) {
      const unsynced = { ...cleaned, syncStatus: 'unsynced' } as T;
      writeLocal(storageKey, mergeById(currentList, unsynced));
      emitOpsChange();
    }
    setOpsSyncError(writeErr.message);
    throw writeErr;
  }

  try {
    const payload = options?.markTimesheetSyncStatus
      ? cleanForFirestore({ ...cleaned, syncStatus: 'synced' })
      : cleaned;
    await setDoc(doc(db, colName, cleaned.id), payload);
    const updated = mergeById(currentList, payload);
    writeLocal(storageKey, updated);
    markOpsSynced();
    emitOpsChange();
    return updated;
  } catch (err: any) {
    if (options?.markTimesheetSyncStatus) {
      const unsynced = { ...cleaned, syncStatus: 'unsynced' } as T;
      writeLocal(storageKey, mergeById(currentList, unsynced));
      emitOpsChange();
    }
    handleFirestoreError(err, OperationType.WRITE, `${colName}/${cleaned.id}`);
    const syncErr = new OpsCloudSyncError(
      `Not synced — failed to save ${colName}: ${err?.message || 'Firestore write failed.'}`,
      'write_failed'
    );
    setOpsSyncError(syncErr.message);
    throw syncErr;
  }
}

export async function saveClientRecord(record: ClientRecord): Promise<ClientRecord[]> {
  return persistDoc(OPS_COLLECTIONS.clients, OPS_STORAGE_KEYS.clients, record, getCachedClients());
}

export async function deleteClientRecord(clientId: string): Promise<ClientRecord[]> {
  const updated = getCachedClients().filter(c => c.id !== clientId);
  writeLocal(OPS_STORAGE_KEYS.clients, updated);
  emitOpsChange();
  if (auth.currentUser && !isFirestoreQuotaExhausted()) {
    try {
      await deleteDoc(doc(db, OPS_COLLECTIONS.clients, clientId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${OPS_COLLECTIONS.clients}/${clientId}`);
    }
  }
  return updated;
}

export async function saveClientSiteRecord(record: ClientSiteRecord): Promise<ClientSiteRecord[]> {
  return persistDoc(OPS_COLLECTIONS.clientSites, OPS_STORAGE_KEYS.clientSites, record, getCachedClientSites());
}

export async function deleteClientSiteRecord(siteId: string): Promise<ClientSiteRecord[]> {
  const updated = getCachedClientSites().filter(s => s.id !== siteId);
  writeLocal(OPS_STORAGE_KEYS.clientSites, updated);
  emitOpsChange();
  if (auth.currentUser && !isFirestoreQuotaExhausted()) {
    try {
      await deleteDoc(doc(db, OPS_COLLECTIONS.clientSites, siteId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${OPS_COLLECTIONS.clientSites}/${siteId}`);
    }
  }
  return updated;
}

/**
 * Commits a new dated Designation Rate row (and optionally closes the previous open-ended row's effectiveTo).
 * Never overwrites historical rate amounts.
 */
export async function commitDesignationRateRevision(
  newRecord: DesignationRateRecord,
  closePredecessor?: { id: string; effectiveTo: string }
): Promise<DesignationRateRecord[]> {
  return commitDesignationRateRevisionsBatch(
    [newRecord],
    closePredecessor ? [closePredecessor] : []
  );
}

/**
 * Batch-commits multiple dated Designation Rate rows (and any closed predecessor effectiveTo updates)
 * in a single local cache write + chunked Firestore batches (<= 400 ops/batch).
 */
export async function commitDesignationRateRevisionsBatch(
  newRecords: DesignationRateRecord[],
  closePredecessors: Array<{ id: string; effectiveTo: string }> = []
): Promise<DesignationRateRecord[]> {
  if (newRecords.length === 0 && closePredecessors.length === 0) {
    return getCachedDesignationRates();
  }

  const closeMap = new Map(closePredecessors.map(c => [c.id, c.effectiveTo]));
  const closedDocs: DesignationRateRecord[] = [];
  const cleanNewList = newRecords.map(r => cleanForFirestore(r));

  const nextExisting = getCachedDesignationRates().map(r => {
    const closeDate = closeMap.get(r.id);
    if (closeDate) {
      const closed = cleanForFirestore({ ...r, effectiveTo: closeDate });
      closedDocs.push(closed);
      return closed;
    }
    return r;
  });

  const finalList = [...cleanNewList, ...nextExisting];
  writeLocal(OPS_STORAGE_KEYS.clientDesignationRates, finalList);
  emitOpsChange();

  if (auth.currentUser && !isFirestoreQuotaExhausted()) {
    const ops = [...closedDocs, ...cleanNewList];
    const CHUNK_SIZE = 400;
    try {
      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        const chunk = ops.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const rec of chunk) {
          batch.set(doc(db, OPS_COLLECTIONS.clientDesignationRates, rec.id), rec);
        }
        await batch.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, OPS_COLLECTIONS.clientDesignationRates);
    }
  }
  return finalList;
}

export async function commitEmployeeAssignmentTransfer(
  closedUpdates: Array<{ id: string; toDate: string }>,
  newRecord: EmployeeAssignmentRecord
): Promise<EmployeeAssignmentRecord[]> {
  const closedMap = new Map(closedUpdates.map(u => [u.id, u.toDate]));
  const modifiedClosed: EmployeeAssignmentRecord[] = [];
  const nextList = getCachedEmployeeAssignments().map(a => {
    const closeDate = closedMap.get(a.id);
    if (closeDate) {
      const updated = cleanForFirestore({ ...a, toDate: closeDate });
      modifiedClosed.push(updated);
      return updated;
    }
    return a;
  });
  const cleanNew = cleanForFirestore(newRecord);
  const finalList = [cleanNew, ...nextList];
  writeLocal(OPS_STORAGE_KEYS.employeeAssignments, finalList);
  emitOpsChange();

  if (auth.currentUser && !isFirestoreQuotaExhausted()) {
    try {
      const batch = writeBatch(db);
      for (const closed of modifiedClosed) {
        batch.set(doc(db, OPS_COLLECTIONS.employeeAssignments, closed.id), closed);
      }
      batch.set(doc(db, OPS_COLLECTIONS.employeeAssignments, cleanNew.id), cleanNew);
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, OPS_COLLECTIONS.employeeAssignments);
    }
  }
  return finalList;
}

export async function saveEmployeeAssignmentRecord(
  record: EmployeeAssignmentRecord
): Promise<EmployeeAssignmentRecord[]> {
  const clean = cleanForFirestore(record);
  const current = getCachedEmployeeAssignments();
  const exists = current.some(a => a.id === clean.id);
  const nextList = exists
    ? current.map(a => (a.id === clean.id ? clean : a))
    : [clean, ...current];
  writeLocal(OPS_STORAGE_KEYS.employeeAssignments, nextList);
  emitOpsChange();

  if (auth.currentUser && !isFirestoreQuotaExhausted()) {
    try {
      await setDoc(doc(db, OPS_COLLECTIONS.employeeAssignments, clean.id), clean);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${OPS_COLLECTIONS.employeeAssignments}/${clean.id}`);
    }
  }
  return nextList;
}

export async function deleteEmployeeAssignmentRecord(
  assignmentId: string
): Promise<EmployeeAssignmentRecord[]> {
  const nextList = getCachedEmployeeAssignments().filter(a => a.id !== assignmentId);
  writeLocal(OPS_STORAGE_KEYS.employeeAssignments, nextList);
  emitOpsChange();

  if (auth.currentUser && !isFirestoreQuotaExhausted()) {
    try {
      await deleteDoc(doc(db, OPS_COLLECTIONS.employeeAssignments, assignmentId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${OPS_COLLECTIONS.employeeAssignments}/${assignmentId}`);
    }
  }
  return nextList;
}

/**
 * Batch-commits multiple Employee Assignment history records (and any closed predecessor toDate updates)
 * in a single local cache write + chunked Firestore batches (<= 400 ops/batch).
 */
export async function commitEmployeeAssignmentsBatch(
  closedUpdates: Array<{ id: string; toDate: string }>,
  newRecords: EmployeeAssignmentRecord[]
): Promise<EmployeeAssignmentRecord[]> {
  if (closedUpdates.length === 0 && newRecords.length === 0) {
    return getCachedEmployeeAssignments();
  }

  const closedMap = new Map(closedUpdates.map(u => [u.id, u.toDate]));
  const modifiedClosed: EmployeeAssignmentRecord[] = [];
  const nextList = getCachedEmployeeAssignments().map(a => {
    const closeDate = closedMap.get(a.id);
    if (closeDate) {
      const updated = cleanForFirestore({ ...a, toDate: closeDate });
      modifiedClosed.push(updated);
      return updated;
    }
    return a;
  });

  const cleanNewList = newRecords.map(r => cleanForFirestore(r));
  const finalList = [...cleanNewList, ...nextList];
  writeLocal(OPS_STORAGE_KEYS.employeeAssignments, finalList);
  emitOpsChange();

  if (auth.currentUser && !isFirestoreQuotaExhausted()) {
    const ops = [...modifiedClosed, ...cleanNewList];
    const CHUNK_SIZE = 400;
    try {
      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        const chunk = ops.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const rec of chunk) {
          batch.set(doc(db, OPS_COLLECTIONS.employeeAssignments, rec.id), rec);
        }
        await batch.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, OPS_COLLECTIONS.employeeAssignments);
    }
  }
  return finalList;
}

export async function commitEmployeeRateChange(
  closedUpdates: Array<{ id: string; effectiveTo: string }>,
  newRecord: EmployeeRateHistoryRecord
): Promise<EmployeeRateHistoryRecord[]> {
  const closedMap = new Map(closedUpdates.map(u => [u.id, u.effectiveTo]));
  const modifiedClosed: EmployeeRateHistoryRecord[] = [];
  const nextList = getCachedEmployeeRateHistory().map(r => {
    const closeDate = closedMap.get(r.id);
    if (closeDate) {
      const updated = cleanForFirestore({ ...r, effectiveTo: closeDate });
      modifiedClosed.push(updated);
      return updated;
    }
    return r;
  });
  const cleanNew = cleanForFirestore(newRecord);
  const finalList = [cleanNew, ...nextList];
  writeLocal(OPS_STORAGE_KEYS.employeeRateHistory, finalList);
  emitOpsChange();

  if (auth.currentUser && !isFirestoreQuotaExhausted()) {
    try {
      const batch = writeBatch(db);
      for (const closed of modifiedClosed) {
        batch.set(doc(db, OPS_COLLECTIONS.employeeRateHistory, closed.id), closed);
      }
      batch.set(doc(db, OPS_COLLECTIONS.employeeRateHistory, cleanNew.id), cleanNew);
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, OPS_COLLECTIONS.employeeRateHistory);
    }
  }
  return finalList;
}

export async function saveTimesheetRecord(record: TimesheetRecord): Promise<TimesheetRecord[]> {
  return persistDoc(
    OPS_COLLECTIONS.timesheets,
    OPS_STORAGE_KEYS.timesheets,
    record,
    getCachedTimesheets(),
    { markTimesheetSyncStatus: true }
  );
}

/**
 * Batch-saves multiple timesheet records with strict cloud confirmation (<= 400 docs/batch).
 * If offline or write fails, records are tagged syncStatus='unsynced' in local cache (excluded from
 * Payroll & Monthly Invoice!) and OpsCloudSyncError is thrown so UI never falsely reports "saved/approved".
 */
export async function saveTimesheetRecordsBatch(records: TimesheetRecord[]): Promise<TimesheetRecord[]> {
  if (!records || records.length === 0) return getCachedTimesheets();

  const mergeBatchLocal = (list: TimesheetRecord[]): TimesheetRecord[] => {
    const incomingById = new Map<string, TimesheetRecord>(list.map(r => [r.id, r]));
    const existing = getCachedTimesheets();
    const existingIds = new Set(existing.map(x => x.id));
    const merged = existing.map(x => incomingById.get(x.id) || x);
    const brandNew = list.filter(r => !existingIds.has(r.id));
    return [...brandNew, ...merged];
  };

  const writeErr = checkCloudWriteReady('timesheets');
  if (writeErr) {
    const unsyncedList = records.map(r => cleanForFirestore({ ...r, syncStatus: 'unsynced' as const }));
    writeLocal(OPS_STORAGE_KEYS.timesheets, mergeBatchLocal(unsyncedList));
    setOpsSyncError(writeErr.message);
    emitOpsChange();
    throw writeErr;
  }

  const cleanedList = records.map(r => cleanForFirestore({ ...r, syncStatus: 'synced' as const }));
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < cleanedList.length; i += CHUNK_SIZE) {
      const chunk = cleanedList.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const rec of chunk) {
        batch.set(doc(db, OPS_COLLECTIONS.timesheets, rec.id), rec);
      }
      await batch.commit();
    }
    const finalList = mergeBatchLocal(cleanedList);
    writeLocal(OPS_STORAGE_KEYS.timesheets, finalList);
    markOpsSynced();
    emitOpsChange();
    return finalList;
  } catch (err: any) {
    const unsyncedList = records.map(r => cleanForFirestore({ ...r, syncStatus: 'unsynced' as const }));
    writeLocal(OPS_STORAGE_KEYS.timesheets, mergeBatchLocal(unsyncedList));
    handleFirestoreError(err, OperationType.WRITE, OPS_COLLECTIONS.timesheets);
    const syncErr = new OpsCloudSyncError(
      `Not synced — failed to save timesheets: ${err?.message || 'Firestore batch failed.'}`,
      'write_failed'
    );
    setOpsSyncError(syncErr.message);
    emitOpsChange();
    throw syncErr;
  }
}

/**
 * Permanently deletes uninvoiced, unpaid timesheet documents (e.g., orphans from deleted employees)
 * from Firestore (requires Admin delete rule) and local cache. Never deletes invoiced or paid sheets.
 */
export async function deleteTimesheetRecordsBatch(ids: string[]): Promise<number> {
  const uniqueIds = Array.from(new Set((ids || []).filter(Boolean)));
  if (uniqueIds.length === 0) return 0;

  const writeErr = checkCloudWriteReady('timesheets');
  if (writeErr) {
    setOpsSyncError(writeErr.message);
    throw writeErr;
  }

  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.delete(doc(db, OPS_COLLECTIONS.timesheets, id));
      }
      await batch.commit();
    }
    const idSet = new Set(uniqueIds);
    const nextLocal = getCachedTimesheets().filter(t => !idSet.has(t.id));
    writeLocal(OPS_STORAGE_KEYS.timesheets, nextLocal);
    markOpsSynced();
    emitOpsChange();
    return uniqueIds.length;
  } catch (err: any) {
    handleFirestoreError(err, OperationType.DELETE, OPS_COLLECTIONS.timesheets);
    const syncErr = new OpsCloudSyncError(
      `Not synced — failed to delete orphan timesheets (Admin permission required): ${err?.message || 'Firestore delete failed.'}`,
      'write_failed'
    );
    setOpsSyncError(syncErr.message);
    emitOpsChange();
    throw syncErr;
  }
}

/**
 * Best-effort cleanup of a deleted employee's uninvoiced/unpaid timesheets and open-ended assignments.
 * Never deletes invoiced/paid timesheets or bounded historical assignment records.
 */
export async function cleanupDeletedEmployeeOpsData(
  employeeId: string,
  empNo?: string
): Promise<{ deletedTimesheets: number; closedAssignments: number }> {
  let deletedTimesheets = 0;
  let closedAssignments = 0;
  if (!employeeId) return { deletedTimesheets, closedAssignments };

  const normEmpNo = empNo ? String(empNo).trim().toLowerCase() : '';
  const todayISO = new Date().toISOString().slice(0, 10);

  // 1) Local cache cleanup first so UI reflects immediately even before cloud batch finishes
  const cachedSheets = getCachedTimesheets();
  const sheetsToDeleteLocal = new Set<string>();
  const keptSheets = cachedSheets.filter(ts => {
    const matches =
      ts.employeeId === employeeId ||
      (Boolean(normEmpNo) && String(ts.empNo || '').trim().toLowerCase() === normEmpNo);
    const protectedSheet =
      Boolean(ts.isInvoiced) ||
      Boolean(ts.isPaid) ||
      (ts.lines || []).some(l => Boolean(l.invoicedInvoiceId));
    if (matches && !protectedSheet) {
      sheetsToDeleteLocal.add(ts.id);
      return false;
    }
    return true;
  });
  if (sheetsToDeleteLocal.size > 0) {
    writeLocal(OPS_STORAGE_KEYS.timesheets, keptSheets);
  }

  // 2) Targeted Firestore cleanup when signed in
  if (auth.currentUser && !isFirestoreQuotaExhausted()) {
    try {
      const tsSnap = await getDocs(
        query(collection(db, OPS_COLLECTIONS.timesheets), where('employeeId', '==', employeeId), limit(200))
      );
      const deletableIds: string[] = [];
      tsSnap.forEach(d => {
        const data = d.data() as TimesheetRecord;
        const protectedSheet =
          Boolean(data?.isInvoiced) ||
          Boolean(data?.isPaid) ||
          (data?.lines || []).some(l => Boolean(l?.invoicedInvoiceId));
        if (!protectedSheet) deletableIds.push(d.id);
      });
      if (deletableIds.length > 0) {
        const batch = writeBatch(db);
        for (const id of deletableIds.slice(0, 400)) {
          batch.delete(doc(db, OPS_COLLECTIONS.timesheets, id));
        }
        await batch.commit();
        deletedTimesheets = deletableIds.length;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, OPS_COLLECTIONS.timesheets);
    }

    try {
      const asgnSnap = await getDocs(
        query(
          collection(db, OPS_COLLECTIONS.employeeAssignments),
          where('employeeId', '==', employeeId),
          limit(100)
        )
      );
      const updates: Array<{ id: string; toDate: string }> = [];
      asgnSnap.forEach(d => {
        const data = d.data() as EmployeeAssignmentRecord;
        if (!data?.toDate) {
          const from = String(data?.fromDate || '').slice(0, 10);
          updates.push({ id: d.id, toDate: from && todayISO < from ? from : todayISO });
        }
      });
      if (updates.length > 0) {
        await commitEmployeeAssignmentsBatch(updates, []);
        closedAssignments = updates.length;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, OPS_COLLECTIONS.employeeAssignments);
    }
  }

  emitOpsChange();
  return { deletedTimesheets, closedAssignments };
}

export async function saveTimesheetSettings(settings: TimesheetSettings): Promise<TimesheetSettings> {
  const cleaned = cleanForFirestore({ ...DEFAULT_TIMESHEET_SETTINGS, ...settings, id: 'default' as const });
  writeLocal(OPS_STORAGE_KEYS.timesheetSettings, cleaned);
  emitOpsChange();
  if (auth.currentUser && !isFirestoreQuotaExhausted()) {
    try {
      await setDoc(doc(db, OPS_COLLECTIONS.timesheetSettings, 'default'), cleaned);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${OPS_COLLECTIONS.timesheetSettings}/default`);
    }
  }
  return cleaned;
}

export async function loadShiftTemplates(): Promise<ShiftTemplateRecord[]> {
  return fetchCollectionBounded<ShiftTemplateRecord>(
    OPS_COLLECTIONS.shiftTemplates,
    OPS_STORAGE_KEYS.shiftTemplates,
    200
  );
}

export async function saveShiftTemplate(record: ShiftTemplateRecord): Promise<ShiftTemplateRecord[]> {
  return persistDoc(
    OPS_COLLECTIONS.shiftTemplates,
    OPS_STORAGE_KEYS.shiftTemplates,
    record,
    getCachedShiftTemplates()
  );
}

export async function deleteShiftTemplate(templateId: string): Promise<ShiftTemplateRecord[]> {
  const writeErr = checkCloudWriteReady('shift_templates');
  if (writeErr) {
    setOpsSyncError(writeErr.message);
    throw writeErr;
  }
  try {
    await deleteDoc(doc(db, OPS_COLLECTIONS.shiftTemplates, templateId));
    const updated = getCachedShiftTemplates().filter(t => t.id !== templateId);
    writeLocal(OPS_STORAGE_KEYS.shiftTemplates, updated);
    markOpsSynced();
    emitOpsChange();
    return updated;
  } catch (err: any) {
    handleFirestoreError(err, OperationType.DELETE, `${OPS_COLLECTIONS.shiftTemplates}/${templateId}`);
    const syncErr = new OpsCloudSyncError(
      `Not synced — failed to delete shift template: ${err?.message || 'Firestore delete failed.'}`,
      'write_failed'
    );
    setOpsSyncError(syncErr.message);
    throw syncErr;
  }
}

export async function loadOtherCharges(): Promise<OtherChargeRateRecord[]> {
  return fetchCollectionBounded<OtherChargeRateRecord>(
    OPS_COLLECTIONS.otherCharges,
    OPS_STORAGE_KEYS.otherCharges,
    500
  );
}

export async function saveOtherChargeRecord(record: OtherChargeRateRecord): Promise<OtherChargeRateRecord[]> {
  return persistDoc(
    OPS_COLLECTIONS.otherCharges,
    OPS_STORAGE_KEYS.otherCharges,
    record,
    getCachedOtherCharges()
  );
}

export async function deleteOtherChargeRecord(chargeId: string): Promise<OtherChargeRateRecord[]> {
  const writeErr = checkCloudWriteReady('other_charges');
  if (writeErr) {
    setOpsSyncError(writeErr.message);
    throw writeErr;
  }
  try {
    await deleteDoc(doc(db, OPS_COLLECTIONS.otherCharges, chargeId));
    const updated = getCachedOtherCharges().filter(c => c.id !== chargeId);
    writeLocal(OPS_STORAGE_KEYS.otherCharges, updated);
    markOpsSynced();
    emitOpsChange();
    return updated;
  } catch (err: any) {
    handleFirestoreError(err, OperationType.DELETE, `${OPS_COLLECTIONS.otherCharges}/${chargeId}`);
    const syncErr = new OpsCloudSyncError(
      `Not synced — failed to delete other charge: ${err?.message || 'Firestore delete failed.'}`,
      'write_failed'
    );
    setOpsSyncError(syncErr.message);
    throw syncErr;
  }
}

export async function lockOtherChargesForInvoice(
  invoice: MonthlyInvoiceRecord,
  allOtherCharges?: OtherChargeRateRecord[]
): Promise<OtherChargeRateRecord[]> {
  const chargeIds = new Set((invoice.otherChargeLines || []).map(l => l.otherChargeId).filter(Boolean));
  const sourceList = allOtherCharges && allOtherCharges.length > 0 ? allOtherCharges : getCachedOtherCharges();
  if (chargeIds.size === 0) return sourceList;

  for (const c of sourceList) {
    if (!chargeIds.has(c.id)) continue;
    if (c.billedInvoiceId && c.billedInvoiceId !== invoice.id && c.billedPeriodKey === invoice.periodKey) {
      throw new Error(
        `Cannot issue ${invoice.invoiceNo}: "${c.description}" is already billed for ${invoice.periodKey} on ${c.billedInvoiceNo || c.billedInvoiceId}.`
      );
    }
  }

  const writeErr = checkCloudWriteReady('other_charges lock');
  if (writeErr) {
    setOpsSyncError(writeErr.message);
    throw writeErr;
  }

  const now = new Date().toISOString();
  const modified: OtherChargeRateRecord[] = [];
  const nextList = sourceList.map(c => {
    if (!chargeIds.has(c.id)) return c;
    const updated: OtherChargeRateRecord = cleanForFirestore({
      ...c,
      billedInvoiceId: invoice.id,
      billedInvoiceNo: invoice.invoiceNo,
      billedPeriodKey: invoice.periodKey,
      updatedAt: now,
    });
    modified.push(updated);
    return updated;
  });

  if (modified.length === 0) return sourceList;

  try {
    const batch = writeBatch(db);
    for (const c of modified) {
      batch.set(doc(db, OPS_COLLECTIONS.otherCharges, c.id), c);
    }
    await batch.commit();
    writeLocal(OPS_STORAGE_KEYS.otherCharges, nextList);
    markOpsSynced();
    emitOpsChange();
    return nextList;
  } catch (err: any) {
    handleFirestoreError(err, OperationType.WRITE, OPS_COLLECTIONS.otherCharges);
    const syncErr = new OpsCloudSyncError(
      `Not synced — failed to lock other charges: ${err?.message || 'Firestore batch failed.'}`,
      'write_failed'
    );
    setOpsSyncError(syncErr.message);
    throw syncErr;
  }
}

export async function releaseOtherChargesForInvoice(
  invoice: MonthlyInvoiceRecord,
  allOtherCharges?: OtherChargeRateRecord[]
): Promise<OtherChargeRateRecord[]> {
  const sourceList = allOtherCharges && allOtherCharges.length > 0 ? allOtherCharges : getCachedOtherCharges();
  const modified: OtherChargeRateRecord[] = [];
  const now = new Date().toISOString();

  const nextList = sourceList.map(c => {
    if (c.billedInvoiceId !== invoice.id) return c;
    const copy: OtherChargeRateRecord = { ...c, updatedAt: now };
    delete copy.billedInvoiceId;
    delete copy.billedInvoiceNo;
    delete copy.billedPeriodKey;
    const cleaned = cleanForFirestore(copy);
    modified.push(cleaned);
    return cleaned;
  });

  if (modified.length === 0) return sourceList;

  const writeErr = checkCloudWriteReady('other_charges release');
  if (writeErr) {
    setOpsSyncError(writeErr.message);
    throw writeErr;
  }

  try {
    const batch = writeBatch(db);
    for (const c of modified) {
      batch.set(doc(db, OPS_COLLECTIONS.otherCharges, c.id), c);
    }
    await batch.commit();
    writeLocal(OPS_STORAGE_KEYS.otherCharges, nextList);
    markOpsSynced();
    emitOpsChange();
    return nextList;
  } catch (err: any) {
    handleFirestoreError(err, OperationType.WRITE, OPS_COLLECTIONS.otherCharges);
    const syncErr = new OpsCloudSyncError(
      `Not synced — failed to release other charges: ${err?.message || 'Firestore batch failed.'}`,
      'write_failed'
    );
    setOpsSyncError(syncErr.message);
    throw syncErr;
  }
}

export async function savePayrollSettings(settings: PayrollSettings): Promise<PayrollSettings> {
  const cleaned = cleanForFirestore({ ...DEFAULT_PAYROLL_SETTINGS, ...settings, id: 'default' as const });
  writeLocal(OPS_STORAGE_KEYS.payrollSettings, cleaned);
  emitOpsChange();
  if (auth.currentUser && !isFirestoreQuotaExhausted()) {
    try {
      await setDoc(doc(db, OPS_COLLECTIONS.payrollSettings, 'default'), cleaned);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${OPS_COLLECTIONS.payrollSettings}/default`);
    }
  }
  return cleaned;
}

export async function saveMonthlyInvoiceRecord(record: MonthlyInvoiceRecord): Promise<MonthlyInvoiceRecord[]> {
  return persistDoc(
    OPS_COLLECTIONS.monthlyInvoices,
    OPS_STORAGE_KEYS.monthlyInvoices,
    record,
    getCachedMonthlyInvoices()
  );
}

export async function saveMonthlyInvoiceCreditNoteRecord(
  record: MonthlyInvoiceCreditNoteRecord
): Promise<MonthlyInvoiceCreditNoteRecord[]> {
  return persistDoc(
    OPS_COLLECTIONS.monthlyInvoiceCreditNotes,
    OPS_STORAGE_KEYS.monthlyInvoiceCreditNotes,
    record,
    getCachedMonthlyInvoiceCreditNotes()
  );
}

/**
 * Locks every timesheet daily line referenced by an issued Monthly Invoice so
 * it can never be billed twice. Marks parent timesheet isInvoiced = true.
 */
export async function lockTimesheetLinesForInvoice(invoice: MonthlyInvoiceRecord): Promise<TimesheetRecord[]> {
  const refsByTs = new Map<string, Set<string>>();
  for (const line of invoice.lines || []) {
    for (const ref of line.sourceRefs || []) {
      const set = refsByTs.get(ref.timesheetId) || new Set<string>();
      set.add(ref.lineId);
      refsByTs.set(ref.timesheetId, set);
    }
  }
  if (refsByTs.size === 0) return getCachedTimesheets();

  const cached = getCachedTimesheets();
  // Guard against double-invoicing: abort if any referenced line is already locked by a different invoice
  for (const ts of cached) {
    const lineIds = refsByTs.get(ts.id);
    if (!lineIds) continue;
    for (const l of ts.lines || []) {
      if (lineIds.has(l.id) && l.invoicedInvoiceId && l.invoicedInvoiceId !== invoice.id) {
        throw new Error(
          `Cannot issue ${invoice.invoiceNo}: timesheet line ${l.date} (${ts.employeeName}) is already invoiced on ${l.invoicedInvoiceNo || l.invoicedInvoiceId}.`
        );
      }
    }
  }

  const modified: TimesheetRecord[] = [];
  const nextList = cached.map(ts => {
    const lineIds = refsByTs.get(ts.id);
    if (!lineIds) return ts;
    const nextLines = (ts.lines || []).map(l =>
      lineIds.has(l.id)
        ? { ...l, invoicedInvoiceId: invoice.id, invoicedInvoiceNo: invoice.invoiceNo }
        : l
    );
    const updated: TimesheetRecord = cleanForFirestore({
      ...ts,
      lines: nextLines,
      isInvoiced: true,
      invoiceRef: invoice.invoiceNo,
      updatedAt: new Date().toISOString(),
    });
    modified.push(updated);
    return updated;
  });

  const writeErr = checkCloudWriteReady('timesheet invoice lock');
  if (writeErr) {
    setOpsSyncError(writeErr.message);
    throw writeErr;
  }

  try {
    const batch = writeBatch(db);
    for (const ts of modified) {
      batch.set(doc(db, OPS_COLLECTIONS.timesheets, ts.id), cleanForFirestore({ ...ts, syncStatus: 'synced' as const }));
    }
    await batch.commit();
    writeLocal(OPS_STORAGE_KEYS.timesheets, nextList);
    markOpsSynced();
    emitOpsChange();
    return nextList;
  } catch (err: any) {
    handleFirestoreError(err, OperationType.WRITE, OPS_COLLECTIONS.timesheets);
    const syncErr = new OpsCloudSyncError(
      `Not synced — failed to lock timesheet lines: ${err?.message || 'Firestore batch failed.'}`,
      'write_failed'
    );
    setOpsSyncError(syncErr.message);
    throw syncErr;
  }
}

/**
 * Releases every timesheet daily line locked by a cancelled Monthly Invoice.
 * Preserves isInvoiced = true on multi-client timesheets if another line is still billed.
 */
export async function releaseTimesheetLinesForInvoice(invoice: MonthlyInvoiceRecord): Promise<TimesheetRecord[]> {
  const modified: TimesheetRecord[] = [];
  const nextList = getCachedTimesheets().map(ts => {
    const hasMatch = (ts.lines || []).some(l => l.invoicedInvoiceId === invoice.id);
    if (!hasMatch) return ts;
    const nextLines = (ts.lines || []).map(l => {
      if (l.invoicedInvoiceId !== invoice.id) return l;
      const copy = { ...l };
      delete copy.invoicedInvoiceId;
      delete copy.invoicedInvoiceNo;
      return copy;
    });
    const stillHasInvoiced = nextLines.some(l => Boolean(l.invoicedInvoiceId));
    const remainingInvRef = nextLines.find(l => l.invoicedInvoiceNo)?.invoicedInvoiceNo;
    const updated: TimesheetRecord = cleanForFirestore({
      ...ts,
      lines: nextLines,
      isInvoiced: stillHasInvoiced,
      invoiceRef: stillHasInvoiced ? remainingInvRef : undefined,
      syncStatus: 'synced' as const,
      updatedAt: new Date().toISOString(),
    });
    modified.push(updated);
    return updated;
  });

  if (modified.length === 0) return nextList;

  const writeErr = checkCloudWriteReady('timesheet invoice release');
  if (writeErr) {
    setOpsSyncError(writeErr.message);
    throw writeErr;
  }

  try {
    const batch = writeBatch(db);
    for (const ts of modified) {
      batch.set(doc(db, OPS_COLLECTIONS.timesheets, ts.id), ts);
    }
    await batch.commit();
    writeLocal(OPS_STORAGE_KEYS.timesheets, nextList);
    markOpsSynced();
    emitOpsChange();
    return nextList;
  } catch (err: any) {
    handleFirestoreError(err, OperationType.WRITE, OPS_COLLECTIONS.timesheets);
    const syncErr = new OpsCloudSyncError(
      `Not synced — failed to release timesheet lines: ${err?.message || 'Firestore batch failed.'}`,
      'write_failed'
    );
    setOpsSyncError(syncErr.message);
    throw syncErr;
  }
}

/**
 * Links a ClientRecord to an existing AccCustomer (matching by ID, CR number, or normalized name)
 * or creates a new AccCustomer record only if no matching customer exists.
 * Never creates duplicate AR customer accounts.
 */
export async function linkOrCreateAccCustomerForClient(
  client: ClientRecord,
  existingCustomers: AccCustomer[],
  actorName: string,
  receivableAccountId: string = 'acc_1122'
): Promise<{ customer: AccCustomer; created: boolean }> {
  const matched = findMatchingAccCustomer(client, existingCustomers);
  if (matched) {
    return { customer: matched, created: false };
  }

  const now = new Date().toISOString();
  const usedCodes = new Set(existingCustomers.map(c => c.code.toUpperCase()));
  let idx = existingCustomers.length + 1;
  let code = `CUST-${String(idx).padStart(3, '0')}`;
  while (usedCodes.has(code)) {
    idx += 1;
    code = `CUST-${String(idx).padStart(3, '0')}`;
  }

  const id = `cust_${client.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const customer: AccCustomer = cleanForFirestore({
    id,
    code,
    nameEn: client.name.trim(),
    crNumber: client.crNumber?.trim() || undefined,
    contactPerson: client.contactPerson?.trim() || undefined,
    email: client.email?.trim() || undefined,
    phone: client.phone?.trim() || undefined,
    address: client.billingAddress?.trim() || undefined,
    paymentTermsDays: Math.max(0, Math.min(365, Math.trunc(Number(client.paymentTermsDays || 30)))),
    creditLimitQAR: roundMoney2(0),
    receivableAccountId,
    active: client.status === 'Active',
    notes: `Linked from Client/Contractor Register (${client.code})`,
    createdAt: now,
    createdBy: actorName,
    updatedAt: now,
    updatedBy: actorName,
  });

  if (auth.currentUser && !isFirestoreQuotaExhausted()) {
    try {
      await setDoc(doc(db, 'acc_customers', customer.id), customer);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `acc_customers/${customer.id}`);
    }
  }
  return { customer, created: true };
}
