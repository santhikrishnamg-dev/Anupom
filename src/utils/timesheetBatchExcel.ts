/**
 * Batch ExcelJS Workbook Exporter for Monthly Timesheets (Task C).
 *
 * Produces ONE .xlsx workbook named Client_Project_Period.xlsx containing:
 * - Sheet 1: Summary (employee totals, NH/OT/N.OT/FOT/H.OT, days worked/absent/leave, status)
 * - Optional Sheet 2: Consolidated (horizontal A2 layout with shaded Fridays & grand totals)
 * - One sheet per employee in the A1 horizontal date-grid layout with shaded Fridays
 */
import ExcelJS from 'exceljs';
import type { Employee } from '../types';
import type { ClientSiteRecord, TimesheetRecord } from '../types/operationsTypes';
import { DEFAULT_COMPANY_NAME_EN } from './companyBrandSync';
import {
  buildConsolidatedTimesheetGroups,
  buildIndividualTimesheetMatrix,
  buildTimesheetExportFilename,
} from './timesheetMatrixBuilder';
import type { BatchProgressCallback } from './timesheetPdfExporter';

export interface BatchExcelExportOptions {
  sheets: TimesheetRecord[];
  companyName?: string;
  sites?: ClientSiteRecord[];
  employeesById?: Map<string, Employee>;
  filterClientId?: string;
  filterSiteId?: string;
  includeConsolidatedSheet?: boolean;
  scopeClientLabel?: string;
  scopeProjectLabel?: string;
  periodLabelForFile?: string;
  onProgress?: BatchProgressCallback;
}

const FRIDAY_FILL: ExcelJS.FillPattern = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFCBD5E1' },
};
const HEADER_FILL: ExcelJS.FillPattern = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF0F172A' },
};
const SUBHEADER_FILL: ExcelJS.FillPattern = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE2E8F0' },
};
const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF94A3B8' } },
  left: { style: 'thin', color: { argb: 'FF94A3B8' } },
  bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
  right: { style: 'thin', color: { argb: 'FF94A3B8' } },
};

function makeUniqueSheetName(raw: string, used: Set<string>): string {
  const base = String(raw || 'Sheet')
    .replace(/[\\/*?:[\]]/g, '_')
    .trim()
    .slice(0, 27) || 'Emp';
  let candidate = base;
  let counter = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${base.slice(0, 24)}_${counter}`;
    counter += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function triggerWorkbookDownload(wb: ExcelJS.Workbook, filename: string): Promise<void> {
  return wb.xlsx.writeBuffer().then(buf => {
    if (typeof document === 'undefined') return;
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
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}

export async function exportTimesheetsBatchExcel(options: BatchExcelExportOptions): Promise<string | null> {
  const { sheets, sites, employeesById, onProgress } = options;
  if (!sheets || sheets.length === 0) return null;

  const companyName = options.companyName?.trim() || DEFAULT_COMPANY_NAME_EN;
  const wb = new ExcelJS.Workbook();
  wb.creator = companyName;
  wb.created = new Date();
  const usedNames = new Set<string>();

  // 1) Summary Sheet
  const wsSum = wb.addWorksheet(makeUniqueSheetName('Summary', usedNames));
  wsSum.addRow([`${companyName} — Monthly Timesheet Summary`]);
  wsSum.getRow(1).font = { bold: true, size: 13 };
  wsSum.addRow([`Period: ${sheets[0].periodLabel}`, `Total Employees: ${sheets.length}`]);
  wsSum.addRow([]);

  const sumHeaders = [
    'Emp No',
    'Employee Name',
    'QID',
    'Designation',
    'Client',
    'Project / Site',
    'Worked Days',
    'Absent Days',
    'Leave Days',
    'Regular (NH)',
    'Normal OT',
    'Night OT',
    'Friday OT',
    'Holiday OT',
    'Total OT',
    'Total Hours',
    'Status',
  ];
  const hRow = wsSum.addRow(sumHeaders);
  hRow.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  let totNh = 0;
  let totNormOt = 0;
  let totNightOt = 0;
  let totFriOt = 0;
  let totHolOt = 0;
  let totGrand = 0;

  for (const s of sheets) {
    const emp = employeesById?.get(s.employeeId);
    const totalOt = Number(
      (s.totals.normalOtHours + s.totals.nightOtHours + s.totals.fridayOtHours + s.totals.holidayOtHours).toFixed(2)
    );
    totNh += s.totals.normalHours;
    totNormOt += s.totals.normalOtHours;
    totNightOt += s.totals.nightOtHours;
    totFriOt += s.totals.fridayOtHours;
    totHolOt += s.totals.holidayOtHours;
    totGrand += s.totals.totalHours;

    const r = wsSum.addRow([
      s.empNo,
      s.employeeName,
      s.qid || '',
      s.billingDesignation || emp?.billingDesignation || s.designation || emp?.designation || '',
      s.primaryClientName || '',
      s.primarySiteName || '',
      s.totals.workedDays,
      s.totals.absentDays,
      s.totals.leaveDays,
      Number(s.totals.normalHours.toFixed(2)),
      Number(s.totals.normalOtHours.toFixed(2)),
      Number(s.totals.nightOtHours.toFixed(2)),
      Number(s.totals.fridayOtHours.toFixed(2)),
      Number(s.totals.holidayOtHours.toFixed(2)),
      totalOt,
      Number(s.totals.totalHours.toFixed(2)),
      s.status,
    ]);
    r.eachCell((cell, colNumber) => {
      cell.border = THIN_BORDER;
      if (colNumber >= 10 && colNumber <= 16) {
        cell.numFmt = '0.00';
      }
    });
  }

  const grandRow = wsSum.addRow([
    '',
    'GRAND TOTAL',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    Number(totNh.toFixed(2)),
    Number(totNormOt.toFixed(2)),
    Number(totNightOt.toFixed(2)),
    Number(totFriOt.toFixed(2)),
    Number(totHolOt.toFixed(2)),
    Number((totNormOt + totNightOt + totFriOt + totHolOt).toFixed(2)),
    Number(totGrand.toFixed(2)),
    '',
  ]);
  grandRow.eachCell((cell, colNumber) => {
    cell.font = { bold: true };
    cell.fill = SUBHEADER_FILL;
    cell.border = THIN_BORDER;
    if (colNumber >= 10 && colNumber <= 16) cell.numFmt = '0.00';
  });
  wsSum.columns = sumHeaders.map((h, i) => ({
    width: i === 1 || i === 4 || i === 5 ? 24 : i === 3 ? 20 : 13,
  }));

  // 2) Optional Consolidated Sheet (Task A2 layout)
  if (options.includeConsolidatedSheet !== false && sheets.length > 0) {
    const groups = buildConsolidatedTimesheetGroups({
      sheets,
      sites,
      employeesById,
      filterClientId: options.filterClientId,
      filterSiteId: options.filterSiteId,
    });
    if (groups.length > 0) {
      const wsCon = wb.addWorksheet(makeUniqueSheetName('Consolidated', usedNames));
      for (const grp of groups) {
        wsCon.addRow([`${companyName} — Consolidated Monthly Time Sheet`]).font = { bold: true, size: 12 };
        wsCon.addRow([
          `Client: ${grp.clientName}`,
          `Project: ${grp.projectName}`,
          `Job: ${grp.job || '-'}`,
          `Contract/PO Ref: ${grp.contractPoRef || '-'}`,
          `Month: ${grp.monthLabel}`,
        ]);
        const headVals = [
          'Name of Employee',
          'Designation',
          'Hours',
          ...grp.dateColumns.map(d => `${d.dayNum}\n${d.dayShort}`),
          'TOTAL',
        ];
        const ch = wsCon.addRow(headVals);
        ch.height = 28;
        ch.eachCell((cell, cIdx) => {
          const isFri = cIdx >= 4 && cIdx < 4 + grp.dateColumns.length && grp.dateColumns[cIdx - 4].isFriday;
          cell.fill = isFri ? FRIDAY_FILL : HEADER_FILL;
          cell.font = { bold: true, size: 9, color: { argb: isFri ? 'FF0F172A' : 'FFFFFFFF' } };
          cell.border = THIN_BORDER;
          cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        });

        for (const emp of grp.employees) {
          emp.rows.forEach((rt, idx) => {
            const row = wsCon.addRow([
              idx === 0 ? emp.employeeName : '',
              idx === 0 ? emp.designation : '',
              rt.code,
              ...rt.cells.map(v => (v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v)),
              Number(rt.total.toFixed(2)),
            ]);
            row.eachCell((cell, cIdx) => {
              const isFri = cIdx >= 4 && cIdx < 4 + grp.dateColumns.length && grp.dateColumns[cIdx - 4].isFriday;
              if (isFri) cell.fill = FRIDAY_FILL;
              cell.border = THIN_BORDER;
              if (cIdx >= 4) cell.alignment = { horizontal: 'center' };
              if (cIdx === 3) cell.font = { bold: true };
            });
          });
        }

        const gtKeys: Array<'NH' | 'OT' | 'H.OT' | 'FOT' | 'N.OT'> = grp.hasNightOt
          ? ['NH', 'OT', 'H.OT', 'FOT', 'N.OT']
          : ['NH', 'OT', 'H.OT', 'FOT'];
        for (const k of gtKeys) {
          const gRow = wsCon.addRow([
            '',
            'TOTAL',
            k,
            ...grp.dateColumns.map(() => ''),
            Number(grp.grandTotals[k].toFixed(2)),
          ]);
          gRow.eachCell(c => {
            c.font = { bold: true };
            c.fill = SUBHEADER_FILL;
            c.border = THIN_BORDER;
          });
        }
        wsCon.addRow([]);
      }
      wsCon.getColumn(1).width = 24;
      wsCon.getColumn(2).width = 18;
      wsCon.getColumn(3).width = 8;
    }
  }

  // 3) One Sheet per Employee (Horizontal A1 Matrix)
  for (let i = 0; i < sheets.length; i++) {
    const s = sheets[i];
    onProgress?.(i + 1, sheets.length, `Sheet: #${s.empNo} ${s.employeeName}`);
    const emp = employeesById?.get(s.employeeId);
    const matrix = buildIndividualTimesheetMatrix(s, {
      filterClientId: options.filterClientId,
      employee: emp,
      sites,
    });

    const tabName = makeUniqueSheetName(`${s.empNo}_${s.employeeName}`, usedNames);
    const ws = wb.addWorksheet(tabName);
    ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 1 };

    ws.addRow([`${companyName} — Employee Monthly Time Sheet`]).font = { bold: true, size: 13 };
    ws.addRow([
      `Client: ${matrix.clientName}`,
      `Project: ${matrix.projectName}`,
      `Location: ${matrix.location}`,
      `Period: ${matrix.periodDisplay}`,
    ]);
    ws.addRow([
      `Emp No: ${s.empNo}`,
      `Name: ${s.employeeName}`,
      `QID: ${s.qid || '-'}`,
      `Dept: ${matrix.department}`,
      `Designation: ${matrix.designation}`,
    ]);
    ws.addRow([]);

    const headerVals = [
      'Type Hours',
      ...matrix.dateColumns.map(c => `${c.dayNum}\n${c.dayShort}`),
      'TOTAL',
    ];
    const hdr = ws.addRow(headerVals);
    hdr.height = 28;
    hdr.eachCell((cell, cIdx) => {
      const isFri = cIdx >= 2 && cIdx < 2 + matrix.dateColumns.length && matrix.dateColumns[cIdx - 2].isFriday;
      cell.fill = isFri ? FRIDAY_FILL : HEADER_FILL;
      cell.font = { bold: true, size: 9, color: { argb: isFri ? 'FF0F172A' : 'FFFFFFFF' } };
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });

    for (const mr of matrix.rows) {
      const isTotal = mr.key === 'total';
      const vals = [
        mr.label,
        ...mr.cells.map(v => (v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v)),
        mr.totalValue,
      ];
      const row = ws.addRow(vals);
      row.eachCell((cell, cIdx) => {
        const isFri = cIdx >= 2 && cIdx < 2 + matrix.dateColumns.length && matrix.dateColumns[cIdx - 2].isFriday;
        if (isTotal) {
          cell.fill = SUBHEADER_FILL;
          cell.font = { bold: true };
        } else if (isFri) {
          cell.fill = FRIDAY_FILL;
        }
        cell.border = THIN_BORDER;
        if (cIdx >= 2) cell.alignment = { horizontal: 'center' };
      });
    }

    ws.addRow([]);
    ws.addRow([
      `Regular Hours: ${matrix.regularTotal.toFixed(2)}`,
      `Total OT: ${matrix.totalOt.toFixed(2)}`,
      `Total: ${matrix.grandTotal.toFixed(2)}`,
    ]).font = { bold: true };

    ws.getColumn(1).width = 20;
    for (let c = 2; c <= matrix.dateColumns.length + 1; c++) {
      ws.getColumn(c).width = 5.5;
    }
    ws.getColumn(matrix.dateColumns.length + 2).width = 11;
  }

  const first = sheets[0];
  const filename = buildTimesheetExportFilename(
    options.scopeClientLabel || first.primaryClientName || 'AllClients',
    options.scopeProjectLabel || (sheets.length === 1 ? first.primarySiteName || first.empNo : 'Batch'),
    options.periodLabelForFile || first.periodKey,
    'xlsx'
  );
  await triggerWorkbookDownload(wb, filename);
  return filename;
}
