import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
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
import { ApprovalWorkflowConfig, ApproverRef, Employee, ProjectRevenueRecord } from '../../types';
import { addDaysISO, diffDaysISO, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import { authorizeWorkflowStageAction, resolveApprover } from '../../utils/workflowApproverUtils';
import { addAuditLogToBatch } from './accountingAuditService';
import { assertModuleMappingsValid } from './mappingHealthService';
import {
  AccAccount,
  AccActor,
  AccArEclBucketRow,
  AccArEclRun,
  AccArInvoice,
  AccArInvoiceKind,
  AccArInvoiceLine,
  AccArInvoiceStatus,
  AccArPaymentMethod,
  AccArReceipt,
  AccArReceiptAllocation,
  AccArReceiptKind,
  AccArWriteOff,
  AccBalance,
  AccCustomer,
  AccEclMatrixSettings,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccRateSettings,
  AccSettings,
} from './accountingTypes';
import { JournalLineInput, postToLedger, reversePostedJournal } from './postingEngine';
import { getEffectiveEclMatrix } from './rateRulesService';

const CUSTOMERS_COL = 'acc_customers';
const INVOICES_COL = 'acc_ar_invoices';
const RECEIPTS_COL = 'acc_ar_receipts';
const WRITEOFFS_COL = 'acc_ar_writeoffs';
const ECL_RUNS_COL = 'acc_ar_ecl_runs';
const PROJECT_REVENUES_COL = 'project_revenues'; // STRICTLY READ-ONLY

function makeSafeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Normalizes YYYY-MM-DD, ISO timestamps, or DD/MM/YYYY strings (from legacy project_revenues) into YYYY-MM-DD.
 */
export function normalizeToIsoDate(raw?: string | null, fallback?: string): string {
  const fb = fallback || getQatarTodayISO();
  if (!raw) return fb;
  const s = String(raw).trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(s);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return fb;
}

export function findMatchingPeriod(
  isoDate: string,
  periods: AccPeriod[],
  fiscalYears: AccFiscalYear[]
): { fiscalYear: AccFiscalYear; period: AccPeriod } | null {
  const period = periods.find(p => isoDate >= p.startDate && isoDate <= p.endDate);
  if (!period) return null;
  const fiscalYear = fiscalYears.find(y => y.id === period.fiscalYearId);
  if (!fiscalYear) return null;
  return { fiscalYear, period };
}

function deriveInvoiceStatus(params: {
  netReceivableQAR: number;
  amountReceivedQAR: number;
  creditedAmountQAR: number;
  writtenOffAmountQAR: number;
  retentionBalanceQAR: number;
  currentStatus?: AccArInvoiceStatus;
}): AccArInvoiceStatus {
  if (params.currentStatus === 'Reversed') return 'Reversed';
  const rem = roundQAR(
    params.netReceivableQAR -
      params.amountReceivedQAR -
      params.creditedAmountQAR -
      params.writtenOffAmountQAR
  );
  if (rem <= 0.005) {
    if (params.writtenOffAmountQAR > 0 && params.amountReceivedQAR <= 0.005) {
      return 'Written Off';
    }
    return 'Paid';
  }
  if (
    params.amountReceivedQAR > 0.005 ||
    params.creditedAmountQAR > 0.005 ||
    params.writtenOffAmountQAR > 0.005
  ) {
    return 'Partially Paid';
  }
  return 'Posted';
}

// ============================================================================
// READ FETCHERS
// ============================================================================

export async function fetchArCustomers(): Promise<AccCustomer[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, CUSTOMERS_COL), orderBy('nameEn', 'asc')));
    return snap.docs.map(d => d.data() as AccCustomer);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, CUSTOMERS_COL);
    throw err;
  }
}

export async function fetchArInvoices(): Promise<AccArInvoice[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, INVOICES_COL), orderBy('createdAt', 'desc')));
    return snap.docs.map(d => d.data() as AccArInvoice);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, INVOICES_COL);
    throw err;
  }
}

export async function fetchArReceipts(): Promise<AccArReceipt[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, RECEIPTS_COL), orderBy('createdAt', 'desc')));
    return snap.docs.map(d => d.data() as AccArReceipt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, RECEIPTS_COL);
    throw err;
  }
}

export async function fetchArWriteOffs(): Promise<AccArWriteOff[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, WRITEOFFS_COL), orderBy('createdAt', 'desc')));
    return snap.docs.map(d => d.data() as AccArWriteOff);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, WRITEOFFS_COL);
    throw err;
  }
}

export async function fetchArEclRuns(): Promise<AccArEclRun[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, ECL_RUNS_COL), orderBy('postedAt', 'desc')));
    return snap.docs.map(d => d.data() as AccArEclRun);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, ECL_RUNS_COL);
    throw err;
  }
}

/**
 * STRICTLY READ-ONLY fetch of existing `project_revenues` collection merged with any in-memory HRContext records.
 * Never writes to `project_revenues`.
 */
export async function fetchReadOnlyProjectRevenues(
  hrFallback: ProjectRevenueRecord[] = []
): Promise<ProjectRevenueRecord[]> {
  const map = new Map<string, ProjectRevenueRecord>();
  (hrFallback || []).forEach(r => {
    if (r?.id) map.set(r.id, r);
  });
  if (!isFirestoreQuotaExhausted()) {
    try {
      const snap = await getDocs(collection(db, PROJECT_REVENUES_COL));
      snap.docs.forEach(d => {
        const data = d.data() as ProjectRevenueRecord & { _deleted?: boolean };
        if (data && !data._deleted) {
          map.set(data.id || d.id, { ...data, id: data.id || d.id });
        }
      });
    } catch {
      // Fall back silently to HRContext snapshot if rules or quota limit direct list
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    normalizeToIsoDate(b.invoiceDate).localeCompare(normalizeToIsoDate(a.invoiceDate))
  );
}

// ============================================================================
// CUSTOMER MASTER (acc_customers)
// ============================================================================

export interface SaveCustomerInput {
  existingId?: string;
  code?: string;
  nameEn: string;
  nameAr?: string;
  crNumber?: string;
  taxId?: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  address?: string;
  paymentTermsDays: number;
  creditLimitQAR: number;
  receivableAccountId: string;
  notes?: string;
  existingCustomers: AccCustomer[];
  actor: AccActor;
}

export async function saveArCustomer(input: SaveCustomerInput): Promise<AccCustomer> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const nameEn = (input.nameEn || '').trim();
  if (!nameEn) throw new Error('Customer English name is required.');
  if (!input.receivableAccountId) throw new Error('Receivable GL account is required.');

  const now = new Date().toISOString();
  const existing = input.existingId
    ? input.existingCustomers.find(c => c.id === input.existingId) || null
    : null;

  let code = (input.code || existing?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!code) {
    const nextIdx = input.existingCustomers.length + 1;
    code = `CUST-${String(nextIdx).padStart(3, '0')}`;
    const used = new Set(input.existingCustomers.map(c => c.code.toUpperCase()));
    let n = nextIdx;
    while (used.has(code)) {
      n++;
      code = `CUST-${String(n).padStart(3, '0')}`;
    }
  } else {
    const dup = input.existingCustomers.find(
      c => c.code.toUpperCase() === code && c.id !== existing?.id
    );
    if (dup) throw new Error(`Customer code "${code}" is already in use by ${dup.nameEn}.`);
  }

  const id = existing?.id || makeSafeId('cust');
  const payload: AccCustomer = cleanForFirestore({
    id,
    code,
    nameEn,
    nameAr: (input.nameAr || '').trim() || undefined,
    crNumber: (input.crNumber || '').trim() || undefined,
    taxId: (input.taxId || '').trim() || undefined,
    contactPerson: (input.contactPerson || '').trim() || undefined,
    email: (input.email || '').trim() || undefined,
    phone: (input.phone || '').trim() || undefined,
    address: (input.address || '').trim() || undefined,
    paymentTermsDays: Math.max(0, Math.min(365, Math.trunc(Number(input.paymentTermsDays || 0)))),
    creditLimitQAR: roundQAR(Math.max(0, Number(input.creditLimitQAR || 0))),
    receivableAccountId: input.receivableAccountId,
    active: existing?.active ?? true,
    notes: (input.notes || '').trim() || undefined,
    createdAt: existing?.createdAt || now,
    createdBy: existing?.createdBy || input.actor.userName,
    updatedAt: now,
    updatedBy: input.actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, CUSTOMERS_COL, id), payload);
  addAuditLogToBatch(batch, {
    actor: input.actor,
    action: existing ? 'UPDATE_AR_CUSTOMER' : 'CREATE_AR_CUSTOMER',
    entityType: 'AccCustomer',
    entityId: id,
    summary: `${existing ? 'Updated' : 'Created'} customer ${payload.code} — ${payload.nameEn} (Credit Limit: QAR ${payload.creditLimitQAR.toFixed(2)})`,
    before: existing ? { nameEn: existing.nameEn, creditLimitQAR: existing.creditLimitQAR } : null,
    after: { code: payload.code, nameEn: payload.nameEn, creditLimitQAR: payload.creditLimitQAR },
  });

  try {
    await batch.commit();
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${CUSTOMERS_COL}/${id}`);
    throw err;
  }
}

export async function toggleArCustomerActive(
  customer: AccCustomer,
  active: boolean,
  actor: AccActor
): Promise<AccCustomer> {
  const now = new Date().toISOString();
  const updated: AccCustomer = cleanForFirestore({
    ...customer,
    active,
    updatedAt: now,
    updatedBy: actor.userName,
  });
  const batch = writeBatch(db);
  batch.set(doc(db, CUSTOMERS_COL, customer.id), updated);
  addAuditLogToBatch(batch, {
    actor,
    action: active ? 'ACTIVATE_AR_CUSTOMER' : 'DEACTIVATE_AR_CUSTOMER',
    entityType: 'AccCustomer',
    entityId: customer.id,
    summary: `${active ? 'Activated' : 'Deactivated'} customer ${customer.code} — ${customer.nameEn}`,
    before: { active: customer.active },
    after: { active },
  });
  await batch.commit();
  return updated;
}

// ============================================================================
// MANUAL SALES INVOICE & CREDIT NOTE (posts via postingEngine)
// ============================================================================

export interface ArInvoiceLineInput {
  description: string;
  revenueAccountId: string;
  costCentre?: string;
  quantity: number;
  unitPriceForeign: number;
}

export interface CreateArInvoiceInput {
  kind: AccArInvoiceKind;
  customer: AccCustomer;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  invoiceDate: string;
  dueDate: string;
  currency: string;
  exchangeRate: number;
  advanceDeductionQAR: number;
  retentionAmountQAR: number;
  linkedCreditForInvoice?: AccArInvoice | null;
  notes?: string;
  lines: ArInvoiceLineInput[];
  accounts: AccAccount[];
  settings: AccSettings;
  actor: AccActor;
}

export async function createAndPostArInvoice(input: CreateArInvoiceInput): Promise<AccArInvoice> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { customer, fiscalYear, period, kind, settings, accounts, actor } = input;
  if (!customer.active) throw new Error(`Customer ${customer.nameEn} is inactive.`);
  if (fiscalYear.status !== 'Open') throw new Error(`Fiscal year ${fiscalYear.code} is closed.`);
  if (period.status !== 'Open') {
    throw new Error(`Period ${period.label} is ${period.status}. AR documents must post into an Open period.`);
  }

  const currency = (input.currency || 'QAR').trim().toUpperCase();
  const exchangeRate = currency === 'QAR' ? 1 : Number(input.exchangeRate || 0);
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
    throw new Error('Exchange rate must be greater than zero.');
  }

  const accMap = new Map(accounts.map(a => [a.id, a]));
  const builtLines: AccArInvoiceLine[] = input.lines
    .filter(l => (l.description || '').trim() && Number(l.quantity) > 0 && Number(l.unitPriceForeign) > 0)
    .map((l, idx) => {
      const acc = accMap.get(l.revenueAccountId);
      if (!acc || acc.level !== 'Posting' || !acc.active) {
        throw new Error(`Line ${idx + 1} requires an active Posting revenue/discount account.`);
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
        revenueAccountId: acc.id,
        revenueAccountCode: acc.code,
        revenueAccountNameEn: acc.nameEn,
        costCentre: (l.costCentre || '').trim() || undefined,
        quantity,
        unitPriceForeign,
        amountForeign,
        amountQAR,
      });
    });

  if (builtLines.length === 0) {
    throw new Error('Add at least one valid invoice line with quantity and unit price.');
  }

  const grossAmountForeign = roundQAR(builtLines.reduce((s, l) => s + l.amountForeign, 0));
  const grossAmountQAR = roundQAR(builtLines.reduce((s, l) => s + l.amountQAR, 0));
  const advanceDeductionQAR = kind === 'Invoice' ? roundQAR(Math.max(0, Number(input.advanceDeductionQAR || 0))) : 0;
  const retentionAmountQAR = roundQAR(Math.max(0, Number(input.retentionAmountQAR || 0)));
  const netReceivableQAR = roundQAR(grossAmountQAR - advanceDeductionQAR - retentionAmountQAR);

  if (netReceivableQAR < 0) {
    throw new Error('Advance and retention deductions cannot exceed gross invoice value.');
  }
  if (kind === 'CreditNote' && input.linkedCreditForInvoice) {
    if (netReceivableQAR > roundQAR(input.linkedCreditForInvoice.balanceReceivableQAR + 0.005)) {
      throw new Error(
        `Credit note amount (QAR ${netReceivableQAR.toFixed(2)}) exceeds invoice ${input.linkedCreditForInvoice.docNo} open balance (QAR ${input.linkedCreditForInvoice.balanceReceivableQAR.toFixed(2)}).`
      );
    }
  }

  const receivableAccountId =
    customer.receivableAccountId || settings.defaultMappings.arControlAccountId || 'acc_1122';
  const retentionAccountId = settings.defaultMappings.retentionReceivableAccountId || 'acc_1123';
  const advanceAccountId = settings.defaultMappings.advanceFromCustomersAccountId || 'acc_2114';

  await assertModuleMappingsValid({
    modules: ['ar'],
    accounts,
    settings,
    extraChecks: [
      { label: 'Customer AR Control Account', module: 'ar', accountId: receivableAccountId, expectedTypes: ['Asset'] },
      ...builtLines.map(l => ({ label: `Invoice Line #${l.lineNo} Revenue`, module: 'ar' as const, accountId: l.revenueAccountId })),
    ],
  });

  const jvLines: JournalLineInput[] = [];
  if (kind === 'Invoice') {
    if (netReceivableQAR > 0) {
      jvLines.push({
        accountId: receivableAccountId,
        debitForeign: netReceivableQAR,
        creditForeign: 0,
        description: `AR Receivable — ${customer.nameEn}`,
      });
    }
    if (retentionAmountQAR > 0) {
      jvLines.push({
        accountId: retentionAccountId,
        debitForeign: retentionAmountQAR,
        creditForeign: 0,
        description: `Retention Receivable — ${customer.nameEn}`,
      });
    }
    if (advanceDeductionQAR > 0) {
      jvLines.push({
        accountId: advanceAccountId,
        debitForeign: advanceDeductionQAR,
        creditForeign: 0,
        description: `Advance deduction recovery — ${customer.nameEn}`,
      });
    }
    builtLines.forEach(l => {
      jvLines.push({
        accountId: l.revenueAccountId,
        debitForeign: 0,
        creditForeign: l.amountQAR,
        costCentre: l.costCentre,
        description: l.description,
      });
    });
  } else {
    // Credit Note reverses revenue / debits discount & credits AR
    builtLines.forEach(l => {
      jvLines.push({
        accountId: l.revenueAccountId,
        debitForeign: l.amountQAR,
        creditForeign: 0,
        costCentre: l.costCentre,
        description: `Credit Note: ${l.description}`,
      });
    });
    if (netReceivableQAR > 0) {
      jvLines.push({
        accountId: receivableAccountId,
        debitForeign: 0,
        creditForeign: netReceivableQAR,
        description: `Credit Note to ${customer.nameEn}${input.linkedCreditForInvoice ? ` (ref ${input.linkedCreditForInvoice.docNo})` : ''}`,
      });
    }
    if (retentionAmountQAR > 0) {
      jvLines.push({
        accountId: retentionAccountId,
        debitForeign: 0,
        creditForeign: retentionAmountQAR,
        description: `Retention adjustment — ${customer.nameEn}`,
      });
    }
  }

  const invId = makeSafeId(kind === 'Invoice' ? 'ari' : 'arcn');
  const postRes = await postToLedger({
    docType: kind === 'Invoice' ? 'AR' : 'CN',
    journalType: 'Manual',
    sourceType: kind === 'Invoice' ? 'AR_INVOICE' : 'AR_CREDIT_NOTE',
    sourceId: invId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: input.invoiceDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `${kind === 'Invoice' ? 'Sales Invoice' : 'Credit Note'} — ${customer.nameEn}${currency !== 'QAR' ? ` (${currency} ${grossAmountForeign.toFixed(2)} @ ${exchangeRate})` : ''}${input.notes ? `: ${input.notes.trim()}` : ''}`,
    referenceNo: input.linkedCreditForInvoice?.docNo || customer.code,
    lines: jvLines,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const now = new Date().toISOString();
  const dueDate = input.dueDate || addDaysISO(input.invoiceDate, customer.paymentTermsDays || 30);
  const record: AccArInvoice = cleanForFirestore({
    id: invId,
    docNo: postRes.journal.docNo,
    kind,
    source: 'Manual',
    linkedCreditForInvoiceId: input.linkedCreditForInvoice?.id,
    linkedCreditForDocNo: input.linkedCreditForInvoice?.docNo,
    customerId: customer.id,
    customerCode: customer.code,
    customerNameEn: customer.nameEn,
    fiscalYearId: fiscalYear.id,
    fiscalYearCode: fiscalYear.code,
    periodId: period.id,
    periodLabel: period.label,
    invoiceDate: input.invoiceDate,
    dueDate,
    currency,
    exchangeRate,
    grossAmountForeign,
    grossAmountQAR,
    advanceDeductionQAR,
    retentionAmountQAR,
    otherDeductionQAR: 0,
    netReceivableQAR,
    amountReceivedQAR: 0,
    creditedAmountQAR: kind === 'CreditNote' && input.linkedCreditForInvoice ? netReceivableQAR : 0,
    writtenOffAmountQAR: 0,
    balanceReceivableQAR:
      kind === 'CreditNote'
        ? input.linkedCreditForInvoice
          ? 0
          : -netReceivableQAR
        : netReceivableQAR,
    retentionReceivedQAR: 0,
    retentionBalanceQAR: kind === 'Invoice' ? retentionAmountQAR : 0,
    receivableAccountId,
    status:
      kind === 'CreditNote' && input.linkedCreditForInvoice
        ? 'Paid'
        : netReceivableQAR === 0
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
  batch.set(doc(db, INVOICES_COL, invId), record);

  if (kind === 'CreditNote' && input.linkedCreditForInvoice) {
    const targetSnap = await getDoc(doc(db, INVOICES_COL, input.linkedCreditForInvoice.id));
    if (targetSnap.exists()) {
      const target = targetSnap.data() as AccArInvoice;
      const nextCredited = roundQAR((target.creditedAmountQAR || 0) + netReceivableQAR);
      const nextBal = Math.max(
        0,
        roundQAR(target.netReceivableQAR - target.amountReceivedQAR - nextCredited - target.writtenOffAmountQAR)
      );
      const nextRetBal = Math.max(0, roundQAR((target.retentionBalanceQAR || 0) - retentionAmountQAR));
      const nextStatus = deriveInvoiceStatus({
        netReceivableQAR: target.netReceivableQAR,
        amountReceivedQAR: target.amountReceivedQAR,
        creditedAmountQAR: nextCredited,
        writtenOffAmountQAR: target.writtenOffAmountQAR,
        retentionBalanceQAR: nextRetBal,
        currentStatus: target.status,
      });
      batch.set(
        doc(db, INVOICES_COL, target.id),
        cleanForFirestore({
          creditedAmountQAR: nextCredited,
          balanceReceivableQAR: nextBal,
          retentionBalanceQAR: nextRetBal,
          status: nextStatus,
          updatedAt: now,
          updatedBy: actor.userName,
        }),
        { merge: true }
      );
    }
  }

  addAuditLogToBatch(batch, {
    actor,
    action: kind === 'Invoice' ? 'POST_AR_INVOICE' : 'POST_AR_CREDIT_NOTE',
    entityType: 'AccArInvoice',
    entityId: invId,
    summary: `Posted ${kind} ${record.docNo} for ${customer.nameEn} — Gross QAR ${grossAmountQAR.toFixed(2)}, Net Receivable QAR ${netReceivableQAR.toFixed(2)}`,
    before: null,
    after: { docNo: record.docNo, journalDocNo: postRes.journal.docNo, netReceivableQAR },
  });

  await batch.commit();
  return record;
}

// ============================================================================
// LINK / IMPORT READ-ONLY `project_revenues` INVOICES
// ============================================================================

export interface ImportProjectRevenueInput {
  projectRevenue: ProjectRevenueRecord;
  customer: AccCustomer;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  postingDate: string;
  revenueAccountId: string;
  otherDeductionAccountId?: string;
  costCentre: string;
  advanceHandling: 'offsetAdvanceLiability' | 'reduceRevenue';
  alsoRecordHistoricalReceipt: boolean;
  receiptDepositAccountId?: string;
  existingInvoices: AccArInvoice[];
  accounts: AccAccount[];
  settings: AccSettings;
  actor: AccActor;
}

export async function importAndLinkProjectInvoice(
  input: ImportProjectRevenueInput
): Promise<{ invoice: AccArInvoice; initialReceipt: AccArReceipt | null }> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { projectRevenue: pr, customer, fiscalYear, period, settings, accounts, actor } = input;

  const alreadyLinked = input.existingInvoices.find(i => i.sourceProjectRevenueId === pr.id);
  if (alreadyLinked) {
    throw new Error(
      `Project invoice ${pr.invoiceNo} is already linked as ${alreadyLinked.docNo}.`
    );
  }
  if (fiscalYear.status !== 'Open' || period.status !== 'Open') {
    throw new Error(`Target period ${period.label} must be Open to post linked project invoices.`);
  }

  const revAcc = accounts.find(a => a.id === input.revenueAccountId);
  if (!revAcc || revAcc.level !== 'Posting' || !revAcc.active) {
    throw new Error('Select an active Posting revenue account.');
  }

  const costCentre = (input.costCentre || pr.projectName || '').trim();
  if (revAcc.costCentreRequired && !costCentre) {
    throw new Error(`Cost centre / Project is required for revenue account ${revAcc.code}.`);
  }

  const grossQAR = roundQAR(Math.max(0, Number(pr.invoiceValue || 0)));
  const advanceQAR = roundQAR(Math.max(0, Number(pr.advance || 0)));
  const retentionQAR = roundQAR(Math.max(0, Number(pr.retention || 0)));
  const otherDedQAR = roundQAR(Math.max(0, Number(pr.gpMedicalExp || 0)));
  const netReceivableQAR = roundQAR(grossQAR - advanceQAR - retentionQAR - otherDedQAR);

  if (grossQAR <= 0) {
    throw new Error(`Project invoice ${pr.invoiceNo} has zero invoice value.`);
  }
  if (netReceivableQAR < 0) {
    throw new Error(
      `Project invoice ${pr.invoiceNo} deductions (Advance + Retention + GP/Med) exceed invoice value.`
    );
  }

  const receivableAccId =
    customer.receivableAccountId || settings.defaultMappings.arControlAccountId || 'acc_1122';
  const retentionAccId = settings.defaultMappings.retentionReceivableAccountId || 'acc_1123';
  const advanceAccId = settings.defaultMappings.advanceFromCustomersAccountId || 'acc_2114';
  const deductionAccId =
    input.otherDeductionAccountId || settings.defaultMappings.salesDiscountsAccountId || 'acc_4115';

  const histDepositId = input.receiptDepositAccountId || settings.defaultMappings.defaultBankAccountId || 'acc_1113';
  await assertModuleMappingsValid({
    modules: input.alsoRecordHistoricalReceipt ? ['ar', 'banking'] : ['ar'],
    accounts,
    settings,
    extraChecks: [
      { label: 'Customer AR Control Account', module: 'ar', accountId: receivableAccId, expectedTypes: ['Asset'] },
      { label: 'Project Revenue Account', module: 'ar', accountId: revAcc.id, expectedTypes: ['Revenue'] },
      ...(otherDedQAR > 0 ? [{ label: 'Project Deduction Offset Account', module: 'ar' as const, accountId: deductionAccId }] : []),
      ...(input.alsoRecordHistoricalReceipt ? [{ label: 'Historical Receipt Deposit Bank', module: 'banking' as const, accountId: histDepositId, expectedTypes: ['Asset' as const] }] : []),
    ],
  });

  const jvLines: JournalLineInput[] = [];
  if (netReceivableQAR > 0) {
    jvLines.push({
      accountId: receivableAccId,
      debitForeign: netReceivableQAR,
      creditForeign: 0,
      costCentre: costCentre || undefined,
      project: pr.projectName || undefined,
      description: `Certified Receivable — ${pr.invoiceNo} (${pr.projectName || customer.nameEn})`,
    });
  }
  if (retentionQAR > 0) {
    jvLines.push({
      accountId: retentionAccId,
      debitForeign: retentionQAR,
      creditForeign: 0,
      costCentre: costCentre || undefined,
      project: pr.projectName || undefined,
      description: `Retention Receivable — ${pr.invoiceNo}`,
    });
  }
  if (advanceQAR > 0 && input.advanceHandling === 'offsetAdvanceLiability') {
    jvLines.push({
      accountId: advanceAccId,
      debitForeign: advanceQAR,
      creditForeign: 0,
      costCentre: costCentre || undefined,
      project: pr.projectName || undefined,
      description: `Mobilization Advance Recovery — ${pr.invoiceNo}`,
    });
  }
  if (otherDedQAR > 0) {
    jvLines.push({
      accountId: deductionAccId,
      debitForeign: otherDedQAR,
      creditForeign: 0,
      costCentre: costCentre || undefined,
      project: pr.projectName || undefined,
      description: `GP/Medical Back-Charge Deduction — ${pr.invoiceNo}`,
    });
  }

  const creditRevenueQAR =
    input.advanceHandling === 'reduceRevenue' ? roundQAR(grossQAR - advanceQAR) : grossQAR;
  jvLines.push({
    accountId: revAcc.id,
    debitForeign: 0,
    creditForeign: creditRevenueQAR,
    costCentre: costCentre || undefined,
    project: pr.projectName || undefined,
    description: `Project Revenue — ${pr.invoiceNo} (${pr.projectName || customer.nameEn})`,
  });

  // Idempotent by sourceType + sourceId = AR_PROJECT_INVOICE + pr.id
  const postRes = await postToLedger({
    docType: 'AR',
    journalType: 'Manual',
    sourceType: 'AR_PROJECT_INVOICE',
    sourceId: pr.id,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: input.postingDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Linked Project Invoice ${pr.invoiceNo} — ${customer.nameEn} (${pr.projectName || 'Project'})`,
    referenceNo: pr.invoiceNo,
    lines: jvLines,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const invId = `ari_pr_${pr.id.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 56)}`;
  const now = new Date().toISOString();
  const invDateISO = normalizeToIsoDate(pr.invoiceDate, input.postingDate);
  const dueDateISO = normalizeToIsoDate(
    pr.dueDate,
    addDaysISO(invDateISO, customer.paymentTermsDays || 30)
  );

  const histReceived = input.alsoRecordHistoricalReceipt
    ? Math.min(netReceivableQAR, roundQAR(Math.max(0, Number(pr.amountReceived || 0))))
    : 0;

  let initialReceipt: AccArReceipt | null = null;
  if (histReceived > 0) {
    const depAccId =
      input.receiptDepositAccountId || settings.defaultMappings.defaultBankAccountId || 'acc_1113';
    const depAcc = accounts.find(a => a.id === depAccId);
    const rvPost = await postToLedger({
      docType: 'RV',
      journalType: 'Manual',
      sourceType: 'AR_PROJECT_RECEIPT_INIT',
      sourceId: pr.id,
      fiscalYearId: fiscalYear.id,
      periodId: period.id,
      journalDate: input.postingDate,
      currency: 'QAR',
      exchangeRate: 1,
      narration: `Linked Receipt for Project Invoice ${pr.invoiceNo} — ${customer.nameEn}`,
      referenceNo: pr.invoiceNo,
      lines: [
        {
          accountId: depAccId,
          debitForeign: histReceived,
          creditForeign: 0,
          description: `Collections received — ${pr.invoiceNo}`,
        },
        {
          accountId: receivableAccId,
          debitForeign: 0,
          creditForeign: histReceived,
          description: `AR settlement — ${pr.invoiceNo}`,
        },
      ],
      actor,
      allowRestrictedSystemAccounts: true,
      requireMakerChecker: false,
    });

    const rvId = `arr_pr_${pr.id.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 56)}`;
    initialReceipt = cleanForFirestore({
      id: rvId,
      docNo: rvPost.journal.docNo,
      customerId: customer.id,
      customerCode: customer.code,
      customerNameEn: customer.nameEn,
      receiptKind: 'InvoiceReceipt',
      paymentMethod: 'Transfer',
      fiscalYearId: fiscalYear.id,
      fiscalYearCode: fiscalYear.code,
      periodId: period.id,
      periodLabel: period.label,
      receiptDate: input.postingDate,
      currency: 'QAR',
      exchangeRate: 1,
      amountForeign: histReceived,
      amountQAR: histReceived,
      allocatedAmountQAR: histReceived,
      unallocatedAmountQAR: 0,
      depositAccountId: depAccId,
      depositAccountLabel: depAcc ? `${depAcc.code} — ${depAcc.nameEn}` : depAccId,
      referenceNo: pr.invoiceNo,
      pdcStatus: 'NotApplicable',
      allocations: [
        {
          invoiceId: invId,
          invoiceDocNo: postRes.journal.docNo,
          amountQAR: histReceived,
          appliedTo: 'Receivable',
          allocatedAt: now,
          journalDocNo: rvPost.journal.docNo,
        },
      ],
      status: 'Posted',
      journalId: rvPost.journal.id,
      journalDocNo: rvPost.journal.docNo,
      notes: `Synced read-only amountReceived from project_revenues (${pr.invoiceNo})`,
      createdAt: now,
      createdBy: actor.userName,
      updatedAt: now,
      updatedBy: actor.userName,
    });
  }

  const balReceivable = roundQAR(netReceivableQAR - histReceived);
  const invoice: AccArInvoice = cleanForFirestore({
    id: invId,
    docNo: postRes.journal.docNo,
    kind: 'Invoice',
    source: 'ProjectRevenue',
    sourceProjectRevenueId: pr.id,
    sourceProjectInvoiceNo: pr.invoiceNo,
    projectId: pr.projectId,
    projectName: pr.projectName,
    customerId: customer.id,
    customerCode: customer.code,
    customerNameEn: customer.nameEn,
    fiscalYearId: fiscalYear.id,
    fiscalYearCode: fiscalYear.code,
    periodId: period.id,
    periodLabel: period.label,
    invoiceDate: input.postingDate,
    dueDate: dueDateISO,
    currency: 'QAR',
    exchangeRate: 1,
    grossAmountForeign: grossQAR,
    grossAmountQAR: grossQAR,
    advanceDeductionQAR: advanceQAR,
    retentionAmountQAR: retentionQAR,
    otherDeductionQAR: otherDedQAR,
    otherDeductionAccountId: otherDedQAR > 0 ? deductionAccId : undefined,
    netReceivableQAR,
    amountReceivedQAR: histReceived,
    creditedAmountQAR: 0,
    writtenOffAmountQAR: 0,
    balanceReceivableQAR: balReceivable,
    retentionReceivedQAR: 0,
    retentionBalanceQAR: retentionQAR,
    receivableAccountId: receivableAccId,
    status: deriveInvoiceStatus({
      netReceivableQAR,
      amountReceivedQAR: histReceived,
      creditedAmountQAR: 0,
      writtenOffAmountQAR: 0,
      retentionBalanceQAR: retentionQAR,
    }),
    notes: pr.notes || `Linked to project_revenues #${pr.invoiceNo} (source date: ${invDateISO})`,
    lines: [
      {
        lineNo: 1,
        description: `${pr.projectName || 'Project Billing'} — Cert/Inv ${pr.invoiceNo}`,
        revenueAccountId: revAcc.id,
        revenueAccountCode: revAcc.code,
        revenueAccountNameEn: revAcc.nameEn,
        costCentre: costCentre || undefined,
        project: pr.projectName || undefined,
        quantity: 1,
        unitPriceForeign: grossQAR,
        amountForeign: grossQAR,
        amountQAR: grossQAR,
      },
    ],
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    createdAt: now,
    createdBy: actor.userName,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, INVOICES_COL, invId), invoice);
  if (initialReceipt) {
    batch.set(doc(db, RECEIPTS_COL, initialReceipt.id), initialReceipt);
  }
  addAuditLogToBatch(batch, {
    actor,
    action: 'LINK_PROJECT_REVENUE_INVOICE',
    entityType: 'AccArInvoice',
    entityId: invId,
    summary: `Linked read-only project invoice ${pr.invoiceNo} -> ${invoice.docNo} (Gross QAR ${grossQAR.toFixed(2)}, Net AR QAR ${netReceivableQAR.toFixed(2)}, Ret QAR ${retentionQAR.toFixed(2)}, Adv QAR ${advanceQAR.toFixed(2)})`,
    before: null,
    after: {
      sourceProjectRevenueId: pr.id,
      docNo: invoice.docNo,
      initialReceiptDocNo: initialReceipt?.docNo || null,
    },
  });

  await batch.commit();
  return { invoice, initialReceipt };
}

// ============================================================================
// RECEIPTS, ALLOCATIONS, ADVANCES & PDC LIFECYCLE
// ============================================================================

export interface CreateArReceiptInput {
  customer: AccCustomer;
  receiptKind: AccArReceiptKind;
  paymentMethod: AccArPaymentMethod;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  receiptDate: string;
  currency: string;
  exchangeRate: number;
  amountForeign: number;
  depositAccountId: string;
  referenceNo?: string;
  bankName?: string;
  chequeNo?: string;
  chequeDate?: string;
  notes?: string;
  allocations: Array<{ invoiceId: string; amountQAR: number; appliedTo: 'Receivable' | 'Retention' }>;
  invoices: AccArInvoice[];
  accounts: AccAccount[];
  settings: AccSettings;
  actor: AccActor;
}

export async function createAndPostArReceipt(input: CreateArReceiptInput): Promise<AccArReceipt> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { customer, receiptKind, paymentMethod, fiscalYear, period, accounts, settings, actor } = input;
  if (fiscalYear.status !== 'Open' || period.status !== 'Open') {
    throw new Error(`Period ${period.label} must be Open to post customer receipts.`);
  }

  const currency = (input.currency || 'QAR').trim().toUpperCase();
  const exchangeRate = currency === 'QAR' ? 1 : Number(input.exchangeRate || 0);
  const amountForeign = roundQAR(Number(input.amountForeign || 0));
  const amountQAR = roundQAR(amountForeign * exchangeRate);
  if (amountQAR <= 0 || exchangeRate <= 0) {
    throw new Error('Receipt amount and exchange rate must be greater than zero.');
  }

  const effectiveDepositAccId =
    paymentMethod === 'PDC'
      ? settings.defaultMappings.pdcReceivableAccountId || 'acc_1121'
      : input.depositAccountId;
  const depAcc = accounts.find(a => a.id === effectiveDepositAccId);
  if (!depAcc || depAcc.level !== 'Posting' || !depAcc.active) {
    throw new Error('Select an active Cash / Bank / PDC deposit account.');
  }
  if ((paymentMethod === 'Cheque' || paymentMethod === 'PDC') && !(input.chequeNo || '').trim()) {
    throw new Error('Cheque number is required for Cheque and PDC receipts.');
  }
  if (paymentMethod === 'PDC' && !(input.chequeDate || '').trim()) {
    throw new Error('Maturity / cheque date is required for PDC receipts.');
  }

  const invMap = new Map(input.invoices.map(i => [i.id, i]));
  const normalizedAllocs: AccArReceiptAllocation[] = [];
  if (receiptKind !== 'AdvanceReceipt') {
    for (const a of input.allocations) {
      const amt = roundQAR(Math.max(0, Number(a.amountQAR || 0)));
      if (amt <= 0) continue;
      const inv = invMap.get(a.invoiceId);
      if (!inv || inv.customerId !== customer.id) {
        throw new Error('Allocation references an invalid customer invoice.');
      }
      const cap = a.appliedTo === 'Retention' ? inv.retentionBalanceQAR : inv.balanceReceivableQAR;
      if (amt > roundQAR(cap + 0.005)) {
        throw new Error(
          `Allocation for ${inv.docNo} (QAR ${amt.toFixed(2)}) exceeds open ${a.appliedTo.toLowerCase()} balance (QAR ${cap.toFixed(2)}).`
        );
      }
      normalizedAllocs.push({
        invoiceId: inv.id,
        invoiceDocNo: inv.docNo,
        amountQAR: amt,
        appliedTo: a.appliedTo,
      });
    }
  }

  const allocatedReceivableQAR = roundQAR(
    normalizedAllocs.filter(a => a.appliedTo === 'Receivable').reduce((s, a) => s + a.amountQAR, 0)
  );
  const allocatedRetentionQAR = roundQAR(
    normalizedAllocs.filter(a => a.appliedTo === 'Retention').reduce((s, a) => s + a.amountQAR, 0)
  );
  const allocatedAmountQAR = roundQAR(allocatedReceivableQAR + allocatedRetentionQAR);
  if (allocatedAmountQAR > roundQAR(amountQAR + 0.005)) {
    throw new Error('Total allocated amount cannot exceed receipt total.');
  }
  const unallocatedAmountQAR = Math.max(0, roundQAR(amountQAR - allocatedAmountQAR));

  const receivableAccId =
    customer.receivableAccountId || settings.defaultMappings.arControlAccountId || 'acc_1122';
  const retentionAccId = settings.defaultMappings.retentionReceivableAccountId || 'acc_1123';
  const advanceAccId = settings.defaultMappings.advanceFromCustomersAccountId || 'acc_2114';

  await assertModuleMappingsValid({
    modules: paymentMethod === 'PDC' ? ['ar', 'banking'] : ['ar'],
    accounts,
    settings,
    extraChecks: [
      { label: 'Receipt Deposit / PDC Account', module: 'banking', accountId: effectiveDepositAccId, expectedTypes: ['Asset'] },
      { label: 'Customer AR Control Account', module: 'ar', accountId: receivableAccId, expectedTypes: ['Asset'] },
    ],
  });

  const jvLines: JournalLineInput[] = [
    {
      accountId: effectiveDepositAccId,
      debitForeign: amountQAR,
      creditForeign: 0,
      description: `${paymentMethod} receipt from ${customer.nameEn}${input.chequeNo ? ` (Chq #${input.chequeNo})` : ''}`,
    },
  ];
  if (allocatedReceivableQAR > 0) {
    jvLines.push({
      accountId: receivableAccId,
      debitForeign: 0,
      creditForeign: allocatedReceivableQAR,
      description: `Invoice settlement — ${customer.nameEn}`,
    });
  }
  if (allocatedRetentionQAR > 0) {
    jvLines.push({
      accountId: retentionAccId,
      debitForeign: 0,
      creditForeign: allocatedRetentionQAR,
      description: `Retention release — ${customer.nameEn}`,
    });
  }
  if (unallocatedAmountQAR > 0) {
    jvLines.push({
      accountId: advanceAccId,
      debitForeign: 0,
      creditForeign: unallocatedAmountQAR,
      description: `Customer advance / unallocated deposit — ${customer.nameEn}`,
    });
  }

  const receiptId = makeSafeId('arr');
  const postRes = await postToLedger({
    docType: 'RV',
    journalType: 'Manual',
    sourceType: 'AR_RECEIPT',
    sourceId: receiptId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: input.receiptDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `${receiptKind === 'AdvanceReceipt' ? 'Advance Receipt' : receiptKind === 'RetentionRelease' ? 'Retention Release' : 'Customer Receipt'} (${paymentMethod}) — ${customer.nameEn}${input.notes ? `: ${input.notes.trim()}` : ''}`,
    referenceNo: input.chequeNo || input.referenceNo || customer.code,
    lines: jvLines,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const now = new Date().toISOString();
  const stampedAllocs = normalizedAllocs.map(a => ({
    ...a,
    allocatedAt: now,
    journalDocNo: postRes.journal.docNo,
  }));

  const receipt: AccArReceipt = cleanForFirestore({
    id: receiptId,
    docNo: postRes.journal.docNo,
    customerId: customer.id,
    customerCode: customer.code,
    customerNameEn: customer.nameEn,
    receiptKind,
    paymentMethod,
    fiscalYearId: fiscalYear.id,
    fiscalYearCode: fiscalYear.code,
    periodId: period.id,
    periodLabel: period.label,
    receiptDate: input.receiptDate,
    currency,
    exchangeRate,
    amountForeign,
    amountQAR,
    allocatedAmountQAR,
    unallocatedAmountQAR,
    depositAccountId: effectiveDepositAccId,
    depositAccountLabel: `${depAcc.code} — ${depAcc.nameEn}`,
    referenceNo: (input.referenceNo || '').trim() || undefined,
    bankName: (input.bankName || '').trim() || undefined,
    chequeNo: (input.chequeNo || '').trim() || undefined,
    chequeDate: (input.chequeDate || '').trim() || undefined,
    pdcStatus: paymentMethod === 'PDC' ? 'Held' : 'NotApplicable',
    allocations: stampedAllocs,
    status: 'Posted',
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: (input.notes || '').trim() || undefined,
    createdAt: now,
    createdBy: actor.userName,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, RECEIPTS_COL, receiptId), receipt);

  for (const alloc of stampedAllocs) {
    const snap = await getDoc(doc(db, INVOICES_COL, alloc.invoiceId));
    if (!snap.exists()) continue;
    const inv = snap.data() as AccArInvoice;
    const nextReceived =
      alloc.appliedTo === 'Receivable'
        ? roundQAR((inv.amountReceivedQAR || 0) + alloc.amountQAR)
        : inv.amountReceivedQAR || 0;
    const nextRetReceived =
      alloc.appliedTo === 'Retention'
        ? roundQAR((inv.retentionReceivedQAR || 0) + alloc.amountQAR)
        : inv.retentionReceivedQAR || 0;
    const nextBal = Math.max(
      0,
      roundQAR(inv.netReceivableQAR - nextReceived - inv.creditedAmountQAR - inv.writtenOffAmountQAR)
    );
    const nextRetBal = Math.max(0, roundQAR((inv.retentionAmountQAR || 0) - nextRetReceived));
    const nextStatus = deriveInvoiceStatus({
      netReceivableQAR: inv.netReceivableQAR,
      amountReceivedQAR: nextReceived,
      creditedAmountQAR: inv.creditedAmountQAR,
      writtenOffAmountQAR: inv.writtenOffAmountQAR,
      retentionBalanceQAR: nextRetBal,
      currentStatus: inv.status,
    });
    batch.set(
      doc(db, INVOICES_COL, inv.id),
      cleanForFirestore({
        amountReceivedQAR: nextReceived,
        balanceReceivableQAR: nextBal,
        retentionReceivedQAR: nextRetReceived,
        retentionBalanceQAR: nextRetBal,
        status: nextStatus,
        updatedAt: now,
        updatedBy: actor.userName,
      }),
      { merge: true }
    );
  }

  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_AR_RECEIPT',
    entityType: 'AccArReceipt',
    entityId: receiptId,
    summary: `Posted ${paymentMethod} receipt ${receipt.docNo} from ${customer.nameEn} — QAR ${amountQAR.toFixed(2)} (Allocated: ${allocatedAmountQAR.toFixed(2)}, Advance/Unallocated: ${unallocatedAmountQAR.toFixed(2)})`,
    before: null,
    after: { docNo: receipt.docNo, amountQAR, paymentMethod, pdcStatus: receipt.pdcStatus },
  });

  await batch.commit();
  return receipt;
}

export async function applyUnallocatedAdvanceToInvoice(params: {
  receipt: AccArReceipt;
  invoice: AccArInvoice;
  amountQAR: number;
  applyDate: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  settings: AccSettings;
  actor: AccActor;
}): Promise<{ journalDocNo: string }> {
  const { receipt, invoice, applyDate, fiscalYear, period, settings, actor } = params;
  const amt = roundQAR(Number(params.amountQAR || 0));
  if (receipt.status !== 'Posted') throw new Error('Only Posted receipts can be allocated.');
  if (receipt.pdcStatus === 'Bounced') throw new Error('Cannot apply a bounced PDC receipt.');
  if (amt <= 0) throw new Error('Allocation amount must be greater than zero.');
  if (amt > roundQAR(receipt.unallocatedAmountQAR + 0.005)) {
    throw new Error('Amount exceeds receipt unallocated advance balance.');
  }
  if (amt > roundQAR(invoice.balanceReceivableQAR + 0.005)) {
    throw new Error('Amount exceeds invoice open balance.');
  }

  const advanceAccId = settings.defaultMappings.advanceFromCustomersAccountId || 'acc_2114';
  const receivableAccId =
    invoice.receivableAccountId || settings.defaultMappings.arControlAccountId || 'acc_1122';

  await assertModuleMappingsValid({
    modules: ['ar'],
    settings,
    extraChecks: [
      { label: 'Customer Advance Account', module: 'ar', accountId: advanceAccId, expectedTypes: ['Liability'] },
      { label: 'Customer AR Control Account', module: 'ar', accountId: receivableAccId, expectedTypes: ['Asset'] },
    ],
  });

  const applyKey = `${receipt.id}_${invoice.id}_${Date.now()}`;

  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Manual',
    sourceType: 'AR_ADVANCE_APPLY',
    sourceId: applyKey,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: applyDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Apply Advance ${receipt.docNo} to Invoice ${invoice.docNo} — ${invoice.customerNameEn}`,
    referenceNo: `${receipt.docNo}/${invoice.docNo}`,
    lines: [
      { accountId: advanceAccId, debitForeign: amt, creditForeign: 0, description: `Release advance ${receipt.docNo}` },
      { accountId: receivableAccId, debitForeign: 0, creditForeign: amt, description: `Settle invoice ${invoice.docNo}` },
    ],
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const now = new Date().toISOString();
  const nextAllocs: AccArReceiptAllocation[] = [
    ...(receipt.allocations || []),
    {
      invoiceId: invoice.id,
      invoiceDocNo: invoice.docNo,
      amountQAR: amt,
      appliedTo: 'Receivable',
      allocatedAt: now,
      journalDocNo: postRes.journal.docNo,
    },
  ];
  const nextAllocated = roundQAR(receipt.allocatedAmountQAR + amt);
  const nextUnallocated = Math.max(0, roundQAR(receipt.amountQAR - nextAllocated));

  const nextReceived = roundQAR(invoice.amountReceivedQAR + amt);
  const nextBal = Math.max(
    0,
    roundQAR(invoice.netReceivableQAR - nextReceived - invoice.creditedAmountQAR - invoice.writtenOffAmountQAR)
  );

  const batch = writeBatch(db);
  batch.set(
    doc(db, RECEIPTS_COL, receipt.id),
    cleanForFirestore({
      allocations: nextAllocs,
      allocatedAmountQAR: nextAllocated,
      unallocatedAmountQAR: nextUnallocated,
      updatedAt: now,
      updatedBy: actor.userName,
    }),
    { merge: true }
  );
  batch.set(
    doc(db, INVOICES_COL, invoice.id),
    cleanForFirestore({
      amountReceivedQAR: nextReceived,
      balanceReceivableQAR: nextBal,
      status: deriveInvoiceStatus({
        netReceivableQAR: invoice.netReceivableQAR,
        amountReceivedQAR: nextReceived,
        creditedAmountQAR: invoice.creditedAmountQAR,
        writtenOffAmountQAR: invoice.writtenOffAmountQAR,
        retentionBalanceQAR: invoice.retentionBalanceQAR,
        currentStatus: invoice.status,
      }),
      updatedAt: now,
      updatedBy: actor.userName,
    }),
    { merge: true }
  );
  addAuditLogToBatch(batch, {
    actor,
    action: 'APPLY_CUSTOMER_ADVANCE',
    entityType: 'AccArReceipt',
    entityId: receipt.id,
    summary: `Applied QAR ${amt.toFixed(2)} from ${receipt.docNo} to ${invoice.docNo} (${postRes.journal.docNo})`,
    before: { unallocatedAmountQAR: receipt.unallocatedAmountQAR },
    after: { unallocatedAmountQAR: nextUnallocated, journalDocNo: postRes.journal.docNo },
  });

  await batch.commit();
  return { journalDocNo: postRes.journal.docNo };
}

export async function clearPdcReceipt(params: {
  receipt: AccArReceipt;
  bankAccountId: string;
  clearDate: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  actor: AccActor;
}): Promise<{ journalDocNo: string }> {
  const { receipt, bankAccountId, clearDate, fiscalYear, period, actor } = params;
  if (receipt.pdcStatus !== 'Held') throw new Error('Only Held PDC receipts can be cleared.');
  if (!bankAccountId) throw new Error('Select a Bank account to deposit the cleared PDC.');

  await assertModuleMappingsValid({
    modules: ['ar', 'banking'],
    extraChecks: [
      { label: 'PDC Clearing Deposit Bank', module: 'banking', accountId: bankAccountId, expectedTypes: ['Asset'] },
      { label: 'Held PDC Receivable GL Account', module: 'ar', accountId: receipt.depositAccountId, expectedTypes: ['Asset'] },
    ],
  });

  const postRes = await postToLedger({
    docType: 'RV',
    journalType: 'Manual',
    sourceType: 'AR_PDC_CLEAR',
    sourceId: receipt.id,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: clearDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `PDC Cleared — ${receipt.docNo} (Chq #${receipt.chequeNo || 'N/A'}) from ${receipt.customerNameEn}`,
    referenceNo: receipt.chequeNo || receipt.docNo,
    lines: [
      { accountId: bankAccountId, debitForeign: receipt.amountQAR, creditForeign: 0, description: `Cleared PDC #${receipt.chequeNo}` },
      { accountId: receipt.depositAccountId, debitForeign: 0, creditForeign: receipt.amountQAR, description: `Release PDC Receivable ${receipt.docNo}` },
    ],
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const now = new Date().toISOString();
  const batch = writeBatch(db);
  batch.set(
    doc(db, RECEIPTS_COL, receipt.id),
    cleanForFirestore({
      pdcStatus: 'Cleared',
      pdcClearedDate: clearDate,
      pdcClearJournalId: postRes.journal.id,
      pdcClearJournalDocNo: postRes.journal.docNo,
      updatedAt: now,
      updatedBy: actor.userName,
    }),
    { merge: true }
  );
  addAuditLogToBatch(batch, {
    actor,
    action: 'CLEAR_AR_PDC',
    entityType: 'AccArReceipt',
    entityId: receipt.id,
    summary: `Cleared PDC ${receipt.docNo} (Chq #${receipt.chequeNo}) for QAR ${receipt.amountQAR.toFixed(2)} -> ${postRes.journal.docNo}`,
    before: { pdcStatus: 'Held' },
    after: { pdcStatus: 'Cleared', pdcClearJournalDocNo: postRes.journal.docNo },
  });
  await batch.commit();
  return { journalDocNo: postRes.journal.docNo };
}

export async function bouncePdcReceipt(params: {
  receipt: AccArReceipt;
  bounceDate: string;
  periodId: string;
  reason: string;
  actor: AccActor;
}): Promise<{ reversalDocNo: string }> {
  const { receipt, bounceDate, periodId, reason, actor } = params;
  if (receipt.pdcStatus !== 'Held') throw new Error('Only Held PDC receipts can be marked Bounced.');
  if (reason.trim().length < 3) throw new Error('Enter a reason for the bounced PDC.');

  await assertModuleMappingsValid({ modules: ['ar'] });

  const rev = await reversePostedJournal({
    journalId: receipt.journalId,
    reversalDate: bounceDate,
    reversalPeriodId: periodId,
    reason: `PDC Bounced (Chq #${receipt.chequeNo || 'N/A'}): ${reason.trim()}`,
    actor,
  });

  const now = new Date().toISOString();
  const batch = writeBatch(db);
  batch.set(
    doc(db, RECEIPTS_COL, receipt.id),
    cleanForFirestore({
      status: 'Reversed',
      pdcStatus: 'Bounced',
      pdcBounceDate: bounceDate,
      pdcBounceReason: reason.trim(),
      pdcBounceJournalId: rev.reversalJournal.id,
      pdcBounceJournalDocNo: rev.reversalJournal.docNo,
      updatedAt: now,
      updatedBy: actor.userName,
    }),
    { merge: true }
  );

  // Restore allocated invoice balances
  for (const alloc of receipt.allocations || []) {
    const snap = await getDoc(doc(db, INVOICES_COL, alloc.invoiceId));
    if (!snap.exists()) continue;
    const inv = snap.data() as AccArInvoice;
    const nextReceived =
      alloc.appliedTo === 'Receivable'
        ? Math.max(0, roundQAR((inv.amountReceivedQAR || 0) - alloc.amountQAR))
        : inv.amountReceivedQAR || 0;
    const nextRetReceived =
      alloc.appliedTo === 'Retention'
        ? Math.max(0, roundQAR((inv.retentionReceivedQAR || 0) - alloc.amountQAR))
        : inv.retentionReceivedQAR || 0;
    const nextBal = Math.max(
      0,
      roundQAR(inv.netReceivableQAR - nextReceived - inv.creditedAmountQAR - inv.writtenOffAmountQAR)
    );
    const nextRetBal = Math.max(0, roundQAR((inv.retentionAmountQAR || 0) - nextRetReceived));
    batch.set(
      doc(db, INVOICES_COL, inv.id),
      cleanForFirestore({
        amountReceivedQAR: nextReceived,
        balanceReceivableQAR: nextBal,
        retentionReceivedQAR: nextRetReceived,
        retentionBalanceQAR: nextRetBal,
        status: deriveInvoiceStatus({
          netReceivableQAR: inv.netReceivableQAR,
          amountReceivedQAR: nextReceived,
          creditedAmountQAR: inv.creditedAmountQAR,
          writtenOffAmountQAR: inv.writtenOffAmountQAR,
          retentionBalanceQAR: nextRetBal,
          currentStatus: inv.status,
        }),
        updatedAt: now,
        updatedBy: actor.userName,
      }),
      { merge: true }
    );
  }

  addAuditLogToBatch(batch, {
    actor,
    action: 'BOUNCE_AR_PDC',
    entityType: 'AccArReceipt',
    entityId: receipt.id,
    summary: `Marked PDC ${receipt.docNo} bounced; reversed via ${rev.reversalJournal.docNo} and restored invoice balances`,
    before: { pdcStatus: 'Held', status: 'Posted' },
    after: { pdcStatus: 'Bounced', status: 'Reversed', reversalDocNo: rev.reversalJournal.docNo },
  });
  await batch.commit();
  return { reversalDocNo: rev.reversalJournal.docNo };
}

// ============================================================================
// AR AGEING (30 / 60 / 90 / 120+) & CUSTOMER STATEMENTS
// ============================================================================

export interface CustomerAgeingRow {
  customer: AccCustomer;
  current: number;
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d91_120: number;
  over120: number;
  totalReceivable: number;
  retentionBalance: number;
  unallocatedAdvances: number;
  netExposure: number;
  openInvoiceCount: number;
  creditLimitQAR: number;
  creditUtilizationPct: number;
  overCreditLimit: boolean;
}

export function computeArAgeing(params: {
  customers: AccCustomer[];
  invoices: AccArInvoice[];
  receipts: AccArReceipt[];
  asOfDate: string;
}): {
  rows: CustomerAgeingRow[];
  totals: {
    current: number;
    d1_30: number;
    d31_60: number;
    d61_90: number;
    d91_120: number;
    over120: number;
    totalReceivable: number;
    retentionBalance: number;
    unallocatedAdvances: number;
    netExposure: number;
  };
} {
  const { customers, invoices, receipts, asOfDate } = params;
  const rows: CustomerAgeingRow[] = customers.map(customer => {
    let current = 0;
    let d1_30 = 0;
    let d31_60 = 0;
    let d61_90 = 0;
    let d91_120 = 0;
    let over120 = 0;
    let retentionBalance = 0;
    let openInvoiceCount = 0;

    invoices
      .filter(i => i.customerId === customer.id && i.status !== 'Reversed' && i.invoiceDate <= asOfDate)
      .forEach(inv => {
        retentionBalance = roundQAR(retentionBalance + (inv.retentionBalanceQAR || 0));
        const bal = roundQAR(inv.balanceReceivableQAR || 0);
        if (Math.abs(bal) < 0.005) return;
        if (inv.kind === 'CreditNote') {
          current = roundQAR(current + bal); // negative unlinked credit reduces current
          return;
        }
        openInvoiceCount++;
        const overdueDays = diffDaysISO(inv.dueDate, asOfDate) ?? 0;
        if (overdueDays <= 0) current = roundQAR(current + bal);
        else if (overdueDays <= 30) d1_30 = roundQAR(d1_30 + bal);
        else if (overdueDays <= 60) d31_60 = roundQAR(d31_60 + bal);
        else if (overdueDays <= 90) d61_90 = roundQAR(d61_90 + bal);
        else if (overdueDays <= 120) d91_120 = roundQAR(d91_120 + bal);
        else over120 = roundQAR(over120 + bal);
      });

    const unallocatedAdvances = roundQAR(
      receipts
        .filter(
          r =>
            r.customerId === customer.id &&
            r.status === 'Posted' &&
            r.pdcStatus !== 'Bounced' &&
            r.receiptDate <= asOfDate
        )
        .reduce((s, r) => s + (r.unallocatedAmountQAR || 0), 0)
    );

    const totalReceivable = roundQAR(current + d1_30 + d31_60 + d61_90 + d91_120 + over120);
    const netExposure = roundQAR(totalReceivable - unallocatedAdvances);
    const creditLimitQAR = roundQAR(customer.creditLimitQAR || 0);
    const creditUtilizationPct =
      creditLimitQAR > 0 ? roundQAR((Math.max(0, totalReceivable) / creditLimitQAR) * 100) : 0;

    return {
      customer,
      current,
      d1_30,
      d31_60,
      d61_90,
      d91_120,
      over120,
      totalReceivable,
      retentionBalance,
      unallocatedAdvances,
      netExposure,
      openInvoiceCount,
      creditLimitQAR,
      creditUtilizationPct,
      overCreditLimit: creditLimitQAR > 0 && totalReceivable > creditLimitQAR,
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
      totalReceivable: roundQAR(acc.totalReceivable + r.totalReceivable),
      retentionBalance: roundQAR(acc.retentionBalance + r.retentionBalance),
      unallocatedAdvances: roundQAR(acc.unallocatedAdvances + r.unallocatedAdvances),
      netExposure: roundQAR(acc.netExposure + r.netExposure),
    }),
    {
      current: 0,
      d1_30: 0,
      d31_60: 0,
      d61_90: 0,
      d91_120: 0,
      over120: 0,
      totalReceivable: 0,
      retentionBalance: 0,
      unallocatedAdvances: 0,
      netExposure: 0,
    }
  );

  return { rows, totals };
}

export interface CustomerStatementEntry {
  id: string;
  date: string;
  docNo: string;
  type: string;
  reference: string;
  description: string;
  debitQAR: number;
  creditQAR: number;
  runningBalanceQAR: number;
}

export function computeCustomerStatement(params: {
  customer: AccCustomer;
  invoices: AccArInvoice[];
  receipts: AccArReceipt[];
  writeOffs: AccArWriteOff[];
  fromDate: string;
  toDate: string;
}): {
  openingBalanceQAR: number;
  totalDebitQAR: number;
  totalCreditQAR: number;
  closingBalanceQAR: number;
  entries: CustomerStatementEntry[];
} {
  const { customer, invoices, receipts, writeOffs, fromDate, toDate } = params;
  const raw: Array<Omit<CustomerStatementEntry, 'runningBalanceQAR'>> = [];

  invoices
    .filter(i => i.customerId === customer.id && i.status !== 'Reversed')
    .forEach(inv => {
      raw.push({
        id: inv.id,
        date: inv.invoiceDate,
        docNo: inv.docNo,
        type: inv.kind === 'Invoice' ? 'Invoice' : 'Credit Note',
        reference: inv.sourceProjectInvoiceNo || inv.projectName || '—',
        description:
          inv.kind === 'Invoice'
            ? `Net Receivable${inv.retentionAmountQAR > 0 ? ` (excl. Ret ${inv.retentionAmountQAR.toFixed(2)})` : ''}`
            : inv.linkedCreditForDocNo
              ? `Credit Note against ${inv.linkedCreditForDocNo}`
              : 'Credit Note',
        debitQAR: inv.kind === 'Invoice' ? inv.netReceivableQAR : 0,
        creditQAR: inv.kind === 'CreditNote' ? inv.netReceivableQAR : 0,
      });
    });

  receipts
    .filter(r => r.customerId === customer.id && r.status === 'Posted' && r.receiptKind !== 'RetentionRelease')
    .forEach(r => {
      raw.push({
        id: r.id,
        date: r.receiptDate,
        docNo: r.docNo,
        type: r.receiptKind === 'AdvanceReceipt' ? 'Advance' : `Receipt (${r.paymentMethod})`,
        reference: r.chequeNo || r.referenceNo || '—',
        description:
          r.pdcStatus === 'Held'
            ? `PDC Held (matures ${r.chequeDate || '—'})`
            : r.notes || 'Customer payment received',
        debitQAR: 0,
        creditQAR: r.amountQAR,
      });
    });

  writeOffs
    .filter(w => w.customerId === customer.id && w.status === 'Posted')
    .forEach(w => {
      raw.push({
        id: w.id,
        date: w.writeOffDate,
        docNo: w.journalDocNo || w.docNo,
        type: 'Write-Off',
        reference: w.invoiceDocNo,
        description: `Bad-debt write-off: ${w.reason}`,
        debitQAR: 0,
        creditQAR: w.amountQAR,
      });
    });

  raw.sort((a, b) => a.date.localeCompare(b.date) || a.docNo.localeCompare(b.docNo));

  let openingBalanceQAR = 0;
  let totalDebitQAR = 0;
  let totalCreditQAR = 0;
  const entries: CustomerStatementEntry[] = [];

  raw.forEach(item => {
    if (fromDate && item.date < fromDate) {
      openingBalanceQAR = roundQAR(openingBalanceQAR + item.debitQAR - item.creditQAR);
    } else if (!toDate || item.date <= toDate) {
      totalDebitQAR = roundQAR(totalDebitQAR + item.debitQAR);
      totalCreditQAR = roundQAR(totalCreditQAR + item.creditQAR);
      entries.push({ ...item, runningBalanceQAR: 0 });
    }
  });

  let running = openingBalanceQAR;
  entries.forEach(e => {
    running = roundQAR(running + e.debitQAR - e.creditQAR);
    e.runningBalanceQAR = running;
  });

  return {
    openingBalanceQAR,
    totalDebitQAR,
    totalCreditQAR,
    closingBalanceQAR: running,
    entries,
  };
}

// ============================================================================
// IFRS 9 EXPECTED CREDIT LOSS (ECL) PROVISION MATRIX
// ============================================================================

export function computeEclAllowancePreview(params: {
  customers: AccCustomer[];
  invoices: AccArInvoice[];
  receipts: AccArReceipt[];
  accounts: AccAccount[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  fiscalYear?: AccFiscalYear | null;
  matrix?: AccEclMatrixSettings;
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  asOfDate: string;
}): {
  buckets: AccArEclBucketRow[];
  totalExposureQAR: number;
  requiredEclQAR: number;
  existingAllowanceQAR: number;
  adjustmentQAR: number;
  ruleVersionId: string;
} {
  const { customers, invoices, receipts, accounts, balances, journals, fiscalYear, matrix, settings, rateSettings, asOfDate } = params;
  const ageing = computeArAgeing({ customers, invoices, receipts, asOfDate });
  const effEcl = getEffectiveEclMatrix(rateSettings, settings, asOfDate);
  const m = matrix ? { ...effEcl.value, ...matrix } : effEcl.value;

  const defs: Array<{ key: AccArEclBucketRow['bucket']; label: string; exposure: number; pct: number }> = [
    { key: 'current', label: 'Current (Not Yet Due)', exposure: Math.max(0, ageing.totals.current), pct: m.currentPct },
    { key: 'd1_30', label: '1 – 30 Days Past Due', exposure: Math.max(0, ageing.totals.d1_30), pct: m.days1to30Pct },
    { key: 'd31_60', label: '31 – 60 Days Past Due', exposure: Math.max(0, ageing.totals.d31_60), pct: m.days31to60Pct },
    { key: 'd61_90', label: '61 – 90 Days Past Due', exposure: Math.max(0, ageing.totals.d61_90), pct: m.days61to90Pct },
    { key: 'd91_120', label: '91 – 120 Days Past Due', exposure: Math.max(0, ageing.totals.d91_120), pct: m.days91to120Pct },
    { key: 'over120', label: '120+ Days Past Due', exposure: Math.max(0, ageing.totals.over120), pct: m.over120Pct },
  ];

  const buckets: AccArEclBucketRow[] = defs.map(d => {
    const ratePct = Math.max(0, Math.min(100, Number(d.pct || 0)));
    return {
      bucket: d.key,
      label: d.label,
      exposureQAR: roundQAR(d.exposure),
      ratePct,
      requiredEclQAR: roundQAR(d.exposure * (ratePct / 100)),
    };
  });

  const totalExposureQAR = roundQAR(buckets.reduce((s, b) => s + b.exposureQAR, 0));
  const requiredEclQAR = roundQAR(buckets.reduce((s, b) => s + b.requiredEclQAR, 0));

  const eclAccId = settings.defaultMappings.eclAllowanceAccountId || 'acc_1124';
  const eclAcc = accounts.find(a => a.id === eclAccId);
  let existingAllowanceQAR = eclAcc ? roundQAR((eclAcc.openingCredit || 0) - (eclAcc.openingDebit || 0)) : 0;

  const relevantBals = balances.filter(
    b => b.accountId === eclAccId && !b.isOpeningRollover && (!fiscalYear || b.fiscalYearId === fiscalYear.id)
  );
  if (relevantBals.length > 0) {
    relevantBals.forEach(b => {
      existingAllowanceQAR = roundQAR(existingAllowanceQAR + (b.creditTotal - b.debitTotal));
    });
  } else {
    journals
      .filter(
        j =>
          (j.status === 'Posted' || j.status === 'Reversed') &&
          (!fiscalYear || j.fiscalYearId === fiscalYear.id)
      )
      .forEach(j => {
        j.lines.forEach(l => {
          if (l.accountId === eclAccId) {
            existingAllowanceQAR = roundQAR(existingAllowanceQAR + (l.creditQAR - l.debitQAR));
          }
        });
      });
  }

  existingAllowanceQAR = Math.max(0, roundQAR(existingAllowanceQAR));
  const adjustmentQAR = roundQAR(requiredEclQAR - existingAllowanceQAR);

  return { buckets, totalExposureQAR, requiredEclQAR, existingAllowanceQAR, adjustmentQAR, ruleVersionId: effEcl.versionId };
}

export async function postEclProvisionRun(params: {
  asOfDate: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  matrix: AccEclMatrixSettings;
  buckets: AccArEclBucketRow[];
  totalExposureQAR: number;
  requiredEclQAR: number;
  existingAllowanceQAR: number;
  adjustmentQAR: number;
  ruleVersionId?: string;
  notes?: string;
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  actor: AccActor;
}): Promise<AccArEclRun> {
  const { asOfDate, fiscalYear, period, adjustmentQAR, settings, actor } = params;
  if (Math.abs(adjustmentQAR) < 0.005) {
    throw new Error('ECL allowance is already equal to the required IFRS 9 provision; no adjustment needed.');
  }
  if (fiscalYear.status !== 'Open' || period.status === 'Hard-close') {
    throw new Error(`Period ${period.label} is closed and cannot receive adjusting ECL entries.`);
  }

  const eclAllowanceAccId = settings.defaultMappings.eclAllowanceAccountId || 'acc_1124';
  const eclExpenseAccId = settings.defaultMappings.badDebtExpenseAccountId || 'acc_6121';

  await assertModuleMappingsValid({
    modules: ['ar'],
    settings,
    extraChecks: [
      { label: 'IFRS 9 ECL Allowance Account', module: 'ar', accountId: eclAllowanceAccId, expectedTypes: ['Asset'] },
      { label: 'Bad Debt / ECL Expense Account', module: 'ar', accountId: eclExpenseAccId, expectedTypes: ['OperatingExpense', 'FinanceOther'] },
    ],
  });

  const absAdj = roundQAR(Math.abs(adjustmentQAR));
  const isIncrease = adjustmentQAR > 0;

  const runId = makeSafeId('ecl');
  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Adjusting',
    sourceType: 'AR_ECL_PROVISION',
    sourceId: runId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: asOfDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `IFRS 9 ECL Provision ${isIncrease ? 'Increase' : 'Release'} as of ${asOfDate} (Required QAR ${params.requiredEclQAR.toFixed(2)} vs Existing QAR ${params.existingAllowanceQAR.toFixed(2)})`,
    referenceNo: `ECL-${asOfDate}`,
    lines: isIncrease
      ? [
          { accountId: eclExpenseAccId, debitForeign: absAdj, creditForeign: 0, description: 'IFRS 9 ECL impairment charge' },
          { accountId: eclAllowanceAccId, debitForeign: 0, creditForeign: absAdj, description: 'Increase allowance for ECL' },
        ]
      : [
          { accountId: eclAllowanceAccId, debitForeign: absAdj, creditForeign: 0, description: 'Release excess allowance for ECL' },
          { accountId: eclExpenseAccId, debitForeign: 0, creditForeign: absAdj, description: 'IFRS 9 ECL impairment reversal' },
        ],
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const now = new Date().toISOString();
  const weightedPct =
    params.totalExposureQAR > 0
      ? roundQAR((params.requiredEclQAR / params.totalExposureQAR) * 100)
      : roundQAR(params.matrix.currentPct || 0);
  const runRecord: AccArEclRun = cleanForFirestore({
    id: runId,
    asOfDate,
    fiscalYearId: fiscalYear.id,
    fiscalYearCode: fiscalYear.code,
    periodId: period.id,
    periodLabel: period.label,
    matrix: params.matrix,
    buckets: params.buckets,
    totalExposureQAR: params.totalExposureQAR,
    requiredEclQAR: params.requiredEclQAR,
    existingAllowanceQAR: params.existingAllowanceQAR,
    adjustmentQAR,
    ratePctApplied: weightedPct,
    ruleVersionId: params.ruleVersionId || getEffectiveEclMatrix(params.rateSettings, settings, asOfDate).versionId,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: (params.notes || '').trim() || undefined,
    postedBy: actor.userName,
    postedAt: now,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, ECL_RUNS_COL, runId), runRecord);
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_IFRS9_ECL_PROVISION',
    entityType: 'AccArEcl',
    entityId: runId,
    summary: `Posted IFRS 9 ECL adjustment ${postRes.journal.docNo}: ${isIncrease ? '+' : '-'}QAR ${absAdj.toFixed(2)}`,
    before: { existingAllowanceQAR: params.existingAllowanceQAR },
    after: { requiredEclQAR: params.requiredEclQAR, journalDocNo: postRes.journal.docNo },
  });
  await batch.commit();
  return runRecord;
}

// ============================================================================
// BAD-DEBT WRITE-OFF WITH MAKER != CHECKER APPROVAL
// ============================================================================

export async function requestBadDebtWriteOff(params: {
  invoice: AccArInvoice;
  amountQAR: number;
  writeOffDate: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  useEclAllowance: boolean;
  reason: string;
  settings: AccSettings;
  workflowConfigs: ApprovalWorkflowConfig[];
  actor: AccActor;
}): Promise<AccArWriteOff> {
  const { invoice, writeOffDate, fiscalYear, period, useEclAllowance, reason, settings, workflowConfigs, actor } = params;
  const amt = roundQAR(Number(params.amountQAR || 0));
  if (amt <= 0) throw new Error('Write-off amount must be greater than zero.');
  if (amt > roundQAR(invoice.balanceReceivableQAR + 0.005)) {
    throw new Error(`Write-off amount exceeds open invoice balance (QAR ${invoice.balanceReceivableQAR.toFixed(2)}).`);
  }
  if (reason.trim().length < 5) {
    throw new Error('Provide a justification (minimum 5 characters) for bad-debt write-off.');
  }

  const checker =
    resolveApprover(workflowConfigs, 'arBadDebtWriteOff', 'financeChecker') ||
    settings.approvers.journalChecker;
  const gm =
    resolveApprover(workflowConfigs, 'arBadDebtWriteOff', 'gmApproval') ||
    settings.approvers.journalGmApprover;
  const assignedApprovers: Record<string, ApproverRef> = {};
  if (checker?.employeeId) assignedApprovers.financeChecker = checker;
  if (gm?.employeeId) assignedApprovers.gmApproval = gm;

  const id = makeSafeId('arwo');
  const now = new Date().toISOString();
  const authUid = auth.currentUser?.uid || '';
  const debitAccountId = useEclAllowance
    ? settings.defaultMappings.eclAllowanceAccountId || 'acc_1124'
    : settings.defaultMappings.badDebtExpenseAccountId || 'acc_6121';
  const creditAccountId =
    invoice.receivableAccountId || settings.defaultMappings.arControlAccountId || 'acc_1122';

  const record: AccArWriteOff = cleanForFirestore({
    id,
    docNo: `WO-${id.slice(-6).toUpperCase()}`,
    customerId: invoice.customerId,
    customerCode: invoice.customerCode,
    customerNameEn: invoice.customerNameEn,
    invoiceId: invoice.id,
    invoiceDocNo: invoice.docNo,
    fiscalYearId: fiscalYear.id,
    fiscalYearCode: fiscalYear.code,
    periodId: period.id,
    periodLabel: period.label,
    writeOffDate,
    amountQAR: amt,
    useEclAllowance,
    debitAccountId,
    creditAccountId,
    reason: reason.trim(),
    status: 'Pending Approval',
    makerId: actor.userId,
    makerUid: authUid,
    makerEmpNo: actor.empNo,
    makerName: actor.userName,
    makerRole: actor.role,
    assignedApprovers: Object.keys(assignedApprovers).length > 0 ? assignedApprovers : undefined,
    createdAt: now,
    updatedAt: now,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, WRITEOFFS_COL, id), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'REQUEST_BAD_DEBT_WRITEOFF',
    entityType: 'AccArWriteOff',
    entityId: id,
    summary: `Requested bad-debt write-off ${record.docNo} for ${invoice.docNo} (${invoice.customerNameEn}) — QAR ${amt.toFixed(2)}`,
    before: null,
    after: { invoiceDocNo: invoice.docNo, amountQAR: amt, useEclAllowance },
  });
  await batch.commit();
  return record;
}

export function canUserApproveWriteOff(params: {
  writeOff: AccArWriteOff;
  currentUser?: Employee | null;
  currentRole?: string | null;
  workflowConfigs: ApprovalWorkflowConfig[];
  settings: AccSettings;
}): { allowed: boolean; reason?: string } {
  const { writeOff, currentUser, currentRole, workflowConfigs, settings } = params;
  const uid = currentUser?.id || '';
  const empNo = (currentUser?.empNo || '').trim();
  const authUid = auth.currentUser?.uid || '';
  const isMaker =
    (uid && uid === writeOff.makerId) ||
    (empNo && writeOff.makerEmpNo && empNo === writeOff.makerEmpNo.trim()) ||
    (authUid && writeOff.makerUid && authUid === writeOff.makerUid);
  const effectiveRole = (currentRole || currentUser?.role || '').trim();
  const canOwnerSelfApprove = Boolean(
    settings.approvalThresholds.allowOwnerSelfApproval === true &&
    (effectiveRole === 'Super Admin' || effectiveRole === 'General Manager')
  );
  if (isMaker && !canOwnerSelfApprove) {
    return { allowed: false, reason: 'Maker and Checker must be different individuals.' };
  }

  const requiresGm = writeOff.amountQAR > (settings.approvalThresholds.gmApprovalAboveQAR || 50000);
  const allowed = authorizeWorkflowStageAction({
    moduleKey: 'arBadDebtWriteOff',
    stageKey: requiresGm ? 'gmApproval' : 'financeChecker',
    currentUser,
    currentRole,
    configs: workflowConfigs,
    assignedApprovers: writeOff.assignedApprovers,
    fallbackRoles: requiresGm
      ? ['General Manager', 'Super Admin']
      : ['Finance/Payroll Officer', 'General Manager', 'Super Admin'],
  });
  if (!allowed) {
    return {
      allowed: false,
      reason: requiresGm
        ? 'Requires General Manager / Super Admin or assigned GM Approver.'
        : 'Only the assigned Finance Checker (or Finance/Payroll Officer / GM / Super Admin) can approve.',
    };
  }
  return { allowed: true };
}

export async function approveAndPostBadDebtWriteOff(params: {
  writeOff: AccArWriteOff;
  currentUser?: Employee | null;
  currentRole?: string | null;
  workflowConfigs: ApprovalWorkflowConfig[];
  settings: AccSettings;
  actor: AccActor;
}): Promise<{ journalDocNo: string }> {
  const { writeOff, currentUser, currentRole, workflowConfigs, settings, actor } = params;
  if (writeOff.status !== 'Pending Approval') {
    throw new Error('Only Pending Approval write-offs can be approved.');
  }
  const perm = canUserApproveWriteOff({ writeOff, currentUser, currentRole, workflowConfigs, settings });
  if (!perm.allowed) throw new Error(perm.reason || 'Not authorized to approve write-off.');

  await assertModuleMappingsValid({
    modules: ['ar'],
    settings,
    extraChecks: [
      { label: 'Bad-Debt Write-Off Debit Account', module: 'ar', accountId: writeOff.debitAccountId },
      { label: 'Bad-Debt Write-Off AR Account', module: 'ar', accountId: writeOff.creditAccountId, expectedTypes: ['Asset'] },
    ],
  });

  const invSnap = await getDoc(doc(db, INVOICES_COL, writeOff.invoiceId));
  if (!invSnap.exists()) throw new Error('Referenced invoice was not found.');
  const invoice = invSnap.data() as AccArInvoice;
  if (writeOff.amountQAR > roundQAR(invoice.balanceReceivableQAR + 0.005)) {
    throw new Error('Invoice open balance has changed and is now lower than the write-off amount.');
  }

  const checkerRef: ApproverRef = {
    employeeId: actor.userId,
    empNo: actor.empNo,
    name: actor.userName,
    designation: actor.role,
    department: currentUser?.department || '',
    email: currentUser?.email || '',
  };

  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Adjusting',
    sourceType: 'AR_BAD_DEBT_WRITEOFF',
    sourceId: writeOff.id,
    fiscalYearId: writeOff.fiscalYearId,
    periodId: writeOff.periodId,
    journalDate: writeOff.writeOffDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Approved Bad-Debt Write-Off ${writeOff.docNo} for ${writeOff.invoiceDocNo} (${writeOff.customerNameEn}): ${writeOff.reason}`,
    referenceNo: writeOff.invoiceDocNo,
    lines: [
      {
        accountId: writeOff.debitAccountId,
        debitForeign: writeOff.amountQAR,
        creditForeign: 0,
        description: writeOff.useEclAllowance ? 'Utilize IFRS 9 ECL allowance' : 'Direct bad-debt write-off',
      },
      {
        accountId: writeOff.creditAccountId,
        debitForeign: 0,
        creditForeign: writeOff.amountQAR,
        description: `Derecognize uncollectible AR — ${writeOff.invoiceDocNo}`,
      },
    ],
    maker: {
      userId: writeOff.makerId,
      empNo: writeOff.makerEmpNo,
      userName: writeOff.makerName,
      role: writeOff.makerRole,
    },
    makerUid: writeOff.makerUid,
    checker: checkerRef,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: true,
    allowOwnerSelfApproval: Boolean(settings.approvalThresholds.allowOwnerSelfApproval),
    systemPosted: false,
  });

  const now = new Date().toISOString();
  const authUid = auth.currentUser?.uid || '';
  const isSelfApproved = Boolean(
    settings.approvalThresholds.allowOwnerSelfApproval === true &&
    ((actor.userId === writeOff.makerId) ||
      (writeOff.makerEmpNo && actor.empNo && writeOff.makerEmpNo.trim() === actor.empNo.trim()) ||
      (authUid && writeOff.makerUid && authUid === writeOff.makerUid))
  );
  const nextWrittenOff = roundQAR((invoice.writtenOffAmountQAR || 0) + writeOff.amountQAR);
  const nextBal = Math.max(
    0,
    roundQAR(invoice.netReceivableQAR - invoice.amountReceivedQAR - invoice.creditedAmountQAR - nextWrittenOff)
  );

  const batch = writeBatch(db);
  batch.set(
    doc(db, WRITEOFFS_COL, writeOff.id),
    cleanForFirestore({
      status: 'Posted',
      checkerId: actor.userId,
      checkerUid: authUid,
      checkerEmpNo: actor.empNo,
      checkerName: actor.userName,
      selfApproved: isSelfApproved ? true : undefined,
      approvedAt: now,
      journalId: postRes.journal.id,
      journalDocNo: postRes.journal.docNo,
      updatedAt: now,
    }),
    { merge: true }
  );
  batch.set(
    doc(db, INVOICES_COL, invoice.id),
    cleanForFirestore({
      writtenOffAmountQAR: nextWrittenOff,
      balanceReceivableQAR: nextBal,
      status: deriveInvoiceStatus({
        netReceivableQAR: invoice.netReceivableQAR,
        amountReceivedQAR: invoice.amountReceivedQAR,
        creditedAmountQAR: invoice.creditedAmountQAR,
        writtenOffAmountQAR: nextWrittenOff,
        retentionBalanceQAR: invoice.retentionBalanceQAR,
        currentStatus: invoice.status,
      }),
      updatedAt: now,
      updatedBy: actor.userName,
    }),
    { merge: true }
  );
  addAuditLogToBatch(batch, {
    actor,
    action: isSelfApproved ? 'OWNER_SELF_APPROVAL_OVERRIDE' : 'APPROVE_BAD_DEBT_WRITEOFF',
    entityType: 'AccArWriteOff',
    entityId: writeOff.id,
    summary: `Approved & posted bad-debt write-off ${writeOff.docNo} (${postRes.journal.docNo}) for QAR ${writeOff.amountQAR.toFixed(2)}${isSelfApproved ? ' [Owner Self-Approval Override]' : ''}`,
    before: { status: 'Pending Approval' },
    after: { status: 'Posted', journalDocNo: postRes.journal.docNo, checkerName: actor.userName, selfApproved: isSelfApproved },
  });
  await batch.commit();
  return { journalDocNo: postRes.journal.docNo };
}

export async function rejectBadDebtWriteOff(params: {
  writeOff: AccArWriteOff;
  reason: string;
  actor: AccActor;
}): Promise<void> {
  const { writeOff, reason, actor } = params;
  if (writeOff.status !== 'Pending Approval') throw new Error('Only Pending Approval requests can be rejected.');
  const authUid = auth.currentUser?.uid || '';
  if (
    writeOff.makerId === actor.userId ||
    (writeOff.makerEmpNo && actor.empNo && writeOff.makerEmpNo.trim() === actor.empNo.trim()) ||
    (authUid && writeOff.makerUid && authUid === writeOff.makerUid)
  ) {
    throw new Error('Maker cannot reject their own request.');
  }
  if (reason.trim().length < 3) throw new Error('Provide a rejection reason.');

  const now = new Date().toISOString();
  const batch = writeBatch(db);
  batch.set(
    doc(db, WRITEOFFS_COL, writeOff.id),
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
    action: 'REJECT_BAD_DEBT_WRITEOFF',
    entityType: 'AccArWriteOff',
    entityId: writeOff.id,
    summary: `Rejected bad-debt write-off ${writeOff.docNo}: ${reason.trim()}`,
    before: { status: 'Pending Approval' },
    after: { status: 'Rejected', rejectedReason: reason.trim() },
  });
  await batch.commit();
}
