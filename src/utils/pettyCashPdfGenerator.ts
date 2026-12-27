import jsPDF from 'jspdf';
import { CompanyProfile, PettyCashMonthlyStatement } from '../types';
import { COMPANY_LOGO_URL, COMPANY_LOGO_DATA_URL } from '../components/companyLogoData';
import { DEFAULT_COMPANY_NAME_EN, getCompanyShortName, getCompanySlug } from './companyBrandSync';

export { COMPANY_LOGO_URL };

let cachedLogoDataUrl: string | null = COMPANY_LOGO_DATA_URL;

function getStoredCompanyProfile(): Partial<CompanyProfile> | null {
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem('anupom_company');
      if (raw) {
        return JSON.parse(raw);
      }
    }
  } catch (_) {}
  return null;
}

/**
 * Converts the company logo URL into a Data URL for clean, synchronous rendering in jsPDF.
 */
export async function getCompanyLogoDataUrl(customLogoUrl?: string): Promise<string> {
  if (customLogoUrl && typeof customLogoUrl === 'string' && customLogoUrl.startsWith('data:image')) {
    return customLogoUrl;
  }
  const stored = getStoredCompanyProfile();
  if (stored?.logo && typeof stored.logo === 'string' && stored.logo.startsWith('data:image')) {
    return stored.logo;
  }

  if (COMPANY_LOGO_DATA_URL) return COMPANY_LOGO_DATA_URL;
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  if (typeof window === 'undefined') return COMPANY_LOGO_URL;

  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    const loaded = await new Promise<boolean>((resolve) => {
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      // Timeout after 1.5s to prevent stalling
      setTimeout(() => resolve(false), 1500);
      img.src = COMPANY_LOGO_URL;
    });

    if (loaded) {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 200;
      canvas.height = img.naturalHeight || 200;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        cachedLogoDataUrl = canvas.toDataURL('image/png');
        return cachedLogoDataUrl;
      }
    }
  } catch (err) {
    console.warn('Could not load remote logo as data URL, using vector canvas fallback:', err);
  }

  // High-fidelity vector canvas fallback for offline / CORS-restricted environments
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // White circular background
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(120, 120, 115, 0, Math.PI * 2);
      ctx.fill();

      // Outer Maroon ring
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#8B1D24';
      ctx.stroke();

      // Inner Cyan ring
      ctx.beginPath();
      ctx.arc(120, 120, 105, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#0284C7';
      ctx.stroke();

      // Lettering / Monogram
      const storedCompName = getStoredCompanyProfile()?.name || DEFAULT_COMPANY_NAME_EN;
      const shortMonogram = getCompanyShortName(storedCompName).toUpperCase().slice(0, 12);
      ctx.fillStyle = '#8B1D24';
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shortMonogram, 120, 95);

      ctx.fillStyle = '#0284C7';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('SOLUTIONS', 120, 140);

      cachedLogoDataUrl = canvas.toDataURL('image/png');
      return cachedLogoDataUrl;
    }
  } catch (canvasErr) {
    console.warn('Canvas fallback failed:', canvasErr);
  }

  return COMPANY_LOGO_URL;
}

/**
 * Downloads or prints the official Petty Cash Statement PDF.
 * Uses the exact header style theme as Leave Salary Settlement.
 */
export function generatePettyCashStatementPDF(
  statement: PettyCashMonthlyStatement,
  logoDataUrl?: string,
  company?: CompanyProfile | null
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  const resolvedCompany = company || getStoredCompanyProfile();
  const compName = resolvedCompany?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const compInitials = getCompanyShortName(compName).slice(0, 2).toUpperCase() || 'CO';
  const crNo = resolvedCompany?.crNumber?.trim() || '';
  const compAddress = resolvedCompany?.address?.trim() || '';

  // Header Section (Matches Leave Settlement Voucher Header Exactly)
  const logoToUse = logoDataUrl || resolvedCompany?.logo || cachedLogoDataUrl || COMPANY_LOGO_URL;
  try {
    doc.addImage(logoToUse, 'PNG', margin + 3, margin + 2, 17, 17, undefined, 'FAST');
  } catch (err) {
    doc.setFillColor(255, 255, 255);
    doc.circle(margin + 11.5, margin + 10.5, 8, 'F');
    doc.setTextColor(14, 116, 144);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(compInitials, margin + 11.5, margin + 11.5, { align: 'center' });
  }

  // Center: Header Details
  const centerX = margin + contentWidth / 2 + 5;

  // 1. Main Heading in Bold uppercase
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('PETTY CASH STATEMENT', centerX, margin + 6, { align: 'center' });

  // 2. Company Name in Sky-700
  doc.setTextColor(2, 132, 199); // Sky-700
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(compName.toUpperCase(), centerX, margin + 10.5, { align: 'center' });

  // 3. CR Number & Address
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(
    `CR NUMBER: ${crNo}, ${compAddress}`,
    centerX,
    margin + 14.5,
    { align: 'center' }
  );

  // 4. Subtitle Badges (Department, Period, Status, Reference)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(
    `Department: ${(statement.department || 'Human Resources').toUpperCase()}   •   Period: ${statement.periodLabel}   •   Status: ${statement.status.toUpperCase()}   •   Ref: PC-${statement.month}-${statement.year}`,
    centerX,
    margin + 18.5,
    { align: 'center' }
  );

  // Top Divider line
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.35);
  doc.line(margin, margin + 21, margin + contentWidth, margin + 21);

  // Summary Strip & Prominent Balance Box
  const summaryY = margin + 23;
  const summaryBoxH = 12.5;
  const balanceBoxW = 46;
  const balanceBoxX = margin + contentWidth - balanceBoxW;
  const isNegative = statement.closingBalance < 0;

  // Balance Box at Right
  if (isNegative) {
    doc.setDrawColor(220, 38, 38);
    doc.setFillColor(254, 242, 242);
  } else {
    doc.setDrawColor(0, 0, 0);
    doc.setFillColor(248, 250, 252);
  }
  doc.setLineWidth(0.4);
  doc.rect(balanceBoxX, summaryY, balanceBoxW, summaryBoxH, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  if (isNegative) {
    doc.setTextColor(185, 28, 28);
  } else {
    doc.setTextColor(30, 41, 59);
  }
  doc.text('PETTY CASH BALANCE', balanceBoxX + balanceBoxW / 2, summaryY + 4, { align: 'center' });

  doc.setFontSize(10);
  if (isNegative) {
    doc.setTextColor(220, 38, 38); // Red color for negative balance
  } else {
    doc.setTextColor(0, 0, 0); // Black color for normal balance
  }
  doc.text(`QAR ${statement.closingBalance.toFixed(2)}`, balanceBoxX + balanceBoxW / 2, summaryY + 9.5, { align: 'center' });
  doc.setTextColor(0, 0, 0);

  // Left side info
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Opening Balance: QAR ${statement.openingBalance.toFixed(2)}   •   Total Receipts: QAR ${statement.totalReceipts.toFixed(2)}   •   Total Payments: QAR ${statement.totalPayments.toFixed(2)}`,
    margin + 2,
    summaryY + 4.5
  );
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `State of Qatar Labour & Commercial Standard • Official Petty Cash Expense Register • Currency: QAR`,
    margin + 2,
    summaryY + 9.5
  );

  let y = summaryY + summaryBoxH + 3;

  // Table Setup
  // Columns: Date (22mm), HOA (24mm), Particulars (70mm), Receipt (23mm), Payment (23mm), Balance (24mm)
  // Total = 22 + 24 + 70 + 23 + 23 + 24 = 186mm = (210 - 2*12)
  const colWidths = {
    date: 22,
    hoa: 24,
    particulars: 70,
    receipt: 23,
    payment: 23,
    balance: 24
  };

  const tableStartX = margin;
  const headerHeight = 7;

  // Draw Table Header
  doc.setFillColor(226, 232, 240); // light grey header fill (#E2E8F0)
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.3);
  doc.rect(tableStartX, y, contentWidth, headerHeight, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(0, 0, 0);

  let currentX = tableStartX;
  
  // Date
  doc.text('Date', currentX + colWidths.date / 2, y + 4.6, { align: 'center' });
  doc.line(currentX + colWidths.date, y, currentX + colWidths.date, y + headerHeight);
  currentX += colWidths.date;

  // HOA
  doc.text('HOA', currentX + colWidths.hoa / 2, y + 4.6, { align: 'center' });
  doc.line(currentX + colWidths.hoa, y, currentX + colWidths.hoa, y + headerHeight);
  currentX += colWidths.hoa;

  // Particulars
  doc.text('Particulars', currentX + 4, y + 4.6);
  doc.line(currentX + colWidths.particulars, y, currentX + colWidths.particulars, y + headerHeight);
  currentX += colWidths.particulars;

  // Receipt
  doc.text('Receipt', currentX + colWidths.receipt / 2, y + 4.6, { align: 'center' });
  doc.line(currentX + colWidths.receipt, y, currentX + colWidths.receipt, y + headerHeight);
  currentX += colWidths.receipt;

  // Payment
  doc.text('Payment', currentX + colWidths.payment / 2, y + 4.6, { align: 'center' });
  doc.line(currentX + colWidths.payment, y, currentX + colWidths.payment, y + headerHeight);
  currentX += colWidths.payment;

  // Balance
  doc.text('Balance', currentX + colWidths.balance / 2, y + 4.6, { align: 'center' });

  y += headerHeight;

  // Draw Data Rows & Fill Ledger lines down the sheet
  const transactions = statement.transactions || [];
  const maxTableBottom = pageHeight - 42; // Leave room for summary and signatures
  const minRows = 16;
  const totalRowsTarget = Math.max(minRows, transactions.length);

  for (let i = 0; i < totalRowsTarget; i++) {
    // If we finished real transactions and reached the bottom threshold, stop filling blank rows
    if (i >= transactions.length && (y + 6.0 > maxTableBottom)) {
      break;
    }

    const tx = transactions[i];
    const rawParticulars = tx && tx.particulars ? (typeof tx.particulars === 'string' ? tx.particulars : String(tx.particulars || '')) : '';

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);

    // Compute wrapped text lines for particulars to ensure it NEVER overlaps to the next column
    const maxPartTextWidth = colWidths.particulars - 4.5;
    const particularsLines: string[] = rawParticulars
      ? doc.splitTextToSize(rawParticulars.trim(), maxPartTextWidth)
      : [];

    const lineCount = Math.max(1, particularsLines.length);
    // Expand cell height dynamically to fit all lines cleanly
    const dynamicRowHeight = lineCount === 1 ? 6.0 : Math.max(6.0, 3.8 + (lineCount * 3.4));
    const rowY = y;
    const midY = rowY + (dynamicRowHeight / 2) + 1.2;

    // Row border
    doc.setDrawColor(0, 0, 0);
    doc.rect(tableStartX, rowY, contentWidth, dynamicRowHeight);

    let cellX = tableStartX;

    // 1. Date
    if (tx && tx.date) {
      doc.text(tx.date, cellX + colWidths.date / 2, midY, { align: 'center' });
    }
    doc.line(cellX + colWidths.date, rowY, cellX + colWidths.date, rowY + dynamicRowHeight);
    cellX += colWidths.date;

    // 2. HOA
    if (tx && tx.hoa) {
      const hoaStr = typeof tx.hoa === 'string' ? tx.hoa : String(tx.hoa || '');
      doc.text(hoaStr.substring(0, 16), cellX + colWidths.hoa / 2, midY, { align: 'center' });
    }
    doc.line(cellX + colWidths.hoa, rowY, cellX + colWidths.hoa, rowY + dynamicRowHeight);
    cellX += colWidths.hoa;

    // 3. Particulars (Render each line cleanly within cell width)
    if (particularsLines.length > 0) {
      const firstLineY = lineCount === 1 ? midY : (rowY + 3.8);
      particularsLines.forEach((pLine, pIdx) => {
        doc.text(pLine, cellX + 2, firstLineY + (pIdx * 3.4));
      });
    }
    doc.line(cellX + colWidths.particulars, rowY, cellX + colWidths.particulars, rowY + dynamicRowHeight);
    cellX += colWidths.particulars;

    // 4. Receipt
    if (tx && tx.receiptAmount && tx.receiptAmount > 0) {
      doc.setFont('helvetica', 'bold');
      doc.text(tx.receiptAmount.toFixed(2), cellX + colWidths.receipt - 2, midY, { align: 'right' });
      doc.setFont('helvetica', 'normal');
    }
    doc.line(cellX + colWidths.receipt, rowY, cellX + colWidths.receipt, rowY + dynamicRowHeight);
    cellX += colWidths.receipt;

    // 5. Payment
    if (tx && tx.paymentAmount && tx.paymentAmount > 0) {
      doc.setFont('helvetica', 'bold');
      doc.text(tx.paymentAmount.toFixed(2), cellX + colWidths.payment - 2, midY, { align: 'right' });
      doc.setFont('helvetica', 'normal');
    }
    doc.line(cellX + colWidths.payment, rowY, cellX + colWidths.payment, rowY + dynamicRowHeight);
    cellX += colWidths.payment;

    // 6. Balance
    if (tx && tx.balance !== undefined) {
      doc.setFont('helvetica', 'bold');
      if (tx.balance < 0) {
        doc.setTextColor(220, 38, 38); // Red color for negative balance
      } else {
        doc.setTextColor(0, 0, 0); // Black color
      }
      doc.text(tx.balance.toFixed(2), cellX + colWidths.balance - 2, midY, { align: 'right' });
      doc.setTextColor(0, 0, 0);
      doc.setFont('helvetica', 'normal');
    }

    y += dynamicRowHeight;
  }

  // Summary Totals Row
  y += 3.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(`Total Receipts: QAR ${statement.totalReceipts.toFixed(2)}    •    Total Payments: QAR ${statement.totalPayments.toFixed(2)}    •    Closing Balance: `, margin + 2, y);
  
  const textBeforeClosing = `Total Receipts: QAR ${statement.totalReceipts.toFixed(2)}    •    Total Payments: QAR ${statement.totalPayments.toFixed(2)}    •    Closing Balance: `;
  const textWidth = doc.getTextWidth(textBeforeClosing);
  if (statement.closingBalance < 0) {
    doc.setTextColor(220, 38, 38);
  } else {
    doc.setTextColor(0, 0, 0);
  }
  doc.text(`QAR ${statement.closingBalance.toFixed(2)}`, margin + 2 + textWidth, y);
  doc.setTextColor(0, 0, 0);

  // Signatures Section at the Bottom
  y = pageHeight - 32;

  // Left: Prepared By
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Prepared By', margin + 4, y);
  doc.setLineWidth(0.3);
  doc.setDrawColor(0, 0, 0);
  doc.line(margin + 4, y + 12, margin + 50, y + 12);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(statement.preparedBy || 'Petty Cash Custodian', margin + 4, y + 17);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(statement.preparedByDesignation || 'Custodian / Finance', margin + 4, y + 21);

  // Right: Approved By
  const rightSignX = margin + contentWidth - 55;
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Approved By', rightSignX, y);
  doc.line(rightSignX, y + 12, rightSignX + 50, y + 12);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(statement.approvedBy || 'General Manager', rightSignX, y + 17);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(statement.approverDesignation || 'General Manager', rightSignX, y + 21);

  return doc;
}

export async function downloadPettyCashPDF(statement: PettyCashMonthlyStatement, company?: CompanyProfile | null) {
  const resolvedCompany = company || getStoredCompanyProfile();
  const logoDataUrl = await getCompanyLogoDataUrl(resolvedCompany?.logo);
  const doc = generatePettyCashStatementPDF(statement, logoDataUrl, company);
  const cleanPeriod = statement.periodLabel.replace(/\s+/g, '_');
  const deptSlug = (statement.department || 'HR').replace(/[^a-zA-Z0-9]/g, '_');
  const compSlug = getCompanySlug(resolvedCompany?.name || DEFAULT_COMPANY_NAME_EN);
  doc.save(`${compSlug}_Petty_Cash_Statement_${deptSlug}_${cleanPeriod}.pdf`);
}

export async function openPettyCashPrintWindow(statement: PettyCashMonthlyStatement, company?: CompanyProfile | null) {
  try {
    const resolvedCompany = company || getStoredCompanyProfile();
    const logoDataUrl = await getCompanyLogoDataUrl(resolvedCompany?.logo);
    const doc = generatePettyCashStatementPDF(statement, logoDataUrl, company);
    doc.autoPrint({ variant: 'non-conform' });
    const cleanPeriod = statement.periodLabel.replace(/\s+/g, '_');
    const deptSlug = (statement.department || 'HR').replace(/[^a-zA-Z0-9]/g, '_');
    const compSlug = getCompanySlug(resolvedCompany?.name || DEFAULT_COMPANY_NAME_EN);
    doc.save(`${compSlug}_Petty_Cash_Statement_${deptSlug}_${cleanPeriod}.pdf`);
  } catch (err) {
    console.error('Error preparing printable petty cash statement, downloading fallback:', err);
    await downloadPettyCashPDF(statement, company);
  }
}

