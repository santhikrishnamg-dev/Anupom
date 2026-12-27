import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  writeBatch,
} from 'firebase/firestore';
import { cleanForFirestore, db, handleFirestoreError, isFirestoreQuotaExhausted, OperationType } from '../../firebase';
import { ApproverRef, CompanyDepartment, CompanyProfile, CompanyProject } from '../../types';
import { getQatarTodayISO } from '../../utils/qatarDateMoney';
import { addAuditLogToBatch, setAuditLogInTransaction } from './accountingAuditService';
import {
  ACC_DOC_TYPE_DEFINITIONS,
  AccActor,
  AccCostCentreRef,
  AccCounter,
  AccDocType,
  AccFiscalYear,
  AccPeriod,
  AccPeriodStatus,
  AccRateReviewKey,
  AccRateReviewStamp,
  AccSettings,
  computeFiscalPeriodDates,
  DEFAULT_BUDGET_SETTINGS,
  DEFAULT_ECL_MATRIX,
  DEFAULT_FX_RATES_TO_QAR,
  DEFAULT_PAYROLL_COMPONENT_MAPPINGS,
  DEFAULT_TAX_RATE_SCHEDULE,
  DEFAULT_TAX_SETTINGS,
  DEFAULT_VAT_CODES,
  DEFAULT_VISA_AMORTISATION,
  DEFAULT_WHT_CATEGORIES,
  EMPTY_DEFAULT_MAPPINGS,
  formatNumberSeriesPreview,
} from './accountingTypes';
import { DEFAULT_ACCOUNT_MAPPING_CODES } from './defaultCoaSeed';

const SETTINGS_COLLECTION = 'acc_settings';
const SETTINGS_DOC_ID = 'default';
const FISCAL_YEARS_COLLECTION = 'acc_fiscal_years';
const PERIODS_COLLECTION = 'acc_periods';
const COUNTERS_COLLECTION = 'acc_counters';

export function buildDefaultAccSettings(
  tenantId: string,
  fiscalYearStartMonth: number = 1
): AccSettings {
  return {
    id: 'default',
    tenantId: tenantId || 'anupom_trading',
    baseCurrency: 'QAR',
    fiscalYearStartMonth: Math.min(12, Math.max(1, Math.trunc(fiscalYearStartMonth || 1))),
    defaultMappings: {
      ...EMPTY_DEFAULT_MAPPINGS,
      ...DEFAULT_ACCOUNT_MAPPING_CODES,
    },
    approvalThresholds: {
      autoPostLimitQAR: 0,
      financeCheckerAboveQAR: 1,
      gmApprovalAboveQAR: 50000,
      dualSignOffAboveQAR: 250000,
      supplierPaymentApprovalAboveQAR: 5000,
      enforceMakerChecker: true,
      allowOwnerSelfApproval: false,
    },
    taxSettings: {
      ...DEFAULT_TAX_SETTINGS,
      vatCodes: DEFAULT_VAT_CODES.map(c => ({ ...c })),
      rateSchedule: DEFAULT_TAX_RATE_SCHEDULE.map(r => ({ ...r })),
    },
    approvers: {
      journalChecker: null,
      journalGmApprover: null,
      periodCloseController: null,
      periodCloseGmSignOff: null,
      openingBalanceChecker: null,
      paymentApprover: null,
    },
    fxRates: { ...DEFAULT_FX_RATES_TO_QAR },
    statutoryReserve: {
      legalReservePct: 10,
      legalReserveCapPct: 50,
      legalReserveAccountId: 'acc_3112',
      shareCapitalAccountId: 'acc_3111',
    },
    eclMatrix: { ...DEFAULT_ECL_MATRIX },
    whtCategories: DEFAULT_WHT_CATEGORIES.map(c => ({ ...c })),
    visaAmortisation: { ...DEFAULT_VISA_AMORTISATION },
    pettyCashCategoryMappings: {},
    payrollMappings: { ...DEFAULT_PAYROLL_COMPONENT_MAPPINGS },
    budgetSettings: { ...DEFAULT_BUDGET_SETTINGS },
    rateReviews: {},
    updatedAt: new Date().toISOString(),
    updatedBy: 'System Default',
  };
}

export async function fetchAccountingSettings(
  tenantId: string,
  fiscalYearStartMonth: number = 1
): Promise<AccSettings> {
  const fallback = buildDefaultAccSettings(tenantId, fiscalYearStartMonth);
  if (isFirestoreQuotaExhausted()) return fallback;
  try {
    const snap = await getDoc(doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID));
    if (!snap.exists()) return fallback;
    const raw = snap.data() as Partial<AccSettings>;
    return {
      ...fallback,
      ...raw,
      defaultMappings: { ...fallback.defaultMappings, ...(raw.defaultMappings || {}) },
      approvalThresholds: {
        ...fallback.approvalThresholds,
        ...(raw.approvalThresholds || {}),
        allowOwnerSelfApproval: Boolean(raw.approvalThresholds?.allowOwnerSelfApproval),
      },
      taxSettings: {
        ...fallback.taxSettings,
        ...(raw.taxSettings || {}),
        vatEnabled: Boolean(raw.taxSettings?.vatEnabled),
        pillarTwoEnabled: Boolean(raw.taxSettings?.pillarTwoEnabled),
        vatCodes:
          Array.isArray(raw.taxSettings?.vatCodes) && raw.taxSettings!.vatCodes!.length > 0
            ? raw.taxSettings!.vatCodes!
            : fallback.taxSettings.vatCodes,
        rateSchedule:
          Array.isArray(raw.taxSettings?.rateSchedule) && raw.taxSettings!.rateSchedule!.length > 0
            ? raw.taxSettings!.rateSchedule!
            : fallback.taxSettings.rateSchedule,
      },
      approvers: { ...fallback.approvers, ...(raw.approvers || {}) },
      fxRates: { ...fallback.fxRates, ...(raw.fxRates || {}), QAR: 1 },
      statutoryReserve: { ...fallback.statutoryReserve, ...(raw.statutoryReserve || {}) },
      eclMatrix: { ...fallback.eclMatrix, ...(raw.eclMatrix || {}) },
      whtCategories:
        Array.isArray(raw.whtCategories) && raw.whtCategories.length > 0
          ? raw.whtCategories
          : fallback.whtCategories,
      visaAmortisation: { ...fallback.visaAmortisation, ...(raw.visaAmortisation || {}) },
      pettyCashCategoryMappings: { ...(raw.pettyCashCategoryMappings || {}) },
      payrollMappings: { ...fallback.payrollMappings, ...(raw.payrollMappings || {}) },
      budgetSettings: { ...DEFAULT_BUDGET_SETTINGS, ...(raw.budgetSettings || {}) },
      rateReviews: { ...(raw.rateReviews || {}) },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `${SETTINGS_COLLECTION}/${SETTINGS_DOC_ID}`);
    throw err;
  }
}

export async function saveAccountingSettings(
  nextSettings: AccSettings,
  beforeSettings: AccSettings | null,
  actor: AccActor
): Promise<AccSettings> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const cleanPayload: AccSettings = cleanForFirestore({
    ...nextSettings,
    id: 'default',
    baseCurrency: 'QAR',
    approvalThresholds: {
      ...nextSettings.approvalThresholds,
      enforceMakerChecker: true,
      allowOwnerSelfApproval: Boolean(nextSettings.approvalThresholds?.allowOwnerSelfApproval),
    },
    updatedAt: new Date().toISOString(),
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID), cleanPayload);
  addAuditLogToBatch(batch, {
    actor,
    action: 'UPDATE_ACCOUNTING_SETTINGS',
    entityType: 'AccSettings',
    entityId: SETTINGS_DOC_ID,
    summary: 'Updated Accounting Settings (account mappings, thresholds, tax rates, or approvers)',
    before: beforeSettings ? (beforeSettings as unknown as Record<string, unknown>) : null,
    after: cleanPayload as unknown as Record<string, unknown>,
  });

  try {
    await batch.commit();
    return cleanPayload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${SETTINGS_COLLECTION}/${SETTINGS_DOC_ID}`);
    throw err;
  }
}

export async function recordRateReviewStamp(params: {
  settings: AccSettings;
  key: AccRateReviewKey;
  actor: AccActor;
  notes?: string;
}): Promise<AccSettings> {
  const { settings, key, actor, notes } = params;
  const stamp: AccRateReviewStamp = cleanForFirestore({
    reviewedBy: actor.userName,
    reviewedById: actor.userId,
    reviewedOn: getQatarTodayISO(),
    notes: notes?.trim() || undefined,
  });
  const nextSettings: AccSettings = {
    ...settings,
    rateReviews: {
      ...(settings.rateReviews || {}),
      [key]: stamp,
    },
  };
  return saveAccountingSettings(nextSettings, settings, actor);
}

export async function fetchFiscalYears(): Promise<AccFiscalYear[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const q = query(collection(db, FISCAL_YEARS_COLLECTION), orderBy('startDate', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as AccFiscalYear);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, FISCAL_YEARS_COLLECTION);
    throw err;
  }
}

export async function fetchPeriods(): Promise<AccPeriod[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const q = query(collection(db, PERIODS_COLLECTION), orderBy('startDate', 'asc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as AccPeriod);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, PERIODS_COLLECTION);
    throw err;
  }
}

export async function fetchCounters(): Promise<AccCounter[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const q = query(collection(db, COUNTERS_COLLECTION), orderBy('id', 'asc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as AccCounter);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COUNTERS_COLLECTION);
    throw err;
  }
}

export async function createFiscalYearWithPeriods(params: {
  startYear: number;
  startMonth: number;
  existingYears: AccFiscalYear[];
  actor: AccActor;
}): Promise<{ fiscalYear: AccFiscalYear; periods: AccPeriod[]; counters: AccCounter[] }> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { startYear, startMonth, existingYears, actor } = params;
  const computed = computeFiscalPeriodDates(startYear, startMonth);
  const fyId = computed.fiscalYearCode;

  if (existingYears.some(y => y.id === fyId || y.code === computed.fiscalYearCode)) {
    throw new Error(`Fiscal year ${computed.fiscalYearCode} already exists.`);
  }

  const now = new Date().toISOString();
  const fiscalYear: AccFiscalYear = cleanForFirestore({
    id: fyId,
    code: computed.fiscalYearCode,
    label: computed.label,
    startDate: computed.startDate,
    endDate: computed.endDate,
    startMonth,
    status: 'Open',
    openingBalancesPosted: false,
    createdAt: now,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const periods: AccPeriod[] = computed.periods.map(p =>
    cleanForFirestore({
      id: `${fyId}_P${String(p.periodNumber).padStart(2, '0')}`,
      fiscalYearId: fyId,
      fiscalYearCode: computed.fiscalYearCode,
      periodNumber: p.periodNumber,
      monthKey: p.monthKey,
      label: p.label,
      startDate: p.startDate,
      endDate: p.endDate,
      status: 'Open' as AccPeriodStatus,
      updatedAt: now,
      updatedBy: actor.userName,
    })
  );

  const counters: AccCounter[] = ACC_DOC_TYPE_DEFINITIONS.map(def =>
    cleanForFirestore({
      id: `${fyId}_${def.docType}`,
      docType: def.docType,
      docTypeLabel: def.label,
      fiscalYearCode: fyId,
      prefix: def.defaultPrefix,
      nextNumber: 1,
      padding: def.padding,
      updatedAt: now,
      updatedBy: actor.userName,
    })
  );

  const batch = writeBatch(db);
  batch.set(doc(db, FISCAL_YEARS_COLLECTION, fiscalYear.id), fiscalYear);
  periods.forEach(p => batch.set(doc(db, PERIODS_COLLECTION, p.id), p));
  counters.forEach(c => batch.set(doc(db, COUNTERS_COLLECTION, c.id), c));

  addAuditLogToBatch(batch, {
    actor,
    action: 'CREATE_FISCAL_YEAR',
    entityType: 'AccFiscalYear',
    entityId: fiscalYear.id,
    summary: `Created ${fiscalYear.code} (${fiscalYear.startDate} to ${fiscalYear.endDate}) with 12 Open periods and ${counters.length} number series`,
    before: null,
    after: { fiscalYear, periodCount: periods.length, counterCount: counters.length },
  });

  try {
    await batch.commit();
    return { fiscalYear, periods, counters };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, FISCAL_YEARS_COLLECTION);
    throw err;
  }
}

export async function transitionPeriodStatus(params: {
  periodId: string;
  nextStatus: AccPeriodStatus;
  reason?: string;
  checker?: ApproverRef | null;
  actor: AccActor;
}): Promise<AccPeriod> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { periodId, nextStatus, reason = '', checker, actor } = params;

  if (checker && checker.employeeId && checker.employeeId === actor.userId) {
    throw new Error('Maker and checker must be different users when changing period status.');
  }

  return runTransaction(db, async tx => {
    const ref = doc(db, PERIODS_COLLECTION, periodId);
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      throw new Error(`Period "${periodId}" was not found.`);
    }
    const existing = snap.data() as AccPeriod;
    if (existing.status === nextStatus) {
      return existing;
    }

    if (existing.status === 'Hard-close') {
      if (actor.role !== 'Super Admin') {
        throw new Error('Hard-closed periods are immutable and can only be reopened by a Super Admin with a documented reason.');
      }
      if (reason.trim().length < 5) {
        throw new Error('Super Admin must provide a reason (minimum 5 characters) to reopen a Hard-closed period.');
      }
    }

    const now = new Date().toISOString();
    const updated: AccPeriod = cleanForFirestore({
      ...existing,
      status: nextStatus,
      softClosedAt: nextStatus === 'Soft-close' ? now : existing.softClosedAt,
      softClosedBy: nextStatus === 'Soft-close' ? actor.userName : existing.softClosedBy,
      hardClosedAt: nextStatus === 'Hard-close' ? now : existing.hardClosedAt,
      hardClosedBy: nextStatus === 'Hard-close' ? actor.userName : existing.hardClosedBy,
      reopenedReason: existing.status === 'Hard-close' ? reason.trim() : existing.reopenedReason,
      updatedAt: now,
      updatedBy: actor.userName,
    });

    tx.set(ref, updated);
    setAuditLogInTransaction(tx, {
      actor,
      action: 'PERIOD_STATUS_CHANGE',
      entityType: 'AccPeriod',
      entityId: periodId,
      summary: `Changed period ${existing.label} (${existing.fiscalYearCode}) from ${existing.status} to ${nextStatus}${reason ? `: ${reason.trim()}` : ''}`,
      before: { status: existing.status },
      after: {
        status: nextStatus,
        reason: reason.trim() || null,
        checkerName: checker?.name || null,
      },
    });

    return updated;
  });
}

export async function updateCounterSeriesConfig(
  counter: AccCounter,
  patch: { prefix: string; padding: number },
  actor: AccActor
): Promise<AccCounter> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const cleanPrefix = patch.prefix.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!cleanPrefix || cleanPrefix.length > 8) {
    throw new Error('Document prefix must be 1–8 uppercase letters/numbers.');
  }
  const padding = Math.min(8, Math.max(3, Math.trunc(patch.padding || 5)));

  const updated: AccCounter = cleanForFirestore({
    ...counter,
    prefix: cleanPrefix,
    padding,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, COUNTERS_COLLECTION, counter.id), updated, { merge: true });
  addAuditLogToBatch(batch, {
    actor,
    action: 'UPDATE_COUNTER_CONFIG',
    entityType: 'AccCounter',
    entityId: counter.id,
    summary: `Updated counter ${counter.id} prefix "${counter.prefix}" -> "${cleanPrefix}", padding ${padding}`,
    before: { prefix: counter.prefix, padding: counter.padding },
    after: { prefix: cleanPrefix, padding },
  });
  await batch.commit();
  return updated;
}

export async function allocateNextDocumentNumber(params: {
  docType: AccDocType;
  fiscalYearCode: string;
  actor: AccActor;
}): Promise<{ formattedNumber: string; sequence: number; counter: AccCounter }> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const { docType, fiscalYearCode, actor } = params;
  const counterId = `${fiscalYearCode}_${docType}`;

  return runTransaction(db, async tx => {
    const ref = doc(db, COUNTERS_COLLECTION, counterId);
    const snap = await tx.get(ref);
    const now = new Date().toISOString();

    let current: AccCounter;
    if (!snap.exists()) {
      const def = ACC_DOC_TYPE_DEFINITIONS.find(d => d.docType === docType);
      current = {
        id: counterId,
        docType,
        docTypeLabel: def?.label || docType,
        fiscalYearCode,
        prefix: def?.defaultPrefix || docType,
        nextNumber: 1,
        padding: def?.padding || 5,
        updatedAt: now,
        updatedBy: actor.userName,
      };
    } else {
      current = snap.data() as AccCounter;
    }

    const issuedSeq = current.nextNumber;
    const formattedNumber = formatNumberSeriesPreview(
      current.prefix,
      fiscalYearCode,
      issuedSeq,
      current.padding
    );
    const nextCounter: AccCounter = cleanForFirestore({
      ...current,
      nextNumber: issuedSeq + 1,
      lastIssuedNumber: formattedNumber,
      updatedAt: now,
      updatedBy: actor.userName,
    });

    tx.set(ref, nextCounter);
    return { formattedNumber, sequence: issuedSeq, counter: nextCounter };
  });
}

/**
 * Derives Cost Centres dynamically (READ-ONLY) from CompanyProfile.costCenters,
 * projects, and departments stored in HRContext. Never duplicates them in acc_* collections.
 */
export function deriveCostCentresFromHR(
  company: CompanyProfile | null | undefined,
  projects: CompanyProject[] = [],
  departments: Array<CompanyDepartment | string> = []
): AccCostCentreRef[] {
  const result: AccCostCentreRef[] = [];
  const seen = new Set<string>();

  const add = (name: string, source: AccCostCentreRef['source'], code: string, status: string) => {
    const clean = (name || '').trim();
    if (!clean) return;
    const key = `${source}:${clean.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push({ id: `${source.toLowerCase()}_${clean.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`, code, name: clean, source, status });
  };

  (company?.costCenters || []).forEach((cc, idx) => {
    add(cc, 'CompanyProfile', `CC-${String(idx + 1).padStart(2, '0')}`, 'Active');
  });

  (projects || []).forEach((proj, idx) => {
    add(proj.name, 'Project', proj.code || `PRJ-${String(idx + 1).padStart(2, '0')}`, proj.status || 'Active');
  });

  (departments || []).forEach((dept, idx) => {
    if (typeof dept === 'string') {
      add(dept, 'Department', `DEPT-${String(idx + 1).padStart(2, '0')}`, 'Active');
    } else {
      add(dept.name, 'Department', dept.code || `DEPT-${String(idx + 1).padStart(2, '0')}`, 'Active');
    }
  });

  return result;
}
