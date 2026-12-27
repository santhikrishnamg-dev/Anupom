import test from 'node:test';
import assert from 'node:assert/strict';
import type { AttendanceRecord, CompanyProfile, Employee, LeaveRequest, PublicHoliday } from '../types';
import type { EmployeeRateHistoryRecord, TimesheetRecord } from '../types/operationsTypes';
import {
  buildStandardEightPlusOneTimesheets,
  isOutsideSponsoredEmployee,
  STANDARD_LUNCH_BREAK_HOURS,
  STANDARD_SHIFT_TIME_IN,
  STANDARD_SHIFT_TIME_OUT,
} from './standardTimesheetGenerator';

const company: CompanyProfile = {
  id: 'comp-1',
  name: 'Anupom Trading & Contracting Company',
  nameArabic: 'أنوبوم للتجارة والمقاولات',
  crNumber: '12345',
  computerCard: '67890',
  taxNumber: '',
  address: 'Doha, Qatar',
  city: 'Doha',
  country: 'Qatar',
  phone: '+97400000000',
  email: 'info@example.com',
  website: '',
  currency: 'QAR',
  logoUrl: '',
} as unknown as CompanyProfile;

const makeEmp = (overrides: Partial<Employee>): Employee =>
  ({
    id: overrides.id || 'emp-1',
    empNo: overrides.empNo || '2006',
    name: overrides.name || 'Test Worker',
    qid: overrides.qid || '29000000001',
    designation: overrides.designation || 'ELECTRICIAN',
    sponsor: overrides.sponsor ?? 'External Partner Secondment',
    payType: overrides.payType ?? 'Hourly',
    salaryHourlyRate: overrides.salaryHourlyRate,
    doj: overrides.doj || '2025-01-01',
    status: 'Active',
    clientId: 'client-a',
    clientName: 'Client A',
    siteId: 'site-1',
    siteName: 'Lusail Site',
    ...overrides,
  }) as Employee;

const decHolidays: PublicHoliday[] = [
  {
    id: 'hol-qnd',
    title: 'Qatar National Day',
    titleArabic: 'اليوم الوطني',
    startDate: '2026-12-18',
    endDate: '2026-12-18',
    daysCount: 1,
    isMandatory: true,
    type: 'National',
    year: 2026,
  } as unknown as PublicHoliday,
];

test('isOutsideSponsoredEmployee distinguishes outside vs company sponsorship', () => {
  assert.equal(isOutsideSponsoredEmployee(makeEmp({ sponsor: 'External Partner Secondment' }), company), true);
  assert.equal(isOutsideSponsoredEmployee(makeEmp({ sponsor: 'Partner Secondment' }), company), true);
  assert.equal(isOutsideSponsoredEmployee(makeEmp({ sponsor: 'Anupom Trading & Contracting Company' }), company), false);
  assert.equal(isOutsideSponsoredEmployee(makeEmp({ sponsor: '' }), company), false);
});

test('generates 08:00-17:00 with 1h lunch = 8.00h normal hours on regular Dec 2026 days, skipping Fridays & holiday', () => {
  // Dec 2026 has 31 days; Fridays are 4, 11, 18 (also National Day), 25 => 4 Fridays, 27 regular days => 27 * 8 = 216.00h
  const outsideEmp = makeEmp({ id: 'emp-ext-1', empNo: '2006', salaryHourlyRate: 12 });
  const internalEmp = makeEmp({ id: 'emp-int-1', empNo: '1001', sponsor: 'Anupom Trading & Contracting Company', salaryHourlyRate: 12 });

  const result = buildStandardEightPlusOneTimesheets({
    employees: [outsideEmp, internalEmp],
    company,
    periodKey: '2026-12',
    existingTimesheets: [],
    holidays: decHolidays,
    actorName: 'HR Admin',
    actorRole: 'Super Admin',
    onlyOutsideSponsor: true,
    nowIso: '2026-12-23T10:00:00.000Z',
  });

  assert.equal(result.generated.length, 1);
  assert.equal(result.skippedCount, 0);
  assert.deepEqual(result.missingRateEmpNos, []);

  const sheet = result.generated[0];
  assert.equal(sheet.employeeId, 'emp-ext-1');
  assert.equal(sheet.status, 'Contractor Approved');
  assert.equal(sheet.totals.workedDays, 27);
  assert.equal(sheet.totals.normalHours, 216);
  assert.equal(sheet.totals.normalOtHours, 0);
  assert.equal(sheet.totals.fridayOtHours, 0);
  assert.equal(sheet.totals.holidayOtHours, 0);
  assert.equal(sheet.totals.totalHours, 216);
  assert.equal(sheet.clientApprovals['client-a'].status, 'Contractor Approved');

  const regularDay = sheet.lines.find(l => l.date === '2026-12-01')!;
  assert.equal(regularDay.timeIn, STANDARD_SHIFT_TIME_IN);
  assert.equal(regularDay.timeOut, STANDARD_SHIFT_TIME_OUT);
  assert.equal(regularDay.breakHours, STANDARD_LUNCH_BREAK_HOURS);
  assert.equal(regularDay.normalHours, 8);
  assert.equal(regularDay.totalHours, 8);

  const holidayFriday = sheet.lines.find(l => l.date === '2026-12-18')!;
  assert.equal(holidayFriday.dayType, 'Public Holiday');
  assert.equal(holidayFriday.totalHours, 0);
  assert.equal(holidayFriday.holidayOtHours, 0);
});

test('never overwrites Locked/Invoiced/Approved sheets, upgrades Drafts, honors leave/absent/DOJ, and reports missing rates', () => {
  const lockedEmp = makeEmp({ id: 'e-locked', empNo: '2007', salaryHourlyRate: 10 });
  const draftEmp = makeEmp({ id: 'e-draft', empNo: '2008', salaryHourlyRate: undefined, doj: '2026-12-03' });
  const histRateEmp = makeEmp({ id: 'e-hist', empNo: '2009', salaryHourlyRate: undefined });

  const existing: TimesheetRecord[] = [
    {
      id: 'e-locked__2026-12-01__2026-12-31',
      employeeId: 'e-locked',
      empNo: '2007',
      employeeName: 'Locked',
      qid: '',
      designation: '',
      payType: 'Hourly',
      periodKey: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      periodLabel: '1 Dec 2026 to 31 Dec 2026',
      lines: [],
      totals: {
        workedDays: 1,
        absentDays: 0,
        leaveDays: 0,
        totalHours: 8,
        normalHours: 8,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        warningDaysCount: 0,
      },
      clientSummaries: [],
      clientApprovals: {},
      status: 'Contractor Approved',
      isInvoiced: true,
      auditLog: [],
      createdAt: '',
      updatedAt: '',
      updatedBy: '',
    },
    {
      id: 'e-draft__2026-12-01__2026-12-31',
      employeeId: 'e-draft',
      empNo: '2008',
      employeeName: 'Draft',
      qid: '',
      designation: '',
      payType: 'Hourly',
      periodKey: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      periodLabel: '1 Dec 2026 to 31 Dec 2026',
      lines: [],
      totals: {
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
      },
      clientSummaries: [],
      clientApprovals: {},
      status: 'Draft',
      auditLog: [],
      createdAt: '',
      updatedAt: '',
      updatedBy: '',
    },
  ];

  const attendance: AttendanceRecord[] = [
    {
      id: 'att-1',
      employeeId: 'e-draft',
      empNo: '2008',
      employeeName: 'Draft',
      department: 'Site',
      date: '2026-12-07',
      checkIn: '--:--',
      status: 'Absent',
      method: 'Manual',
      source: 'Manual',
    } as unknown as AttendanceRecord,
  ];

  const leaves: LeaveRequest[] = [
    {
      id: 'lv-1',
      employeeId: 'e-draft',
      empNo: '2008',
      employeeName: 'Draft',
      department: 'Site',
      leaveType: 'Annual Leave',
      startDate: '2026-12-08',
      endDate: '2026-12-08',
      days: 1,
      reason: 'Vacation',
      appliedOn: '2026-12-01',
      status: 'Approved',
    } as unknown as LeaveRequest,
  ];

  const rateHistory: EmployeeRateHistoryRecord[] = [
    {
      id: 'rh-1',
      employeeId: 'e-hist',
      empNo: '2009',
      employeeName: 'History Rate',
      payType: 'Hourly',
      hourlyRateQAR: 15,
      basicMonthlyWageQAR: 0,
      effectiveFrom: '2026-01-01',
      createdAt: '',
      createdBy: '',
    },
  ];

  const result = buildStandardEightPlusOneTimesheets({
    employees: [lockedEmp, draftEmp, histRateEmp],
    company,
    periodKey: '2026-12',
    existingTimesheets: existing,
    rateHistory,
    holidays: decHolidays,
    attendanceRecords: attendance,
    leaveRequests: leaves,
    actorName: 'HR Admin',
    actorRole: 'Super Admin',
  });

  assert.equal(result.skippedCount, 1);
  assert.equal(result.generated.length, 2);
  assert.deepEqual(result.missingRateEmpNos, ['2008']);

  const upgraded = result.generated.find(g => g.employeeId === 'e-draft')!;
  assert.equal(upgraded.status, 'Contractor Approved');
  // 27 regular days - 2 before DOJ (Dec 1, 2) - 1 absent (Dec 7) - 1 leave (Dec 8) = 23 worked days => 184h
  assert.equal(upgraded.totals.workedDays, 23);
  assert.equal(upgraded.totals.absentDays, 1);
  assert.equal(upgraded.totals.leaveDays, 1);
  assert.equal(upgraded.totals.totalHours, 184);
});
