import { collection, getDocs, query } from 'firebase/firestore';
import { db, handleFirestoreError, isFirestoreQuotaExhausted, OperationType } from '../../firebase';
import { roundQAR } from '../../utils/qatarDateMoney';
import { normalizeFsTimestamp } from './postingEngine';
import {
  AccAccount,
  AccBalance,
  AccFiscalYear,
  AccJournalVoucher,
  AccNormalBalance,
  AccPeriod,
  computeOpeningBalanceSigned,
} from './accountingTypes';

const BALANCES_COLLECTION = 'acc_balances';

export interface AccountLedgerRow {
  id: string;
  journalId: string;
  docNo: string;
  journalType: string;
  status: string;
  journalDate: string;
  periodId: string;
  periodLabel: string;
  narration: string;
  lineDescription?: string;
  referenceNo?: string;
  costCentre?: string;
  currency: string;
  exchangeRate: number;
  debitQAR: number;
  creditQAR: number;
  runningBalance: number;
  makerName: string;
  checkerName?: string;
}

export interface AccountLedgerSummary {
  account: AccAccount;
  normalBalance: AccNormalBalance;
  openingDebit: number;
  openingCredit: number;
  openingBalance: number;
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
  closingBalance: number;
  rows: AccountLedgerRow[];
}

export async function fetchBalances(): Promise<AccBalance[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, BALANCES_COLLECTION)));
    return snap.docs.map(d => {
      const data = d.data() as AccBalance;
      return {
        ...data,
        updatedAt: normalizeFsTimestamp((data as any).updatedAt, ''),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, BALANCES_COLLECTION);
    throw err;
  }
}

export function getFiscalYearOpeningForAccount(params: {
  account: AccAccount;
  fiscalYear?: AccFiscalYear | null;
  fiscalYears: AccFiscalYear[];
  balances: AccBalance[];
}): { openingDebit: number; openingCredit: number; openingBalance: number } {
  const { account, fiscalYear, fiscalYears, balances } = params;

  if (fiscalYear) {
    const rolloverDoc = balances.find(
      b =>
        b.fiscalYearId === fiscalYear.id &&
        b.accountId === account.id &&
        b.isOpeningRollover === true
    );
    if (rolloverDoc) {
      return {
        openingDebit: roundQAR(rolloverDoc.debitTotal),
        openingCredit: roundQAR(rolloverDoc.creditTotal),
        openingBalance: roundQAR(rolloverDoc.netChange),
      };
    }
  }

  // Fallback to COA opening snapshot for initial/active un-rolled-forward FY
  const sortedYears = [...fiscalYears].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const isInitialOrLatestOpen =
    !fiscalYear ||
    sortedYears.length <= 1 ||
    (sortedYears.findIndex(y => y.id === fiscalYear.id) === 0 && !fiscalYear.closedAt) ||
    fiscalYear.status === 'Open';

  if (isInitialOrLatestOpen) {
    const d = roundQAR(account.openingDebit || 0);
    const c = roundQAR(account.openingCredit || 0);
    return {
      openingDebit: d,
      openingCredit: c,
      openingBalance: computeOpeningBalanceSigned(account.normalBalance, d, c),
    };
  }

  return { openingDebit: 0, openingCredit: 0, openingBalance: 0 };
}

export function computeAccountLedger(params: {
  account: AccAccount;
  fiscalYear?: AccFiscalYear | null;
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  startDate?: string;
  endDate?: string;
  costCentreFilter?: string;
}): AccountLedgerSummary {
  const {
    account,
    fiscalYear,
    fiscalYears,
    balances,
    journals,
    startDate,
    endDate,
    costCentreFilter,
  } = params;

  const cleanCc = (costCentreFilter || '').trim().toLowerCase();
  const baseOpening = getFiscalYearOpeningForAccount({
    account,
    fiscalYear,
    fiscalYears,
    balances,
  });

  const isPostedOrReversed = (j: AccJournalVoucher) =>
    j.status === 'Posted' || j.status === 'Reversed';

  const fyStart = fiscalYear?.startDate || '';
  const fyEnd = fiscalYear?.endDate || '';
  const effStart = startDate || fyStart || '0000-01-01';
  const effEnd = endDate || fyEnd || '9999-12-31';

  // Posted vouchers belonging to this scope (either matching fiscalYearId or within date window)
  const relevantJournals = journals
    .filter(j => {
      if (!isPostedOrReversed(j)) return false;
      if (fiscalYear && j.fiscalYearId !== fiscalYear.id) return false;
      return j.lines.some(l => l.accountId === account.id);
    })
    .sort((a, b) => {
      const dateCmp = a.journalDate.localeCompare(b.journalDate);
      if (dateCmp !== 0) return dateCmp;
      return (a.postedAt || a.createdAt).localeCompare(b.postedAt || b.createdAt);
    });

  let openingDebit = cleanCc
    ? (account.openingCostCentre || '').trim().toLowerCase() === cleanCc
      ? baseOpening.openingDebit
      : 0
    : baseOpening.openingDebit;
  let openingCredit = cleanCc
    ? (account.openingCostCentre || '').trim().toLowerCase() === cleanCc
      ? baseOpening.openingCredit
      : 0
    : baseOpening.openingCredit;

  const rows: AccountLedgerRow[] = [];
  let periodDebit = 0;
  let periodCredit = 0;

  // Movements prior to effStart fold into Opening Balance
  relevantJournals.forEach(j => {
    j.lines.forEach(line => {
      if (line.accountId !== account.id) return;
      if (cleanCc && (line.costCentre || '').trim().toLowerCase() !== cleanCc) return;

      if (j.journalDate < effStart) {
        openingDebit = roundQAR(openingDebit + line.debitQAR);
        openingCredit = roundQAR(openingCredit + line.creditQAR);
      } else if (j.journalDate >= effStart && j.journalDate <= effEnd) {
        periodDebit = roundQAR(periodDebit + line.debitQAR);
        periodCredit = roundQAR(periodCredit + line.creditQAR);
        rows.push({
          id: `${j.id}_${line.lineNo}`,
          journalId: j.id,
          docNo: j.docNo,
          journalType: j.journalType,
          status: j.status,
          journalDate: j.journalDate,
          periodId: j.periodId,
          periodLabel: j.periodLabel,
          narration: j.narration,
          lineDescription: line.description,
          referenceNo: j.referenceNo,
          costCentre: line.costCentre,
          currency: j.currency,
          exchangeRate: j.exchangeRate,
          debitQAR: line.debitQAR,
          creditQAR: line.creditQAR,
          runningBalance: 0,
          makerName: j.makerName,
          checkerName: j.checkerName,
        });
      }
    });
  });

  const openingBalance = computeOpeningBalanceSigned(
    account.normalBalance,
    openingDebit,
    openingCredit
  );

  let running = openingBalance;
  rows.forEach(row => {
    const delta =
      account.normalBalance === 'Debit'
        ? roundQAR(row.debitQAR - row.creditQAR)
        : roundQAR(row.creditQAR - row.debitQAR);
    running = roundQAR(running + delta);
    row.runningBalance = running;
  });

  const closingDebit = roundQAR(openingDebit + periodDebit);
  const closingCredit = roundQAR(openingCredit + periodCredit);
  const closingBalance = roundQAR(running);

  return {
    account,
    normalBalance: account.normalBalance,
    openingDebit,
    openingCredit,
    openingBalance,
    periodDebit,
    periodCredit,
    closingDebit,
    closingCredit,
    closingBalance,
    rows,
  };
}
