import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { COMPANY_LOGO_DATA_URL, COMPANY_LOGO_URL } from '../components/companyLogoData';
import { buildCompanyHeaderDetails } from '../components/OfficialLetterHead';
import {
  AccActor,
  AccSettings,
  formatDDMMYYYY,
  PrintableReportColumn,
  PrintableReportDocument,
  PrintableReportRow,
} from '../services/accounting';
import { ApprovalWorkflowConfig, CompanyProfile } from '../types';
import { escapeHtml, getQatarTodayISO, sanitizeCsvCell } from './qatarDateMoney';
import { downloadBlobFile, printHtmlViaIframe } from './printIframe';

export interface AccReportSignOffs {
  preparedByName: string;
  preparedByRole: string;
  reviewedByName: string;
  reviewedByRole: string;
  approvedByName: string;
  approvedByRole: string;
}

export function resolveAccountingSignOffs(params: {
  actor: AccActor;
  settings: AccSettings;
  workflowConfigs?: ApprovalWorkflowConfig[];
}): AccReportSignOffs {
  const { actor, settings, workflowConfigs = [] } = params;
  const reviewer =
    settings.approvers?.periodCloseController ||
    settings.approvers?.journalChecker ||
    null;
  const approver =
    settings.approvers?.periodCloseGmSignOff ||
    settings.approvers?.journalGmApprover ||
    settings.approvers?.paymentApprover ||
    null;

  const accWfs = workflowConfigs
    .filter(
      w =>
        w.enabled &&
        w.active &&
        (String(w.moduleKey || '').toLowerCase().includes('account') ||
          String(w.moduleKey || '').toLowerCase().includes('journal'))
    )
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  const wfFirst = accWfs[0];
  const wfLast = accWfs.length > 0 ? accWfs[accWfs.length - 1] : undefined;

  return {
    preparedByName: actor.userName || 'Accounts Officer',
    preparedByRole: actor.role || 'Prepared By',
    reviewedByName:
      reviewer?.name || wfFirst?.approver?.name || 'Financial Controller / Checker',
    reviewedByRole:
      reviewer?.designation || wfFirst?.roleTitle || 'Reviewed By',
    approvedByName:
      approver?.name || wfLast?.approver?.name || 'General Manager / Director',
    approvedByRole:
      approver?.designation || wfLast?.roleTitle || 'Approved By',
  };
}

function getHeaderContext(company?: CompanyProfile | null) {
  const details = buildCompanyHeaderDetails({
    companyName: company?.name,
    companyNameArabic: company?.nameArabic,
    companyCrNumber: company?.crNumber,
    companyTaxNumber: company?.taxNumber,
    companyAddress: company?.address,
    companyCity: company?.city,
    companyCountry: company?.country,
    companyPhone: company?.phone,
    companyEmail: company?.email,
    companyWebsite: company?.website,
    companyPobox: company?.pobox,
    logoUrl: company?.logo || company?.logoUrl,
  });
  const taxCard = company?.taxNumber?.trim() || '';
  const iban = company?.iban?.trim() || '';
  return {
    ...details,
    taxCard,
    iban,
  };
}

export function formatReportCellText(
  raw: string | number | null | undefined,
  col: PrintableReportColumn
): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (col.format === 'currency' && typeof raw === 'number') {
    const abs = Math.abs(raw).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return raw < 0 ? `(${abs})` : abs;
  }
  if (col.format === 'percent' && typeof raw === 'number') {
    return `${raw.toFixed(2)}%`;
  }
  if (col.format === 'number' && typeof raw === 'number') {
    return raw.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  return String(raw);
}

// ============================================================================
// 1. PRINT VIA OFFICIAL LETTERHEAD IFRAME (BILINGUAL + RTL + SIGN-OFF FOOTER)
// ============================================================================

function buildReportBodyHtml(
  doc: PrintableReportDocument,
  company: CompanyProfile | null | undefined,
  signoffs: AccReportSignOffs
): string {
  const hdr = getHeaderContext(company);
  const generatedDDMM = formatDDMMYYYY(getQatarTodayISO());

  const summaryHtml =
    doc.summaryCards && doc.summaryCards.length > 0
      ? `<div class="summary-strip">${doc.summaryCards
          .map(
            s =>
              `<div class="summary-box"><div class="summary-lbl">${escapeHtml(s.label)}</div><div class="summary-val">${escapeHtml(
                s.value
              )}</div></div>`
          )
          .join('')}</div>`
      : '';

  const theadHtml = `<tr>${doc.columns
    .map(
      c =>
        `<th style="text-align:${c.align || 'left'};"${c.isArabicColumn ? ' dir="rtl"' : ''}>${escapeHtml(
          c.label
        )}</th>`
    )
    .join('')}</tr>`;

  const tbodyHtml = doc.rows
    .map((r: PrintableReportRow) => {
      const rowCls =
        r.rowType === 'section'
          ? 'row-section'
          : r.rowType === 'subtotal'
          ? 'row-subtotal'
          : r.rowType === 'total'
          ? 'row-total'
          : r.rowType === 'note'
          ? 'row-note'
          : 'row-item';

      const tds = doc.columns
        .map((c, idx) => {
          const val = formatReportCellText(r.cells[c.key], c);
          const padLeft = idx === 1 && r.indent ? `padding-left:${8 + r.indent * 14}px;` : '';
          const alignStyle = `text-align:${c.isArabicColumn ? 'right' : c.align || 'left'};`;
          const rtlAttr = c.isArabicColumn ? ' dir="rtl"' : '';
          return `<td style="${alignStyle}${padLeft}"${rtlAttr}>${escapeHtml(val)}</td>`;
        })
        .join('');
      return `<tr class="${rowCls}">${tds}</tr>`;
    })
    .join('');

  const notesHtml =
    doc.notes && doc.notes.length > 0
      ? `<div class="report-notes">${doc.notes
          .map(n => `<div>• ${escapeHtml(n)}</div>`)
          .join('')}</div>`
      : '';

  return `
    <div class="lh-frame">
      <table class="lh-header-table" dir="ltr">
        <tr>
          <td class="lh-header-logo">
            <img src="${hdr.logo}" alt="${escapeHtml(hdr.name)}" onerror="this.style.display='none'" />
          </td>
          <td class="lh-header-center">
            <div class="company-title">${escapeHtml(hdr.name)}</div>
            ${hdr.nameArabic ? `<div class="company-title-ar" dir="rtl">${escapeHtml(hdr.nameArabic)}</div>` : ''}
            <div class="company-address">
              ${escapeHtml(hdr.crAndAddressLine)}${hdr.taxCard ? ` &nbsp;•&nbsp; Tax Card: ${escapeHtml(hdr.taxCard)}` : ''}
            </div>
            ${hdr.contactLine ? `<div class="company-contact">${escapeHtml(hdr.contactLine)}</div>` : ''}
          </td>
          <td class="lh-header-meta">
            <div><strong>Date:</strong> ${escapeHtml(generatedDDMM)}</div>
            <div><strong>Currency:</strong> QAR</div>
          </td>
        </tr>
      </table>
      <div class="lh-divider"></div>

      <div class="lh-body">
        <div class="title-band">
          <div>
            <div class="rep-title-en">${escapeHtml(doc.titleEn)}</div>
            <div class="rep-sub">${escapeHtml(doc.subtitle)}</div>
          </div>
          ${doc.titleAr ? `<div class="rep-title-ar" dir="rtl">${escapeHtml(doc.titleAr)}</div>` : ''}
        </div>

        <div class="filter-bar">
          <span><strong>Filters:</strong> ${escapeHtml(doc.filterSummary)}</span>
          ${doc.comparativeLabel ? `<span><strong>Comparative:</strong> ${escapeHtml(doc.comparativeLabel)}</span>` : ''}
        </div>

        ${summaryHtml}

        <table class="rep-table">
          <thead>${theadHtml}</thead>
          <tbody>${tbodyHtml}</tbody>
        </table>

        ${notesHtml}

        <div class="signoff-grid">
          <div class="signoff-box">
            <div class="signoff-head">PREPARED BY</div>
            <div class="signoff-line"></div>
            <div class="signoff-name">${escapeHtml(signoffs.preparedByName)}</div>
            <div class="signoff-role">${escapeHtml(signoffs.preparedByRole)}</div>
          </div>
          <div class="signoff-box">
            <div class="signoff-head">REVIEWED BY</div>
            <div class="signoff-line"></div>
            <div class="signoff-name">${escapeHtml(signoffs.reviewedByName)}</div>
            <div class="signoff-role">${escapeHtml(signoffs.reviewedByRole)}</div>
          </div>
          <div class="signoff-box">
            <div class="signoff-head">APPROVED BY</div>
            <div class="signoff-line"></div>
            <div class="signoff-name">${escapeHtml(signoffs.approvedByName)}</div>
            <div class="signoff-role">${escapeHtml(signoffs.approvedByRole)}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function printAccountingReportViaIframe(params: {
  doc: PrintableReportDocument;
  company?: CompanyProfile | null;
  signoffs: AccReportSignOffs;
}): boolean {
  const { doc, company, signoffs } = params;
  const hdr = getHeaderContext(company);
  const bodyHtml = buildReportBodyHtml(doc, company, signoffs);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(doc.titleEn)} — ${escapeHtml(hdr.shortCompanyName)}</title>
  <style>
    @page { size: A4 ${doc.columns.length > 7 ? 'landscape' : 'portrait'}; margin: 9mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { margin: 0; padding: 0; font-family: Arial, "Segoe UI", Tahoma, sans-serif; color: #0f172a; font-size: 9.5px; background: #fff; }
    .lh-frame { border: 1.5px solid #000; background: #fff; }
    .lh-header-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    .lh-header-logo { width: 82px; padding: 8px 6px 8px 12px; vertical-align: middle; }
    .lh-header-logo img { max-height: 48px; max-width: 70px; object-fit: contain; display: block; }
    .lh-header-center { text-align: center; vertical-align: middle; padding: 8px 6px; }
    .lh-header-meta { width: 115px; text-align: right; vertical-align: middle; padding: 8px 12px 8px 4px; font-size: 8.5px; color: #334155; }
    .company-title { font-size: 13px; font-weight: 800; color: #0284c7; text-transform: uppercase; }
    .company-title-ar { font-size: 11px; font-weight: 700; color: #0f172a; margin-top: 2px; }
    .company-address { font-size: 9px; color: #0f172a; margin-top: 2px; }
    .company-contact { font-size: 8.5px; color: #475569; margin-top: 1px; }
    .lh-divider { border-top: 1px solid #000; }
    .lh-body { padding: 12px 16px 16px 16px; }
    .title-band { display: flex; justify-content: space-between; align-items: center; gap: 12px; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 8px 12px; border-radius: 4px; margin-bottom: 8px; }
    .rep-title-en { font-size: 12px; font-weight: 800; color: #0f172a; }
    .rep-sub { font-size: 8.5px; color: #475569; margin-top: 2px; }
    .rep-title-ar { font-size: 11.5px; font-weight: 800; color: #0369a1; }
    .filter-bar { display: flex; justify-content: space-between; font-size: 8.5px; color: #334155; padding-bottom: 6px; margin-bottom: 8px; border-bottom: 1px solid #cbd5e1; }
    .summary-strip { display: flex; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; }
    .summary-box { flex: 1; min-width: 115px; border: 1px solid #cbd5e1; background: #f8fafc; padding: 6px 8px; border-radius: 4px; }
    .summary-lbl { font-size: 8px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .summary-val { font-size: 10.5px; font-weight: 800; color: #0f172a; margin-top: 2px; font-family: monospace; }
    .rep-table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    .rep-table th { background: #0f172a; color: #fff; font-size: 8.5px; font-weight: 700; padding: 5px 6px; border: 1px solid #1e293b; }
    .rep-table td { padding: 4px 6px; border-bottom: 1px solid #e2e8f0; border-left: 1px solid #f1f5f9; border-right: 1px solid #f1f5f9; font-size: 8.5px; vertical-align: middle; }
    .row-section td { background: #e0f2fe; font-weight: 800; color: #0369a1; text-transform: uppercase; border-top: 1px solid #7dd3fc; border-bottom: 1px solid #7dd3fc; }
    .row-subtotal td { background: #f8fafc; font-weight: 700; color: #0f172a; border-top: 1px solid #94a3b8; border-bottom: 1px solid #94a3b8; }
    .row-total td { background: #0f172a; color: #fff; font-weight: 800; border-top: 1.5px solid #000; border-bottom: 1.5px solid #000; }
    .row-note td { color: #475569; font-style: italic; background: #fafafa; }
    .report-notes { font-size: 8px; color: #475569; margin-bottom: 14px; padding: 6px 8px; background: #f8fafc; border-left: 3px solid #0284c7; }
    .signoff-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px; margin-top: 18px; page-break-inside: avoid; break-inside: avoid; }
    .signoff-box { border: 1px solid #cbd5e1; border-radius: 4px; padding: 8px 10px; text-align: center; background: #fff; }
    .signoff-head { font-size: 8px; font-weight: 800; color: #475569; letter-spacing: 0.4px; }
    .signoff-line { border-bottom: 1px dashed #94a3b8; height: 26px; margin-bottom: 5px; }
    .signoff-name { font-size: 9px; font-weight: 700; color: #0f172a; }
    .signoff-role { font-size: 8px; color: #64748b; }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;

  return printHtmlViaIframe(html);
}

// ============================================================================
// 2. EXCEL EXPORT (ExcelJS WITH BILINGUAL HEADER, ARABIC RTL CELLS & SIGN-OFFS)
// ============================================================================

export async function exportAccountingReportToExcel(params: {
  doc: PrintableReportDocument;
  company?: CompanyProfile | null;
  signoffs: AccReportSignOffs;
}): Promise<void> {
  const { doc, company, signoffs } = params;
  const hdr = getHeaderContext(company);

  const wb = new ExcelJS.Workbook();
  wb.creator = hdr.shortCompanyName;
  wb.created = new Date();
  const safeSheet = doc.titleEn.replace(/[\\/*?:\[\]]/g, '').slice(0, 30) || 'FinancialReport';
  const ws = wb.addWorksheet(safeSheet);

  const colCount = Math.max(4, doc.columns.length);

  // Company Header Block
  ws.mergeCells(1, 1, 1, colCount);
  const c1 = ws.getCell(1, 1);
  c1.value = sanitizeCsvCell(hdr.name);
  c1.font = { bold: true, size: 14, color: { argb: 'FF0369A1' } };
  c1.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 24;

  let nextRow = 2;
  if (hdr.nameArabic) {
    ws.mergeCells(nextRow, 1, nextRow, colCount);
    const ca = ws.getCell(nextRow, 1);
    ca.value = sanitizeCsvCell(hdr.nameArabic);
    ca.font = { bold: true, size: 12, color: { argb: 'FF0F172A' } };
    ca.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
    ws.getRow(nextRow).height = 20;
    nextRow++;
  }

  ws.mergeCells(nextRow, 1, nextRow, colCount);
  const cm = ws.getCell(nextRow, 1);
  cm.value = sanitizeCsvCell(`${hdr.crAndAddressLine}${hdr.taxCard ? ` • Tax Card: ${hdr.taxCard}` : ''}`);
  cm.font = { size: 9, color: { argb: 'FF475569' } };
  cm.alignment = { horizontal: 'center' };
  nextRow++;

  ws.mergeCells(nextRow, 1, nextRow, colCount);
  const rt = ws.getCell(nextRow, 1);
  rt.value = sanitizeCsvCell(`${doc.titleEn}${doc.titleAr ? `  |  ${doc.titleAr}` : ''}`);
  rt.font = { bold: true, size: 12, color: { argb: 'FF0F172A' } };
  rt.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  rt.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(nextRow).height = 22;
  nextRow++;

  ws.mergeCells(nextRow, 1, nextRow, colCount);
  const rf = ws.getCell(nextRow, 1);
  rf.value = sanitizeCsvCell(`${doc.filterSummary}${doc.comparativeLabel ? `  •  Comparative: ${doc.comparativeLabel}` : ''}  •  Printed: ${formatDDMMYYYY(getQatarTodayISO())}`);
  rf.font = { italic: true, size: 9, color: { argb: 'FF334155' } };
  nextRow += 2;

  // Table Header
  const headerRow = ws.getRow(nextRow);
  headerRow.height = 22;
  doc.columns.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = sanitizeCsvCell(col.label);
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = {
      horizontal: col.isArabicColumn ? 'right' : col.align || 'left',
      vertical: 'middle',
      readingOrder: col.isArabicColumn ? 'rtl' : 'ltr',
    };
  });
  nextRow++;

  // Table Data Rows
  doc.rows.forEach(r => {
    const excelRow = ws.getRow(nextRow);
    const isSec = r.rowType === 'section';
    const isSub = r.rowType === 'subtotal';
    const isTot = r.rowType === 'total';

    doc.columns.forEach((col, i) => {
      const cell = excelRow.getCell(i + 1);
      const raw = r.cells[col.key];
      if (typeof raw === 'number' && (col.format === 'currency' || col.format === 'number' || col.format === 'percent')) {
        if (col.format === 'percent') {
          cell.value = raw / 100;
          cell.numFmt = '0.00%';
        } else {
          cell.value = raw;
          cell.numFmt = col.format === 'currency' ? '#,##0.00;(#,##0.00);"-"' : '#,##0.##';
        }
      } else {
        const text = raw === null || raw === undefined ? '' : String(raw);
        cell.value = i === 1 && r.indent ? sanitizeCsvCell(`  ${text}`) : sanitizeCsvCell(text);
      }

      cell.alignment = {
        horizontal: col.isArabicColumn ? 'right' : col.align || 'left',
        vertical: 'middle',
        readingOrder: col.isArabicColumn ? 'rtl' : 'ltr',
      };

      if (isSec) {
        cell.font = { bold: true, size: 10, color: { argb: 'FF0369A1' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };
      } else if (isSub) {
        cell.font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
        cell.border = { top: { style: 'thin' }, bottom: { style: 'thin' } };
      } else if (isTot) {
        cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      } else {
        cell.font = { size: 9.5, color: { argb: 'FF0F172A' } };
        cell.border = { bottom: { style: 'hair', color: { argb: 'FFCBD5E1' } } };
      }
    });
    nextRow++;
  });

  // Sign-off Footer
  nextRow += 2;
  const sigLabels = ['Prepared By', 'Reviewed By', 'Approved By'];
  const sigNames = [
    `${signoffs.preparedByName} (${signoffs.preparedByRole})`,
    `${signoffs.reviewedByName} (${signoffs.reviewedByRole})`,
    `${signoffs.approvedByName} (${signoffs.approvedByRole})`,
  ];
  sigLabels.forEach((lbl, idx) => {
    const colIdx = Math.min(colCount, idx * 2 + 1);
    const lc = ws.getCell(nextRow, colIdx);
    lc.value = lbl;
    lc.font = { bold: true, size: 9, color: { argb: 'FF475569' } };
    const nc = ws.getCell(nextRow + 1, colIdx);
    nc.value = sanitizeCsvCell(sigNames[idx]);
    nc.font = { bold: true, size: 9.5, color: { argb: 'FF0F172A' } };
  });

  // Auto column widths
  doc.columns.forEach((col, i) => {
    let maxLen = col.label.length + 4;
    doc.rows.slice(0, 120).forEach(r => {
      const txt = formatReportCellText(r.cells[col.key], col);
      maxLen = Math.max(maxLen, txt.length + 3);
    });
    ws.getColumn(i + 1).width = Math.min(44, Math.max(12, maxLen));
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const fileSlug = doc.reportId.replace(/[^a-z0-9_-]/gi, '_');
  downloadBlobFile(blob, `${fileSlug}_${getQatarTodayISO()}.xlsx`);
}

// ============================================================================
// 3. PDF EXPORT & MANAGEMENT PACK PDF (jsPDF + autoTable + BILINGUAL CANVAS)
// ============================================================================

async function loadLogoPng(src: string): Promise<{ dataUrl: string; w: number; h: number } | null> {
  if (!src || typeof Image === 'undefined') return null;
  return new Promise(resolve => {
    let settled = false;
    const done = (val: { dataUrl: string; w: number; h: number } | null) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width || 240;
          const h = img.naturalHeight || img.height || 240;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return done(null);
          ctx.drawImage(img, 0, 0, w, h);
          done({ dataUrl: canvas.toDataURL('image/png'), w, h });
        } catch {
          done(null);
        }
      };
      img.onerror = () => done(null);
      img.src = src;
      setTimeout(() => done(null), 4000);
    } catch {
      done(null);
    }
  });
}

function renderTextBannerPng(params: {
  text: string;
  widthPx: number;
  heightPx: number;
  fontSizePx: number;
  color: string;
  rtl?: boolean;
  bold?: boolean;
  align?: CanvasTextAlign;
}): string | null {
  if (typeof document === 'undefined' || !params.text.trim()) return null;
  try {
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = params.widthPx * scale;
    canvas.height = params.heightPx * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(scale, scale);
    ctx.clearRect(0, 0, params.widthPx, params.heightPx);
    ctx.fillStyle = params.color;
    ctx.font = `${params.bold ? 'bold ' : ''}${params.fontSizePx}px Arial, "Segoe UI", Tahoma, sans-serif`;
    ctx.textBaseline = 'middle';
    if (params.rtl) {
      ctx.direction = 'rtl';
    }
    const align = params.align || (params.rtl ? 'right' : 'left');
    ctx.textAlign = align;
    const x = align === 'center' ? params.widthPx / 2 : align === 'right' ? params.widthPx - 2 : 2;
    ctx.fillText(params.text, x, params.heightPx / 2, params.widthPx - 4);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

async function appendReportSectionToPdf(params: {
  pdf: jsPDF;
  doc: PrintableReportDocument;
  company?: CompanyProfile | null;
  signoffs: AccReportSignOffs;
  logo: { dataUrl: string; w: number; h: number } | null;
  isFirstPage: boolean;
}): Promise<void> {
  const { pdf, doc: report, company, signoffs, logo, isFirstPage } = params;
  const hdr = getHeaderContext(company);
  const needLandscape = report.columns.length > 7;
  const orientation = needLandscape ? 'landscape' : 'portrait';

  if (!isFirstPage) {
    pdf.addPage('a4', orientation);
  }

  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 11;
  let y = 10;

  // Logo + Letterhead
  if (logo) {
    const slot = 16;
    const ratio = logo.w / logo.h;
    const dw = ratio >= 1 ? slot : slot * ratio;
    const dh = ratio >= 1 ? slot / ratio : slot;
    pdf.addImage(logo.dataUrl, 'PNG', margin + (slot - dw) / 2, y + (slot - dh) / 2, dw, dh);
  }

  const textX = margin + (logo ? 20 : 0);
  const centerW = pageW - textX - margin;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(2, 132, 199);
  pdf.text(hdr.name, textX + centerW / 2, y + 4.5, { align: 'center' });

  let metaY = y + 8.8;
  if (hdr.nameArabic) {
    const arPng = renderTextBannerPng({
      text: hdr.nameArabic,
      widthPx: 360,
      heightPx: 22,
      fontSizePx: 14,
      color: '#0f172a',
      rtl: true,
      bold: true,
      align: 'center',
    });
    if (arPng) {
      pdf.addImage(arPng, 'PNG', textX + (centerW - 86) / 2, metaY - 3.2, 86, 5.2);
      metaY += 4.6;
    }
  }

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(51, 65, 85);
  const metaLine = `${hdr.crAndAddressLine}${hdr.taxCard ? `  |  Tax Card: ${hdr.taxCard}` : ''}`;
  pdf.text(metaLine, textX + centerW / 2, metaY, { align: 'center' });

  y = Math.max(y + 18, metaY + 3.5);
  pdf.setDrawColor(15, 23, 42);
  pdf.setLineWidth(0.5);
  pdf.line(margin, y, pageW - margin, y);
  y += 3.5;

  // Report Title Band (EN left + AR canvas right)
  pdf.setFillColor(241, 245, 249);
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(margin, y, pageW - margin * 2, 12, 1.2, 1.2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(report.titleEn, margin + 3, y + 5.2);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.2);
  pdf.setTextColor(71, 85, 105);
  pdf.text(report.filterSummary, margin + 3, y + 9.5);

  if (report.titleAr) {
    const arTitlePng = renderTextBannerPng({
      text: report.titleAr,
      widthPx: 280,
      heightPx: 22,
      fontSizePx: 13,
      color: '#0369a1',
      rtl: true,
      bold: true,
      align: 'right',
    });
    if (arTitlePng) {
      pdf.addImage(arTitlePng, 'PNG', pageW - margin - 68, y + 1.5, 65, 5.2);
    }
  }
  y += 15;

  // Build autoTable data (suppress raw Arabic strings inside Helvetica cells and paint cached Arabic PNGs in didDrawCell)
  const arabicImgCache = new Map<string, string>();
  const getArabicCellImg = (txt: string, bold: boolean, color: string): string | null => {
    const key = `${bold ? 'b' : 'n'}|${color}|${txt}`;
    if (arabicImgCache.has(key)) return arabicImgCache.get(key) || null;
    const png = renderTextBannerPng({
      text: txt,
      widthPx: 220,
      heightPx: 20,
      fontSizePx: 11,
      color,
      rtl: true,
      bold,
      align: 'right',
    });
    if (png) arabicImgCache.set(key, png);
    return png;
  };

  const headRow = report.columns.map(col => (col.isArabicColumn || hasArabicChars(col.label) ? 'Arabic' : col.label));
  const bodyRows = report.rows.map(r =>
    report.columns.map(col => {
      const formatted = formatReportCellText(r.cells[col.key], col);
      if (col.isArabicColumn || hasArabicChars(formatted)) {
        return ''; // Painted cleanly via canvas PNG in didDrawCell
      }
      return col.align === 'left' && r.indent && col.key === report.columns[1]?.key
        ? `${'  '.repeat(r.indent)}${formatted}`
        : formatted;
    })
  );

  const columnStyles: Record<number, { halign?: 'left' | 'center' | 'right' }> = {};
  report.columns.forEach((col, i) => {
    columnStyles[i] = { halign: col.isArabicColumn ? 'right' : col.align || 'left' };
  });

  autoTable(pdf, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 26 },
    head: [headRow],
    body: bodyRows,
    theme: 'grid',
    styles: {
      fontSize: needLandscape ? 7.2 : 7.8,
      cellPadding: 1.8,
      valign: 'middle',
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles,
    didParseCell: data => {
      if (data.section !== 'body') return;
      const srcRow = report.rows[data.row.index];
      if (!srcRow) return;
      if (srcRow.rowType === 'section') {
        data.cell.styles.fillColor = [224, 242, 254];
        data.cell.styles.textColor = [3, 105, 161];
        data.cell.styles.fontStyle = 'bold';
      } else if (srcRow.rowType === 'subtotal') {
        data.cell.styles.fillColor = [241, 245, 249];
        data.cell.styles.fontStyle = 'bold';
      } else if (srcRow.rowType === 'total') {
        data.cell.styles.fillColor = [15, 23, 42];
        data.cell.styles.textColor = [255, 255, 255];
        data.cell.styles.fontStyle = 'bold';
      }
    },
    didDrawCell: data => {
      if (data.section === 'head') {
        const col = report.columns[data.column.index];
        if (col && (col.isArabicColumn || hasArabicChars(col.label))) {
          const img = getArabicCellImg(col.label, true, '#ffffff');
          if (img) {
            pdf.setFillColor(15, 23, 42);
            pdf.rect(data.cell.x + 0.3, data.cell.y + 0.3, data.cell.width - 0.6, data.cell.height - 0.6, 'F');
            const iw = Math.min(data.cell.width - 2, 34);
            const ih = Math.min(data.cell.height - 1, 3.6);
            pdf.addImage(img, 'PNG', data.cell.x + data.cell.width - iw - 1, data.cell.y + (data.cell.height - ih) / 2, iw, ih);
          }
        }
        return;
      }
      if (data.section === 'body') {
        const srcRow = report.rows[data.row.index];
        const col = report.columns[data.column.index];
        if (!srcRow || !col) return;
        const txt = formatReportCellText(srcRow.cells[col.key], col);
        if (txt && (col.isArabicColumn || hasArabicChars(txt))) {
          const isDarkBg = srcRow.rowType === 'total';
          const color = isDarkBg ? '#ffffff' : srcRow.rowType === 'section' ? '#0369a1' : '#0f172a';
          const img = getArabicCellImg(txt, srcRow.rowType !== 'item', color);
          if (img) {
            const iw = Math.min(data.cell.width - 2, 42);
            const ih = Math.min(data.cell.height - 0.8, 3.8);
            pdf.addImage(img, 'PNG', data.cell.x + data.cell.width - iw - 1, data.cell.y + (data.cell.height - ih) / 2, iw, ih);
          }
        }
      }
    },
  });

  // Sign-Off Footer Block on last page of section
  let finalY = ((pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y) + 6;
  if (finalY + 24 > pageH - 12) {
    pdf.addPage('a4', orientation);
    finalY = 18;
  }

  const boxW = (pageW - margin * 2 - 12) / 3;
  const sigEntries = [
    { head: 'PREPARED BY', name: signoffs.preparedByName, role: signoffs.preparedByRole },
    { head: 'REVIEWED BY', name: signoffs.reviewedByName, role: signoffs.reviewedByRole },
    { head: 'APPROVED BY', name: signoffs.approvedByName, role: signoffs.approvedByRole },
  ];

  sigEntries.forEach((s, idx) => {
    const x = margin + idx * (boxW + 6);
    pdf.setDrawColor(203, 213, 225);
    pdf.setFillColor(248, 250, 252);
    pdf.roundedRect(x, finalY, boxW, 20, 1, 1, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(71, 85, 105);
    pdf.text(s.head, x + boxW / 2, finalY + 4, { align: 'center' });

    pdf.setDrawColor(148, 163, 184);
    pdf.line(x + 6, finalY + 11.5, x + boxW - 6, finalY + 11.5);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(s.name, x + boxW / 2, finalY + 15.2, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(s.role, x + boxW / 2, finalY + 18.4, { align: 'center' });
  });
}

export async function exportAccountingReportToPdf(params: {
  doc: PrintableReportDocument;
  company?: CompanyProfile | null;
  signoffs: AccReportSignOffs;
}): Promise<void> {
  const { doc, company, signoffs } = params;
  const hdr = getHeaderContext(company);
  const logo = await loadLogoPng(hdr.logo || COMPANY_LOGO_DATA_URL || COMPANY_LOGO_URL);
  const orientation = doc.columns.length > 7 ? 'landscape' : 'portrait';

  const pdf = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  await appendReportSectionToPdf({
    pdf,
    doc,
    company,
    signoffs,
    logo,
    isFirstPage: true,
  });

  const fileSlug = doc.reportId.replace(/[^a-z0-9_-]/gi, '_');
  pdf.save(`${fileSlug}_${getQatarTodayISO()}.pdf`);
}

export async function exportManagementPackPdf(params: {
  docs: PrintableReportDocument[];
  company?: CompanyProfile | null;
  periodLabel: string;
  filterSummary: string;
  signoffs: AccReportSignOffs;
}): Promise<void> {
  const { docs, company, periodLabel, filterSummary, signoffs } = params;
  if (!docs.length) return;

  const hdr = getHeaderContext(company);
  const logo = await loadLogoPng(hdr.logo || COMPANY_LOGO_DATA_URL || COMPANY_LOGO_URL);
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const pageW = pdf.internal.pageSize.getWidth();
  const margin = 16;

  // Cover Page
  pdf.setDrawColor(15, 23, 42);
  pdf.setLineWidth(0.7);
  pdf.rect(10, 10, pageW - 20, 277);

  if (logo) {
    const slot = 26;
    const ratio = logo.w / logo.h;
    const dw = ratio >= 1 ? slot : slot * ratio;
    const dh = ratio >= 1 ? slot / ratio : slot;
    pdf.addImage(logo.dataUrl, 'PNG', (pageW - dw) / 2, 26, dw, dh);
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.setTextColor(2, 132, 199);
  pdf.text(hdr.name, pageW / 2, 60, { align: 'center' });

  if (hdr.nameArabic) {
    const arCover = renderTextBannerPng({
      text: hdr.nameArabic,
      widthPx: 400,
      heightPx: 28,
      fontSizePx: 16,
      color: '#0f172a',
      rtl: true,
      bold: true,
      align: 'center',
    });
    if (arCover) {
      pdf.addImage(arCover, 'PNG', (pageW - 105) / 2, 63, 105, 7);
    }
  }

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(
    `${hdr.crAndAddressLine}${hdr.taxCard ? `  •  Tax Card: ${hdr.taxCard}` : ''}`,
    pageW / 2,
    75,
    { align: 'center' }
  );

  pdf.setFillColor(15, 23, 42);
  pdf.roundedRect(margin, 88, pageW - margin * 2, 28, 2, 2, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.setTextColor(255, 255, 255);
  pdf.text('MANAGEMENT FINANCIAL PACK', pageW / 2, 99, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.setTextColor(125, 211, 252);
  pdf.text(periodLabel, pageW / 2, 107, { align: 'center' });
  pdf.setFontSize(8);
  pdf.setTextColor(203, 213, 225);
  pdf.text(filterSummary, pageW / 2, 113, { align: 'center' });

  // Table of Contents
  autoTable(pdf, {
    startY: 126,
    margin: { left: margin, right: margin },
    head: [['#', 'Report Section', 'Arabic Title', 'Records']],
    body: docs.map((d, i) => [
      `${i + 1}`,
      d.titleEn,
      '',
      `${d.rows.length} rows`,
    ]),
    theme: 'striped',
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    headStyles: { fillColor: [2, 132, 199], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      2: { cellWidth: 55, halign: 'right' },
      3: { cellWidth: 24, halign: 'right' },
    },
    didDrawCell: data => {
      if (data.section === 'body' && data.column.index === 2) {
        const d = docs[data.row.index];
        if (d?.titleAr) {
          const img = renderTextBannerPng({
            text: d.titleAr,
            widthPx: 220,
            heightPx: 20,
            fontSizePx: 11,
            color: '#0f172a',
            rtl: true,
            bold: true,
            align: 'right',
          });
          if (img) {
            const iw = Math.min(data.cell.width - 2, 46);
            const ih = Math.min(data.cell.height - 0.8, 3.8);
            pdf.addImage(img, 'PNG', data.cell.x + data.cell.width - iw - 1, data.cell.y + (data.cell.height - ih) / 2, iw, ih);
          }
        }
      }
    },
  });

  // Append each report section
  for (const d of docs) {
    await appendReportSectionToPdf({
      pdf,
      doc: d,
      company,
      signoffs,
      logo,
      isFirstPage: false,
    });
  }

  // Stamp global page numbering footer
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    const pw = pdf.internal.pageSize.getWidth();
    const ph = pdf.internal.pageSize.getHeight();
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(100, 116, 139);
    pdf.text(
      `${hdr.shortCompanyName}  •  Management Pack (${periodLabel})  •  Generated ${formatDDMMYYYY(getQatarTodayISO())}`,
      11,
      ph - 5
    );
    pdf.text(`Page ${p} of ${totalPages}`, pw - 11, ph - 5, { align: 'right' });
  }

  pdf.save(`Management_Financial_Pack_${getQatarTodayISO()}.pdf`);
}
