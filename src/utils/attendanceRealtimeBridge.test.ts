import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AttendanceRecord, Employee, PublicHoliday } from '../types';
import type { ClientRecord, DesignationRateRecord, TimesheetRecord } from '../types/operationsTypes';
import {
  buildLiveAttendanceTimesheets,
  mergeAttendanceIntoTimesheet,
  summarizeEmployeeAttendanceMonth,
} from './attendanceRealtimeBridge';
import { DEFAULT_TIMESHEET_SETTINGS } from './timesheetEngine';
import { buildMonthlyInvoiceDrafts, findDuplicateIssuedInvoice } from './monthlyInvoiceEngine';
import { calculateEmployeePayrollRecord } from './payrollCalculator';
import { collectAffectedTimesheetBuckets } from './attendanceAutoSync';
import { calculateHourlyEmployeePayroll } from './hourlyPayrollEngine';

const EMP: Employee = {
  id: 'emp-1',
  empNo: 'EMP-001',
  name: 'Tariq Hassan',
  designation: 'Electrician',
  billingDesignation: 'ELECTRICIAN',
  department: 'Operations',
  status: 'Active',
  payType: 'Monthly',
  basicSalary: 3000,
  housingAllowance: 500,
  foodAllowance: 300,
  transportAllowance: 200,
  otherAllowance: 0,
  doj: '2025-01-01',
  clientId: 'cli-a',
  clientName: 'Client A',
  siteId: 'site-1',
  siteName: 'Lusail Site',
} as Employee;

const CLIENT_A: ClientRecord = {
  id: 'cli-a',
  code: 'CL-A',
  name: 'Client A',
  type: 'Contractor',
  status: 'Active',
  paymentTermsDays: 30,
  createdAt: '2026-01-01T00:00:00Z',
  createdBy: 'Admin',
  updatedAt: '2026-01-01T00:00:00Z',
  updatedBy: 'Admin',
};

const RATE_A: DesignationRateRecord = {
  id: 'rate-a-elec',
  clientId: 'cli-a',
  siteId: 'site-1',
  designation: 'ELECTRICIAN',
  normalRateQAR: 20,
  normalOtRateQAR: 25,
  nightOtRateQAR: 30,
  fridayOtRateQAR: 30,
  holidayOtRateQAR: 30,
  effectiveFrom: '2026-01-01',
  createdAt: '2026-01-01T00:00:00Z',
  createdBy: 'Admin',
};

const HOLIDAYS: PublicHoliday[] = [
  {
    id: 'hol-1',
    title: 'Qatar National Day',
    titleArabic: 'اليوم الوطني لدولة قطر',
    startDate: '2026-12-18',
    endDate: '2026-12-18',
    daysCount: 1,
    isMandatory: true,
  },
];

const ATTENDANCE: AttendanceRecord[] = [
  {
    id: 'att-thu',
    employeeId: 'emp-1',
    employeeName: 'Tariq Hassan',
    empNo: 'EMP-001',
    department: 'Operations',
    date: '2026-12-24', // Thursday (regular day): 11h span - 1h break = 10h worked (8N + 2 Normal OT)
    checkIn: '08:00',
    checkOut: '19:00',
    breakHours: 1,
    status: 'Present',
    source: 'manual',
  },
  {
    id: 'att-fri-work',
    employeeId: 'emp-1',
    employeeName: 'Tariq Hassan',
    empNo: 'EMP-001',
    department: 'Operations',
    date: '2026-12-25', // Friday with explicit shift hours: 8h Friday OT
    checkIn: '08:00',
    checkOut: '16:00',
    breakHours: 0,
    status: 'Present',
    source: 'manual',
  },
  {
    id: 'att-fri-off',
    employeeId: 'emp-1',
    employeeName: 'Tariq Hassan',
    empNo: 'EMP-001',
    department: 'Operations',
    date: '2026-12-11', // Friday marked Present WITHOUT shift hours -> 0h, 0 OT
    checkIn: '--:--',
    checkOut: '--:--',
    breakHours: 0,
    status: 'Present',
    source: 'manual',
  },
];

describe('attendanceRealtimeBridge', () => {
  it('summarizes Attendance & Clock hours with Friday Week Off OT rules accurately', () => {
    const summary = summarizeEmployeeAttendanceMonth({
      attendanceRecords: ATTENDANCE,
      employee: EMP,
      startISO: '2026-12-01',
      endISO: '2026-12-31',
      holidays: HOLIDAYS,
    });
    assert.equal(summary.totalWorkedHours, 18); // 10h Thu + 8h Fri
    assert.equal(summary.normalHours, 8);
    assert.equal(summary.normalOtHours, 2);
    assert.equal(summary.fridayOtHours, 8);
    assert.equal(summary.specialOtHours, 8);
    assert.equal(summary.totalOtHours, 10);
  });

  it('merges live Attendance into timesheet lines while protecting Manual and Invoiced lines', () => {
    const baseSheet: TimesheetRecord = {
      id: 'ts-emp-1-2026-12',
      employeeId: 'emp-1',
      empNo: 'EMP-001',
      employeeName: 'Tariq Hassan',
      qid: '',
      designation: 'Electrician',
      billingDesignation: 'ELECTRICIAN',
      payType: 'Monthly',
      periodKey: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      periodLabel: 'Dec 2026',
      primaryClientId: 'cli-a',
      primaryClientName: 'Client A',
      primarySiteId: 'site-1',
      primarySiteName: 'Lusail Site',
      status: 'Draft',
      lines: [
        {
          id: 'ln-thu',
          date: '2026-12-24',
          dayLabel: 'Thu',
          dayType: 'Regular',
          attendanceFlag: 'Work',
          clientId: 'cli-a',
          clientName: 'Client A',
          siteId: 'site-1',
          siteName: 'Lusail Site',
          timeIn: '',
          timeOut: '',
          breakHours: 1,
          directEntry: false,
          directHoursEntry: 0,
          totalHours: 0,
          normalHours: 0,
          normalOtHours: 0,
          nightOtHours: 0,
          fridayOtHours: 0,
          holidayOtHours: 0,
          source: 'DefaultTemplate',
        },
        {
          id: 'ln-fri-manual',
          date: '2026-12-25',
          dayLabel: 'Fri',
          dayType: 'Friday',
          attendanceFlag: 'Work',
          clientId: 'cli-a',
          clientName: 'Client A',
          siteId: 'site-1',
          siteName: 'Lusail Site',
          timeIn: '09:00',
          timeOut: '13:00',
          breakHours: 0,
          directEntry: false,
          directHoursEntry: 0,
          totalHours: 4,
          normalHours: 0,
          normalOtHours: 0,
          nightOtHours: 0,
          fridayOtHours: 4,
          holidayOtHours: 0,
          source: 'Manual',
        },
        {
          id: 'ln-fri-invoiced',
          date: '2026-12-11',
          dayLabel: 'Fri',
          dayType: 'Friday',
          attendanceFlag: 'Work',
          clientId: 'cli-a',
          clientName: 'Client A',
          siteId: 'site-1',
          siteName: 'Lusail Site',
          timeIn: '08:00',
          timeOut: '12:00',
          breakHours: 0,
          directEntry: false,
          directHoursEntry: 0,
          totalHours: 4,
          normalHours: 0,
          normalOtHours: 0,
          nightOtHours: 0,
          fridayOtHours: 4,
          holidayOtHours: 0,
          source: 'Attendance',
          invoicedInvoiceId: 'inv-locked-1',
        },
      ],
      totals: {
        workedDays: 2,
        absentDays: 0,
        leaveDays: 0,
        normalHours: 0,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 8,
        holidayOtHours: 0,
        totalHours: 8,
        warningDaysCount: 0,
      },
      clientSummaries: [],
      clientApprovals: {},
      auditLog: [],
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
      updatedBy: 'Admin',
      syncStatus: 'synced',
    };

    const merged = mergeAttendanceIntoTimesheet({
      sheet: baseSheet,
      attendanceRecords: ATTENDANCE,
      holidays: HOLIDAYS,
      settings: DEFAULT_TIMESHEET_SETTINGS,
      employee: EMP,
    });

    // Only ln-thu updated; ln-fri-manual (Manual) and ln-fri-invoiced (locked) preserved
    assert.equal(merged.updatedLineCount, 1);
    const thu = merged.sheet.lines.find(l => l.id === 'ln-thu')!;
    const friManual = merged.sheet.lines.find(l => l.id === 'ln-fri-manual')!;
    const friInvoiced = merged.sheet.lines.find(l => l.id === 'ln-fri-invoiced')!;
    assert.equal(thu.totalHours, 10);
    assert.equal(thu.normalHours, 8);
    assert.equal(thu.normalOtHours, 2);
    assert.equal(thu.source, 'Attendance');
    assert.equal(friManual.timeIn, '09:00');
    assert.equal(friInvoiced.invoicedInvoiceId, 'inv-locked-1');
  });

  it('links live Attendance directly to Monthly Invoice draft preparation when sourceMode=live_attendance', () => {
    const live = buildLiveAttendanceTimesheets({
      employees: [EMP],
      attendanceRecords: ATTENDANCE,
      existingTimesheets: [],
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      assignments: [],
      holidays: HOLIDAYS,
      settings: DEFAULT_TIMESHEET_SETTINGS,
    });
    assert.equal(live.timesheets.length, 1);
    assert.equal(live.timesheets[0].totals.normalHours, 8);
    assert.equal(live.timesheets[0].totals.normalOtHours, 2);
    assert.equal(live.timesheets[0].totals.fridayOtHours, 8);

    // Strict mode (default) still blocks unapproved drafts
    const strictInv = buildMonthlyInvoiceDrafts({
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      invoiceDate: '2026-12-26',
      timesheets: live.timesheets,
      clients: [CLIENT_A],
      designationRates: [RATE_A],
      employees: [EMP],
      employeeRateHistory: [],
      existingInvoices: [],
      groupByClientAndSite: true,
      actorName: 'Accounts',
      actorRole: 'Finance/Payroll Officer',
    });
    assert.equal(strictInv.drafts.length, 0);

    // Live attendance mode allows preparing draft anytime!
    const liveInv = buildMonthlyInvoiceDrafts({
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      invoiceDate: '2026-12-26',
      timesheets: live.timesheets,
      clients: [CLIENT_A],
      designationRates: [RATE_A],
      employees: [EMP],
      employeeRateHistory: [],
      existingInvoices: [],
      groupByClientAndSite: true,
      sourceMode: 'live_attendance',
      actorName: 'Accounts',
      actorRole: 'Finance/Payroll Officer',
    });
    assert.equal(liveInv.drafts.length, 1);
    // 8N*20 + 2OT*25 + 8FriOT*30 = 160 + 50 + 240 = QAR 450.00
    assert.equal(liveInv.drafts[0].subtotalLinesQAR, 450);
  });

  it('auto-picks up live Attendance Normal OT and Friday OT into Monthly Payroll calculation', () => {
    const payroll = calculateEmployeePayrollRecord({
      emp: EMP,
      month: 'December',
      year: 2026,
      adjustments: {},
      leaveRequests: [],
      attendanceRecords: ATTENDANCE,
      loans: [],
      employeeHistory: [],
    });
    assert.equal(payroll.adj.normalOtHours, 2);
    assert.equal(payroll.adj.specialOtHours, 8);
    assert.ok(payroll.adj.normalOtAmount > 0);
    assert.ok(payroll.adj.specialOtAmount > 0);
    assert.ok(payroll.adj.otAmount > 0);
    assert.ok(payroll.netPayable > 4000);
  });

  it('coalesces multiple Attendance edits per employee and month into one sync bucket', () => {
    const buckets = collectAffectedTimesheetBuckets(
      [
        { employeeId: 'emp-1', date: '2026-12-24' },
        { empNo: 'EMP-001', date: '2026-12-25' },
        { employeeId: 'emp-1', date: '2026-11-30' },
        { employeeId: 'missing-id', date: '2026-12-10' },
      ],
      [EMP]
    );
    assert.equal(buckets.length, 2);
    const dec = buckets.find(b => b.periodKey === '2026-12')!;
    const nov = buckets.find(b => b.periodKey === '2026-11')!;
    assert.equal(dec.employeeIds.size, 1);
    assert.ok(dec.employeeIds.has('emp-1'));
    assert.equal(nov.employeeIds.size, 1);
    assert.ok(nov.employeeIds.has('emp-1'));
  });

  it('computes Hourly Payroll from live Attendance when sourceMode=live_attendance while preserving strict approved_only default', () => {
    const hourlyEmp: Employee = { ...EMP, payType: 'Hourly', salaryHourlyRate: 15 };
    const live = buildLiveAttendanceTimesheets({
      employees: [hourlyEmp],
      attendanceRecords: ATTENDANCE,
      existingTimesheets: [],
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      assignments: [],
      holidays: HOLIDAYS,
      settings: DEFAULT_TIMESHEET_SETTINGS,
    });

    const strictRes = calculateHourlyEmployeePayroll({
      employee: hourlyEmp,
      periodKey: '2026-12',
      timesheets: live.timesheets,
      rateHistory: [],
    });
    assert.equal(strictRes.ok, false);

    const liveRes = calculateHourlyEmployeePayroll({
      employee: hourlyEmp,
      periodKey: '2026-12',
      timesheets: live.timesheets,
      rateHistory: [],
      sourceMode: 'live_attendance',
    });
    assert.equal(liveRes.ok, true);
    if (liveRes.ok) {
      assert.equal(liveRes.result.normalHours, 8);
      assert.equal(liveRes.result.normalOtHours, 2);
      assert.equal(liveRes.result.fridayOtHours, 8);
      // 8*15 + 2*15*1.25 + 8*15*1.5 = 120 + 37.5 + 180 = 337.50 QAR
      assert.equal(liveRes.result.totalWorkPay, 337.5);
      assert.equal(liveRes.result.grossPay, 337.5);
    }
  });

  it('updates Draft auto-generated Bulk 8h+1h-lunch lines from live Attendance & Clock while keeping Approved sheets locked', () => {
    const bulkDraft: TimesheetRecord = {
      id: 'ts-2020-2026-12',
      employeeId: 'emp-1',
      empNo: 'EMP-001',
      employeeName: 'Tariq Hassan',
      qid: '',
      designation: 'MASON',
      billingDesignation: 'MASON',
      payType: 'Hourly',
      periodKey: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      periodLabel: 'Dec 2026',
      primaryClientId: 'cli-a',
      primaryClientName: 'Client A',
      primarySiteId: 'site-1',
      primarySiteName: 'Doha-1',
      status: 'Draft',
      lines: [
        {
          id: 'ln-bulk-thu',
          date: '2026-12-24',
          dayLabel: 'Thu',
          dayType: 'Regular',
          attendanceFlag: 'Work',
          clientId: '',
          clientName: '',
          timeIn: '08:00',
          timeOut: '17:00',
          breakHours: 1,
          directEntry: false,
          directHoursEntry: 0,
          totalHours: 8,
          normalHours: 8,
          normalOtHours: 0,
          nightOtHours: 0,
          fridayOtHours: 0,
          holidayOtHours: 0,
          remarks: '8h working + 1h lunch (9h shift)',
          source: 'Bulk',
        },
        {
          id: 'ln-bulk-fri',
          date: '2026-12-25',
          dayLabel: 'Fri',
          dayType: 'Friday',
          attendanceFlag: 'Work',
          clientId: '',
          clientName: '',
          timeIn: '--:--',
          timeOut: '--:--',
          breakHours: 0,
          directEntry: false,
          directHoursEntry: 0,
          totalHours: 0,
          normalHours: 0,
          normalOtHours: 0,
          nightOtHours: 0,
          fridayOtHours: 0,
          holidayOtHours: 0,
          remarks: 'Friday Off',
          source: 'Bulk',
        },
      ],
      totals: {
        workedDays: 1,
        absentDays: 0,
        leaveDays: 0,
        normalHours: 8,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        totalHours: 8,
        warningDaysCount: 0,
      },
      clientSummaries: [],
      clientApprovals: {},
      auditLog: [],
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
      updatedBy: 'Admin',
      syncStatus: 'synced',
    };

    const updated = mergeAttendanceIntoTimesheet({
      sheet: bulkDraft,
      attendanceRecords: ATTENDANCE,
      holidays: HOLIDAYS,
      settings: DEFAULT_TIMESHEET_SETTINGS,
      employee: EMP,
    });
    assert.equal(updated.updatedLineCount, 3); // 2 updated Bulk lines + 1 appended 2026-12-11 record
    const thu = updated.sheet.lines.find(l => l.id === 'ln-bulk-thu')!;
    const fri = updated.sheet.lines.find(l => l.id === 'ln-bulk-fri')!;
    assert.equal(thu.timeOut, '19:00');
    assert.equal(thu.normalOtHours, 2);
    assert.equal(thu.clientId, 'cli-a');
    assert.equal(fri.fridayOtHours, 8);
    assert.equal(fri.clientId, 'cli-a');

    // Approved sheets with blank line.clientId remain strictly locked
    const approvedSheet: TimesheetRecord = { ...bulkDraft, status: 'Approved for Invoicing' };
    const lockedRes = mergeAttendanceIntoTimesheet({
      sheet: approvedSheet,
      attendanceRecords: ATTENDANCE,
      holidays: HOLIDAYS,
      settings: DEFAULT_TIMESHEET_SETTINGS,
      employee: EMP,
    });
    assert.equal(lockedRes.updatedLineCount, 0);
  });

  it('matches active Employee Directory client (Client-2) on blank timesheet lines and blocks duplicate issued invoices', () => {
    const client2: ClientRecord = { ...CLIENT_A, id: 'cli-2', code: 'ATC-CL-002', name: 'Client-2' };
    const rate2: DesignationRateRecord = {
      ...RATE_A,
      id: 'rate-2-elec',
      clientId: 'cli-2',
      siteId: undefined,
      designation: 'ELECTRICIAN',
      normalRateQAR: 20,
      normalOtRateQAR: 25,
      fridayOtRateQAR: 30,
      holidayOtRateQAR: 30,
    };
    const empCli2: Employee = { ...EMP, clientId: 'cli-2', clientName: 'Client-2', siteId: 'site-2', siteName: 'Raslaffan' };
    const staleHeaderSheet: TimesheetRecord = {
      id: 'ts-stale-cli',
      employeeId: empCli2.id,
      empNo: empCli2.empNo,
      employeeName: empCli2.name,
      qid: '',
      designation: 'Electrician',
      billingDesignation: 'ELECTRICIAN',
      payType: 'Hourly',
      periodKey: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      periodLabel: 'Dec 2026',
      primaryClientId: 'cli-1',
      primaryClientName: 'Client-1',
      status: 'Draft',
      lines: [
        {
          id: 'ln-blank-cli',
          date: '2026-12-24',
          dayLabel: 'Thu',
          dayType: 'Regular',
          attendanceFlag: 'Work',
          clientId: '',
          clientName: '',
          timeIn: '08:00',
          timeOut: '17:00',
          breakHours: 1,
          directEntry: false,
          directHoursEntry: 0,
          totalHours: 8,
          normalHours: 8,
          normalOtHours: 0,
          nightOtHours: 0,
          fridayOtHours: 0,
          holidayOtHours: 0,
          source: 'Attendance',
        },
      ],
      totals: {
        workedDays: 1,
        absentDays: 0,
        leaveDays: 0,
        normalHours: 8,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        totalHours: 8,
        warningDaysCount: 0,
      },
      clientSummaries: [],
      clientApprovals: {},
      auditLog: [],
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
      updatedBy: 'Admin',
      syncStatus: 'synced',
    };

    const firstDraftRes = buildMonthlyInvoiceDrafts({
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      clientId: 'cli-2',
      invoiceDate: '2026-12-26',
      timesheets: [staleHeaderSheet],
      clients: [client2],
      designationRates: [rate2],
      employees: [empCli2],
      employeeRateHistory: [],
      existingInvoices: [],
      groupByClientAndSite: true,
      sourceMode: 'live_attendance',
      actorName: 'Accounts',
      actorRole: 'Finance/Payroll Officer',
    });
    assert.equal(firstDraftRes.drafts.length, 1);
    assert.equal(firstDraftRes.drafts[0].clientId, 'cli-2');
    assert.equal(firstDraftRes.drafts[0].subtotalLinesQAR, 160);

    // Once issued, duplicate invoice is strictly blocked for the same Client + Period (+ Site)
    const issuedInv = { ...firstDraftRes.drafts[0], status: 'Issued' as const };
    assert.ok(
      findDuplicateIssuedInvoice({
        clientId: 'cli-2',
        siteId: issuedInv.siteFilterId,
        periodKey: '2026-12',
        existingInvoices: [issuedInv],
      })
    );

    const dupDraftRes = buildMonthlyInvoiceDrafts({
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      clientId: 'cli-2',
      invoiceDate: '2026-12-26',
      timesheets: [staleHeaderSheet],
      clients: [client2],
      designationRates: [rate2],
      employees: [empCli2],
      employeeRateHistory: [],
      existingInvoices: [issuedInv],
      groupByClientAndSite: true,
      sourceMode: 'live_attendance',
      actorName: 'Accounts',
      actorRole: 'Finance/Payroll Officer',
    });
    assert.equal(dupDraftRes.drafts.length, 0);
  });

  it('prefers newest Attendance record at index 0 and picks full month default Present hours when fillDefaultPresentHours=true', () => {
    const recordsNewestFirst: AttendanceRecord[] = [
      {
        id: 'att-new',
        employeeId: 'emp-1',
        employeeName: 'Tariq Hassan',
        empNo: 'EMP-001',
        department: 'Operations',
        date: '2026-12-24',
        checkIn: '08:00',
        checkOut: '20:00', // 12h span - 1h break = 11h (8N + 3OT)
        breakHours: 1,
        status: 'Present',
        source: 'manual',
      },
      {
        id: 'att-old',
        employeeId: 'emp-1',
        employeeName: 'Tariq Hassan',
        empNo: 'EMP-001',
        department: 'Operations',
        date: '2026-12-24',
        checkIn: '08:00',
        checkOut: '17:00', // older 8h record must NOT overwrite index 0
        breakHours: 1,
        status: 'Present',
        source: 'manual',
      },
      {
        id: 'att-absent',
        employeeId: 'emp-1',
        employeeName: 'Tariq Hassan',
        empNo: 'EMP-001',
        department: 'Operations',
        date: '2026-12-23',
        checkIn: '--:--',
        checkOut: '--:--',
        breakHours: 0,
        status: 'Absent',
        source: 'manual',
      },
    ];

    const summary = summarizeEmployeeAttendanceMonth({
      attendanceRecords: recordsNewestFirst,
      employee: EMP,
      startISO: '2026-12-01',
      endISO: '2026-12-31',
      holidays: HOLIDAYS,
    });
    assert.equal(summary.normalOtHours, 3);
    assert.equal(summary.absentDays, 1);

    // Dec 2026 has 31 days - 4 Fridays (4,11,18,25) = 27 regular days (Dec 18 holiday is on Friday)
    // Minus 1 Absent day (Dec 23) = 26 worked regular days -> 26*8h = 208N + 3OT = 211h
    const liveFull = buildLiveAttendanceTimesheets({
      employees: [EMP],
      attendanceRecords: recordsNewestFirst,
      existingTimesheets: [],
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      assignments: [],
      holidays: HOLIDAYS,
      settings: DEFAULT_TIMESHEET_SETTINGS,
      fillDefaultPresentHours: true,
    });
    assert.equal(liveFull.timesheets.length, 1);
    assert.equal(liveFull.timesheets[0].totals.normalHours, 208);
    assert.equal(liveFull.timesheets[0].totals.normalOtHours, 3);
    assert.equal(liveFull.timesheets[0].totals.fridayOtHours, 0);
    assert.equal(liveFull.timesheets[0].totals.absentDays, 1);
    assert.equal(liveFull.timesheets[0].totals.totalHours, 211);
  });
});
