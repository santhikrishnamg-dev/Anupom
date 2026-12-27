import {
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  where,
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
import { CompanyProfile, PettyCashMonthlyStatement, VisaRenewalRequisition } from '../../types';
import { diffDaysISO, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import { validateIban } from '../../utils/sifGenerator';
import { addAuditLogToBatch } from './accountingAuditService';
import {
  createFiscalYearWithPeriods,
  fetchAccountingSettings,
  fetchFiscalYears,
  fetchPeriods,
} from './accountingSettingsService';
import {
  AccAccount,
  AccActor,
  AccBalance,
  AccBankAccount,
  AccBankStatement,
  AccBankStatementLine,
  AccBankTransfer,
  AccCheque,
  AccChequeDirection,
  AccChequeStatus,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  AccSourcePosting,
} from './accountingTypes';
import { normalizeToIsoDate } from './arService';
import { fetchChartOfAccounts, seedDefaultIfrsCoa } from './coaService';
import { fetchJournals } from './journalService';
import { assertModuleMappingsValid } from './mappingHealthService';
import { JournalLineInput, postToLedger, reversePostedJournal } from './postingEngine';
import { fetchRateSettings, getEffectiveVisaAmortisation } from './rateRulesService';

const BANK_ACCOUNTS_COL = 'acc_bank_accounts';
const BANK_STATEMENTS_COL = 'acc_bank_statements';
const BANK_LINES_COL = 'acc_bank_statement_lines';
const CHEQUES_COL = 'acc_cheques';
const TRANSFERS_COL = 'acc_bank_transfers';
const SOURCE_POSTINGS_COL = 'acc_source_postings';
const PETTY_CASH_READONLY_COL = 'petty_cash_statements';
const VISA_REQS_READONLY_COL = 'visa_requisitions';

const ISO_FOREIGN_IBAN_RE = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

function makeSafeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// ============================================================================
// READ FETCHERS
// ============================================================================

export async function fetchBankAccounts(): Promise<AccBankAccount[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, BANK_ACCOUNTS_COL), orderBy('accountName', 'asc')));
    return snap.docs.map(d => d.data() as AccBankAccount);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, BANK_ACCOUNTS_COL);
    throw err;
  }
}

export async function fetchBankStatements(): Promise<AccBankStatement[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, BANK_STATEMENTS_COL), orderBy('importedAt', 'desc')));
    return snap.docs.map(d => d.data() as AccBankStatement);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, BANK_STATEMENTS_COL);
    throw err;
  }
}

export async function fetchBankStatementLines(statementId?: string): Promise<AccBankStatementLine[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const q = statementId
      ? query(collection(db, BANK_LINES_COL), where('statementId', '==', statementId))
      : query(collection(db, BANK_LINES_COL));
    const snap = await getDocs(q);
    return snap.docs
      .map(d => d.data() as AccBankStatementLine)
      .sort((a, b) => a.txDate.localeCompare(b.txDate) || a.lineNo - b.lineNo);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, BANK_LINES_COL);
    throw err;
  }
}

export async function fetchCheques(): Promise<AccCheque[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, CHEQUES_COL), orderBy('chequeDate', 'asc')));
    return snap.docs.map(d => d.data() as AccCheque);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, CHEQUES_COL);
    throw err;
  }
}

export async function fetchBankTransfers(): Promise<AccBankTransfer[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, TRANSFERS_COL), orderBy('createdAt', 'desc')));
    return snap.docs.map(d => d.data() as AccBankTransfer);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, TRANSFERS_COL);
    throw err;
  }
}

export async function fetchSourcePostings(): Promise<AccSourcePosting[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, SOURCE_POSTINGS_COL), orderBy('postedAt', 'desc')));
    return snap.docs.map(d => d.data() as AccSourcePosting);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, SOURCE_POSTINGS_COL);
    throw err;
  }
}

export async function fetchReadOnlyPettyCashStatements(
  hrFallback: PettyCashMonthlyStatement[] = []
): Promise<PettyCashMonthlyStatement[]> {
  const map = new Map<string, PettyCashMonthlyStatement>();
  (hrFallback || []).forEach(s => {
    if (s?.id) map.set(s.id, s);
  });
  if (!isFirestoreQuotaExhausted()) {
    try {
      const snap = await getDocs(collection(db, PETTY_CASH_READONLY_COL));
      snap.docs.forEach(d => {
        const data = d.data() as PettyCashMonthlyStatement & { _deleted?: boolean };
        if (data && !data._deleted) {
          map.set(data.id || d.id, { ...data, id: data.id || d.id });
        }
      });
    } catch {
      // Fall back to HRContext snapshot
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => (b.year || 0) - (a.year || 0) || (b.month || 0) - (a.month || 0)
  );
}

export async function fetchReadOnlyVisaRequisitions(
  hrFallback: VisaRenewalRequisition[] = []
): Promise<VisaRenewalRequisition[]> {
  const map = new Map<string, VisaRenewalRequisition>();
  (hrFallback || []).forEach(r => {
    if (r?.id) map.set(r.id, r);
  });
  if (!isFirestoreQuotaExhausted()) {
    try {
      const snap = await getDocs(collection(db, VISA_REQS_READONLY_COL));
      snap.docs.forEach(d => {
        const data = d.data() as VisaRenewalRequisition & { _deleted?: boolean };
        if (data && !data._deleted) {
          map.set(data.id || d.id, { ...data, id: data.id || d.id });
        }
      });
    } catch {
      // Fall back to HRContext snapshot
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => (b.year || 0) - (a.year || 0) || (b.month || 0) - (a.month || 0)
  );
}

// ============================================================================
// 1. BANK & CASH ACCOUNTS (acc_bank_accounts)
// ============================================================================

export async function saveBankAccount(input: {
  existing?: AccBankAccount | null;
  code?: string;
  accountName: string;
  bankName: string;
  branch?: string;
  accountType: 'Bank' | 'Cash' | 'PettyCash' | 'WPS';
  accountNumber?: string;
  iban?: string;
  swiftCode?: string;
  currency: string;
  glAccountId: string;
  notes?: string;
  existingAccounts: AccBankAccount[];
  coaAccounts: AccAccount[];
  actor: AccActor;
}): Promise<AccBankAccount> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  const accountName = (input.accountName || '').trim();
  const bankName = (input.bankName || '').trim() || (input.accountType === 'Bank' ? '' : input.accountType);
  if (!accountName) throw new Error('Account name is required.');
  if (input.accountType === 'Bank' && !bankName) throw new Error('Bank name is required.');

  const glAcc = input.coaAccounts.find(a => a.id === input.glAccountId);
  if (!glAcc || glAcc.level !== 'Posting' || !glAcc.active) {
    throw new Error('Link an active Posting GL account.');
  }

  const currency = (input.currency || 'QAR').trim().toUpperCase();
  const ibanClean = String(input.iban || '').replace(/\s+/g, '').toUpperCase();
  let ibanValid: boolean | undefined;
  if (ibanClean) {
    const qatarOk = validateIban(ibanClean);
    const foreignOk = currency !== 'QAR' && !ibanClean.startsWith('QA') && ISO_FOREIGN_IBAN_RE.test(ibanClean);
    if (!qatarOk && !foreignOk) {
      throw new Error('Invalid IBAN. Qatar IBANs must be 29 characters starting with QA and pass Mod-97 validation.');
    }
    ibanValid = true;
  }

  const id = input.existing?.id || makeSafeId('bnk');
  const code =
    (input.code || input.existing?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') ||
    `BNK-${String(input.existingAccounts.length + 1).padStart(3, '0')}`;
  const now = new Date().toISOString();

  const payload: AccBankAccount = cleanForFirestore({
    id,
    code,
    accountName,
    bankName,
    branch: (input.branch || '').trim() || undefined,
    accountType: input.accountType,
    accountNumber: (input.accountNumber || '').trim() || undefined,
    iban: ibanClean || undefined,
    ibanValid,
    swiftCode: (input.swiftCode || '').trim().toUpperCase() || undefined,
    currency,
    glAccountId: glAcc.id,
    glAccountCode: glAcc.code,
    glAccountNameEn: glAcc.nameEn,
    active: input.existing?.active ?? true,
    notes: (input.notes || '').trim() || undefined,
    createdAt: input.existing?.createdAt || now,
    createdBy: input.existing?.createdBy || input.actor.userName,
    updatedAt: now,
    updatedBy: input.actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, BANK_ACCOUNTS_COL, id), payload);
  addAuditLogToBatch(batch, {
    actor: input.actor,
    action: input.existing ? 'UPDATE_BANK_ACCOUNT' : 'CREATE_BANK_ACCOUNT',
    entityType: 'AccBankAccount',
    entityId: id,
    summary: `${input.existing ? 'Updated' : 'Created'} ${payload.accountType} account ${payload.code} — ${payload.accountName} (GL ${glAcc.code})`,
    before: input.existing ? { iban: input.existing.iban, glAccountId: input.existing.glAccountId } : null,
    after: { code: payload.code, iban: payload.iban, glAccountId: glAcc.id },
  });
  await batch.commit();
  return payload;
}

export function computeGlBookBalance(params: {
  glAccountId: string;
  accounts: AccAccount[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  asOfDate?: string;
}): number {
  const { glAccountId, accounts, journals, balances, asOfDate } = params;
  const acc = accounts.find(a => a.id === glAccountId);
  let bal = acc ? roundQAR((acc.openingDebit || 0) - (acc.openingCredit || 0)) : 0;

  if (!asOfDate) {
    const rel = balances.filter(b => b.accountId === glAccountId && !b.isOpeningRollover);
    if (rel.length > 0) {
      rel.forEach(b => {
        bal = roundQAR(bal + b.debitTotal - b.creditTotal);
      });
      return bal;
    }
  }

  journals
    .filter(
      j =>
        (j.status === 'Posted' || j.status === 'Reversed') &&
        (!asOfDate || j.journalDate <= asOfDate)
    )
    .forEach(j => {
      j.lines.forEach(l => {
        if (l.accountId === glAccountId) {
          bal = roundQAR(bal + l.debitQAR - l.creditQAR);
        }
      });
    });
  return bal;
}

// ============================================================================
// 2. BANK RECONCILIATION (CSV import + auto/manual matching)
// ============================================================================

export function parseCsvText(rawText: string): { headers: string[]; rows: string[][] } {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const text = rawText.replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some(c => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some(c => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some(c => c.length > 0)) rows.push(row);
  }
  if (rows.length === 0) return { headers: [], rows: [] };
  return { headers: rows[0], rows: rows.slice(1) };
}

function parseMoneyCell(raw?: string): number {
  if (!raw) return 0;
  const s = raw.replace(/[QAR$,\s]/gi, '').replace(/^\((.+)\)$/, '-$1');
  const n = Number(s);
  return Number.isFinite(n) ? roundQAR(n) : 0;
}

export interface CsvColumnMapping {
  dateCol: number;
  descriptionCol: number;
  referenceCol: number; // -1 if none
  amountMode: 'split' | 'signed';
  debitCol: number;
  creditCol: number;
  signedAmountCol: number;
  balanceCol: number; // -1 if none
}

export async function importBankStatementWithLines(params: {
  bankAccount: AccBankAccount;
  statementLabel: string;
  openingBalanceQAR: number;
  closingBalanceQAR: number;
  fileName?: string;
  rows: string[][];
  mapping: CsvColumnMapping;
  actor: AccActor;
}): Promise<{ statement: AccBankStatement; lines: AccBankStatementLine[] }> {
  const { bankAccount, statementLabel, rows, mapping, actor } = params;
  if (!statementLabel.trim()) throw new Error('Statement label is required.');
  if (rows.length === 0) throw new Error('CSV contains no transaction rows.');

  const statementId = makeSafeId('bstmt');
  const builtLines: AccBankStatementLine[] = [];

  rows.forEach((r, idx) => {
    const rawDate = r[mapping.dateCol] || '';
    const txDate = normalizeToIsoDate(rawDate, '');
    if (!txDate) return;
    const desc = (r[mapping.descriptionCol] || '').trim() || 'Bank entry';
    const ref = mapping.referenceCol >= 0 ? (r[mapping.referenceCol] || '').trim() || undefined : undefined;
    let debitQAR = 0;
    let creditQAR = 0;
    if (mapping.amountMode === 'split') {
      debitQAR = Math.abs(parseMoneyCell(r[mapping.debitCol]));
      creditQAR = Math.abs(parseMoneyCell(r[mapping.creditCol]));
    } else {
      const signed = parseMoneyCell(r[mapping.signedAmountCol]);
      if (signed < 0) debitQAR = Math.abs(signed);
      else creditQAR = signed;
    }
    if (debitQAR === 0 && creditQAR === 0) return;
    const signedAmountQAR = roundQAR(creditQAR - debitQAR);
    const runningBalanceQAR =
      mapping.balanceCol >= 0 && r[mapping.balanceCol] ? parseMoneyCell(r[mapping.balanceCol]) : undefined;

    builtLines.push(
      cleanForFirestore({
        id: `${statementId}_${String(idx + 1).padStart(4, '0')}`,
        statementId,
        bankAccountId: bankAccount.id,
        lineNo: builtLines.length + 1,
        txDate,
        description: desc.slice(0, 240),
        reference: ref?.slice(0, 80),
        debitQAR,
        creditQAR,
        signedAmountQAR,
        runningBalanceQAR,
        matchStatus: 'Unmatched',
      })
    );
  });

  if (builtLines.length === 0) {
    throw new Error('No valid dated rows with non-zero amounts matched your column mapping.');
  }

  const dates = builtLines.map(l => l.txDate).sort();
  const now = new Date().toISOString();
  const statement: AccBankStatement = cleanForFirestore({
    id: statementId,
    bankAccountId: bankAccount.id,
    bankAccountName: bankAccount.accountName,
    glAccountId: bankAccount.glAccountId,
    statementLabel: statementLabel.trim(),
    fromDate: dates[0],
    toDate: dates[dates.length - 1],
    openingBalanceQAR: roundQAR(params.openingBalanceQAR),
    closingBalanceQAR: roundQAR(params.closingBalanceQAR),
    lineCount: builtLines.length,
    matchedCount: 0,
    fileName: params.fileName,
    importedBy: actor.userName,
    importedAt: now,
  });

  // Chunk Firestore writeBatch at 400 ops safely
  for (let i = 0; i < builtLines.length; i += 400) {
    const batch = writeBatch(db);
    if (i === 0) {
      batch.set(doc(db, BANK_STATEMENTS_COL, statementId), statement);
      addAuditLogToBatch(batch, {
        actor,
        action: 'IMPORT_BANK_STATEMENT',
        entityType: 'AccBankStatement',
        entityId: statementId,
        summary: `Imported bank statement "${statement.statementLabel}" (${builtLines.length} lines) for ${bankAccount.accountName}`,
        before: null,
        after: { lineCount: builtLines.length, closingBalanceQAR: statement.closingBalanceQAR },
      });
    }
    builtLines.slice(i, i + 400).forEach(line => {
      batch.set(doc(db, BANK_LINES_COL, line.id), line);
    });
    await batch.commit();
  }

  return { statement, lines: builtLines };
}

export interface GlBankCandidate {
  key: string;
  journalId: string;
  docNo: string;
  lineNo: number;
  journalDate: string;
  referenceNo?: string;
  narration: string;
  signedAmountQAR: number; // GL debit - credit (matches bank credit - debit)
}

export function extractGlBankCandidates(
  glAccountId: string,
  journals: AccJournalVoucher[]
): GlBankCandidate[] {
  const out: GlBankCandidate[] = [];
  journals
    .filter(j => j.status === 'Posted' || j.status === 'Reversed')
    .forEach(j => {
      j.lines.forEach(l => {
        if (l.accountId === glAccountId) {
          out.push({
            key: `${j.id}__${l.lineNo}`,
            journalId: j.id,
            docNo: j.docNo,
            lineNo: l.lineNo,
            journalDate: j.journalDate,
            referenceNo: j.referenceNo,
            narration: l.description || j.narration,
            signedAmountQAR: roundQAR(l.debitQAR - l.creditQAR),
          });
        }
      });
    });
  return out.sort((a, b) => b.journalDate.localeCompare(a.journalDate));
}

export async function autoMatchStatementLines(params: {
  statement: AccBankStatement;
  lines: AccBankStatementLine[];
  journals: AccJournalVoucher[];
  dateToleranceDays?: number;
  actor: AccActor;
}): Promise<number> {
  const { statement, lines, journals, actor } = params;
  const tol = params.dateToleranceDays ?? 5;
  const candidates = extractGlBankCandidates(statement.glAccountId, journals);
  const usedKeys = new Set(
    lines
      .filter(l => l.matchStatus !== 'Unmatched' && l.matchedJournalId)
      .map(l => `${l.matchedJournalId}__${l.matchedJournalLineNo || 1}`)
  );

  const updates: AccBankStatementLine[] = [];
  const now = new Date().toISOString();

  for (const line of lines) {
    if (line.matchStatus !== 'Unmatched') continue;
    const refLow = (line.reference || '').trim().toLowerCase();
    const descLow = (line.description || '').toLowerCase();

    const matches = candidates.filter(c => {
      if (usedKeys.has(c.key)) return false;
      if (Math.abs(roundQAR(c.signedAmountQAR - line.signedAmountQAR)) > 0.01) return false;
      const d = Math.abs(diffDaysISO(line.txDate, c.journalDate) ?? 999);
      return d <= tol;
    });
    if (matches.length === 0) continue;

    // Prioritize reference/docNo hit, then closest date
    matches.sort((a, b) => {
      const aRef =
        (refLow && ((a.referenceNo || '').toLowerCase().includes(refLow) || a.docNo.toLowerCase().includes(refLow))) ||
        (a.referenceNo && descLow.includes(a.referenceNo.toLowerCase()))
          ? 0
          : 1;
      const bRef =
        (refLow && ((b.referenceNo || '').toLowerCase().includes(refLow) || b.docNo.toLowerCase().includes(refLow))) ||
        (b.referenceNo && descLow.includes(b.referenceNo.toLowerCase()))
          ? 0
          : 1;
      if (aRef !== bRef) return aRef - bRef;
      return (
        Math.abs(diffDaysISO(line.txDate, a.journalDate) ?? 999) -
        Math.abs(diffDaysISO(line.txDate, b.journalDate) ?? 999)
      );
    });

    const best = matches[0];
    usedKeys.add(best.key);
    updates.push(
      cleanForFirestore({
        ...line,
        matchStatus: 'Auto-Matched',
        matchedJournalId: best.journalId,
        matchedJournalDocNo: best.docNo,
        matchedJournalLineNo: best.lineNo,
        matchedAt: now,
        matchedBy: actor.userName,
      })
    );
  }

  if (updates.length === 0) return 0;

  const newMatchedCount =
    lines.filter(l => l.matchStatus !== 'Unmatched').length + updates.length;
  for (let i = 0; i < updates.length; i += 400) {
    const batch = writeBatch(db);
    updates.slice(i, i + 400).forEach(u => batch.set(doc(db, BANK_LINES_COL, u.id), u));
    if (i === 0) {
      batch.set(doc(db, BANK_STATEMENTS_COL, statement.id), { matchedCount: newMatchedCount }, { merge: true });
    }
    await batch.commit();
  }
  return updates.length;
}

export async function setStatementLineMatch(params: {
  statement: AccBankStatement;
  allLines: AccBankStatementLine[];
  line: AccBankStatementLine;
  candidate: GlBankCandidate | null;
  actor: AccActor;
}): Promise<void> {
  const { statement, allLines, line, candidate, actor } = params;
  const now = new Date().toISOString();
  const updated: AccBankStatementLine = cleanForFirestore({
    id: line.id,
    statementId: line.statementId,
    bankAccountId: line.bankAccountId,
    lineNo: line.lineNo,
    txDate: line.txDate,
    description: line.description,
    reference: line.reference,
    debitQAR: line.debitQAR,
    creditQAR: line.creditQAR,
    signedAmountQAR: line.signedAmountQAR,
    runningBalanceQAR: line.runningBalanceQAR,
    matchStatus: candidate ? 'Manual-Matched' : 'Unmatched',
    matchedJournalId: candidate?.journalId,
    matchedJournalDocNo: candidate?.docNo,
    matchedJournalLineNo: candidate?.lineNo,
    matchedAt: candidate ? now : undefined,
    matchedBy: candidate ? actor.userName : undefined,
  });

  const nextMatchedCount = allLines.filter(l =>
    l.id === line.id ? Boolean(candidate) : l.matchStatus !== 'Unmatched'
  ).length;

  const batch = writeBatch(db);
  batch.set(doc(db, BANK_LINES_COL, line.id), updated);
  batch.set(doc(db, BANK_STATEMENTS_COL, statement.id), { matchedCount: nextMatchedCount }, { merge: true });
  await batch.commit();
}

// ============================================================================
// 3. CHEQUE & POST-DATED CHEQUE REGISTER (acc_cheques)
// ============================================================================

export async function createChequeRecord(params: {
  direction: AccChequeDirection;
  isPdc: boolean;
  chequeNo: string;
  chequeDate: string;
  issueDate: string;
  partyName: string;
  partyType: 'Customer' | 'Vendor' | 'Other';
  partyId?: string;
  bankName: string;
  bankAccount: AccBankAccount;
  counterpartAccount: AccAccount;
  amountQAR: number;
  postPdcJournalNow: boolean;
  fiscalYear?: AccFiscalYear | null;
  period?: AccPeriod | null;
  referenceNo?: string;
  notes?: string;
  settings: AccSettings;
  actor: AccActor;
}): Promise<AccCheque> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  const amountQAR = roundQAR(Number(params.amountQAR || 0));
  if (amountQAR <= 0) throw new Error('Cheque amount must be greater than zero.');
  if (!params.chequeNo.trim()) throw new Error('Cheque number is required.');
  if (!params.partyName.trim()) throw new Error('Payee / drawer party name is required.');

  const id = makeSafeId('chq');
  const pdcControlId =
    params.direction === 'Received'
      ? params.settings.defaultMappings.pdcReceivableAccountId || 'acc_1121'
      : params.settings.defaultMappings.pdcPayableAccountId || 'acc_2112';

  let creationJournalId: string | undefined;
  let creationJournalDocNo: string | undefined;
  if (params.postPdcJournalNow) {
    if (!params.fiscalYear || !params.period || params.period.status !== 'Open') {
      throw new Error('Select an Open period to post the cheque / PDC journal.');
    }
    const targetAccId = params.isPdc ? pdcControlId : params.bankAccount.glAccountId;
    await assertModuleMappingsValid({
      modules: params.isPdc ? ['banking', params.direction === 'Received' ? 'ar' : 'ap'] : ['banking'],
      settings: params.settings,
      extraChecks: [
        { label: params.isPdc ? 'PDC Control Account' : 'Bank GL Account', module: 'banking', accountId: targetAccId },
        { label: 'Cheque Counterpart GL Account', module: 'banking', accountId: params.counterpartAccount.id },
      ],
    });
    const jvLines: JournalLineInput[] =
      params.direction === 'Received'
        ? [
            {
              accountId: targetAccId,
              debitForeign: amountQAR,
              creditForeign: 0,
              description: `${params.isPdc ? 'PDC' : 'Cheque'} #${params.chequeNo.trim()} received from ${params.partyName.trim()}`,
            },
            {
              accountId: params.counterpartAccount.id,
              debitForeign: 0,
              creditForeign: amountQAR,
              description: `Counterpart — ${params.partyName.trim()}`,
            },
          ]
        : [
            {
              accountId: params.counterpartAccount.id,
              debitForeign: amountQAR,
              creditForeign: 0,
              description: `${params.isPdc ? 'PDC' : 'Cheque'} #${params.chequeNo.trim()} issued to ${params.partyName.trim()}`,
            },
            {
              accountId: targetAccId,
              debitForeign: 0,
              creditForeign: amountQAR,
              description: `${params.isPdc ? 'PDC Payable' : params.bankAccount.accountName} — Chq #${params.chequeNo.trim()}`,
            },
          ];

    const res = await postToLedger({
      docType: params.direction === 'Received' ? 'RV' : 'PV',
      journalType: 'Manual',
      sourceType: params.isPdc ? 'CHQ_PDC_CREATE' : 'CHQ_CREATE',
      sourceId: id,
      fiscalYearId: params.fiscalYear.id,
      periodId: params.period.id,
      journalDate: params.issueDate,
      currency: 'QAR',
      exchangeRate: 1,
      narration: `${params.isPdc ? 'PDC' : 'Cheque'} ${params.direction} #${params.chequeNo.trim()} — ${params.partyName.trim()} (Matures ${params.chequeDate})`,
      referenceNo: params.chequeNo.trim(),
      lines: jvLines,
      actor: params.actor,
      allowRestrictedSystemAccounts: true,
      requireMakerChecker: false,
    });
    creationJournalId = res.journal.id;
    creationJournalDocNo = res.journal.docNo;
  }

  const now = new Date().toISOString();
  const cheque: AccCheque = cleanForFirestore({
    id,
    direction: params.direction,
    isPdc: params.isPdc,
    chequeNo: params.chequeNo.trim(),
    chequeDate: params.chequeDate,
    issueDate: params.issueDate,
    partyName: params.partyName.trim(),
    partyType: params.partyType,
    partyId: params.partyId,
    bankName: params.bankName.trim() || params.bankAccount.bankName,
    bankAccountId: params.bankAccount.id,
    bankGlAccountId: params.bankAccount.glAccountId,
    counterpartAccountId: params.counterpartAccount.id,
    counterpartAccountLabel: `${params.counterpartAccount.code} — ${params.counterpartAccount.nameEn}`,
    pdcControlAccountId: params.isPdc ? pdcControlId : undefined,
    amountQAR,
    status: 'Issued',
    creationJournalId,
    creationJournalDocNo,
    referenceNo: (params.referenceNo || '').trim() || undefined,
    notes: (params.notes || '').trim() || undefined,
    createdAt: now,
    createdBy: params.actor.userName,
    updatedAt: now,
    updatedBy: params.actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, CHEQUES_COL, id), cheque);
  addAuditLogToBatch(batch, {
    actor: params.actor,
    action: 'CREATE_CHEQUE',
    entityType: 'AccCheque',
    entityId: id,
    summary: `Registered ${cheque.isPdc ? 'PDC' : 'Cheque'} ${cheque.direction} #${cheque.chequeNo} (${cheque.partyName}) QAR ${amountQAR.toFixed(2)}`,
    before: null,
    after: { chequeNo: cheque.chequeNo, status: cheque.status, creationJournalDocNo: creationJournalDocNo || null },
  });
  await batch.commit();
  return cheque;
}

export async function transitionChequeStatus(params: {
  cheque: AccCheque;
  nextStatus: AccChequeStatus;
  actionDate: string;
  fiscalYear?: AccFiscalYear | null;
  period?: AccPeriod | null;
  reason?: string;
  actor: AccActor;
}): Promise<{ journalDocNo?: string }> {
  const { cheque, nextStatus, actionDate, fiscalYear, period, reason, actor } = params;
  if (cheque.status === 'Cleared' || cheque.status === 'Bounced' || cheque.status === 'Cancelled') {
    throw new Error(`Cheque #${cheque.chequeNo} is already in terminal status ${cheque.status}.`);
  }

  let journalId: string | undefined;
  let journalDocNo: string | undefined;
  const patch: Partial<AccCheque> = {
    status: nextStatus,
    statusReason: (reason || '').trim() || undefined,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.userName,
  };

  if (nextStatus === 'Presented') {
    patch.presentedDate = actionDate;
  } else if (nextStatus === 'Cleared') {
    patch.clearedDate = actionDate;
    if (cheque.isPdc && cheque.pdcControlAccountId) {
      if (!fiscalYear || !period || period.status !== 'Open') {
        throw new Error('Select an Open accounting period to post the PDC clearing journal.');
      }
      await assertModuleMappingsValid({
        modules: ['banking'],
        extraChecks: [
          { label: 'Cheque Bank GL Account', module: 'banking', accountId: cheque.bankGlAccountId, expectedTypes: ['Asset'] },
          { label: 'PDC Control GL Account', module: 'banking', accountId: cheque.pdcControlAccountId },
        ],
      });
      const lines: JournalLineInput[] =
        cheque.direction === 'Received'
          ? [
              { accountId: cheque.bankGlAccountId, debitForeign: cheque.amountQAR, creditForeign: 0, description: `Cleared PDC #${cheque.chequeNo}` },
              { accountId: cheque.pdcControlAccountId, debitForeign: 0, creditForeign: cheque.amountQAR, description: `Release PDC Receivable #${cheque.chequeNo}` },
            ]
          : [
              { accountId: cheque.pdcControlAccountId, debitForeign: cheque.amountQAR, creditForeign: 0, description: `Settle PDC Payable #${cheque.chequeNo}` },
              { accountId: cheque.bankGlAccountId, debitForeign: 0, creditForeign: cheque.amountQAR, description: `Bank debit for PDC #${cheque.chequeNo}` },
            ];
      const res = await postToLedger({
        docType: cheque.direction === 'Received' ? 'RV' : 'PV',
        journalType: 'Manual',
        sourceType: 'CHQ_PDC_CLEAR',
        sourceId: cheque.id,
        fiscalYearId: fiscalYear.id,
        periodId: period.id,
        journalDate: actionDate,
        currency: 'QAR',
        exchangeRate: 1,
        narration: `PDC Cleared — #${cheque.chequeNo} (${cheque.direction}, ${cheque.partyName})`,
        referenceNo: cheque.chequeNo,
        lines,
        actor,
        allowRestrictedSystemAccounts: true,
        requireMakerChecker: false,
      });
      journalId = res.journal.id;
      journalDocNo = res.journal.docNo;
      patch.clearJournalId = journalId;
      patch.clearJournalDocNo = journalDocNo;
    }
  } else if (nextStatus === 'Bounced' || nextStatus === 'Cancelled') {
    if (nextStatus === 'Bounced') patch.bouncedDate = actionDate;
    else patch.cancelledDate = actionDate;
    if (cheque.creationJournalId) {
      if (!period || period.status !== 'Open') {
        throw new Error(`Select an Open accounting period to reverse journal ${cheque.creationJournalDocNo}.`);
      }
      await assertModuleMappingsValid({ modules: ['banking'] });
      const rev = await reversePostedJournal({
        journalId: cheque.creationJournalId,
        reversalDate: actionDate,
        reversalPeriodId: period.id,
        reason: `Cheque #${cheque.chequeNo} ${nextStatus}: ${(reason || 'No reason provided').trim()}`,
        actor,
      });
      journalId = rev.reversalJournal.id;
      journalDocNo = rev.reversalJournal.docNo;
      patch.reversalJournalId = journalId;
      patch.reversalJournalDocNo = journalDocNo;
    }
  }

  const batch = writeBatch(db);
  batch.set(doc(db, CHEQUES_COL, cheque.id), cleanForFirestore(patch), { merge: true });
  addAuditLogToBatch(batch, {
    actor,
    action: `CHEQUE_${nextStatus.toUpperCase()}`,
    entityType: 'AccCheque',
    entityId: cheque.id,
    summary: `Cheque #${cheque.chequeNo} transitioned ${cheque.status} -> ${nextStatus}${journalDocNo ? ` (${journalDocNo})` : ''}`,
    before: { status: cheque.status },
    after: { status: nextStatus, journalDocNo: journalDocNo || null },
  });
  await batch.commit();
  return { journalDocNo };
}

export function getChequeMaturityBuckets(cheques: AccCheque[], todayISO: string = getQatarTodayISO()) {
  const open = cheques.filter(c => c.status === 'Issued' || c.status === 'Presented');
  const overdue = open.filter(c => (diffDaysISO(todayISO, c.chequeDate) ?? 0) < 0);
  const due7 = open.filter(c => {
    const d = diffDaysISO(todayISO, c.chequeDate) ?? 999;
    return d >= 0 && d <= 7;
  });
  const due30 = open.filter(c => {
    const d = diffDaysISO(todayISO, c.chequeDate) ?? 999;
    return d > 7 && d <= 30;
  });
  return { overdue, due7, due30 };
}

// ============================================================================
// 4. INTER-BANK TRANSFERS (acc_bank_transfers)
// ============================================================================

export async function createAndPostBankTransfer(params: {
  fromBank: AccBankAccount;
  toBank: AccBankAccount;
  transferDate: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  amountQAR: number;
  bankChargesQAR: number;
  referenceNo?: string;
  notes?: string;
  settings: AccSettings;
  actor: AccActor;
}): Promise<AccBankTransfer> {
  const { fromBank, toBank, transferDate, fiscalYear, period, settings, actor } = params;
  if (fromBank.id === toBank.id || fromBank.glAccountId === toBank.glAccountId) {
    throw new Error('Source and destination bank/cash GL accounts must be different.');
  }
  const amountQAR = roundQAR(Number(params.amountQAR || 0));
  const bankChargesQAR = roundQAR(Math.max(0, Number(params.bankChargesQAR || 0)));
  if (amountQAR <= 0) throw new Error('Transfer amount must be greater than zero.');
  if (period.status !== 'Open' || fiscalYear.status !== 'Open') {
    throw new Error('Inter-bank transfers must post to an Open period.');
  }

  const chargesAccId = settings.defaultMappings.bankChargesAccountId || 'acc_7111';
  await assertModuleMappingsValid({
    modules: ['banking'],
    settings,
    extraChecks: [
      { label: 'Source Bank GL Account', module: 'banking', accountId: fromBank.glAccountId, expectedTypes: ['Asset'] },
      { label: 'Destination Bank GL Account', module: 'banking', accountId: toBank.glAccountId, expectedTypes: ['Asset'] },
    ],
  });
  const lines: JournalLineInput[] = [
    {
      accountId: toBank.glAccountId,
      debitForeign: amountQAR,
      creditForeign: 0,
      description: `Transfer received from ${fromBank.accountName}`,
    },
    {
      accountId: fromBank.glAccountId,
      debitForeign: 0,
      creditForeign: roundQAR(amountQAR + bankChargesQAR),
      description: `Transfer sent to ${toBank.accountName}`,
    },
  ];
  if (bankChargesQAR > 0) {
    lines.push({
      accountId: chargesAccId,
      debitForeign: bankChargesQAR,
      creditForeign: 0,
      description: `Inter-bank transfer fee — ${fromBank.accountName}`,
    });
  }

  const id = makeSafeId('btr');
  const postRes = await postToLedger({
    docType: 'PV',
    journalType: 'Manual',
    sourceType: 'BANK_TRANSFER',
    sourceId: id,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: transferDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Inter-bank transfer: ${fromBank.accountName} -> ${toBank.accountName}${params.notes ? ` (${params.notes.trim()})` : ''}`,
    referenceNo: (params.referenceNo || '').trim() || undefined,
    lines,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const record: AccBankTransfer = cleanForFirestore({
    id,
    docNo: postRes.journal.docNo,
    transferDate,
    fiscalYearId: fiscalYear.id,
    fiscalYearCode: fiscalYear.code,
    periodId: period.id,
    periodLabel: period.label,
    fromBankAccountId: fromBank.id,
    fromBankLabel: `${fromBank.code} — ${fromBank.accountName}`,
    fromGlAccountId: fromBank.glAccountId,
    toBankAccountId: toBank.id,
    toBankLabel: `${toBank.code} — ${toBank.accountName}`,
    toGlAccountId: toBank.glAccountId,
    amountQAR,
    bankChargesQAR,
    referenceNo: (params.referenceNo || '').trim() || undefined,
    notes: (params.notes || '').trim() || undefined,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    createdAt: new Date().toISOString(),
    createdBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, TRANSFERS_COL, id), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_BANK_TRANSFER',
    entityType: 'AccBankTransfer',
    entityId: id,
    summary: `Inter-bank transfer ${record.docNo}: ${fromBank.accountName} -> ${toBank.accountName} QAR ${amountQAR.toFixed(2)}`,
    before: null,
    after: { docNo: record.docNo, amountQAR, bankChargesQAR },
  });
  await batch.commit();
  return record;
}

// ============================================================================
// 5. READ-ONLY PETTY CASH & VISA REQUISITION GL INTEGRATION
// ============================================================================

export async function postPettyCashStatementToGl(params: {
  statement: PettyCashMonthlyStatement;
  categoryAccountMap: Record<string, string>;
  replenishmentSourceAccountId: string;
  postingDate: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  costCentre?: string;
  settings: AccSettings;
  actor: AccActor;
}): Promise<AccSourcePosting> {
  const { statement, categoryAccountMap, replenishmentSourceAccountId, postingDate, fiscalYear, period, settings, actor } = params;
  if (period.status !== 'Open' || fiscalYear.status !== 'Open') {
    throw new Error('Select an Open accounting period to post a petty cash statement.');
  }

  const pettyCashAccId = settings.defaultMappings.pettyCashAccountId || 'acc_1112';
  const fallbackExpAccId = settings.defaultMappings.defaultExpenseAccountId || 'acc_6119';

  const expenseByAcc = new Map<string, { amount: number; labels: Set<string> }>();
  let totalExpenses = 0;
  let totalReplenishments = 0;

  (statement.transactions || []).forEach(tx => {
    const hoa = (tx.hoa || 'General Petty Cash').trim();
    const pay = roundQAR(Math.max(0, Number(tx.paymentAmount || 0)));
    const rec = roundQAR(Math.max(0, Number(tx.receiptAmount || 0)));
    const isOpening = hoa.toLowerCase() === 'opening' || (tx.particulars || '').toLowerCase().includes('opening balance');
    if (isOpening) return;
    if (pay > 0) {
      const accId = categoryAccountMap[hoa] || fallbackExpAccId;
      const cur = expenseByAcc.get(accId) || { amount: 0, labels: new Set<string>() };
      cur.amount = roundQAR(cur.amount + pay);
      cur.labels.add(hoa);
      expenseByAcc.set(accId, cur);
      totalExpenses = roundQAR(totalExpenses + pay);
    }
    if (rec > 0) {
      totalReplenishments = roundQAR(totalReplenishments + rec);
    }
  });

  if (totalExpenses <= 0 && totalReplenishments <= 0) {
    throw new Error(`Statement "${statement.periodLabel} — ${statement.department}" has no postable expenses or replenishments.`);
  }

  await assertModuleMappingsValid({
    modules: ['banking'],
    settings,
    extraChecks: [
      ...Array.from(expenseByAcc.keys()).map(accId => ({ label: 'Petty Cash Expense Account', module: 'banking' as const, accountId: accId })),
      ...(totalReplenishments > 0 ? [{ label: 'Petty Cash Replenishment Source Bank', module: 'banking' as const, accountId: replenishmentSourceAccountId, expectedTypes: ['Asset' as const] }] : []),
    ],
  });

  const jvLines: JournalLineInput[] = [];
  expenseByAcc.forEach((info, accId) => {
    if (info.amount <= 0) return;
    jvLines.push({
      accountId: accId,
      debitForeign: info.amount,
      creditForeign: 0,
      costCentre: (params.costCentre || statement.department || '').trim() || undefined,
      department: statement.department || undefined,
      description: `Petty cash (${statement.periodLabel}): ${Array.from(info.labels).join(', ')}`,
    });
  });
  if (totalExpenses > 0) {
    jvLines.push({
      accountId: pettyCashAccId,
      debitForeign: 0,
      creditForeign: totalExpenses,
      description: `Petty cash disbursements — ${statement.department} (${statement.periodLabel})`,
    });
  }
  if (totalReplenishments > 0) {
    jvLines.push({
      accountId: pettyCashAccId,
      debitForeign: totalReplenishments,
      creditForeign: 0,
      description: `Petty cash replenishment — ${statement.department} (${statement.periodLabel})`,
    });
    jvLines.push({
      accountId: replenishmentSourceAccountId,
      debitForeign: 0,
      creditForeign: totalReplenishments,
      description: `Funding petty cash — ${statement.department} (${statement.periodLabel})`,
    });
  }

  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Manual',
    sourceType: 'PETTY_CASH_STMT',
    sourceId: statement.id,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: postingDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Petty Cash Statement GL Post — ${statement.department} (${statement.periodLabel}) | Exp QAR ${totalExpenses.toFixed(2)}, Replen. QAR ${totalReplenishments.toFixed(2)}`,
    referenceNo: statement.id,
    lines: jvLines,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const docId = `sp_pc_${statement.id.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 60)}`;
  const record: AccSourcePosting = cleanForFirestore({
    id: docId,
    sourceType: 'PETTY_CASH_STMT',
    sourceId: statement.id,
    sourceLabel: `${statement.department} — ${statement.periodLabel}`,
    monthKey: `${statement.year}-${String(statement.month).padStart(2, '0')}`,
    postingDate,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    periodLabel: period.label,
    amountQAR: roundQAR(totalExpenses + totalReplenishments),
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: `Expenses: QAR ${totalExpenses.toFixed(2)} | Replenishments: QAR ${totalReplenishments.toFixed(2)}`,
    postedBy: actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, SOURCE_POSTINGS_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_PETTY_CASH_STATEMENT',
    entityType: 'AccSourcePosting',
    entityId: docId,
    summary: `Posted read-only petty cash statement ${statement.id} to GL (${postRes.journal.docNo})`,
    before: null,
    after: { journalDocNo: postRes.journal.docNo, totalExpenses, totalReplenishments },
  });
  await batch.commit();
  return record;
}

export async function postVisaRequisitionToGl(params: {
  requisition: VisaRenewalRequisition;
  mode?: 'Prepaid' | 'DirectExpense';
  amortisationMonths?: number;
  creditAccountId: string;
  postingDate: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  accounts?: AccAccount[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  existingPostings?: AccSourcePosting[];
  journals?: AccJournalVoucher[];
  actor: AccActor;
}): Promise<AccSourcePosting> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { requisition, creditAccountId, postingDate, fiscalYear, period, accounts, settings, rateSettings, actor } = params;
  const visaRule = getEffectiveVisaAmortisation(rateSettings, settings, postingDate);
  const mode = params.mode ?? (visaRule.value.enabled ? 'Prepaid' : 'DirectExpense');
  const amountQAR = roundQAR(Number(requisition.totalAmount || 0));
  if (amountQAR <= 0) throw new Error('Visa requisition amount must be greater than zero.');
  if (period.status === 'Hard-close' || fiscalYear.status !== 'Open') {
    throw new Error(`Accounting period ${period.label} is Hard-closed and cannot accept postings.`);
  }

  const [existingPostings, journals] = await Promise.all([
    params.existingPostings ? Promise.resolve(params.existingPostings) : fetchSourcePostings(),
    params.journals ? Promise.resolve(params.journals) : fetchJournals(300),
  ]);
  const reversedIds = new Set(
    (journals || []).filter(j => j.status === 'Reversed' || Boolean(j.reversedByJournalId)).map(j => j.id)
  );
  const matchingForReq = existingPostings.filter(
    p =>
      p.sourceType === 'VISA_REQ' &&
      String(p.sourceId || '').replace(/_r\d+$/, '') === requisition.id
  );
  const activeExisting = matchingForReq.find(p => !(p.journalId && reversedIds.has(p.journalId)));
  if (activeExisting) {
    throw new Error(`Visa requisition ${requisition.reqNumber} is already posted to GL (${activeExisting.journalDocNo}).`);
  }

  const sourceId = matchingForReq.length === 0 ? requisition.id : `${requisition.id}_r${matchingForReq.length + 1}`;
  const prepaidAccId = settings.defaultMappings.prepaidVisaAccountId || 'acc_1132';
  const expenseAccId = settings.defaultMappings.visaExpenseAccountId || 'acc_6116';
  const months = Math.max(
    1,
    Math.min(60, Math.trunc(Number(params.amortisationMonths ?? visaRule.value.defaultMonths ?? 12)))
  );

  await assertModuleMappingsValid({
    modules: ['banking'],
    accounts,
    settings,
    extraChecks: [
      { label: 'Visa Credit / Payment Account', module: 'banking', accountId: creditAccountId },
    ],
  });

  const postRes = await postToLedger({
    docType: 'PV',
    journalType: 'Manual',
    sourceType: 'VISA_REQ',
    sourceId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: postingDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Visa Renewal Requisition ${requisition.reqNumber} (${requisition.periodLabel}, ${requisition.totalEmployees} staff) — ${mode === 'Prepaid' ? `Prepaid (${months}m)` : 'Direct Expense'}`,
    referenceNo: requisition.reqNumber,
    lines: [
      {
        accountId: mode === 'Prepaid' ? prepaidAccId : expenseAccId,
        debitForeign: amountQAR,
        creditForeign: 0,
        description: `Visa/QID renewal fees — ${requisition.reqNumber}`,
      },
      {
        accountId: creditAccountId,
        debitForeign: 0,
        creditForeign: amountQAR,
        description: `Disbursement — ${requisition.reqNumber}`,
      },
    ],
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const docId = `sp_visa_${sourceId.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 58)}`;
  const record: AccSourcePosting = cleanForFirestore({
    id: docId,
    sourceType: 'VISA_REQ',
    sourceId,
    sourceLabel: `${requisition.reqNumber} — ${requisition.periodLabel}`,
    monthKey: period.monthKey,
    postingDate,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    periodLabel: period.label,
    amountQAR,
    mode,
    amortisationMonths: mode === 'Prepaid' ? months : undefined,
    amortisationStartMonth: mode === 'Prepaid' ? period.monthKey : undefined,
    ruleVersionId: visaRule.versionId,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    postedBy: actor.userName,
    postedAt: new Date().toISOString(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, SOURCE_POSTINGS_COL, docId), record);
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_VISA_REQUISITION',
    entityType: 'AccSourcePosting',
    entityId: docId,
    summary: `Posted read-only visa requisition ${requisition.reqNumber} (${mode}) to GL (${postRes.journal.docNo})`,
    before: null,
    after: { sourceId, journalDocNo: postRes.journal.docNo, amountQAR, mode, months },
  });
  await batch.commit();
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('erp:accounting-payroll-synced', {
          detail: { action: 'POST_VISA_REQUISITION', requisitionId: requisition.id, journalDocNo: postRes.journal.docNo },
        })
      );
    } catch {
      // Ignore non-browser environments
    }
  }
  return record;
}

export async function postVisaAmortisationMonth(params: {
  parentPosting: AccSourcePosting;
  existingAmorts: AccSourcePosting[];
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  settings: AccSettings;
  actor: AccActor;
}): Promise<AccSourcePosting> {
  const { parentPosting, existingAmorts, fiscalYear, period, settings, actor } = params;
  if (parentPosting.mode !== 'Prepaid' || !parentPosting.amortisationMonths) {
    throw new Error('Only Prepaid visa postings can be amortised.');
  }
  if (period.status === 'Hard-close' || fiscalYear.status !== 'Open') {
    throw new Error('Target period is Hard-closed.');
  }
  const doneForParent = existingAmorts.filter(a => a.parentSourceId === parentPosting.sourceId);
  if (doneForParent.some(a => a.monthKey === period.monthKey)) {
    throw new Error(`Amortisation for ${period.label} has already been posted for ${parentPosting.sourceLabel}.`);
  }
  const alreadyAmortised = roundQAR(doneForParent.reduce((s, a) => s + a.amountQAR, 0));
  const remaining = roundQAR(parentPosting.amountQAR - alreadyAmortised);
  if (remaining <= 0.005) throw new Error('Prepaid visa balance is already fully amortised.');

  const monthlySlice = roundQAR(parentPosting.amountQAR / parentPosting.amortisationMonths);
  const isFinal = doneForParent.length + 1 >= parentPosting.amortisationMonths;
  const chargeQAR = isFinal ? remaining : Math.min(remaining, monthlySlice);

  const prepaidAccId = settings.defaultMappings.prepaidVisaAccountId || 'acc_1132';
  const expenseAccId = settings.defaultMappings.visaExpenseAccountId || 'acc_6116';
  const key = `${parentPosting.sourceId}_${period.monthKey}`;

  await assertModuleMappingsValid({
    modules: ['banking'],
    settings,
  });

  const postRes = await postToLedger({
    docType: 'JV',
    journalType: 'Adjusting',
    sourceType: 'VISA_AMORT',
    sourceId: key,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: period.endDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Monthly Visa Prepayment Amortisation (${period.label}) — ${parentPosting.sourceLabel} [${doneForParent.length + 1}/${parentPosting.amortisationMonths}]`,
    referenceNo: `${parentPosting.journalDocNo}/${period.monthKey}`,
    lines: [
      { accountId: expenseAccId, debitForeign: chargeQAR, creditForeign: 0, description: `Visa fee amortisation — ${period.label}` },
      { accountId: prepaidAccId, debitForeign: 0, creditForeign: chargeQAR, description: `Release prepaid visa — ${parentPosting.sourceLabel}` },
    ],
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const docId = `sp_vam_${key.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 58)}`;
  const record: AccSourcePosting = cleanForFirestore({
    id: docId,
    sourceType: 'VISA_AMORT',
    sourceId: key,
    parentSourceId: parentPosting.sourceId,
    sourceLabel: `${parentPosting.sourceLabel} (${period.label})`,
    monthKey: period.monthKey,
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
  batch.set(doc(db, SOURCE_POSTINGS_COL, docId), record);
  await batch.commit();
  return record;
}

function findBankingPeriodForDate(
  dateISO: string,
  fiscalYears: AccFiscalYear[],
  periods: AccPeriod[]
): { fiscalYear: AccFiscalYear; period: AccPeriod } | null {
  const clean = normalizeToIsoDate(dateISO, getQatarTodayISO());
  const period = periods.find(p => p.startDate <= clean && p.endDate >= clean);
  if (!period) return null;
  const fiscalYear = fiscalYears.find(f => f.id === period.fiscalYearId);
  if (!fiscalYear) return null;
  return { fiscalYear, period };
}

function resolveBankingPeriodOrFallback(
  targetDateISO: string,
  fiscalYears: AccFiscalYear[],
  periods: AccPeriod[]
): { postingDate: string; fiscalYear: AccFiscalYear; period: AccPeriod } | null {
  const clean = normalizeToIsoDate(targetDateISO, getQatarTodayISO());
  const direct = findBankingPeriodForDate(clean, fiscalYears, periods);
  if (direct && direct.fiscalYear.status === 'Open' && direct.period.status !== 'Hard-close') {
    return { postingDate: clean, fiscalYear: direct.fiscalYear, period: direct.period };
  }
  const today = getQatarTodayISO();
  const todayFp = findBankingPeriodForDate(today, fiscalYears, periods);
  if (todayFp && todayFp.fiscalYear.status === 'Open' && todayFp.period.status !== 'Hard-close') {
    return { postingDate: today, fiscalYear: todayFp.fiscalYear, period: todayFp.period };
  }
  const openFy = fiscalYears.find(y => y.status === 'Open');
  const openP = openFy
    ? periods.find(p => p.fiscalYearId === openFy.id && p.status === 'Open') ||
      periods.find(p => p.fiscalYearId === openFy.id && p.status !== 'Hard-close')
    : undefined;
  if (openFy && openP) {
    return { postingDate: openP.endDate || today, fiscalYear: openFy, period: openP };
  }
  return null;
}

export async function syncDisbursedVisaRequisitionToAccounting(params: {
  requisition: VisaRenewalRequisition;
  company?: CompanyProfile | null;
  actor: AccActor;
  rateSettings?: AccRateSettings | null;
}): Promise<{ status: 'posted' | 'already_posted' | 'skipped' | 'blocked' | 'error'; posting?: AccSourcePosting; reason?: string }> {
  if (isFirestoreQuotaExhausted() || !auth.currentUser?.uid) {
    return { status: 'skipped', reason: 'Offline or Firestore quota paused.' };
  }
  const { requisition } = params;
  if (
    !requisition ||
    (requisition.status !== 'Disbursed by Accounts' && requisition.status !== 'Completed') ||
    roundQAR(Number(requisition.totalAmount || 0)) <= 0
  ) {
    return { status: 'skipped', reason: 'Visa requisition is not yet disbursed or has zero amount.' };
  }

  try {
    let accounts = await fetchChartOfAccounts();
    if (accounts.length === 0) {
      await seedDefaultIfrsCoa(params.actor);
      accounts = await fetchChartOfAccounts();
    }
    const settings = await fetchAccountingSettings(
      params.company?.tenantId || 'anupom_trading',
      params.company?.fiscalYearStartMonth || 1
    );
    const rateSettings =
      params.rateSettings ?? (await fetchRateSettings({ settings }).catch(() => null));
    let fiscalYears = await fetchFiscalYears();
    let periods = await fetchPeriods();

    const fallbackDate =
      requisition.year && requisition.month
        ? `${requisition.year}-${String(requisition.month).padStart(2, '0')}-28`
        : getQatarTodayISO();
    const targetDate = normalizeToIsoDate(
      String(requisition.disbursedAt || '').slice(0, 10) || fallbackDate,
      getQatarTodayISO()
    );

    let resolved = resolveBankingPeriodOrFallback(targetDate, fiscalYears, periods);
    if (!resolved) {
      const [yrStr, moStr] = targetDate.slice(0, 7).split('-');
      const yr = Number(yrStr);
      const mo = Number(moStr);
      const startMonth = Math.min(
        12,
        Math.max(1, Math.trunc(settings.fiscalYearStartMonth || params.company?.fiscalYearStartMonth || 1))
      );
      const startYear = mo >= startMonth ? yr : yr - 1;
      const created = await createFiscalYearWithPeriods({
        startYear,
        startMonth,
        existingYears: fiscalYears,
        actor: params.actor,
      });
      fiscalYears = [...fiscalYears, created.fiscalYear];
      periods = [...periods, ...created.periods];
      resolved = resolveBankingPeriodOrFallback(targetDate, fiscalYears, periods);
    }

    if (!resolved) {
      return { status: 'blocked', reason: `No Open accounting period found for ${targetDate}.` };
    }

    const [existingPostings, journals] = await Promise.all([fetchSourcePostings(), fetchJournals(300)]);
    const reversedIds = new Set(
      (journals || []).filter(j => j.status === 'Reversed' || Boolean(j.reversedByJournalId)).map(j => j.id)
    );
    const existing = existingPostings.find(
      p =>
        p.sourceType === 'VISA_REQ' &&
        String(p.sourceId || '').replace(/_r\d+$/, '') === requisition.id &&
        !(p.journalId && reversedIds.has(p.journalId))
    );
    if (existing) {
      return { status: 'already_posted', posting: existing };
    }

    const creditAccountId = settings.defaultMappings.pettyCashAccountId || 'acc_1112';
    const posting = await postVisaRequisitionToGl({
      requisition,
      creditAccountId,
      postingDate: resolved.postingDate,
      fiscalYear: resolved.fiscalYear,
      period: resolved.period,
      accounts,
      settings,
      rateSettings,
      existingPostings,
      journals,
      actor: params.actor,
    });
    return { status: 'posted', posting };
  } catch (err: unknown) {
    return { status: 'error', reason: err instanceof Error ? err.message : 'Unable to sync visa requisition.' };
  }
}

export async function syncPendingDisbursedVisaRequisitionsToAccounting(params: {
  visaRequisitions: VisaRenewalRequisition[];
  company?: CompanyProfile | null;
  actor: AccActor;
  accounts?: AccAccount[];
  fiscalYears?: AccFiscalYear[];
  periods?: AccPeriod[];
  settings?: AccSettings;
  rateSettings?: AccRateSettings | null;
  existingSourcePostings?: AccSourcePosting[];
  journals?: AccJournalVoucher[];
}): Promise<{ posted: AccSourcePosting[]; skipped: Array<{ id: string; reason: string }> }> {
  const posted: AccSourcePosting[] = [];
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
  const rateSettings =
    params.rateSettings ?? (await fetchRateSettings({ settings }).catch(() => null));
  const fiscalYears = params.fiscalYears && params.fiscalYears.length > 0 ? params.fiscalYears : await fetchFiscalYears();
  const periods = params.periods && params.periods.length > 0 ? params.periods : await fetchPeriods();
  let existingPostings = params.existingSourcePostings || (await fetchSourcePostings());
  const journals = params.journals || (await fetchJournals(300));

  const reversedIds = new Set(
    (journals || []).filter(j => j.status === 'Reversed' || Boolean(j.reversedByJournalId)).map(j => j.id)
  );
  const postedIds = new Set(
    existingPostings
      .filter(p => p.sourceType === 'VISA_REQ' && !(p.journalId && reversedIds.has(p.journalId)))
      .map(p => String(p.sourceId || '').replace(/_r\d+$/, ''))
  );
  const creditAccountId = settings.defaultMappings.pettyCashAccountId || 'acc_1112';

  for (const req of params.visaRequisitions || []) {
    if (
      !req ||
      (req.status !== 'Disbursed by Accounts' && req.status !== 'Completed') ||
      roundQAR(Number(req.totalAmount || 0)) <= 0
    ) {
      continue;
    }
    if (postedIds.has(req.id)) continue;

    const fallbackDate =
      req.year && req.month ? `${req.year}-${String(req.month).padStart(2, '0')}-28` : getQatarTodayISO();
    const targetDate = normalizeToIsoDate(
      String(req.disbursedAt || '').slice(0, 10) || fallbackDate,
      getQatarTodayISO()
    );
    const resolved = resolveBankingPeriodOrFallback(targetDate, fiscalYears, periods);
    if (!resolved) {
      skipped.push({ id: req.id, reason: `No Open accounting period for ${targetDate}` });
      continue;
    }
    try {
      const p = await postVisaRequisitionToGl({
        requisition: req,
        creditAccountId,
        postingDate: resolved.postingDate,
        fiscalYear: resolved.fiscalYear,
        period: resolved.period,
        accounts,
        settings,
        rateSettings,
        existingPostings,
        journals,
        actor: params.actor,
      });
      posted.push(p);
      postedIds.add(req.id);
      existingPostings = [p, ...existingPostings];
    } catch (err: unknown) {
      skipped.push({ id: req.id, reason: err instanceof Error ? err.message : 'Failed to post visa requisition' });
    }
  }

  return { posted, skipped };
}
