/**
 * Formula-driven Excel export for Monthly Invoices (ExcelJS).
 * Layout matches the executive A4 commercial invoice + Landscape Employee Annexure:
 * - Sheet 1 (Invoice_Summary): ITEM-01... table with REAL Excel formulas (=ROUND(D*E,2), =SUM(...)),
 *   Financial Summary formulas, wrapped text (no truncation), bank details, and signature blocks.
 * - Sheet 2 (Employee_Annexure): Employee-wise hours & rate columns with formula amounts/totals
 *   plus cross-sheet Reconciliation Check against Sheet 1 manpower total.
 * - Sheet 3 (Site_And_Timesheets): Site subtotals & matching timesheet line references.
 * - Batch export creates an All_Invoices_Summary index sheet (with cross-sheet formulas) plus
 *   Summary & Annexure sheets for every selected invoice.
 * NO VAT line anywhere. Strictly real app data.
 */
import ExcelJS from 'exceljs';
import type { CompanyProfile } from '../types';
import type { MonthlyInvoiceRecord } from '../types/operationsTypes';
import { DEFAULT_COMPANY_NAME_EN } from './companyBrandSync';
import { numberToQARWords } from './payslipGenerator';
import {
  buildConsolidatedInvoiceItems,
  buildInvoiceExportFilename,
} from './invoiceItemBuilder';

const DARK_HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF0F172A' },
};
const SOFT_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF8FAFC' },
};
const TOTAL_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE2E8F0' },
};
const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

function colLetter(n: number): string {
  let s = '';
  let num = n;
  while (num > 0) {
    const rem = (num - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    num = Math.floor((num - 1) / 26);
  }
  return s;
}

function makeUniqueSheetName(base: string, used: Set<string>): string {
  const clean = base.replace(/[\\/*?:[\]]/g, '_').trim().slice(0, 27) || 'Sheet';
  let candidate = clean;
  let i = 2;
  while (used.has(candidate)) {
    const suffix = `_${i++}`;
    candidate = `${clean.slice(0, 31 - suffix.length)}${suffix}`;
  }
  used.add(candidate);
  return candidate;
}

function appendInvoiceSheets(
  wb: ExcelJS.Workbook,
  invoice: MonthlyInvoiceRecord,
  company: CompanyProfile,
  summarySheetName: string,
  annexSheetName: string,
  metaSheetName?: string
): { summaryTotalCell: string; grossCell: string; netCell: string; dueCell: string } {
  const companyName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const showNightOt = (invoice.lines || []).some(l => (l.nightOtHours || 0) > 0);
  const items = buildConsolidatedInvoiceItems(invoice);
  const manpowerItems = items.filter(i => i.kind === 'manpower');
  const otherItems = items.filter(i => i.kind === 'other_charge');
  const adjItems = items.filter(i => i.kind === 'adjustment');

  // ---------- SHEET 1: INVOICE SUMMARY ----------
  const ws = wb.addWorksheet(summarySheetName, {
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  ws.columns = [
    { width: 14 }, // A: Item Code
    { width: 48 }, // B: Description
    { width: 12 }, // C: Unit
    { width: 12 }, // D: Qty
    { width: 15 }, // E: Unit Rate
    { width: 18 }, // F: Amount (QAR)
  ];

  // Header
  ws.mergeCells('A1:D1');
  ws.getCell('A1').value = companyName.toUpperCase();
  ws.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };
  ws.getCell('A1').alignment = { wrapText: true, vertical: 'middle' };

  ws.mergeCells('E1:F1');
  ws.getCell('E1').value = 'INVOICE';
  ws.getCell('E1').font = { bold: true, size: 14, color: { argb: 'FF1D4ED8' } };
  ws.getCell('E1').alignment = { horizontal: 'right', vertical: 'middle' };

  ws.mergeCells('A2:D2');
  const addrLine = [
    company?.address?.trim(),
    company?.city?.trim(),
    company?.country?.trim(),
    company?.pobox?.trim() ? `P.O. Box ${company.pobox.trim()}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  ws.getCell('A2').value = addrLine;
  ws.getCell('A2').alignment = { wrapText: true };
  ws.getCell('A2').font = { size: 9, color: { argb: 'FF475569' } };

  ws.mergeCells('E2:F2');
  ws.getCell('E2').value = invoice.invoiceNo;
  ws.getCell('E2').font = { bold: true, size: 11 };
  ws.getCell('E2').alignment = { horizontal: 'right' };

  ws.mergeCells('A3:D3');
  ws.getCell('A3').value = [
    company?.crNumber ? `CR: ${company.crNumber}` : '',
    company?.phone ? `Tel: ${company.phone}` : '',
    company?.email ? `Email: ${company.email}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  ws.getCell('A3').alignment = { wrapText: true };
  ws.getCell('A3').font = { size: 9, color: { argb: 'FF475569' } };

  ws.mergeCells('E3:F3');
  ws.getCell('E3').value = `Date: ${invoice.invoiceDate} | Due: ${invoice.dueDate}`;
  ws.getCell('E3').alignment = { horizontal: 'right', wrapText: true };
  ws.getCell('E3').font = { size: 9, color: { argb: 'FF475569' } };

  ws.addRow([]);

  // Two-column Client & Project details
  const projectTitle =
    invoice.projectName?.trim() ||
    invoice.siteFilterName?.trim() ||
    (invoice.siteSubtotals?.length
      ? Array.from(new Set(invoice.siteSubtotals.map(s => s.siteName).filter(Boolean))).join(', ')
      : `Manpower Supply — ${invoice.periodLabel}`);

  const detailTitleRow = ws.addRow([
    'CLIENT / EMPLOYER DETAILS',
    '',
    '',
    'PROJECT & INVOICE DETAILS',
    '',
    '',
  ]);
  ws.mergeCells(`A${detailTitleRow.number}:C${detailTitleRow.number}`);
  ws.mergeCells(`D${detailTitleRow.number}:F${detailTitleRow.number}`);
  detailTitleRow.font = { bold: true, size: 9, color: { argb: 'FF475569' } };
  ['A', 'D'].forEach(c => {
    const cell = ws.getCell(`${c}${detailTitleRow.number}`);
    cell.fill = SOFT_FILL;
    cell.border = THIN_BORDER;
  });

  const dRows: Array<[string, string]> = [
    [invoice.clientName, projectTitle],
    [
      [
        invoice.clientCode ? `Code: ${invoice.clientCode}` : '',
        invoice.clientCrNumber ? `CR: ${invoice.clientCrNumber}` : '',
      ]
        .filter(Boolean)
        .join('  |  '),
      [
        invoice.projectCode ? `Project Code: ${invoice.projectCode}` : '',
        invoice.clientPoRef ? `PO Ref: ${invoice.clientPoRef}` : '',
      ]
        .filter(Boolean)
        .join('  |  '),
    ],
    [
      [
        invoice.clientContactPerson ? `Attn: ${invoice.clientContactPerson}` : '',
        invoice.clientAddress || '',
      ]
        .filter(Boolean)
        .join(' — '),
      `Invoice Period: ${invoice.periodLabel}  |  Terms: ${Number(invoice.paymentTermsDays) || 0} days`,
    ],
  ];

  dRows.forEach(([leftText, rightText], idx) => {
    const r = ws.addRow([leftText, '', '', rightText, '', '']);
    ws.mergeCells(`A${r.number}:C${r.number}`);
    ws.mergeCells(`D${r.number}:F${r.number}`);
    ws.getCell(`A${r.number}`).alignment = { wrapText: true, vertical: 'top' };
    ws.getCell(`D${r.number}`).alignment = { wrapText: true, vertical: 'top' };
    ws.getCell(`A${r.number}`).border = THIN_BORDER;
    ws.getCell(`D${r.number}`).border = THIN_BORDER;
    ws.getCell(`A${r.number}`).fill = SOFT_FILL;
    ws.getCell(`D${r.number}`).fill = SOFT_FILL;
    if (idx === 0) {
      ws.getCell(`A${r.number}`).font = { bold: true, size: 10.5 };
      ws.getCell(`D${r.number}`).font = { bold: true, size: 10.5 };
    } else {
      ws.getCell(`A${r.number}`).font = { size: 9, color: { argb: 'FF334155' } };
      ws.getCell(`D${r.number}`).font = { size: 9, color: { argb: 'FF334155' } };
    }
  });

  ws.addRow([]);

  // Items Table Header
  const headRow = ws.addRow([
    'ITEM CODE',
    'DESCRIPTION OF GOODS / SERVICES',
    'UNIT',
    'QTY',
    'UNIT RATE (QAR)',
    'AMOUNT (QAR)',
  ]);
  headRow.eachCell(cell => {
    cell.fill = DARK_HEADER_FILL;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = THIN_BORDER;
  });
  headRow.getCell(2).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
  headRow.height = 22;

  const firstItemRow = headRow.number + 1;
  let lastManpowerRow = 0;
  let firstOtherRow = 0;
  let lastOtherRow = 0;
  let firstAdjRow = 0;
  let lastAdjRow = 0;

  const allOrdered = [...manpowerItems, ...otherItems, ...adjItems];
  allOrdered.forEach((item, idx) => {
    const r = ws.addRow([
      item.code,
      item.description,
      item.unit,
      item.qty,
      item.unitRate,
      0,
    ]);
    const rowNum = r.number;
    if (item.kind === 'manpower') lastManpowerRow = rowNum;
    if (item.kind === 'other_charge') {
      if (!firstOtherRow) firstOtherRow = rowNum;
      lastOtherRow = rowNum;
    }
    if (item.kind === 'adjustment') {
      if (!firstAdjRow) firstAdjRow = rowNum;
      lastAdjRow = rowNum;
    }

    r.getCell(6).value = {
      formula: `ROUND(D${rowNum}*E${rowNum},2)`,
      result: item.amount,
    };
    r.getCell(1).alignment = { horizontal: 'center', vertical: 'top' };
    r.getCell(2).alignment = { wrapText: true, vertical: 'top' };
    r.getCell(3).alignment = { horizontal: 'center', vertical: 'top' };
    r.getCell(4).numFmt = '#,##0.##';
    r.getCell(4).alignment = { horizontal: 'right', vertical: 'top' };
    r.getCell(5).numFmt = '#,##0.00';
    r.getCell(5).alignment = { horizontal: 'right', vertical: 'top' };
    r.getCell(6).numFmt = '#,##0.00';
    r.getCell(6).alignment = { horizontal: 'right', vertical: 'top' };
    r.getCell(6).font = { bold: true };
    r.eachCell(cell => {
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) cell.fill = SOFT_FILL;
    });
  });

  const lastItemRow = allOrdered.length > 0 ? firstItemRow + allOrdered.length - 1 : firstItemRow;
  if (allOrdered.length === 0) {
    const emptyR = ws.addRow(['-', 'No billable items', '-', 0, 0, 0]);
    emptyR.getCell(6).value = { formula: `ROUND(D${emptyR.number}*E${emptyR.number},2)`, result: 0 };
  }

  ws.addRow([]);

  // Financial Summary (real formulas)
  const addSummaryFormulaRow = (
    label: string,
    formula: string,
    result: number,
    opts?: { bold?: boolean; highlight?: boolean; color?: string }
  ): number => {
    const r = ws.addRow(['', '', '', label, '', { formula, result }]);
    ws.mergeCells(`D${r.number}:E${r.number}`);
    const lblCell = ws.getCell(`D${r.number}`);
    const valCell = ws.getCell(`F${r.number}`);
    lblCell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
    valCell.numFmt = '"QAR "#,##0.00';
    valCell.alignment = { horizontal: 'right', vertical: 'middle' };
    lblCell.font = { bold: Boolean(opts?.bold), size: opts?.highlight ? 11 : 9.5 };
    valCell.font = {
      bold: true,
      size: opts?.highlight ? 11.5 : 9.5,
      color: opts?.color ? { argb: opts.color } : undefined,
    };
    lblCell.border = THIN_BORDER;
    valCell.border = THIN_BORDER;
    if (opts?.highlight) {
      lblCell.fill = TOTAL_FILL;
      valCell.fill = TOTAL_FILL;
    }
    return r.number;
  };

  let manpowerSubRow = 0;
  if (lastManpowerRow >= firstItemRow) {
    manpowerSubRow = addSummaryFormulaRow(
      'Manpower Subtotal',
      `SUM(F${firstItemRow}:F${lastManpowerRow})`,
      invoice.subtotalLinesQAR
    );
  }
  if (firstOtherRow > 0 && lastOtherRow >= firstOtherRow) {
    addSummaryFormulaRow(
      'Equipment & Other Charges Subtotal',
      `SUM(F${firstOtherRow}:F${lastOtherRow})`,
      Number(invoice.subtotalOtherChargesQAR) || 0
    );
  }
  if (firstAdjRow > 0 && lastAdjRow >= firstAdjRow) {
    addSummaryFormulaRow(
      'Adjustments Net',
      `SUM(F${firstAdjRow}:F${lastAdjRow})`,
      invoice.adjustmentsNetQAR
    );
  }

  const grossRow = addSummaryFormulaRow(
    'Subtotal (Gross Amount)',
    allOrdered.length > 0 ? `SUM(F${firstItemRow}:F${lastItemRow})` : '0',
    invoice.grossTotalQAR,
    { bold: true }
  );

  const dedFormulaParts: string[] = [`F${grossRow}`];
  if (invoice.retentionDeductionQAR > 0) {
    const rRet = ws.addRow([
      '',
      '',
      '',
      `Less: Retention${invoice.retentionPercent ? ` (${invoice.retentionPercent}%)` : ''}`,
      '',
      -Math.abs(invoice.retentionDeductionQAR),
    ]);
    ws.mergeCells(`D${rRet.number}:E${rRet.number}`);
    rRet.getCell(4).alignment = { horizontal: 'right' };
    rRet.getCell(6).numFmt = '"QAR "#,##0.00';
    rRet.getCell(6).font = { bold: true, color: { argb: 'FFB91C1C' } };
    rRet.getCell(4).border = THIN_BORDER;
    rRet.getCell(6).border = THIN_BORDER;
    dedFormulaParts.push(`F${rRet.number}`);
  }
  if (invoice.advanceDeductionQAR > 0) {
    const rAdv = ws.addRow(['', '', '', 'Less: Advance Deduction', '', -Math.abs(invoice.advanceDeductionQAR)]);
    ws.mergeCells(`D${rAdv.number}:E${rAdv.number}`);
    rAdv.getCell(4).alignment = { horizontal: 'right' };
    rAdv.getCell(6).numFmt = '"QAR "#,##0.00';
    rAdv.getCell(6).font = { bold: true, color: { argb: 'FFB91C1C' } };
    rAdv.getCell(4).border = THIN_BORDER;
    rAdv.getCell(6).border = THIN_BORDER;
    dedFormulaParts.push(`F${rAdv.number}`);
  }

  const netRow = addSummaryFormulaRow(
    'Net Invoice Payable',
    `ROUND(${dedFormulaParts.join('+')},2)`,
    invoice.netReceivableQAR,
    { bold: true, highlight: invoice.amountPaidQAR <= 0 && invoice.creditedAmountQAR <= 0, color: 'FF047857' }
  );

  let dueRow = netRow;
  if (invoice.creditedAmountQAR > 0 || invoice.amountPaidQAR > 0) {
    const balParts = [`F${netRow}`];
    if (invoice.creditedAmountQAR > 0) {
      const rCr = ws.addRow(['', '', '', 'Less: Credit Notes', '', -Math.abs(invoice.creditedAmountQAR)]);
      ws.mergeCells(`D${rCr.number}:E${rCr.number}`);
      rCr.getCell(4).alignment = { horizontal: 'right' };
      rCr.getCell(6).numFmt = '"QAR "#,##0.00';
      rCr.getCell(6).font = { bold: true, color: { argb: 'FFB91C1C' } };
      rCr.getCell(4).border = THIN_BORDER;
      rCr.getCell(6).border = THIN_BORDER;
      balParts.push(`F${rCr.number}`);
    }
    if (invoice.amountPaidQAR > 0) {
      const rPd = ws.addRow(['', '', '', 'Less: Amount Received', '', -Math.abs(invoice.amountPaidQAR)]);
      ws.mergeCells(`D${rPd.number}:E${rPd.number}`);
      rPd.getCell(4).alignment = { horizontal: 'right' };
      rPd.getCell(6).numFmt = '"QAR "#,##0.00';
      rPd.getCell(6).font = { bold: true, color: { argb: 'FF047857' } };
      rPd.getCell(4).border = THIN_BORDER;
      rPd.getCell(6).border = THIN_BORDER;
      balParts.push(`F${rPd.number}`);
    }
    dueRow = addSummaryFormulaRow(
      'TOTAL AMOUNT DUE / BALANCE',
      `ROUND(${balParts.join('+')},2)`,
      invoice.balanceDueQAR,
      { bold: true, highlight: true, color: 'FF047857' }
    );
  }

  const displayDueVal =
    invoice.creditedAmountQAR > 0 || invoice.amountPaidQAR > 0
      ? invoice.balanceDueQAR
      : invoice.netReceivableQAR;
  const wordsRow = ws.addRow(['AMOUNT IN WORDS:', numberToQARWords(displayDueVal)]);
  ws.mergeCells(`B${wordsRow.number}:F${wordsRow.number}`);
  wordsRow.getCell(1).font = { bold: true, size: 8.5, color: { argb: 'FF64748B' } };
  wordsRow.getCell(2).font = { bold: true, italic: true, size: 9.5 };
  wordsRow.getCell(2).alignment = { wrapText: true };

  ws.addRow([]);

  // Bank / Remittance block
  const bankTitleR = ws.addRow(['REMITTANCE / BANK INSTRUCTIONS']);
  ws.mergeCells(`A${bankTitleR.number}:F${bankTitleR.number}`);
  bankTitleR.font = { bold: true, size: 9, color: { argb: 'FF334155' } };
  bankTitleR.getCell(1).fill = SOFT_FILL;
  bankTitleR.getCell(1).border = THIN_BORDER;

  const bankEntries = [
    company?.bankName ? `Bank: ${company.bankName}` : '',
    `Account Name: ${company?.bankAccountName || companyName}`,
    company?.bankAccountNumber ? `Account #: ${company.bankAccountNumber} (QAR)` : '',
    company?.iban ? `IBAN: ${company.iban}` : '',
    company?.swiftCode ? `SWIFT: ${company.swiftCode}` : '',
    invoice.notes ? `Remarks: ${invoice.notes}` : '',
  ].filter(Boolean);
  bankEntries.forEach(line => {
    const r = ws.addRow([line]);
    ws.mergeCells(`A${r.number}:F${r.number}`);
    r.getCell(1).alignment = { wrapText: true };
    r.getCell(1).font = { size: 9 };
    r.getCell(1).border = THIN_BORDER;
  });

  ws.addRow([]);
  const sigHeaderR = ws.addRow([
    `For ${companyName}`,
    '',
    '',
    `For ${invoice.clientName}`,
    '',
    '',
  ]);
  ws.mergeCells(`A${sigHeaderR.number}:C${sigHeaderR.number}`);
  ws.mergeCells(`D${sigHeaderR.number}:F${sigHeaderR.number}`);
  sigHeaderR.font = { bold: true, size: 9 };
  const sigLabelR = ws.addRow([
    `${company?.authorizedSignatoryName || invoice.approvedBy || invoice.issuedBy || 'Authorized Signatory'} — ${company?.authorizedSignatoryTitle || 'Authorized Signatory'}`,
    '',
    '',
    'Authorized Signatory — Received & Approved By',
    '',
    '',
  ]);
  ws.mergeCells(`A${sigLabelR.number}:C${sigLabelR.number}`);
  ws.mergeCells(`D${sigLabelR.number}:F${sigLabelR.number}`);
  sigLabelR.font = { size: 8.5, color: { argb: 'FF64748B' } };
  sigLabelR.getCell(1).alignment = { wrapText: true };
  sigLabelR.getCell(4).alignment = { wrapText: true };

  // ---------- SHEET 2: EMPLOYEE ANNEXURE (FORMULAS + RECONCILIATION) ----------
  const wsAnn = wb.addWorksheet(annexSheetName, {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const annHeader = [
    'S.No',
    'Employee ID',
    'Employee Name',
    'QID',
    'Site',
    'Billing Designation',
    'FAT Option',
    'Rate Period',
    'Normal Hrs',
    'Normal Rate',
    'Normal Amt',
    'OT Hrs',
    'OT Rate',
    'OT Amt',
    ...(showNightOt ? ['Night OT Hrs', 'Night OT Rate', 'Night OT Amt'] : []),
    'Fri OT Hrs',
    'Fri OT Rate',
    'Fri OT Amt',
    'Hol OT Hrs',
    'Hol OT Rate',
    'Hol OT Amt',
    'Total Hrs',
    'Line Total (QAR)',
  ];
  const ah = wsAnn.addRow(annHeader);
  ah.eachCell(cell => {
    cell.fill = DARK_HEADER_FILL;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 8.5 };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = THIN_BORDER;
  });
  ah.height = 24;

  const totalCols = annHeader.length;
  const hrsCols: number[] = [9, 12];
  const amtCols: number[] = [11, 14];
  let colPtr = 15;
  if (showNightOt) {
    hrsCols.push(colPtr);
    amtCols.push(colPtr + 2);
    colPtr += 3;
  }
  hrsCols.push(colPtr, colPtr + 3);
  amtCols.push(colPtr + 2, colPtr + 5);
  const totalHrsCol = totalCols - 1;
  const lineTotalCol = totalCols;

  const firstAnnRow = ah.number + 1;
  (invoice.lines || []).forEach((l, idx) => {
    const r = wsAnn.addRow([
      idx + 1,
      l.empNo,
      l.employeeName,
      l.qid || '',
      l.siteName,
      l.billingDesignation,
      l.fatOption || '',
      l.rateRevisionLabel || '',
      l.normalHours,
      l.normalRateQAR,
      { formula: `ROUND(I${firstAnnRow + idx}*J${firstAnnRow + idx},2)`, result: l.normalAmountQAR },
      l.normalOtHours,
      l.normalOtRateQAR,
      { formula: `ROUND(L${firstAnnRow + idx}*M${firstAnnRow + idx},2)`, result: l.normalOtAmountQAR },
      ...(showNightOt
        ? [
            l.nightOtHours,
            l.nightOtRateQAR,
            { formula: `ROUND(O${firstAnnRow + idx}*P${firstAnnRow + idx},2)`, result: l.nightOtAmountQAR },
          ]
        : []),
      l.fridayOtHours,
      l.fridayOtRateQAR,
      {
        formula: `ROUND(${colLetter(colPtr - (showNightOt ? 3 : 0))}${firstAnnRow + idx}*${colLetter(colPtr - (showNightOt ? 2 : 1))}${firstAnnRow + idx},2)`,
        result: l.fridayOtAmountQAR,
      },
      l.holidayOtHours,
      l.holidayOtRateQAR,
      {
        formula: `ROUND(${colLetter(colPtr + 3 - (showNightOt ? 3 : 0))}${firstAnnRow + idx}*${colLetter(colPtr + 4 - (showNightOt ? 3 : 0))}${firstAnnRow + idx},2)`,
        result: l.holidayOtAmountQAR,
      },
      {
        formula: hrsCols.map(c => `${colLetter(c)}${firstAnnRow + idx}`).join('+'),
        result: l.totalHours,
      },
      {
        formula: `ROUND(${amtCols.map(c => `${colLetter(c)}${firstAnnRow + idx}`).join('+')},2)`,
        result: l.lineTotalQAR,
      },
    ]);
    // Ensure Friday/Holiday formula references match exact column indices
    const friHrsC = showNightOt ? 18 : 15;
    const friRateC = friHrsC + 1;
    const friAmtC = friHrsC + 2;
    const holHrsC = friHrsC + 3;
    const holRateC = friHrsC + 4;
    const holAmtC = friHrsC + 5;
    const rn = r.number;
    r.getCell(friAmtC).value = {
      formula: `ROUND(${colLetter(friHrsC)}${rn}*${colLetter(friRateC)}${rn},2)`,
      result: l.fridayOtAmountQAR,
    };
    r.getCell(holAmtC).value = {
      formula: `ROUND(${colLetter(holHrsC)}${rn}*${colLetter(holRateC)}${rn},2)`,
      result: l.holidayOtAmountQAR,
    };

    r.eachCell((cell, cIdx) => {
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) cell.fill = SOFT_FILL;
      if (cIdx >= 9) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { horizontal: 'right' };
      } else {
        cell.alignment = { wrapText: true, vertical: 'top' };
      }
    });
  });

  const lastAnnRow = firstAnnRow + (invoice.lines || []).length - 1;
  const annTotRow = wsAnn.addRow([]);
  annTotRow.getCell(1).value = 'ANNEXURE TOTAL';
  wsAnn.mergeCells(`A${annTotRow.number}:H${annTotRow.number}`);
  annTotRow.getCell(1).alignment = { horizontal: 'right' };
  const sumColumns = [...hrsCols, ...amtCols, totalHrsCol, lineTotalCol];
  if (lastAnnRow >= firstAnnRow) {
    sumColumns.forEach(c => {
      const letC = colLetter(c);
      const cell = annTotRow.getCell(c);
      cell.value = { formula: `SUM(${letC}${firstAnnRow}:${letC}${lastAnnRow})` };
      cell.numFmt = '#,##0.00';
      cell.alignment = { horizontal: 'right' };
    });
  }
  annTotRow.eachCell(cell => {
    cell.fill = TOTAL_FILL;
    cell.font = { bold: true, size: 9 };
    cell.border = THIN_BORDER;
  });

  // Cross-sheet Reconciliation Check row
  wsAnn.addRow([]);
  const invManpowerRef =
    manpowerSubRow > 0 ? `'${summarySheetName}'!F${manpowerSubRow}` : `'${summarySheetName}'!F${grossRow}`;
  const recRow = wsAnn.addRow([
    'RECONCILIATION CHECK (Invoice Manpower vs Annexure Total):',
    '',
    '',
    '',
    '',
    '',
    { formula: `ROUND(${invManpowerRef}-${colLetter(lineTotalCol)}${annTotRow.number},2)` },
    {
      formula: `IF(ABS(ROUND(${invManpowerRef}-${colLetter(lineTotalCol)}${annTotRow.number},2))<0.01,"RECONCILED","CHECK DIFF")`,
    },
  ]);
  wsAnn.mergeCells(`A${recRow.number}:F${recRow.number}`);
  recRow.getCell(1).font = { bold: true, size: 9 };
  recRow.getCell(7).numFmt = '"Diff: QAR "#,##0.00';
  recRow.getCell(7).font = { bold: true };
  recRow.getCell(8).font = { bold: true, color: { argb: 'FF047857' } };

  wsAnn.columns.forEach((col, i) => {
    if (i === 0) col.width = 6;
    else if (i === 2 || i === 4 || i === 5) col.width = 22;
    else col.width = 14;
  });

  // ---------- SHEET 3: SITE & TIMESHEET REFS (Single invoice) ----------
  if (metaSheetName) {
    const wsMeta = wb.addWorksheet(metaSheetName);
    wsMeta.addRow(['Site Subtotals']).font = { bold: true };
    wsMeta.addRow(['Site', 'Total Hrs', 'Amount (QAR)']).font = { bold: true };
    const sFirst = 3;
    (invoice.siteSubtotals || []).forEach(s => {
      wsMeta.addRow([s.siteName, s.totalHours, s.amountQAR]);
    });
    if ((invoice.siteSubtotals || []).length > 0) {
      const sLast = sFirst + invoice.siteSubtotals.length - 1;
      const totR = wsMeta.addRow([
        'TOTAL',
        { formula: `SUM(B${sFirst}:B${sLast})` },
        { formula: `SUM(C${sFirst}:C${sLast})` },
      ]);
      totR.font = { bold: true };
    }
    wsMeta.addRow([]);
    const attachedEntries = invoice.attachedTimesheetEntries || [];
    if (attachedEntries.length > 0) {
      const showNight = attachedEntries.some(e => (e.nightOtHours || 0) > 0);
      const tTitle = wsMeta.addRow([
        `Attached Employee Timesheets — Strictly ${invoice.clientName}${invoice.projectName || invoice.siteFilterName ? ` / ${invoice.projectName || invoice.siteFilterName}` : ''}`,
      ]);
      tTitle.font = { bold: true, size: 11, color: { argb: 'FF0F172A' } };
      const headers = [
        'Emp ID',
        'Employee Name',
        'Designation',
        'Project / Site',
        'Work Date',
        'Day',
        'Normal Hrs',
        'Norm OT',
        ...(showNight ? ['Night OT'] : []),
        'Fri OT',
        'Hol OT',
        'Total Hrs',
        'Remarks',
      ];
      const thRow = wsMeta.addRow(headers);
      thRow.eachCell(cell => {
        cell.fill = DARK_HEADER_FILL;
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
        cell.border = THIN_BORDER;
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      });
      const firstTsRow = thRow.number + 1;
      attachedEntries.forEach((e, idx) => {
        const rr = wsMeta.addRow([
          e.empNo,
          e.employeeName,
          e.billingDesignation,
          e.siteName,
          e.date,
          e.dayLabel || '',
          e.normalHours || 0,
          e.normalOtHours || 0,
          ...(showNight ? [e.nightOtHours || 0] : []),
          e.fridayOtHours || 0,
          e.holidayOtHours || 0,
          e.totalHours || 0,
          e.remarks || '',
        ]);
        const numStart = 7;
        const numEnd = showNight ? 12 : 11;
        rr.eachCell((cell, cIdx) => {
          cell.border = THIN_BORDER;
          if (idx % 2 === 1) cell.fill = SOFT_FILL;
          if (cIdx >= numStart && cIdx <= numEnd) {
            cell.numFmt = '#,##0.00';
            cell.alignment = { horizontal: 'right' };
          }
        });
      });
      const lastTsRow = firstTsRow + attachedEntries.length - 1;
      const totVals: any[] = ['TOTAL', `${new Set(attachedEntries.map(e => e.employeeId || e.empNo)).size} emp`, '', '', `${attachedEntries.length} rows`, ''];
      const numStart = 7;
      const numEnd = showNight ? 12 : 11;
      for (let c = numStart; c <= numEnd; c++) {
        totVals.push({ formula: `SUM(${colLetter(c)}${firstTsRow}:${colLetter(c)}${lastTsRow})` });
      }
      totVals.push('');
      const totTsRow = wsMeta.addRow(totVals);
      totTsRow.eachCell((cell, cIdx) => {
        cell.fill = TOTAL_FILL;
        cell.font = { bold: true, size: 9 };
        cell.border = THIN_BORDER;
        if (cIdx >= numStart && cIdx <= numEnd) {
          cell.numFmt = '#,##0.00';
          cell.alignment = { horizontal: 'right' };
        }
      });
      wsMeta.addRow([]);
    }
    wsMeta.addRow(['Matched Timesheet Line References']).font = { bold: true };
    wsMeta.addRow(['Employee ID', 'Employee Name', 'Work Date', 'Timesheet ID', 'Line ID']).font = {
      bold: true,
    };
    (invoice.lines || []).forEach(l => {
      (l.sourceRefs || []).forEach(ref => {
        wsMeta.addRow([l.empNo, l.employeeName, ref.date, ref.timesheetId, ref.lineId]);
      });
    });
    wsMeta.columns.forEach(col => {
      col.width = 18;
    });
  }

  return {
    summaryTotalCell: `'${summarySheetName}'!F${manpowerSubRow || grossRow}`,
    grossCell: `'${summarySheetName}'!F${grossRow}`,
    netCell: `'${summarySheetName}'!F${netRow}`,
    dueCell: `'${summarySheetName}'!F${dueRow}`,
  };
}

function triggerExcelDownload(buffer: ArrayBuffer | Uint8Array, filename: string): void {
  const blob = new Blob([buffer as BlobPart], {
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
}

export async function exportMonthlyInvoiceExcel(
  invoice: MonthlyInvoiceRecord,
  company: CompanyProfile
): Promise<string> {
  const wb = new ExcelJS.Workbook();
  wb.creator = company.name || DEFAULT_COMPANY_NAME_EN;
  appendInvoiceSheets(wb, invoice, company, 'Invoice_Summary', 'Employee_Annexure', 'Site_And_Timesheets');
  const buffer = await wb.xlsx.writeBuffer();
  const filename = buildInvoiceExportFilename(invoice, 'xlsx');
  triggerExcelDownload(buffer, filename);
  return filename;
}

export async function exportBatchMonthlyInvoicesExcel(
  invoices: MonthlyInvoiceRecord[],
  company: CompanyProfile,
  onProgress?: (done: number, total: number, label: string) => void
): Promise<string> {
  if (!invoices.length) {
    throw new Error('Select at least one invoice to export.');
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = company.name || DEFAULT_COMPANY_NAME_EN;
  const usedNames = new Set<string>(['All_Invoices_Summary']);

  const idxSheet = wb.addWorksheet('All_Invoices_Summary', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const h = idxSheet.addRow([
    '#',
    'Invoice No',
    'Client',
    'Project / Site',
    'Period',
    'Status',
    'Gross (QAR)',
    'Net Payable (QAR)',
    'Balance Due (QAR)',
  ]);
  h.eachCell(cell => {
    cell.fill = DARK_HEADER_FILL;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = THIN_BORDER;
  });

  const firstDataRow = 2;
  for (let i = 0; i < invoices.length; i++) {
    const inv = invoices[i];
    onProgress?.(i, invoices.length, `Building sheet for ${inv.invoiceNo}...`);
    const tag = inv.invoiceNo.replace(/^ATC-INV-/, '').slice(-10);
    const sumName = makeUniqueSheetName(`INV_${tag}`, usedNames);
    const annName = makeUniqueSheetName(`ANN_${tag}`, usedNames);
    const refs = appendInvoiceSheets(wb, inv, company, sumName, annName);

    const r = idxSheet.addRow([
      i + 1,
      inv.invoiceNo,
      inv.clientName,
      inv.projectName || inv.siteFilterName || 'All Projects',
      inv.periodLabel,
      inv.status,
      { formula: refs.grossCell, result: inv.grossTotalQAR },
      { formula: refs.netCell, result: inv.netReceivableQAR },
      { formula: refs.dueCell, result: inv.balanceDueQAR },
    ]);
    r.eachCell((cell, cIdx) => {
      cell.border = THIN_BORDER;
      if (i % 2 === 1) cell.fill = SOFT_FILL;
      if (cIdx >= 7) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { horizontal: 'right' };
      } else {
        cell.alignment = { wrapText: true };
      }
    });
  }

  const lastDataRow = firstDataRow + invoices.length - 1;
  const totR = idxSheet.addRow([
    '',
    '',
    '',
    '',
    '',
    'TOTAL',
    { formula: `SUM(G${firstDataRow}:G${lastDataRow})` },
    { formula: `SUM(H${firstDataRow}:H${lastDataRow})` },
    { formula: `SUM(I${firstDataRow}:I${lastDataRow})` },
  ]);
  totR.eachCell((cell, cIdx) => {
    cell.fill = TOTAL_FILL;
    cell.font = { bold: true };
    cell.border = THIN_BORDER;
    if (cIdx >= 7) cell.numFmt = '"QAR "#,##0.00';
  });

  idxSheet.columns = [
    { width: 5 },
    { width: 22 },
    { width: 26 },
    { width: 26 },
    { width: 22 },
    { width: 14 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
  ];

  onProgress?.(invoices.length, invoices.length, 'Finalizing Excel workbook...');
  const periodHint = Array.from(new Set(invoices.map(i => i.periodKey))).slice(0, 2).join('_');
  const filename = `Monthly_Invoices_${periodHint || 'Batch'}_${invoices.length}.xlsx`;
  const buffer = await wb.xlsx.writeBuffer();
  triggerExcelDownload(buffer, filename);
  return filename;
}
