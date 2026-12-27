import { collection, doc, getDoc, getDocs, limit, orderBy, query, writeBatch } from 'firebase/firestore';
import { auth, cleanForFirestore, db, handleFirestoreError, isFirestoreQuotaExhausted, OperationType } from '../../firebase';
import { ApproverRef, CompanyProfile, Vendor } from '../../types';
import { getQatarTodayISO, roundQAR, sanitizeCsvCell } from '../../utils/qatarDateMoney';
import { addAuditLogToBatch } from './accountingAuditService';
import {
  AccAccount,
  AccActor,
  AccApPayment,
  AccAssetDepreciationRun,
  AccBalance,
  AccComplianceDeadline,
  AccFiscalYear,
  AccJournalVoucher,
  AccPayrollPosting,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  AccTaxAdjustmentItem,
  AccTaxComputation,
  AccTaxRuleType,
  AccTaxSettings,
  AccVatCode,
  AccVatEntry,
  AccVendorProfile,
  AccWhtCategory,
  AccWhtRemittance,
  formatDDMMYYYY,
} from './accountingTypes';
import { assertModuleMappingsValid } from './mappingHealthService';
import { computeAccountBalanceNormal, formatMonthKeyLabel, sanitizePostingDocId } from './payrollAccountingService';
import { JournalLineInput, postToLedger } from './postingEngine';
import {
  getEffectiveCitRule,
  getEffectiveFilingDeadlines,
  getEffectiveLossCarryForwardRule,
  getEffectivePillarTwoRule,
  getEffectiveVatRule,
  getEffectiveWhtCategories,
  getEffectiveWhtRate,
} from './rateRulesService';

const TAX_COMPUTATIONS_COL = 'acc_tax_computations';
const WHT_REMITTANCES_COL = 'acc_wht_remittances';
const VAT_ENTRIES_COL = 'acc_vat_entries';

export const TAX_ADVISORY_NOTE =
  'Advisory: All tax rates, ownership exemptions, depreciation pool rates, VAT codes, and filing deadlines must be confirmed with your auditor or the General Tax Authority (GTA) prior to filing or payment.';

// ============================================================================
// 1. DATE & EFFECTIVE-DATED RATE HELPERS
// ============================================================================

export function addMonthsClampedISO(dateISO: string, monthsToAdd: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateISO || '').slice(0, 10));
  if (!m) return getQatarTodayISO();
  const yr = Number(m[1]);
  const mo0 = Number(m[2]) - 1 + Math.trunc(monthsToAdd);
  const day = Number(m[3]);
  const targetYr = yr + Math.floor(mo0 / 12);
  const targetMo = ((mo0 % 12) + 12) % 12; // 0..11
  const lastDay = new Date(Date.UTC(targetYr, targetMo + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDay);
  return `${targetYr}-${String(targetMo + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function nextMonthDueISO(monthKey: string, dueDay: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(String(monthKey || '').trim());
  if (!m) return getQatarTodayISO();
  const yr = Number(m[1]);
  const mo = Number(m[2]); // 1..12 -> next month 0-based index is mo
  const targetYr = yr + Math.floor(mo / 12);
  const targetMo = mo % 12;
  const lastDay = new Date(Date.UTC(targetYr, targetMo + 1, 0)).getUTCDate();
  const clampedDay = Math.min(Math.max(1, Math.trunc(dueDay || 1)), lastDay);
  return `${targetYr}-${String(targetMo + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function daysBetweenISO(fromISO: string, toISO: string): number {
  const a = Date.parse(`${String(fromISO).slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${String(toISO).slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

export function resolveEffectiveTaxRate(params: {
  taxSettings: AccTaxSettings;
  taxType: AccTaxRuleType;
  asOfDateISO: string;
  code?: string;
  rateSettings?: AccRateSettings | null;
}): { ratePct: number; effectiveFrom: string; ruleLabel: string; versionId?: string } {
  const { taxSettings, taxType, asOfDateISO, code, rateSettings } = params;
  const refDate = String(asOfDateISO || getQatarTodayISO()).slice(0, 10);
  const fallbackSettings = { taxSettings } as AccSettings;

  if (rateSettings) {
    if (taxType === 'CIT') {
      const cit = getEffectiveCitRule(rateSettings, fallbackSettings, refDate);
      return { ratePct: cit.value.ratePct, effectiveFrom: cit.effectiveFrom, ruleLabel: cit.label, versionId: cit.versionId };
    }
    if (taxType === 'WHT') {
      const wht = getEffectiveWhtRate(rateSettings, fallbackSettings, code, refDate);
      return { ratePct: wht.ratePct, effectiveFrom: wht.effectiveFrom, ruleLabel: wht.label, versionId: wht.versionId };
    }
    if (taxType === 'PILLAR_TWO') {
      const p2 = getEffectivePillarTwoRule(rateSettings, fallbackSettings, refDate);
      return { ratePct: p2.value.minRatePct, effectiveFrom: p2.effectiveFrom, ruleLabel: p2.label, versionId: p2.versionId };
    }
    const vat = getEffectiveVatRule(rateSettings, fallbackSettings, refDate);
    return { ratePct: vat.value.ratePct, effectiveFrom: vat.effectiveFrom, ruleLabel: vat.label, versionId: vat.versionId };
  }

  const schedule = (taxSettings.rateSchedule || [])
    .filter(
      r =>
        r.active &&
        r.taxType === taxType &&
        (!code || r.code === code) &&
        r.effectiveFrom <= refDate &&
        (!r.effectiveTo || r.effectiveTo >= refDate)
    )
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));

  if (schedule.length > 0) {
    return {
      ratePct: Math.max(0, Number(schedule[0].ratePct) || 0),
      effectiveFrom: schedule[0].effectiveFrom,
      ruleLabel: schedule[0].label,
    };
  }

  if (taxType === 'CIT') {
    const cit = getEffectiveCitRule(null, fallbackSettings, refDate);
    return { ratePct: cit.value.ratePct, effectiveFrom: cit.effectiveFrom, ruleLabel: cit.label, versionId: cit.versionId };
  }
  if (taxType === 'WHT') {
    const wht = getEffectiveWhtRate(null, fallbackSettings, code, refDate);
    return { ratePct: wht.ratePct, effectiveFrom: wht.effectiveFrom, ruleLabel: wht.label, versionId: wht.versionId };
  }
  if (taxType === 'PILLAR_TWO') {
    const p2 = getEffectivePillarTwoRule(null, fallbackSettings, refDate);
    return { ratePct: p2.value.minRatePct, effectiveFrom: p2.effectiveFrom, ruleLabel: p2.label, versionId: p2.versionId };
  }
  const vat = getEffectiveVatRule(null, fallbackSettings, refDate);
  return { ratePct: vat.value.ratePct, effectiveFrom: vat.effectiveFrom, ruleLabel: vat.label, versionId: vat.versionId };
}

// ============================================================================
// 2. FIRESTORE READS (BOUNDED QUERIES)
// ============================================================================

export async function fetchTaxComputations(): Promise<AccTaxComputation[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const q = query(collection(db, TAX_COMPUTATIONS_COL), orderBy('periodEndDate', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as AccTaxComputation);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, TAX_COMPUTATIONS_COL);
    throw err;
  }
}

export async function fetchWhtRemittances(): Promise<AccWhtRemittance[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const q = query(collection(db, WHT_REMITTANCES_COL), orderBy('paymentDate', 'desc'), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as AccWhtRemittance);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, WHT_REMITTANCES_COL);
    throw err;
  }
}

export async function fetchVatEntries(): Promise<AccVatEntry[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const q = query(collection(db, VAT_ENTRIES_COL), orderBy('entryDate', 'desc'), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as AccVatEntry);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, VAT_ENTRIES_COL);
    throw err;
  }
}

// ============================================================================
// 3. CORPORATE INCOME TAX (LAW 24/2018) COMPUTATION & PROVISION POSTING
// ============================================================================

export function computeAccountingProfitFromLedger(params: {
  fiscalYear: AccFiscalYear;
  accounts: AccAccount[];
  journals: AccJournalVoucher[];
  incomeTaxExpenseAccountId: string;
}): {
  revenueTotalQAR: number;
  cogsTotalQAR: number;
  opexTotalQAR: number;
  financeOtherNetQAR: number;
  accountingProfitQAR: number;
} {
  const { fiscalYear, accounts, journals, incomeTaxExpenseAccountId } = params;
  const accMap = new Map(accounts.map(a => [a.id, a]));
  let revenue = 0;
  let cogs = 0;
  let opex = 0;
  let financeOtherNet = 0;

  journals
    .filter(
      j =>
        j.fiscalYearId === fiscalYear.id &&
        (j.status === 'Posted' || j.status === 'Reversed') &&
        j.journalType !== 'Closing' &&
        j.sourceType !== 'CIT_PROVISION'
    )
    .forEach(j => {
      j.lines.forEach(line => {
        if (line.accountId === incomeTaxExpenseAccountId) return;
        const acc = accMap.get(line.accountId);
        if (!acc) return;
        const dr = Number(line.debitQAR || 0);
        const cr = Number(line.creditQAR || 0);
        if (acc.type === 'Revenue') {
          revenue = roundQAR(revenue + (cr - dr));
        } else if (acc.type === 'COGS') {
          cogs = roundQAR(cogs + (dr - cr));
        } else if (acc.type === 'OperatingExpense') {
          opex = roundQAR(opex + (dr - cr));
        } else if (acc.type === 'FinanceOther') {
          financeOtherNet = roundQAR(financeOtherNet + (cr - dr));
        }
      });
    });

  const accountingProfitQAR = roundQAR(revenue - cogs - opex + financeOtherNet);
  return {
    revenueTotalQAR: revenue,
    cogsTotalQAR: cogs,
    opexTotalQAR: opex,
    financeOtherNetQAR: financeOtherNet,
    accountingProfitQAR,
  };
}

export function computeFiscalYearDepreciationTotals(
  fiscalYearId: string,
  depreciationRuns: AccAssetDepreciationRun[]
): { bookDepreciationQAR: number; taxDepreciationQAR: number; runCount: number } {
  const rel = (depreciationRuns || []).filter(r => r.fiscalYearId === fiscalYearId);
  return {
    bookDepreciationQAR: roundQAR(rel.reduce((s, r) => s + Number(r.totalDepreciationQAR || 0), 0)),
    taxDepreciationQAR: roundQAR(rel.reduce((s, r) => s + Number(r.totalTaxDepreciationQAR || 0), 0)),
    runCount: rel.length,
  };
}

export function recalculateCitComputation(params: {
  fiscalYear: AccFiscalYear;
  base: {
    revenueTotalQAR: number;
    cogsTotalQAR: number;
    opexTotalQAR: number;
    financeOtherNetQAR: number;
    accountingProfitQAR: number;
  };
  nonDeductibleItems: AccTaxAdjustmentItem[];
  exemptIncomeItems: AccTaxAdjustmentItem[];
  bookDepreciationQAR: number;
  taxDepreciationQAR: number;
  useManualDepreciation: boolean;
  lossCarryForwardAvailableQAR: number;
  qatariGccOwnershipPct: number;
  citRatePct: number;
  citRateEffectiveFrom: string;
  pillarTwoEnabled: boolean;
  pillarTwoMinRatePct: number;
  manualPillarTwoTopUpQAR?: number | null;
  pillarTwoReturnRef?: string;
  citFilingMonthsAfterYearEnd: number;
  rateSettings?: AccRateSettings | null;
  ruleVersionId?: string;
  lossCarryForwardMaxYears?: number;
  existing?: AccTaxComputation | null;
  actor: AccActor;
  notes?: string;
}): AccTaxComputation {
  const { fiscalYear, base, existing, actor } = params;
  const nonDeductibleTotalQAR = roundQAR(
    params.nonDeductibleItems.reduce((s, i) => s + Math.max(0, Number(i.amountQAR || 0)), 0)
  );
  const exemptIncomeTotalQAR = roundQAR(
    params.exemptIncomeItems.reduce((s, i) => s + Math.max(0, Number(i.amountQAR || 0)), 0)
  );
  const bookDep = roundQAR(Math.max(0, Number(params.bookDepreciationQAR || 0)));
  const taxDep = roundQAR(Math.max(0, Number(params.taxDepreciationQAR || 0)));
  // Excess book depreciation over tax depreciation is added back (+); excess tax depr reduces taxable profit (-)
  const depreciationDiffQAR = roundQAR(bookDep - taxDep);

  const adjustedProfitBeforeLossQAR = roundQAR(
    base.accountingProfitQAR + nonDeductibleTotalQAR - exemptIncomeTotalQAR + depreciationDiffQAR
  );

  const lcfRule = getEffectiveLossCarryForwardRule(params.rateSettings, fiscalYear.endDate);
  const lossCarryForwardMaxYears =
    params.lossCarryForwardMaxYears !== undefined
      ? params.lossCarryForwardMaxYears
      : lcfRule.value.maxYears;
  const citRule = getEffectiveCitRule(params.rateSettings, undefined, fiscalYear.endDate);
  const resolvedRuleVersionId = params.ruleVersionId || citRule.versionId;

  const lcfAvail = roundQAR(Math.max(0, Number(params.lossCarryForwardAvailableQAR || 0)));
  const lossCarryForwardUtilisedQAR =
    adjustedProfitBeforeLossQAR > 0 ? roundQAR(Math.min(adjustedProfitBeforeLossQAR, lcfAvail)) : 0;
  const currentYearNewLoss = adjustedProfitBeforeLossQAR < 0 ? roundQAR(-adjustedProfitBeforeLossQAR) : 0;
  const lossCarryForwardClosingQAR = roundQAR(lcfAvail - lossCarryForwardUtilisedQAR + currentYearNewLoss);

  const netTaxableIncomeQAR = Math.max(0, roundQAR(adjustedProfitBeforeLossQAR - lossCarryForwardUtilisedQAR));
  const qatariPct = Math.min(100, Math.max(0, roundQAR(Number(params.qatariGccOwnershipPct || 0))));
  const foreignPct = roundQAR(100 - qatariPct);
  const exemptQatariShareQAR = roundQAR(netTaxableIncomeQAR * (qatariPct / 100));
  const taxableForeignShareQAR = roundQAR(netTaxableIncomeQAR - exemptQatariShareQAR);

  const citRatePct = Math.min(100, Math.max(0, Number(params.citRatePct || 0)));
  const currentCitTaxQAR = roundQAR(taxableForeignShareQAR * (citRatePct / 100));

  const pillarTwoMinRatePct = Math.min(100, Math.max(0, Number(params.pillarTwoMinRatePct || 15)));
  const pillarTwoEffectiveRatePct = 0;

  // Pillar Two top-up tax is NEVER calculated automatically — manual entry only based on tax adviser filings.
  let pillarTwoTopUpTaxQAR = 0;
  if (params.pillarTwoEnabled) {
    const manualVal =
      params.manualPillarTwoTopUpQAR !== undefined && params.manualPillarTwoTopUpQAR !== null
        ? Number(params.manualPillarTwoTopUpQAR)
        : Number(existing?.pillarTwoTopUpTaxQAR || 0);
    if (Number.isFinite(manualVal) && manualVal > 0) {
      pillarTwoTopUpTaxQAR = roundQAR(manualVal);
    }
  }

  const totalTaxProvisionQAR = roundQAR(currentCitTaxQAR + pillarTwoTopUpTaxQAR);
  const filingMonths = Math.max(1, Math.trunc(params.citFilingMonthsAfterYearEnd || 4));
  const filingDueDate = addMonthsClampedISO(fiscalYear.endDate, filingMonths);

  return {
    id: existing?.id || sanitizePostingDocId('cit', fiscalYear.id),
    fiscalYearId: fiscalYear.id,
    fiscalYearCode: fiscalYear.code,
    periodStartDate: fiscalYear.startDate,
    periodEndDate: fiscalYear.endDate,
    filingDueDate,
    revenueTotalQAR: base.revenueTotalQAR,
    cogsTotalQAR: base.cogsTotalQAR,
    opexTotalQAR: base.opexTotalQAR,
    financeOtherNetQAR: base.financeOtherNetQAR,
    accountingProfitQAR: base.accountingProfitQAR,
    nonDeductibleItems: params.nonDeductibleItems,
    nonDeductibleTotalQAR,
    exemptIncomeItems: params.exemptIncomeItems,
    exemptIncomeTotalQAR,
    bookDepreciationQAR: bookDep,
    taxDepreciationQAR: taxDep,
    depreciationDiffQAR,
    useManualDepreciation: params.useManualDepreciation,
    adjustedProfitBeforeLossQAR,
    lossCarryForwardAvailableQAR: lcfAvail,
    lossCarryForwardUtilisedQAR,
    lossCarryForwardClosingQAR,
    netTaxableIncomeQAR,
    qatariGccOwnershipPct: qatariPct,
    foreignOwnershipPct: foreignPct,
    exemptQatariShareQAR,
    taxableForeignShareQAR,
    citRatePct,
    citRateEffectiveFrom: params.citRateEffectiveFrom,
    ratePctApplied: citRatePct,
    ruleVersionId: resolvedRuleVersionId,
    lossCarryForwardMaxYears,
    currentCitTaxQAR,
    pillarTwoEnabled: params.pillarTwoEnabled,
    pillarTwoMinRatePct,
    pillarTwoEffectiveRatePct,
    pillarTwoTopUpTaxQAR,
    pillarTwoReturnRef:
      params.pillarTwoReturnRef !== undefined
        ? params.pillarTwoReturnRef.trim() || undefined
        : existing?.pillarTwoReturnRef,
    totalTaxProvisionQAR,
    status: existing?.status || 'Draft',
    makerId: existing?.makerId || actor.userId,
    makerName: existing?.makerName || actor.userName,
    submittedById: existing?.submittedById,
    submittedByName: existing?.submittedByName,
    submittedAt: existing?.submittedAt,
    assignedChecker: existing?.assignedChecker ?? null,
    approvedById: existing?.approvedById,
    approvedByName: existing?.approvedByName,
    approvedAt: existing?.approvedAt,
    postingPeriodId: existing?.postingPeriodId,
    postingDate: existing?.postingDate,
    journalId: existing?.journalId,
    journalDocNo: existing?.journalDocNo,
    notes: params.notes,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.userName,
  };
}

export async function saveTaxComputationDraft(
  computation: AccTaxComputation,
  actor: AccActor
): Promise<AccTaxComputation> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  const ref = doc(db, TAX_COMPUTATIONS_COL, computation.id);
  const snap = await getDoc(ref);
  if (snap.exists() && (snap.data() as AccTaxComputation).status === 'Posted') {
    throw new Error(`Tax computation ${computation.fiscalYearCode} is already Posted and immutable.`);
  }
  const authUid = auth.currentUser?.uid || '';
  const clean: AccTaxComputation = cleanForFirestore({
    ...computation,
    status: 'Draft',
    makerId: actor.userId,
    makerUid: authUid,
    makerName: actor.userName,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.userName,
  });
  const batch = writeBatch(db);
  batch.set(ref, clean);
  addAuditLogToBatch(batch, {
    actor,
    action: 'SAVE_CIT_COMPUTATION_DRAFT',
    entityType: 'AccTaxComputation',
    entityId: clean.id,
    summary: `Saved draft CIT computation for ${clean.fiscalYearCode} (Provision: ${clean.totalTaxProvisionQAR.toFixed(2)} QAR)`,
    before: snap.exists() ? { totalTaxProvisionQAR: (snap.data() as AccTaxComputation).totalTaxProvisionQAR } : null,
    after: {
      accountingProfitQAR: clean.accountingProfitQAR,
      netTaxableIncomeQAR: clean.netTaxableIncomeQAR,
      foreignOwnershipPct: clean.foreignOwnershipPct,
      totalTaxProvisionQAR: clean.totalTaxProvisionQAR,
    },
  });
  await batch.commit();
  return clean;
}

export async function submitTaxComputationForApproval(
  computation: AccTaxComputation,
  checker: ApproverRef | null,
  actor: AccActor
): Promise<AccTaxComputation> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  if (checker?.employeeId && checker.employeeId === actor.userId) {
    throw new Error('Maker and checker must be different people.');
  }
  const ref = doc(db, TAX_COMPUTATIONS_COL, computation.id);
  const snap = await getDoc(ref);
  if (snap.exists() && (snap.data() as AccTaxComputation).status === 'Posted') {
    throw new Error('This tax computation is already Posted and immutable.');
  }
  const now = new Date().toISOString();
  const authUid = auth.currentUser?.uid || '';
  const updated: AccTaxComputation = cleanForFirestore({
    ...computation,
    status: 'Pending Approval',
    makerId: actor.userId,
    makerUid: authUid,
    makerName: actor.userName,
    submittedById: actor.userId,
    submittedByUid: authUid,
    submittedByName: actor.userName,
    submittedAt: now,
    assignedChecker: checker || null,
    updatedAt: now,
    updatedBy: actor.userName,
  });
  const batch = writeBatch(db);
  batch.set(ref, updated);
  addAuditLogToBatch(batch, {
    actor,
    action: 'SUBMIT_CIT_COMPUTATION',
    entityType: 'AccTaxComputation',
    entityId: updated.id,
    summary: `Submitted ${updated.fiscalYearCode} CIT computation (${updated.totalTaxProvisionQAR.toFixed(2)} QAR) for checker approval`,
    before: null,
    after: { checkerName: checker?.name || 'Any Authorised Checker', totalTaxProvisionQAR: updated.totalTaxProvisionQAR },
  });
  await batch.commit();
  return updated;
}

export async function rejectTaxComputationToDraft(
  computation: AccTaxComputation,
  reason: string,
  actor: AccActor
): Promise<AccTaxComputation> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  if (computation.status !== 'Pending Approval') {
    throw new Error('Only computations pending approval can be returned to Draft.');
  }
  const authUid = auth.currentUser?.uid || '';
  if (
    (computation.submittedById && computation.submittedById === actor.userId) ||
    (authUid && computation.submittedByUid && computation.submittedByUid === authUid)
  ) {
    throw new Error('Maker and checker must be different people.');
  }
  const clean: AccTaxComputation = cleanForFirestore({
    ...computation,
    status: 'Draft',
    notes: reason.trim() ? `Returned by ${actor.userName}: ${reason.trim()}` : computation.notes,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.userName,
  });
  const batch = writeBatch(db);
  batch.set(doc(db, TAX_COMPUTATIONS_COL, clean.id), clean);
  addAuditLogToBatch(batch, {
    actor,
    action: 'REJECT_CIT_COMPUTATION',
    entityType: 'AccTaxComputation',
    entityId: clean.id,
    summary: `Returned ${clean.fiscalYearCode} CIT computation to Draft: ${reason.trim() || 'Revisions requested'}`,
    before: { status: 'Pending Approval' },
    after: { status: 'Draft' },
  });
  await batch.commit();
  return clean;
}

export async function postTaxComputationProvision(params: {
  computation: AccTaxComputation;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  postingDate: string;
  settings: AccSettings;
  actor: AccActor;
}): Promise<AccTaxComputation> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  const { computation, fiscalYear, period, postingDate, settings, actor } = params;
  const ref = doc(db, TAX_COMPUTATIONS_COL, computation.id);
  const snap = await getDoc(ref);
  if (snap.exists() && (snap.data() as AccTaxComputation).status === 'Posted') {
    throw new Error(`Tax provision for ${fiscalYear.code} has already been posted and cannot be modified.`);
  }
  const authUid = auth.currentUser?.uid || '';
  const isSameSubmitter = Boolean(
    computation.status === 'Pending Approval' &&
    ((computation.submittedById && computation.submittedById === actor.userId) ||
      (authUid && computation.submittedByUid && computation.submittedByUid === authUid))
  );
  const canOwnerSelfApprove = Boolean(
    settings.approvalThresholds.allowOwnerSelfApproval === true &&
    (actor.role === 'Super Admin' || actor.role === 'General Manager')
  );
  if (isSameSubmitter && !canOwnerSelfApprove) {
    throw new Error('Maker and checker must be different people. Another authorised approver must post this submitted tax computation.');
  }
  const isSelfApproved = isSameSubmitter && canOwnerSelfApprove;
  if (period.status === 'Hard-close' || fiscalYear.status !== 'Open') {
    throw new Error(`Target period ${period.label} is Hard-closed or fiscal year ${fiscalYear.code} is not Open.`);
  }

  const expenseAccId = settings.taxSettings.incomeTaxExpenseAccountId || 'acc_7117';
  const payableAccId = settings.defaultMappings.incomeTaxPayableAccountId || 'acc_2132';
  const totalTax = roundQAR(Math.max(0, Number(computation.totalTaxProvisionQAR || 0)));

  if (totalTax >= 0.01) {
    await assertModuleMappingsValid({
      modules: ['tax'],
      settings,
    });
  }

  let journalId = 'NIL_RETURN';
  let journalDocNo = `CIT-NIL-${fiscalYear.code}`;

  if (totalTax >= 0.01) {
    const lines: JournalLineInput[] = [];
    if (computation.currentCitTaxQAR > 0) {
      lines.push({
        accountId: expenseAccId,
        debitForeign: computation.currentCitTaxQAR,
        creditForeign: 0,
        description: `Corporate Income Tax ${fiscalYear.code} (${computation.citRatePct}% on ${computation.foreignOwnershipPct}% foreign taxable share)`,
      });
    }
    if (computation.pillarTwoEnabled && computation.pillarTwoTopUpTaxQAR > 0) {
      lines.push({
        accountId: expenseAccId,
        debitForeign: computation.pillarTwoTopUpTaxQAR,
        creditForeign: 0,
        description: `Pillar Two Global Minimum Tax top-up (${computation.pillarTwoMinRatePct}% min rate) — ${fiscalYear.code}`,
      });
    }
    lines.push({
      accountId: payableAccId,
      debitForeign: 0,
      creditForeign: totalTax,
      description: `Income Tax Payable — ${fiscalYear.code} (Due ${formatDDMMYYYY(computation.filingDueDate)})`,
    });

    const isPendingApproval = computation.status === 'Pending Approval';
    const postRes = await postToLedger({
      docType: 'JV',
      journalType: 'Adjusting',
      sourceType: 'CIT_PROVISION',
      sourceId: fiscalYear.id,
      fiscalYearId: fiscalYear.id,
      periodId: period.id,
      journalDate: postingDate,
      currency: 'QAR',
      exchangeRate: 1,
      narration: `Corporate Income Tax Provision (Law 24/2018) — ${fiscalYear.code}`,
      referenceNo: `CIT-${fiscalYear.code}`,
      lines,
      maker:
        computation.submittedById
          ? { userId: computation.submittedById, empNo: '', userName: computation.submittedByName || computation.makerName, role: '' }
          : undefined,
      makerUid: computation.submittedByUid || computation.makerUid,
      actor,
      allowRestrictedSystemAccounts: true,
      requireMakerChecker: isPendingApproval,
      allowOwnerSelfApproval: Boolean(settings.approvalThresholds.allowOwnerSelfApproval),
      systemPosted: !isPendingApproval,
    });
    journalId = postRes.journal.id;
    journalDocNo = postRes.journal.docNo;
  }

  const now = new Date().toISOString();
  const posted: AccTaxComputation = cleanForFirestore({
    ...computation,
    status: 'Posted',
    approvedById: actor.userId,
    approvedByUid: authUid,
    approvedByName: actor.userName,
    selfApproved: isSelfApproved ? true : undefined,
    approvedAt: now,
    postingPeriodId: period.id,
    postingDate,
    journalId,
    journalDocNo,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(ref, posted);
  addAuditLogToBatch(batch, {
    actor,
    action: isSelfApproved ? 'OWNER_SELF_APPROVAL_OVERRIDE' : 'POST_CIT_PROVISION',
    entityType: 'AccTaxComputation',
    entityId: posted.id,
    summary: `Posted CIT provision for ${fiscalYear.code}: ${totalTax.toFixed(2)} QAR (${journalDocNo})${isSelfApproved ? ' [Owner Self-Approval Override]' : ''}`,
    before: snap.exists() ? { status: (snap.data() as AccTaxComputation).status } : null,
    after: { status: 'Posted', totalTaxProvisionQAR: totalTax, journalDocNo, selfApproved: isSelfApproved },
  });
  await batch.commit();
  return posted;
}

// ============================================================================
// 4. WITHHOLDING TAX (WHT) REGISTER & PAYABLE REPORT (TIED TO PHASE 4)
// ============================================================================

export interface AccWhtCategorySummary {
  code: string;
  label: string;
  configuredRatePct: number;
  effectiveFrom: string;
  paymentCount: number;
  grossAmountQAR: number;
  whtAmountQAR: number;
}

export interface AccWhtRegisterReport {
  rows: Array<{
    payment: AccApPayment;
    vendorTaxId: string;
    vendorCountry: string;
    categoryCode: string;
    categoryLabel: string;
    monthKey: string;
    remitted: boolean;
    remittanceRef?: string;
  }>;
  byCategory: AccWhtCategorySummary[];
  totalPaymentsCount: number;
  totalGrossQAR: number;
  totalWithheldQAR: number;
  totalRemittedInFilterQAR: number;
  netPayableInFilterQAR: number;
  allTimeWithheldQAR: number;
  allTimeRemittedQAR: number;
  allTimeUnremittedQAR: number;
  glWhtPayableQAR: number;
  glVarianceQAR: number;
}

export function buildWhtRegisterReport(params: {
  payments: AccApPayment[];
  vendorProfiles: AccVendorProfile[];
  vendors?: Vendor[];
  whtCategories: AccWhtCategory[];
  remittances: AccWhtRemittance[];
  monthFilter: string;       // '' or 'YYYY-MM'
  fiscalYearFilter: string;  // '' or fiscalYearId
  categoryFilter: string;    // '' or code
  accounts: AccAccount[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
}): AccWhtRegisterReport {
  const { payments, vendorProfiles, vendors = [], whtCategories, remittances, monthFilter, fiscalYearFilter, categoryFilter, accounts, balances, journals, settings, rateSettings } = params;
  const fallbackCats = getEffectiveWhtCategories(rateSettings, settings);
  const sourceCats = whtCategories.length > 0
    ? whtCategories.map(c => ({ code: c.code, label: c.label, ratePct: c.ratePct, effectiveFrom: c.effectiveFrom }))
    : fallbackCats.map(c => ({ code: c.code, label: c.label, ratePct: c.ratePct, effectiveFrom: c.effectiveFrom }));
  const catMap = new Map<string, { code: string; label: string; ratePct: number; effectiveFrom?: string }>(
    sourceCats.map(c => [c.code, c]),
  );
  const vpMap = new Map(vendorProfiles.map(v => [v.vendorId, v]));
  const vendorMap = new Map(vendors.map(v => [v.id, v]));

  const remittedPaymentMap = new Map<string, string>();
  const remittedMonths = new Map<string, string>();
  remittances.forEach(r => {
    (r.includedPaymentIds || []).forEach(id => remittedPaymentMap.set(id, r.referenceNo));
    remittedMonths.set(r.monthKey, r.referenceNo);
  });

  const allWhtPayments = (payments || [])
    .filter(p => p.status === 'Posted' && Number(p.whtAmountQAR || 0) > 0)
    .sort((a, b) => String(b.paymentDate || '').localeCompare(String(a.paymentDate || '')));

  const filtered = allWhtPayments.filter(p => {
    const mk = String(p.paymentDate || '').slice(0, 7);
    if (monthFilter && mk !== monthFilter) return false;
    if (fiscalYearFilter && p.fiscalYearId !== fiscalYearFilter) return false;
    const code = p.whtCategoryCode || 'NR_SERVICES';
    if (categoryFilter && code !== categoryFilter) return false;
    return true;
  });

  const byCatMap = new Map<string, AccWhtCategorySummary>();
  const rows = filtered.map(p => {
    const code = p.whtCategoryCode || 'NR_SERVICES';
    const cat = catMap.get(code);
    const vp = vpMap.get(p.vendorId);
    const mk = String(p.paymentDate || '').slice(0, 7);
    const ref = remittedPaymentMap.get(p.id) || remittedMonths.get(mk);

    const existing = byCatMap.get(code) || {
      code,
      label: cat?.label || code,
      configuredRatePct: cat?.ratePct ?? p.whtRatePct,
      effectiveFrom: cat?.effectiveFrom || settings.taxSettings.whtEffectiveFrom || '2019-01-01',
      paymentCount: 0,
      grossAmountQAR: 0,
      whtAmountQAR: 0,
    };
    existing.paymentCount += 1;
    existing.grossAmountQAR = roundQAR(existing.grossAmountQAR + Number(p.grossAmountQAR || 0));
    existing.whtAmountQAR = roundQAR(existing.whtAmountQAR + Number(p.whtAmountQAR || 0));
    byCatMap.set(code, existing);

    const vRec = vendorMap.get(p.vendorId);
    return {
      payment: p,
      vendorTaxId: vRec?.taxId || '—',
      vendorCountry: vp?.isNonResident ? 'Non-Resident' : 'Resident',
      categoryCode: code,
      categoryLabel: cat?.label || code,
      monthKey: mk,
      remitted: Boolean(ref),
      remittanceRef: ref,
    };
  });

  const totalGrossQAR = roundQAR(rows.reduce((s, r) => s + Number(r.payment.grossAmountQAR || 0), 0));
  const totalWithheldQAR = roundQAR(rows.reduce((s, r) => s + Number(r.payment.whtAmountQAR || 0), 0));

  const filteredRemits = remittances.filter(r => {
    if (monthFilter && r.monthKey !== monthFilter) return false;
    if (fiscalYearFilter && r.fiscalYearId !== fiscalYearFilter) return false;
    return true;
  });
  const totalRemittedInFilterQAR = roundQAR(filteredRemits.reduce((s, r) => s + Number(r.amountQAR || 0), 0));
  const allTimeWithheldQAR = roundQAR(allWhtPayments.reduce((s, p) => s + Number(p.whtAmountQAR || 0), 0));
  const allTimeRemittedQAR = roundQAR(remittances.reduce((s, r) => s + Number(r.amountQAR || 0), 0));
  const allTimeUnremittedQAR = roundQAR(allTimeWithheldQAR - allTimeRemittedQAR);

  const glWhtPayableQAR = computeAccountBalanceNormal({
    accountId: settings.defaultMappings.whtPayableAccountId || 'acc_2131',
    accounts,
    balances,
    journals,
  });

  return {
    rows,
    byCategory: Array.from(byCatMap.values()).sort((a, b) => b.whtAmountQAR - a.whtAmountQAR),
    totalPaymentsCount: rows.length,
    totalGrossQAR,
    totalWithheldQAR,
    totalRemittedInFilterQAR,
    netPayableInFilterQAR: roundQAR(totalWithheldQAR - totalRemittedInFilterQAR),
    allTimeWithheldQAR,
    allTimeRemittedQAR,
    allTimeUnremittedQAR,
    glWhtPayableQAR,
    glVarianceQAR: roundQAR(allTimeUnremittedQAR - glWhtPayableQAR),
  };
}

export async function postWhtRemittanceToGl(params: {
  monthKey: string;
  paymentDate: string;
  amountQAR: number;
  bankAccountId: string;
  referenceNo: string;
  includedPaymentIds: string[];
  notes?: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  settings: AccSettings;
  actor: AccActor;
}): Promise<AccWhtRemittance> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  const { monthKey, paymentDate, bankAccountId, referenceNo, includedPaymentIds, notes, fiscalYear, period, settings, actor } = params;
  const amountQAR = roundQAR(Number(params.amountQAR || 0));
  if (amountQAR <= 0) throw new Error('Remittance amount must be greater than 0 QAR.');
  if (!referenceNo.trim()) throw new Error('Enter the GTA / Dhareeba receipt or transfer reference.');
  if (!bankAccountId) throw new Error('Select a Bank GL account.');
  if (period.status === 'Hard-close' || fiscalYear.status !== 'Open') {
    throw new Error(`Period ${period.label} is closed.`);
  }

  const whtAccId = settings.defaultMappings.whtPayableAccountId || 'acc_2131';
  await assertModuleMappingsValid({
    modules: ['tax', 'banking'],
    settings,
    extraChecks: [
      { label: 'WHT Remittance Bank GL Account', module: 'banking', accountId: bankAccountId, expectedTypes: ['Asset'] },
    ],
  });
  const sourceId = `wht_${monthKey}_${Date.now().toString(36)}`;
  const postRes = await postToLedger({
    docType: 'PV',
    journalType: 'Adjusting',
    sourceType: 'WHT_REMITTANCE',
    sourceId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: paymentDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Withholding Tax Remittance (${formatMonthKeyLabel(monthKey)}) — Ref: ${referenceNo.trim()}`,
    referenceNo: referenceNo.trim(),
    lines: [
      {
        accountId: whtAccId,
        debitForeign: amountQAR,
        creditForeign: 0,
        description: `Settle WHT Payable — ${formatMonthKeyLabel(monthKey)}`,
      },
      {
        accountId: bankAccountId,
        debitForeign: 0,
        creditForeign: amountQAR,
        description: `WHT payment to Tax Authority — ${referenceNo.trim()}`,
      },
    ],
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const docId = sanitizePostingDocId('whtrem', sourceId);
  const record: AccWhtRemittance = cleanForFirestore({
    id: docId,
    monthKey,
    paymentDate,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    periodLabel: period.label,
    amountQAR,
    bankAccountId,
    whtPayableAccountId: whtAccId,
    referenceNo: referenceNo.trim(),
    includedPaymentIds: includedPaymentIds.slice(0, 200),
    notes: notes?.trim() || undefined,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    postedBy: actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, WHT_REMITTANCES_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_WHT_REMITTANCE',
    entityType: 'AccWhtRemittance',
    entityId: docId,
    summary: `Remitted WHT for ${formatMonthKeyLabel(monthKey)}: ${amountQAR.toFixed(2)} QAR (Ref: ${referenceNo.trim()}, ${postRes.journal.docNo})`,
    before: null,
    after: { monthKey, amountQAR, referenceNo: referenceNo.trim(), journalDocNo: postRes.journal.docNo },
  });
  await batch.commit();
  return record;
}

// ============================================================================
// 5. OPTIONAL VAT ENTRIES & VAT RETURN (ONLY WHEN vatEnabled === true)
// ============================================================================

export async function postVatEntryToGl(params: {
  entryType: 'Output' | 'Input';
  vatCode: AccVatCode;
  entryDate: string;
  counterpartyName: string;
  counterpartyTin?: string;
  invoiceRef: string;
  taxableAmountQAR: number;
  offsetAccountId: string;
  notes?: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  actor: AccActor;
}): Promise<AccVatEntry> {
  const vatRule = getEffectiveVatRule(params.rateSettings, params.settings, params.entryDate);
  if (!vatRule.value.enabled) {
    throw new Error('VAT is currently disabled in Rules & Rates (Qatar default is OFF).');
  }
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  const { entryType, vatCode, entryDate, counterpartyName, counterpartyTin, invoiceRef, offsetAccountId, notes, fiscalYear, period, settings, actor } = params;
  const taxableAmountQAR = roundQAR(Number(params.taxableAmountQAR || 0));
  if (taxableAmountQAR <= 0) throw new Error('Taxable base amount must be greater than 0 QAR.');
  if (!counterpartyName.trim() || !invoiceRef.trim()) {
    throw new Error('Enter counterparty name and invoice / document reference.');
  }
  if (period.status === 'Hard-close' || fiscalYear.status !== 'Open') {
    throw new Error(`Period ${period.label} is closed.`);
  }

  const matchedRuleCode = vatRule.value.codes.find(c => c.code === vatCode.code);
  const ratePct = Math.max(0, Number(matchedRuleCode?.ratePct ?? vatCode.ratePct ?? 0));
  const vatAmountQAR = roundQAR(taxableAmountQAR * (ratePct / 100));
  const vatAccountId =
    entryType === 'Output'
      ? settings.defaultMappings.vatOutputAccountId || 'acc_2133'
      : settings.defaultMappings.vatInputAccountId || 'acc_1143';

  await assertModuleMappingsValid({
    modules: ['vat'],
    settings,
    extraChecks:
      vatAmountQAR >= 0.01 && offsetAccountId
        ? [{ label: 'VAT Offset GL Account', module: 'vat', accountId: offsetAccountId }]
        : [],
  });

  let journalId = 'ZERO_VAT';
  let journalDocNo = `VAT-0-${invoiceRef.trim().slice(0, 12)}`;
  const sourceId = `vat_${entryDate}_${Date.now().toString(36)}`;

  if (vatAmountQAR >= 0.01) {
    if (!offsetAccountId) throw new Error('Select an offset GL account for the VAT journal entry.');
    const lines: JournalLineInput[] =
      entryType === 'Output'
        ? [
            { accountId: offsetAccountId, debitForeign: vatAmountQAR, creditForeign: 0, description: `Output VAT (${vatCode.code} ${ratePct}%) — ${counterpartyName.trim()}` },
            { accountId: vatAccountId, debitForeign: 0, creditForeign: vatAmountQAR, description: `Output VAT Payable — ${invoiceRef.trim()}` },
          ]
        : [
            { accountId: vatAccountId, debitForeign: vatAmountQAR, creditForeign: 0, description: `Input VAT Recoverable (${vatCode.code} ${ratePct}%) — ${invoiceRef.trim()}` },
            { accountId: offsetAccountId, debitForeign: 0, creditForeign: vatAmountQAR, description: `Input VAT offset — ${counterpartyName.trim()}` },
          ];

    const postRes = await postToLedger({
      docType: 'JV',
      journalType: 'Adjusting',
      sourceType: 'VAT_ENTRY',
      sourceId,
      fiscalYearId: fiscalYear.id,
      periodId: period.id,
      journalDate: entryDate,
      currency: 'QAR',
      exchangeRate: 1,
      narration: `${entryType} VAT (${vatCode.code} ${ratePct}%) — ${counterpartyName.trim()} [${invoiceRef.trim()}]`,
      referenceNo: invoiceRef.trim(),
      lines,
      actor,
      allowRestrictedSystemAccounts: true,
      requireMakerChecker: false,
    });
    journalId = postRes.journal.id;
    journalDocNo = postRes.journal.docNo;
  }

  const docId = sanitizePostingDocId('vat', sourceId);
  const record: AccVatEntry = cleanForFirestore({
    id: docId,
    entryType,
    taxCode: vatCode.code,
    treatment: vatCode.treatment,
    ratePct,
    ratePctApplied: ratePct,
    ruleVersionId: vatRule.versionId,
    entryDate,
    monthKey: entryDate.slice(0, 7),
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    periodLabel: period.label,
    counterpartyName: counterpartyName.trim(),
    counterpartyTin: counterpartyTin?.trim() || undefined,
    invoiceRef: invoiceRef.trim(),
    taxableAmountQAR,
    vatAmountQAR,
    offsetAccountId,
    vatAccountId,
    notes: notes?.trim() || undefined,
    journalId,
    journalDocNo,
    postedBy: actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, VAT_ENTRIES_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_VAT_ENTRY',
    entityType: 'AccVatEntry',
    entityId: docId,
    summary: `Posted ${entryType} VAT (${vatCode.code}): Base ${taxableAmountQAR.toFixed(2)}, VAT ${vatAmountQAR.toFixed(2)} QAR (${journalDocNo})`,
    before: null,
    after: { entryType, taxCode: vatCode.code, taxableAmountQAR, vatAmountQAR, journalDocNo },
  });
  await batch.commit();
  return record;
}

export interface AccVatReturnSummary {
  fromDate: string;
  toDate: string;
  outputByCode: Array<{ code: string; label: string; ratePct: number; baseQAR: number; vatQAR: number; count: number }>;
  inputByCode: Array<{ code: string; label: string; ratePct: number; baseQAR: number; vatQAR: number; count: number }>;
  totalOutputBaseQAR: number;
  totalOutputVatQAR: number;
  totalInputBaseQAR: number;
  totalInputVatQAR: number;
  netVatPayableQAR: number; // positive = payable, negative = refundable
  glOutputVatQAR: number;
  glInputVatQAR: number;
  glNetVatQAR: number;
}

export function buildVatReturnSummary(params: {
  entries: AccVatEntry[];
  vatCodes: AccVatCode[];
  fromDate: string;
  toDate: string;
  accounts: AccAccount[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
}): AccVatReturnSummary {
  const { entries, vatCodes, fromDate, toDate, accounts, balances, journals, settings, rateSettings } = params;
  const codes = vatCodes.length > 0 ? vatCodes : getEffectiveVatRule(rateSettings, settings, toDate).value.codes;
  const codeMap = new Map(codes.map(c => [c.code, c]));
  const inRange = entries.filter(e => e.entryDate >= fromDate && e.entryDate <= toDate);

  const outMap = new Map<string, { code: string; label: string; ratePct: number; baseQAR: number; vatQAR: number; count: number }>();
  const inMap = new Map<string, { code: string; label: string; ratePct: number; baseQAR: number; vatQAR: number; count: number }>();

  inRange.forEach(e => {
    const target = e.entryType === 'Output' ? outMap : inMap;
    const def = codeMap.get(e.taxCode);
    const cur = target.get(e.taxCode) || {
      code: e.taxCode,
      label: def?.label || e.taxCode,
      ratePct: e.ratePct,
      baseQAR: 0,
      vatQAR: 0,
      count: 0,
    };
    cur.baseQAR = roundQAR(cur.baseQAR + e.taxableAmountQAR);
    cur.vatQAR = roundQAR(cur.vatQAR + e.vatAmountQAR);
    cur.count += 1;
    target.set(e.taxCode, cur);
  });

  const outputByCode = Array.from(outMap.values());
  const inputByCode = Array.from(inMap.values());
  const totalOutputBaseQAR = roundQAR(outputByCode.reduce((s, r) => s + r.baseQAR, 0));
  const totalOutputVatQAR = roundQAR(outputByCode.reduce((s, r) => s + r.vatQAR, 0));
  const totalInputBaseQAR = roundQAR(inputByCode.reduce((s, r) => s + r.baseQAR, 0));
  const totalInputVatQAR = roundQAR(inputByCode.reduce((s, r) => s + r.vatQAR, 0));

  const glOutputVatQAR = computeAccountBalanceNormal({
    accountId: settings.defaultMappings.vatOutputAccountId || 'acc_2133',
    accounts,
    balances,
    journals,
    asOfDate: toDate,
  });
  const glInputVatQAR = computeAccountBalanceNormal({
    accountId: settings.defaultMappings.vatInputAccountId || 'acc_1143',
    accounts,
    balances,
    journals,
    asOfDate: toDate,
  });

  return {
    fromDate,
    toDate,
    outputByCode,
    inputByCode,
    totalOutputBaseQAR,
    totalOutputVatQAR,
    totalInputBaseQAR,
    totalInputVatQAR,
    netVatPayableQAR: roundQAR(totalOutputVatQAR - totalInputVatQAR),
    glOutputVatQAR,
    glInputVatQAR,
    glNetVatQAR: roundQAR(glOutputVatQAR - glInputVatQAR),
  };
}

// ============================================================================
// 6. STATUTORY DEADLINE REMINDERS (CIT 4-MONTH, MONTHLY WHT, MONTHLY WPS/SIF)
// ============================================================================

export function computeComplianceDeadlines(params: {
  fiscalYears: AccFiscalYear[];
  taxComputations: AccTaxComputation[];
  whtPayments: AccApPayment[];
  whtRemittances: AccWhtRemittance[];
  payrollPostings?: AccPayrollPosting[];
  includeWps?: boolean;
  taxSettings: AccTaxSettings;
  rateSettings?: AccRateSettings | null;
  todayISO?: string;
}): AccComplianceDeadline[] {
  const { fiscalYears, taxComputations, whtPayments, whtRemittances, payrollPostings = [], includeWps = true, taxSettings, rateSettings } = params;
  const today = params.todayISO || getQatarTodayISO();
  const deadlinesRule = getEffectiveFilingDeadlines(rateSettings, { taxSettings } as AccSettings, today).value;
  const citMonths = Math.max(1, Math.trunc(deadlinesRule.citFilingMonthsAfterYearEnd || 4));
  const whtDay = Math.min(28, Math.max(1, Math.trunc(deadlinesRule.whtFilingDayOfNextMonth || 16)));
  const wpsDay = Math.min(28, Math.max(1, Math.trunc(deadlinesRule.wpsMonthlyDueDay || 7)));

  const items: AccComplianceDeadline[] = [];
  const compByFy = new Map(taxComputations.map(c => [c.fiscalYearId, c]));

  const classify = (daysRem: number, done: boolean): AccComplianceDeadline['status'] => {
    if (done) return 'Completed';
    if (daysRem < 0) return 'Overdue';
    if (daysRem <= 14) return 'Due Soon';
    return 'Upcoming';
  };

  // 1. Corporate Income Tax Return (within 4 months of year-end by default)
  (fiscalYears || []).forEach(fy => {
    const dueDate = addMonthsClampedISO(fy.endDate, citMonths);
    const daysRem = daysBetweenISO(today, dueDate);
    const comp = compByFy.get(fy.id);
    const done = comp?.status === 'Posted';
    if (done && daysRem < -60) return;
    items.push({
      id: `dl_cit_${fy.id}`,
      category: 'CIT',
      title: `Corporate Income Tax Return (${fy.code})`,
      periodLabel: fy.code,
      dueDate,
      daysRemaining: daysRem,
      status: classify(daysRem, done),
      detail: done
        ? `Provision posted (${comp.journalDocNo})`
        : comp
        ? `Computation in ${comp.status} — due within ${citMonths} months of ${formatDDMMYYYY(fy.endDate)}`
        : `No computation drafted yet — due within ${citMonths} months of ${formatDDMMYYYY(fy.endDate)}`,
      targetSubModule: 'acc-tax',
      amountQAR: comp?.totalTaxProvisionQAR,
    });
  });

  // 2. Monthly WPS / SIF Salary Filing Reminder (previous & current month)
  if (includeWps) {
    const curMonthKey = today.slice(0, 7);
    const prevMonthDate = addMonthsClampedISO(`${curMonthKey}-15`, -1);
    const prevMonthKey = prevMonthDate.slice(0, 7);
    const paidMonths = new Set(
      payrollPostings
        .filter(p => p.sourceType === 'PAYROLL_PAYMENT')
        .map(p => p.monthKey || p.sourceId.replace(/_pay$/, ''))
    );
    [prevMonthKey, curMonthKey].forEach(mk => {
      const dueDate = nextMonthDueISO(mk, wpsDay);
      const daysRem = daysBetweenISO(today, dueDate);
      const done = paidMonths.has(mk);
      items.push({
        id: `dl_wps_${mk}`,
        category: 'WPS',
        title: `WPS / SIF Monthly Salary File — ${formatMonthKeyLabel(mk)}`,
        periodLabel: formatMonthKeyLabel(mk),
        dueDate,
        daysRemaining: daysRem,
        status: classify(daysRem, done),
        detail: done
          ? 'SIF salary payment posted to GL'
          : `Confirm WPS bank SIF upload & clear payroll payable by day ${wpsDay} of following month`,
        targetSubModule: 'acc-payroll-posting',
      });
    });
  }

  // 3. Monthly WHT Return & Remittance (months with Phase 4 WHT withheld)
  const whtByMonth = new Map<string, number>();
  (whtPayments || [])
    .filter(p => p.status === 'Posted' && Number(p.whtAmountQAR || 0) > 0)
    .forEach(p => {
      const mk = String(p.paymentDate || '').slice(0, 7);
      whtByMonth.set(mk, roundQAR((whtByMonth.get(mk) || 0) + Number(p.whtAmountQAR || 0)));
    });
  const remitByMonth = new Map<string, number>();
  (whtRemittances || []).forEach(r => {
    remitByMonth.set(r.monthKey, roundQAR((remitByMonth.get(r.monthKey) || 0) + Number(r.amountQAR || 0)));
  });

  whtByMonth.forEach((withheld, mk) => {
    const remitted = remitByMonth.get(mk) || 0;
    const balance = roundQAR(withheld - remitted);
    const dueDate = nextMonthDueISO(mk, whtDay);
    const daysRem = daysBetweenISO(today, dueDate);
    const done = balance <= 0.05;
    if (done && daysRem < -45) return;
    items.push({
      id: `dl_wht_${mk}`,
      category: 'WHT',
      title: `Monthly WHT Return & Remittance — ${formatMonthKeyLabel(mk)}`,
      periodLabel: formatMonthKeyLabel(mk),
      dueDate,
      daysRemaining: daysRem,
      status: classify(daysRem, done),
      detail: done
        ? 'Withholding tax fully remitted'
        : `Unremitted WHT due by day ${whtDay} of following month`,
      targetSubModule: 'acc-tax',
      amountQAR: done ? withheld : balance,
    });
  });

  const order: Record<AccComplianceDeadline['status'], number> = {
    Overdue: 0,
    'Due Soon': 1,
    Upcoming: 2,
    Completed: 3,
  };
  return items.sort((a, b) => order[a.status] - order[b.status] || a.daysRemaining - b.daysRemaining);
}

// ============================================================================
// 7. CSV EXPORTS (STAMPED WITH COMPANY PROFILE & GTA/AUDITOR ADVISORY NOTE)
// ============================================================================

export function buildCitScheduleCsv(comp: AccTaxComputation, company: CompanyProfile): string {
  const rows: Array<Array<string | number>> = [
    ['Corporate Income Tax Computation Schedule (Law 24/2018)'],
    ['Entity', company.name || '', 'CR Number', company.crNumber || '', 'Tax Card', company.taxNumber || ''],
    ['Fiscal Year', comp.fiscalYearCode, 'Period', `${formatDDMMYYYY(comp.periodStartDate)} - ${formatDDMMYYYY(comp.periodEndDate)}`, 'Filing Due Date', formatDDMMYYYY(comp.filingDueDate)],
    ['Status', comp.status, 'Voucher', comp.journalDocNo || 'Draft'],
    [],
    ['Line Item', 'Amount (QAR)', 'Notes'],
    ['Revenue', comp.revenueTotalQAR.toFixed(2), ''],
    ['Less: Cost of Sales (COGS)', (-comp.cogsTotalQAR).toFixed(2), ''],
    ['Less: Operating Expenses', (-comp.opexTotalQAR).toFixed(2), ''],
    ['Finance & Other Net (excl. Income Tax)', comp.financeOtherNetQAR.toFixed(2), ''],
    ['Accounting Profit / (Loss) Before Tax', comp.accountingProfitQAR.toFixed(2), 'Live ledger total'],
    ...comp.nonDeductibleItems.map(i => [`  + Non-Deductible: ${i.label}`, Number(i.amountQAR).toFixed(2), i.note || '']),
    ['Total Non-Deductible Expenses Added Back', comp.nonDeductibleTotalQAR.toFixed(2), ''],
    ...comp.exemptIncomeItems.map(i => [`  - Exempt Income: ${i.label}`, (-Number(i.amountQAR)).toFixed(2), i.note || '']),
    ['Total Exempt Income Deducted', (-comp.exemptIncomeTotalQAR).toFixed(2), ''],
    ['Book-vs-Tax Depreciation Difference (Book - Tax)', comp.depreciationDiffQAR.toFixed(2), `Book ${comp.bookDepreciationQAR.toFixed(2)} vs Tax ${comp.taxDepreciationQAR.toFixed(2)}`],
    ['Adjusted Profit / (Loss) Before Losses', comp.adjustedProfitBeforeLossQAR.toFixed(2), ''],
    ['Less: Tax Loss Carry-Forward Utilised', (-comp.lossCarryForwardUtilisedQAR).toFixed(2), `Closing LCF: ${comp.lossCarryForwardClosingQAR.toFixed(2)}`],
    ['Net Taxable Income (100%)', comp.netTaxableIncomeQAR.toFixed(2), ''],
    [`Qatari / GCC Ownership Share (${comp.qatariGccOwnershipPct}%) — Exempt`, comp.exemptQatariShareQAR.toFixed(2), ''],
    [`Foreign Ownership Share (${comp.foreignOwnershipPct}%) — Taxable`, comp.taxableForeignShareQAR.toFixed(2), ''],
    [`Current CIT Charge @ ${comp.citRatePct}% (eff. ${formatDDMMYYYY(comp.citRateEffectiveFrom)})`, comp.currentCitTaxQAR.toFixed(2), ''],
  ];
  if (comp.pillarTwoEnabled) {
    rows.push([`Pillar Two Top-Up Tax (min ${comp.pillarTwoMinRatePct}%, ETR ${comp.pillarTwoEffectiveRatePct}%)`, comp.pillarTwoTopUpTaxQAR.toFixed(2), 'Optional Pillar Two enabled']);
  }
  rows.push(['TOTAL INCOME TAX PROVISION', comp.totalTaxProvisionQAR.toFixed(2), '']);
  rows.push([]);
  rows.push([TAX_ADVISORY_NOTE]);
  return rows.map(r => r.map(c => sanitizeCsvCell(c, false)).join(',')).join('\r\n');
}

export function buildWhtRegisterCsv(report: AccWhtRegisterReport, company: CompanyProfile): string {
  const rows: Array<Array<string | number>> = [
    ['Withholding Tax (WHT) Register — Non-Resident Payments'],
    ['Entity', company.name || '', 'CR Number', company.crNumber || '', 'Tax Card', company.taxNumber || ''],
    [],
    ['Payment Date', 'Doc No', 'Vendor Code', 'Vendor Name', 'Tax Card / TIN', 'Category', 'Rate %', 'Gross (QAR)', 'WHT Withheld (QAR)', 'Net Paid (QAR)', 'Remitted', 'Remittance Ref'],
    ...report.rows.map(r => [
      formatDDMMYYYY(r.payment.paymentDate),
      r.payment.docNo,
      r.payment.vendorCode,
      r.payment.vendorName,
      r.vendorTaxId,
      r.categoryCode,
      r.payment.whtRatePct.toFixed(2),
      r.payment.grossAmountQAR.toFixed(2),
      r.payment.whtAmountQAR.toFixed(2),
      r.payment.netDisbursedQAR.toFixed(2),
      r.remitted ? 'Yes' : 'Pending',
      r.remittanceRef || '',
    ]),
    [],
    ['Totals (Filtered)', '', '', '', '', '', '', report.totalGrossQAR.toFixed(2), report.totalWithheldQAR.toFixed(2), '', 'Remitted', report.totalRemittedInFilterQAR.toFixed(2)],
    ['All-Time Unremitted vs GL 2131', '', '', '', '', '', '', '', report.allTimeUnremittedQAR.toFixed(2), '', 'GL Balance', report.glWhtPayableQAR.toFixed(2)],
    [],
    [TAX_ADVISORY_NOTE],
  ];
  return rows.map(r => r.map(c => sanitizeCsvCell(c, false)).join(',')).join('\r\n');
}

export function buildVatReturnCsv(summary: AccVatReturnSummary, company: CompanyProfile): string {
  const rows: Array<Array<string | number>> = [
    ['VAT Return Summary Report'],
    ['Entity', company.name || '', 'CR Number', company.crNumber || '', 'Tax Card', company.taxNumber || ''],
    ['Period', `${formatDDMMYYYY(summary.fromDate)} - ${formatDDMMYYYY(summary.toDate)}`],
    [],
    ['Section', 'Tax Code', 'Description', 'Rate %', 'Count', 'Taxable Base (QAR)', 'VAT Amount (QAR)'],
    ...summary.outputByCode.map(r => ['Output VAT', r.code, r.label, r.ratePct.toFixed(2), r.count, r.baseQAR.toFixed(2), r.vatQAR.toFixed(2)]),
    ['Total Output VAT', '', '', '', '', summary.totalOutputBaseQAR.toFixed(2), summary.totalOutputVatQAR.toFixed(2)],
    ...summary.inputByCode.map(r => ['Input VAT', r.code, r.label, r.ratePct.toFixed(2), r.count, r.baseQAR.toFixed(2), r.vatQAR.toFixed(2)]),
    ['Total Input VAT', '', '', '', '', summary.totalInputBaseQAR.toFixed(2), summary.totalInputVatQAR.toFixed(2)],
    ['Net VAT Payable / (Refundable)', '', '', '', '', '', summary.netVatPayableQAR.toFixed(2)],
    [],
    [TAX_ADVISORY_NOTE],
  ];
  return rows.map(r => r.map(c => sanitizeCsvCell(c, false)).join(',')).join('\r\n');
}
