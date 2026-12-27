/**
 * Pure domain utilities for Client / Contractor Register, Approved Designation Rates,
 * AccCustomer deduplication, Employee Assignment transfers, and Hourly Rate History.
 * Money values are rounded strictly to 2 decimal places (QAR).
 */
import type { AccCustomer } from '../services/accounting/accountingTypes';
import type {
  ClientRecord,
  DesignationRateRecord,
  EmployeeAssignmentRecord,
  EmployeePayType,
  EmployeeRateHistoryRecord,
  FatOption,
} from '../types/operationsTypes';
import { addDaysISO, roundQAR } from './qatarDateMoney';

export const OPEN_END_DATE = '9999-12-31';

export const DEFAULT_OT_MULTIPLIERS = {
  normalOt: 1.25,
  fridayOt: 1.5,
  holidayOt: 1.5,
} as const;

export function roundMoney2(value: number): number {
  return roundQAR(Number.isFinite(Number(value)) ? Number(value) : 0);
}

/**
 * Generates the next unique Client code (e.g. ATC-CL-001, ATC-CL-002).
 */
export function generateNextClientCode(existing: Pick<ClientRecord, 'code'>[]): string {
  const used = new Set(existing.map(c => String(c.code || '').trim().toUpperCase()));
  let maxNum = 0;
  for (const c of existing) {
    const match = /^ATC-CL-(\d+)$/i.exec(String(c.code || '').trim());
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  let next = maxNum + 1;
  let candidate = `ATC-CL-${String(next).padStart(3, '0')}`;
  while (used.has(candidate)) {
    next += 1;
    candidate = `ATC-CL-${String(next).padStart(3, '0')}`;
  }
  return candidate;
}

/**
 * Computes default OT billing rates from a Normal hourly rate:
 * Normal OT = Normal x 1.25, Friday OT = Normal x 1.50, Holiday OT = Normal x 1.50.
 */
export function calculateDefaultDesignationOtRates(normalRateQAR: number): {
  normalRateQAR: number;
  normalOtRateQAR: number;
  fridayOtRateQAR: number;
  holidayOtRateQAR: number;
} {
  const normal = Math.max(0, roundMoney2(normalRateQAR));
  return {
    normalRateQAR: normal,
    normalOtRateQAR: roundMoney2(normal * DEFAULT_OT_MULTIPLIERS.normalOt),
    fridayOtRateQAR: roundMoney2(normal * DEFAULT_OT_MULTIPLIERS.fridayOt),
    holidayOtRateQAR: roundMoney2(normal * DEFAULT_OT_MULTIPLIERS.holidayOt),
  };
}

function normalizeSiteKey(siteId?: string | null): string {
  return String(siteId || '').trim().toLowerCase();
}

function normalizeDesignationKey(designation?: string | null): string {
  return String(designation || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizeFatKey(fatOption?: string | null): string {
  const v = String(fatOption || '').trim().toLowerCase();
  if (v === 'with fat') return 'with fat';
  if (v === 'without fat') return 'without fat';
  return '';
}

export function normalizeCompanyName(name?: string | null): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    // Collapse dotted initials like W.L.L. -> wll, L.L.C. -> llc
    .replace(/\b([a-z])\.([a-z])\.([a-z])\.?/g, '$1$2$3')
    .replace(/\b([a-z])\.([a-z])\.?/g, '$1$2')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Checks if two inclusive YYYY-MM-DD date ranges overlap.
 * Undefined/empty `effectiveTo` is treated as open-ended (9999-12-31).
 */
export function doDateRangesOverlap(
  fromA: string,
  toA: string | undefined | null,
  fromB: string,
  toB: string | undefined | null
): boolean {
  const startA = String(fromA || '').trim().slice(0, 10);
  const endA = String(toA || '').trim().slice(0, 10) || OPEN_END_DATE;
  const startB = String(fromB || '').trim().slice(0, 10);
  const endB = String(toB || '').trim().slice(0, 10) || OPEN_END_DATE;
  if (!startA || !startB) return false;
  return startA <= endB && startB <= endA;
}

export interface RateOverlapCheckResult {
  hasOverlap: boolean;
  conflictingRate?: DesignationRateRecord;
  message?: string;
}

/**
 * Validates that a candidate Designation Rate does not overlap an existing rate
 * for the same client + site (blank = all sites) + designation.
 */
export function checkDesignationRateOverlap(
  candidate: {
    id?: string;
    clientId: string;
    siteId?: string;
    designation: string;
    fatOption?: FatOption;
    effectiveFrom: string;
    effectiveTo?: string;
  },
  existingRates: DesignationRateRecord[],
  options?: { ignoreOpenEndedPredecessorId?: string }
): RateOverlapCheckResult {
  const from = String(candidate.effectiveFrom || '').trim().slice(0, 10);
  const to = String(candidate.effectiveTo || '').trim().slice(0, 10);
  if (!from) {
    return { hasOverlap: true, message: 'Effective From date is required.' };
  }
  if (to && to < from) {
    return { hasOverlap: true, message: 'Effective To date cannot be earlier than Effective From.' };
  }

  const targetSite = normalizeSiteKey(candidate.siteId);
  const targetDesig = normalizeDesignationKey(candidate.designation);
  const targetFat = normalizeFatKey(candidate.fatOption);

  for (const row of existingRates) {
    if (candidate.id && row.id === candidate.id) continue;
    if (options?.ignoreOpenEndedPredecessorId && row.id === options.ignoreOpenEndedPredecessorId) continue;
    if (row.clientId !== candidate.clientId) continue;
    if (normalizeSiteKey(row.siteId) !== targetSite) continue;
    if (normalizeDesignationKey(row.designation) !== targetDesig) continue;
    if (normalizeFatKey(row.fatOption) !== targetFat) continue;

    if (doDateRangesOverlap(from, to || undefined, row.effectiveFrom, row.effectiveTo)) {
      const scopeLabel = row.siteName || (row.siteId ? row.siteId : 'All Sites');
      const fatLabel = row.fatOption ? ` [${row.fatOption}]` : '';
      const endLabel = row.effectiveTo || 'Open-ended';
      return {
        hasOverlap: true,
        conflictingRate: row,
        message: `Overlaps existing rate for "${row.designation}"${fatLabel} (${scopeLabel}) effective ${row.effectiveFrom} to ${endLabel}.`,
      };
    }
  }
  return { hasOverlap: false };
}

/**
 * Plans a rate change as a NEW dated row (never overwrites history).
 * If the latest active rate for the exact same client + site + designation is open-ended
 * and starts before the new effectiveFrom, returns an update to close its effectiveTo
 * to the day before the new rate's effectiveFrom.
 */
export function planDesignationRateRevision(
  newRate: Omit<DesignationRateRecord, 'id' | 'createdAt' | 'createdBy'>,
  existingRates: DesignationRateRecord[],
  actorName: string,
  nowIso: string = new Date().toISOString()
): {
  ok: boolean;
  error?: string;
  newRecord?: DesignationRateRecord;
  closePredecessor?: { id: string; effectiveTo: string };
} {
  const from = String(newRate.effectiveFrom || '').trim().slice(0, 10);
  const to = String(newRate.effectiveTo || '').trim().slice(0, 10) || undefined;
  if (!from) return { ok: false, error: 'Effective From date is required.' };
  if (to && to < from) return { ok: false, error: 'Effective To date cannot be earlier than Effective From.' };
  if (!String(newRate.designation || '').trim()) return { ok: false, error: 'Designation is required.' };
  if (!Number.isFinite(Number(newRate.normalRateQAR)) || Number(newRate.normalRateQAR) < 0) {
    return { ok: false, error: 'Normal hourly rate must be 0 or greater.' };
  }

  const targetSite = normalizeSiteKey(newRate.siteId);
  const targetDesig = normalizeDesignationKey(newRate.designation);
  const targetFat = normalizeFatKey(newRate.fatOption);

  // Look for a single open-ended predecessor starting strictly before `from`
  const openPredecessor = existingRates.find(
    r =>
      r.clientId === newRate.clientId &&
      normalizeSiteKey(r.siteId) === targetSite &&
      normalizeDesignationKey(r.designation) === targetDesig &&
      normalizeFatKey(r.fatOption) === targetFat &&
      !r.effectiveTo &&
      r.effectiveFrom < from
  );

  const check = checkDesignationRateOverlap(
    {
      clientId: newRate.clientId,
      siteId: newRate.siteId,
      designation: newRate.designation,
      fatOption: newRate.fatOption,
      effectiveFrom: from,
      effectiveTo: to,
    },
    existingRates,
    openPredecessor ? { ignoreOpenEndedPredecessorId: openPredecessor.id } : undefined
  );

  if (check.hasOverlap) {
    return { ok: false, error: check.message || 'Date range overlaps an existing rate.' };
  }

  const newRecord: DesignationRateRecord = {
    ...newRate,
    id: `rate-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    designation: newRate.designation.trim(),
    fatOption: newRate.fatOption || undefined,
    siteId: newRate.siteId ? newRate.siteId.trim() : undefined,
    siteName: newRate.siteId ? newRate.siteName : undefined,
    normalRateQAR: roundMoney2(newRate.normalRateQAR),
    normalOtRateQAR: roundMoney2(newRate.normalOtRateQAR),
    fridayOtRateQAR: roundMoney2(newRate.fridayOtRateQAR),
    holidayOtRateQAR: roundMoney2(newRate.holidayOtRateQAR),
    effectiveFrom: from,
    effectiveTo: to,
    createdAt: nowIso,
    createdBy: actorName,
  };

  return {
    ok: true,
    newRecord,
    closePredecessor: openPredecessor
      ? { id: openPredecessor.id, effectiveTo: addDaysISO(from, -1) }
      : undefined,
  };
}

/**
 * Resolves the approved designation rate effective on a given date for a client + optional site + designation.
 * Site-specific rate takes precedence over client-wide ("all sites") rate.
 */
export function resolveEffectiveDesignationRate(
  rates: DesignationRateRecord[],
  clientId: string,
  siteId: string | undefined,
  designation: string,
  onDate: string,
  fatOption?: FatOption
): DesignationRateRecord | null {
  const date = String(onDate || '').trim().slice(0, 10);
  const desigKey = normalizeDesignationKey(designation);
  const siteKey = normalizeSiteKey(siteId);
  const fatKey = normalizeFatKey(fatOption);
  if (!clientId || !desigKey || !date) return null;

  const matching = rates.filter(r => {
    if (r.clientId !== clientId) return false;
    if (normalizeDesignationKey(r.designation) !== desigKey) return false;
    const start = r.effectiveFrom.slice(0, 10);
    const end = (r.effectiveTo || '').slice(0, 10) || OPEN_END_DATE;
    if (date < start || date > end) return false;
    const rSite = normalizeSiteKey(r.siteId);
    return rSite === siteKey || rSite === '';
  });

  if (matching.length === 0) return null;
  // Exact FAT match beats unspecified FAT; site-specific beats all-sites; later effectiveFrom beats earlier
  matching.sort((a, b) => {
    if (fatKey) {
      const aFatExact = normalizeFatKey(a.fatOption) === fatKey ? 2 : normalizeFatKey(a.fatOption) === '' ? 1 : 0;
      const bFatExact = normalizeFatKey(b.fatOption) === fatKey ? 2 : normalizeFatKey(b.fatOption) === '' ? 1 : 0;
      if (aFatExact !== bFatExact) return bFatExact - aFatExact;
    }
    const aSpec = normalizeSiteKey(a.siteId) !== '' ? 1 : 0;
    const bSpec = normalizeSiteKey(b.siteId) !== '' ? 1 : 0;
    if (aSpec !== bSpec) return bSpec - aSpec;
    return b.effectiveFrom.localeCompare(a.effectiveFrom);
  });
  return matching[0];
}

/**
 * Finds an existing AccCustomer to link a Client to without creating duplicates.
 * Checks: explicit accCustomerId -> exact CR number -> exact normalized name.
 */
export function findMatchingAccCustomer(
  client: Pick<ClientRecord, 'accCustomerId' | 'crNumber' | 'name'>,
  customers: AccCustomer[]
): AccCustomer | null {
  if (client.accCustomerId) {
    const byId = customers.find(c => c.id === client.accCustomerId);
    if (byId) return byId;
  }
  const cleanCr = String(client.crNumber || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (cleanCr) {
    const byCr = customers.find(
      c => String(c.crNumber || '').replace(/[^a-z0-9]/gi, '').toLowerCase() === cleanCr
    );
    if (byCr) return byCr;
  }
  const normName = normalizeCompanyName(client.name);
  if (normName) {
    const byName = customers.find(c => normalizeCompanyName(c.nameEn) === normName);
    if (byName) return byName;
  }
  return null;
}

/**
 * Records a client/site transfer for an employee:
 * closes any currently open assignment(s) and opens a new assignment row.
 */
export function planEmployeeAssignmentTransfer(
  existingAssignments: EmployeeAssignmentRecord[],
  input: {
    employeeId: string;
    empNo: string;
    employeeName: string;
    clientId: string;
    clientName: string;
    siteId?: string;
    siteName?: string;
    billingDesignation?: string;
    fatOption?: FatOption;
    effectiveDate: string;
    endDate?: string;
    closeOpenPredecessor?: boolean;
    remarks?: string;
  },
  actorName: string,
  nowIso: string = new Date().toISOString()
): {
  closedUpdates: Array<{ id: string; toDate: string }>;
  newRecord: EmployeeAssignmentRecord;
} {
  const fromDate = String(input.effectiveDate || '').trim().slice(0, 10) || nowIso.slice(0, 10);
  const rawEnd = String(input.endDate || '').trim().slice(0, 10);
  const toDateValue = rawEnd && rawEnd >= fromDate ? rawEnd : undefined;
  // Ongoing transfers (no endDate) always close prior open assignments unless explicitly disabled.
  // Fixed-term project windows (with endDate) only close prior open assignments when requested.
  const shouldCloseOpen =
    input.closeOpenPredecessor !== undefined ? input.closeOpenPredecessor : !toDateValue;

  const closedUpdates = shouldCloseOpen
    ? existingAssignments
        .filter(a => a.employeeId === input.employeeId && !a.toDate && a.fromDate <= fromDate)
        .map(open => {
          const dayBefore = addDaysISO(fromDate, -1);
          const toDate = dayBefore >= open.fromDate ? dayBefore : open.fromDate;
          return { id: open.id, toDate };
        })
    : [];

  const newRecord: EmployeeAssignmentRecord = {
    id: `asgn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    employeeId: input.employeeId,
    empNo: input.empNo,
    employeeName: input.employeeName,
    clientId: input.clientId,
    clientName: input.clientName,
    siteId: input.siteId || undefined,
    siteName: input.siteName || undefined,
    billingDesignation: input.billingDesignation || undefined,
    fatOption: input.fatOption || undefined,
    fromDate,
    toDate: toDateValue,
    remarks: input.remarks || undefined,
    createdAt: nowIso,
    createdBy: actorName,
  };

  return { closedUpdates, newRecord };
}

/**
 * Resolves the employee's client/site assignment effective on a specific date.
 * When windows overlap: latest fromDate wins; on same fromDate, a bounded window (with toDate)
 * beats an open-ended record; finally latest createdAt wins.
 */
export function resolveAssignmentOnDate(
  assignments: EmployeeAssignmentRecord[],
  employeeId: string,
  onDate: string
): EmployeeAssignmentRecord | null {
  const date = String(onDate || '').trim().slice(0, 10);
  if (!employeeId || !date) return null;
  const matches = assignments.filter(a => {
    if (a.employeeId !== employeeId) return false;
    const from = a.fromDate.slice(0, 10);
    const to = (a.toDate || '').slice(0, 10) || OPEN_END_DATE;
    return date >= from && date <= to;
  });
  if (matches.length === 0) return null;
  matches.sort((a, b) => {
    const byFrom = b.fromDate.localeCompare(a.fromDate);
    if (byFrom !== 0) return byFrom;
    const aBounded = a.toDate ? 1 : 0;
    const bBounded = b.toDate ? 1 : 0;
    if (aBounded !== bBounded) return bBounded - aBounded;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
  return matches[0];
}

/**
 * Plans an employee hourly rate / basic wage history change.
 * Closes the previous open rate entry and appends a new row (never overwrites history).
 */
export function planEmployeeRateChange(
  existingHistory: EmployeeRateHistoryRecord[],
  input: {
    employeeId: string;
    empNo: string;
    employeeName: string;
    payType: EmployeePayType;
    hourlyRateQAR: number;
    basicMonthlyWageQAR: number;
    effectiveFrom: string;
    reason?: string;
  },
  actorName: string,
  nowIso: string = new Date().toISOString()
): {
  closedUpdates: Array<{ id: string; effectiveTo: string }>;
  newRecord: EmployeeRateHistoryRecord;
} {
  const effectiveFrom = String(input.effectiveFrom || '').trim().slice(0, 10) || nowIso.slice(0, 10);
  const openRows = existingHistory.filter(
    r => r.employeeId === input.employeeId && !r.effectiveTo
  );

  const closedUpdates = openRows.map(open => {
    const dayBefore = addDaysISO(effectiveFrom, -1);
    const effectiveTo = dayBefore >= open.effectiveFrom ? dayBefore : open.effectiveFrom;
    return { id: open.id, effectiveTo };
  });

  const newRecord: EmployeeRateHistoryRecord = {
    id: `erh-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    employeeId: input.employeeId,
    empNo: input.empNo,
    employeeName: input.employeeName,
    payType: input.payType || 'Hourly',
    hourlyRateQAR: roundMoney2(input.hourlyRateQAR),
    basicMonthlyWageQAR: roundMoney2(input.basicMonthlyWageQAR),
    effectiveFrom,
    reason: input.reason || undefined,
    createdAt: nowIso,
    createdBy: actorName,
  };

  return { closedUpdates, newRecord };
}

/**
 * Returns whether the given role can view client billing rates.
 * Strict salary/finance permission check.
 */
export function canRoleViewBillingRates(
  role: string | undefined | null,
  hasSalaryPermission: boolean
): boolean {
  if (hasSalaryPermission) return true;
  const r = String(role || '').trim().toLowerCase();
  return r === 'accounts' || r === 'accountant';
}
