import { doc, runTransaction } from 'firebase/firestore';
import { cleanForFirestore, db, handleFirestoreError, isFirestoreQuotaExhausted, OperationType } from '../../firebase';
import { ApproverRef } from '../../types';
import { roundQAR } from '../../utils/qatarDateMoney';
import { setAuditLogInTransaction } from './accountingAuditService';
import { assertModuleMappingsValid } from './mappingHealthService';
import {
  ACC_DOC_TYPE_DEFINITIONS,
  AccAccount,
  AccActor,
  AccCounter,
  AccFiscalYear,
  AccPeriod,
  computeOpeningBalanceSigned,
  formatNumberSeriesPreview,
  OpeningBalanceInputLine,
} from './accountingTypes';

const ACCOUNTS_COLLECTION = 'acc_accounts';
const FISCAL_YEARS_COLLECTION = 'acc_fiscal_years';
const PERIODS_COLLECTION = 'acc_periods';
const COUNTERS_COLLECTION = 'acc_counters';

export interface PostOpeningBalancesParams {
  fiscalYearId: string;
  periodId: string;
  asOfDate: string; // YYYY-MM-DD
  lines: OpeningBalanceInputLine[];
  checker: ApproverRef;
  actor: AccActor;
}

export interface PostOpeningBalancesResult {
  docNo: string;
  totalDebit: number;
  totalCredit: number;
  updatedAccountCount: number;
  fiscalYear: AccFiscalYear;
}

export async function postOpeningBalances(
  params: PostOpeningBalancesParams
): Promise<PostOpeningBalancesResult> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused. Please retry once quota resets.');
  }

  const { fiscalYearId, periodId, asOfDate, lines, checker, actor } = params;

  if (!fiscalYearId || !periodId) {
    throw new Error('Please select an Open fiscal year and period.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
    throw new Error('Opening balance as-of date must be a valid YYYY-MM-DD date.');
  }
  if (!checker?.employeeId || !checker?.name) {
    throw new Error('A designated Checker from the Employee Directory is required before posting.');
  }
  if (
    checker.employeeId === actor.userId ||
    (checker.empNo && actor.empNo && checker.empNo.trim() === actor.empNo.trim())
  ) {
    throw new Error('Maker and Checker must be different people. Please choose another verified checker.');
  }

  const normalizedLines = lines
    .map(l => ({
      accountId: l.accountId,
      debit: roundQAR(Math.max(0, Number(l.debit || 0))),
      credit: roundQAR(Math.max(0, Number(l.credit || 0))),
      costCentre: (l.costCentre || '').trim(),
    }))
    .filter(l => l.debit > 0 || l.credit > 0);

  if (normalizedLines.length === 0) {
    throw new Error('Enter at least one non-zero debit or credit opening balance.');
  }

  const totalDebit = roundQAR(normalizedLines.reduce((sum, l) => sum + l.debit, 0));
  const totalCredit = roundQAR(normalizedLines.reduce((sum, l) => sum + l.credit, 0));
  const diff = roundQAR(totalDebit - totalCredit);
  if (Math.abs(diff) >= 0.005 || totalDebit <= 0) {
    throw new Error(`Opening Trial Balance is out of balance by QAR ${diff.toFixed(2)}. Debits must equal Credits.`);
  }

  await assertModuleMappingsValid({
    modules: ['core'],
    extraChecks: normalizedLines.map((l, idx) => ({
      label: `Opening Balance Line ${idx + 1}`,
      module: 'core' as const,
      accountId: l.accountId,
    })),
  });

  try {
    return await runTransaction(db, async tx => {
      const fyRef = doc(db, FISCAL_YEARS_COLLECTION, fiscalYearId);
      const periodRef = doc(db, PERIODS_COLLECTION, periodId);

      const fySnap = await tx.get(fyRef);
      if (!fySnap.exists()) {
        throw new Error('Selected fiscal year does not exist.');
      }
      const fy = fySnap.data() as AccFiscalYear;
      if (fy.status !== 'Open') {
        throw new Error(`Fiscal year ${fy.code} is closed.`);
      }

      const periodSnap = await tx.get(periodRef);
      if (!periodSnap.exists()) {
        throw new Error('Selected accounting period does not exist.');
      }
      const period = periodSnap.data() as AccPeriod;
      if (period.fiscalYearId !== fy.id) {
        throw new Error('Selected period does not belong to the chosen fiscal year.');
      }
      if (period.status !== 'Open') {
        throw new Error(`Period ${period.label} is ${period.status}. Opening balances can only be posted into an Open period.`);
      }

      const counterId = `${fy.code}_OB`;
      const counterRef = doc(db, COUNTERS_COLLECTION, counterId);
      const counterSnap = await tx.get(counterRef);

      const accountSnaps = await Promise.all(
        normalizedLines.map(l => tx.get(doc(db, ACCOUNTS_COLLECTION, l.accountId)))
      );

      const now = new Date().toISOString();
      const beforeSummary: Array<{ id: string; code: string; debit: number; credit: number }> = [];
      const afterSummary: Array<{ id: string; code: string; debit: number; credit: number }> = [];

      normalizedLines.forEach((line, idx) => {
        const snap = accountSnaps[idx];
        if (!snap.exists()) {
          throw new Error(`Account "${line.accountId}" was not found.`);
        }
        const acc = snap.data() as AccAccount;
        if (acc.level !== 'Posting') {
          throw new Error(`Account ${acc.code} (${acc.nameEn}) is a ${acc.level} node; only Posting accounts accept balances.`);
        }
        if (!acc.active) {
          throw new Error(`Account ${acc.code} (${acc.nameEn}) is inactive and cannot receive opening balances.`);
        }
        if (acc.costCentreRequired && !line.costCentre) {
          throw new Error(`Cost centre is required for account ${acc.code} (${acc.nameEn}).`);
        }

        beforeSummary.push({
          id: acc.id,
          code: acc.code,
          debit: roundQAR(acc.openingDebit || 0),
          credit: roundQAR(acc.openingCredit || 0),
        });

        const nextOpeningBalance = computeOpeningBalanceSigned(acc.normalBalance, line.debit, line.credit);
        tx.set(
          doc(db, ACCOUNTS_COLLECTION, acc.id),
          cleanForFirestore({
            openingDebit: line.debit,
            openingCredit: line.credit,
            openingBalance: nextOpeningBalance,
            openingCostCentre: line.costCentre || null,
            hasTransactions: true,
            updatedAt: now,
            updatedBy: actor.userName,
          }),
          { merge: true }
        );

        afterSummary.push({
          id: acc.id,
          code: acc.code,
          debit: line.debit,
          credit: line.credit,
        });
      });

      const obDef = ACC_DOC_TYPE_DEFINITIONS.find(d => d.docType === 'OB')!;
      const existingCounter: AccCounter = counterSnap.exists()
        ? (counterSnap.data() as AccCounter)
        : {
            id: counterId,
            docType: 'OB',
            docTypeLabel: obDef.label,
            fiscalYearCode: fy.code,
            prefix: obDef.defaultPrefix,
            nextNumber: 1,
            padding: obDef.padding,
            updatedAt: now,
            updatedBy: actor.userName,
          };

      const seq = existingCounter.nextNumber;
      const docNo = formatNumberSeriesPreview(
        existingCounter.prefix,
        fy.code,
        seq,
        existingCounter.padding
      );

      tx.set(
        counterRef,
        cleanForFirestore({
          ...existingCounter,
          nextNumber: seq + 1,
          lastIssuedNumber: docNo,
          updatedAt: now,
          updatedBy: actor.userName,
        })
      );

      const updatedFy: AccFiscalYear = cleanForFirestore({
        ...fy,
        openingBalancesPosted: true,
        openingBalanceDocNo: docNo,
        openingBalanceAsOfDate: asOfDate,
        openingBalancePostedAt: now,
        openingBalancePostedBy: actor.userName,
        openingBalancePostedById: actor.userId,
        openingBalanceCheckerId: checker.employeeId,
        openingBalanceCheckerName: checker.name,
        openingBalanceTotalQAR: totalDebit,
        updatedAt: now,
        updatedBy: actor.userName,
      });

      tx.set(fyRef, updatedFy);

      setAuditLogInTransaction(tx, {
        actor,
        action: 'POST_OPENING_BALANCES',
        entityType: 'AccOpeningBalance',
        entityId: `${fy.id}_${docNo}`,
        summary: `Posted Opening Balances ${docNo} for ${fy.code} (${period.label}) — Total QAR ${totalDebit.toFixed(2)} (${normalizedLines.length} accounts), Checker: ${checker.name}`,
        before: { openingBalancesPosted: fy.openingBalancesPosted, accounts: beforeSummary },
        after: {
          docNo,
          asOfDate,
          periodId: period.id,
          totalDebit,
          totalCredit,
          checkerId: checker.employeeId,
          checkerName: checker.name,
          accounts: afterSummary,
        },
      });

      return {
        docNo,
        totalDebit,
        totalCredit,
        updatedAccountCount: normalizedLines.length,
        fiscalYear: updatedFy,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${FISCAL_YEARS_COLLECTION}/${fiscalYearId}`);
    throw err;
  }
}
