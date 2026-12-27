import jsPDF from 'jspdf';
import { CompanyProfile, VisaRenewalRequisition } from '../types';
import { COMPANY_LOGO_URL, getCompanyLogoDataUrl } from './pettyCashPdfGenerator';
import { downloadBlobFile, printHtmlViaIframe } from './printIframe';
import { DEFAULT_COMPANY_NAME_EN, getCompanyShortName, getCompanySlug } from './companyBrandSync';
import { escapeHtml } from './qatarDateMoney';

/**
 * Generates an official HR Petty Cash Requisition PDF
 * for Visa / QID renewals addressed to Accounts Department through General Manager from HR Department.
 * Follows the corporate header theme matching Leave Salary Settlement & HR Petty Cash Statement.
 */
export function generateVisaRenewalPDF(
  req: VisaRenewalRequisition,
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
  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const compShort = getCompanyShortName(compName);
  const compInitials = compShort.slice(0, 2).toUpperCase() || 'CO';
  const crNo = company?.crNumber?.trim() || '';
  const compAddress = company?.address?.trim() || '';

  // Header Section (Matches Corporate Header Theme)
  const logoToUse = logoDataUrl || company?.logo || COMPANY_LOGO_URL;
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
  doc.setFontSize(12.5);
  doc.text('HR PETTY CASH REQUISITION - VISA / QID RENEWAL', centerX, margin + 6, { align: 'center' });

  // 2. Company Name in Sky-700
  doc.setTextColor(2, 132, 199);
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

  // 4. Subtitle Badges (Ref, Date, Period)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(
    `Ref No: ${req.reqNumber}    •    Date: ${req.date}    •    Target Period: ${req.periodLabel}`,
    centerX,
    margin + 18.5,
    { align: 'center' }
  );

  // Top Divider line
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.35);
  doc.line(margin, margin + 21, margin + contentWidth, margin + 21);

  // Routing Memo Box (TO: Accounts, THROUGH: General Manager, FROM: HR Department)
  let curY = margin + 23;
  const memoH = 22;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.rect(margin, curY, contentWidth, memoH, 'FD');

  doc.setFontSize(8);
  const leftColX = margin + 3;
  const midColX = margin + contentWidth * 0.48;

  // TO
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('TO:', leftColX, curY + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text(req.toDepartment || 'Accounts & Finance Department', leftColX + 10, curY + 4.5);

  // THROUGH
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('THROUGH:', midColX, curY + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text(`${req.throughManager || 'General Manager'} (${req.throughDesignation || 'GM Operations'})`, midColX + 18, curY + 4.5);

  // FROM
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('FROM:', leftColX, curY + 9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text(`${req.fromDepartment || 'HR Department'} (${req.preparedBy || 'HR Manager'} - ${req.preparedByDesignation || 'HR Manager'})`, leftColX + 12, curY + 9.5);

  // DATE
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('DATE:', midColX, curY + 9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text(req.date, midColX + 18, curY + 9.5);

  // SUBJECT
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('SUBJECT:', leftColX, curY + 15);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(2, 132, 199);
  doc.text(`Request for Petty Cash Disbursement for Visa / QID Renewals (${req.periodLabel})`, leftColX + 16, curY + 15);

  // Formal Justification Paragraph
  curY += memoH + 3.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 41, 59);
  const narrativeText = `Please arrange to disburse the required petty cash amount of QAR ${req.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} to the HR Department for processing the official Qatar Residence Permit (QID) and Work Visa renewals for the following ${req.totalEmployees} employee(s) expiring in ${req.periodLabel}. Standard MOI renewal fee is QAR ${req.standardFeePerPerson.toFixed(2)} per person.`;
  const splitNarrative = doc.splitTextToSize(narrativeText, contentWidth);
  doc.text(splitNarrative, margin, curY);
  curY += (splitNarrative.length * 3.6) + 2.5;

  // Executive Metric Strip
  const stripH = 9;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, curY, contentWidth, stripH, 'FD');

  const cellW = contentWidth / 4;
  doc.setFontSize(7);

  // Metric 1: Month
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('EXPIRY PERIOD:', margin + 3, curY + 3.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(req.periodLabel, margin + 3, curY + 7);

  // Metric 2: Total Employees
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('EMPLOYEES COUNT:', margin + cellW + 3, curY + 3.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`${req.totalEmployees} Person(s)`, margin + cellW + 3, curY + 7);

  // Metric 3: Fee per person
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('STD. FEE / HEAD:', margin + cellW * 2 + 3, curY + 3.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`QAR ${req.standardFeePerPerson.toFixed(2)}`, margin + cellW * 2 + 3, curY + 7);

  // Metric 4: Total Amount Requested
  doc.setFillColor(254, 243, 199);
  doc.rect(margin + cellW * 3, curY, cellW, stripH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(180, 83, 9);
  doc.text('TOTAL REQUESTED:', margin + cellW * 3 + 3, curY + 3.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(180, 83, 9);
  doc.setFontSize(8);
  doc.text(`QAR ${req.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, margin + cellW * 3 + 3, curY + 7.2);

  curY += stripH + 4;

  // Table Columns Definition
  interface ColDef {
    header: string;
    width: number;
    align: 'left' | 'center' | 'right';
  }

  const columns: ColDef[] = [
    { header: 'SL', width: 8, align: 'center' },
    { header: 'EMP NO', width: 14, align: 'center' },
    { header: 'EMPLOYEE NAME', width: 44, align: 'left' },
    { header: 'DESIGNATION', width: 34, align: 'left' },
    { header: 'PROJECT / DEPT', width: 30, align: 'left' },
    { header: 'QID NUMBER', width: 22, align: 'center' },
    { header: 'EXPIRY DATE', width: 17, align: 'center' },
    { header: 'FEE (QAR)', width: 17, align: 'right' }
  ];

  // Draw Table Header
  const headerHeight = 6.5;
  doc.setFillColor(2, 132, 199); // Sky-700 brand theme
  doc.rect(margin, curY, contentWidth, headerHeight, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);

  let curX = margin;
  columns.forEach((col) => {
    const textX =
      col.align === 'center'
        ? curX + col.width / 2
        : col.align === 'right'
        ? curX + col.width - 2
        : curX + 2;
    doc.text(col.header, textX, curY + 4.3, { align: col.align });
    curX += col.width;
  });

  curY += headerHeight;

  // Table Body Rows
  const rowHeight = 6.2;
  req.items.forEach((item, idx) => {
    // Check for page overflow
    if (curY + rowHeight > pageHeight - 38) {
      doc.addPage();
      curY = margin + 10;
      // Re-draw small header on subsequent pages
      doc.setFillColor(2, 132, 199);
      doc.rect(margin, curY, contentWidth, headerHeight, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      let rX = margin;
      columns.forEach((col) => {
        const textX =
          col.align === 'center'
            ? rX + col.width / 2
            : col.align === 'right'
            ? rX + col.width - 2
            : rX + 2;
        doc.text(col.header, textX, curY + 4.3, { align: col.align });
        rX += col.width;
      });
      curY += headerHeight;
    }

    // Alternating row background
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, curY, contentWidth, rowHeight, 'F');
    }

    // Row borders
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(margin, curY + rowHeight, margin + contentWidth, curY + rowHeight);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);

    let cellX = margin;

    // 1. SL
    doc.text(String(idx + 1), cellX + columns[0].width / 2, curY + 4.1, { align: 'center' });
    cellX += columns[0].width;

    // 2. Emp No
    doc.setFont('helvetica', 'bold');
    doc.text(item.empNo || '-', cellX + columns[1].width / 2, curY + 4.1, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    cellX += columns[1].width;

    // 3. Name
    const cleanName = item.name.length > 28 ? item.name.substring(0, 26) + '...' : item.name;
    doc.text(cleanName, cellX + 2, curY + 4.1);
    cellX += columns[2].width;

    // 4. Designation
    const cleanDesig = item.designation.length > 22 ? item.designation.substring(0, 20) + '...' : item.designation;
    doc.text(cleanDesig, cellX + 2, curY + 4.1);
    cellX += columns[3].width;

    // 5. Dept / Project
    const rawProj = item.project || item.department || '-';
    const cleanProj = rawProj.length > 18 ? rawProj.substring(0, 16) + '..' : rawProj;
    doc.text(cleanProj, cellX + 2, curY + 4.1);
    cellX += columns[4].width;

    // 6. QID
    doc.text(item.qid || '-', cellX + columns[5].width / 2, curY + 4.1, { align: 'center' });
    cellX += columns[5].width;

    // 7. Expiry Date
    doc.text(item.expiryDate || '-', cellX + columns[6].width / 2, curY + 4.1, { align: 'center' });
    cellX += columns[6].width;

    // 8. Fee (QAR)
    doc.setFont('helvetica', 'bold');
    doc.text(item.totalAmount.toFixed(2), cellX + columns[7].width - 2, curY + 4.1, { align: 'right' });

    curY += rowHeight;
  });

  // Table Summary / Total Row
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, curY, contentWidth, 7, 'F');
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.3);
  doc.line(margin, curY, margin + contentWidth, curY);
  doc.line(margin, curY + 7, margin + contentWidth, curY + 7);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(0, 0, 0);
  doc.text(`TOTAL FOR ${req.totalEmployees} EMPLOYEES:`, margin + contentWidth - 45, curY + 4.6, { align: 'right' });
  doc.setTextColor(180, 83, 9);
  doc.text(`QAR ${req.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, margin + contentWidth - 2, curY + 4.6, { align: 'right' });

  curY += 10;

  // 3-Tier Endorsement / Signatures Block (Prepared by HR -> Through GM -> Approved by Accounts)
  // Check page overflow for signature block
  if (curY + 29 > pageHeight - 12) {
    doc.addPage();
    curY = margin + 15;
  }

  const sigBoxW = (contentWidth - 6) / 3;
  const sigBoxH = 25;

  // Box 1: Prepared By (HR Department)
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, curY, sigBoxW, sigBoxH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(15, 23, 42);
  doc.text('1. PREPARED BY (HR DEPARTMENT)', margin + 3, curY + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Name: ${req.preparedBy || 'HR Manager'}`, margin + 3, curY + 8.5);
  doc.text(`Designation: ${req.preparedByDesignation || 'HR Manager'}`, margin + 3, curY + 12);
  doc.text(`Signature: ______________________`, margin + 3, curY + 16.5);
  doc.text(`Date: ${req.date}`, margin + 3, curY + 20.5);

  // Box 2: Recommended & Forwarded Through (General Manager)
  const box2X = margin + sigBoxW + 3;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(box2X, curY, sigBoxW, sigBoxH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(15, 23, 42);
  doc.text('2. THROUGH (GENERAL MANAGER)', box2X + 3, curY + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Name: ${req.throughManager || 'General Manager'}`, box2X + 3, curY + 8.5);
  doc.text(`Designation: ${req.throughDesignation || 'GM Operations'}`, box2X + 3, curY + 12);

  const isGMApproved = Boolean(
    req.approvedByGM || 
    req.status === 'Approved by GM' || 
    req.status === 'Disbursed by Accounts' || 
    req.status === 'Completed'
  );

  if (isGMApproved) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(5, 150, 105); // emerald-600
    doc.text('[✓] APPROVED & ENDORSED', box2X + 3, curY + 16.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(71, 85, 105);
    const endorser = req.approvedByGM || (req.throughManager ? `${req.throughManager} (${req.throughDesignation || 'GM Operations'})` : 'General Manager (GM Operations)');
    const cleanEndorser = endorser.length > 25 ? endorser.substring(0, 23) + '..' : endorser;
    doc.text(`By: ${cleanEndorser}`, box2X + 3, curY + 20.5);
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(51, 65, 85);
    doc.text(`Signature: ______________________`, box2X + 3, curY + 16.5);
    doc.text(`Date: __________________________`, box2X + 3, curY + 20.5);
  }

  // Box 3: Approved & Disbursed By (Accounts Department)
  const box3X = margin + (sigBoxW * 2) + 6;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(box3X, curY, sigBoxW, sigBoxH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(15, 23, 42);
  doc.text('3. TO & DISBURSED BY (ACCOUNTS)', box3X + 3, curY + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Department: Accounts & Finance`, box3X + 3, curY + 8.5);

  const isDisbursed = req.status === 'Disbursed by Accounts' || req.status === 'Completed';

  if (isDisbursed) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(5, 150, 105); // emerald-600
    doc.text('[✓] DISBURSED VIA PETTY CASH', box3X + 3, curY + 12.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Voucher: ${req.pettyCashVoucherNo || 'Disbursed'}`, box3X + 3, curY + 16.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(71, 85, 105);
    const disburseDate = req.disbursedAt ? new Date(req.disbursedAt).toLocaleDateString('en-GB') : req.date;
    doc.text(`Disbursed Date: ${disburseDate}`, box3X + 3, curY + 20.5);
  } else if (req.status === 'Approved by GM') {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.2);
    doc.setTextColor(180, 83, 9); // amber-600
    doc.text(`Status: Awaiting Accounts Disbursement`, box3X + 3, curY + 12.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(51, 65, 85);
    doc.text(`Voucher: ___________________`, box3X + 3, curY + 16.5);
    doc.text(`Disbursed By: ___________________`, box3X + 3, curY + 20.5);
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(`Status: Pending GM Endorsement`, box3X + 3, curY + 12.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(51, 65, 85);
    doc.text(`Payment: [  ] Cash   [  ] Cheque`, box3X + 3, curY + 16.5);
    doc.text(`Disbursed By: ___________________`, box3X + 3, curY + 20.5);
  }

  // Footer Note
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${compName} HR System • Official Corporate Requisition for QID & Visa Renewals • Doha, Qatar`,
    centerX,
    pageHeight - 5,
    { align: 'center' }
  );

  return doc;
}

/**
 * Downloads the Visa Renewal Requisition PDF file.
 */
export async function downloadVisaRenewalPDF(req: VisaRenewalRequisition, company?: CompanyProfile | null) {
  const logoDataUrl = await getCompanyLogoDataUrl(company?.logo || COMPANY_LOGO_URL);
  const doc = generateVisaRenewalPDF(req, logoDataUrl, company);
  const cleanRef = req.reqNumber.replace(/[\/\s]/g, '_');
  const compSlug = getCompanySlug(company?.name || DEFAULT_COMPANY_NAME_EN);
  doc.save(`${compSlug}_Visa_Renewal_Requisition_${cleanRef}.pdf`);
}

/**
 * Opens browser print dialog for the Visa Renewal Requisition PDF.
 */
export async function openVisaRenewalPrintWindow(req: VisaRenewalRequisition, company?: CompanyProfile | null) {
  try {
    const logoDataUrl = await getCompanyLogoDataUrl(company?.logo || COMPANY_LOGO_URL);
    const doc = generateVisaRenewalPDF(req, logoDataUrl, company);
    const pdfBlob = doc.output('blob');
    const cleanRef = req.reqNumber.replace(/[\/\s]/g, '_');
    const compSlug = getCompanySlug(company?.name || DEFAULT_COMPANY_NAME_EN);
    downloadBlobFile(pdfBlob, `${compSlug}_Visa_Renewal_Requisition_${cleanRef}.pdf`);
  } catch (err) {
    console.error('Error exporting PDF, downloading fallback:', err);
    await downloadVisaRenewalPDF(req, company);
  }
}

/**
 * Direct HTML Print functionality to print the list of expiring employees on monthly basis.
 */
export function printExpiringEmployeesList(
  monthLabel: string,
  employees: {
    sl: number;
    empNo: string;
    name: string;
    designation: string;
    department: string;
    project: string;
    qid: string;
    passportNo: string;
    visaExpiry: string;
    qidExpiry: string;
    fee: number;
  }[],
  signatories?: {
    preparedByName?: string;
    preparedByRole?: string;
    throughManagerName?: string;
    throughManagerRole?: string;
  },
  company?: CompanyProfile | null
) {

  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const crNo = company?.crNumber?.trim() || '';
  const compAddress = company?.address?.trim() || '';
  const logoUrl = company?.logo || COMPANY_LOGO_URL;
  const totalFee = employees.reduce((sum, e) => sum + e.fee, 0);
  const prepName = signatories?.preparedByName || 'HR Manager';
  const prepRole = signatories?.preparedByRole || 'HR Manager';
  const gmName = signatories?.throughManagerName || 'General Manager';
  const gmRole = signatories?.throughManagerRole || 'GM Operations';

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <title>${escapeHtml(compName.toUpperCase())} - Visa Expiring Employees (${escapeHtml(monthLabel)})</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: 11px;
    }
    .header-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 12px;
      border-bottom: 2px solid #0284c7;
      padding-bottom: 8px;
    }
    .logo-cell {
      width: 80px;
      vertical-align: middle;
    }
    .logo-img {
      width: 70px;
      height: 70px;
      object-fit: contain;
    }
    .title-cell {
      text-align: center;
      vertical-align: middle;
    }
    .doc-title {
      font-size: 16px;
      font-weight: 800;
      color: #0f172a;
      letter-spacing: 0.5px;
      margin: 0 0 4px 0;
      text-transform: uppercase;
    }
    .company-title {
      font-size: 13px;
      font-weight: 700;
      color: #0284c7;
      margin: 0 0 3px 0;
    }
    .company-meta {
      font-size: 9px;
      color: #475569;
      margin: 0 0 4px 0;
    }
    .memo-box {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 10px 12px;
      margin-bottom: 14px;
    }
    .memo-row {
      display: flex;
      margin-bottom: 4px;
      font-size: 11px;
    }
    .memo-label {
      width: 90px;
      font-weight: bold;
      color: #1e293b;
    }
    .memo-value {
      flex: 1;
      color: #334155;
    }
    .highlight-subject {
      color: #0284c7;
      font-weight: bold;
    }
    .table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 16px;
      font-size: 10px;
    }
    .table th {
      background-color: #0284c7;
      color: #ffffff;
      text-align: left;
      padding: 6px 8px;
      font-weight: bold;
      font-size: 9px;
      text-transform: uppercase;
      border: 1px solid #0284c7;
    }
    .table td {
      padding: 6px 8px;
      border: 1px solid #e2e8f0;
      color: #1e293b;
    }
    .table tr:nth-child(even) {
      background-color: #f8fafc;
    }
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .total-row td {
      background-color: #f1f5f9;
      font-weight: bold;
      font-size: 11px;
      border-top: 2px solid #0f172a;
    }
    .signatures-grid {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 12px;
      margin-top: 20px;
    }
    .sig-card {
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      border-radius: 6px;
      padding: 10px;
    }
    .sig-title {
      font-weight: bold;
      font-size: 10px;
      color: #0f172a;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 4px;
      margin-bottom: 6px;
    }
    .sig-line {
      margin-top: 20px;
      border-top: 1px dashed #94a3b8;
      padding-top: 4px;
      font-size: 9px;
      color: #475569;
    }
  </style>
</head>
<body>
  <table class="header-table">
    <tr>
      <td class="logo-cell">
        <img src="${logoUrl}" class="logo-img" alt="Company Logo" />
      </td>
      <td class="title-cell">
        <div class="doc-title">HR PETTY CASH REQUISITION - VISA / QID RENEWAL</div>
        <div class="company-title">${escapeHtml(compName.toUpperCase())}</div>
        <div class="company-meta">CR NUMBER: ${escapeHtml(crNo)}, ${escapeHtml(compAddress)}</div>
        <div style="font-weight: bold; font-size: 10px; color: #0284c7;">
          Report Period: ${monthLabel} &bull; Generated on: ${new Date().toLocaleDateString('en-GB')}
        </div>
      </td>
    </tr>
  </table>

  <div class="memo-box">
    <div class="memo-row">
      <div class="memo-label">TO:</div>
      <div class="memo-value">Accounts &amp; Finance Department</div>
      <div class="memo-label">THROUGH:</div>
      <div class="memo-value">General Manager (${gmName} - ${gmRole})</div>
    </div>
    <div class="memo-row">
      <div class="memo-label">FROM:</div>
      <div class="memo-value">HR Department (${prepName} - ${prepRole})</div>
      <div class="memo-label">DATE:</div>
      <div class="memo-value">${new Date().toLocaleDateString('en-GB')}</div>
    </div>
    <div class="memo-row" style="margin-top: 4px;">
      <div class="memo-label">SUBJECT:</div>
      <div class="memo-value highlight-subject">Requisition for Petty Cash Disbursement for Visa &amp; QID Renewals (${monthLabel})</div>
    </div>
    <div style="margin-top: 6px; font-size: 10px; color: #475569; line-height: 1.4;">
      Please find below the official list of <strong>${employees.length} employee(s)</strong> whose visas/QIDs expire in <strong>${monthLabel}</strong>. We kindly request petty cash advance/disbursement of <strong>QAR ${totalFee.toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong> to process urgent renewals through the MOI Metrash2 portal.
    </div>
  </div>

  <table class="table">
    <thead>
      <tr>
        <th class="text-center" style="width: 30px;">Sl</th>
        <th class="text-center" style="width: 55px;">Emp No</th>
        <th>Employee Name</th>
        <th>Designation</th>
        <th>Department / Project</th>
        <th class="text-center">QID Number</th>
        <th class="text-center">Passport No</th>
        <th class="text-center">Visa/QID Expiry</th>
        <th class="text-right" style="width: 80px;">Fee (QAR)</th>
      </tr>
    </thead>
    <tbody>
      ${employees.map(e => `
        <tr>
          <td class="text-center">${e.sl}</td>
          <td class="text-center"><strong>${e.empNo}</strong></td>
          <td><strong>${e.name}</strong></td>
          <td>${e.designation}</td>
          <td>${e.project || e.department}</td>
          <td class="text-center">${e.qid}</td>
          <td class="text-center">${e.passportNo}</td>
          <td class="text-center" style="color: #b91c1c; font-weight: bold;">${e.visaExpiry || e.qidExpiry}</td>
          <td class="text-right"><strong>${e.fee.toFixed(2)}</strong></td>
        </tr>
      `).join('')}
      <tr class="total-row">
        <td colspan="8" class="text-right">TOTAL REQUESTED FOR ${employees.length} EMPLOYEE(S):</td>
        <td class="text-right" style="color: #0284c7;">QAR ${totalFee.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
      </tr>
    </tbody>
  </table>

  <div class="signatures-grid">
    <div class="sig-card">
      <div class="sig-title">1. PREPARED BY (HR DEPARTMENT)</div>
      <div><strong>${prepName}</strong></div>
      <div style="color: #64748b; font-size: 9px;">${prepRole}</div>
      <div class="sig-line">Signature &amp; Date</div>
    </div>
    <div class="sig-card">
      <div class="sig-title">2. THROUGH (GENERAL MANAGER)</div>
      <div><strong>${gmName}</strong></div>
      <div style="color: #64748b; font-size: 9px;">${gmRole}</div>
      <div class="sig-line">Signature &amp; Date</div>
    </div>
    <div class="sig-card">
      <div class="sig-title">3. APPROVED &amp; DISBURSED BY</div>
      <div><strong>Accounts &amp; Finance Dept</strong></div>
      <div style="color: #64748b; font-size: 9px;">[ &check; ] Cash Advance &bull; [ &check; ] Ledger Posted</div>
      <div class="sig-line">Signature &amp; Date</div>
    </div>
  </div>

  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 500);
    };
  </script>
  </body>
</html>
  `;

  printHtmlViaIframe(htmlContent, 'visa-renewal-list-print-iframe');
}
