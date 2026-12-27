/**
 * Cloud-confirmed Firestore service + live onSnapshot subscriptions for:
 * - project_cost_categories
 * - project_costs
 * - project_contracts
 * - legal_recovery_cases
 * - legal_recovery_templates
 * - legal_recovery_settings
 *
 * Also exposes live read-only subscriptions to AP bills/payments/profiles
 * and monthly invoices/credit notes so Supplier Register, P&L, and Legal Recovery
 * update immediately without manual refresh.
 */
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, isFirestoreQuotaExhausted } from '../firebase';
import type { AccApBill, AccApPayment, AccArInvoice, AccArReceipt, AccBudget, AccCustomer, AccVendorProfile } from './accounting/accountingTypes';
import type { MonthlyInvoiceCreditNoteRecord, MonthlyInvoiceRecord } from '../types/operationsTypes';
import type {
  InvoiceTrackerEntryRecord,
  LegalRecoveryCaseRecord,
  LegalRecoverySettings,
  ProjectContractTermsRecord,
  ProjectCostCategoryRecord,
  ProjectCostRecord,
  ProjectFinanceBackupSnapshot,
  RecoveryLetterTemplateRecord,
} from '../types/projectFinanceTypes';
import { buildDefaultProjectCostCategories } from '../utils/projectCostEngine';
import { buildDefaultRecoveryTemplates, DEFAULT_LEGAL_RECOVERY_SETTINGS } from '../utils/legalRecoveryEngine';
import { markOpsSynced, OpsCloudSyncError, setOpsSyncError } from './operationsLiveSync';

export const PF_COLLECTIONS = {
  costCategories: 'project_cost_categories',
  costs: 'project_costs',
  contracts: 'project_contracts',
  recoveryCases: 'legal_recovery_cases',
  recoveryTemplates: 'legal_recovery_templates',
  recoverySettings: 'legal_recovery_settings',
  invoiceTracker: 'invoice_tracker_entries',
} as const;

export const PF_STORAGE_KEYS = {
  costCategories: 'anupom_pf_cost_categories_v1',
  costs: 'anupom_pf_costs_v1',
  contracts: 'anupom_pf_contracts_v1',
  recoveryCases: 'anupom_pf_recovery_cases_v1',
  recoveryTemplates: 'anupom_pf_recovery_templates_v1',
  recoverySettings: 'anupom_pf_recovery_settings_v1',
  invoiceTracker: 'anupom_pf_invoice_tracker_v1',
} as const;

function cleanForFirestore<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(item => cleanForFirestore(item)) as unknown as T;
  if (typeof obj === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj as Record<string, any>)) {
      if (v !== undefined) out[k] = cleanForFirestore(v);
    }
    return out as T;
  }
  return obj;
}

function assertCloudReady(actionLabel: string): void {
  if (!auth.currentUser) {
    const err = new OpsCloudSyncError(`Not synced — sign in required to ${actionLabel}.`, 'unauthenticated');
    setOpsSyncError(err.message);
    throw err;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const err = new OpsCloudSyncError(`Not synced — offline, could not ${actionLabel}.`, 'offline');
    setOpsSyncError(err.message);
    throw err;
  }
  if (isFirestoreQuotaExhausted()) {
    const err = new OpsCloudSyncError(`Not synced — Firestore quota paused, could not ${actionLabel}.`, 'quota');
    setOpsSyncError(err.message);
    throw err;
  }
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
    // ignore quota errors
  }
}

// ============================================================================
// BACKUP SNAPSHOT COVERAGE
// ============================================================================

export function exportProjectFinanceBackupSnapshot(): ProjectFinanceBackupSnapshot {
  return {
    projectCostCategories: readLocal<ProjectCostCategoryRecord[]>(PF_STORAGE_KEYS.costCategories, buildDefaultProjectCostCategories()),
    projectCosts: readLocal<ProjectCostRecord[]>(PF_STORAGE_KEYS.costs, []),
    projectContracts: readLocal<ProjectContractTermsRecord[]>(PF_STORAGE_KEYS.contracts, []),
    legalRecoveryCases: readLocal<LegalRecoveryCaseRecord[]>(PF_STORAGE_KEYS.recoveryCases, []),
    legalRecoveryTemplates: readLocal<RecoveryLetterTemplateRecord[]>(PF_STORAGE_KEYS.recoveryTemplates, buildDefaultRecoveryTemplates()),
    legalRecoverySettings: readLocal<LegalRecoverySettings>(PF_STORAGE_KEYS.recoverySettings, DEFAULT_LEGAL_RECOVERY_SETTINGS),
    invoiceTrackerEntries: readLocal<InvoiceTrackerEntryRecord[]>(PF_STORAGE_KEYS.invoiceTracker, []),
  };
}

export function importProjectFinanceBackupSnapshot(data: Partial<ProjectFinanceBackupSnapshot> | null | undefined): void {
  if (!data || typeof data !== 'object') return;
  if (Array.isArray(data.projectCostCategories)) writeLocal(PF_STORAGE_KEYS.costCategories, data.projectCostCategories);
  if (Array.isArray(data.projectCosts)) writeLocal(PF_STORAGE_KEYS.costs, data.projectCosts);
  if (Array.isArray(data.projectContracts)) writeLocal(PF_STORAGE_KEYS.contracts, data.projectContracts);
  if (Array.isArray(data.legalRecoveryCases)) writeLocal(PF_STORAGE_KEYS.recoveryCases, data.legalRecoveryCases);
  if (Array.isArray(data.legalRecoveryTemplates)) writeLocal(PF_STORAGE_KEYS.recoveryTemplates, data.legalRecoveryTemplates);
  if (data.legalRecoverySettings && typeof data.legalRecoverySettings === 'object') {
    writeLocal(PF_STORAGE_KEYS.recoverySettings, { ...DEFAULT_LEGAL_RECOVERY_SETTINGS, ...data.legalRecoverySettings, id: 'default' });
  }
  if (Array.isArray(data.invoiceTrackerEntries)) writeLocal(PF_STORAGE_KEYS.invoiceTracker, data.invoiceTrackerEntries);
}

// ============================================================================
// CLOUD-CONFIRMED WRITES
// ============================================================================

export async function saveProjectCostCategory(cat: ProjectCostCategoryRecord): Promise<void> {
  assertCloudReady('save cost category');
  try {
    await setDoc(doc(db, PF_COLLECTIONS.costCategories, cat.id), cleanForFirestore(cat));
    markOpsSynced();
  } catch (err: any) {
    const msg = `Not synced — failed saving cost category: ${err?.message || 'write error'}`;
    setOpsSyncError(msg);
    throw new OpsCloudSyncError(msg, 'write_failed');
  }
}

export async function deleteProjectCostCategory(categoryId: string): Promise<void> {
  assertCloudReady('delete cost category');
  try {
    await deleteDoc(doc(db, PF_COLLECTIONS.costCategories, categoryId));
    markOpsSynced();
  } catch (err: any) {
    const msg = `Not synced — failed deleting cost category: ${err?.message || 'write error'}`;
    setOpsSyncError(msg);
    throw new OpsCloudSyncError(msg, 'write_failed');
  }
}

export async function saveProjectCost(cost: ProjectCostRecord): Promise<void> {
  assertCloudReady('save project cost');
  try {
    await setDoc(doc(db, PF_COLLECTIONS.costs, cost.id), cleanForFirestore(cost));
    markOpsSynced();
  } catch (err: any) {
    const msg = `Not synced — failed saving project cost: ${err?.message || 'write error'}`;
    setOpsSyncError(msg);
    throw new OpsCloudSyncError(msg, 'write_failed');
  }
}

export async function saveProjectCostsBatch(costs: ProjectCostRecord[]): Promise<void> {
  if (costs.length === 0) return;
  assertCloudReady('save project costs batch');
  try {
    const chunkSize = 400;
    for (let i = 0; i < costs.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const c of costs.slice(i, i + chunkSize)) {
        batch.set(doc(db, PF_COLLECTIONS.costs, c.id), cleanForFirestore(c));
      }
      await batch.commit();
    }
    markOpsSynced();
  } catch (err: any) {
    const msg = `Not synced — failed saving project costs: ${err?.message || 'batch error'}`;
    setOpsSyncError(msg);
    throw new OpsCloudSyncError(msg, 'write_failed');
  }
}

export async function deleteProjectCost(costId: string): Promise<void> {
  assertCloudReady('delete project cost');
  try {
    await deleteDoc(doc(db, PF_COLLECTIONS.costs, costId));
    markOpsSynced();
  } catch (err: any) {
    const msg = `Not synced — failed deleting project cost: ${err?.message || 'write error'}`;
    setOpsSyncError(msg);
    throw new OpsCloudSyncError(msg, 'write_failed');
  }
}

export async function saveProjectContractTerms(contract: ProjectContractTermsRecord): Promise<void> {
  assertCloudReady('save contract terms');
  try {
    await setDoc(doc(db, PF_COLLECTIONS.contracts, contract.id), cleanForFirestore(contract));
    markOpsSynced();
  } catch (err: any) {
    const msg = `Not synced — failed saving contract terms: ${err?.message || 'write error'}`;
    setOpsSyncError(msg);
    throw new OpsCloudSyncError(msg, 'write_failed');
  }
}

export async function saveLegalRecoveryCase(record: LegalRecoveryCaseRecord): Promise<void> {
  assertCloudReady('save recovery case');
  try {
    await setDoc(doc(db, PF_COLLECTIONS.recoveryCases, record.id), cleanForFirestore(record));
    markOpsSynced();
  } catch (err: any) {
    const msg = `Not synced — failed saving recovery case: ${err?.message || 'write error'}`;
    setOpsSyncError(msg);
    throw new OpsCloudSyncError(msg, 'write_failed');
  }
}

export async function saveRecoveryLetterTemplate(tpl: RecoveryLetterTemplateRecord): Promise<void> {
  assertCloudReady('save letter template');
  try {
    await setDoc(doc(db, PF_COLLECTIONS.recoveryTemplates, tpl.id), cleanForFirestore(tpl));
    markOpsSynced();
  } catch (err: any) {
    const msg = `Not synced — failed saving letter template: ${err?.message || 'write error'}`;
    setOpsSyncError(msg);
    throw new OpsCloudSyncError(msg, 'write_failed');
  }
}

export async function saveLegalRecoverySettings(settings: LegalRecoverySettings): Promise<void> {
  assertCloudReady('save legal recovery settings');
  try {
    await setDoc(doc(db, PF_COLLECTIONS.recoverySettings, 'default'), cleanForFirestore({ ...settings, id: 'default' }));
    markOpsSynced();
  } catch (err: any) {
    const msg = `Not synced — failed saving legal recovery settings: ${err?.message || 'write error'}`;
    setOpsSyncError(msg);
    throw new OpsCloudSyncError(msg, 'write_failed');
  }
}

export async function saveInvoiceTrackerEntry(entry: InvoiceTrackerEntryRecord): Promise<void> {
  assertCloudReady('save invoice tracker entry');
  try {
    await setDoc(doc(db, PF_COLLECTIONS.invoiceTracker, entry.id), cleanForFirestore(entry));
    markOpsSynced();
  } catch (err: any) {
    const msg = `Not synced — failed saving invoice tracker entry: ${err?.message || 'write error'}`;
    setOpsSyncError(msg);
    throw new OpsCloudSyncError(msg, 'write_failed');
  }
}

// ============================================================================
// LIVE FIRESTORE SUBSCRIPTIONS
// ============================================================================

function subCol<T>(
  colName: string,
  storageKey: string | null,
  onData: (rows: T[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!auth.currentUser || isFirestoreQuotaExhausted()) {
    return () => {};
  }
  return onSnapshot(
    query(collection(db, colName), orderBy(documentId())),
    snap => {
      const rows = snap.docs.map(d => ({ ...(d.data() as T), id: (d.data() as any)?.id || d.id }));
      if (storageKey) writeLocal(storageKey, rows);
      onData(rows);
    },
    err => {
      const syncErr = new OpsCloudSyncError(`Not synced — ${colName}: ${err?.message || 'listener failed'}`, 'write_failed');
      setOpsSyncError(syncErr.message);
      onError?.(syncErr);
    }
  );
}

export const subscribeProjectCostCategories = (
  onData: (rows: ProjectCostCategoryRecord[]) => void,
  onError?: (err: Error) => void
) =>
  subCol<ProjectCostCategoryRecord>(
    PF_COLLECTIONS.costCategories,
    PF_STORAGE_KEYS.costCategories,
    rows => {
      const list = rows.length > 0 ? rows.sort((a, b) => a.sortOrder - b.sortOrder) : buildDefaultProjectCostCategories();
      onData(list);
    },
    onError
  );

export const subscribeProjectCosts = (
  onData: (rows: ProjectCostRecord[]) => void,
  onError?: (err: Error) => void
) =>
  subCol<ProjectCostRecord>(
    PF_COLLECTIONS.costs,
    PF_STORAGE_KEYS.costs,
    rows => onData(rows.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))),
    onError
  );

export const subscribeProjectContracts = (
  onData: (rows: ProjectContractTermsRecord[]) => void,
  onError?: (err: Error) => void
) =>
  subCol<ProjectContractTermsRecord>(
    PF_COLLECTIONS.contracts,
    PF_STORAGE_KEYS.contracts,
    rows => onData(rows.sort((a, b) => a.projectName.localeCompare(b.projectName))),
    onError
  );

export const subscribeLegalRecoveryCases = (
  onData: (rows: LegalRecoveryCaseRecord[]) => void,
  onError?: (err: Error) => void
) =>
  subCol<LegalRecoveryCaseRecord>(
    PF_COLLECTIONS.recoveryCases,
    PF_STORAGE_KEYS.recoveryCases,
    rows => onData(rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate))),
    onError
  );

export const subscribeRecoveryLetterTemplates = (
  onData: (rows: RecoveryLetterTemplateRecord[]) => void,
  onError?: (err: Error) => void
) =>
  subCol<RecoveryLetterTemplateRecord>(
    PF_COLLECTIONS.recoveryTemplates,
    PF_STORAGE_KEYS.recoveryTemplates,
    rows => onData(rows.length > 0 ? rows : buildDefaultRecoveryTemplates()),
    onError
  );

export function subscribeLegalRecoverySettings(
  onData: (settings: LegalRecoverySettings) => void,
  onError?: (err: Error) => void
): () => void {
  if (!auth.currentUser || isFirestoreQuotaExhausted()) return () => {};
  return onSnapshot(
    doc(db, PF_COLLECTIONS.recoverySettings, 'default'),
    snap => {
      const merged: LegalRecoverySettings = snap.exists()
        ? { ...DEFAULT_LEGAL_RECOVERY_SETTINGS, ...(snap.data() as Partial<LegalRecoverySettings>), id: 'default' }
        : DEFAULT_LEGAL_RECOVERY_SETTINGS;
      writeLocal(PF_STORAGE_KEYS.recoverySettings, merged);
      onData(merged);
    },
    err => {
      setOpsSyncError(`Not synced — legal_recovery_settings: ${err?.message || 'listener failed'}`);
      onError?.(err);
    }
  );
}

// Live read-only subscriptions to existing AP & Invoice collections
export const subscribeApBillsLive = (
  onData: (rows: AccApBill[]) => void,
  onError?: (err: Error) => void
) => subCol<AccApBill>('acc_ap_bills', null, onData, onError);

export const subscribeApPaymentsLive = (
  onData: (rows: AccApPayment[]) => void,
  onError?: (err: Error) => void
) => subCol<AccApPayment>('acc_ap_payments', null, onData, onError);

export const subscribeVendorProfilesLive = (
  onData: (rows: AccVendorProfile[]) => void,
  onError?: (err: Error) => void
) => subCol<AccVendorProfile>('acc_vendor_profiles', null, onData, onError);

export const subscribeMonthlyInvoicesAllLive = (
  onData: (rows: MonthlyInvoiceRecord[]) => void,
  onError?: (err: Error) => void
) => subCol<MonthlyInvoiceRecord>('monthly_invoices', null, onData, onError);

export const subscribeMonthlyCreditNotesLive = (
  onData: (rows: MonthlyInvoiceCreditNoteRecord[]) => void,
  onError?: (err: Error) => void
) => subCol<MonthlyInvoiceCreditNoteRecord>('monthly_invoice_credit_notes', null, onData, onError);

export const subscribeInvoiceTrackerEntries = (
  onData: (rows: InvoiceTrackerEntryRecord[]) => void,
  onError?: (err: Error) => void
) => subCol<InvoiceTrackerEntryRecord>(PF_COLLECTIONS.invoiceTracker, PF_STORAGE_KEYS.invoiceTracker, onData, onError);

export const subscribeAccCustomersLive = (
  onData: (rows: AccCustomer[]) => void,
  onError?: (err: Error) => void
) => subCol<AccCustomer>('acc_customers', null, onData, onError);

export const subscribeArInvoicesLive = (
  onData: (rows: AccArInvoice[]) => void,
  onError?: (err: Error) => void
) => subCol<AccArInvoice>('acc_ar_invoices', null, onData, onError);

export const subscribeArReceiptsLive = (
  onData: (rows: AccArReceipt[]) => void,
  onError?: (err: Error) => void
) => subCol<AccArReceipt>('acc_ar_receipts', null, onData, onError);

export const subscribeAccBudgetsLive = (
  onData: (rows: AccBudget[]) => void,
  onError?: (err: Error) => void
) => subCol<AccBudget>('acc_budgets', null, onData, onError);
