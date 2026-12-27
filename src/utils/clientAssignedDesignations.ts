/**
 * Pure helpers to automatically detect designations assigned to a Client / Contractor
 * from the Employee Register and dated Employee Assignments, resolve their approved
 * billing rates for invoicing, and plan safe batch rate saves without overwriting history.
 */
import type { Employee } from '../types';
import type {
  ClientRecord,
  ClientSiteRecord,
  DesignationRateRecord,
  EmployeeAssignmentRecord,
} from '../types/operationsTypes';
import {
  calculateDefaultDesignationOtRates,
  normalizeCompanyName,
  planDesignationRateRevision,
  resolveEffectiveDesignationRate,
  roundMoney2,
} from './clientRegisterUtils';
import { getQatarTodayISO } from './qatarDateMoney';
import { isEmployeeActiveForDirectory } from './monthlyInvoiceEngine';

export interface AssignedDesignationSummary {
  key: string; // normalized lowercase key
  designation: string; // display label (UPPER trimmed)
  employeeCount: number;
  empIds: string[];
  empNos: string[];
  siteIds: string[];
  siteNames: string[];
  hasEmployeeRegisterSource: boolean;
  hasAssignmentSource: boolean;
  /** Currently effective approved rate matched for invoicing (null if none on asOfDate). */
  approvedRate: DesignationRateRecord | null;
  /** All historical/future rate rows recorded for this client + designation. */
  allRatesForDesignation: DesignationRateRecord[];
  /** Status for invoicing readiness. */
  status: 'Approved' | 'Pending Zero Rate' | 'Rate Missing';
}

function normalizeDesigKey(val?: string | null): string {
  return String(val || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function formatDesigDisplay(val?: string | null): string {
  return String(val || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

function isRateRecordPositive(rate: DesignationRateRecord | null): boolean {
  if (!rate) return false;
  return (
    Number(rate.normalRateQAR || 0) > 0 ||
    Number(rate.normalOtRateQAR || 0) > 0 ||
    Number(rate.fridayOtRateQAR || 0) > 0 ||
    Number(rate.holidayOtRateQAR || 0) > 0
  );
}

function matchesClient(
  recordClientId: string | undefined | null,
  recordClientName: string | undefined | null,
  client: Pick<ClientRecord, 'id' | 'name'>
): boolean {
  if (recordClientId && recordClientId === client.id) return true;
  if (!recordClientId && recordClientName) {
    return normalizeCompanyName(recordClientName) === normalizeCompanyName(client.name);
  }
  return false;
}

/**
 * Collects every unique designation assigned to a client from:
 * 1. Employee Register (`emp.clientId` / `emp.clientName`)
 * 2. Dated Employee Assignments (`asgn.clientId` / `asgn.clientName`)
 *
 * Also checks whether each designation already has an effective approved billing rate
 * on `asOfDate` so Clients/Contractors Register can highlight missing rates and invoicing
 * can always pick the approved rate cleanly.
 */
export function collectClientAssignedDesignations(params: {
  client: Pick<ClientRecord, 'id' | 'name'>;
  employees: Employee[];
  assignments?: EmployeeAssignmentRecord[];
  rates: DesignationRateRecord[];
  sites?: ClientSiteRecord[];
  asOfDate?: string;
}): AssignedDesignationSummary[] {
  const {
    client,
    employees,
    assignments = [],
    rates,
    sites = [],
    asOfDate = getQatarTodayISO(),
  } = params;

  const activeEmployees = employees.filter(isEmployeeActiveForDirectory);
  const empMap = new Map(activeEmployees.map(e => [e.id, e]));
  const siteNameById = new Map(sites.map(s => [s.id, s.name]));

  type Bucket = {
    key: string;
    designation: string;
    empIds: Set<string>;
    empNos: Set<string>;
    siteIds: Set<string>;
    siteNames: Set<string>;
    hasEmployeeRegisterSource: boolean;
    hasAssignmentSource: boolean;
  };

  const buckets = new Map<string, Bucket>();

  const addEntry = (opts: {
    designationRaw: string;
    employeeId: string;
    empNo?: string;
    siteId?: string;
    siteName?: string;
    source: 'employee' | 'assignment';
  }) => {
    const key = normalizeDesigKey(opts.designationRaw);
    if (!key) return;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        designation: formatDesigDisplay(opts.designationRaw),
        empIds: new Set(),
        empNos: new Set(),
        siteIds: new Set(),
        siteNames: new Set(),
        hasEmployeeRegisterSource: false,
        hasAssignmentSource: false,
      };
      buckets.set(key, bucket);
    }
    bucket.empIds.add(opts.employeeId);
    if (opts.empNo) bucket.empNos.add(opts.empNo);
    if (opts.siteId) {
      bucket.siteIds.add(opts.siteId);
      const resolvedName = opts.siteName || siteNameById.get(opts.siteId);
      if (resolvedName) bucket.siteNames.add(resolvedName);
    } else if (opts.siteName) {
      bucket.siteNames.add(opts.siteName);
    }
    if (opts.source === 'employee') bucket.hasEmployeeRegisterSource = true;
    else bucket.hasAssignmentSource = true;
  };

  // 1. From Employee Register (currently active employees only)
  for (const emp of activeEmployees) {
    if (!matchesClient(emp.clientId, emp.clientName, client)) continue;
    const effDesig = (emp.billingDesignation || emp.designation || '').trim();
    if (!effDesig) continue;
    addEntry({
      designationRaw: effDesig,
      employeeId: emp.id,
      empNo: emp.empNo,
      siteId: emp.siteId,
      siteName: emp.siteName,
      source: 'employee',
    });
  }

  // 2. From dated Employee Assignments (currently active employees only)
  for (const asgn of assignments) {
    if (!matchesClient(asgn.clientId, asgn.clientName, client)) continue;
    const emp = empMap.get(asgn.employeeId);
    if (!emp) continue;
    const effDesig = (asgn.billingDesignation || emp.billingDesignation || emp.designation || '').trim();
    if (!effDesig) continue;
    addEntry({
      designationRaw: effDesig,
      employeeId: asgn.employeeId,
      empNo: asgn.empNo || emp?.empNo,
      siteId: asgn.siteId,
      siteName: asgn.siteName,
      source: 'assignment',
    });
  }

  const results: AssignedDesignationSummary[] = [];
  for (const b of buckets.values()) {
    const siteIds = Array.from(b.siteIds);
    const siteNames = Array.from(b.siteNames);
    const allRatesForDesignation = rates
      .filter(r => r.clientId === client.id && normalizeDesigKey(r.designation) === b.key)
      .sort((a, bRow) => bRow.effectiveFrom.localeCompare(a.effectiveFrom));

    // Resolve approved rate: try client-wide first, or the single assigned site if all employees share one site
    const preferredSiteId = siteIds.length === 1 ? siteIds[0] : undefined;
    let approvedRate = resolveEffectiveDesignationRate(
      rates,
      client.id,
      preferredSiteId,
      b.designation,
      asOfDate
    );
    // If multiple sites exist and there's no all-sites rate, check if every assigned site has a rate
    if (!approvedRate && siteIds.length > 1) {
      const siteMatches = siteIds.map(sid =>
        resolveEffectiveDesignationRate(rates, client.id, sid, b.designation, asOfDate)
      );
      if (siteMatches.every(Boolean)) {
        approvedRate = siteMatches[0];
      }
    }

    let status: AssignedDesignationSummary['status'] = 'Rate Missing';
    if (approvedRate) {
      status = isRateRecordPositive(approvedRate) ? 'Approved' : 'Pending Zero Rate';
    }

    results.push({
      key: b.key,
      designation: b.designation,
      employeeCount: b.empIds.size,
      empIds: Array.from(b.empIds),
      empNos: Array.from(b.empNos).sort((a, c) => a.localeCompare(c)),
      siteIds,
      siteNames,
      hasEmployeeRegisterSource: b.hasEmployeeRegisterSource,
      hasAssignmentSource: b.hasAssignmentSource,
      approvedRate,
      allRatesForDesignation,
      status,
    });
  }

  // Missing rates first, then alphabetical by designation
  results.sort((a, b) => {
    const aRank = a.status === 'Approved' ? 1 : 0;
    const bRank = b.status === 'Approved' ? 1 : 0;
    if (aRank !== bRank) return aRank - bRank;
    return a.designation.localeCompare(b.designation);
  });

  return results;
}

/**
 * Merges unique designations across Client-assigned designations, Employee Register,
 * dated Employee Assignments, and the Master Designations list.
 */
export function collectAllKnownDesignations(params: {
  masterDesignations?: Array<{ title?: string }>;
  employees?: Employee[];
  assignments?: EmployeeAssignmentRecord[];
  assignedDesignations?: AssignedDesignationSummary[];
}): string[] {
  const seen = new Map<string, string>();
  const push = (raw?: string | null) => {
    const clean = String(raw || '').trim().replace(/\s+/g, ' ');
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) seen.set(key, clean.toUpperCase());
  };

  for (const a of params.assignedDesignations || []) push(a.designation);
  for (const e of params.employees || []) {
    push(e.billingDesignation);
    push(e.designation);
  }
  for (const a of params.assignments || []) push(a.billingDesignation);
  for (const m of params.masterDesignations || []) push(m.title);

  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

export interface BatchRateDraftInput {
  designation: string;
  normalRateQAR: number;
  siteId?: string;
  siteName?: string;
  normalOtRateQAR?: number;
  fridayOtRateQAR?: number;
  holidayOtRateQAR?: number;
  nightOtRateQAR?: number;
}

/**
 * Plans multiple dated approved Designation Rate rows in one safe batch.
 * Never invents rates for blank/zero entries and never overwrites rate history.
 */
export function planBatchDesignationRates(params: {
  clientId: string;
  items: BatchRateDraftInput[];
  existingRates: DesignationRateRecord[];
  effectiveFrom: string;
  approvalRef?: string;
  actorName: string;
  nowIso?: string;
}): {
  newRecords: DesignationRateRecord[];
  closePredecessors: Array<{ id: string; effectiveTo: string }>;
  errors: string[];
} {
  const {
    clientId,
    items,
    existingRates,
    effectiveFrom,
    approvalRef,
    actorName,
    nowIso = new Date().toISOString(),
  } = params;

  const workingRates = [...existingRates];
  const newRecords: DesignationRateRecord[] = [];
  const closePredecessors: Array<{ id: string; effectiveTo: string }> = [];
  const errors: string[] = [];

  for (const item of items) {
    const normal = roundMoney2(Number(item.normalRateQAR) || 0);
    if (normal <= 0) continue; // Skip blank/zero inputs; never save fake zero billing rates

    const defaults = calculateDefaultDesignationOtRates(normal);
    const plan = planDesignationRateRevision(
      {
        clientId,
        siteId: item.siteId || undefined,
        siteName: item.siteId ? item.siteName : undefined,
        designation: item.designation.trim(),
        normalRateQAR: defaults.normalRateQAR,
        normalOtRateQAR:
          item.normalOtRateQAR !== undefined && item.normalOtRateQAR > 0
            ? roundMoney2(item.normalOtRateQAR)
            : defaults.normalOtRateQAR,
        nightOtRateQAR:
          item.nightOtRateQAR !== undefined && item.nightOtRateQAR > 0
            ? roundMoney2(item.nightOtRateQAR)
            : undefined,
        fridayOtRateQAR:
          item.fridayOtRateQAR !== undefined && item.fridayOtRateQAR > 0
            ? roundMoney2(item.fridayOtRateQAR)
            : defaults.fridayOtRateQAR,
        holidayOtRateQAR:
          item.holidayOtRateQAR !== undefined && item.holidayOtRateQAR > 0
            ? roundMoney2(item.holidayOtRateQAR)
            : defaults.holidayOtRateQAR,
        effectiveFrom,
        approvalRef: approvalRef?.trim() || undefined,
        notes: 'Saved from Client / Contractor auto-detected assigned designations',
      },
      workingRates,
      actorName,
      nowIso
    );

    if (!plan.ok || !plan.newRecord) {
      errors.push(`${item.designation}: ${plan.error || 'Could not plan rate.'}`);
      continue;
    }

    if (plan.closePredecessor) {
      closePredecessors.push(plan.closePredecessor);
      const predIdx = workingRates.findIndex(r => r.id === plan.closePredecessor!.id);
      if (predIdx >= 0) {
        workingRates[predIdx] = {
          ...workingRates[predIdx],
          effectiveTo: plan.closePredecessor.effectiveTo,
        };
      }
    }
    workingRates.unshift(plan.newRecord);
    newRecords.push(plan.newRecord);
  }

  return { newRecords, closePredecessors, errors };
}
