import {
  collection,
  doc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { auth, cleanForFirestore, db, isFirestoreQuotaExhausted } from '../../firebase';
import {
  replaceCompanyNameInText,
  translateCompanyNameToArabic,
} from '../../utils/companyBrandSync';
import { buildAuditLogEntry } from './accountingAuditService';
import type {
  AccAccount,
  AccActor,
  AccBankAccount,
  AccBudget,
  AccCustomer,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccRecurringTemplate,
} from './accountingTypes';

export const ACCOUNTING_COMPANY_SYNCED_EVENT = 'erp:accounting-company-synced';

export interface SyncAccountingOnCompanyRenameInput {
  prevName?: string;
  prevNameArabic?: string;
  nextName: string;
  nextNameArabic?: string;
  actor: AccActor;
}

export interface SyncAccountingOnCompanyRenameResult {
  updatedAccounts: number;
  updatedBalances: number;
  updatedCustomers: number;
  updatedBankAccounts: number;
  updatedAssets: number;
  updatedRecurringTemplates: number;
  updatedBudgets: number;
  updatedDraftJournals: number;
  totalUpdated: number;
  skippedCollections: string[];
}

interface PendingBatchOp {
  ref: ReturnType<typeof doc>;
  data: Record<string, unknown>;
  rawFields?: Record<string, unknown>;
}

async function commitOpsInChunks(ops: PendingBatchOp[]): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach(op => {
      const payload: Record<string, unknown> = cleanForFirestore(op.data);
      if (op.rawFields) {
        Object.assign(payload, op.rawFields);
      }
      batch.update(op.ref, payload);
    });
    await batch.commit();
  }
}

/**
 * Cascades a company English/Arabic rename across Accounting Firestore collections
 * while strictly obeying firestore.rules immutability invariants:
 * - acc_accounts: updates nameEn & nameAr (preserving code, level, type, normalBalance)
 * - acc_balances: updates accountNameEn where period is writable / permitted
 * - acc_customers: updates nameEn, nameAr, notes
 * - acc_bank_accounts: updates accountName, bankName, notes
 * - acc_asset_accounting: updates costCentre, assetName, notes
 * - acc_recurring_templates: updates templateName, description, lines[].costCentre/description
 * - acc_budgets: Draft budgets ONLY (never Approved/Superseded), updates name, lines[].costCentre/accountName
 * - acc_journals: Draft/Rejected ONLY in writable periods (Posted/Reversed remain immutable)
 */
export async function syncAccountingOnCompanyRename(
  input: SyncAccountingOnCompanyRenameInput
): Promise<SyncAccountingOnCompanyRenameResult> {
  const result: SyncAccountingOnCompanyRenameResult = {
    updatedAccounts: 0,
    updatedBalances: 0,
    updatedCustomers: 0,
    updatedBankAccounts: 0,
    updatedAssets: 0,
    updatedRecurringTemplates: 0,
    updatedBudgets: 0,
    updatedDraftJournals: 0,
    totalUpdated: 0,
    skippedCollections: [],
  };

  if (isFirestoreQuotaExhausted() || !auth.currentUser?.uid) {
    return result;
  }

  const nextName = (input.nextName || '').trim();
  if (!nextName) return result;

  const nextNameArabic =
    (input.nextNameArabic || '').trim() || translateCompanyNameToArabic(nextName);

  const renameCtx = {
    prevName: input.prevName,
    prevNameArabic: input.prevNameArabic,
    nextName,
    nextNameArabic,
  };

  const rewrite = (val?: string | null): string =>
    typeof val === 'string' && val.trim()
      ? replaceCompanyNameInText(val, renameCtx)
      : val || '';

  const nowIso = new Date().toISOString();
  const actorName = input.actor?.userName || 'System';
  const actorId = input.actor?.userId || auth.currentUser.uid;
  const uid = auth.currentUser.uid;

  const renamedAccountIds = new Map<string, string>();

  // 1. Chart of Accounts (acc_accounts)
  try {
    const snap = await getDocs(collection(db, 'acc_accounts'));
    const ops: PendingBatchOp[] = [];
    snap.docs.forEach(d => {
      const acc = d.data() as AccAccount;
      if (!acc || typeof acc.nameEn !== 'string') return;
      const nextEn = rewrite(acc.nameEn);
      const nextAr = rewrite(acc.nameAr || '');
      if (nextEn !== acc.nameEn || nextAr !== (acc.nameAr || '')) {
        renamedAccountIds.set(d.id, nextEn);
        ops.push({
          ref: doc(db, 'acc_accounts', d.id),
          data: {
            code: acc.code,
            level: acc.level,
            type: acc.type,
            normalBalance: acc.normalBalance,
            nameEn: nextEn,
            nameAr: nextAr,
            updatedAt: nowIso,
            updatedBy: actorName,
          },
        });
      }
    });
    if (ops.length > 0) {
      await commitOpsInChunks(ops);
      result.updatedAccounts = ops.length;
    }
  } catch {
    result.skippedCollections.push('acc_accounts');
  }

  // Fetch fiscal years & periods once to validate mutable rules for balances, budgets, and draft journals
  let periodStatusMap = new Map<string, string>();
  let fyStatusMap = new Map<string, string>();
  try {
    const [fySnap, perSnap] = await Promise.all([
      getDocs(collection(db, 'acc_fiscal_years')),
      getDocs(collection(db, 'acc_periods')),
    ]);
    fySnap.docs.forEach(d => {
      const fy = d.data() as AccFiscalYear;
      if (fy?.id) fyStatusMap.set(fy.id, fy.status);
    });
    perSnap.docs.forEach(d => {
      const p = d.data() as AccPeriod;
      if (p?.id) periodStatusMap.set(p.id, p.status);
    });
  } catch {
    periodStatusMap = new Map();
    fyStatusMap = new Map();
  }

  // 2. Account Balances (acc_balances) — keep accountNameEn aligned if period is not Hard-close
  if (renamedAccountIds.size > 0) {
    try {
      const snap = await getDocs(collection(db, 'acc_balances'));
      const ops: PendingBatchOp[] = [];
      snap.docs.forEach(d => {
        const bal = d.data() as Record<string, any>;
        const newEn = renamedAccountIds.get(bal.accountId);
        const rewrittenExisting = rewrite(bal.accountNameEn || '');
        const targetEn = newEn || rewrittenExisting;
        const pStatus = periodStatusMap.get(bal.periodId);
        const periodWritable =
          bal.isOpeningRollover === true || (pStatus && pStatus !== 'Hard-close');
        if (targetEn && targetEn !== bal.accountNameEn && periodWritable) {
          ops.push({
            ref: doc(db, 'acc_balances', d.id),
            data: {
              accountNameEn: targetEn,
              updatedBy: actorName,
            },
            rawFields: {
              updatedAt: serverTimestamp(),
            },
          });
        }
      });
      if (ops.length > 0) {
        await commitOpsInChunks(ops);
        result.updatedBalances = ops.length;
      }
    } catch {
      result.skippedCollections.push('acc_balances');
    }
  }

  // 3. Customers (acc_customers)
  try {
    const snap = await getDocs(collection(db, 'acc_customers'));
    const ops: PendingBatchOp[] = [];
    snap.docs.forEach(d => {
      const cust = d.data() as AccCustomer & { notes?: string };
      const nextEn = rewrite(cust.nameEn);
      const nextAr = rewrite(cust.nameAr || '');
      const nextNotes = rewrite(cust.notes || '');
      if (
        nextEn !== cust.nameEn ||
        nextAr !== (cust.nameAr || '') ||
        nextNotes !== (cust.notes || '')
      ) {
        ops.push({
          ref: doc(db, 'acc_customers', d.id),
          data: {
            code: cust.code,
            nameEn: nextEn,
            nameAr: nextAr,
            notes: nextNotes,
            receivableAccountId: cust.receivableAccountId,
            creditLimitQAR: cust.creditLimitQAR ?? 0,
            updatedAt: nowIso,
            updatedBy: actorName,
          },
        });
      }
    });
    if (ops.length > 0) {
      await commitOpsInChunks(ops);
      result.updatedCustomers = ops.length;
    }
  } catch {
    result.skippedCollections.push('acc_customers');
  }

  // 4. Bank Accounts (acc_bank_accounts)
  try {
    const snap = await getDocs(collection(db, 'acc_bank_accounts'));
    const ops: PendingBatchOp[] = [];
    snap.docs.forEach(d => {
      const bank = d.data() as AccBankAccount & { notes?: string };
      const nextAccName = rewrite(bank.accountName);
      const nextBankName = rewrite(bank.bankName || '');
      const nextNotes = rewrite(bank.notes || '');
      if (
        nextAccName !== bank.accountName ||
        nextBankName !== (bank.bankName || '') ||
        nextNotes !== (bank.notes || '')
      ) {
        ops.push({
          ref: doc(db, 'acc_bank_accounts', d.id),
          data: {
            code: bank.code,
            accountName: nextAccName,
            bankName: nextBankName,
            notes: nextNotes,
            glAccountId: bank.glAccountId,
            accountType: bank.accountType,
            updatedAt: nowIso,
            updatedBy: actorName,
          },
        });
      }
    });
    if (ops.length > 0) {
      await commitOpsInChunks(ops);
      result.updatedBankAccounts = ops.length;
    }
  } catch {
    result.skippedCollections.push('acc_bank_accounts');
  }

  // 5. Fixed Asset Accounting Overlays (acc_asset_accounting)
  try {
    const snap = await getDocs(collection(db, 'acc_asset_accounting'));
    const ops: PendingBatchOp[] = [];
    snap.docs.forEach(d => {
      const row = d.data() as Record<string, any>;
      const nextCc = rewrite(row.costCentre || '');
      const nextAssetName = rewrite(row.assetName || '');
      const nextNotes = rewrite(row.notes || '');
      if (
        nextCc !== (row.costCentre || '') ||
        nextAssetName !== (row.assetName || '') ||
        nextNotes !== (row.notes || '')
      ) {
        ops.push({
          ref: doc(db, 'acc_asset_accounting', d.id),
          data: {
            assetId: row.assetId,
            costAccountId: row.costAccountId,
            accumDeprAccountId: row.accumDeprAccountId,
            deprExpenseAccountId: row.deprExpenseAccountId,
            costCentre: nextCc,
            ...(row.assetName !== undefined ? { assetName: nextAssetName } : {}),
            ...(row.notes !== undefined ? { notes: nextNotes } : {}),
            updatedAt: nowIso,
            updatedBy: actorName,
          },
        });
      }
    });
    if (ops.length > 0) {
      await commitOpsInChunks(ops);
      result.updatedAssets = ops.length;
    }
  } catch {
    result.skippedCollections.push('acc_asset_accounting');
  }

  // 6. Recurring Journal Templates (acc_recurring_templates)
  try {
    const snap = await getDocs(collection(db, 'acc_recurring_templates'));
    const ops: PendingBatchOp[] = [];
    snap.docs.forEach(d => {
      const tpl = d.data() as AccRecurringTemplate;
      const nextTplName = rewrite(tpl.templateName);
      const nextDesc = rewrite(tpl.description);
      let linesChanged = false;
      const nextLines = (tpl.lines || []).map(l => {
        const nextLineDesc = rewrite(l.description || '');
        const nextLineCc = rewrite(l.costCentre || '');
        const nextAccName =
          renamedAccountIds.get(l.accountId) || rewrite(l.accountNameEn || '');
        if (
          nextLineDesc !== (l.description || '') ||
          nextLineCc !== (l.costCentre || '') ||
          nextAccName !== (l.accountNameEn || '')
        ) {
          linesChanged = true;
        }
        return {
          ...l,
          accountNameEn: nextAccName || l.accountNameEn,
          description: nextLineDesc,
          costCentre: nextLineCc || undefined,
        };
      });

      if (
        nextTplName !== tpl.templateName ||
        nextDesc !== tpl.description ||
        linesChanged
      ) {
        ops.push({
          ref: doc(db, 'acc_recurring_templates', d.id),
          data: {
            templateName: nextTplName,
            description: nextDesc,
            lines: nextLines,
            totalDebitQAR: tpl.totalDebitQAR,
            totalCreditQAR: tpl.totalCreditQAR,
            updatedAt: nowIso,
            updatedBy: actorName,
          },
        });
      }
    });
    if (ops.length > 0) {
      await commitOpsInChunks(ops);
      result.updatedRecurringTemplates = ops.length;
    }
  } catch {
    result.skippedCollections.push('acc_recurring_templates');
  }

  // 7. Budgets (acc_budgets) — Draft ONLY in non-Closed fiscal years
  try {
    const snap = await getDocs(collection(db, 'acc_budgets'));
    const ops: PendingBatchOp[] = [];
    snap.docs.forEach(d => {
      const b = d.data() as AccBudget;
      if (b.status !== 'Draft' || b.isActiveBaseline) return;
      if (fyStatusMap.get(b.fiscalYearId) === 'Closed') return;

      const nextBudgetName = rewrite(b.name);
      const nextBudgetDesc = rewrite(b.description || '');
      let linesChanged = false;
      const nextLines = (b.lines || []).map(l => {
        const nextCc = rewrite(l.costCentre || '');
        const nextAccName =
          renamedAccountIds.get(l.accountId) || rewrite(l.accountNameEn || '');
        const nextLineNotes = rewrite(l.notes || '');
        if (
          nextCc !== (l.costCentre || '') ||
          nextAccName !== (l.accountNameEn || '') ||
          nextLineNotes !== (l.notes || '')
        ) {
          linesChanged = true;
        }
        return {
          ...l,
          accountNameEn: nextAccName || l.accountNameEn,
          costCentre: nextCc || '',
          notes: nextLineNotes || undefined,
        };
      });

      if (
        nextBudgetName !== b.name ||
        nextBudgetDesc !== (b.description || '') ||
        linesChanged
      ) {
        ops.push({
          ref: doc(db, 'acc_budgets', d.id),
          data: {
            id: b.id,
            seriesId: b.seriesId,
            fiscalYearId: b.fiscalYearId,
            versionNumber: b.versionNumber,
            versionLabel: b.versionLabel,
            periodMonthKeys: b.periodMonthKeys,
            status: 'Draft',
            isActiveBaseline: false,
            revisions: b.revisions,
            name: nextBudgetName,
            description: nextBudgetDesc || undefined,
            lines: nextLines,
            lastActionById: actorId,
            updatedAt: nowIso,
          },
        });
      }
    });
    if (ops.length > 0) {
      await commitOpsInChunks(ops);
      result.updatedBudgets = ops.length;
    }
  } catch {
    result.skippedCollections.push('acc_budgets');
  }

  // 8. Draft / Rejected Journals ONLY (Posted / Reversed remain strictly immutable)
  try {
    const snap = await getDocs(collection(db, 'acc_journals'));
    const ops: PendingBatchOp[] = [];
    snap.docs.forEach(d => {
      const jv = d.data() as AccJournalVoucher & { makerUid?: string };
      if (jv.status !== 'Draft' && jv.status !== 'Rejected') return;
      const pStatus = periodStatusMap.get(jv.periodId);
      const periodWritable =
        pStatus === 'Open' ||
        (pStatus === 'Soft-close' &&
          (jv.journalType === 'Adjusting' || jv.journalType === 'Closing'));
      if (!periodWritable) return;

      const nextNarration = rewrite(jv.narration || '');
      let linesChanged = false;
      const nextLines = (jv.lines || []).map(l => {
        const nextLineDesc = rewrite(l.description || '');
        const nextCc = rewrite(l.costCentre || '');
        const nextAccName =
          renamedAccountIds.get(l.accountId) || rewrite(l.accountNameEn || '');
        if (
          nextLineDesc !== (l.description || '') ||
          nextCc !== (l.costCentre || '') ||
          nextAccName !== (l.accountNameEn || '')
        ) {
          linesChanged = true;
        }
        return {
          ...l,
          accountNameEn: nextAccName || l.accountNameEn,
          description: nextLineDesc,
          costCentre: nextCc || undefined,
        };
      });

      if (nextNarration !== (jv.narration || '') || linesChanged) {
        ops.push({
          ref: doc(db, 'acc_journals', d.id),
          data: {
            status: jv.status,
            periodId: jv.periodId,
            journalType: jv.journalType,
            totalDebitQAR: jv.totalDebitQAR,
            totalCreditQAR: jv.totalCreditQAR,
            makerUid: jv.makerUid || uid,
            narration: nextNarration,
            lines: nextLines,
            updatedBy: actorName,
          },
          rawFields: {
            createdAt: jv.createdAt,
            updatedAt: serverTimestamp(),
          },
        });
      }
    });
    if (ops.length > 0) {
      await commitOpsInChunks(ops);
      result.updatedDraftJournals = ops.length;
    }
  } catch {
    result.skippedCollections.push('acc_journals');
  }

  result.totalUpdated =
    result.updatedAccounts +
    result.updatedBalances +
    result.updatedCustomers +
    result.updatedBankAccounts +
    result.updatedAssets +
    result.updatedRecurringTemplates +
    result.updatedBudgets +
    result.updatedDraftJournals;

  if (result.totalUpdated > 0) {
    try {
      const entry = buildAuditLogEntry({
        actor: input.actor,
        action: 'COMPANY_RENAME_SYNC',
        entityType: 'AccSettings',
        entityId: 'default',
        summary: `Synchronized Accounting records for company rename (${input.prevName || 'Previous'} -> ${nextName}; ${result.totalUpdated} document(s) updated)`,
        before: {
          companyName: input.prevName || '',
          companyNameArabic: input.prevNameArabic || '',
        },
        after: {
          companyName: nextName,
          companyNameArabic: nextNameArabic,
          ...result,
        },
      });
      const batch = writeBatch(db);
      batch.set(doc(db, 'acc_audit_log', entry.id), entry);
      await batch.commit();
    } catch {
      // Non-fatal if caller lacks audit write role
    }
  }

  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent(ACCOUNTING_COMPANY_SYNCED_EVENT, {
          detail: {
            nextName,
            nextNameArabic,
            ...result,
          },
        })
      );
    } catch {
      // ignore
    }
  }

  return result;
}
