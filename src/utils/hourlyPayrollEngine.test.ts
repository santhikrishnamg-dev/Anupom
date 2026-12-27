import test from 'node:test';
import assert from 'node:assert/strict';
import type { Employee, LoanRecord } from '../types';
import type {
  EmployeeRateHistoryRecord,
  PayrollSettings,
  TimesheetRecord,
} from '../types/operationsTypes';
import {
  DEFAULT_PAYROLL_SETTINGS,
  calculateHourlyEmployeePayroll,
  computeMinimumWageThreshold,
  mapHourlyResultToAdjustmentRecord,
  resolveEmployeeHourlyRateOnDate,
} from './hourlyPayrollEngine';

function makeEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 'emp-1',
    empNo: 'ATC-001',
    name: 'Tariq Hassan',
    designation: 'Mason',
    billingDesignation: 'Mason',
    department: 'Civil',
    nationality: 'India',
    qid: '29512345678',
    qidExpiry: '2027-01-01',
    passportNo: 'P123456',
    passportExpiry: '2030-01-01',
    doj: '2025-01-01',
    status: 'Active',
    basicSalary: 1200,
    housingAllowance: 0,
    foodAllowance: 0,
    transportAllowance: 0,
    otherAllowance: 0,
    otAllowance: 0,
    payType: 'Hourly',
    salaryHourlyRate: 10,
    salaryHourlyRateEffectiveDate: '2026-01-01',
    bankName: 'QNB',
    iban: 'QA00QNBA000000000000000000001',
    ...overrides,
  } as Employee;
}

function makeTimesheet(overrides: Partial<TimesheetRecord> = {}): TimesheetRecord {
  return {
    id: 'ts-1',
    employeeId: 'emp-1',
    empNo: 'ATC-001',
    employeeName: 'Tariq Hassan',
    qid: '29512345678',
    designation: 'Mason',
    billingDesignation: 'Mason',
    payType: 'Hourly',
    periodKey: '2026-12',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    periodLabel: '1 Dec 2026 to 31 Dec 2026',
    clientSummaries: [],
    clientApprovals: {},
    status: 'Contractor Approved',
    lines: [],
    totals: {
      totalHours: 0,
      normalHours: 0,
      normalOtHours: 0,
      nightOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: 0,
      workedDays: 0,
      absentDays: 0,
      leaveDays: 0,
      warningDaysCount: 0,
    },
    isInvoiced: false,
    isPaid: false,
    auditLog: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-31T00:00:00.000Z',
    updatedBy: 'Admin',
    ...overrides,
  };
}

test('Hourly payroll applies 1.00 / 1.25 / 1.50 / 1.50 / 1.50 multipliers and ignores monthly salary/allowances', () => {
  const emp = makeEmployee({
    basicSalary: 5000, // Should NEVER be used for hourly work pay
    housingAllowance: 1000,
    foodAllowance: 500,
    salaryHourlyRate: 20,
  });
  const ts = makeTimesheet({
    lines: [
      {
        id: 'l1',
        date: '2026-12-02',
        dayLabel: 'Wed',
        dayType: 'Regular',
        clientId: 'cli-1',
        clientName: 'Alpha',
        siteId: 's-1',
        siteName: 'Site A',
        breakHours: 1,
        totalHours: 12,
        normalHours: 8,
        normalOtHours: 2,
        nightOtHours: 2,
        fridayOtHours: 0,
        holidayOtHours: 0,
        attendanceFlag: 'Work',
      },
      {
        id: 'l2',
        date: '2026-12-04',
        dayLabel: 'Fri',
        dayType: 'Friday',
        clientId: 'cli-1',
        clientName: 'Alpha',
        siteId: 's-1',
        siteName: 'Site A',
        breakHours: 0,
        totalHours: 6,
        normalHours: 0,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 6,
        holidayOtHours: 0,
        attendanceFlag: 'Work',
      },
      {
        id: 'l3',
        date: '2026-12-18',
        dayLabel: 'Fri',
        dayType: 'Public Holiday',
        clientId: 'cli-1',
        clientName: 'Alpha',
        siteId: 's-1',
        siteName: 'Site A',
        breakHours: 0,
        totalHours: 4,
        normalHours: 0,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 4,
        attendanceFlag: 'Work',
      },
    ],
  });

  const out = calculateHourlyEmployeePayroll({
    employee: emp,
    periodKey: '2026-12',
    timesheets: [ts],
    rateHistory: [],
    settings: DEFAULT_PAYROLL_SETTINGS,
  });

  assert.equal(out.ok, true);
  if (!out.ok) return;
  const r = out.result;
  assert.equal(r.normalPay, 160); // 8 * 20
  assert.equal(r.normalOtPay, 50); // 2 * 20 * 1.25
  assert.equal(r.nightOtPay, 60); // 2 * 20 * 1.50
  assert.equal(r.fridayOtPay, 180); // 6 * 20 * 1.50
  assert.equal(r.holidayOtPay, 120); // 4 * 20 * 1.50
  assert.equal(r.totalWorkPay, 570);
  assert.equal(r.grossPay, 570);
  // Housing & food provided (1000/500) => min wage threshold is 1000
  assert.equal(r.minWageThresholdQAR, 1000);
  assert.equal(r.belowMinimumWage, true);
  assert.equal(r.minWageShortfallQAR, 430);
  // Verify pay was NOT auto-increased
  assert.equal(r.grossPay, 570);
});

test('Hourly payroll respects mid-month rate change and custom multipliers', () => {
  const emp = makeEmployee({ salaryHourlyRate: 12, salaryHourlyRateEffectiveDate: '2026-01-01' });
  const history: EmployeeRateHistoryRecord[] = [
    {
      id: 'rh-1',
      employeeId: 'emp-1',
      empNo: 'ATC-001',
      employeeName: 'Tariq Hassan',
      payType: 'Hourly',
      hourlyRateQAR: 10,
      basicMonthlyWageQAR: 1200,
      effectiveFrom: '2026-01-01',
      effectiveTo: '2026-12-15',
      createdAt: '2026-01-01T00:00:00.000Z',
      createdBy: 'HR',
    },
    {
      id: 'rh-2',
      employeeId: 'emp-1',
      empNo: 'ATC-001',
      employeeName: 'Tariq Hassan',
      payType: 'Hourly',
      hourlyRateQAR: 12,
      basicMonthlyWageQAR: 1200,
      effectiveFrom: '2026-12-16',
      createdAt: '2026-12-16T00:00:00.000Z',
      createdBy: 'HR',
    },
  ];

  assert.equal(resolveEmployeeHourlyRateOnDate(emp, '2026-12-10', history), 10);
  assert.equal(resolveEmployeeHourlyRateOnDate(emp, '2026-12-20', history), 12);

  const customSettings: PayrollSettings = {
    ...DEFAULT_PAYROLL_SETTINGS,
    normalOtMultiplier: 1.3,
    nightOtMultiplier: 1.6,
  };
  const ts = makeTimesheet({
    lines: [
      {
        id: 'l1', date: '2026-12-10', dayLabel: 'Thu', dayType: 'Regular', clientId: 'c1', clientName: 'C1',
        siteId: 's1', siteName: 'S1', breakHours: 0, totalHours: 10,
        normalHours: 8, normalOtHours: 2, nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0,
        attendanceFlag: 'Work',
      },
      {
        id: 'l2', date: '2026-12-20', dayLabel: 'Sun', dayType: 'Regular', clientId: 'c1', clientName: 'C1',
        siteId: 's1', siteName: 'S1', breakHours: 0, totalHours: 10,
        normalHours: 8, normalOtHours: 0, nightOtHours: 2, fridayOtHours: 0, holidayOtHours: 0,
        attendanceFlag: 'Work',
      },
    ],
  });

  const out = calculateHourlyEmployeePayroll({
    employee: emp,
    periodKey: '2026-12',
    timesheets: [ts],
    rateHistory: history,
    settings: customSettings,
  });

  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.deepEqual(out.result.effectiveRates, [10, 12]);
  assert.equal(out.result.normalPay, 8 * 10 + 8 * 12); // 176
  assert.equal(out.result.normalOtPay, 2 * 10 * 1.3); // 26
  assert.equal(out.result.nightOtPay, 38.4); // 2 * 12 * 1.6 rounded to 2 decimals
  assert.equal(out.result.totalWorkPay, 240.4);
});

test('Hourly payroll returns exceptions for NO_TIMESHEET, UNAPPROVED_TIMESHEET, and MISSING_RATE', () => {
  const empNoRate = makeEmployee({ salaryHourlyRate: undefined });

  const noTs = calculateHourlyEmployeePayroll({
    employee: makeEmployee(),
    periodKey: '2026-12',
    timesheets: [],
    rateHistory: [],
  });
  assert.equal(noTs.ok, false);
  if (!noTs.ok) assert.equal(noTs.exception.code, 'NO_TIMESHEET');

  const unapproved = calculateHourlyEmployeePayroll({
    employee: makeEmployee(),
    periodKey: '2026-12',
    timesheets: [makeTimesheet({ status: 'Supervisor Approved' })],
    rateHistory: [],
  });
  assert.equal(unapproved.ok, false);
  if (!unapproved.ok) assert.equal(unapproved.exception.code, 'UNAPPROVED_TIMESHEET');

  const missingRate = calculateHourlyEmployeePayroll({
    employee: empNoRate,
    periodKey: '2026-12',
    timesheets: [
      makeTimesheet({
        lines: [
          {
            id: 'l1', date: '2026-12-03', dayLabel: 'Thu', dayType: 'Regular', clientId: 'c1', clientName: 'C1',
            siteId: 's1', siteName: 'S1', breakHours: 0, totalHours: 8,
            normalHours: 8, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0,
            attendanceFlag: 'Work',
          },
        ],
      }),
    ],
    rateHistory: [],
  });
  assert.equal(missingRate.ok, false);
  if (!missingRate.ok) assert.equal(missingRate.exception.code, 'MISSING_RATE');
});

test('Minimum wage threshold adds 500 housing and 300 food only when not provided', () => {
  assert.equal(computeMinimumWageThreshold({ housingAllowance: 0, foodAllowance: 0 }), 1800);
  assert.equal(computeMinimumWageThreshold({ housingAllowance: 500, foodAllowance: 0 }), 1300);
  assert.equal(computeMinimumWageThreshold({ housingAllowance: 0, foodAllowance: 300 }), 1500);
  assert.equal(computeMinimumWageThreshold({ housingAllowance: 500, foodAllowance: 300 }), 1000);
});

test('mapHourlyResultToAdjustmentRecord preserves loans, deductions, manual additions, and contractualBasicSalary', () => {
  const emp = makeEmployee({ basicSalary: 1500, salaryHourlyRate: 10 });
  const ts = makeTimesheet({
    lines: [],
  });
  const out = calculateHourlyEmployeePayroll({
    employee: emp,
    periodKey: '2026-12',
    timesheets: [ts],
    rateHistory: [],
    manualAdditions: {
      approvedPaidLeave: 200,
      allowances: 150,
      minWageAdjustment: 50,
      notes: 'Manual approved adjustment',
    },
  });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(out.result.totalWorkPay, 0); // Zero hours = zero work pay
  assert.equal(out.result.grossPay, 400);

  const loans: LoanRecord[] = [
    {
      id: 'ln-1',
      employeeId: 'emp-1',
      employeeName: 'Tariq Hassan',
      type: 'Salary Advance',
      amount: 100,
      monthlyInstallment: 100,
      remainingBalance: 100,
      startDate: '2026-12-01',
      status: 'Active',
    } as unknown as LoanRecord,
  ];
  const adj = mapHourlyResultToAdjustmentRecord({
    employee: emp,
    month: 'December',
    year: 2026,
    result: out.result,
    loans,
  });

  assert.equal(adj.payType, 'Hourly');
  assert.equal(adj.basicSalary, 0);
  assert.equal(adj.contractualBasicSalary, 1500); // Retained for gratuity/leave
  assert.equal(adj.leaveSalaryAmount, 200);
  assert.equal(adj.otherAllowance, 150);
  assert.equal(adj.arrearsAmount, 50);
  assert.equal(adj.salaryAdvanceRecovery, 100);
  assert.equal(adj.grossEarnings, 400);
  assert.equal(adj.totalDeductions, 100);
  assert.equal(adj.netSalary, 300);
  assert.equal(adj.housingAllowance, 0);
  assert.equal(adj.foodAllowance, 0);
});

test('Hourly payroll aggregates clientSiteBreakdown separately across multiple clients/sites and payslip HTML renders both', async () => {
  const { generateIndividualPayslipHTML } = await import('./payslipGenerator');
  const emp = makeEmployee({ salaryHourlyRate: 15, name: 'Tariq Multi Site', empNo: '3001' });
  const ts = makeTimesheet({
    lines: [
      {
        id: 'l1', date: '2026-12-01', dayLabel: 'Tue', dayType: 'Regular',
        clientId: 'c1', clientName: 'Client-1', siteId: 's1', siteName: 'Lusail Site',
        breakHours: 1, totalHours: 10, normalHours: 8, normalOtHours: 2,
        nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0, attendanceFlag: 'Work',
      },
      {
        id: 'l2', date: '2026-12-02', dayLabel: 'Wed', dayType: 'Regular',
        clientId: 'c2', clientName: 'Client-2', siteId: 's2', siteName: 'Raslaffan',
        breakHours: 1, totalHours: 8, normalHours: 8, normalOtHours: 0,
        nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0, attendanceFlag: 'Work',
      },
      {
        id: 'l3', date: '2026-12-04', dayLabel: 'Fri', dayType: 'Friday',
        clientId: 'c2', clientName: 'Client-2', siteId: 's2', siteName: 'Raslaffan',
        breakHours: 0, totalHours: 4, normalHours: 0, normalOtHours: 0,
        nightOtHours: 0, fridayOtHours: 4, holidayOtHours: 0, attendanceFlag: 'Work',
      },
    ],
  });

  const out = calculateHourlyEmployeePayroll({
    employee: emp,
    periodKey: '2026-12',
    timesheets: [ts],
    rateHistory: [],
  });

  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(out.result.clientSiteBreakdown.length, 2);

  const c1 = out.result.clientSiteBreakdown.find(b => b.clientId === 'c1')!;
  const c2 = out.result.clientSiteBreakdown.find(b => b.clientId === 'c2')!;
  assert.equal(c1.workedDays, 1);
  assert.equal(c1.normalHours, 8);
  assert.equal(c1.normalOtHours, 2);
  assert.equal(c1.totalHours, 10);
  assert.equal(c1.totalPayQAR, 8 * 15 + 2 * 15 * 1.25); // 157.5

  assert.equal(c2.workedDays, 2);
  assert.equal(c2.normalHours, 8);
  assert.equal(c2.fridayOtHours, 4);
  assert.equal(c2.totalHours, 12);
  assert.equal(c2.totalPayQAR, 8 * 15 + 4 * 15 * 1.5); // 210

  const adj = mapHourlyResultToAdjustmentRecord({
    employee: emp,
    month: 'December',
    year: 2026,
    result: out.result,
  });
  assert.equal(adj.hourlyClientSiteBreakdown?.length, 2);

  const html = generateIndividualPayslipHTML(
    {
      emp,
      adj,
      allowances: 0,
      deductions: 0,
      netPay: adj.netSalary || 0,
    },
    { name: 'ANUPOM TRADING & CONTRACTING COMPANY', crNumber: '12345', address: 'Doha' } as any,
    'December',
    2026
  );
  assert.ok(html.includes('Working Hours by Client / Site (2 assignments)'));
  assert.ok(html.includes('Client-1'));
  assert.ok(html.includes('Lusail Site'));
  assert.ok(html.includes('Client-2'));
  assert.ok(html.includes('Raslaffan'));
  assert.ok(html.includes('Total Across All Clients / Sites'));
  assert.ok(html.includes('22.00'));
  assert.ok(html.includes('157.50'));
  assert.ok(html.includes('210.00'));
});

