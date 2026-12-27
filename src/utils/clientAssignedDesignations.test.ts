import test from 'node:test';
import assert from 'node:assert/strict';
import type { Employee } from '../types';
import type {
  ClientRecord,
  ClientSiteRecord,
  DesignationRateRecord,
  EmployeeAssignmentRecord,
  TimesheetRecord,
} from '../types/operationsTypes';
import {
  collectAllKnownDesignations,
  collectClientAssignedDesignations,
  planBatchDesignationRates,
} from './clientAssignedDesignations';
import { buildMonthlyInvoiceDrafts } from './monthlyInvoiceEngine';

const client: ClientRecord = {
  id: 'cli-1',
  code: 'ATC-CL-001',
  name: 'Client-1',
  type: 'Client',
  paymentTermsDays: 30,
  status: 'Active',
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
};

const sites: ClientSiteRecord[] = [
  {
    id: 'site-1',
    clientId: 'cli-1',
    code: 'S01',
    name: 'Lusail Site',
    status: 'Active',
    createdAt: '',
    updatedAt: '',
  },
];

const employees: Employee[] = [
  {
    id: 'e1',
    empNo: '2006',
    name: 'Naresh Adhikari',
    designation: 'Site Engineer',
    clientId: 'cli-1',
    clientName: 'Client-1',
    siteId: 'site-1',
    siteName: 'Lusail Site',
    status: 'Active',
  } as unknown as Employee,
  {
    id: 'e2',
    empNo: '2007',
    name: 'Krishna Adhikari',
    designation: 'Electrician',
    clientId: 'cli-1',
    clientName: 'Client-1',
    siteId: 'site-1',
    siteName: 'Lusail Site',
    status: 'Active',
  } as unknown as Employee,
  {
    id: 'e3',
    empNo: '2008',
    name: 'Zain Ali',
    designation: 'Foreman',
    clientId: 'cli-1',
    clientName: 'Client-1',
    siteId: 'site-1',
    siteName: 'Lusail Site',
    status: 'Active',
  } as unknown as Employee,
];

const assignments: EmployeeAssignmentRecord[] = [
  {
    id: 'asgn-1',
    employeeId: 'e1',
    empNo: '2006',
    employeeName: 'Naresh Adhikari',
    clientId: 'cli-1',
    clientName: 'Client-1',
    siteId: 'site-1',
    siteName: 'Lusail Site',
    billingDesignation: 'SITE ENGINEER',
    fromDate: '2026-12-01',
    createdAt: '',
    createdBy: '',
  },
  {
    id: 'asgn-2',
    employeeId: 'e3',
    empNo: '2008',
    employeeName: 'Zain Ali',
    clientId: 'cli-1',
    clientName: 'Client-1',
    siteId: 'site-1',
    siteName: 'Lusail Site',
    billingDesignation: 'Foreman',
    fromDate: '2026-12-01',
    createdAt: '',
    createdBy: '',
  },
];

test('collectClientAssignedDesignations merges Employee Register and Assignments without double-counting', () => {
  const existingRates: DesignationRateRecord[] = [
    {
      id: 'rate-1',
      clientId: 'cli-1',
      designation: 'SITE ENGINEER',
      normalRateQAR: 40,
      normalOtRateQAR: 50,
      fridayOtRateQAR: 60,
      holidayOtRateQAR: 60,
      effectiveFrom: '2026-01-01',
      createdAt: '',
      createdBy: '',
    },
    {
      id: 'rate-zero',
      clientId: 'cli-1',
      designation: 'ELECTRICIAN',
      normalRateQAR: 0,
      normalOtRateQAR: 0,
      fridayOtRateQAR: 0,
      holidayOtRateQAR: 0,
      effectiveFrom: '2026-01-01',
      createdAt: '',
      createdBy: '',
    },
  ];

  const summaries = collectClientAssignedDesignations({
    client,
    employees,
    assignments,
    rates: existingRates,
    sites,
    asOfDate: '2026-12-23',
  });

  assert.equal(summaries.length, 3);
  const foreman = summaries.find(s => s.designation === 'FOREMAN')!;
  const electrician = summaries.find(s => s.designation === 'ELECTRICIAN')!;
  const engineer = summaries.find(s => s.designation === 'SITE ENGINEER')!;

  assert.equal(foreman.status, 'Rate Missing');
  assert.equal(foreman.employeeCount, 1);
  assert.equal(foreman.hasAssignmentSource, true);

  assert.equal(electrician.status, 'Pending Zero Rate');
  assert.equal(electrician.employeeCount, 1);
  assert.equal(electrician.hasEmployeeRegisterSource, true);

  assert.equal(engineer.status, 'Approved');
  assert.equal(engineer.employeeCount, 1); // deduplicated across emp + assignment
  assert.equal(engineer.hasEmployeeRegisterSource, true);
  assert.equal(engineer.hasAssignmentSource, true);
  assert.equal(engineer.approvedRate?.normalRateQAR, 40);
});

test('collectAllKnownDesignations merges all sources with case-insensitive deduplication', () => {
  const all = collectAllKnownDesignations({
    masterDesignations: [{ title: 'Mason' }, { title: 'electrician' }],
    employees,
    assignments,
  });
  assert.deepEqual(all, ['ELECTRICIAN', 'FOREMAN', 'MASON', 'SITE ENGINEER']);
});

test('planBatchDesignationRates skips blank/zero rates and calculates default OT rates safely', () => {
  const plan = planBatchDesignationRates({
    clientId: 'cli-1',
    items: [
      { designation: 'ELECTRICIAN', normalRateQAR: 20, siteId: 'site-1', siteName: 'Lusail Site' },
      { designation: 'FOREMAN', normalRateQAR: 32 },
      { designation: 'HELPER', normalRateQAR: 0 },
    ],
    existingRates: [],
    effectiveFrom: '2026-12-01',
    approvalRef: 'LPO-2026-10',
    actorName: 'HR Admin',
    nowIso: '2026-12-23T10:00:00.000Z',
  });

  assert.equal(plan.errors.length, 0);
  assert.equal(plan.newRecords.length, 2);
  const elec = plan.newRecords.find(r => r.designation === 'ELECTRICIAN')!;
  assert.equal(elec.normalRateQAR, 20);
  assert.equal(elec.normalOtRateQAR, 25);
  assert.equal(elec.fridayOtRateQAR, 30);
  assert.equal(elec.holidayOtRateQAR, 30);
  assert.equal(elec.siteId, 'site-1');
});

test('monthlyInvoiceEngine honors dated assignment billingDesignation and rejects zero-rate billing records', () => {
  const ts: TimesheetRecord = {
    id: 'e2__2026-12-01__2026-12-31',
    employeeId: 'e2',
    empNo: '2007',
    employeeName: 'Krishna Adhikari',
    qid: '29000000002',
    designation: 'Helper',
    payType: 'Hourly',
    periodKey: '2026-12',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    periodLabel: '1 Dec 2026 to 31 Dec 2026',
    primaryClientId: 'cli-1',
    primaryClientName: 'Client-1',
    primarySiteId: 'site-1',
    primarySiteName: 'Lusail Site',
    status: 'Contractor Approved',
    lines: [
      {
        id: 'ln-1',
        date: '2026-12-01',
        dayLabel: 'Tue',
        dayType: 'Regular',
        attendanceFlag: 'Work',
        clientId: 'cli-1',
        clientName: 'Client-1',
        siteId: 'site-1',
        siteName: 'Lusail Site',
        breakHours: 1,
        totalHours: 8,
        normalHours: 8,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
      },
    ],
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
    auditLog: [],
    createdAt: '',
    updatedAt: '',
    updatedBy: '',
  };

  const zeroRate: DesignationRateRecord = {
    id: 'r-zero',
    clientId: 'cli-1',
    designation: 'FOREMAN',
    normalRateQAR: 0,
    normalOtRateQAR: 0,
    fridayOtRateQAR: 0,
    holidayOtRateQAR: 0,
    effectiveFrom: '2026-01-01',
    createdAt: '',
    createdBy: '',
  };

  const asgn: EmployeeAssignmentRecord = {
    id: 'a-e2',
    employeeId: 'e2',
    empNo: '2007',
    employeeName: 'Krishna Adhikari',
    clientId: 'cli-1',
    clientName: 'Client-1',
    siteId: 'site-1',
    siteName: 'Lusail Site',
    billingDesignation: 'FOREMAN',
    fromDate: '2026-12-01',
    createdAt: '',
    createdBy: '',
  };

  // Zero-rate record must raise an exception instead of billing QAR 0.00 silently
  const resZero = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    invoiceDate: '2026-12-31',
    timesheets: [ts],
    clients: [client],
    designationRates: [zeroRate],
    employees,
    employeeAssignments: [asgn],
    employeeRateHistory: [],
    existingInvoices: [],
    actorName: 'Accounts',
    actorRole: 'Finance/Payroll Officer',
  });
  assert.equal(resZero.exceptions.length, 1);
  assert.match(resZero.exceptions[0].message, /FOREMAN/);
  assert.match(resZero.exceptions[0].message, /0\.00/);

  // Approved positive rate is picked cleanly via the dated assignment billingDesignation
  const approvedForeman: DesignationRateRecord = {
    id: 'r-fm',
    clientId: 'cli-1',
    designation: 'FOREMAN',
    normalRateQAR: 30,
    normalOtRateQAR: 37.5,
    fridayOtRateQAR: 45,
    holidayOtRateQAR: 45,
    effectiveFrom: '2026-12-01',
    createdAt: '',
    createdBy: '',
  };

  const resOk = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    invoiceDate: '2026-12-31',
    timesheets: [ts],
    clients: [client],
    designationRates: [approvedForeman],
    employees,
    employeeAssignments: [asgn],
    employeeRateHistory: [],
    existingInvoices: [],
    actorName: 'Accounts',
    actorRole: 'Finance/Payroll Officer',
  });
  assert.equal(resOk.exceptions.length, 0);
  assert.equal(resOk.drafts.length, 1);
  assert.equal(resOk.drafts[0].grossTotalQAR, 240);
  assert.equal(resOk.drafts[0].lines[0].billingDesignation, 'FOREMAN');
});

test('collectClientAssignedDesignations excludes deleted and inactive employees even with Client 2 assignments', () => {
  const client2: ClientRecord = {
    id: 'cli-2',
    code: 'ATC-CL-002',
    name: 'Client-2',
    type: 'Client',
    paymentTermsDays: 30,
    status: 'Active',
    createdAt: '',
    createdBy: '',
    updatedAt: '',
    updatedBy: '',
  };
  const activeEmp: Employee = {
    ...employees[0],
    id: 'emp-c2-active',
    empNo: '2020',
    name: 'Active Worker',
    designation: 'MASON',
    billingDesignation: 'MASON',
    clientId: 'cli-2',
    clientName: 'Client-2',
    status: 'Active',
  };
  const deletedEmp: Employee = {
    ...employees[0],
    id: 'emp-c2-deleted',
    empNo: '2099',
    name: 'Deleted Worker',
    designation: 'SCARFFOLDER',
    billingDesignation: 'SCARFFOLDER',
    clientId: 'cli-2',
    clientName: 'Client-2',
    status: 'Active',
    ...({ _deleted: true } as Record<string, unknown>),
  };
  const inactiveEmp: Employee = {
    ...employees[0],
    id: 'emp-c2-inactive',
    empNo: '2098',
    name: 'Resigned Worker',
    designation: 'PAINTER',
    billingDesignation: 'PAINTER',
    clientId: 'cli-2',
    clientName: 'Client-2',
    status: 'Resigned',
  };
  const staleDeletedAsgn: EmployeeAssignmentRecord = {
    id: 'asgn-del',
    employeeId: 'emp-c2-deleted',
    empNo: '2099',
    employeeName: 'Deleted Worker',
    clientId: 'cli-2',
    clientName: 'Client-2',
    billingDesignation: 'SCARFFOLDER',
    fromDate: '2026-01-01',
    createdAt: '',
    createdBy: '',
  };

  const rows = collectClientAssignedDesignations({
    client: client2,
    employees: [activeEmp, deletedEmp, inactiveEmp],
    assignments: [staleDeletedAsgn],
    rates: [],
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].designation, 'MASON');
  assert.equal(rows[0].employeeCount, 1);
  assert.deepEqual(rows[0].empIds, ['emp-c2-active']);
});

