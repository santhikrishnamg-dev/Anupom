import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  cleanForFirestore,
  db,
  handleFirestoreError,
  isFirestoreQuotaExhausted,
  OperationType,
} from '../../firebase';
import { ApprovalWorkflowConfig, ApproverRef, Employee } from '../../types';
import { roundQAR } from '../../utils/qatarDateMoney';
import { authorizeWorkflowStageAction } from '../../utils/workflowApproverUtils';
import { addAuditLogToBatch, setAuditLogInTransaction } from './accountingAuditService';
import { buildDefaultAccSettings, transitionPeriodStatus } from './accountingSettingsService';
import {
  AccAccount,
  AccActor,
  AccBalance,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccPeriodStatus,
  AccRateSettings,
  AccSettings,
  AccYearEndCloseRequest,
  computeOpeningBalanceSigned,
} from './accountingTypes';
import { getFiscalYearOpeningForAccount } from './ledgerService';
import { validateMappings } from './mappingHealthService';
import {
  executeYearEndClosePosting,
  JournalLineInput,
  makeJournalBalanceDocId,
  normalizeJournalTimestamps,
} from './postingEngine';
import { getEffectiveLegalReserveRule } from './rateRulesService';

const ACCOUNTS_COL = 'acc_accounts';
const FISCAL_YEARS_COL = 'acc_fiscal_years';
const PERIODS_COL = 'acc_periods';
const BALANCES_COL = 'acc_balances';
const JOURNALS_COL = 'acc_journals';
const SETTINGS_COL = 'acc_settings';
const RATE_SETTINGS_COL = 'acc_rate_settings';
const YEAR_END_REQUESTS_COL = 'acc_year_end_requests';

export interface PeriodCloseCheckResult {
  canClose: boolean;
  blockingJournals: AccJournalVoucher[];
}

export function checkPeriodReadyToClose(
  periodId: string,
  journals: AccJournalVoucher[]
): PeriodCloseCheckResult {
  const blockingJournals = journals.filter(
    j =>
      j.periodId === periodId &&
      (j.status === 'Draft' || j.status === 'Pending Approval')
  );
  return {
    canClose: blockingJournals.length === 0,
    blockingJournals,
  };
}

// ============================================================================
// TRIAL BALANCE INTEGRITY & BALANCE REBUILD ENGINE
// ============================================================================

export interface PeriodTrialBalanceSummary {
  periodId: string;
  periodLabel: string;
  fiscalYearId: string;
  fiscalYearCode: string;
  journalDebit: number;
  journalCredit: number;
  journalBalanced: boolean;
  storedDebit: number;
  storedCredit: number;
  storedBalanced: boolean;
  matchesLedger: boolean;
}

export interface TrialBalanceIntegrityReport {
  isBalanced: boolean;
  overallJournalDebit: number;
  overallJournalCredit: number;
  overallJournalDiff: number;
  overallStoredDebit: number;
  overallStoredCredit: number;
  overallStoredDiff: number;
  ledgerVsStoredDiff: number;
  unbalancedPeriods: PeriodTrialBalanceSummary[];
  message: string | null;
}

export function checkTrialBalanceIntegrity(params: {
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  periods: AccPeriod[];
  targetPeriodId?: string;
}): TrialBalanceIntegrityReport {
  const { balances, journals, periods, targetPeriodId } = params;

  const journalTotalsByPeriod = new Map<string, { debit: number; credit: number }>();
  let overallJournalDebit = 0;
  let overallJournalCredit = 0;

  (journals || []).forEach(j => {
    if (j.status !== 'Posted' && j.status !== 'Reversed') return;
    if (targetPeriodId && j.periodId !== targetPeriodId) return;
    const prev = journalTotalsByPeriod.get(j.periodId) || { debit: 0, credit: 0 };
    const dr = roundQAR(
      j.lines.reduce((s, l) => s + Number(l.debitQAR || 0), 0)
    );
    const cr = roundQAR(
      j.lines.reduce((s, l) => s + Number(l.creditQAR || 0), 0)
    );
    journalTotalsByPeriod.set(j.periodId, {
      debit: roundQAR(prev.debit + dr),
      credit: roundQAR(prev.credit + cr),
    });
    overallJournalDebit = roundQAR(overallJournalDebit + dr);
    overallJournalCredit = roundQAR(overallJournalCredit + cr);
  });

  const storedTotalsByPeriod = new Map<string, { debit: number; credit: number }>();
  let overallStoredDebit = 0;
  let overallStoredCredit = 0;

  (balances || []).forEach(b => {
    if (b.isOpeningRollover) return;
    if (targetPeriodId && b.periodId !== targetPeriodId) return;
    const prev = storedTotalsByPeriod.get(b.periodId) || { debit: 0, credit: 0 };
    const dr = roundQAR(Number(b.debitTotal || 0));
    const cr = roundQAR(Number(b.creditTotal || 0));
    storedTotalsByPeriod.set(b.periodId, {
      debit: roundQAR(prev.debit + dr),
      credit: roundQAR(prev.credit + cr),
    });
    overallStoredDebit = roundQAR(overallStoredDebit + dr);
    overallStoredCredit = roundQAR(overallStoredCredit + cr);
  });

  const periodMap = new Map((periods || []).map(p => [p.id, p]));
  const allPeriodIds = new Set<string>([
    ...Array.from(journalTotalsByPeriod.keys()),
    ...Array.from(storedTotalsByPeriod.keys()),
  ]);

  const unbalancedPeriods: PeriodTrialBalanceSummary[] = [];
  allPeriodIds.forEach(pid => {
    const p = periodMap.get(pid);
    const jTot = journalTotalsByPeriod.get(pid) || { debit: 0, credit: 0 };
    const sTot = storedTotalsByPeriod.get(pid) || { debit: 0, credit: 0 };
    const journalBalanced = Math.abs(roundQAR(jTot.debit - jTot.credit)) < 0.01;
    const storedBalanced = Math.abs(roundQAR(sTot.debit - sTot.credit)) < 0.01;
    const matchesLedger =
      Math.abs(roundQAR(jTot.debit - sTot.debit)) < 0.01 &&
      Math.abs(roundQAR(jTot.credit - sTot.credit)) < 0.01;

    if (!journalBalanced || !storedBalanced || !matchesLedger) {
      unbalancedPeriods.push({
        periodId: pid,
        periodLabel: p?.label || pid,
        fiscalYearId: p?.fiscalYearId || '',
        fiscalYearCode: p?.fiscalYearCode || '',
        journalDebit: jTot.debit,
        journalCredit: jTot.credit,
        journalBalanced,
        storedDebit: sTot.debit,
        storedCredit: sTot.credit,
        storedBalanced,
        matchesLedger,
      });
    }
  });

  const overallJournalDiff = roundQAR(overallJournalDebit - overallJournalCredit);
  const overallStoredDiff = roundQAR(overallStoredDebit - overallStoredCredit);
  const ledgerVsStoredDiff = roundQAR(
    Math.abs(overallJournalDebit - overallStoredDebit) +
      Math.abs(overallJournalCredit - overallStoredCredit)
  );

  const isBalanced =
    Math.abs(overallJournalDiff) < 0.01 &&
    Math.abs(overallStoredDiff) < 0.01 &&
    ledgerVsStoredDiff < 0.01 &&
    unbalancedPeriods.length === 0;

  let message: string | null = null;
  if (!isBalanced) {
    const parts: string[] = [];
    if (Math.abs(overallJournalDiff) >= 0.01) {
      parts.push(
        `Posted journals Dr (${overallJournalDebit.toFixed(2)}) != Cr (${overallJournalCredit.toFixed(2)}), diff ${overallJournalDiff.toFixed(2)} QAR`
      );
    }
    if (Math.abs(overallStoredDiff) >= 0.01) {
      parts.push(
        `Stored period balances Dr (${overallStoredDebit.toFixed(2)}) != Cr (${overallStoredCredit.toFixed(2)}), diff ${overallStoredDiff.toFixed(2)} QAR`
      );
    }
    if (ledgerVsStoredDiff >= 0.01) {
      parts.push(
        `Stored acc_balances diverge from posted acc_journals by ${ledgerVsStoredDiff.toFixed(2)} QAR`
      );
    }
    if (unbalancedPeriods.length > 0 && parts.length === 0) {
      parts.push(
        `${unbalancedPeriods.length} period(s) show trial balance or balance-cache mismatch (${unbalancedPeriods
          .slice(0, 3)
          .map(u => u.periodLabel)
          .join(', ')})`
      );
    }
    message = parts.join('; ');
  }

  return {
    isBalanced,
    overallJournalDebit,
    overallJournalCredit,
    overallJournalDiff,
    overallStoredDebit,
    overallStoredCredit,
    overallStoredDiff,
    ledgerVsStoredDiff,
    unbalancedPeriods,
    message,
  };
}

export interface BalanceMismatchItem {
  balanceId: string;
  fiscalYearId: string;
  fiscalYearCode: string;
  periodId: string;
  periodLabel: string;
  periodNumber: number;
  monthKey: string;
  accountId: string;
  accountCode: string;
  accountNameEn: string;
  issue: 'missing' | 'extra' | 'mismatch';
  storedDebit: number;
  expectedDebit: number;
  storedCredit: number;
  expectedCredit: number;
  storedTxCount: number;
  expectedTxCount: number;
}

export interface BalanceVerifyResult {
  checkedAt: string;
  journalCount: number;
  storedBalanceDocCount: number;
  expectedBalanceDocCount: number;
  isBalancedOverall: boolean;
  ledgerTotalDebit: number;
  ledgerTotalCredit: number;
  storedTotalDebit: number;
  storedTotalCredit: number;
  unbalancedPeriods: PeriodTrialBalanceSummary[];
  discrepancies: BalanceMismatchItem[];
  expectedBalances: AccBalance[];
  zeroOutBalanceDocs: AccBalance[];
  hasDiscrepancies: boolean;
}

export async function verifyBalancesFromJournals(): Promise<BalanceVerifyResult> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }

  const [accSnap, periodSnap, balSnap, jvSnap] = await Promise.all([
    getDocs(collection(db, ACCOUNTS_COL)),
    getDocs(collection(db, PERIODS_COL)),
    getDocs(collection(db, BALANCES_COL)),
    getDocs(collection(db, JOURNALS_COL)),
  ]);

  const accounts = accSnap.docs.map(d => d.data() as AccAccount);
  const periods = periodSnap.docs.map(d => d.data() as AccPeriod);
  const storedBalances = balSnap.docs.map(d => d.data() as AccBalance);
  const journals = jvSnap.docs.map(d => normalizeJournalTimestamps(d.data() as AccJournalVoucher));

  const accountMap = new Map(accounts.map(a => [a.id, a]));
  const periodMap = new Map(periods.map(p => [p.id, p]));
  const storedMovementMap = new Map<string, AccBalance>();
  storedBalances.forEach(b => {
    if (!b.isOpeningRollover) {
      storedMovementMap.set(b.id, b);
    }
  });

  const expectedAgg = new Map<
    string,
    {
      periodId: string;
      accountId: string;
      debit: number;
      credit: number;
      txCount: number;
    }
  >();

  let postedCount = 0;
  journals.forEach(j => {
    if (j.status !== 'Posted' && j.status !== 'Reversed') return;
    postedCount++;
    j.lines.forEach(l => {
      const id = makeJournalBalanceDocId(j.periodId, l.accountId);
      const cur = expectedAgg.get(id) || {
        periodId: j.periodId,
        accountId: l.accountId,
        debit: 0,
        credit: 0,
        txCount: 0,
      };
      cur.debit = roundQAR(cur.debit + Number(l.debitQAR || 0));
      cur.credit = roundQAR(cur.credit + Number(l.creditQAR || 0));
      cur.txCount += 1;
      expectedAgg.set(id, cur);
    });
  });

  const now = new Date().toISOString();
  const expectedBalances: AccBalance[] = [];
  const discrepancies: BalanceMismatchItem[] = [];

  expectedAgg.forEach((agg, id) => {
    const acc = accountMap.get(agg.accountId);
    const period = periodMap.get(agg.periodId);
    const existing = storedMovementMap.get(id);
    const normalBalance = acc?.normalBalance || existing?.normalBalance || 'Debit';
    const netChange =
      normalBalance === 'Debit'
        ? roundQAR(agg.debit - agg.credit)
        : roundQAR(agg.credit - agg.debit);

    const expectedBal: AccBalance = cleanForFirestore({
      id,
      fiscalYearId: period?.fiscalYearId || existing?.fiscalYearId || '',
      fiscalYearCode: period?.fiscalYearCode || existing?.fiscalYearCode || '',
      periodId: agg.periodId,
      periodNumber: period?.periodNumber ?? existing?.periodNumber ?? 0,
      monthKey: period?.monthKey || existing?.monthKey || '',
      accountId: agg.accountId,
      accountCode: acc?.code || existing?.accountCode || agg.accountId,
      accountNameEn: acc?.nameEn || existing?.accountNameEn || agg.accountId,
      accountType: acc?.type || existing?.accountType || 'Asset',
      normalBalance,
      debitTotal: agg.debit,
      creditTotal: agg.credit,
      netChange,
      txCount: agg.txCount,
      updatedAt: now,
      updatedBy: 'Balance Reconciler',
    });

    const drDiff = Math.abs(roundQAR((existing?.debitTotal || 0) - expectedBal.debitTotal));
    const crDiff = Math.abs(roundQAR((existing?.creditTotal || 0) - expectedBal.creditTotal));
    const txDiff = (existing?.txCount || 0) !== expectedBal.txCount;

    if (!existing || drDiff >= 0.01 || crDiff >= 0.01 || txDiff) {
      expectedBalances.push(expectedBal);
      discrepancies.push({
        balanceId: id,
        fiscalYearId: expectedBal.fiscalYearId,
        fiscalYearCode: expectedBal.fiscalYearCode,
        periodId: expectedBal.periodId,
        periodLabel: period?.label || expectedBal.periodId,
        periodNumber: expectedBal.periodNumber,
        monthKey: expectedBal.monthKey,
        accountId: expectedBal.accountId,
        accountCode: expectedBal.accountCode,
        accountNameEn: expectedBal.accountNameEn,
        issue: existing ? 'mismatch' : 'missing',
        storedDebit: roundQAR(existing?.debitTotal || 0),
        expectedDebit: expectedBal.debitTotal,
        storedCredit: roundQAR(existing?.creditTotal || 0),
        expectedCredit: expectedBal.creditTotal,
        storedTxCount: existing?.txCount || 0,
        expectedTxCount: expectedBal.txCount,
      });
    }
  });

  const zeroOutBalanceDocs: AccBalance[] = [];
  storedMovementMap.forEach((existing, id) => {
    if (expectedAgg.has(id)) return;
    if (
      Math.abs(existing.debitTotal || 0) >= 0.01 ||
      Math.abs(existing.creditTotal || 0) >= 0.01 ||
      (existing.txCount || 0) > 0
    ) {
      const period = periodMap.get(existing.periodId);
      const zeroDoc: AccBalance = cleanForFirestore({
        ...existing,
        debitTotal: 0,
        creditTotal: 0,
        netChange: 0,
        txCount: 0,
        updatedAt: now,
        updatedBy: 'Balance Reconciler',
      });
      zeroOutBalanceDocs.push(zeroDoc);
      discrepancies.push({
        balanceId: id,
        fiscalYearId: existing.fiscalYearId,
        fiscalYearCode: existing.fiscalYearCode,
        periodId: existing.periodId,
        periodLabel: period?.label || existing.periodId,
        periodNumber: existing.periodNumber,
        monthKey: existing.monthKey,
        accountId: existing.accountId,
        accountCode: existing.accountCode,
        accountNameEn: existing.accountNameEn,
        issue: 'extra',
        storedDebit: roundQAR(existing.debitTotal || 0),
        expectedDebit: 0,
        storedCredit: roundQAR(existing.creditTotal || 0),
        expectedCredit: 0,
        storedTxCount: existing.txCount || 0,
        expectedTxCount: 0,
      });
    }
  });

  discrepancies.sort(
    (a, b) =>
      a.fiscalYearCode.localeCompare(b.fiscalYearCode) ||
      a.periodNumber - b.periodNumber ||
      a.accountCode.localeCompare(b.accountCode, undefined, { numeric: true })
  );

  const tbReport = checkTrialBalanceIntegrity({
    balances: storedBalances,
    journals,
    periods,
  });

  return {
    checkedAt: now,
    journalCount: postedCount,
    storedBalanceDocCount: storedMovementMap.size,
    expectedBalanceDocCount: expectedAgg.size,
    isBalancedOverall:
      tbReport.isBalanced && discrepancies.length === 0,
    ledgerTotalDebit: tbReport.overallJournalDebit,
    ledgerTotalCredit: tbReport.overallJournalCredit,
    storedTotalDebit: tbReport.overallStoredDebit,
    storedTotalCredit: tbReport.overallStoredCredit,
    unbalancedPeriods: tbReport.unbalancedPeriods,
    discrepancies,
    expectedBalances,
    zeroOutBalanceDocs,
    hasDiscrepancies: discrepancies.length > 0 || !tbReport.isBalanced,
  };
}

export async function rebuildBalancesFromJournals(params: {
  actor: AccActor;
}): Promise<{
  updatedCount: number;
  zeroedCount: number;
  verification: BalanceVerifyResult;
}> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { actor } = params;
  if (actor.role !== 'Super Admin' && actor.role !== 'Finance/Payroll Officer') {
    throw new Error(
      'Only Super Admin or Finance/Payroll Officer may execute Apply Rebuild on acc_balances.'
    );
  }

  const preCheck = await verifyBalancesFromJournals();
  const docsToWrite: AccBalance[] = [
    ...preCheck.expectedBalances.map(b => ({ ...b, updatedBy: actor.userName })),
    ...preCheck.zeroOutBalanceDocs.map(b => ({ ...b, updatedBy: actor.userName })),
  ];

  // Keep each batch safely below Firestore's 500-write limit
  const CHUNK_SIZE = 400;
  if (docsToWrite.length === 0) {
    const batch = writeBatch(db);
    addAuditLogToBatch(batch, {
      actor,
      action: 'REBUILD_BALANCES',
      entityType: 'AccBalance',
      entityId: 'all_balances',
      summary: `Verified & confirmed acc_balances against ${preCheck.journalCount} posted journals (0 discrepancies found; Dr/Cr QAR ${preCheck.ledgerTotalDebit.toFixed(2)})`,
      before: {
        storedTotalDebit: preCheck.storedTotalDebit,
        storedTotalCredit: preCheck.storedTotalCredit,
      },
      after: {
        ledgerTotalDebit: preCheck.ledgerTotalDebit,
        ledgerTotalCredit: preCheck.ledgerTotalCredit,
        updatedCount: 0,
        zeroedCount: 0,
      },
    });
    await batch.commit();
  } else {
    for (let i = 0; i < docsToWrite.length; i += CHUNK_SIZE) {
      const chunk = docsToWrite.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      chunk.forEach(bal => {
        batch.set(doc(db, BALANCES_COL, bal.id), {
          ...cleanForFirestore(bal),
          updatedAt: serverTimestamp(),
        });
      });
      const isLastChunk = i + CHUNK_SIZE >= docsToWrite.length;
      if (isLastChunk) {
        addAuditLogToBatch(batch, {
          actor,
          action: 'REBUILD_BALANCES',
          entityType: 'AccBalance',
          entityId: 'all_balances',
          summary: `Rebuilt acc_balances from ${preCheck.journalCount} posted journals: updated ${preCheck.expectedBalances.length} and zeroed ${preCheck.zeroOutBalanceDocs.length} stale docs`,
          before: {
            storedTotalDebit: preCheck.storedTotalDebit,
            storedTotalCredit: preCheck.storedTotalCredit,
            discrepancyCount: preCheck.discrepancies.length,
          },
          after: {
            ledgerTotalDebit: preCheck.ledgerTotalDebit,
            ledgerTotalCredit: preCheck.ledgerTotalCredit,
            updatedCount: preCheck.expectedBalances.length,
            zeroedCount: preCheck.zeroOutBalanceDocs.length,
          },
        });
      }
      await batch.commit();
    }
  }

  const postCheck = await verifyBalancesFromJournals();
  return {
    updatedCount: preCheck.expectedBalances.length,
    zeroedCount: preCheck.zeroOutBalanceDocs.length,
    verification: postCheck,
  };
}

export async function validateAndTransitionPeriodStatus(params: {
  periodId: string;
  nextStatus: AccPeriodStatus;
  reason?: string;
  checker?: ApproverRef | null;
  journals: AccJournalVoucher[];
  actor: AccActor;
}): Promise<AccPeriod & { _tbWarning?: string }> {
  const { periodId, nextStatus, reason, checker, journals, actor } = params;

  if (nextStatus === 'Soft-close' || nextStatus === 'Hard-close') {
    const check = checkPeriodReadyToClose(periodId, journals);
    if (!check.canClose) {
      const sample = check.blockingJournals
        .slice(0, 3)
        .map(j => `${j.docNo} (${j.status})`)
        .join(', ');
      throw new Error(
        `Cannot ${nextStatus} this period: ${check.blockingJournals.length} Draft/Pending voucher(s) remain (${sample}). Post, reject, or move them first.`
      );
    }
  }

  const updated = await transitionPeriodStatus({
    periodId,
    nextStatus,
    reason,
    checker,
    actor,
  });

  // Automatic quick trial balance check after closing a period
  if (nextStatus === 'Soft-close' || nextStatus === 'Hard-close') {
    try {
      const [balSnap, jvSnap, pSnap] = await Promise.all([
        getDocs(collection(db, BALANCES_COL)),
        getDocs(collection(db, JOURNALS_COL)),
        getDocs(collection(db, PERIODS_COL)),
      ]);
      const freshBalances = balSnap.docs.map(d => d.data() as AccBalance);
      const freshJournals = jvSnap.docs.map(d => normalizeJournalTimestamps(d.data() as AccJournalVoucher));
      const freshPeriods = pSnap.docs.map(d => d.data() as AccPeriod);

      const periodTb = checkTrialBalanceIntegrity({
        balances: freshBalances,
        journals: freshJournals,
        periods: freshPeriods,
        targetPeriodId: periodId,
      });
      const overallTb = checkTrialBalanceIntegrity({
        balances: freshBalances,
        journals: freshJournals,
        periods: freshPeriods,
      });

      if (!periodTb.isBalanced || !overallTb.isBalanced) {
        const warningMsg =
          periodTb.message ||
          overallTb.message ||
          'Trial balance check detected a debit/credit or balance-cache mismatch.';
        const auditBatch = writeBatch(db);
        addAuditLogToBatch(auditBatch, {
          actor,
          action: 'PERIOD_CLOSE_TB_MISMATCH',
          entityType: 'AccPeriod',
          entityId: periodId,
          summary: `Trial Balance check after closing ${updated.label} flagged discrepancy: ${warningMsg}`,
          before: null,
          after: {
            periodId,
            periodBalanced: periodTb.isBalanced,
            overallBalanced: overallTb.isBalanced,
            warningMsg,
          },
        });
        await auditBatch.commit();
        return { ...updated, _tbWarning: warningMsg };
      }
    } catch {
      // Do not fail the committed period transition if the post-close diagnostic read fails
    }
  }

  return updated;
}

// ============================================================================
// YEAR-END CLOSE COMPUTATION & REAL 2-STEP REQUEST/APPROVAL WORKFLOW
// ============================================================================

export interface YearEndAccountClosingLine {
  account: AccAccount;
  debitTotal: number;
  creditTotal: number;
  closingSigned: number;
}

export interface YearEndClosePreview {
  fiscalYear: AccFiscalYear;
  closingPeriod: AccPeriod | null;
  blockingJournals: AccJournalVoucher[];
  openPeriodsCount: number;
  hardClosedFinalPeriod: boolean;
  totalRevenueQAR: number;
  totalExpenseAndCogsQAR: number;
  netProfitQAR: number;
  shareCapitalQAR: number;
  currentLegalReserveQAR: number;
  legalReserveCapPct: number;
  legalReservePct: number;
  legalReserveRuleVersionId?: string;
  legalReserveCapQAR: number;
  remainingCapRoomQAR: number;
  suggestedLegalReserveTransferQAR: number;
  retainedEarningsAccountId: string;
  legalReserveAccountId: string;
  pnlAccountsToClose: YearEndAccountClosingLine[];
  balanceSheetRollover: Array<{
    account: AccAccount;
    closingDebit: number;
    closingCredit: number;
    closingSigned: number;
  }>;
  readyToExecute: boolean;
  blockingReasons: string[];
}

function buildAccountFyTotals(params: {
  account: AccAccount;
  fiscalYear: AccFiscalYear;
  fiscalYears: AccFiscalYear[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
}): { debitTotal: number; creditTotal: number; closingSigned: number } {
  const { account, fiscalYear, fiscalYears, balances, journals } = params;
  const open = getFiscalYearOpeningForAccount({
    account,
    fiscalYear,
    fiscalYears,
    balances,
  });

  // Use acc_balances for movements in this FY (fallback to posted journals if balances not yet written)
  const fyPeriodBalances = balances.filter(
    b => b.fiscalYearId === fiscalYear.id && b.accountId === account.id && !b.isOpeningRollover
  );

  let moveDebit = 0;
  let moveCredit = 0;
  if (fyPeriodBalances.length > 0) {
    moveDebit = roundQAR(fyPeriodBalances.reduce((s, b) => s + b.debitTotal, 0));
    moveCredit = roundQAR(fyPeriodBalances.reduce((s, b) => s + b.creditTotal, 0));
  } else {
    journals
      .filter(
        j =>
          j.fiscalYearId === fiscalYear.id &&
          (j.status === 'Posted' || j.status === 'Reversed')
      )
      .forEach(j => {
        j.lines.forEach(l => {
          if (l.accountId === account.id) {
            moveDebit = roundQAR(moveDebit + l.debitQAR);
            moveCredit = roundQAR(moveCredit + l.creditQAR);
          }
        });
      });
  }

  const debitTotal = roundQAR(open.openingDebit + moveDebit);
  const creditTotal = roundQAR(open.openingCredit + moveCredit);
  const closingSigned = computeOpeningBalanceSigned(account.normalBalance, debitTotal, creditTotal);
  return { debitTotal, creditTotal, closingSigned };
}

export function previewYearEndClose(params: {
  fiscalYearId: string;
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  accounts: AccAccount[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
}): YearEndClosePreview {
  const { fiscalYearId, fiscalYears, periods, accounts, balances, journals, settings, rateSettings } = params;
  const fiscalYear = fiscalYears.find(y => y.id === fiscalYearId);
  if (!fiscalYear) {
    throw new Error('Selected fiscal year was not found.');
  }

  const fyPeriods = periods
    .filter(p => p.fiscalYearId === fiscalYear.id)
    .sort((a, b) => a.periodNumber - b.periodNumber);
  const closingPeriod = fyPeriods[fyPeriods.length - 1] || null;
  const openPeriodsCount = fyPeriods.filter(p => p.status === 'Open').length;
  const hardClosedFinalPeriod = closingPeriod?.status === 'Hard-close';

  const blockingJournals = journals.filter(
    j =>
      j.fiscalYearId === fiscalYear.id &&
      (j.status === 'Draft' || j.status === 'Pending Approval')
  );

  const postingAccounts = accounts.filter(a => a.level === 'Posting');
  const isPnlType = (t: AccAccount['type']) =>
    t === 'Revenue' || t === 'COGS' || t === 'OperatingExpense' || t === 'FinanceOther';

  const pnlAccountsToClose: YearEndAccountClosingLine[] = [];
  const balanceSheetRollover: YearEndClosePreview['balanceSheetRollover'] = [];
  let totalRevenueQAR = 0;
  let totalExpenseAndCogsQAR = 0;

  const shareCapitalId = settings.statutoryReserve?.shareCapitalAccountId || 'acc_3111';
  const legalReserveId = settings.statutoryReserve?.legalReserveAccountId || 'acc_3112';
  const retainedEarningsId = settings.defaultMappings.retainedEarningsAccountId || 'acc_3113';

  let shareCapitalQAR = 0;
  let currentLegalReserveQAR = 0;

  postingAccounts.forEach(acc => {
    const totals = buildAccountFyTotals({
      account: acc,
      fiscalYear,
      fiscalYears,
      balances,
      journals,
    });

    if (acc.id === shareCapitalId) {
      shareCapitalQAR = Math.max(0, totals.closingSigned);
    }
    if (acc.id === legalReserveId) {
      currentLegalReserveQAR = Math.max(0, totals.closingSigned);
    }

    if (isPnlType(acc.type)) {
      const netCreditMinusDebit = roundQAR(totals.creditTotal - totals.debitTotal);
      if (Math.abs(netCreditMinusDebit) >= 0.005) {
        pnlAccountsToClose.push({
          account: acc,
          debitTotal: totals.debitTotal,
          creditTotal: totals.creditTotal,
          closingSigned: totals.closingSigned,
        });
      }
      if (netCreditMinusDebit >= 0) {
        totalRevenueQAR = roundQAR(totalRevenueQAR + netCreditMinusDebit);
      } else {
        totalExpenseAndCogsQAR = roundQAR(totalExpenseAndCogsQAR + Math.abs(netCreditMinusDebit));
      }
    } else {
      const net = roundQAR(totals.debitTotal - totals.creditTotal);
      const closingDebit = net > 0 ? net : 0;
      const closingCredit = net < 0 ? Math.abs(net) : 0;
      balanceSheetRollover.push({
        account: acc,
        closingDebit,
        closingCredit,
        closingSigned: totals.closingSigned,
      });
    }
  });

  const netProfitQAR = roundQAR(totalRevenueQAR - totalExpenseAndCogsQAR);
  const reserveRule = getEffectiveLegalReserveRule(rateSettings, settings, fiscalYear.endDate);
  const legalReservePct = Math.max(0, Math.min(100, Number(reserveRule.value.legalReservePct ?? 10)));
  const legalReserveCapPct = Math.max(0, Math.min(100, Number(reserveRule.value.legalReserveCapPct ?? 50)));
  const legalReserveCapQAR = roundQAR(shareCapitalQAR * (legalReserveCapPct / 100));
  const remainingCapRoomQAR = Math.max(0, roundQAR(legalReserveCapQAR - currentLegalReserveQAR));
  const rawSuggested = netProfitQAR > 0 ? roundQAR(netProfitQAR * (legalReservePct / 100)) : 0;
  const suggestedLegalReserveTransferQAR =
    shareCapitalQAR > 0 ? Math.min(rawSuggested, remainingCapRoomQAR) : rawSuggested;

  const blockingReasons: string[] = [];
  if (fiscalYear.status !== 'Open' && fiscalYear.status !== 'Closing') {
    blockingReasons.push(`Fiscal year ${fiscalYear.code} is already Closed.`);
  }
  if (!closingPeriod) {
    blockingReasons.push('No accounting periods found for this fiscal year.');
  } else if (hardClosedFinalPeriod) {
    blockingReasons.push(`Final period (${closingPeriod.label}) is Hard-closed; Super Admin must unlock to Soft-close before posting the closing entry.`);
  }
  if (blockingJournals.length > 0) {
    blockingReasons.push(`${blockingJournals.length} Draft or Pending Approval journal(s) remain in ${fiscalYear.code}.`);
  }
  if (!accounts.some(a => a.id === retainedEarningsId && a.active && a.level === 'Posting')) {
    blockingReasons.push('Retained Earnings GL mapping is missing or inactive.');
  }

  return {
    fiscalYear,
    closingPeriod,
    blockingJournals,
    openPeriodsCount,
    hardClosedFinalPeriod,
    totalRevenueQAR,
    totalExpenseAndCogsQAR,
    netProfitQAR,
    shareCapitalQAR,
    currentLegalReserveQAR,
    legalReserveCapPct,
    legalReservePct,
    legalReserveRuleVersionId: reserveRule.versionId,
    legalReserveCapQAR,
    remainingCapRoomQAR,
    suggestedLegalReserveTransferQAR,
    retainedEarningsAccountId: retainedEarningsId,
    legalReserveAccountId: legalReserveId,
    pnlAccountsToClose,
    balanceSheetRollover,
    readyToExecute: blockingReasons.length === 0,
    blockingReasons,
  };
}

export async function fetchYearEndCloseRequests(): Promise<AccYearEndCloseRequest[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(
      query(collection(db, YEAR_END_REQUESTS_COL), orderBy('createdAt', 'desc'))
    );
    return snap.docs.map(d => d.data() as AccYearEndCloseRequest);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, YEAR_END_REQUESTS_COL);
    throw err;
  }
}

export function canUserApproveYearEndClose(params: {
  request: AccYearEndCloseRequest;
  currentUser?: Employee | null;
  currentRole?: string | null;
  workflowConfigs: ApprovalWorkflowConfig[];
}): { allowed: boolean; reason?: string } {
  const { request, currentUser, currentRole, workflowConfigs } = params;
  const uid = currentUser?.id || '';
  const empNo = (currentUser?.empNo || '').trim();
  const authUid = auth.currentUser?.uid || '';

  // STRICT Maker != Checker: NEVER allow self-approval for Year-End Close
  const isMaker =
    (uid && uid === request.makerId) ||
    (empNo && request.makerEmpNo && empNo === request.makerEmpNo.trim()) ||
    (authUid && request.makerUid && authUid === request.makerUid);

  if (isMaker) {
    return {
      allowed: false,
      reason: 'Maker and Checker must be two distinct users logged in separately for Year-End Close.',
    };
  }

  const allowedGm = authorizeWorkflowStageAction({
    moduleKey: 'accountingPeriodClose',
    stageKey: 'gmSignOff',
    currentUser,
    currentRole,
    configs: workflowConfigs,
    fallbackRoles: ['General Manager', 'Super Admin'],
  });
  const allowedFinance = authorizeWorkflowStageAction({
    moduleKey: 'accountingPeriodClose',
    stageKey: 'financeReview',
    currentUser,
    currentRole,
    configs: workflowConfigs,
    fallbackRoles: ['General Manager', 'Super Admin', 'Finance/Payroll Officer'],
  });

  if (!allowedGm && !allowedFinance) {
    return {
      allowed: false,
      reason:
        'Your user/role is not authorized on the Accounting Period Close approval workflow (Finance Review / GM Sign-Off).',
    };
  }
  return { allowed: true };
}

export async function createYearEndCloseRequest(params: {
  fiscalYearId: string;
  nextFiscalYearId: string;
  transferLegalReserve: boolean;
  legalReserveTransferAmountQAR: number;
  notes?: string;
  rateSettings?: AccRateSettings | null;
  actor: AccActor;
}): Promise<AccYearEndCloseRequest> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const {
    fiscalYearId,
    nextFiscalYearId,
    transferLegalReserve,
    legalReserveTransferAmountQAR,
    notes,
    rateSettings: passedRateSettings,
    actor,
  } = params;

  if (!fiscalYearId || !nextFiscalYearId || fiscalYearId === nextFiscalYearId) {
    throw new Error('Select both the closing Fiscal Year and a different Open next Fiscal Year.');
  }

  const authUid = auth.currentUser?.uid || '';
  if (!authUid) {
    throw new Error('Authenticated session required to submit a Year-End Close request.');
  }

  // Fresh read & validation from Firestore
  const [fyListSnap, periodSnap, accSnap, balSnap, jvSnap, settingsSnap, rateSnap, reqsSnap] = await Promise.all([
    getDocs(collection(db, FISCAL_YEARS_COL)),
    getDocs(collection(db, PERIODS_COL)),
    getDocs(collection(db, ACCOUNTS_COL)),
    getDocs(collection(db, BALANCES_COL)),
    getDocs(collection(db, JOURNALS_COL)),
    getDoc(doc(db, SETTINGS_COL, 'default')),
    passedRateSettings !== undefined
      ? Promise.resolve(null)
      : getDoc(doc(db, RATE_SETTINGS_COL, 'default')).catch(() => null),
    getDocs(collection(db, YEAR_END_REQUESTS_COL)),
  ]);

  const fiscalYears = fyListSnap.docs.map(d => d.data() as AccFiscalYear);
  const periods = periodSnap.docs.map(d => d.data() as AccPeriod);
  const accounts = accSnap.docs.map(d => d.data() as AccAccount);
  const balances = balSnap.docs.map(d => d.data() as AccBalance);
  const journals = jvSnap.docs.map(d => normalizeJournalTimestamps(d.data() as AccJournalVoucher));
  const closingFy = fiscalYears.find(y => y.id === fiscalYearId);
  const nextFy = fiscalYears.find(y => y.id === nextFiscalYearId);

  if (!closingFy || closingFy.status !== 'Open') {
    throw new Error(`Fiscal year ${closingFy?.code || fiscalYearId} is not Open.`);
  }
  if (!nextFy || nextFy.status !== 'Open') {
    throw new Error('Rollover target Fiscal Year must be Open.');
  }

  const existingReqs = reqsSnap.docs.map(d => d.data() as AccYearEndCloseRequest);
  const pendingDup = existingReqs.find(
    r => r.fiscalYearId === fiscalYearId && r.status === 'Pending'
  );
  if (pendingDup) {
    throw new Error(
      `A Pending Year-End Close request (${pendingDup.id}) already exists for ${closingFy.code}, submitted by ${pendingDup.makerName}. Another authorized checker must approve or reject it.`
    );
  }

  const settings = settingsSnap.exists()
    ? (settingsSnap.data() as AccSettings)
    : buildDefaultAccSettings('anupom_trading', 1);
  const resolvedRateSettings =
    passedRateSettings !== undefined
      ? passedRateSettings
      : rateSnap && rateSnap.exists()
        ? (rateSnap.data() as AccRateSettings)
        : null;

  validateMappings(accounts, settings, { modules: ['core', 'legalReserve'], throwOnError: true });

  const freshPreview = previewYearEndClose({
    fiscalYearId,
    fiscalYears,
    periods,
    accounts,
    balances,
    journals,
    settings,
    rateSettings: resolvedRateSettings,
  });

  if (!freshPreview.readyToExecute) {
    throw new Error(freshPreview.blockingReasons[0] || 'Pre-close checks blocked submission.');
  }

  const reserveTransfer =
    transferLegalReserve && freshPreview.netProfitQAR > 0
      ? roundQAR(Math.max(0, Number(legalReserveTransferAmountQAR || 0)))
      : 0;
  if (reserveTransfer > freshPreview.netProfitQAR + 0.005) {
    throw new Error('Legal reserve transfer cannot exceed fiscal year Net Profit.');
  }
  if (
    freshPreview.shareCapitalQAR > 0 &&
    reserveTransfer > freshPreview.remainingCapRoomQAR + 0.005
  ) {
    throw new Error(
      `Legal reserve transfer exceeds ${freshPreview.legalReserveCapPct}% capital cap (max room: QAR ${freshPreview.remainingCapRoomQAR.toFixed(2)}).`
    );
  }

  const id = `yecreq_${fiscalYearId}_${Date.now().toString(36)}`;
  const now = new Date().toISOString();
  const requestRecord: AccYearEndCloseRequest = cleanForFirestore({
    id,
    fiscalYearId: closingFy.id,
    fiscalYearCode: closingFy.code,
    nextFiscalYearId: nextFy.id,
    nextFiscalYearCode: nextFy.code,
    status: 'Pending',
    transferLegalReserve: Boolean(transferLegalReserve),
    legalReserveTransferAmountQAR: reserveTransfer,
    previewNetProfitQAR: freshPreview.netProfitQAR,
    ratePctApplied: freshPreview.legalReservePct,
    ruleVersionId: freshPreview.legalReserveRuleVersionId,
    notes: (notes || '').trim() || undefined,
    makerId: actor.userId,
    makerUid: authUid,
    makerEmpNo: actor.empNo,
    makerName: actor.userName,
    makerRole: actor.role,
    createdAt: now,
    updatedAt: now,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, YEAR_END_REQUESTS_COL, id), requestRecord);
  addAuditLogToBatch(batch, {
    actor,
    action: 'CREATE_YEAR_END_CLOSE_REQUEST',
    entityType: 'AccYearEndRequest',
    entityId: id,
    summary: `Submitted Year-End Close request for ${closingFy.code} -> ${nextFy.code} (Est. Net Profit QAR ${freshPreview.netProfitQAR.toFixed(2)}, Legal Reserve QAR ${reserveTransfer.toFixed(2)})`,
    before: null,
    after: {
      fiscalYearId: closingFy.id,
      nextFiscalYearId: nextFy.id,
      reserveTransfer,
      makerName: actor.userName,
    },
  });
  await batch.commit();
  return requestRecord;
}

export async function rejectYearEndCloseRequest(params: {
  requestId: string;
  reason: string;
  currentUser?: Employee | null;
  currentRole?: string | null;
  workflowConfigs: ApprovalWorkflowConfig[];
  actor: AccActor;
}): Promise<AccYearEndCloseRequest> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { requestId, reason, currentUser, currentRole, workflowConfigs, actor } = params;
  if (!reason.trim() || reason.trim().length < 3) {
    throw new Error('Provide a rejection reason (at least 3 characters).');
  }

  const reqRef = doc(db, YEAR_END_REQUESTS_COL, requestId);
  const reqSnap = await getDoc(reqRef);
  if (!reqSnap.exists()) throw new Error('Year-End Close request was not found.');
  const req = reqSnap.data() as AccYearEndCloseRequest;
  if (req.status !== 'Pending') {
    throw new Error(`Request is already ${req.status}.`);
  }

  const perm = canUserApproveYearEndClose({
    request: req,
    currentUser,
    currentRole,
    workflowConfigs,
  });
  if (!perm.allowed) {
    throw new Error(perm.reason || 'Not authorized to reject Year-End Close request.');
  }

  const authUid = auth.currentUser?.uid || '';
  if (req.makerId === actor.userId || (req.makerUid && authUid && req.makerUid === authUid)) {
    throw new Error('Maker cannot reject their own Year-End Close request.');
  }

  const now = new Date().toISOString();
  const updated: AccYearEndCloseRequest = cleanForFirestore({
    ...req,
    status: 'Rejected',
    checkerId: actor.userId,
    checkerUid: authUid,
    checkerEmpNo: actor.empNo,
    checkerName: actor.userName,
    rejectedReason: reason.trim(),
    rejectedAt: now,
    updatedAt: now,
  });

  const batch = writeBatch(db);
  batch.set(reqRef, updated);
  addAuditLogToBatch(batch, {
    actor,
    action: 'REJECT_YEAR_END_CLOSE_REQUEST',
    entityType: 'AccYearEndRequest',
    entityId: req.id,
    summary: `Rejected Year-End Close request for ${req.fiscalYearCode}: ${reason.trim()}`,
    before: { status: 'Pending' },
    after: { status: 'Rejected', rejectedReason: reason.trim() },
  });
  await batch.commit();
  return updated;
}

/**
 * Executes an approved Year-End Close using the strict 3-step server/Firestore verification sequence:
 * Step A: Atomically lock the Fiscal Year to status 'Closing' so all new postings are rejected.
 * Step B: Recompute P&L closing entries, legal reserve caps, and BS rollover strictly from fresh Firestore data;
 *         assert zero P&L balances post-close and exact Debit == Credit parity. Roll back 'Closing' -> 'Open' on any failure.
 * Step C: Commit closing JV, rollover balances, fiscal year 'Closed', and request 'Executed' in a single transaction.
 */
export async function executeYearEndCloseRequest(params: {
  requestId: string;
  currentUser?: Employee | null;
  currentRole?: string | null;
  workflowConfigs: ApprovalWorkflowConfig[];
  actor: AccActor;
}) {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { requestId, currentUser, currentRole, workflowConfigs, actor } = params;
  const authUid = auth.currentUser?.uid || '';
  if (!authUid) {
    throw new Error('Authenticated Firebase session required to execute Year-End Close.');
  }

  const reqRef = doc(db, YEAR_END_REQUESTS_COL, requestId);
  const reqSnap = await getDoc(reqRef);
  if (!reqSnap.exists()) {
    throw new Error('Year-End Close request was not found.');
  }
  const req = reqSnap.data() as AccYearEndCloseRequest;
  if (req.status !== 'Pending') {
    throw new Error(`Year-End Close request ${req.id} is already ${req.status}.`);
  }

  const perm = canUserApproveYearEndClose({
    request: req,
    currentUser,
    currentRole,
    workflowConfigs,
  });
  if (!perm.allowed) {
    throw new Error(perm.reason || 'You are not authorized to approve & execute Year-End Close.');
  }

  if (req.makerId === actor.userId || (req.makerUid && req.makerUid === authUid)) {
    throw new Error('Maker and Checker must be different users to execute Year-End Close.');
  }

  // --------------------------------------------------------------------------
  // STEP A: Atomically transition Fiscal Year status Open -> Closing
  // --------------------------------------------------------------------------
  const fyRef = doc(db, FISCAL_YEARS_COL, req.fiscalYearId);
  const stepATime = new Date().toISOString();
  await runTransaction(db, async tx => {
    const fySnap = await tx.get(fyRef);
    if (!fySnap.exists()) {
      throw new Error(`Fiscal year ${req.fiscalYearCode} does not exist.`);
    }
    const fy = fySnap.data() as AccFiscalYear;
    if (fy.status !== 'Open') {
      throw new Error(
        `Cannot lock Fiscal Year ${fy.code} for closing: current status is "${fy.status}".`
      );
    }
    tx.set(
      fyRef,
      cleanForFirestore({
        ...fy,
        status: 'Closing',
        updatedAt: stepATime,
        updatedBy: actor.userName,
      })
    );
    setAuditLogInTransaction(tx, {
      actor,
      action: 'YEAR_END_CLOSE_LOCKED',
      entityType: 'AccFiscalYear',
      entityId: fy.id,
      summary: `Locked Fiscal Year ${fy.code} (status: Closing) prior to server-side Year-End Close recomputation`,
      before: { status: 'Open' },
      after: { status: 'Closing', requestId: req.id },
    });
  });

  // --------------------------------------------------------------------------
  // STEP B & STEP C inside try/catch — any failure rolls FY back Closing -> Open
  // --------------------------------------------------------------------------
  try {
    // STEP B: Fresh Firestore reads (never trusting client preview)
    const [accSnap, periodSnap, balSnap, jvSnap, fyAllSnap, settingsSnap, rateSnap] = await Promise.all([
      getDocs(collection(db, ACCOUNTS_COL)),
      getDocs(collection(db, PERIODS_COL)),
      getDocs(collection(db, BALANCES_COL)),
      getDocs(collection(db, JOURNALS_COL)),
      getDocs(collection(db, FISCAL_YEARS_COL)),
      getDoc(doc(db, SETTINGS_COL, 'default')),
      getDoc(doc(db, RATE_SETTINGS_COL, 'default')).catch(() => null),
    ]);

    const accounts = accSnap.docs.map(d => d.data() as AccAccount);
    const periods = periodSnap.docs.map(d => d.data() as AccPeriod);
    const balances = balSnap.docs.map(d => d.data() as AccBalance);
    const journals = jvSnap.docs.map(d => normalizeJournalTimestamps(d.data() as AccJournalVoucher));
    const fiscalYears = fyAllSnap.docs.map(d => d.data() as AccFiscalYear);
    const settings = settingsSnap.exists()
      ? (settingsSnap.data() as AccSettings)
      : buildDefaultAccSettings('anupom_trading', 1);
    const rateSettings =
      rateSnap && rateSnap.exists() ? (rateSnap.data() as AccRateSettings) : null;

    validateMappings(accounts, settings, {
      modules: ['core', 'legalReserve'],
      throwOnError: true,
    });

    const freshPreview = previewYearEndClose({
      fiscalYearId: req.fiscalYearId,
      fiscalYears,
      periods,
      accounts,
      balances,
      journals,
      settings,
      rateSettings,
    });

    if (freshPreview.fiscalYear.status !== 'Closing') {
      throw new Error(
        `Fiscal year ${freshPreview.fiscalYear.code} expected status "Closing" in Step B, found "${freshPreview.fiscalYear.status}".`
      );
    }
    if (!freshPreview.closingPeriod) {
      throw new Error(`No closing period found for ${freshPreview.fiscalYear.code}.`);
    }
    if (freshPreview.hardClosedFinalPeriod) {
      throw new Error(
        `Final period ${freshPreview.closingPeriod.label} is Hard-closed; Super Admin must unlock to Soft-close before executing Year-End Close.`
      );
    }
    if (freshPreview.blockingJournals.length > 0) {
      throw new Error(
        `${freshPreview.blockingJournals.length} Draft or Pending Approval journal(s) remain in ${freshPreview.fiscalYear.code}.`
      );
    }

    const nextFy = fiscalYears.find(y => y.id === req.nextFiscalYearId);
    if (!nextFy || nextFy.status !== 'Open' || nextFy.id === req.fiscalYearId) {
      throw new Error(
        `Target next Fiscal Year (${req.nextFiscalYearCode}) must exist and be Open.`
      );
    }

    // Legal reserve recomputation & cap verification
    let reserveTransfer = 0;
    if (req.transferLegalReserve && freshPreview.netProfitQAR > 0) {
      reserveTransfer = roundQAR(Math.max(0, Number(req.legalReserveTransferAmountQAR || 0)));
      if (reserveTransfer > roundQAR(freshPreview.netProfitQAR + 0.005)) {
        throw new Error(
          `Legal reserve transfer (QAR ${reserveTransfer.toFixed(2)}) exceeds recomputed FY Net Profit (QAR ${freshPreview.netProfitQAR.toFixed(2)}).`
        );
      }
      if (
        freshPreview.shareCapitalQAR > 0 &&
        reserveTransfer > roundQAR(freshPreview.remainingCapRoomQAR + 0.005)
      ) {
        throw new Error(
          `Legal reserve transfer (QAR ${reserveTransfer.toFixed(2)}) exceeds remaining ${freshPreview.legalReserveCapPct}% statutory capital cap room (QAR ${freshPreview.remainingCapRoomQAR.toFixed(2)}).`
        );
      }
    }

    // Construct closingLines strictly from recomputed P&L totals
    const closingLines: JournalLineInput[] = [];
    const closingDeltaByAcc = new Map<string, { debit: number; credit: number }>();

    freshPreview.pnlAccountsToClose.forEach(item => {
      const netCreditMinusDebit = roundQAR(item.creditTotal - item.debitTotal);
      if (netCreditMinusDebit > 0) {
        closingLines.push({
          accountId: item.account.id,
          debitForeign: netCreditMinusDebit,
          creditForeign: 0,
          description: `Year-end close: ${item.account.code} ${item.account.nameEn}`,
        });
        closingDeltaByAcc.set(item.account.id, { debit: netCreditMinusDebit, credit: 0 });
      } else if (netCreditMinusDebit < 0) {
        const amt = Math.abs(netCreditMinusDebit);
        closingLines.push({
          accountId: item.account.id,
          debitForeign: 0,
          creditForeign: amt,
          description: `Year-end close: ${item.account.code} ${item.account.nameEn}`,
        });
        closingDeltaByAcc.set(item.account.id, { debit: 0, credit: amt });
      }
    });

    if (reserveTransfer > 0) {
      closingLines.push({
        accountId: freshPreview.legalReserveAccountId,
        debitForeign: 0,
        creditForeign: reserveTransfer,
        description: `Statutory Legal Reserve transfer (${freshPreview.legalReservePct}% up to ${freshPreview.legalReserveCapPct}% capital cap)`,
      });
    }

    const retainedDelta = roundQAR(freshPreview.netProfitQAR - reserveTransfer);
    if (retainedDelta > 0) {
      closingLines.push({
        accountId: freshPreview.retainedEarningsAccountId,
        debitForeign: 0,
        creditForeign: retainedDelta,
        description: `Net profit transferred to Retained Earnings (${freshPreview.fiscalYear.code})`,
      });
    } else if (retainedDelta < 0) {
      closingLines.push({
        accountId: freshPreview.retainedEarningsAccountId,
        debitForeign: Math.abs(retainedDelta),
        creditForeign: 0,
        description: `Net loss transferred to Retained Earnings (${freshPreview.fiscalYear.code})`,
      });
    }

    // Assertion 1: Closing journal debits == credits
    const closingTotalDr = roundQAR(closingLines.reduce((s, l) => s + l.debitForeign, 0));
    const closingTotalCr = roundQAR(closingLines.reduce((s, l) => s + l.creditForeign, 0));
    const closingDiff = roundQAR(closingTotalDr - closingTotalCr);
    if (Math.abs(closingDiff) >= 0.005) {
      throw new Error(
        `Recomputed Year-End Closing journal is out of balance: Debits QAR ${closingTotalDr.toFixed(2)} vs Credits QAR ${closingTotalCr.toFixed(2)} (diff QAR ${closingDiff.toFixed(2)}).`
      );
    }

    // Assertion 2: Every P&L account nets to zero after applying the closing entry
    const isPnlType = (t: AccAccount['type']) =>
      t === 'Revenue' || t === 'COGS' || t === 'OperatingExpense' || t === 'FinanceOther';
    const nonZeroPnlResidual: string[] = [];
    accounts
      .filter(a => a.level === 'Posting' && isPnlType(a.type))
      .forEach(acc => {
        const totals = buildAccountFyTotals({
          account: acc,
          fiscalYear: freshPreview.fiscalYear,
          fiscalYears,
          balances,
          journals,
        });
        const delta = closingDeltaByAcc.get(acc.id) || { debit: 0, credit: 0 };
        const postCloseNet = roundQAR(
          totals.creditTotal + delta.credit - (totals.debitTotal + delta.debit)
        );
        if (Math.abs(postCloseNet) >= 0.005) {
          nonZeroPnlResidual.push(`${acc.code} (${postCloseNet.toFixed(2)} QAR)`);
        }
      });
    if (nonZeroPnlResidual.length > 0) {
      throw new Error(
        `Post-close P&L zeroing check failed on ${nonZeroPnlResidual.length} account(s): ${nonZeroPnlResidual.slice(0, 5).join(', ')}.`
      );
    }

    // Construct rolloverBalances strictly from recomputed BS balances
    const rolloverBalances = freshPreview.balanceSheetRollover.map(row => {
      let debit = row.closingDebit;
      let credit = row.closingCredit;
      if (row.account.id === freshPreview.legalReserveAccountId && reserveTransfer > 0) {
        const nextNet = roundQAR(credit - debit + reserveTransfer);
        debit = nextNet < 0 ? Math.abs(nextNet) : 0;
        credit = nextNet > 0 ? nextNet : 0;
      } else if (row.account.id === freshPreview.retainedEarningsAccountId && retainedDelta !== 0) {
        const nextNet = roundQAR(credit - debit + retainedDelta);
        debit = nextNet < 0 ? Math.abs(nextNet) : 0;
        credit = nextNet > 0 ? nextNet : 0;
      }
      return {
        accountId: row.account.id,
        debit,
        credit,
      };
    });

    // Assertion 3: Rollover Balance Sheet debits == credits
    const rolloverDr = roundQAR(rolloverBalances.reduce((s, r) => s + r.debit, 0));
    const rolloverCr = roundQAR(rolloverBalances.reduce((s, r) => s + r.credit, 0));
    const rolloverDiff = roundQAR(rolloverDr - rolloverCr);
    if (Math.abs(rolloverDiff) >= 0.005) {
      throw new Error(
        `Recomputed Balance Sheet rollover is unbalanced: Debits QAR ${rolloverDr.toFixed(2)} vs Credits QAR ${rolloverCr.toFixed(2)} (diff QAR ${rolloverDiff.toFixed(2)}). Check prior-year opening balances and rebuild period balances before retrying.`
      );
    }

    const checkerRef: ApproverRef = {
      employeeId: actor.userId,
      empNo: actor.empNo,
      name: actor.userName,
      designation: actor.role,
      department: currentUser?.department || '',
      email: currentUser?.email || '',
    };

    // STEP C: Execute atomically in a single Firestore transaction
    return await executeYearEndClosePosting({
      fiscalYearId: freshPreview.fiscalYear.id,
      closingPeriodId: freshPreview.closingPeriod.id,
      closingDate: freshPreview.closingPeriod.endDate,
      nextFiscalYearId: nextFy.id,
      closingLines,
      rolloverBalances,
      netProfitQAR: freshPreview.netProfitQAR,
      legalReserveTransferQAR: reserveTransfer,
      checker: checkerRef,
      makerId: req.makerId,
      makerUid: req.makerUid,
      makerEmpNo: req.makerEmpNo,
      makerName: req.makerName,
      makerRole: req.makerRole,
      yearEndRequestId: req.id,
      ratePctApplied: freshPreview.legalReservePct,
      ruleVersionId: freshPreview.legalReserveRuleVersionId,
      actor,
    });
  } catch (err: any) {
    const failureMsg = err?.message || 'Year-End Close verification or commit failed.';
    try {
      const rollbackTime = new Date().toISOString();
      await runTransaction(db, async tx => {
        const fySnap = await tx.get(fyRef);
        if (!fySnap.exists()) return;
        const fy = fySnap.data() as AccFiscalYear;
        if (fy.status === 'Closing') {
          tx.set(
            fyRef,
            cleanForFirestore({
              ...fy,
              status: 'Open',
              updatedAt: rollbackTime,
              updatedBy: actor.userName,
            })
          );
        }
        setAuditLogInTransaction(tx, {
          actor,
          action: 'YEAR_END_CLOSE_FAILED',
          entityType: 'AccYearEndClose',
          entityId: req.fiscalYearId,
          summary: `Year-End Close aborted for ${req.fiscalYearCode} (reverted Closing -> Open): ${failureMsg}`,
          before: { status: 'Closing', requestId: req.id },
          after: { status: 'Open', error: failureMsg },
        });
      });
    } catch {
      // Preserve primary failure message if rollback audit fails
    }
    throw new Error(failureMsg);
  }
}
