import test from 'node:test';
import assert from 'node:assert/strict';
import type { Employee } from '../types';
import type {
  ClientRecord,
  DesignationRateRecord,
  TimesheetRecord,
} from '../types/operationsTypes';
import {
  buildAttachedTimesheetGroups,
  buildMonthlyInvoiceDrafts,
  computeInvoiceDashboardMetrics,
  computeInvoiceTrackerSummary,
  findOrphanTimesheets,
  findStaleOpenEmployeeAssignments,
  generateNextCreditNoteNumber,
  generateNextInvoiceNumber,
  isEmployeeActiveForDirectory,
  isEmployeeEligibleForInvoicing,
  isStaleOpenAssignment,
  recalculateInvoiceTotals,
} from './monthlyInvoiceEngine';
import { buildLiveAttendanceTimesheets } from './attendanceRealtimeBridge';
import { DEFAULT_TIMESHEET_SETTINGS } from './timesheetEngine';

const clients: ClientRecord[] = [
  {
    id: 'cli-1',
    code: 'ATC-CL-001',
    name: 'Gulf Construct Co.',
    type: 'Client',
    paymentTermsDays: 45,
    status: 'Active',
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy: 'Admin',
    updatedAt: '2026-01-01T00:00:00.000Z',
    updatedBy: 'Admin',
  },
  {
    id: 'cli-2',
    code: 'ATC-CL-002',
    name: 'Doha Marine LLC',
    type: 'Contractor',
    paymentTermsDays: 30,
    status: 'Active',
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy: 'Admin',
    updatedAt: '2026-01-01T00:00:00.000Z',
    updatedBy: 'Admin',
  },
];

const employees: Employee[] = [
  {
    id: 'emp-1',
    empNo: 'ATC-101',
    name: 'Imran Khan',
    qid: '29000000001',
    designation: 'Electrician',
    billingDesignation: 'Electrician',
    payType: 'Hourly',
    salaryHourlyRate: 10, // Salary rate MUST NEVER be used for invoicing
  } as Employee,
];

const rates: DesignationRateRecord[] = [
  // General rate for cli-1 (first half of Dec)
  {
    id: 'r-gen-1',
    clientId: 'cli-1',
    designation: 'ELECTRICIAN',
    normalRateQAR: 25,
    normalOtRateQAR: 31.25,
    fridayOtRateQAR: 37.5,
    holidayOtRateQAR: 37.5,
    effectiveFrom: '2026-12-01',
    effectiveTo: '2026-12-15',
    createdAt: '2026-12-01T00:00:00.000Z',
    createdBy: 'Admin',
  },
  // General rate revision for cli-1 (second half of Dec, explicit Night OT rate)
  {
    id: 'r-gen-2',
    clientId: 'cli-1',
    designation: 'ELECTRICIAN',
    normalRateQAR: 28,
    normalOtRateQAR: 35,
    nightOtRateQAR: 42,
    fridayOtRateQAR: 42,
    holidayOtRateQAR: 42,
    effectiveFrom: '2026-12-16',
    createdAt: '2026-12-16T00:00:00.000Z',
    createdBy: 'Admin',
  },
  // Site-specific override for cli-1 Site B
  {
    id: 'r-site-b',
    clientId: 'cli-1',
    siteId: 'site-b',
    siteName: 'Lusail Tower',
    designation: 'ELECTRICIAN',
    normalRateQAR: 30,
    normalOtRateQAR: 37.5,
    fridayOtRateQAR: 45,
    holidayOtRateQAR: 45,
    effectiveFrom: '2026-12-01',
    createdAt: '2026-12-01T00:00:00.000Z',
    createdBy: 'Admin',
  },
];

test('Sequential numbering generates ATC-INV-YYYYMM-0001 and ATC-CN-YYYYMM-0001', () => {
  assert.equal(generateNextInvoiceNumber([], '2026-12'), 'ATC-INV-202612-0001');
  assert.equal(
    generateNextInvoiceNumber([{ invoiceNo: 'ATC-INV-202612-0001' }, { invoiceNo: 'ATC-INV-202612-0004' }], '2026-12'),
    'ATC-INV-202612-0005'
  );
  assert.equal(generateNextCreditNoteNumber([{ creditNoteNo: 'ATC-CN-202612-0002' }], '2026-12'), 'ATC-CN-202612-0003');
});

test('Invoice engine splits mid-period rates, overrides general with site rate, defaults Night OT to Normal OT, skips invoiced lines, and captures missing rates', () => {
  const timesheets: TimesheetRecord[] = [
    {
      id: 'ts-1',
      employeeId: 'emp-1',
      empNo: 'ATC-101',
      employeeName: 'Imran Khan',
      qid: '29000000001',
      designation: 'Electrician',
      billingDesignation: 'Electrician',
      payType: 'Hourly',
      periodKey: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      periodLabel: '1 Dec 2026 to 31 Dec 2026',
      clientSummaries: [],
      clientApprovals: {},
      status: 'Contractor Approved',
      isInvoiced: false,
      isPaid: false,
      totals: {
        totalHours: 0, normalHours: 0, normalOtHours: 0, nightOtHours: 0,
        fridayOtHours: 0, holidayOtHours: 0, workedDays: 0, absentDays: 0, leaveDays: 0, warningDaysCount: 0,
      },
      auditLog: [],
      createdAt: '', updatedAt: '', updatedBy: '',
      lines: [
        // Dec 10 on cli-1 general site (uses r-gen-1: Night OT defaults to normalOtRateQAR 31.25)
        {
          id: 'l1', date: '2026-12-10', dayLabel: 'Thu', dayType: 'Regular', clientId: 'cli-1', clientName: 'Gulf Construct Co.',
          siteId: 'site-a', siteName: 'Site A', breakHours: 0, totalHours: 11,
          normalHours: 8, normalOtHours: 1, nightOtHours: 2, fridayOtHours: 0, holidayOtHours: 0,
          attendanceFlag: 'Work',
        },
        // Dec 20 on cli-1 general site (uses r-gen-2: explicit Night OT rate 42)
        {
          id: 'l2', date: '2026-12-20', dayLabel: 'Sun', dayType: 'Regular', clientId: 'cli-1', clientName: 'Gulf Construct Co.',
          siteId: 'site-a', siteName: 'Site A', breakHours: 0, totalHours: 10,
          normalHours: 8, normalOtHours: 0, nightOtHours: 2, fridayOtHours: 0, holidayOtHours: 0,
          attendanceFlag: 'Work',
        },
        // Dec 12 on cli-1 site-b (site rate overrides general: 30/hr)
        {
          id: 'l3', date: '2026-12-12', dayLabel: 'Sat', dayType: 'Regular', clientId: 'cli-1', clientName: 'Gulf Construct Co.',
          siteId: 'site-b', siteName: 'Lusail Tower', breakHours: 0, totalHours: 8,
          normalHours: 8, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0,
          attendanceFlag: 'Work',
        },
        // Already invoiced line — must be SKIPPED
        {
          id: 'l4', date: '2026-12-13', dayLabel: 'Sun', dayType: 'Regular', clientId: 'cli-1', clientName: 'Gulf Construct Co.',
          siteId: 'site-a', siteName: 'Site A', breakHours: 0, totalHours: 8,
          normalHours: 8, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0,
          attendanceFlag: 'Work',
          invoicedInvoiceId: 'minv_old', invoicedInvoiceNo: 'ATC-INV-202612-0001',
        },
        // Prorated to cli-2 with NO approved rate => must appear in exceptions list!
        {
          id: 'l5', date: '2026-12-14', dayLabel: 'Mon', dayType: 'Regular', clientId: 'cli-2', clientName: 'Doha Marine LLC',
          siteId: 'site-m', siteName: 'Marine Yard', breakHours: 0, totalHours: 8,
          normalHours: 8, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0,
          attendanceFlag: 'Work',
        },
      ],
    },
  ];

  const { drafts, exceptions } = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    invoiceDate: '2026-12-31',
    timesheets,
    clients,
    designationRates: rates,
    employees,
    employeeRateHistory: [],
    existingInvoices: [],
    actorName: 'Finance',
    actorRole: 'Accounts',
  });

  assert.equal(drafts.length, 2);
  assert.equal(exceptions.length, 1);
  assert.equal(exceptions[0].clientId, 'cli-2');

  const inv1 = drafts.find(d => d.clientId === 'cli-1')!;
  assert.equal(inv1.invoiceNo, 'ATC-INV-202612-0001');
  assert.equal(inv1.dueDate, '2027-02-14'); // +45 days from 2026-12-31
  assert.equal(inv1.lines.length, 3); // 2 split rows for Site A + 1 row for Site B
  assert.equal(inv1.exceptions.length, 0);

  const siteARow1 = inv1.lines.find(l => l.siteId === 'site-a' && l.rateEffectiveFrom === '2026-12-01')!;
  assert.equal(siteARow1.nightOtRateQAR, 31.25); // Fell back to Normal OT rate
  assert.equal(siteARow1.lineTotalQAR, 8 * 25 + 1 * 31.25 + 2 * 31.25); // 293.75

  const siteARow2 = inv1.lines.find(l => l.siteId === 'site-a' && l.rateEffectiveFrom === '2026-12-16')!;
  assert.equal(siteARow2.nightOtRateQAR, 42); // Explicit Night OT rate
  assert.equal(siteARow2.lineTotalQAR, 8 * 28 + 2 * 42); // 308

  const siteBRow = inv1.lines.find(l => l.siteId === 'site-b')!;
  assert.equal(siteBRow.normalRateQAR, 30); // Site rate overrode general rate
  assert.equal(siteBRow.lineTotalQAR, 240);

  assert.equal(inv1.subtotalLinesQAR, 841.75);
  assert.equal(inv1.grossTotalQAR, 841.75);

  const inv2 = drafts.find(d => d.clientId === 'cli-2')!;
  assert.equal(inv2.invoiceNo, 'ATC-INV-202612-0002');
  assert.equal(inv2.exceptions.length, 1);

  // Check manual adjustment, retention, advance, and dashboard metrics
  const recalced = recalculateInvoiceTotals({
    lines: inv1.lines,
    manualAdjustments: [
      { id: 'a1', type: 'Addition', description: 'Mobilization', reason: 'Site setup', amountQAR: 100 },
      { id: 'a2', type: 'Deduction', description: 'Penalty', reason: 'Late delivery', amountQAR: 41.75 },
    ],
    retentionPercent: 10,
    advanceDeductionQAR: 50,
    amountPaidQAR: 200,
  });
  assert.equal(recalced.adjustmentsNetQAR, 58.25);
  assert.equal(recalced.grossTotalQAR, 900);
  assert.equal(recalced.retentionDeductionQAR, 90);
  assert.equal(recalced.netReceivableQAR, 760);
  assert.equal(recalced.balanceDueQAR, 560);

  const metrics = computeInvoiceDashboardMetrics({
    invoices: [{ ...inv1, status: 'Issued', ...recalced }],
    timesheets,
    periodKey: '2026-12',
  });
  assert.equal(metrics.totalBilledQAR, 900);
  assert.equal(metrics.totalOutstandingQAR, 560);
  assert.equal(metrics.uninvoicedApprovedHours, 37); // l1+l2+l3+l5 are uninvoiced in sample ts (l4 is locked)
  // Estimated wage cost: (8*10 + 1*12.5 + 2*15) + (8*10 + 2*15) + (8*10) = 122.5 + 110 + 80 = 312.5
  assert.equal(metrics.totalWageCostQAR, 312.5);
  assert.equal(metrics.totalMarginQAR, 587.5);
});

test('Employee Directory client/site/designation overrides stale single-client timesheet and picks approved rate from Client Register', () => {
  const empAnil: Employee = {
    id: 'emp-2020',
    empNo: '2020',
    name: 'ANIL IYER',
    qid: '28947135391',
    designation: 'MASON',
    billingDesignation: 'MASON',
    clientId: 'cli-2',
    clientName: 'Doha Marine LLC',
    siteId: 'site-raslaffan',
    siteName: 'Raslaffan',
    assignmentEffectiveDate: '2026-12-01',
    payType: 'Hourly',
    salaryHourlyRate: 12,
  } as Employee;

  // Stale saved timesheet still shows Client-1 / Doha-1 on header & auto-generated lines
  const staleSheet: TimesheetRecord = {
    id: 'ts-2020',
    employeeId: 'emp-2020',
    empNo: '2020',
    employeeName: 'ANIL IYER',
    qid: '28947135391',
    designation: 'HELPER',
    billingDesignation: 'HELPER',
    payType: 'Hourly',
    periodKey: '2026-12',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    periodLabel: '1 Dec 2026 to 31 Dec 2026',
    primaryClientId: 'cli-1',
    primaryClientName: 'Gulf Construct Co.',
    primarySiteId: 'site-doha-1',
    primarySiteName: 'Doha-1',
    clientSummaries: [],
    clientApprovals: {},
    status: 'Draft',
    isInvoiced: false,
    isPaid: false,
    totals: {
      totalHours: 8, normalHours: 8, normalOtHours: 0, nightOtHours: 0,
      fridayOtHours: 0, holidayOtHours: 0, workedDays: 1, absentDays: 0, leaveDays: 0, warningDaysCount: 0,
    },
    auditLog: [],
    createdAt: '', updatedAt: '', updatedBy: '',
    lines: [
      {
        id: 'l-stale-1',
        date: '2026-12-01',
        dayLabel: 'Tue',
        dayType: 'Regular',
        clientId: 'cli-1',
        clientName: 'Gulf Construct Co.',
        siteId: 'site-doha-1',
        siteName: 'Doha-1',
        breakHours: 1,
        totalHours: 8,
        normalHours: 8,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        attendanceFlag: 'Work',
        source: 'DefaultTemplate',
      },
    ],
  };

  // Approved rate for Client-2 MASON was saved under an older site ID on the same client
  const cli2Rates: DesignationRateRecord[] = [
    ...rates,
    {
      id: 'r-cli2-mason',
      clientId: 'cli-2',
      siteId: 'site-old-cli2',
      siteName: 'Old Yard',
      designation: 'MASON',
      normalRateQAR: 22,
      normalOtRateQAR: 27.5,
      fridayOtRateQAR: 33,
      holidayOtRateQAR: 33,
      effectiveFrom: '2026-12-01',
      createdAt: '2026-12-01T00:00:00.000Z',
      createdBy: 'Admin',
    },
  ];

  // Live invoice draft should place ANIL under Client-2 ONLY (not Client-1) with MASON rate 22.00
  const res = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    invoiceDate: '2026-12-26',
    timesheets: [staleSheet],
    clients,
    designationRates: cli2Rates,
    employees: [empAnil],
    employeeRateHistory: [],
    existingInvoices: [],
    sourceMode: 'live_attendance',
    groupByClientAndSite: true,
    actorName: 'Finance',
    actorRole: 'Accounts',
  });

  assert.equal(res.exceptions.length, 0);
  assert.equal(res.drafts.length, 1);
  assert.equal(res.drafts[0].clientId, 'cli-2');
  assert.equal(res.drafts[0].siteFilterId, 'site-raslaffan');
  assert.equal(res.drafts[0].lines[0].billingDesignation, 'MASON');
  assert.equal(res.drafts[0].lines[0].normalRateQAR, 22);
  assert.equal(res.drafts[0].grossTotalQAR, 176);

  // Conflicting rates under same client must NOT be guessed silently
  const conflictingRates: DesignationRateRecord[] = [
    ...cli2Rates,
    {
      id: 'r-cli2-mason-2',
      clientId: 'cli-2',
      siteId: 'site-other-cli2',
      siteName: 'Other Yard',
      designation: 'MASON',
      normalRateQAR: 26,
      normalOtRateQAR: 32.5,
      fridayOtRateQAR: 39,
      holidayOtRateQAR: 39,
      effectiveFrom: '2026-12-01',
      createdAt: '2026-12-01T00:00:00.000Z',
      createdBy: 'Admin',
    },
  ];
  const conflictRes = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    invoiceDate: '2026-12-26',
    timesheets: [staleSheet],
    clients,
    designationRates: conflictingRates,
    employees: [empAnil],
    employeeRateHistory: [],
    existingInvoices: [],
    sourceMode: 'live_attendance',
    actorName: 'Finance',
    actorRole: 'Accounts',
  });
  assert.equal(conflictRes.exceptions.length, 1);
  assert.match(conflictRes.exceptions[0].message, /Multiple site rates exist/);

  // Later effectiveFrom date gives actionable hint pointing to Client Register
  const laterRateOnly: DesignationRateRecord[] = [
    {
      id: 'r-cli2-late',
      clientId: 'cli-2',
      designation: 'MASON',
      normalRateQAR: 22,
      normalOtRateQAR: 27.5,
      fridayOtRateQAR: 33,
      holidayOtRateQAR: 33,
      effectiveFrom: '2026-12-26',
      createdAt: '2026-12-26T00:00:00.000Z',
      createdBy: 'Admin',
    },
  ];
  const lateRes = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    invoiceDate: '2026-12-26',
    timesheets: [staleSheet],
    clients,
    designationRates: laterRateOnly,
    employees: [empAnil],
    employeeRateHistory: [],
    existingInvoices: [],
    sourceMode: 'live_attendance',
    actorName: 'Finance',
    actorRole: 'Accounts',
  });
  assert.equal(lateRes.exceptions.length, 1);
  assert.match(lateRes.exceptions[0].message, /starts on 2026-12-26/);
});

test('Selecting Client-1 excludes Unassigned & Client-2 employees with stale Client-1 sheets, and prorates mid-month transfers by Start/End Day', () => {
  const empUnassigned: Employee = {
    id: 'emp-unassigned',
    empNo: '2017',
    name: 'FERNANDO AQUINO',
    qid: '29152462441',
    designation: 'FOREMAN',
    billingDesignation: 'FOREMAN',
    clientId: '', // Unassigned / Office / Pool — must NOT be billed under Client-1!
    payType: 'Hourly',
    salaryHourlyRate: 10,
  } as Employee;

  const empLateCli2: Employee = {
    id: 'emp-cli2-late',
    empNo: '2016',
    name: 'IMRAN RAZA',
    qid: '28317634247',
    designation: 'ELECTRICIAN',
    billingDesignation: 'ELECTRICIAN',
    clientId: 'cli-2',
    clientName: 'Doha Marine LLC',
    assignmentEffectiveDate: '2026-12-26', // Even with late effective date, must NOT leak Dec 1-25 into Client-1!
    payType: 'Hourly',
    salaryHourlyRate: 12,
  } as Employee;

  const empTransfer: Employee = {
    id: 'emp-transfer',
    empNo: '2013',
    name: 'EDUARDO SANTOS',
    qid: '29597705310',
    designation: 'ELECTRICIAN',
    billingDesignation: 'ELECTRICIAN',
    clientId: 'cli-2',
    clientName: 'Doha Marine LLC',
    payType: 'Hourly',
    salaryHourlyRate: 10,
  } as Employee;

  const makeSheet = (emp: Employee, dates: string[], staleCliId = 'cli-1'): TimesheetRecord => ({
    id: `ts-${emp.id}`,
    employeeId: emp.id,
    empNo: emp.empNo,
    employeeName: emp.name,
    qid: emp.qid,
    designation: emp.designation,
    billingDesignation: emp.billingDesignation,
    payType: 'Hourly',
    periodKey: '2026-12',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    periodLabel: '1 Dec 2026 to 31 Dec 2026',
    primaryClientId: staleCliId,
    primaryClientName: 'Gulf Construct Co.',
    clientSummaries: [],
    clientApprovals: {},
    status: 'Draft',
    isInvoiced: false,
    isPaid: false,
    totals: {
      totalHours: dates.length * 8, normalHours: dates.length * 8, normalOtHours: 0, nightOtHours: 0,
      fridayOtHours: 0, holidayOtHours: 0, workedDays: dates.length, absentDays: 0, leaveDays: 0, warningDaysCount: 0,
    },
    auditLog: [],
    createdAt: '', updatedAt: '', updatedBy: '',
    lines: dates.map(d => ({
      id: `l-${emp.id}-${d}`,
      date: d,
      dayLabel: 'Tue',
      dayType: 'Regular',
      clientId: staleCliId,
      clientName: 'Gulf Construct Co.',
      breakHours: 1,
      totalHours: 8,
      normalHours: 8,
      normalOtHours: 0,
      nightOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: 0,
      attendanceFlag: 'Work',
      source: 'DefaultTemplate',
    })),
  });

  const tsUnassigned = makeSheet(empUnassigned, ['2026-12-01', '2026-12-02']);
  const tsLateCli2 = makeSheet(empLateCli2, ['2026-12-01', '2026-12-02']);
  // Worked 4 days: Dec 10, 12 on Client-1; Dec 16, 17 on Client-2
  const tsTransfer = makeSheet(empTransfer, ['2026-12-10', '2026-12-12', '2026-12-16', '2026-12-17']);

  const assignments = [
    {
      id: 'a-cli1',
      employeeId: empTransfer.id,
      empNo: empTransfer.empNo,
      employeeName: empTransfer.name,
      clientId: 'cli-1',
      clientName: 'Gulf Construct Co.',
      fromDate: '2026-12-01',
      toDate: '2026-12-15',
      createdAt: '2026-12-01T00:00:00.000Z',
      createdBy: 'HR',
    },
    {
      id: 'a-cli2',
      employeeId: empTransfer.id,
      empNo: empTransfer.empNo,
      employeeName: empTransfer.name,
      clientId: 'cli-2',
      clientName: 'Doha Marine LLC',
      fromDate: '2026-12-16',
      toDate: '2026-12-31',
      createdAt: '2026-12-16T00:00:00.000Z',
      createdBy: 'HR',
    },
  ];

  const bothRates: DesignationRateRecord[] = [
    ...rates,
    {
      id: 'r-cli2-elec',
      clientId: 'cli-2',
      designation: 'ELECTRICIAN',
      normalRateQAR: 20,
      normalOtRateQAR: 25,
      fridayOtRateQAR: 30,
      holidayOtRateQAR: 30,
      effectiveFrom: '2026-12-01',
      createdAt: '2026-12-01T00:00:00.000Z',
      createdBy: 'Admin',
    },
  ];

  // Selecting Client-1 must include ONLY empTransfer's 2 days (16h) — NOT unassigned, NOT cli-2!
  const cli1Res = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    clientId: 'cli-1',
    invoiceDate: '2026-12-26',
    timesheets: [tsUnassigned, tsLateCli2, tsTransfer],
    clients,
    designationRates: bothRates,
    employees: [empUnassigned, empLateCli2, empTransfer],
    employeeAssignments: assignments,
    employeeRateHistory: [],
    existingInvoices: [],
    sourceMode: 'live_attendance',
    actorName: 'Finance',
    actorRole: 'Accounts',
  });
  assert.equal(cli1Res.drafts.length, 1);
  assert.equal(cli1Res.drafts[0].lines.length, 1);
  assert.equal(cli1Res.drafts[0].lines[0].employeeId, empTransfer.id);
  assert.equal(cli1Res.drafts[0].lines[0].totalHours, 16); // Dec 10 + Dec 12 ONLY!

  // Selecting Client-2 must include empLateCli2 (16h) AND empTransfer's 2 days (16h) — NOT unassigned!
  const cli2Res = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    clientId: 'cli-2',
    invoiceDate: '2026-12-26',
    timesheets: [tsUnassigned, tsLateCli2, tsTransfer],
    clients,
    designationRates: bothRates,
    employees: [empUnassigned, empLateCli2, empTransfer],
    employeeAssignments: assignments,
    employeeRateHistory: [],
    existingInvoices: [],
    sourceMode: 'live_attendance',
    actorName: 'Finance',
    actorRole: 'Accounts',
  });
  assert.equal(cli2Res.drafts.length, 1);
  assert.equal(cli2Res.drafts[0].lines.length, 2);
  const trLine = cli2Res.drafts[0].lines.find(l => l.employeeId === empTransfer.id)!;
  assert.equal(trLine.totalHours, 16); // Dec 16 + Dec 17 ONLY!
  const lateLine = cli2Res.drafts[0].lines.find(l => l.employeeId === empLateCli2.id)!;
  assert.equal(lateLine.totalHours, 16); // Dec 1 + Dec 2!
});

test('Stale open-ended assignments, mismatched employeeId (matching empNo), and single-client Manual lines do not leak Client-2 employees into Client-1', () => {
  const empAnil: Employee = {
    id: 'emp-2020-dir',
    empNo: '2020',
    name: 'ANIL IYER',
    qid: '28947135391',
    designation: 'MASON',
    billingDesignation: 'MASON',
    clientId: 'cli-2',
    clientName: 'Doha Marine LLC',
    siteId: 'site-raslaffan',
    siteName: 'Raslaffan',
    assignmentEffectiveDate: '2026-12-01',
    payType: 'Hourly',
    salaryHourlyRate: 12,
  } as Employee;

  const assignments = [
    // Stale open-ended assignment pointing to Client-1 while Employee Directory says Client-2
    {
      id: 'a-stale-open',
      employeeId: 'emp-2020-dir',
      empNo: '2020',
      employeeName: 'ANIL IYER',
      clientId: 'cli-1',
      clientName: 'Gulf Construct Co.',
      siteId: 'site-lusail',
      siteName: 'Lusail Project',
      fromDate: '2026-12-01',
      createdAt: '2026-12-01T00:00:00.000Z',
      createdBy: 'HR',
    },
    // Bounded history window — MUST NOT be flagged as stale
    {
      id: 'a-bounded',
      employeeId: 'emp-2020-dir',
      empNo: '2020',
      employeeName: 'ANIL IYER',
      clientId: 'cli-1',
      clientName: 'Gulf Construct Co.',
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
      createdAt: '2026-11-01T00:00:00.000Z',
      createdBy: 'HR',
    },
    // Open-ended row matching current Employee Directory client — MUST NOT be flagged
    {
      id: 'a-current-ok',
      employeeId: 'emp-2020-dir',
      empNo: '2020',
      employeeName: 'ANIL IYER',
      clientId: 'cli-2',
      clientName: 'Doha Marine LLC',
      siteId: 'site-raslaffan',
      siteName: 'Raslaffan',
      fromDate: '2026-12-01',
      createdAt: '2026-12-01T01:00:00.000Z',
      createdBy: 'HR',
    },
    // Future transfer — MUST NOT be flagged as stale
    {
      id: 'a-future',
      employeeId: 'emp-2020-dir',
      empNo: '2020',
      employeeName: 'ANIL IYER',
      clientId: 'cli-1',
      clientName: 'Gulf Construct Co.',
      fromDate: '2027-01-01',
      createdAt: '2026-12-20T00:00:00.000Z',
      createdBy: 'HR',
    },
  ];

  // Check predicate directly
  assert.equal(isStaleOpenAssignment(assignments[0], empAnil, '2026-12-26'), true);
  assert.equal(isStaleOpenAssignment(assignments[1], empAnil, '2026-12-26'), false);
  assert.equal(isStaleOpenAssignment(assignments[2], empAnil, '2026-12-26'), false);
  assert.equal(isStaleOpenAssignment(assignments[3], empAnil, '2026-12-26'), false);

  const staleFound = findStaleOpenEmployeeAssignments(assignments, [empAnil], '2026-12-26');
  assert.equal(staleFound.length, 1);
  assert.equal(staleFound[0].assignment.id, 'a-stale-open');

  // Timesheet has a different employeeId ('legacy-emp-2020') but matches via empNo '2020',
  // and carries a single-client stale 'Manual' line pointing to Client-1.
  const staleManualSheet: TimesheetRecord = {
    id: 'ts-anil-manual',
    employeeId: 'legacy-emp-2020',
    empNo: '2020',
    employeeName: 'ANIL IYER',
    qid: '28947135391',
    designation: 'MASON',
    billingDesignation: 'MASON',
    payType: 'Hourly',
    periodKey: '2026-12',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    periodLabel: '1 Dec 2026 to 31 Dec 2026',
    primaryClientId: 'cli-1',
    primaryClientName: 'Gulf Construct Co.',
    clientSummaries: [],
    clientApprovals: {},
    status: 'Draft',
    isInvoiced: false,
    isPaid: false,
    totals: {
      totalHours: 16, normalHours: 16, normalOtHours: 0, nightOtHours: 0,
      fridayOtHours: 0, holidayOtHours: 0, workedDays: 2, absentDays: 0, leaveDays: 0, warningDaysCount: 0,
    },
    auditLog: [],
    createdAt: '', updatedAt: '', updatedBy: '',
    lines: [
      {
        id: 'l-man-1',
        date: '2026-12-01',
        dayLabel: 'Tue',
        dayType: 'Regular',
        clientId: 'cli-1',
        clientName: 'Gulf Construct Co.',
        siteId: 'site-lusail',
        siteName: 'Lusail Project',
        breakHours: 1,
        totalHours: 8,
        normalHours: 8,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        attendanceFlag: 'Work',
        source: 'Manual',
      },
      {
        id: 'l-man-2',
        date: '2026-12-02',
        dayLabel: 'Wed',
        dayType: 'Regular',
        clientId: 'cli-1',
        clientName: 'Gulf Construct Co.',
        siteId: 'site-lusail',
        siteName: 'Lusail Project',
        breakHours: 1,
        totalHours: 8,
        normalHours: 8,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        attendanceFlag: 'Work',
        source: 'Manual',
      },
    ],
  };

  const masonRates: DesignationRateRecord[] = [
    ...rates,
    {
      id: 'r-cli2-mason-ok',
      clientId: 'cli-2',
      designation: 'MASON',
      normalRateQAR: 18,
      normalOtRateQAR: 22.5,
      fridayOtRateQAR: 27,
      holidayOtRateQAR: 27,
      effectiveFrom: '2026-12-01',
      createdAt: '2026-12-01T00:00:00.000Z',
      createdBy: 'Admin',
    },
  ];

  // Selecting Client-1 must exclude ANIL completely (0 drafts)
  const cli1Res = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    clientId: 'cli-1',
    invoiceDate: '2026-12-26',
    timesheets: [staleManualSheet],
    clients,
    designationRates: masonRates,
    employees: [empAnil],
    employeeAssignments: [assignments[0]], // Even when ONLY the stale open-ended row exists
    employeeRateHistory: [],
    existingInvoices: [],
    sourceMode: 'live_attendance',
    actorName: 'Finance',
    actorRole: 'Accounts',
  });
  assert.equal(cli1Res.drafts.length, 0);

  // Selecting Client-2 must bill ANIL under Client-2 / Raslaffan for all 16h
  const cli2Res = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    clientId: 'cli-2',
    invoiceDate: '2026-12-26',
    timesheets: [staleManualSheet],
    clients,
    designationRates: masonRates,
    employees: [empAnil],
    employeeAssignments: [assignments[0]],
    employeeRateHistory: [],
    existingInvoices: [],
    sourceMode: 'live_attendance',
    actorName: 'Finance',
    actorRole: 'Accounts',
  });
  assert.equal(cli2Res.drafts.length, 1);
  assert.equal(cli2Res.drafts[0].clientId, 'cli-2');
  assert.equal(cli2Res.drafts[0].lines.length, 1);
  assert.equal(cli2Res.drafts[0].lines[0].siteName, 'Raslaffan');
  assert.equal(cli2Res.drafts[0].lines[0].totalHours, 16);
  assert.equal(cli2Res.drafts[0].lines[0].normalRateQAR, 18);
  assert.equal(cli2Res.drafts[0].grossTotalQAR, 288);
});

test('Deleted/orphan employees and inactive employees without lastWorkingDay are permanently excluded from live timesheets and invoice preparation', () => {
  const empActive: Employee = {
    id: 'emp-active',
    empNo: '3001',
    name: 'ACTIVE WORKER',
    qid: '29000003001',
    designation: 'ELECTRICIAN',
    billingDesignation: 'ELECTRICIAN',
    clientId: 'cli-1',
    clientName: 'Gulf Construct Co.',
    status: 'Active',
    payType: 'Hourly',
    salaryHourlyRate: 12,
  } as Employee;

  const empSoftDeleted = {
    id: 'emp-soft-del',
    empNo: '3002',
    name: 'SOFT DELETED WORKER',
    qid: '29000003002',
    designation: 'ELECTRICIAN',
    billingDesignation: 'ELECTRICIAN',
    clientId: 'cli-1',
    clientName: 'Gulf Construct Co.',
    status: 'Active',
    _deleted: true,
    payType: 'Hourly',
    salaryHourlyRate: 12,
  } as unknown as Employee;

  const empInactiveNoLwd: Employee = {
    id: 'emp-inactive-nolwd',
    empNo: '3003',
    name: 'INACTIVE NO LWD',
    qid: '29000003003',
    designation: 'ELECTRICIAN',
    billingDesignation: 'ELECTRICIAN',
    clientId: 'cli-1',
    clientName: 'Gulf Construct Co.',
    status: 'Inactive',
    payType: 'Hourly',
    salaryHourlyRate: 12,
  } as Employee;

  const empExitedMidMonth: Employee = {
    id: 'emp-exited-mid',
    empNo: '3004',
    name: 'EXITED MID MONTH',
    qid: '29000003004',
    designation: 'ELECTRICIAN',
    billingDesignation: 'ELECTRICIAN',
    clientId: 'cli-1',
    clientName: 'Gulf Construct Co.',
    status: 'Resigned',
    lastWorkingDay: '2026-12-10',
    payType: 'Hourly',
    salaryHourlyRate: 12,
  } as Employee;

  assert.equal(isEmployeeActiveForDirectory(empActive), true);
  assert.equal(isEmployeeActiveForDirectory(empSoftDeleted), false);
  assert.equal(isEmployeeActiveForDirectory(empInactiveNoLwd), false);
  assert.equal(isEmployeeActiveForDirectory({ ...empActive, is_active: false } as Employee), false);
  assert.equal(isEmployeeActiveForDirectory({ ...empActive, eosbSettled: true } as Employee), false);
  assert.equal(isEmployeeEligibleForInvoicing(empInactiveNoLwd, '2026-12-01', '2026-12-31'), false);
  assert.equal(isEmployeeEligibleForInvoicing(empExitedMidMonth, '2026-12-01', '2026-12-31'), true);
  assert.equal(isEmployeeEligibleForInvoicing(empExitedMidMonth, '2027-01-01', '2027-01-31'), false);

  const makeSheet = (empId: string, empNo: string, name: string, dates: string[], isInvoiced = false): TimesheetRecord => ({
    id: `ts-${empId}`,
    employeeId: empId,
    empNo,
    employeeName: name,
    qid: '29000009999',
    designation: 'ELECTRICIAN',
    billingDesignation: 'ELECTRICIAN',
    payType: 'Hourly',
    periodKey: '2026-12',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    periodLabel: '1 Dec 2026 to 31 Dec 2026',
    primaryClientId: 'cli-1',
    primaryClientName: 'Gulf Construct Co.',
    clientSummaries: [],
    clientApprovals: {},
    status: 'Draft',
    isInvoiced,
    isPaid: false,
    totals: {
      totalHours: dates.length * 8, normalHours: dates.length * 8, normalOtHours: 0, nightOtHours: 0,
      fridayOtHours: 0, holidayOtHours: 0, workedDays: dates.length, absentDays: 0, leaveDays: 0, warningDaysCount: 0,
    },
    auditLog: [],
    createdAt: '', updatedAt: '', updatedBy: '',
    lines: dates.map(d => ({
      id: `l-${empId}-${d}`,
      date: d,
      dayLabel: 'Tue',
      dayType: 'Regular',
      clientId: 'cli-1',
      clientName: 'Gulf Construct Co.',
      breakHours: 1,
      totalHours: 8,
      normalHours: 8,
      normalOtHours: 0,
      nightOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: 0,
      attendanceFlag: 'Work',
      source: 'Manual',
    })),
  });

  const tsDeletedAbsent = makeSheet('emp-deleted-gone', '2020', 'DELETED ANIL', ['2026-12-01', '2026-12-02']);
  const tsDeletedInvoiced = makeSheet('emp-deleted-inv', '2021', 'DELETED INVOICED', ['2026-12-01'], true);
  const tsSoftDeleted = makeSheet('emp-soft-del', '3002', 'SOFT DELETED WORKER', ['2026-12-01']);
  const tsInactiveNoLwd = makeSheet('emp-inactive-nolwd', '3003', 'INACTIVE NO LWD', ['2026-12-01']);
  const tsExitedMid = makeSheet('emp-exited-mid', '3004', 'EXITED MID MONTH', ['2026-12-10', '2026-12-12']);
  const tsActive = makeSheet('emp-active', '3001', 'ACTIVE WORKER', ['2026-12-01']);

  const allEmployees = [empActive, empSoftDeleted, empInactiveNoLwd, empExitedMidMonth];
  const allSheets = [tsDeletedAbsent, tsDeletedInvoiced, tsSoftDeleted, tsInactiveNoLwd, tsExitedMid, tsActive];

  // Orphan detector flags ONLY uninvoiced deleted-employee sheets (never invoiced or live employees)
  const orphans = findOrphanTimesheets(allSheets, allEmployees);
  assert.deepEqual(
    orphans.map(o => o.id).sort(),
    ['ts-emp-deleted-gone', 'ts-emp-soft-del']
  );

  // Live attendance bridge MUST drop deleted/orphan timesheets completely
  const live = buildLiveAttendanceTimesheets({
    employees: allEmployees,
    attendanceRecords: [],
    existingTimesheets: allSheets,
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    assignments: [],
    holidays: [],
    settings: DEFAULT_TIMESHEET_SETTINGS,
    fillDefaultPresentHours: true,
  });
  assert.deepEqual(
    live.timesheets.map(s => s.employeeId).sort(),
    ['emp-active', 'emp-exited-mid', 'emp-inactive-nolwd']
  );

  // Inactive employee with NO lastWorkingDay must NOT get auto-filled default 8h shifts
  const inactiveMerged = live.timesheets.find(s => s.employeeId === 'emp-inactive-nolwd')!;
  assert.equal(inactiveMerged.totals.totalHours, 8);

  // Invoice builder MUST include ONLY empActive (8h) and empExitedMid (8h up to Dec 10 — Dec 12 excluded!)
  const invRes = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    clientId: 'cli-1',
    invoiceDate: '2026-12-26',
    timesheets: allSheets,
    clients,
    designationRates: rates,
    employees: allEmployees,
    employeeAssignments: [],
    employeeRateHistory: [],
    existingInvoices: [],
    sourceMode: 'live_attendance',
    actorName: 'Finance',
    actorRole: 'Accounts',
  });
  assert.equal(invRes.drafts.length, 1);
  assert.deepEqual(
    invRes.drafts[0].lines.map(l => l.employeeId).sort(),
    ['emp-active', 'emp-exited-mid']
  );
  const exitLine = invRes.drafts[0].lines.find(l => l.employeeId === 'emp-exited-mid')!;
  assert.equal(exitLine.totalHours, 8); // Only Dec 10 (<= lastWorkingDay), NOT Dec 12!
});

test('computeInvoiceTrackerSummary classifies overdue, due soon, ageing buckets, and sorts by urgency', () => {
  const mkInv = (
    id: string,
    status: any,
    invoiceDate: string,
    dueDate: string,
    gross: number,
    paid: number,
    clientId = 'cli-1'
  ): any => ({
    id,
    invoiceNo: `ATC-INV-${id}`,
    clientId,
    clientName: clientId === 'cli-1' ? 'Client 1' : 'Client 2',
    periodKey: invoiceDate.slice(0, 7),
    periodLabel: invoiceDate.slice(0, 7),
    invoiceDate,
    dueDate,
    status,
    grossTotalQAR: gross,
    amountPaidQAR: paid,
    balanceDueQAR: Math.max(0, gross - paid),
    creditedAmountQAR: 0,
  });

  const summary = computeInvoiceTrackerSummary({
    todayISO: '2026-12-27',
    dueSoonDays: 7,
    invoices: [
      mkInv('paid', 'Paid', '2026-10-01', '2026-10-31', 5000, 5000),
      mkInv('draft', 'Draft', '2026-12-26', '2027-01-25', 2000, 0),
      mkInv('cancel', 'Cancelled', '2026-11-01', '2026-12-01', 900, 0),
      mkInv('ov95', 'Issued', '2026-08-24', '2026-09-23', 10000, 0), // 95d overdue
      mkInv('ov45', 'Partially Paid', '2026-10-13', '2026-11-12', 4000, 1000), // 45d overdue, 3000 bal
      mkInv('ov10', 'Issued', '2026-11-17', '2026-12-17', 1500, 0), // 10d overdue
      mkInv('soon', 'Issued', '2026-12-01', '2026-12-31', 3000, 0), // due in 4d
      mkInv('curr', 'Issued', '2026-12-20', '2027-01-19', 2500, 0), // due in 23d
    ],
  });

  assert.equal(summary.overdueCount, 3);
  assert.equal(summary.overdueAmountQAR, 14500);
  assert.equal(summary.maxDaysOverdue, 95);
  assert.equal(summary.dueSoonCount, 1);
  assert.equal(summary.dueSoonAmountQAR, 3000);
  assert.equal(summary.paidCount, 1);
  assert.equal(summary.draftCount, 1);
  assert.equal(summary.cancelledCount, 1);
  assert.equal(summary.ageing.d90Plus.amountQAR, 10000);
  assert.equal(summary.ageing.d31_60.amountQAR, 3000);
  assert.equal(summary.ageing.d1_30.amountQAR, 1500);
  assert.equal(summary.ageing.current.amountQAR, 5500);
  assert.equal(summary.totalPaidQAR, 6000);
  assert.equal(summary.totalBalanceDueQAR, 20000);
  assert.deepEqual(
    summary.items.map(i => i.invoice.id),
    ['ov95', 'ov45', 'ov10', 'soon', 'curr', 'draft', 'paid', 'cancel']
  );
});

test('buildMonthlyInvoiceDrafts attaches daily timesheet entries strictly per client/project and groups cleanly', () => {
  const splitEmployee = {
    id: 'emp-split',
    empNo: 'ATC-205',
    name: 'Ravi Kumar',
    qid: '29000000205',
    designation: 'ELECTRICIAN',
    billingDesignation: 'ELECTRICIAN',
    payType: 'Hourly',
    employmentStatus: 'Active',
    clientId: 'cli-1',
    clientName: 'Gulf Construct Co.',
  } as unknown as Employee;

  const client2Rate: DesignationRateRecord = {
    id: 'r-cli2-elec',
    clientId: 'cli-2',
    designation: 'ELECTRICIAN',
    normalRateQAR: 22,
    normalOtRateQAR: 27.5,
    fridayOtRateQAR: 33,
    holidayOtRateQAR: 33,
    effectiveFrom: '2026-12-01',
    createdAt: '2026-12-01T00:00:00.000Z',
    createdBy: 'Admin',
  };

  const splitSheet: TimesheetRecord = {
    id: 'ts-emp-split',
    employeeId: 'emp-split',
    empNo: 'ATC-205',
    employeeName: 'Ravi Kumar',
    qid: '29000000205',
    designation: 'ELECTRICIAN',
    billingDesignation: 'ELECTRICIAN',
    payType: 'Hourly',
    periodKey: '2026-12',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    periodLabel: '1 Dec 2026 to 31 Dec 2026',
    primaryClientId: 'cli-1',
    primaryClientName: 'Gulf Construct Co.',
    clientSummaries: [],
    clientApprovals: {},
    status: 'Draft',
    isInvoiced: false,
    isPaid: false,
    totals: {
      totalHours: 36,
      normalHours: 32,
      normalOtHours: 4,
      nightOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: 0,
      workedDays: 4,
      absentDays: 0,
      leaveDays: 0,
      warningDaysCount: 0,
    },
    auditLog: [],
    createdAt: '',
    updatedAt: '',
    updatedBy: '',
    lines: [
      {
        id: 'ls-1',
        date: '2026-12-01',
        dayLabel: 'Tue',
        dayType: 'Regular',
        clientId: 'cli-1',
        clientName: 'Gulf Construct Co.',
        siteId: 'site-a',
        siteName: 'Doha Metro',
        breakHours: 1,
        totalHours: 10,
        normalHours: 8,
        normalOtHours: 2,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        attendanceFlag: 'Work',
        source: 'Manual',
      },
      {
        id: 'ls-2',
        date: '2026-12-02',
        dayLabel: 'Wed',
        dayType: 'Regular',
        clientId: 'cli-1',
        clientName: 'Gulf Construct Co.',
        siteId: 'site-a',
        siteName: 'Doha Metro',
        breakHours: 1,
        totalHours: 8,
        normalHours: 8,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        attendanceFlag: 'Work',
        source: 'Manual',
      },
      {
        id: 'ls-3',
        date: '2026-12-03',
        dayLabel: 'Thu',
        dayType: 'Regular',
        clientId: 'cli-2',
        clientName: 'Doha Marine LLC',
        siteId: 'site-m1',
        siteName: 'Ras Laffan Port',
        breakHours: 1,
        totalHours: 10,
        normalHours: 8,
        normalOtHours: 2,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        attendanceFlag: 'Work',
        source: 'Manual',
      },
      {
        id: 'ls-4',
        date: '2026-12-04',
        dayLabel: 'Fri',
        dayType: 'Regular',
        clientId: 'cli-2',
        clientName: 'Doha Marine LLC',
        siteId: 'site-m1',
        siteName: 'Ras Laffan Port',
        breakHours: 1,
        totalHours: 8,
        normalHours: 8,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        attendanceFlag: 'Work',
        source: 'Manual',
      },
    ],
  };

  const res = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    invoiceDate: '2026-12-26',
    timesheets: [splitSheet],
    clients,
    designationRates: [...rates, client2Rate],
    employees: [splitEmployee],
    employeeAssignments: [
      {
        id: 'asg-1',
        employeeId: 'emp-split',
        empNo: 'ATC-205',
        employeeName: 'Ravi Kumar',
        clientId: 'cli-1',
        clientName: 'Gulf Construct Co.',
        siteId: 'site-a',
        siteName: 'Doha Metro',
        billingDesignation: 'ELECTRICIAN',
        fromDate: '2026-12-01',
        toDate: '2026-12-02',
        createdAt: '',
        createdBy: 'Admin',
      },
      {
        id: 'asg-2',
        employeeId: 'emp-split',
        empNo: 'ATC-205',
        employeeName: 'Ravi Kumar',
        clientId: 'cli-2',
        clientName: 'Doha Marine LLC',
        siteId: 'site-m1',
        siteName: 'Ras Laffan Port',
        billingDesignation: 'ELECTRICIAN',
        fromDate: '2026-12-03',
        toDate: '2026-12-31',
        createdAt: '',
        createdBy: 'Admin',
      },
    ],
    employeeRateHistory: [],
    existingInvoices: [],
    sourceMode: 'live_attendance',
    actorName: 'Finance',
    actorRole: 'Accounts',
  });

  const cli1Inv = res.drafts.find(d => d.clientId === 'cli-1')!;
  const cli2Inv = res.drafts.find(d => d.clientId === 'cli-2')!;
  assert.ok(cli1Inv, 'Expected Client 1 draft invoice');
  assert.ok(cli2Inv, 'Expected Client 2 draft invoice');

  // Client 1 invoice must ONLY attach Dec 1 & Dec 2
  assert.deepEqual(
    (cli1Inv.attachedTimesheetEntries || []).map(e => e.date),
    ['2026-12-01', '2026-12-02']
  );
  // Client 2 invoice must ONLY attach Dec 3 & Dec 4
  assert.deepEqual(
    (cli2Inv.attachedTimesheetEntries || []).map(e => e.date),
    ['2026-12-03', '2026-12-04']
  );

  const g1 = buildAttachedTimesheetGroups(cli1Inv);
  assert.equal(g1.length, 1);
  assert.equal(g1[0].workedDays, 2);
  assert.equal(g1[0].normalHours, 16);
  assert.equal(g1[0].normalOtHours, 2);
  assert.equal(g1[0].totalHours, 18);
  assert.deepEqual(g1[0].siteNames, ['Doha Metro']);

  const g2 = buildAttachedTimesheetGroups(cli2Inv);
  assert.equal(g2.length, 1);
  assert.equal(g2[0].workedDays, 2);
  assert.equal(g2[0].normalHours, 16);
  assert.equal(g2[0].normalOtHours, 2);
  assert.equal(g2[0].totalHours, 18);
  assert.deepEqual(g2[0].siteNames, ['Ras Laffan Port']);
});

