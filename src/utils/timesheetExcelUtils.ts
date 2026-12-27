/**
 * Excel Template, Parser/Validator, and Exporter for the Monthly Timesheets module.
 */
import ExcelJS from 'exceljs';
import type { PublicHoliday } from '../types';
import type {
  ClientRecord,
  ClientSiteRecord,
  TimesheetAttendanceFlag,
  TimesheetDailyLine,
  TimesheetRecord,
} from '../types/operationsTypes';
import { getDayShortLabel, classifyDayType, parseTimeToMinutes, roundHours } from './timesheetEngine';
import { normalizeDate } from './excelEmployeeTemplate';
import { DEFAULT_COMPANY_NAME_EN, getCompanySlug } from './companyBrandSync';

export interface ParsedTimesheetRow {
  rowNumber: number;
  empNo: string;
  date: string;
  clientCodeOrName: string;
  siteCodeOrName: string;
  timeIn: string;
  timeOut: string;
  breakHours: number;
  directHours: number | null;
  attendanceFlag: TimesheetAttendanceFlag;
  remarks: string;
  errors: string[];
  resolvedClientId?: string;
  resolvedClientName?: string;
  resolvedSiteId?: string;
  resolvedSiteName?: string;
}

export interface TimesheetExcelParseResult {
  fileName: string;
  rows: ParsedTimesheetRow[];
  validRows: ParsedTimesheetRow[];
  invalidRows: ParsedTimesheetRow[];
}

const TS_COLUMNS = [
  { header: 'Employee ID *', width: 15 },
  { header: 'Date (YYYY-MM-DD) *', width: 20 },
  { header: 'Client Code / Name', width: 24 },
  { header: 'Site Code / Name', width: 22 },
  { header: 'Status (Work/Absent/Leave)', width: 22 },
  { header: 'Time In (HH:mm)', width: 16 },
  { header: 'Time Out (HH:mm)', width: 16 },
  { header: 'Break (hrs)', width: 13 },
  { header: 'Direct Hours (optional)', width: 20 },
  { header: 'Remarks', width: 28 },
];

function downloadWorkbook(wb: ExcelJS.Workbook, filename: string): void {
  wb.xlsx.writeBuffer().then(buf => {
    const blob = new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });
}

export function downloadTimesheetExcelTemplate(
  companyName?: string,
  periodStart: string = '2026-12-01'
): void {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Timesheet_Import');
  ws.columns = TS_COLUMNS.map(c => ({ header: c.header, width: c.width }));
  ws.getRow(1).eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  });
  ws.addRow([
    '1001',
    periodStart,
    'ATC-CL-001',
    '',
    'Work',
    '07:00',
    '17:00',
    1,
    '',
    'Sample row (replace with actual data)',
  ]);

  const wsGuide = wb.addWorksheet('Instructions');
  wsGuide.columns = [
    { header: 'Rule', width: 26 },
    { header: 'Details', width: 80 },
  ];
  wsGuide.addRows([
    ['Multiple Clients Same Day', 'Add two rows with the same Employee ID and Date using non-overlapping times.'],
    ['Overnight Shifts', 'If Time Out is earlier than Time In (e.g. 22:00 to 06:00), it crosses midnight automatically.'],
    ['Direct Hours Entry', 'Leave Time In / Out blank and enter numeric hours in "Direct Hours" if punches are unavailable.'],
    ['Absent / Leave', 'Set Status to Absent or Leave — worked hours will be zeroed automatically.'],
  ]);

  const slug = getCompanySlug(companyName || DEFAULT_COMPANY_NAME_EN);
  downloadWorkbook(wb, `${slug}_Timesheet_Import_Template.xlsx`);
}

function normalizeTime(val: any): string {
  if (val === undefined || val === null || val === '') return '';
  if (val instanceof Date) {
    return `${String(val.getUTCHours()).padStart(2, '0')}:${String(val.getUTCMinutes()).padStart(2, '0')}`;
  }
  if (typeof val === 'number' && val >= 0 && val < 1) {
    const totalMin = Math.round(val * 1440);
    const h = Math.floor(totalMin / 60) % 24;
    const m = totalMin % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const s = String(val).trim();
  const match = /^(\d{1,2}):(\d{2})/.exec(s);
  if (!match) return s;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export async function parseTimesheetExcelFile(
  file: File,
  clients: ClientRecord[],
  sites: ClientSiteRecord[],
  periodStart: string,
  periodEnd: string
): Promise<TimesheetExcelParseResult> {
  const buf = await file.arrayBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.getWorksheet('Timesheet_Import') || wb.worksheets[0];
  if (!ws) throw new Error('No worksheet found in uploaded Excel file.');

  const rows: ParsedTimesheetRow[] = [];
  let headers: string[] = [];

  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const vals = Array.isArray(row.values) ? row.values.slice(1) : [];
    if (rowNumber === 1) {
      headers = vals.map(v => String(v ?? '').trim().toLowerCase());
      return;
    }

    const pick = (...aliases: string[]): any => {
      for (const a of aliases) {
        const idx = headers.findIndex(h => h.includes(a));
        if (idx >= 0 && vals[idx] !== undefined && vals[idx] !== null && String(vals[idx]).trim() !== '') {
          const v = vals[idx];
          return typeof v === 'object' && v && 'result' in v ? (v as any).result : v;
        }
      }
      return '';
    };

    const empNo = String(pick('employee id', 'emp no', 'empno', 'employee no') || '').trim();
    const rawDate = pick('date');
    const date = rawDate instanceof Date ? rawDate.toISOString().slice(0, 10) : normalizeDate(rawDate);
    const clientCodeOrName = String(pick('client') || '').trim();
    const siteCodeOrName = String(pick('site', 'project') || '').trim();
    const rawFlag = String(pick('status', 'flag') || 'Work').trim().toLowerCase();
    const attendanceFlag: TimesheetAttendanceFlag = rawFlag.includes('absent')
      ? 'Absent'
      : rawFlag.includes('leave')
      ? 'Leave'
      : 'Work';
    const timeIn = normalizeTime(pick('time in', 'clock in', 'in'));
    const timeOut = normalizeTime(pick('time out', 'clock out', 'out'));
    const breakHours = roundHours(Math.max(0, Number(pick('break') || 0)));
    const rawDirect = pick('direct');
    const directHours = rawDirect !== '' ? roundHours(Math.max(0, Number(rawDirect))) : null;
    const remarks = String(pick('remark', 'note') || '').trim();

    if (!empNo && !date) return;

    const errors: string[] = [];
    if (!empNo) errors.push('Employee ID is required.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push(`Invalid date "${String(rawDate)}".`);
    else if (date < periodStart || date > periodEnd) {
      errors.push(`Date ${date} is outside period ${periodStart} to ${periodEnd}.`);
    }

    if (attendanceFlag === 'Work') {
      const hasTimes = Boolean(timeIn && timeOut);
      if (!hasTimes && directHours === null) {
        errors.push('Provide either Time In/Out or Direct Hours.');
      }
      if (timeIn && parseTimeToMinutes(timeIn) === null) errors.push(`Invalid Time In "${timeIn}".`);
      if (timeOut && parseTimeToMinutes(timeOut) === null) errors.push(`Invalid Time Out "${timeOut}".`);
    }

    // Resolve Client & Site
    let resolvedClient: ClientRecord | undefined;
    if (clientCodeOrName) {
      const needle = clientCodeOrName.toLowerCase();
      resolvedClient = clients.find(
        c => c.code.toLowerCase() === needle || c.name.toLowerCase() === needle
      );
      if (!resolvedClient) {
        errors.push(`Client "${clientCodeOrName}" not found in register.`);
      }
    }

    let resolvedSite: ClientSiteRecord | undefined;
    if (siteCodeOrName) {
      const needle = siteCodeOrName.toLowerCase();
      resolvedSite = sites.find(
        s =>
          (!resolvedClient || s.clientId === resolvedClient.id) &&
          (s.code.toLowerCase() === needle || s.name.toLowerCase() === needle)
      );
      if (!resolvedSite) {
        errors.push(`Site "${siteCodeOrName}" not found${resolvedClient ? ` under ${resolvedClient.name}` : ''}.`);
      }
    }

    rows.push({
      rowNumber,
      empNo,
      date,
      clientCodeOrName,
      siteCodeOrName,
      timeIn,
      timeOut,
      breakHours,
      directHours,
      attendanceFlag,
      remarks,
      errors,
      resolvedClientId: resolvedClient?.id,
      resolvedClientName: resolvedClient?.name,
      resolvedSiteId: resolvedSite?.id,
      resolvedSiteName: resolvedSite?.name,
    });
  });

  return {
    fileName: file.name,
    rows,
    validRows: rows.filter(r => r.errors.length === 0),
    invalidRows: rows.filter(r => r.errors.length > 0),
  };
}

export function convertParsedRowToDailyLine(
  row: ParsedTimesheetRow,
  holidays: PublicHoliday[]
): TimesheetDailyLine {
  const isDirect = row.attendanceFlag === 'Work' && row.directHours !== null && (!row.timeIn || !row.timeOut);
  return {
    id: `xl-${row.date}-${row.rowNumber}-${Math.random().toString(36).slice(2, 6)}`,
    date: row.date,
    dayLabel: getDayShortLabel(row.date),
    dayType: classifyDayType(row.date, holidays),
    attendanceFlag: row.attendanceFlag,
    clientId: row.resolvedClientId,
    clientName: row.resolvedClientName,
    siteId: row.resolvedSiteId,
    siteName: row.resolvedSiteName,
    timeIn: row.timeIn || '',
    timeOut: row.timeOut || '',
    breakHours: row.breakHours,
    directEntry: isDirect,
    directHoursEntry: isDirect ? row.directHours || 0 : 0,
    totalHours: 0,
    normalHours: 0,
    normalOtHours: 0,
    nightOtHours: 0,
    fridayOtHours: 0,
    holidayOtHours: 0,
    remarks: row.remarks,
    source: 'Excel',
  };
}

export function exportTimesheetToExcel(sheet: TimesheetRecord, companyName?: string): void {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Monthly_Timesheet');
  const showNight = sheet.totals.nightOtHours > 0;

  ws.addRow([`${companyName || DEFAULT_COMPANY_NAME_EN} — Monthly Timesheet`]);
  ws.addRow([`Employee: ${sheet.employeeName} (${sheet.empNo})`, `QID: ${sheet.qid}`, `Period: ${sheet.periodLabel}`]);
  ws.addRow([
    `Client: ${sheet.primaryClientName || '-'}`,
    `Site: ${sheet.primarySiteName || '-'}`,
    `Status: ${sheet.status}`,
  ]);
  ws.addRow([]);

  const header = [
    'Date',
    'Day',
    'Type',
    'Client / Contractor',
    'Site',
    'In',
    'Out',
    'Break (h)',
    'Total (h)',
    'Normal (h)',
    'Normal OT (h)',
    ...(showNight ? ['Night OT (h)'] : []),
    'Friday OT (h)',
    'Holiday OT (h)',
    'Remarks',
  ];
  ws.addRow(header);
  ws.getRow(5).eachCell(c => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  });

  for (const ln of sheet.lines) {
    ws.addRow([
      ln.date,
      ln.dayLabel,
      ln.attendanceFlag === 'Work' ? ln.dayType : ln.attendanceFlag,
      ln.clientName || '-',
      ln.siteName || '-',
      ln.timeIn || (ln.directEntry ? 'Direct' : '-'),
      ln.timeOut || '-',
      ln.breakHours,
      ln.totalHours,
      ln.normalHours,
      ln.normalOtHours,
      ...(showNight ? [ln.nightOtHours] : []),
      ln.fridayOtHours,
      ln.holidayOtHours,
      ln.remarks || '',
    ]);
  }

  ws.addRow([
    'TOTAL',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    sheet.totals.totalHours,
    sheet.totals.normalHours,
    sheet.totals.normalOtHours,
    ...(showNight ? [sheet.totals.nightOtHours] : []),
    sheet.totals.fridayOtHours,
    sheet.totals.holidayOtHours,
    '',
  ]);

  const slug = getCompanySlug(companyName || DEFAULT_COMPANY_NAME_EN);
  downloadWorkbook(wb, `${slug}_Timesheet_${sheet.empNo}_${sheet.periodKey}.xlsx`);
}
