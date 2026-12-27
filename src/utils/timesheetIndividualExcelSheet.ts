/**
 * Shared ExcelJS Renderer for A1 Individual Employee Monthly Time Sheet
 *
 * Mirrors the exact layout, typography, navy/slate palette, Friday shading,
 * KPI summary cards, 4-column signature/approval block with dashed CLIENT / STAMP
 * box, and numbered legal notes of the official PDF Time Sheet.
 *
 * Reused identically by:
 * - Single Timesheet Excel Download (timesheetExcelUtils.ts)
 * - Batch Excel Workbook per-employee tabs (timesheetBatchExcel.ts)
 */
import ExcelJS from 'exceljs';
import type { Employee } from '../types';
import type { ClientSiteRecord, TimesheetRecord } from '../types/operationsTypes';
import { DEFAULT_COMPANY_NAME_EN } from './companyBrandSync';
import {
  buildIndividualTimesheetMatrix,
  LEGAL_TIMESHEET_NOTES,
} from './timesheetMatrixBuilder';

export interface IndividualTimesheetExcelOptions {
  companyName?: string;
  filterClientId?: string;
  employee?: Employee;
  sites?: ClientSiteRecord[];
  supervisorNameOverride?: string;
  remarksOverride?: string;
}

const NAVY_HEX = 'FF0F172A';
const OFF_WHITE_HEX = 'FFF8FAFC';
const SUBHEADER_HEX = 'FFF1F5F9';
const TOTAL_ROW_HEX = 'FFE2E8F0';
const FRIDAY_HEX = 'FFCBD5E1';
const WHITE_HEX = 'FFFFFFFF';
const RED_HEX = 'FFDC2626';
const AMBER_HEX = 'FFF59E0B';
const MUTED_HEX = 'FF475569';
const STAMP_HEX = 'FF64748B';
const BODY_TEXT_HEX = 'FF1E293B';
const GRID_BORDER_HEX = 'FF94A3B8';

const NAVY_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_HEX } };
const OFF_WHITE_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: OFF_WHITE_HEX } };
const SUBHEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUBHEADER_HEX } };
const TOTAL_ROW_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_ROW_HEX } };
const FRIDAY_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FRIDAY_HEX } };
const WHITE_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE_HEX } };

const THIN_GRID_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: GRID_BORDER_HEX } },
  left: { style: 'thin', color: { argb: GRID_BORDER_HEX } },
  bottom: { style: 'thin', color: { argb: GRID_BORDER_HEX } },
  right: { style: 'thin', color: { argb: GRID_BORDER_HEX } },
};

const THIN_NAVY_SIDE: ExcelJS.Border = { style: 'thin', color: { argb: NAVY_HEX } };
const MED_NAVY_SIDE: ExcelJS.Border = { style: 'medium', color: { argb: NAVY_HEX } };
const DASHED_STAMP_SIDE: ExcelJS.Border = { style: 'dashed', color: { argb: GRID_BORDER_HEX } };

function applyRangeStyle(
  ws: ExcelJS.Worksheet,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  opts: {
    fill?: ExcelJS.Fill;
    top?: ExcelJS.Border;
    bottom?: ExcelJS.Border;
    left?: ExcelJS.Border;
    right?: ExcelJS.Border;
  }
) {
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      const cell = ws.getCell(r, c);
      if (opts.fill) cell.fill = opts.fill;
      const existing = cell.border || {};
      const next: Partial<ExcelJS.Borders> = { ...existing };
      if (r === r1 && opts.top) next.top = opts.top;
      if (r === r2 && opts.bottom) next.bottom = opts.bottom;
      if (c === c1 && opts.left) next.left = opts.left;
      if (c === c2 && opts.right) next.right = opts.right;
      cell.border = next;
    }
  }
}

function formatBoxedDate(raw?: string): string {
  if (!raw) return '';
  return String(raw).slice(0, 10);
}

function extractSummaryRemarks(sheet: TimesheetRecord, filterClientId?: string, override?: string): string {
  if (override && override.trim()) return override.trim();
  const seen = new Set<string>();
  const picked: string[] = [];
  for (const ln of sheet.lines || []) {
    if (filterClientId && ln.clientId !== filterClientId) continue;
    const text = String(ln.remarks || '').trim();
    if (!text) continue;
    if (/^friday\s*off$/i.test(text)) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(text);
    if (picked.length >= 3) break;
  }
  return picked.join('; ');
}

function resolveSupervisorInfo(sheet: TimesheetRecord, override?: string): { name: string; date: string } {
  const name =
    (override && override.trim()) ||
    sheet.supervisorApprovedBy ||
    sheet.printedBy ||
    sheet.updatedBy ||
    '';
  const date = formatBoxedDate(sheet.supervisorApprovedAt || sheet.printedAt || sheet.updatedAt);
  return { name, date };
}

/**
 * Renders one employee's A4-landscape PDF-style monthly timesheet onto the given ExcelJS worksheet.
 */
export function renderIndividualTimesheetExcelSheet(
  ws: ExcelJS.Worksheet,
  sheet: TimesheetRecord,
  options: IndividualTimesheetExcelOptions = {}
): void {
  const companyName = (options.companyName || DEFAULT_COMPANY_NAME_EN).trim().toUpperCase();
  const matrix = buildIndividualTimesheetMatrix(sheet, {
    filterClientId: options.filterClientId,
    employee: options.employee,
    sites: options.sites,
  });

  const dayCount = matrix.dateColumns.length;
  const totalCols = dayCount + 2; // Col 1 = Type Hours, Col 2..dayCount+1 = days, Col totalCols = TOTAL

  // Print & page view settings matching A4 Landscape 1-page PDF
  ws.views = [{ showGridLines: false }];
  ws.pageSetup = {
    orientation: 'landscape',
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 1,
    horizontalCentered: true,
    margins: {
      left: 0.25,
      right: 0.25,
      top: 0.28,
      bottom: 0.28,
      header: 0.1,
      footer: 0.1,
    },
  };

  // Column widths tuned so 31 days fit neatly on A4 Landscape
  ws.getColumn(1).width = 18;
  for (let c = 2; c <= dayCount + 1; c++) {
    ws.getColumn(c).width = 4.2;
  }
  ws.getColumn(totalCols).width = 9.5;

  // ------------------------------------------------------------------
  // 1) Title Banner (Rows 1–2)
  // ------------------------------------------------------------------
  ws.mergeCells(1, 1, 1, totalCols);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = companyName;
  titleCell.font = { name: 'Arial', bold: true, size: 15, color: { argb: NAVY_HEX } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 24;
  applyRangeStyle(ws, 1, 1, 1, totalCols, {
    fill: OFF_WHITE_FILL,
    top: MED_NAVY_SIDE,
    left: MED_NAVY_SIDE,
    right: MED_NAVY_SIDE,
  });

  ws.mergeCells(2, 1, 2, totalCols);
  const subCell = ws.getCell(2, 1);
  subCell.value = 'Employee Monthly Time Sheet';
  subCell.font = { name: 'Arial', bold: true, size: 11, color: { argb: NAVY_HEX } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(2).height = 18;
  applyRangeStyle(ws, 2, 1, 2, totalCols, {
    fill: OFF_WHITE_FILL,
    bottom: MED_NAVY_SIDE,
    left: MED_NAVY_SIDE,
    right: MED_NAVY_SIDE,
  });

  ws.getRow(3).height = 5;

  // Helper to render a bordered metadata box across [rLabel..rVal, c1..c2]
  const drawMetaBox = (
    rLabel: number,
    c1: number,
    c2: number,
    label: string,
    value: string
  ) => {
    const safeC2 = Math.min(c2, totalCols);
    if (c1 > safeC2) return;
    ws.mergeCells(rLabel, c1, rLabel, safeC2);
    ws.mergeCells(rLabel + 1, c1, rLabel + 1, safeC2);

    const lbl = ws.getCell(rLabel, c1);
    lbl.value = label;
    lbl.font = { name: 'Arial', bold: true, size: 6.8, color: { argb: MUTED_HEX } };
    lbl.alignment = { horizontal: 'left', vertical: 'bottom', indent: 1 };

    const val = ws.getCell(rLabel + 1, c1);
    val.value = value || '-';
    val.font = { name: 'Arial', bold: true, size: 9, color: { argb: NAVY_HEX } };
    val.alignment = { horizontal: 'left', vertical: 'middle', indent: 1, wrapText: true };

    applyRangeStyle(ws, rLabel, c1, rLabel + 1, safeC2, {
      fill: WHITE_FILL,
      top: THIN_NAVY_SIDE,
      bottom: THIN_NAVY_SIDE,
      left: THIN_NAVY_SIDE,
      right: THIN_NAVY_SIDE,
    });
  };

  // Scale box column splits proportionally so 28/29/30/31-day months all align cleanly
  const splitCol = (frac: number) => Math.max(1, Math.min(totalCols - 1, Math.round(totalCols * frac)));

  // ------------------------------------------------------------------
  // 2) Info Row 1: CLIENT | PROJECT / SITE | LOCATION | PERIOD (Rows 4–5)
  // ------------------------------------------------------------------
  ws.getRow(4).height = 11;
  ws.getRow(5).height = 17;
  const r1b1 = splitCol(0.24);
  const r1b2 = splitCol(0.54);
  const r1b3 = splitCol(0.74);
  drawMetaBox(4, 1, r1b1, 'CLIENT', matrix.clientName);
  drawMetaBox(4, r1b1 + 1, r1b2, 'PROJECT / SITE', matrix.projectName);
  drawMetaBox(4, r1b2 + 1, r1b3, 'LOCATION', matrix.location || '-');
  drawMetaBox(4, r1b3 + 1, totalCols, 'PERIOD', matrix.periodDisplay);

  // ------------------------------------------------------------------
  // 3) Info Row 2: EMP NO | NAME | QID | DEPT | DESIGNATION (Rows 6–7)
  // ------------------------------------------------------------------
  ws.getRow(6).height = 11;
  ws.getRow(7).height = 17;
  const r2b1 = Math.max(2, splitCol(0.11));
  const r2b2 = splitCol(0.39);
  const r2b3 = splitCol(0.60);
  const r2b4 = splitCol(0.76);
  drawMetaBox(6, 1, r2b1, 'EMPLOYEE NO', sheet.empNo || '-');
  drawMetaBox(6, r2b1 + 1, r2b2, 'NAME OF EMPLOYEE', sheet.employeeName || '-');
  drawMetaBox(6, r2b2 + 1, r2b3, 'QID NUMBER', sheet.qid || '-');
  drawMetaBox(6, r2b3 + 1, r2b4, 'DEPARTMENT', matrix.department || '-');
  drawMetaBox(6, r2b4 + 1, totalCols, 'DESIGNATION', matrix.designation || '-');

  ws.getRow(8).height = 5;

  // ------------------------------------------------------------------
  // 4) Main Horizontal Date Grid (Row 9 header + Matrix Rows)
  // ------------------------------------------------------------------
  const headerRowIdx = 9;
  const hdrRow = ws.getRow(headerRowIdx);
  hdrRow.height = 25;

  const typeHdr = ws.getCell(headerRowIdx, 1);
  typeHdr.value = 'Type Hours';
  typeHdr.fill = NAVY_FILL;
  typeHdr.font = { name: 'Arial', bold: true, size: 8.5, color: { argb: WHITE_HEX } };
  typeHdr.alignment = { horizontal: 'center', vertical: 'middle' };
  typeHdr.border = THIN_GRID_BORDER;

  for (let i = 0; i < dayCount; i++) {
    const colInfo = matrix.dateColumns[i];
    const cell = ws.getCell(headerRowIdx, 2 + i);
    cell.value = `${colInfo.dayNum}\n${colInfo.dayShort}`;
    cell.fill = colInfo.isFriday ? FRIDAY_FILL : NAVY_FILL;
    cell.font = {
      name: 'Arial',
      bold: true,
      size: 6.8,
      color: { argb: colInfo.isFriday ? NAVY_HEX : WHITE_HEX },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = THIN_GRID_BORDER;
  }

  const totalHdr = ws.getCell(headerRowIdx, totalCols);
  totalHdr.value = 'TOTAL';
  totalHdr.fill = NAVY_FILL;
  totalHdr.font = { name: 'Arial', bold: true, size: 8, color: { argb: WHITE_HEX } };
  totalHdr.alignment = { horizontal: 'center', vertical: 'middle' };
  totalHdr.border = THIN_GRID_BORDER;

  let curRow = headerRowIdx + 1;
  for (const mr of matrix.rows) {
    const isTotal = mr.key === 'total';
    const isHourRow =
      mr.key === 'regular' ||
      mr.key === 'normalOt' ||
      mr.key === 'nightOt' ||
      mr.key === 'fridayOt' ||
      mr.key === 'holidayOt' ||
      mr.key === 'total';
    const row = ws.getRow(curRow);
    row.height = isTotal ? 18 : 17;

    // Row label
    const lblCell = ws.getCell(curRow, 1);
    lblCell.value = mr.label;
    lblCell.fill = isTotal ? TOTAL_ROW_FILL : WHITE_FILL;
    lblCell.font = {
      name: 'Arial',
      bold: isTotal,
      size: 8,
      color: { argb: isTotal ? NAVY_HEX : BODY_TEXT_HEX },
    };
    lblCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    lblCell.border = THIN_GRID_BORDER;

    // Day cells
    for (let i = 0; i < dayCount; i++) {
      const colInfo = matrix.dateColumns[i];
      const rawVal = mr.cells[i] ?? '';
      const isAbsent = rawVal === 'A';
      const numVal = rawVal !== '' && !Number.isNaN(Number(rawVal)) ? Number(rawVal) : null;
      const cell = ws.getCell(curRow, 2 + i);
      cell.value = numVal !== null ? numVal : rawVal;
      cell.fill = colInfo.isFriday
        ? FRIDAY_FILL
        : isTotal
        ? TOTAL_ROW_FILL
        : WHITE_FILL;
      cell.font = {
        name: 'Arial',
        bold: isTotal || isAbsent,
        size: 7.5,
        color: { argb: isAbsent ? RED_HEX : NAVY_HEX },
      };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = THIN_GRID_BORDER;
      if (numVal !== null) {
        cell.numFmt = Number.isInteger(numVal) ? '0' : '0.##';
      }
    }

    // TOTAL column
    const totCell = ws.getCell(curRow, totalCols);
    if (isHourRow) {
      totCell.value = Number(mr.numericTotal || 0);
      totCell.numFmt = '0.00';
    } else {
      totCell.value = mr.totalValue;
    }
    totCell.fill = isTotal ? NAVY_FILL : OFF_WHITE_FILL;
    totCell.font = {
      name: 'Arial',
      bold: true,
      size: 8,
      color: { argb: isTotal ? WHITE_HEX : NAVY_HEX },
    };
    totCell.alignment = { horizontal: 'right', vertical: 'middle' };
    totCell.border = THIN_GRID_BORDER;

    curRow++;
  }

  // Outer navy frame on the grid
  applyRangeStyle(ws, headerRowIdx, 1, curRow - 1, totalCols, {
    top: THIN_NAVY_SIDE,
    bottom: THIN_NAVY_SIDE,
    left: THIN_NAVY_SIDE,
    right: THIN_NAVY_SIDE,
  });

  ws.getRow(curRow).height = 6;
  curRow++;

  // ------------------------------------------------------------------
  // 5) KPI Summary Bar: REGULAR HOURS | TOTAL OT | TOTAL HOURS (Dark Navy + Amber)
  // ------------------------------------------------------------------
  const kpiEnd1 = splitCol(0.34);
  const kpiEnd2 = splitCol(0.66);

  const drawKpiCard = (
    c1: number,
    c2: number,
    label: string,
    valueText: string,
    darkCard: boolean
  ) => {
    const valCols = Math.min(8, Math.max(4, Math.floor((c2 - c1 + 1) / 2)));
    const lblEnd = Math.max(c1, c2 - valCols);
    ws.mergeCells(curRow, c1, curRow, lblEnd);
    ws.mergeCells(curRow, lblEnd + 1, curRow, c2);

    const lCell = ws.getCell(curRow, c1);
    lCell.value = label;
    lCell.font = {
      name: 'Arial',
      bold: true,
      size: 7.5,
      color: { argb: darkCard ? WHITE_HEX : MUTED_HEX },
    };
    lCell.alignment = { horizontal: 'left', vertical: 'top', indent: 1 };

    const vCell = ws.getCell(curRow, lblEnd + 1);
    vCell.value = valueText;
    vCell.font = {
      name: 'Arial',
      bold: true,
      size: darkCard ? 11.5 : 10.5,
      color: { argb: darkCard ? AMBER_HEX : NAVY_HEX },
    };
    vCell.alignment = { horizontal: 'right', vertical: 'bottom', indent: 1 };

    applyRangeStyle(ws, curRow, c1, curRow, c2, {
      fill: darkCard ? NAVY_FILL : WHITE_FILL,
      top: THIN_NAVY_SIDE,
      bottom: THIN_NAVY_SIDE,
      left: THIN_NAVY_SIDE,
      right: THIN_NAVY_SIDE,
    });
  };

  ws.getRow(curRow).height = 28;
  drawKpiCard(1, kpiEnd1, 'REGULAR HOURS', `${matrix.regularTotal.toFixed(2)} hrs`, false);
  drawKpiCard(kpiEnd1 + 1, kpiEnd2, 'TOTAL OT', `${matrix.totalOt.toFixed(2)} hrs`, false);
  drawKpiCard(kpiEnd2 + 1, totalCols, 'TOTAL HOURS', `${matrix.grandTotal.toFixed(2)} hrs`, true);

  curRow++;
  ws.getRow(curRow).height = 6;
  curRow++;

  // ------------------------------------------------------------------
  // 6) 4-Column Signature & Approval Box (+ Dashed CLIENT / STAMP)
  // ------------------------------------------------------------------
  const sigEnd1 = splitCol(0.24);
  const sigEnd2 = splitCol(0.47);
  const sigEnd3 = splitCol(0.68);
  const box4Width = totalCols - sigEnd3;
  const stampWidthCols = box4Width >= 6 ? Math.min(4, Math.max(3, Math.floor(box4Width * 0.34))) : box4Width >= 2 ? 1 : 0;
  const clientTextEnd = totalCols - stampWidthCols;

  const sigHdrRow = curRow;
  ws.getRow(sigHdrRow).height = 15;
  const sigHeaders: Array<[number, number, string]> = [
    [1, sigEnd1, 'EMPLOYEE SIGNATURE'],
    [sigEnd1 + 1, sigEnd2, 'REMARKS'],
    [sigEnd2 + 1, sigEnd3, 'SUPERVISOR SIGNATURE'],
    [sigEnd3 + 1, totalCols, 'CLIENT APPROVAL'],
  ];
  for (const [c1, c2, text] of sigHeaders) {
    if (c2 > c1) ws.mergeCells(sigHdrRow, c1, sigHdrRow, c2);
    const cell = ws.getCell(sigHdrRow, c1);
    cell.value = text;
    cell.font = { name: 'Arial', bold: true, size: 7.5, color: { argb: NAVY_HEX } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    applyRangeStyle(ws, sigHdrRow, c1, sigHdrRow, c2, {
      fill: SUBHEADER_FILL,
      top: THIN_NAVY_SIDE,
      bottom: THIN_NAVY_SIDE,
      left: THIN_NAVY_SIDE,
      right: THIN_NAVY_SIDE,
    });
  }

  const sigBodyStart = sigHdrRow + 1;
  const sigBodyEnd = sigBodyStart + 3; // 4 rows tall (~60pt total)
  ws.getRow(sigBodyStart).height = 20;
  ws.getRow(sigBodyStart + 1).height = 14;
  ws.getRow(sigBodyStart + 2).height = 13;
  ws.getRow(sigBodyStart + 3).height = 13;

  // Frame all 4 signature box bodies
  for (const [c1, c2] of sigHeaders) {
    applyRangeStyle(ws, sigBodyStart, c1, sigBodyEnd, c2, {
      fill: WHITE_FILL,
      top: THIN_NAVY_SIDE,
      bottom: THIN_NAVY_SIDE,
      left: THIN_NAVY_SIDE,
      right: THIN_NAVY_SIDE,
    });
  }

  const empSigDate = formatBoxedDate(sheet.employeeSignedAt);
  const supervisor = resolveSupervisorInfo(sheet, options.supervisorNameOverride);
  const remarksBody = extractSummaryRemarks(sheet, options.filterClientId, options.remarksOverride);
  const leaveSummary = `Absent: ${matrix.absentDays}d | Sick Leave: ${matrix.sickLeaveDays}d | LWOP: ${matrix.lwopDays}d | Holiday: ${matrix.holidayDays}d`;

  // Box 1: Employee Signature
  ws.mergeCells(sigBodyStart, 1, sigBodyStart + 1, sigEnd1);
  ws.getCell(sigBodyStart, 1).value = '________________________________________';
  ws.getCell(sigBodyStart, 1).font = { name: 'Arial', size: 7, color: { argb: GRID_BORDER_HEX } };
  ws.getCell(sigBodyStart, 1).alignment = { horizontal: 'center', vertical: 'bottom' };

  if (sigEnd1 > 1) ws.mergeCells(sigBodyStart + 2, 1, sigBodyStart + 2, sigEnd1);
  ws.getCell(sigBodyStart + 2, 1).value = `Name: ${sheet.employeeName || '-'}`;
  ws.getCell(sigBodyStart + 2, 1).font = { name: 'Arial', size: 7.5, color: { argb: BODY_TEXT_HEX } };
  ws.getCell(sigBodyStart + 2, 1).alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };

  if (sigEnd1 > 1) ws.mergeCells(sigBodyStart + 3, 1, sigBodyStart + 3, sigEnd1);
  ws.getCell(sigBodyStart + 3, 1).value = `Date: ${empSigDate}`;
  ws.getCell(sigBodyStart + 3, 1).font = { name: 'Arial', size: 7.5, color: { argb: BODY_TEXT_HEX } };
  ws.getCell(sigBodyStart + 3, 1).alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };

  // Box 2: Remarks
  ws.mergeCells(sigBodyStart, sigEnd1 + 1, sigBodyEnd, sigEnd2);
  const remCell = ws.getCell(sigBodyStart, sigEnd1 + 1);
  remCell.value = remarksBody ? `${leaveSummary}\n\n${remarksBody}` : leaveSummary;
  remCell.font = { name: 'Arial', size: 7.2, color: { argb: BODY_TEXT_HEX } };
  remCell.alignment = { horizontal: 'left', vertical: 'top', wrapText: true, indent: 1 };

  // Box 3: Supervisor Signature
  ws.mergeCells(sigBodyStart, sigEnd2 + 1, sigBodyStart + 1, sigEnd3);
  ws.getCell(sigBodyStart, sigEnd2 + 1).value = '________________________________________';
  ws.getCell(sigBodyStart, sigEnd2 + 1).font = { name: 'Arial', size: 7, color: { argb: GRID_BORDER_HEX } };
  ws.getCell(sigBodyStart, sigEnd2 + 1).alignment = { horizontal: 'center', vertical: 'bottom' };

  if (sigEnd3 > sigEnd2 + 1) ws.mergeCells(sigBodyStart + 2, sigEnd2 + 1, sigBodyStart + 2, sigEnd3);
  ws.getCell(sigBodyStart + 2, sigEnd2 + 1).value = `Name: ${supervisor.name || '________________'}`;
  ws.getCell(sigBodyStart + 2, sigEnd2 + 1).font = { name: 'Arial', size: 7.5, color: { argb: BODY_TEXT_HEX } };
  ws.getCell(sigBodyStart + 2, sigEnd2 + 1).alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };

  if (sigEnd3 > sigEnd2 + 1) ws.mergeCells(sigBodyStart + 3, sigEnd2 + 1, sigBodyStart + 3, sigEnd3);
  ws.getCell(sigBodyStart + 3, sigEnd2 + 1).value = `Date: ${supervisor.date || '________________'}`;
  ws.getCell(sigBodyStart + 3, sigEnd2 + 1).font = { name: 'Arial', size: 7.5, color: { argb: BODY_TEXT_HEX } };
  ws.getCell(sigBodyStart + 3, sigEnd2 + 1).alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };

  // Box 4: Client Approval + Dashed Stamp Box
  if (clientTextEnd >= sigEnd3 + 1) {
    ws.mergeCells(sigBodyStart, sigEnd3 + 1, sigBodyStart + 1, clientTextEnd);
    ws.getCell(sigBodyStart, sigEnd3 + 1).value = '_________________________________';
    ws.getCell(sigBodyStart, sigEnd3 + 1).font = { name: 'Arial', size: 7, color: { argb: GRID_BORDER_HEX } };
    ws.getCell(sigBodyStart, sigEnd3 + 1).alignment = { horizontal: 'center', vertical: 'bottom' };

    if (clientTextEnd > sigEnd3 + 1) ws.mergeCells(sigBodyStart + 2, sigEnd3 + 1, sigBodyStart + 2, clientTextEnd);
    ws.getCell(sigBodyStart + 2, sigEnd3 + 1).value = 'Name: ___________________';
    ws.getCell(sigBodyStart + 2, sigEnd3 + 1).font = { name: 'Arial', size: 7.5, color: { argb: BODY_TEXT_HEX } };
    ws.getCell(sigBodyStart + 2, sigEnd3 + 1).alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };

    if (clientTextEnd > sigEnd3 + 1) ws.mergeCells(sigBodyStart + 3, sigEnd3 + 1, sigBodyStart + 3, clientTextEnd);
    ws.getCell(sigBodyStart + 3, sigEnd3 + 1).value = 'Date: ___________________';
    ws.getCell(sigBodyStart + 3, sigEnd3 + 1).font = { name: 'Arial', size: 7.5, color: { argb: BODY_TEXT_HEX } };
    ws.getCell(sigBodyStart + 3, sigEnd3 + 1).alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  }

  // Dashed CLIENT / STAMP box inside right side of Client Approval
  const stC1 = clientTextEnd + 1;
  const stC2 = totalCols;
  if (stampWidthCols > 0 && stC1 <= stC2 && stC1 > sigEnd3) {
    ws.mergeCells(sigBodyStart, stC1, sigBodyEnd, stC2);
    const stampCell = ws.getCell(sigBodyStart, stC1);
    stampCell.value = 'CLIENT /\nSTAMP';
    stampCell.font = { name: 'Arial', bold: false, size: 7.2, color: { argb: STAMP_HEX } };
    stampCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    applyRangeStyle(ws, sigBodyStart, stC1, sigBodyEnd, stC2, {
      fill: WHITE_FILL,
      top: DASHED_STAMP_SIDE,
      bottom: DASHED_STAMP_SIDE,
      left: DASHED_STAMP_SIDE,
      right: DASHED_STAMP_SIDE,
    });
  }

  // Re-assert crisp navy outer border on Box 4 so dashed stamp sits neatly inside
  applyRangeStyle(ws, sigBodyStart, sigEnd3 + 1, sigBodyEnd, totalCols, {
    top: THIN_NAVY_SIDE,
    bottom: THIN_NAVY_SIDE,
    left: THIN_NAVY_SIDE,
    right: THIN_NAVY_SIDE,
  });

  curRow = sigBodyEnd + 1;
  ws.getRow(curRow).height = 5;
  curRow++;

  // ------------------------------------------------------------------
  // 7) Legal Notes Box (NOTE: + numbered 1..5)
  // ------------------------------------------------------------------
  ws.mergeCells(curRow, 1, curRow, totalCols);
  const noteHdr = ws.getCell(curRow, 1);
  noteHdr.value = 'NOTE:';
  noteHdr.font = { name: 'Arial', bold: true, size: 8, color: { argb: NAVY_HEX } };
  noteHdr.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  ws.getRow(curRow).height = 14;
  applyRangeStyle(ws, curRow, 1, curRow, totalCols, {
    fill: SUBHEADER_FILL,
    top: THIN_NAVY_SIDE,
    bottom: THIN_NAVY_SIDE,
    left: THIN_NAVY_SIDE,
    right: THIN_NAVY_SIDE,
  });
  curRow++;

  for (let i = 0; i < LEGAL_TIMESHEET_NOTES.length; i++) {
    const rowNum = curRow + i;
    ws.getRow(rowNum).height = 12.5;
    const numCell = ws.getCell(rowNum, 1);
    numCell.value = i + 1;
    numCell.font = { name: 'Arial', bold: true, size: 7.5, color: { argb: NAVY_HEX } };
    numCell.alignment = { horizontal: 'center', vertical: 'middle' };
    numCell.fill = WHITE_FILL;
    numCell.border = {
      left: THIN_NAVY_SIDE,
      right: { style: 'thin', color: { argb: GRID_BORDER_HEX } },
      top: { style: 'thin', color: { argb: GRID_BORDER_HEX } },
      bottom: i === LEGAL_TIMESHEET_NOTES.length - 1 ? THIN_NAVY_SIDE : { style: 'thin', color: { argb: GRID_BORDER_HEX } },
    };

    ws.mergeCells(rowNum, 2, rowNum, totalCols);
    const txtCell = ws.getCell(rowNum, 2);
    txtCell.value = LEGAL_TIMESHEET_NOTES[i];
    txtCell.font = { name: 'Arial', size: 7.2, color: { argb: BODY_TEXT_HEX } };
    txtCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1, wrapText: true };
    applyRangeStyle(ws, rowNum, 2, rowNum, totalCols, {
      fill: WHITE_FILL,
      top: { style: 'thin', color: { argb: GRID_BORDER_HEX } },
      bottom: i === LEGAL_TIMESHEET_NOTES.length - 1 ? THIN_NAVY_SIDE : { style: 'thin', color: { argb: GRID_BORDER_HEX } },
      right: THIN_NAVY_SIDE,
    });
  }
}

/**
 * Builds an ExcelJS Workbook containing a single employee's PDF-styled monthly timesheet.
 */
export function buildIndividualTimesheetWorkbook(
  sheet: TimesheetRecord,
  options: IndividualTimesheetExcelOptions = {}
): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = options.companyName || DEFAULT_COMPANY_NAME_EN;
  wb.created = new Date();
  const safeTab = `TS_${String(sheet.empNo || 'Emp').replace(/[:\\/?*[\]]/g, '').slice(0, 12)}_${String(sheet.periodKey || '').slice(0, 7)}`.slice(0, 31);
  const ws = wb.addWorksheet(safeTab || 'Monthly_Timesheet');
  renderIndividualTimesheetExcelSheet(ws, sheet, options);
  return wb;
}
