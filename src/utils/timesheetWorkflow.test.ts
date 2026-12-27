import test from 'node:test';
import assert from 'node:assert/strict';
import {
  approveClientLinesForInvoicing,
  areAllClientsApprovedForInvoicing,
  getClientDisplayStatus,
  getDisplayTimesheetStatus,
  isClientApprovedForInvoicing,
  markTimesheetSentToClient,
  recordTimesheetPrintEvent,
  reopenTimesheetWithReason,
} from './timesheetWorkflow';
import { buildMonthlyInvoiceDrafts } from './monthlyInvoiceEngine';
import { calculateHourlyEmployeePayroll } from './hourlyPayrollEngine';
import type { Employee } from '../types';
import type {
  ClientAttachment,
  ClientRecord,
  DesignationRateRecord,
  TimesheetRecord,
} from '../types/operationsTypes';

const SIGNED_COPY: ClientAttachment = {
  name: 'client-a-signed.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 2048,
  dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
  uploadedAt: '2026-12-24T10:00:00.000Z',
  uploadedBy: 'HR Admin',
};

function makeMultiClientSheet(): TimesheetRecord {
  return {
    id: 'emp1__2026-12-01__2026-12-31',
    employeeId: 'emp1',
    empNo: '2006',
    employeeName: 'TEST WORKER',
    qid: '29500000001',
    designation: 'MASON',
    billingDesignation: 'MASON',
    payType: 'Hourly',
    periodKey: '2026-12',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    periodLabel: '1 Dec 2026 to 31 Dec 2026',
    primaryClientId: 'cA',
    primaryClientName: 'Client Alpha',
    primarySiteId: 'sA',
    primarySiteName: 'Site Alpha',
    lines: [
      {
        id: 'la1',
        date: '2026-12-01',
        dayLabel: 'Tue',
        dayType: 'Regular',
        attendanceFlag: 'Work',
        clientId: 'cA',
        clientName: 'Client Alpha',
        siteId: 'sA',
        siteName: 'Site Alpha',
        timeIn: '07:00',
        timeOut: '11:00',
        breakHours: 0,
        totalHours: 4,
        normalHours: 4,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
      },
      {
        id: 'lb1',
        date: '2026-12-01',
        dayLabel: 'Tue',
        dayType: 'Regular',
        attendanceFlag: 'Work',
        clientId: 'cB',
        clientName: 'Client Beta',
        siteId: 'sB',
        siteName: 'Site Beta',
        timeIn: '12:00',
        timeOut: '16:00',
        breakHours: 0,
        totalHours: 4,
        normalHours: 4,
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
    clientSummaries: [
      { clientId: 'cA', clientName: 'Client Alpha', siteId: 'sA', siteName: 'Site Alpha', lineCount: 1, totalHours: 4, normalHours: 4, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0 },
      { clientId: 'cB', clientName: 'Client Beta', siteId: 'sB', siteName: 'Site Beta', lineCount: 1, totalHours: 4, normalHours: 4, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0 },
    ],
    clientApprovals: {
      cA: { clientId: 'cA', clientName: 'Client Alpha', status: 'Pending' },
      cB: { clientId: 'cB', clientName: 'Client Beta', status: 'Pending' },
    },
    status: 'Draft',
    syncStatus: 'synced',
    auditLog: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    updatedBy: 'Admin',
  };
}

test('getDisplayTimesheetStatus maps legacy and new statuses to the 5-step ladder', () => {
  assert.equal(getDisplayTimesheetStatus({ status: 'Draft' }), 'Draft');
  assert.equal(getDisplayTimesheetStatus({ status: 'Ready to Print' }), 'Ready to Print');
  assert.equal(getDisplayTimesheetStatus({ status: 'Submitted' }), 'Ready to Print');
  assert.equal(getDisplayTimesheetStatus({ status: 'Supervisor Approved' }), 'Ready to Print');
  assert.equal(getDisplayTimesheetStatus({ status: 'Sent to Client' }), 'Sent to Client');
  assert.equal(getDisplayTimesheetStatus({ status: 'Approved for Invoicing' }), 'Approved for Invoicing');
  assert.equal(getDisplayTimesheetStatus({ status: 'Contractor Approved' }), 'Approved for Invoicing');
  assert.equal(getDisplayTimesheetStatus({ status: 'Locked' }), 'Approved for Invoicing');
  assert.equal(getDisplayTimesheetStatus({ status: 'Locked', isInvoiced: true }), 'Invoiced / Paid');
  assert.equal(getDisplayTimesheetStatus({ status: 'Draft', isPaid: true }), 'Invoiced / Paid');
});

test('full lifecycle: Print -> Sent to Client -> Per-Client Approve -> Client A invoiced while Client B waits -> Payroll waits until BOTH approved', () => {
  const emp = {
    id: 'emp1',
    empNo: '2006',
    name: 'TEST WORKER',
    qid: '29500000001',
    designation: 'MASON',
    billingDesignation: 'MASON',
    payType: 'Hourly',
    salaryHourlyRate: 10,
    doj: '2026-01-01',
    status: 'Active',
  } as unknown as Employee;

  const clients: ClientRecord[] = [
    { id: 'cA', code: 'CA', name: 'Client Alpha', paymentTermsDays: 30, status: 'Active', createdAt: '', updatedAt: '' } as unknown as ClientRecord,
    { id: 'cB', code: 'CB', name: 'Client Beta', paymentTermsDays: 30, status: 'Active', createdAt: '', updatedAt: '' } as unknown as ClientRecord,
  ];
  const rates: DesignationRateRecord[] = [
    { id: 'rA', clientId: 'cA', designation: 'MASON', effectiveFrom: '2026-01-01', normalRateQAR: 20, normalOtRateQAR: 25, fridayOtRateQAR: 30, holidayOtRateQAR: 30, approved: true } as unknown as DesignationRateRecord,
    { id: 'rB', clientId: 'cB', designation: 'MASON', effectiveFrom: '2026-01-01', normalRateQAR: 22, normalOtRateQAR: 27.5, fridayOtRateQAR: 33, holidayOtRateQAR: 33, approved: true } as unknown as DesignationRateRecord,
  ];

  // Step 1: Print records user & date, moves Draft -> Ready to Print
  let sheet = recordTimesheetPrintEvent(makeMultiClientSheet(), 'Site Admin', 'HR Admin', undefined, 'Printed A4', '2026-12-20T09:00:00.000Z');
  assert.equal(getDisplayTimesheetStatus(sheet), 'Ready to Print');
  assert.equal(sheet.printedBy, 'Site Admin');
  assert.equal(sheet.printedAt, '2026-12-20T09:00:00.000Z');

  // Cannot approve directly from Ready to Print
  const blockedEarly = approveClientLinesForInvoicing({
    sheet,
    clientId: 'cA',
    signatoryName: 'Rep A',
    approvalDate: '2026-12-21',
    signedCopyAttachment: SIGNED_COPY,
    actorName: 'HR Admin',
    actorRole: 'HR Admin',
  });
  assert.equal(blockedEarly.ok, false);
  assert.match(blockedEarly.error || '', /Sent to Client/i);

  // Step 2: Mark Sent to Client (for both clients)
  const sentRes = markTimesheetSentToClient(sheet, 'HR Admin', 'HR Admin', undefined, '2026-12-21T09:00:00.000Z');
  assert.equal(sentRes.ok, true);
  sheet = sentRes.sheet!;
  assert.equal(getClientDisplayStatus(sheet, 'cA'), 'Sent to Client');
  assert.equal(getClientDisplayStatus(sheet, 'cB'), 'Sent to Client');

  // Step 3: Approve ONLY Client Alpha
  const appARes = approveClientLinesForInvoicing({
    sheet,
    clientId: 'cA',
    signatoryName: 'Manager Alpha',
    approvalDate: '2026-12-22',
    signedCopyAttachment: SIGNED_COPY,
    actorName: 'HR Admin',
    actorRole: 'HR Admin',
  });
  assert.equal(appARes.ok, true);
  assert.equal(appARes.allClientsApproved, false);
  sheet = appARes.sheet!;
  assert.equal(isClientApprovedForInvoicing(sheet, 'cA'), true);
  assert.equal(isClientApprovedForInvoicing(sheet, 'cB'), false);
  assert.equal(areAllClientsApprovedForInvoicing(sheet), false);

  // Step 4: Monthly Invoice includes ONLY Client Alpha (Client Beta excluded!)
  const invDrafts = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    invoiceDate: '2026-12-31',
    timesheets: [sheet],
    clients,
    designationRates: rates,
    employees: [emp],
    employeeRateHistory: [],
    existingInvoices: [],
    actorName: 'Accounts',
    actorRole: 'Accounts',
  });
  assert.deepEqual(invDrafts.drafts.map(d => d.clientId), ['cA']);
  assert.equal(invDrafts.drafts[0].grossTotalQAR, 80); // 4h * 20 QAR

  // Step 5: Payroll MUST exclude employee until Client Beta is also approved
  const payPartial = calculateHourlyEmployeePayroll({
    employee: emp,
    periodKey: '2026-12',
    timesheets: [sheet],
    rateHistory: [],
  });
  assert.equal(payPartial.ok, false);
  if (!payPartial.ok) {
    assert.equal(payPartial.exception.code, 'UNAPPROVED_TIMESHEET');
    assert.match(payPartial.exception.message, /Client Beta/);
  }

  // Step 6: Unsynced browser-only sheet MUST be excluded from BOTH invoice & payroll
  const unsyncedSheet: TimesheetRecord = { ...sheet, syncStatus: 'unsynced' };
  const invUnsynced = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    invoiceDate: '2026-12-31',
    timesheets: [unsyncedSheet],
    clients,
    designationRates: rates,
    employees: [emp],
    employeeRateHistory: [],
    existingInvoices: [],
    actorName: 'Accounts',
    actorRole: 'Accounts',
  });
  assert.equal(invUnsynced.drafts.length, 0);

  // Step 7: Approve Client Beta -> NOW Payroll includes ALL 8 hours!
  const appBRes = approveClientLinesForInvoicing({
    sheet,
    clientId: 'cB',
    signatoryName: 'Manager Beta',
    approvalDate: '2026-12-23',
    signedCopyAttachment: SIGNED_COPY,
    actorName: 'HR Admin',
    actorRole: 'HR Admin',
  });
  assert.equal(appBRes.ok, true);
  assert.equal(appBRes.allClientsApproved, true);
  sheet = appBRes.sheet!;

  const payFull = calculateHourlyEmployeePayroll({
    employee: emp,
    periodKey: '2026-12',
    timesheets: [sheet],
    rateHistory: [],
  });
  assert.equal(payFull.ok, true);
  if (payFull.ok) {
    assert.equal(payFull.result.totalHours, 8);
    assert.equal(payFull.result.grossPay, 80);
  }
});

test('reopenTimesheetWithReason requires reason and blocks invoiced or paid lines', () => {
  const sheet = makeMultiClientSheet();
  const noReason = reopenTimesheetWithReason(sheet, '   ', 'Admin', 'Super Admin');
  assert.equal(noReason.ok, false);
  assert.match(noReason.error || '', /reason is required/i);

  const invoicedLineSheet: TimesheetRecord = {
    ...sheet,
    lines: sheet.lines.map(l => (l.clientId === 'cA' ? { ...l, invoicedInvoiceId: 'inv-1' } : l)),
  };
  const blockedClientA = reopenTimesheetWithReason(invoicedLineSheet, 'Correction', 'Admin', 'Super Admin', 'cA');
  assert.equal(blockedClientA.ok, false);
  assert.match(blockedClientA.error || '', /already invoiced/i);

  const paidSheet: TimesheetRecord = { ...sheet, isPaid: true };
  const blockedPaid = reopenTimesheetWithReason(paidSheet, 'Correction', 'Admin', 'Super Admin');
  assert.equal(blockedPaid.ok, false);
  assert.match(blockedPaid.error || '', /paid/i);

  const okReopen = reopenTimesheetWithReason(invoicedLineSheet, 'Fix hours', 'Admin', 'Super Admin', 'cB');
  assert.equal(okReopen.ok, true);
  assert.equal(okReopen.sheet?.clientApprovals.cB.status, 'Pending');
});
