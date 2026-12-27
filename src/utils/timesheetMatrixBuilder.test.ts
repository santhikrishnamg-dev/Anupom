import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ClientSiteRecord, TimesheetDailyLine, TimesheetRecord } from '../types/operationsTypes';
import {
  buildConsolidatedTimesheetGroups,
  buildIndividualTimesheetMatrix,
  buildTimesheetExportFilename,
  LEGAL_TIMESHEET_NOTES,
} from './timesheetMatrixBuilder';
import {
  buildConsolidatedTimesheetPrintHtml,
  buildSingleTimesheetPrintHtml,
} from './timesheetPrintUtils';

const makeLine = (overrides: Partial<TimesheetDailyLine> & { date: string }): TimesheetDailyLine => ({
  id: `ln-${overrides.date}`,
  dayLabel: 'Sat',
  dayType: 'Regular',
  attendanceFlag: 'Work',
  clientId: 'cli-1',
  clientName: 'Client Alpha',
  siteId: 'site-1',
  siteName: 'North Expansion',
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
  remarks: '',
  source: 'Manual',
  ...overrides,
});

const makeSheet = (overrides: Partial<TimesheetRecord> = {}): TimesheetRecord => {
  const lines = overrides.lines || [
    makeLine({ date: '2026-05-01', dayLabel: 'Fri', dayType: 'Friday', normalHours: 0, fridayOtHours: 9, totalHours: 9 }),
    makeLine({ date: '2026-05-02', dayLabel: 'Sat', normalHours: 8, normalOtHours: 2, totalHours: 10 }),
    makeLine({ date: '2026-05-03', dayLabel: 'Sun', attendanceFlag: 'Absent', normalHours: 0, totalHours: 0 }),
    makeLine({ date: '2026-05-04', dayLabel: 'Mon', dayType: 'Public Holiday', normalHours: 0, totalHours: 0 }),
    makeLine({ date: '2026-05-05', dayLabel: 'Tue', attendanceFlag: 'Leave', remarks: 'Sick Leave', normalHours: 0, totalHours: 0 }),
    makeLine({ date: '2026-05-06', dayLabel: 'Wed', attendanceFlag: 'Leave', remarks: 'LWOP', normalHours: 0, totalHours: 0 }),
  ];

  return {
    id: 'ts-emp-1-2026-05-01-2026-05-06',
    employeeId: 'emp-1',
    empNo: '2001',
    employeeName: 'Sample Worker',
    qid: '29000000001',
    designation: 'Steel Fixer',
    billingDesignation: 'Steel Fixer',
    payType: 'Hourly',
    isRamadanEligible: false,
    periodKey: '2026-05',
    periodStart: '2026-05-01',
    periodEnd: '2026-05-06',
    periodLabel: 'May 2026',
    status: 'Draft',
    primaryClientId: 'cli-1',
    primaryClientName: 'Client Alpha',
    primarySiteId: 'site-1',
    primarySiteName: 'North Expansion',
    lines,
    totals: {
      totalHours: lines.reduce((s, l) => s + l.totalHours, 0),
      normalHours: lines.reduce((s, l) => s + l.normalHours, 0),
      normalOtHours: lines.reduce((s, l) => s + l.normalOtHours, 0),
      nightOtHours: lines.reduce((s, l) => s + l.nightOtHours, 0),
      fridayOtHours: lines.reduce((s, l) => s + l.fridayOtHours, 0),
      holidayOtHours: lines.reduce((s, l) => s + l.holidayOtHours, 0),
      workedDays: 2,
      absentDays: 1,
      leaveDays: 2,
      warningDaysCount: 0,
    },
    clientSummaries: [
      {
        clientId: 'cli-1',
        clientName: 'Client Alpha',
        siteId: 'site-1',
        siteName: 'North Expansion',
        lineCount: lines.length,
        totalHours: lines.reduce((s, l) => s + l.totalHours, 0),
        normalHours: lines.reduce((s, l) => s + l.normalHours, 0),
        normalOtHours: lines.reduce((s, l) => s + l.normalOtHours, 0),
        nightOtHours: lines.reduce((s, l) => s + l.nightOtHours, 0),
        fridayOtHours: lines.reduce((s, l) => s + l.fridayOtHours, 0),
        holidayOtHours: lines.reduce((s, l) => s + l.holidayOtHours, 0),
      },
    ],
    clientApprovals: {},
    auditLog: [],
    createdAt: '2026-05-01T00:00:00Z',
    updatedAt: '2026-05-01T00:00:00Z',
    updatedBy: 'Tester',
    ...overrides,
  };
};

const sampleSite: ClientSiteRecord = {
  id: 'site-1',
  clientId: 'cli-1',
  code: 'SITE-01',
  name: 'North Expansion',
  location: 'Ras Laffan',
  job: 'Fireproofing Work',
  contractPoRef: 'PO-251600927',
  status: 'Active',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('buildTimesheetExportFilename', () => {
  it('sanitizes names strictly as Client_Project_Period.ext', () => {
    const fn = buildTimesheetExportFilename('Client Alpha / Co.', 'Site #1 (North)', '2026-05', '.pdf');
    assert.equal(fn, 'Client_Alpha_Co_Site_1_North_2026_05.pdf');
    const fnZip = buildTimesheetExportFilename(undefined, undefined, 'May 2026', 'ZIP', 'Batch');
    assert.equal(fnZip, 'AllClients_AllProjects_May_2026_Batch.zip');
  });
});

describe('buildIndividualTimesheetMatrix (Task A1)', () => {
  it('omits Night Overtime row when unused and flags Fridays, Sick Leave, LWOP, and Holidays', () => {
    const sheet = makeSheet();
    const matrix = buildIndividualTimesheetMatrix(sheet, { sites: [sampleSite] });

    assert.equal(matrix.hasNightOt, false);
    assert.equal(matrix.rows.some(r => r.key === 'nightOt'), false);
    assert.equal(matrix.dateColumns[0].isFriday, true);
    assert.equal(matrix.regularTotal, 8);
    assert.equal(matrix.totalOt, 11); // 2 normal OT + 9 Friday OT
    assert.equal(matrix.grandTotal, 19);
    assert.equal(matrix.absentDays, 1);
    assert.equal(matrix.sickLeaveDays, 1);
    assert.equal(matrix.lwopDays, 1);
    assert.equal(matrix.holidayDays, 1);
    assert.equal(matrix.location, 'Ras Laffan');
    assert.equal(matrix.rows.find(r => r.key === 'regular')?.cells[2], 'A');
    assert.equal(matrix.rows.find(r => r.key === 'holiday')?.cells[3], 'H');
    assert.equal(matrix.rows.find(r => r.key === 'sickLeave')?.cells[4], 'SL');
    assert.equal(matrix.rows.find(r => r.key === 'lwop')?.cells[5], 'L');
  });

  it('includes Night Overtime row only when nightOtHours > 0', () => {
    const sheet = makeSheet({
      lines: [
        makeLine({ date: '2026-05-02', normalHours: 8, nightOtHours: 3, totalHours: 11 }),
      ],
    });
    const matrix = buildIndividualTimesheetMatrix(sheet);
    assert.equal(matrix.hasNightOt, true);
    const nRow = matrix.rows.find(r => r.key === 'nightOt');
    assert.ok(nRow);
    assert.equal(nRow.numericTotal, 3);
  });
});

describe('buildConsolidatedTimesheetGroups (Task A2)', () => {
  it('groups by client+site, auto-fills job & contractPoRef, marks A and H-DAY, and computes grand totals', () => {
    const s1 = makeSheet();
    const s2 = makeSheet({
      id: 'ts-emp-2',
      employeeId: 'emp-2',
      empNo: '2002',
      employeeName: 'Second Worker',
      lines: [
        makeLine({ date: '2026-05-02', normalHours: 8, normalOtHours: 1, totalHours: 9 }),
      ],
    });

    const groups = buildConsolidatedTimesheetGroups({
      sheets: [s1, s2],
      sites: [sampleSite],
    });
    assert.equal(groups.length, 1);
    const g = groups[0];
    assert.equal(g.job, 'Fireproofing Work');
    assert.equal(g.contractPoRef, 'PO-251600927');
    assert.equal(g.hasNightOt, false);
    assert.equal(g.employees.length, 2);
    assert.equal(g.employees[0].rows.some(r => r.code === 'N.OT'), false);
    assert.equal(g.employees[0].rows.find(r => r.code === 'NH')?.cells[2], 'A');
    assert.equal(g.employees[0].rows.find(r => r.code === 'OT')?.cells[3], 'H-DAY');
    assert.equal(g.grandTotals.NH, 16);
    assert.equal(g.grandTotals.OT, 3);
    assert.equal(g.grandTotals.FOT, 9);
  });
});

describe('A1 & A2 Print HTML output', () => {
  it('renders A1 landscape grid HTML with title, legal notes, and Friday shading', () => {
    const html = buildSingleTimesheetPrintHtml(makeSheet(), { name: 'My ERP Co' } as any, {
      layout: 'grid',
      sites: [sampleSite],
    });
    assert.ok(html.includes('size: A4 landscape'));
    assert.ok(html.includes('Employee Monthly Time Sheet'));
    assert.ok(html.includes('fri-th'));
    assert.ok(html.includes('MY ERP CO'));
    for (const note of LEGAL_TIMESHEET_NOTES) {
      assert.ok(html.includes(note));
    }
  });

  it('renders A2 consolidated HTML with repeating thead, unbroken emp-group tbody, Job, and PO ref', () => {
    const html = buildConsolidatedTimesheetPrintHtml([makeSheet()], { name: 'My ERP Co' } as any, {
      sites: [sampleSite],
    });
    assert.ok(html.includes('size: A4 landscape'));
    assert.ok(html.includes('display: table-header-group'));
    assert.ok(html.includes('<tbody class="emp-group">'));
    assert.ok(html.includes('break-inside: avoid'));
    assert.ok(html.includes('Fireproofing Work'));
    assert.ok(html.includes('PO-251600927'));
    assert.ok(html.includes('H-DAY'));
  });
});
