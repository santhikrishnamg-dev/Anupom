/**
 * Pure generator for standard 8h working + 1h lunch (08:00–17:00, 9h total span = 8.00h working)
 * monthly timesheets, primarily used to clear NO_TIMESHEET / UNAPPROVED_TIMESHEET flags
 * for outside-sponsored hourly employees in one audited batch operation.
 */
import type { AttendanceRecord, CompanyProfile, Employee, LeaveRequest, PublicHoliday } from '../types';
import type {
  EmployeeAssignmentRecord,
  EmployeeRateHistoryRecord,
  TimesheetAttendanceFlag,
  TimesheetAuditEntry,
  TimesheetDailyLine,
  TimesheetRecord,
  TimesheetSettings,
} from '../types/operationsTypes';
import { isAnupomSponsor } from './eosbCalculator';
import { enumerateISODates, parseISODateParts } from './qatarDateMoney';
import {
  DEFAULT_TIMESHEET_SETTINGS,
  buildDefaultPeriodLines,
  getCalendarMonthPeriod,
  getTimesheetId,
  isTimesheetReadyForPayrollAndBilling,
  recalculateTimesheetLines,
  syncClientApprovalsMap,
} from './timesheetEngine';
import { resolveEmployeeHourlyRateOnDate } from './hourlyPayrollEngine';

export const STANDARD_SHIFT_TIME_IN = '08:00';
export const STANDARD_SHIFT_TIME_OUT = '17:00';
export const STANDARD_LUNCH_BREAK_HOURS = 1;
export const STANDARD_WORKING_HOURS = 8;

const TIME_HHMM_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export function isOutsideSponsoredEmployee(
  employee: Employee | null | undefined,
  company?: CompanyProfile | null
): boolean {
  if (!employee) return false;
  return !isAnupomSponsor(employee, company);
}

export interface GenerateStandardTimesheetsParams {
  employees: Employee[];
  company?: CompanyProfile | null;
  periodKey: string; // YYYY-MM
  existingTimesheets: TimesheetRecord[];
  assignments?: EmployeeAssignmentRecord[];
  rateHistory?: EmployeeRateHistoryRecord[];
  holidays?: PublicHoliday[];
  settings?: Partial<TimesheetSettings>;
  attendanceRecords?: AttendanceRecord[];
  leaveRequests?: LeaveRequest[];
  actorName: string;
  actorRole: string;
  /** When true (default), only targets outside-sponsored employees. */
  onlyOutsideSponsor?: boolean;
  /** Optional explicit employee ID allowlist (e.g. currently excluded employees). */
  onlyEmployeeIds?: Set<string>;
  /** ISO timestamp override for deterministic tests. */
  nowIso?: string;
}

export interface GenerateStandardTimesheetsResult {
  generated: TimesheetRecord[];
  skippedCount: number;
  missingRateEmpNos: string[];
  totalHoursGenerated: number;
}

function getApprovedLeaveDates(empId: string, leaveRequests: LeaveRequest[]): Set<string> {
  const set = new Set<string>();
  for (const lr of leaveRequests) {
    if (lr.employeeId !== empId) continue;
    if (!String(lr.status || '').toLowerCase().includes('approved')) continue;
    const start = String(lr.startDate || '').slice(0, 10);
    const end = String(lr.endDate || lr.startDate || '').slice(0, 10);
    if (!start) continue;
    for (const d of enumerateISODates(start, end)) {
      set.add(d);
    }
  }
  return set;
}

function parsePeriodKey(periodKey: string): { year: number; month: number } {
  const match = /^(\d{4})-(\d{1,2})$/.exec(String(periodKey || '').trim());
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    if (y >= 2000 && m >= 1 && m <= 12) return { year: y, month: m };
  }
  const now = new Date();
  return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
}

function makeAuditEntry(
  actorName: string,
  actorRole: string,
  summary: string,
  timestamp: string
): TimesheetAuditEntry {
  return {
    id: `tsaud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp,
    actorName,
    actorRole,
    action: 'BULK_ENTRY',
    summary,
  };
}

/**
 * Generates Contractor Approved monthly timesheets with 08:00–17:00 (9h span minus 1h lunch = 8.00h Normal)
 * on every regular working day.
 * - Fridays & Public Holidays remain 0.00h (blank) so they are never falsely billed as OT.
 * - Respects DOJ, Last Working Day, approved Leave, and Absent attendance flags.
 * - Never overwrites Locked, Invoiced, Paid, or already Contractor Approved timesheets.
 */
export function buildStandardEightPlusOneTimesheets(
  params: GenerateStandardTimesheetsParams
): GenerateStandardTimesheetsResult {
  const {
    employees,
    company,
    periodKey,
    existingTimesheets,
    assignments = [],
    rateHistory = [],
    holidays = [],
    settings,
    attendanceRecords = [],
    leaveRequests = [],
    actorName,
    actorRole,
    onlyOutsideSponsor = true,
    onlyEmployeeIds,
    nowIso,
  } = params;

  const { year, month } = parsePeriodKey(periodKey);
  const period = getCalendarMonthPeriod(year, month);
  const now = nowIso || new Date().toISOString();

  const effectiveSettings: TimesheetSettings = {
    ...DEFAULT_TIMESHEET_SETTINGS,
    ...(settings || {}),
    normalDailyHours: STANDARD_WORKING_HOURS,
    defaultBreakHours: STANDARD_LUNCH_BREAK_HOURS,
  };

  // Index attendance by employeeId__date for O(1) lookup
  const attMap = new Map<string, AttendanceRecord>();
  for (const rec of attendanceRecords) {
    if (!rec.employeeId || !rec.date) continue;
    attMap.set(`${rec.employeeId}__${String(rec.date).slice(0, 10)}`, rec);
  }

  // Index existing timesheets for this period by id and employeeId
  const existingById = new Map<string, TimesheetRecord>();
  const existingByEmpPeriod = new Map<string, TimesheetRecord>();
  for (const ts of existingTimesheets) {
    existingById.set(ts.id, ts);
    if (ts.periodKey === period.periodKey || (ts.periodStart === period.periodStart && ts.periodEnd === period.periodEnd)) {
      existingByEmpPeriod.set(ts.employeeId, ts);
    }
  }

  const generated: TimesheetRecord[] = [];
  const missingRateEmpNos: string[] = [];
  let skippedCount = 0;
  let totalHoursGenerated = 0;

  for (const emp of employees) {
    if (onlyEmployeeIds && !onlyEmployeeIds.has(emp.id)) continue;
    if (onlyOutsideSponsor && !isOutsideSponsoredEmployee(emp, company)) continue;

    const sheetId = getTimesheetId(emp.id, period.periodStart, period.periodEnd);
    const existing = existingById.get(sheetId) || existingByEmpPeriod.get(emp.id);

    // Never overwrite locked, invoiced, paid, or already contractor-approved sheets
    if (
      existing &&
      (existing.isInvoiced ||
        existing.isPaid ||
        isTimesheetReadyForPayrollAndBilling(existing.status))
    ) {
      skippedCount += 1;
      continue;
    }

    const doj = emp.doj && parseISODateParts(emp.doj) ? String(emp.doj).slice(0, 10) : '';
    const lwd =
      emp.lastWorkingDay && parseISODateParts(emp.lastWorkingDay)
        ? String(emp.lastWorkingDay).slice(0, 10)
        : '';
    const leaveDates = getApprovedLeaveDates(emp.id, leaveRequests);

    const baseLines = buildDefaultPeriodLines({
      employeeId: emp.id,
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      assignments,
      fallbackClient: {
        clientId: emp.clientId,
        clientName: emp.clientName,
        siteId: emp.siteId,
        siteName: emp.siteName,
      },
      holidays,
      defaultBreakHours: STANDARD_LUNCH_BREAK_HOURS,
      approvedLeaveDates: leaveDates,
    });

    const filledLines: TimesheetDailyLine[] = baseLines.map(line => {
      // Respect mid-month joiners / leavers
      if ((doj && line.date < doj) || (lwd && line.date > lwd)) {
        return {
          ...line,
          timeIn: '',
          timeOut: '',
          breakHours: 0,
          directEntry: false,
          directHoursEntry: 0,
          remarks: doj && line.date < doj ? 'Before joining date' : 'After last working day',
          source: 'Bulk',
        };
      }

      // Keep Fridays & Public Holidays blank (0.00h) so no false OT is generated
      if (line.dayType !== 'Regular') {
        return {
          ...line,
          timeIn: '',
          timeOut: '',
          breakHours: 0,
          directEntry: false,
          directHoursEntry: 0,
          remarks: line.dayType === 'Public Holiday' ? 'Public Holiday' : 'Friday Off',
          source: 'Bulk',
        };
      }

      const att = attMap.get(`${emp.id}__${line.date}`);
      const isLeave =
        leaveDates.has(line.date) ||
        att?.status === 'On Leave' ||
        att?.status === 'Sick Leave';
      const isAbsent = att?.status === 'Absent';

      let attendanceFlag: TimesheetAttendanceFlag = 'Work';
      if (isLeave) attendanceFlag = 'Leave';
      else if (isAbsent) attendanceFlag = 'Absent';

      if (attendanceFlag !== 'Work') {
        return {
          ...line,
          attendanceFlag,
          timeIn: '',
          timeOut: '',
          breakHours: 0,
          directEntry: false,
          directHoursEntry: 0,
          remarks: attendanceFlag === 'Leave' ? 'Leave' : 'Absent',
          source: 'Bulk',
        };
      }

      // Honor explicit attendance punch times if valid HH:mm; else apply 08:00–17:00 (1h lunch = 8h working)
      const validPunch =
        att &&
        TIME_HHMM_RE.test(String(att.checkIn || '').trim()) &&
        TIME_HHMM_RE.test(String(att.checkOut || '').trim());

      const timeIn = validPunch ? String(att!.checkIn).trim() : STANDARD_SHIFT_TIME_IN;
      const timeOut = validPunch ? String(att!.checkOut).trim() : STANDARD_SHIFT_TIME_OUT;
      const breakHours = validPunch && typeof att?.breakHours === 'number' && Number.isFinite(att.breakHours)
        ? Math.max(0, att.breakHours)
        : STANDARD_LUNCH_BREAK_HOURS;

      return {
        ...line,
        attendanceFlag: 'Work',
        timeIn,
        timeOut,
        breakHours,
        directEntry: false,
        directHoursEntry: 0,
        remarks: validPunch ? 'From attendance punch' : '8h working + 1h lunch (9h shift)',
        source: validPunch ? 'Attendance' : 'Bulk',
      };
    });

    const calc = recalculateTimesheetLines(filledLines, holidays, effectiveSettings, {
      isShiftWorker: emp.isShiftWorker,
      isRamadanEligible: false,
    });

    const clientApprovals = syncClientApprovalsMap(calc.clientSummaries, existing?.clientApprovals);
    for (const key of Object.keys(clientApprovals)) {
      clientApprovals[key] = {
        ...clientApprovals[key],
        status: 'Contractor Approved',
        approvedBy: actorName,
        approvedAt: now,
        remarks: 'Auto-approved with standard 8h + 1h lunch shift',
      };
    }

    const summaryNote = onlyOutsideSponsor
      ? 'Auto-generated 8h working + 1h lunch (08:00–17:00) timesheet for outside-sponsorship employee and marked Contractor Approved.'
      : 'Auto-generated 8h working + 1h lunch (08:00–17:00) timesheet and marked Contractor Approved.';

    const nextSheet: TimesheetRecord = {
      id: existing?.id || sheetId,
      employeeId: emp.id,
      empNo: emp.empNo,
      employeeName: emp.name,
      qid: emp.qid || '',
      designation: emp.designation || '',
      billingDesignation: emp.billingDesignation || emp.designation || '',
      payType: emp.payType || 'Hourly',
      isShiftWorker: emp.isShiftWorker,
      isRamadanEligible: false,
      periodKey: period.periodKey,
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      periodLabel: period.periodLabel,
      primaryClientId: existing?.primaryClientId || emp.clientId,
      primaryClientName: existing?.primaryClientName || emp.clientName,
      primarySiteId: existing?.primarySiteId || emp.siteId,
      primarySiteName: existing?.primarySiteName || emp.siteName,
      lines: calc.lines,
      totals: calc.totals,
      clientSummaries: calc.clientSummaries,
      clientApprovals,
      status: 'Contractor Approved',
      supervisorApprovedBy: existing?.supervisorApprovedBy || actorName,
      supervisorApprovedAt: existing?.supervisorApprovedAt || now,
      contractorApprovedBy: actorName,
      contractorApprovedAt: now,
      auditLog: [
        ...(existing?.auditLog || []),
        makeAuditEntry(actorName, actorRole, summaryNote, now),
      ],
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      updatedBy: actorName,
    };

    // Flag if employee has no hourly rate set anywhere
    const resolvedRate = resolveEmployeeHourlyRateOnDate(emp, period.periodEnd, rateHistory);
    const hasRate =
      (typeof resolvedRate === 'number' && resolvedRate > 0) ||
      (typeof emp.salaryHourlyRate === 'number' && emp.salaryHourlyRate > 0);
    if (!hasRate) {
      missingRateEmpNos.push(emp.empNo);
    }

    totalHoursGenerated += calc.totals.totalHours;
    generated.push(nextSheet);
  }

  return {
    generated,
    skippedCount,
    missingRateEmpNos,
    totalHoursGenerated: Math.round((totalHoursGenerated + 1e-9) * 100) / 100,
  };
}
