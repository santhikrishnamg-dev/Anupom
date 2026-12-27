import type { AttendanceRecord, PublicHoliday } from '../types';
import { classifyDayType, isFridayISO, parseTimeToMinutes, roundHours } from './timesheetEngine';

export interface AttendanceShiftBreakdown {
  dayType: 'Regular' | 'Friday' | 'Public Holiday';
  isFriday: boolean;
  isPublicHoliday: boolean;
  isWeekOff: boolean;
  isPresentLike: boolean;
  hasShiftHours: boolean;
  totalHours: number;
  normalHours: number;
  normalOtHours: number;
  fridayOtHours: number;
  holidayOtHours: number;
  overtimeHours: number;
  crossesMidnight: boolean;
}

const NON_WORKING_STATUSES = new Set<string>(['Absent', 'On Leave', 'Week Off']);

/**
 * Returns true if the given HH:mm value represents an explicit clock time (not empty or '--:--').
 */
export function isValidClockTime(value?: string | null): boolean {
  if (!value) return false;
  const trimmed = String(value).trim();
  if (!trimmed || trimmed === '--:--') return false;
  return parseTimeToMinutes(trimmed) !== null;
}

/**
 * Returns true if an attendance record has explicit shift hours entered (valid In + Out OR positive workedHours).
 */
export function hasExplicitShiftHours(
  rec?: Pick<AttendanceRecord, 'checkIn' | 'checkOut' | 'workedHours'> | null
): boolean {
  if (!rec) return false;
  if (isValidClockTime(rec.checkIn) && isValidClockTime(rec.checkOut)) {
    return true;
  }
  return typeof rec.workedHours === 'number' && Number.isFinite(rec.workedHours) && rec.workedHours > 0;
}

/**
 * Returns true when an employee status represents attended / worked duty.
 */
export function isWorkingAttendanceStatus(status?: string | null): boolean {
  if (!status) return false;
  return !NON_WORKING_STATUSES.has(status);
}

/**
 * Default shift end time for a given check-in time, net shift hours, and break hours.
 * Example: shiftHoursToCheckOut('08:00', 8, 1) -> '17:00' (9h span minus 1h break = 8h worked).
 */
export function shiftHoursToCheckOut(
  checkIn: string,
  shiftHours: number,
  breakHours: number = 0
): string {
  const startMin = parseTimeToMinutes(checkIn);
  const safeStart = startMin !== null ? startMin : 8 * 60;
  const netShift = Math.max(0, Number(shiftHours) || 0);
  const safeBreak = Math.max(0, Number(breakHours) || 0);
  const totalSpanMinutes = Math.round((netShift + safeBreak) * 60);
  const endMinutes = ((safeStart + totalSpanMinutes) % 1440 + 1440) % 1440;
  const hh = String(Math.floor(endMinutes / 60)).padStart(2, '0');
  const mm = String(endMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Default check-in/check-out/break for a status on a given date.
 * On Fridays, even when marked Present, times default to '--:--' so OT does not apply
 * until shift hours or In/Out times are explicitly entered.
 */
export function getDefaultShiftTimesForStatus(
  dateISO: string,
  status: AttendanceRecord['status'],
  holidays: PublicHoliday[] = []
): { checkIn: string; checkOut: string; breakHours: number } {
  if (status === 'Absent' || status === 'On Leave') {
    return { checkIn: '--:--', checkOut: '--:--', breakHours: 0 };
  }
  const dayType = classifyDayType(dateISO, holidays);
  if (dayType === 'Friday' || dayType === 'Public Holiday') {
    return { checkIn: '--:--', checkOut: '--:--', breakHours: 0 };
  }
  if (status === 'Half Day') {
    return { checkIn: '08:00', checkOut: '12:30', breakHours: 0 };
  }
  if (status === 'Late') {
    return { checkIn: '08:45', checkOut: '17:00', breakHours: 1 };
  }
  return { checkIn: '08:00', checkOut: '17:00', breakHours: 1 };
}

/**
 * Returns the effective day status label for UI display.
 * On Fridays, missing records default to 'Week Off' instead of 'Present'.
 */
export function getEffectiveDayDisplayStatus(
  dateISO: string,
  rec: AttendanceRecord | null | undefined,
  isLockedApprovedLeave: boolean
): AttendanceRecord['status'] | 'Week Off' {
  if (isLockedApprovedLeave) return 'On Leave';
  if (rec) return rec.status;
  if (isFridayISO(dateISO)) return 'Week Off';
  return 'Present';
}

/**
 * Computes worked hours and overtime breakdown enforcing the Friday Off rule:
 * - On Fridays (and Public Holidays), employees are OFF by default (0 worked, 0 OT).
 * - Friday / Holiday OT applies ONLY when explicitly marked Present (or working status)
 *   AND explicit In/Out times or shift hours (> 0) are entered.
 * - On Regular days, up to `normalDailyHours` (default 8h) is normal; excess is normal OT.
 */
export function computeAttendanceShiftBreakdown(params: {
  dateISO: string;
  holidays: PublicHoliday[];
  rec?: Pick<AttendanceRecord, 'status' | 'checkIn' | 'checkOut' | 'breakHours' | 'workedHours'> | null;
  statusOverride?: string | null;
  checkInOverride?: string | null;
  checkOutOverride?: string | null;
  breakHoursOverride?: number | null;
  workedHoursOverride?: number | null;
  isApprovedLeave?: boolean;
  normalDailyHours?: number;
}): AttendanceShiftBreakdown {
  const {
    dateISO,
    holidays,
    rec,
    isApprovedLeave = false,
    normalDailyHours = 8,
  } = params;

  const dayType = classifyDayType(dateISO, holidays);
  const isFriday = dayType === 'Friday';
  const isPublicHoliday = dayType === 'Public Holiday';

  if (isApprovedLeave) {
    return {
      dayType,
      isFriday,
      isPublicHoliday,
      isWeekOff: false,
      isPresentLike: false,
      hasShiftHours: false,
      totalHours: 0,
      normalHours: 0,
      normalOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: 0,
      overtimeHours: 0,
      crossesMidnight: false,
    };
  }

  const effectiveStatus = params.statusOverride ?? rec?.status ?? (isFriday ? 'Week Off' : 'Present');
  const isPresentLike = isWorkingAttendanceStatus(effectiveStatus);

  if (!isPresentLike) {
    return {
      dayType,
      isFriday,
      isPublicHoliday,
      isWeekOff: effectiveStatus === 'Week Off' || (isFriday && !rec),
      isPresentLike: false,
      hasShiftHours: false,
      totalHours: 0,
      normalHours: 0,
      normalOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: 0,
      overtimeHours: 0,
      crossesMidnight: false,
    };
  }

  const rawIn = params.checkInOverride !== undefined ? params.checkInOverride : rec?.checkIn;
  const rawOut = params.checkOutOverride !== undefined ? params.checkOutOverride : rec?.checkOut;
  const rawBreak =
    params.breakHoursOverride !== undefined && params.breakHoursOverride !== null
      ? Math.max(0, Number(params.breakHoursOverride) || 0)
      : rec?.breakHours !== undefined
        ? Math.max(0, Number(rec.breakHours) || 0)
        : isFriday || isPublicHoliday || effectiveStatus === 'Half Day'
          ? 0
          : 1;

  let totalHours = 0;
  let crossesMidnight = false;
  let hasShiftHours = false;

  if (isValidClockTime(rawIn) && isValidClockTime(rawOut)) {
    const startMin = parseTimeToMinutes(rawIn)!;
    let endMin = parseTimeToMinutes(rawOut)!;
    if (endMin < startMin) {
      endMin += 1440;
      crossesMidnight = true;
    }
    const spanHours = (endMin - startMin) / 60;
    totalHours = roundHours(Math.max(0, spanHours - rawBreak));
    hasShiftHours = totalHours > 0;
  } else if (
    typeof (params.workedHoursOverride ?? rec?.workedHours) === 'number' &&
    (params.workedHoursOverride ?? rec?.workedHours ?? 0) > 0
  ) {
    totalHours = roundHours(Math.max(0, Number(params.workedHoursOverride ?? rec?.workedHours) || 0));
    hasShiftHours = totalHours > 0;
  }

  // Friday / Holiday rule: no explicit shift hours => Week Off (0h, 0 OT)
  if (isFriday && !hasShiftHours) {
    return {
      dayType,
      isFriday: true,
      isPublicHoliday: false,
      isWeekOff: !rec,
      isPresentLike: true,
      hasShiftHours: false,
      totalHours: 0,
      normalHours: 0,
      normalOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: 0,
      overtimeHours: 0,
      crossesMidnight: false,
    };
  }

  if (isPublicHoliday && !hasShiftHours) {
    return {
      dayType,
      isFriday: false,
      isPublicHoliday: true,
      isWeekOff: false,
      isPresentLike: true,
      hasShiftHours: false,
      totalHours: 0,
      normalHours: 0,
      normalOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: 0,
      overtimeHours: 0,
      crossesMidnight: false,
    };
  }

  if (isPublicHoliday) {
    return {
      dayType,
      isFriday: false,
      isPublicHoliday: true,
      isWeekOff: false,
      isPresentLike: true,
      hasShiftHours: true,
      totalHours,
      normalHours: 0,
      normalOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: totalHours,
      overtimeHours: totalHours,
      crossesMidnight,
    };
  }

  if (isFriday) {
    return {
      dayType,
      isFriday: true,
      isPublicHoliday: false,
      isWeekOff: false,
      isPresentLike: true,
      hasShiftHours: true,
      totalHours,
      normalHours: 0,
      normalOtHours: 0,
      fridayOtHours: totalHours,
      holidayOtHours: 0,
      overtimeHours: totalHours,
      crossesMidnight,
    };
  }

  // Regular working day
  const normalHours = roundHours(Math.min(totalHours, normalDailyHours));
  const normalOtHours = roundHours(Math.max(0, totalHours - normalDailyHours));

  return {
    dayType,
    isFriday: false,
    isPublicHoliday: false,
    isWeekOff: false,
    isPresentLike: true,
    hasShiftHours,
    totalHours,
    normalHours,
    normalOtHours,
    fridayOtHours: 0,
    holidayOtHours: 0,
    overtimeHours: normalOtHours,
    crossesMidnight,
  };
}

/**
 * Formats a concise human label for a shift duration preview.
 */
export function formatShiftOtSummary(breakdown: AttendanceShiftBreakdown): string {
  if (!breakdown.hasShiftHours || breakdown.totalHours <= 0) {
    if (breakdown.isFriday) return 'Week Off (0.00h · No OT)';
    if (breakdown.isPublicHoliday) return 'Public Holiday (0.00h · No OT)';
    return '0.00h';
  }
  if (breakdown.isPublicHoliday) {
    return `${breakdown.totalHours.toFixed(2)}h (Holiday OT)`;
  }
  if (breakdown.isFriday) {
    return `${breakdown.totalHours.toFixed(2)}h (Friday OT)`;
  }
  const otPart = breakdown.normalOtHours > 0 ? ` + ${breakdown.normalOtHours.toFixed(2)}OT` : '';
  return `${breakdown.totalHours.toFixed(2)}h (${breakdown.normalHours.toFixed(2)}N${otPart})`;
}
