import test from 'node:test';
import assert from 'node:assert/strict';
import {
  approveTimesheetForInvoicing,
  batchApproveTimesheetsForInvoicing,
  isTimesheetEligibleForQuickApprove,
} from './timesheetApprovalUtils';
import type { ClientAttachment, TimesheetDailyLine, TimesheetRecord } from '../types/operationsTypes';

const SIGNED_COPY: ClientAttachment = {
  name: 'signed-dec.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 1024,
  dataUrl: 'data:application/pdf;base64,JVBERi0=',
  uploadedAt: '2026-12-23T12:00:00.000Z',
  uploadedBy: 'Finance Officer',
};

function makeLine(overrides: Partial<TimesheetDailyLine> & { date: string }): TimesheetDailyLine {
  return {
    id: `ln-${Math.random().toString(36).slice(2, 6)}`,
    dayLabel: 'Tue',
    dayType: 'Regular',
    attendanceFlag: 'Work',
    timeIn: '08:00',
    timeOut: '17:00',
    breakHours: 1,
    totalHours: 8,
    normalHours: 8,
    normalOtHours: 0,
    nightOtHours: 0,
    fridayOtHours: 0,
    holidayOtHours: 0,
    clientId: 'c1',
    clientName: 'Client One',
    siteId: 's1',
    siteName: 'Site One',
    ...overrides,
  };
}

function makeSheet(overrides: Partial<TimesheetRecord> = {}): TimesheetRecord {
  const lines = overrides.lines ?? [makeLine({ date: '2026-12-01' })];
  const totalHours = lines.reduce((acc, l) => acc + l.totalHours, 0);
  return {
    id: 'emp1__2026-12-01__2026-12-31',
    employeeId: 'emp1',
    empNo: '2006',
    employeeName: 'NARESH ADHIKARI',
    qid: '29500000001',
    designation: 'MASON',
    payType: 'Hourly',
    periodKey: '2026-12',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    periodLabel: '1 Dec 2026 to 31 Dec 2026',
    primaryClientId: 'c1',
    primaryClientName: 'Client One',
    primarySiteId: 's1',
    primarySiteName: 'Site One',
    lines,
    totals: overrides.totals ?? {
      workedDays: lines.filter(l => l.attendanceFlag === 'Work' && l.totalHours > 0).length,
      absentDays: 0,
      leaveDays: 0,
      totalHours,
      normalHours: totalHours,
      normalOtHours: 0,
      nightOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: 0,
      warningDaysCount: 0,
    },
    clientSummaries: overrides.clientSummaries ?? [
      {
        clientId: 'c1',
        clientName: 'Client One',
        siteId: 's1',
        siteName: 'Site One',
        lineCount: 1,
        totalHours,
        normalHours: totalHours,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
      },
    ],
    clientApprovals: overrides.clientApprovals ?? {
      c1: {
        clientId: 'c1',
        clientName: 'Client One',
        status: 'Sent to Client',
      },
    },
    status: 'Sent to Client',
    auditLog: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    updatedBy: 'Admin',
    ...overrides,
  };
}

test('isTimesheetEligibleForQuickApprove allows ONLY Sent to Client non-empty sheets', () => {
  assert.equal(isTimesheetEligibleForQuickApprove(makeSheet({ status: 'Draft', clientApprovals: { c1: { clientId: 'c1', clientName: 'Client One', status: 'Pending' } } })), false);
  assert.equal(isTimesheetEligibleForQuickApprove(makeSheet({ status: 'Ready to Print', clientApprovals: { c1: { clientId: 'c1', clientName: 'Client One', status: 'Ready to Print' } } })), false);
  assert.equal(isTimesheetEligibleForQuickApprove(makeSheet({ status: 'Sent to Client' })), true);
  assert.equal(isTimesheetEligibleForQuickApprove(makeSheet({ status: 'Approved for Invoicing', clientApprovals: { c1: { clientId: 'c1', clientName: 'Client One', status: 'Approved for Invoicing' } } })), false);
  assert.equal(isTimesheetEligibleForQuickApprove(makeSheet({ status: 'Sent to Client', isPaid: true })), false);
  assert.equal(isTimesheetEligibleForQuickApprove(makeSheet({ status: 'Sent to Client', lines: [] })), false);
});

test('approveTimesheetForInvoicing approves ONLY the selected client and leaves other clients pending', () => {
  const sheet = makeSheet({
    status: 'Sent to Client',
    lines: [
      makeLine({ id: 'l1', date: '2026-12-01', timeIn: '07:00', timeOut: '11:00', breakHours: 0, totalHours: 4, normalHours: 4, clientId: 'c1', clientName: 'Client One' }),
      makeLine({ id: 'l2', date: '2026-12-01', timeIn: '12:00', timeOut: '16:00', breakHours: 0, totalHours: 4, normalHours: 4, clientId: 'c2', clientName: 'Client Two' }),
    ],
    clientSummaries: [
      { clientId: 'c1', clientName: 'Client One', siteId: 's1', siteName: 'Site One', lineCount: 1, totalHours: 4, normalHours: 4, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0 },
      { clientId: 'c2', clientName: 'Client Two', siteId: 's2', siteName: 'Site Two', lineCount: 1, totalHours: 4, normalHours: 4, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0 },
    ],
    clientApprovals: {
      c1: { clientId: 'c1', clientName: 'Client One', status: 'Sent to Client' },
      c2: { clientId: 'c2', clientName: 'Client Two', status: 'Sent to Client' },
    },
  });

  const res = approveTimesheetForInvoicing(
    sheet,
    'Finance Officer',
    'Finance/Payroll Officer',
    '2026-12-23T12:00:00.000Z',
    {
      clientId: 'c1',
      signatoryName: 'Mr. Tariq',
      approvalDate: '2026-12-23',
      signedCopyAttachment: SIGNED_COPY,
    }
  );
  assert.equal(res.ok, true);
  assert.ok(res.sheet);
  assert.equal(res.sheet.clientApprovals.c1.status, 'Approved for Invoicing');
  assert.equal(res.sheet.clientApprovals.c1.signatoryName, 'Mr. Tariq');
  assert.equal(res.sheet.clientApprovals.c2.status, 'Sent to Client'); // MUST NOT be approved!
  assert.equal(res.sheet.auditLog[0].action, 'APPROVED_FOR_INVOICING');
});

test('approveTimesheetForInvoicing requires client details and blocks missing args / overlapping / invoiced', () => {
  const missingDetails = approveTimesheetForInvoicing(makeSheet(), 'Admin', 'Super Admin');
  assert.equal(missingDetails.ok, false);
  assert.match(missingDetails.error || '', /per-client approval/i);

  const zeroRes = approveTimesheetForInvoicing(makeSheet({ lines: [] }), 'Admin', 'Super Admin', undefined, {
    clientId: 'c1',
    signatoryName: 'Rep',
    approvalDate: '2026-12-23',
    signedCopyAttachment: SIGNED_COPY,
  });
  assert.equal(zeroRes.ok, false);
  assert.match(zeroRes.error || '', /0\.00 hours/i);

  const overlapSheet = makeSheet({
    lines: [
      makeLine({ id: 'o1', date: '2026-12-03', timeIn: '08:00', timeOut: '13:00', breakHours: 0, totalHours: 5, normalHours: 5 }),
      makeLine({ id: 'o2', date: '2026-12-03', timeIn: '12:00', timeOut: '17:00', breakHours: 0, totalHours: 5, normalHours: 5 }),
    ],
  });
  const overlapRes = approveTimesheetForInvoicing(overlapSheet, 'Admin', 'Super Admin', undefined, {
    clientId: 'c1',
    signatoryName: 'Rep',
    approvalDate: '2026-12-23',
    signedCopyAttachment: SIGNED_COPY,
  });
  assert.equal(overlapRes.ok, false);
  assert.match(overlapRes.error || '', /overlapping/i);
});

test('batchApproveTimesheetsForInvoicing operates strictly on one client and skips non-Sent/approved/overlaps', () => {
  const sheets: TimesheetRecord[] = [
    makeSheet({ id: 's-ok', employeeId: 'e1', primaryClientId: 'c1', primarySiteId: 's1', status: 'Sent to Client' }),
    makeSheet({
      id: 's-draft',
      employeeId: 'e2',
      primaryClientId: 'c1',
      primarySiteId: 's1',
      status: 'Draft',
      clientApprovals: { c1: { clientId: 'c1', clientName: 'Client One', status: 'Pending' } },
    }),
    makeSheet({
      id: 's-approved',
      employeeId: 'e3',
      primaryClientId: 'c1',
      primarySiteId: 's1',
      status: 'Approved for Invoicing',
      clientApprovals: { c1: { clientId: 'c1', clientName: 'Client One', status: 'Approved for Invoicing' } },
    }),
    makeSheet({
      id: 's-overlap',
      employeeId: 'e4',
      primaryClientId: 'c1',
      primarySiteId: 's1',
      status: 'Sent to Client',
      lines: [
        makeLine({ id: 'x1', date: '2026-12-04', timeIn: '08:00', timeOut: '14:00', breakHours: 0, totalHours: 6 }),
        makeLine({ id: 'x2', date: '2026-12-04', timeIn: '13:00', timeOut: '18:00', breakHours: 0, totalHours: 5 }),
      ],
    }),
    makeSheet({
      id: 's-other-client',
      employeeId: 'e5',
      primaryClientId: 'c2',
      primarySiteId: 's2',
      status: 'Sent to Client',
      lines: [makeLine({ date: '2026-12-01', clientId: 'c2', siteId: 's2' })],
      clientApprovals: { c2: { clientId: 'c2', clientName: 'Client Two', status: 'Sent to Client' } },
    }),
  ];

  const batch = batchApproveTimesheetsForInvoicing({
    timesheets: sheets,
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    clientId: 'c1',
    siteId: 's1',
    signatoryName: 'Batch Signatory',
    approvalDate: '2026-12-23',
    signedCopyAttachment: SIGNED_COPY,
    actorName: 'GM',
    actorRole: 'General Manager',
    nowIso: '2026-12-23T12:00:00.000Z',
  });

  assert.deepEqual(batch.approved.map(s => s.id), ['s-ok']);
  assert.equal(batch.skippedCount, 2); // s-draft + s-approved
  assert.equal(batch.overlapSkippedCount, 1); // s-overlap
});
