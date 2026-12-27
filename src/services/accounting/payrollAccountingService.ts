import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  writeBatch,
} from 'firebase/firestore';
import { auth, cleanForFirestore, db, handleFirestoreError, isFirestoreQuotaExhausted, OperationType } from '../../firebase';
import {
  CompanyProfile,
  Employee,
  FinalSettlementRecord,
  LeaveSalarySettlement,
  LoanRecord,
  MonthlyPayrollApproval,
  PayrollAdjustmentRecord,
  PayrollLockedEmployeeMeta,
  SeparationRequest,
} from '../../types';
import { calculateEOSBLiabilityDetails, hasMarkedLastWorkingDay } from '../../utils/eosbCalculator';
import { getQatarTodayISO, roundQAR, sanitizeCsvCell } from '../../utils/qatarDateMoney';
import { addAuditLogToBatch } from './accountingAuditService';
import { createFiscalYearWithPeriods, fetchAccountingSettings, fetchFiscalYears, fetchPeriods } from './accountingSettingsService';
import {
  AccAccount,
  AccActor,
  AccBalance,
  AccEosbEmployeeRow,
  AccEosbReport,
  AccFiscalYear,
  AccJournalVoucher,
  AccLeaveDaysSource,
  AccLeaveTicketEmployeeRow,
  AccLeaveTicketReport,
  AccPayrollComponentMappings,
  AccPayrollDeptSummary,
  AccPayrollPosting,
  AccPayrollPreview,
  AccPayrollPreviewLine,
  AccPayrollReconciliation,
  AccPayrollReconMonthRow,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  DEFAULT_PAYROLL_COMPONENT_MAPPINGS,
  formatDDMMYYYY,
} from './accountingTypes';
import { computeGlBookBalance } from './bankingService';
import { fetchChartOfAccounts, seedDefaultIfrsCoa } from './coaService';
import { fetchJournals } from './journalService';
import { fetchBalances } from './ledgerService';
import { assertModuleMappingsValid } from './mappingHealthService';
import { JournalLineInput, postToLedger, reversePostedJournal } from './postingEngine';
import { fetchRateSettings, getEffectiveLeaveTicketPolicy, getEffectiveVisaAmortisation } from './rateRulesService';

const PAYROLL_POSTINGS_COL = 'acc_payroll_postings';
export const ACCOUNTING_PAYROLL_SYNCED_EVENT = 'erp:accounting-payroll-synced';

export function emitAccountingPayrollSyncedEvent(detail?: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(ACCOUNTING_PAYROLL_SYNCED_EVENT, { detail }));
  } catch {
    // ignore event dispatch failures
  }
}

const MONTH_NAME_TO_NUM: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function sanitizePostingDocId(prefix: string, rawKey: string): string {
  const cleaned = String(rawKey || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return `${prefix}_${cleaned || Date.now().toString(36)}`;
}

export function monthYearToKey(month: string | number, year: number): string {
  const safeYear = Math.trunc(Number(year) || new Date().getFullYear());
  if (typeof month === 'number' && month >= 1 && month <= 12) {
    return `${safeYear}-${String(Math.trunc(month)).padStart(2, '0')}`;
  }
  const raw = String(month || '').trim().toLowerCase();
  const asNum = Number(raw);
  if (Number.isFinite(asNum) && asNum >= 1 && asNum <= 12) {
    return `${safeYear}-${String(Math.trunc(asNum)).padStart(2, '0')}`;
  }
  const mapped = MONTH_NAME_TO_NUM[raw] || MONTH_NAME_TO_NUM[raw.slice(0, 3)] || 1;
  return `${safeYear}-${String(mapped).padStart(2, '0')}`;
}

export function formatMonthKeyLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || '').trim());
  if (!match) return monthKey || '—';
  const yr = match[1];
  const mo = Math.min(12, Math.max(1, Number(match[2])));
  return `${MONTH_LABELS[mo - 1]} ${yr}`;
}

export function getMonthEndISO(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || '').trim());
  if (!match) return getQatarTodayISO();
  const yr = Number(match[1]);
  const mo = Math.min(12, Math.max(1, Number(match[2])));
  const lastDay = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
  return `${yr}-${String(mo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

export function resolveEffectivePayrollMappings(settings: AccSettings): AccPayrollComponentMappings {
  const dm = settings.defaultMappings;
  return {
    ...DEFAULT_PAYROLL_COMPONENT_MAPPINGS,
    salariesPayableAccountId: dm.salariesPayableAccountId || DEFAULT_PAYROLL_COMPONENT_MAPPINGS.salariesPayableAccountId,
    wpsPayableAccountId: dm.wpsPayableAccountId || DEFAULT_PAYROLL_COMPONENT_MAPPINGS.wpsPayableAccountId,
    defaultBankAccountId: dm.defaultBankAccountId || DEFAULT_PAYROLL_COMPONENT_MAPPINGS.defaultBankAccountId,
    staffLoansAccountId: dm.staffLoansAccountId || DEFAULT_PAYROLL_COMPONENT_MAPPINGS.staffLoansAccountId,
    eosbProvisionAccountId: dm.eosbProvisionAccountId || DEFAULT_PAYROLL_COMPONENT_MAPPINGS.eosbProvisionAccountId,
    leaveTicketProvisionAccountId: dm.leaveTicketProvisionAccountId || DEFAULT_PAYROLL_COMPONENT_MAPPINGS.leaveTicketProvisionAccountId,
    prepaidHrFeesAccountId: dm.prepaidVisaAccountId || DEFAULT_PAYROLL_COMPONENT_MAPPINGS.prepaidHrFeesAccountId,
    hrFeesExpenseAccountId: dm.visaExpenseAccountId || DEFAULT_PAYROLL_COMPONENT_MAPPINGS.hrFeesExpenseAccountId,
    ...(settings.payrollMappings || {}),
  };
}

export function findPeriodForMonthKey(
  monthKey: string,
  fiscalYears: AccFiscalYear[],
  periods: AccPeriod[]
): { fiscalYear: AccFiscalYear; period: AccPeriod } | null {
  const period = periods.find(p => p.monthKey === monthKey);
  if (!period) return null;
  const fiscalYear = fiscalYears.find(fy => fy.id === period.fiscalYearId);
  if (!fiscalYear) return null;
  return { fiscalYear, period };
}

export function findPeriodForDate(
  dateISO: string,
  fiscalYears: AccFiscalYear[],
  periods: AccPeriod[]
): { fiscalYear: AccFiscalYear; period: AccPeriod } | null {
  const clean = String(dateISO || '').slice(0, 10);
  const period = periods.find(p => clean >= p.startDate && clean <= p.endDate);
  if (!period) return null;
  const fiscalYear = fiscalYears.find(fy => fy.id === period.fiscalYearId);
  if (!fiscalYear) return null;
  return { fiscalYear, period };
}

/**
 * Returns an account's GL balance signed positive in its normalBalance direction
 * (Credit liabilities return Credit - Debit; Debit assets/expenses return Debit - Credit).
 */
export function computeAccountBalanceNormal(params: {
  accountId: string;
  accounts: AccAccount[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  asOfDate?: string;
}): number {
  const debitMinusCredit = computeGlBookBalance({
    glAccountId: params.accountId,
    accounts: params.accounts,
    balances: params.balances,
    journals: params.journals,
    asOfDate: params.asOfDate,
  });
  const acc = params.accounts.find(a => a.id === params.accountId);
  return acc?.normalBalance === 'Credit' ? roundQAR(-debitMinusCredit) : roundQAR(debitMinusCredit);
}

// ============================================================================
// 1. DIRECT FIRESTORE READS (STRICTLY READ-ONLY ON HR COLLECTIONS)
// ============================================================================

export async function fetchPayrollPostings(): Promise<AccPayrollPosting[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const q = query(collection(db, PAYROLL_POSTINGS_COL), orderBy('postedAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as AccPayrollPosting);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, PAYROLL_POSTINGS_COL);
    throw err;
  }
}

function isIgnoredFirestoreDoc(docId: string, raw: unknown): boolean {
  if (!docId || docId.startsWith('_health_probe_')) return true;
  if (!raw || typeof raw !== 'object') return true;
  const r = raw as Record<string, unknown>;
  return r._deleted === true || r.probe === true;
}

function unwrapFirestoreRecord<T>(raw: unknown): T | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r._deleted === true || r.probe === true) return null;
  if (r.record && typeof r.record === 'object' && !Array.isArray(r.record)) {
    return r.record as T;
  }
  return raw as T;
}

function isValidPayrollApproval(val: unknown): val is MonthlyPayrollApproval {
  if (!val || typeof val !== 'object') return false;
  const ap = val as MonthlyPayrollApproval;
  return Boolean(ap.month && ap.year && ap.status);
}

async function readCentralLedgerFallback(): Promise<Record<string, unknown> | null> {
  if (isFirestoreQuotaExhausted()) return null;
  try {
    const snap = await getDoc(doc(db, 'hrm_central_store', 'company_ledger'));
    return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function fetchReadOnlyPayrollApprovals(
  hrFallback: Record<string, MonthlyPayrollApproval> = {}
): Promise<Record<string, MonthlyPayrollApproval>> {
  const merged: Record<string, MonthlyPayrollApproval> = {};
  Object.entries(hrFallback || {}).forEach(([k, raw]) => {
    const unwrapped = unwrapFirestoreRecord<MonthlyPayrollApproval>(raw);
    if (isValidPayrollApproval(unwrapped)) {
      const normKey = `${unwrapped.month}_${unwrapped.year}`;
      merged[normKey || k] = unwrapped;
    }
  });

  if (isFirestoreQuotaExhausted()) return merged;

  const deletedKeys = new Set<string>();
  try {
    const snap = await getDocs(collection(db, 'payroll_approvals'));
    snap.docs.forEach(d => {
      if (!d.id || d.id.startsWith('_health_probe_')) return;
      const raw = d.data() as Record<string, unknown> | undefined;
      if (raw?._deleted === true) {
        deletedKeys.add(d.id);
        delete merged[d.id];
        const inner = raw.record as MonthlyPayrollApproval | undefined;
        if (inner?.month && inner?.year) {
          const nk = `${inner.month}_${inner.year}`;
          deletedKeys.add(nk);
          delete merged[nk];
        }
        return;
      }
      if (raw?.probe === true) return;
      const unwrapped = unwrapFirestoreRecord<MonthlyPayrollApproval>(raw);
      if (isValidPayrollApproval(unwrapped)) {
        const normKey = `${unwrapped.month}_${unwrapped.year}`;
        merged[normKey] = unwrapped;
      }
    });
  } catch {
    // Non-fatal fallback to already-loaded read-only HRContext map & central store
  }

  // Fallback to legacy/central store backup if any periods exist there and aren't tombstoned or loaded
  const central = await readCentralLedgerFallback();
  const centralMap = central?.payrollApprovals;
  if (centralMap && typeof centralMap === 'object' && !Array.isArray(centralMap)) {
    Object.entries(centralMap as Record<string, unknown>).forEach(([k, raw]) => {
      const unwrapped = unwrapFirestoreRecord<MonthlyPayrollApproval>(raw);
      if (!isValidPayrollApproval(unwrapped)) return;
      const normKey = `${unwrapped.month}_${unwrapped.year}`;
      if (deletedKeys.has(k) || deletedKeys.has(normKey)) return;
      if (!merged[normKey]) {
        merged[normKey] = unwrapped;
      }
    });
  }

  return merged;
}

export async function fetchReadOnlyFinalSettlements(
  hrFallback: FinalSettlementRecord[] = []
): Promise<FinalSettlementRecord[]> {
  const byId = new Map<string, FinalSettlementRecord>();
  const deletedIds = new Set<string>();
  (hrFallback || []).forEach(item => {
    if (item?.id && !String(item.id).startsWith('_health_probe_')) {
      byId.set(item.id, item);
    }
  });
  if (!isFirestoreQuotaExhausted()) {
    try {
      const snap = await getDocs(collection(db, 'final_settlements'));
      snap.docs.forEach(d => {
        const raw = d.data();
        if (raw?._deleted === true) {
          deletedIds.add(d.id);
          byId.delete(d.id);
          return;
        }
        if (isIgnoredFirestoreDoc(d.id, raw)) return;
        const unwrapped = unwrapFirestoreRecord<FinalSettlementRecord>(raw);
        if (!unwrapped) return;
        const rec: FinalSettlementRecord = { ...unwrapped, id: unwrapped.id || d.id };
        if (rec.id && !deletedIds.has(rec.id)) byId.set(rec.id, rec);
      });
    } catch {
      // Non-fatal fallback to HRContext array
    }

    if (byId.size === 0) {
      const central = await readCentralLedgerFallback();
      const centralList = central?.finalSettlements;
      if (Array.isArray(centralList)) {
        (centralList as FinalSettlementRecord[]).forEach(item => {
          if (item?.id && !deletedIds.has(item.id) && !byId.has(item.id)) {
            byId.set(item.id, item);
          }
        });
      }
    }
  }
  return Array.from(byId.values()).sort((a, b) =>
    String(b.settlementDate || b.createdOn || '').localeCompare(String(a.settlementDate || a.createdOn || ''))
  );
}

export async function fetchReadOnlySeparationRequests(
  hrFallback: SeparationRequest[] = []
): Promise<SeparationRequest[]> {
  const byId = new Map<string, SeparationRequest>();
  const deletedIds = new Set<string>();
  (hrFallback || []).forEach(item => {
    if (item?.id && !String(item.id).startsWith('_health_probe_')) {
      byId.set(item.id, item);
    }
  });
  if (!isFirestoreQuotaExhausted()) {
    try {
      const snap = await getDocs(collection(db, 'separation_requests'));
      snap.docs.forEach(d => {
        const raw = d.data();
        if (raw?._deleted === true) {
          deletedIds.add(d.id);
          byId.delete(d.id);
          return;
        }
        if (isIgnoredFirestoreDoc(d.id, raw)) return;
        const unwrapped = unwrapFirestoreRecord<SeparationRequest>(raw);
        if (!unwrapped) return;
        const rec: SeparationRequest = { ...unwrapped, id: unwrapped.id || d.id };
        if (rec.id && !deletedIds.has(rec.id)) byId.set(rec.id, rec);
      });
    } catch {
      // Non-fatal fallback
    }

    if (byId.size === 0) {
      const central = await readCentralLedgerFallback();
      const centralList = central?.separationRequests;
      if (Array.isArray(centralList)) {
        (centralList as SeparationRequest[]).forEach(item => {
          if (item?.id && !deletedIds.has(item.id) && !byId.has(item.id)) {
            byId.set(item.id, item);
          }
        });
      }
    }
  }
  return Array.from(byId.values());
}

export function mergePaidSeparationSettlements(
  finalSettlements: FinalSettlementRecord[],
  separationRequests: SeparationRequest[],
  employees: Employee[] = []
): FinalSettlementRecord[] {
  const existing = [...(finalSettlements || [])];
  const existingEmpIds = new Set(existing.map(s => s.employeeId).filter(Boolean));
  const empById = new Map((employees || []).map(e => [e.id, e]));

  (separationRequests || []).forEach(req => {
    const s = req?.settlement;
    if (!req || !s) return;
    const isPaid = Boolean(s.isPaid || s.settlementStatus === 'Disbursed');
    if (!isPaid) return;
    if (req.employeeId && existingEmpIds.has(req.employeeId)) return;

    const emp = req.employeeId ? empById.get(req.employeeId) : undefined;
    const reason: FinalSettlementRecord['reasonForLeaving'] =
      req.requestType === 'Termination'
        ? 'Termination'
        : req.requestType === 'Resignation'
        ? 'Resignation'
        : req.requestType === 'End of Contract'
        ? 'Contract Expiry'
        : 'Other';
    const otherAdd = roundQAR(
      Number(s.airTicketRepatriation || 0) +
        Number(s.noticePeriodPay || 0) +
        Number(s.otherAdditions || 0)
    );
    const otherDed = roundQAR(
      Number(s.deductionsAssetDamage || 0) + Number(s.deductionsOther || 0)
    );
    const loanRec = roundQAR(
      Number(s.deductionsLoan || 0) + Number(s.deductionsAdvance || 0)
    );
    const settleDate = (
      s.paidDate ||
      s.disbursedDate ||
      req.completedDate ||
      req.actualLastWorkingDay ||
      req.proposedLastWorkingDay ||
      req.submissionDate ||
      getQatarTodayISO()
    ).slice(0, 10);

    existing.push({
      id: `sep_${req.id}`,
      employeeId: req.employeeId,
      employeeName: req.employeeName || emp?.name || 'Employee',
      empNo: req.empNo || emp?.empNo || '',
      qid: req.qid || emp?.qid || '',
      department: req.department || emp?.department || 'General',
      designation: req.designation || emp?.designation || '',
      doj: req.doj || emp?.doj || '',
      settlementDate: settleDate,
      lastWorkingDay: (req.actualLastWorkingDay || req.proposedLastWorkingDay || settleDate).slice(0, 10),
      reasonForLeaving: reason,
      serviceYearsFormatted: s.serviceYearsFormatted || '—',
      basicSalary: roundQAR(Number(s.basicSalary ?? emp?.basicSalary ?? 0)),
      dailyBasicSalary: roundQAR(Number(s.dailyBasicSalary ?? (Number(s.basicSalary ?? emp?.basicSalary ?? 0) / 30))),
      gratuityDays: roundQAR(Number(s.gratuityDays || 0)),
      gratuityAmount: roundQAR(Number(s.gratuityAmount || 0)),
      unutilizedLeaveDays: roundQAR(Number(s.unutilizedLeaveDays || 0)),
      leaveEncashmentRate: roundQAR(Number(s.dailyBasicSalary ?? (Number(s.basicSalary ?? emp?.basicSalary ?? 0) / 30))),
      leaveEncashmentAmount: roundQAR(Number(s.leaveSalaryAmount || 0)),
      pendingLoansDeduction: loanRec,
      proratedDays: Number(s.pendingSalaryDays || 0),
      proratedSalaryAmount: roundQAR(Number(s.pendingSalaryAmount || 0)),
      otherAdditions: otherAdd,
      otherAdditionsNotes: s.airTicketRepatriation ? 'Includes repatriation air ticket / notice pay' : undefined,
      otherDeductions: otherDed,
      netSettlementPayout: roundQAR(Number(s.netPayable || 0)),
      status: 'Paid',
      approvedBy: s.disbursedBy || s.paidBy || 'Separation & DCF',
      notes: s.paymentReference ? `Separation Ref: ${s.paymentReference}` : s.settlementNotes,
      createdOn: settleDate,
    });
    if (req.employeeId) existingEmpIds.add(req.employeeId);
  });

  return existing.sort((a, b) =>
    String(b.settlementDate || b.createdOn || '').localeCompare(String(a.settlementDate || a.createdOn || ''))
  );
}

export async function fetchReadOnlyLeaveSalarySettlements(
  hrFallback: LeaveSalarySettlement[] = []
): Promise<LeaveSalarySettlement[]> {
  const byId = new Map<string, LeaveSalarySettlement>();
  const deletedIds = new Set<string>();
  (hrFallback || []).forEach(item => {
    if (item?.id && !String(item.id).startsWith('_health_probe_')) {
      byId.set(item.id, item);
    }
  });
  if (!isFirestoreQuotaExhausted()) {
    try {
      const snap = await getDocs(collection(db, 'leave_salary_settlements'));
      snap.docs.forEach(d => {
        const raw = d.data();
        if (raw?._deleted === true) {
          deletedIds.add(d.id);
          byId.delete(d.id);
          return;
        }
        if (isIgnoredFirestoreDoc(d.id, raw)) return;
        const unwrapped = unwrapFirestoreRecord<LeaveSalarySettlement>(raw);
        if (!unwrapped) return;
        const rec: LeaveSalarySettlement = { ...unwrapped, id: unwrapped.id || d.id };
        if (rec.id && !deletedIds.has(rec.id)) byId.set(rec.id, rec);
      });
    } catch {
      // Non-fatal fallback
    }

    if (byId.size === 0) {
      const central = await readCentralLedgerFallback();
      const centralList = central?.leaveSalarySettlements;
      if (Array.isArray(centralList)) {
        (centralList as LeaveSalarySettlement[]).forEach(item => {
          if (item?.id && !deletedIds.has(item.id) && !byId.has(item.id)) {
            byId.set(item.id, item);
          }
        });
      }
    }
  }
  return Array.from(byId.values()).sort((a, b) =>
    String(b.settlementDate || b.recordedAt || '').localeCompare(String(a.settlementDate || a.recordedAt || ''))
  );
}

export async function fetchReadOnlyLoans(hrFallback: LoanRecord[] = []): Promise<LoanRecord[]> {
  const byId = new Map<string, LoanRecord>();
  const deletedIds = new Set<string>();
  (hrFallback || []).forEach(item => {
    if (item?.id && !String(item.id).startsWith('_health_probe_')) {
      byId.set(item.id, item);
    }
  });
  if (!isFirestoreQuotaExhausted()) {
    try {
      const snap = await getDocs(collection(db, 'loans'));
      snap.docs.forEach(d => {
        const raw = d.data();
        if (raw?._deleted === true) {
          deletedIds.add(d.id);
          byId.delete(d.id);
          return;
        }
        if (isIgnoredFirestoreDoc(d.id, raw)) return;
        const unwrapped = unwrapFirestoreRecord<LoanRecord>(raw);
        if (!unwrapped) return;
        const rec: LoanRecord = { ...unwrapped, id: unwrapped.id || d.id };
        if (rec.id && !deletedIds.has(rec.id)) byId.set(rec.id, rec);
      });
    } catch {
      // Non-fatal fallback to HRContext array
    }

    if (byId.size === 0) {
      const central = await readCentralLedgerFallback();
      const centralList = central?.loans;
      if (Array.isArray(centralList)) {
        (centralList as LoanRecord[]).forEach(item => {
          if (item?.id && !deletedIds.has(item.id) && !byId.has(item.id)) {
            byId.set(item.id, item);
          }
        });
      }
    }
  }
  return Array.from(byId.values()).sort((a, b) =>
    String(b.disbursementDate || b.date || '').localeCompare(String(a.disbursementDate || a.date || ''))
  );
}

export function getLockedApprovedPayrolls(
  approvalsMap: Record<string, MonthlyPayrollApproval>
): Array<{ periodKey: string; monthKey: string; approval: MonthlyPayrollApproval }> {
  return Object.entries(approvalsMap || {})
    .filter(([, ap]) => Boolean(ap && ap.status === 'Approved by GM' && (ap.locked || ap.lockedSnapshot)))
    .map(([key, approval]) => ({
      periodKey: approval.lockedSnapshot?.periodKey || `${approval.month}_${approval.year}` || key,
      monthKey: monthYearToKey(approval.month, approval.year),
      approval,
    }))
    .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
}

export function getPendingPayrollApprovals(
  approvalsMap: Record<string, MonthlyPayrollApproval>
): Array<{ periodKey: string; monthKey: string; approval: MonthlyPayrollApproval }> {
  return Object.entries(approvalsMap || {})
    .filter(([, ap]) => Boolean(ap && ap.month && ap.year && !(ap.status === 'Approved by GM' && (ap.locked || ap.lockedSnapshot))))
    .map(([key, approval]) => ({
      periodKey: `${approval.month}_${approval.year}` || key,
      monthKey: monthYearToKey(approval.month, approval.year),
      approval,
    }))
    .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
}

export function getActivePayrollPostingsByMonth(
  postings: AccPayrollPosting[],
  journals: AccJournalVoucher[] = []
): {
  prByMonth: Map<string, AccPayrollPosting>;
  payByMonth: Map<string, AccPayrollPosting>;
  eosbByMonth: Map<string, AccPayrollPosting>;
  leaveByMonth: Map<string, AccPayrollPosting>;
  finalSettlementById: Map<string, AccPayrollPosting>;
  leaveSettlementById: Map<string, AccPayrollPosting>;
  loanById: Map<string, AccPayrollPosting>;
  reversedJournalIds: Set<string>;
} {
  const reversedJournalIds = new Set(
    (journals || [])
      .filter(j => j.status === 'Reversed' || Boolean(j.reversedByJournalId))
      .map(j => j.id)
  );
  const prByMonth = new Map<string, AccPayrollPosting>();
  const payByMonth = new Map<string, AccPayrollPosting>();
  const eosbByMonth = new Map<string, AccPayrollPosting>();
  const leaveByMonth = new Map<string, AccPayrollPosting>();
  const finalSettlementById = new Map<string, AccPayrollPosting>();
  const leaveSettlementById = new Map<string, AccPayrollPosting>();
  const loanById = new Map<string, AccPayrollPosting>();

  const sorted = [...(postings || [])].sort((a, b) =>
    String(a.postedAt || '').localeCompare(String(b.postedAt || ''))
  );

  sorted.forEach(p => {
    if (!p || (p.journalId && reversedJournalIds.has(p.journalId))) return;
    if (p.sourceType === 'PAYROLL_MONTH') {
      const mk = p.monthKey || String(p.sourceId || '').replace(/_r\d+$/, '');
      if (mk) prByMonth.set(mk, p);
    } else if (p.sourceType === 'PAYROLL_PAYMENT') {
      const mk = p.monthKey || String(p.sourceId || '').replace(/_pay(_r\d+)?$/, '');
      if (mk) payByMonth.set(mk, p);
    } else if (p.sourceType === 'EOSB_MOVEMENT') {
      const mk = p.monthKey || String(p.sourceId || '').replace(/^eosb_/, '').replace(/_r\d+$/, '');
      if (mk) eosbByMonth.set(mk, p);
    } else if (p.sourceType === 'LEAVE_TICKET_ACCRUAL') {
      const mk = p.monthKey || String(p.sourceId || '').replace(/^leave_/, '').replace(/_r\d+$/, '');
      if (mk) leaveByMonth.set(mk, p);
    } else if (p.sourceType === 'FINAL_SETTLEMENT') {
      const baseId = String(p.sourceId || '').replace(/_r\d+$/, '');
      if (baseId) finalSettlementById.set(baseId, p);
    } else if (p.sourceType === 'LEAVE_SETTLEMENT') {
      const baseId = String(p.sourceId || '').replace(/^leave_settlement_/, '').replace(/_r\d+$/, '');
      if (baseId) leaveSettlementById.set(baseId, p);
    } else if (p.sourceType === 'STAFF_LOAN_DISBURSE') {
      const baseId = String(p.sourceId || '').replace(/_r\d+$/, '');
      if (baseId) loanById.set(baseId, p);
    }
  });

  return {
    prByMonth,
    payByMonth,
    eosbByMonth,
    leaveByMonth,
    finalSettlementById,
    leaveSettlementById,
    loanById,
    reversedJournalIds,
  };
}

function buildSettledEmployeeIds(
  finalSettlements: FinalSettlementRecord[],
  separationRequests?: SeparationRequest[]
): Set<string> {
  const ids = new Set<string>();
  (finalSettlements || []).forEach(s => {
    if (s && s.employeeId && s.status === 'Paid') {
      ids.add(s.employeeId);
    }
  });
  (separationRequests || []).forEach(r => {
    if (!r || !r.employeeId) return;
    if (
      r.status === 'Completed/Closed' ||
      r.status === 'Completed' ||
      Boolean(r.settlement?.isPaid) ||
      r.settlement?.settlementStatus === 'Disbursed'
    ) {
      ids.add(r.employeeId);
    }
  });
  return ids;
}

function resolveEmployeeWithExitFreeze(
  emp: Employee,
  finalSettlements: FinalSettlementRecord[],
  separationRequests?: SeparationRequest[]
): Employee {
  if (emp.lastWorkingDay === '' && emp.eosbSettled === false) {
    return emp;
  }
  const matchingSettlement = (finalSettlements || []).find(
    f => (emp.finalSettlementId && f.id === emp.finalSettlementId) || f.employeeId === emp.id
  );
  if (matchingSettlement) {
    const empLwd =
      emp.lastWorkingDay && /^\d{4}-\d{2}-\d{2}$/.test(String(emp.lastWorkingDay).trim().slice(0, 10))
        ? String(emp.lastWorkingDay).trim().slice(0, 10)
        : undefined;
    return {
      ...emp,
      eosbSettled: matchingSettlement.status === 'Paid' ? true : emp.eosbSettled,
      lastWorkingDay: empLwd || matchingSettlement.lastWorkingDay || matchingSettlement.settlementDate,
    };
  }
  if (!hasMarkedLastWorkingDay(emp) && separationRequests && separationRequests.length > 0) {
    const matchingSep = separationRequests.find(
      r =>
        (r.employeeId === emp.id || (emp.empNo && r.empNo === emp.empNo)) &&
        r.status !== 'Rejected' &&
        (r.status === 'Completed/Closed' ||
          r.status === 'Completed' ||
          Boolean(r.settlement?.isPaid) ||
          Boolean(r.actualLastWorkingDay || r.proposedLastWorkingDay))
    );
    if (matchingSep) {
      const sepLwd = matchingSep.actualLastWorkingDay || matchingSep.proposedLastWorkingDay;
      if (sepLwd && /^\d{4}-\d{2}-\d{2}$/.test(String(sepLwd).trim().slice(0, 10))) {
        return {
          ...emp,
          lastWorkingDay: String(sepLwd).trim().slice(0, 10),
          eosbSettled:
            emp.eosbSettled ||
            matchingSep.status === 'Completed/Closed' ||
            matchingSep.status === 'Completed' ||
            Boolean(matchingSep.settlement?.isPaid),
        };
      }
    }
  }
  return emp;
}

function isEmployeeSettledOrCancelled(emp: Employee, settledIds: Set<string>): boolean {
  if (!emp || !emp.id) return true;
  if (settledIds.has(emp.id) || emp.eosbSettled === true) return true;
  if (emp.is_active === false) return true;
  const status = String(emp.status || '').trim().toLowerCase();
  return (
    status === 'cancelled' ||
    status === 'canceled' ||
    status === 'separated' ||
    status === 'terminated' ||
    status === 'resigned' ||
    status === 'exited' ||
    status === 'inactive' ||
    status === 'left'
  );
}

function isDirectLabourHead(payrollHead?: string): boolean {
  const h = String(payrollHead || '').trim().toLowerCase();
  return h === 'site staff' || h === 'site workers' || h === 'direct' || h === 'direct labour';
}

// ============================================================================
// 2. MONTHLY PAYROLL JOURNAL PREVIEW & IDEMPOTENT POSTING + SIF PAYMENT
// ============================================================================

export function buildPayrollJournalPreview(params: {
  periodKey: string;
  approval: MonthlyPayrollApproval;
  employees: Employee[];
  mappings: AccPayrollComponentMappings;
  accounts: AccAccount[];
}): AccPayrollPreview {
  const { periodKey, approval, employees, mappings, accounts } = params;
  const monthKey = monthYearToKey(approval.month, approval.year);
  const monthLabel = formatMonthKeyLabel(monthKey);
  const accById = new Map(accounts.map(a => [a.id, a]));
  const empById = new Map(employees.map(e => [e.id, e]));
  const warnings: string[] = [];

  const snap = approval.lockedSnapshot;
  const liabilityAccountId = mappings.useWpsPayableOnAccrual
    ? mappings.wpsPayableAccountId
    : mappings.salariesPayableAccountId;

  const bucketLines = new Map<
    string,
    { accountId: string; costCentre?: string; label: string; debit: number; credit: number }
  >();
  const addBucket = (accountId: string, costCentre: string | undefined, label: string, debit: number, credit: number) => {
    const d = roundQAR(debit);
    const c = roundQAR(credit);
    if (d <= 0 && c <= 0) return;
    const acc = accById.get(accountId);
    const cc = (costCentre || '').trim() || undefined;
    const effectiveCc = acc?.costCentreRequired ? cc || 'General Site' : cc;
    const key = `${accountId}||${effectiveCc || ''}||${label}`;
    const existing = bucketLines.get(key);
    if (existing) {
      existing.debit = roundQAR(existing.debit + d);
      existing.credit = roundQAR(existing.credit + c);
    } else {
      bucketLines.set(key, { accountId, costCentre: effectiveCc, label, debit: d, credit: c });
    }
  };

  const deptMap = new Map<string, AccPayrollDeptSummary>();
  const ensureDept = (dept: string): AccPayrollDeptSummary => {
    const clean = dept.trim() || 'Unassigned';
    const found = deptMap.get(clean);
    if (found) return found;
    const fresh: AccPayrollDeptSummary = {
      department: clean,
      staffCount: 0,
      basicQAR: 0,
      allowancesQAR: 0,
      overtimeQAR: 0,
      arrearsLeaveQAR: 0,
      grossQAR: 0,
      loanRecoveryQAR: 0,
      otherDeductionsQAR: 0,
      netPayableQAR: 0,
    };
    deptMap.set(clean, fresh);
    return fresh;
  };

  let totalBasicQAR = 0;
  let totalHousingQAR = 0;
  let totalTransportQAR = 0;
  let totalFoodQAR = 0;
  let totalOtherAllowancesQAR = 0;
  let totalOvertimeQAR = 0;
  let totalArrearsLeaveQAR = 0;
  let totalLoanRecoveriesQAR = 0;
  let totalOtherDeductionsQAR = 0;
  let totalNetPayableQAR = 0;
  let staffCount = 0;
  let usedTotalsFallback = false;

  const rowEntries: Array<[string, PayrollAdjustmentRecord]> = snap?.rows
    ? Object.entries(snap.rows)
    : [];

  if (rowEntries.length > 0) {
    const metaMap: Record<string, PayrollLockedEmployeeMeta> = snap?.employeeMeta || {};
    rowEntries.forEach(([empId, row]) => {
      if (!row || row.hourlyExcluded) return;
      staffCount += 1;
      const meta = metaMap[empId];
      const emp = empById.get(empId);
      const isHourlyRow = row.payType === 'Hourly';
      const dept = meta?.department || emp?.department || 'Unassigned';
      const project = meta?.project || emp?.project || '';
      const costCentre = project ? `${dept} / ${project}` : dept;
      const directLabour = mappings.splitDirectLabourByHead && isDirectLabourHead(meta?.payrollHead || meta?.category || emp?.category);

      const hasEarnedBasic = typeof row.earnedBasicSalary === 'number' && Number.isFinite(row.earnedBasicSalary);
      const basic = roundQAR(Math.max(0, hasEarnedBasic ? Number(row.earnedBasicSalary) : Number(row.basicSalary || 0)));
      const housing = roundQAR(Math.max(0, Number(row.housingAllowance || 0)));
      const transport = roundQAR(Math.max(0, Number(row.transportAllowance || 0)));
      const food = roundQAR(Math.max(0, Number(row.foodAllowance || 0)));
      const hasEarnedOther = typeof row.otherAllowanceEarned === 'number' && Number.isFinite(row.otherAllowanceEarned);
      const otherAll = roundQAR(Math.max(0, hasEarnedOther ? Number(row.otherAllowanceEarned) : Number(row.otherAllowance || 0)));
      const ot = roundQAR(Math.max(0, Number(row.otAmount || 0)));
      const arrearsLeave = roundQAR(Math.max(0, Number(row.arrearsAmount || 0) + Number(row.leaveSalaryAmount || 0)));

      const rowGrossComponents = roundQAR(basic + housing + transport + food + otherAll + ot + arrearsLeave);
      const loanRec = roundQAR(Math.max(0, Number(row.loanRecovery || 0) + Number(row.salaryAdvanceRecovery || 0)));

      const rowNet = roundQAR(
        typeof row.netPayable === 'number' && Number.isFinite(row.netPayable)
          ? row.netPayable
          : typeof row.netSalary === 'number' && Number.isFinite(row.netSalary)
          ? row.netSalary
          : Math.max(0, Number(row.grossEarnings || rowGrossComponents) - Number(row.totalDeductions || 0))
      );

      // Compute exact other deductions offset against locked net + loan recoveries
      const residualDed = roundQAR(rowGrossComponents - loanRec - rowNet);
      let otherDed = 0;
      let extraArrearsAdj = 0;
      if (residualDed > 0) {
        otherDed = residualDed;
      } else if (residualDed < 0) {
        extraArrearsAdj = roundQAR(-residualDed);
      }

      const effArrearsLeave = roundQAR(arrearsLeave + extraArrearsAdj);
      const basicAccId = directLabour ? mappings.directLabourAccountId : mappings.basicSalaryAccountId;
      const otAccId = directLabour ? mappings.directLabourAccountId : mappings.overtimeAccountId;
      const ccLabel = costCentre;

      const basicLabel = isHourlyRow
        ? (directLabour ? `Direct Labour Hourly Normal Pay — ${dept}` : `Hourly Normal Pay — ${dept}`)
        : (directLabour ? `Direct Labour Basic Salary — ${dept}` : `Basic Salary — ${dept}`);
      const otLabel = isHourlyRow ? `Hourly Overtime Pay — ${dept}` : `Overtime Pay — ${dept}`;

      addBucket(basicAccId, ccLabel, basicLabel, basic, 0);
      addBucket(mappings.housingAllowanceAccountId, ccLabel, `Housing Allowance — ${dept}`, housing, 0);
      addBucket(mappings.transportAllowanceAccountId, ccLabel, `Transport Allowance — ${dept}`, transport, 0);
      addBucket(mappings.foodAllowanceAccountId, ccLabel, `Food Allowance — ${dept}`, food, 0);
      addBucket(mappings.otherAllowancesAccountId, ccLabel, isHourlyRow ? `Hourly Manual Allowances — ${dept}` : `Other Allowances — ${dept}`, otherAll, 0);
      addBucket(otAccId, ccLabel, otLabel, ot, 0);
      addBucket(mappings.arrearsLeavePayAccountId, ccLabel, isHourlyRow ? `Paid Leave & Min Wage Adj — ${dept}` : `Arrears & Leave Pay — ${dept}`, effArrearsLeave, 0);
      addBucket(mappings.deductionsOffsetAccountId, ccLabel, `Payroll Deductions & Penalties — ${dept}`, 0, otherDed);

      totalBasicQAR = roundQAR(totalBasicQAR + basic);
      totalHousingQAR = roundQAR(totalHousingQAR + housing);
      totalTransportQAR = roundQAR(totalTransportQAR + transport);
      totalFoodQAR = roundQAR(totalFoodQAR + food);
      totalOtherAllowancesQAR = roundQAR(totalOtherAllowancesQAR + otherAll);
      totalOvertimeQAR = roundQAR(totalOvertimeQAR + ot);
      totalArrearsLeaveQAR = roundQAR(totalArrearsLeaveQAR + effArrearsLeave);
      totalLoanRecoveriesQAR = roundQAR(totalLoanRecoveriesQAR + loanRec);
      totalOtherDeductionsQAR = roundQAR(totalOtherDeductionsQAR + otherDed);
      totalNetPayableQAR = roundQAR(totalNetPayableQAR + rowNet);

      const dSummary = ensureDept(dept);
      dSummary.staffCount += 1;
      dSummary.basicQAR = roundQAR(dSummary.basicQAR + basic);
      dSummary.allowancesQAR = roundQAR(dSummary.allowancesQAR + housing + transport + food + otherAll);
      dSummary.overtimeQAR = roundQAR(dSummary.overtimeQAR + ot);
      dSummary.arrearsLeaveQAR = roundQAR(dSummary.arrearsLeaveQAR + effArrearsLeave);
      dSummary.grossQAR = roundQAR(dSummary.grossQAR + basic + housing + transport + food + otherAll + ot + effArrearsLeave);
      dSummary.loanRecoveryQAR = roundQAR(dSummary.loanRecoveryQAR + loanRec);
      dSummary.otherDeductionsQAR = roundQAR(dSummary.otherDeductionsQAR + otherDed);
      dSummary.netPayableQAR = roundQAR(dSummary.netPayableQAR + rowNet);
    });
  } else if (snap?.totals) {
    usedTotalsFallback = true;
    warnings.push('Per-employee snapshot rows were not present; aggregated locked payroll totals were used.');
    staffCount = snap.totals.staffCount || 0;
    totalBasicQAR = roundQAR(Math.max(0, Number(snap.totals.basicPool || 0)));
    totalOtherAllowancesQAR = roundQAR(Math.max(0, Number(snap.totals.allowancesPool || 0)));
    const lockedGross = roundQAR(Math.max(0, Number(snap.totals.grossPool || totalBasicQAR + totalOtherAllowancesQAR)));
    const extra = roundQAR(lockedGross - totalBasicQAR - totalOtherAllowancesQAR);
    if (extra > 0) totalOvertimeQAR = extra;
    totalNetPayableQAR = roundQAR(Math.max(0, Number(snap.totals.netPool || 0)));
    totalOtherDeductionsQAR = roundQAR(Math.max(0, roundQAR(totalBasicQAR + totalOtherAllowancesQAR + totalOvertimeQAR) - totalNetPayableQAR));

    addBucket(mappings.basicSalaryAccountId, 'General', `Basic Salary Pool (${monthLabel})`, totalBasicQAR, 0);
    addBucket(mappings.otherAllowancesAccountId, 'General', `Allowances Pool (${monthLabel})`, totalOtherAllowancesQAR, 0);
    addBucket(mappings.overtimeAccountId, 'General', `Overtime & Additions Pool (${monthLabel})`, totalOvertimeQAR, 0);
    addBucket(mappings.deductionsOffsetAccountId, 'General', `Payroll Deductions Pool (${monthLabel})`, 0, totalOtherDeductionsQAR);

    const dSummary = ensureDept('Company Total');
    dSummary.staffCount = staffCount;
    dSummary.basicQAR = totalBasicQAR;
    dSummary.allowancesQAR = totalOtherAllowancesQAR;
    dSummary.overtimeQAR = totalOvertimeQAR;
    dSummary.grossQAR = roundQAR(totalBasicQAR + totalOtherAllowancesQAR + totalOvertimeQAR);
    dSummary.otherDeductionsQAR = totalOtherDeductionsQAR;
    dSummary.netPayableQAR = totalNetPayableQAR;
  } else {
    warnings.push('No locked snapshot totals found on this approval record.');
  }

  if (totalLoanRecoveriesQAR > 0) {
    addBucket(mappings.staffLoansAccountId, undefined, `Staff Loan & Salary Advance Recoveries — ${monthLabel}`, 0, totalLoanRecoveriesQAR);
  }
  if (totalNetPayableQAR > 0) {
    addBucket(liabilityAccountId, undefined, `Net Salaries Payable — ${monthLabel} (${staffCount} staff)`, 0, totalNetPayableQAR);
  }

  const lines: AccPayrollPreviewLine[] = Array.from(bucketLines.values())
    .sort((a, b) => (b.debit > 0 ? 1 : 0) - (a.debit > 0 ? 1 : 0) || a.accountId.localeCompare(b.accountId))
    .map(b => {
      const acc = accById.get(b.accountId);
      return {
        accountId: b.accountId,
        accountCode: acc?.code || b.accountId,
        accountName: acc?.nameEn || 'Unmapped Account',
        costCentre: b.costCentre,
        description: b.label,
        debitQAR: b.debit,
        creditQAR: b.credit,
      };
    });

  // Verify every referenced account exists and is an active Posting account
  const checkedAccIds = new Set<string>();
  lines.forEach(line => {
    if (checkedAccIds.has(line.accountId)) return;
    checkedAccIds.add(line.accountId);
    const acc = accById.get(line.accountId);
    if (!acc) {
      warnings.push(`Mapped GL account "${line.accountId}" does not exist in Chart of Accounts.`);
    } else if (acc.level !== 'Posting' || !acc.active) {
      warnings.push(`Mapped GL account ${acc.code} ${acc.nameEn} must be an active Posting account.`);
    }
  });

  const totalDebitQAR = roundQAR(lines.reduce((s, l) => s + l.debitQAR, 0));
  const totalCreditQAR = roundQAR(lines.reduce((s, l) => s + l.creditQAR, 0));
  const diff = roundQAR(totalDebitQAR - totalCreditQAR);
  if (Math.abs(diff) > 0 && Math.abs(diff) <= 0.1) {
    const adjAcc = accById.get(mappings.deductionsOffsetAccountId);
    lines.push({
      accountId: mappings.deductionsOffsetAccountId,
      accountCode: adjAcc?.code || mappings.deductionsOffsetAccountId,
      accountName: adjAcc?.nameEn || 'Deductions Offset',
      description: `Sub-fils rounding adjustment — ${monthLabel}`,
      debitQAR: diff < 0 ? roundQAR(-diff) : 0,
      creditQAR: diff > 0 ? diff : 0,
    });
  }

  const finalDebit = roundQAR(lines.reduce((s, l) => s + l.debitQAR, 0));
  const finalCredit = roundQAR(lines.reduce((s, l) => s + l.creditQAR, 0));
  const lockedNetPoolQAR = roundQAR(Number(snap?.totals?.netPool ?? totalNetPayableQAR));
  const roundingVarianceQAR = roundQAR(totalNetPayableQAR - lockedNetPoolQAR);
  if (Math.abs(roundingVarianceQAR) > 0.05) {
    warnings.push(
      `Sum of snapshot rows net (${totalNetPayableQAR.toFixed(2)} QAR) differs from header netPool (${lockedNetPoolQAR.toFixed(2)} QAR) by ${roundingVarianceQAR.toFixed(2)} QAR.`
    );
  }

  const totalGrossQAR = roundQAR(
    totalBasicQAR + totalHousingQAR + totalTransportQAR + totalFoodQAR + totalOtherAllowancesQAR + totalOvertimeQAR + totalArrearsLeaveQAR
  );

  return {
    periodKey,
    monthKey,
    monthLabel,
    staffCount,
    liabilityAccountId,
    totalBasicQAR,
    totalHousingQAR,
    totalTransportQAR,
    totalFoodQAR,
    totalOtherAllowancesQAR,
    totalOvertimeQAR,
    totalArrearsLeaveQAR,
    totalGrossQAR,
    totalLoanRecoveriesQAR,
    totalOtherDeductionsQAR,
    totalNetPayableQAR,
    lockedNetPoolQAR,
    roundingVarianceQAR,
    totalDebitQAR: finalDebit,
    totalCreditQAR: finalCredit,
    isBalanced: Math.abs(finalDebit - finalCredit) < 0.005 && finalDebit > 0,
    usedTotalsFallback,
    warnings,
    deptBreakdown: Array.from(deptMap.values()).sort((a, b) => b.grossQAR - a.grossQAR),
    lines,
  };
}

export async function postPayrollMonthToGl(params: {
  periodKey: string;
  approval: MonthlyPayrollApproval;
  employees: Employee[];
  accounts: AccAccount[];
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  settings: AccSettings;
  existingPostings: AccPayrollPosting[];
  journals?: AccJournalVoucher[];
  postingDate?: string;
  actor: AccActor;
}): Promise<AccPayrollPosting> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { periodKey, approval, employees, accounts, fiscalYear, period, settings, existingPostings, actor } = params;
  if (approval.status !== 'Approved by GM' || (!approval.locked && !approval.lockedSnapshot)) {
    throw new Error('Only locked monthly payrolls with status "Approved by GM" can be posted to the General Ledger.');
  }
  if (period.status === 'Hard-close' || fiscalYear.status !== 'Open') {
    throw new Error(`Period ${period.label} is closed and cannot accept payroll postings.`);
  }

  const mappings = resolveEffectivePayrollMappings(settings);
  const preview = buildPayrollJournalPreview({ periodKey, approval, employees, mappings, accounts });

  const { prByMonth } = getActivePayrollPostingsByMonth(existingPostings, params.journals || []);
  if (prByMonth.has(preview.monthKey)) {
    throw new Error(`Payroll for ${preview.monthLabel} has already been posted to the GL.`);
  }
  if (!preview.isBalanced || preview.lines.length < 2) {
    throw new Error('Payroll preview is empty or out of balance. Review GL component mappings and locked snapshot data.');
  }

  await assertModuleMappingsValid({
    modules: ['payroll'],
    accounts,
    settings,
    extraChecks: preview.lines.map(l => ({
      label: `Payroll Line (${l.accountCode})`,
      module: 'payroll' as const,
      accountId: l.accountId,
    })),
  });

  // Allocate revision suffix if prior postings for this month were reversed after a payroll reopen
  const priorForMonth = (existingPostings || []).filter(
    p =>
      p.sourceType === 'PAYROLL_MONTH' &&
      (p.monthKey === preview.monthKey || String(p.sourceId || '').replace(/_r\d+$/, '') === preview.monthKey)
  );
  const sourceId =
    priorForMonth.length === 0 ? preview.monthKey : `${preview.monthKey}_r${priorForMonth.length + 1}`;

  const rawDate = params.postingDate || period.endDate;
  const journalDate =
    rawDate >= period.startDate && rawDate <= period.endDate ? rawDate : period.endDate;
  const journalLines: JournalLineInput[] = preview.lines.map(l => ({
    accountId: l.accountId,
    costCentre: l.costCentre,
    description: l.description,
    debitForeign: l.debitQAR,
    creditForeign: l.creditQAR,
  }));

  const postRes = await postToLedger({
    docType: 'PR',
    journalType: 'Adjusting',
    sourceType: 'PAYROLL_MONTH',
    sourceId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Monthly Payroll Accrual — ${preview.monthLabel} (${preview.staffCount} staff, GM-approved${priorForMonth.length > 0 ? `, rev ${priorForMonth.length + 1}` : ''})`,
    referenceNo: `PR-${preview.monthKey}`,
    lines: journalLines,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const docId = sanitizePostingDocId('pp_mon', sourceId);
  const record: AccPayrollPosting = cleanForFirestore({
    id: docId,
    sourceType: 'PAYROLL_MONTH',
    sourceId,
    monthKey: preview.monthKey,
    periodKey,
    sourceLabel: `Payroll ${preview.monthLabel}`,
    staffCount: preview.staffCount,
    postingDate: journalDate,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    periodLabel: period.label,
    grossQAR: preview.totalGrossQAR,
    deductionsQAR: preview.totalOtherDeductionsQAR,
    loanRecoveryQAR: preview.totalLoanRecoveriesQAR,
    amountQAR: preview.totalNetPayableQAR,
    liabilityAccountId: preview.liabilityAccountId,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: approval.gmApproval?.approvedBy ? `GM approved by ${approval.gmApproval.approvedBy}` : undefined,
    postedBy: actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, PAYROLL_POSTINGS_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_PAYROLL_MONTH',
    entityType: 'AccPayrollPosting',
    entityId: docId,
    summary: `Posted locked payroll ${preview.monthLabel} (${preview.staffCount} staff, Gross ${preview.totalGrossQAR.toFixed(2)} QAR, Net ${preview.totalNetPayableQAR.toFixed(2)} QAR) as ${postRes.journal.docNo}`,
    before: null,
    after: {
      monthKey: preview.monthKey,
      sourceId,
      journalDocNo: postRes.journal.docNo,
      grossQAR: preview.totalGrossQAR,
      netQAR: preview.totalNetPayableQAR,
      loanRecoveryQAR: preview.totalLoanRecoveriesQAR,
    },
  });
  await batch.commit();
  emitAccountingPayrollSyncedEvent({ action: 'POST_PAYROLL_MONTH', monthKey: preview.monthKey, journalDocNo: postRes.journal.docNo });
  return record;
}

export interface AutoSyncPayrollResult {
  status: 'posted' | 'already_posted' | 'blocked' | 'skipped' | 'error';
  monthKey: string;
  posting?: AccPayrollPosting;
  eosbStatus?: 'posted' | 'already_posted' | 'skipped' | 'error';
  eosbPosting?: AccPayrollPosting;
  leaveStatus?: 'posted' | 'already_posted' | 'skipped' | 'error';
  leavePosting?: AccPayrollPosting;
  reason?: string;
}

/**
 * Automatically and idempotently posts a GM-approved & locked monthly payroll to the Accounting General Ledger,
 * and follows up with Article 54 EOSB monthly movement and Leave & Air-Ticket provision accruals.
 * Auto-initializes default IFRS COA or Fiscal Year/Periods if Accounting has not been opened yet.
 */
export async function syncLockedPayrollToAccounting(params: {
  periodKey: string;
  approval: MonthlyPayrollApproval;
  employees: Employee[];
  company?: CompanyProfile | null;
  actor: AccActor;
  accounts?: AccAccount[];
  fiscalYears?: AccFiscalYear[];
  periods?: AccPeriod[];
  settings?: AccSettings;
  rateSettings?: AccRateSettings | null;
  finalSettlements?: FinalSettlementRecord[];
  separationRequests?: SeparationRequest[];
  balances?: AccBalance[];
  existingPostings?: AccPayrollPosting[];
  journals?: AccJournalVoucher[];
  syncProvisions?: boolean;
}): Promise<AutoSyncPayrollResult> {
  const { periodKey, approval, employees, company, actor, syncProvisions = true } = params;
  const monthKey = monthYearToKey(approval.month, approval.year);

  if (isFirestoreQuotaExhausted() || !auth.currentUser?.uid) {
    return { status: 'skipped', monthKey, reason: 'Offline or Firestore quota paused.' };
  }
  if (approval.status !== 'Approved by GM' || (!approval.locked && !approval.lockedSnapshot)) {
    return { status: 'skipped', monthKey, reason: 'Payroll period is not GM-approved and locked.' };
  }

  try {
    let accounts = params.accounts && params.accounts.length > 0 ? params.accounts : await fetchChartOfAccounts();
    if (accounts.length === 0) {
      await seedDefaultIfrsCoa(actor);
      accounts = await fetchChartOfAccounts();
    }

    const settings =
      params.settings ||
      (await fetchAccountingSettings(company?.tenantId || 'anupom_trading', company?.fiscalYearStartMonth || 1));

    let fiscalYears = params.fiscalYears && params.fiscalYears.length > 0 ? params.fiscalYears : await fetchFiscalYears();
    let periods = params.periods && params.periods.length > 0 ? params.periods : await fetchPeriods();

    let fp = findPeriodForMonthKey(monthKey, fiscalYears, periods);
    if (!fp) {
      const [yrStr, moStr] = monthKey.split('-');
      const yr = Number(yrStr);
      const mo = Number(moStr);
      const startMonth = Math.min(12, Math.max(1, Math.trunc(settings.fiscalYearStartMonth || company?.fiscalYearStartMonth || 1)));
      const startYear = mo >= startMonth ? yr : yr - 1;
      const alreadyHasYear = fiscalYears.some(y => y.startDate <= `${monthKey}-01` && y.endDate >= `${monthKey}-01`);
      if (!alreadyHasYear) {
        const created = await createFiscalYearWithPeriods({
          startYear,
          startMonth,
          existingYears: fiscalYears,
          actor,
        });
        fiscalYears = [...fiscalYears, created.fiscalYear];
        periods = [...periods, ...created.periods];
        fp = findPeriodForMonthKey(monthKey, fiscalYears, periods);
      }
    }

    if (!fp) {
      return {
        status: 'blocked',
        monthKey,
        reason: `No Accounting Fiscal Period found for ${formatMonthKeyLabel(monthKey)}.`,
      };
    }

    if (fp.fiscalYear.status !== 'Open' || fp.period.status === 'Hard-close') {
      return {
        status: 'blocked',
        monthKey,
        reason: `Accounting period ${fp.period.label} (${fp.fiscalYear.code}) is closed.`,
      };
    }

    let existingPostings = params.existingPostings || (await fetchPayrollPostings());
    let journals = params.journals || (await fetchJournals(400));

    const activeMaps = getActivePayrollPostingsByMonth(existingPostings, journals);
    const { prByMonth, payByMonth } = activeMaps;
    const activePr = prByMonth.get(monthKey);
    const mappings = resolveEffectivePayrollMappings(settings);
    const preview = buildPayrollJournalPreview({ periodKey, approval, employees, mappings, accounts });

    let prStatus: 'posted' | 'already_posted' = 'posted';
    let prPosting: AccPayrollPosting;

    if (activePr) {
      const netMatches = Math.abs(roundQAR(activePr.amountQAR - preview.totalNetPayableQAR)) <= 0.05;
      const grossMatches = Math.abs(roundQAR((activePr.grossQAR || 0) - preview.totalGrossQAR)) <= 0.05;
      if (netMatches && grossMatches) {
        prStatus = 'already_posted';
        prPosting = activePr;
      } else if (payByMonth.has(monthKey)) {
        return {
          status: 'blocked',
          monthKey,
          posting: activePr,
          reason: `Payroll accrual ${activePr.journalDocNo} already has a posted WPS/SIF salary payment. Reverse the payment in Accounts before reposting.`,
        };
      } else if (fp.period.status !== 'Open') {
        return {
          status: 'blocked',
          monthKey,
          posting: activePr,
          reason: `Period ${fp.period.label} is ${fp.period.status}; open the period in Accounts Settings to supersede ${activePr.journalDocNo}.`,
        };
      } else {
        const todayISO = getQatarTodayISO();
        const revDate =
          todayISO >= fp.period.startDate && todayISO <= fp.period.endDate ? todayISO : fp.period.endDate;
        const revRes = await reversePostedJournal({
          journalId: activePr.journalId,
          reversalDate: revDate,
          reversalPeriodId: fp.period.id,
          reason: `Superseded by updated GM-approved payroll snapshot (${periodKey})`,
          actor,
        });

        journals = journals.map(j => (j.id === revRes.originalJournal.id ? revRes.originalJournal : j));
        journals.unshift(revRes.reversalJournal);

        prPosting = await postPayrollMonthToGl({
          periodKey,
          approval,
          employees,
          accounts,
          fiscalYear: fp.fiscalYear,
          period: fp.period,
          settings,
          existingPostings,
          journals,
          postingDate: getMonthEndISO(monthKey),
          actor,
        });
        existingPostings = [prPosting, ...existingPostings];
      }
    } else {
      prPosting = await postPayrollMonthToGl({
        periodKey,
        approval,
        employees,
        accounts,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        existingPostings,
        journals,
        postingDate: getMonthEndISO(monthKey),
        actor,
      });
      existingPostings = [prPosting, ...existingPostings];
    }

    // Follow up automatically with Article 54 EOSB Movement & Leave/Air-Ticket Accrual
    let eosbStatus: AutoSyncPayrollResult['eosbStatus'] = 'skipped';
    let eosbPosting: AccPayrollPosting | undefined;
    let leaveStatus: AutoSyncPayrollResult['leaveStatus'] = 'skipped';
    let leavePosting: AccPayrollPosting | undefined;

    if (syncProvisions && employees.length > 0) {
      const updatedMaps = getActivePayrollPostingsByMonth(existingPostings, journals);
      const existingEosb = updatedMaps.eosbByMonth.get(monthKey);
      const existingLeave = updatedMaps.leaveByMonth.get(monthKey);

      if (existingEosb) {
        eosbStatus = 'already_posted';
        eosbPosting = existingEosb;
      }
      if (existingLeave) {
        leaveStatus = 'already_posted';
        leavePosting = existingLeave;
      }

      if (!existingEosb || !existingLeave) {
        const [finalStmts, sepReqs, rateSettings] = await Promise.all([
          params.finalSettlements ? Promise.resolve(params.finalSettlements) : fetchReadOnlyFinalSettlements([]),
          params.separationRequests ? Promise.resolve(params.separationRequests) : fetchReadOnlySeparationRequests([]),
          params.rateSettings !== undefined
            ? Promise.resolve(params.rateSettings)
            : fetchRateSettings({ settings }).catch(() => null),
        ]);

        if (!existingEosb) {
          try {
            // Re-read journals/balances when PR or prior entries exist so GL EOSB provision reflects posted journals
            const [latestBalances, latestJournals] = await Promise.all([
              fetchBalances().catch(() => params.balances || []),
              prStatus === 'posted' ? fetchJournals(400).catch(() => journals) : Promise.resolve(journals),
            ]);
            const todayISO = getQatarTodayISO();
            const eosbAsOfDate = monthKey === todayISO.slice(0, 7) ? todayISO : getMonthEndISO(monthKey);
            const eosbReport = computeEosbLiabilityReport({
              employees,
              finalSettlements: finalStmts,
              separationRequests: sepReqs,
              asOfDateISO: eosbAsOfDate,
              companyProfile: company,
              accounts,
              balances: latestBalances,
              journals: latestJournals,
              settings,
            });
            if (Math.abs(roundQAR(eosbReport.movementDeltaQAR)) >= 0.01) {
              eosbPosting = await postEosbMonthlyMovementToGl({
                report: eosbReport,
                monthKey,
                existingPostings,
                journals: latestJournals,
                fiscalYear: fp.fiscalYear,
                period: fp.period,
                settings,
                notes: `Auto-posted upon GM payroll lock (${periodKey})`,
                actor,
              });
              existingPostings = [eosbPosting, ...existingPostings];
              eosbStatus = 'posted';
              emitAccountingPayrollSyncedEvent({
                action: 'POST_EOSB_MOVEMENT',
                monthKey,
                journalDocNo: eosbPosting.journalDocNo,
              });
            }
          } catch {
            eosbStatus = 'error';
          }
        }

        if (!existingLeave) {
          try {
            const leaveReport = computeLeaveTicketAccrualReport({
              employees,
              finalSettlements: finalStmts,
              separationRequests: sepReqs,
              asOfDateISO: getMonthEndISO(monthKey),
              companyProfile: company,
              rateSettings,
            });
            if (roundQAR(leaveReport.totalMonthlyAccrualQAR) > 0) {
              leavePosting = await postLeaveTicketAccrualToGl({
                report: leaveReport,
                monthKey,
                existingPostings,
                journals,
                fiscalYear: fp.fiscalYear,
                period: fp.period,
                settings,
                rateSettings,
                notes: `Auto-posted upon GM payroll lock (${periodKey})`,
                actor,
              });
              existingPostings = [leavePosting, ...existingPostings];
              leaveStatus = 'posted';
              emitAccountingPayrollSyncedEvent({
                action: 'POST_LEAVE_TICKET_ACCRUAL',
                monthKey,
                journalDocNo: leavePosting.journalDocNo,
              });
            }
          } catch {
            leaveStatus = 'error';
          }
        }
      }
    }

    return {
      status: prStatus,
      monthKey,
      posting: prPosting,
      eosbStatus,
      eosbPosting,
      leaveStatus,
      leavePosting,
    };
  } catch (err: unknown) {
    return {
      status: 'error',
      monthKey,
      reason: err instanceof Error ? err.message : 'Unable to sync locked payroll to Accounts GL.',
    };
  }
}

export interface ReversePayrollOnReopenResult {
  status: 'reversed' | 'no_posting' | 'blocked' | 'skipped' | 'error';
  monthKey: string;
  originalDocNo?: string;
  reversalDocNo?: string;
  reversalJournalId?: string;
  eosbReversalDocNo?: string;
  leaveReversalDocNo?: string;
  reason?: string;
}

/**
 * Reverses un-paid monthly Payroll, EOSB Movement, and Leave/Air-Ticket GL accrual vouchers
 * when a locked payroll period is reopened for edits.
 */
export async function reversePayrollMonthOnReopen(params: {
  month: string;
  year: number;
  reason: string;
  actor: AccActor;
}): Promise<ReversePayrollOnReopenResult> {
  const monthKey = monthYearToKey(params.month, params.year);
  if (isFirestoreQuotaExhausted() || !auth.currentUser?.uid) {
    return { status: 'skipped', monthKey, reason: 'Offline or Firestore quota paused.' };
  }

  try {
    const [existingPostings, journals, fiscalYears, periods] = await Promise.all([
      fetchPayrollPostings(),
      fetchJournals(400),
      fetchFiscalYears(),
      fetchPeriods(),
    ]);
    const { prByMonth, payByMonth, eosbByMonth, leaveByMonth } = getActivePayrollPostingsByMonth(existingPostings, journals);
    const activePr = prByMonth.get(monthKey);
    const activeEosb = eosbByMonth.get(monthKey);
    const activeLeave = leaveByMonth.get(monthKey);

    if (!activePr && !activeEosb && !activeLeave) {
      return { status: 'no_posting', monthKey };
    }
    if (payByMonth.has(monthKey)) {
      return {
        status: 'blocked',
        monthKey,
        originalDocNo: activePr?.journalDocNo,
        reason: `WPS/SIF salary payment for ${formatMonthKeyLabel(monthKey)} is already posted in Accounts. Review Accounts before altering figures.`,
      };
    }

    const fp = findPeriodForMonthKey(monthKey, fiscalYears, periods);
    if (!fp || fp.fiscalYear.status !== 'Open' || fp.period.status !== 'Open') {
      return {
        status: 'blocked',
        monthKey,
        originalDocNo: activePr?.journalDocNo,
        reason: `Accounting period ${fp?.period.label || monthKey} is ${fp?.period.status || 'closed'}; ${activePr?.journalDocNo || 'payroll vouchers'} remain posted in GL until adjusted in Accounts.`,
      };
    }

    const todayISO = getQatarTodayISO();
    const revDate =
      todayISO >= fp.period.startDate && todayISO <= fp.period.endDate ? todayISO : fp.period.endDate;
    const revReason = `Payroll period reopened in Payroll module: ${params.reason.trim()}`;

    let prRevDocNo: string | undefined;
    let prRevJournalId: string | undefined;
    let eosbRevDocNo: string | undefined;
    let leaveRevDocNo: string | undefined;

    if (activePr) {
      const revRes = await reversePostedJournal({
        journalId: activePr.journalId,
        reversalDate: revDate,
        reversalPeriodId: fp.period.id,
        reason: revReason,
        actor: params.actor,
      });
      prRevDocNo = revRes.reversalJournal.docNo;
      prRevJournalId = revRes.reversalJournal.id;
    }

    if (activeEosb) {
      const revRes = await reversePostedJournal({
        journalId: activeEosb.journalId,
        reversalDate: revDate,
        reversalPeriodId: fp.period.id,
        reason: revReason,
        actor: params.actor,
      });
      eosbRevDocNo = revRes.reversalJournal.docNo;
    }

    if (activeLeave) {
      const revRes = await reversePostedJournal({
        journalId: activeLeave.journalId,
        reversalDate: revDate,
        reversalPeriodId: fp.period.id,
        reason: revReason,
        actor: params.actor,
      });
      leaveRevDocNo = revRes.reversalJournal.docNo;
    }

    emitAccountingPayrollSyncedEvent({
      action: 'REVERSE_PAYROLL_ON_REOPEN',
      monthKey,
      originalDocNo: activePr?.journalDocNo,
      reversalDocNo: prRevDocNo || eosbRevDocNo || leaveRevDocNo,
    });

    return {
      status: 'reversed',
      monthKey,
      originalDocNo: activePr?.journalDocNo,
      reversalDocNo: prRevDocNo,
      reversalJournalId: prRevJournalId,
      eosbReversalDocNo: eosbRevDocNo,
      leaveReversalDocNo: leaveRevDocNo,
    };
  } catch (err: unknown) {
    return {
      status: 'error',
      monthKey,
      reason: err instanceof Error ? err.message : 'Unable to reverse payroll GL voucher on reopen.',
    };
  }
}

/**
 * Reconciles any GM-approved & locked payroll months whose PR accrual, EOSB movement, or Leave/Air-Ticket
 * accrual has not yet been posted to GL. Runs sequentially to avoid counter contention on acc_counters.
 */
export async function syncPendingLockedPayrollsToAccounting(params: {
  approvalsMap: Record<string, MonthlyPayrollApproval>;
  employees: Employee[];
  company?: CompanyProfile | null;
  actor: AccActor;
  accounts?: AccAccount[];
  fiscalYears?: AccFiscalYear[];
  periods?: AccPeriod[];
  settings?: AccSettings;
  rateSettings?: AccRateSettings | null;
  finalSettlements?: FinalSettlementRecord[];
  separationRequests?: SeparationRequest[];
  existingPostings?: AccPayrollPosting[];
  journals?: AccJournalVoucher[];
}): Promise<{
  posted: AccPayrollPosting[];
  skipped: Array<{ monthKey: string; reason: string }>;
}> {
  const posted: AccPayrollPosting[] = [];
  const skipped: Array<{ monthKey: string; reason: string }> = [];

  if (isFirestoreQuotaExhausted() || !auth.currentUser?.uid) {
    return { posted, skipped };
  }

  const lockedList = getLockedApprovedPayrolls(params.approvalsMap);
  if (lockedList.length === 0) return { posted, skipped };

  let existingPostings = params.existingPostings || (await fetchPayrollPostings());
  const journals = params.journals || (await fetchJournals(400));
  const { prByMonth, eosbByMonth, leaveByMonth } = getActivePayrollPostingsByMonth(existingPostings, journals);

  const missing = lockedList.filter(
    item => !prByMonth.has(item.monthKey) || !eosbByMonth.has(item.monthKey) || !leaveByMonth.has(item.monthKey)
  );
  if (missing.length === 0) return { posted, skipped };

  // Process chronologically (oldest first) for clean voucher numbering
  const ordered = [...missing].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  for (const item of ordered) {
    const res = await syncLockedPayrollToAccounting({
      periodKey: item.periodKey,
      approval: item.approval,
      employees: params.employees,
      company: params.company,
      actor: params.actor,
      accounts: params.accounts,
      settings: params.settings,
      rateSettings: params.rateSettings,
      finalSettlements: params.finalSettlements,
      separationRequests: params.separationRequests,
      existingPostings,
      journals,
    });
    if (res.status === 'posted' && res.posting) {
      posted.push(res.posting);
      existingPostings = [res.posting, ...existingPostings];
    } else if (res.status === 'blocked' || res.status === 'error') {
      skipped.push({ monthKey: item.monthKey, reason: res.reason || res.status });
    }
    if (res.eosbStatus === 'posted' && res.eosbPosting) {
      posted.push(res.eosbPosting);
      existingPostings = [res.eosbPosting, ...existingPostings];
    }
    if (res.leaveStatus === 'posted' && res.leavePosting) {
      posted.push(res.leavePosting);
      existingPostings = [res.leavePosting, ...existingPostings];
    }
  }

  return { posted, skipped };
}

export async function postPayrollSifPaymentToGl(params: {
  payrollPosting: AccPayrollPosting;
  existingPostings: AccPayrollPosting[];
  bankAccountId: string;
  liabilityAccountId?: string;
  paymentDate: string;
  amountQAR: number;
  sifReference: string;
  notes?: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  actor: AccActor;
}): Promise<AccPayrollPosting> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { payrollPosting, existingPostings, bankAccountId, paymentDate, sifReference, notes, fiscalYear, period, actor } = params;
  const monthKey = payrollPosting.monthKey || payrollPosting.sourceId;
  const sourceId = `${monthKey}_pay`;

  if (existingPostings.some(p => p.sourceType === 'PAYROLL_PAYMENT' && p.sourceId === sourceId)) {
    throw new Error(`Salary / WPS payment for ${formatMonthKeyLabel(monthKey)} has already been posted.`);
  }
  if (!bankAccountId) {
    throw new Error('Select a Bank / WPS clearing GL account.');
  }
  const amountQAR = roundQAR(Number(params.amountQAR || 0));
  if (amountQAR <= 0) {
    throw new Error('Payment amount must be greater than 0 QAR.');
  }
  if (!sifReference.trim()) {
    throw new Error('Enter the WPS SIF filename or bank transfer reference.');
  }
  if (period.status === 'Hard-close' || fiscalYear.status !== 'Open') {
    throw new Error(`Period ${period.label} is closed.`);
  }

  const liabAccId = params.liabilityAccountId || payrollPosting.liabilityAccountId || 'acc_2122';
  const label = formatMonthKeyLabel(monthKey);

  await assertModuleMappingsValid({
    modules: ['payroll', 'banking'],
    extraChecks: [
      { label: 'Net Salaries Payable Liability Account', module: 'payroll', accountId: liabAccId, expectedTypes: ['Liability'] },
      { label: 'WPS Salary Clearing Bank Account', module: 'banking', accountId: bankAccountId, expectedTypes: ['Asset'] },
    ],
  });

  const postRes = await postToLedger({
    docType: 'PV',
    journalType: 'Adjusting',
    sourceType: 'PAYROLL_PAYMENT',
    sourceId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: paymentDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `WPS / Salary Disbursement — ${label} (SIF Ref: ${sifReference.trim()})`,
    referenceNo: sifReference.trim(),
    lines: [
      {
        accountId: liabAccId,
        debitForeign: amountQAR,
        creditForeign: 0,
        description: `Clear net salaries payable — ${label} (${payrollPosting.journalDocNo})`,
      },
      {
        accountId: bankAccountId,
        debitForeign: 0,
        creditForeign: amountQAR,
        description: `Bank / WPS salary transfer — ${sifReference.trim()}`,
      },
    ],
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const docId = sanitizePostingDocId('pp_pay', sourceId);
  const record: AccPayrollPosting = cleanForFirestore({
    id: docId,
    sourceType: 'PAYROLL_PAYMENT',
    sourceId,
    parentPostingId: payrollPosting.id,
    monthKey,
    periodKey: payrollPosting.periodKey,
    sourceLabel: `WPS Salary Payment ${label}`,
    staffCount: payrollPosting.staffCount,
    postingDate: paymentDate,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    periodLabel: period.label,
    amountQAR,
    liabilityAccountId: liabAccId,
    bankAccountId,
    sifReference: sifReference.trim(),
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: notes?.trim() || undefined,
    postedBy: actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, PAYROLL_POSTINGS_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_PAYROLL_PAYMENT',
    entityType: 'AccPayrollPosting',
    entityId: docId,
    summary: `Posted WPS salary payment for ${label} (${amountQAR.toFixed(2)} QAR, Ref: ${sifReference.trim()}) as ${postRes.journal.docNo}`,
    before: null,
    after: { monthKey, amountQAR, sifReference: sifReference.trim(), journalDocNo: postRes.journal.docNo },
  });
  await batch.commit();
  emitAccountingPayrollSyncedEvent({
    action: 'POST_PAYROLL_PAYMENT',
    monthKey,
    journalDocNo: postRes.journal.docNo,
  });
  return record;
}

// ============================================================================
// 3. EOSB (REUSING calculateEOSBLiabilityDetails) & FINAL SETTLEMENTS
// ============================================================================

export function computeEosbLiabilityReport(params: {
  employees: Employee[];
  finalSettlements: FinalSettlementRecord[];
  separationRequests?: SeparationRequest[];
  asOfDateISO: string;
  companyProfile?: CompanyProfile | null;
  gratuityPolicy?: Parameters<typeof calculateEOSBLiabilityDetails>[4];
  accounts: AccAccount[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
}): AccEosbReport {
  const { employees, finalSettlements, separationRequests, asOfDateISO, companyProfile, gratuityPolicy, accounts, balances, journals, settings } = params;
  const mappings = resolveEffectivePayrollMappings(settings);
  const settledIds = buildSettledEmployeeIds(finalSettlements, separationRequests);

  let excludedSettledCount = 0;
  const rows: AccEosbEmployeeRow[] = [];

  (employees || []).forEach(rawEmp => {
    if (!rawEmp || !rawEmp.id) return;
    const emp = resolveEmployeeWithExitFreeze(rawEmp, finalSettlements, separationRequests);
    if (isEmployeeSettledOrCancelled(emp, settledIds)) {
      if (settledIds.has(emp.id) || emp.eosbSettled === true) excludedSettledCount += 1;
      return;
    }
    if (emp.doj && String(emp.doj).slice(0, 10) > asOfDateISO) return;

    const details = calculateEOSBLiabilityDetails(emp, asOfDateISO, companyProfile, 0, gratuityPolicy);
    rows.push({
      employeeId: emp.id,
      empNo: emp.empNo || '',
      employeeName: emp.name || 'Unnamed Employee',
      department: emp.department || 'Unassigned',
      doj: emp.doj || '',
      basicSalaryQAR: roundQAR(Number(emp.basicSalary || 0)),
      serviceYearsFormatted: details.serviceYearsFormatted,
      completedYears: details.completedYears,
      gratuityDays: roundQAR(details.gratuityDays),
      totalGratuityQAR: roundQAR(details.totalGratuityQAR),
      isEligible: details.isEligible,
      ineligibilityReason: details.ineligibilityReason,
    });
  });

  rows.sort((a, b) => b.totalGratuityQAR - a.totalGratuityQAR || a.employeeName.localeCompare(b.employeeName));

  const totalComputedLiabilityQAR = roundQAR(rows.reduce((s, r) => s + r.totalGratuityQAR, 0));
  const glProvisionBalanceQAR = computeAccountBalanceNormal({
    accountId: mappings.eosbProvisionAccountId,
    accounts,
    balances,
    journals,
    asOfDate: asOfDateISO,
  });

  return {
    asOfDate: asOfDateISO,
    evaluatedCount: rows.length,
    eligibleCount: rows.filter(r => r.isEligible).length,
    excludedSettledCount,
    totalComputedLiabilityQAR,
    glProvisionBalanceQAR,
    movementDeltaQAR: roundQAR(totalComputedLiabilityQAR - glProvisionBalanceQAR),
    rows,
  };
}

export async function postEosbMonthlyMovementToGl(params: {
  report: AccEosbReport;
  monthKey: string;
  existingPostings: AccPayrollPosting[];
  journals?: AccJournalVoucher[];
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  settings: AccSettings;
  notes?: string;
  actor: AccActor;
}): Promise<AccPayrollPosting> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { report, monthKey, existingPostings, fiscalYear, period, settings, notes, actor } = params;
  const { eosbByMonth } = getActivePayrollPostingsByMonth(existingPostings, params.journals || []);

  if (eosbByMonth.has(monthKey)) {
    throw new Error(`EOSB monthly movement for ${formatMonthKeyLabel(monthKey)} has already been posted.`);
  }
  if (period.status === 'Hard-close' || fiscalYear.status !== 'Open') {
    throw new Error(`Period ${period.label} is closed.`);
  }

  const baseSourceId = `eosb_${monthKey}`;
  const priorForMonth = (existingPostings || []).filter(
    p =>
      p.sourceType === 'EOSB_MOVEMENT' &&
      (p.monthKey === monthKey || String(p.sourceId || '').replace(/_r\d+$/, '') === baseSourceId)
  );
  const sourceId =
    priorForMonth.length === 0 ? baseSourceId : `${baseSourceId}_r${priorForMonth.length + 1}`;
  const revSuffix = priorForMonth.length === 0 ? monthKey : `${monthKey}_r${priorForMonth.length + 1}`;

  const delta = roundQAR(report.movementDeltaQAR);
  if (Math.abs(delta) < 0.01) {
    throw new Error('EOSB GL provision already matches the computed liability (0.00 QAR movement).');
  }

  const mappings = resolveEffectivePayrollMappings(settings);
  await assertModuleMappingsValid({
    modules: ['payroll'],
    settings,
    extraChecks: [
      { label: 'EOSB Expense Account', module: 'payroll', accountId: mappings.eosbExpenseAccountId },
      { label: 'EOSB Provision Liability Account', module: 'payroll', accountId: mappings.eosbProvisionAccountId, expectedTypes: ['Liability'] },
    ],
  });
  const absDelta = roundQAR(Math.abs(delta));
  const isIncrease = delta > 0;
  const label = formatMonthKeyLabel(monthKey);

  const lines: JournalLineInput[] = isIncrease
    ? [
        {
          accountId: mappings.eosbExpenseAccountId,
          debitForeign: absDelta,
          creditForeign: 0,
          description: `EOSB gratuity provision charge — ${label} (${report.eligibleCount} eligible staff)`,
        },
        {
          accountId: mappings.eosbProvisionAccountId,
          debitForeign: 0,
          creditForeign: absDelta,
          description: `Increase EOSB provision to ${report.totalComputedLiabilityQAR.toFixed(2)} QAR`,
        },
      ]
    : [
        {
          accountId: mappings.eosbProvisionAccountId,
          debitForeign: absDelta,
          creditForeign: 0,
          description: `Release excess EOSB provision to ${report.totalComputedLiabilityQAR.toFixed(2)} QAR`,
        },
        {
          accountId: mappings.eosbExpenseAccountId,
          debitForeign: 0,
          creditForeign: absDelta,
          description: `EOSB gratuity provision release — ${label}`,
        },
      ];

  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Adjusting',
    sourceType: 'EOSB_MOVEMENT',
    sourceId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: report.asOfDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `EOSB Provision Monthly Movement (${isIncrease ? 'Charge' : 'Release'}) — ${label} as of ${formatDDMMYYYY(report.asOfDate)}`,
    referenceNo: `EOSB-${monthKey}`,
    lines,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const docId = sanitizePostingDocId('pp_eosb', revSuffix);
  const record: AccPayrollPosting = cleanForFirestore({
    id: docId,
    sourceType: 'EOSB_MOVEMENT',
    sourceId,
    monthKey,
    sourceLabel: `EOSB Movement ${label} (${isIncrease ? 'Charge' : 'Release'})`,
    staffCount: report.eligibleCount,
    postingDate: report.asOfDate,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    periodLabel: period.label,
    amountQAR: delta,
    glBalanceBeforeQAR: report.glProvisionBalanceQAR,
    computedLiabilityQAR: report.totalComputedLiabilityQAR,
    liabilityAccountId: mappings.eosbProvisionAccountId,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: notes?.trim() || undefined,
    postedBy: actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, PAYROLL_POSTINGS_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_EOSB_MOVEMENT',
    entityType: 'AccPayrollPosting',
    entityId: docId,
    summary: `Posted EOSB movement for ${label}: ${delta >= 0 ? '+' : ''}${delta.toFixed(2)} QAR (GL ${report.glProvisionBalanceQAR.toFixed(2)} -> ${report.totalComputedLiabilityQAR.toFixed(2)}) as ${postRes.journal.docNo}`,
    before: { glBalanceQAR: report.glProvisionBalanceQAR },
    after: { computedLiabilityQAR: report.totalComputedLiabilityQAR, deltaQAR: delta, journalDocNo: postRes.journal.docNo },
  });
  await batch.commit();
  return record;
}

export async function postFinalSettlementToGl(params: {
  settlement: FinalSettlementRecord;
  employee?: Employee;
  existingPostings: AccPayrollPosting[];
  journals?: AccJournalVoucher[];
  bankAccountId: string;
  postingDate: string;
  referenceNo?: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  settings: AccSettings;
  actor: AccActor;
}): Promise<AccPayrollPosting> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { settlement, employee, existingPostings, bankAccountId, postingDate, referenceNo, fiscalYear, period, settings, actor } = params;

  if (settlement.status !== 'Paid') {
    throw new Error('Only Final Settlements with status "Paid" can be posted to release EOSB provision.');
  }
  const { finalSettlementById } = getActivePayrollPostingsByMonth(existingPostings, params.journals || []);
  if (finalSettlementById.has(settlement.id)) {
    throw new Error(`Final settlement for ${settlement.employeeName} has already been posted.`);
  }
  const priorForFs = (existingPostings || []).filter(
    p => p.sourceType === 'FINAL_SETTLEMENT' && String(p.sourceId || '').replace(/_r\d+$/, '') === settlement.id
  );
  const sourceId =
    priorForFs.length === 0 ? settlement.id : `${settlement.id}_r${priorForFs.length + 1}`;
  if (!bankAccountId) {
    throw new Error('Select a Bank / Cash / Payable credit account.');
  }
  if (period.status === 'Hard-close' || fiscalYear.status !== 'Open') {
    throw new Error(`Period ${period.label} is closed.`);
  }

  const mappings = resolveEffectivePayrollMappings(settings);
  await assertModuleMappingsValid({
    modules: ['payroll', 'banking'],
    settings,
    extraChecks: [
      { label: 'Final Settlement Bank / Payable Account', module: 'banking', accountId: bankAccountId },
    ],
  });
  const directLabour = mappings.splitDirectLabourByHead && isDirectLabourHead(employee?.category);
  const costCentre = settlement.department || employee?.department || 'General';

  const gratuity = roundQAR(Math.max(0, Number(settlement.gratuityAmount || 0)));
  const leaveEnc = roundQAR(Math.max(0, Number(settlement.leaveEncashmentAmount || 0)));
  const prorated = roundQAR(Math.max(0, Number(settlement.proratedSalaryAmount || 0)));
  const otherAdd = roundQAR(Math.max(0, Number(settlement.otherAdditions || 0)));
  const loanRec = roundQAR(Math.max(0, Number(settlement.pendingLoansDeduction || 0)));
  const otherDed = roundQAR(Math.max(0, Number(settlement.otherDeductions || 0)));
  const netPayout = roundQAR(Math.max(0, Number(settlement.netSettlementPayout || 0)));

  const lines: JournalLineInput[] = [];
  if (gratuity > 0) {
    lines.push({
      accountId: mappings.eosbProvisionAccountId,
      debitForeign: gratuity,
      creditForeign: 0,
      description: `Release EOSB gratuity provision — ${settlement.employeeName} (${settlement.empNo})`,
    });
  }
  if (leaveEnc > 0) {
    lines.push({
      accountId: mappings.leaveTicketProvisionAccountId,
      debitForeign: leaveEnc,
      creditForeign: 0,
      description: `Leave encashment (${settlement.unutilizedLeaveDays} days) — ${settlement.employeeName}`,
    });
  }
  if (prorated > 0) {
    lines.push({
      accountId: directLabour ? mappings.directLabourAccountId : mappings.basicSalaryAccountId,
      costCentre,
      debitForeign: prorated,
      creditForeign: 0,
      description: `Final month pro-rated salary (${settlement.proratedDays} days) — ${settlement.employeeName}`,
    });
  }
  if (otherAdd > 0) {
    lines.push({
      accountId: mappings.finalSettlementOtherAccountId,
      costCentre,
      debitForeign: otherAdd,
      creditForeign: 0,
      description: `Air ticket / other dues${settlement.otherAdditionsNotes ? ` (${settlement.otherAdditionsNotes})` : ''} — ${settlement.employeeName}`,
    });
  }
  if (loanRec > 0) {
    lines.push({
      accountId: mappings.staffLoansAccountId,
      debitForeign: 0,
      creditForeign: loanRec,
      description: `Recover staff loan / advance on exit — ${settlement.employeeName}`,
    });
  }
  if (otherDed > 0) {
    lines.push({
      accountId: mappings.deductionsOffsetAccountId,
      costCentre,
      debitForeign: 0,
      creditForeign: otherDed,
      description: `Exit deductions${settlement.otherDeductionsNotes ? ` (${settlement.otherDeductionsNotes})` : ''} — ${settlement.employeeName}`,
    });
  }
  if (netPayout > 0) {
    lines.push({
      accountId: bankAccountId,
      debitForeign: 0,
      creditForeign: netPayout,
      description: `Final settlement payout — ${settlement.employeeName} (${settlement.empNo})`,
    });
  }

  const totalDr = roundQAR(lines.reduce((s, l) => s + l.debitForeign, 0));
  const totalCr = roundQAR(lines.reduce((s, l) => s + l.creditForeign, 0));
  const variance = roundQAR(totalDr - totalCr);
  if (Math.abs(variance) >= 0.01) {
    lines.push({
      accountId: mappings.finalSettlementOtherAccountId,
      costCentre,
      debitForeign: variance < 0 ? roundQAR(-variance) : 0,
      creditForeign: variance > 0 ? variance : 0,
      description: `Settlement balancing adjustment — ${settlement.employeeName}`,
    });
  }

  if (lines.length < 2) {
    throw new Error('Final settlement contains zero financial lines to post.');
  }

  const postRes = await postToLedger({
    docType: 'PV',
    journalType: 'Adjusting',
    sourceType: 'FINAL_SETTLEMENT',
    sourceId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: postingDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Final Settlement & EOSB Release — ${settlement.employeeName} (${settlement.empNo}, ${settlement.reasonForLeaving})`,
    referenceNo: referenceNo?.trim() || `EOSB-FS-${settlement.empNo || settlement.id.slice(0, 8)}`,
    lines,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const docId = sanitizePostingDocId('pp_fs', sourceId);
  const record: AccPayrollPosting = cleanForFirestore({
    id: docId,
    sourceType: 'FINAL_SETTLEMENT',
    sourceId,
    monthKey: postingDate.slice(0, 7),
    sourceLabel: `Final Settlement — ${settlement.employeeName} (${settlement.empNo})`,
    employeeId: settlement.employeeId,
    employeeName: settlement.employeeName,
    empNo: settlement.empNo,
    postingDate,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    periodLabel: period.label,
    grossQAR: roundQAR(gratuity + leaveEnc + prorated + otherAdd),
    deductionsQAR: otherDed,
    loanRecoveryQAR: loanRec,
    amountQAR: netPayout > 0 ? netPayout : totalDr,
    bankAccountId,
    liabilityAccountId: mappings.eosbProvisionAccountId,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: `EOSB released: ${gratuity.toFixed(2)} QAR; Leave encashment: ${leaveEnc.toFixed(2)} QAR`,
    postedBy: actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, PAYROLL_POSTINGS_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_FINAL_SETTLEMENT',
    entityType: 'AccPayrollPosting',
    entityId: docId,
    summary: `Posted Final Settlement for ${settlement.employeeName} (${settlement.empNo}) — EOSB ${gratuity.toFixed(2)} QAR, Net ${netPayout.toFixed(2)} QAR as ${postRes.journal.docNo}`,
    before: null,
    after: { settlementId: settlement.id, gratuity, leaveEnc, loanRec, netPayout, journalDocNo: postRes.journal.docNo },
  });
  await batch.commit();
  return record;
}

// ============================================================================
// 4. LEAVE & AIR-TICKET MONTHLY PROVISION ACCRUAL
// ============================================================================

export function computeLeaveTicketAccrualReport(params: {
  employees: Employee[];
  finalSettlements: FinalSettlementRecord[];
  separationRequests?: SeparationRequest[];
  asOfDateISO: string;
  defaultAnnualAirTicketQAR?: number;
  leaveDaysSource?: AccLeaveDaysSource;
  customAnnualLeaveDays?: number;
  onlyAfterOneYear?: boolean;
  companyProfile?: CompanyProfile | null;
  rateSettings?: AccRateSettings | null;
}): AccLeaveTicketReport {
  const { employees, finalSettlements, separationRequests, asOfDateISO, onlyAfterOneYear = false, companyProfile, rateSettings } = params;
  const policyRule = getEffectiveLeaveTicketPolicy(rateSettings, null, asOfDateISO).value;
  const effectiveAirTicket =
    params.defaultAnnualAirTicketQAR !== undefined
      ? Math.max(0, Number(params.defaultAnnualAirTicketQAR) || 0)
      : Math.max(0, Number(policyRule.annualAirTicketAmountQAR) || 0);
  const leaveSource = params.leaveDaysSource || policyRule.leaveDaysSource || 'qatar-law-tenure';
  const customDays =
    params.customAnnualLeaveDays !== undefined
      ? Math.max(0, Number(params.customAnnualLeaveDays) || 21)
      : Math.max(0, Number(policyRule.customAnnualLeaveDays) || 21);

  const settledIds = buildSettledEmployeeIds(finalSettlements, separationRequests);
  const safeTicket = effectiveAirTicket;
  const rows: AccLeaveTicketEmployeeRow[] = [];
  const deptMap = new Map<string, { department: string; staffCount: number; leaveQAR: number; ticketQAR: number; totalQAR: number }>();

  (employees || []).forEach(rawEmp => {
    if (!rawEmp || !rawEmp.id) return;
    const emp = resolveEmployeeWithExitFreeze(rawEmp, finalSettlements, separationRequests);
    if (isEmployeeSettledOrCancelled(emp, settledIds)) return;
    if (emp.doj && String(emp.doj).slice(0, 10) > asOfDateISO) return;
    const basic = roundQAR(Math.max(0, Number(emp.basicSalary || 0)));
    if (basic <= 0 && safeTicket <= 0) return;

    const eosbInfo = calculateEOSBLiabilityDetails(emp, asOfDateISO, companyProfile, 0);
    if (!eosbInfo.isAnupomSponsored) return;
    if (onlyAfterOneYear && !eosbInfo.hasCompletedOneYear) return;

    let annualLeaveDays = eosbInfo.completedYears >= 5 ? 28 : 21;
    if (leaveSource === 'fixed-21') annualLeaveDays = 21;
    else if (leaveSource === 'fixed-28') annualLeaveDays = 28;
    else if (leaveSource === 'employee-entitlement') {
      const empEnt = Number((emp as unknown as Record<string, unknown>).annualLeaveEntitlement);
      annualLeaveDays = Number.isFinite(empEnt) && empEnt > 0 ? empEnt : customDays;
    }
    const monthlyLeaveAccrualQAR = roundQAR(((basic / 30) * annualLeaveDays) / 12);
    const monthlyTicketAccrualQAR = roundQAR(safeTicket / 12);
    const monthlyTotalQAR = roundQAR(monthlyLeaveAccrualQAR + monthlyTicketAccrualQAR);
    const dept = emp.department || 'Unassigned';

    rows.push({
      employeeId: emp.id,
      empNo: emp.empNo || '',
      employeeName: emp.name || 'Unnamed Employee',
      department: dept,
      payrollHead: emp.category || 'HO Staff',
      basicSalaryQAR: basic,
      completedYears: eosbInfo.completedYears,
      annualLeaveDays,
      monthlyLeaveAccrualQAR,
      annualAirTicketQAR: safeTicket,
      monthlyTicketAccrualQAR,
      monthlyTotalQAR,
    });

    const cur = deptMap.get(dept) || { department: dept, staffCount: 0, leaveQAR: 0, ticketQAR: 0, totalQAR: 0 };
    cur.staffCount += 1;
    cur.leaveQAR = roundQAR(cur.leaveQAR + monthlyLeaveAccrualQAR);
    cur.ticketQAR = roundQAR(cur.ticketQAR + monthlyTicketAccrualQAR);
    cur.totalQAR = roundQAR(cur.totalQAR + monthlyTotalQAR);
    deptMap.set(dept, cur);
  });

  rows.sort((a, b) => b.monthlyTotalQAR - a.monthlyTotalQAR || a.employeeName.localeCompare(b.employeeName));
  const totalMonthlyLeaveQAR = roundQAR(rows.reduce((s, r) => s + r.monthlyLeaveAccrualQAR, 0));
  const totalMonthlyTicketQAR = roundQAR(rows.reduce((s, r) => s + r.monthlyTicketAccrualQAR, 0));

  return {
    asOfDate: asOfDateISO,
    staffCount: rows.length,
    totalMonthlyLeaveQAR,
    totalMonthlyTicketQAR,
    totalMonthlyAccrualQAR: roundQAR(totalMonthlyLeaveQAR + totalMonthlyTicketQAR),
    deptTotals: Array.from(deptMap.values()).sort((a, b) => b.totalQAR - a.totalQAR),
    rows,
  };
}

export async function postLeaveTicketAccrualToGl(params: {
  report: AccLeaveTicketReport;
  monthKey: string;
  overrideAmountQAR?: number;
  existingPostings: AccPayrollPosting[];
  journals?: AccJournalVoucher[];
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  notes?: string;
  actor: AccActor;
}): Promise<AccPayrollPosting> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { report, monthKey, overrideAmountQAR, existingPostings, fiscalYear, period, settings, notes, actor } = params;
  const { leaveByMonth } = getActivePayrollPostingsByMonth(existingPostings, params.journals || []);
  if (leaveByMonth.has(monthKey)) {
    throw new Error(`Leave & air-ticket accrual for ${formatMonthKeyLabel(monthKey)} has already been posted.`);
  }
  if (period.status === 'Hard-close' || fiscalYear.status !== 'Open') {
    throw new Error(`Period ${period.label} is closed.`);
  }

  const baseSourceId = `leave_${monthKey}`;
  const priorForMonth = (existingPostings || []).filter(
    p =>
      p.sourceType === 'LEAVE_TICKET_ACCRUAL' &&
      (p.monthKey === monthKey || String(p.sourceId || '').replace(/_r\d+$/, '') === baseSourceId)
  );
  const sourceId =
    priorForMonth.length === 0 ? baseSourceId : `${baseSourceId}_r${priorForMonth.length + 1}`;
  const revSuffix = priorForMonth.length === 0 ? monthKey : `${monthKey}_r${priorForMonth.length + 1}`;

  const mappings = resolveEffectivePayrollMappings(settings);
  await assertModuleMappingsValid({
    modules: ['payroll'],
    settings,
  });
  const label = formatMonthKeyLabel(monthKey);
  const hasOverride = typeof overrideAmountQAR === 'number' && Number.isFinite(overrideAmountQAR) && overrideAmountQAR > 0;
  const totalAmount = roundQAR(hasOverride ? overrideAmountQAR : report.totalMonthlyAccrualQAR);

  if (totalAmount <= 0) {
    throw new Error('Leave & air-ticket accrual amount must be greater than 0 QAR.');
  }

  const lines: JournalLineInput[] = [];
  if (!hasOverride && report.deptTotals.length > 0) {
    report.deptTotals.forEach(d => {
      if (d.totalQAR > 0) {
        lines.push({
          accountId: mappings.leaveTicketExpenseAccountId,
          costCentre: d.department,
          debitForeign: d.totalQAR,
          creditForeign: 0,
          description: `Leave & Air-Ticket monthly accrual — ${d.department} (${d.staffCount} staff)`,
        });
      }
    });
  } else {
    lines.push({
      accountId: mappings.leaveTicketExpenseAccountId,
      debitForeign: totalAmount,
      creditForeign: 0,
      description: `Leave & Air-Ticket monthly accrual — ${label}`,
    });
  }
  lines.push({
    accountId: mappings.leaveTicketProvisionAccountId,
    debitForeign: 0,
    creditForeign: totalAmount,
    description: `Accrued Leave & Air-Ticket Provision — ${label}`,
  });

  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Adjusting',
    sourceType: 'LEAVE_TICKET_ACCRUAL',
    sourceId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: period.endDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Monthly Leave & Air-Ticket Provision Accrual — ${label}`,
    referenceNo: `LVT-${monthKey}`,
    lines,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const docId = sanitizePostingDocId('pp_lvt', revSuffix);
  const record: AccPayrollPosting = cleanForFirestore({
    id: docId,
    sourceType: 'LEAVE_TICKET_ACCRUAL',
    sourceId,
    monthKey,
    sourceLabel: `Leave & Air-Ticket Accrual ${label}`,
    staffCount: report.staffCount,
    postingDate: period.endDate,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    periodLabel: period.label,
    amountQAR: totalAmount,
    liabilityAccountId: mappings.leaveTicketProvisionAccountId,
    ruleVersionId: getEffectiveLeaveTicketPolicy(params.rateSettings, settings, period.endDate).versionId,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: notes?.trim() || (hasOverride ? 'Manual override amount' : `Leave ${report.totalMonthlyLeaveQAR.toFixed(2)} + Ticket ${report.totalMonthlyTicketQAR.toFixed(2)} QAR`),
    postedBy: actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, PAYROLL_POSTINGS_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_LEAVE_TICKET_ACCRUAL',
    entityType: 'AccPayrollPosting',
    entityId: docId,
    summary: `Posted Leave & Air-Ticket accrual for ${label} (${totalAmount.toFixed(2)} QAR) as ${postRes.journal.docNo}`,
    before: null,
    after: { monthKey, totalAmount, staffCount: report.staffCount, journalDocNo: postRes.journal.docNo },
  });
  await batch.commit();
  return record;
}

export async function postLeaveSalarySettlementToGl(params: {
  settlement: LeaveSalarySettlement;
  existingPostings: AccPayrollPosting[];
  journals?: AccJournalVoucher[];
  bankAccountId: string;
  postingDate?: string;
  referenceNo?: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  settings: AccSettings;
  actor: AccActor;
}): Promise<AccPayrollPosting> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { settlement, existingPostings, bankAccountId, fiscalYear, period, settings, actor } = params;
  if (settlement.status !== 'Settled / Paid') {
    throw new Error('Only Leave Salary Settlements with status "Settled / Paid" can be posted to GL.');
  }
  const { leaveSettlementById } = getActivePayrollPostingsByMonth(existingPostings, params.journals || []);
  if (leaveSettlementById.has(settlement.id)) {
    throw new Error(`Leave salary settlement ${settlement.voucherNumber} has already been posted to GL.`);
  }
  if (!bankAccountId) {
    throw new Error('Select a Bank / Cash / Payable credit account.');
  }
  if (period.status === 'Hard-close' || fiscalYear.status !== 'Open') {
    throw new Error(`Period ${period.label} is closed.`);
  }

  const baseSourceId = `leave_settlement_${settlement.id}`;
  const prior = (existingPostings || []).filter(
    p => p.sourceType === 'LEAVE_SETTLEMENT' && String(p.sourceId || '').replace(/_r\d+$/, '') === baseSourceId
  );
  const sourceId = prior.length === 0 ? baseSourceId : `${baseSourceId}_r${prior.length + 1}`;
  const docSuffix = prior.length === 0 ? settlement.id : `${settlement.id}_r${prior.length + 1}`;

  const mappings = resolveEffectivePayrollMappings(settings);
  await assertModuleMappingsValid({
    modules: ['payroll', 'banking'],
    settings,
    extraChecks: [
      { label: 'Leave Settlement Credit Account', module: 'banking', accountId: bankAccountId },
    ],
  });

  const costCentre = settlement.department || 'General';
  const leaveProvisionRelease = roundQAR(
    Math.max(0, Number(settlement.leaveSalaryAmount || 0)) +
      Math.max(0, Number(settlement.ticketAllowanceQAR || 0))
  );
  const otherAdd = roundQAR(Math.max(0, Number(settlement.otherAllowanceQAR || 0)));
  const deductions = roundQAR(Math.max(0, Number(settlement.deductionsQAR || 0)));
  const netPayable = roundQAR(Math.max(0, Number(settlement.netPayableQAR || 0)));

  const lines: JournalLineInput[] = [];
  if (leaveProvisionRelease > 0) {
    lines.push({
      accountId: mappings.leaveTicketProvisionAccountId,
      debitForeign: leaveProvisionRelease,
      creditForeign: 0,
      description: `Release Leave & Air-Ticket Provision (${settlement.settledDays} days) — ${settlement.employeeName} (${settlement.voucherNumber})`,
    });
  }
  if (otherAdd > 0) {
    lines.push({
      accountId: mappings.finalSettlementOtherAccountId,
      costCentre,
      debitForeign: otherAdd,
      creditForeign: 0,
      description: `Leave settlement other allowance — ${settlement.employeeName} (${settlement.voucherNumber})`,
    });
  }
  if (deductions > 0) {
    lines.push({
      accountId: mappings.deductionsOffsetAccountId,
      costCentre,
      debitForeign: 0,
      creditForeign: deductions,
      description: `Leave settlement deductions — ${settlement.employeeName} (${settlement.voucherNumber})`,
    });
  }
  if (netPayable > 0) {
    lines.push({
      accountId: bankAccountId,
      debitForeign: 0,
      creditForeign: netPayable,
      description: `Leave salary settlement payout (${settlement.paymentMethod}) — ${settlement.employeeName} (${settlement.voucherNumber})`,
    });
  }

  const totalDr = roundQAR(lines.reduce((s, l) => s + l.debitForeign, 0));
  const totalCr = roundQAR(lines.reduce((s, l) => s + l.creditForeign, 0));
  const variance = roundQAR(totalDr - totalCr);
  if (Math.abs(variance) >= 0.01) {
    lines.push({
      accountId: mappings.finalSettlementOtherAccountId,
      costCentre,
      debitForeign: variance < 0 ? roundQAR(-variance) : 0,
      creditForeign: variance > 0 ? variance : 0,
      description: `Leave settlement rounding adjustment — ${settlement.voucherNumber}`,
    });
  }

  if (lines.length < 2) {
    throw new Error('Leave salary settlement contains zero financial lines to post.');
  }

  const rawDate = (params.postingDate || settlement.settlementDate || getQatarTodayISO()).slice(0, 10);
  const journalDate =
    rawDate >= period.startDate && rawDate <= period.endDate ? rawDate : period.endDate;

  const postRes = await postToLedger({
    docType: 'PV',
    journalType: 'Adjusting',
    sourceType: 'LEAVE_SETTLEMENT',
    sourceId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Article 79 Leave Salary & Ticket Release — ${settlement.employeeName} (${settlement.empNo}, ${settlement.voucherNumber})`,
    referenceNo: params.referenceNo?.trim() || settlement.paymentReference?.trim() || settlement.voucherNumber,
    lines,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const docId = sanitizePostingDocId('pp_lss', docSuffix);
  const record: AccPayrollPosting = cleanForFirestore({
    id: docId,
    sourceType: 'LEAVE_SETTLEMENT',
    sourceId,
    monthKey: journalDate.slice(0, 7),
    sourceLabel: `Leave Settlement ${settlement.voucherNumber} — ${settlement.employeeName}`,
    employeeId: settlement.employeeId,
    employeeName: settlement.employeeName,
    empNo: settlement.empNo,
    postingDate: journalDate,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    periodLabel: period.label,
    grossQAR: roundQAR(leaveProvisionRelease + otherAdd),
    deductionsQAR: deductions,
    amountQAR: netPayable > 0 ? netPayable : totalDr,
    bankAccountId,
    liabilityAccountId: mappings.leaveTicketProvisionAccountId,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: `${settlement.settledDays} leave days (${settlement.salaryBasis}) · ${settlement.paymentMethod}`,
    postedBy: actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, PAYROLL_POSTINGS_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_LEAVE_SETTLEMENT',
    entityType: 'AccPayrollPosting',
    entityId: docId,
    summary: `Posted Leave Salary Settlement ${settlement.voucherNumber} for ${settlement.employeeName} (${netPayable.toFixed(2)} QAR) as ${postRes.journal.docNo}`,
    before: null,
    after: { settlementId: settlement.id, voucherNumber: settlement.voucherNumber, netPayable, journalDocNo: postRes.journal.docNo },
  });
  await batch.commit();
  emitAccountingPayrollSyncedEvent({
    action: 'POST_LEAVE_SETTLEMENT',
    settlementId: settlement.id,
    journalDocNo: postRes.journal.docNo,
  });
  return record;
}

function resolveSettlementCreditAccountId(
  method: string | undefined,
  settings: AccSettings
): string {
  const m = settings.defaultMappings;
  const norm = String(method || '').toLowerCase();
  if (norm.includes('cash')) return m.cashOnHandAccountId || 'acc_1111';
  if (norm.includes('payroll addition')) return m.salariesPayableAccountId || 'acc_2122';
  return m.defaultBankAccountId || 'acc_1113';
}

async function ensureAccountingSetupForDate(params: {
  dateISO: string;
  company?: CompanyProfile | null;
  actor: AccActor;
}): Promise<{
  accounts: AccAccount[];
  settings: AccSettings;
  fp: { fiscalYear: AccFiscalYear; period: AccPeriod } | null;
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
  const cleanDate = String(params.dateISO || getQatarTodayISO()).slice(0, 10);
  let fp = findPeriodForDate(cleanDate, fiscalYears, periods);
  if (!fp) {
    const monthKey = cleanDate.slice(0, 7);
    const [yrStr, moStr] = monthKey.split('-');
    const yr = Number(yrStr);
    const mo = Number(moStr);
    const startMonth = Math.min(
      12,
      Math.max(1, Math.trunc(settings.fiscalYearStartMonth || params.company?.fiscalYearStartMonth || 1))
    );
    const startYear = mo >= startMonth ? yr : yr - 1;
    const alreadyHasYear = fiscalYears.some(y => y.startDate <= `${monthKey}-01` && y.endDate >= `${monthKey}-01`);
    if (!alreadyHasYear) {
      const created = await createFiscalYearWithPeriods({
        startYear,
        startMonth,
        existingYears: fiscalYears,
        actor: params.actor,
      });
      fiscalYears = [...fiscalYears, created.fiscalYear];
      periods = [...periods, ...created.periods];
      fp = findPeriodForDate(cleanDate, fiscalYears, periods);
    }
  }
  return { accounts, settings, fp };
}

export async function syncPaidSettlementToAccounting(params: {
  settlement?: FinalSettlementRecord;
  separationRequest?: SeparationRequest;
  employees: Employee[];
  company?: CompanyProfile | null;
  actor: AccActor;
  disbursementMethod?: string;
  referenceNo?: string;
}): Promise<{ status: 'posted' | 'already_posted' | 'skipped' | 'blocked' | 'error'; posting?: AccPayrollPosting; reason?: string }> {
  if (isFirestoreQuotaExhausted() || !auth.currentUser?.uid) {
    return { status: 'skipped', reason: 'Offline or Firestore quota paused.' };
  }
  try {
    let targetSettlement = params.settlement;
    if (!targetSettlement && params.separationRequest) {
      const merged = mergePaidSeparationSettlements([], [params.separationRequest], params.employees);
      targetSettlement = merged[0];
    }
    if (!targetSettlement || targetSettlement.status !== 'Paid') {
      return { status: 'skipped', reason: 'Settlement is not Paid.' };
    }
    const postDate = (targetSettlement.settlementDate || getQatarTodayISO()).slice(0, 10);
    const { settings, fp } = await ensureAccountingSetupForDate({
      dateISO: postDate,
      company: params.company,
      actor: params.actor,
    });
    if (!fp || fp.fiscalYear.status !== 'Open' || fp.period.status === 'Hard-close') {
      return { status: 'blocked', reason: `Accounting period for ${postDate} is closed.` };
    }
    const [existingPostings, journals] = await Promise.all([fetchPayrollPostings(), fetchJournals(400)]);
    const { finalSettlementById } = getActivePayrollPostingsByMonth(existingPostings, journals);
    const existing = finalSettlementById.get(targetSettlement.id);
    if (existing) {
      return { status: 'already_posted', posting: existing };
    }
    const emp = params.employees.find(e => e.id === targetSettlement!.employeeId);
    const method =
      params.disbursementMethod || params.separationRequest?.settlement?.disbursementMethod || 'Bank Transfer';
    const bankAccountId = resolveSettlementCreditAccountId(method, settings);
    const posting = await postFinalSettlementToGl({
      settlement: targetSettlement,
      employee: emp,
      existingPostings,
      journals,
      bankAccountId,
      postingDate: postDate,
      referenceNo: params.referenceNo || params.separationRequest?.settlement?.paymentReference,
      fiscalYear: fp.fiscalYear,
      period: fp.period,
      settings,
      actor: params.actor,
    });
    emitAccountingPayrollSyncedEvent({
      action: 'POST_FINAL_SETTLEMENT',
      settlementId: targetSettlement.id,
      journalDocNo: posting.journalDocNo,
    });
    return { status: 'posted', posting };
  } catch (err: unknown) {
    return { status: 'error', reason: err instanceof Error ? err.message : 'Unable to sync paid final settlement.' };
  }
}

export async function syncPaidLeaveSettlementToAccounting(params: {
  settlement: LeaveSalarySettlement;
  company?: CompanyProfile | null;
  actor: AccActor;
}): Promise<{ status: 'posted' | 'already_posted' | 'skipped' | 'blocked' | 'error'; posting?: AccPayrollPosting; reason?: string }> {
  if (isFirestoreQuotaExhausted() || !auth.currentUser?.uid) {
    return { status: 'skipped', reason: 'Offline or Firestore quota paused.' };
  }
  const { settlement } = params;
  if (!settlement || settlement.status !== 'Settled / Paid') {
    return { status: 'skipped', reason: 'Leave settlement is not Settled / Paid.' };
  }
  try {
    const postDate = (settlement.settlementDate || getQatarTodayISO()).slice(0, 10);
    const { settings, fp } = await ensureAccountingSetupForDate({
      dateISO: postDate,
      company: params.company,
      actor: params.actor,
    });
    if (!fp || fp.fiscalYear.status !== 'Open' || fp.period.status === 'Hard-close') {
      return { status: 'blocked', reason: `Accounting period for ${postDate} is closed.` };
    }
    const [existingPostings, journals] = await Promise.all([fetchPayrollPostings(), fetchJournals(400)]);
    const { leaveSettlementById } = getActivePayrollPostingsByMonth(existingPostings, journals);
    const existing = leaveSettlementById.get(settlement.id);
    if (existing) {
      return { status: 'already_posted', posting: existing };
    }
    const bankAccountId = resolveSettlementCreditAccountId(settlement.paymentMethod, settings);
    const posting = await postLeaveSalarySettlementToGl({
      settlement,
      existingPostings,
      journals,
      bankAccountId,
      postingDate: postDate,
      referenceNo: settlement.paymentReference || settlement.voucherNumber,
      fiscalYear: fp.fiscalYear,
      period: fp.period,
      settings,
      actor: params.actor,
    });
    return { status: 'posted', posting };
  } catch (err: unknown) {
    return { status: 'error', reason: err instanceof Error ? err.message : 'Unable to sync leave salary settlement.' };
  }
}

export async function syncPendingPaidSettlementsToAccounting(params: {
  finalSettlements: FinalSettlementRecord[];
  separationRequests: SeparationRequest[];
  leaveSalarySettlements: LeaveSalarySettlement[];
  employees: Employee[];
  company?: CompanyProfile | null;
  actor: AccActor;
  accounts?: AccAccount[];
  fiscalYears?: AccFiscalYear[];
  periods?: AccPeriod[];
  settings?: AccSettings;
  existingPostings?: AccPayrollPosting[];
  journals?: AccJournalVoucher[];
}): Promise<{ posted: AccPayrollPosting[]; skipped: Array<{ id: string; reason: string }> }> {
  const posted: AccPayrollPosting[] = [];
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
  let existingPostings = params.existingPostings || (await fetchPayrollPostings());
  const journals = params.journals || (await fetchJournals(400));

  const { finalSettlementById, leaveSettlementById } = getActivePayrollPostingsByMonth(existingPostings, journals);
  const mergedFs = mergePaidSeparationSettlements(params.finalSettlements, params.separationRequests, params.employees);

  for (const fs of mergedFs) {
    if (fs.status !== 'Paid' || finalSettlementById.has(fs.id)) continue;
    const postDate = (fs.settlementDate || getQatarTodayISO()).slice(0, 10);
    const fp = findPeriodForDate(postDate, fiscalYears, periods);
    if (!fp || fp.fiscalYear.status !== 'Open' || fp.period.status === 'Hard-close') {
      skipped.push({ id: fs.id, reason: `Period closed for ${postDate}` });
      continue;
    }
    try {
      const emp = params.employees.find(e => e.id === fs.employeeId);
      const sepMatch = params.separationRequests.find(r => `sep_${r.id}` === fs.id);
      const bankId = resolveSettlementCreditAccountId(sepMatch?.settlement?.disbursementMethod, settings);
      const p = await postFinalSettlementToGl({
        settlement: fs,
        employee: emp,
        existingPostings,
        journals,
        bankAccountId: bankId,
        postingDate: postDate,
        referenceNo: sepMatch?.settlement?.paymentReference,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        actor: params.actor,
      });
      posted.push(p);
      existingPostings = [p, ...existingPostings];
    } catch (err: unknown) {
      skipped.push({ id: fs.id, reason: err instanceof Error ? err.message : 'Failed to post settlement' });
    }
  }

  for (const lss of params.leaveSalarySettlements || []) {
    if (lss.status !== 'Settled / Paid' || leaveSettlementById.has(lss.id)) continue;
    const postDate = (lss.settlementDate || getQatarTodayISO()).slice(0, 10);
    const fp = findPeriodForDate(postDate, fiscalYears, periods);
    if (!fp || fp.fiscalYear.status !== 'Open' || fp.period.status === 'Hard-close') {
      skipped.push({ id: lss.id, reason: `Period closed for ${postDate}` });
      continue;
    }
    try {
      const bankId = resolveSettlementCreditAccountId(lss.paymentMethod, settings);
      const p = await postLeaveSalarySettlementToGl({
        settlement: lss,
        existingPostings,
        journals,
        bankAccountId: bankId,
        postingDate: postDate,
        referenceNo: lss.paymentReference || lss.voucherNumber,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        actor: params.actor,
      });
      posted.push(p);
      existingPostings = [p, ...existingPostings];
    } catch (err: unknown) {
      skipped.push({ id: lss.id, reason: err instanceof Error ? err.message : 'Failed to post leave settlement' });
    }
  }

  if (posted.length > 0) {
    emitAccountingPayrollSyncedEvent({ action: 'SYNC_SETTLEMENTS', count: posted.length });
  }
  return { posted, skipped };
}

// ============================================================================
// 5. STAFF LOAN DISBURSEMENTS & VISA / QID / MINISTRY PREPAID FEES
// ============================================================================

export async function postStaffLoanDisbursementToGl(params: {
  loan: LoanRecord;
  existingPostings: AccPayrollPosting[];
  journals?: AccJournalVoucher[];
  accounts?: AccAccount[];
  bankAccountId: string;
  postingDate: string;
  referenceNo?: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  settings: AccSettings;
  actor: AccActor;
}): Promise<AccPayrollPosting> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { loan, existingPostings, journals, accounts, bankAccountId, postingDate, referenceNo, fiscalYear, period, settings, actor } = params;
  const { loanById } = getActivePayrollPostingsByMonth(existingPostings, journals || []);
  if (loanById.has(loan.id)) {
    throw new Error(`Loan disbursement for ${loan.employeeName} has already been posted to the GL.`);
  }
  const amountQAR = roundQAR(Number(loan.principalAmount || 0));
  if (amountQAR <= 0) {
    throw new Error('Loan principal must be greater than 0 QAR.');
  }
  if (!bankAccountId) {
    throw new Error('Select a Bank / Cash / Petty Cash credit account.');
  }
  if (period.status === 'Hard-close' || fiscalYear.status !== 'Open') {
    throw new Error(`Period ${period.label} is closed.`);
  }

  const priorCount = existingPostings.filter(
    p =>
      p.sourceType === 'STAFF_LOAN_DISBURSE' &&
      String(p.sourceId || '').replace(/_r\d+$/, '') === loan.id
  ).length;
  const sourceId = priorCount === 0 ? loan.id : `${loan.id}_r${priorCount + 1}`;

  const mappings = resolveEffectivePayrollMappings(settings);
  await assertModuleMappingsValid({
    modules: ['payroll', 'banking'],
    accounts,
    settings,
    extraChecks: [
      { label: 'Staff Loan Disbursement Bank Account', module: 'banking', accountId: bankAccountId, expectedTypes: ['Asset'] },
    ],
  });
  const postRes = await postToLedger({
    docType: 'PV',
    journalType: 'Adjusting',
    sourceType: 'STAFF_LOAN_DISBURSE',
    sourceId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: postingDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `${loan.type} Disbursement — ${loan.employeeName} (${loan.empNo}, ${loan.tenureMonths} mos)`,
    referenceNo: referenceNo?.trim() || `LOAN-${loan.empNo || loan.id.slice(0, 8)}`,
    lines: [
      {
        accountId: mappings.staffLoansAccountId,
        debitForeign: amountQAR,
        creditForeign: 0,
        description: `Staff receivable (${loan.type}) — ${loan.employeeName} (${loan.empNo})`,
      },
      {
        accountId: bankAccountId,
        debitForeign: 0,
        creditForeign: amountQAR,
        description: `Disbursement via ${loan.disbursementMode || 'Bank Transfer'} — ${loan.employeeName}`,
      },
    ],
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const docId = sanitizePostingDocId('pp_loan', sourceId);
  const record: AccPayrollPosting = cleanForFirestore({
    id: docId,
    sourceType: 'STAFF_LOAN_DISBURSE',
    sourceId,
    monthKey: postingDate.slice(0, 7),
    sourceLabel: `${loan.type} — ${loan.employeeName} (${loan.empNo})`,
    employeeId: loan.employeeId,
    employeeName: loan.employeeName,
    empNo: loan.empNo,
    postingDate,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    periodLabel: period.label,
    amountQAR,
    bankAccountId,
    liabilityAccountId: mappings.staffLoansAccountId,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: loan.reason || undefined,
    postedBy: actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, PAYROLL_POSTINGS_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_STAFF_LOAN_DISBURSE',
    entityType: 'AccPayrollPosting',
    entityId: docId,
    summary: `Posted ${loan.type} disbursement for ${loan.employeeName} (${amountQAR.toFixed(2)} QAR) as ${postRes.journal.docNo}`,
    before: null,
    after: { loanId: loan.id, sourceId, amountQAR, journalDocNo: postRes.journal.docNo },
  });
  await batch.commit();
  emitAccountingPayrollSyncedEvent({
    action: 'POST_STAFF_LOAN',
    loanId: loan.id,
    journalDocNo: postRes.journal.docNo,
  });
  return record;
}

export function resolveLoanDisbursementAccountId(
  disbursementMode: LoanRecord['disbursementMode'] | string | undefined,
  settings: AccSettings
): string {
  const m = settings.defaultMappings;
  const norm = String(disbursementMode || '').toLowerCase();
  if (norm.includes('cash')) return m.cashOnHandAccountId || 'acc_1111';
  return m.defaultBankAccountId || 'acc_1113';
}

function normalizeLoanPostingDate(raw: string | undefined): string {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const ddmmyyyy = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (ddmmyyyy) return `${ddmmyyyy[3]}-${ddmmyyyy[2]}-${ddmmyyyy[1]}`;
  return getQatarTodayISO();
}

export async function syncLoanDisbursementToAccounting(params: {
  loan: LoanRecord;
  company?: CompanyProfile | null;
  actor: AccActor;
}): Promise<{ status: 'posted' | 'already_posted' | 'skipped' | 'blocked' | 'error'; posting?: AccPayrollPosting; reason?: string }> {
  if (isFirestoreQuotaExhausted() || !auth.currentUser?.uid) {
    return { status: 'skipped', reason: 'Offline or Firestore quota paused.' };
  }
  const { loan } = params;
  if (!loan || loan.status === 'Paused' || roundQAR(Number(loan.principalAmount || 0)) <= 0) {
    return { status: 'skipped', reason: 'Loan is Paused or has zero principal.' };
  }
  try {
    let postDate = normalizeLoanPostingDate(loan.disbursementDate || loan.date);
    const { accounts, settings, fp: rawFp } = await ensureAccountingSetupForDate({
      dateISO: postDate,
      company: params.company,
      actor: params.actor,
    });
    let fp = rawFp;
    if (!fp || fp.fiscalYear.status !== 'Open' || fp.period.status === 'Hard-close') {
      const [fiscalYears, periods] = await Promise.all([fetchFiscalYears(), fetchPeriods()]);
      const today = getQatarTodayISO();
      const todayFp = findPeriodForDate(today, fiscalYears, periods);
      if (todayFp && todayFp.fiscalYear.status === 'Open' && todayFp.period.status !== 'Hard-close') {
        fp = todayFp;
        postDate = today;
      } else {
        const openFy = fiscalYears.find(y => y.status === 'Open');
        const openP = openFy
          ? periods.find(p => p.fiscalYearId === openFy.id && p.status === 'Open') ||
            periods.find(p => p.fiscalYearId === openFy.id && p.status !== 'Hard-close')
          : undefined;
        if (openFy && openP) {
          fp = { fiscalYear: openFy, period: openP };
          postDate = openP.endDate || today;
        }
      }
    }
    if (!fp || fp.fiscalYear.status !== 'Open' || fp.period.status === 'Hard-close') {
      return { status: 'blocked', reason: `No open accounting period available for loan ${loan.id}.` };
    }

    const [existingPostings, journals] = await Promise.all([fetchPayrollPostings(), fetchJournals(400)]);
    const { loanById } = getActivePayrollPostingsByMonth(existingPostings, journals);
    const existing = loanById.get(loan.id);
    if (existing) {
      return { status: 'already_posted', posting: existing };
    }

    const bankAccountId = resolveLoanDisbursementAccountId(loan.disbursementMode, settings);
    const posting = await postStaffLoanDisbursementToGl({
      loan,
      existingPostings,
      journals,
      accounts,
      bankAccountId,
      postingDate: postDate,
      referenceNo: `LOAN-${loan.empNo || loan.id.slice(0, 6)}`,
      fiscalYear: fp.fiscalYear,
      period: fp.period,
      settings,
      actor: params.actor,
    });
    return { status: 'posted', posting };
  } catch (err: unknown) {
    return { status: 'error', reason: err instanceof Error ? err.message : 'Unable to sync staff loan.' };
  }
}

export async function syncPendingLoanDisbursementsToAccounting(params: {
  loans: LoanRecord[];
  company?: CompanyProfile | null;
  actor: AccActor;
  accounts?: AccAccount[];
  fiscalYears?: AccFiscalYear[];
  periods?: AccPeriod[];
  settings?: AccSettings;
  existingPostings?: AccPayrollPosting[];
  journals?: AccJournalVoucher[];
}): Promise<{ posted: AccPayrollPosting[]; skipped: Array<{ id: string; reason: string }> }> {
  const posted: AccPayrollPosting[] = [];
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
  let fiscalYears = params.fiscalYears && params.fiscalYears.length > 0 ? params.fiscalYears : await fetchFiscalYears();
  let periods = params.periods && params.periods.length > 0 ? params.periods : await fetchPeriods();
  let existingPostings = params.existingPostings || (await fetchPayrollPostings());
  const journals = params.journals || (await fetchJournals(400));

  const { loanById } = getActivePayrollPostingsByMonth(existingPostings, journals);
  const openFy = fiscalYears.find(y => y.status === 'Open');
  const fallbackOpenPeriod = openFy
    ? periods.find(p => p.fiscalYearId === openFy.id && p.status === 'Open') ||
      periods.find(p => p.fiscalYearId === openFy.id && p.status !== 'Hard-close')
    : undefined;

  for (const loan of params.loans || []) {
    if (!loan || loan.status === 'Paused' || roundQAR(Number(loan.principalAmount || 0)) <= 0) continue;
    if (loanById.has(loan.id)) continue;
    let postDate = normalizeLoanPostingDate(loan.disbursementDate || loan.date);
    let fp = findPeriodForDate(postDate, fiscalYears, periods);
    if (!fp || fp.fiscalYear.status !== 'Open' || fp.period.status === 'Hard-close') {
      if (openFy && fallbackOpenPeriod) {
        fp = { fiscalYear: openFy, period: fallbackOpenPeriod };
        postDate = fallbackOpenPeriod.endDate || getQatarTodayISO();
      } else {
        const ensured = await ensureAccountingSetupForDate({
          dateISO: postDate,
          company: params.company,
          actor: params.actor,
        });
        fp = ensured.fp;
        if (fp) {
          fiscalYears = await fetchFiscalYears();
          periods = await fetchPeriods();
        }
      }
    }
    if (!fp || fp.fiscalYear.status !== 'Open' || fp.period.status === 'Hard-close') {
      skipped.push({ id: loan.id, reason: `No open period for ${postDate}` });
      continue;
    }
    try {
      const bankAccountId = resolveLoanDisbursementAccountId(loan.disbursementMode, settings);
      const p = await postStaffLoanDisbursementToGl({
        loan,
        existingPostings,
        journals,
        accounts,
        bankAccountId,
        postingDate: postDate,
        referenceNo: `LOAN-${loan.empNo || loan.id.slice(0, 6)}`,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        actor: params.actor,
      });
      posted.push(p);
      existingPostings = [p, ...existingPostings];
    } catch (err: unknown) {
      skipped.push({ id: loan.id, reason: err instanceof Error ? err.message : 'Failed to post loan' });
    }
  }

  return { posted, skipped };
}

export async function registerAndPostPrepaidHrFee(params: {
  feeCategory: 'Visa' | 'QID' | 'Ministry' | 'Medical' | 'Other';
  description: string;
  referenceNo: string;
  employee?: Employee | null;
  amountQAR: number;
  amortisationMonths?: number;
  postingDate: string;
  startMonthKey: string;
  bankAccountId: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  actor: AccActor;
}): Promise<AccPayrollPosting> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { feeCategory, description, referenceNo, employee, postingDate, startMonthKey, bankAccountId, fiscalYear, period, settings, rateSettings, actor } = params;
  const visaRule = getEffectiveVisaAmortisation(rateSettings, settings, postingDate);
  const amountQAR = roundQAR(Number(params.amountQAR || 0));
  const amortMonths = Math.min(
    60,
    Math.max(1, Math.trunc(Number(params.amortisationMonths ?? visaRule.value.defaultMonths ?? 12)))
  );
  if (amountQAR <= 0) throw new Error('Fee amount must be greater than 0 QAR.');
  if (!description.trim()) throw new Error('Enter a description for the prepaid fee.');
  if (!bankAccountId) throw new Error('Select a Bank / Cash / Petty Cash payment account.');
  if (period.status === 'Hard-close' || fiscalYear.status !== 'Open') {
    throw new Error(`Period ${period.label} is closed.`);
  }

  const mappings = resolveEffectivePayrollMappings(settings);
  await assertModuleMappingsValid({
    modules: ['payroll', 'banking'],
    settings,
    extraChecks: [
      { label: 'Prepaid HR Fee Payment Bank Account', module: 'banking', accountId: bankAccountId, expectedTypes: ['Asset'] },
    ],
  });
  const sourceId = `hrfee_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const empTag = employee ? ` — ${employee.name} (${employee.empNo})` : '';

  const postRes = await postToLedger({
    docType: 'PV',
    journalType: 'Adjusting',
    sourceType: 'HR_PREPAID_FEE',
    sourceId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: postingDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Prepaid ${feeCategory} Fee (${amortMonths} mos): ${description.trim()}${empTag}`,
    referenceNo: referenceNo.trim() || `${feeCategory.toUpperCase()}-${startMonthKey}`,
    lines: [
      {
        accountId: mappings.prepaidHrFeesAccountId,
        debitForeign: amountQAR,
        creditForeign: 0,
        description: `Prepaid ${feeCategory} fee (${amortMonths} mos) — ${description.trim()}${empTag}`,
      },
      {
        accountId: bankAccountId,
        debitForeign: 0,
        creditForeign: amountQAR,
        description: `Payment for ${feeCategory} fee — ${referenceNo.trim() || description.trim()}`,
      },
    ],
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const docId = sanitizePostingDocId('pp_fee', sourceId);
  const record: AccPayrollPosting = cleanForFirestore({
    id: docId,
    sourceType: 'HR_PREPAID_FEE',
    sourceId,
    monthKey: startMonthKey,
    startMonthKey,
    sourceLabel: `${feeCategory}: ${description.trim()}${empTag}`,
    feeCategory,
    employeeId: employee?.id,
    employeeName: employee?.name,
    empNo: employee?.empNo,
    postingDate,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    periodLabel: period.label,
    amountQAR,
    amortisationMonths: amortMonths,
    ruleVersionId: visaRule.versionId,
    bankAccountId,
    liabilityAccountId: mappings.prepaidHrFeesAccountId,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: referenceNo.trim() || undefined,
    postedBy: actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, PAYROLL_POSTINGS_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'REGISTER_HR_PREPAID_FEE',
    entityType: 'AccPayrollPosting',
    entityId: docId,
    summary: `Registered prepaid ${feeCategory} fee (${amountQAR.toFixed(2)} QAR over ${amortMonths} months) as ${postRes.journal.docNo}`,
    before: null,
    after: { feeCategory, amountQAR, amortMonths, journalDocNo: postRes.journal.docNo },
  });
  await batch.commit();
  return record;
}

export async function postPrepaidHrFeeAmortisation(params: {
  parentFee: AccPayrollPosting;
  existingAmorts: AccPayrollPosting[];
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  settings: AccSettings;
  actor: AccActor;
}): Promise<AccPayrollPosting> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { parentFee, existingAmorts, fiscalYear, period, settings, actor } = params;
  const totalMonths = Math.max(1, Number(parentFee.amortisationMonths || 12));
  if (period.status === 'Hard-close' || fiscalYear.status !== 'Open') {
    throw new Error(`Period ${period.label} is closed.`);
  }
  const doneForParent = existingAmorts.filter(a => a.parentPostingId === parentFee.id);
  if (doneForParent.some(a => a.monthKey === period.monthKey)) {
    throw new Error(`Amortisation for ${period.label} has already been posted for "${parentFee.sourceLabel}".`);
  }
  const alreadyAmortised = roundQAR(doneForParent.reduce((s, a) => s + a.amountQAR, 0));
  const remaining = roundQAR(parentFee.amountQAR - alreadyAmortised);
  if (remaining <= 0.005) {
    throw new Error('This prepaid HR fee is already fully amortised.');
  }

  const slice = roundQAR(parentFee.amountQAR / totalMonths);
  const sliceNo = doneForParent.length + 1;
  const chargeQAR = sliceNo >= totalMonths ? remaining : Math.min(remaining, slice);
  const mappings = resolveEffectivePayrollMappings(settings);
  await assertModuleMappingsValid({
    modules: ['payroll'],
    settings,
  });
  const sourceId = `${parentFee.sourceId}_${period.monthKey}`;

  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Adjusting',
    sourceType: 'HR_PREPAID_AMORT',
    sourceId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: period.endDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Prepaid ${parentFee.feeCategory || 'HR'} Fee Amortisation (${period.label}) — ${parentFee.sourceLabel} [${sliceNo}/${totalMonths}]`,
    referenceNo: `${parentFee.journalDocNo}/${period.monthKey}`,
    lines: [
      {
        accountId: mappings.hrFeesExpenseAccountId,
        debitForeign: chargeQAR,
        creditForeign: 0,
        description: `Monthly amortisation (${sliceNo}/${totalMonths}) — ${parentFee.sourceLabel}`,
      },
      {
        accountId: mappings.prepaidHrFeesAccountId,
        debitForeign: 0,
        creditForeign: chargeQAR,
        description: `Release prepaid ${parentFee.feeCategory || 'HR'} fee — ${period.label}`,
      },
    ],
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const docId = sanitizePostingDocId('pp_fam', sourceId);
  const record: AccPayrollPosting = cleanForFirestore({
    id: docId,
    sourceType: 'HR_PREPAID_AMORT',
    sourceId,
    parentPostingId: parentFee.id,
    monthKey: period.monthKey,
    feeCategory: parentFee.feeCategory,
    employeeId: parentFee.employeeId,
    employeeName: parentFee.employeeName,
    sourceLabel: `${parentFee.sourceLabel} (${sliceNo}/${totalMonths})`,
    postingDate: period.endDate,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    periodLabel: period.label,
    amountQAR: chargeQAR,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    postedBy: actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, PAYROLL_POSTINGS_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_HR_PREPAID_AMORT',
    entityType: 'AccPayrollPosting',
    entityId: docId,
    summary: `Amortised ${chargeQAR.toFixed(2)} QAR for ${parentFee.sourceLabel} (${period.label}) as ${postRes.journal.docNo}`,
    before: null,
    after: { parentPostingId: parentFee.id, monthKey: period.monthKey, chargeQAR, journalDocNo: postRes.journal.docNo },
  });
  await batch.commit();
  return record;
}

// ============================================================================
// 6. PAYROLL & EOSB VS GL RECONCILIATION + CSV EXPORTS
// ============================================================================

export function computePayrollReconciliation(params: {
  approvalsMap: Record<string, MonthlyPayrollApproval>;
  employees: Employee[];
  loans: LoanRecord[];
  finalSettlements: FinalSettlementRecord[];
  separationRequests?: SeparationRequest[];
  postings: AccPayrollPosting[];
  accounts: AccAccount[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
  asOfDateISO: string;
  companyProfile?: CompanyProfile | null;
  gratuityPolicy?: Parameters<typeof calculateEOSBLiabilityDetails>[4];
}): AccPayrollReconciliation {
  const { approvalsMap, employees, loans, finalSettlements, separationRequests, postings, accounts, balances, journals, settings, asOfDateISO, companyProfile, gratuityPolicy } = params;
  const mappings = resolveEffectivePayrollMappings(settings);
  const approvedList = getLockedApprovedPayrolls(approvalsMap);

  const { prByMonth, payByMonth } = getActivePayrollPostingsByMonth(postings, journals);

  const months: AccPayrollReconMonthRow[] = approvedList.map(({ periodKey, monthKey, approval }) => {
    const preview = buildPayrollJournalPreview({ periodKey, approval, employees, mappings, accounts });
    const hrGrossQAR = roundQAR(Number(approval.lockedSnapshot?.totals?.grossPool ?? preview.totalGrossQAR));
    const hrDeductionsQAR = roundQAR(Number(approval.lockedSnapshot?.totals?.deductionsPool ?? roundQAR(preview.totalOtherDeductionsQAR + preview.totalLoanRecoveriesQAR)));
    const hrNetQAR = roundQAR(Number(approval.lockedSnapshot?.totals?.netPool ?? preview.totalNetPayableQAR));

    const pr = prByMonth.get(monthKey);
    const pay = payByMonth.get(monthKey);
    const postedGrossQAR = pr ? roundQAR(Number(pr.grossQAR || 0)) : 0;
    const postedNetQAR = pr ? roundQAR(Number(pr.amountQAR || 0)) : 0;
    const paidSifQAR = pay ? roundQAR(Number(pay.amountQAR || 0)) : 0;
    const postingVarianceQAR = roundQAR(hrNetQAR - postedNetQAR);
    const unpaidNetQAR = roundQAR(postedNetQAR - paidSifQAR);

    let status: AccPayrollReconMonthRow['status'] = 'Unposted';
    if (pr && Math.abs(postingVarianceQAR) > 0.05) {
      status = 'Variance';
    } else if (pr && pay && Math.abs(unpaidNetQAR) <= 0.05) {
      status = 'Posted & Paid';
    } else if (pr) {
      status = 'Posted - Unpaid';
    }

    return {
      periodKey,
      monthKey,
      monthLabel: formatMonthKeyLabel(monthKey),
      staffCount: preview.staffCount,
      hrGrossQAR,
      hrDeductionsQAR,
      hrNetQAR,
      postedGrossQAR,
      postedNetQAR,
      paidSifQAR,
      postingVarianceQAR,
      unpaidNetQAR,
      prJournalId: pr?.journalId,
      prJournalDocNo: pr?.journalDocNo,
      payJournalId: pay?.journalId,
      payJournalDocNo: pay?.journalDocNo,
      sifReference: pay?.sifReference,
      status,
    };
  });

  const totalHrGrossQAR = roundQAR(months.reduce((s, m) => s + m.hrGrossQAR, 0));
  const totalHrNetQAR = roundQAR(months.reduce((s, m) => s + m.hrNetQAR, 0));
  const totalPostedNetQAR = roundQAR(months.reduce((s, m) => s + m.postedNetQAR, 0));
  const totalPaidSifQAR = roundQAR(months.reduce((s, m) => s + m.paidSifQAR, 0));
  const totalUnpaidNetQAR = roundQAR(totalPostedNetQAR - totalPaidSifQAR);

  const glSalariesPayableQAR = computeAccountBalanceNormal({
    accountId: mappings.salariesPayableAccountId,
    accounts,
    balances,
    journals,
    asOfDate: asOfDateISO,
  });
  const glWpsPayableQAR =
    mappings.wpsPayableAccountId === mappings.salariesPayableAccountId
      ? 0
      : computeAccountBalanceNormal({
          accountId: mappings.wpsPayableAccountId,
          accounts,
          balances,
          journals,
          asOfDate: asOfDateISO,
        });
  const glCombinedPayrollPayableQAR = roundQAR(glSalariesPayableQAR + glWpsPayableQAR);

  const eosb = computeEosbLiabilityReport({
    employees,
    finalSettlements,
    separationRequests,
    asOfDateISO,
    companyProfile,
    gratuityPolicy,
    accounts,
    balances,
    journals,
    settings,
  });

  const hrActiveLoansRemainingQAR = roundQAR(
    (loans || [])
      .filter(l => l.status === 'Active' || l.status === 'Paused')
      .reduce((s, l) => s + Math.max(0, Number(l.remainingBalance || 0)), 0)
  );
  const glStaffLoansBalanceQAR = computeAccountBalanceNormal({
    accountId: mappings.staffLoansAccountId,
    accounts,
    balances,
    journals,
    asOfDate: asOfDateISO,
  });

  const glLeaveTicketProvisionQAR = computeAccountBalanceNormal({
    accountId: mappings.leaveTicketProvisionAccountId,
    accounts,
    balances,
    journals,
    asOfDate: asOfDateISO,
  });

  const glPrepaidHrFeesBalanceQAR = computeAccountBalanceNormal({
    accountId: mappings.prepaidHrFeesAccountId,
    accounts,
    balances,
    journals,
    asOfDate: asOfDateISO,
  });

  return {
    asOfDate: asOfDateISO,
    months,
    totalHrGrossQAR,
    totalHrNetQAR,
    totalPostedNetQAR,
    totalPaidSifQAR,
    totalUnpaidNetQAR,
    glSalariesPayableQAR,
    glWpsPayableQAR,
    glCombinedPayrollPayableQAR,
    payableReconVarianceQAR: roundQAR(totalUnpaidNetQAR - glCombinedPayrollPayableQAR),
    eosbComputedQAR: eosb.totalComputedLiabilityQAR,
    eosbGlProvisionQAR: eosb.glProvisionBalanceQAR,
    eosbVarianceQAR: eosb.movementDeltaQAR,
    hrActiveLoansRemainingQAR,
    glStaffLoansBalanceQAR,
    staffLoansVarianceQAR: roundQAR(hrActiveLoansRemainingQAR - glStaffLoansBalanceQAR),
    glLeaveTicketProvisionQAR,
    glPrepaidHrFeesBalanceQAR,
  };
}

export function buildPayrollReconCsv(recon: AccPayrollReconciliation): string {
  const headers = [
    'Month',
    'Staff Count',
    'HR Locked Gross (QAR)',
    'HR Locked Deductions (QAR)',
    'HR Locked Net (QAR)',
    'GL Posted PR Net (QAR)',
    'PR Voucher',
    'Posting Variance (QAR)',
    'GL Paid SIF (QAR)',
    'PV Voucher',
    'SIF Reference',
    'Unpaid Net (QAR)',
    'Status',
  ];
  const rows = recon.months.map(m => [
    m.monthLabel,
    m.staffCount,
    m.hrGrossQAR.toFixed(2),
    m.hrDeductionsQAR.toFixed(2),
    m.hrNetQAR.toFixed(2),
    m.postedNetQAR.toFixed(2),
    m.prJournalDocNo || '',
    m.postingVarianceQAR.toFixed(2),
    m.paidSifQAR.toFixed(2),
    m.payJournalDocNo || '',
    m.sifReference || '',
    m.unpaidNetQAR.toFixed(2),
    m.status,
  ]);
  rows.push([]);
  rows.push(['SUMMARY CONTROL BALANCES AS OF', formatDDMMYYYY(recon.asOfDate)]);
  rows.push(['Salaries & WPS Payable (GL Combined)', '', '', '', '', recon.glCombinedPayrollPayableQAR.toFixed(2), '', 'Unpaid Net vs GL Variance', recon.payableReconVarianceQAR.toFixed(2)]);
  rows.push(['EOSB Computed Liability vs GL Provision', '', '', '', recon.eosbComputedQAR.toFixed(2), recon.eosbGlProvisionQAR.toFixed(2), '', 'Delta (QAR)', recon.eosbVarianceQAR.toFixed(2)]);
  rows.push(['Staff Loans Active Remaining vs GL 1131', '', '', '', recon.hrActiveLoansRemainingQAR.toFixed(2), recon.glStaffLoansBalanceQAR.toFixed(2), '', 'Variance (QAR)', recon.staffLoansVarianceQAR.toFixed(2)]);
  rows.push(['Leave & Air-Ticket Provision (GL)', '', '', '', '', recon.glLeaveTicketProvisionQAR.toFixed(2)]);
  rows.push(['Prepaid Visa / QID / Ministry Fees (GL)', '', '', '', '', recon.glPrepaidHrFeesBalanceQAR.toFixed(2)]);

  return [
    headers.map(h => sanitizeCsvCell(h, true)).join(','),
    ...rows.map(r => r.map(c => sanitizeCsvCell(c, false)).join(',')),
  ].join('\r\n');
}

export function buildEosbReportCsv(report: AccEosbReport): string {
  const headers = [
    'Emp No',
    'Employee Name',
    'Department',
    'DOJ',
    'Basic Salary (QAR)',
    'Service Period',
    'Completed Years',
    'Gratuity Days',
    'Computed EOSB (QAR)',
    'Eligible',
    'Notes',
  ];
  const rows = report.rows.map(r => [
    r.empNo,
    r.employeeName,
    r.department,
    formatDDMMYYYY(r.doj),
    r.basicSalaryQAR.toFixed(2),
    r.serviceYearsFormatted,
    r.completedYears,
    r.gratuityDays.toFixed(2),
    r.totalGratuityQAR.toFixed(2),
    r.isEligible ? 'Yes' : 'No',
    r.ineligibilityReason || '',
  ]);
  rows.push([]);
  rows.push(['As of Date', formatDDMMYYYY(report.asOfDate), 'Computed Total', report.totalComputedLiabilityQAR.toFixed(2), 'GL Provision', report.glProvisionBalanceQAR.toFixed(2), 'Movement Delta', report.movementDeltaQAR.toFixed(2)]);

  return [
    headers.map(h => sanitizeCsvCell(h, true)).join(','),
    ...rows.map(r => r.map(c => sanitizeCsvCell(c, false)).join(',')),
  ].join('\r\n');
}
