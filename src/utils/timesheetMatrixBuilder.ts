/**
 * Shared Pure Matrix Builder for A1 Individual & A2 Consolidated Monthly Timesheets
 * and sanitized Client_Project_Period export filenames.
 *
 * Used identically by:
 * - A4 Landscape HTML Print (timesheetPrintUtils.ts)
 * - Real jsPDF + JSZip Downloader (timesheetPdfExporter.ts)
 * - Batch ExcelJS Workbook Exporter (timesheetBatchExcel.ts)
 */
import type { Employee } from '../types';
import type {
  ClientSiteRecord,
  TimesheetDailyLine,
  TimesheetRecord,
} from '../types/operationsTypes';
import { enumerateISODates, parseISODateParts } from './qatarDateMoney';
import { filterTimesheetForClient, getDayShortLabel, isFridayISO, roundHours } from './timesheetEngine';

const MONTH_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export interface TimesheetDateColumn {
  date: string; // YYYY-MM-DD
  dayNum: number; // 1..31
  dayShort: string; // MON, TUE, ... FRI
  isFriday: boolean;
}

export interface IndividualMatrixRow {
  key: 'regular' | 'normalOt' | 'nightOt' | 'fridayOt' | 'holiday' | 'holidayOt' | 'sickLeave' | 'lwop' | 'total';
  label: string;
  cells: string[]; // aligned with dateColumns
  totalValue: string;
  numericTotal: number;
  isSummaryRow?: boolean;
  highlight?: 'regular' | 'ot' | 'leave' | 'total';
}

export interface IndividualMatrixData {
  dateColumns: TimesheetDateColumn[];
  rows: IndividualMatrixRow[];
  hasNightOt: boolean;
  clientName: string;
  projectName: string;
  location: string;
  periodDisplay: string;
  department: string;
  designation: string;
  regularTotal: number;
  totalOt: number;
  grandTotal: number;
  absentDays: number;
  sickLeaveDays: number;
  lwopDays: number;
  holidayDays: number;
  siteJob?: string;
  contractPoRef?: string;
}

export interface ConsolidatedEmployeeRowType {
  code: 'NH' | 'OT' | 'H.OT' | 'FOT' | 'N.OT';
  cells: string[];
  total: number;
}

export interface ConsolidatedEmployeeBlock {
  employeeId: string;
  empNo: string;
  employeeName: string;
  designation: string;
  rows: ConsolidatedEmployeeRowType[];
}

export interface ConsolidatedGroupData {
  groupKey: string;
  clientId: string;
  clientName: string;
  siteId: string;
  projectName: string;
  location: string;
  job: string;
  contractPoRef: string;
  periodKey: string;
  monthLabel: string;
  periodStart: string;
  periodEnd: string;
  dateColumns: TimesheetDateColumn[];
  hasNightOt: boolean;
  employees: ConsolidatedEmployeeBlock[];
  grandTotals: {
    NH: number;
    OT: number;
    'H.OT': number;
    FOT: number;
    'N.OT': number;
  };
  remarks: string;
}

export const LEGAL_TIMESHEET_NOTES: string[] = [
  'Time Sheet must be filled in on a daily basis.',
  'It should be remembered that THIS IS A LEGAL DOCUMENT and falsifying times or amounts will lead to immediate disciplinary action.',
  'Failure to produce an accurate timesheet on time will result in your pay being incorrect for that month.',
  'Time sheet must not be altered using whiteout, correction fluid, or overwriting.',
  'Submit your timesheet to your supervisor for review and signature approval.',
];

function sanitizeSegment(raw?: string | null, fallback = 'All'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

/**
 * Formats filenames strictly as Client_Project_Period.ext (safe across OS & ZIP).
 */
export function buildTimesheetExportFilename(
  clientName: string | undefined,
  projectName: string | undefined,
  periodKeyOrLabel: string | undefined,
  ext: string,
  extraSuffix?: string
): string {
  const c = sanitizeSegment(clientName, 'AllClients');
  const p = sanitizeSegment(projectName, 'AllProjects');
  const per = sanitizeSegment(periodKeyOrLabel, 'Period');
  const cleanExt = String(ext || 'pdf').replace(/^\./, '').toLowerCase();
  const tail = extraSuffix ? `_${sanitizeSegment(extraSuffix, '')}` : '';
  return `${c}_${p}_${per}${tail}.${cleanExt}`;
}

export function formatMonthYearLabel(periodStart: string, periodKey?: string): string {
  const p = parseISODateParts(periodStart || (periodKey ? `${periodKey}-01` : ''));
  if (!p) return periodKey || periodStart || '';
  return `${MONTH_LONG[p.month - 1] || ''} ${p.year}`.trim();
}

export function formatHoursCell(val: number): string {
  const n = roundHours(val);
  if (n <= 0) return '';
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export function buildDateColumns(periodStart: string, periodEnd: string): TimesheetDateColumn[] {
  return enumerateISODates(periodStart, periodEnd).map(date => {
    const p = parseISODateParts(date);
    return {
      date,
      dayNum: p ? p.day : Number(date.slice(8, 10)) || 0,
      dayShort: getDayShortLabel(date).toUpperCase(),
      isFriday: isFridayISO(date),
    };
  });
}

function classifyLeaveKind(lines: TimesheetDailyLine[]): 'sick' | 'lwop' | null {
  const leaveLines = lines.filter(l => l.attendanceFlag === 'Leave');
  if (leaveLines.length === 0) return null;
  const text = leaveLines.map(l => String(l.remarks || '').toLowerCase()).join(' ');
  if (text.includes('sick')) return 'sick';
  if (text.includes('lwop') || text.includes('unpaid') || text.includes('without pay')) return 'lwop';
  return 'lwop';
}

function findMatchingSite(
  sites: ClientSiteRecord[] | undefined,
  siteId?: string,
  clientId?: string,
  siteName?: string
): ClientSiteRecord | undefined {
  if (!sites || sites.length === 0) return undefined;
  if (siteId && siteId !== '__all__') {
    const byId = sites.find(s => s.id === siteId);
    if (byId) return byId;
  }
  if (clientId && siteName) {
    const nameKey = siteName.trim().toLowerCase();
    return sites.find(s => s.clientId === clientId && s.name.trim().toLowerCase() === nameKey);
  }
  return undefined;
}

/**
 * Builds horizontal date-grid data matching Task A1 (Individual Monthly Time Sheet).
 */
export function buildIndividualTimesheetMatrix(
  sheet: TimesheetRecord,
  options?: {
    filterClientId?: string;
    employee?: Employee | null;
    sites?: ClientSiteRecord[];
  }
): IndividualMatrixData {
  const filterClientId = options?.filterClientId || undefined;
  const emp = options?.employee || null;
  const filtered = filterClientId
    ? filterTimesheetForClient(sheet.lines || [], filterClientId)
    : { lines: sheet.lines || [], totals: sheet.totals };

  const dateColumns = buildDateColumns(sheet.periodStart, sheet.periodEnd);
  const byDate = new Map<string, TimesheetDailyLine[]>();
  for (const ln of filtered.lines) {
    const arr = byDate.get(ln.date) || [];
    arr.push(ln);
    byDate.set(ln.date, arr);
  }

  const hasNightOt = filtered.totals.nightOtHours > 0;
  const regularCells: string[] = [];
  const normalOtCells: string[] = [];
  const nightOtCells: string[] = [];
  const fridayOtCells: string[] = [];
  const holidayCells: string[] = [];
  const holidayOtCells: string[] = [];
  const sickCells: string[] = [];
  const lwopCells: string[] = [];
  const totalCells: string[] = [];

  let sickLeaveDays = 0;
  let lwopDays = 0;
  let absentDays = 0;
  let holidayDays = 0;

  for (const col of dateColumns) {
    const dLines = byDate.get(col.date) || [];
    const regSum = roundHours(dLines.reduce((s, l) => s + (l.normalHours || 0), 0));
    const normOtSum = roundHours(dLines.reduce((s, l) => s + (l.normalOtHours || 0), 0));
    const nightOtSum = roundHours(dLines.reduce((s, l) => s + (l.nightOtHours || 0), 0));
    const friOtSum = roundHours(dLines.reduce((s, l) => s + (l.fridayOtHours || 0), 0));
    const holOtSum = roundHours(dLines.reduce((s, l) => s + (l.holidayOtHours || 0), 0));
    const totSum = roundHours(dLines.reduce((s, l) => s + (l.totalHours || 0), 0));

    const isAbsent = dLines.some(l => l.attendanceFlag === 'Absent');
    const leaveKind = classifyLeaveKind(dLines);
    const isHoliday = dLines.some(l => l.dayType === 'Public Holiday');

    if (isAbsent) absentDays += 1;
    if (leaveKind === 'sick') sickLeaveDays += 1;
    else if (leaveKind === 'lwop') lwopDays += 1;
    if (isHoliday) holidayDays += 1;

    regularCells.push(regSum > 0 ? formatHoursCell(regSum) : isAbsent ? 'A' : '');
    normalOtCells.push(normOtSum > 0 ? formatHoursCell(normOtSum) : '');
    nightOtCells.push(nightOtSum > 0 ? formatHoursCell(nightOtSum) : '');
    fridayOtCells.push(friOtSum > 0 ? formatHoursCell(friOtSum) : '');
    holidayCells.push(isHoliday && holOtSum <= 0 && !isAbsent && !leaveKind ? 'H' : '');
    holidayOtCells.push(holOtSum > 0 ? formatHoursCell(holOtSum) : '');
    sickCells.push(leaveKind === 'sick' ? 'SL' : '');
    lwopCells.push(leaveKind === 'lwop' ? 'L' : '');
    totalCells.push(totSum > 0 ? formatHoursCell(totSum) : isAbsent ? 'A' : leaveKind === 'sick' ? 'SL' : leaveKind === 'lwop' ? 'L' : '');
  }

  const regularTotal = roundHours(filtered.totals.normalHours);
  const totalOt = roundHours(
    filtered.totals.normalOtHours +
      filtered.totals.nightOtHours +
      filtered.totals.fridayOtHours +
      filtered.totals.holidayOtHours
  );
  const grandTotal = roundHours(regularTotal + totalOt);

  const rows: IndividualMatrixRow[] = [
    {
      key: 'regular',
      label: 'Regular',
      cells: regularCells,
      totalValue: regularTotal.toFixed(2),
      numericTotal: regularTotal,
      highlight: 'regular',
    },
    {
      key: 'normalOt',
      label: 'Regular Overtime',
      cells: normalOtCells,
      totalValue: roundHours(filtered.totals.normalOtHours).toFixed(2),
      numericTotal: roundHours(filtered.totals.normalOtHours),
      highlight: 'ot',
    },
  ];

  if (hasNightOt) {
    rows.push({
      key: 'nightOt',
      label: 'Night Overtime',
      cells: nightOtCells,
      totalValue: roundHours(filtered.totals.nightOtHours).toFixed(2),
      numericTotal: roundHours(filtered.totals.nightOtHours),
      highlight: 'ot',
    });
  }

  rows.push(
    {
      key: 'fridayOt',
      label: 'Friday Overtime',
      cells: fridayOtCells,
      totalValue: roundHours(filtered.totals.fridayOtHours).toFixed(2),
      numericTotal: roundHours(filtered.totals.fridayOtHours),
      highlight: 'ot',
    },
    {
      key: 'holiday',
      label: 'Holiday',
      cells: holidayCells,
      totalValue: holidayDays > 0 ? `${holidayDays}d` : '0',
      numericTotal: holidayDays,
      highlight: 'leave',
    },
    {
      key: 'holidayOt',
      label: 'Holiday Overtime',
      cells: holidayOtCells,
      totalValue: roundHours(filtered.totals.holidayOtHours).toFixed(2),
      numericTotal: roundHours(filtered.totals.holidayOtHours),
      highlight: 'ot',
    },
    {
      key: 'sickLeave',
      label: 'Sick Leave',
      cells: sickCells,
      totalValue: sickLeaveDays > 0 ? `${sickLeaveDays}d` : '0',
      numericTotal: sickLeaveDays,
      highlight: 'leave',
    },
    {
      key: 'lwop',
      label: 'LWOP',
      cells: lwopCells,
      totalValue: lwopDays > 0 ? `${lwopDays}d` : '0',
      numericTotal: lwopDays,
      highlight: 'leave',
    },
    {
      key: 'total',
      label: 'Total',
      cells: totalCells,
      totalValue: grandTotal.toFixed(2),
      numericTotal: grandTotal,
      isSummaryRow: true,
      highlight: 'total',
    }
  );

  const clientName = filterClientId
    ? sheet.clientSummaries.find(s => s.clientId === filterClientId)?.clientName || sheet.primaryClientName || '-'
    : sheet.primaryClientName ||
      Array.from(new Set(sheet.clientSummaries.map(s => s.clientName))).join(' / ') ||
      '-';

  const primarySummary = filterClientId
    ? sheet.clientSummaries.find(s => s.clientId === filterClientId)
    : sheet.clientSummaries[0];

  const projectName = filterClientId
    ? sheet.clientSummaries
        .filter(s => s.clientId === filterClientId)
        .map(s => s.siteName)
        .filter(Boolean)
        .join(' / ') || '-'
    : sheet.primarySiteName ||
      Array.from(new Set(sheet.clientSummaries.map(s => s.siteName).filter(Boolean))).join(' / ') ||
      '-';

  const matchedSite = findMatchingSite(
    options?.sites,
    primarySummary?.siteId || sheet.primarySiteId,
    filterClientId || sheet.primaryClientId,
    primarySummary?.siteName || sheet.primarySiteName
  );

  return {
    dateColumns,
    rows,
    hasNightOt,
    clientName,
    projectName,
    location: matchedSite?.location || (emp as any)?.location || '-',
    periodDisplay: sheet.periodLabel || formatMonthYearLabel(sheet.periodStart, sheet.periodKey),
    department: emp?.department || '-',
    designation: sheet.billingDesignation || emp?.billingDesignation || sheet.designation || emp?.designation || '-',
    regularTotal,
    totalOt,
    grandTotal,
    absentDays,
    sickLeaveDays,
    lwopDays,
    holidayDays,
    siteJob: matchedSite?.job,
    contractPoRef: matchedSite?.contractPoRef,
  };
}

/**
 * Groups multiple timesheets by (Client + Project/Site) into Task A2 Consolidated Monthly Timesheets.
 * Automatically fills Project, Job, and Contract/PO Reference from ClientSiteRecord.
 */
export function buildConsolidatedTimesheetGroups(params: {
  sheets: TimesheetRecord[];
  sites?: ClientSiteRecord[];
  employeesById?: Map<string, Employee>;
  filterClientId?: string;
  filterSiteId?: string;
}): ConsolidatedGroupData[] {
  const { sheets, sites, employeesById, filterClientId, filterSiteId } = params;
  if (!sheets || sheets.length === 0) return [];

  interface Bucket {
    clientId: string;
    clientName: string;
    siteId: string;
    siteName: string;
    periodStart: string;
    periodEnd: string;
    periodKey: string;
    byEmp: Map<string, { sheet: TimesheetRecord; lines: TimesheetDailyLine[] }>;
  }

  const buckets = new Map<string, Bucket>();

  for (const sheet of sheets) {
    for (const ln of sheet.lines || []) {
      const cid = ln.clientId || sheet.primaryClientId || '__unassigned__';
      const cname = ln.clientName || sheet.primaryClientName || 'Unassigned Client';
      const sid = ln.siteId || sheet.primarySiteId || '__all__';
      const sname = ln.siteName || sheet.primarySiteName || 'All / Unassigned Site';

      if (filterClientId && cid !== filterClientId) continue;
      if (filterSiteId && sid !== filterSiteId) continue;

      const key = `${cid}__${sid}__${sheet.periodStart}__${sheet.periodEnd}`;
      let b = buckets.get(key);
      if (!b) {
        b = {
          clientId: cid,
          clientName: cname,
          siteId: sid,
          siteName: sname,
          periodStart: sheet.periodStart,
          periodEnd: sheet.periodEnd,
          periodKey: sheet.periodKey,
          byEmp: new Map(),
        };
        buckets.set(key, b);
      }
      const existing = b.byEmp.get(sheet.employeeId) || { sheet, lines: [] };
      existing.lines.push(ln);
      b.byEmp.set(sheet.employeeId, existing);
    }
  }

  const groups: ConsolidatedGroupData[] = [];
  for (const [groupKey, b] of buckets.entries()) {
    const dateColumns = buildDateColumns(b.periodStart, b.periodEnd);
    const matchedSite = findMatchingSite(sites, b.siteId, b.clientId, b.siteName);

    let hasNightOt = false;
    for (const entry of b.byEmp.values()) {
      if (entry.lines.some(l => (l.nightOtHours || 0) > 0)) {
        hasNightOt = true;
        break;
      }
    }

    const grandTotals = { NH: 0, OT: 0, 'H.OT': 0, FOT: 0, 'N.OT': 0 };
    const empBlocks: ConsolidatedEmployeeBlock[] = [];

    const sortedEntries = Array.from(b.byEmp.values()).sort((x, y) =>
      String(x.sheet.empNo || '').localeCompare(String(y.sheet.empNo || ''))
    );

    for (const { sheet, lines } of sortedEntries) {
      const emp = employeesById?.get(sheet.employeeId);
      const byDate = new Map<string, TimesheetDailyLine[]>();
      for (const ln of lines) {
        const arr = byDate.get(ln.date) || [];
        arr.push(ln);
        byDate.set(ln.date, arr);
      }

      const nhCells: string[] = [];
      const otCells: string[] = [];
      const hotCells: string[] = [];
      const fotCells: string[] = [];
      const notCells: string[] = [];

      let empNh = 0;
      let empOt = 0;
      let empHot = 0;
      let empFot = 0;
      let empNot = 0;

      for (const col of dateColumns) {
        const dLines = byDate.get(col.date) || [];
        const nh = roundHours(dLines.reduce((s, l) => s + (l.normalHours || 0), 0));
        const ot = roundHours(dLines.reduce((s, l) => s + (l.normalOtHours || 0), 0));
        const hot = roundHours(dLines.reduce((s, l) => s + (l.holidayOtHours || 0), 0));
        const fot = roundHours(dLines.reduce((s, l) => s + (l.fridayOtHours || 0), 0));
        const not = roundHours(dLines.reduce((s, l) => s + (l.nightOtHours || 0), 0));

        const isAbsent = dLines.some(l => l.attendanceFlag === 'Absent');
        const isHolidayUnworked = dLines.some(l => l.dayType === 'Public Holiday') && hot <= 0 && nh <= 0 && !isAbsent;

        empNh = roundHours(empNh + nh);
        empOt = roundHours(empOt + ot);
        empHot = roundHours(empHot + hot);
        empFot = roundHours(empFot + fot);
        empNot = roundHours(empNot + not);

        nhCells.push(nh > 0 ? formatHoursCell(nh) : isAbsent ? 'A' : '');
        otCells.push(ot > 0 ? formatHoursCell(ot) : isHolidayUnworked ? 'H-DAY' : '');
        hotCells.push(hot > 0 ? formatHoursCell(hot) : '');
        fotCells.push(fot > 0 ? formatHoursCell(fot) : '');
        notCells.push(not > 0 ? formatHoursCell(not) : '');
      }

      grandTotals.NH = roundHours(grandTotals.NH + empNh);
      grandTotals.OT = roundHours(grandTotals.OT + empOt);
      grandTotals['H.OT'] = roundHours(grandTotals['H.OT'] + empHot);
      grandTotals.FOT = roundHours(grandTotals.FOT + empFot);
      grandTotals['N.OT'] = roundHours(grandTotals['N.OT'] + empNot);

      const rows: ConsolidatedEmployeeRowType[] = [
        { code: 'NH', cells: nhCells, total: empNh },
        { code: 'OT', cells: otCells, total: empOt },
        { code: 'H.OT', cells: hotCells, total: empHot },
        { code: 'FOT', cells: fotCells, total: empFot },
      ];
      if (hasNightOt) {
        rows.push({ code: 'N.OT', cells: notCells, total: empNot });
      }

      empBlocks.push({
        employeeId: sheet.employeeId,
        empNo: sheet.empNo,
        employeeName: sheet.employeeName,
        designation: sheet.billingDesignation || emp?.billingDesignation || sheet.designation || emp?.designation || '-',
        rows,
      });
    }

    groups.push({
      groupKey,
      clientId: b.clientId,
      clientName: b.clientName,
      siteId: b.siteId,
      projectName: matchedSite?.name || b.siteName,
      location: matchedSite?.location || '-',
      job: matchedSite?.job || '',
      contractPoRef: matchedSite?.contractPoRef || '',
      periodKey: b.periodKey,
      monthLabel: formatMonthYearLabel(b.periodStart, b.periodKey),
      periodStart: b.periodStart,
      periodEnd: b.periodEnd,
      dateColumns,
      hasNightOt,
      employees: empBlocks,
      grandTotals,
      remarks: '',
    });
  }

  groups.sort((a, b) =>
    `${a.clientName} ${a.projectName}`.localeCompare(`${b.clientName} ${b.projectName}`)
  );
  return groups;
}
