/**
 * Pure Monthly Invoice Engine (Prompt 5)
 * - Groups approved, uninvoiced timesheet lines by client > site > employee > billing designation > rate bucket.
 * - Rates come ONLY from that client's Approved Designation Rates effective on each work date (site overrides general).
 * - Never uses employee salary rate.
 * - Night OT billed at nightOtRateQAR if set, else normalOtRateQAR.
 * - Mid-period rate changes automatically split into separate rows.
 * - Missing rate => recorded in exceptions list and blocks issuing.
 * - Invoice numbers: ATC-INV-YYYYMM-0001 (unique, sequential).
 * - NO VAT line.
 */
import type { Employee } from '../types';
import type {
  ClientRecord,
  ClientSiteRecord,
  DesignationRateRecord,
  EmployeeAssignmentRecord,
  EmployeeRateHistoryRecord,
  FatOption,
  MonthlyInvoiceDesignationSubtotal,
  MonthlyInvoiceEmployeeLine,
  MonthlyInvoiceException,
  MonthlyInvoiceManualAdjustment,
  MonthlyInvoiceOtherChargeLine,
  MonthlyInvoiceRecord,
  MonthlyInvoiceSiteSubtotal,
  MonthlyInvoiceTimesheetEntry,
  OtherChargeRateRecord,
  TimesheetRecord,
} from '../types/operationsTypes';
import {
  resolveAssignmentOnDate,
  resolveEffectiveDesignationRate,
  roundMoney2,
} from './clientRegisterUtils';
import { roundHours, formatPerformancePeriodLabel } from './timesheetEngine';
import { isClientApprovedForInvoicing } from './timesheetWorkflow';
import { resolveEmployeeHourlyRateOnDate } from './hourlyPayrollEngine';
import { isOtherChargeAlreadyBilled } from './invoiceItemBuilder';
import { addDaysISO, diffDaysISO, getQatarTodayISO } from './qatarDateMoney';

/**
 * Identifies open-ended (no toDate) employee_assignments rows whose clientId disagrees
 * with the employee's current Employee Directory clientId. These happen when an employee's
 * Client was updated in Employee Directory without closing the older open assignment row.
 * Bounded Start..End windows (with toDate) and future transfers (fromDate > today) are never stale.
 */
export function isStaleOpenAssignment(
  asgn: EmployeeAssignmentRecord | null | undefined,
  emp: Employee | undefined,
  todayISO: string = getQatarTodayISO()
): boolean {
  if (!asgn || !emp) return false;
  if (asgn.toDate) return false;
  const from = String(asgn.fromDate || '').slice(0, 10);
  if (from && from > todayISO) return false;
  return (asgn.clientId || '') !== (emp.clientId || '');
}

/**
 * Returns stale open-ended assignments along with the closing toDate updates needed
 * to clean them in Firestore permanently.
 */
export function findStaleOpenEmployeeAssignments(
  assignments: EmployeeAssignmentRecord[],
  employees: Employee[],
  todayISO: string = getQatarTodayISO()
): Array<{ assignment: EmployeeAssignmentRecord; emp: Employee; closeToDate: string }> {
  const empById = new Map(employees.map(e => [e.id, e]));
  const empByNo = new Map(
    employees.filter(e => e.empNo).map(e => [String(e.empNo).trim().toLowerCase(), e])
  );
  const out: Array<{ assignment: EmployeeAssignmentRecord; emp: Employee; closeToDate: string }> = [];
  for (const a of assignments || []) {
    if (!a || a.toDate) continue;
    const emp =
      empById.get(a.employeeId) ||
      (a.empNo ? empByNo.get(String(a.empNo).trim().toLowerCase()) : undefined);
    if (!emp) continue;
    if (!isStaleOpenAssignment(a, emp, todayISO)) continue;
    const dayBefore = addDaysISO(todayISO, -1);
    const from = String(a.fromDate || '').slice(0, 10);
    const closeToDate = from && dayBefore >= from ? dayBefore : from || todayISO;
    out.push({ assignment: a, emp, closeToDate });
  }
  return out;
}

/**
 * Returns true only for live, non-deleted, non-settled active workforce records
 * (Active, Probation, On Leave) — matching Employee Directory's default Active view.
 */
export function isEmployeeActiveForDirectory(emp: Employee | null | undefined): boolean {
  if (!emp) return false;
  if ((emp as any)._deleted === true) return false;
  if (emp.is_active === false) return false;
  if (emp.eosbSettled === true) return false;
  const st = String(emp.status || 'Active').trim().toLowerCase();
  if (
    st === 'inactive' ||
    st === 'terminated' ||
    st === 'resigned' ||
    st === 'separated' ||
    st === 'archived' ||
    st === 'deleted'
  ) {
    return false;
  }
  return st === 'active' || st === 'probation' || st === 'on leave' || st === '';
}

/**
 * Returns true if an employee is eligible for invoicing during [periodStart, periodEnd]:
 * - Deleted/missing employees are NEVER eligible (even if old timesheets remain in Firestore).
 * - Active workforce employees are eligible.
 * - Inactive/Terminated/Resigned/Separated/Settled employees are eligible ONLY when
 *   lastWorkingDay falls on or after periodStart (for final prorated exit invoicing).
 */
export function isEmployeeEligibleForInvoicing(
  emp: Employee | null | undefined,
  periodStart: string,
  periodEnd: string
): boolean {
  if (!emp) return false;
  if ((emp as any)._deleted === true) return false;
  if (isEmployeeActiveForDirectory(emp)) return true;
  const lwd = emp.lastWorkingDay ? String(emp.lastWorkingDay).slice(0, 10) : '';
  if (!lwd) return false;
  return lwd >= periodStart && lwd <= '9999-12-31' && periodEnd >= periodStart;
}

/**
 * Finds uninvoiced, unpaid timesheet documents whose employee no longer exists
 * in Employee Directory (deleted employees) so Admins can permanently remove them.
 * Already invoiced/paid timesheets are never flagged for deletion.
 */
export function findOrphanTimesheets(
  timesheets: TimesheetRecord[],
  employees: Employee[]
): TimesheetRecord[] {
  const liveEmployees = (employees || []).filter(e => e && (e as any)._deleted !== true);
  const empById = new Set(liveEmployees.map(e => e.id));
  const empByNo = new Set(
    liveEmployees
      .filter(e => e.empNo)
      .map(e => String(e.empNo).trim().toLowerCase())
  );
  return (timesheets || []).filter(ts => {
    if (!ts) return false;
    if (ts.isInvoiced || ts.isPaid) return false;
    if ((ts.lines || []).some(l => Boolean(l.invoicedInvoiceId))) return false;
    const hasId = Boolean(ts.employeeId && empById.has(ts.employeeId));
    const hasNo = Boolean(ts.empNo && empByNo.has(String(ts.empNo).trim().toLowerCase()));
    return !hasId && !hasNo;
  });
}

export function addDaysToIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d + Math.max(0, Math.round(days))));
  return dt.toISOString().slice(0, 10);
}

/**
 * Generates the next unique sequential invoice number: ATC-INV-YYYYMM-0001
 */
export function generateNextInvoiceNumber(
  existingInvoices: Array<{ invoiceNo?: string }>,
  periodKeyYYYYMM: string
): string {
  const compactPeriod = periodKeyYYYYMM.replace(/[^0-9]/g, '').slice(0, 6);
  const prefix = `ATC-INV-${compactPeriod}-`;
  let maxSeq = 0;
  for (const inv of existingInvoices) {
    const no = String(inv.invoiceNo || '').trim().toUpperCase();
    if (no.startsWith(prefix)) {
      const n = parseInt(no.slice(prefix.length), 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export function generateNextCreditNoteNumber(
  existingCreditNotes: Array<{ creditNoteNo?: string }>,
  periodKeyYYYYMM: string
): string {
  const compactPeriod = periodKeyYYYYMM.replace(/[^0-9]/g, '').slice(0, 6);
  const prefix = `ATC-CN-${compactPeriod}-`;
  let maxSeq = 0;
  for (const cn of existingCreditNotes) {
    const no = String(cn.creditNoteNo || '').trim().toUpperCase();
    if (no.startsWith(prefix)) {
      const n = parseInt(no.slice(prefix.length), 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export function recalculateInvoiceTotals(params: {
  lines: MonthlyInvoiceEmployeeLine[];
  otherChargeLines?: MonthlyInvoiceOtherChargeLine[];
  manualAdjustments: MonthlyInvoiceManualAdjustment[];
  retentionPercent?: number;
  retentionDeductionQAR?: number;
  advanceDeductionQAR?: number;
  amountPaidQAR?: number;
  creditedAmountQAR?: number;
}): {
  siteSubtotals: MonthlyInvoiceSiteSubtotal[];
  designationSubtotals: MonthlyInvoiceDesignationSubtotal[];
  subtotalOtherChargesQAR: number;
  subtotalLinesQAR: number;
  adjustmentsNetQAR: number;
  grossTotalQAR: number;
  retentionDeductionQAR: number;
  advanceDeductionQAR: number;
  netReceivableQAR: number;
  balanceDueQAR: number;
  estimatedWageCostQAR: number;
} {
  const siteMap = new Map<string, MonthlyInvoiceSiteSubtotal>();
  const desigMap = new Map<string, { sub: MonthlyInvoiceDesignationSubtotal; emps: Set<string> }>();
  let subtotalLinesQAR = 0;
  let subtotalOtherChargesQAR = 0;
  let estimatedWageCostQAR = 0;

  for (const line of params.lines) {
    subtotalLinesQAR = roundMoney2(subtotalLinesQAR + line.lineTotalQAR);
    estimatedWageCostQAR = roundMoney2(estimatedWageCostQAR + (line.estimatedWageCostQAR || 0));

    const sKey = line.siteId || '__general__';
    const existingSite = siteMap.get(sKey);
    if (existingSite) {
      existingSite.totalHours = roundHours(existingSite.totalHours + line.totalHours);
      existingSite.amountQAR = roundMoney2(existingSite.amountQAR + line.lineTotalQAR);
    } else {
      siteMap.set(sKey, {
        siteId: sKey,
        siteName: line.siteName || 'General Site',
        totalHours: line.totalHours,
        amountQAR: line.lineTotalQAR,
      });
    }

    const dKey = (line.billingDesignation || 'UNASSIGNED').toUpperCase();
    const existingD = desigMap.get(dKey);
    if (existingD) {
      existingD.emps.add(line.employeeId);
      existingD.sub.employeeCount = existingD.emps.size;
      existingD.sub.normalHours = roundHours(existingD.sub.normalHours + line.normalHours);
      existingD.sub.normalOtHours = roundHours(existingD.sub.normalOtHours + line.normalOtHours);
      existingD.sub.nightOtHours = roundHours(existingD.sub.nightOtHours + line.nightOtHours);
      existingD.sub.fridayOtHours = roundHours(existingD.sub.fridayOtHours + line.fridayOtHours);
      existingD.sub.holidayOtHours = roundHours(existingD.sub.holidayOtHours + line.holidayOtHours);
      existingD.sub.totalHours = roundHours(existingD.sub.totalHours + line.totalHours);
      existingD.sub.amountQAR = roundMoney2(existingD.sub.amountQAR + line.lineTotalQAR);
    } else {
      const emps = new Set<string>([line.employeeId]);
      desigMap.set(dKey, {
        emps,
        sub: {
          billingDesignation: dKey,
          employeeCount: 1,
          normalHours: line.normalHours,
          normalOtHours: line.normalOtHours,
          nightOtHours: line.nightOtHours,
          fridayOtHours: line.fridayOtHours,
          holidayOtHours: line.holidayOtHours,
          totalHours: line.totalHours,
          amountQAR: line.lineTotalQAR,
        },
      });
    }
  }

  for (const oc of params.otherChargeLines || []) {
    const ocAmt = roundMoney2(Math.max(0, Number(oc.amountQAR) || 0));
    subtotalOtherChargesQAR = roundMoney2(subtotalOtherChargesQAR + ocAmt);
  }

  let adjustmentsNetQAR = 0;
  for (const adj of params.manualAdjustments) {
    const amt = roundMoney2(Math.max(0, Number(adj.amountQAR) || 0));
    adjustmentsNetQAR = roundMoney2(
      adjustmentsNetQAR + (adj.type === 'Addition' ? amt : -amt)
    );
  }

  const grossTotalQAR = roundMoney2(
    Math.max(0, subtotalLinesQAR + subtotalOtherChargesQAR + adjustmentsNetQAR)
  );
  const retentionDeductionQAR =
    params.retentionPercent !== undefined && params.retentionPercent > 0
      ? roundMoney2(grossTotalQAR * (params.retentionPercent / 100))
      : roundMoney2(Math.max(0, Number(params.retentionDeductionQAR) || 0));
  const advanceDeductionQAR = roundMoney2(Math.max(0, Number(params.advanceDeductionQAR) || 0));
  const netReceivableQAR = roundMoney2(
    Math.max(0, grossTotalQAR - retentionDeductionQAR - advanceDeductionQAR)
  );
  const amountPaidQAR = roundMoney2(Math.max(0, Number(params.amountPaidQAR) || 0));
  const creditedAmountQAR = roundMoney2(Math.max(0, Number(params.creditedAmountQAR) || 0));
  const balanceDueQAR = roundMoney2(Math.max(0, netReceivableQAR - amountPaidQAR - creditedAmountQAR));

  return {
    siteSubtotals: Array.from(siteMap.values()).sort((a, b) => a.siteName.localeCompare(b.siteName)),
    designationSubtotals: Array.from(desigMap.values())
      .map(d => d.sub)
      .sort((a, b) => a.billingDesignation.localeCompare(b.billingDesignation)),
    subtotalOtherChargesQAR,
    subtotalLinesQAR,
    adjustmentsNetQAR,
    grossTotalQAR,
    retentionDeductionQAR,
    advanceDeductionQAR,
    netReceivableQAR,
    balanceDueQAR,
    estimatedWageCostQAR,
  };
}

export interface BuildMonthlyInvoicesParams {
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  clientId?: string; // blank = all clients
  siteId?: string; // blank = all sites
  invoiceDate: string;
  timesheets: TimesheetRecord[];
  clients: ClientRecord[];
  sites?: ClientSiteRecord[];
  designationRates: DesignationRateRecord[];
  otherCharges?: OtherChargeRateRecord[];
  employees: Employee[];
  employeeAssignments?: EmployeeAssignmentRecord[];
  employeeRateHistory: EmployeeRateHistoryRecord[];
  existingInvoices: MonthlyInvoiceRecord[];
  /** When true, creates one consolidated invoice per (client + project/site + month). Defaults false for backwards compatibility. */
  groupByClientAndSite?: boolean;
  /** 'approved_only' (default) enforces per-client approval; 'live_attendance' allows preparing Draft invoices anytime from synced attendance & draft timesheets. */
  sourceMode?: 'approved_only' | 'live_attendance';
  actorName: string;
  actorRole: string;
}

/**
 * Checks whether an active (non-Draft, non-Cancelled) invoice has already been issued
 * for the same Client + Period (and Site when groupByClientAndSite / siteId is specified).
 */
export function findDuplicateIssuedInvoice(params: {
  clientId: string;
  siteId?: string;
  periodKey: string;
  existingInvoices: MonthlyInvoiceRecord[];
  excludeInvoiceId?: string;
}): MonthlyInvoiceRecord | null {
  const targetClient = (params.clientId || '').trim();
  const targetSite = (params.siteId || '').trim();
  const normSite = targetSite && targetSite !== '__general__' ? targetSite : '';
  if (!targetClient || !params.periodKey) return null;

  for (const inv of params.existingInvoices || []) {
    if (!inv) continue;
    if (params.excludeInvoiceId && inv.id === params.excludeInvoiceId) continue;
    if (inv.status === 'Draft' || inv.status === 'Approved' || inv.status === 'Cancelled') continue;
    if (inv.periodKey !== params.periodKey) continue;
    if (inv.clientId !== targetClient) continue;

    const invSite = inv.siteFilterId && inv.siteFilterId !== '__general__' ? inv.siteFilterId : '';
    if (!normSite || !invSite || invSite === normSite) {
      return inv;
    }
  }
  return null;
}

function normalizeDesigKey(val?: string | null): string {
  return String(val || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function isPositiveRate(rate: DesignationRateRecord | null | undefined): rate is DesignationRateRecord {
  if (!rate) return false;
  return (
    Number(rate.normalRateQAR || 0) > 0 ||
    Number(rate.normalOtRateQAR || 0) > 0 ||
    Number(rate.fridayOtRateQAR || 0) > 0 ||
    Number(rate.holidayOtRateQAR || 0) > 0
  );
}

/**
 * Resolves the approved designation rate for a client invoice line:
 * 1) Strict match: client + (site or All Sites) + designation + effective on date (FAT aware).
 * 2) Alternate registered designation match (if employee's Employee Directory designation differs).
 * 3) Same-client unique positive rate fallback (if client has approved rate for that designation
 *    effective on date under a single site ID after employee moved sites — never crosses clients).
 * Also returns an actionable hint if a rate exists with a later effectiveFrom or conflicting sites.
 */
function resolveInvoiceDesignationRate(params: {
  designationRates: DesignationRateRecord[];
  clientId: string;
  siteId?: string;
  billingDesignation: string;
  fallbackDesignations?: string[];
  onDate: string;
  fatOption?: FatOption;
  siteMap: Map<string, ClientSiteRecord>;
}): { rateRec: DesignationRateRecord | null; matchedDesignation: string; hint?: string } {
  const {
    designationRates,
    clientId,
    siteId,
    billingDesignation,
    fallbackDesignations = [],
    onDate,
    fatOption,
    siteMap,
  } = params;

  const candidates = Array.from(
    new Set(
      [billingDesignation, ...fallbackDesignations]
        .map(d => String(d || '').trim().toUpperCase())
        .filter(Boolean)
    )
  );

  // 1 & 2: strict effective rate lookup (site-specific > all-sites, FAT exact > unspecified)
  for (const desig of candidates) {
    const strict = resolveEffectiveDesignationRate(
      designationRates,
      clientId,
      siteId || undefined,
      desig,
      onDate,
      fatOption
    );
    if (strict) {
      return { rateRec: strict, matchedDesignation: desig };
    }
  }

  // 3: Same-client positive rate effective on onDate for that exact designation (handles site move
  // when rate was originally pinned to an older site on the same client). Never guess if conflicting.
  for (const desig of candidates) {
    const desigKey = normalizeDesigKey(desig);
    const sameClientOnDate = designationRates.filter(r => {
      if (r.clientId !== clientId) return false;
      if (normalizeDesigKey(r.designation) !== desigKey) return false;
      if (!isPositiveRate(r)) return false;
      const start = String(r.effectiveFrom || '').slice(0, 10);
      const end = String(r.effectiveTo || '').slice(0, 10) || '9999-12-31';
      return onDate >= start && onDate <= end;
    });

    if (sameClientOnDate.length > 0) {
      // Check whether all matching rates share the same pricing tuple (or there is exactly 1)
      const uniquePriceKeys = new Set(
        sameClientOnDate.map(r =>
          [
            roundMoney2(r.normalRateQAR),
            roundMoney2(r.normalOtRateQAR),
            roundMoney2(r.nightOtRateQAR || 0),
            roundMoney2(r.fridayOtRateQAR),
            roundMoney2(r.holidayOtRateQAR),
          ].join('|')
        )
      );
      if (uniquePriceKeys.size === 1) {
        return { rateRec: sameClientOnDate[0], matchedDesignation: desig };
      }
      const siteNames = sameClientOnDate
        .map(r => r.siteName || (r.siteId ? siteMap.get(r.siteId)?.name || r.siteId : 'All Sites'))
        .join(', ');
      return {
        rateRec: null,
        matchedDesignation: desig,
        hint: `Multiple site rates exist for "${desig}" (${siteNames}) under this client — assign the matching site or add an All Sites rate in Client Register.`,
      };
    }
  }

  // 4: Diagnostic hint when a rate exists for the same client+designation but starts later
  const primaryKey = normalizeDesigKey(billingDesignation);
  const laterRate = designationRates
    .filter(
      r =>
        r.clientId === clientId &&
        normalizeDesigKey(r.designation) === primaryKey &&
        isPositiveRate(r) &&
        String(r.effectiveFrom || '').slice(0, 10) > onDate
    )
    .sort((a, b) => String(a.effectiveFrom || '').localeCompare(String(b.effectiveFrom || '')))[0];

  if (laterRate) {
    return {
      rateRec: null,
      matchedDesignation: billingDesignation,
      hint: `Approved rate for "${billingDesignation}" starts on ${laterRate.effectiveFrom} — update Effective From in Client Register to cover ${onDate}.`,
    };
  }

  return { rateRec: null, matchedDesignation: billingDesignation };
}

/**
 * Builds draft Monthly Invoice previews from live Attendance/Timesheets (live_attendance)
 * or strictly approved, uninvoiced timesheet lines (approved_only).
 * Never mixes employee salary rates into billing rates and never allows duplicate issued invoices.
 */
export function buildMonthlyInvoiceDrafts(params: BuildMonthlyInvoicesParams): {
  drafts: MonthlyInvoiceRecord[];
  exceptions: MonthlyInvoiceException[];
} {
  const {
    periodStart,
    periodEnd,
    clientId: filterClientId,
    siteId: filterSiteId,
    invoiceDate,
    timesheets,
    clients,
    sites = [],
    designationRates,
    otherCharges = [],
    employees,
    employeeAssignments = [],
    employeeRateHistory,
    existingInvoices,
    groupByClientAndSite = false,
    sourceMode = 'approved_only',
    actorName,
    actorRole,
  } = params;

  const clientMap = new Map(clients.map(c => [c.id, c]));
  const siteMap = new Map(sites.map(s => [s.id, s]));
  const liveEmployees = (employees || []).filter(e => e && (e as any)._deleted !== true);
  const empMap = new Map(liveEmployees.map(e => [e.id, e]));
  const empByNoMap = new Map(
    liveEmployees.filter(e => e.empNo).map(e => [String(e.empNo).trim().toLowerCase(), e])
  );
  const todayISO = getQatarTodayISO();
  const periodKey = periodStart.slice(0, 7);
  const periodLabel = formatPerformancePeriodLabel(periodStart, periodEnd);

  // Per-bucket accumulator (clientId OR clientId__siteId)
  const bucketMeta = new Map<string, { clientId: string; siteId?: string; siteName?: string }>();
  const linesByBucket = new Map<string, Map<string, MonthlyInvoiceEmployeeLine>>();
  const attachedTsByBucket = new Map<string, MonthlyInvoiceTimesheetEntry[]>();
  const exceptionsByBucket = new Map<string, MonthlyInvoiceException[]>();
  const allExceptions: MonthlyInvoiceException[] = [];

  // Also index already-billed (employeeId | date) keys from ALL issued/paid invoices
  // so live Attendance & Clock hours can never be billed twice even if unsaved originally.
  const billedEmpDateKeys = new Map<string, string>();
  for (const inv of existingInvoices || []) {
    if (inv.status === 'Draft' || inv.status === 'Approved' || inv.status === 'Cancelled') continue;
    if (inv.periodKey !== periodKey) continue;
    for (const invLine of inv.lines || []) {
      for (const ref of invLine.sourceRefs || []) {
        if (invLine.employeeId && ref.date) {
          billedEmpDateKeys.set(`${invLine.employeeId}|${ref.date}`, inv.invoiceNo);
        }
      }
    }
  }

  const getBucketKey = (cId: string, sId?: string) =>
    groupByClientAndSite ? `${cId}__${sId || '__general__'}` : cId;

  for (const ts of timesheets) {
    // Never bill from browser-only unsynced records
    if (ts.syncStatus === 'unsynced') continue;
    const emp =
      empMap.get(ts.employeeId) ||
      (ts.empNo ? empByNoMap.get(String(ts.empNo).trim().toLowerCase()) : undefined);
    // Permanently exclude deleted/orphan employees (even if old timesheets remain in Firestore)
    // and inactive/exited employees with no lastWorkingDay covering this period.
    if (!emp) continue;
    if (!isEmployeeEligibleForInvoicing(emp, periodStart, periodEnd)) continue;
    const empLwd =
      !isEmployeeActiveForDirectory(emp) && emp.lastWorkingDay
        ? String(emp.lastWorkingDay).slice(0, 10)
        : '';
    // Prefer current Employee Directory billingDesignation over stale timesheet header
    const defaultBillingDesignation = (
      emp?.billingDesignation ||
      ts.billingDesignation ||
      emp?.designation ||
      ts.designation ||
      ''
    )
      .trim()
      .toUpperCase();

    // Detect genuine multi-client split sheets (more than 1 distinct client across worked lines)
    const distinctLineClients = new Set(
      (ts.lines || [])
        .filter(l => l.attendanceFlag === 'Work' && Boolean(l.clientId))
        .map(l => l.clientId as string)
    );
    const isMultiClientSheet = distinctLineClients.size > 1;

    for (const line of ts.lines || []) {
      if (line.attendanceFlag !== 'Work') continue;
      if (line.date < periodStart || line.date > periodEnd) continue;
      if (empLwd && line.date > empLwd) continue;
      if (line.invoicedInvoiceId) continue; // Already locked by an issued invoice!
      if (billedEmpDateKeys.has(`${ts.employeeId}|${line.date}`)) continue; // Already billed on an issued invoice!

      const totalHrs = roundHours(
        (line.normalHours || 0) +
          (line.normalOtHours || 0) +
          (line.nightOtHours || 0) +
          (line.fridayOtHours || 0) +
          (line.holidayOtHours || 0)
      );
      if (totalHrs <= 0) continue;

      const rawDatedAssignment = resolveAssignmentOnDate(
        employeeAssignments,
        emp?.id || ts.employeeId,
        line.date
      );
      // Ignore stale open-ended assignment rows (no toDate) that contradict Employee Directory.
      // Real bounded Start..End windows (with toDate) and future transfers are always honored.
      const datedAssignment = isStaleOpenAssignment(rawDatedAssignment, emp, todayISO)
        ? null
        : rawDatedAssignment;
      const isExplicitLineClient =
        isMultiClientSheet ||
        Boolean(line.invoicedInvoiceId);
      const lineLockedToOtherClient =
        Boolean(line.clientId) &&
        line.clientId !== emp?.clientId &&
        isClientApprovedForInvoicing(ts, line.clientId);

      // Strict 4-tier client/site resolution:
      // 1) Valid dated project assignment (bounded Start..End window, future transfer, or matching ongoing).
      // 2) Explicit multi-client split or already-approved/invoiced line for another client.
      // 3) Employee Directory registered client (unassigned employees are NEVER billed under a stale Client-1 sheet!).
      // 4) Orphan timesheet without an Employee Directory record (legacy fallback).
      let cId = '';
      let sId = '';
      let sourceKind: 'assignment' | 'line' | 'directory' = 'directory';

      if (datedAssignment?.clientId) {
        cId = datedAssignment.clientId;
        sId =
          datedAssignment.siteId ||
          (datedAssignment.clientId === emp?.clientId ? emp?.siteId || '' : '') ||
          (datedAssignment.clientId === line.clientId ? line.siteId || '' : '') ||
          (datedAssignment.clientId === ts.primaryClientId ? ts.primarySiteId || '' : '');
        sourceKind = 'assignment';
      } else if (isExplicitLineClient || lineLockedToOtherClient) {
        cId = line.clientId || emp?.clientId || ts.primaryClientId || '';
        sId = line.siteId || (cId === emp?.clientId ? emp?.siteId || '' : '') || (cId === ts.primaryClientId ? ts.primarySiteId || '' : '');
        sourceKind = 'line';
      } else if (emp) {
        if (!emp.clientId) continue; // Unassigned / Office / Pool — never bill under stale timesheet client!
        cId = emp.clientId;
        sId = emp.siteId || (line.clientId === emp.clientId ? line.siteId || '' : '') || (ts.primaryClientId === emp.clientId ? ts.primarySiteId || '' : '');
        sourceKind = 'directory';
      } else {
        cId = line.clientId || ts.primaryClientId || '';
        sId = line.siteId || ts.primarySiteId || '';
        sourceKind = 'line';
      }

      if (!cId) continue;
      if (filterClientId && cId !== filterClientId) continue;

      // Strictly per-client gate in final billing mode; in live_attendance mode draft preparation is allowed anytime
      if (sourceMode !== 'live_attendance' && !isClientApprovedForInvoicing(ts, cId)) continue;

      if (filterSiteId && sId !== filterSiteId) continue;

      const billingDesignation = (
        (sourceKind === 'assignment' ? datedAssignment?.billingDesignation : '') ||
        defaultBillingDesignation
      )
        .trim()
        .toUpperCase();

      const fatOption: FatOption | undefined =
        (sourceKind === 'assignment' ? datedAssignment?.fatOption : undefined) ||
        emp?.fatOption ||
        datedAssignment?.fatOption ||
        undefined;

      const client = clientMap.get(cId);
      const siteRec = sId ? siteMap.get(sId) : undefined;
      const clientName =
        client?.name ||
        (sourceKind === 'assignment' ? datedAssignment?.clientName : '') ||
        (sourceKind === 'directory' ? emp?.clientName : '') ||
        line.clientName ||
        ts.primaryClientName ||
        'Unknown Client';
      const siteName =
        siteRec?.name ||
        (sourceKind === 'assignment' ? datedAssignment?.siteName : '') ||
        (sourceKind === 'directory' ? emp?.siteName : '') ||
        (line.clientId === cId ? line.siteName : '') ||
        (ts.primaryClientId === cId ? ts.primarySiteName : '') ||
        'General Site';

      const bKey = getBucketKey(cId, sId || undefined);
      if (!bucketMeta.has(bKey)) {
        bucketMeta.set(bKey, {
          clientId: cId,
          siteId: groupByClientAndSite ? sId || '__general__' : filterSiteId || undefined,
          siteName: groupByClientAndSite ? siteName : undefined,
        });
      }

      // Automatically pick client's Approved Designation Rate from Client Register
      const resolvedRate = resolveInvoiceDesignationRate({
        designationRates,
        clientId: cId,
        siteId: sId || undefined,
        billingDesignation,
        fallbackDesignations: [
          emp?.billingDesignation || '',
          emp?.designation || '',
          ts.billingDesignation || '',
          ts.designation || '',
        ],
        onDate: line.date,
        fatOption,
        siteMap,
      });
      const rateRec = resolvedRate.rateRec;
      const effectiveDesig = resolvedRate.matchedDesignation || billingDesignation;

      const hasPositiveRate = isPositiveRate(rateRec);

      if (!rateRec || !hasPositiveRate) {
        const exc: MonthlyInvoiceException = {
          clientId: cId,
          clientName,
          siteId: sId || '__general__',
          siteName,
          employeeId: ts.employeeId,
          empNo: ts.empNo,
          employeeName: ts.employeeName,
          billingDesignation: effectiveDesig,
          date: line.date,
          timesheetId: ts.id,
          lineId: line.id,
          message:
            resolvedRate.hint ||
            (!rateRec
              ? `Missing approved billing rate for "${effectiveDesig}"${fatOption ? ` (${fatOption})` : ''} (${siteName}) on ${line.date}.`
              : `Approved billing rate for "${effectiveDesig}" (${siteName}) on ${line.date} is QAR 0.00.`),
        };
        allExceptions.push(exc);
        const cExcs = exceptionsByBucket.get(bKey) || [];
        cExcs.push(exc);
        exceptionsByBucket.set(bKey, cExcs);
        continue;
      }

      const resolvedFat: FatOption | undefined = rateRec.fatOption || fatOption;
      const normalRate = roundMoney2(rateRec.normalRateQAR);
      const normalOtRate = roundMoney2(rateRec.normalOtRateQAR);
      const nightOtRate = roundMoney2(
        rateRec.nightOtRateQAR && rateRec.nightOtRateQAR > 0 ? rateRec.nightOtRateQAR : normalOtRate
      );
      const fridayOtRate = roundMoney2(rateRec.fridayOtRateQAR);
      const holidayOtRate = roundMoney2(rateRec.holidayOtRateQAR);

      // Group key includes rateRec.id so mid-period rate changes or FAT changes automatically create separate rows
      const rowKey = `${sId || '__general__'}__${ts.employeeId}__${billingDesignation}__${resolvedFat || 'none'}__${rateRec.id}`;
      let cLines = linesByBucket.get(bKey);
      if (!cLines) {
        cLines = new Map();
        linesByBucket.set(bKey, cLines);
      }

      const nH = roundHours(line.normalHours || 0);
      const noH = roundHours(line.normalOtHours || 0);
      const niH = roundHours(line.nightOtHours || 0);
      const fH = roundHours(line.fridayOtHours || 0);
      const hH = roundHours(line.holidayOtHours || 0);

      const nAmt = roundMoney2(nH * normalRate);
      const noAmt = roundMoney2(noH * normalOtRate);
      const niAmt = roundMoney2(niH * nightOtRate);
      const fAmt = roundMoney2(fH * fridayOtRate);
      const hAmt = roundMoney2(hH * holidayOtRate);
      const lineTotal = roundMoney2(nAmt + noAmt + niAmt + fAmt + hAmt);

      // Compute internal hourly wage cost for margin dashboard (finance roles only)
      const empWageRate =
        (emp
          ? resolveEmployeeHourlyRateOnDate(emp, line.date, employeeRateHistory)
          : null) || 0;
      const wageCost = roundMoney2(
        nH * empWageRate +
          noH * empWageRate * 1.25 +
          niH * empWageRate * 1.5 +
          fH * empWageRate * 1.5 +
          hH * empWageRate * 1.5
      );

      const existing = cLines.get(rowKey);
      if (existing) {
        existing.normalHours = roundHours(existing.normalHours + nH);
        existing.normalAmountQAR = roundMoney2(existing.normalAmountQAR + nAmt);
        existing.normalOtHours = roundHours(existing.normalOtHours + noH);
        existing.normalOtAmountQAR = roundMoney2(existing.normalOtAmountQAR + noAmt);
        existing.nightOtHours = roundHours(existing.nightOtHours + niH);
        existing.nightOtAmountQAR = roundMoney2(existing.nightOtAmountQAR + niAmt);
        existing.fridayOtHours = roundHours(existing.fridayOtHours + fH);
        existing.fridayOtAmountQAR = roundMoney2(existing.fridayOtAmountQAR + fAmt);
        existing.holidayOtHours = roundHours(existing.holidayOtHours + hH);
        existing.holidayOtAmountQAR = roundMoney2(existing.holidayOtAmountQAR + hAmt);
        existing.totalHours = roundHours(existing.totalHours + totalHrs);
        existing.lineTotalQAR = roundMoney2(existing.lineTotalQAR + lineTotal);
        existing.estimatedWageCostQAR = roundMoney2(existing.estimatedWageCostQAR + wageCost);
        existing.sourceRefs.push({ timesheetId: ts.id, lineId: line.id, date: line.date });
      } else {
        cLines.set(rowKey, {
          id: `invl_${rowKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60)}`,
          siteId: sId || '__general__',
          siteName,
          employeeId: ts.employeeId,
          empNo: ts.empNo,
          employeeName: ts.employeeName,
          qid: ts.qid || emp?.qid || '',
          billingDesignation,
          fatOption: resolvedFat,
          rateEffectiveFrom: rateRec.effectiveFrom,
          rateEffectiveTo: rateRec.effectiveTo,
          rateRevisionLabel: `${rateRec.effectiveFrom}${rateRec.effectiveTo ? ` to ${rateRec.effectiveTo}` : '+'}`,
          normalHours: nH,
          normalRateQAR: normalRate,
          normalAmountQAR: nAmt,
          normalOtHours: noH,
          normalOtRateQAR: normalOtRate,
          normalOtAmountQAR: noAmt,
          nightOtHours: niH,
          nightOtRateQAR: nightOtRate,
          nightOtAmountQAR: niAmt,
          fridayOtHours: fH,
          fridayOtRateQAR: fridayOtRate,
          fridayOtAmountQAR: fAmt,
          holidayOtHours: hH,
          holidayOtRateQAR: holidayOtRate,
          holidayOtAmountQAR: hAmt,
          totalHours: totalHrs,
          lineTotalQAR: lineTotal,
          sourceRefs: [{ timesheetId: ts.id, lineId: line.id, date: line.date }],
          estimatedWageCostQAR: wageCost,
        });
      }

      // Attach exact daily working-hour entry strictly for this client/project invoice
      const bucketTs = attachedTsByBucket.get(bKey) || [];
      bucketTs.push({
        employeeId: ts.employeeId,
        empNo: ts.empNo,
        employeeName: ts.employeeName,
        qid: ts.qid || emp?.qid || undefined,
        billingDesignation: effectiveDesig || billingDesignation,
        siteId: sId || '__general__',
        siteName,
        date: line.date,
        dayLabel: line.dayLabel || '',
        dayType: line.dayType,
        normalHours: nH,
        normalOtHours: noH,
        nightOtHours: niH,
        fridayOtHours: fH,
        holidayOtHours: hH,
        totalHours: totalHrs,
        remarks: line.remarks || undefined,
      });
      attachedTsByBucket.set(bKey, bucketTs);
    }
  }

  // Group eligible Other Charges for periodKey (skipping already-billed items!)
  const otherChargesByBucket = new Map<string, MonthlyInvoiceOtherChargeLine[]>();
  for (const oc of otherCharges) {
    if (oc.billingPeriodKey !== periodKey) continue;
    if (filterClientId && oc.clientId !== filterClientId) continue;
    if (filterSiteId && oc.siteId && oc.siteId !== filterSiteId) continue;

    const dup = isOtherChargeAlreadyBilled(oc, periodKey, existingInvoices);
    if (dup.billed) continue;

    const bKey = getBucketKey(oc.clientId, oc.siteId || filterSiteId || undefined);
    if (!bucketMeta.has(bKey)) {
      const siteRec = oc.siteId ? siteMap.get(oc.siteId) : undefined;
      bucketMeta.set(bKey, {
        clientId: oc.clientId,
        siteId: groupByClientAndSite ? oc.siteId || '__general__' : filterSiteId || undefined,
        siteName: siteRec?.name || oc.siteName,
      });
    }
    const list = otherChargesByBucket.get(bKey) || [];
    const qty = roundMoney2(oc.quantity);
    const rate = roundMoney2(oc.unitRateQAR);
    list.push({
      id: `ocl_${oc.id}`,
      otherChargeId: oc.id,
      siteId: oc.siteId,
      siteName: oc.siteName || (oc.siteId ? siteMap.get(oc.siteId)?.name : undefined),
      description: oc.description,
      unit: oc.unit,
      quantity: qty,
      unitRateQAR: rate,
      amountQAR: roundMoney2(qty * rate),
      billingPeriodKey: oc.billingPeriodKey,
    });
    otherChargesByBucket.set(bKey, list);
  }

  const bucketKeys = new Set<string>([
    ...Array.from(linesByBucket.keys()),
    ...Array.from(exceptionsByBucket.keys()),
    ...Array.from(otherChargesByBucket.keys()),
  ]);

  const runningList: Array<{ invoiceNo?: string }> = [...existingInvoices];
  const now = new Date().toISOString();
  const drafts: MonthlyInvoiceRecord[] = [];

  for (const bKey of Array.from(bucketKeys).sort()) {
    const meta = bucketMeta.get(bKey) || { clientId: bKey };
    const cId = meta.clientId;
    const dupIssued = findDuplicateIssuedInvoice({
      clientId: cId,
      siteId: groupByClientAndSite ? meta.siteId : filterSiteId || undefined,
      periodKey,
      existingInvoices,
    });
    if (dupIssued) {
      // Never generate a duplicate draft invoice for an already-issued Client + Period (+ Site)
      continue;
    }
    const client = clientMap.get(cId);
    const lines = Array.from(linesByBucket.get(bKey)?.values() || []).sort((a, b) =>
      a.siteName.localeCompare(b.siteName) ||
      a.employeeName.localeCompare(b.employeeName) ||
      a.billingDesignation.localeCompare(b.billingDesignation) ||
      String(a.rateEffectiveFrom || '').localeCompare(String(b.rateEffectiveFrom || ''))
    );
    const ocLines = otherChargesByBucket.get(bKey) || [];
    const clientExceptions = exceptionsByBucket.get(bKey) || [];
    const invoiceNo = generateNextInvoiceNumber(runningList, periodKey);
    runningList.push({ invoiceNo });

    const paymentTermsDays = client?.paymentTermsDays ?? 30;
    const dueDate = addDaysToIso(invoiceDate, paymentTermsDays);
    const totals = recalculateInvoiceTotals({
      lines,
      otherChargeLines: ocLines,
      manualAdjustments: [],
      retentionDeductionQAR: 0,
      advanceDeductionQAR: 0,
    });

    const targetSiteId =
      groupByClientAndSite && meta.siteId && meta.siteId !== '__general__'
        ? meta.siteId
        : filterSiteId || (totals.siteSubtotals.length === 1 && totals.siteSubtotals[0].siteId !== '__general__' ? totals.siteSubtotals[0].siteId : undefined);
    const siteObj = targetSiteId ? siteMap.get(targetSiteId) : undefined;
    const projectName =
      siteObj?.name ||
      meta.siteName ||
      (totals.siteSubtotals.length === 1 ? totals.siteSubtotals[0].siteName : undefined);
    const projectCode = siteObj?.projectCode || siteObj?.code || undefined;
    const poFromSite = siteObj?.contractPoRef || undefined;
    const poFromCharge = otherCharges.find(oc => ocLines.some(l => l.otherChargeId === oc.id) && oc.poRef)?.poRef;

    drafts.push({
      id: `minv_${invoiceNo.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      invoiceNo,
      clientId: cId,
      clientName: client?.name || clientExceptions[0]?.clientName || 'Client',
      clientCode: client?.code,
      clientCrNumber: client?.crNumber,
      clientAddress: client?.billingAddress,
      clientContactPerson: client?.contactPerson,
      accCustomerId: client?.accCustomerId,
      siteFilterId: targetSiteId || undefined,
      siteFilterName: siteObj?.name || meta.siteName || undefined,
      projectName,
      projectCode,
      clientPoRef: poFromSite || poFromCharge || undefined,
      periodKey,
      periodStart,
      periodEnd,
      periodLabel,
      invoiceDate,
      dueDate,
      paymentTermsDays,
      lines,
      attachedTimesheetEntries: (attachedTsByBucket.get(bKey) || []).sort((a, b) =>
        a.employeeName.localeCompare(b.employeeName) ||
        a.empNo.localeCompare(b.empNo) ||
        a.date.localeCompare(b.date) ||
        a.siteName.localeCompare(b.siteName)
      ),
      otherChargeLines: ocLines,
      subtotalOtherChargesQAR: totals.subtotalOtherChargesQAR,
      siteSubtotals: totals.siteSubtotals,
      designationSubtotals: totals.designationSubtotals,
      manualAdjustments: [],
      subtotalLinesQAR: totals.subtotalLinesQAR,
      adjustmentsNetQAR: 0,
      grossTotalQAR: totals.grossTotalQAR,
      retentionDeductionQAR: 0,
      advanceDeductionQAR: 0,
      netReceivableQAR: totals.netReceivableQAR,
      amountPaidQAR: 0,
      creditedAmountQAR: 0,
      balanceDueQAR: totals.balanceDueQAR,
      estimatedWageCostQAR: totals.estimatedWageCostQAR,
      exceptions: clientExceptions,
      status: 'Draft',
      auditLog: [
        {
          id: `aud_${Date.now().toString(36)}_${drafts.length}`,
          timestamp: now,
          actorName,
          actorRole,
          action: 'CREATED',
          summary: `Generated draft invoice ${invoiceNo} for ${periodLabel} (${lines.length} manpower line(s), ${ocLines.length} other charge(s), ${clientExceptions.length} exception(s)).`,
        },
      ],
      createdAt: now,
      createdBy: actorName,
      updatedAt: now,
      updatedBy: actorName,
    });
  }

  return { drafts, exceptions: allExceptions };
}

export interface InvoiceDashboardMetrics {
  totalBilledQAR: number;
  totalOutstandingQAR: number;
  totalPaidQAR: number;
  totalCreditedQAR: number;
  totalWageCostQAR: number;
  totalMarginQAR: number;
  marginPercent: number;
  uninvoicedApprovedHours: number;
  byClient: Array<{
    clientId: string;
    clientName: string;
    billedQAR: number;
    outstandingQAR: number;
    wageCostQAR: number;
    marginQAR: number;
    invoiceCount: number;
  }>;
  bySite: Array<{
    siteId: string;
    siteName: string;
    clientName: string;
    hours: number;
    billedQAR: number;
  }>;
}

export function computeInvoiceDashboardMetrics(params: {
  invoices: MonthlyInvoiceRecord[];
  timesheets: TimesheetRecord[];
  employees?: Employee[];
  periodKey?: string;
}): InvoiceDashboardMetrics {
  const activeInvoices = params.invoices.filter(
    i => i.status !== 'Cancelled' && (!params.periodKey || i.periodKey === params.periodKey)
  );

  let totalBilledQAR = 0;
  let totalOutstandingQAR = 0;
  let totalPaidQAR = 0;
  let totalCreditedQAR = 0;
  let totalWageCostQAR = 0;

  const clientAgg = new Map<
    string,
    {
      clientId: string;
      clientName: string;
      billedQAR: number;
      outstandingQAR: number;
      wageCostQAR: number;
      marginQAR: number;
      invoiceCount: number;
    }
  >();
  const siteAgg = new Map<
    string,
    { siteId: string; siteName: string; clientName: string; hours: number; billedQAR: number }
  >();

  for (const inv of activeInvoices) {
    if (inv.status === 'Draft') continue;
    totalBilledQAR = roundMoney2(totalBilledQAR + inv.grossTotalQAR);
    totalOutstandingQAR = roundMoney2(totalOutstandingQAR + inv.balanceDueQAR);
    totalPaidQAR = roundMoney2(totalPaidQAR + inv.amountPaidQAR);
    totalCreditedQAR = roundMoney2(totalCreditedQAR + inv.creditedAmountQAR);
    totalWageCostQAR = roundMoney2(totalWageCostQAR + (inv.estimatedWageCostQAR || 0));

    const c = clientAgg.get(inv.clientId) || {
      clientId: inv.clientId,
      clientName: inv.clientName,
      billedQAR: 0,
      outstandingQAR: 0,
      wageCostQAR: 0,
      marginQAR: 0,
      invoiceCount: 0,
    };
    c.billedQAR = roundMoney2(c.billedQAR + inv.grossTotalQAR);
    c.outstandingQAR = roundMoney2(c.outstandingQAR + inv.balanceDueQAR);
    c.wageCostQAR = roundMoney2(c.wageCostQAR + (inv.estimatedWageCostQAR || 0));
    c.marginQAR = roundMoney2(c.billedQAR - c.wageCostQAR);
    c.invoiceCount += 1;
    clientAgg.set(inv.clientId, c);

    for (const s of inv.siteSubtotals || []) {
      const sk = `${inv.clientId}__${s.siteId}`;
      const agg = siteAgg.get(sk) || {
        siteId: s.siteId,
        siteName: s.siteName,
        clientName: inv.clientName,
        hours: 0,
        billedQAR: 0,
      };
      agg.hours = roundHours(agg.hours + s.totalHours);
      agg.billedQAR = roundMoney2(agg.billedQAR + s.amountQAR);
      siteAgg.set(sk, agg);
    }
  }

  let uninvoicedApprovedHours = 0;
  const activeEmpIds = params.employees
    ? new Set(params.employees.filter(e => e && (e as any)._deleted !== true).map(e => e.id))
    : null;
  const activeEmpNos = params.employees
    ? new Set(
        params.employees
          .filter(e => e && (e as any)._deleted !== true && e.empNo)
          .map(e => String(e.empNo).trim().toLowerCase())
      )
    : null;
  for (const ts of params.timesheets) {
    if (ts.syncStatus === 'unsynced') continue;
    if (activeEmpIds && activeEmpNos) {
      const matched =
        activeEmpIds.has(ts.employeeId) ||
        Boolean(ts.empNo && activeEmpNos.has(String(ts.empNo).trim().toLowerCase()));
      if (!matched) continue;
    }
    if (params.periodKey && ts.periodKey !== params.periodKey) continue;
    for (const l of ts.lines || []) {
      if (l.attendanceFlag !== 'Work' || l.invoicedInvoiceId) continue;
      const cId = l.clientId || ts.primaryClientId || '';
      if (!cId || !isClientApprovedForInvoicing(ts, cId)) continue;
      uninvoicedApprovedHours = roundHours(
        uninvoicedApprovedHours +
          (l.normalHours || 0) +
          (l.normalOtHours || 0) +
          (l.nightOtHours || 0) +
          (l.fridayOtHours || 0) +
          (l.holidayOtHours || 0)
      );
    }
  }

  const totalMarginQAR = roundMoney2(totalBilledQAR - totalWageCostQAR);
  const marginPercent =
    totalBilledQAR > 0 ? roundMoney2((totalMarginQAR / totalBilledQAR) * 100) : 0;

  return {
    totalBilledQAR,
    totalOutstandingQAR,
    totalPaidQAR,
    totalCreditedQAR,
    totalWageCostQAR,
    totalMarginQAR,
    marginPercent,
    uninvoicedApprovedHours,
    byClient: Array.from(clientAgg.values()).sort((a, b) => b.billedQAR - a.billedQAR),
    bySite: Array.from(siteAgg.values()).sort((a, b) => b.billedQAR - a.billedQAR),
  };
}

export type InvoiceAlertState = 'paid' | 'cancelled' | 'draft' | 'overdue' | 'due_soon' | 'current';

export interface InvoiceTrackerItem {
  invoice: MonthlyInvoiceRecord;
  issueDate: string;
  dueDate: string;
  valueQAR: number;
  paidQAR: number;
  balanceDueQAR: number;
  daysUntilDue: number | null; // negative when overdue
  daysOverdue: number; // 0 if not overdue
  isOverdue: boolean;
  isDueSoon: boolean; // due within 0..7 days
  alertState: InvoiceAlertState;
  ageingBucket: 'paid' | 'cancelled' | 'draft' | 'current' | 'd1_30' | 'd31_60' | 'd61_90' | 'd90Plus';
}

export interface InvoiceTrackerSummary {
  todayISO: string;
  totalCount: number;
  totalValueQAR: number;
  totalPaidQAR: number;
  totalBalanceDueQAR: number;
  overdueCount: number;
  overdueAmountQAR: number;
  maxDaysOverdue: number;
  dueSoonCount: number;
  dueSoonAmountQAR: number;
  draftCount: number;
  draftAmountQAR: number;
  paidCount: number;
  cancelledCount: number;
  ageing: {
    current: { count: number; amountQAR: number };
    d1_30: { count: number; amountQAR: number };
    d31_60: { count: number; amountQAR: number };
    d61_90: { count: number; amountQAR: number };
    d90Plus: { count: number; amountQAR: number };
  };
  items: InvoiceTrackerItem[];
}

export function computeInvoiceTrackerSummary(params: {
  invoices: MonthlyInvoiceRecord[];
  todayISO?: string;
  periodKey?: string;
  clientId?: string;
  dueSoonDays?: number;
}): InvoiceTrackerSummary {
  const todayISO = params.todayISO || getQatarTodayISO();
  const dueSoonDays = params.dueSoonDays ?? 7;

  const filtered = (params.invoices || []).filter(inv => {
    if (params.periodKey && inv.periodKey !== params.periodKey) return false;
    if (params.clientId && inv.clientId !== params.clientId) return false;
    return true;
  });

  const ageing = {
    current: { count: 0, amountQAR: 0 },
    d1_30: { count: 0, amountQAR: 0 },
    d31_60: { count: 0, amountQAR: 0 },
    d61_90: { count: 0, amountQAR: 0 },
    d90Plus: { count: 0, amountQAR: 0 },
  };

  let totalValueQAR = 0;
  let totalPaidQAR = 0;
  let totalBalanceDueQAR = 0;
  let overdueCount = 0;
  let overdueAmountQAR = 0;
  let maxDaysOverdue = 0;
  let dueSoonCount = 0;
  let dueSoonAmountQAR = 0;
  let draftCount = 0;
  let draftAmountQAR = 0;
  let paidCount = 0;
  let cancelledCount = 0;

  const items: InvoiceTrackerItem[] = filtered.map(inv => {
    const valueQAR = roundMoney2(inv.grossTotalQAR || 0);
    const paidQAR = roundMoney2(inv.amountPaidQAR || 0);
    const balanceDueQAR = roundMoney2(inv.balanceDueQAR ?? Math.max(0, valueQAR - paidQAR));
    const issueDate = inv.invoiceDate || '';
    const dueDate = inv.dueDate || '';
    const hasOpenBalance = balanceDueQAR > 0.005;

    let alertState: InvoiceAlertState = 'current';
    let ageingBucket: InvoiceTrackerItem['ageingBucket'] = 'current';
    let daysUntilDue: number | null = dueDate ? diffDaysISO(todayISO, dueDate) : null;
    let daysOverdue = 0;
    let isOverdue = false;
    let isDueSoon = false;

    if (inv.status === 'Cancelled') {
      alertState = 'cancelled';
      ageingBucket = 'cancelled';
      cancelledCount += 1;
    } else if (inv.status === 'Draft') {
      alertState = 'draft';
      ageingBucket = 'draft';
      draftCount += 1;
      draftAmountQAR = roundMoney2(draftAmountQAR + valueQAR);
    } else if (inv.status === 'Paid' || !hasOpenBalance) {
      alertState = 'paid';
      ageingBucket = 'paid';
      paidCount += 1;
      totalValueQAR = roundMoney2(totalValueQAR + valueQAR);
      totalPaidQAR = roundMoney2(totalPaidQAR + paidQAR);
    } else {
      totalValueQAR = roundMoney2(totalValueQAR + valueQAR);
      totalPaidQAR = roundMoney2(totalPaidQAR + paidQAR);
      totalBalanceDueQAR = roundMoney2(totalBalanceDueQAR + balanceDueQAR);

      if (daysUntilDue !== null && daysUntilDue < 0) {
        isOverdue = true;
        daysOverdue = Math.abs(daysUntilDue);
        alertState = 'overdue';
        overdueCount += 1;
        overdueAmountQAR = roundMoney2(overdueAmountQAR + balanceDueQAR);
        if (daysOverdue > maxDaysOverdue) maxDaysOverdue = daysOverdue;

        if (daysOverdue <= 30) {
          ageingBucket = 'd1_30';
          ageing.d1_30.count += 1;
          ageing.d1_30.amountQAR = roundMoney2(ageing.d1_30.amountQAR + balanceDueQAR);
        } else if (daysOverdue <= 60) {
          ageingBucket = 'd31_60';
          ageing.d31_60.count += 1;
          ageing.d31_60.amountQAR = roundMoney2(ageing.d31_60.amountQAR + balanceDueQAR);
        } else if (daysOverdue <= 90) {
          ageingBucket = 'd61_90';
          ageing.d61_90.count += 1;
          ageing.d61_90.amountQAR = roundMoney2(ageing.d61_90.amountQAR + balanceDueQAR);
        } else {
          ageingBucket = 'd90Plus';
          ageing.d90Plus.count += 1;
          ageing.d90Plus.amountQAR = roundMoney2(ageing.d90Plus.amountQAR + balanceDueQAR);
        }
      } else {
        ageingBucket = 'current';
        ageing.current.count += 1;
        ageing.current.amountQAR = roundMoney2(ageing.current.amountQAR + balanceDueQAR);

        if (daysUntilDue !== null && daysUntilDue >= 0 && daysUntilDue <= dueSoonDays) {
          isDueSoon = true;
          alertState = 'due_soon';
          dueSoonCount += 1;
          dueSoonAmountQAR = roundMoney2(dueSoonAmountQAR + balanceDueQAR);
        } else {
          alertState = 'current';
        }
      }
    }

    return {
      invoice: inv,
      issueDate,
      dueDate,
      valueQAR,
      paidQAR,
      balanceDueQAR,
      daysUntilDue,
      daysOverdue,
      isOverdue,
      isDueSoon,
      alertState,
      ageingBucket,
    };
  });

  // Sort: overdue (most overdue first), due soon, current, draft, paid, cancelled
  const priority: Record<InvoiceAlertState, number> = {
    overdue: 0,
    due_soon: 1,
    current: 2,
    draft: 3,
    paid: 4,
    cancelled: 5,
  };
  items.sort((a, b) => {
    const pa = priority[a.alertState] - priority[b.alertState];
    if (pa !== 0) return pa;
    if (a.isOverdue && b.isOverdue && a.daysOverdue !== b.daysOverdue) {
      return b.daysOverdue - a.daysOverdue;
    }
    return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
  });

  return {
    todayISO,
    totalCount: filtered.length,
    totalValueQAR,
    totalPaidQAR,
    totalBalanceDueQAR,
    overdueCount,
    overdueAmountQAR,
    maxDaysOverdue,
    dueSoonCount,
    dueSoonAmountQAR,
    draftCount,
    draftAmountQAR,
    paidCount,
    cancelledCount,
    ageing,
    items,
  };
}

export interface AttachedEmployeeTimesheetGroup {
  employeeId: string;
  empNo: string;
  employeeName: string;
  qid?: string;
  billingDesignation: string;
  siteNames: string[];
  workedDays: number;
  normalHours: number;
  normalOtHours: number;
  nightOtHours: number;
  fridayOtHours: number;
  holidayOtHours: number;
  totalHours: number;
  entries: MonthlyInvoiceTimesheetEntry[];
}

/**
 * Groups an invoice's client/project-filtered daily timesheet entries per employee.
 * Strictly uses `invoice.attachedTimesheetEntries` so only dates & hours billed on this
 * particular client/project invoice are shown.
 */
export function buildAttachedTimesheetGroups(
  invoice: MonthlyInvoiceRecord
): AttachedEmployeeTimesheetGroup[] {
  const entries = invoice.attachedTimesheetEntries || [];
  if (!entries.length) return [];

  const map = new Map<string, AttachedEmployeeTimesheetGroup>();
  for (const e of entries) {
    const key = e.employeeId || e.empNo;
    let g = map.get(key);
    if (!g) {
      g = {
        employeeId: e.employeeId,
        empNo: e.empNo,
        employeeName: e.employeeName,
        qid: e.qid,
        billingDesignation: e.billingDesignation,
        siteNames: [],
        workedDays: 0,
        normalHours: 0,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        totalHours: 0,
        entries: [],
      };
      map.set(key, g);
    }
    if (e.siteName && !g.siteNames.includes(e.siteName)) g.siteNames.push(e.siteName);
    g.entries.push(e);
    g.normalHours = roundHours(g.normalHours + (e.normalHours || 0));
    g.normalOtHours = roundHours(g.normalOtHours + (e.normalOtHours || 0));
    g.nightOtHours = roundHours(g.nightOtHours + (e.nightOtHours || 0));
    g.fridayOtHours = roundHours(g.fridayOtHours + (e.fridayOtHours || 0));
    g.holidayOtHours = roundHours(g.holidayOtHours + (e.holidayOtHours || 0));
    g.totalHours = roundHours(g.totalHours + (e.totalHours || 0));
  }

  return Array.from(map.values())
    .map(g => {
      g.entries.sort((a, b) => a.date.localeCompare(b.date) || a.siteName.localeCompare(b.siteName));
      g.workedDays = new Set(g.entries.map(x => x.date)).size;
      return g;
    })
    .sort((a, b) => a.employeeName.localeCompare(b.employeeName) || a.empNo.localeCompare(b.empNo));
}
