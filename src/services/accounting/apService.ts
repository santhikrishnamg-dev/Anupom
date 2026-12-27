import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  cleanForFirestore,
  auth,
  db,
  handleFirestoreError,
  isFirestoreQuotaExhausted,
  OperationType,
} from '../../firebase';
import { ApprovalWorkflowConfig, ApproverRef, Employee, PurchaseOrder, Vendor } from '../../types';
import { addDaysISO, diffDaysISO, roundQAR } from '../../utils/qatarDateMoney';
import { validateIban } from '../../utils/sifGenerator';
import { authorizeWorkflowStageAction, resolveApprover } from '../../utils/workflowApproverUtils';
import { addAuditLogToBatch } from './accountingAuditService';
import {
  AccAccount,
  AccActor,
  AccApBill,
  AccApBillKind,
  AccApBillLine,
  AccApBillStatus,
  AccApPayment,
  AccApPaymentAllocation,
  AccApPaymentKind,
  AccApPaymentMethod,
  AccFiscalYear,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  AccVendorProfile,
} from './accountingTypes';
import { normalizeToIsoDate } from './arService';
import { assertModuleMappingsValid } from './mappingHealthService';
import { JournalLineInput, postToLedger } from './postingEngine';
import { getEffectiveApprovalThresholds, getEffectiveWhtRate } from './rateRulesService';

const VENDOR_PROFILES_COL = 'acc_vendor_profiles';
const AP_BILLS_COL = 'acc_ap_bills';
const AP_PAYMENTS_COL = 'acc_ap_payments';
const VENDORS_READONLY_COL = 'vendors';
const POS_READONLY_COL = 'purchase_orders';

const ISO_FOREIGN_IBAN_RE = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

function makeSafeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeSupplierInvoiceKey(vendorId: string, supplierInvoiceNo: string): string {
  return `${vendorId.trim()}__${supplierInvoiceNo.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

export function checkSupplierIban(rawIban?: string | null, isNonResident: boolean = false): {
  cleaned: string;
  valid: boolean;
  message?: string;
} {
  const cleaned = String(rawIban || '').replace(/\s+/g, '').toUpperCase();
  if (!cleaned) return { cleaned: '', valid: true };
  if (validateIban(cleaned)) return { cleaned, valid: true };
  if (isNonResident && !cleaned.startsWith('QA') && ISO_FOREIGN_IBAN_RE.test(cleaned)) {
    return { cleaned, valid: true };
  }
  return {
    cleaned,
    valid: false,
    message: isNonResident
      ? 'Enter a valid Qatar IBAN (QA + 27 alphanumeric chars) or standard ISO foreign IBAN.'
      : 'Invalid Qatar IBAN. Must pass Mod-97 check and match 29-character QA format.',
  };
}

function deriveBillStatus(params: {
  netPayableQAR: number;
  amountPaidQAR: number;
  debitedAmountQAR: number;
  currentStatus?: AccApBillStatus;
}): AccApBillStatus {
  if (params.currentStatus === 'Reversed') return 'Reversed';
  const rem = roundQAR(params.netPayableQAR - params.amountPaidQAR - params.debitedAmountQAR);
  if (rem <= 0.005) return 'Paid';
  if (params.amountPaidQAR > 0.005 || params.debitedAmountQAR > 0.005) return 'Partially Paid';
  return 'Posted';
}

// ============================================================================
// READ FETCHERS (existing vendors & purchase_orders are STRICTLY READ-ONLY)
// ============================================================================

export async function fetchReadOnlyVendors(hrFallback: Vendor[] = []): Promise<Vendor[]> {
  const map = new Map<string, Vendor>();
  (hrFallback || []).forEach(v => {
    if (v?.id) map.set(v.id, v);
  });
  if (!isFirestoreQuotaExhausted()) {
    try {
      const snap = await getDocs(collection(db, VENDORS_READONLY_COL));
      snap.docs.forEach(d => {
        const data = d.data() as Vendor & { _deleted?: boolean };
        if (data && !data._deleted) {
          map.set(data.id || d.id, { ...data, id: data.id || d.id });
        }
      });
    } catch {
      // Fallback silently to HRContext snapshot
    }
  }
  return Array.from(map.values()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

export async function fetchReadOnlyPurchaseOrders(
  hrFallback: PurchaseOrder[] = []
): Promise<PurchaseOrder[]> {
  const map = new Map<string, PurchaseOrder>();
  (hrFallback || []).forEach(p => {
    if (p?.id) map.set(p.id, p);
  });
  if (!isFirestoreQuotaExhausted()) {
    try {
      const snap = await getDocs(collection(db, POS_READONLY_COL));
      snap.docs.forEach(d => {
        const data = d.data() as PurchaseOrder & { _deleted?: boolean };
        if (data && !data._deleted) {
          map.set(data.id || d.id, { ...data, id: data.id || d.id });
        }
      });
    } catch {
      // Fallback silently to HRContext snapshot
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    normalizeToIsoDate(b.date).localeCompare(normalizeToIsoDate(a.date))
  );
}

export async function fetchVendorProfiles(): Promise<AccVendorProfile[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(collection(db, VENDOR_PROFILES_COL));
    return snap.docs.map(d => d.data() as AccVendorProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, VENDOR_PROFILES_COL);
    throw err;
  }
}

export async function fetchApBills(): Promise<AccApBill[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, AP_BILLS_COL), orderBy('createdAt', 'desc')));
    return snap.docs.map(d => d.data() as AccApBill);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, AP_BILLS_COL);
    throw err;
  }
}

export async function fetchApPayments(): Promise<AccApPayment[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, AP_PAYMENTS_COL), orderBy('createdAt', 'desc')));
    return snap.docs.map(d => d.data() as AccApPayment);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, AP_PAYMENTS_COL);
    throw err;
  }
}

// ============================================================================
// SUPPLIER ACCOUNTING OVERLAY (keyed by existing Vendor.id)
// ============================================================================

export interface SaveVendorProfileInput {
  vendor: Vendor;
  existing?: AccVendorProfile | null;
  payableAccountId: string;
  paymentTermsDays: number;
  bankName?: string;
  bankBranch?: string;
  accountTitle?: string;
  accountNumber?: string;
  iban?: string;
  swiftCode?: string;
  isNonResident: boolean;
  whtCategoryCode: string;
  defaultExpenseAccountId?: string;
  notes?: string;
  actor: AccActor;
}

export async function saveVendorProfile(input: SaveVendorProfileInput): Promise<AccVendorProfile> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  if (!input.vendor?.id) throw new Error('Select a valid supplier from the Vendor registry.');
  if (!input.payableAccountId) throw new Error('Payable GL account is required.');

  const ibanCheck = checkSupplierIban(input.iban, input.isNonResident);
  if (!ibanCheck.valid) {
    throw new Error(ibanCheck.message || 'Invalid IBAN.');
  }

  const safeDocId = input.vendor.id.replace(/[^A-Za-z0-9_-]+/g, '_');
  const now = new Date().toISOString();
  const payload: AccVendorProfile = cleanForFirestore({
    vendorId: input.vendor.id,
    payableAccountId: input.payableAccountId,
    paymentTermsDays: Math.max(0, Math.min(365, Math.trunc(Number(input.paymentTermsDays || 30)))),
    bankName: (input.bankName || '').trim() || undefined,
    bankBranch: (input.bankBranch || '').trim() || undefined,
    accountTitle: (input.accountTitle || '').trim() || undefined,
    accountNumber: (input.accountNumber || '').trim() || undefined,
    iban: ibanCheck.cleaned || undefined,
    ibanValid: ibanCheck.cleaned ? ibanCheck.valid : undefined,
    swiftCode: (input.swiftCode || '').trim().toUpperCase() || undefined,
    isNonResident: Boolean(input.isNonResident),
    whtCategoryCode: input.isNonResident ? input.whtCategoryCode || 'NR_SERVICES' : 'EXEMPT',
    defaultExpenseAccountId: input.defaultExpenseAccountId || undefined,
    notes: (input.notes || '').trim() || undefined,
    updatedAt: now,
    updatedBy: input.actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, VENDOR_PROFILES_COL, safeDocId), payload);
  addAuditLogToBatch(batch, {
    actor: input.actor,
    action: input.existing ? 'UPDATE_VENDOR_ACC_PROFILE' : 'CREATE_VENDOR_ACC_PROFILE',
    entityType: 'AccVendorProfile',
    entityId: safeDocId,
    summary: `Saved AP accounting profile for ${input.vendor.code} — ${input.vendor.name} (Non-resident: ${payload.isNonResident ? 'Yes' : 'No'}, WHT: ${payload.whtCategoryCode})`,
    before: input.existing
      ? { iban: input.existing.iban, whtCategoryCode: input.existing.whtCategoryCode }
      : null,
    after: { iban: payload.iban, whtCategoryCode: payload.whtCategoryCode, payableAccountId: payload.payableAccountId },
  });

  await batch.commit();
  return payload;
}

// ============================================================================
// PURCHASE BILLS & DEBIT NOTES (manual or Create from LPO)
// ============================================================================

export interface ApBillLineInput {
  description: string;
  expenseAccountId: string;
  costCentre?: string;
  project?: string;
  poQty?: number;
  poUnitPrice?: number;
  quantity: number;
  unitPriceForeign: number;
}

export interface CreateApBillInput {
  kind: AccApBillKind;
  vendor: Vendor;
  vendorProfile?: AccVendorProfile | null;
  purchaseOrder?: PurchaseOrder | null;
  linkedDebitForBill?: AccApBill | null;
  supplierInvoiceNo: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  billDate: string;
  dueDate: string;
  currency: string;
  exchangeRate: number;
  advanceDeductionQAR: number;
  retentionAmountQAR: number;
  notes?: string;
  lines: ApBillLineInput[];
  existingBills: AccApBill[];
  accounts: AccAccount[];
  settings: AccSettings;
  actor: AccActor;
}

export async function createAndPostApBill(input: CreateApBillInput): Promise<AccApBill> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  const { kind, vendor, vendorProfile, purchaseOrder, fiscalYear, period, accounts, settings, actor } = input;
  if (fiscalYear.status !== 'Open' || period.status !== 'Open') {
    throw new Error(`Period ${period.label} must be Open to post AP bills or debit notes.`);
  }

  const supplierInvoiceNo = (input.supplierInvoiceNo || '').trim();
  if (!supplierInvoiceNo) {
    throw new Error('Supplier invoice / reference number is required.');
  }
  const supplierInvoiceNoKey = normalizeSupplierInvoiceKey(vendor.id, supplierInvoiceNo);

  // Duplicate supplier invoice check (in-memory + live Firestore check)
  const localDup = input.existingBills.find(
    b => b.supplierInvoiceNoKey === supplierInvoiceNoKey && b.kind === kind && b.status !== 'Reversed'
  );
  if (localDup) {
    throw new Error(
      `Duplicate supplier ${kind === 'Bill' ? 'invoice' : 'debit note'} "${supplierInvoiceNo}" for ${vendor.name} (already posted as ${localDup.docNo}).`
    );
  }
  const dupSnap = await getDocs(
    query(collection(db, AP_BILLS_COL), where('supplierInvoiceNoKey', '==', supplierInvoiceNoKey))
  );
  const remoteDup = dupSnap.docs
    .map(d => d.data() as AccApBill)
    .find(b => b.kind === kind && b.status !== 'Reversed');
  if (remoteDup) {
    throw new Error(
      `Duplicate supplier ${kind === 'Bill' ? 'invoice' : 'debit note'} "${supplierInvoiceNo}" for ${vendor.name} (already posted as ${remoteDup.docNo}).`
    );
  }

  const currency = (input.currency || 'QAR').trim().toUpperCase();
  const exchangeRate = currency === 'QAR' ? 1 : Number(input.exchangeRate || 0);
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
    throw new Error('Exchange rate must be greater than zero.');
  }

  const accMap = new Map(accounts.map(a => [a.id, a]));
  const builtLines: AccApBillLine[] = input.lines
    .filter(l => (l.description || '').trim() && Number(l.quantity) > 0 && Number(l.unitPriceForeign) > 0)
    .map((l, idx) => {
      const acc = accMap.get(l.expenseAccountId);
      if (!acc || acc.level !== 'Posting' || !acc.active) {
        throw new Error(`Line ${idx + 1} requires an active Posting expense/asset account.`);
      }
      if (acc.costCentreRequired && !(l.costCentre || '').trim()) {
        throw new Error(`Cost centre is required for account ${acc.code} (${acc.nameEn}) on line ${idx + 1}.`);
      }
      const quantity = roundQAR(Number(l.quantity));
      const unitPriceForeign = roundQAR(Number(l.unitPriceForeign));
      const amountForeign = roundQAR(quantity * unitPriceForeign);
      const amountQAR = roundQAR(amountForeign * exchangeRate);
      return cleanForFirestore({
        lineNo: idx + 1,
        description: l.description.trim(),
        expenseAccountId: acc.id,
        expenseAccountCode: acc.code,
        expenseAccountNameEn: acc.nameEn,
        costCentre: (l.costCentre || '').trim() || undefined,
        project: (l.project || purchaseOrder?.project || '').trim() || undefined,
        poQty: l.poQty !== undefined ? Number(l.poQty) : undefined,
        poUnitPrice: l.poUnitPrice !== undefined ? Number(l.poUnitPrice) : undefined,
        quantity,
        unitPriceForeign,
        amountForeign,
        amountQAR,
      });
    });

  if (builtLines.length === 0) {
    throw new Error('Add at least one valid line item with quantity and unit price.');
  }

  const grossAmountForeign = roundQAR(builtLines.reduce((s, l) => s + l.amountForeign, 0));
  const grossAmountQAR = roundQAR(builtLines.reduce((s, l) => s + l.amountQAR, 0));
  const advanceDeductionQAR =
    kind === 'Bill' ? roundQAR(Math.max(0, Number(input.advanceDeductionQAR || 0))) : 0;
  const retentionAmountQAR = roundQAR(Math.max(0, Number(input.retentionAmountQAR || 0)));
  const netPayableQAR = roundQAR(grossAmountQAR - advanceDeductionQAR - retentionAmountQAR);

  if (netPayableQAR < 0) {
    throw new Error('Advance recovery and retention deductions cannot exceed gross bill amount.');
  }
  if (kind === 'DebitNote' && input.linkedDebitForBill) {
    if (netPayableQAR > roundQAR(input.linkedDebitForBill.balancePayableQAR + 0.005)) {
      throw new Error(
        `Debit note amount (QAR ${netPayableQAR.toFixed(2)}) exceeds open balance on ${input.linkedDebitForBill.docNo}.`
      );
    }
  }

  const payableAccId =
    vendorProfile?.payableAccountId || settings.defaultMappings.apControlAccountId || 'acc_2111';
  const advanceAccId = settings.defaultMappings.advanceToSuppliersAccountId || 'acc_1135';
  const retentionAccId = settings.defaultMappings.retentionPayableAccountId || 'acc_2113';

  await assertModuleMappingsValid({
    modules: ['ap'],
    accounts,
    settings,
    extraChecks: [
      { label: 'Supplier AP Control Account', module: 'ap', accountId: payableAccId, expectedTypes: ['Liability'] },
      ...builtLines.map(l => ({ label: `Bill Line #${l.lineNo} Account`, module: 'ap' as const, accountId: l.expenseAccountId })),
    ],
  });

  const jvLines: JournalLineInput[] = [];
  if (kind === 'Bill') {
    builtLines.forEach(l => {
      jvLines.push({
        accountId: l.expenseAccountId,
        debitForeign: l.amountQAR,
        creditForeign: 0,
        costCentre: l.costCentre,
        project: l.project,
        description: l.description,
      });
    });
    if (netPayableQAR > 0) {
      jvLines.push({
        accountId: payableAccId,
        debitForeign: 0,
        creditForeign: netPayableQAR,
        description: `AP Payable — ${vendor.name} (Inv ${supplierInvoiceNo})`,
      });
    }
    if (retentionAmountQAR > 0) {
      jvLines.push({
        accountId: retentionAccId,
        debitForeign: 0,
        creditForeign: retentionAmountQAR,
        description: `Retention Payable — ${vendor.name} (Inv ${supplierInvoiceNo})`,
      });
    }
    if (advanceDeductionQAR > 0) {
      jvLines.push({
        accountId: advanceAccId,
        debitForeign: 0,
        creditForeign: advanceDeductionQAR,
        description: `Advance recovery — ${vendor.name} (Inv ${supplierInvoiceNo})`,
      });
    }
  } else {
    if (netPayableQAR > 0) {
      jvLines.push({
        accountId: payableAccId,
        debitForeign: netPayableQAR,
        creditForeign: 0,
        description: `Debit Note — ${vendor.name} (${supplierInvoiceNo})`,
      });
    }
    if (retentionAmountQAR > 0) {
      jvLines.push({
        accountId: retentionAccId,
        debitForeign: retentionAmountQAR,
        creditForeign: 0,
        description: `Retention reduction — ${vendor.name}`,
      });
    }
    builtLines.forEach(l => {
      jvLines.push({
        accountId: l.expenseAccountId,
        debitForeign: 0,
        creditForeign: l.amountQAR,
        costCentre: l.costCentre,
        project: l.project,
        description: `Debit Note: ${l.description}`,
      });
    });
  }

  const billId = makeSafeId(kind === 'Bill' ? 'apb' : 'apdn');
  const postRes = await postToLedger({
    docType: kind === 'Bill' ? 'AP' : 'CN',
    journalType: 'Manual',
    sourceType: kind === 'Bill' ? 'AP_BILL' : 'AP_DEBIT_NOTE',
    sourceId: billId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: input.billDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `${kind === 'Bill' ? 'Purchase Bill' : 'Supplier Debit Note'} ${supplierInvoiceNo} — ${vendor.name}${purchaseOrder ? ` (LPO ${purchaseOrder.poNumber})` : ''}${currency !== 'QAR' ? ` [${currency} ${grossAmountForeign.toFixed(2)} @ ${exchangeRate}]` : ''}`,
    referenceNo: supplierInvoiceNo,
    lines: jvLines,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const now = new Date().toISOString();
  const poTotalQAR = purchaseOrder ? roundQAR(Number(purchaseOrder.totalAmount || 0)) : undefined;
  const priorPoBilled = purchaseOrder
    ? roundQAR(
        input.existingBills
          .filter(b => b.poId === purchaseOrder.id && b.kind === 'Bill' && b.status !== 'Reversed')
          .reduce((s, b) => s + b.grossAmountQAR, 0)
      )
    : 0;
  const poVarianceQAR =
    poTotalQAR !== undefined ? roundQAR(priorPoBilled + grossAmountQAR - poTotalQAR) : undefined;

  const dueDate = input.dueDate || addDaysISO(input.billDate, vendorProfile?.paymentTermsDays || 30);
  const record: AccApBill = cleanForFirestore({
    id: billId,
    docNo: postRes.journal.docNo,
    kind,
    source: purchaseOrder ? 'PurchaseOrder' : 'Manual',
    poId: purchaseOrder?.id,
    poNumber: purchaseOrder?.poNumber,
    poTotalQAR,
    poVarianceQAR,
    linkedDebitForBillId: input.linkedDebitForBill?.id,
    linkedDebitForDocNo: input.linkedDebitForBill?.docNo,
    vendorId: vendor.id,
    vendorCode: vendor.code || vendor.id.slice(0, 8),
    vendorName: vendor.name,
    supplierInvoiceNo,
    supplierInvoiceNoKey,
    fiscalYearId: fiscalYear.id,
    fiscalYearCode: fiscalYear.code,
    periodId: period.id,
    periodLabel: period.label,
    billDate: input.billDate,
    dueDate,
    currency,
    exchangeRate,
    grossAmountForeign,
    grossAmountQAR,
    advanceDeductionQAR,
    retentionAmountQAR,
    netPayableQAR,
    amountPaidQAR: 0,
    debitedAmountQAR: kind === 'DebitNote' && input.linkedDebitForBill ? netPayableQAR : 0,
    balancePayableQAR:
      kind === 'DebitNote'
        ? input.linkedDebitForBill
          ? 0
          : -netPayableQAR
        : netPayableQAR,
    retentionPaidQAR: 0,
    retentionBalanceQAR: kind === 'Bill' ? retentionAmountQAR : 0,
    payableAccountId: payableAccId,
    status:
      kind === 'DebitNote' && input.linkedDebitForBill
        ? 'Paid'
        : netPayableQAR === 0
          ? 'Paid'
          : 'Posted',
    notes: (input.notes || '').trim() || undefined,
    lines: builtLines,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    createdAt: now,
    createdBy: actor.userName,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, AP_BILLS_COL, billId), record);

  if (kind === 'DebitNote' && input.linkedDebitForBill) {
    const snap = await getDoc(doc(db, AP_BILLS_COL, input.linkedDebitForBill.id));
    if (snap.exists()) {
      const target = snap.data() as AccApBill;
      const nextDebited = roundQAR((target.debitedAmountQAR || 0) + netPayableQAR);
      const nextBal = Math.max(0, roundQAR(target.netPayableQAR - target.amountPaidQAR - nextDebited));
      const nextRetBal = Math.max(0, roundQAR((target.retentionBalanceQAR || 0) - retentionAmountQAR));
      batch.set(
        doc(db, AP_BILLS_COL, target.id),
        cleanForFirestore({
          debitedAmountQAR: nextDebited,
          balancePayableQAR: nextBal,
          retentionBalanceQAR: nextRetBal,
          status: deriveBillStatus({
            netPayableQAR: target.netPayableQAR,
            amountPaidQAR: target.amountPaidQAR,
            debitedAmountQAR: nextDebited,
            currentStatus: target.status,
          }),
          updatedAt: now,
          updatedBy: actor.userName,
        }),
        { merge: true }
      );
    }
  }

  addAuditLogToBatch(batch, {
    actor,
    action: kind === 'Bill' ? 'POST_AP_BILL' : 'POST_AP_DEBIT_NOTE',
    entityType: 'AccApBill',
    entityId: billId,
    summary: `Posted ${kind} ${record.docNo} (Supplier Ref: ${supplierInvoiceNo}) for ${vendor.name} — Net Payable QAR ${netPayableQAR.toFixed(2)}`,
    before: null,
    after: { docNo: record.docNo, poNumber: purchaseOrder?.poNumber || null, netPayableQAR },
  });

  await batch.commit();
  return record;
}

// ============================================================================
// SUPPLIER PAYMENTS, WHT DEDUCTION & MAKER != CHECKER APPROVAL
// ============================================================================

export interface CreateApPaymentInput {
  vendor: Vendor;
  vendorProfile?: AccVendorProfile | null;
  paymentKind: AccApPaymentKind;
  paymentMethod: AccApPaymentMethod;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  paymentDate: string;
  currency: string;
  exchangeRate: number;
  grossAmountForeign: number;
  applyWht: boolean;
  whtCategoryCode?: string;
  whtRatePct: number;
  bankAccountId: string;
  referenceNo?: string;
  chequeNo?: string;
  chequeDate?: string;
  notes?: string;
  allocations: Array<{ billId: string; amountQAR: number; appliedTo: 'Payable' | 'Retention' }>;
  bills: AccApBill[];
  accounts: AccAccount[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  workflowConfigs: ApprovalWorkflowConfig[];
  canPostImmediately: boolean;
  actor: AccActor;
}

async function applyPaymentPostingToLedger(params: {
  payment: AccApPayment;
  vendorProfile?: AccVendorProfile | null;
  settings: AccSettings;
  actor: AccActor;
  checkerRef?: ApproverRef | null;
  requireMakerChecker: boolean;
}): Promise<{ journalId: string; journalDocNo: string }> {
  const { payment, vendorProfile, settings, actor, checkerRef, requireMakerChecker } = params;
  const payableAccId =
    vendorProfile?.payableAccountId || settings.defaultMappings.apControlAccountId || 'acc_2111';
  const retentionAccId = settings.defaultMappings.retentionPayableAccountId || 'acc_2113';
  const advanceAccId = settings.defaultMappings.advanceToSuppliersAccountId || 'acc_1135';
  const whtAccId = settings.defaultMappings.whtPayableAccountId || 'acc_2131';

  const allocPayable = roundQAR(
    payment.allocations.filter(a => a.appliedTo === 'Payable').reduce((s, a) => s + a.amountQAR, 0)
  );
  const allocRetention = roundQAR(
    payment.allocations.filter(a => a.appliedTo === 'Retention').reduce((s, a) => s + a.amountQAR, 0)
  );
  const unalloc = Math.max(0, roundQAR(payment.grossAmountQAR - allocPayable - allocRetention));

  const jvLines: JournalLineInput[] = [];
  if (allocPayable > 0) {
    jvLines.push({
      accountId: payableAccId,
      debitForeign: allocPayable,
      creditForeign: 0,
      description: `Settle AP bills — ${payment.vendorName}`,
    });
  }
  if (allocRetention > 0) {
    jvLines.push({
      accountId: retentionAccId,
      debitForeign: allocRetention,
      creditForeign: 0,
      description: `Release retention payable — ${payment.vendorName}`,
    });
  }
  if (unalloc > 0) {
    jvLines.push({
      accountId: advanceAccId,
      debitForeign: unalloc,
      creditForeign: 0,
      description: `Advance payment to supplier — ${payment.vendorName}`,
    });
  }
  if (payment.whtAmountQAR > 0) {
    jvLines.push({
      accountId: whtAccId,
      debitForeign: 0,
      creditForeign: payment.whtAmountQAR,
      description: `WHT (${payment.whtRatePct}% ${payment.whtCategoryCode || ''}) withheld — ${payment.vendorName}`,
    });
  }
  if (payment.netDisbursedQAR > 0) {
    jvLines.push({
      accountId: payment.bankAccountId,
      debitForeign: 0,
      creditForeign: payment.netDisbursedQAR,
      description: `${payment.paymentMethod} disbursement to ${payment.vendorName}${payment.chequeNo ? ` (Chq #${payment.chequeNo})` : ''}`,
    });
  }

  const res = await postToLedger({
    docType: 'PV',
    journalType: 'Manual',
    sourceType: 'AP_PAYMENT',
    sourceId: payment.id,
    fiscalYearId: payment.fiscalYearId,
    periodId: payment.periodId,
    journalDate: payment.paymentDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Supplier Payment (${payment.paymentMethod}) — ${payment.vendorName}${payment.whtAmountQAR > 0 ? ` [WHT ${payment.whtRatePct}% = QAR ${payment.whtAmountQAR.toFixed(2)}]` : ''}${payment.notes ? `: ${payment.notes}` : ''}`,
    referenceNo: payment.chequeNo || payment.referenceNo || payment.vendorCode,
    lines: jvLines,
    maker: {
      userId: payment.makerId,
      empNo: payment.makerEmpNo,
      userName: payment.makerName,
      role: payment.makerRole,
    },
    makerUid: payment.makerUid,
    checker: checkerRef || null,
    assignedApprovers: payment.assignedApprovers,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker,
    allowOwnerSelfApproval: Boolean(settings.approvalThresholds.allowOwnerSelfApproval),
    systemPosted: !requireMakerChecker,
  });

  return { journalId: res.journal.id, journalDocNo: res.journal.docNo };
}

async function stampBillAllocationsInBatch(
  batch: ReturnType<typeof writeBatch>,
  allocations: AccApPaymentAllocation[],
  now: string,
  actorName: string
): Promise<void> {
  for (const alloc of allocations) {
    const snap = await getDoc(doc(db, AP_BILLS_COL, alloc.billId));
    if (!snap.exists()) continue;
    const bill = snap.data() as AccApBill;
    const nextPaid =
      alloc.appliedTo === 'Payable'
        ? roundQAR((bill.amountPaidQAR || 0) + alloc.amountQAR)
        : bill.amountPaidQAR || 0;
    const nextRetPaid =
      alloc.appliedTo === 'Retention'
        ? roundQAR((bill.retentionPaidQAR || 0) + alloc.amountQAR)
        : bill.retentionPaidQAR || 0;
    if (alloc.appliedTo === 'Payable' && nextPaid > roundQAR(bill.netPayableQAR - bill.debitedAmountQAR + 0.01)) {
      throw new Error(`Bill ${bill.docNo} balance has changed and cannot accept QAR ${alloc.amountQAR.toFixed(2)}.`);
    }
    const nextBal = Math.max(0, roundQAR(bill.netPayableQAR - nextPaid - bill.debitedAmountQAR));
    const nextRetBal = Math.max(0, roundQAR((bill.retentionAmountQAR || 0) - nextRetPaid));
    batch.set(
      doc(db, AP_BILLS_COL, bill.id),
      cleanForFirestore({
        amountPaidQAR: nextPaid,
        balancePayableQAR: nextBal,
        retentionPaidQAR: nextRetPaid,
        retentionBalanceQAR: nextRetBal,
        status: deriveBillStatus({
          netPayableQAR: bill.netPayableQAR,
          amountPaidQAR: nextPaid,
          debitedAmountQAR: bill.debitedAmountQAR,
          currentStatus: bill.status,
        }),
        updatedAt: now,
        updatedBy: actorName,
      }),
      { merge: true }
    );
  }
}

export async function submitOrPostApPayment(input: CreateApPaymentInput): Promise<AccApPayment> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  const { vendor, vendorProfile, paymentKind, paymentMethod, fiscalYear, period, accounts, settings, workflowConfigs, actor } = input;
  if (fiscalYear.status !== 'Open' || period.status !== 'Open') {
    throw new Error(`Period ${period.label} must be Open for supplier payments.`);
  }

  const currency = (input.currency || 'QAR').trim().toUpperCase();
  const exchangeRate = currency === 'QAR' ? 1 : Number(input.exchangeRate || 0);
  const grossAmountForeign = roundQAR(Number(input.grossAmountForeign || 0));
  const grossAmountQAR = roundQAR(grossAmountForeign * exchangeRate);
  if (grossAmountQAR <= 0 || exchangeRate <= 0) {
    throw new Error('Payment amount and exchange rate must be greater than zero.');
  }

  const effectiveBankAccId =
    paymentMethod === 'PDC'
      ? settings.defaultMappings.pdcPayableAccountId || 'acc_2112'
      : input.bankAccountId;
  const bankAcc = accounts.find(a => a.id === effectiveBankAccId);
  if (!bankAcc || bankAcc.level !== 'Posting' || !bankAcc.active) {
    throw new Error('Select an active Bank / PDC Payable GL account.');
  }
  if ((paymentMethod === 'Cheque' || paymentMethod === 'PDC') && !(input.chequeNo || '').trim()) {
    throw new Error('Cheque number is required for Cheque and PDC payments.');
  }
  if (paymentMethod === 'PDC' && !(input.chequeDate || '').trim()) {
    throw new Error('Maturity date is required for PDC payments.');
  }

  await assertModuleMappingsValid({
    modules: input.applyWht ? ['ap', 'banking', 'tax'] : ['ap', 'banking'],
    accounts,
    settings,
    extraChecks: [
      { label: 'Supplier Payment Bank / PDC Account', module: 'banking', accountId: effectiveBankAccId, expectedTypes: paymentMethod === 'PDC' ? ['Liability'] : ['Asset'] },
      { label: 'Supplier AP Control Account', module: 'ap', accountId: vendorProfile?.payableAccountId || settings.defaultMappings.apControlAccountId || 'acc_2111', expectedTypes: ['Liability'] },
    ],
  });

  const resolvedWht = getEffectiveWhtRate(
    input.rateSettings,
    settings,
    input.whtCategoryCode || 'NR_SERVICES',
    input.paymentDate
  );
  const whtRatePct = input.applyWht
    ? Math.max(0, Math.min(100, Number(input.whtRatePct ?? resolvedWht.ratePct)))
    : 0;
  const whtAmountQAR = roundQAR(grossAmountQAR * (whtRatePct / 100));
  const netDisbursedQAR = roundQAR(grossAmountQAR - whtAmountQAR);
  if (netDisbursedQAR < 0) throw new Error('Withholding tax cannot exceed gross payment.');

  const billMap = new Map(input.bills.map(b => [b.id, b]));
  const normalizedAllocs: AccApPaymentAllocation[] = [];
  if (paymentKind !== 'AdvancePayment') {
    for (const a of input.allocations) {
      const amt = roundQAR(Math.max(0, Number(a.amountQAR || 0)));
      if (amt <= 0) continue;
      const bill = billMap.get(a.billId);
      if (!bill || bill.vendorId !== vendor.id) {
        throw new Error('Allocation references an invalid supplier bill.');
      }
      const cap = a.appliedTo === 'Retention' ? bill.retentionBalanceQAR : bill.balancePayableQAR;
      if (amt > roundQAR(cap + 0.005)) {
        throw new Error(
          `Allocation for ${bill.docNo} (QAR ${amt.toFixed(2)}) exceeds open ${a.appliedTo.toLowerCase()} balance (QAR ${cap.toFixed(2)}).`
        );
      }
      normalizedAllocs.push({
        billId: bill.id,
        billDocNo: bill.docNo,
        supplierInvoiceNo: bill.supplierInvoiceNo,
        amountQAR: amt,
        appliedTo: a.appliedTo,
      });
    }
  }

  const allocatedAmountQAR = roundQAR(normalizedAllocs.reduce((s, a) => s + a.amountQAR, 0));
  if (allocatedAmountQAR > roundQAR(grossAmountQAR + 0.005)) {
    throw new Error('Total allocated amount cannot exceed gross payment amount.');
  }
  const unallocatedAmountQAR = Math.max(0, roundQAR(grossAmountQAR - allocatedAmountQAR));

  const threshold = Number(
    getEffectiveApprovalThresholds(input.rateSettings, settings, input.paymentDate).value.supplierPaymentApprovalAboveQAR ?? 5000
  );
  const needsApproval = !input.canPostImmediately || grossAmountQAR > threshold;

  const checker =
    resolveApprover(workflowConfigs, 'supplierPayment', 'financeChecker') ||
    settings.approvers.paymentApprover ||
    settings.approvers.journalChecker;
  const gm =
    resolveApprover(workflowConfigs, 'supplierPayment', 'gmApproval') ||
    settings.approvers.journalGmApprover;
  const assignedApprovers: Record<string, ApproverRef> = {};
  if (checker?.employeeId) assignedApprovers.financeChecker = checker;
  if (gm?.employeeId) assignedApprovers.gmApproval = gm;

  const id = makeSafeId('app');
  const now = new Date().toISOString();
  const authUid = auth.currentUser?.uid || '';
  let payment: AccApPayment = cleanForFirestore({
    id,
    docNo: `PV-REQ-${id.slice(-6).toUpperCase()}`,
    vendorId: vendor.id,
    vendorCode: vendor.code || vendor.id.slice(0, 8),
    vendorName: vendor.name,
    paymentKind,
    paymentMethod,
    fiscalYearId: fiscalYear.id,
    fiscalYearCode: fiscalYear.code,
    periodId: period.id,
    periodLabel: period.label,
    paymentDate: input.paymentDate,
    currency,
    exchangeRate,
    grossAmountForeign,
    grossAmountQAR,
    whtCategoryCode: input.applyWht ? input.whtCategoryCode || 'NR_SERVICES' : undefined,
    whtRatePct,
    ratePctApplied: input.applyWht ? whtRatePct : undefined,
    ruleVersionId: input.applyWht ? resolvedWht.versionId : undefined,
    whtAmountQAR,
    netDisbursedQAR,
    allocatedAmountQAR,
    unallocatedAmountQAR,
    bankAccountId: effectiveBankAccId,
    bankAccountLabel: `${bankAcc.code} — ${bankAcc.nameEn}`,
    referenceNo: (input.referenceNo || '').trim() || undefined,
    chequeNo: (input.chequeNo || '').trim() || undefined,
    chequeDate: (input.chequeDate || '').trim() || undefined,
    allocations: normalizedAllocs,
    status: needsApproval ? 'Pending Approval' : 'Posted',
    makerId: actor.userId,
    makerUid: authUid,
    makerEmpNo: actor.empNo,
    makerName: actor.userName,
    makerRole: actor.role,
    postedByUid: !needsApproval ? authUid : undefined,
    systemPosted: !needsApproval ? true : undefined,
    assignedApprovers: Object.keys(assignedApprovers).length > 0 ? assignedApprovers : undefined,
    notes: (input.notes || '').trim() || undefined,
    createdAt: now,
    updatedAt: now,
  });

  const batch = writeBatch(db);
  if (!needsApproval) {
    const posted = await applyPaymentPostingToLedger({
      payment,
      vendorProfile,
      settings,
      actor,
      requireMakerChecker: false,
    });
    payment = cleanForFirestore({
      ...payment,
      docNo: posted.journalDocNo,
      journalId: posted.journalId,
      journalDocNo: posted.journalDocNo,
      allocations: normalizedAllocs.map(a => ({ ...a, allocatedAt: now, journalDocNo: posted.journalDocNo })),
    });
    await stampBillAllocationsInBatch(batch, payment.allocations, now, actor.userName);
  }

  batch.set(doc(db, AP_PAYMENTS_COL, id), payment);
  addAuditLogToBatch(batch, {
    actor,
    action: needsApproval ? 'SUBMIT_AP_PAYMENT' : 'POST_AP_PAYMENT',
    entityType: 'AccApPayment',
    entityId: id,
    summary: `${needsApproval ? 'Submitted for approval' : 'Posted'} supplier payment ${payment.docNo} to ${vendor.name} — Gross QAR ${grossAmountQAR.toFixed(2)}, WHT QAR ${whtAmountQAR.toFixed(2)}, Net QAR ${netDisbursedQAR.toFixed(2)}`,
    before: null,
    after: { docNo: payment.docNo, status: payment.status, grossAmountQAR, whtAmountQAR },
  });

  await batch.commit();
  return payment;
}

export function canUserApproveApPayment(params: {
  payment: AccApPayment;
  currentUser?: Employee | null;
  currentRole?: string | null;
  workflowConfigs: ApprovalWorkflowConfig[];
  settings: AccSettings;
}): { allowed: boolean; reason?: string } {
  const { payment, currentUser, currentRole, workflowConfigs, settings } = params;
  const uid = currentUser?.id || '';
  const empNo = (currentUser?.empNo || '').trim();
  const authUid = auth.currentUser?.uid || '';
  const isMaker =
    (uid && uid === payment.makerId) ||
    (empNo && payment.makerEmpNo && empNo === payment.makerEmpNo.trim()) ||
    (authUid && payment.makerUid && authUid === payment.makerUid);
  const effectiveRole = (currentRole || currentUser?.role || '').trim();
  const canOwnerSelfApprove = Boolean(
    settings.approvalThresholds.allowOwnerSelfApproval === true &&
    (effectiveRole === 'Super Admin' || effectiveRole === 'General Manager')
  );
  if (isMaker && !canOwnerSelfApprove) {
    return { allowed: false, reason: 'Maker and Checker must be different individuals.' };
  }
  const requiresGm = payment.grossAmountQAR > (settings.approvalThresholds.gmApprovalAboveQAR || 50000);
  const allowed = authorizeWorkflowStageAction({
    moduleKey: 'supplierPayment',
    stageKey: requiresGm ? 'gmApproval' : 'financeChecker',
    currentUser,
    currentRole,
    configs: workflowConfigs,
    assignedApprovers: payment.assignedApprovers,
    fallbackRoles: requiresGm
      ? ['General Manager', 'Super Admin']
      : ['Finance/Payroll Officer', 'General Manager', 'Super Admin'],
  });
  if (!allowed) {
    return {
      allowed: false,
      reason: requiresGm
        ? 'Requires GM / Super Admin or assigned GM Payment Approver.'
        : 'Requires assigned Finance Checker / Payment Approver (or Finance Officer / GM / Super Admin).',
    };
  }
  return { allowed: true };
}

export async function approveAndPostApPayment(params: {
  payment: AccApPayment;
  vendorProfile?: AccVendorProfile | null;
  currentUser?: Employee | null;
  currentRole?: string | null;
  workflowConfigs: ApprovalWorkflowConfig[];
  settings: AccSettings;
  actor: AccActor;
}): Promise<{ journalDocNo: string }> {
  const { payment, vendorProfile, currentUser, currentRole, workflowConfigs, settings, actor } = params;
  if (payment.status !== 'Pending Approval') {
    throw new Error('Only Pending Approval supplier payments can be approved.');
  }
  const perm = canUserApproveApPayment({ payment, currentUser, currentRole, workflowConfigs, settings });
  if (!perm.allowed) throw new Error(perm.reason || 'Not authorized to approve payment.');

  await assertModuleMappingsValid({
    modules: payment.whtAmountQAR > 0 ? ['ap', 'banking', 'tax'] : ['ap', 'banking'],
    settings,
    extraChecks: [
      { label: 'Payment Bank / PDC Account', module: 'banking', accountId: payment.bankAccountId },
      { label: 'Supplier AP Control Account', module: 'ap', accountId: vendorProfile?.payableAccountId || settings.defaultMappings.apControlAccountId || 'acc_2111', expectedTypes: ['Liability'] },
    ],
  });

  const checkerRef: ApproverRef = {
    employeeId: actor.userId,
    empNo: actor.empNo,
    name: actor.userName,
    designation: actor.role,
    department: currentUser?.department || '',
    email: currentUser?.email || '',
  };

  const posted = await applyPaymentPostingToLedger({
    payment,
    vendorProfile,
    settings,
    actor,
    checkerRef,
    requireMakerChecker: true,
  });

  const now = new Date().toISOString();
  const authUid = auth.currentUser?.uid || '';
  const isSelfApproved = Boolean(
    settings.approvalThresholds.allowOwnerSelfApproval === true &&
    ((actor.userId === payment.makerId) ||
      (payment.makerEmpNo && actor.empNo && payment.makerEmpNo.trim() === actor.empNo.trim()) ||
      (authUid && payment.makerUid && authUid === payment.makerUid))
  );
  const stampedAllocs = payment.allocations.map(a => ({
    ...a,
    allocatedAt: now,
    journalDocNo: posted.journalDocNo,
  }));

  const batch = writeBatch(db);
  await stampBillAllocationsInBatch(batch, stampedAllocs, now, actor.userName);
  batch.set(
    doc(db, AP_PAYMENTS_COL, payment.id),
    cleanForFirestore({
      docNo: posted.journalDocNo,
      status: 'Posted',
      allocations: stampedAllocs,
      checkerId: actor.userId,
      checkerUid: authUid,
      checkerEmpNo: actor.empNo,
      checkerName: actor.userName,
      selfApproved: isSelfApproved ? true : undefined,
      approvedAt: now,
      journalId: posted.journalId,
      journalDocNo: posted.journalDocNo,
      updatedAt: now,
    }),
    { merge: true }
  );
  addAuditLogToBatch(batch, {
    actor,
    action: isSelfApproved ? 'OWNER_SELF_APPROVAL_OVERRIDE' : 'APPROVE_AP_PAYMENT',
    entityType: 'AccApPayment',
    entityId: payment.id,
    summary: `Approved & posted supplier payment ${posted.journalDocNo} to ${payment.vendorName} (Gross QAR ${payment.grossAmountQAR.toFixed(2)})${isSelfApproved ? ' [Owner Self-Approval Override]' : ''}`,
    before: { status: 'Pending Approval' },
    after: { status: 'Posted', journalDocNo: posted.journalDocNo, checkerName: actor.userName, selfApproved: isSelfApproved },
  });
  await batch.commit();
  return { journalDocNo: posted.journalDocNo };
}

export async function rejectApPayment(params: {
  payment: AccApPayment;
  reason: string;
  actor: AccActor;
}): Promise<void> {
  const { payment, reason, actor } = params;
  if (payment.status !== 'Pending Approval') {
    throw new Error('Only Pending Approval payments can be rejected.');
  }
  const authUid = auth.currentUser?.uid || '';
  if (
    payment.makerId === actor.userId ||
    (payment.makerEmpNo && actor.empNo && payment.makerEmpNo.trim() === actor.empNo.trim()) ||
    (authUid && payment.makerUid && authUid === payment.makerUid)
  ) {
    throw new Error('Maker cannot reject their own payment request.');
  }
  if (reason.trim().length < 3) throw new Error('Enter a rejection reason.');
  const now = new Date().toISOString();
  const batch = writeBatch(db);
  batch.set(
    doc(db, AP_PAYMENTS_COL, payment.id),
    cleanForFirestore({
      status: 'Rejected',
      rejectedReason: reason.trim(),
      rejectedBy: actor.userName,
      rejectedAt: now,
      updatedAt: now,
    }),
    { merge: true }
  );
  addAuditLogToBatch(batch, {
    actor,
    action: 'REJECT_AP_PAYMENT',
    entityType: 'AccApPayment',
    entityId: payment.id,
    summary: `Rejected supplier payment ${payment.docNo}: ${reason.trim()}`,
    before: { status: 'Pending Approval' },
    after: { status: 'Rejected', rejectedReason: reason.trim() },
  });
  await batch.commit();
}

export async function applyUnallocatedSupplierAdvanceToBill(params: {
  payment: AccApPayment;
  bill: AccApBill;
  amountQAR: number;
  applyDate: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  settings: AccSettings;
  actor: AccActor;
}): Promise<{ journalDocNo: string }> {
  const { payment, bill, applyDate, fiscalYear, period, settings, actor } = params;
  const amt = roundQAR(Number(params.amountQAR || 0));
  if (payment.status !== 'Posted') throw new Error('Only Posted payments can be applied.');
  if (amt <= 0 || amt > roundQAR(payment.unallocatedAmountQAR + 0.005)) {
    throw new Error('Amount exceeds unallocated supplier advance balance.');
  }
  if (amt > roundQAR(bill.balancePayableQAR + 0.005)) {
    throw new Error('Amount exceeds bill open payable balance.');
  }

  const payableAccId = bill.payableAccountId || settings.defaultMappings.apControlAccountId || 'acc_2111';
  const advanceAccId = settings.defaultMappings.advanceToSuppliersAccountId || 'acc_1135';

  await assertModuleMappingsValid({
    modules: ['ap'],
    settings,
    extraChecks: [
      { label: 'Supplier AP Control Account', module: 'ap', accountId: payableAccId, expectedTypes: ['Liability'] },
      { label: 'Advance to Suppliers Account', module: 'ap', accountId: advanceAccId, expectedTypes: ['Asset'] },
    ],
  });

  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Manual',
    sourceType: 'AP_ADVANCE_APPLY',
    sourceId: `${payment.id}_${bill.id}_${Date.now()}`,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: applyDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Apply Supplier Advance ${payment.docNo} to Bill ${bill.docNo} (${bill.vendorName})`,
    referenceNo: `${payment.docNo}/${bill.docNo}`,
    lines: [
      { accountId: payableAccId, debitForeign: amt, creditForeign: 0, description: `Settle bill ${bill.docNo}` },
      { accountId: advanceAccId, debitForeign: 0, creditForeign: amt, description: `Release advance ${payment.docNo}` },
    ],
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const now = new Date().toISOString();
  const nextAllocs: AccApPaymentAllocation[] = [
    ...(payment.allocations || []),
    {
      billId: bill.id,
      billDocNo: bill.docNo,
      supplierInvoiceNo: bill.supplierInvoiceNo,
      amountQAR: amt,
      appliedTo: 'Payable',
      allocatedAt: now,
      journalDocNo: postRes.journal.docNo,
    },
  ];
  const nextAllocated = roundQAR(payment.allocatedAmountQAR + amt);
  const nextUnallocated = Math.max(0, roundQAR(payment.grossAmountQAR - nextAllocated));

  const batch = writeBatch(db);
  batch.set(
    doc(db, AP_PAYMENTS_COL, payment.id),
    cleanForFirestore({
      allocations: nextAllocs,
      allocatedAmountQAR: nextAllocated,
      unallocatedAmountQAR: nextUnallocated,
      updatedAt: now,
    }),
    { merge: true }
  );
  await stampBillAllocationsInBatch(batch, [nextAllocs[nextAllocs.length - 1]], now, actor.userName);
  addAuditLogToBatch(batch, {
    actor,
    action: 'APPLY_SUPPLIER_ADVANCE',
    entityType: 'AccApPayment',
    entityId: payment.id,
    summary: `Applied QAR ${amt.toFixed(2)} advance from ${payment.docNo} to ${bill.docNo} (${postRes.journal.docNo})`,
    before: { unallocatedAmountQAR: payment.unallocatedAmountQAR },
    after: { unallocatedAmountQAR: nextUnallocated, journalDocNo: postRes.journal.docNo },
  });
  await batch.commit();
  return { journalDocNo: postRes.journal.docNo };
}

// ============================================================================
// AP AGEING & SUPPLIER STATEMENTS
// ============================================================================

export interface SupplierAgeingRow {
  vendor: Vendor;
  profile?: AccVendorProfile;
  current: number;
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d91_120: number;
  over120: number;
  totalPayable: number;
  retentionBalance: number;
  unallocatedAdvances: number;
  netPayable: number;
  openBillCount: number;
}

export function computeApAgeing(params: {
  vendors: Vendor[];
  profiles: AccVendorProfile[];
  bills: AccApBill[];
  payments: AccApPayment[];
  asOfDate: string;
}) {
  const { vendors, profiles, bills, payments, asOfDate } = params;
  const profileMap = new Map(profiles.map(p => [p.vendorId, p]));

  const rows: SupplierAgeingRow[] = vendors.map(vendor => {
    let current = 0;
    let d1_30 = 0;
    let d31_60 = 0;
    let d61_90 = 0;
    let d91_120 = 0;
    let over120 = 0;
    let retentionBalance = 0;
    let openBillCount = 0;

    bills
      .filter(b => b.vendorId === vendor.id && b.status !== 'Reversed' && b.billDate <= asOfDate)
      .forEach(bill => {
        retentionBalance = roundQAR(retentionBalance + (bill.retentionBalanceQAR || 0));
        const bal = roundQAR(bill.balancePayableQAR || 0);
        if (Math.abs(bal) < 0.005) return;
        if (bill.kind === 'DebitNote') {
          current = roundQAR(current + bal);
          return;
        }
        openBillCount++;
        const overdueDays = diffDaysISO(bill.dueDate, asOfDate) ?? 0;
        if (overdueDays <= 0) current = roundQAR(current + bal);
        else if (overdueDays <= 30) d1_30 = roundQAR(d1_30 + bal);
        else if (overdueDays <= 60) d31_60 = roundQAR(d31_60 + bal);
        else if (overdueDays <= 90) d61_90 = roundQAR(d61_90 + bal);
        else if (overdueDays <= 120) d91_120 = roundQAR(d91_120 + bal);
        else over120 = roundQAR(over120 + bal);
      });

    const unallocatedAdvances = roundQAR(
      payments
        .filter(p => p.vendorId === vendor.id && p.status === 'Posted' && p.paymentDate <= asOfDate)
        .reduce((s, p) => s + (p.unallocatedAmountQAR || 0), 0)
    );
    const totalPayable = roundQAR(current + d1_30 + d31_60 + d61_90 + d91_120 + over120);
    return {
      vendor,
      profile: profileMap.get(vendor.id),
      current,
      d1_30,
      d31_60,
      d61_90,
      d91_120,
      over120,
      totalPayable,
      retentionBalance,
      unallocatedAdvances,
      netPayable: roundQAR(totalPayable - unallocatedAdvances),
      openBillCount,
    };
  });

  const totals = rows.reduce(
    (acc, r) => ({
      current: roundQAR(acc.current + r.current),
      d1_30: roundQAR(acc.d1_30 + r.d1_30),
      d31_60: roundQAR(acc.d31_60 + r.d31_60),
      d61_90: roundQAR(acc.d61_90 + r.d61_90),
      d91_120: roundQAR(acc.d91_120 + r.d91_120),
      over120: roundQAR(acc.over120 + r.over120),
      totalPayable: roundQAR(acc.totalPayable + r.totalPayable),
      retentionBalance: roundQAR(acc.retentionBalance + r.retentionBalance),
      unallocatedAdvances: roundQAR(acc.unallocatedAdvances + r.unallocatedAdvances),
      netPayable: roundQAR(acc.netPayable + r.netPayable),
    }),
    {
      current: 0,
      d1_30: 0,
      d31_60: 0,
      d61_90: 0,
      d91_120: 0,
      over120: 0,
      totalPayable: 0,
      retentionBalance: 0,
      unallocatedAdvances: 0,
      netPayable: 0,
    }
  );
  return { rows, totals };
}

export interface SupplierStatementEntry {
  id: string;
  date: string;
  docNo: string;
  type: string;
  reference: string;
  description: string;
  debitQAR: number;  // decreases AP payable (payments / debit notes)
  creditQAR: number; // increases AP payable (bills)
  runningBalanceQAR: number;
}

export function computeSupplierStatement(params: {
  vendor: Vendor;
  bills: AccApBill[];
  payments: AccApPayment[];
  fromDate: string;
  toDate: string;
}) {
  const { vendor, bills, payments, fromDate, toDate } = params;
  const raw: Array<Omit<SupplierStatementEntry, 'runningBalanceQAR'>> = [];

  bills
    .filter(b => b.vendorId === vendor.id && b.status !== 'Reversed')
    .forEach(bill => {
      raw.push({
        id: bill.id,
        date: bill.billDate,
        docNo: bill.docNo,
        type: bill.kind === 'Bill' ? 'Purchase Bill' : 'Debit Note',
        reference: bill.supplierInvoiceNo,
        description:
          bill.kind === 'Bill'
            ? `${bill.poNumber ? `LPO ${bill.poNumber} • ` : ''}Net Payable${bill.retentionAmountQAR > 0 ? ` (excl. Ret ${bill.retentionAmountQAR.toFixed(2)})` : ''}`
            : bill.linkedDebitForDocNo
              ? `Debit Note against ${bill.linkedDebitForDocNo}`
              : 'Supplier Debit Note',
        debitQAR: bill.kind === 'DebitNote' ? bill.netPayableQAR : 0,
        creditQAR: bill.kind === 'Bill' ? bill.netPayableQAR : 0,
      });
    });

  payments
    .filter(p => p.vendorId === vendor.id && p.status === 'Posted' && p.paymentKind !== 'RetentionRelease')
    .forEach(p => {
      raw.push({
        id: p.id,
        date: p.paymentDate,
        docNo: p.docNo,
        type: p.paymentKind === 'AdvancePayment' ? 'Advance' : `Payment (${p.paymentMethod})`,
        reference: p.chequeNo || p.referenceNo || '—',
        description:
          p.whtAmountQAR > 0
            ? `Gross settlement incl. WHT QAR ${p.whtAmountQAR.toFixed(2)} (${p.whtRatePct}%)`
            : p.notes || 'Supplier disbursement',
        debitQAR: p.grossAmountQAR,
        creditQAR: 0,
      });
    });

  raw.sort((a, b) => a.date.localeCompare(b.date) || a.docNo.localeCompare(b.docNo));

  let openingBalanceQAR = 0;
  let totalDebitQAR = 0;
  let totalCreditQAR = 0;
  const entries: SupplierStatementEntry[] = [];

  raw.forEach(item => {
    if (fromDate && item.date < fromDate) {
      openingBalanceQAR = roundQAR(openingBalanceQAR + item.creditQAR - item.debitQAR);
    } else if (!toDate || item.date <= toDate) {
      totalDebitQAR = roundQAR(totalDebitQAR + item.debitQAR);
      totalCreditQAR = roundQAR(totalCreditQAR + item.creditQAR);
      entries.push({ ...item, runningBalanceQAR: 0 });
    }
  });

  let running = openingBalanceQAR;
  entries.forEach(e => {
    running = roundQAR(running + e.creditQAR - e.debitQAR);
    e.runningBalanceQAR = running;
  });

  return { openingBalanceQAR, totalDebitQAR, totalCreditQAR, closingBalanceQAR: running, entries };
}
