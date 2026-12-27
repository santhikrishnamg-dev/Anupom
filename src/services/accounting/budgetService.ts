import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  writeBatch,
} from 'firebase/firestore';
import { cleanForFirestore, db, handleFirestoreError, isFirestoreQuotaExhausted, OperationType } from '../../firebase';
import { ApproverRef, CompanyProfile, PurchaseOrder } from '../../types';
import {
  addMonthsISO,
  formatISODateParts,
  getQatarTodayISO,
  getQatarYearMonth,
  roundQAR,
  sanitizeCsvCell,
} from '../../utils/qatarDateMoney';
import { addAuditLogToBatch, setAuditLogInTransaction } from './accountingAuditService';
import {
  AccAccount,
  AccAccountType,
  AccActor,
  AccApBill,
  AccBalance,
  AccBudget,
  AccBudgetAlert,
  AccBudgetGroupBy,
  AccBudgetLine,
  AccBudgetMonthlyPoint,
  AccBudgetRevision,
  AccBudgetRevisionAction,
  AccBudgetVarianceRow,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccPoCommitmentRow,
  AccRateSettings,
  AccSettings,
  formatDDMMYYYY,
} from './accountingTypes';
import { formatMonthKeyLabel, sanitizePostingDocId } from './payrollAccountingService';
import { getEffectiveBudgetThresholds } from './rateRulesService';

const BUDGETS_COL = 'acc_budgets';
export const MAX_BUDGET_LINES = 250;
export const MAX_BUDGET_REVISIONS = 50;

const PNL_TYPES = new Set<AccAccountType>(['Revenue', 'COGS', 'OperatingExpense', 'FinanceOther']);
const OPEN_PO_STATUSES = new Set<string>(['Approved', 'Issued', 'Delivered']);

export function isBudgetableAccountType(type: AccAccountType): boolean {
  return PNL_TYPES.has(type);
}

function normDim(val?: string | null): string {
  return (val || '').trim();
}

function normKey(val?: string | null): string {
  return (val || '').trim().toLowerCase();
}

function normalizeMonths(raw: number[]): number[] {
  const out = new Array<number>(12).fill(0);
  for (let i = 0; i < 12; i++) {
    const n = Number(raw?.[i] ?? 0);
    out[i] = Number.isFinite(n) ? roundQAR(n) : 0;
  }
  return out;
}

export function spreadAnnualAcrossMonths(annualQAR: number): number[] {
  const total = Number.isFinite(annualQAR) ? roundQAR(annualQAR) : 0;
  const base = roundQAR(total / 12);
  const months = new Array<number>(12).fill(base);
  const diff = roundQAR(total - base * 12);
  months[11] = roundQAR(months[11] + diff);
  return months;
}

/** Normalizes either YYYY-MM-DD or DD/MM/YYYY strings safely to YYYY-MM-DD (empty if unparseable). */
export function normalizeFlexibleDateISO(raw?: string | null): string {
  const s = (raw || '').trim();
  if (!s) return '';
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (iso) return formatISODateParts(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dmy) return formatISODateParts(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));
  return '';
}

export function deriveFiscalYearMonthKeys(fy: AccFiscalYear, periods: AccPeriod[]): string[] {
  const fyPeriods = periods
    .filter(p => p.fiscalYearId === fy.id)
    .sort((a, b) => a.periodNumber - b.periodNumber);
  if (fyPeriods.length === 12) {
    return fyPeriods.map(p => p.monthKey);
  }
  const keys: string[] = [];
  for (let i = 0; i < 12; i++) {
    keys.push(addMonthsISO(fy.startDate, i).slice(0, 7));
  }
  return keys;
}

export function recalculateBudgetLinesAndTotals(rawLines: AccBudgetLine[]): {
  lines: AccBudgetLine[];
  totalRevenueQAR: number;
  totalCogsQAR: number;
  totalOpexQAR: number;
  totalOtherQAR: number;
  totalExpenseQAR: number;
  netBudgetQAR: number;
} {
  let totalRevenueQAR = 0;
  let totalCogsQAR = 0;
  let totalOpexQAR = 0;
  let totalOtherQAR = 0;

  const lines = rawLines.slice(0, MAX_BUDGET_LINES).map((line, idx) => {
    const months = normalizeMonths(line.months);
    const annualTotalQAR = roundQAR(months.reduce((s, v) => s + v, 0));
    if (line.accountType === 'Revenue') totalRevenueQAR = roundQAR(totalRevenueQAR + annualTotalQAR);
    else if (line.accountType === 'COGS') totalCogsQAR = roundQAR(totalCogsQAR + annualTotalQAR);
    else if (line.accountType === 'OperatingExpense') totalOpexQAR = roundQAR(totalOpexQAR + annualTotalQAR);
    else if (line.accountType === 'FinanceOther') totalOtherQAR = roundQAR(totalOtherQAR + annualTotalQAR);
    return cleanForFirestore({
      id: (line.id || `bl_${idx + 1}_${Date.now().toString(36)}`).slice(0, 80),
      accountId: line.accountId,
      accountCode: line.accountCode,
      accountNameEn: line.accountNameEn.slice(0, 120),
      accountType: line.accountType,
      costCentre: normDim(line.costCentre).slice(0, 80),
      project: normDim(line.project).slice(0, 80),
      months,
      annualTotalQAR,
      notes: line.notes?.trim().slice(0, 200) || undefined,
    });
  });

  const totalExpenseQAR = roundQAR(totalCogsQAR + totalOpexQAR + totalOtherQAR);
  const netBudgetQAR = roundQAR(totalRevenueQAR - totalExpenseQAR);
  return { lines, totalRevenueQAR, totalCogsQAR, totalOpexQAR, totalOtherQAR, totalExpenseQAR, netBudgetQAR };
}

function appendRevision(
  existing: AccBudgetRevision[],
  action: AccBudgetRevisionAction,
  summary: string,
  totals: { totalRevenueQAR: number; totalExpenseQAR: number; netBudgetQAR: number },
  actor: AccActor
): AccBudgetRevision[] {
  const lastNo = existing.reduce((max, r) => Math.max(max, r.revisionNo || 0), 0);
  const next: AccBudgetRevision = {
    revisionNo: lastNo + 1,
    editedAt: new Date().toISOString(),
    editedById: actor.userId,
    editedByName: actor.userName.slice(0, 100),
    action,
    summary: summary.trim().slice(0, 240),
    totalRevenueQAR: totals.totalRevenueQAR,
    totalExpenseQAR: totals.totalExpenseQAR,
    netBudgetQAR: totals.netBudgetQAR,
  };
  return [...existing, next].slice(-MAX_BUDGET_REVISIONS);
}

function clampThresholds(warnRaw: number, critRaw: number): { warningThresholdPct: number; criticalThresholdPct: number } {
  const defaults = getEffectiveBudgetThresholds(null, null).value;
  const warningThresholdPct = Math.min(200, Math.max(10, roundQAR(Number(warnRaw) || defaults.warningThresholdPct)));
  const criticalThresholdPct = Math.min(300, Math.max(warningThresholdPct, roundQAR(Number(critRaw) || defaults.criticalThresholdPct)));
  return { warningThresholdPct, criticalThresholdPct };
}

function makeBudgetId(fyCode: string, versionNumber: number): string {
  const rand = Math.random().toString(36).slice(2, 6);
  return sanitizePostingDocId('bdg', `${fyCode}_v${versionNumber}_${Date.now().toString(36)}_${rand}`).slice(0, 78);
}

function makeSeriesId(fyCode: string, name: string): string {
  const rand = Math.random().toString(36).slice(2, 6);
  return sanitizePostingDocId('bser', `${fyCode}_${name.slice(0, 24)}_${rand}`).slice(0, 78);
}

// ---- Firestore Reads & Atomic Writes ----

export async function fetchBudgets(maxDocs: number = 100): Promise<AccBudget[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const q = query(
      collection(db, BUDGETS_COL),
      orderBy('updatedAt', 'desc'),
      limit(Math.max(1, Math.min(200, maxDocs)))
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as AccBudget);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, BUDGETS_COL);
    throw err;
  }
}

export async function createBudgetDraft(params: {
  name: string;
  description?: string;
  fiscalYear: AccFiscalYear;
  periods: AccPeriod[];
  versionLabel?: string;
  warningThresholdPct?: number;
  criticalThresholdPct?: number;
  initialLines?: AccBudgetLine[];
  sourceCopiedFromFyCode?: string;
  sourceAdjustmentPct?: number;
  rateSettings?: AccRateSettings | null;
  actor: AccActor;
}): Promise<AccBudget> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  const { fiscalYear, periods, actor } = params;
  if (fiscalYear.status === 'Closed') {
    throw new Error(`Fiscal year ${fiscalYear.code} is Closed. Budgets can only be created in Open fiscal years.`);
  }
  const cleanName = params.name.trim().slice(0, 140);
  if (cleanName.length < 2) throw new Error('Budget name must be at least 2 characters.');
  const rawLines = params.initialLines || [];
  if (rawLines.length > MAX_BUDGET_LINES) {
    throw new Error(`A budget supports at most ${MAX_BUDGET_LINES} allocation lines.`);
  }

  const now = new Date().toISOString();
  const id = makeBudgetId(fiscalYear.code, 1);
  const seriesId = makeSeriesId(fiscalYear.code, cleanName);
  const periodMonthKeys = deriveFiscalYearMonthKeys(fiscalYear, periods);
  const budgetRule = getEffectiveBudgetThresholds(params.rateSettings, null, fiscalYear.startDate);
  const { warningThresholdPct, criticalThresholdPct } = clampThresholds(
    params.warningThresholdPct ?? budgetRule.value.warningThresholdPct,
    params.criticalThresholdPct ?? budgetRule.value.criticalThresholdPct
  );
  const totals = recalculateBudgetLinesAndTotals(rawLines);
  const versionLabel = (params.versionLabel?.trim() || 'v1.0 Original').slice(0, 60);
  const revAction: AccBudgetRevisionAction = params.sourceCopiedFromFyCode ? 'CopiedActuals' : 'Created';
  const revSummary = params.sourceCopiedFromFyCode
    ? `Created ${versionLabel} seeded from ${params.sourceCopiedFromFyCode} actuals (${(params.sourceAdjustmentPct ?? 0) >= 0 ? '+' : ''}${params.sourceAdjustmentPct ?? 0}%, ${totals.lines.length} lines)`
    : `Created ${versionLabel} (${totals.lines.length} lines)`;

  const budget: AccBudget = cleanForFirestore({
    id,
    seriesId,
    name: cleanName,
    fiscalYearId: fiscalYear.id,
    fiscalYearCode: fiscalYear.code,
    versionNumber: 1,
    versionLabel,
    status: 'Draft',
    isActiveBaseline: false,
    description: params.description?.trim().slice(0, 300) || undefined,
    periodMonthKeys,
    warningThresholdPct,
    criticalThresholdPct,
    ruleVersionId: budgetRule.versionId,
    ...totals,
    revisions: appendRevision([], revAction, revSummary, totals, actor),
    sourceCopiedFromFyCode: params.sourceCopiedFromFyCode,
    sourceAdjustmentPct: params.sourceAdjustmentPct,
    makerId: actor.userId,
    makerName: actor.userName,
    lastActionById: actor.userId,
    createdAt: now,
    createdBy: actor.userName,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, BUDGETS_COL, id), budget);
  addAuditLogToBatch(batch, {
    actor,
    action: 'CREATE_BUDGET',
    entityType: 'AccBudget',
    entityId: id,
    summary: `Created budget "${cleanName}" (${versionLabel}) for ${fiscalYear.code}`,
    after: { fiscalYearCode: fiscalYear.code, versionLabel, lineCount: totals.lines.length, totalRevenueQAR: totals.totalRevenueQAR, totalExpenseQAR: totals.totalExpenseQAR },
  });

  try {
    await batch.commit();
    return budget;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${BUDGETS_COL}/${id}`);
    throw err;
  }
}

export async function saveBudgetDraftChanges(params: {
  budget: AccBudget;
  fiscalYear?: AccFiscalYear;
  name?: string;
  description?: string;
  versionLabel?: string;
  warningThresholdPct?: number;
  criticalThresholdPct?: number;
  lines: AccBudgetLine[];
  revisionAction?: AccBudgetRevisionAction;
  revisionSummary: string;
  sourceCopiedFromFyCode?: string;
  sourceAdjustmentPct?: number;
  actor: AccActor;
}): Promise<AccBudget> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  const { budget, fiscalYear, actor } = params;
  if (budget.status !== 'Draft') {
    throw new Error(`Budget "${budget.name}" (${budget.versionLabel}) is ${budget.status}. Create a new version to revise an approved or submitted budget.`);
  }
  if (fiscalYear?.status === 'Closed') {
    throw new Error(`Fiscal year ${fiscalYear.code} is Closed and read-only.`);
  }
  if (params.lines.length > MAX_BUDGET_LINES) {
    throw new Error(`A budget supports at most ${MAX_BUDGET_LINES} allocation lines.`);
  }
  const cleanName = (params.name ?? budget.name).trim().slice(0, 140);
  if (cleanName.length < 2) throw new Error('Budget name must be at least 2 characters.');

  const { warningThresholdPct, criticalThresholdPct } = clampThresholds(
    params.warningThresholdPct ?? budget.warningThresholdPct,
    params.criticalThresholdPct ?? budget.criticalThresholdPct
  );
  const totals = recalculateBudgetLinesAndTotals(params.lines);
  const now = new Date().toISOString();

  const updated: AccBudget = cleanForFirestore({
    ...budget,
    name: cleanName,
    description: (params.description ?? budget.description)?.trim().slice(0, 300) || undefined,
    versionLabel: (params.versionLabel ?? budget.versionLabel).trim().slice(0, 60) || `v${budget.versionNumber}.0`,
    warningThresholdPct,
    criticalThresholdPct,
    status: 'Draft',
    isActiveBaseline: false,
    ...totals,
    sourceCopiedFromFyCode: params.sourceCopiedFromFyCode ?? budget.sourceCopiedFromFyCode,
    sourceAdjustmentPct: params.sourceAdjustmentPct ?? budget.sourceAdjustmentPct,
    revisions: appendRevision(
      budget.revisions || [],
      params.revisionAction || 'Updated',
      params.revisionSummary || `Updated ${totals.lines.length} budget lines`,
      totals,
      actor
    ),
    lastActionById: actor.userId,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, BUDGETS_COL, budget.id), updated);
  addAuditLogToBatch(batch, {
    actor,
    action: params.revisionAction === 'CopiedActuals' ? 'COPY_PRIOR_ACTUALS_TO_BUDGET' : 'UPDATE_BUDGET_DRAFT',
    entityType: 'AccBudget',
    entityId: budget.id,
    summary: `${cleanName} (${updated.versionLabel}): ${params.revisionSummary}`,
    before: { totalRevenueQAR: budget.totalRevenueQAR, totalExpenseQAR: budget.totalExpenseQAR, lineCount: budget.lines.length },
    after: { totalRevenueQAR: totals.totalRevenueQAR, totalExpenseQAR: totals.totalExpenseQAR, lineCount: totals.lines.length },
  });

  try {
    await batch.commit();
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${BUDGETS_COL}/${budget.id}`);
    throw err;
  }
}

export async function createNewBudgetVersion(params: {
  sourceBudget: AccBudget;
  seriesBudgets: AccBudget[];
  fiscalYear?: AccFiscalYear;
  versionLabel: string;
  summary: string;
  actor: AccActor;
}): Promise<AccBudget> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  const { sourceBudget, seriesBudgets, fiscalYear, actor } = params;
  if (fiscalYear?.status === 'Closed') {
    throw new Error(`Fiscal year ${fiscalYear.code} is Closed. Cannot create a new budget version.`);
  }
  const maxVer = seriesBudgets
    .filter(b => b.seriesId === sourceBudget.seriesId)
    .reduce((m, b) => Math.max(m, b.versionNumber || 1), sourceBudget.versionNumber || 1);
  const nextVer = maxVer + 1;
  const label = (params.versionLabel.trim() || `v${nextVer}.0 Revised`).slice(0, 60);
  const now = new Date().toISOString();
  const id = makeBudgetId(sourceBudget.fiscalYearCode, nextVer);
  const clonedLines = (sourceBudget.lines || []).map(l => ({ ...l, months: [...l.months] }));
  const totals = recalculateBudgetLinesAndTotals(clonedLines);
  const revNote = `Branched from v${sourceBudget.versionNumber} (${sourceBudget.versionLabel})${params.summary.trim() ? ` — ${params.summary.trim()}` : ''}`;

  const nextBudget: AccBudget = cleanForFirestore({
    id,
    seriesId: sourceBudget.seriesId,
    name: sourceBudget.name,
    fiscalYearId: sourceBudget.fiscalYearId,
    fiscalYearCode: sourceBudget.fiscalYearCode,
    versionNumber: nextVer,
    versionLabel: label,
    status: 'Draft',
    isActiveBaseline: false,
    description: sourceBudget.description,
    periodMonthKeys: sourceBudget.periodMonthKeys,
    warningThresholdPct: sourceBudget.warningThresholdPct,
    criticalThresholdPct: sourceBudget.criticalThresholdPct,
    ...totals,
    revisions: appendRevision(sourceBudget.revisions || [], 'NewVersion', revNote, totals, actor),
    makerId: actor.userId,
    makerName: actor.userName,
    lastActionById: actor.userId,
    createdAt: now,
    createdBy: actor.userName,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, BUDGETS_COL, id), nextBudget);
  addAuditLogToBatch(batch, {
    actor,
    action: 'CREATE_BUDGET_VERSION',
    entityType: 'AccBudget',
    entityId: id,
    summary: `Created ${label} for "${sourceBudget.name}" from ${sourceBudget.versionLabel}`,
    after: { seriesId: sourceBudget.seriesId, versionNumber: nextVer, versionLabel: label },
  });

  try {
    await batch.commit();
    return nextBudget;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${BUDGETS_COL}/${id}`);
    throw err;
  }
}

export async function submitBudgetForApproval(params: {
  budget: AccBudget;
  assignedApprovers: Record<string, ApproverRef>;
  comment?: string;
  actor: AccActor;
}): Promise<AccBudget> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  const { budget, assignedApprovers, actor } = params;
  if (budget.status !== 'Draft') throw new Error('Only Draft budgets can be submitted for approval.');
  if (budget.lines.length === 0) throw new Error('Add at least one budget line before submitting for approval.');
  const approverList = Object.values(assignedApprovers).filter(a => a && a.employeeId);
  if (approverList.length === 0) {
    throw new Error('Select at least one authorised checker from the Employee Directory.');
  }
  if (approverList.some(a => a.employeeId === actor.userId)) {
    throw new Error('Maker and checker must be different people.');
  }

  const now = new Date().toISOString();
  const checkerNames = approverList.map(a => a.name).join(', ');
  const summary = `Submitted for approval to ${checkerNames}${params.comment?.trim() ? ` — ${params.comment.trim()}` : ''}`;
  const updated: AccBudget = cleanForFirestore({
    ...budget,
    status: 'Pending Approval',
    isActiveBaseline: false,
    makerId: actor.userId,
    makerName: actor.userName,
    submittedById: actor.userId,
    submittedByName: actor.userName,
    submittedAt: now,
    assignedApprovers,
    returnReason: undefined,
    revisions: appendRevision(
      budget.revisions || [],
      'Submitted',
      summary,
      { totalRevenueQAR: budget.totalRevenueQAR, totalExpenseQAR: budget.totalExpenseQAR, netBudgetQAR: budget.netBudgetQAR },
      actor
    ),
    lastActionById: actor.userId,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, BUDGETS_COL, budget.id), updated);
  addAuditLogToBatch(batch, {
    actor,
    action: 'SUBMIT_BUDGET',
    entityType: 'AccBudget',
    entityId: budget.id,
    summary: `Submitted "${budget.name}" (${budget.versionLabel}) to ${checkerNames}`,
  });

  try {
    await batch.commit();
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${BUDGETS_COL}/${budget.id}`);
    throw err;
  }
}

export async function returnBudgetToDraft(params: {
  budget: AccBudget;
  reason: string;
  actor: AccActor;
}): Promise<AccBudget> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  const { budget, reason, actor } = params;
  if (budget.status !== 'Pending Approval') throw new Error('Only submitted budgets can be returned to Draft.');
  if (budget.submittedById && budget.submittedById === actor.userId) {
    throw new Error('Maker and checker must be different people.');
  }
  const cleanReason = reason.trim().slice(0, 220);
  if (!cleanReason) throw new Error('Please enter a reason for returning this budget to Draft.');

  const now = new Date().toISOString();
  const updated: AccBudget = cleanForFirestore({
    ...budget,
    status: 'Draft',
    isActiveBaseline: false,
    returnReason: cleanReason,
    revisions: appendRevision(
      budget.revisions || [],
      'Returned',
      `Returned to Draft: ${cleanReason}`,
      { totalRevenueQAR: budget.totalRevenueQAR, totalExpenseQAR: budget.totalExpenseQAR, netBudgetQAR: budget.netBudgetQAR },
      actor
    ),
    lastActionById: actor.userId,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, BUDGETS_COL, budget.id), updated);
  addAuditLogToBatch(batch, {
    actor,
    action: 'RETURN_BUDGET_TO_DRAFT',
    entityType: 'AccBudget',
    entityId: budget.id,
    summary: `Returned "${budget.name}" (${budget.versionLabel}) to Draft: ${cleanReason}`,
  });

  try {
    await batch.commit();
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${BUDGETS_COL}/${budget.id}`);
    throw err;
  }
}

export async function approveBudgetVersion(params: {
  budget: AccBudget;
  seriesBudgets: AccBudget[];
  comment?: string;
  actor: AccActor;
}): Promise<AccBudget> {
  if (isFirestoreQuotaExhausted()) throw new Error('Firestore quota is currently paused.');
  const { budget, seriesBudgets, comment, actor } = params;
  if (budget.status !== 'Pending Approval') {
    throw new Error('Submit the budget for checker approval before approving (Maker != Checker).');
  }
  if (budget.submittedById && budget.submittedById === actor.userId) {
    throw new Error('Maker and checker must be different people. Another authorised manager must approve this budget.');
  }

  const priorApprovedIds = seriesBudgets
    .filter(b => b.seriesId === budget.seriesId && b.id !== budget.id && b.status === 'Approved')
    .map(b => b.id);

  const now = new Date().toISOString();
  const note = `Approved as active baseline${comment?.trim() ? ` — ${comment.trim()}` : ''}`;

  try {
    const result = await runTransaction(db, async tx => {
      const targetRef = doc(db, BUDGETS_COL, budget.id);
      const targetSnap = await tx.get(targetRef);
      if (!targetSnap.exists()) throw new Error('Budget document no longer exists.');
      const live = targetSnap.data() as AccBudget;
      if (live.status !== 'Pending Approval') {
        throw new Error(`Budget status is now "${live.status}" and cannot be approved.`);
      }
      if (live.submittedById && live.submittedById === actor.userId) {
        throw new Error('Maker and checker must be different people.');
      }

      const priorSnaps = await Promise.all(priorApprovedIds.map(pid => tx.get(doc(db, BUDGETS_COL, pid))));
      for (const ps of priorSnaps) {
        if (!ps.exists()) continue;
        const prev = ps.data() as AccBudget;
        if (prev.status !== 'Approved') continue;
        const superseded: AccBudget = cleanForFirestore({
          ...prev,
          status: 'Superseded',
          isActiveBaseline: false,
          revisions: appendRevision(
            prev.revisions || [],
            'Superseded',
            `Superseded by ${live.versionLabel} (v${live.versionNumber})`,
            { totalRevenueQAR: prev.totalRevenueQAR, totalExpenseQAR: prev.totalExpenseQAR, netBudgetQAR: prev.netBudgetQAR },
            actor
          ),
          lastActionById: actor.userId,
          updatedAt: now,
          updatedBy: actor.userName,
        });
        tx.set(doc(db, BUDGETS_COL, prev.id), superseded);
      }

      const approved: AccBudget = cleanForFirestore({
        ...live,
        status: 'Approved',
        isActiveBaseline: true,
        approvedById: actor.userId,
        approvedByName: actor.userName,
        approvedAt: now,
        revisions: appendRevision(
          live.revisions || [],
          'Approved',
          note,
          { totalRevenueQAR: live.totalRevenueQAR, totalExpenseQAR: live.totalExpenseQAR, netBudgetQAR: live.netBudgetQAR },
          actor
        ),
        lastActionById: actor.userId,
        updatedAt: now,
        updatedBy: actor.userName,
      });
      tx.set(targetRef, approved);

      setAuditLogInTransaction(tx, {
        actor,
        action: 'APPROVE_BUDGET',
        entityType: 'AccBudget',
        entityId: live.id,
        summary: `Approved "${live.name}" (${live.versionLabel}) as active baseline${priorApprovedIds.length ? `; superseded ${priorApprovedIds.length} prior version(s)` : ''}`,
        after: { totalRevenueQAR: live.totalRevenueQAR, totalExpenseQAR: live.totalExpenseQAR, netBudgetQAR: live.netBudgetQAR },
      });

      return approved;
    });
    return result;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${BUDGETS_COL}/${budget.id}`);
    throw err;
  }
}

// ---- Copy Last Year's Actuals ----

export function buildBudgetLinesFromPriorActuals(params: {
  sourceFiscalYear: AccFiscalYear;
  periods: AccPeriod[];
  accounts: AccAccount[];
  journals: AccJournalVoucher[];
  balances: AccBalance[];
  costCentreFilter?: string;
  projectFilter?: string;
  adjustmentPct?: number;
}): AccBudgetLine[] {
  const { sourceFiscalYear, periods, accounts, journals, balances, adjustmentPct = 0 } = params;
  const ccFilter = normKey(params.costCentreFilter);
  const prjFilter = normKey(params.projectFilter);
  const multiplier = 1 + (Number.isFinite(adjustmentPct) ? adjustmentPct : 0) / 100;

  const accountMap = new Map(accounts.map(a => [a.id, a]));
  const monthKeys = deriveFiscalYearMonthKeys(sourceFiscalYear, periods);
  const monthIdxByKey = new Map(monthKeys.map((mk, i) => [mk, i]));

  const bucketMap = new Map<string, { account: AccAccount; costCentre: string; project: string; months: number[] }>();
  const jvAccountMonthSum = new Map<string, number>();

  for (const jv of journals) {
    if (jv.status !== 'Posted' || jv.journalType === 'Closing') continue;
    if (jv.fiscalYearId !== sourceFiscalYear.id) continue;
    const mIdx = monthIdxByKey.get(jv.monthKey);
    if (mIdx === undefined) continue;

    for (const line of jv.lines || []) {
      const acc = accountMap.get(line.accountId);
      if (!acc || !isBudgetableAccountType(acc.type)) continue;
      const cc = normDim(line.costCentre || line.department);
      const prj = normDim(line.project);
      if (ccFilter && normKey(cc) !== ccFilter) continue;
      if (prjFilter && normKey(prj) !== prjFilter) continue;

      const delta = acc.type === 'Revenue'
        ? roundQAR((line.creditQAR || 0) - (line.debitQAR || 0))
        : roundQAR((line.debitQAR || 0) - (line.creditQAR || 0));
      if (delta === 0) continue;

      const bKey = `${acc.id}||${normKey(cc)}||${normKey(prj)}`;
      let bucket = bucketMap.get(bKey);
      if (!bucket) {
        bucket = { account: acc, costCentre: cc, project: prj, months: new Array<number>(12).fill(0) };
        bucketMap.set(bKey, bucket);
      }
      bucket.months[mIdx] = roundQAR(bucket.months[mIdx] + delta);

      const amKey = `${acc.id}||${mIdx}`;
      jvAccountMonthSum.set(amKey, roundQAR((jvAccountMonthSum.get(amKey) || 0) + delta));
    }
  }

  // Fill any unallocated residual from acc_balances (e.g. if journal history exceeded client fetch limit)
  if (!ccFilter && !prjFilter) {
    for (const bal of balances) {
      if (bal.fiscalYearId !== sourceFiscalYear.id || bal.isOpeningRollover) continue;
      const acc = accountMap.get(bal.accountId);
      if (!acc || !isBudgetableAccountType(acc.type)) continue;
      const mIdx = monthIdxByKey.get(bal.monthKey);
      if (mIdx === undefined) continue;
      const balAmt = acc.type === 'Revenue'
        ? roundQAR((bal.creditTotal || 0) - (bal.debitTotal || 0))
        : roundQAR((bal.debitTotal || 0) - (bal.creditTotal || 0));
      const jvAmt = jvAccountMonthSum.get(`${acc.id}||${mIdx}`) || 0;
      const residual = roundQAR(balAmt - jvAmt);
      if (Math.abs(residual) < 0.01) continue;

      const bKey = `${acc.id}||||`;
      let bucket = bucketMap.get(bKey);
      if (!bucket) {
        bucket = { account: acc, costCentre: '', project: '', months: new Array<number>(12).fill(0) };
        bucketMap.set(bKey, bucket);
      }
      bucket.months[mIdx] = roundQAR(bucket.months[mIdx] + residual);
    }
  }

  const lines: AccBudgetLine[] = [];
  let seq = 1;
  Array.from(bucketMap.values())
    .sort((a, b) => a.account.code.localeCompare(b.account.code) || a.costCentre.localeCompare(b.costCentre) || a.project.localeCompare(b.project))
    .forEach(item => {
      const scaled = item.months.map(v => roundQAR(v * multiplier));
      const annual = roundQAR(scaled.reduce((s, v) => s + v, 0));
      if (Math.abs(annual) < 0.01 && scaled.every(v => Math.abs(v) < 0.01)) return;
      lines.push({
        id: `bl_cp_${seq++}_${Date.now().toString(36)}`,
        accountId: item.account.id,
        accountCode: item.account.code,
        accountNameEn: item.account.nameEn,
        accountType: item.account.type,
        costCentre: item.costCentre,
        project: item.project,
        months: scaled,
        annualTotalQAR: annual,
        notes: `Copied from ${sourceFiscalYear.code}${adjustmentPct ? ` (${adjustmentPct > 0 ? '+' : ''}${adjustmentPct}%)` : ''}`,
      });
    });

  return lines.slice(0, MAX_BUDGET_LINES);
}

// ---- Read-Only PO Commitments ----

export function computeOpenPoCommitments(params: {
  purchaseOrders: PurchaseOrder[];
  apBills: AccApBill[];
  fiscalYear?: AccFiscalYear | null;
  includeAllFiscalYears?: boolean;
}): AccPoCommitmentRow[] {
  const { purchaseOrders, apBills, fiscalYear, includeAllFiscalYears = false } = params;

  const billedByPoId = new Map<string, number>();
  const billedByPoNum = new Map<string, number>();

  for (const bill of apBills || []) {
    if (bill.status === 'Reversed') continue;
    const amt = bill.kind === 'DebitNote' ? -Math.abs(bill.grossAmountQAR || 0) : (bill.grossAmountQAR || 0);
    if (bill.poId) {
      billedByPoId.set(bill.poId, roundQAR((billedByPoId.get(bill.poId) || 0) + amt));
    } else if (bill.poNumber) {
      const k = normKey(bill.poNumber);
      billedByPoNum.set(k, roundQAR((billedByPoNum.get(k) || 0) + amt));
    }
  }

  const rows: AccPoCommitmentRow[] = [];
  for (const po of purchaseOrders || []) {
    if (!OPEN_PO_STATUSES.has(po.status)) continue;
    const totalAmountQAR = roundQAR(Number(po.totalAmount) || 0);
    if (totalAmountQAR <= 0) continue;

    const iso = normalizeFlexibleDateISO(po.date);
    if (!includeAllFiscalYears && fiscalYear && iso) {
      if (iso < fiscalYear.startDate || iso > fiscalYear.endDate) continue;
    }

    const billedId = billedByPoId.get(po.id) || 0;
    const billedNum = po.poNumber ? (billedByPoNum.get(normKey(po.poNumber)) || 0) : 0;
    const billedAmountQAR = roundQAR(Math.max(0, billedId + billedNum));
    const openCommitmentQAR = roundQAR(Math.max(0, totalAmountQAR - billedAmountQAR));
    if (openCommitmentQAR <= 0) continue;

    rows.push({
      poId: po.id,
      poNumber: po.poNumber || po.id,
      poDate: iso || po.date || '',
      monthKey: iso ? iso.slice(0, 7) : '',
      status: po.status,
      vendorName: po.vendorName || '—',
      department: normDim(po.department),
      costCentre: normDim(po.costCenter || po.department),
      project: normDim(po.project),
      categoryScope: normDim(po.categoryScope || po.remarks || '—'),
      totalAmountQAR,
      billedAmountQAR,
      openCommitmentQAR,
    });
  }

  return rows.sort((a, b) => b.poDate.localeCompare(a.poDate) || b.openCommitmentQAR - a.openCommitmentQAR);
}

// ---- Budget vs Actual & Monthly Series ----

export function resolveYtdMonthCount(periodMonthKeys: string[], currentYM: string = getQatarYearMonth()): number {
  if (!periodMonthKeys.length) return 12;
  if (currentYM < periodMonthKeys[0]) return 1;
  if (currentYM >= periodMonthKeys[periodMonthKeys.length - 1]) return periodMonthKeys.length;
  const idx = periodMonthKeys.findIndex(mk => mk === currentYM);
  return idx >= 0 ? idx + 1 : 12;
}

function classifySeverity(
  isRevenue: boolean,
  budgetQAR: number,
  effectiveQAR: number,
  warnPct: number,
  critPct: number
): 'ok' | 'warning' | 'over' {
  if (budgetQAR <= 0) {
    return !isRevenue && effectiveQAR > 0 ? 'over' : 'ok';
  }
  const util = (effectiveQAR / budgetQAR) * 100;
  if (isRevenue) {
    if (util >= 100) return 'ok';
    if (util >= warnPct) return 'warning';
    return 'over';
  }
  if (util >= critPct) return 'over';
  if (util >= warnPct) return 'warning';
  return 'ok';
}

export function computeBudgetVsActual(params: {
  budget: AccBudget;
  accounts: AccAccount[];
  journals: AccJournalVoucher[];
  poCommitments: AccPoCommitmentRow[];
  activeMonthIndices: number[]; // e.g. [0..11], [0..ytd-1], or [m]
  groupBy: AccBudgetGroupBy;
  costCentreFilter?: string;
  projectFilter?: string;
  accountTypeFilter?: AccAccountType | 'ALL';
  includeCommitments: boolean;
}): {
  rows: AccBudgetVarianceRow[];
  monthlySeries: AccBudgetMonthlyPoint[];
  totals: {
    budgetRevenue: number;
    actualRevenue: number;
    budgetExpense: number;
    actualExpense: number;
    committedExpense: number;
    matchedCommittedExpense: number;
    unassignedCommittedExpense: number;
    budgetNet: number;
    actualNet: number;
    netAfterCommitments: number;
  };
} {
  const {
    budget,
    accounts,
    journals,
    poCommitments,
    activeMonthIndices,
    groupBy,
    accountTypeFilter = 'ALL',
    includeCommitments,
  } = params;

  const ccFilter = normKey(params.costCentreFilter);
  const prjFilter = normKey(params.projectFilter);
  const activeSet = new Set(activeMonthIndices);
  const accountMap = new Map(accounts.map(a => [a.id, a]));
  const monthIdxByKey = new Map(budget.periodMonthKeys.map((mk, i) => [mk, i]));

  const monthlySeries: AccBudgetMonthlyPoint[] = budget.periodMonthKeys.map((mk, i) => ({
    monthIndex: i,
    monthKey: mk,
    label: formatMonthKeyLabel(mk),
    budgetRevenue: 0,
    actualRevenue: 0,
    budgetExpense: 0,
    actualExpense: 0,
    committedExpense: 0,
  }));

  interface AccBucket {
    key: string;
    label: string;
    accountId?: string;
    accountCode?: string;
    accountNameEn?: string;
    accountType?: AccAccountType;
    isRevenue: boolean;
    costCentre: string;
    project: string;
    monthsBudget: number[];
    monthsActual: number[];
    committedQAR: number;
  }

  const buckets = new Map<string, AccBucket>();
  const rowKeyFor = (
    accId: string,
    accCode: string,
    accName: string,
    accType: AccAccountType,
    cc: string,
    prj: string
  ): { key: string; label: string; isRevenue: boolean; outCc: string; outPrj: string } => {
    const isRevenue = accType === 'Revenue';
    if (groupBy === 'account') {
      return { key: `acc:${accId}`, label: `${accCode} — ${accName}`, isRevenue, outCc: ccFilter ? params.costCentreFilter || '' : 'All', outPrj: prjFilter ? params.projectFilter || '' : 'All' };
    }
    if (groupBy === 'costCentre') {
      const label = cc || 'Unallocated / Company-wide';
      return { key: `cc:${isRevenue ? 'rev' : 'exp'}:${normKey(cc)}`, label: `${label} (${isRevenue ? 'Revenue' : 'Expense'})`, isRevenue, outCc: label, outPrj: 'All' };
    }
    if (groupBy === 'project') {
      const label = prj || 'General / Non-Project';
      return { key: `prj:${isRevenue ? 'rev' : 'exp'}:${normKey(prj)}`, label: `${label} (${isRevenue ? 'Revenue' : 'Expense'})`, isRevenue, outCc: 'All', outPrj: label };
    }
    return {
      key: `ln:${accId}|${normKey(cc)}|${normKey(prj)}`,
      label: `${accCode} — ${accName}`,
      isRevenue,
      outCc: cc || 'Company-wide',
      outPrj: prj || 'General',
    };
  };

  const getOrCreate = (
    accId: string,
    accCode: string,
    accName: string,
    accType: AccAccountType,
    cc: string,
    prj: string
  ): AccBucket => {
    const rk = rowKeyFor(accId, accCode, accName, accType, cc, prj);
    let b = buckets.get(rk.key);
    if (!b) {
      b = {
        key: rk.key,
        label: rk.label,
        accountId: groupBy === 'line' || groupBy === 'account' ? accId : undefined,
        accountCode: groupBy === 'line' || groupBy === 'account' ? accCode : undefined,
        accountNameEn: groupBy === 'line' || groupBy === 'account' ? accName : undefined,
        accountType: groupBy === 'line' || groupBy === 'account' ? accType : (rk.isRevenue ? 'Revenue' : 'OperatingExpense'),
        isRevenue: rk.isRevenue,
        costCentre: rk.outCc,
        project: rk.outPrj,
        monthsBudget: new Array<number>(12).fill(0),
        monthsActual: new Array<number>(12).fill(0),
        committedQAR: 0,
      };
      buckets.set(rk.key, b);
    }
    return b;
  };

  // 1. Seed budgeted values
  for (const line of budget.lines || []) {
    if (accountTypeFilter !== 'ALL' && line.accountType !== accountTypeFilter) continue;
    if (ccFilter && normKey(line.costCentre) !== ccFilter) continue;
    if (prjFilter && normKey(line.project) !== prjFilter) continue;
    const b = getOrCreate(line.accountId, line.accountCode, line.accountNameEn, line.accountType, line.costCentre, line.project);
    for (let i = 0; i < 12; i++) {
      const val = roundQAR(line.months[i] || 0);
      b.monthsBudget[i] = roundQAR(b.monthsBudget[i] + val);
      if (b.isRevenue) monthlySeries[i].budgetRevenue = roundQAR(monthlySeries[i].budgetRevenue + val);
      else monthlySeries[i].budgetExpense = roundQAR(monthlySeries[i].budgetExpense + val);
    }
  }

  // 2. Fold posted non-closing actual journal lines
  for (const jv of journals || []) {
    if (jv.status !== 'Posted' || jv.journalType === 'Closing') continue;
    if (jv.fiscalYearId !== budget.fiscalYearId) continue;
    const mIdx = monthIdxByKey.get(jv.monthKey);
    if (mIdx === undefined) continue;

    for (const jl of jv.lines || []) {
      const acc = accountMap.get(jl.accountId);
      if (!acc || !isBudgetableAccountType(acc.type)) continue;
      if (accountTypeFilter !== 'ALL' && acc.type !== accountTypeFilter) continue;
      const cc = normDim(jl.costCentre || jl.department);
      const prj = normDim(jl.project);
      if (ccFilter && normKey(cc) !== ccFilter) continue;
      if (prjFilter && normKey(prj) !== prjFilter) continue;

      const delta = acc.type === 'Revenue'
        ? roundQAR((jl.creditQAR || 0) - (jl.debitQAR || 0))
        : roundQAR((jl.debitQAR || 0) - (jl.creditQAR || 0));
      if (delta === 0) continue;

      const b = getOrCreate(acc.id, acc.code, acc.nameEn, acc.type, cc, prj);
      b.monthsActual[mIdx] = roundQAR(b.monthsActual[mIdx] + delta);
      if (b.isRevenue) monthlySeries[mIdx].actualRevenue = roundQAR(monthlySeries[mIdx].actualRevenue + delta);
      else monthlySeries[mIdx].actualExpense = roundQAR(monthlySeries[mIdx].actualExpense + delta);
    }
  }

  // 3. Fold read-only open PO commitments
  let committedExpense = 0;
  let matchedCommittedExpense = 0;
  for (const po of poCommitments || []) {
    if (accountTypeFilter === 'Revenue') continue;
    if (ccFilter && normKey(po.costCentre) !== ccFilter) continue;
    if (prjFilter && normKey(po.project) !== prjFilter) continue;
    const mIdx = monthIdxByKey.get(po.monthKey);
    if (mIdx !== undefined) {
      monthlySeries[mIdx].committedExpense = roundQAR(monthlySeries[mIdx].committedExpense + po.openCommitmentQAR);
    }
    if (mIdx !== undefined && !activeSet.has(mIdx)) continue;

    committedExpense = roundQAR(committedExpense + po.openCommitmentQAR);
    if (groupBy === 'project') {
      const k = `prj:exp:${normKey(po.project)}`;
      let b = buckets.get(k);
      if (!b) {
        const label = po.project || 'General / Non-Project';
        b = {
          key: k,
          label: `${label} (Expense)`,
          accountType: 'OperatingExpense',
          isRevenue: false,
          costCentre: 'All',
          project: label,
          monthsBudget: new Array<number>(12).fill(0),
          monthsActual: new Array<number>(12).fill(0),
          committedQAR: 0,
        };
        buckets.set(k, b);
      }
      b.committedQAR = roundQAR(b.committedQAR + po.openCommitmentQAR);
      matchedCommittedExpense = roundQAR(matchedCommittedExpense + po.openCommitmentQAR);
    } else if (groupBy === 'costCentre') {
      const k = `cc:exp:${normKey(po.costCentre)}`;
      let b = buckets.get(k);
      if (!b) {
        const label = po.costCentre || 'Unallocated / Company-wide';
        b = {
          key: k,
          label: `${label} (Expense)`,
          accountType: 'OperatingExpense',
          isRevenue: false,
          costCentre: label,
          project: 'All',
          monthsBudget: new Array<number>(12).fill(0),
          monthsActual: new Array<number>(12).fill(0),
          committedQAR: 0,
        };
        buckets.set(k, b);
      }
      b.committedQAR = roundQAR(b.committedQAR + po.openCommitmentQAR);
      matchedCommittedExpense = roundQAR(matchedCommittedExpense + po.openCommitmentQAR);
    }
  }

  let budgetRevenue = 0;
  let actualRevenue = 0;
  let budgetExpense = 0;
  let actualExpense = 0;

  const rows: AccBudgetVarianceRow[] = Array.from(buckets.values())
    .map(b => {
      const budgetQAR = roundQAR(activeMonthIndices.reduce((s, i) => s + (b.monthsBudget[i] || 0), 0));
      const actualQAR = roundQAR(activeMonthIndices.reduce((s, i) => s + (b.monthsActual[i] || 0), 0));
      const committedQAR = b.isRevenue ? 0 : roundQAR(b.committedQAR);
      const utilizedQAR = b.isRevenue ? actualQAR : roundQAR(actualQAR + (includeCommitments ? committedQAR : 0));

      if (b.isRevenue) {
        budgetRevenue = roundQAR(budgetRevenue + budgetQAR);
        actualRevenue = roundQAR(actualRevenue + actualQAR);
      } else {
        budgetExpense = roundQAR(budgetExpense + budgetQAR);
        actualExpense = roundQAR(actualExpense + actualQAR);
      }

      const varianceQAR = b.isRevenue ? roundQAR(actualQAR - budgetQAR) : roundQAR(budgetQAR - actualQAR);
      const varianceWithPoQAR = b.isRevenue ? varianceQAR : roundQAR(budgetQAR - actualQAR - committedQAR);
      const activeVar = includeCommitments ? varianceWithPoQAR : varianceQAR;
      const variancePct = budgetQAR !== 0 ? roundQAR((activeVar / Math.abs(budgetQAR)) * 100) : null;
      const utilizationPct = budgetQAR > 0 ? roundQAR((utilizedQAR / budgetQAR) * 100) : null;
      const severity = classifySeverity(b.isRevenue, budgetQAR, utilizedQAR, budget.warningThresholdPct, budget.criticalThresholdPct);

      return {
        key: b.key,
        label: b.label,
        accountId: b.accountId,
        accountCode: b.accountCode,
        accountNameEn: b.accountNameEn,
        accountType: b.accountType,
        isRevenue: b.isRevenue,
        costCentre: b.costCentre,
        project: b.project,
        monthsBudget: b.monthsBudget,
        monthsActual: b.monthsActual,
        budgetQAR,
        actualQAR,
        committedQAR,
        utilizedQAR,
        varianceQAR,
        varianceWithPoQAR,
        variancePct,
        utilizationPct,
        isUnbudgeted: Math.abs(budgetQAR) < 0.01 && (Math.abs(actualQAR) >= 0.01 || committedQAR >= 0.01),
        severity,
      };
    })
    .filter(r => Math.abs(r.budgetQAR) >= 0.01 || Math.abs(r.actualQAR) >= 0.01 || r.committedQAR >= 0.01)
    .sort((a, b) => {
      if (a.isRevenue !== b.isRevenue) return a.isRevenue ? -1 : 1;
      return (a.accountCode || a.label).localeCompare(b.accountCode || b.label);
    });

  return {
    rows,
    monthlySeries,
    totals: {
      budgetRevenue,
      actualRevenue,
      budgetExpense,
      actualExpense,
      committedExpense,
      matchedCommittedExpense,
      unassignedCommittedExpense: roundQAR(Math.max(0, committedExpense - matchedCommittedExpense)),
      budgetNet: roundQAR(budgetRevenue - budgetExpense),
      actualNet: roundQAR(actualRevenue - actualExpense),
      netAfterCommitments: roundQAR(actualRevenue - actualExpense - committedExpense),
    },
  };
}

// ---- Dashboard & Module Budget Alerts ----

export function computeBudgetAlerts(params: {
  budgets: AccBudget[];
  fiscalYears: AccFiscalYear[];
  accounts: AccAccount[];
  journals: AccJournalVoucher[];
  purchaseOrders: PurchaseOrder[];
  apBills: AccApBill[];
  settings?: AccSettings;
  rateSettings?: AccRateSettings | null;
}): AccBudgetAlert[] {
  const { budgets, fiscalYears, accounts, journals, purchaseOrders, apBills, settings, rateSettings } = params;
  if (!budgets.length) return [];

  const includePo = getEffectiveBudgetThresholds(rateSettings, settings).value.includePoCommitmentsInAlerts;
  const fyById = new Map(fiscalYears.map(f => [f.id, f]));

  // Evaluate active Approved baselines; if a series has no Approved version yet, evaluate latest Draft/Pending as preview
  const bySeries = new Map<string, AccBudget[]>();
  budgets.forEach(b => {
    const arr = bySeries.get(b.seriesId) || [];
    arr.push(b);
    bySeries.set(b.seriesId, arr);
  });

  const targets: AccBudget[] = [];
  bySeries.forEach(list => {
    const fy = fyById.get(list[0].fiscalYearId);
    if (fy?.status === 'Closed') return;
    const approved = list.find(b => b.status === 'Approved' && b.isActiveBaseline) || list.find(b => b.status === 'Approved');
    if (approved) targets.push(approved);
    else {
      const latest = [...list].sort((a, b) => b.versionNumber - a.versionNumber)[0];
      if (latest && latest.lines.length > 0) targets.push(latest);
    }
  });

  const alerts: AccBudgetAlert[] = [];
  for (const budget of targets) {
    const fy = fyById.get(budget.fiscalYearId) || null;
    const ytdCount = resolveYtdMonthCount(budget.periodMonthKeys);
    const activeMonthIndices = Array.from({ length: ytdCount }, (_, i) => i);
    const monthScopeLabel = ytdCount === 12 ? budget.fiscalYearCode : `YTD (${formatMonthKeyLabel(budget.periodMonthKeys[ytdCount - 1])})`;
    const isDraftPreview = budget.status !== 'Approved';
    const poCommitments = includePo ? computeOpenPoCommitments({ purchaseOrders, apBills, fiscalYear: fy }) : [];

    const byAcc = computeBudgetVsActual({
      budget,
      accounts,
      journals,
      poCommitments,
      activeMonthIndices,
      groupBy: 'account',
      includeCommitments: includePo,
    });

    const overallBudget = byAcc.totals.budgetExpense;
    const overallUsed = roundQAR(byAcc.totals.actualExpense + (includePo ? byAcc.totals.committedExpense : 0));
    if (overallBudget > 0) {
      const util = roundQAR((overallUsed / overallBudget) * 100);
      if (util >= budget.warningThresholdPct) {
        alerts.push({
          id: `${budget.id}_overall`,
          budgetId: budget.id,
          budgetName: budget.name,
          fiscalYearCode: budget.fiscalYearCode,
          versionLabel: budget.versionLabel,
          isDraftPreview,
          scope: 'Overall',
          label: `${budget.name} — Total Expenses`,
          monthScopeLabel,
          budgetQAR: overallBudget,
          actualQAR: byAcc.totals.actualExpense,
          committedQAR: includePo ? byAcc.totals.committedExpense : 0,
          utilizationPct: util,
          excessQAR: roundQAR(overallUsed - overallBudget),
          severity: util >= budget.criticalThresholdPct ? 'over' : 'warning',
          detail: includePo && byAcc.totals.committedExpense > 0
            ? `Includes open PO commitments across ${budget.fiscalYearCode}`
            : `Posted ${monthScopeLabel} expense utilization`,
        });
      }
    }

    const pushRowAlerts = (rows: AccBudgetVarianceRow[], scope: 'Account' | 'Project' | 'CostCentre') => {
      for (const r of rows) {
        if (r.isRevenue || r.budgetQAR <= 0) continue;
        if (r.severity === 'ok') continue;
        const used = r.utilizedQAR;
        const util = r.utilizationPct ?? roundQAR((used / r.budgetQAR) * 100);
        alerts.push({
          id: `${budget.id}_${scope}_${r.key}`,
          budgetId: budget.id,
          budgetName: budget.name,
          fiscalYearCode: budget.fiscalYearCode,
          versionLabel: budget.versionLabel,
          isDraftPreview,
          scope,
          label: r.label.replace(/ \(Expense\)$/, ''),
          monthScopeLabel,
          budgetQAR: r.budgetQAR,
          actualQAR: r.actualQAR,
          committedQAR: r.committedQAR,
          utilizationPct: util,
          excessQAR: roundQAR(used - r.budgetQAR),
          severity: r.severity,
          detail: `${scope} • ${monthScopeLabel}${r.committedQAR > 0 ? ' (incl. open POs)' : ''}`,
        });
      }
    };

    pushRowAlerts(byAcc.rows, 'Account');

    const byProject = computeBudgetVsActual({
      budget,
      accounts,
      journals,
      poCommitments,
      activeMonthIndices,
      groupBy: 'project',
      includeCommitments: includePo,
    });
    pushRowAlerts(byProject.rows, 'Project');

    const byCc = computeBudgetVsActual({
      budget,
      accounts,
      journals,
      poCommitments,
      activeMonthIndices,
      groupBy: 'costCentre',
      includeCommitments: includePo,
    });
    pushRowAlerts(byCc.rows, 'CostCentre');
  }

  return alerts.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'over' ? -1 : 1;
    return b.utilizationPct - a.utilizationPct || b.excessQAR - a.excessQAR;
  });
}

// ---- CSV Export ----

export function buildBudgetVarianceCsv(params: {
  company: CompanyProfile;
  budget: AccBudget;
  periodLabel: string;
  includeCommitments: boolean;
  rows: AccBudgetVarianceRow[];
}): string {
  const { company, budget, periodLabel, includeCommitments, rows } = params;
  const headerLines = [
    [company.name || 'Company', `CR: ${company.crNumber || '—'}`, `Tax Card: ${company.taxNumber || '—'}`],
    ['Budget vs Actual Variance Report', `${budget.name} (${budget.versionLabel})`, `Status: ${budget.status}`, `Scope: ${periodLabel}`],
    ['Generated On', formatDDMMYYYY(getQatarTodayISO()), 'Currency', 'QAR'],
    [],
    ['Line / Dimension', 'Type', 'Cost Centre', 'Project', 'Budget (QAR)', 'Actual (QAR)', 'Open PO Commitments (QAR)', includeCommitments ? 'Utilized incl. PO (QAR)' : 'Utilized (QAR)', 'Variance (QAR)', 'Variance %', 'Utilization %', 'Status'],
  ];

  const dataLines = rows.map(r => [
    r.label,
    r.isRevenue ? 'Revenue' : (r.accountType || 'Expense'),
    r.costCentre,
    r.project,
    r.budgetQAR.toFixed(2),
    r.actualQAR.toFixed(2),
    r.committedQAR.toFixed(2),
    r.utilizedQAR.toFixed(2),
    (includeCommitments ? r.varianceWithPoQAR : r.varianceQAR).toFixed(2),
    r.variancePct === null ? '—' : `${r.variancePct.toFixed(1)}%`,
    r.utilizationPct === null ? '—' : `${r.utilizationPct.toFixed(1)}%`,
    r.isUnbudgeted ? 'Unbudgeted' : r.severity === 'over' ? 'Alert' : r.severity === 'warning' ? 'Warning' : 'On Track',
  ]);

  return [...headerLines, ...dataLines]
    .map(row => row.map(cell => sanitizeCsvCell(cell)).join(','))
    .join('\r\n');
}
