import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { TimesheetDailyLine, TimesheetRecord } from '../types/operationsTypes';
import { buildIndividualTimesheetWorkbook } from './timesheetIndividualExcelSheet';
import { LEGAL_TIMESHEET_NOTES } from './timesheetMatrixBuilder';

function makeLine(date: string, dayLabel: string, override: Partial<TimesheetDailyLine> = {}): TimesheetDailyLine {
  const isFri = dayLabel === 'Fri';
  return {
    id: `ln_${date}`,
    date,
    dayLabel,
    clientId: 'c1',
    clientName: 'Client-1',
    siteId: 's1',
    siteName: 'Doha-1',
    timeIn: isFri ? '' : '08:00',
    timeOut: isFri ? '' : '17:00',
    breakHours: isFri ? 0 : 1,
    directEntry: false,
    directHoursEntry: 0,
    attendanceFlag: 'Work',
    dayType: isFri ? 'Friday' : 'Regular',
    totalHours: isFri ? 0 : 8,
    normalHours: isFri ? 0 : 8,
    normalOtHours: 0,
    nightOtHours: 0,
    fridayOtHours: 0,
    holidayOtHours: 0,
    remarks: isFri ? 'Friday Off' : '8h working + 1h lunch (9h shift)',
    ...override,
  };
}

function makeSampleSheet(): TimesheetRecord {
  const days = ['Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon'];
  const lines: TimesheetDailyLine[] = [];
  for (let d = 1; d <= 31; d++) {
    const iso = `2026-12-${String(d).padStart(2, '0')}`;
    const dayLabel = days[(d - 1) % 7];
    if (d === 18) {
      lines.push(
        makeLine(iso, dayLabel, {
          dayType: 'Public Holiday',
          attendanceFlag: 'Work',
          totalHours: 0,
          normalHours: 0,
          remarks: 'Qatar National Day',
        })
      );
    } else if (d === 23 || d === 26) {
      lines.push(
        makeLine(iso, dayLabel, {
          attendanceFlag: 'Absent',
          totalHours: 0,
          normalHours: 0,
          remarks: 'Absent',
        })
      );
    } else {
      lines.push(makeLine(iso, dayLabel));
    }
  }

  return {
    id: 'emp1__2026-12-01__2026-12-31',
    employeeId: 'emp1',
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
    primaryClientId: 'c1',
    primaryClientName: 'Client-1',
    primarySiteId: 's1',
    primarySiteName: 'Doha-1',
    lines,
    totals: {
      totalHours: 200,
      normalHours: 200,
      normalOtHours: 0,
      nightOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: 0,
      workedDays: 25,
      absentDays: 2,
      leaveDays: 0,
      warningDaysCount: 0,
    },
    clientSummaries: [],
    clientApprovals: {},
    status: 'Draft',
    printedBy: 'Kalesh Karthikeyan',
    printedAt: '2026-12-23T08:00:00Z',
    auditLog: [],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-23T08:00:00Z',
    updatedBy: 'Kalesh Karthikeyan',
  };
}

describe('timesheetIndividualExcelSheet (PDF-style Excel layout)', () => {
  it('renders banner, metadata boxes, navy header, shaded Friday, red Absent, KPI cards, signatures, stamp box, and all 5 legal notes', () => {
    const sheet = makeSampleSheet();
    const wb = buildIndividualTimesheetWorkbook(sheet, {
      companyName: 'ANUPOM TRADING & CONTRACTING COMPANY',
      employee: {
        id: 'emp1',
        empNo: '2020',
        name: 'ANIL IYER',
        department: 'Civil Operations',
        designation: 'MASON',
      } as any,
    });

    assert.equal(wb.worksheets.length, 1);
    const ws = wb.worksheets[0];

    // Landscape A4 fit-to-1-page, gridlines hidden
    assert.equal(ws.pageSetup.orientation, 'landscape');
    assert.equal(ws.pageSetup.paperSize, 9);
    assert.equal(ws.pageSetup.fitToWidth, 1);
    assert.equal(ws.pageSetup.fitToHeight, 1);
    assert.equal(ws.views[0]?.showGridLines, false);

    // Collect text values across the sheet for structural checks
    const allTexts: string[] = [];
    ws.eachRow({ includeEmpty: false }, row => {
      row.eachCell({ includeEmpty: false }, cell => {
        if (cell.value !== null && cell.value !== undefined) {
          allTexts.push(String(cell.value));
        }
      });
    });

    // 1. Title banner
    assert.equal(ws.getCell(1, 1).value, 'ANUPOM TRADING & CONTRACTING COMPANY');
    assert.equal(ws.getCell(2, 1).value, 'Employee Monthly Time Sheet');

    // 2. Metadata headers & values
    for (const expected of [
      'CLIENT',
      'PROJECT / SITE',
      'LOCATION',
      'PERIOD',
      'EMPLOYEE NO',
      'NAME OF EMPLOYEE',
      'QID NUMBER',
      'DEPARTMENT',
      'DESIGNATION',
      'Client-1',
      'Doha-1',
      '2020',
      'ANIL IYER',
      '28947135391',
      'Civil Operations',
      'MASON',
    ]) {
      assert.ok(allTexts.includes(expected), `Missing metadata text: ${expected}`);
    }

    // 3. Matrix header row 9: navy background on normal days, slate gray on Friday (day 4 = col 5)
    assert.equal(ws.getCell(9, 1).value, 'Type Hours');
    assert.equal((ws.getCell(9, 1).fill as any)?.fgColor?.argb, 'FF0F172A');
    assert.equal(ws.getCell(9, 5).value, '4\nFRI');
    assert.equal((ws.getCell(9, 5).fill as any)?.fgColor?.argb, 'FFCBD5E1');
    assert.equal(ws.getCell(9, 33).value, 'TOTAL');

    // 4. Red bold 'A' on Absent cells (day 23 = col 24, day 26 = col 27, Regular row = row 10)
    for (const col of [24, 27]) {
      const absentCell = ws.getCell(10, col);
      assert.equal(absentCell.value, 'A');
      assert.equal(absentCell.font?.color?.argb, 'FFDC2626');
      assert.equal(absentCell.font?.bold, true);
    }

    // 5. KPI Summary cards (25 working regular days * 8h = 200.00 hrs — matches attached PDF!)
    for (const expected of [
      'REGULAR HOURS',
      '200.00 hrs',
      'TOTAL OT',
      '0.00 hrs',
      'TOTAL HOURS',
      '200.00 hrs',
    ]) {
      assert.ok(allTexts.includes(expected), `Missing KPI summary text: ${expected}`);
    }

    // 6. Signature block & dashed stamp box
    for (const expected of [
      'EMPLOYEE SIGNATURE',
      'REMARKS',
      'SUPERVISOR SIGNATURE',
      'CLIENT APPROVAL',
      'CLIENT /\nSTAMP',
      'NOTE:',
    ]) {
      assert.ok(allTexts.includes(expected), `Missing signature/notes text: ${expected}`);
    }
    assert.ok(allTexts.some(t => t.includes('Kalesh Karthikeyan')), 'Missing supervisor name');
    assert.ok(allTexts.some(t => t.includes('Absent: 2d') && t.includes('Holiday: 1d')), 'Missing remarks summary');

    // 7. All 5 legal notes present verbatim
    for (const note of LEGAL_TIMESHEET_NOTES) {
      assert.ok(allTexts.includes(note), `Missing legal note: ${note}`);
    }
  });

  it('handles short 7-day period cleanly without overlapping cell merges', () => {
    const shortSheet = makeSampleSheet();
    shortSheet.periodStart = '2026-12-01';
    shortSheet.periodEnd = '2026-12-07';
    shortSheet.lines = shortSheet.lines.slice(0, 7);
    const wb = buildIndividualTimesheetWorkbook(shortSheet, {
      companyName: 'ANUPOM TRADING & CONTRACTING COMPANY',
    });
    assert.equal(wb.worksheets.length, 1);
    assert.equal(wb.worksheets[0].getCell(1, 1).value, 'ANUPOM TRADING & CONTRACTING COMPANY');
  });
});
