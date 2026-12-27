import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PublicHoliday } from '../types';
import {
  computeAttendanceShiftBreakdown,
  formatShiftOtSummary,
  getDefaultShiftTimesForStatus,
  getEffectiveDayDisplayStatus,
  hasExplicitShiftHours,
  shiftHoursToCheckOut,
} from './attendanceFridayShiftUtils';

const FRIDAY = '2026-12-25'; // Friday
const THURSDAY = '2026-12-24'; // Thursday
const HOLIDAY_DATE = '2026-12-18'; // Qatar National Day (Friday in 2026, Public Holiday takes priority)
const HOLIDAY_LIST: PublicHoliday[] = [
  {
    id: 'hol-qnd',
    title: 'Qatar National Day',
    titleArabic: 'اليوم الوطني لدولة قطر',
    startDate: HOLIDAY_DATE,
    endDate: HOLIDAY_DATE,
    daysCount: 1,
    isMandatory: true,
  },
];

describe('attendanceFridayShiftUtils', () => {
  it('defaults unrecorded Friday to Week Off with 0 worked hours and 0 OT', () => {
    const status = getEffectiveDayDisplayStatus(FRIDAY, null, false);
    assert.equal(status, 'Week Off');

    const res = computeAttendanceShiftBreakdown({
      dateISO: FRIDAY,
      holidays: [],
      rec: null,
    });
    assert.equal(res.isFriday, true);
    assert.equal(res.isWeekOff, true);
    assert.equal(res.totalHours, 0);
    assert.equal(res.normalHours, 0);
    assert.equal(res.fridayOtHours, 0);
    assert.equal(res.overtimeHours, 0);
    assert.equal(formatShiftOtSummary(res), 'Week Off (0.00h · No OT)');
  });

  it('defaults unrecorded Regular day to Present', () => {
    const status = getEffectiveDayDisplayStatus(THURSDAY, null, false);
    assert.equal(status, 'Present');
  });

  it('does NOT grant Friday OT when marked Present without shift hours / --:--', () => {
    const defaults = getDefaultShiftTimesForStatus(FRIDAY, 'Present', []);
    assert.equal(defaults.checkIn, '--:--');
    assert.equal(defaults.checkOut, '--:--');
    assert.equal(defaults.breakHours, 0);

    const res = computeAttendanceShiftBreakdown({
      dateISO: FRIDAY,
      holidays: [],
      statusOverride: 'Present',
      checkInOverride: '--:--',
      checkOutOverride: '--:--',
      breakHoursOverride: 0,
    });
    assert.equal(res.isFriday, true);
    assert.equal(res.hasShiftHours, false);
    assert.equal(res.totalHours, 0);
    assert.equal(res.fridayOtHours, 0);
    assert.equal(res.overtimeHours, 0);
  });

  it('grants Friday OT ONLY when explicitly marked Present AND shift hours/In-Out are entered', () => {
    const res = computeAttendanceShiftBreakdown({
      dateISO: FRIDAY,
      holidays: [],
      statusOverride: 'Present',
      checkInOverride: '08:00',
      checkOutOverride: '16:00',
      breakHoursOverride: 0,
    });
    assert.equal(res.isFriday, true);
    assert.equal(res.isWeekOff, false);
    assert.equal(res.hasShiftHours, true);
    assert.equal(res.totalHours, 8);
    assert.equal(res.normalHours, 0);
    assert.equal(res.fridayOtHours, 8);
    assert.equal(res.overtimeHours, 8);
    assert.equal(formatShiftOtSummary(res), '8.00h (Friday OT)');
  });

  it('applies normal + OT split on regular working days (8h normal, excess OT)', () => {
    const res = computeAttendanceShiftBreakdown({
      dateISO: THURSDAY,
      holidays: [],
      statusOverride: 'Present',
      checkInOverride: '08:00',
      checkOutOverride: '19:00',
      breakHoursOverride: 1,
    });
    assert.equal(res.isFriday, false);
    assert.equal(res.totalHours, 10);
    assert.equal(res.normalHours, 8);
    assert.equal(res.normalOtHours, 2);
    assert.equal(res.overtimeHours, 2);
    assert.equal(res.fridayOtHours, 0);
    assert.equal(formatShiftOtSummary(res), '10.00h (8.00N + 2.00OT)');
  });

  it('treats Public Holiday without shift hours as 0 OT, and with shift hours as Holiday OT', () => {
    const offRes = computeAttendanceShiftBreakdown({
      dateISO: HOLIDAY_DATE,
      holidays: HOLIDAY_LIST,
      statusOverride: 'Present',
      checkInOverride: '--:--',
      checkOutOverride: '--:--',
    });
    assert.equal(offRes.isPublicHoliday, true);
    assert.equal(offRes.totalHours, 0);
    assert.equal(offRes.holidayOtHours, 0);
    assert.equal(offRes.overtimeHours, 0);

    const workRes = computeAttendanceShiftBreakdown({
      dateISO: HOLIDAY_DATE,
      holidays: HOLIDAY_LIST,
      statusOverride: 'Present',
      checkInOverride: '07:00',
      checkOutOverride: '15:00',
      breakHoursOverride: 0,
    });
    assert.equal(workRes.isPublicHoliday, true);
    assert.equal(workRes.totalHours, 8);
    assert.equal(workRes.holidayOtHours, 8);
    assert.equal(workRes.overtimeHours, 8);
    assert.equal(formatShiftOtSummary(workRes), '8.00h (Holiday OT)');
  });

  it('does not apply OT on Absent or Approved Leave even on Friday', () => {
    const absentRes = computeAttendanceShiftBreakdown({
      dateISO: FRIDAY,
      holidays: [],
      statusOverride: 'Absent',
      checkInOverride: '08:00',
      checkOutOverride: '16:00',
    });
    assert.equal(absentRes.totalHours, 0);
    assert.equal(absentRes.overtimeHours, 0);

    const leaveRes = computeAttendanceShiftBreakdown({
      dateISO: FRIDAY,
      holidays: [],
      isApprovedLeave: true,
      checkInOverride: '08:00',
      checkOutOverride: '16:00',
    });
    assert.equal(leaveRes.totalHours, 0);
    assert.equal(leaveRes.overtimeHours, 0);
  });

  it('computes check-out from shift hours and break bidirectionally, including overnight wrap', () => {
    assert.equal(shiftHoursToCheckOut('08:00', 8, 1), '17:00');
    assert.equal(shiftHoursToCheckOut('08:00', 8, 0), '16:00');
    assert.equal(shiftHoursToCheckOut('08:00', 10, 1), '19:00');
    assert.equal(shiftHoursToCheckOut('22:00', 8, 0), '06:00');
  });

  it('detects explicit shift hours via valid In+Out or positive workedHours only', () => {
    assert.equal(hasExplicitShiftHours(null), false);
    assert.equal(hasExplicitShiftHours({ checkIn: '--:--', checkOut: '--:--', workedHours: 0 }), false);
    assert.equal(hasExplicitShiftHours({ checkIn: '08:00', checkOut: '--:--' }), false);
    assert.equal(hasExplicitShiftHours({ checkIn: '08:00', checkOut: '16:00' }), true);
    assert.equal(hasExplicitShiftHours({ checkIn: '--:--', checkOut: '--:--', workedHours: 6 }), true);
  });
});
