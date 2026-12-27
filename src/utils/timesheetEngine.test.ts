import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TIMESHEET_SETTINGS,
  canEditTimesheetDirectly,
  filterTimesheetForClient,
  formatPerformancePeriodLabel,
  getCalendarMonthPeriod,
  isTimesheetReadyForPayrollAndBilling,
  recalculateTimesheetLines,
  validateDayLineOverlaps,
} from './timesheetEngine';
import type { PublicHoliday } from '../types';
import type { TimesheetDailyLine } from '../types/operationsTypes';

function makeLine(overrides: Partial<TimesheetDailyLine> & { date: string }): TimesheetDailyLine {
  return {
    id: `ln-${Math.random().toString(36).slice(2, 6)}`,
    dayLabel: '',
    dayType: 'Regular',
    attendanceFlag: 'Work',
    breakHours: 1,
    totalHours: 0,
    normalHours: 0,
    normalOtHours: 0,
    nightOtHours: 0,
    fridayOtHours: 0,
    holidayOtHours: 0,
    ...overrides,
  };
}

test('getCalendarMonthPeriod formats Dec 2026 performance period cleanly', () => {
  const p = getCalendarMonthPeriod(2026, 12);
  assert.equal(p.periodStart, '2026-12-01');
  assert.equal(p.periodEnd, '2026-12-31');
  assert.equal(formatPerformancePeriodLabel(p.periodStart, p.periodEnd), '1 Dec 2026 to 31 Dec 2026');
});

test('Public holiday takes priority over Friday and puts all hours into Holiday OT', () => {
  // 2026-12-18 is a Friday (Qatar National Day!)
  const holidays: PublicHoliday[] = [
    { id: 'h1', title: 'Qatar National Day', titleArabic: '', startDate: '2026-12-18', endDate: '2026-12-18', daysCount: 1, isMandatory: true },
  ];
  const res = recalculateTimesheetLines(
    [makeLine({ date: '2026-12-18', timeIn: '07:00', timeOut: '17:00', breakHours: 1 })],
    holidays,
    DEFAULT_TIMESHEET_SETTINGS
  );
  const ln = res.lines[0];
  assert.equal(ln.dayType, 'Public Holiday');
  assert.equal(ln.totalHours, 9);
  assert.equal(ln.holidayOtHours, 9);
  assert.equal(ln.fridayOtHours, 0);
  assert.equal(ln.normalHours, 0);
});

test('Friday puts all hours into Friday OT', () => {
  // 2026-12-11 is a Friday
  const res = recalculateTimesheetLines(
    [makeLine({ date: '2026-12-11', timeIn: '08:00', timeOut: '16:00', breakHours: 0 })],
    [],
    DEFAULT_TIMESHEET_SETTINGS
  );
  assert.equal(res.lines[0].dayType, 'Friday');
  assert.equal(res.lines[0].fridayOtHours, 8);
  assert.equal(res.lines[0].normalHours, 0);
});

test('Multi-client split day enforces 8h Normal limit across whole day in time order', () => {
  const res = recalculateTimesheetLines(
    [
      makeLine({ id: 'b', date: '2026-12-02', clientId: 'c2', clientName: 'Client B', timeIn: '14:00', timeOut: '19:00', breakHours: 0 }),
      makeLine({ id: 'a', date: '2026-12-02', clientId: 'c1', clientName: 'Client A', timeIn: '07:00', timeOut: '13:00', breakHours: 0 }),
    ],
    [],
    DEFAULT_TIMESHEET_SETTINGS
  );
  // In time order: A (07:00-13:00 = 6h Normal), B (14:00-19:00 = 2h Normal + 3h Normal OT)
  const lineA = res.lines.find(l => l.id === 'a')!;
  const lineB = res.lines.find(l => l.id === 'b')!;
  assert.equal(lineA.normalHours, 6);
  assert.equal(lineA.normalOtHours, 0);
  assert.equal(lineB.normalHours, 2);
  assert.equal(lineB.normalOtHours, 3);
  assert.equal(res.totals.totalHours, 11);
  assert.equal(res.totals.warningDaysCount, 1);
  assert.equal(res.clientSummaries.length, 2);

  // Client filter prints only that client's lines and totals
  const onlyB = filterTimesheetForClient(res.lines, 'c2');
  assert.equal(onlyB.lines.length, 1);
  assert.equal(onlyB.totals.totalHours, 5);
  assert.equal(onlyB.totals.normalHours, 2);
  assert.equal(onlyB.totals.normalOtHours, 3);
});

test('Crossing midnight and Night OT split (21:00–03:00), bypassed for shift workers', () => {
  // 14:00 to 01:00 (next day) = 11h, break 0h => 8h Normal, 3h OT (22:00-01:00 falls inside 21:00-03:00 => Night OT)
  const regular = recalculateTimesheetLines(
    [makeLine({ date: '2026-12-03', timeIn: '14:00', timeOut: '01:00', breakHours: 0 })],
    [],
    DEFAULT_TIMESHEET_SETTINGS,
    { isShiftWorker: false }
  );
  assert.equal(regular.lines[0].crossesMidnight, true);
  assert.equal(regular.lines[0].totalHours, 11);
  assert.equal(regular.lines[0].normalHours, 8);
  assert.equal(regular.lines[0].nightOtHours, 3);
  assert.equal(regular.lines[0].normalOtHours, 0);

  const shiftWorker = recalculateTimesheetLines(
    [makeLine({ date: '2026-12-03', timeIn: '14:00', timeOut: '01:00', breakHours: 0 })],
    [],
    DEFAULT_TIMESHEET_SETTINGS,
    { isShiftWorker: true }
  );
  assert.equal(shiftWorker.lines[0].nightOtHours, 0);
  assert.equal(shiftWorker.lines[0].normalOtHours, 3);
});

test('Ramadan 6h normal limit applies for eligible employees inside window', () => {
  const settings = {
    ...DEFAULT_TIMESHEET_SETTINGS,
    ramadanStartDate: '2026-02-18',
    ramadanEndDate: '2026-03-19',
  };
  const res = recalculateTimesheetLines(
    [makeLine({ date: '2026-03-02', timeIn: '08:00', timeOut: '16:00', breakHours: 0 })],
    [],
    settings,
    { isRamadanEligible: true }
  );
  assert.equal(res.lines[0].normalHours, 6);
  assert.equal(res.lines[0].normalOtHours, 2);
});

test('Absent and Leave lines carry zero worked hours', () => {
  const res = recalculateTimesheetLines(
    [
      makeLine({ date: '2026-12-04', attendanceFlag: 'Absent', timeIn: '08:00', timeOut: '17:00', breakHours: 1 }),
      makeLine({ date: '2026-12-05', attendanceFlag: 'Leave', directEntry: true, directHoursEntry: 8 }),
    ],
    [],
    DEFAULT_TIMESHEET_SETTINGS
  );
  assert.equal(res.totals.totalHours, 0);
  assert.equal(res.totals.absentDays, 1);
  assert.equal(res.totals.leaveDays, 1);
});

test('validateDayLineOverlaps rejects overlapping shifts on same date', () => {
  const errors = validateDayLineOverlaps([
    makeLine({ date: '2026-12-07', clientId: 'c1', timeIn: '07:00', timeOut: '15:00' }),
    makeLine({ date: '2026-12-07', clientId: 'c2', timeIn: '14:30', timeOut: '18:00' }),
  ]);
  assert.equal(errors.length, 1);
});

test('Approval gating for payroll/invoicing and locked/paid edit protection', () => {
  assert.equal(isTimesheetReadyForPayrollAndBilling('Draft'), false);
  assert.equal(isTimesheetReadyForPayrollAndBilling('Supervisor Approved'), false);
  assert.equal(isTimesheetReadyForPayrollAndBilling('Contractor Approved'), true);
  assert.equal(isTimesheetReadyForPayrollAndBilling('Locked'), true);
  assert.equal(canEditTimesheetDirectly({ status: 'Draft', isPaid: false, isInvoiced: false }).allowed, true);
  assert.equal(canEditTimesheetDirectly({ status: 'Contractor Approved', isPaid: false, isInvoiced: false }).allowed, false);
  assert.equal(canEditTimesheetDirectly({ status: 'Draft', isPaid: true, isInvoiced: false }).allowed, false);
});
