/**
 * Real downloadable PDF generator for Monthly Invoices (jsPDF + jspdf-autotable + JSZip).
 * Matches the executive Qatar A4 Portrait commercial invoice layout + A4 Landscape Annexure:
 * - Repeating table headers across pages
 * - Full text wrapping (no "..." truncation)
 * - Company signature & stamp from Company Settings ONLY on approved/issued/paid invoices when enabled
 * - Real "Page X of Y" footers
 * - Single invoice download, combined batch PDF, or ZIP of separate PDFs with progress callback.
 * Strictly real app data — NO VAT line, NO sample company details.
 */
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import JSZip from 'jszip';
import type { CompanyProfile } from '../types';
import type { MonthlyInvoiceRecord } from '../types/operationsTypes';
import { DEFAULT_COMPANY_NAME_EN } from './companyBrandSync';
import { numberToQARWords } from './payslipGenerator';
import {
  buildConsolidatedInvoiceItems,
  buildInvoiceExportFilename,
  canPrintCompanySeal,
  formatInvoiceQty,
  verifyAnnexureReconciliation,
} from './invoiceItemBuilder';
import { buildAttachedTimesheetGroups } from './monthlyInvoiceEngine';

function fmt(n: number | undefined): string {
  return (Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  const lower = dataUrl.slice(0, 40).toLowerCase();
  if (lower.includes('image/jpeg') || lower.includes('image/jpg')) return 'JPEG';
  if (lower.includes('image/webp')) return 'WEBP';
  return 'PNG';
}

function safeAddImage(
  doc: jsPDF,
  src: string | undefined,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  const url = String(src || '').trim();
  if (!url || !url.startsWith('data:image/')) return false;
  try {
    doc.addImage(url, detectImageFormat(url), x, y, w, h, undefined, 'FAST');
    return true;
  } catch {
    return false;
  }
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Renders one invoice (Portrait Summary + Landscape Annexure) starting at either a fresh doc
 * or a newly added page inside an existing combined jsPDF instance.
 */
export function renderInvoiceIntoPdf(
  doc: jsPDF,
  invoice: MonthlyInvoiceRecord,
  company: CompanyProfile,
  isFirstInDoc: boolean
): number {
  const startPage = isFirstInDoc ? 1 : doc.getNumberOfPages() + 1;
  if (!isFirstInDoc) {
    doc.addPage('a4', 'portrait');
  }

  const pageW = doc.internal.pageSize.getWidth(); // 210mm
  const pageH = doc.internal.pageSize.getHeight(); // 297mm
  const margin = 12;
  const contentW = pageW - margin * 2;
  const companyName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const seal = canPrintCompanySeal(invoice, company);
  const recon = verifyAnnexureReconciliation(invoice);
  const isApprovedOrBeyond = ['Approved', 'Issued', 'Partially Paid', 'Paid'].includes(
    String(invoice.status || '')
  );

  // ---------- HEADER ----------
  let y = 12;
  const logoSize = 18;
  const logoDrawn = safeAddImage(
    doc,
    company?.logo || company?.logoUrl,
    margin,
    y,
    logoSize,
    logoSize
  );
  if (!logoDrawn) {
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.5);
    doc.circle(margin + logoSize / 2, y + logoSize / 2, logoSize / 2, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    const initials = companyName
      .split(/\s+/)
      .map(w => w[0])
      .slice(0, 3)
      .join('')
      .toUpperCase();
    doc.text(initials || 'ATC', margin + logoSize / 2, y + logoSize / 2 + 1, {
      align: 'center',
      baseline: 'middle',
    });
  }

  // Right INVOICE box
  const invBoxW = 64;
  const invBoxX = pageW - margin - invBoxW;
  const invBoxLines = [
    `Date: ${invoice.invoiceDate}`,
    `Due: ${invoice.dueDate}`,
    ...(invoice.clientPoRef ? [`PO Ref: ${invoice.clientPoRef}`] : []),
  ];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const wrappedPoLines = invoice.clientPoRef
    ? doc.splitTextToSize(`PO Ref: ${invoice.clientPoRef}`, invBoxW - 6)
    : [];
  const invBoxH = Math.max(22, 14 + 4 + (wrappedPoLines.length || 0) * 3.4);

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(invBoxX, y, invBoxW, invBoxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(29, 78, 216);
  doc.text('INVOICE', invBoxX + invBoxW - 3, y + 5, { align: 'right' });

  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  const invNoWrapped = doc.splitTextToSize(invoice.invoiceNo, invBoxW - 6);
  doc.text(invNoWrapped, invBoxX + invBoxW - 3, y + 10.2, { align: 'right' });

  let boxY = y + 10.2 + invNoWrapped.length * 4.2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(`Date: ${invoice.invoiceDate}   Due: ${invoice.dueDate}`, invBoxX + invBoxW - 3, boxY, {
    align: 'right',
  });
  if (wrappedPoLines.length > 0) {
    boxY += 3.6;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 58, 138);
    doc.text(wrappedPoLines, invBoxX + invBoxW - 3, boxY, { align: 'right' });
  }
  void invBoxLines;

  // Company text column (wraps fully, never truncates)
  const textX = margin + logoSize + 4;
  const textMaxW = invBoxX - textX - 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  const nameLines = doc.splitTextToSize(companyName.toUpperCase(), textMaxW);
  doc.text(nameLines, textX, y + 4.5);
  let leftY = y + 4.5 + nameLines.length * 4.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(71, 85, 105);
  const addressLine = [
    company?.address?.trim(),
    company?.city?.trim(),
    company?.country?.trim(),
    company?.pobox?.trim() ? `P.O. Box ${company.pobox.trim()}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  if (addressLine) {
    const addrLines = doc.splitTextToSize(addressLine, textMaxW);
    doc.text(addrLines, textX, leftY);
    leftY += addrLines.length * 3.2;
  }
  const meta2 = [
    company?.crNumber?.trim() ? `CR: ${company.crNumber.trim()}` : '',
    company?.taxNumber?.trim() ? `TIN: ${company.taxNumber.trim()}` : '',
    company?.phone?.trim() ? `Phone: ${company.phone.trim()}` : '',
  ]
    .filter(Boolean)
    .join('  •  ');
  if (meta2) {
    const l2 = doc.splitTextToSize(meta2, textMaxW);
    doc.text(l2, textX, leftY);
    leftY += l2.length * 3.2;
  }
  const meta3 = [
    company?.email?.trim() ? `Email: ${company.email.trim()}` : '',
    company?.website?.trim() ? `Web: ${company.website.trim()}` : '',
  ]
    .filter(Boolean)
    .join('  •  ');
  if (meta3) {
    const l3 = doc.splitTextToSize(meta3, textMaxW);
    doc.text(l3, textX, leftY);
    leftY += l3.length * 3.2;
  }

  y = Math.max(leftY + 2, y + invBoxH + 2, y + logoSize + 2);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // ---------- TWO DETAILS CARDS ----------
  const cardGap = 5;
  const cardW = (contentW - cardGap) / 2;
  const projectTitle =
    invoice.projectName?.trim() ||
    invoice.siteFilterName?.trim() ||
    (invoice.siteSubtotals?.length
      ? Array.from(new Set(invoice.siteSubtotals.map(s => s.siteName).filter(Boolean))).join(', ')
      : `Manpower Supply — ${invoice.periodLabel}`);

  const clientDetails: string[] = [];
  if (invoice.clientCode) clientDetails.push(`Code: ${invoice.clientCode}`);
  if (invoice.clientCrNumber) clientDetails.push(`CR No: ${invoice.clientCrNumber}`);
  if (invoice.clientContactPerson) clientDetails.push(`Attn: ${invoice.clientContactPerson}`);
  if (invoice.clientAddress) clientDetails.push(invoice.clientAddress);

  const projDetails: string[] = [];
  if (invoice.projectCode) projDetails.push(`Project Code: ${invoice.projectCode}`);
  projDetails.push(
    `Terms: ${Number(invoice.paymentTermsDays) || 0} days${invoice.clientPoRef ? `   PO: ${invoice.clientPoRef}` : ''}`
  );
  projDetails.push(`Invoice Period: ${invoice.periodLabel}`);

  doc.setFontSize(9);
  const cNameWrapped = doc.splitTextToSize(invoice.clientName, cardW - 6);
  const pNameWrapped = doc.splitTextToSize(projectTitle, cardW - 6);
  doc.setFontSize(7.4);
  const cExtraWrapped = clientDetails.flatMap(line => doc.splitTextToSize(line, cardW - 6));
  const pExtraWrapped = projDetails.flatMap(line => doc.splitTextToSize(line, cardW - 6));

  const cardH =
    10 +
    Math.max(cNameWrapped.length, pNameWrapped.length) * 3.8 +
    Math.max(cExtraWrapped.length, pExtraWrapped.length) * 3.3 +
    3;

  // Left card
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.7);
  doc.line(margin, y, margin + cardW, y);
  doc.setLineWidth(0.3);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('CLIENT / EMPLOYER DETAILS', margin + 3, y + 4.5);
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(cNameWrapped, margin + 3, y + 9);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(51, 65, 85);
  doc.text(cExtraWrapped, margin + 3, y + 9 + cNameWrapped.length * 3.8 + 0.5);

  // Right card
  const rx = margin + cardW + cardGap;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(rx, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.7);
  doc.line(rx, y, rx + cardW, y);
  doc.setLineWidth(0.3);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('PROJECT & INVOICE DETAILS', rx + 3, y + 4.5);
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(pNameWrapped, rx + 3, y + 9);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(51, 65, 85);
  doc.text(pExtraWrapped, rx + 3, y + 9 + pNameWrapped.length * 3.8 + 0.5);

  y += cardH + 6;

  // ---------- ITEMS TABLE ----------
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  doc.text('INVOICE ITEMS & SERVICES', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('All figures in QAR', pageW - margin, y, { align: 'right' });
  y += 2;

  const serviceItems = buildConsolidatedInvoiceItems(invoice);
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 16 },
    head: [['ITEM CODE', 'DESCRIPTION OF GOODS / SERVICES', 'UNIT', 'QTY', 'UNIT RATE', 'AMOUNT']],
    body: serviceItems.map(item => [
      item.code,
      item.description,
      item.unit,
      formatInvoiceQty(item.qty),
      fmt(Math.abs(item.unitRate)),
      `${item.isDeduction ? '-' : ''}${fmt(Math.abs(item.amount))}`,
    ]),
    showHead: 'everyPage',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: 2.3,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      overflow: 'linebreak',
      valign: 'top',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.9,
      cellPadding: 2.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 20, textColor: [51, 65, 85] },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 18, halign: 'center' },
      3: { cellWidth: 16, halign: 'right', fontStyle: 'bold' },
      4: { cellWidth: 22, halign: 'right' },
      5: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
    },
  });

  y = (doc as any).lastAutoTable.finalY + 6;

  // ---------- LOWER TWO-COLUMN: BANK + SUMMARY ----------
  const bankName = String(company?.bankName || '').trim();
  const bankAccountName = String(company?.bankAccountName || companyName).trim();
  const accountNo = String(company?.bankAccountNumber || (company as any)?.accountNumber || '').trim();
  const iban = String(company?.iban || '').trim();
  const swift = String(company?.swiftCode || '').trim();

  const bankLines: string[] = [];
  if (bankName) bankLines.push(`Bank: ${bankName}`);
  bankLines.push(`Account Name: ${bankAccountName}`);
  if (accountNo) bankLines.push(`Account #: ${accountNo} (QAR)`);
  if (iban || swift) {
    bankLines.push(
      [iban ? `IBAN: ${iban}` : '', swift ? `SWIFT: ${swift}` : ''].filter(Boolean).join('  •  ')
    );
  }

  const colLeftW = contentW * 0.52;
  const colRightW = contentW - colLeftW - 6;
  const colRightX = margin + colLeftW + 6;

  doc.setFontSize(7.3);
  const bankWrapped = bankLines.flatMap(l => doc.splitTextToSize(l, colLeftW - 6));
  const remarksWrapped = invoice.notes
    ? doc.splitTextToSize(`Remarks: ${invoice.notes}`, colLeftW)
    : [];
  const bankBoxH = Math.max(22, 10 + bankWrapped.length * 3.4);

  const summaryRows: Array<{ label: string; value: string; color?: [number, number, number] }> = [];
  if ((Number(invoice.subtotalOtherChargesQAR) || 0) > 0) {
    summaryRows.push({ label: 'Manpower Subtotal', value: `QAR ${fmt(invoice.subtotalLinesQAR)}` });
    summaryRows.push({
      label: 'Equipment & Other Charges',
      value: `QAR ${fmt(invoice.subtotalOtherChargesQAR)}`,
    });
  }
  summaryRows.push({
    label: 'Subtotal (Gross Amount)',
    value: `QAR ${fmt(invoice.grossTotalQAR)}`,
  });
  if (invoice.retentionDeductionQAR > 0) {
    summaryRows.push({
      label: `Less: Retention${invoice.retentionPercent ? ` (${invoice.retentionPercent}%)` : ''}`,
      value: `- QAR ${fmt(invoice.retentionDeductionQAR)}`,
      color: [185, 28, 28],
    });
  }
  if (invoice.advanceDeductionQAR > 0) {
    summaryRows.push({
      label: 'Less: Advance Deduction',
      value: `- QAR ${fmt(invoice.advanceDeductionQAR)}`,
      color: [185, 28, 28],
    });
  }
  if (invoice.creditedAmountQAR > 0) {
    summaryRows.push({
      label: 'Less: Credit Notes',
      value: `- QAR ${fmt(invoice.creditedAmountQAR)}`,
      color: [185, 28, 28],
    });
  }
  if (invoice.amountPaidQAR > 0) {
    summaryRows.push({
      label: 'Less: Amount Received',
      value: `- QAR ${fmt(invoice.amountPaidQAR)}`,
      color: [4, 120, 87],
    });
  }
  const totalDueDisplay =
    (Number(invoice.amountPaidQAR) || 0) > 0 || (Number(invoice.creditedAmountQAR) || 0) > 0
      ? invoice.balanceDueQAR
      : invoice.netReceivableQAR;
  const amountWords = `*${numberToQARWords(totalDueDisplay)}*`;
  doc.setFontSize(7.4);
  const wordsWrapped = doc.splitTextToSize(amountWords, colRightW);
  const sumBoxH = 12 + summaryRows.length * 4.4 + 10;

  const lowerNeedH = Math.max(bankBoxH + remarksWrapped.length * 3.3 + 4, sumBoxH + wordsWrapped.length * 3.4 + 8);
  if (y + lowerNeedH > pageH - 52) {
    doc.addPage('a4', 'portrait');
    y = 14;
  }

  // Bank box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, colLeftW, bankBoxH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(51, 65, 85);
  doc.text('REMITTANCE / BANK INSTRUCTIONS', margin + 3, y + 4.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(51, 65, 85);
  doc.text(bankWrapped, margin + 3, y + 9.2);

  if (remarksWrapped.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(51, 65, 85);
    doc.text(remarksWrapped, margin, y + bankBoxH + 4.5);
  }

  // Summary box
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(colRightX, y, colRightW, sumBoxH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.9);
  doc.setTextColor(15, 23, 42);
  doc.text('INVOICE FINANCIAL SUMMARY', colRightX + 3.5, y + 5);

  let sy = y + 10;
  doc.setFontSize(7.6);
  for (const r of summaryRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(r.label, colRightX + 3.5, sy);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...(r.color || [15, 23, 42]));
    doc.text(r.value, colRightX + colRightW - 3.5, sy, { align: 'right' });
    sy += 4.4;
  }

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.line(colRightX + 3.5, sy - 1, colRightX + colRightW - 3.5, sy - 1);
  sy += 4.8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(
    (Number(invoice.amountPaidQAR) || 0) > 0 ? 'BALANCE DUE' : 'TOTAL AMOUNT DUE',
    colRightX + 3.5,
    sy
  );
  doc.setFontSize(11.5);
  doc.setTextColor(4, 120, 87);
  doc.text(`QAR ${fmt(totalDueDisplay)}`, colRightX + colRightW - 3.5, sy, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(100, 116, 139);
  doc.text('AMOUNT IN WORDS:', colRightX, y + sumBoxH + 4.5);
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(7.4);
  doc.setTextColor(15, 23, 42);
  doc.text(wordsWrapped, colRightX, y + sumBoxH + 8.5);

  // ---------- SIGNATURES & GATED COMPANY STAMP ----------
  const sigBlockH = 38;
  let sigY = Math.max(y + lowerNeedH + 6, pageH - 50);
  if (sigY + sigBlockH > pageH - 12) {
    doc.addPage('a4', 'portrait');
    sigY = 20;
  }

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin, sigY, pageW - margin, sigY);
  sigY += 5;

  const sigColW = 68;
  const centerX = pageW / 2;
  const leftCX = margin + sigColW / 2;
  const rightCX = pageW - margin - sigColW / 2;

  const signatoryName =
    String(company?.authorizedSignatoryName || '').trim() ||
    invoice.approvedBy ||
    invoice.issuedBy ||
    invoice.createdBy ||
    'Authorized Signatory';
  const signatoryTitle =
    String(company?.authorizedSignatoryTitle || '').trim() || 'Authorized Signatory';

  // Left: Company signatory
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(15, 23, 42);
  const compSigLines = doc.splitTextToSize(companyName.toUpperCase(), sigColW);
  doc.text(compSigLines, leftCX, sigY + 2, { align: 'center' });
  doc.setFontSize(7.2);
  doc.setTextColor(29, 78, 216);
  doc.text(signatoryName, leftCX, sigY + 2 + compSigLines.length * 3.4 + 0.5, { align: 'center' });
  if (seal.showSignature && seal.signatureDataUrl) {
    safeAddImage(doc, seal.signatureDataUrl, leftCX - 20, sigY + 9, 40, 14);
  }
  doc.setDrawColor(148, 163, 184);
  doc.line(leftCX - 22, sigY + 25, leftCX + 22, sigY + 25);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text(signatoryTitle, leftCX, sigY + 28.5, { align: 'center' });

  // Center: Gated Company Stamp
  if (seal.showStamp && seal.stampDataUrl) {
    safeAddImage(doc, seal.stampDataUrl, centerX - 15, sigY, 30, 30);
  } else if (isApprovedOrBeyond) {
    doc.setDrawColor(30, 58, 138);
    doc.setLineWidth(0.45);
    doc.setLineDashPattern([1.2, 1], 0);
    doc.circle(centerX, sigY + 14.5, 13.5, 'S');
    doc.setLineDashPattern([], 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(30, 58, 138);
    doc.text(doc.splitTextToSize(companyName.toUpperCase(), 20), centerX, sigY + 11.5, {
      align: 'center',
    });
    doc.setFontSize(5.6);
    doc.setTextColor(100, 116, 139);
    doc.text('COMPANY STAMP', centerX, sigY + 19, { align: 'center' });
    if (company?.crNumber?.trim()) {
      doc.setFontSize(5);
      doc.text(`CR: ${company.crNumber.trim()}`, centerX, sigY + 22.5, { align: 'center' });
    }
  } else {
    doc.setDrawColor(203, 213, 225);
    doc.setLineDashPattern([1.2, 1], 0);
    doc.roundedRect(centerX - 16, sigY + 7, 32, 14, 1.5, 1.5, 'S');
    doc.setLineDashPattern([], 0);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6);
    doc.setTextColor(148, 163, 184);
    doc.text('Stamp prints upon\napproval', centerX, sigY + 13, { align: 'center' });
  }

  // Right: Client signatory
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(15, 23, 42);
  const cliSigLines = doc.splitTextToSize(invoice.clientName.toUpperCase(), sigColW);
  doc.text(cliSigLines, rightCX, sigY + 2, { align: 'center' });
  doc.setFontSize(7.2);
  doc.setTextColor(29, 78, 216);
  doc.text('Authorized Signatory', rightCX, sigY + 2 + cliSigLines.length * 3.4 + 0.5, {
    align: 'center',
  });
  doc.setDrawColor(148, 163, 184);
  doc.line(rightCX - 22, sigY + 25, rightCX + 22, sigY + 25);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('Received & Approved By', rightCX, sigY + 28.5, { align: 'center' });

  // ---------- LANDSCAPE ANNEXURE ----------
  doc.addPage('a4', 'landscape');
  const lxMargin = 8;
  const landW = doc.internal.pageSize.getWidth(); // 297mm
  const lines = invoice.lines || [];
  const showNightOt = lines.some(l => (l.nightOtHours || 0) > 0);
  const uniqueEmployeesCount = new Set(lines.map(l => l.employeeId)).size;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('INVOICE ANNEXURE — Employee-Wise Hours & Billing Breakdown', lxMargin, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${companyName}  •  Client: ${invoice.clientName}  •  ${projectTitle}  •  ${invoice.periodLabel}`,
    lxMargin,
    15.5
  );
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Invoice No.: ${invoice.invoiceNo}`, landW - lxMargin, 11, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Date: ${invoice.invoiceDate}`, landW - lxMargin, 15.5, { align: 'right' });
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(lxMargin, 17.5, landW - lxMargin, 17.5);

  const annexTotals = lines.reduce(
    (acc, l) => ({
      normalHours: acc.normalHours + (Number(l.normalHours) || 0),
      normalAmountQAR: acc.normalAmountQAR + (Number(l.normalAmountQAR) || 0),
      normalOtHours: acc.normalOtHours + (Number(l.normalOtHours) || 0),
      normalOtAmountQAR: acc.normalOtAmountQAR + (Number(l.normalOtAmountQAR) || 0),
      nightOtHours: acc.nightOtHours + (Number(l.nightOtHours) || 0),
      nightOtAmountQAR: acc.nightOtAmountQAR + (Number(l.nightOtAmountQAR) || 0),
      fridayOtHours: acc.fridayOtHours + (Number(l.fridayOtHours) || 0),
      fridayOtAmountQAR: acc.fridayOtAmountQAR + (Number(l.fridayOtAmountQAR) || 0),
      holidayOtHours: acc.holidayOtHours + (Number(l.holidayOtHours) || 0),
      holidayOtAmountQAR: acc.holidayOtAmountQAR + (Number(l.holidayOtAmountQAR) || 0),
      lineTotalQAR: acc.lineTotalQAR + (Number(l.lineTotalQAR) || 0),
    }),
    {
      normalHours: 0,
      normalAmountQAR: 0,
      normalOtHours: 0,
      normalOtAmountQAR: 0,
      nightOtHours: 0,
      nightOtAmountQAR: 0,
      fridayOtHours: 0,
      fridayOtAmountQAR: 0,
      holidayOtHours: 0,
      holidayOtAmountQAR: 0,
      lineTotalQAR: 0,
    }
  );

  const annexHead = [
    '#',
    'Emp ID',
    'Employee Name',
    'QID',
    'Designation / Site',
    'N.Hrs',
    'N.Rate',
    'N.Amt',
    'OT.Hrs',
    'OT.Rate',
    'OT.Amt',
    ...(showNightOt ? ['Nt.Hrs', 'Nt.Rate', 'Nt.Amt'] : []),
    'Fri.Hrs',
    'Fri.Rate',
    'Fri.Amt',
    'Hol.Hrs',
    'Hol.Rate',
    'Hol.Amt',
    'Line Total',
  ];

  const annexBody = lines.map((l, idx) => [
    String(idx + 1),
    l.empNo,
    l.employeeName,
    l.qid || '-',
    `${l.billingDesignation}${l.fatOption ? ` (${l.fatOption})` : ''}\n${l.siteName}${l.rateRevisionLabel ? ` • ${l.rateRevisionLabel}` : ''}`,
    fmt(l.normalHours),
    fmt(l.normalRateQAR),
    fmt(l.normalAmountQAR),
    fmt(l.normalOtHours),
    fmt(l.normalOtRateQAR),
    fmt(l.normalOtAmountQAR),
    ...(showNightOt ? [fmt(l.nightOtHours), fmt(l.nightOtRateQAR), fmt(l.nightOtAmountQAR)] : []),
    fmt(l.fridayOtHours),
    fmt(l.fridayOtRateQAR),
    fmt(l.fridayOtAmountQAR),
    fmt(l.holidayOtHours),
    fmt(l.holidayOtRateQAR),
    fmt(l.holidayOtAmountQAR),
    fmt(l.lineTotalQAR),
  ]);

  const annexFoot = [
    [
      {
        content: `ANNEXURE TOTAL (${uniqueEmployeesCount} Employee(s))`,
        colSpan: 5,
        styles: { halign: 'right' as const },
      },
      fmt(annexTotals.normalHours),
      '',
      fmt(annexTotals.normalAmountQAR),
      fmt(annexTotals.normalOtHours),
      '',
      fmt(annexTotals.normalOtAmountQAR),
      ...(showNightOt ? [fmt(annexTotals.nightOtHours), '', fmt(annexTotals.nightOtAmountQAR)] : []),
      fmt(annexTotals.fridayOtHours),
      '',
      fmt(annexTotals.fridayOtAmountQAR),
      fmt(annexTotals.holidayOtHours),
      '',
      fmt(annexTotals.holidayOtAmountQAR),
      `QAR ${fmt(annexTotals.lineTotalQAR)}`,
    ],
  ];

  autoTable(doc, {
    startY: 20,
    margin: { left: lxMargin, right: lxMargin, bottom: 14 },
    head: [annexHead],
    body: annexBody,
    foot: annexFoot,
    showHead: 'everyPage',
    showFoot: 'lastPage',
    styles: {
      font: 'helvetica',
      fontSize: 6.4,
      cellPadding: 1.6,
      lineColor: [148, 163, 184],
      lineWidth: 0.15,
      overflow: 'linebreak',
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6,
    },
    footStyles: {
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 6.4,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 7 },
      1: { cellWidth: 13 },
      2: { cellWidth: showNightOt ? 34 : 38 },
      3: { cellWidth: 20 },
      4: { cellWidth: showNightOt ? 36 : 44 },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
      10: { halign: 'right' },
      ...(showNightOt
        ? {
            11: { halign: 'right' },
            12: { halign: 'right' },
            13: { halign: 'right' },
            14: { halign: 'right' },
            15: { halign: 'right' },
            16: { halign: 'right' },
            17: { halign: 'right' },
            18: { halign: 'right' },
            19: { halign: 'right' },
            20: { halign: 'right', fontStyle: 'bold' },
          }
        : {
            11: { halign: 'right' },
            12: { halign: 'right' },
            13: { halign: 'right' },
            14: { halign: 'right' },
            15: { halign: 'right' },
            16: { halign: 'right' },
            17: { halign: 'right', fontStyle: 'bold' },
          }),
    },
  });

  const ry = Math.min(
    (doc as any).lastAutoTable.finalY + 5,
    doc.internal.pageSize.getHeight() - 16
  );
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(lxMargin, ry, landW - lxMargin * 2, 7.5, 1, 1, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Reconciliation Check: Manpower Items = QAR ${fmt(recon.manpowerItemTotalQAR)} (${fmt(recon.manpowerHoursTotal)} hrs)   |   Annexure Total = QAR ${fmt(recon.annexureLineTotalQAR)} (${fmt(recon.annexureHoursTotal)} hrs)`,
    lxMargin + 3,
    ry + 4.8
  );
  doc.setFont('helvetica', 'bold');
  if (recon.isReconciled) {
    doc.setTextColor(4, 120, 87);
  } else {
    doc.setTextColor(185, 28, 28);
  }
  doc.text(
    recon.isReconciled ? 'RECONCILED (Diff: 0.00)' : `DIFF: QAR ${fmt(recon.diffQAR)}`,
    landW - lxMargin - 3,
    ry + 4.8,
    { align: 'right' }
  );

  // ---------- ATTACHED CLIENT/PROJECT-FILTERED EMPLOYEE TIMESHEETS ----------
  const tsGroups = buildAttachedTimesheetGroups(invoice);
  if (tsGroups.length > 0) {
    const showNightTs = tsGroups.some(g => g.nightOtHours > 0);
    const projectLabel = invoice.projectName || invoice.siteFilterName || '';
    for (const g of tsGroups) {
      doc.addPage('a4', 'landscape');
      const tw = doc.internal.pageSize.getWidth();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `ATTACHED EMPLOYEE TIMESHEET — ${g.employeeName} (${g.empNo})`,
        lxMargin,
        13
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `${companyName} • Client: ${invoice.clientName}${projectLabel ? ` • Project: ${projectLabel}` : ''} • Designation: ${g.billingDesignation}${g.qid ? ` • QID: ${g.qid}` : ''} • ${invoice.periodLabel}`,
        lxMargin,
        17.5
      );
      doc.text(
        `Showing ONLY dates & working hours worked under ${invoice.clientName}${projectLabel ? ` / ${projectLabel}` : ''}.`,
        lxMargin,
        21.2
      );
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(`Invoice: ${invoice.invoiceNo}`, tw - lxMargin, 13, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      doc.text(`Worked Days: ${g.workedDays}  •  Total: ${fmt(g.totalHours)} hrs`, tw - lxMargin, 17.5, {
        align: 'right',
      });

      const tsHead = [
        'Date',
        'Day',
        'Project / Site',
        'Normal Hrs',
        'Norm OT',
        ...(showNightTs ? ['Night OT'] : []),
        'Fri OT',
        'Hol OT',
        'Total Hrs',
        'Remarks',
      ];
      const tsBody = g.entries.map(e => [
        e.date,
        e.dayLabel || '',
        e.siteName || '',
        fmt(e.normalHours),
        fmt(e.normalOtHours),
        ...(showNightTs ? [fmt(e.nightOtHours)] : []),
        fmt(e.fridayOtHours),
        fmt(e.holidayOtHours),
        fmt(e.totalHours),
        e.remarks || '',
      ]);
      const tsFoot = [
        [
          `TOTAL (${g.workedDays} day(s))`,
          '',
          invoice.clientName,
          fmt(g.normalHours),
          fmt(g.normalOtHours),
          ...(showNightTs ? [fmt(g.nightOtHours)] : []),
          fmt(g.fridayOtHours),
          fmt(g.holidayOtHours),
          fmt(g.totalHours),
          '',
        ],
      ];

      autoTable(doc, {
        startY: 24,
        margin: { left: lxMargin, right: lxMargin, bottom: 12 },
        head: [tsHead],
        body: tsBody,
        foot: tsFoot,
        theme: 'grid',
        styles: { fontSize: 6.8, cellPadding: 1.5, textColor: [15, 23, 42], lineColor: [203, 213, 225] },
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 6.8 },
        footStyles: { fillColor: [226, 232, 240], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 6.9 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: {
          0: { cellWidth: 23 },
          1: { halign: 'center', cellWidth: 13 },
          2: { cellWidth: 52 },
          3: { halign: 'right', cellWidth: 21 },
          4: { halign: 'right', cellWidth: 20 },
          ...(showNightTs
            ? {
                5: { halign: 'right', cellWidth: 20 },
                6: { halign: 'right', cellWidth: 18 },
                7: { halign: 'right', cellWidth: 18 },
                8: { halign: 'right', fontStyle: 'bold', cellWidth: 22 },
              }
            : {
                5: { halign: 'right', cellWidth: 18 },
                6: { halign: 'right', cellWidth: 18 },
                7: { halign: 'right', fontStyle: 'bold', cellWidth: 22 },
              }),
        },
      });
    }
  }

  // Stamp per-invoice page numbers across pages belonging to this invoice
  const endPage = doc.getNumberOfPages();
  const invPageCount = endPage - startPage + 1;
  for (let p = startPage; p <= endPage; p++) {
    doc.setPage(p);
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(100, 116, 139);
    const localNum = p - startPage + 1;
    doc.text(
      `${invoice.invoiceNo}  •  Page ${localNum} of ${invPageCount}  •  All figures in QAR`,
      pw / 2,
      ph - 5.5,
      { align: 'center' }
    );
  }

  return endPage;
}

export async function generateMonthlyInvoicePdfBlob(
  invoice: MonthlyInvoiceRecord,
  company: CompanyProfile
): Promise<Blob> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  renderInvoiceIntoPdf(doc, invoice, company, true);
  return doc.output('blob');
}

export async function downloadMonthlyInvoicePdf(
  invoice: MonthlyInvoiceRecord,
  company: CompanyProfile
): Promise<string> {
  const blob = await generateMonthlyInvoicePdfBlob(invoice, company);
  const filename = buildInvoiceExportFilename(invoice, 'pdf');
  triggerDownload(blob, filename);
  return filename;
}

export interface BatchInvoicePdfOptions {
  mode: 'combined' | 'zip';
  onProgress?: (done: number, total: number, label: string) => void;
}

export async function downloadBatchMonthlyInvoicesPdf(
  invoices: MonthlyInvoiceRecord[],
  company: CompanyProfile,
  options: BatchInvoicePdfOptions
): Promise<string> {
  if (!invoices.length) {
    throw new Error('Select at least one invoice to export.');
  }
  const total = invoices.length;
  const periodHint = Array.from(new Set(invoices.map(i => i.periodKey))).slice(0, 2).join('_');

  if (options.mode === 'combined') {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    for (let i = 0; i < total; i++) {
      const inv = invoices[i];
      options.onProgress?.(i, total, `Rendering ${inv.invoiceNo}...`);
      renderInvoiceIntoPdf(doc, inv, company, i === 0);
      await new Promise(r => setTimeout(r, 0));
    }
    options.onProgress?.(total, total, 'Finalizing combined PDF...');
    const filename = `Monthly_Invoices_${periodHint || 'Batch'}_${total}.pdf`;
    triggerDownload(doc.output('blob'), filename);
    return filename;
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();
  for (let i = 0; i < total; i++) {
    const inv = invoices[i];
    options.onProgress?.(i, total, `Generating PDF for ${inv.invoiceNo}...`);
    const blob = await generateMonthlyInvoicePdfBlob(inv, company);
    let fname = buildInvoiceExportFilename(inv, 'pdf');
    if (usedNames.has(fname)) {
      fname = `${i + 1}_${fname}`;
    }
    usedNames.add(fname);
    zip.file(fname, blob);
    await new Promise(r => setTimeout(r, 0));
  }
  options.onProgress?.(total, total, 'Compressing ZIP archive...');
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const zipName = `Monthly_Invoices_${periodHint || 'Batch'}_${total}.zip`;
  triggerDownload(zipBlob, zipName);
  return zipName;
}
