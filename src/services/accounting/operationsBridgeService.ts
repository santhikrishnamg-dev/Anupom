import {
  collection,
  doc,
  getDoc,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  cleanForFirestore,
  db,
  isFirestoreQuotaExhausted,
} from '../../firebase';
import {
  CompanyAsset,
  CompanyProfile,
  FleetAccidentCase,
  FleetFine,
  FleetFuelEntry,
  FleetMaintenanceRecord,
  FleetPartReplacement,
  FleetServiceRecord,
  InventoryItem,
  ItemIssuanceRecord,
} from '../../types';
import { getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import { addAuditLogToBatch } from './accountingAuditService';
import {
  createFiscalYearWithPeriods,
  fetchAccountingSettings,
  fetchFiscalYears,
  fetchPeriods,
} from './accountingSettingsService';
import {
  AccAccount,
  AccActor,
  AccBalance,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccSettings,
  AccSourcePosting,
} from './accountingTypes';
import { normalizeToIsoDate } from './arService';
import { fetchSourcePostings } from './bankingService';
import { fetchChartOfAccounts, seedDefaultIfrsCoa } from './coaService';
import { fetchJournals } from './journalService';
import { assertModuleMappingsValid } from './mappingHealthService';
import { computeAccountBalanceNormal, findPeriodForDate } from './payrollAccountingService';
import { JournalLineInput, postToLedger } from './postingEngine';

const SOURCE_POSTINGS_COL = 'acc_source_postings';
const INVENTORY_ITEMS_COL = 'inventory_items';
const ITEM_ISSUANCES_COL = 'item_issuances';
const FLEET_SERVICE_COL = 'fleet_service_records';
const FLEET_MAINT_COL = 'fleet_maintenance_records';
const FLEET_PARTS_COL = 'fleet_part_replacements';
const FLEET_ACCIDENTS_COL = 'fleet_accident_cases';
const FLEET_FINES_COL = 'fleet_fines';
const FLEET_FUEL_COL = 'fleet_fuel_entries';

export const ACCOUNTING_OPERATIONS_SYNCED_EVENT = 'anupom-acc-operations-synced';

export function emitAccountingOperationsSyncedEvent(detail?: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(ACCOUNTING_OPERATIONS_SYNCED_EVENT, { detail }));
  } catch {
    // Ignore non-browser environments
  }
}

function isIgnoredDoc(docId: string, raw: unknown): boolean {
  if (!docId || docId.startsWith('_health_probe_')) return true;
  if (!raw || typeof raw !== 'object') return true;
  const r = raw as Record<string, unknown>;
  return r._deleted === true || r.probe === true;
}

function unwrapDocRecord<T>(raw: unknown): T | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.record && typeof r.record === 'object') return r.record as T;
  return raw as T;
}

function sanitizeOpsDocId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (cleaned.length >= 3) return cleaned.slice(0, 118);
  return `op_${cleaned || Date.now()}`.slice(0, 118);
}

function stripReEntrySuffix(sourceId: string): string {
  return String(sourceId || '').replace(/_r\d+$/, '');
}

export function allocateOpsSourceId(
  existingPostings: AccSourcePosting[],
  sourceType: AccSourcePosting['sourceType'],
  baseSourceId: string,
  journals: AccJournalVoucher[] = []
): string {
  const activeMap = getActiveSourcePostingsMap(existingPostings, journals);
  if (!activeMap.has(`${sourceType}::${baseSourceId}`)) {
    const usedAll = new Set(
      existingPostings
        .filter(p => p.sourceType === sourceType)
        .map(p => p.sourceId)
    );
    if (!usedAll.has(baseSourceId)) return baseSourceId;
    let attempt = 2;
    while (usedAll.has(`${baseSourceId}_r${attempt}`)) attempt += 1;
    return `${baseSourceId}_r${attempt}`;
  }
  const used = new Set(
    existingPostings
      .filter(p => p.sourceType === sourceType)
      .map(p => p.sourceId)
  );
  let attempt = 2;
  while (used.has(`${baseSourceId}_r${attempt}`)) attempt += 1;
  return `${baseSourceId}_r${attempt}`;
}

export function getActiveSourcePostingsMap(
  sourcePostings: AccSourcePosting[],
  journals: AccJournalVoucher[]
): Map<string, AccSourcePosting> {
  const reversedIds = new Set(
    (journals || []).filter(j => j.status === 'Reversed' || Boolean(j.reversedByJournalId)).map(j => j.id)
  );
  const map = new Map<string, AccSourcePosting>();

  const ordered = [...(sourcePostings || [])].sort((a, b) =>
    (b.postedAt || '').localeCompare(a.postedAt || '')
  );

  ordered.forEach(p => {
    if (!p || reversedIds.has(p.journalId)) return;
    const baseId = stripReEntrySuffix(p.sourceId);
    const key = `${p.sourceType}::${baseId}`;
    if (!map.has(key)) map.set(key, p);
    if (Array.isArray(p.coveredSourceIds)) {
      p.coveredSourceIds.forEach(cid => {
        const cleanCid = stripReEntrySuffix(String(cid || '').trim());
        if (!cleanCid) return;
        const cKey = `${p.sourceType}::${cleanCid}`;
        if (!map.has(cKey)) map.set(cKey, p);
      });
    }
  });

  return map;
}

export interface FleetReadOnlyBundle {
  serviceRecords: FleetServiceRecord[];
  maintenanceRecords: FleetMaintenanceRecord[];
  partReplacements: FleetPartReplacement[];
  accidentCases: FleetAccidentCase[];
  fines: FleetFine[];
  fuelEntries: FleetFuelEntry[];
}

export async function fetchReadOnlyInventoryItems(
  hrFallback: InventoryItem[] = []
): Promise<InventoryItem[]> {
  const map = new Map<string, InventoryItem>();
  (hrFallback || []).forEach(item => {
    if (item?.id) map.set(item.id, item);
  });
  if (!isFirestoreQuotaExhausted()) {
    try {
      const snap = await getDocs(collection(db, INVENTORY_ITEMS_COL));
      snap.docs.forEach(d => {
        if (isIgnoredDoc(d.id, d.data())) return;
        const rec = unwrapDocRecord<InventoryItem>(d.data());
        if (rec) {
          const id = rec.id || d.id;
          map.set(id, { ...rec, id });
        }
      });
    } catch {
      try {
        const ledgerSnap = await getDoc(doc(db, 'hrm_central_store', 'company_ledger'));
        if (ledgerSnap.exists()) {
          const data = ledgerSnap.data() as { inventoryItems?: InventoryItem[] };
          (data.inventoryItems || []).forEach(item => {
            if (item?.id && !map.has(item.id)) map.set(item.id, item);
          });
        }
      } catch {
        // Fallback to HRContext state
      }
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    String(a.itemCode || '').localeCompare(String(b.itemCode || ''))
  );
}

export async function fetchReadOnlyItemIssuances(
  hrFallback: ItemIssuanceRecord[] = []
): Promise<ItemIssuanceRecord[]> {
  const map = new Map<string, ItemIssuanceRecord>();
  (hrFallback || []).forEach(item => {
    if (item?.id) map.set(item.id, item);
  });
  if (!isFirestoreQuotaExhausted()) {
    try {
      const snap = await getDocs(collection(db, ITEM_ISSUANCES_COL));
      snap.docs.forEach(d => {
        if (isIgnoredDoc(d.id, d.data())) return;
        const rec = unwrapDocRecord<ItemIssuanceRecord>(d.data());
        if (rec) {
          const id = rec.id || d.id;
          map.set(id, { ...rec, id });
        }
      });
    } catch {
      try {
        const ledgerSnap = await getDoc(doc(db, 'hrm_central_store', 'company_ledger'));
        if (ledgerSnap.exists()) {
          const data = ledgerSnap.data() as { itemIssuances?: ItemIssuanceRecord[] };
          (data.itemIssuances || []).forEach(item => {
            if (item?.id && !map.has(item.id)) map.set(item.id, item);
          });
        }
      } catch {
        // Fallback to HRContext state
      }
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    String(b.issueDate || '').localeCompare(String(a.issueDate || ''))
  );
}

async function fetchCollectionWithFallback<T extends { id: string }>(
  colName: string,
  hrFallback: T[]
): Promise<T[]> {
  const map = new Map<string, T>();
  (hrFallback || []).forEach(item => {
    if (item?.id) map.set(item.id, item);
  });
  if (!isFirestoreQuotaExhausted()) {
    try {
      const snap = await getDocs(collection(db, colName));
      snap.docs.forEach(d => {
        if (isIgnoredDoc(d.id, d.data())) return;
        const rec = unwrapDocRecord<T>(d.data());
        if (rec) {
          const id = rec.id || d.id;
          map.set(id, { ...rec, id });
        }
      });
    } catch {
      // Caller will also merge fleet_management_store bundle if needed
    }
  }
  return Array.from(map.values());
}

export async function fetchReadOnlyFleetBundle(
  hrFallback: Partial<FleetReadOnlyBundle> = {}
): Promise<FleetReadOnlyBundle> {
  const [svc, mnt, prt, acc, fin, fuel] = await Promise.all([
    fetchCollectionWithFallback(FLEET_SERVICE_COL, hrFallback.serviceRecords || []),
    fetchCollectionWithFallback(FLEET_MAINT_COL, hrFallback.maintenanceRecords || []),
    fetchCollectionWithFallback(FLEET_PARTS_COL, hrFallback.partReplacements || []),
    fetchCollectionWithFallback(FLEET_ACCIDENTS_COL, hrFallback.accidentCases || []),
    fetchCollectionWithFallback(FLEET_FINES_COL, hrFallback.fines || []),
    fetchCollectionWithFallback(FLEET_FUEL_COL, hrFallback.fuelEntries || []),
  ]);

  let storeData: Partial<Record<string, unknown>> | null = null;
  if (!isFirestoreQuotaExhausted()) {
    try {
      const storeSnap = await getDoc(doc(db, 'hrm_central_store', 'fleet_management_store'));
      if (storeSnap.exists()) {
        storeData = storeSnap.data() as Record<string, unknown>;
      }
    } catch {
      // Ignore if inaccessible
    }
  }

  const mergeArr = <T extends { id: string }>(primary: T[], extra?: unknown): T[] => {
    const m = new Map<string, T>();
    primary.forEach(x => {
      if (x?.id) m.set(x.id, x);
    });
    if (Array.isArray(extra)) {
      extra.forEach((raw: unknown) => {
        const x = raw as T | undefined;
        if (x?.id && !m.has(x.id)) m.set(x.id, x);
      });
    }
    return Array.from(m.values());
  };

  return {
    serviceRecords: mergeArr(svc, storeData?.fleetServiceRecords).sort((a, b) =>
      String(b.outDate || b.scheduledDate || '').localeCompare(String(a.outDate || a.scheduledDate || ''))
    ),
    maintenanceRecords: mergeArr(mnt, storeData?.fleetMaintenanceRecords).sort((a, b) =>
      String(b.date || '').localeCompare(String(a.date || ''))
    ),
    partReplacements: mergeArr(prt, storeData?.fleetPartReplacements).sort((a, b) =>
      String(b.replacementDate || '').localeCompare(String(a.replacementDate || ''))
    ),
    accidentCases: mergeArr(acc, storeData?.fleetAccidentCases).sort((a, b) =>
      String(b.dateTime || '').localeCompare(String(a.dateTime || ''))
    ),
    fines: mergeArr(fin, storeData?.fleetFines).sort((a, b) =>
      String(b.date || '').localeCompare(String(a.date || ''))
    ),
    fuelEntries: mergeArr(fuel, storeData?.fleetFuelEntries).sort((a, b) =>
      String(b.date || '').localeCompare(String(a.date || ''))
    ),
  };
}

function assertPeriodWritable(fiscalYear: AccFiscalYear, period: AccPeriod): void {
  if (fiscalYear.status !== 'Open') {
    throw new Error(`Fiscal year ${fiscalYear.code} is ${fiscalYear.status} and cannot accept postings.`);
  }
  if (period.status === 'Hard-close') {
    throw new Error(`Accounting period ${period.label} is Hard-closed and cannot accept postings.`);
  }
}

function resolveVehicleCostCentre(
  vehicleId: string,
  assets: CompanyAsset[],
  fallback = 'General Fleet'
): string {
  const asset = (assets || []).find(a => a.id === vehicleId || a.assetCode === vehicleId);
  const cc = (asset?.costCenter || asset?.project || asset?.department || asset?.storageLocation || '').trim();
  return cc || fallback;
}

function resolveVehicleLabel(vehicleId: string, assets: CompanyAsset[]): string {
  const asset = (assets || []).find(a => a.id === vehicleId || a.assetCode === vehicleId);
  if (!asset) return vehicleId;
  return asset.plateNumber ? `${asset.plateNumber} (${asset.name})` : `${asset.assetCode} — ${asset.name}`;
}

export function resolvePeriodOrFallback(
  targetDateISO: string,
  fiscalYears: AccFiscalYear[],
  periods: AccPeriod[]
): { postingDate: string; fiscalYear: AccFiscalYear; period: AccPeriod } {
  const normalized = normalizeToIsoDate(targetDateISO, getQatarTodayISO());
  const direct = findPeriodForDate(normalized, fiscalYears, periods);
  if (direct && direct.fiscalYear.status === 'Open' && direct.period.status !== 'Hard-close') {
    return { postingDate: normalized, fiscalYear: direct.fiscalYear, period: direct.period };
  }
  const today = getQatarTodayISO();
  const todayFp = findPeriodForDate(today, fiscalYears, periods);
  if (todayFp && todayFp.fiscalYear.status === 'Open' && todayFp.period.status !== 'Hard-close') {
    return { postingDate: today, fiscalYear: todayFp.fiscalYear, period: todayFp.period };
  }
  const openFy = fiscalYears.find(f => f.status === 'Open');
  const openPeriod = openFy
    ? periods.find(p => p.fiscalYearId === openFy.id && p.status === 'Open') ||
      periods.find(p => p.fiscalYearId === openFy.id && p.status !== 'Hard-close')
    : undefined;
  if (openFy && openPeriod) {
    return { postingDate: openPeriod.endDate || today, fiscalYear: openFy, period: openPeriod };
  }
  throw new Error('No Open accounting period is available for operational GL posting.');
}

// ============================================================================
// 1. INVENTORY RESTOCK / INITIAL VALUATION (Dr 1141 / Cr Bank, Cash, AP, Equity)
// ============================================================================

export async function postInventoryRestockToGl(params: {
  item: InventoryItem;
  amountQAR?: number;
  creditAccountId: string;
  postingDate: string;
  mode?: 'valuation' | 'restock';
  costCentre?: string;
  referenceNo?: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  accounts: AccAccount[];
  settings: AccSettings;
  existingPostings: AccSourcePosting[];
  journals: AccJournalVoucher[];
  actor: AccActor;
}): Promise<AccSourcePosting> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  assertPeriodWritable(params.fiscalYear, params.period);

  const defaultVal = roundQAR(
    Number(params.item.totalStockValueQAR ?? Number(params.item.balanceStock || 0) * Number(params.item.unitPriceQAR || 0))
  );
  const amountQAR = roundQAR(params.amountQAR ?? defaultVal);
  if (amountQAR <= 0) {
    throw new Error(`Inventory item "${params.item.name}" has zero stock value to post.`);
  }

  const inventoryAccId = params.settings.defaultMappings.inventoryAccountId || 'acc_1141';
  await assertModuleMappingsValid({
    modules: ['operations'],
    settings: params.settings,
    accounts: params.accounts,
    extraChecks: [
      { label: 'Inventory Credit / Funding Account', module: 'operations', accountId: params.creditAccountId },
    ],
  });

  const baseId =
    params.mode === 'restock'
      ? `inv_restock_${params.item.id}_${Date.now()}`
      : `inv_stock_${params.item.id}`;
  const sourceId = allocateOpsSourceId(
    params.existingPostings,
    'INVENTORY_RESTOCK',
    baseId,
    params.journals
  );
  const docId = sanitizeOpsDocId(`sp_invr_${sourceId}`);
  const postingDate = normalizeToIsoDate(params.postingDate, getQatarTodayISO());

  const narrationPrefix = params.mode === 'restock' ? 'Inventory Restock' : 'Inventory Valuation';
  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Manual',
    sourceType: 'INVENTORY_RESTOCK',
    sourceId,
    fiscalYearId: params.fiscalYear.id,
    periodId: params.period.id,
    journalDate: postingDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `${narrationPrefix} — ${params.item.itemCode} ${params.item.name} (${params.item.balanceStock} ${params.item.unit} @ QAR ${Number(params.item.unitPriceQAR || 0).toFixed(2)})`,
    referenceNo: params.referenceNo || params.item.itemCode,
    lines: [
      {
        accountId: inventoryAccId,
        debitForeign: amountQAR,
        creditForeign: 0,
        costCentre: params.costCentre || params.item.storageLocation || 'Central Warehouse',
        description: `Inventory stock in — ${params.item.itemCode} ${params.item.name}`,
      },
      {
        accountId: params.creditAccountId,
        debitForeign: 0,
        creditForeign: amountQAR,
        description: `Offset for ${params.item.itemCode} (${params.item.brandOrSupplier || params.item.supplier || 'Warehouse'})`,
      },
    ],
    actor: params.actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const record: AccSourcePosting = cleanForFirestore({
    id: docId,
    sourceType: 'INVENTORY_RESTOCK',
    sourceId,
    parentSourceId: params.item.id,
    sourceLabel: `${params.item.itemCode} — ${params.item.name}`,
    monthKey: postingDate.slice(0, 7),
    postingDate,
    fiscalYearId: params.fiscalYear.id,
    periodId: params.period.id,
    periodLabel: params.period.label,
    amountQAR,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: `${narrationPrefix} | Qty ${params.item.balanceStock} ${params.item.unit}`,
    postedBy: params.actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, SOURCE_POSTINGS_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor: params.actor,
    action: 'POST_INVENTORY_RESTOCK',
    entityType: 'AccSourcePosting',
    entityId: docId,
    summary: `Posted ${narrationPrefix} for ${params.item.itemCode} (QAR ${amountQAR.toFixed(2)}) -> ${postRes.journal.docNo}`,
    before: null,
    after: { sourceId, journalDocNo: postRes.journal.docNo, amountQAR },
  });
  await batch.commit();
  emitAccountingOperationsSyncedEvent({ action: 'INVENTORY_RESTOCK', docNo: postRes.journal.docNo });
  return record;
}

// ============================================================================
// 2. CONSUMABLE ISSUANCE COGS (Dr 5113 Direct Materials / Cr 1141 Inventory)
// ============================================================================

export function computeIssuanceValueQAR(
  issuance: ItemIssuanceRecord,
  inventoryItems: InventoryItem[]
): number {
  const item = (inventoryItems || []).find(
    i => i.id === issuance.itemId || (i.itemCode && i.itemCode === issuance.itemCode)
  );
  const qty = Math.max(0, Number(issuance.quantity || 0));
  const unitPrice = Math.max(0, Number(item?.unitPriceQAR || 0));
  return roundQAR(qty * unitPrice);
}

export function isConsumableIssuanceEligible(issuance: ItemIssuanceRecord): boolean {
  if (!issuance || issuance.status === 'Returned') return false;
  if (issuance.itemType === 'Consumable/PPE') return true;
  if (issuance.status === 'Consumed' || issuance.status === 'Lost / Damaged') return true;
  return String(issuance.issueType || '').toLowerCase().includes('non-returnable') ||
    String(issuance.issueType || '').toLowerCase().includes('consumable');
}

export async function postInventoryIssuanceToGl(params: {
  issuance: ItemIssuanceRecord;
  inventoryItems: InventoryItem[];
  amountOverrideQAR?: number;
  postingDate?: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  accounts: AccAccount[];
  settings: AccSettings;
  existingPostings: AccSourcePosting[];
  journals: AccJournalVoucher[];
  actor: AccActor;
}): Promise<AccSourcePosting> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  assertPeriodWritable(params.fiscalYear, params.period);

  if (!isConsumableIssuanceEligible(params.issuance)) {
    throw new Error(`Issuance ${params.issuance.voucherNumber} is returnable custody equipment and does not charge consumables COGS.`);
  }

  const computedAmount = computeIssuanceValueQAR(params.issuance, params.inventoryItems);
  const amountQAR = roundQAR(params.amountOverrideQAR ?? computedAmount);
  if (amountQAR <= 0) {
    throw new Error(`Issuance ${params.issuance.voucherNumber} (${params.issuance.itemCode}) has QAR 0.00 cost valuation.`);
  }

  const inventoryAccId = params.settings.defaultMappings.inventoryAccountId || 'acc_1141';
  const cogsAccId = params.settings.defaultMappings.inventoryCogsAccountId || 'acc_5113';

  await assertModuleMappingsValid({
    modules: ['operations'],
    settings: params.settings,
    accounts: params.accounts,
  });

  const baseId = `inv_iss_${params.issuance.id}`;
  const sourceId = allocateOpsSourceId(
    params.existingPostings,
    'INVENTORY_ISSUE',
    baseId,
    params.journals
  );
  const docId = sanitizeOpsDocId(`sp_invi_${sourceId}`);
  const postingDate = normalizeToIsoDate(params.postingDate || params.issuance.issueDate, getQatarTodayISO());
  const costCentre =
    (params.issuance.project || params.issuance.department || params.issuance.workLocation || '').trim() ||
    'General Site';

  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Manual',
    sourceType: 'INVENTORY_ISSUE',
    sourceId,
    fiscalYearId: params.fiscalYear.id,
    periodId: params.period.id,
    journalDate: postingDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Consumable Issuance COGS — ${params.issuance.voucherNumber} (${params.issuance.itemCode} x ${params.issuance.quantity} ${params.issuance.unit}) | ${params.issuance.employeeName} [${costCentre}]`,
    referenceNo: params.issuance.voucherNumber || params.issuance.itemCode,
    lines: [
      {
        accountId: cogsAccId,
        debitForeign: amountQAR,
        creditForeign: 0,
        costCentre,
        project: params.issuance.project || undefined,
        department: params.issuance.department || undefined,
        description: `Site/PPE consumables issued (${params.issuance.voucherNumber}) — ${params.issuance.itemName}`,
      },
      {
        accountId: inventoryAccId,
        debitForeign: 0,
        creditForeign: amountQAR,
        costCentre,
        description: `Warehouse stock release — ${params.issuance.itemCode}`,
      },
    ],
    actor: params.actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const record: AccSourcePosting = cleanForFirestore({
    id: docId,
    sourceType: 'INVENTORY_ISSUE',
    sourceId,
    parentSourceId: params.issuance.itemId || params.issuance.id,
    sourceLabel: `${params.issuance.voucherNumber} — ${params.issuance.itemName}`,
    monthKey: postingDate.slice(0, 7),
    postingDate,
    fiscalYearId: params.fiscalYear.id,
    periodId: params.period.id,
    periodLabel: params.period.label,
    amountQAR,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: `${params.issuance.quantity} ${params.issuance.unit} -> ${params.issuance.employeeName} (${costCentre})`,
    postedBy: params.actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, SOURCE_POSTINGS_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor: params.actor,
    action: 'POST_INVENTORY_ISSUANCE',
    entityType: 'AccSourcePosting',
    entityId: docId,
    summary: `Posted consumable issuance ${params.issuance.voucherNumber} (QAR ${amountQAR.toFixed(2)}) -> ${postRes.journal.docNo}`,
    before: null,
    after: { sourceId, journalDocNo: postRes.journal.docNo, amountQAR, costCentre },
  });
  await batch.commit();
  emitAccountingOperationsSyncedEvent({ action: 'INVENTORY_ISSUE', docNo: postRes.journal.docNo });
  return record;
}

export async function postPendingInventoryIssuesBatchToGl(params: {
  issuances: ItemIssuanceRecord[];
  inventoryItems: InventoryItem[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  accounts: AccAccount[];
  settings: AccSettings;
  existingPostings: AccSourcePosting[];
  journals: AccJournalVoucher[];
  actor: AccActor;
}): Promise<{ posted: AccSourcePosting[]; skipped: Array<{ id: string; reason: string }> }> {
  const posted: AccSourcePosting[] = [];
  const skipped: Array<{ id: string; reason: string }> = [];
  const activeMap = getActiveSourcePostingsMap(params.existingPostings, params.journals);
  let rollingPostings = [...params.existingPostings];

  for (const iss of params.issuances) {
    if (!isConsumableIssuanceEligible(iss)) continue;
    if (activeMap.has(`INVENTORY_ISSUE::inv_iss_${iss.id}`)) continue;
    const val = computeIssuanceValueQAR(iss, params.inventoryItems);
    if (val <= 0) {
      skipped.push({ id: iss.voucherNumber || iss.id, reason: 'Zero unit cost / value' });
      continue;
    }
    try {
      const { postingDate, fiscalYear, period } = resolvePeriodOrFallback(
        iss.issueDate,
        params.fiscalYears,
        params.periods
      );
      const res = await postInventoryIssuanceToGl({
        issuance: iss,
        inventoryItems: params.inventoryItems,
        amountOverrideQAR: val,
        postingDate,
        fiscalYear,
        period,
        accounts: params.accounts,
        settings: params.settings,
        existingPostings: rollingPostings,
        journals: params.journals,
        actor: params.actor,
      });
      posted.push(res);
      rollingPostings = [res, ...rollingPostings];
    } catch (err: unknown) {
      skipped.push({
        id: iss.voucherNumber || iss.id,
        reason: err instanceof Error ? err.message : 'Posting failed',
      });
    }
  }
  return { posted, skipped };
}

// ============================================================================
// 3. FLEET FUEL BATCH OR SINGLE ENTRY (Dr 5116 Project Fuel / Cr Bank/Cash/2121)
// ============================================================================

export async function postFleetFuelBatchToGl(params: {
  entries: FleetFuelEntry[];
  assets: CompanyAsset[];
  creditAccountId: string;
  postingDate: string;
  label?: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  accounts: AccAccount[];
  settings: AccSettings;
  existingPostings: AccSourcePosting[];
  journals: AccJournalVoucher[];
  actor: AccActor;
}): Promise<AccSourcePosting> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  assertPeriodWritable(params.fiscalYear, params.period);

  const activeMap = getActiveSourcePostingsMap(params.existingPostings, params.journals);
  const validEntries = (params.entries || []).filter(
    e => Number(e.totalQAR || 0) > 0 && !activeMap.has(`FLEET_FUEL::fuel_${e.id}`)
  );
  if (validEntries.length === 0) {
    throw new Error('No unposted fuel entries with amount > 0 were selected.');
  }

  const fuelAccId = params.settings.defaultMappings.fleetFuelAccountId || 'acc_5116';
  await assertModuleMappingsValid({
    modules: ['operations'],
    settings: params.settings,
    accounts: params.accounts,
    extraChecks: [
      { label: 'Fuel Payment / Accrued Credit Account', module: 'operations', accountId: params.creditAccountId },
    ],
  });

  const byCostCentre = new Map<string, { amount: number; count: number; litres: number }>();
  validEntries.forEach(entry => {
    const cc = resolveVehicleCostCentre(entry.vehicleId, params.assets, 'General Fleet');
    const amt = roundQAR(Number(entry.totalQAR || 0));
    const cur = byCostCentre.get(cc) || { amount: 0, count: 0, litres: 0 };
    cur.amount = roundQAR(cur.amount + amt);
    cur.count += 1;
    cur.litres = roundQAR(cur.litres + Number(entry.litres || 0));
    byCostCentre.set(cc, cur);
  });

  const jvLines: JournalLineInput[] = [];
  let totalQAR = 0;
  byCostCentre.forEach((info, cc) => {
    if (info.amount <= 0) return;
    totalQAR = roundQAR(totalQAR + info.amount);
    jvLines.push({
      accountId: fuelAccId,
      debitForeign: info.amount,
      creditForeign: 0,
      costCentre: cc,
      description: `Fleet fuel (${info.count} fills, ${info.litres.toFixed(1)} L) — ${cc}`,
    });
  });

  if (totalQAR <= 0) {
    throw new Error('Total fuel batch amount must exceed QAR 0.00.');
  }

  const batchLabel =
    (params.label || '').trim() ||
    (validEntries.length === 1
      ? `${resolveVehicleLabel(validEntries[0].vehicleId, params.assets)} (${validEntries[0].date})`
      : `Fleet Fuel Batch (${validEntries.length} entries)`);

  jvLines.push({
    accountId: params.creditAccountId,
    debitForeign: 0,
    creditForeign: totalQAR,
    description: `Fleet fuel settlement / accrual — ${batchLabel}`,
  });

  const baseId =
    validEntries.length === 1
      ? `fuel_${validEntries[0].id}`
      : `fuel_batch_${normalizeToIsoDate(params.postingDate, getQatarTodayISO()).slice(0, 7)}_${Date.now()}`;
  const sourceId = allocateOpsSourceId(
    params.existingPostings,
    'FLEET_FUEL',
    baseId,
    params.journals
  );
  const docId = sanitizeOpsDocId(`sp_fuel_${sourceId}`);
  const postingDate = normalizeToIsoDate(params.postingDate, getQatarTodayISO());

  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Manual',
    sourceType: 'FLEET_FUEL',
    sourceId,
    fiscalYearId: params.fiscalYear.id,
    periodId: params.period.id,
    journalDate: postingDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Fleet Fuel GL Post — ${batchLabel} | Total QAR ${totalQAR.toFixed(2)}`,
    referenceNo: validEntries.length === 1 ? validEntries[0].fuelCardNo || validEntries[0].id : sourceId,
    lines: jvLines,
    actor: params.actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const record: AccSourcePosting = cleanForFirestore({
    id: docId,
    sourceType: 'FLEET_FUEL',
    sourceId,
    coveredSourceIds: validEntries.map(e => `fuel_${e.id}`),
    sourceLabel: batchLabel,
    monthKey: postingDate.slice(0, 7),
    postingDate,
    fiscalYearId: params.fiscalYear.id,
    periodId: params.period.id,
    periodLabel: params.period.label,
    amountQAR: totalQAR,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: `${validEntries.length} fuel log(s) across ${byCostCentre.size} cost centre(s)`,
    postedBy: params.actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, SOURCE_POSTINGS_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor: params.actor,
    action: 'POST_FLEET_FUEL',
    entityType: 'AccSourcePosting',
    entityId: docId,
    summary: `Posted ${validEntries.length} fleet fuel log(s) (QAR ${totalQAR.toFixed(2)}) -> ${postRes.journal.docNo}`,
    before: null,
    after: { sourceId, journalDocNo: postRes.journal.docNo, count: validEntries.length, totalQAR },
  });
  await batch.commit();
  emitAccountingOperationsSyncedEvent({ action: 'FLEET_FUEL', docNo: postRes.journal.docNo });
  return record;
}

// ============================================================================
// 4. FLEET SERVICE / MAINTENANCE / PARTS (Dr 6117 / Cr Bank, 2121, or 1141)
// ============================================================================

export async function postFleetMaintenanceOrPartToGl(params: {
  kind: 'service' | 'maintenance' | 'part';
  record: FleetServiceRecord | FleetMaintenanceRecord | FleetPartReplacement;
  assets: CompanyAsset[];
  creditAccountId?: string;
  postingDate?: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  accounts: AccAccount[];
  settings: AccSettings;
  existingPostings: AccSourcePosting[];
  journals: AccJournalVoucher[];
  actor: AccActor;
}): Promise<AccSourcePosting> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  assertPeriodWritable(params.fiscalYear, params.period);

  const maintAccId = params.settings.defaultMappings.fleetMaintenanceAccountId || 'acc_6117';
  const inventoryAccId = params.settings.defaultMappings.inventoryAccountId || 'acc_1141';
  const fallbackCreditAcc = params.settings.defaultMappings.defaultBankAccountId || 'acc_1113';

  let amountQAR = 0;
  let baseId = '';
  let sourceLabel = '';
  let refNo = '';
  let defaultDate = getQatarTodayISO();
  let costCentre = 'General Fleet';
  let resolvedCreditAccountId = params.creditAccountId || fallbackCreditAcc;

  if (params.kind === 'service') {
    const rec = params.record as FleetServiceRecord;
    amountQAR = roundQAR(Number(rec.totalCostQAR || 0));
    baseId = `srv_${rec.id}`;
    costCentre = resolveVehicleCostCentre(rec.vehicleId, params.assets, 'General Fleet');
    sourceLabel = `${rec.serviceNumber || rec.serviceType} — ${resolveVehicleLabel(rec.vehicleId, params.assets)}`;
    refNo = rec.invoiceNumber || rec.serviceNumber || rec.id;
    defaultDate = rec.outDate || rec.scheduledDate || getQatarTodayISO();
  } else if (params.kind === 'maintenance') {
    const rec = params.record as FleetMaintenanceRecord;
    amountQAR = roundQAR(Number(rec.costQAR || 0));
    baseId = `mnt_${rec.id}`;
    costCentre = resolveVehicleCostCentre(rec.vehicleId, params.assets, 'General Fleet');
    sourceLabel = `${rec.maintenanceType} — ${resolveVehicleLabel(rec.vehicleId, params.assets)}`;
    refNo = rec.invoiceNumber || rec.id;
    defaultDate = rec.date || getQatarTodayISO();
  } else {
    const rec = params.record as FleetPartReplacement;
    amountQAR = roundQAR(Number(rec.totalCostQAR || 0));
    baseId = `prt_${rec.id}`;
    costCentre = resolveVehicleCostCentre(rec.vehicleId, params.assets, 'General Fleet');
    sourceLabel = `${rec.partName} (${rec.category}) — ${resolveVehicleLabel(rec.vehicleId, params.assets)}`;
    refNo = rec.partNumber || rec.inventoryItemCode || rec.id;
    defaultDate = rec.replacementDate || getQatarTodayISO();
    if (rec.deductedFromStock && !params.creditAccountId) {
      resolvedCreditAccountId = inventoryAccId;
    }
  }

  if (amountQAR <= 0) {
    throw new Error(`Record "${sourceLabel}" has amount QAR 0.00 and cannot be posted.`);
  }

  await assertModuleMappingsValid({
    modules: ['operations'],
    settings: params.settings,
    accounts: params.accounts,
    extraChecks: [
      { label: 'Maintenance Credit / Stock Offset Account', module: 'operations', accountId: resolvedCreditAccountId },
    ],
  });

  const sourceId = allocateOpsSourceId(params.existingPostings, 'FLEET_MAINT', baseId, params.journals);
  const docId = sanitizeOpsDocId(`sp_fmnt_${sourceId}`);
  const postingDate = normalizeToIsoDate(params.postingDate || defaultDate, getQatarTodayISO());

  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Manual',
    sourceType: 'FLEET_MAINT',
    sourceId,
    fiscalYearId: params.fiscalYear.id,
    periodId: params.period.id,
    journalDate: postingDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Fleet Maintenance & Repairs — ${sourceLabel} | Ref: ${refNo}`,
    referenceNo: refNo,
    lines: [
      {
        accountId: maintAccId,
        debitForeign: amountQAR,
        creditForeign: 0,
        costCentre,
        description: sourceLabel,
      },
      {
        accountId: resolvedCreditAccountId,
        debitForeign: 0,
        creditForeign: amountQAR,
        description:
          resolvedCreditAccountId === inventoryAccId
            ? `Warehouse spare parts release — ${sourceLabel}`
            : `Workshop settlement / accrual — ${sourceLabel}`,
      },
    ],
    actor: params.actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const saved: AccSourcePosting = cleanForFirestore({
    id: docId,
    sourceType: 'FLEET_MAINT',
    sourceId,
    sourceLabel,
    monthKey: postingDate.slice(0, 7),
    postingDate,
    fiscalYearId: params.fiscalYear.id,
    periodId: params.period.id,
    periodLabel: params.period.label,
    amountQAR,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: `${params.kind.toUpperCase()} | ${costCentre}`,
    postedBy: params.actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, SOURCE_POSTINGS_COL, docId), saved);
  addAuditLogToBatch(batch, {
    actor: params.actor,
    action: 'POST_FLEET_MAINT',
    entityType: 'AccSourcePosting',
    entityId: docId,
    summary: `Posted fleet ${params.kind} "${sourceLabel}" (QAR ${amountQAR.toFixed(2)}) -> ${postRes.journal.docNo}`,
    before: null,
    after: { sourceId, journalDocNo: postRes.journal.docNo, amountQAR, creditAccountId: resolvedCreditAccountId },
  });
  await batch.commit();
  emitAccountingOperationsSyncedEvent({ action: 'FLEET_MAINT', docNo: postRes.journal.docNo });
  return saved;
}

// ============================================================================
// 5. FLEET FINES (Dr 1131 Driver Advance if recoverable else 6117 / Cr Bank/Cash/2121)
// ============================================================================

export async function postFleetFineToGl(params: {
  fine: FleetFine;
  assets: CompanyAsset[];
  creditAccountId: string;
  postingDate?: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  accounts: AccAccount[];
  settings: AccSettings;
  existingPostings: AccSourcePosting[];
  journals: AccJournalVoucher[];
  actor: AccActor;
}): Promise<AccSourcePosting> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  assertPeriodWritable(params.fiscalYear, params.period);

  const amountQAR = roundQAR(Number(params.fine.amountQAR || 0));
  if (amountQAR <= 0) throw new Error('Traffic fine amount must exceed QAR 0.00.');

  const recoverFromDriver = Boolean(params.fine.deductFromSalaryFlag && (params.fine.driverEmployeeId || params.fine.driverName));
  const debitAccountId = recoverFromDriver
    ? params.settings.defaultMappings.staffLoansAccountId || 'acc_1131'
    : params.settings.defaultMappings.fleetMaintenanceAccountId || 'acc_6117';

  await assertModuleMappingsValid({
    modules: ['operations'],
    settings: params.settings,
    accounts: params.accounts,
    extraChecks: [
      { label: 'Fine Debit Account', module: 'operations', accountId: debitAccountId },
      { label: 'Fine Payment / Accrued Credit Account', module: 'operations', accountId: params.creditAccountId },
    ],
  });

  const baseId = `fine_${params.fine.id}`;
  const sourceId = allocateOpsSourceId(params.existingPostings, 'FLEET_FINE', baseId, params.journals);
  const docId = sanitizeOpsDocId(`sp_fine_${sourceId}`);
  const postingDate = normalizeToIsoDate(params.postingDate || params.fine.paymentDate || params.fine.date, getQatarTodayISO());
  const costCentre = resolveVehicleCostCentre(params.fine.vehicleId, params.assets, 'General Fleet');
  const vehLabel = resolveVehicleLabel(params.fine.vehicleId, params.assets);

  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Manual',
    sourceType: 'FLEET_FINE',
    sourceId,
    fiscalYearId: params.fiscalYear.id,
    periodId: params.period.id,
    journalDate: postingDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Fleet Fine #${params.fine.fineNumber} — ${vehLabel} (${params.fine.violation}) | ${recoverFromDriver ? `Recoverable from ${params.fine.driverName}` : 'Company Expense'}`,
    referenceNo: params.fine.fineNumber || params.fine.id,
    lines: [
      {
        accountId: debitAccountId,
        debitForeign: amountQAR,
        creditForeign: 0,
        costCentre,
        description: recoverFromDriver
          ? `Driver fine recovery (${params.fine.driverName}) — #${params.fine.fineNumber}`
          : `Fleet traffic fine expense — #${params.fine.fineNumber} (${params.fine.violation})`,
      },
      {
        accountId: params.creditAccountId,
        debitForeign: 0,
        creditForeign: amountQAR,
        description: `Fine settlement / accrual — #${params.fine.fineNumber}`,
      },
    ],
    actor: params.actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const saved: AccSourcePosting = cleanForFirestore({
    id: docId,
    sourceType: 'FLEET_FINE',
    sourceId,
    sourceLabel: `Fine #${params.fine.fineNumber} — ${vehLabel}`,
    monthKey: postingDate.slice(0, 7),
    postingDate,
    fiscalYearId: params.fiscalYear.id,
    periodId: params.period.id,
    periodLabel: params.period.label,
    amountQAR,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: recoverFromDriver ? `Driver recovery: ${params.fine.driverName}` : 'Company absorbed fine',
    postedBy: params.actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, SOURCE_POSTINGS_COL, docId), saved);
  addAuditLogToBatch(batch, {
    actor: params.actor,
    action: 'POST_FLEET_FINE',
    entityType: 'AccSourcePosting',
    entityId: docId,
    summary: `Posted traffic fine #${params.fine.fineNumber} (QAR ${amountQAR.toFixed(2)}) -> ${postRes.journal.docNo}`,
    before: null,
    after: { sourceId, journalDocNo: postRes.journal.docNo, amountQAR, recoverFromDriver },
  });
  await batch.commit();
  emitAccountingOperationsSyncedEvent({ action: 'FLEET_FINE', docNo: postRes.journal.docNo });
  return saved;
}

// ============================================================================
// 6. FLEET ACCIDENT CASE (Dr Driver 1131 / Dr Insurance 1142 / Dr Maint 6117 / Cr Bank/2121)
// ============================================================================

export async function postFleetAccidentToGl(params: {
  accident: FleetAccidentCase;
  assets: CompanyAsset[];
  creditAccountId: string;
  postingDate?: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  accounts: AccAccount[];
  settings: AccSettings;
  existingPostings: AccSourcePosting[];
  journals: AccJournalVoucher[];
  actor: AccActor;
}): Promise<AccSourcePosting> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  assertPeriodWritable(params.fiscalYear, params.period);

  const grossRepair = roundQAR(
    Number(params.accident.actualRepairCostQAR || params.accident.estimatedDamageQAR || 0)
  );
  if (grossRepair <= 0) {
    throw new Error(`Accident case ${params.accident.caseNumber} has zero repair/damage amount to post.`);
  }

  const staffLoanAccId = params.settings.defaultMappings.staffLoansAccountId || 'acc_1131';
  const maintAccId = params.settings.defaultMappings.fleetMaintenanceAccountId || 'acc_6117';
  const hasOtherReceivable = params.accounts.some(a => a.id === 'acc_1142' && a.active && a.level === 'Posting');
  const insuranceRecAccId = hasOtherReceivable
    ? 'acc_1142'
    : params.settings.defaultMappings.arControlAccountId || 'acc_1122';

  const driverShare = roundQAR(
    Math.min(grossRepair, Math.max(0, Number(params.accident.recoverableFromDriverQAR || 0)))
  );
  const remainingAfterDriver = roundQAR(Math.max(0, grossRepair - driverShare));
  const insuranceShare = roundQAR(
    Math.min(remainingAfterDriver, Math.max(0, Number(params.accident.insuranceRecoveryQAR || 0)))
  );
  const companyExpenseShare = roundQAR(Math.max(0, grossRepair - driverShare - insuranceShare));

  await assertModuleMappingsValid({
    modules: ['operations'],
    settings: params.settings,
    accounts: params.accounts,
    extraChecks: [
      { label: 'Accident Payment / Workshop Credit Account', module: 'operations', accountId: params.creditAccountId },
      ...(driverShare > 0
        ? [{ label: 'Staff Loans & Advances Account', module: 'operations' as const, accountId: staffLoanAccId }]
        : []),
      ...(insuranceShare > 0
        ? [{ label: 'Insurance Claim Receivable Account', module: 'operations' as const, accountId: insuranceRecAccId }]
        : []),
    ],
  });

  const costCentre =
    (params.accident.project || '').trim() ||
    resolveVehicleCostCentre(params.accident.vehicleId, params.assets, 'General Fleet');
  const vehLabel = resolveVehicleLabel(params.accident.vehicleId, params.assets);

  const jvLines: JournalLineInput[] = [];
  if (driverShare > 0) {
    jvLines.push({
      accountId: staffLoanAccId,
      debitForeign: driverShare,
      creditForeign: 0,
      costCentre,
      description: `Accident deductible/driver recovery (${params.accident.driverName}) — ${params.accident.caseNumber}`,
    });
  }
  if (insuranceShare > 0) {
    jvLines.push({
      accountId: insuranceRecAccId,
      debitForeign: insuranceShare,
      creditForeign: 0,
      costCentre,
      description: `Insurance claim receivable (${params.accident.insuranceClaimNo || params.accident.claimStatus}) — ${params.accident.caseNumber}`,
    });
  }
  if (companyExpenseShare > 0) {
    jvLines.push({
      accountId: maintAccId,
      debitForeign: companyExpenseShare,
      creditForeign: 0,
      costCentre,
      description: `Net company accident repair cost — ${params.accident.caseNumber} (${vehLabel})`,
    });
  }
  jvLines.push({
    accountId: params.creditAccountId,
    debitForeign: 0,
    creditForeign: grossRepair,
    description: `Accident repair settlement / workshop accrual — ${params.accident.caseNumber}`,
  });

  const baseId = `acc_${params.accident.id}`;
  const sourceId = allocateOpsSourceId(params.existingPostings, 'FLEET_ACCIDENT', baseId, params.journals);
  const docId = sanitizeOpsDocId(`sp_facc_${sourceId}`);
  const accidentDateRaw = String(params.accident.dateTime || '').slice(0, 10);
  const postingDate = normalizeToIsoDate(params.postingDate || accidentDateRaw, getQatarTodayISO());

  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Manual',
    sourceType: 'FLEET_ACCIDENT',
    sourceId,
    fiscalYearId: params.fiscalYear.id,
    periodId: params.period.id,
    journalDate: postingDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Fleet Accident Case ${params.accident.caseNumber} — ${vehLabel} | Repair QAR ${grossRepair.toFixed(2)} (Company ${companyExpenseShare.toFixed(2)}, Ins. ${insuranceShare.toFixed(2)}, Driver ${driverShare.toFixed(2)})`,
    referenceNo: params.accident.caseNumber || params.accident.policeReportNo || params.accident.id,
    lines: jvLines,
    actor: params.actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const saved: AccSourcePosting = cleanForFirestore({
    id: docId,
    sourceType: 'FLEET_ACCIDENT',
    sourceId,
    sourceLabel: `${params.accident.caseNumber} — ${vehLabel}`,
    monthKey: postingDate.slice(0, 7),
    postingDate,
    fiscalYearId: params.fiscalYear.id,
    periodId: params.period.id,
    periodLabel: params.period.label,
    amountQAR: grossRepair,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: `Co: ${companyExpenseShare.toFixed(2)} | Ins: ${insuranceShare.toFixed(2)} | Driver: ${driverShare.toFixed(2)}`,
    postedBy: params.actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, SOURCE_POSTINGS_COL, docId), saved);
  addAuditLogToBatch(batch, {
    actor: params.actor,
    action: 'POST_FLEET_ACCIDENT',
    entityType: 'AccSourcePosting',
    entityId: docId,
    summary: `Posted accident case ${params.accident.caseNumber} (QAR ${grossRepair.toFixed(2)}) -> ${postRes.journal.docNo}`,
    before: null,
    after: {
      sourceId,
      journalDocNo: postRes.journal.docNo,
      grossRepair,
      companyExpenseShare,
      insuranceShare,
      driverShare,
    },
  });
  await batch.commit();
  emitAccountingOperationsSyncedEvent({ action: 'FLEET_ACCIDENT', docNo: postRes.journal.docNo });
  return saved;
}

// ============================================================================
// 7. OPERATIONS GL RECONCILIATION SUMMARY
// ============================================================================

export interface OperationsGlReconSummary {
  warehouseStockValueQAR: number;
  glInventoryBalanceQAR: number;
  inventoryVarianceQAR: number;
  pendingConsumableCount: number;
  pendingConsumableValueQAR: number;
  postedConsumableValueQAR: number;
  unpostedFuelCount: number;
  unpostedFuelValueQAR: number;
  postedFuelValueQAR: number;
  glFuelBalanceQAR: number;
  unpostedMaintCount: number;
  unpostedMaintValueQAR: number;
  postedMaintValueQAR: number;
  unpostedFinesCount: number;
  unpostedFinesValueQAR: number;
  unpostedAccidentsCount: number;
  unpostedAccidentsValueQAR: number;
  glFleetMaintBalanceQAR: number;
  activeMap: Map<string, AccSourcePosting>;
}

export function computeOperationsGlRecon(params: {
  inventoryItems: InventoryItem[];
  itemIssuances: ItemIssuanceRecord[];
  fleet: FleetReadOnlyBundle;
  sourcePostings: AccSourcePosting[];
  accounts: AccAccount[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
}): OperationsGlReconSummary {
  const activeMap = getActiveSourcePostingsMap(params.sourcePostings, params.journals);

  const warehouseStockValueQAR = roundQAR(
    (params.inventoryItems || []).reduce(
      (sum, item) =>
        sum +
        Number(
          item.totalStockValueQAR ?? Number(item.balanceStock || 0) * Number(item.unitPriceQAR || 0)
        ),
      0
    )
  );

  const invAccId = params.settings.defaultMappings.inventoryAccountId || 'acc_1141';
  const fuelAccId = params.settings.defaultMappings.fleetFuelAccountId || 'acc_5116';
  const maintAccId = params.settings.defaultMappings.fleetMaintenanceAccountId || 'acc_6117';

  const glInventoryBalanceQAR = computeAccountBalanceNormal({
    accountId: invAccId,
    accounts: params.accounts,
    balances: params.balances,
    journals: params.journals,
  });
  const glFuelBalanceQAR = computeAccountBalanceNormal({
    accountId: fuelAccId,
    accounts: params.accounts,
    balances: params.balances,
    journals: params.journals,
  });
  const glFleetMaintBalanceQAR = computeAccountBalanceNormal({
    accountId: maintAccId,
    accounts: params.accounts,
    balances: params.balances,
    journals: params.journals,
  });

  let pendingConsumableCount = 0;
  let pendingConsumableValueQAR = 0;
  let postedConsumableValueQAR = 0;
  (params.itemIssuances || []).forEach(iss => {
    if (!isConsumableIssuanceEligible(iss)) return;
    const val = computeIssuanceValueQAR(iss, params.inventoryItems);
    const posted = activeMap.get(`INVENTORY_ISSUE::inv_iss_${iss.id}`);
    if (posted) {
      postedConsumableValueQAR = roundQAR(postedConsumableValueQAR + posted.amountQAR);
    } else if (val > 0) {
      pendingConsumableCount += 1;
      pendingConsumableValueQAR = roundQAR(pendingConsumableValueQAR + val);
    }
  });

  let unpostedFuelCount = 0;
  let unpostedFuelValueQAR = 0;
  let postedFuelValueQAR = 0;
  (params.fleet.fuelEntries || []).forEach(entry => {
    const amt = roundQAR(Number(entry.totalQAR || 0));
    if (amt <= 0) return;
    if (activeMap.has(`FLEET_FUEL::fuel_${entry.id}`)) {
      postedFuelValueQAR = roundQAR(postedFuelValueQAR + amt);
    } else {
      unpostedFuelCount += 1;
      unpostedFuelValueQAR = roundQAR(unpostedFuelValueQAR + amt);
    }
  });

  let unpostedMaintCount = 0;
  let unpostedMaintValueQAR = 0;
  let postedMaintValueQAR = 0;
  (params.fleet.serviceRecords || []).forEach(srv => {
    const amt = roundQAR(Number(srv.totalCostQAR || 0));
    if (amt <= 0 || srv.status === 'Cancelled') return;
    if (activeMap.has(`FLEET_MAINT::srv_${srv.id}`)) {
      postedMaintValueQAR = roundQAR(postedMaintValueQAR + amt);
    } else {
      unpostedMaintCount += 1;
      unpostedMaintValueQAR = roundQAR(unpostedMaintValueQAR + amt);
    }
  });
  (params.fleet.maintenanceRecords || []).forEach(mnt => {
    if (mnt.serviceRecordId) return; // Mirrored from completed FleetServiceRecord; avoid double counting
    const amt = roundQAR(Number(mnt.costQAR || 0));
    if (amt <= 0) return;
    if (activeMap.has(`FLEET_MAINT::mnt_${mnt.id}`)) {
      postedMaintValueQAR = roundQAR(postedMaintValueQAR + amt);
    } else {
      unpostedMaintCount += 1;
      unpostedMaintValueQAR = roundQAR(unpostedMaintValueQAR + amt);
    }
  });
  (params.fleet.partReplacements || []).forEach(prt => {
    const amt = roundQAR(Number(prt.totalCostQAR || 0));
    if (amt <= 0) return;
    if (activeMap.has(`FLEET_MAINT::prt_${prt.id}`)) {
      postedMaintValueQAR = roundQAR(postedMaintValueQAR + amt);
    } else {
      unpostedMaintCount += 1;
      unpostedMaintValueQAR = roundQAR(unpostedMaintValueQAR + amt);
    }
  });

  let unpostedFinesCount = 0;
  let unpostedFinesValueQAR = 0;
  (params.fleet.fines || []).forEach(fine => {
    const amt = roundQAR(Number(fine.amountQAR || 0));
    if (amt <= 0) return;
    if (!activeMap.has(`FLEET_FINE::fine_${fine.id}`)) {
      unpostedFinesCount += 1;
      unpostedFinesValueQAR = roundQAR(unpostedFinesValueQAR + amt);
    }
  });

  let unpostedAccidentsCount = 0;
  let unpostedAccidentsValueQAR = 0;
  (params.fleet.accidentCases || []).forEach(acc => {
    const amt = roundQAR(Number(acc.actualRepairCostQAR || acc.estimatedDamageQAR || 0));
    if (amt <= 0) return;
    if (!activeMap.has(`FLEET_ACCIDENT::acc_${acc.id}`)) {
      unpostedAccidentsCount += 1;
      unpostedAccidentsValueQAR = roundQAR(unpostedAccidentsValueQAR + amt);
    }
  });

  return {
    warehouseStockValueQAR,
    glInventoryBalanceQAR,
    inventoryVarianceQAR: roundQAR(warehouseStockValueQAR - glInventoryBalanceQAR),
    pendingConsumableCount,
    pendingConsumableValueQAR,
    postedConsumableValueQAR,
    unpostedFuelCount,
    unpostedFuelValueQAR,
    postedFuelValueQAR,
    glFuelBalanceQAR,
    unpostedMaintCount,
    unpostedMaintValueQAR,
    postedMaintValueQAR,
    unpostedFinesCount,
    unpostedFinesValueQAR,
    unpostedAccidentsCount,
    unpostedAccidentsValueQAR,
    glFleetMaintBalanceQAR,
    activeMap,
  };
}

// ============================================================================
// 8. REAL-TIME & BATCH AUTO-SYNC BRIDGES (INVENTORY & FLEET -> GL)
// ============================================================================

function resolveOpsClearingCreditAccountId(
  accounts: AccAccount[],
  settings: AccSettings,
  preferredId?: string
): string {
  const isPostingActive = (id: string | undefined) =>
    Boolean(id && accounts.some(a => a.id === id && a.active && a.level === 'Posting'));
  if (preferredId && isPostingActive(preferredId)) return preferredId;
  const acc2121 = accounts.find(a => (a.id === 'acc_2121' || a.code === '2121') && a.active && a.level === 'Posting');
  if (acc2121) return acc2121.id;
  if (isPostingActive(settings.defaultMappings.apControlAccountId)) return settings.defaultMappings.apControlAccountId!;
  return settings.defaultMappings.defaultBankAccountId || 'acc_1113';
}

async function ensureOpsSetupForDate(params: {
  dateISO: string;
  company?: CompanyProfile | null;
  actor: AccActor;
}): Promise<{
  accounts: AccAccount[];
  settings: AccSettings;
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  resolved: { postingDate: string; fiscalYear: AccFiscalYear; period: AccPeriod } | null;
}> {
  let accounts = await fetchChartOfAccounts();
  if (accounts.length === 0) {
    await seedDefaultIfrsCoa(params.actor);
    accounts = await fetchChartOfAccounts();
  }
  const settings = await fetchAccountingSettings(
    params.company?.tenantId || 'anupom_trading',
    params.company?.fiscalYearStartMonth || 1
  );
  let fiscalYears = await fetchFiscalYears();
  let periods = await fetchPeriods();
  const cleanDate = normalizeToIsoDate(params.dateISO, getQatarTodayISO());

  let direct = findPeriodForDate(cleanDate, fiscalYears, periods);
  if (!direct) {
    const [yrStr, moStr] = cleanDate.slice(0, 7).split('-');
    const yr = Number(yrStr);
    const mo = Number(moStr);
    const startMonth = Math.min(
      12,
      Math.max(1, Math.trunc(settings.fiscalYearStartMonth || params.company?.fiscalYearStartMonth || 1))
    );
    const startYear = mo >= startMonth ? yr : yr - 1;
    const hasYear = fiscalYears.some(y => y.startDate <= `${cleanDate.slice(0, 7)}-01` && y.endDate >= `${cleanDate.slice(0, 7)}-01`);
    if (!hasYear) {
      const created = await createFiscalYearWithPeriods({
        startYear,
        startMonth,
        existingYears: fiscalYears,
        actor: params.actor,
      });
      fiscalYears = [...fiscalYears, created.fiscalYear];
      periods = [...periods, ...created.periods];
      direct = findPeriodForDate(cleanDate, fiscalYears, periods);
    }
  }

  let resolved: { postingDate: string; fiscalYear: AccFiscalYear; period: AccPeriod } | null = null;
  if (direct && direct.fiscalYear.status === 'Open' && direct.period.status !== 'Hard-close') {
    resolved = { postingDate: cleanDate, fiscalYear: direct.fiscalYear, period: direct.period };
  } else {
    try {
      resolved = resolvePeriodOrFallback(cleanDate, fiscalYears, periods);
    } catch {
      resolved = null;
    }
  }
  return { accounts, settings, fiscalYears, periods, resolved };
}

export async function syncInventoryRestockToAccounting(params: {
  item: InventoryItem;
  quantityAdded: number;
  unitPriceQAR?: number;
  postingDate?: string;
  company?: CompanyProfile | null;
  actor: AccActor;
}): Promise<{ status: 'posted' | 'skipped' | 'blocked' | 'error'; posting?: AccSourcePosting; reason?: string }> {
  if (isFirestoreQuotaExhausted() || !auth.currentUser?.uid) {
    return { status: 'skipped', reason: 'Offline or Firestore quota paused.' };
  }
  const qty = Number(params.quantityAdded || 0);
  const price = Number(params.unitPriceQAR ?? params.item.unitPriceQAR ?? 0);
  const amountQAR = roundQAR(qty * price);
  if (qty <= 0 || amountQAR <= 0) {
    return { status: 'skipped', reason: 'Restock quantity or unit price is zero.' };
  }
  try {
    const targetDate = normalizeToIsoDate(params.postingDate || params.item.lastPurchaseDate, getQatarTodayISO());
    const { accounts, settings, resolved } = await ensureOpsSetupForDate({
      dateISO: targetDate,
      company: params.company,
      actor: params.actor,
    });
    if (!resolved) {
      return { status: 'blocked', reason: 'No Open accounting period is available.' };
    }
    const [existingPostings, journals] = await Promise.all([fetchSourcePostings(), fetchJournals(300)]);
    const creditAccountId = resolveOpsClearingCreditAccountId(accounts, settings);
    const posting = await postInventoryRestockToGl({
      item: params.item,
      amountQAR,
      creditAccountId,
      postingDate: resolved.postingDate,
      mode: 'restock',
      fiscalYear: resolved.fiscalYear,
      period: resolved.period,
      accounts,
      settings,
      existingPostings,
      journals,
      actor: params.actor,
    });
    return { status: 'posted', posting };
  } catch (err: unknown) {
    return { status: 'error', reason: err instanceof Error ? err.message : 'Unable to post inventory restock.' };
  }
}

export async function syncInventoryIssuanceToAccounting(params: {
  issuance: ItemIssuanceRecord;
  inventoryItems: InventoryItem[];
  company?: CompanyProfile | null;
  actor: AccActor;
}): Promise<{ status: 'posted' | 'already_posted' | 'skipped' | 'blocked' | 'error'; posting?: AccSourcePosting; reason?: string }> {
  if (isFirestoreQuotaExhausted() || !auth.currentUser?.uid) {
    return { status: 'skipped', reason: 'Offline or Firestore quota paused.' };
  }
  if (!isConsumableIssuanceEligible(params.issuance)) {
    return { status: 'skipped', reason: 'Returnable fixed-asset custody issuance does not charge COGS.' };
  }
  const val = computeIssuanceValueQAR(params.issuance, params.inventoryItems);
  if (val <= 0) {
    return { status: 'skipped', reason: 'Zero stock valuation for consumable issuance.' };
  }
  try {
    const targetDate = normalizeToIsoDate(params.issuance.issueDate, getQatarTodayISO());
    const { accounts, settings, resolved } = await ensureOpsSetupForDate({
      dateISO: targetDate,
      company: params.company,
      actor: params.actor,
    });
    if (!resolved) {
      return { status: 'blocked', reason: 'No Open accounting period is available.' };
    }
    const [existingPostings, journals] = await Promise.all([fetchSourcePostings(), fetchJournals(300)]);
    const activeMap = getActiveSourcePostingsMap(existingPostings, journals);
    const existing = activeMap.get(`INVENTORY_ISSUE::inv_iss_${params.issuance.id}`);
    if (existing) {
      return { status: 'already_posted', posting: existing };
    }
    const posting = await postInventoryIssuanceToGl({
      issuance: params.issuance,
      inventoryItems: params.inventoryItems,
      amountOverrideQAR: val,
      postingDate: resolved.postingDate,
      fiscalYear: resolved.fiscalYear,
      period: resolved.period,
      accounts,
      settings,
      existingPostings,
      journals,
      actor: params.actor,
    });
    return { status: 'posted', posting };
  } catch (err: unknown) {
    return { status: 'error', reason: err instanceof Error ? err.message : 'Unable to post consumable issuance.' };
  }
}

export async function syncFleetOperationToAccounting(params: {
  kind: 'service' | 'maintenance' | 'part' | 'fine' | 'fuel' | 'accident';
  record:
    | FleetServiceRecord
    | FleetMaintenanceRecord
    | FleetPartReplacement
    | FleetFine
    | FleetFuelEntry
    | FleetAccidentCase;
  assets: CompanyAsset[];
  company?: CompanyProfile | null;
  actor: AccActor;
}): Promise<{ status: 'posted' | 'already_posted' | 'skipped' | 'blocked' | 'error'; posting?: AccSourcePosting; reason?: string }> {
  if (isFirestoreQuotaExhausted() || !auth.currentUser?.uid) {
    return { status: 'skipped', reason: 'Offline or Firestore quota paused.' };
  }

  let sourceType: AccSourcePosting['sourceType'] = 'FLEET_MAINT';
  let baseKey = '';
  let amountQAR = 0;
  let targetDate = getQatarTodayISO();

  if (params.kind === 'service') {
    const rec = params.record as FleetServiceRecord;
    if (rec.status === 'Cancelled') return { status: 'skipped', reason: 'Cancelled service job.' };
    sourceType = 'FLEET_MAINT';
    baseKey = `srv_${rec.id}`;
    amountQAR = roundQAR(Number(rec.totalCostQAR || 0));
    targetDate = normalizeToIsoDate(rec.outDate || rec.scheduledDate, getQatarTodayISO());
  } else if (params.kind === 'maintenance') {
    const rec = params.record as FleetMaintenanceRecord;
    if (rec.serviceRecordId) {
      return { status: 'skipped', reason: 'Service-linked maintenance record is posted via FleetServiceRecord.' };
    }
    sourceType = 'FLEET_MAINT';
    baseKey = `mnt_${rec.id}`;
    amountQAR = roundQAR(Number(rec.costQAR || 0));
    targetDate = normalizeToIsoDate(rec.date, getQatarTodayISO());
  } else if (params.kind === 'part') {
    const rec = params.record as FleetPartReplacement;
    sourceType = 'FLEET_MAINT';
    baseKey = `prt_${rec.id}`;
    amountQAR = roundQAR(Number(rec.totalCostQAR || 0));
    targetDate = normalizeToIsoDate(rec.replacementDate, getQatarTodayISO());
  } else if (params.kind === 'fine') {
    const rec = params.record as FleetFine;
    sourceType = 'FLEET_FINE';
    baseKey = `fine_${rec.id}`;
    amountQAR = roundQAR(Number(rec.amountQAR || 0));
    targetDate = normalizeToIsoDate(rec.paymentDate || rec.date, getQatarTodayISO());
  } else if (params.kind === 'fuel') {
    const rec = params.record as FleetFuelEntry;
    sourceType = 'FLEET_FUEL';
    baseKey = `fuel_${rec.id}`;
    amountQAR = roundQAR(Number(rec.totalQAR || 0));
    targetDate = normalizeToIsoDate(rec.date, getQatarTodayISO());
  } else {
    const rec = params.record as FleetAccidentCase;
    sourceType = 'FLEET_ACCIDENT';
    baseKey = `acc_${rec.id}`;
    amountQAR = roundQAR(Number(rec.actualRepairCostQAR || rec.estimatedDamageQAR || 0));
    targetDate = normalizeToIsoDate(String(rec.dateTime || '').slice(0, 10), getQatarTodayISO());
  }

  if (amountQAR <= 0) {
    return { status: 'skipped', reason: 'Zero amount operational record.' };
  }

  try {
    const { accounts, settings, resolved } = await ensureOpsSetupForDate({
      dateISO: targetDate,
      company: params.company,
      actor: params.actor,
    });
    if (!resolved) {
      return { status: 'blocked', reason: 'No Open accounting period is available.' };
    }
    const [existingPostings, journals] = await Promise.all([fetchSourcePostings(), fetchJournals(300)]);
    const activeMap = getActiveSourcePostingsMap(existingPostings, journals);
    const existing = activeMap.get(`${sourceType}::${baseKey}`);
    if (existing) {
      return { status: 'already_posted', posting: existing };
    }

    const clearingAcc = resolveOpsClearingCreditAccountId(accounts, settings);
    let posting: AccSourcePosting;

    if (params.kind === 'service' || params.kind === 'maintenance' || params.kind === 'part') {
      const partCredit =
        params.kind === 'part' && (params.record as FleetPartReplacement).deductedFromStock
          ? settings.defaultMappings.inventoryAccountId || 'acc_1141'
          : clearingAcc;
      posting = await postFleetMaintenanceOrPartToGl({
        kind: params.kind,
        record: params.record as FleetServiceRecord | FleetMaintenanceRecord | FleetPartReplacement,
        assets: params.assets,
        creditAccountId: partCredit,
        postingDate: resolved.postingDate,
        fiscalYear: resolved.fiscalYear,
        period: resolved.period,
        accounts,
        settings,
        existingPostings,
        journals,
        actor: params.actor,
      });
    } else if (params.kind === 'fine') {
      const fineRec = params.record as FleetFine;
      const creditAcc = fineRec.paid
        ? settings.defaultMappings.defaultBankAccountId || 'acc_1113'
        : clearingAcc;
      posting = await postFleetFineToGl({
        fine: fineRec,
        assets: params.assets,
        creditAccountId: creditAcc,
        postingDate: resolved.postingDate,
        fiscalYear: resolved.fiscalYear,
        period: resolved.period,
        accounts,
        settings,
        existingPostings,
        journals,
        actor: params.actor,
      });
    } else if (params.kind === 'fuel') {
      const fuelRec = params.record as FleetFuelEntry;
      const creditAcc = fuelRec.fuelCardNo
        ? clearingAcc
        : settings.defaultMappings.pettyCashAccountId || 'acc_1112';
      posting = await postFleetFuelBatchToGl({
        entries: [fuelRec],
        assets: params.assets,
        creditAccountId: creditAcc,
        postingDate: resolved.postingDate,
        fiscalYear: resolved.fiscalYear,
        period: resolved.period,
        accounts,
        settings,
        existingPostings,
        journals,
        actor: params.actor,
      });
    } else {
      const accRec = params.record as FleetAccidentCase;
      posting = await postFleetAccidentToGl({
        accident: accRec,
        assets: params.assets,
        creditAccountId: clearingAcc,
        postingDate: resolved.postingDate,
        fiscalYear: resolved.fiscalYear,
        period: resolved.period,
        accounts,
        settings,
        existingPostings,
        journals,
        actor: params.actor,
      });
    }

    return { status: 'posted', posting };
  } catch (err: unknown) {
    return { status: 'error', reason: err instanceof Error ? err.message : 'Unable to sync fleet operation.' };
  }
}

export async function syncPendingOperationsToAccounting(params: {
  itemIssuances: ItemIssuanceRecord[];
  inventoryItems: InventoryItem[];
  fleet: FleetReadOnlyBundle;
  assets: CompanyAsset[];
  company?: CompanyProfile | null;
  actor: AccActor;
  accounts?: AccAccount[];
  fiscalYears?: AccFiscalYear[];
  periods?: AccPeriod[];
  settings?: AccSettings;
  existingPostings?: AccSourcePosting[];
  journals?: AccJournalVoucher[];
}): Promise<{ posted: AccSourcePosting[]; skipped: Array<{ id: string; reason: string }> }> {
  const posted: AccSourcePosting[] = [];
  const skipped: Array<{ id: string; reason: string }> = [];
  if (isFirestoreQuotaExhausted() || !auth.currentUser?.uid) return { posted, skipped };

  let accounts = params.accounts && params.accounts.length > 0 ? params.accounts : await fetchChartOfAccounts();
  if (accounts.length === 0) {
    await seedDefaultIfrsCoa(params.actor);
    accounts = await fetchChartOfAccounts();
  }
  const settings =
    params.settings ||
    (await fetchAccountingSettings(params.company?.tenantId || 'anupom_trading', params.company?.fiscalYearStartMonth || 1));
  const fiscalYears = params.fiscalYears && params.fiscalYears.length > 0 ? params.fiscalYears : await fetchFiscalYears();
  const periods = params.periods && params.periods.length > 0 ? params.periods : await fetchPeriods();
  let rollingPostings = params.existingPostings ? [...params.existingPostings] : await fetchSourcePostings();
  const journals = params.journals || (await fetchJournals(400));
  const activeMap = getActiveSourcePostingsMap(rollingPostings, journals);
  const clearingAcc = resolveOpsClearingCreditAccountId(accounts, settings);

  // 1. Pending consumable / PPE issuances
  const issBatch = await postPendingInventoryIssuesBatchToGl({
    issuances: params.itemIssuances || [],
    inventoryItems: params.inventoryItems || [],
    fiscalYears,
    periods,
    accounts,
    settings,
    existingPostings: rollingPostings,
    journals,
    actor: params.actor,
  });
  posted.push(...issBatch.posted);
  skipped.push(...issBatch.skipped);
  if (issBatch.posted.length > 0) {
    rollingPostings = [...issBatch.posted, ...rollingPostings];
  }

  // 2. Unposted fuel entries grouped by YYYY-MM month to avoid cluttering the journal register
  const fuelByMonth = new Map<string, FleetFuelEntry[]>();
  (params.fleet.fuelEntries || []).forEach(entry => {
    const amt = roundQAR(Number(entry.totalQAR || 0));
    if (amt <= 0 || activeMap.has(`FLEET_FUEL::fuel_${entry.id}`)) return;
    const mk = normalizeToIsoDate(entry.date, getQatarTodayISO()).slice(0, 7);
    const list = fuelByMonth.get(mk) || [];
    list.push(entry);
    fuelByMonth.set(mk, list);
  });
  for (const [mk, entries] of Array.from(fuelByMonth.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    try {
      const targetDate = normalizeToIsoDate(entries[0]?.date || `${mk}-28`, getQatarTodayISO());
      const { postingDate, fiscalYear, period } = resolvePeriodOrFallback(targetDate, fiscalYears, periods);
      const hasCard = entries.some(e => Boolean(e.fuelCardNo));
      const creditAcc = hasCard
        ? clearingAcc
        : settings.defaultMappings.pettyCashAccountId || 'acc_1112';
      const p = await postFleetFuelBatchToGl({
        entries,
        assets: params.assets,
        creditAccountId: creditAcc,
        postingDate,
        label: `Fleet Fuel Batch — ${mk} (${entries.length} fills)`,
        fiscalYear,
        period,
        accounts,
        settings,
        existingPostings: rollingPostings,
        journals,
        actor: params.actor,
      });
      posted.push(p);
      rollingPostings = [p, ...rollingPostings];
    } catch (err: unknown) {
      skipped.push({ id: `fuel_${mk}`, reason: err instanceof Error ? err.message : 'Fuel batch failed' });
    }
  }

  // 3. Unposted fleet service records
  for (const srv of params.fleet.serviceRecords || []) {
    if (srv.status === 'Cancelled' || roundQAR(Number(srv.totalCostQAR || 0)) <= 0) continue;
    if (activeMap.has(`FLEET_MAINT::srv_${srv.id}`)) continue;
    try {
      const { postingDate, fiscalYear, period } = resolvePeriodOrFallback(
        srv.outDate || srv.scheduledDate,
        fiscalYears,
        periods
      );
      const p = await postFleetMaintenanceOrPartToGl({
        kind: 'service',
        record: srv,
        assets: params.assets,
        creditAccountId: clearingAcc,
        postingDate,
        fiscalYear,
        period,
        accounts,
        settings,
        existingPostings: rollingPostings,
        journals,
        actor: params.actor,
      });
      posted.push(p);
      rollingPostings = [p, ...rollingPostings];
    } catch (err: unknown) {
      skipped.push({ id: `srv_${srv.id}`, reason: err instanceof Error ? err.message : 'Service job failed' });
    }
  }

  // 4. Unposted standalone fleet maintenance records (skip service-linked entries to prevent double-count)
  for (const mnt of params.fleet.maintenanceRecords || []) {
    if (mnt.serviceRecordId || roundQAR(Number(mnt.costQAR || 0)) <= 0) continue;
    if (activeMap.has(`FLEET_MAINT::mnt_${mnt.id}`)) continue;
    try {
      const { postingDate, fiscalYear, period } = resolvePeriodOrFallback(mnt.date, fiscalYears, periods);
      const p = await postFleetMaintenanceOrPartToGl({
        kind: 'maintenance',
        record: mnt,
        assets: params.assets,
        creditAccountId: clearingAcc,
        postingDate,
        fiscalYear,
        period,
        accounts,
        settings,
        existingPostings: rollingPostings,
        journals,
        actor: params.actor,
      });
      posted.push(p);
      rollingPostings = [p, ...rollingPostings];
    } catch (err: unknown) {
      skipped.push({ id: `mnt_${mnt.id}`, reason: err instanceof Error ? err.message : 'Maintenance post failed' });
    }
  }

  // 5. Unposted spare part replacements
  for (const prt of params.fleet.partReplacements || []) {
    if (roundQAR(Number(prt.totalCostQAR || 0)) <= 0) continue;
    if (activeMap.has(`FLEET_MAINT::prt_${prt.id}`)) continue;
    try {
      const { postingDate, fiscalYear, period } = resolvePeriodOrFallback(prt.replacementDate, fiscalYears, periods);
      const creditAcc = prt.deductedFromStock
        ? settings.defaultMappings.inventoryAccountId || 'acc_1141'
        : clearingAcc;
      const p = await postFleetMaintenanceOrPartToGl({
        kind: 'part',
        record: prt,
        assets: params.assets,
        creditAccountId: creditAcc,
        postingDate,
        fiscalYear,
        period,
        accounts,
        settings,
        existingPostings: rollingPostings,
        journals,
        actor: params.actor,
      });
      posted.push(p);
      rollingPostings = [p, ...rollingPostings];
    } catch (err: unknown) {
      skipped.push({ id: `prt_${prt.id}`, reason: err instanceof Error ? err.message : 'Part post failed' });
    }
  }

  // 6. Unposted traffic fines
  for (const fine of params.fleet.fines || []) {
    if (roundQAR(Number(fine.amountQAR || 0)) <= 0) continue;
    if (activeMap.has(`FLEET_FINE::fine_${fine.id}`)) continue;
    try {
      const { postingDate, fiscalYear, period } = resolvePeriodOrFallback(
        fine.paymentDate || fine.date,
        fiscalYears,
        periods
      );
      const creditAcc = fine.paid
        ? settings.defaultMappings.defaultBankAccountId || 'acc_1113'
        : clearingAcc;
      const p = await postFleetFineToGl({
        fine,
        assets: params.assets,
        creditAccountId: creditAcc,
        postingDate,
        fiscalYear,
        period,
        accounts,
        settings,
        existingPostings: rollingPostings,
        journals,
        actor: params.actor,
      });
      posted.push(p);
      rollingPostings = [p, ...rollingPostings];
    } catch (err: unknown) {
      skipped.push({ id: `fine_${fine.id}`, reason: err instanceof Error ? err.message : 'Fine post failed' });
    }
  }

  // 7. Unposted accident cases with repair/damage estimate > 0
  for (const acc of params.fleet.accidentCases || []) {
    const gross = roundQAR(Number(acc.actualRepairCostQAR || acc.estimatedDamageQAR || 0));
    if (gross <= 0) continue;
    if (activeMap.has(`FLEET_ACCIDENT::acc_${acc.id}`)) continue;
    try {
      const { postingDate, fiscalYear, period } = resolvePeriodOrFallback(
        String(acc.dateTime || '').slice(0, 10),
        fiscalYears,
        periods
      );
      const p = await postFleetAccidentToGl({
        accident: acc,
        assets: params.assets,
        creditAccountId: clearingAcc,
        postingDate,
        fiscalYear,
        period,
        accounts,
        settings,
        existingPostings: rollingPostings,
        journals,
        actor: params.actor,
      });
      posted.push(p);
      rollingPostings = [p, ...rollingPostings];
    } catch (err: unknown) {
      skipped.push({ id: `acc_${acc.id}`, reason: err instanceof Error ? err.message : 'Accident post failed' });
    }
  }

  if (posted.length > 0) {
    emitAccountingOperationsSyncedEvent({ action: 'OPS_AUTO_SYNC', count: posted.length });
  }
  return { posted, skipped };
}
