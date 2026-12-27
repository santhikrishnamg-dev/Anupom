import {
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  writeBatch,
} from 'firebase/firestore';
import { cleanForFirestore, db, handleFirestoreError, isFirestoreQuotaExhausted, OperationType } from '../../firebase';
import { roundQAR, sanitizeCsvCell } from '../../utils/qatarDateMoney';
import { addAuditLogToBatch } from './accountingAuditService';
import {
  AccAccount,
  AccAccountType,
  AccActor,
  AccCashFlowClass,
  AccCoaLevel,
  AccNormalBalance,
  AccStatementLine,
} from './accountingTypes';
import { DEFAULT_IFRS_COA_SEED } from './defaultCoaSeed';

const ACCOUNTS_COLLECTION = 'acc_accounts';

const EXPECTED_PARENT_LEVEL: Record<AccCoaLevel, AccCoaLevel | null> = {
  Class: null,
  Group: 'Class',
  Control: 'Group',
  Posting: 'Control',
};

export interface CreateCoaAccountInput {
  code: string;
  nameEn: string;
  nameAr: string;
  level: AccCoaLevel;
  type: AccAccountType;
  parentId: string | null;
  normalBalance: AccNormalBalance;
  cashFlowClass: AccCashFlowClass;
  statementLine: AccStatementLine;
  allowManualPosting: boolean;
  costCentreRequired: boolean;
  active: boolean;
}

export async function fetchChartOfAccounts(): Promise<AccAccount[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const q = query(collection(db, ACCOUNTS_COLLECTION), orderBy('code', 'asc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as AccAccount);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, ACCOUNTS_COLLECTION);
    throw err;
  }
}

export async function seedDefaultIfrsCoa(
  actor: AccActor
): Promise<{ insertedCount: number; skippedCount: number }> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused. Please try again later.');
  }
  const existing = await fetchChartOfAccounts();
  const existingIds = new Set(existing.map(a => a.id));
  const existingCodes = new Set(existing.map(a => a.code.trim()));

  const now = new Date().toISOString();
  const toInsert = DEFAULT_IFRS_COA_SEED.filter(
    s => !existingIds.has(s.id) && !existingCodes.has(s.code)
  );

  if (toInsert.length === 0) {
    return { insertedCount: 0, skippedCount: DEFAULT_IFRS_COA_SEED.length };
  }

  const chunkSize = 380;
  for (let i = 0; i < toInsert.length; i += chunkSize) {
    const chunk = toInsert.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    chunk.forEach(seed => {
      const accountDoc: AccAccount = cleanForFirestore({
        id: seed.id,
        code: seed.code,
        nameEn: seed.nameEn,
        nameAr: seed.nameAr,
        level: seed.level,
        type: seed.type,
        parentId: seed.parentId,
        normalBalance: seed.normalBalance,
        cashFlowClass: seed.cashFlowClass,
        statementLine: seed.statementLine,
        allowManualPosting: seed.allowManualPosting,
        costCentreRequired: seed.costCentreRequired,
        active: seed.active,
        hasTransactions: false,
        openingDebit: 0,
        openingCredit: 0,
        openingBalance: 0,
        isSystemSeeded: true,
        createdAt: now,
        updatedAt: now,
        updatedBy: actor.userName,
      });
      batch.set(doc(db, ACCOUNTS_COLLECTION, accountDoc.id), accountDoc);
    });

    if (i === 0) {
      addAuditLogToBatch(batch, {
        actor,
        action: 'SEED_IFRS_COA',
        entityType: 'AccAccount',
        entityId: 'coa_seed',
        summary: `Seeded ${toInsert.length} IFRS default Chart of Accounts nodes`,
        before: { existingCount: existing.length },
        after: { insertedCount: toInsert.length },
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, ACCOUNTS_COLLECTION);
      throw err;
    }
  }

  return {
    insertedCount: toInsert.length,
    skippedCount: DEFAULT_IFRS_COA_SEED.length - toInsert.length,
  };
}

function validateHierarchy(
  level: AccCoaLevel,
  parentId: string | null,
  allAccounts: AccAccount[]
): void {
  const requiredParentLevel = EXPECTED_PARENT_LEVEL[level];
  if (requiredParentLevel === null) {
    if (parentId) {
      throw new Error('Class-level accounts cannot have a parent account.');
    }
    return;
  }
  if (!parentId) {
    throw new Error(`${level} accounts must belong to a ${requiredParentLevel} parent account.`);
  }
  const parent = allAccounts.find(a => a.id === parentId);
  if (!parent) {
    throw new Error('Selected parent account does not exist.');
  }
  if (parent.level !== requiredParentLevel) {
    throw new Error(`${level} accounts must have a ${requiredParentLevel} parent (selected "${parent.code}" is ${parent.level}).`);
  }
}

export async function createCoaAccount(
  input: CreateCoaAccountInput,
  existingAccounts: AccAccount[],
  actor: AccActor
): Promise<AccAccount> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const cleanCode = input.code.trim();
  const cleanNameEn = input.nameEn.trim();
  if (!/^[A-Za-z0-9._-]{2,24}$/.test(cleanCode)) {
    throw new Error('Account code must be 2–24 alphanumeric characters (e.g. 1115).');
  }
  if (!cleanNameEn) {
    throw new Error('English account name is required.');
  }
  if (existingAccounts.some(a => a.code.trim().toLowerCase() === cleanCode.toLowerCase())) {
    throw new Error(`Account code "${cleanCode}" already exists.`);
  }
  validateHierarchy(input.level, input.parentId, existingAccounts);

  const now = new Date().toISOString();
  const id = `acc_${cleanCode.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  const docData: AccAccount = cleanForFirestore({
    id,
    code: cleanCode,
    nameEn: cleanNameEn,
    nameAr: input.nameAr.trim(),
    level: input.level,
    type: input.type,
    parentId: input.parentId,
    normalBalance: input.normalBalance,
    cashFlowClass: input.cashFlowClass,
    statementLine: input.statementLine,
    allowManualPosting: input.level === 'Posting' ? input.allowManualPosting : false,
    costCentreRequired: input.level === 'Posting' ? input.costCentreRequired : false,
    active: input.active,
    hasTransactions: false,
    openingDebit: 0,
    openingCredit: 0,
    openingBalance: 0,
    isSystemSeeded: false,
    createdAt: now,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, ACCOUNTS_COLLECTION, id), docData);
  addAuditLogToBatch(batch, {
    actor,
    action: 'CREATE_ACCOUNT',
    entityType: 'AccAccount',
    entityId: id,
    summary: `Created ${docData.level} account ${docData.code} — ${docData.nameEn}`,
    before: null,
    after: docData as unknown as Record<string, unknown>,
  });

  try {
    await batch.commit();
    return docData;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${ACCOUNTS_COLLECTION}/${id}`);
    throw err;
  }
}

export async function updateCoaAccount(
  existing: AccAccount,
  patch: Partial<CreateCoaAccountInput>,
  allAccounts: AccAccount[],
  actor: AccActor
): Promise<AccAccount> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const nextCode = (patch.code ?? existing.code).trim();
  const nextLevel = patch.level ?? existing.level;
  const nextParentId = patch.parentId !== undefined ? patch.parentId : existing.parentId;
  const nextNormal = patch.normalBalance ?? existing.normalBalance;
  const nextType = patch.type ?? existing.type;

  if (existing.hasTransactions) {
    if (
      nextCode !== existing.code ||
      nextLevel !== existing.level ||
      nextNormal !== existing.normalBalance ||
      nextType !== existing.type
    ) {
      throw new Error('Accounts with posted transactions or opening balances cannot change code, level, type, or normal balance.');
    }
  } else {
    if (
      nextCode.toLowerCase() !== existing.code.toLowerCase() &&
      allAccounts.some(a => a.id !== existing.id && a.code.trim().toLowerCase() === nextCode.toLowerCase())
    ) {
      throw new Error(`Account code "${nextCode}" already exists.`);
    }
    validateHierarchy(nextLevel, nextParentId, allAccounts);
  }

  const nextNameEn = (patch.nameEn ?? existing.nameEn).trim();
  if (!nextNameEn) {
    throw new Error('English account name is required.');
  }

  const updated: AccAccount = cleanForFirestore({
    ...existing,
    code: nextCode,
    nameEn: nextNameEn,
    nameAr: (patch.nameAr ?? existing.nameAr).trim(),
    level: nextLevel,
    type: nextType,
    parentId: nextParentId,
    normalBalance: nextNormal,
    cashFlowClass: patch.cashFlowClass ?? existing.cashFlowClass,
    statementLine: patch.statementLine ?? existing.statementLine,
    allowManualPosting:
      nextLevel === 'Posting' ? (patch.allowManualPosting ?? existing.allowManualPosting) : false,
    costCentreRequired:
      nextLevel === 'Posting' ? (patch.costCentreRequired ?? existing.costCentreRequired) : false,
    active: patch.active ?? existing.active,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, ACCOUNTS_COLLECTION, existing.id), updated, { merge: true });
  addAuditLogToBatch(batch, {
    actor,
    action: 'UPDATE_ACCOUNT',
    entityType: 'AccAccount',
    entityId: existing.id,
    summary: `Updated account ${updated.code} — ${updated.nameEn}`,
    before: {
      nameEn: existing.nameEn,
      nameAr: existing.nameAr,
      active: existing.active,
      allowManualPosting: existing.allowManualPosting,
      costCentreRequired: existing.costCentreRequired,
      statementLine: existing.statementLine,
      cashFlowClass: existing.cashFlowClass,
    },
    after: {
      nameEn: updated.nameEn,
      nameAr: updated.nameAr,
      active: updated.active,
      allowManualPosting: updated.allowManualPosting,
      costCentreRequired: updated.costCentreRequired,
      statementLine: updated.statementLine,
      cashFlowClass: updated.cashFlowClass,
    },
  });

  try {
    await batch.commit();
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${ACCOUNTS_COLLECTION}/${existing.id}`);
    throw err;
  }
}

export async function setCoaAccountActive(
  account: AccAccount,
  active: boolean,
  actor: AccActor
): Promise<AccAccount> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const updated: AccAccount = cleanForFirestore({
    ...account,
    active,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.userName,
  });
  const batch = writeBatch(db);
  batch.set(doc(db, ACCOUNTS_COLLECTION, account.id), { active, updatedAt: updated.updatedAt, updatedBy: actor.userName }, { merge: true });
  addAuditLogToBatch(batch, {
    actor,
    action: active ? 'ACTIVATE_ACCOUNT' : 'DEACTIVATE_ACCOUNT',
    entityType: 'AccAccount',
    entityId: account.id,
    summary: `${active ? 'Activated' : 'Deactivated'} account ${account.code} — ${account.nameEn}`,
    before: { active: account.active },
    after: { active },
  });
  try {
    await batch.commit();
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${ACCOUNTS_COLLECTION}/${account.id}`);
    throw err;
  }
}

export async function deleteCoaAccount(
  account: AccAccount,
  allAccounts: AccAccount[],
  actor: AccActor
): Promise<void> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  if (account.hasTransactions || roundQAR(account.openingDebit) !== 0 || roundQAR(account.openingCredit) !== 0) {
    throw new Error('Accounts with transactions or opening balances can only be deactivated, never deleted.');
  }
  const hasChildren = allAccounts.some(a => a.parentId === account.id);
  if (hasChildren) {
    throw new Error('Cannot delete a parent account that still has child accounts. Deactivate or remove child accounts first.');
  }

  const batch = writeBatch(db);
  batch.delete(doc(db, ACCOUNTS_COLLECTION, account.id));
  addAuditLogToBatch(batch, {
    actor,
    action: 'DELETE_ACCOUNT',
    entityType: 'AccAccount',
    entityId: account.id,
    summary: `Deleted unused account ${account.code} — ${account.nameEn}`,
    before: { code: account.code, nameEn: account.nameEn, level: account.level },
    after: null,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${ACCOUNTS_COLLECTION}/${account.id}`);
    throw err;
  }
}

export function exportCoaToCsv(accounts: AccAccount[]): string {
  const byId = new Map(accounts.map(a => [a.id, a]));
  const headers = [
    'code',
    'nameEn',
    'nameAr',
    'level',
    'type',
    'parentCode',
    'normalBalance',
    'cashFlowClass',
    'statementLine',
    'allowManualPosting',
    'costCentreRequired',
    'active',
    'openingDebit',
    'openingCredit',
  ];
  const rows = [...accounts]
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
    .map(acc => {
      const parentCode = acc.parentId ? byId.get(acc.parentId)?.code || '' : '';
      return [
        sanitizeCsvCell(acc.code),
        sanitizeCsvCell(acc.nameEn),
        sanitizeCsvCell(acc.nameAr),
        sanitizeCsvCell(acc.level),
        sanitizeCsvCell(acc.type),
        sanitizeCsvCell(parentCode),
        sanitizeCsvCell(acc.normalBalance),
        sanitizeCsvCell(acc.cashFlowClass),
        sanitizeCsvCell(acc.statementLine),
        sanitizeCsvCell(acc.allowManualPosting ? 'true' : 'false'),
        sanitizeCsvCell(acc.costCentreRequired ? 'true' : 'false'),
        sanitizeCsvCell(acc.active ? 'true' : 'false'),
        sanitizeCsvCell(roundQAR(acc.openingDebit).toFixed(2)),
        sanitizeCsvCell(roundQAR(acc.openingCredit).toFixed(2)),
      ].join(',');
    });
  return '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

const VALID_LEVELS: Set<AccCoaLevel> = new Set(['Class', 'Group', 'Control', 'Posting']);
const VALID_TYPES: Set<AccAccountType> = new Set([
  'Asset',
  'Liability',
  'Equity',
  'Revenue',
  'COGS',
  'OperatingExpense',
  'FinanceOther',
]);
const VALID_CASH_FLOW: Set<AccCashFlowClass> = new Set([
  'Operating',
  'Investing',
  'Financing',
  'CashEquivalent',
  'None',
]);

export async function importCoaFromCsv(
  csvText: string,
  existingAccounts: AccAccount[],
  actor: AccActor
): Promise<{ created: number; updated: number; skipped: number; errors: string[] }> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const lines = cleanText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error('CSV must contain a header row and at least one account row.');
  }

  const headers = parseCsvLine(lines[0]).map(h => h.trim().toLowerCase());
  const idx = (name: string) => headers.indexOf(name.toLowerCase());

  if (idx('code') === -1 || idx('nameen') === -1 || idx('level') === -1 || idx('type') === -1) {
    throw new Error('CSV headers must include at least: code, nameEn, level, type');
  }

  const codeMap = new Map<string, AccAccount>(
    existingAccounts.map(a => [a.code.trim(), a])
  );
  const errors: string[] = [];
  const parsedRows: Array<{
    code: string;
    nameEn: string;
    nameAr: string;
    level: AccCoaLevel;
    type: AccAccountType;
    parentCode: string;
    normalBalance: AccNormalBalance;
    cashFlowClass: AccCashFlowClass;
    statementLine: AccStatementLine;
    allowManualPosting: boolean;
    costCentreRequired: boolean;
    active: boolean;
  }> = [];

  for (let r = 1; r < lines.length; r++) {
    const cols = parseCsvLine(lines[r]);
    const get = (k: string) => {
      const i = idx(k);
      return i >= 0 ? (cols[i] || '').replace(/^'/, '').trim() : '';
    };
    const code = get('code');
    const nameEn = get('nameEn');
    const level = get('level') as AccCoaLevel;
    const type = get('type') as AccAccountType;
    const parentCode = get('parentCode');
    const normalRaw = get('normalBalance');
    const normalBalance: AccNormalBalance =
      normalRaw === 'Credit' || normalRaw === 'Debit'
        ? normalRaw
        : type === 'Liability' || type === 'Equity' || type === 'Revenue'
          ? 'Credit'
          : 'Debit';
    const cfRaw = get('cashFlowClass') as AccCashFlowClass;
    const cashFlowClass: AccCashFlowClass = VALID_CASH_FLOW.has(cfRaw) ? cfRaw : 'Operating';
    const statementLine = (get('statementLine') || 'BS-CashAndBank') as AccStatementLine;
    const allowManualPosting = get('allowManualPosting').toLowerCase() !== 'false' && level === 'Posting';
    const costCentreRequired = get('costCentreRequired').toLowerCase() === 'true';
    const active = get('active').toLowerCase() !== 'false';

    if (!code || !nameEn || !VALID_LEVELS.has(level) || !VALID_TYPES.has(type)) {
      errors.push(`Row ${r + 1}: invalid code, nameEn, level, or type.`);
      continue;
    }

    parsedRows.push({
      code,
      nameEn,
      nameAr: get('nameAr'),
      level,
      type,
      parentCode,
      normalBalance,
      cashFlowClass,
      statementLine,
      allowManualPosting,
      costCentreRequired,
      active,
    });
  }

  // Ensure parents resolve in hierarchy order (Class -> Group -> Control -> Posting)
  const orderWeight: Record<AccCoaLevel, number> = { Class: 1, Group: 2, Control: 3, Posting: 4 };
  parsedRows.sort((a, b) => orderWeight[a.level] - orderWeight[b.level]);

  const now = new Date().toISOString();
  const stagedWrites: AccAccount[] = [];
  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const row of parsedRows) {
    const parentAcc = row.parentCode ? codeMap.get(row.parentCode) : undefined;
    const requiredParent = EXPECTED_PARENT_LEVEL[row.level];
    if (requiredParent && (!parentAcc || parentAcc.level !== requiredParent)) {
      errors.push(`Account ${row.code}: parentCode "${row.parentCode}" is missing or not a ${requiredParent}.`);
      skipped++;
      continue;
    }
    const existing = codeMap.get(row.code);
    if (existing) {
      const next: AccAccount = cleanForFirestore({
        ...existing,
        nameEn: row.nameEn,
        nameAr: row.nameAr || existing.nameAr,
        cashFlowClass: row.cashFlowClass,
        statementLine: row.statementLine,
        allowManualPosting: existing.level === 'Posting' ? row.allowManualPosting : false,
        costCentreRequired: existing.level === 'Posting' ? row.costCentreRequired : false,
        active: row.active,
        updatedAt: now,
        updatedBy: actor.userName,
      });
      codeMap.set(row.code, next);
      stagedWrites.push(next);
      updated++;
    } else {
      const next: AccAccount = cleanForFirestore({
        id: `acc_${row.code.replace(/[^A-Za-z0-9_-]/g, '_')}`,
        code: row.code,
        nameEn: row.nameEn,
        nameAr: row.nameAr,
        level: row.level,
        type: row.type,
        parentId: parentAcc ? parentAcc.id : null,
        normalBalance: row.normalBalance,
        cashFlowClass: row.cashFlowClass,
        statementLine: row.statementLine,
        allowManualPosting: row.allowManualPosting,
        costCentreRequired: row.costCentreRequired,
        active: row.active,
        hasTransactions: false,
        openingDebit: 0,
        openingCredit: 0,
        openingBalance: 0,
        isSystemSeeded: false,
        createdAt: now,
        updatedAt: now,
        updatedBy: actor.userName,
      });
      codeMap.set(row.code, next);
      stagedWrites.push(next);
      created++;
    }
  }

  if (stagedWrites.length > 0) {
    const chunkSize = 380;
    for (let i = 0; i < stagedWrites.length; i += chunkSize) {
      const batch = writeBatch(db);
      stagedWrites.slice(i, i + chunkSize).forEach(acc => {
        batch.set(doc(db, ACCOUNTS_COLLECTION, acc.id), acc, { merge: true });
      });
      if (i === 0) {
        addAuditLogToBatch(batch, {
          actor,
          action: 'IMPORT_COA_CSV',
          entityType: 'AccAccount',
          entityId: 'coa_csv_import',
          summary: `Imported COA CSV (${created} created, ${updated} updated, ${skipped} skipped)`,
          before: { count: existingAccounts.length },
          after: { created, updated, skipped, errorCount: errors.length },
        });
      }
      await batch.commit();
    }
  }

  return { created, updated, skipped, errors };
}
