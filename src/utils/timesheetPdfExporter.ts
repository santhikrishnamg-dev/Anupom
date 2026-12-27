/**
 * Real jsPDF + JSZip Downloader for A1 Individual & A2 Consolidated Monthly Timesheets (Task C).
 *
 * - Generates TRUE downloaded .pdf files using jsPDF (never relies only on window.print).
 * - A4 Landscape (297mm × 210mm) with crisp vector grids, shaded Fridays, dynamic company
 *   name & logo from Company Settings (NO hardcoded logos, names, signatures, or stamps).
 * - Supports:
 *   1. Single Individual PDF (A1)
 *   2. Batch Combined Individual PDF (1 employee per page)
 *   3. ZIP of Separate Individual PDFs (via JSZip)
 *   4. Consolidated Monthly Timesheet PDF (A2 — repeated headers, never splits an employee block)
 * - Reports progress callbacks for large batches.
 * - Names files Client_Project_Period.ext.
 */
import jsPDF from 'jspdf';
import JSZip from 'jszip';
import type { CompanyProfile, Employee } from '../types';
import type { ClientSiteRecord, TimesheetRecord } from '../types/operationsTypes';
import { DEFAULT_COMPANY_NAME_EN } from './companyBrandSync';
import {
  buildConsolidatedTimesheetGroups,
  buildIndividualTimesheetMatrix,
  buildTimesheetExportFilename,
  LEGAL_TIMESHEET_NOTES,
  type ConsolidatedGroupData,
} from './timesheetMatrixBuilder';

export interface PdfExportOptions {
  filterClientId?: string;
  filterSiteId?: string;
  sites?: ClientSiteRecord[];
  showEmployeeSignature?: boolean;
  showSiteSupervisorSignature?: boolean;
  showClientApproval?: boolean;
  showStampBox?: boolean;
  supervisorNameOverride?: string;
  clientApproverNameOverride?: string;
  scopeClientLabel?: string;
  scopeProjectLabel?: string;
  periodLabelForFile?: string;
}

export type BatchProgressCallback = (completed: number, total: number, label: string) => void;

const PAGE_W = 297;
const PAGE_H = 210;
const MARGIN_X = 7;
const MARGIN_Y = 7;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 283mm

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' | null {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return null;
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return 'JPEG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return null;
}

function safeAddImage(doc: jsPDF, dataUrl: string | undefined, x: number, y: number, w: number, h: number): boolean {
  if (!dataUrl) return false;
  const fmt = detectImageFormat(dataUrl);
  if (!fmt) return false;
  try {
    doc.addImage(dataUrl, fmt, x, y, w, h, undefined, 'FAST');
    return true;
  } catch {
    return false;
  }
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function yieldFrame(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

function drawTruncatedText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  options?: { align?: 'left' | 'center' | 'right' }
): void {
  const safe = String(text ?? '');
  if (!safe) return;
  let clipped = safe;
  if (doc.getTextWidth(clipped) > maxWidth) {
    while (clipped.length > 1 && doc.getTextWidth(`${clipped}…`) > maxWidth) {
      clipped = clipped.slice(0, -1);
    }
    clipped = `${clipped}…`;
  }
  doc.text(clipped, x, y, options);
}

/**
 * Draws one A1 Individual Monthly Timesheet onto the current jsPDF A4 landscape page.
 */
function drawIndividualTimesheetPage(
  doc: jsPDF,
  sheet: TimesheetRecord,
  company: CompanyProfile | null | undefined,
  options: PdfExportOptions,
  employee?: Employee | null
): void {
  const matrix = buildIndividualTimesheetMatrix(sheet, {
    filterClientId: options.filterClientId,
    employee,
    sites: options.sites,
  });

  const companyName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const showEmpSig = options.showEmployeeSignature !== false;
  const showSupSig = options.showSiteSupervisorSignature !== false;
  const showCliApp = options.showClientApproval !== false;
  const showStamp = options.showStampBox !== false;

  let y = MARGIN_Y;

  // Outer border frame
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.45);
  doc.rect(MARGIN_X, y, CONTENT_W, PAGE_H - MARGIN_Y * 2);

  // Title banner
  const bannerH = 17;
  doc.setFillColor(248, 250, 252);
  doc.rect(MARGIN_X, y, CONTENT_W, bannerH, 'FD');
  const logoDrawn = safeAddImage(doc, company?.logoUrl, MARGIN_X + 3, y + 2, 16, 13);
  const titleCenterX = MARGIN_X + CONTENT_W / 2;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  drawTruncatedText(doc, companyName.toUpperCase(), titleCenterX, y + 6.5, logoDrawn ? 210 : 250, {
    align: 'center',
  });
  doc.setFontSize(10.5);
  doc.text('Employee Monthly Time Sheet', titleCenterX, y + 12, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  const subParts = [
    company?.crNumber ? `CR: ${company.crNumber}` : '',
    company?.phone ? `Tel: ${company.phone}` : '',
    company?.email || '',
  ].filter(Boolean);
  if (subParts.length > 0) {
    drawTruncatedText(doc, subParts.join('  |  '), titleCenterX, y + 15.5, 220, { align: 'center' });
  }

  y += bannerH;

  // Metadata Grid Row 1: Client | Project | Location | Period
  const drawCell = (
    cx: number,
    cy: number,
    cw: number,
    ch: number,
    label: string,
    val: string,
    isDarkLabel = false
  ) => {
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.2);
    if (isDarkLabel) {
      doc.setFillColor(241, 245, 249);
      doc.rect(cx, cy, cw, ch, 'FD');
    } else {
      doc.rect(cx, cy, cw, ch);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label.toUpperCase(), cx + 1.5, cy + 3);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(15, 23, 42);
    drawTruncatedText(doc, val || '-', cx + 1.5, cy + ch - 2, cw - 3);
  };

  const r1H = 9.5;
  const cW1 = CONTENT_W * 0.28;
  const cW2 = CONTENT_W * 0.28;
  const cW3 = CONTENT_W * 0.20;
  const cW4 = CONTENT_W - cW1 - cW2 - cW3;
  drawCell(MARGIN_X, y, cW1, r1H, 'Client', matrix.clientName, true);
  drawCell(MARGIN_X + cW1, y, cW2, r1H, 'Project / Site', matrix.projectName, true);
  drawCell(MARGIN_X + cW1 + cW2, y, cW3, r1H, 'Location', matrix.location, true);
  drawCell(MARGIN_X + cW1 + cW2 + cW3, y, cW4, r1H, 'Period', matrix.periodDisplay, true);
  y += r1H;

  // Metadata Grid Row 2: Employee No | Name | QID | Department | Designation
  const r2H = 9.5;
  const d1 = CONTENT_W * 0.11;
  const d2 = CONTENT_W * 0.29;
  const d3 = CONTENT_W * 0.18;
  const d4 = CONTENT_W * 0.20;
  const d5 = CONTENT_W - d1 - d2 - d3 - d4;
  drawCell(MARGIN_X, y, d1, r2H, 'Employee No', sheet.empNo);
  drawCell(MARGIN_X + d1, y, d2, r2H, 'Name of Employee', sheet.employeeName);
  drawCell(MARGIN_X + d1 + d2, y, d3, r2H, 'QID Number', sheet.qid || '-');
  drawCell(MARGIN_X + d1 + d2 + d3, y, d4, r2H, 'Department', matrix.department);
  drawCell(MARGIN_X + d1 + d2 + d3 + d4, y, d5, r2H, 'Designation', matrix.designation);
  y += r2H + 2;

  // Horizontal Matrix Table
  const nDays = Math.max(1, matrix.dateColumns.length);
  const typeColW = 30;
  const totalColW = 16;
  const dayColW = (CONTENT_W - typeColW - totalColW) / nDays;
  const headerH = 10;
  const rowH = matrix.hasNightOt ? 7.6 : 8.4;

  // Header Row
  doc.setFillColor(15, 23, 42);
  doc.setTextColor(255, 255, 255);
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.2);
  doc.rect(MARGIN_X, y, typeColW, headerH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.text('Type Hours', MARGIN_X + typeColW / 2, y + 6, { align: 'center' });

  matrix.dateColumns.forEach((col, i) => {
    const cx = MARGIN_X + typeColW + i * dayColW;
    if (col.isFriday) {
      doc.setFillColor(148, 163, 184); // Shaded Friday header
      doc.setTextColor(15, 23, 42);
    } else {
      doc.setFillColor(15, 23, 42);
      doc.setTextColor(255, 255, 255);
    }
    doc.rect(cx, y, dayColW, headerH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.7);
    doc.text(String(col.dayNum), cx + dayColW / 2, y + 3.8, { align: 'center' });
    doc.setFontSize(4.4);
    doc.text(col.dayShort.slice(0, 3), cx + dayColW / 2, y + 7.6, { align: 'center' });
  });

  const totX = MARGIN_X + typeColW + nDays * dayColW;
  doc.setFillColor(15, 23, 42);
  doc.setTextColor(255, 255, 255);
  doc.rect(totX, y, totalColW, headerH, 'FD');
  doc.setFontSize(6.2);
  doc.text('TOTAL', totX + totalColW / 2, y + 6, { align: 'center' });

  y += headerH;

  // Body Rows
  for (const row of matrix.rows) {
    const isTotal = row.key === 'total';
    doc.setFillColor(isTotal ? 226 : 255, isTotal ? 232 : 255, isTotal ? 240 : 255);
    doc.rect(MARGIN_X, y, typeColW, rowH, 'FD');
    doc.setFont('helvetica', isTotal ? 'bold' : 'normal');
    doc.setFontSize(isTotal ? 6.6 : 6.1);
    doc.setTextColor(15, 23, 42);
    doc.text(row.label, MARGIN_X + 1.8, y + rowH / 2 + 1.8);

    matrix.dateColumns.forEach((col, i) => {
      const cx = MARGIN_X + typeColW + i * dayColW;
      if (isTotal) {
        doc.setFillColor(col.isFriday ? 203 : 226, col.isFriday ? 213 : 232, col.isFriday ? 225 : 240);
      } else if (col.isFriday) {
        doc.setFillColor(203, 213, 225); // Clearly shaded Friday column
      } else {
        doc.setFillColor(255, 255, 255);
      }
      doc.rect(cx, y, dayColW, rowH, 'FD');
      const val = row.cells[i] || '';
      if (val) {
        doc.setFont('helvetica', isTotal || val === 'A' ? 'bold' : 'normal');
        doc.setFontSize(val.length > 3 ? 4.4 : 5.3);
        doc.setTextColor(val === 'A' ? 185 : 15, val === 'A' ? 28 : 23, val === 'A' ? 28 : 42);
        doc.text(val, cx + dayColW / 2, y + rowH / 2 + 1.6, { align: 'center' });
      }
    });

    doc.setFillColor(isTotal ? 15 : 248, isTotal ? 23 : 250, isTotal ? 42 : 252);
    doc.rect(totX, y, totalColW, rowH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isTotal ? 6.7 : 6.0);
    doc.setTextColor(isTotal ? 255 : 15, isTotal ? 255 : 23, isTotal ? 255 : 42);
    doc.text(row.totalValue, totX + totalColW - 1.5, y + rowH / 2 + 1.8, { align: 'right' });

    y += rowH;
  }

  // Summary Strip: Regular Hours | Total OT | Total
  y += 2;
  const sumH = 10;
  const sumBoxW = CONTENT_W / 3;
  const drawSumBox = (bx: number, label: string, val: string, dark = false) => {
    doc.setFillColor(dark ? 15 : 248, dark ? 23 : 250, dark ? 42 : 252);
    doc.setDrawColor(100, 116, 139);
    doc.rect(bx, y, sumBoxW, sumH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(dark ? 203 : 71, dark ? 213 : 85, dark ? 225 : 105);
    doc.text(label.toUpperCase(), bx + 3, y + 3.8);
    doc.setFontSize(9.5);
    doc.setTextColor(dark ? 251 : 15, dark ? 191 : 23, dark ? 36 : 42);
    doc.text(`${val} hrs`, bx + sumBoxW - 3, y + 7.2, { align: 'right' });
  };
  drawSumBox(MARGIN_X, 'Regular Hours', matrix.regularTotal.toFixed(2));
  drawSumBox(MARGIN_X + sumBoxW, 'Total OT', matrix.totalOt.toFixed(2));
  drawSumBox(MARGIN_X + sumBoxW * 2, 'Total Hours', matrix.grandTotal.toFixed(2), true);
  y += sumH + 2.5;

  // Signature & Approval Row: Employee Signature | Remarks | Supervisor Signature | Client Approval
  const sigH = 29;
  const blocks: Array<{ kind: 'emp' | 'remarks' | 'sup' | 'client'; w: number }> = [];
  if (showEmpSig) blocks.push({ kind: 'emp', w: 0.21 });
  blocks.push({ kind: 'remarks', w: 0.25 });
  if (showSupSig) blocks.push({ kind: 'sup', w: 0.22 });
  if (showCliApp) blocks.push({ kind: 'client', w: showStamp ? 0.32 : 0.24 });

  const totalWeight = blocks.reduce((s, b) => s + b.w, 0);
  let sx = MARGIN_X;
  const clientApproval = options.filterClientId ? sheet.clientApprovals?.[options.filterClientId] : undefined;
  const supName = (options.supervisorNameOverride || '').trim() || sheet.supervisorApprovedBy || '';
  const supDate = sheet.supervisorApprovedAt ? sheet.supervisorApprovedAt.slice(0, 10) : '';
  const cliName =
    (options.clientApproverNameOverride || '').trim() ||
    clientApproval?.signatoryName ||
    clientApproval?.approvedBy ||
    sheet.contractorApprovedBy ||
    '';
  const cliDate =
    clientApproval?.approvalDate ||
    (clientApproval?.approvedAt ? clientApproval.approvedAt.slice(0, 10) : '') ||
    (sheet.contractorApprovedAt ? sheet.contractorApprovedAt.slice(0, 10) : '');

  for (const b of blocks) {
    const bw = (CONTENT_W * b.w) / totalWeight;
    doc.setDrawColor(100, 116, 139);
    doc.setFillColor(255, 255, 255);
    doc.rect(sx, y, bw, sigH);
    doc.setFillColor(241, 245, 249);
    doc.rect(sx, y, bw, 5.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(15, 23, 42);

    if (b.kind === 'emp') {
      doc.text('EMPLOYEE SIGNATURE', sx + bw / 2, y + 3.8, { align: 'center' });
      safeAddImage(doc, sheet.employeeSignatureDataUrl, sx + 6, y + 7, bw - 12, 10);
      doc.line(sx + 4, y + 19, sx + bw - 4, y + 19);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.7);
      drawTruncatedText(doc, `Name: ${sheet.employeeSignedBy || sheet.employeeName}`, sx + 3, y + 23, bw - 6);
      doc.text(`Date: ${sheet.employeeSignedAt ? sheet.employeeSignedAt.slice(0, 10) : '____________'}`, sx + 3, y + 26.8);
    } else if (b.kind === 'remarks') {
      doc.text('REMARKS', sx + bw / 2, y + 3.8, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.6);
      doc.setTextColor(71, 85, 105);
      const summaryLine = `Absent: ${matrix.absentDays}d | Sick Leave: ${matrix.sickLeaveDays}d | LWOP: ${matrix.lwopDays}d | Holiday: ${matrix.holidayDays}d`;
      drawTruncatedText(doc, summaryLine, sx + 2.5, y + 10, bw - 5);
      const userRemarks = sheet.lines
        .map(l => l.remarks)
        .filter((r): r is string => Boolean(r && !r.startsWith('Shift:')))
        .slice(0, 3)
        .join('; ');
      if (userRemarks) {
        const wrapped = doc.splitTextToSize(userRemarks, bw - 5).slice(0, 3);
        doc.text(wrapped, sx + 2.5, y + 15);
      }
    } else if (b.kind === 'sup') {
      doc.text('SUPERVISOR SIGNATURE', sx + bw / 2, y + 3.8, { align: 'center' });
      safeAddImage(doc, sheet.supervisorSignatureDataUrl, sx + 6, y + 7, bw - 12, 10);
      doc.line(sx + 4, y + 19, sx + bw - 4, y + 19);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.7);
      drawTruncatedText(doc, `Name: ${supName || '__________________'}`, sx + 3, y + 23, bw - 6);
      doc.text(`Date: ${supDate || '____________'}`, sx + 3, y + 26.8);
    } else {
      doc.text('CLIENT APPROVAL', sx + bw / 2, y + 3.8, { align: 'center' });
      const leftW = showStamp ? bw - 22 : bw;
      safeAddImage(doc, sheet.contractorSignatureDataUrl, sx + 4, y + 7, Math.max(18, leftW - 8), 10);
      doc.line(sx + 3, y + 19, sx + leftW - 3, y + 19);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.6);
      drawTruncatedText(doc, `Name: ${cliName || '________________'}`, sx + 2.5, y + 23, leftW - 5);
      doc.text(`Date: ${cliDate || '____________'}`, sx + 2.5, y + 26.8);
      if (showStamp) {
        doc.setLineDashPattern([1, 1], 0);
        doc.setDrawColor(100, 116, 139);
        doc.rect(sx + leftW + 1, y + 7, 19, 20);
        doc.setLineDashPattern([], 0);
        doc.setFontSize(5);
        doc.setTextColor(100, 116, 139);
        doc.text('CLIENT /', sx + leftW + 10.5, y + 15.5, { align: 'center' });
        doc.text('STAMP', sx + leftW + 10.5, y + 18.5, { align: 'center' });
      }
    }
    sx += bw;
  }

  y += sigH + 2.5;

  // Numbered Legal Note Block (5 points, matching A1 layout)
  const noteHeaderH = 4.6;
  const noteLineH = 4.0;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(100, 116, 139);
  doc.rect(MARGIN_X, y, CONTENT_W, noteHeaderH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(15, 23, 42);
  doc.text('NOTE:', MARGIN_X + 2, y + 3.3);
  y += noteHeaderH;

  LEGAL_TIMESHEET_NOTES.forEach((txt, idx) => {
    doc.setDrawColor(203, 213, 225);
    doc.rect(MARGIN_X, y, 8, noteLineH);
    doc.rect(MARGIN_X + 8, y, CONTENT_W - 8, noteLineH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.7);
    doc.setTextColor(15, 23, 42);
    doc.text(String(idx + 1), MARGIN_X + 4, y + 2.8, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    drawTruncatedText(doc, txt, MARGIN_X + 10, y + 2.8, CONTENT_W - 12);
    y += noteLineH;
  });
}

/**
 * Draws the repeating header for a Consolidated Monthly Timesheet (Task A2).
 */
function drawConsolidatedHeader(
  doc: jsPDF,
  group: ConsolidatedGroupData,
  company: CompanyProfile | null | undefined,
  pageIndexInGroup: number
): number {
  const companyName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  let y = MARGIN_Y;

  // Top Title Banner with company name + logo right
  const bannerH = 14;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.setFillColor(248, 250, 252);
  doc.rect(MARGIN_X, y, CONTENT_W, bannerH, 'FD');

  const logoW = 18;
  const logoDrawn = safeAddImage(doc, company?.logoUrl, MARGIN_X + CONTENT_W - logoW - 2, y + 1.5, logoW - 1, 11);
  const centerX = MARGIN_X + (logoDrawn ? CONTENT_W - logoW : CONTENT_W) / 2;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  drawTruncatedText(doc, companyName.toUpperCase(), centerX, y + 5.8, CONTENT_W - (logoDrawn ? 30 : 12), {
    align: 'center',
  });
  doc.setFontSize(9);
  doc.text('Employee Monthly Time Sheet — Consolidated', centerX, y + 11, { align: 'center' });
  y += bannerH;

  // Meta Bar: Project | Job | Contract/PO Reference | Month
  const metaH = 8.5;
  const m1 = CONTENT_W * 0.30;
  const m2 = CONTENT_W * 0.25;
  const m3 = CONTENT_W * 0.25;
  const m4 = CONTENT_W - m1 - m2 - m3;

  const drawMeta = (mx: number, mw: number, label: string, val: string) => {
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.2);
    doc.rect(mx, y, mw, metaH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.4);
    doc.setTextColor(71, 85, 105);
    doc.text(`${label}:`, mx + 1.5, y + 3.2);
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    drawTruncatedText(doc, val || '-', mx + 1.5, y + 6.9, mw - 3);
  };
  drawMeta(MARGIN_X, m1, 'PROJECT', group.projectName);
  drawMeta(MARGIN_X + m1, m2, 'JOB', group.job || '-');
  drawMeta(MARGIN_X + m1 + m2, m3, 'CONTRACT / PO REF', group.contractPoRef || '-');
  drawMeta(MARGIN_X + m1 + m2 + m3, m4, `MONTH${pageIndexInGroup > 0 ? ' (CONT.)' : ''}`, group.monthLabel);
  y += metaH;

  // Table Column Header
  const nameW = 40;
  const desigW = 24;
  const typeW = 10;
  const totalW = 14;
  const nDays = Math.max(1, group.dateColumns.length);
  const dayW = (CONTENT_W - nameW - desigW - typeW - totalW) / nDays;
  const thH = 9.5;

  doc.setFillColor(15, 23, 42);
  doc.setTextColor(255, 255, 255);
  doc.rect(MARGIN_X, y, nameW, thH, 'FD');
  doc.rect(MARGIN_X + nameW, y, desigW, thH, 'FD');
  doc.rect(MARGIN_X + nameW + desigW, y, typeW, thH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.text('Name of Employee', MARGIN_X + nameW / 2, y + 5.8, { align: 'center' });
  doc.text('Designation', MARGIN_X + nameW + desigW / 2, y + 5.8, { align: 'center' });
  doc.text('Hours', MARGIN_X + nameW + desigW + typeW / 2, y + 5.8, { align: 'center' });

  group.dateColumns.forEach((col, i) => {
    const cx = MARGIN_X + nameW + desigW + typeW + i * dayW;
    if (col.isFriday) {
      doc.setFillColor(148, 163, 184);
      doc.setTextColor(15, 23, 42);
    } else {
      doc.setFillColor(15, 23, 42);
      doc.setTextColor(255, 255, 255);
    }
    doc.rect(cx, y, dayW, thH, 'FD');
    doc.setFontSize(5.4);
    doc.text(String(col.dayNum), cx + dayW / 2, y + 3.6, { align: 'center' });
    doc.setFontSize(4.2);
    doc.text(col.dayShort.slice(0, 3), cx + dayW / 2, y + 7.4, { align: 'center' });
  });

  const totX = MARGIN_X + nameW + desigW + typeW + nDays * dayW;
  doc.setFillColor(15, 23, 42);
  doc.setTextColor(255, 255, 255);
  doc.rect(totX, y, totalW, thH, 'FD');
  doc.setFontSize(6);
  doc.text('TOTAL', totX + totalW / 2, y + 5.8, { align: 'center' });

  return y + thH;
}

/**
 * Draws one or more A2 Consolidated Monthly Timesheet groups across pages,
 * repeating headers on every page and NEVER splitting an employee block across pages.
 */
function drawConsolidatedGroups(
  doc: jsPDF,
  groups: ConsolidatedGroupData[],
  company: CompanyProfile | null | undefined,
  onProgress?: BatchProgressCallback
): void {
  const companyName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const nameW = 40;
  const desigW = 24;
  const typeW = 10;
  const totalW = 14;
  const rowH = 4.6;
  const bottomLimit = PAGE_H - MARGIN_Y - 2;
  const footerReserve = 50; // space needed for grand totals + remarks + dual signatures

  groups.forEach((group, gIdx) => {
    if (gIdx > 0) doc.addPage('a4', 'landscape');
    onProgress?.(gIdx + 1, groups.length, `${group.clientName} — ${group.projectName}`);

    const nDays = Math.max(1, group.dateColumns.length);
    const dayW = (CONTENT_W - nameW - desigW - typeW - totalW) / nDays;

    let pageInGroup = 0;
    let y = drawConsolidatedHeader(doc, group, company, pageInGroup);

    for (const emp of group.employees) {
      const blockH = emp.rows.length * rowH;
      // Never split an employee across pages!
      if (y + blockH > bottomLimit) {
        doc.addPage('a4', 'landscape');
        pageInGroup += 1;
        y = drawConsolidatedHeader(doc, group, company, pageInGroup);
      }

      // Draw merged Name & Designation cells
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.2);
      doc.setFillColor(255, 255, 255);
      doc.rect(MARGIN_X, y, nameW, blockH, 'FD');
      doc.rect(MARGIN_X + nameW, y, desigW, blockH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(15, 23, 42);
      drawTruncatedText(doc, `${emp.employeeName}`, MARGIN_X + 1.5, y + blockH / 2 + 1.2, nameW - 3);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(71, 85, 105);
      drawTruncatedText(doc, emp.designation, MARGIN_X + nameW + 1.5, y + blockH / 2 + 1.2, desigW - 3);

      emp.rows.forEach((r, rIdx) => {
        const ry = y + rIdx * rowH;
        doc.setFillColor(248, 250, 252);
        doc.rect(MARGIN_X + nameW + desigW, ry, typeW, rowH, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.1);
        doc.setTextColor(15, 23, 42);
        doc.text(r.code, MARGIN_X + nameW + desigW + typeW / 2, ry + 3.2, { align: 'center' });

        group.dateColumns.forEach((col, cIdx) => {
          const cx = MARGIN_X + nameW + desigW + typeW + cIdx * dayW;
          doc.setFillColor(col.isFriday ? 203 : 255, col.isFriday ? 213 : 255, col.isFriday ? 225 : 255);
          doc.rect(cx, ry, dayW, rowH, 'FD');
          const val = r.cells[cIdx] || '';
          if (val) {
            doc.setFont('helvetica', val === 'A' ? 'bold' : 'normal');
            doc.setFontSize(val === 'H-DAY' ? 3.5 : val.length > 3 ? 4.0 : 4.8);
            doc.setTextColor(val === 'A' ? 185 : val === 'H-DAY' ? 146 : 15, val === 'A' ? 28 : val === 'H-DAY' ? 64 : 23, val === 'A' ? 28 : val === 'H-DAY' ? 14 : 42);
            doc.text(val, cx + dayW / 2, ry + 3.2, { align: 'center' });
          }
        });

        const totX = MARGIN_X + nameW + desigW + typeW + nDays * dayW;
        doc.setFillColor(248, 250, 252);
        doc.rect(totX, ry, totalW, rowH, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.4);
        doc.setTextColor(15, 23, 42);
        doc.text(r.total > 0 ? (Number.isInteger(r.total) ? String(r.total) : r.total.toFixed(2)) : '0', totX + totalW - 1.2, ry + 3.2, {
          align: 'right',
        });
      });

      y += blockH;
    }

    // Grand Totals + Remarks + Dual Signature Blocks (move to new page if not enough space)
    if (y + footerReserve > bottomLimit) {
      doc.addPage('a4', 'landscape');
      pageInGroup += 1;
      y = drawConsolidatedHeader(doc, group, company, pageInGroup);
    }

    const totalTypes: Array<'NH' | 'OT' | 'H.OT' | 'FOT' | 'N.OT'> = group.hasNightOt
      ? ['NH', 'OT', 'H.OT', 'FOT', 'N.OT']
      : ['NH', 'OT', 'H.OT', 'FOT'];
    const totalsBoxH = totalTypes.length * 4.8;
    const labelSpanW = CONTENT_W - typeW - totalW;

    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(15, 23, 42);
    doc.rect(MARGIN_X, y, labelSpanW, totalsBoxH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('TOTAL', MARGIN_X + labelSpanW - 6, y + totalsBoxH / 2 + 2.2, { align: 'right' });

    totalTypes.forEach((code, idx) => {
      const ry = y + idx * 4.8;
      doc.setFillColor(226, 232, 240);
      doc.rect(MARGIN_X + labelSpanW, ry, typeW, 4.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.4);
      doc.setTextColor(15, 23, 42);
      doc.text(code, MARGIN_X + labelSpanW + typeW / 2, ry + 3.3, { align: 'center' });

      doc.setFillColor(255, 255, 255);
      doc.rect(MARGIN_X + labelSpanW + typeW, ry, totalW, 4.8, 'FD');
      const val = group.grandTotals[code];
      doc.setFontSize(5.8);
      doc.text(val.toFixed(2), MARGIN_X + CONTENT_W - 1.2, ry + 3.3, { align: 'right' });
    });

    y += totalsBoxH + 2;

    // Remarks & Supervisor Signature row
    const remH = 10;
    const remW = CONTENT_W * 0.65;
    doc.setDrawColor(100, 116, 139);
    doc.rect(MARGIN_X, y, remW, remH);
    doc.rect(MARGIN_X + remW, y, CONTENT_W - remW, remH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(15, 23, 42);
    doc.text('REMARKS:', MARGIN_X + 2, y + 3.8);
    doc.text('Supervisor Signature:', MARGIN_X + remW + 2, y + 3.8);
    doc.line(MARGIN_X + remW + 30, y + 7.8, MARGIN_X + CONTENT_W - 4, y + 7.8);
    y += remH + 2;

    // Dual Signature Blocks: Our Company | Client
    const dualH = 19;
    const halfW = CONTENT_W / 2;
    const drawDualBlock = (bx: number, heading: string) => {
      doc.setDrawColor(100, 116, 139);
      doc.rect(bx, y, halfW, dualH);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(15, 23, 42);
      drawTruncatedText(doc, heading, bx + 3, y + 4.5, halfW - 6);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.8);
      doc.text('NAME / DESIGNATION: _______________________________', bx + 3, y + 9.2);
      doc.text('DATE: __________________', bx + 3, y + 13.3);
      doc.text('SIGNATURE & STAMP: ______________________________', bx + 3, y + 17.2);
    };
    drawDualBlock(MARGIN_X, companyName.toUpperCase());
    drawDualBlock(MARGIN_X + halfW, (group.clientName || 'CLIENT').toUpperCase());
  });
}

/**
 * Downloads ONE combined PDF containing all Individual Monthly Timesheets (1 per A4 landscape page).
 */
export async function downloadIndividualTimesheetsPdf(
  sheets: TimesheetRecord[],
  company: CompanyProfile | null | undefined,
  options: PdfExportOptions = {},
  employeesById?: Map<string, Employee>,
  onProgress?: BatchProgressCallback
): Promise<string | null> {
  if (!sheets || sheets.length === 0) return null;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });

  for (let i = 0; i < sheets.length; i++) {
    const s = sheets[i];
    if (i > 0) doc.addPage('a4', 'landscape');
    onProgress?.(i + 1, sheets.length, `#${s.empNo} ${s.employeeName}`);
    drawIndividualTimesheetPage(doc, s, company, options, employeesById?.get(s.employeeId));
    if (i % 5 === 4) await yieldFrame();
  }

  const first = sheets[0];
  const filename = buildTimesheetExportFilename(
    options.scopeClientLabel || first.primaryClientName || 'AllClients',
    options.scopeProjectLabel || (sheets.length === 1 ? first.primarySiteName || first.empNo : 'Batch'),
    options.periodLabelForFile || first.periodKey,
    'pdf'
  );
  triggerBlobDownload(doc.output('blob'), filename);
  return filename;
}

/**
 * Downloads a ZIP archive containing one separate A4 landscape PDF per employee.
 */
export async function downloadIndividualTimesheetsZip(
  sheets: TimesheetRecord[],
  company: CompanyProfile | null | undefined,
  options: PdfExportOptions = {},
  employeesById?: Map<string, Employee>,
  onProgress?: BatchProgressCallback
): Promise<string | null> {
  if (!sheets || sheets.length === 0) return null;
  const zip = new JSZip();

  for (let i = 0; i < sheets.length; i++) {
    const s = sheets[i];
    onProgress?.(i + 1, sheets.length, `Packing #${s.empNo} ${s.employeeName}`);
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
    drawIndividualTimesheetPage(doc, s, company, options, employeesById?.get(s.employeeId));
    const pdfName = buildTimesheetExportFilename(
      s.primaryClientName || options.scopeClientLabel || 'Client',
      s.primarySiteName || options.scopeProjectLabel || 'Project',
      s.periodKey,
      'pdf',
      `${s.empNo}_${s.employeeName}`
    );
    zip.file(pdfName, doc.output('arraybuffer'));
    if (i % 3 === 2) await yieldFrame();
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const first = sheets[0];
  const zipName = buildTimesheetExportFilename(
    options.scopeClientLabel || first.primaryClientName || 'AllClients',
    options.scopeProjectLabel || 'Batch_PDFs',
    options.periodLabelForFile || first.periodKey,
    'zip'
  );
  triggerBlobDownload(blob, zipName);
  return zipName;
}

/**
 * Downloads A2 Consolidated Monthly Timesheet PDF grouped by client + project/site.
 */
export async function downloadConsolidatedTimesheetPdf(
  sheets: TimesheetRecord[],
  company: CompanyProfile | null | undefined,
  options: PdfExportOptions = {},
  employeesById?: Map<string, Employee>,
  onProgress?: BatchProgressCallback
): Promise<string | null> {
  const groups = buildConsolidatedTimesheetGroups({
    sheets,
    sites: options.sites,
    employeesById,
    filterClientId: options.filterClientId,
    filterSiteId: options.filterSiteId,
  });
  if (groups.length === 0) return null;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  drawConsolidatedGroups(doc, groups, company, onProgress);

  const first = groups[0];
  const filename = buildTimesheetExportFilename(
    options.scopeClientLabel || first.clientName,
    options.scopeProjectLabel || (groups.length === 1 ? first.projectName : 'Consolidated'),
    options.periodLabelForFile || first.periodKey,
    'pdf',
    'Consolidated'
  );
  triggerBlobDownload(doc.output('blob'), filename);
  return filename;
}
