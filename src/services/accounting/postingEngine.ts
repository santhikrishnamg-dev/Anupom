import { doc, runTransaction, serverTimestamp, Transaction } from 'firebase/firestore';
import { auth, cleanForFirestore, db, handleFirestoreError, isFirestoreQuotaExhausted, OperationType } from '../../firebase';
import { ApproverRef } from '../../types';
import { roundQAR } from '../../utils/qatarDateMoney';
import { setAuditLogInTransaction } from './accountingAuditService';
import {
  ACC_DOC_TYPE_DEFINITIONS,
  AccAccount,
  AccActor,
  AccAttachment,
  AccBalance,
  AccCounter,
  AccDocType,
  AccFiscalYear,
  AccJournalLine,
  AccJournalType,
  AccJournalVoucher,
  AccPeriod,
  computeOpeningBalanceSigned,
  formatNumberSeriesPreview,
} from './accountingTypes';

const ACCOUNTS_COLLECTION = 'acc_accounts';
const FISCAL_YEARS_COLLECTION = 'acc_fiscal_years';
const PERIODS_COLLECTION = 'acc_periods';
const COUNTERS_COLLECTION = 'acc_counters';
const JOURNALS_COLLECTION = 'acc_journals';
const BALANCES_COLLECTION = 'acc_balances';
const POSTING_LOCKS_COLLECTION = 'acc_posting_locks';

export interface JournalLineInput {
  accountId: string;
  debitForeign: number;
  creditForeign: number;
  costCentre?: string;
  project?: string;
  department?: string;
  description?: string;
}

export interface PostToLedgerInput {
  existingJournalId?: string;
  docType?: AccDocType;
  journalType: AccJournalType;
  sourceType: string;
  sourceId: string;
  fiscalYearId: string;
  periodId: string;
  journalDate: string; // YYYY-MM-DD
  currency: string;
  exchangeRate: number;
  narration: string;
  referenceNo?: string;
  lines: JournalLineInput[];
  attachments?: AccAttachment[];
  recurringTemplateId?: string;
  recurringRunMonth?: string;
  autoReverseNextPeriod?: boolean;
  nextPeriodId?: string;
  maker?: AccActor;
  makerUid?: string;
  checker?: ApproverRef | null;
  gmApprover?: ApproverRef | null;
  assignedApprovers?: Record<string, ApproverRef>;
  actor: AccActor;
  allowRestrictedSystemAccounts?: boolean;
  requireMakerChecker?: boolean;
  allowOwnerSelfApproval?: boolean;
  systemPosted?: boolean;
}

export interface PostToLedgerResult {
  alreadyPosted: boolean;
  journal: AccJournalVoucher;
  autoReversalJournal?: AccJournalVoucher | null;
}

export interface ReverseJournalInput {
  journalId: string;
  reversalDate: string; // YYYY-MM-DD
  reversalPeriodId?: string;
  reason: string;
  actor: AccActor;
}

export interface ReverseJournalResult {
  originalJournal: AccJournalVoucher;
  reversalJournal: AccJournalVoucher;
}

export interface YearEndClosePostingInput {
  fiscalYearId: string;
  closingPeriodId: string;
  closingDate: string;
  nextFiscalYearId: string;
  closingLines: JournalLineInput[];
  rolloverBalances: Array<{
    accountId: string;
    debit: number;
    credit: number;
  }>;
  netProfitQAR: number;
  legalReserveTransferQAR: number;
  checker: ApproverRef;
  makerId?: string;
  makerUid?: string;
  makerEmpNo?: string;
  makerName?: string;
  makerRole?: string;
  yearEndRequestId?: string;
  ratePctApplied?: number;
  ruleVersionId?: string;
  actor: AccActor;
}

export interface YearEndClosePostingResult {
  closingJournal: AccJournalVoucher | null;
  closedFiscalYear: AccFiscalYear;
  rolledOverAccountCount: number;
}

export function makeIdempotencyKey(sourceType: string, sourceId: string): string {
  const sType = String(sourceType || 'MANUAL')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '_')
    .slice(0, 32);
  const sId = String(sourceId || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .slice(0, 64);
  return `${sType}__${sId}`;
}

export function makeJournalBalanceDocId(periodId: string, accountId: string): string {
  return `${periodId}__${accountId}`;
}

export function makeOpeningRolloverBalanceDocId(fiscalYearId: string, accountId: string): string {
  return `${fiscalYearId}_OB__${accountId}`;
}

function validateIsoDate(dateStr: string, label: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || '').trim())) {
    throw new Error(`${label} must be a valid YYYY-MM-DD date.`);
  }
}

export function normalizeFsTimestamp(val: unknown, fallbackIso: string = ''): string {
  if (!val) return fallbackIso;
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null) {
    const maybeTs = val as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      try {
        return maybeTs.toDate().toISOString();
      } catch (_) {}
    }
    if (typeof maybeTs.seconds === 'number') {
      try {
        return new Date(maybeTs.seconds * 1000).toISOString();
      } catch (_) {}
    }
  }
  return fallbackIso;
}

export function normalizeJournalTimestamps(journal: AccJournalVoucher): AccJournalVoucher {
  const nowFallback = new Date().toISOString();
  return {
    ...journal,
    createdAt: normalizeFsTimestamp((journal as any).createdAt, nowFallback),
    updatedAt: normalizeFsTimestamp((journal as any).updatedAt, nowFallback),
    postedAt: journal.postedAt ? normalizeFsTimestamp((journal as any).postedAt, nowFallback) : undefined,
  };
}

function buildValidatedLines(
  rawLines: JournalLineInput[],
  exchangeRate: number,
  accountMap: Map<string, AccAccount>,
  options: {
    journalType: AccJournalType;
    allowRestrictedSystemAccounts?: boolean;
  }
): {
  lines: AccJournalLine[];
  totalDebitForeign: number;
  totalCreditForeign: number;
  totalDebitQAR: number;
  totalCreditQAR: number;
} {
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
    throw new Error('Exchange rate must be greater than zero.');
  }

  const nonEmpty = (rawLines || []).filter(
    l => Math.abs(Number(l.debitForeign || 0)) > 0 || Math.abs(Number(l.creditForeign || 0)) > 0
  );

  if (nonEmpty.length < 2) {
    throw new Error('A journal voucher requires at least two non-zero lines (debit and credit).');
  }

  const built: AccJournalLine[] = nonEmpty.map((raw, idx) => {
    const acc = accountMap.get(raw.accountId);
    if (!acc) {
      throw new Error(`Account "${raw.accountId}" was not found in the Chart of Accounts.`);
    }
    if (acc.level !== 'Posting') {
      throw new Error(
        `Account ${acc.code} (${acc.nameEn}) is a ${acc.level} header; only Posting accounts accept ledger entries.`
      );
    }
    if (!acc.active) {
      throw new Error(`Account ${acc.code} (${acc.nameEn}) is inactive and cannot accept postings.`);
    }
    if (
      !options.allowRestrictedSystemAccounts &&
      options.journalType === 'Manual' &&
      !acc.allowManualPosting
    ) {
      throw new Error(
        `Account ${acc.code} (${acc.nameEn}) does not allow direct manual journal postings.`
      );
    }

    const debitForeign = roundQAR(Number(raw.debitForeign || 0));
    const creditForeign = roundQAR(Number(raw.creditForeign || 0));

    if (debitForeign < 0 || creditForeign < 0) {
      throw new Error(`Negative amounts are not permitted on line ${idx + 1}.`);
    }
    if (debitForeign > 0 && creditForeign > 0) {
      throw new Error(`Line ${idx + 1} (${acc.code}) cannot contain both Debit and Credit amounts.`);
    }
    if (debitForeign === 0 && creditForeign === 0) {
      throw new Error(`Line ${idx + 1} (${acc.code}) must have a non-zero Debit or Credit amount.`);
    }

    const costCentre = (raw.costCentre || '').trim();
    if (acc.costCentreRequired && !costCentre) {
      throw new Error(`Cost centre is required for account ${acc.code} (${acc.nameEn}).`);
    }

    const debitQAR = roundQAR(debitForeign * exchangeRate);
    const creditQAR = roundQAR(creditForeign * exchangeRate);

    return cleanForFirestore({
      lineNo: idx + 1,
      accountId: acc.id,
      accountCode: acc.code,
      accountNameEn: acc.nameEn,
      debitForeign,
      creditForeign,
      debitQAR,
      creditQAR,
      costCentre: costCentre || undefined,
      project: (raw.project || '').trim() || undefined,
      department: (raw.department || '').trim() || undefined,
      description: (raw.description || '').trim() || undefined,
    });
  });

  const totalDebitForeign = roundQAR(built.reduce((s, l) => s + l.debitForeign, 0));
  const totalCreditForeign = roundQAR(built.reduce((s, l) => s + l.creditForeign, 0));
  let totalDebitQAR = roundQAR(built.reduce((s, l) => s + l.debitQAR, 0));
  let totalCreditQAR = roundQAR(built.reduce((s, l) => s + l.creditQAR, 0));

  const foreignDiff = roundQAR(totalDebitForeign - totalCreditForeign);
  if (Math.abs(foreignDiff) >= 0.005 || totalDebitForeign <= 0) {
    throw new Error(
      `Journal is unbalanced by ${foreignDiff.toFixed(2)}. Total Debits must equal Total Credits.`
    );
  }

  // Compensate sub-fils FX multiplication rounding on the final credit/debit line if foreign totals are balanced
  const qarDiff = roundQAR(totalDebitQAR - totalCreditQAR);
  if (Math.abs(qarDiff) > 0 && Math.abs(qarDiff) <= 0.05) {
    if (qarDiff > 0) {
      const lastCreditIdx = [...built].reverse().findIndex(l => l.creditQAR > 0);
      if (lastCreditIdx >= 0) {
        const idx = built.length - 1 - lastCreditIdx;
        built[idx].creditQAR = roundQAR(built[idx].creditQAR + qarDiff);
      }
    } else {
      const lastDebitIdx = [...built].reverse().findIndex(l => l.debitQAR > 0);
      if (lastDebitIdx >= 0) {
        const idx = built.length - 1 - lastDebitIdx;
        built[idx].debitQAR = roundQAR(built[idx].debitQAR + Math.abs(qarDiff));
      }
    }
    totalDebitQAR = roundQAR(built.reduce((s, l) => s + l.debitQAR, 0));
    totalCreditQAR = roundQAR(built.reduce((s, l) => s + l.creditQAR, 0));
  }

  if (Math.abs(roundQAR(totalDebitQAR - totalCreditQAR)) >= 0.005 || totalDebitQAR <= 0) {
    throw new Error(
      `Journal QAR equivalents are unbalanced (Dr ${totalDebitQAR.toFixed(2)} vs Cr ${totalCreditQAR.toFixed(2)}).`
    );
  }

  return {
    lines: built,
    totalDebitForeign,
    totalCreditForeign,
    totalDebitQAR,
    totalCreditQAR,
  };
}

function assertPeriodAcceptsPosting(
  fy: AccFiscalYear,
  period: AccPeriod,
  journalDate: string,
  journalType: AccJournalType
): void {
  if (fy.status !== 'Open') {
    throw new Error(
      fy.status === 'Closing'
        ? `Fiscal year ${fy.code} is currently Closing (Year-End Close in progress). All postings are blocked until Year-End Close completes or resets.`
        : `Fiscal year ${fy.code} is Closed. Postings are blocked.`
    );
  }
  if (period.fiscalYearId !== fy.id) {
    throw new Error(`Period ${period.label} does not belong to fiscal year ${fy.code}.`);
  }
  if (period.status === 'Hard-close') {
    throw new Error(`Period ${period.label} is Hard-closed and completely immutable.`);
  }
  if (period.status === 'Soft-close' && journalType !== 'Adjusting' && journalType !== 'Closing') {
    throw new Error(
      `Period ${period.label} is Soft-closed. Only Adjusting or Year-End Closing journals may post into a Soft-closed period.`
    );
  }
  if (journalDate < period.startDate || journalDate > period.endDate) {
    throw new Error(
      `Journal date (${journalDate}) falls outside period ${period.label} (${period.startDate} to ${period.endDate}).`
    );
  }
}

function allocateCounterNumberInTx(
  existingCounter: AccCounter | null,
  docType: AccDocType,
  fiscalYearCode: string,
  now: string,
  actorUserName: string
): { docNo: string; nextCounter: AccCounter } {
  const def = ACC_DOC_TYPE_DEFINITIONS.find(d => d.docType === docType) || ACC_DOC_TYPE_DEFINITIONS[0];
  const base: AccCounter = existingCounter || {
    id: `${fiscalYearCode}_${docType}`,
    docType,
    docTypeLabel: def.label,
    fiscalYearCode,
    prefix: def.defaultPrefix,
    nextNumber: 1,
    padding: def.padding,
    updatedAt: now,
    updatedBy: actorUserName,
  };
  const seq = base.nextNumber;
  const docNo = formatNumberSeriesPreview(base.prefix, fiscalYearCode, seq, base.padding);
  const nextCounter: AccCounter = cleanForFirestore({
    ...base,
    nextNumber: seq + 1,
    lastIssuedNumber: docNo,
    updatedAt: now,
    updatedBy: actorUserName,
  });
  return { docNo, nextCounter };
}

function computeNextBalanceMap(params: {
  lines: AccJournalLine[];
  period: AccPeriod;
  accountMap: Map<string, AccAccount>;
  existingBalances: Map<string, AccBalance | null>;
  now: string;
  actorUserName: string;
}): AccBalance[] {
  const { lines, period, accountMap, existingBalances, now, actorUserName } = params;
  const deltaByAcc = new Map<string, { debit: number; credit: number; count: number }>();

  lines.forEach(l => {
    const prev = deltaByAcc.get(l.accountId) || { debit: 0, credit: 0, count: 0 };
    deltaByAcc.set(l.accountId, {
      debit: roundQAR(prev.debit + l.debitQAR),
      credit: roundQAR(prev.credit + l.creditQAR),
      count: prev.count + 1,
    });
  });

  const updatedList: AccBalance[] = [];
  deltaByAcc.forEach((delta, accountId) => {
    const acc = accountMap.get(accountId)!;
    const prevBal = existingBalances.get(accountId);
    const debitTotal = roundQAR((prevBal?.debitTotal || 0) + delta.debit);
    const creditTotal = roundQAR((prevBal?.creditTotal || 0) + delta.credit);
    const netChange =
      acc.normalBalance === 'Debit'
        ? roundQAR(debitTotal - creditTotal)
        : roundQAR(creditTotal - debitTotal);
    const txCount = (prevBal?.txCount || 0) + delta.count;

    updatedList.push(
      cleanForFirestore({
        id: makeJournalBalanceDocId(period.id, accountId),
        fiscalYearId: period.fiscalYearId,
        fiscalYearCode: period.fiscalYearCode,
        periodId: period.id,
        periodNumber: period.periodNumber,
        monthKey: period.monthKey,
        accountId: acc.id,
        accountCode: acc.code,
        accountNameEn: acc.nameEn,
        accountType: acc.type,
        normalBalance: acc.normalBalance,
        debitTotal,
        creditTotal,
        netChange,
        txCount,
        updatedAt: now,
        updatedBy: actorUserName,
      })
    );
  });

  return updatedList;
}

function writePostedEntryInTx(
  tx: Transaction,
  params: {
    journal: AccJournalVoucher;
    idempotencyKey: string;
    balances: AccBalance[];
    accountIds: string[];
    now: string;
    actor: AccActor;
    auditAction: string;
    auditSummary: string;
    rawExistingCreatedAt?: unknown;
    extraAuditEntries?: Array<{
      action: string;
      summary: string;
      before?: Record<string, unknown> | null;
      after?: Record<string, unknown> | null;
    }>;
  }
): void {
  const { journal, idempotencyKey, balances, accountIds, now, actor, auditAction, auditSummary, rawExistingCreatedAt, extraAuditEntries } = params;

  tx.set(
    doc(db, POSTING_LOCKS_COLLECTION, idempotencyKey),
    cleanForFirestore({
      id: idempotencyKey,
      idempotencyKey,
      sourceType: journal.sourceType,
      sourceId: journal.sourceId,
      journalId: journal.id,
      docNo: journal.docNo,
      postedAt: now,
      postedBy: actor.userName,
    })
  );

  tx.set(doc(db, JOURNALS_COLLECTION, journal.id), {
    ...cleanForFirestore(journal),
    createdAt:
      rawExistingCreatedAt !== undefined && rawExistingCreatedAt !== null
        ? rawExistingCreatedAt
        : serverTimestamp(),
    updatedAt: serverTimestamp(),
    postedAt: serverTimestamp(),
  });

  balances.forEach(bal => {
    tx.set(doc(db, BALANCES_COLLECTION, bal.id), {
      ...bal,
      updatedAt: serverTimestamp(),
    });
  });

  accountIds.forEach(accId => {
    tx.set(
      doc(db, ACCOUNTS_COLLECTION, accId),
      cleanForFirestore({
        hasTransactions: true,
        updatedAt: now,
        updatedBy: actor.userName,
      }),
      { merge: true }
    );
  });

  setAuditLogInTransaction(tx, {
    actor,
    action: auditAction,
    entityType: 'AccJournal',
    entityId: journal.id,
    summary: auditSummary,
    before: null,
    after: {
      docNo: journal.docNo,
      journalType: journal.journalType,
      sourceType: journal.sourceType,
      sourceId: journal.sourceId,
      periodId: journal.periodId,
      totalDebitQAR: journal.totalDebitQAR,
      totalCreditQAR: journal.totalCreditQAR,
      checkerName: journal.checkerName || null,
      selfApproved: Boolean(journal.selfApproved),
    },
  });

  if (extraAuditEntries && extraAuditEntries.length > 0) {
    extraAuditEntries.forEach(extra => {
      setAuditLogInTransaction(tx, {
        actor,
        action: extra.action,
        entityType: 'AccJournal',
        entityId: journal.id,
        summary: extra.summary,
        before: extra.before ?? null,
        after: extra.after ?? null,
      });
    });
  }
}

/**
 * CENTRAL POSTING ENGINE
 * The single authorized writer to acc_journals, acc_balances, and acc_posting_locks.
 * Enforces idempotency via sourceType + sourceId inside a single Firestore transaction.
 */
export async function postToLedger(input: PostToLedgerInput): Promise<PostToLedgerResult> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused. Please retry once quota resets.');
  }

  const docType: AccDocType = input.docType || 'JV';
  const currency = (input.currency || 'QAR').trim().toUpperCase();
  const exchangeRate = currency === 'QAR' ? 1 : Number(input.exchangeRate || 0);
  const narration = (input.narration || '').trim();
  const sourceType = (input.sourceType || 'MANUAL_JV').trim().toUpperCase();
  const sourceId = (input.sourceId || input.existingJournalId || `jv_${Date.now()}`).trim();

  if (!narration) {
    throw new Error('Journal narration / description is required before posting.');
  }
  validateIsoDate(input.journalDate, 'Journal date');

  const idempotencyKey = makeIdempotencyKey(sourceType, sourceId);

  try {
    return await runTransaction(db, async tx => {
      const authUid = auth.currentUser?.uid || '';

      // 1. Idempotency check
      const lockSnap = await tx.get(doc(db, POSTING_LOCKS_COLLECTION, idempotencyKey));
      if (lockSnap.exists()) {
        const lockData = lockSnap.data() as { journalId?: string };
        if (lockData.journalId) {
          const existingSnap = await tx.get(doc(db, JOURNALS_COLLECTION, lockData.journalId));
          if (existingSnap.exists()) {
            return {
              alreadyPosted: true,
              journal: normalizeJournalTimestamps(existingSnap.data() as AccJournalVoucher),
              autoReversalJournal: null,
            };
          }
        }
        throw new Error(`Duplicate ledger posting blocked for source ${sourceType}:${sourceId}.`);
      }

      // 2. Existing draft/pending voucher check
      let existingJournal: AccJournalVoucher | null = null;
      let rawExistingCreatedAt: unknown = undefined;
      if (input.existingJournalId) {
        const existingSnap = await tx.get(doc(db, JOURNALS_COLLECTION, input.existingJournalId));
        if (existingSnap.exists()) {
          const rawData = existingSnap.data();
          rawExistingCreatedAt = rawData?.createdAt;
          existingJournal = normalizeJournalTimestamps(rawData as AccJournalVoucher);
          if (existingJournal.status === 'Posted') {
            return {
              alreadyPosted: true,
              journal: existingJournal,
              autoReversalJournal: null,
            };
          }
          if (existingJournal.status === 'Reversed') {
            throw new Error(`Journal ${existingJournal.docNo} is already reversed and cannot be re-posted.`);
          }
        }
      }

      const maker = input.maker || (existingJournal
        ? {
            userId: existingJournal.makerId,
            empNo: existingJournal.makerEmpNo,
            userName: existingJournal.makerName,
            role: existingJournal.makerRole,
          }
        : input.actor);
      const makerUid = input.makerUid || existingJournal?.makerUid || authUid;
      const isSystemAutoPost = input.requireMakerChecker === false && input.systemPosted !== false;

      // Maker != Checker check (no implicit Super Admin / GM bypass unless explicit allowOwnerSelfApproval setting is ON)
      let isSelfApproved = false;
      if (!isSystemAutoPost) {
        const checkerId = input.checker?.employeeId || '';
        const checkerEmpNo = (input.checker?.empNo || '').trim();
        const isSameActor = Boolean(
          (checkerId &&
            (checkerId === maker.userId ||
              (checkerEmpNo && maker.empNo && checkerEmpNo === maker.empNo.trim()))) ||
          (!checkerId && input.actor.userId === maker.userId) ||
          (authUid && makerUid && authUid === makerUid)
        );
        const canOwnerSelfApprove = Boolean(
          input.allowOwnerSelfApproval === true &&
          (input.actor.role === 'Super Admin' || input.actor.role === 'General Manager')
        );
        if (isSameActor) {
          if (!canOwnerSelfApprove) {
            throw new Error('Maker and Checker must be different individuals.');
          }
          isSelfApproved = true;
        }
      }

      // 3. Read FY, Period, Counter, Accounts, Balances
      const fyRef = doc(db, FISCAL_YEARS_COLLECTION, input.fiscalYearId);
      const periodRef = doc(db, PERIODS_COLLECTION, input.periodId);
      const [fySnap, periodSnap] = await Promise.all([tx.get(fyRef), tx.get(periodRef)]);

      if (!fySnap.exists()) throw new Error('Selected fiscal year does not exist.');
      if (!periodSnap.exists()) throw new Error('Selected accounting period does not exist.');

      const fy = fySnap.data() as AccFiscalYear;
      const period = periodSnap.data() as AccPeriod;
      assertPeriodAcceptsPosting(fy, period, input.journalDate, input.journalType);

      const uniqueAccountIds = Array.from(new Set(input.lines.map(l => l.accountId).filter(Boolean)));
      const accountSnaps = await Promise.all(
        uniqueAccountIds.map(id => tx.get(doc(db, ACCOUNTS_COLLECTION, id)))
      );
      const accountMap = new Map<string, AccAccount>();
      accountSnaps.forEach((snap, idx) => {
        if (snap.exists()) {
          accountMap.set(uniqueAccountIds[idx], snap.data() as AccAccount);
        }
      });

      const validated = buildValidatedLines(input.lines, exchangeRate, accountMap, {
        journalType: input.journalType,
        allowRestrictedSystemAccounts: input.allowRestrictedSystemAccounts,
      });

      const counterRef = doc(db, COUNTERS_COLLECTION, `${fy.code}_${docType}`);
      const counterSnap = await tx.get(counterRef);
      const existingCounter = counterSnap.exists() ? (counterSnap.data() as AccCounter) : null;

      const touchedAccountIds = Array.from(new Set(validated.lines.map(l => l.accountId)));
      const balanceSnaps = await Promise.all(
        touchedAccountIds.map(accId =>
          tx.get(doc(db, BALANCES_COLLECTION, makeJournalBalanceDocId(period.id, accId)))
        )
      );
      const existingBalances = new Map<string, AccBalance | null>();
      balanceSnaps.forEach((snap, idx) => {
        existingBalances.set(touchedAccountIds[idx], snap.exists() ? (snap.data() as AccBalance) : null);
      });

      // Optional auto-reversal next period reads (ALL reads must happen before writes)
      let nextPeriod: AccPeriod | null = null;
      let nextFy: AccFiscalYear | null = null;
      let nextPeriodBalances = new Map<string, AccBalance | null>();
      let nextCounterSnapData: AccCounter | null = null;
      const candidateNextPeriodId =
        input.autoReverseNextPeriod && input.nextPeriodId
          ? input.nextPeriodId
          : input.autoReverseNextPeriod && period.periodNumber < 12
            ? `${fy.code}_P${String(period.periodNumber + 1).padStart(2, '0')}`
            : null;

      if (input.autoReverseNextPeriod && candidateNextPeriodId) {
        const npSnap = await tx.get(doc(db, PERIODS_COLLECTION, candidateNextPeriodId));
        if (npSnap.exists()) {
          const np = npSnap.data() as AccPeriod;
          if (np.status === 'Open') {
            nextPeriod = np;
            if (np.fiscalYearId === fy.id) {
              nextFy = fy;
            } else {
              const nfySnap = await tx.get(doc(db, FISCAL_YEARS_COLLECTION, np.fiscalYearId));
              if (nfySnap.exists()) nextFy = nfySnap.data() as AccFiscalYear;
            }
            if (nextFy?.status === 'Open') {
              const npBalSnaps = await Promise.all(
                touchedAccountIds.map(accId =>
                  tx.get(doc(db, BALANCES_COLLECTION, makeJournalBalanceDocId(np.id, accId)))
                )
              );
              npBalSnaps.forEach((s, idx) => {
                nextPeriodBalances.set(touchedAccountIds[idx], s.exists() ? (s.data() as AccBalance) : null);
              });
              if (nextFy.code !== fy.code) {
                const ncSnap = await tx.get(doc(db, COUNTERS_COLLECTION, `${nextFy.code}_${docType}`));
                nextCounterSnapData = ncSnap.exists() ? (ncSnap.data() as AccCounter) : null;
              }
            } else {
              nextPeriod = null;
            }
          }
        }
      }

      // 4. All validation complete — compute writes
      const now = new Date().toISOString();
      const primaryCounterAlloc = allocateCounterNumberInTx(
        existingCounter,
        docType,
        fy.code,
        now,
        input.actor.userName
      );

      const primaryJournalId = input.existingJournalId || `jv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const primaryJournal: AccJournalVoucher = cleanForFirestore({
        id: primaryJournalId,
        docNo: primaryCounterAlloc.docNo,
        docType,
        journalType: input.journalType,
        status: 'Posted',
        sourceType,
        sourceId,
        idempotencyKey,
        fiscalYearId: fy.id,
        fiscalYearCode: fy.code,
        periodId: period.id,
        periodLabel: period.label,
        monthKey: period.monthKey,
        journalDate: input.journalDate,
        currency,
        exchangeRate,
        narration,
        referenceNo: (input.referenceNo || existingJournal?.referenceNo || '').trim() || undefined,
        lines: validated.lines,
        totalDebitForeign: validated.totalDebitForeign,
        totalCreditForeign: validated.totalCreditForeign,
        totalDebitQAR: validated.totalDebitQAR,
        totalCreditQAR: validated.totalCreditQAR,
        attachments: input.attachments || existingJournal?.attachments || [],
        recurringTemplateId: input.recurringTemplateId || existingJournal?.recurringTemplateId,
        recurringRunMonth: input.recurringRunMonth || existingJournal?.recurringRunMonth,
        autoReverseNextPeriod: Boolean(input.autoReverseNextPeriod),
        autoReversedDone: Boolean(nextPeriod),
        makerId: maker.userId,
        makerUid,
        makerEmpNo: maker.empNo,
        makerName: maker.userName,
        makerRole: maker.role,
        submittedAt: existingJournal?.submittedAt || now,
        checkerId: !isSystemAutoPost
          ? (input.checker?.employeeId || ((isSelfApproved || input.actor.userId !== maker.userId) ? input.actor.userId : undefined))
          : undefined,
        checkerUid: !isSystemAutoPost ? authUid : undefined,
        checkerEmpNo: !isSystemAutoPost
          ? (input.checker?.empNo || ((isSelfApproved || input.actor.userId !== maker.userId) ? input.actor.empNo : undefined))
          : undefined,
        checkerName: !isSystemAutoPost
          ? (input.checker?.name || ((isSelfApproved || input.actor.userId !== maker.userId) ? input.actor.userName : undefined))
          : undefined,
        checkedAt: !isSystemAutoPost ? (existingJournal?.checkedAt || now) : undefined,
        gmApproverId: input.gmApprover?.employeeId,
        gmApproverName: input.gmApprover?.name,
        gmApprovedAt: input.gmApprover ? now : existingJournal?.gmApprovedAt,
        postedAt: now,
        postedBy: input.actor.userName,
        postedById: input.actor.userId,
        postedByUid: authUid,
        systemPosted: isSystemAutoPost,
        selfApproved: isSelfApproved ? true : undefined,
        assignedApprovers: input.assignedApprovers || existingJournal?.assignedApprovers,
        createdAt: existingJournal?.createdAt || now,
        createdBy: existingJournal?.createdBy || maker.userName,
        updatedAt: now,
        updatedBy: input.actor.userName,
      });

      const primaryBalances = computeNextBalanceMap({
        lines: validated.lines,
        period,
        accountMap,
        existingBalances,
        now,
        actorUserName: input.actor.userName,
      });

      // Handle counter & optional auto-reversal in next period
      let autoReversalJournal: AccJournalVoucher | null = null;
      let finalPrimaryCounter = primaryCounterAlloc.nextCounter;

      if (nextPeriod && nextFy) {
        const sameFyCounter = nextFy.code === fy.code;
        const revCounterAlloc = allocateCounterNumberInTx(
          sameFyCounter ? primaryCounterAlloc.nextCounter : nextCounterSnapData,
          docType,
          nextFy.code,
          now,
          input.actor.userName
        );
        if (sameFyCounter) {
          finalPrimaryCounter = revCounterAlloc.nextCounter;
        } else {
          tx.set(doc(db, COUNTERS_COLLECTION, revCounterAlloc.nextCounter.id), revCounterAlloc.nextCounter);
        }

        const reversedLines: AccJournalLine[] = validated.lines.map(l =>
          cleanForFirestore({
            ...l,
            debitForeign: l.creditForeign,
            creditForeign: l.debitForeign,
            debitQAR: l.creditQAR,
            creditQAR: l.debitQAR,
          })
        );
        const revId = `jv_rev_${primaryJournal.id}`;
        const revIdemKey = makeIdempotencyKey('AUTO_REVERSAL', primaryJournal.id);

        autoReversalJournal = cleanForFirestore({
          id: revId,
          docNo: revCounterAlloc.docNo,
          docType,
          journalType: 'Reversing',
          status: 'Posted',
          sourceType: 'AUTO_REVERSAL',
          sourceId: primaryJournal.id,
          idempotencyKey: revIdemKey,
          fiscalYearId: nextFy.id,
          fiscalYearCode: nextFy.code,
          periodId: nextPeriod.id,
          periodLabel: nextPeriod.label,
          monthKey: nextPeriod.monthKey,
          journalDate: nextPeriod.startDate,
          currency,
          exchangeRate,
          narration: `Auto-reversal of ${primaryCounterAlloc.docNo}: ${narration}`,
          referenceNo: primaryCounterAlloc.docNo,
          lines: reversedLines,
          totalDebitForeign: validated.totalCreditForeign,
          totalCreditForeign: validated.totalDebitForeign,
          totalDebitQAR: validated.totalCreditQAR,
          totalCreditQAR: validated.totalDebitQAR,
          attachments: [],
          reversesJournalId: primaryJournal.id,
          reversesDocNo: primaryCounterAlloc.docNo,
          makerId: maker.userId,
          makerUid,
          makerEmpNo: maker.empNo,
          makerName: maker.userName,
          makerRole: maker.role,
          submittedAt: now,
          checkerId: primaryJournal.checkerId,
          checkerUid: primaryJournal.checkerUid,
          checkerEmpNo: primaryJournal.checkerEmpNo,
          checkerName: primaryJournal.checkerName,
          checkedAt: now,
          postedAt: now,
          postedBy: input.actor.userName,
          postedById: input.actor.userId,
          postedByUid: authUid,
          systemPosted: true,
          createdAt: now,
          createdBy: input.actor.userName,
          updatedAt: now,
          updatedBy: input.actor.userName,
        });

        const nextBalList = computeNextBalanceMap({
          lines: reversedLines,
          period: nextPeriod,
          accountMap,
          existingBalances: nextPeriodBalances,
          now,
          actorUserName: input.actor.userName,
        });

        writePostedEntryInTx(tx, {
          journal: autoReversalJournal,
          idempotencyKey: revIdemKey,
          balances: nextBalList,
          accountIds: touchedAccountIds,
          now,
          actor: input.actor,
          auditAction: 'POST_AUTO_REVERSAL_JOURNAL',
          auditSummary: `Auto-posted next-period reversal ${autoReversalJournal.docNo} for ${primaryCounterAlloc.docNo} into ${nextPeriod.label} (QAR ${validated.totalDebitQAR.toFixed(2)})`,
        });
      }

      tx.set(counterRef, finalPrimaryCounter);

      writePostedEntryInTx(tx, {
        journal: primaryJournal,
        idempotencyKey,
        balances: primaryBalances,
        accountIds: touchedAccountIds,
        now,
        actor: input.actor,
        auditAction: 'POST_JOURNAL_VOUCHER',
        auditSummary: `Posted ${primaryJournal.journalType} journal ${primaryJournal.docNo} (${period.label}) — QAR ${primaryJournal.totalDebitQAR.toFixed(2)}${autoReversalJournal ? ` + Auto-reversal ${autoReversalJournal.docNo}` : ''}`,
        rawExistingCreatedAt,
        extraAuditEntries: isSelfApproved
          ? [
              {
                action: 'OWNER_SELF_APPROVAL_OVERRIDE',
                summary: `Owner/GM self-approval override used by ${input.actor.userName} (${input.actor.role}) to post ${primaryJournal.docNo} (allowOwnerSelfApproval enabled)`,
                before: { makerId: maker.userId, makerUid },
                after: { checkerId: primaryJournal.checkerId, checkerUid: authUid, selfApproved: true },
              },
            ]
          : undefined,
      });

      return {
        alreadyPosted: false,
        journal: primaryJournal,
        autoReversalJournal,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, JOURNALS_COLLECTION);
    throw err;
  }
}

/**
 * Reverses an immutable Posted journal voucher by creating a counter-entry Reversing JV
 * inside a single atomic Firestore transaction and linking both records.
 */
export async function reversePostedJournal(
  input: ReverseJournalInput
): Promise<ReverseJournalResult> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused. Please retry once quota resets.');
  }
  validateIsoDate(input.reversalDate, 'Reversal date');
  const reason = (input.reason || '').trim();
  if (reason.length < 3) {
    throw new Error('A reversal reason is required.');
  }

  const idemKey = makeIdempotencyKey('REVERSAL', input.journalId);

  try {
    return await runTransaction(db, async tx => {
      const lockSnap = await tx.get(doc(db, POSTING_LOCKS_COLLECTION, idemKey));
      if (lockSnap.exists()) {
        throw new Error('This journal voucher has already been reversed.');
      }

      const origRef = doc(db, JOURNALS_COLLECTION, input.journalId);
      const origSnap = await tx.get(origRef);
      if (!origSnap.exists()) {
        throw new Error('Original journal voucher was not found.');
      }
      const origRaw = origSnap.data();
      const orig = normalizeJournalTimestamps(origRaw as AccJournalVoucher);
      if (orig.status !== 'Posted') {
        throw new Error(`Only Posted journals can be reversed (current status: ${orig.status}).`);
      }
      if (orig.reversedByJournalId) {
        throw new Error(`Journal ${orig.docNo} was already reversed by ${orig.reversedByDocNo}.`);
      }

      const targetPeriodId = input.reversalPeriodId || orig.periodId;
      const periodSnap = await tx.get(doc(db, PERIODS_COLLECTION, targetPeriodId));
      if (!periodSnap.exists()) {
        throw new Error('Target reversal period was not found.');
      }
      const period = periodSnap.data() as AccPeriod;
      const fySnap = await tx.get(doc(db, FISCAL_YEARS_COLLECTION, period.fiscalYearId));
      if (!fySnap.exists()) {
        throw new Error('Target fiscal year was not found.');
      }
      const fy = fySnap.data() as AccFiscalYear;

      assertPeriodAcceptsPosting(fy, period, input.reversalDate, 'Reversing');

      const uniqueAccountIds = Array.from(new Set(orig.lines.map(l => l.accountId)));
      const [accountSnaps, balanceSnaps, counterSnap] = await Promise.all([
        Promise.all(uniqueAccountIds.map(id => tx.get(doc(db, ACCOUNTS_COLLECTION, id)))),
        Promise.all(
          uniqueAccountIds.map(id =>
            tx.get(doc(db, BALANCES_COLLECTION, makeJournalBalanceDocId(period.id, id)))
          )
        ),
        tx.get(doc(db, COUNTERS_COLLECTION, `${fy.code}_JV`)),
      ]);

      const accountMap = new Map<string, AccAccount>();
      accountSnaps.forEach((s, idx) => {
        if (!s.exists()) {
          throw new Error(`Account ${uniqueAccountIds[idx]} no longer exists in Chart of Accounts.`);
        }
        accountMap.set(uniqueAccountIds[idx], s.data() as AccAccount);
      });

      const existingBalances = new Map<string, AccBalance | null>();
      balanceSnaps.forEach((s, idx) => {
        existingBalances.set(uniqueAccountIds[idx], s.exists() ? (s.data() as AccBalance) : null);
      });

      const now = new Date().toISOString();
      const authUid = auth.currentUser?.uid || '';
      const existingCounter = counterSnap.exists() ? (counterSnap.data() as AccCounter) : null;
      const counterAlloc = allocateCounterNumberInTx(
        existingCounter,
        'JV',
        fy.code,
        now,
        input.actor.userName
      );

      const reversedLines: AccJournalLine[] = orig.lines.map(l =>
        cleanForFirestore({
          ...l,
          debitForeign: l.creditForeign,
          creditForeign: l.debitForeign,
          debitQAR: l.creditQAR,
          creditQAR: l.debitQAR,
        })
      );

      const revId = `jv_rev_${orig.id}_${Date.now().toString(36)}`;
      const reversalJournal: AccJournalVoucher = cleanForFirestore({
        id: revId,
        docNo: counterAlloc.docNo,
        docType: 'JV',
        journalType: 'Reversing',
        status: 'Posted',
        sourceType: 'REVERSAL',
        sourceId: orig.id,
        idempotencyKey: idemKey,
        fiscalYearId: fy.id,
        fiscalYearCode: fy.code,
        periodId: period.id,
        periodLabel: period.label,
        monthKey: period.monthKey,
        journalDate: input.reversalDate,
        currency: orig.currency,
        exchangeRate: orig.exchangeRate,
        narration: `Reversal of ${orig.docNo}: ${reason}`,
        referenceNo: orig.docNo,
        lines: reversedLines,
        totalDebitForeign: orig.totalCreditForeign,
        totalCreditForeign: orig.totalDebitForeign,
        totalDebitQAR: orig.totalCreditQAR,
        totalCreditQAR: orig.totalDebitQAR,
        attachments: [],
        reversesJournalId: orig.id,
        reversesDocNo: orig.docNo,
        makerId: input.actor.userId,
        makerUid: authUid,
        makerEmpNo: input.actor.empNo,
        makerName: input.actor.userName,
        makerRole: input.actor.role,
        submittedAt: now,
        postedAt: now,
        postedBy: input.actor.userName,
        postedById: input.actor.userId,
        postedByUid: authUid,
        systemPosted: true,
        createdAt: now,
        createdBy: input.actor.userName,
        updatedAt: now,
        updatedBy: input.actor.userName,
      });

      const updatedOriginal: AccJournalVoucher = cleanForFirestore({
        ...orig,
        status: 'Reversed',
        reversedByJournalId: revId,
        reversedByDocNo: counterAlloc.docNo,
        reversedAt: now,
        reversedBy: input.actor.userName,
        reversalReason: reason,
        updatedAt: now,
        updatedBy: input.actor.userName,
      });

      const balances = computeNextBalanceMap({
        lines: reversedLines,
        period,
        accountMap,
        existingBalances,
        now,
        actorUserName: input.actor.userName,
      });

      tx.set(doc(db, COUNTERS_COLLECTION, counterAlloc.nextCounter.id), counterAlloc.nextCounter);
      tx.set(origRef, {
        ...updatedOriginal,
        createdAt: origRaw?.createdAt ?? updatedOriginal.createdAt,
        ...(origRaw?.postedAt ? { postedAt: origRaw.postedAt } : {}),
        updatedAt: serverTimestamp(),
      });

      writePostedEntryInTx(tx, {
        journal: reversalJournal,
        idempotencyKey: idemKey,
        balances,
        accountIds: uniqueAccountIds,
        now,
        actor: input.actor,
        auditAction: 'REVERSE_JOURNAL_VOUCHER',
        auditSummary: `Reversed ${orig.docNo} with ${counterAlloc.docNo} (${period.label}) — Reason: ${reason}`,
      });

      return {
        originalJournal: updatedOriginal,
        reversalJournal,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${JOURNALS_COLLECTION}/${input.journalId}`);
    throw err;
  }
}

/**
 * Atomically executes Year-End Closing inside a single Firestore transaction:
 * 1) Posts the P&L Closing & Statutory Legal Reserve Journal to Period 12
 * 2) Rolls forward Balance Sheet closing balances into next FY opening rollover balances + acc_accounts
 * 3) Locks the closed Fiscal Year (status: 'Closed')
 */
export async function executeYearEndClosePosting(
  input: YearEndClosePostingInput
): Promise<YearEndClosePostingResult> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  validateIsoDate(input.closingDate, 'Closing date');
  const authUid = auth.currentUser?.uid || '';
  const effectiveMakerId = (input.makerId || '').trim();
  const effectiveMakerUid = (input.makerUid || '').trim();
  if (!input.checker?.employeeId) {
    throw new Error('A verified Checker is required to authorize Year-End Close.');
  }
  if (
    effectiveMakerId &&
    (effectiveMakerId === input.actor.userId || effectiveMakerId === input.checker.employeeId)
  ) {
    throw new Error('Maker and Checker must be different individuals to authorize Year-End Close.');
  }
  if (effectiveMakerUid && authUid && effectiveMakerUid === authUid) {
    throw new Error('Maker and Checker must have different Firebase user accounts to authorize Year-End Close.');
  }

  const idemKey = makeIdempotencyKey('YEAR_END_CLOSE', input.fiscalYearId);

  try {
    return await runTransaction(db, async tx => {
      const lockSnap = await tx.get(doc(db, POSTING_LOCKS_COLLECTION, idemKey));
      if (lockSnap.exists()) {
        throw new Error(`Fiscal year ${input.fiscalYearId} has already executed Year-End Close.`);
      }

      const fyRef = doc(db, FISCAL_YEARS_COLLECTION, input.fiscalYearId);
      const nextFyRef = doc(db, FISCAL_YEARS_COLLECTION, input.nextFiscalYearId);
      const periodRef = doc(db, PERIODS_COLLECTION, input.closingPeriodId);
      const reqRef = input.yearEndRequestId
        ? doc(db, 'acc_year_end_requests', input.yearEndRequestId)
        : null;

      const [fySnap, nextFySnap, periodSnap, reqSnap] = await Promise.all([
        tx.get(fyRef),
        tx.get(nextFyRef),
        tx.get(periodRef),
        reqRef ? tx.get(reqRef) : Promise.resolve(null),
      ]);

      if (!fySnap.exists()) throw new Error('Closing fiscal year was not found.');
      if (!nextFySnap.exists()) throw new Error('Target next fiscal year was not found.');
      if (!periodSnap.exists()) throw new Error('Closing period was not found.');

      const fy = fySnap.data() as AccFiscalYear;
      const nextFy = nextFySnap.data() as AccFiscalYear;
      const closingPeriod = periodSnap.data() as AccPeriod;

      if (fy.status !== 'Closing') {
        throw new Error(
          `Fiscal year ${fy.code} must be in "Closing" lock state before executing Year-End Close (current status: ${fy.status}).`
        );
      }
      if (nextFy.id === fy.id) throw new Error('Next fiscal year must differ from the closing fiscal year.');
      if (closingPeriod.status === 'Hard-close') {
        throw new Error(
          `Closing period ${closingPeriod.label} is Hard-closed. Reopen it to Soft-close before running Year-End Close.`
        );
      }

      if (reqRef) {
        if (!reqSnap || !reqSnap.exists()) {
          throw new Error('Year-End Close approval request was not found.');
        }
        const reqData = reqSnap.data() as {
          status?: string;
          fiscalYearId?: string;
          nextFiscalYearId?: string;
          makerId?: string;
          makerUid?: string;
        };
        if (reqData.status !== 'Pending') {
          throw new Error(`Year-End Close request is already ${reqData.status}.`);
        }
        if (reqData.fiscalYearId !== fy.id || reqData.nextFiscalYearId !== nextFy.id) {
          throw new Error('Year-End Close request fiscal year mismatch.');
        }
        if (reqData.makerId === input.actor.userId || (reqData.makerUid && authUid && reqData.makerUid === authUid)) {
          throw new Error('Maker cannot approve or execute their own Year-End Close request.');
        }
      }

      const allAccIds = Array.from(
        new Set([
          ...input.closingLines.map(l => l.accountId),
          ...input.rolloverBalances.map(r => r.accountId),
        ])
      );
      const [accountSnaps, periodBalSnaps, counterSnap] = await Promise.all([
        Promise.all(allAccIds.map(id => tx.get(doc(db, ACCOUNTS_COLLECTION, id)))),
        Promise.all(
          input.closingLines.map(l =>
            tx.get(doc(db, BALANCES_COLLECTION, makeJournalBalanceDocId(closingPeriod.id, l.accountId)))
          )
        ),
        tx.get(doc(db, COUNTERS_COLLECTION, `${fy.code}_JV`)),
      ]);

      const accountMap = new Map<string, AccAccount>();
      accountSnaps.forEach((s, idx) => {
        if (s.exists()) accountMap.set(allAccIds[idx], s.data() as AccAccount);
      });

      const rolloverTotalDr = roundQAR(input.rolloverBalances.reduce((s, r) => s + Math.max(0, r.debit), 0));
      const rolloverTotalCr = roundQAR(input.rolloverBalances.reduce((s, r) => s + Math.max(0, r.credit), 0));
      const rolloverDiff = roundQAR(rolloverTotalDr - rolloverTotalCr);
      if (Math.abs(rolloverDiff) >= 0.005) {
        throw new Error(
          `Rollover Balance Sheet totals do not balance (Debits QAR ${rolloverTotalDr.toFixed(2)} vs Credits QAR ${rolloverTotalCr.toFixed(2)}, diff QAR ${rolloverDiff.toFixed(2)}).`
        );
      }

      const now = new Date().toISOString();
      let closingJournal: AccJournalVoucher | null = null;

      if (input.closingLines.length >= 2) {
        const validated = buildValidatedLines(input.closingLines, 1, accountMap, {
          journalType: 'Closing',
          allowRestrictedSystemAccounts: true,
        });

        const existingBalances = new Map<string, AccBalance | null>();
        periodBalSnaps.forEach((s, idx) => {
          const accId = input.closingLines[idx].accountId;
          existingBalances.set(accId, s.exists() ? (s.data() as AccBalance) : null);
        });

        const counterAlloc = allocateCounterNumberInTx(
          counterSnap.exists() ? (counterSnap.data() as AccCounter) : null,
          'JV',
          fy.code,
          now,
          input.actor.userName
        );

        const jvId = `jv_yec_${fy.id}`;
        closingJournal = cleanForFirestore({
          id: jvId,
          docNo: counterAlloc.docNo,
          docType: 'JV',
          journalType: 'Closing',
          status: 'Posted',
          sourceType: 'YEAR_END_CLOSE',
          sourceId: fy.id,
          idempotencyKey: idemKey,
          fiscalYearId: fy.id,
          fiscalYearCode: fy.code,
          periodId: closingPeriod.id,
          periodLabel: closingPeriod.label,
          monthKey: closingPeriod.monthKey,
          journalDate: input.closingDate,
          currency: 'QAR',
          exchangeRate: 1,
          narration: `Year-End Closing Entry for ${fy.code} (Net Profit: QAR ${roundQAR(input.netProfitQAR).toFixed(2)}, Legal Reserve Transfer: QAR ${roundQAR(input.legalReserveTransferQAR).toFixed(2)})`,
          referenceNo: fy.code,
          lines: validated.lines,
          totalDebitForeign: validated.totalDebitForeign,
          totalCreditForeign: validated.totalCreditForeign,
          totalDebitQAR: validated.totalDebitQAR,
          totalCreditQAR: validated.totalCreditQAR,
          attachments: [],
          makerId: effectiveMakerId || input.actor.userId,
          makerUid: authUid,
          makerEmpNo: input.makerEmpNo || input.actor.empNo,
          makerName: input.makerName || input.actor.userName,
          makerRole: input.makerRole || input.actor.role,
          submittedAt: now,
          checkerId: input.checker.employeeId,
          checkerEmpNo: input.checker.empNo || '',
          checkerName: input.checker.name,
          checkedAt: now,
          postedAt: now,
          postedBy: input.actor.userName,
          postedById: input.actor.userId,
          postedByUid: authUid,
          systemPosted: true,
          createdAt: now,
          createdBy: input.actor.userName,
          updatedAt: now,
          updatedBy: input.actor.userName,
        });

        const touchedClosingIds = Array.from(new Set(validated.lines.map(l => l.accountId)));
        const closingBalances = computeNextBalanceMap({
          lines: validated.lines,
          period: closingPeriod,
          accountMap,
          existingBalances,
          now,
          actorUserName: input.actor.userName,
        });

        tx.set(doc(db, COUNTERS_COLLECTION, counterAlloc.nextCounter.id), counterAlloc.nextCounter);
        writePostedEntryInTx(tx, {
          journal: closingJournal,
          idempotencyKey: idemKey,
          balances: closingBalances,
          accountIds: touchedClosingIds,
          now,
          actor: input.actor,
          auditAction: 'POST_YEAR_END_CLOSE_JOURNAL',
          auditSummary: `Posted Year-End Closing entry ${closingJournal.docNo} for ${fy.code}`,
        });
      } else {
        tx.set(
          doc(db, POSTING_LOCKS_COLLECTION, idemKey),
          cleanForFirestore({
            id: idemKey,
            idempotencyKey: idemKey,
            sourceType: 'YEAR_END_CLOSE',
            sourceId: fy.id,
            journalId: 'ZERO_PNL',
            docNo: 'ZERO_PNL',
            postedAt: now,
            postedBy: input.actor.userName,
          })
        );
      }

      // Roll forward Balance Sheet closing balances into Next FY's opening rollover balances
      let rolloverCount = 0;
      input.rolloverBalances.forEach(item => {
        const acc = accountMap.get(item.accountId);
        if (!acc || acc.level !== 'Posting') return;
        const debit = roundQAR(Math.max(0, item.debit));
        const credit = roundQAR(Math.max(0, item.credit));
        const net = computeOpeningBalanceSigned(acc.normalBalance, debit, credit);
        const isBS = acc.type === 'Asset' || acc.type === 'Liability' || acc.type === 'Equity';

        if (isBS && (debit > 0 || credit > 0)) {
          rolloverCount++;
          tx.set(
            doc(db, BALANCES_COLLECTION, makeOpeningRolloverBalanceDocId(nextFy.id, acc.id)),
            {
              ...cleanForFirestore({
                id: makeOpeningRolloverBalanceDocId(nextFy.id, acc.id),
                fiscalYearId: nextFy.id,
                fiscalYearCode: nextFy.code,
                periodId: `${nextFy.code}_OB`,
                periodNumber: 0,
                monthKey: nextFy.startDate.slice(0, 7),
                accountId: acc.id,
                accountCode: acc.code,
                accountNameEn: acc.nameEn,
                accountType: acc.type,
                normalBalance: acc.normalBalance,
                isOpeningRollover: true,
                debitTotal: debit,
                creditTotal: credit,
                netChange: net,
                txCount: 0,
                updatedBy: input.actor.userName,
              }),
              updatedAt: serverTimestamp(),
            }
          );
        }

        // Update active COA opening snapshots for the rolled-forward year (P&L resets to 0)
        tx.set(
          doc(db, ACCOUNTS_COLLECTION, acc.id),
          cleanForFirestore({
            openingDebit: isBS ? debit : 0,
            openingCredit: isBS ? credit : 0,
            openingBalance: isBS ? net : 0,
            updatedAt: now,
            updatedBy: input.actor.userName,
          }),
          { merge: true }
        );
      });

      const closedFiscalYear: AccFiscalYear = cleanForFirestore({
        ...fy,
        status: 'Closed',
        closedAt: now,
        closedBy: input.actor.userName,
        closingJournalId: closingJournal?.id,
        closingJournalDocNo: closingJournal?.docNo,
        closingNetProfitQAR: roundQAR(input.netProfitQAR),
        closingLegalReserveTransferQAR: roundQAR(input.legalReserveTransferQAR),
        rolledForwardToFyId: nextFy.id,
        updatedAt: now,
        updatedBy: input.actor.userName,
      });

      tx.set(fyRef, closedFiscalYear);
      tx.set(
        nextFyRef,
        cleanForFirestore({
          ...nextFy,
          openingBalancesPosted: true,
          openingBalanceAsOfDate: nextFy.startDate,
          openingBalancePostedAt: now,
          openingBalancePostedBy: input.actor.userName,
          openingBalancePostedById: input.actor.userId,
          openingBalanceCheckerId: input.checker.employeeId,
          openingBalanceCheckerName: input.checker.name,
          updatedAt: now,
          updatedBy: input.actor.userName,
        })
      );

      if (reqRef && reqSnap?.exists()) {
        const existingReq = reqSnap.data() as Record<string, unknown>;
        tx.set(
          reqRef,
          cleanForFirestore({
            ...existingReq,
            status: 'Executed',
            ...(typeof input.ratePctApplied === 'number'
              ? { ratePctApplied: input.ratePctApplied }
              : {}),
            ...(input.ruleVersionId ? { ruleVersionId: input.ruleVersionId } : {}),
            checkerId: input.actor.userId,
            checkerUid: authUid,
            checkerEmpNo: input.actor.empNo,
            checkerName: input.actor.userName,
            executedAt: now,
            closingJournalId: closingJournal?.id,
            closingJournalDocNo: closingJournal?.docNo,
            updatedAt: now,
          })
        );
      }

      setAuditLogInTransaction(tx, {
        actor: input.actor,
        action: 'EXECUTE_YEAR_END_CLOSE',
        entityType: 'AccYearEndClose',
        entityId: fy.id,
        summary: `Closed ${fy.code} (Net Profit QAR ${roundQAR(input.netProfitQAR).toFixed(2)}, Legal Reserve QAR ${roundQAR(input.legalReserveTransferQAR).toFixed(2)}) and rolled forward ${rolloverCount} Balance Sheet accounts to ${nextFy.code}`,
        before: { status: fy.status },
        after: {
          status: 'Closed',
          closingJournalDocNo: closingJournal?.docNo || null,
          nextFiscalYearId: nextFy.id,
          rolloverCount,
          makerName: input.makerName || input.actor.userName,
          checkerName: input.checker.name,
          yearEndRequestId: input.yearEndRequestId || null,
        },
      });

      return {
        closingJournal,
        closedFiscalYear,
        rolledOverAccountCount: rolloverCount,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${FISCAL_YEARS_COLLECTION}/${input.fiscalYearId}`);
    throw err;
  }
}
