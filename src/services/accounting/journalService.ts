import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import {
  auth,
  cleanForFirestore,
  db,
  handleFirestoreError,
  isFirestoreQuotaExhausted,
  OperationType,
  storage,
} from '../../firebase';
import { ApprovalWorkflowConfig, ApproverRef, Employee } from '../../types';
import { addMonthsISO, roundQAR } from '../../utils/qatarDateMoney';
import { authorizeWorkflowStageAction, resolveApprover } from '../../utils/workflowApproverUtils';
import { addAuditLogToBatch } from './accountingAuditService';
import { assertModuleMappingsValid } from './mappingHealthService';
import {
  AccAccount,
  AccActor,
  AccAttachment,
  AccFiscalYear,
  AccJournalLine,
  AccJournalStatus,
  AccJournalType,
  AccJournalVoucher,
  AccPeriod,
  AccRecurringTemplate,
  AccSettings,
} from './accountingTypes';
import {
  JournalLineInput,
  normalizeJournalTimestamps,
  postToLedger,
  reversePostedJournal,
} from './postingEngine';

const JOURNALS_COLLECTION = 'acc_journals';
const RECURRING_COLLECTION = 'acc_recurring_templates';

export interface SaveJournalDraftInput {
  existingId?: string;
  journalType: AccJournalType;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  journalDate: string;
  currency: string;
  exchangeRate: number;
  narration: string;
  referenceNo?: string;
  lines: JournalLineInput[];
  accounts: AccAccount[];
  attachments: AccAttachment[];
  autoReverseNextPeriod?: boolean;
  recurringTemplateId?: string;
  recurringRunMonth?: string;
  sourceType?: string;
  sourceId?: string;
  actor: AccActor;
}

export async function fetchJournals(maxRecords: number = 400): Promise<AccJournalVoucher[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const q = query(
      collection(db, JOURNALS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(Math.max(1, Math.min(1000, maxRecords)))
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => normalizeJournalTimestamps(d.data() as AccJournalVoucher));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, JOURNALS_COLLECTION);
    throw err;
  }
}

export async function fetchRecurringTemplates(): Promise<AccRecurringTemplate[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const q = query(collection(db, RECURRING_COLLECTION), orderBy('templateName', 'asc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as AccRecurringTemplate);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, RECURRING_COLLECTION);
    throw err;
  }
}

function validateAndNormalizeDraftLines(
  rawLines: JournalLineInput[],
  exchangeRate: number,
  accounts: AccAccount[],
  journalType: AccJournalType,
  options: { allowEmptyDraft?: boolean } = {}
): {
  lines: AccJournalLine[];
  totalDebitForeign: number;
  totalCreditForeign: number;
  totalDebitQAR: number;
  totalCreditQAR: number;
} {
  const accMap = new Map(accounts.map(a => [a.id, a]));
  const nonEmpty = rawLines.filter(
    l => Math.abs(Number(l.debitForeign || 0)) > 0 || Math.abs(Number(l.creditForeign || 0)) > 0
  );
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
    throw new Error('Exchange rate must be greater than zero.');
  }
  if (nonEmpty.length === 0 && options.allowEmptyDraft) {
    return { lines: [], totalDebitForeign: 0, totalCreditForeign: 0, totalDebitQAR: 0, totalCreditQAR: 0 };
  }
  if (nonEmpty.length < 2) {
    throw new Error('Enter at least two non-zero lines (one Debit and one Credit).');
  }

  const lines: AccJournalLine[] = nonEmpty.map((raw, idx) => {
    const acc = accMap.get(raw.accountId);
    if (!acc) throw new Error(`Account on line ${idx + 1} was not found.`);
    if (acc.level !== 'Posting') {
      throw new Error(`Account ${acc.code} (${acc.nameEn}) is a ${acc.level} header; select a Posting account.`);
    }
    if (!acc.active) {
      throw new Error(`Account ${acc.code} (${acc.nameEn}) is inactive.`);
    }
    if (journalType === 'Manual' && !acc.allowManualPosting) {
      throw new Error(`Account ${acc.code} (${acc.nameEn}) does not allow direct manual postings.`);
    }
    const debitForeign = roundQAR(Number(raw.debitForeign || 0));
    const creditForeign = roundQAR(Number(raw.creditForeign || 0));
    if (debitForeign < 0 || creditForeign < 0) {
      throw new Error(`Negative amounts are not allowed on line ${idx + 1}.`);
    }
    if (debitForeign > 0 && creditForeign > 0) {
      throw new Error(`Line ${idx + 1} cannot have both Debit and Credit amounts.`);
    }
    if (acc.costCentreRequired && !(raw.costCentre || '').trim()) {
      throw new Error(`Cost centre is required for account ${acc.code} (${acc.nameEn}).`);
    }

    return cleanForFirestore({
      lineNo: idx + 1,
      accountId: acc.id,
      accountCode: acc.code,
      accountNameEn: acc.nameEn,
      debitForeign,
      creditForeign,
      debitQAR: roundQAR(debitForeign * exchangeRate),
      creditQAR: roundQAR(creditForeign * exchangeRate),
      costCentre: (raw.costCentre || '').trim() || undefined,
      project: (raw.project || '').trim() || undefined,
      department: (raw.department || '').trim() || undefined,
      description: (raw.description || '').trim() || undefined,
    });
  });

  const totalDebitForeign = roundQAR(lines.reduce((s, l) => s + l.debitForeign, 0));
  const totalCreditForeign = roundQAR(lines.reduce((s, l) => s + l.creditForeign, 0));
  const totalDebitQAR = roundQAR(lines.reduce((s, l) => s + l.debitQAR, 0));
  const totalCreditQAR = roundQAR(lines.reduce((s, l) => s + l.creditQAR, 0));

  if (Math.abs(roundQAR(totalDebitForeign - totalCreditForeign)) >= 0.005 || totalDebitForeign <= 0) {
    throw new Error(
      `Journal voucher must balance (Debit ${totalDebitForeign.toFixed(2)} != Credit ${totalCreditForeign.toFixed(2)}).`
    );
  }

  return { lines, totalDebitForeign, totalCreditForeign, totalDebitQAR, totalCreditQAR };
}

export async function saveJournalDraft(input: SaveJournalDraftInput): Promise<AccJournalVoucher> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { fiscalYear, period, journalDate, narration, actor } = input;
  if (fiscalYear.status !== 'Open') {
    throw new Error(`Fiscal year ${fiscalYear.code} is closed.`);
  }
  if (period.status === 'Hard-close') {
    throw new Error(`Period ${period.label} is Hard-closed.`);
  }
  if (period.status === 'Soft-close' && input.journalType !== 'Adjusting' && input.journalType !== 'Closing') {
    throw new Error(`Period ${period.label} is Soft-closed; only Adjusting journals are permitted.`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(journalDate) || journalDate < period.startDate || journalDate > period.endDate) {
    throw new Error(`Journal date must fall inside ${period.label} (${period.startDate} to ${period.endDate}).`);
  }
  if (!narration.trim()) {
    throw new Error('Narration is required.');
  }

  const currency = (input.currency || 'QAR').trim().toUpperCase();
  const exchangeRate = currency === 'QAR' ? 1 : Number(input.exchangeRate || 0);
  const normalized = validateAndNormalizeDraftLines(input.lines, exchangeRate, input.accounts, input.journalType, {
    allowEmptyDraft: true,
  });

  const now = new Date().toISOString();
  const authUid = auth.currentUser?.uid || '';
  let existing: AccJournalVoucher | null = null;
  let rawExistingCreatedAt: unknown = undefined;
  if (input.existingId) {
    const snap = await getDoc(doc(db, JOURNALS_COLLECTION, input.existingId));
    if (snap.exists()) {
      const rawData = snap.data();
      rawExistingCreatedAt = rawData?.createdAt;
      existing = normalizeJournalTimestamps(rawData as AccJournalVoucher);
      if (existing.status === 'Posted' || existing.status === 'Reversed') {
        throw new Error(`Journal ${existing.docNo} is immutable (${existing.status}) and cannot be edited.`);
      }
    }
  }

  const id = existing?.id || `jv_draft_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const sourceType = input.sourceType || existing?.sourceType || 'MANUAL_JV';
  const sourceId = input.sourceId || existing?.sourceId || id;
  const docNo = existing?.docNo || `DRAFT-${id.slice(-6).toUpperCase()}`;

  const voucher: AccJournalVoucher = cleanForFirestore({
    id,
    docNo,
    docType: 'JV',
    journalType: input.journalType,
    status: 'Draft' as AccJournalStatus,
    sourceType,
    sourceId,
    idempotencyKey: `${sourceType}__${sourceId}`,
    fiscalYearId: fiscalYear.id,
    fiscalYearCode: fiscalYear.code,
    periodId: period.id,
    periodLabel: period.label,
    monthKey: period.monthKey,
    journalDate,
    currency,
    exchangeRate,
    narration: narration.trim(),
    referenceNo: (input.referenceNo || '').trim() || undefined,
    lines: normalized.lines,
    totalDebitForeign: normalized.totalDebitForeign,
    totalCreditForeign: normalized.totalCreditForeign,
    totalDebitQAR: normalized.totalDebitQAR,
    totalCreditQAR: normalized.totalCreditQAR,
    attachments: input.attachments || [],
    recurringTemplateId: input.recurringTemplateId || existing?.recurringTemplateId,
    recurringRunMonth: input.recurringRunMonth || existing?.recurringRunMonth,
    autoReverseNextPeriod: Boolean(input.autoReverseNextPeriod),
    autoReversedDone: false,
    makerId: existing?.makerId || actor.userId,
    makerUid: existing?.makerUid || authUid,
    makerEmpNo: existing?.makerEmpNo || actor.empNo,
    makerName: existing?.makerName || actor.userName,
    makerRole: existing?.makerRole || actor.role,
    rejectedReason: undefined,
    rejectedBy: undefined,
    rejectedAt: undefined,
    createdAt: existing?.createdAt || now,
    createdBy: existing?.createdBy || actor.userName,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, JOURNALS_COLLECTION, id), {
    ...voucher,
    createdAt: rawExistingCreatedAt !== undefined && rawExistingCreatedAt !== null ? rawExistingCreatedAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  addAuditLogToBatch(batch, {
    actor,
    action: existing ? 'UPDATE_JOURNAL_DRAFT' : 'CREATE_JOURNAL_DRAFT',
    entityType: 'AccJournal',
    entityId: id,
    summary: `${existing ? 'Updated' : 'Created'} ${voucher.journalType} draft ${voucher.docNo} (${period.label}) — QAR ${voucher.totalDebitQAR.toFixed(2)}`,
    before: existing ? { status: existing.status, totalDebitQAR: existing.totalDebitQAR } : null,
    after: { status: voucher.status, totalDebitQAR: voucher.totalDebitQAR, narration: voucher.narration },
  });

  try {
    await batch.commit();
    return voucher;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${JOURNALS_COLLECTION}/${id}`);
    throw err;
  }
}

export async function submitJournalForApproval(params: {
  journalId: string;
  workflowConfigs: ApprovalWorkflowConfig[];
  settings: AccSettings;
  actor: AccActor;
}): Promise<AccJournalVoucher> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { journalId, workflowConfigs, settings, actor } = params;
  const snap = await getDoc(doc(db, JOURNALS_COLLECTION, journalId));
  if (!snap.exists()) throw new Error('Journal voucher not found.');
  const rawExisting = snap.data();
  const existing = normalizeJournalTimestamps(rawExisting as AccJournalVoucher);
  if (existing.status !== 'Draft' && existing.status !== 'Rejected') {
    throw new Error(`Only Draft or Rejected journals can be submitted (current status: ${existing.status}).`);
  }
  if (
    !Array.isArray(existing.lines) ||
    existing.lines.length < 2 ||
    roundQAR(existing.totalDebitQAR || 0) <= 0 ||
    Math.abs(roundQAR((existing.totalDebitQAR || 0) - (existing.totalCreditQAR || 0))) >= 0.005
  ) {
    throw new Error('Cannot submit an empty or unbalanced draft. Add at least two balanced Debit/Credit lines first.');
  }

  const wfFinanceChecker =
    resolveApprover(workflowConfigs, 'journalVoucher', 'financeChecker') ||
    resolveApprover(workflowConfigs, 'accountingJournal', 'financeChecker') ||
    settings.approvers.journalChecker;
  const wfGmApprover =
    resolveApprover(workflowConfigs, 'journalVoucher', 'gmApproval') ||
    resolveApprover(workflowConfigs, 'accountingJournal', 'gmApproval') ||
    settings.approvers.journalGmApprover;

  const assignedApprovers: Record<string, ApproverRef> = {};
  if (wfFinanceChecker?.employeeId) assignedApprovers.financeChecker = wfFinanceChecker;
  if (wfGmApprover?.employeeId) assignedApprovers.gmApproval = wfGmApprover;

  const now = new Date().toISOString();
  const authUid = auth.currentUser?.uid || '';
  const updated: AccJournalVoucher = cleanForFirestore({
    ...existing,
    makerUid: existing.makerUid || authUid,
    status: 'Pending Approval',
    submittedAt: now,
    assignedApprovers: Object.keys(assignedApprovers).length > 0 ? assignedApprovers : existing.assignedApprovers,
    rejectedReason: undefined,
    rejectedBy: undefined,
    rejectedAt: undefined,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, JOURNALS_COLLECTION, journalId), {
    ...updated,
    createdAt: rawExisting?.createdAt ?? updated.createdAt,
    updatedAt: serverTimestamp(),
  });
  addAuditLogToBatch(batch, {
    actor,
    action: 'SUBMIT_JOURNAL_FOR_APPROVAL',
    entityType: 'AccJournal',
    entityId: journalId,
    summary: `Submitted ${updated.journalType} journal ${updated.docNo} (${updated.periodLabel}) for Checker approval — QAR ${updated.totalDebitQAR.toFixed(2)}`,
    before: { status: existing.status },
    after: { status: updated.status },
  });

  await batch.commit();
  return updated;
}

export function canUserApproveJournalVoucher(params: {
  journal: AccJournalVoucher;
  currentUser?: Employee | null;
  currentRole?: string | null;
  workflowConfigs: ApprovalWorkflowConfig[];
  settings: AccSettings;
}): { allowed: boolean; reason?: string; requiresGm: boolean } {
  const { journal, currentUser, currentRole, workflowConfigs, settings } = params;
  if (!currentUser && !currentRole) {
    return { allowed: false, reason: 'User session unavailable.', requiresGm: false };
  }

  const userId = currentUser?.id || '';
  const userEmpNo = (currentUser?.empNo || '').trim();
  const authUid = auth.currentUser?.uid || '';
  const isMaker =
    (userId && userId === journal.makerId) ||
    (userEmpNo && journal.makerEmpNo && userEmpNo === journal.makerEmpNo.trim()) ||
    (authUid && journal.makerUid && authUid === journal.makerUid);

  const effectiveRole = (currentRole || currentUser?.role || '').trim();
  const canOwnerSelfApprove = Boolean(
    settings.approvalThresholds.allowOwnerSelfApproval === true &&
    (effectiveRole === 'Super Admin' || effectiveRole === 'General Manager')
  );

  if (isMaker && !canOwnerSelfApprove) {
    return {
      allowed: false,
      reason: 'Maker and Checker must be different people. Another authorized checker must approve & post this voucher.',
      requiresGm: false,
    };
  }

  const requiresGm = journal.totalDebitQAR > (settings.approvalThresholds.gmApprovalAboveQAR || 50000);
  const stageKey = requiresGm ? 'gmApproval' : 'financeChecker';
  const fallbackRoles = requiresGm
    ? ['General Manager', 'Super Admin']
    : ['Finance/Payroll Officer', 'General Manager', 'Super Admin'];

  const hasJvWorkflow = workflowConfigs.some(c => c.moduleKey === 'journalVoucher' && c.active !== false);
  const moduleKey = hasJvWorkflow ? 'journalVoucher' : 'accountingJournal';

  const allowed = authorizeWorkflowStageAction({
    moduleKey,
    stageKey,
    currentUser,
    currentRole,
    configs: workflowConfigs,
    assignedApprovers: journal.assignedApprovers,
    fallbackRoles,
  });

  if (!allowed) {
    return {
      allowed: false,
      requiresGm,
      reason: requiresGm
        ? `Amounts above QAR ${(settings.approvalThresholds.gmApprovalAboveQAR || 50000).toLocaleString()} require General Manager / Super Admin or the designated GM Approver.`
        : 'Only the assigned Finance Checker (or Finance/Payroll Officer / GM / Super Admin) can approve and post.',
    };
  }

  return { allowed: true, requiresGm };
}

export async function approveAndPostJournal(params: {
  journal: AccJournalVoucher;
  currentUser?: Employee | null;
  currentRole?: string | null;
  workflowConfigs: ApprovalWorkflowConfig[];
  settings: AccSettings;
  periods: AccPeriod[];
  actor: AccActor;
}): Promise<{ journal: AccJournalVoucher; autoReversalJournal?: AccJournalVoucher | null }> {
  const { journal, currentUser, currentRole, workflowConfigs, settings, periods, actor } = params;

  const perm = canUserApproveJournalVoucher({
    journal,
    currentUser,
    currentRole,
    workflowConfigs,
    settings,
  });
  if (!perm.allowed) {
    throw new Error(perm.reason || 'You are not authorized to approve this journal voucher.');
  }

  await assertModuleMappingsValid({
    modules: ['core'],
    settings,
    extraChecks: journal.lines.map(l => ({
      label: `Journal Line #${l.lineNo} (${l.accountCode})`,
      module: 'core',
      accountId: l.accountId,
    })),
  });

  const orderedPeriods = [...periods].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const curIdx = orderedPeriods.findIndex(p => p.id === journal.periodId);
  const nextPeriod = curIdx >= 0 && curIdx + 1 < orderedPeriods.length ? orderedPeriods[curIdx + 1] : undefined;

  const checkerRef: ApproverRef = {
    employeeId: actor.userId,
    empNo: actor.empNo,
    name: actor.userName,
    designation: actor.role,
    department: currentUser?.department || '',
    email: currentUser?.email || '',
  };

  const result = await postToLedger({
    existingJournalId: journal.id,
    docType: 'JV',
    journalType: journal.journalType,
    sourceType: journal.sourceType || 'MANUAL_JV',
    sourceId: journal.sourceId || journal.id,
    fiscalYearId: journal.fiscalYearId,
    periodId: journal.periodId,
    journalDate: journal.journalDate,
    currency: journal.currency,
    exchangeRate: journal.exchangeRate,
    narration: journal.narration,
    referenceNo: journal.referenceNo,
    lines: journal.lines.map(l => ({
      accountId: l.accountId,
      debitForeign: l.debitForeign,
      creditForeign: l.creditForeign,
      costCentre: l.costCentre,
      project: l.project,
      department: l.department,
      description: l.description,
    })),
    attachments: journal.attachments,
    recurringTemplateId: journal.recurringTemplateId,
    recurringRunMonth: journal.recurringRunMonth,
    autoReverseNextPeriod: journal.autoReverseNextPeriod,
    nextPeriodId: nextPeriod?.id,
    maker: {
      userId: journal.makerId,
      empNo: journal.makerEmpNo,
      userName: journal.makerName,
      role: journal.makerRole,
    },
    makerUid: journal.makerUid,
    checker: checkerRef,
    gmApprover: perm.requiresGm ? checkerRef : undefined,
    assignedApprovers: journal.assignedApprovers,
    actor,
    allowRestrictedSystemAccounts: journal.journalType === 'Closing',
    requireMakerChecker: true,
    allowOwnerSelfApproval: Boolean(settings.approvalThresholds.allowOwnerSelfApproval),
    systemPosted: false,
  });

  return {
    journal: result.journal,
    autoReversalJournal: result.autoReversalJournal,
  };
}

export async function rejectJournalVoucher(params: {
  journalId: string;
  reason: string;
  actor: AccActor;
}): Promise<AccJournalVoucher> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { journalId, reason, actor } = params;
  if (!reason.trim() || reason.trim().length < 3) {
    throw new Error('Provide a clear reason when returning/rejecting a journal voucher.');
  }

  const snap = await getDoc(doc(db, JOURNALS_COLLECTION, journalId));
  if (!snap.exists()) throw new Error('Journal voucher not found.');
  const rawExisting = snap.data();
  const existing = normalizeJournalTimestamps(rawExisting as AccJournalVoucher);
  if (existing.status !== 'Pending Approval') {
    throw new Error('Only vouchers in Pending Approval can be rejected.');
  }
  const authUid = auth.currentUser?.uid || '';
  if (
    existing.makerId === actor.userId ||
    (existing.makerEmpNo && actor.empNo && existing.makerEmpNo.trim() === actor.empNo.trim()) ||
    (authUid && existing.makerUid && authUid === existing.makerUid)
  ) {
    throw new Error('Maker cannot reject their own pending submission.');
  }

  const now = new Date().toISOString();
  const updated: AccJournalVoucher = cleanForFirestore({
    ...existing,
    status: 'Rejected',
    rejectedReason: reason.trim(),
    rejectedBy: actor.userName,
    rejectedAt: now,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, JOURNALS_COLLECTION, journalId), {
    ...updated,
    createdAt: rawExisting?.createdAt ?? updated.createdAt,
    updatedAt: serverTimestamp(),
  });
  addAuditLogToBatch(batch, {
    actor,
    action: 'REJECT_JOURNAL_VOUCHER',
    entityType: 'AccJournal',
    entityId: journalId,
    summary: `Rejected journal ${existing.docNo}: ${reason.trim()}`,
    before: { status: existing.status },
    after: { status: 'Rejected', rejectedReason: reason.trim() },
  });

  await batch.commit();
  return updated;
}

export async function reversePostedJournalVoucher(params: {
  journalId: string;
  reversalDate: string;
  reversalPeriodId?: string;
  reason: string;
  actor: AccActor;
}) {
  await assertModuleMappingsValid({ modules: ['core'] });
  return reversePostedJournal(params);
}

/**
 * Uploads an image or PDF (< 5MB) to Firebase Storage under /documents/acc_jv_{journalKey}/
 * so it matches storage.rules `/documents/{docId}/{fileName}`.
 */
export async function uploadJournalAttachment(
  file: File,
  journalKey: string,
  actor: AccActor
): Promise<AccAttachment> {
  if (file.size >= 5 * 1024 * 1024) {
    throw new Error('Attachment must be smaller than 5 MB.');
  }
  const isAllowed = file.type.startsWith('image/') || file.type === 'application/pdf';
  if (!isAllowed) {
    throw new Error('Only images (PNG/JPG/WEBP) and PDF files are supported for direct upload; use External Link for other files.');
  }

  const cleanFileName = file.name.replace(/[^A-Za-z0-9._-]+/g, '_');
  const folderId = `acc_jv_${journalKey.replace(/[^A-Za-z0-9_-]+/g, '_')}`;
  const path = `documents/${folderId}/${Date.now()}_${cleanFileName}`;
  const fileRef = storageRef(storage, path);

  await uploadBytes(fileRef, file, { contentType: file.type });
  const url = await getDownloadURL(fileRef);

  return cleanForFirestore({
    id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: file.name,
    url,
    storagePath: path,
    mimeType: file.type,
    sizeBytes: file.size,
    uploadedAt: new Date().toISOString(),
    uploadedBy: actor.userName,
  });
}

export async function saveRecurringTemplate(params: {
  existingId?: string;
  templateName: string;
  description: string;
  currency: string;
  exchangeRate: number;
  dayOfMonth: number;
  startMonthKey: string;
  endMonthKey?: string;
  lines: JournalLineInput[];
  accounts: AccAccount[];
  autoSubmitForApproval: boolean;
  actor: AccActor;
}): Promise<AccRecurringTemplate> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const name = params.templateName.trim();
  if (!name) throw new Error('Template name is required.');
  if (!/^\d{4}-\d{2}$/.test(params.startMonthKey)) {
    throw new Error('Start month must be YYYY-MM.');
  }

  const currency = (params.currency || 'QAR').trim().toUpperCase();
  const exchangeRate = currency === 'QAR' ? 1 : Number(params.exchangeRate || 0);
  const normalized = validateAndNormalizeDraftLines(params.lines, exchangeRate, params.accounts, 'Recurring');
  const dayOfMonth = Math.min(28, Math.max(1, Math.trunc(params.dayOfMonth || 1)));
  const id = params.existingId || `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();

  let existing: AccRecurringTemplate | null = null;
  if (params.existingId) {
    const snap = await getDoc(doc(db, RECURRING_COLLECTION, params.existingId));
    if (snap.exists()) existing = snap.data() as AccRecurringTemplate;
  }

  const template: AccRecurringTemplate = cleanForFirestore({
    id,
    templateName: name,
    description: params.description.trim() || name,
    journalType: 'Recurring',
    active: existing?.active ?? true,
    currency,
    exchangeRate,
    dayOfMonth,
    startMonthKey: params.startMonthKey,
    endMonthKey: params.endMonthKey?.trim() || undefined,
    lastGeneratedMonthKey: existing?.lastGeneratedMonthKey,
    nextRunMonthKey: existing?.nextRunMonthKey || params.startMonthKey,
    lines: normalized.lines,
    totalDebitQAR: normalized.totalDebitQAR,
    totalCreditQAR: normalized.totalCreditQAR,
    autoSubmitForApproval: Boolean(params.autoSubmitForApproval),
    createdAt: existing?.createdAt || now,
    createdBy: existing?.createdBy || params.actor.userName,
    updatedAt: now,
    updatedBy: params.actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, RECURRING_COLLECTION, id), template);
  addAuditLogToBatch(batch, {
    actor: params.actor,
    action: existing ? 'UPDATE_RECURRING_TEMPLATE' : 'CREATE_RECURRING_TEMPLATE',
    entityType: 'AccRecurringTemplate',
    entityId: id,
    summary: `${existing ? 'Updated' : 'Created'} monthly recurring template "${template.templateName}" (QAR ${template.totalDebitQAR.toFixed(2)})`,
    before: existing ? { templateName: existing.templateName, totalDebitQAR: existing.totalDebitQAR } : null,
    after: { templateName: template.templateName, totalDebitQAR: template.totalDebitQAR, nextRunMonthKey: template.nextRunMonthKey },
  });

  await batch.commit();
  return template;
}

export async function toggleRecurringTemplateActive(
  template: AccRecurringTemplate,
  active: boolean,
  actor: AccActor
): Promise<AccRecurringTemplate> {
  const now = new Date().toISOString();
  const updated: AccRecurringTemplate = cleanForFirestore({
    ...template,
    active,
    updatedAt: now,
    updatedBy: actor.userName,
  });
  const batch = writeBatch(db);
  batch.set(doc(db, RECURRING_COLLECTION, template.id), updated);
  addAuditLogToBatch(batch, {
    actor,
    action: active ? 'ACTIVATE_RECURRING_TEMPLATE' : 'PAUSE_RECURRING_TEMPLATE',
    entityType: 'AccRecurringTemplate',
    entityId: template.id,
    summary: `${active ? 'Activated' : 'Paused'} recurring template "${template.templateName}"`,
    before: { active: template.active },
    after: { active },
  });
  await batch.commit();
  return updated;
}

export async function generateVoucherFromRecurringTemplate(params: {
  template: AccRecurringTemplate;
  period: AccPeriod;
  fiscalYear: AccFiscalYear;
  accounts: AccAccount[];
  existingJournals: AccJournalVoucher[];
  workflowConfigs: ApprovalWorkflowConfig[];
  settings: AccSettings;
  actor: AccActor;
}): Promise<AccJournalVoucher> {
  const { template, period, fiscalYear, accounts, existingJournals, workflowConfigs, settings, actor } = params;

  if (!template.active) {
    throw new Error(`Template "${template.templateName}" is paused.`);
  }
  if (period.status !== 'Open') {
    throw new Error(`Period ${period.label} is ${period.status}. Recurring vouchers require an Open period.`);
  }

  const runSourceId = `${template.id}_${period.monthKey}`;
  const duplicate = existingJournals.find(
    j =>
      j.status !== 'Rejected' &&
      ((j.sourceType === 'RECURRING_TEMPLATE' && j.sourceId === runSourceId) ||
        (j.recurringTemplateId === template.id && j.recurringRunMonth === period.monthKey))
  );
  if (duplicate) {
    throw new Error(
      `Recurring voucher already exists for "${template.templateName}" in ${period.label} (${duplicate.docNo}).`
    );
  }

  const day = String(Math.min(28, Math.max(1, template.dayOfMonth))).padStart(2, '0');
  const candidateDate = `${period.monthKey}-${day}`;
  const journalDate =
    candidateDate >= period.startDate && candidateDate <= period.endDate
      ? candidateDate
      : period.startDate;

  const draft = await saveJournalDraft({
    journalType: 'Recurring',
    fiscalYear,
    period,
    journalDate,
    currency: template.currency,
    exchangeRate: template.exchangeRate,
    narration: `${template.description || template.templateName} (${period.label})`,
    referenceNo: template.templateName,
    lines: template.lines.map(l => ({
      accountId: l.accountId,
      debitForeign: l.debitForeign,
      creditForeign: l.creditForeign,
      costCentre: l.costCentre,
      project: l.project,
      department: l.department,
      description: l.description,
    })),
    accounts,
    attachments: [],
    recurringTemplateId: template.id,
    recurringRunMonth: period.monthKey,
    sourceType: 'RECURRING_TEMPLATE',
    sourceId: runSourceId,
    actor,
  });

  const nextMonthISO = addMonthsISO(`${period.monthKey}-01`, 1);
  const nextRunMonthKey = nextMonthISO ? nextMonthISO.slice(0, 7) : period.monthKey;

  const batch = writeBatch(db);
  batch.set(
    doc(db, RECURRING_COLLECTION, template.id),
    cleanForFirestore({
      lastGeneratedMonthKey: period.monthKey,
      nextRunMonthKey,
      updatedAt: new Date().toISOString(),
      updatedBy: actor.userName,
    }),
    { merge: true }
  );
  await batch.commit();

  if (template.autoSubmitForApproval) {
    return submitJournalForApproval({
      journalId: draft.id,
      workflowConfigs,
      settings,
      actor,
    });
  }

  return draft;
}
