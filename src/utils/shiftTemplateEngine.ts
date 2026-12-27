/**
 * Pure Shift Template Resolution & One-Step "Apply Default Time" Engine (Task B).
 *
 * Priority order:
 *   Site > Project > Client > Location > Company Default
 *
 * Rules:
 * - Respects effectiveFrom / effectiveTo on shift templates.
 * - Respects assignment dates (fromDate..toDate), employee joining date (doj),
 *   leaving date (lastWorkingDay), approved leaves, and public holidays.
 * - Weekly off days (default Friday = 5) and public holidays are NOT filled as worked
 *   unless explicitly opted in.
 * - NEVER overwrites manual, Excel, attendance, bulk, sent, approved, locked,
 *   invoiced, or paid entries. When overwriteDrafts is true, only existing Draft
 *   lines with source === 'DefaultTemplate' or blank lines are overwritten.
 */
import type { Employee, LeaveRequest, PublicHoliday } from '../types';
import type {
  ClientSiteRecord,
  EmployeeAssignmentRecord,
  ShiftTemplateRecord,
  TimesheetAttendanceFlag,
  TimesheetAuditEntry,
  TimesheetDailyLine,
  TimesheetRecord,
  TimesheetSettings,
} from '../types/operationsTypes';
import { enumerateISODates, parseISODateParts } from './qatarDateMoney';
import { resolveAssignmentOnDate } from './clientRegisterUtils';
import {
  classifyDayType,
  DEFAULT_TIMESHEET_SETTINGS,
  formatPerformancePeriodLabel,
  getDayShortLabel,
  getTimesheetId,
  recalculateTimesheetLines,
  roundHours,
  syncClientApprovalsMap,
} from './timesheetEngine';

export interface CompanyDefaultShift {
  timeIn: string;
  timeOut: string;
  breakHours: number;
  weeklyOffDay: number; // 5 = Friday
}

export const DEFAULT_COMPANY_SHIFT: CompanyDefaultShift = {
  timeIn: '08:00',
  timeOut: '17:00',
  breakHours: 1,
  weeklyOffDay: 5,
};

export interface ResolvedShiftSpec {
  source: 'Site' | 'Project' | 'Client' | 'Location' | 'Company Default';
  templateId?: string;
  templateName: string;
  timeIn: string;
  timeOut: string;
  breakHours: number;
  weeklyOffDay: number;
}

export function getDayOfWeekUTC(isoDate: string): number {
  const p = parseISODateParts(isoDate);
  if (!p) return -1;
  return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
}

export function isTemplateEffectiveOnDate(tpl: ShiftTemplateRecord, isoDate: string): boolean {
  if (!tpl.isActive) return false;
  const d = String(isoDate || '').slice(0, 10);
  if (!d) return false;
  const from = String(tpl.effectiveFrom || '').slice(0, 10);
  const to = String(tpl.effectiveTo || '').slice(0, 10);
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

function normStr(val?: string | null): string {
  return String(val || '').trim().toLowerCase();
}

function pickLatestTemplate(candidates: ShiftTemplateRecord[]): ShiftTemplateRecord | undefined {
  if (candidates.length === 0) return undefined;
  return [...candidates].sort((a, b) => {
    const effCmp = String(b.effectiveFrom || '').localeCompare(String(a.effectiveFrom || ''));
    if (effCmp !== 0) return effCmp;
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  })[0];
}

/**
 * Resolves the effective shift template using strict precedence:
 * Site > Project > Client > Location > Company Default.
 */
export function resolveShiftTemplateForContext(params: {
  templates: ShiftTemplateRecord[];
  clientId?: string;
  projectId?: string;
  siteId?: string;
  location?: string;
  date: string;
  companyDefault?: Partial<CompanyDefaultShift>;
}): ResolvedShiftSpec {
  const active = (params.templates || []).filter(t => isTemplateEffectiveOnDate(t, params.date));

  if (params.siteId) {
    const match = pickLatestTemplate(
      active.filter(t => t.scopeType === 'Site' && t.scopeId === params.siteId)
    );
    if (match) {
      return {
        source: 'Site',
        templateId: match.id,
        templateName: match.name,
        timeIn: match.timeIn,
        timeOut: match.timeOut,
        breakHours: roundHours(match.breakHours),
        weeklyOffDay: Number.isInteger(match.weeklyOffDay) ? match.weeklyOffDay : 5,
      };
    }
  }

  if (params.projectId) {
    const match = pickLatestTemplate(
      active.filter(t => t.scopeType === 'Project' && t.scopeId === params.projectId)
    );
    if (match) {
      return {
        source: 'Project',
        templateId: match.id,
        templateName: match.name,
        timeIn: match.timeIn,
        timeOut: match.timeOut,
        breakHours: roundHours(match.breakHours),
        weeklyOffDay: Number.isInteger(match.weeklyOffDay) ? match.weeklyOffDay : 5,
      };
    }
  }

  if (params.clientId) {
    const match = pickLatestTemplate(
      active.filter(t => t.scopeType === 'Client' && t.scopeId === params.clientId)
    );
    if (match) {
      return {
        source: 'Client',
        templateId: match.id,
        templateName: match.name,
        timeIn: match.timeIn,
        timeOut: match.timeOut,
        breakHours: roundHours(match.breakHours),
        weeklyOffDay: Number.isInteger(match.weeklyOffDay) ? match.weeklyOffDay : 5,
      };
    }
  }

  const locKey = normStr(params.location);
  if (locKey) {
    const match = pickLatestTemplate(
      active.filter(t => t.scopeType === 'Location' && normStr(t.location || t.scopeName) === locKey)
    );
    if (match) {
      return {
        source: 'Location',
        templateId: match.id,
        templateName: match.name,
        timeIn: match.timeIn,
        timeOut: match.timeOut,
        breakHours: roundHours(match.breakHours),
        weeklyOffDay: Number.isInteger(match.weeklyOffDay) ? match.weeklyOffDay : 5,
      };
    }
  }

  const fallback: CompanyDefaultShift = {
    timeIn: params.companyDefault?.timeIn || DEFAULT_COMPANY_SHIFT.timeIn,
    timeOut: params.companyDefault?.timeOut || DEFAULT_COMPANY_SHIFT.timeOut,
    breakHours: roundHours(params.companyDefault?.breakHours ?? DEFAULT_COMPANY_SHIFT.breakHours),
    weeklyOffDay:
      params.companyDefault?.weeklyOffDay !== undefined
        ? params.companyDefault.weeklyOffDay
        : DEFAULT_COMPANY_SHIFT.weeklyOffDay,
  };
  return {
    source: 'Company Default',
    templateName: 'Company Default',
    timeIn: fallback.timeIn,
    timeOut: fallback.timeOut,
    breakHours: fallback.breakHours,
    weeklyOffDay: fallback.weeklyOffDay,
  };
}

export interface ApplyDefaultTimeScopeFilter {
  clientIds?: string[];
  projectIds?: string[];
  siteIds?: string[];
  locations?: string[];
}

export interface EmployeeDefaultTimePreview {
  employeeId: string;
  empNo: string;
  employeeName: string;
  clientName: string;
  siteName: string;
  location: string;
  templateSummary: string;
  daysToFill: number;
  daysSkippedOff: number;
  daysSkippedHoliday: number;
  daysSkippedLeave: number;
  daysSkippedEmploymentOrAssign: number;
  daysSkippedManualOrLocked: number;
  sheetLocked: boolean;
}

export interface ApplyDefaultTimePreviewResult {
  periodStart: string;
  periodEnd: string;
  periodKey: string;
  periodLabel: string;
  previews: EmployeeDefaultTimePreview[];
  generatedSheets: TimesheetRecord[];
  totals: {
    employeesAffected: number;
    employeesSkippedLocked: number;
    totalDaysToFill: number;
    totalHoursToAdd: number;
  };
}

function isSheetLockedForDefaultFill(sheet: TimesheetRecord | undefined): boolean {
  if (!sheet) return false;
  if (sheet.isInvoiced || sheet.isPaid) return true;
  return (
    sheet.status === 'Sent to Client' ||
    sheet.status === 'Approved for Invoicing' ||
    sheet.status === 'Contractor Approved' ||
    sheet.status === 'Locked'
  );
}

function isLineProtected(line: TimesheetDailyLine, overwriteDrafts: boolean): boolean {
  if (line.invoicedInvoiceId) return true;
  const hasEntry =
    Boolean(line.timeIn) ||
    Boolean(line.timeOut) ||
    (line.directEntry && Number(line.directHoursEntry || 0) > 0) ||
    line.attendanceFlag === 'Absent' ||
    line.attendanceFlag === 'Leave';

  if (!hasEntry) return false;

  // Manual, Excel, Attendance, Bulk entries are ALWAYS protected
  if (
    line.source === 'Manual' ||
    line.source === 'Excel' ||
    line.source === 'Attendance' ||
    line.source === 'Bulk'
  ) {
    return true;
  }

  // Only DefaultTemplate (or unsourced) lines may be overwritten when overwriteDrafts is checked
  if (!overwriteDrafts) return true;
  return false;
}

function collectApprovedLeaveMap(leaveRequests: LeaveRequest[]): Map<string, Map<string, string>> {
  const map = new Map<string, Map<string, string>>();
  for (const lr of leaveRequests || []) {
    if (!String(lr.status || '').toLowerCase().includes('approved')) continue;
    const empId = lr.employeeId;
    if (!empId) continue;
    const start = String(lr.startDate || '').slice(0, 10);
    const end = String(lr.endDate || start).slice(0, 10);
    if (!start) continue;
    const empMap = map.get(empId) || new Map<string, string>();
    const leaveLabel = String(lr.leaveType || 'Approved Leave').trim() || 'Approved Leave';
    for (const d of enumerateISODates(start, end)) {
      empMap.set(d, leaveLabel);
    }
    map.set(empId, empMap);
  }
  return map;
}

function matchesScopeFilter(
  filter: ApplyDefaultTimeScopeFilter,
  ctx: { clientId?: string; projectId?: string; siteId?: string; location?: string }
): boolean {
  const hasAny =
    (filter.clientIds && filter.clientIds.length > 0) ||
    (filter.projectIds && filter.projectIds.length > 0) ||
    (filter.siteIds && filter.siteIds.length > 0) ||
    (filter.locations && filter.locations.length > 0);
  if (!hasAny) return true;

  if (filter.siteIds && filter.siteIds.length > 0 && ctx.siteId && filter.siteIds.includes(ctx.siteId)) {
    return true;
  }
  if (
    filter.projectIds &&
    filter.projectIds.length > 0 &&
    ctx.projectId &&
    filter.projectIds.includes(ctx.projectId)
  ) {
    return true;
  }
  if (
    filter.clientIds &&
    filter.clientIds.length > 0 &&
    ctx.clientId &&
    filter.clientIds.includes(ctx.clientId)
  ) {
    return true;
  }
  if (filter.locations && filter.locations.length > 0) {
    const loc = normStr(ctx.location);
    if (loc && filter.locations.some(l => normStr(l) === loc)) {
      return true;
    }
  }
  return false;
}

function makeTemplateAudit(actorName: string, actorRole: string, summary: string): TimesheetAuditEntry {
  return {
    id: `tsaud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actorName,
    actorRole,
    action: 'BULK_ENTRY',
    summary,
  };
}

/**
 * Computes a complete non-mutating preview AND the exact TimesheetRecord[] payloads
 * ready for saveTimesheetRecordsBatch() in one click.
 */
export function previewApplyDefaultTime(params: {
  employees: Employee[];
  assignments: EmployeeAssignmentRecord[];
  sites: ClientSiteRecord[];
  existingTimesheets: TimesheetRecord[];
  templates: ShiftTemplateRecord[];
  holidays: PublicHoliday[];
  leaveRequests: LeaveRequest[];
  settings?: Partial<TimesheetSettings>;
  periodStart: string;
  periodEnd: string;
  scopeFilter: ApplyDefaultTimeScopeFilter;
  includeWeeklyOff?: boolean;
  includeHolidays?: boolean;
  overwriteDrafts?: boolean;
  actorName?: string;
  actorRole?: string;
}): ApplyDefaultTimePreviewResult {
  const settings: TimesheetSettings = { ...DEFAULT_TIMESHEET_SETTINGS, ...(params.settings || {}) };
  const companyDefault: CompanyDefaultShift = {
    timeIn: DEFAULT_COMPANY_SHIFT.timeIn,
    timeOut: DEFAULT_COMPANY_SHIFT.timeOut,
    breakHours: roundHours(settings.defaultBreakHours ?? 1),
    weeklyOffDay: DEFAULT_COMPANY_SHIFT.weeklyOffDay,
  };
  const includeWeeklyOff = Boolean(params.includeWeeklyOff);
  const includeHolidays = Boolean(params.includeHolidays);
  const overwriteDrafts = Boolean(params.overwriteDrafts);
  const actorName = params.actorName || 'System';
  const actorRole = params.actorRole || 'HR Admin';

  const periodKey = params.periodStart.slice(0, 7);
  const periodLabel = formatPerformancePeriodLabel(params.periodStart, params.periodEnd);
  const dates = enumerateISODates(params.periodStart, params.periodEnd);
  const siteById = new Map((params.sites || []).map(s => [s.id, s]));
  const existingById = new Map((params.existingTimesheets || []).map(t => [t.id, t]));
  const leaveMap = collectApprovedLeaveMap(params.leaveRequests || []);

  const previews: EmployeeDefaultTimePreview[] = [];
  const generatedSheets: TimesheetRecord[] = [];
  let employeesSkippedLocked = 0;
  let totalDaysToFill = 0;
  let totalHoursToAdd = 0;

  for (const emp of params.employees || []) {
    const empStatus = String(emp.status || 'Active').toLowerCase();
    if (empStatus === 'terminated' && !emp.lastWorkingDay) continue;

    const sheetId = getTimesheetId(emp.id, params.periodStart, params.periodEnd);
    const existingSheet = existingById.get(sheetId);
    const empLeaves = leaveMap.get(emp.id);

    const doj = String(emp.doj || '').slice(0, 10);
    const lwd = String(emp.lastWorkingDay || '').slice(0, 10);

    // Check if employee has ANY date in the period matching scopeFilter
    let matchedScopeAnyDay = false;
    let firstClientName = emp.clientName || '';
    let firstSiteName = emp.siteName || '';
    let firstLocation = '';
    const templateSourcesUsed = new Set<string>();

    const existingByDate = new Map<string, TimesheetDailyLine[]>();
    if (existingSheet) {
      for (const ln of existingSheet.lines || []) {
        const arr = existingByDate.get(ln.date) || [];
        arr.push(ln);
        existingByDate.set(ln.date, arr);
      }
    }

    const sheetLocked = isSheetLockedForDefaultFill(existingSheet);

    let daysToFill = 0;
    let daysSkippedOff = 0;
    let daysSkippedHoliday = 0;
    let daysSkippedLeave = 0;
    let daysSkippedEmploymentOrAssign = 0;
    let daysSkippedManualOrLocked = 0;

    const nextLines: TimesheetDailyLine[] = [];

    for (const date of dates) {
      const existingDayLines = existingByDate.get(date) || [];

      const activeAssign = resolveAssignmentOnDate(params.assignments || [], emp.id, date);
      const clientId = activeAssign?.clientId || emp.clientId;
      const clientName = activeAssign?.clientName || emp.clientName;
      const siteId = activeAssign?.siteId || emp.siteId;
      const siteName = activeAssign?.siteName || emp.siteName;
      const siteObj = siteId ? siteById.get(siteId) : undefined;
      const projectId = siteObj?.projectId || (emp as any).projectId;
      const location = siteObj?.location || '';

      const inScope = matchesScopeFilter(params.scopeFilter, {
        clientId,
        projectId,
        siteId,
        location,
      });

      const employed = (!doj || date >= doj) && (!lwd || date <= lwd);
      const assignmentBoundsOk =
        Boolean(activeAssign) ||
        (Boolean(emp.clientId) &&
          // If employee has explicit assignment history records, do NOT fall back outside their assignment dates
          !(params.assignments || []).some(a => a.employeeId === emp.id));

      if (!inScope) {
        if (existingDayLines.length > 0) {
          nextLines.push(...existingDayLines);
        }
        continue;
      }

      matchedScopeAnyDay = true;
      if (!firstClientName && clientName) firstClientName = clientName;
      if (!firstSiteName && siteName) firstSiteName = siteName;
      if (!firstLocation && location) firstLocation = location;

      if (sheetLocked) {
        daysSkippedManualOrLocked += 1;
        nextLines.push(...existingDayLines);
        continue;
      }

      const dayType = classifyDayType(date, params.holidays || []);
      const resolvedShift = resolveShiftTemplateForContext({
        templates: params.templates || [],
        clientId,
        projectId,
        siteId,
        location,
        date,
        companyDefault,
      });
      templateSourcesUsed.add(`${resolvedShift.templateName} (${resolvedShift.source})`);

      if (!employed || !assignmentBoundsOk) {
        daysSkippedEmploymentOrAssign += 1;
        if (existingDayLines.length > 0) nextLines.push(...existingDayLines);
        continue;
      }

      // Check existing line protections
      if (existingDayLines.length > 1) {
        // Multi-shift split day: always treat as manual & preserve
        daysSkippedManualOrLocked += 1;
        nextLines.push(...existingDayLines);
        continue;
      }
      const singleExisting = existingDayLines[0];
      if (singleExisting && isLineProtected(singleExisting, overwriteDrafts)) {
        daysSkippedManualOrLocked += 1;
        nextLines.push(singleExisting);
        continue;
      }

      const leaveLabel = empLeaves?.get(date);
      if (leaveLabel) {
        daysSkippedLeave += 1;
        nextLines.push({
          id: singleExisting?.id || `ln-${date}-1`,
          date,
          dayLabel: getDayShortLabel(date),
          dayType,
          attendanceFlag: 'Leave' as TimesheetAttendanceFlag,
          clientId,
          clientName,
          siteId,
          siteName,
          timeIn: '',
          timeOut: '',
          breakHours: 0,
          directEntry: false,
          directHoursEntry: 0,
          totalHours: 0,
          normalHours: 0,
          normalOtHours: 0,
          nightOtHours: 0,
          fridayOtHours: 0,
          holidayOtHours: 0,
          remarks: leaveLabel,
          source: 'DefaultTemplate',
        });
        continue;
      }

      if (dayType === 'Public Holiday' && !includeHolidays) {
        daysSkippedHoliday += 1;
        nextLines.push({
          id: singleExisting?.id || `ln-${date}-1`,
          date,
          dayLabel: getDayShortLabel(date),
          dayType,
          attendanceFlag: 'Work',
          clientId,
          clientName,
          siteId,
          siteName,
          timeIn: '',
          timeOut: '',
          breakHours: 0,
          directEntry: false,
          directHoursEntry: 0,
          totalHours: 0,
          normalHours: 0,
          normalOtHours: 0,
          nightOtHours: 0,
          fridayOtHours: 0,
          holidayOtHours: 0,
          remarks: 'Public Holiday',
          source: 'DefaultTemplate',
        });
        continue;
      }

      const dow = getDayOfWeekUTC(date);
      const isWeeklyOff = dow === resolvedShift.weeklyOffDay;
      if (isWeeklyOff && !includeWeeklyOff) {
        daysSkippedOff += 1;
        nextLines.push({
          id: singleExisting?.id || `ln-${date}-1`,
          date,
          dayLabel: getDayShortLabel(date),
          dayType,
          attendanceFlag: 'Work',
          clientId,
          clientName,
          siteId,
          siteName,
          timeIn: '',
          timeOut: '',
          breakHours: 0,
          directEntry: false,
          directHoursEntry: 0,
          totalHours: 0,
          normalHours: 0,
          normalOtHours: 0,
          nightOtHours: 0,
          fridayOtHours: 0,
          holidayOtHours: 0,
          remarks: '',
          source: 'DefaultTemplate',
        });
        continue;
      }

      // Fill worked shift line from resolved template
      daysToFill += 1;
      nextLines.push({
        id: singleExisting?.id || `ln-${date}-1`,
        date,
        dayLabel: getDayShortLabel(date),
        dayType,
        attendanceFlag: 'Work',
        clientId,
        clientName,
        siteId,
        siteName,
        timeIn: resolvedShift.timeIn,
        timeOut: resolvedShift.timeOut,
        breakHours: resolvedShift.breakHours,
        directEntry: false,
        directHoursEntry: 0,
        totalHours: 0,
        normalHours: 0,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        remarks: `Shift: ${resolvedShift.templateName}`,
        source: 'DefaultTemplate',
      });
    }

    if (!matchedScopeAnyDay) continue;

    previews.push({
      employeeId: emp.id,
      empNo: emp.empNo,
      employeeName: emp.name,
      clientName: firstClientName || 'Unassigned',
      siteName: firstSiteName || 'All Sites',
      location: firstLocation || '-',
      templateSummary: Array.from(templateSourcesUsed).slice(0, 2).join(', ') || 'Company Default',
      daysToFill,
      daysSkippedOff,
      daysSkippedHoliday,
      daysSkippedLeave,
      daysSkippedEmploymentOrAssign,
      daysSkippedManualOrLocked,
      sheetLocked,
    });

    if (sheetLocked) {
      employeesSkippedLocked += 1;
      continue;
    }

    if (daysToFill === 0) continue;

    // Ensure non-filled dates present on existing sheet are kept intact
    const filledDates = new Set(nextLines.map(l => l.date));
    if (existingSheet) {
      for (const ln of existingSheet.lines || []) {
        if (!filledDates.has(ln.date)) {
          nextLines.push(ln);
        }
      }
    }

    const calc = recalculateTimesheetLines(nextLines, params.holidays || [], settings, {
      isShiftWorker: emp.isShiftWorker,
      isRamadanEligible: existingSheet?.isRamadanEligible ?? true,
    });

    const primarySummary = calc.clientSummaries.find(s => s.clientId !== '__unassigned__');
    const now = new Date().toISOString();

    const record: TimesheetRecord = {
      ...(existingSheet || {
        id: sheetId,
        employeeId: emp.id,
        empNo: emp.empNo,
        employeeName: emp.name,
        qid: emp.qid || '',
        designation: emp.designation || '',
        billingDesignation: emp.billingDesignation || emp.designation || '',
        payType: emp.payType || 'Hourly',
        isShiftWorker: emp.isShiftWorker,
        isRamadanEligible: true,
        periodKey,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        periodLabel,
        status: 'Draft' as const,
        auditLog: [],
        createdAt: now,
      }),
      primaryClientId: primarySummary?.clientId || existingSheet?.primaryClientId || emp.clientId,
      primaryClientName: primarySummary?.clientName || existingSheet?.primaryClientName || emp.clientName,
      primarySiteId:
        primarySummary?.siteId && primarySummary.siteId !== '__all__'
          ? primarySummary.siteId
          : existingSheet?.primarySiteId || emp.siteId,
      primarySiteName:
        primarySummary?.siteName && primarySummary.siteName !== 'All / Unassigned Site'
          ? primarySummary.siteName
          : existingSheet?.primarySiteName || emp.siteName,
      lines: calc.lines,
      totals: calc.totals,
      clientSummaries: calc.clientSummaries,
      clientApprovals: syncClientApprovalsMap(calc.clientSummaries, existingSheet?.clientApprovals),
      auditLog: [
        ...(existingSheet?.auditLog || []),
        makeTemplateAudit(
          actorName,
          actorRole,
          `Applied default working time to ${daysToFill} day(s) (${calc.totals.totalHours.toFixed(2)}h total)`
        ),
      ],
      updatedAt: now,
      updatedBy: actorName,
    };

    const prevHours = existingSheet?.totals?.totalHours || 0;
    totalDaysToFill += daysToFill;
    totalHoursToAdd = roundHours(totalHoursToAdd + Math.max(0, calc.totals.totalHours - prevHours));
    generatedSheets.push(record);
  }

  previews.sort((a, b) => String(a.empNo).localeCompare(String(b.empNo)));

  return {
    periodStart: params.periodStart,
    periodEnd: params.periodEnd,
    periodKey,
    periodLabel,
    previews,
    generatedSheets,
    totals: {
      employeesAffected: generatedSheets.length,
      employeesSkippedLocked,
      totalDaysToFill,
      totalHoursToAdd,
    },
  };
}
