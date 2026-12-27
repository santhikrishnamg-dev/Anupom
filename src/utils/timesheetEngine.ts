/**
 * Pure Timesheet Calculation, Validation, Multi-Client Split & Approval Engine.
 * All hours are strictly stored and returned to 2 decimal places.
 * Timezone: Asia/Qatar (calendar math uses pure YYYY-MM-DD UTC-safe helpers).
 */
import type { PublicHoliday } from '../types';
import type {
  EmployeeAssignmentRecord,
  TimesheetAttendanceFlag,
  TimesheetClientApproval,
  TimesheetClientSummary,
  TimesheetDailyLine,
  TimesheetDayType,
  TimesheetRecord,
  TimesheetSettings,
  TimesheetStatus,
  TimesheetTotals,
} from '../types/operationsTypes';
import {
  daysInCalendarMonth,
  enumerateISODates,
  formatISODateParts,
  parseISODateParts,
} from './qatarDateMoney';
import { resolveAssignmentOnDate } from './clientRegisterUtils';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const DEFAULT_TIMESHEET_SETTINGS: TimesheetSettings = {
  id: 'default',
  normalDailyHours: 8,
  ramadanDailyHours: 6,
  ramadanStartDate: '',
  ramadanEndDate: '',
  nightOtStartHour: 21, // 9:00 PM
  nightOtEndHour: 3, // 3:00 AM
  dailyWarningHours: 10,
  normalOtMultiplier: 1.25,
  nightOtMultiplier: 1.5,
  fridayOtMultiplier: 1.5,
  holidayOtMultiplier: 1.5,
  defaultBreakHours: 1,
  defaultPeriodStartDay: 1,
  updatedAt: '',
  updatedBy: '',
};

/** Exact 2-decimal rounding for hours. */
export function roundHours(value: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const scaled = Math.round((Math.abs(n) + 1e-9) * 100) / 100;
  return n < 0 ? -scaled : scaled;
}

export function formatPeriodDisplayDate(isoDate: string): string {
  const p = parseISODateParts(isoDate);
  if (!p) return isoDate;
  return `${p.day} ${MONTH_SHORT[p.month - 1]} ${p.year}`;
}

export function formatPerformancePeriodLabel(periodStart: string, periodEnd: string): string {
  return `${formatPeriodDisplayDate(periodStart)} to ${formatPeriodDisplayDate(periodEnd)}`;
}

export function getCalendarMonthPeriod(year: number, month1Based: number): {
  periodKey: string;
  periodStart: string;
  periodEnd: string;
  periodLabel: string;
} {
  const totalDays = daysInCalendarMonth(year, month1Based);
  const periodStart = formatISODateParts(year, month1Based, 1);
  const periodEnd = formatISODateParts(year, month1Based, totalDays);
  const periodKey = `${String(year).padStart(4, '0')}-${String(month1Based).padStart(2, '0')}`;
  return {
    periodKey,
    periodStart,
    periodEnd,
    periodLabel: formatPerformancePeriodLabel(periodStart, periodEnd),
  };
}

export function getTimesheetId(employeeId: string, periodStart: string, periodEnd: string): string {
  const safeEmp = String(employeeId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${safeEmp}__${periodStart}__${periodEnd}`;
}

/** Parses "HH:mm" into minutes since midnight (0..1439). Returns null if invalid. */
export function parseTimeToMinutes(hhmm?: string | null): number | null {
  if (!hhmm) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm).trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function getDayShortLabel(isoDate: string): string {
  const p = parseISODateParts(isoDate);
  if (!p) return '';
  const dow = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  return DAY_SHORT[dow] || '';
}

export function isFridayISO(isoDate: string): boolean {
  const p = parseISODateParts(isoDate);
  if (!p) return false;
  return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() === 5;
}

export function isPublicHolidayISO(isoDate: string, holidays: PublicHoliday[]): boolean {
  const d = String(isoDate || '').slice(0, 10);
  if (!d) return false;
  return (holidays || []).some(h => {
    const start = String(h.startDate || '').slice(0, 10);
    const end = String(h.endDate || h.startDate || '').slice(0, 10);
    return start && d >= start && d <= end;
  });
}

export function classifyDayType(isoDate: string, holidays: PublicHoliday[]): TimesheetDayType {
  // Public holiday takes priority even if it falls on a Friday!
  if (isPublicHolidayISO(isoDate, holidays)) return 'Public Holiday';
  if (isFridayISO(isoDate)) return 'Friday';
  return 'Regular';
}

export function isDateInRamadanWindow(
  isoDate: string,
  settings: TimesheetSettings,
  isRamadanEligible?: boolean
): boolean {
  if (!isRamadanEligible) return false;
  const d = String(isoDate || '').slice(0, 10);
  const start = String(settings.ramadanStartDate || '').trim().slice(0, 10);
  const end = String(settings.ramadanEndDate || '').trim().slice(0, 10);
  if (!start || !end) return false;
  return d >= start && d <= end;
}

/**
 * Returns shift start/end in absolute minutes from 00:00 of the line's date.
 * Handles shifts crossing midnight (timeOut <= timeIn => adds 1440).
 */
export function resolveLineInterval(line: Pick<TimesheetDailyLine, 'timeIn' | 'timeOut'>): {
  startMin: number;
  endMin: number;
  crossesMidnight: boolean;
} | null {
  const startMin = parseTimeToMinutes(line.timeIn);
  const rawEnd = parseTimeToMinutes(line.timeOut);
  if (startMin === null || rawEnd === null) return null;
  if (rawEnd <= startMin) {
    return { startMin, endMin: rawEnd + 1440, crossesMidnight: true };
  }
  return { startMin, endMin: rawEnd, crossesMidnight: false };
}

/**
 * Computes raw total hours for a single daily line:
 * - Absent / Leave => 0
 * - Direct entry => directHoursEntry (clamped >= 0)
 * - Time In / Time Out => (Out - In) - Break (supports crossing midnight!)
 */
export function computeRawLineTotalHours(
  line: Pick<
    TimesheetDailyLine,
    'attendanceFlag' | 'directEntry' | 'directHoursEntry' | 'timeIn' | 'timeOut' | 'breakHours'
  >
): { totalHours: number; crossesMidnight: boolean } {
  if (line.attendanceFlag === 'Absent' || line.attendanceFlag === 'Leave') {
    return { totalHours: 0, crossesMidnight: false };
  }
  if (line.directEntry) {
    return { totalHours: roundHours(Math.max(0, Number(line.directHoursEntry || 0))), crossesMidnight: false };
  }
  const interval = resolveLineInterval(line);
  if (!interval) return { totalHours: 0, crossesMidnight: false };
  const brk = Math.max(0, Number(line.breakHours || 0));
  const rawHours = (interval.endMin - interval.startMin) / 60 - brk;
  return {
    totalHours: roundHours(Math.max(0, rawHours)),
    crossesMidnight: interval.crossesMidnight,
  };
}

/**
 * Computes how many minutes of [intervalStart, intervalEnd) fall inside the night window
 * (default 21:00 to 03:00, repeating across consecutive days for midnight-crossing shifts).
 */
export function overlapWithNightWindowMinutes(
  intervalStart: number,
  intervalEnd: number,
  nightStartHour: number = 21,
  nightEndHour: number = 3
): number {
  if (intervalEnd <= intervalStart) return 0;
  const ns = Math.max(0, Math.min(23, Math.trunc(nightStartHour))) * 60;
  const ne = Math.max(0, Math.min(23, Math.trunc(nightEndHour))) * 60;
  let totalOverlap = 0;

  // Check night windows for days -1, 0, +1 (covers any shift spanning up to 48h)
  const windows: Array<[number, number]> = [];
  for (const dayOffset of [-1, 0, 1]) {
    const base = dayOffset * 1440;
    if (ns > ne) {
      // Crosses midnight e.g. 21:00 -> 03:00 next day
      windows.push([base + ns, base + 1440 + ne]);
    } else if (ns < ne) {
      windows.push([base + ns, base + ne]);
    }
  }

  for (const [ws, we] of windows) {
    const lo = Math.max(intervalStart, ws);
    const hi = Math.min(intervalEnd, we);
    if (hi > lo) totalOverlap += hi - lo;
  }
  return totalOverlap;
}

/**
 * Checks whether any two lines on the same date have duplicate or overlapping time intervals.
 * Returns descriptive error messages (empty array if valid).
 */
export function validateDayLineOverlaps(lines: TimesheetDailyLine[]): string[] {
  const errors: string[] = [];
  const byDate = new Map<string, TimesheetDailyLine[]>();
  for (const line of lines) {
    if (line.attendanceFlag !== 'Work') continue;
    const arr = byDate.get(line.date) || [];
    arr.push(line);
    byDate.set(line.date, arr);
  }

  for (const [date, dayLines] of byDate.entries()) {
    if (dayLines.length < 2) continue;

    // Check duplicate client+site direct entries without distinct times
    const withIntervals: Array<{ line: TimesheetDailyLine; startMin: number; endMin: number }> = [];
    for (const ln of dayLines) {
      if (ln.directEntry) continue;
      const iv = resolveLineInterval(ln);
      if (iv) withIntervals.push({ line: ln, ...iv });
    }

    withIntervals.sort((a, b) => a.startMin - b.startMin);
    for (let i = 0; i < withIntervals.length; i++) {
      for (let j = i + 1; j < withIntervals.length; j++) {
        const a = withIntervals[i];
        const b = withIntervals[j];
        if (b.startMin < a.endMin) {
          errors.push(
            `${date}: Overlapping times (${a.line.timeIn}-${a.line.timeOut} and ${b.line.timeIn}-${b.line.timeOut}).`
          );
        }
      }
    }

    // Check identical duplicate entries
    const seen = new Set<string>();
    for (const ln of dayLines) {
      const key = `${ln.clientId || ''}|${ln.siteId || ''}|${ln.timeIn || ''}|${ln.timeOut || ''}|${ln.directEntry ? ln.directHoursEntry || 0 : ''}`;
      if (seen.has(key)) {
        errors.push(`${date}: Duplicate entry detected for ${ln.clientName || 'client'} (${ln.timeIn || 'direct'}-${ln.timeOut || ''}).`);
      }
      seen.add(key);
    }
  }
  return errors;
}

/**
 * Recalculates every daily line in a timesheet:
 * - Classifies dayType (Public Holiday > Friday > Regular)
 * - Groups lines by date and processes them in TIME ORDER
 * - Enforces the 8-hour (or 6-hour Ramadan) Normal limit across the employee's WHOLE day
 * - Splits Normal OT worked between nightOtStartHour..nightOtEndHour into Night OT (except shift workers)
 * - Zeroes Absent/Leave lines
 * - Flags days exceeding dailyWarningHours (default 10h)
 * - Computes period totals and client+site summary
 */
export function recalculateTimesheetLines(
  rawLines: TimesheetDailyLine[],
  holidays: PublicHoliday[],
  settingsInput?: Partial<TimesheetSettings>,
  employeeFlags?: { isShiftWorker?: boolean; isRamadanEligible?: boolean }
): {
  lines: TimesheetDailyLine[];
  totals: TimesheetTotals;
  clientSummaries: TimesheetClientSummary[];
} {
  const settings: TimesheetSettings = { ...DEFAULT_TIMESHEET_SETTINGS, ...(settingsInput || {}) };
  const isShiftWorker = Boolean(employeeFlags?.isShiftWorker);
  const isRamadanEligible = Boolean(employeeFlags?.isRamadanEligible);

  // Clone and bucket by date
  const byDate = new Map<string, TimesheetDailyLine[]>();
  for (const ln of rawLines) {
    const arr = byDate.get(ln.date) || [];
    arr.push({ ...ln });
    byDate.set(ln.date, arr);
  }

  const processed: TimesheetDailyLine[] = [];
  const sortedDates = Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b));

  for (const date of sortedDates) {
    const dayLines = byDate.get(date)!;
    const dayType = classifyDayType(date, holidays);
    const dayLabel = getDayShortLabel(date);

    // Sort lines in time order (direct entries keep relative order at end)
    dayLines.sort((a, b) => {
      const aMin = parseTimeToMinutes(a.timeIn) ?? 9999;
      const bMin = parseTimeToMinutes(b.timeIn) ?? 9999;
      if (aMin !== bMin) return aMin - bMin;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });

    const dailyNormalLimit = isDateInRamadanWindow(date, settings, isRamadanEligible)
      ? Math.max(0, Number(settings.ramadanDailyHours || 6))
      : Math.max(0, Number(settings.normalDailyHours || 8));

    let remainingNormal = dailyNormalLimit;
    let dayTotalSum = 0;

    for (const line of dayLines) {
      const { totalHours, crossesMidnight } = computeRawLineTotalHours(line);
      line.dayType = dayType;
      line.dayLabel = dayLabel;
      line.breakHours = roundHours(Math.max(0, Number(line.breakHours || 0)));
      line.crossesMidnight = crossesMidnight;
      line.totalHours = totalHours;
      line.normalHours = 0;
      line.normalOtHours = 0;
      line.nightOtHours = 0;
      line.fridayOtHours = 0;
      line.holidayOtHours = 0;
      line.exceedsDailyWarning = false;

      if (line.attendanceFlag !== 'Work' || totalHours <= 0) {
        processed.push(line);
        continue;
      }

      dayTotalSum = roundHours(dayTotalSum + totalHours);

      if (dayType === 'Public Holiday') {
        line.holidayOtHours = totalHours;
      } else if (dayType === 'Friday') {
        line.fridayOtHours = totalHours;
      } else {
        const normalAlloc = roundHours(Math.min(totalHours, Math.max(0, remainingNormal)));
        const otAlloc = roundHours(Math.max(0, totalHours - normalAlloc));
        remainingNormal = roundHours(Math.max(0, remainingNormal - normalAlloc));
        line.normalHours = normalAlloc;

        if (otAlloc > 0 && !isShiftWorker && !line.directEntry) {
          const iv = resolveLineInterval(line);
          if (iv) {
            // Normal work consumes the earliest part of the shift (plus break proportional offset at end/middle;
            // we map OT portion to the tail of the worked interval starting at normalEndMin).
            const breakMin = Math.max(0, Number(line.breakHours || 0)) * 60;
            const totalElapsedMin = iv.endMin - iv.startMin;
            // Shift normal portion ends after (normalAlloc * 60 + proportional break) or simply at end - otAlloc*60
            const otMinutes = Math.round(otAlloc * 60);
            const otWindowStart = Math.max(iv.startMin, iv.endMin - otMinutes);
            // Sanity: only treat actual worked portion up to elapsed minus break
            const maxNightCheckMin = Math.min(otMinutes, Math.max(0, totalElapsedMin - breakMin));
            const effectiveStart = Math.max(iv.startMin, iv.endMin - maxNightCheckMin);
            const rawNightMin = overlapWithNightWindowMinutes(
              Math.min(otWindowStart, effectiveStart),
              iv.endMin,
              settings.nightOtStartHour,
              settings.nightOtEndHour
            );
            const nightHours = roundHours(Math.min(otAlloc, rawNightMin / 60));
            line.nightOtHours = nightHours;
            line.normalOtHours = roundHours(Math.max(0, otAlloc - nightHours));
          } else {
            line.normalOtHours = otAlloc;
          }
        } else {
          line.normalOtHours = otAlloc;
        }
      }

      processed.push(line);
    }

    // Mark > dailyWarningHours across all work lines on that date
    const exceeds = dayTotalSum > Number(settings.dailyWarningHours || 10);
    if (exceeds) {
      for (const line of dayLines) {
        if (line.attendanceFlag === 'Work' && line.totalHours > 0) {
          line.exceedsDailyWarning = true;
        }
      }
    }
  }

  // Totals
  const workedDateSet = new Set<string>();
  const absentDateSet = new Set<string>();
  const leaveDateSet = new Set<string>();
  const warningDateSet = new Set<string>();

  const totals: TimesheetTotals = {
    workedDays: 0,
    absentDays: 0,
    leaveDays: 0,
    totalHours: 0,
    normalHours: 0,
    normalOtHours: 0,
    nightOtHours: 0,
    fridayOtHours: 0,
    holidayOtHours: 0,
    warningDaysCount: 0,
  };

  const summaryMap = new Map<string, TimesheetClientSummary>();

  for (const ln of processed) {
    if (ln.attendanceFlag === 'Absent') absentDateSet.add(ln.date);
    else if (ln.attendanceFlag === 'Leave') leaveDateSet.add(ln.date);
    else if (ln.totalHours > 0) workedDateSet.add(ln.date);

    if (ln.exceedsDailyWarning) warningDateSet.add(ln.date);

    totals.totalHours = roundHours(totals.totalHours + ln.totalHours);
    totals.normalHours = roundHours(totals.normalHours + ln.normalHours);
    totals.normalOtHours = roundHours(totals.normalOtHours + ln.normalOtHours);
    totals.nightOtHours = roundHours(totals.nightOtHours + ln.nightOtHours);
    totals.fridayOtHours = roundHours(totals.fridayOtHours + ln.fridayOtHours);
    totals.holidayOtHours = roundHours(totals.holidayOtHours + ln.holidayOtHours);

    if (ln.attendanceFlag === 'Work' && ln.totalHours > 0) {
      const cid = ln.clientId || '__unassigned__';
      const sid = ln.siteId || '__all__';
      const key = `${cid}__${sid}`;
      const existing = summaryMap.get(key) || {
        clientId: cid,
        clientName: ln.clientName || 'Unassigned Client',
        siteId: sid,
        siteName: ln.siteName || 'All / Unassigned Site',
        lineCount: 0,
        totalHours: 0,
        normalHours: 0,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
      };
      existing.lineCount += 1;
      existing.totalHours = roundHours(existing.totalHours + ln.totalHours);
      existing.normalHours = roundHours(existing.normalHours + ln.normalHours);
      existing.normalOtHours = roundHours(existing.normalOtHours + ln.normalOtHours);
      existing.nightOtHours = roundHours(existing.nightOtHours + ln.nightOtHours);
      existing.fridayOtHours = roundHours(existing.fridayOtHours + ln.fridayOtHours);
      existing.holidayOtHours = roundHours(existing.holidayOtHours + ln.holidayOtHours);
      summaryMap.set(key, existing);
    }
  }

  totals.workedDays = workedDateSet.size;
  totals.absentDays = absentDateSet.size;
  totals.leaveDays = leaveDateSet.size;
  totals.warningDaysCount = warningDateSet.size;

  const clientSummaries = Array.from(summaryMap.values()).sort((a, b) =>
    `${a.clientName} ${a.siteName}`.localeCompare(`${b.clientName} ${b.siteName}`)
  );

  return { lines: processed, totals, clientSummaries };
}

/**
 * Generates default blank calendar-month daily lines for an employee,
 * pre-filling client and site from the assignment effective on each date.
 */
export function buildDefaultPeriodLines(params: {
  employeeId: string;
  periodStart: string;
  periodEnd: string;
  assignments: EmployeeAssignmentRecord[];
  fallbackClient?: { clientId?: string; clientName?: string; siteId?: string; siteName?: string };
  holidays: PublicHoliday[];
  defaultBreakHours?: number;
  approvedLeaveDates?: Set<string>;
}): TimesheetDailyLine[] {
  const dates = enumerateISODates(params.periodStart, params.periodEnd);
  return dates.map(date => {
    const assignment = resolveAssignmentOnDate(params.assignments, params.employeeId, date);
    const isLeave = Boolean(params.approvedLeaveDates?.has(date));
    const dayType = classifyDayType(date, params.holidays);
    const attendanceFlag: TimesheetAttendanceFlag = isLeave ? 'Leave' : 'Work';
    return {
      id: `ln-${date}-1`,
      date,
      dayLabel: getDayShortLabel(date),
      dayType,
      attendanceFlag,
      clientId: assignment?.clientId || params.fallbackClient?.clientId || undefined,
      clientName: assignment?.clientName || params.fallbackClient?.clientName || undefined,
      siteId: assignment?.siteId || params.fallbackClient?.siteId || undefined,
      siteName: assignment?.siteName || params.fallbackClient?.siteName || undefined,
      timeIn: '',
      timeOut: '',
      breakHours: roundHours(params.defaultBreakHours ?? 1),
      directEntry: false,
      directHoursEntry: 0,
      totalHours: 0,
      normalHours: 0,
      normalOtHours: 0,
      nightOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: 0,
      remarks: isLeave ? 'Approved Leave' : dayType === 'Public Holiday' ? 'Public Holiday' : '',
      source: 'Manual',
    };
  });
}

/**
 * Synchronizes per-client approval map when a timesheet spans multiple clients.
 */
export function syncClientApprovalsMap(
  summaries: TimesheetClientSummary[],
  existingMap?: Record<string, TimesheetClientApproval>
): Record<string, TimesheetClientApproval> {
  const next: Record<string, TimesheetClientApproval> = {};
  const seen = new Map<string, string>();
  for (const s of summaries) {
    if (s.clientId && s.clientId !== '__unassigned__') {
      seen.set(s.clientId, s.clientName);
    }
  }
  for (const [clientId, clientName] of seen.entries()) {
    const prev = existingMap?.[clientId];
    next[clientId] = prev
      ? { ...prev, clientId, clientName }
      : { clientId, clientName, status: 'Pending' };
  }
  return next;
}

/**
 * Determines whether all distinct clients on the sheet have given Contractor approval
 * (or Approved for Invoicing in the 5-step workflow).
 */
export function areAllClientsContractorApproved(sheet: Pick<TimesheetRecord, 'clientApprovals'>): boolean {
  const entries = Object.values(sheet.clientApprovals || {});
  if (entries.length === 0) return true;
  return entries.every(c => c.status === 'Contractor Approved' || c.status === 'Approved for Invoicing');
}

/**
 * True only when the timesheet is Approved for Invoicing, Contractor Approved, or Locked —
 * strictly required before feeding Payroll or Invoices.
 */
export function isTimesheetReadyForPayrollAndBilling(status: TimesheetStatus): boolean {
  return status === 'Approved for Invoicing' || status === 'Contractor Approved' || status === 'Locked';
}

/**
 * Checks whether a timesheet can be edited directly without reopening with a reason.
 */
export function canEditTimesheetDirectly(sheet: Pick<TimesheetRecord, 'status' | 'isPaid' | 'isInvoiced'>): {
  allowed: boolean;
  reason?: string;
} {
  if (sheet.isPaid || sheet.isInvoiced) {
    return {
      allowed: false,
      reason: 'This timesheet is already paid or invoiced and cannot be modified silently. Reopen with a documented reason first.',
    };
  }
  if (
    sheet.status === 'Locked' ||
    sheet.status === 'Contractor Approved' ||
    sheet.status === 'Approved for Invoicing' ||
    sheet.status === 'Sent to Client'
  ) {
    return {
      allowed: false,
      reason: `Status is "${sheet.status}". Authorised users must reopen with a reason before making edits.`,
    };
  }
  return { allowed: true };
}

/**
 * Filters a timesheet's lines and recomputes client-specific totals (used when printing for one client).
 */
export function filterTimesheetForClient(
  lines: TimesheetDailyLine[],
  clientId: string
): {
  lines: TimesheetDailyLine[];
  totals: TimesheetTotals;
} {
  const filtered = lines.filter(ln => ln.clientId === clientId);
  const workedDateSet = new Set<string>();
  const absentDateSet = new Set<string>();
  const leaveDateSet = new Set<string>();
  const warningDateSet = new Set<string>();

  const totals: TimesheetTotals = {
    workedDays: 0,
    absentDays: 0,
    leaveDays: 0,
    totalHours: 0,
    normalHours: 0,
    normalOtHours: 0,
    nightOtHours: 0,
    fridayOtHours: 0,
    holidayOtHours: 0,
    warningDaysCount: 0,
  };

  for (const ln of filtered) {
    if (ln.attendanceFlag === 'Absent') absentDateSet.add(ln.date);
    else if (ln.attendanceFlag === 'Leave') leaveDateSet.add(ln.date);
    else if (ln.totalHours > 0) workedDateSet.add(ln.date);
    if (ln.exceedsDailyWarning) warningDateSet.add(ln.date);
    totals.totalHours = roundHours(totals.totalHours + ln.totalHours);
    totals.normalHours = roundHours(totals.normalHours + ln.normalHours);
    totals.normalOtHours = roundHours(totals.normalOtHours + ln.normalOtHours);
    totals.nightOtHours = roundHours(totals.nightOtHours + ln.nightOtHours);
    totals.fridayOtHours = roundHours(totals.fridayOtHours + ln.fridayOtHours);
    totals.holidayOtHours = roundHours(totals.holidayOtHours + ln.holidayOtHours);
  }
  totals.workedDays = workedDateSet.size;
  totals.absentDays = absentDateSet.size;
  totals.leaveDays = leaveDateSet.size;
  totals.warningDaysCount = warningDateSet.size;

  return { lines: filtered, totals };
}
