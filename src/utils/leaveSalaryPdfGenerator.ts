import jsPDF from 'jspdf';
import html2canvas from 'html2canvas-pro';
import { LeaveSalarySettlement, CompanyProfile, Employee } from '../types';
import { COMPANY_LOGO_URL } from '../components/CompanyLogo';
import { numberToQARWords } from './payslipGenerator';
import { getEmployeeCategory } from './categoryUtils';
import { DEFAULT_COMPANY_NAME_EN, getCompanyShortName } from './companyBrandSync';

/**
 * Returns the company logo URL for vector and voucher rendering without any artificial borders.
 */
export async function getRoundCompanyLogoDataUrl(): Promise<string> {
  return COMPANY_LOGO_URL;
}

/**
 * Downloads a high-resolution A4 PDF of the Leave Salary Settlement Voucher.
 * Uses html2canvas to capture the exact styled DOM element and embeds into jsPDF,
 * with an automatic high-fidelity vector PDF fallback if canvas capture encounters any issue.
 */
export async function downloadVoucherPdf(
  elementId: string,
  settlement: LeaveSalarySettlement,
  company?: CompanyProfile,
  employee?: Employee,
  previousSettlements: LeaveSalarySettlement[] = []
): Promise<boolean> {
  const element = document.getElementById(elementId);
  const cleanEmpName = (settlement.employeeName || 'Employee').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `Leave_Settlement_Voucher_${settlement.voucherNumber}_${cleanEmpName}.pdf`;

  // Pre-load round logo in background so it's instantly available
  const roundLogoUrl = await getRoundCompanyLogoDataUrl();

  if (element) {
    try {
      const canvas = await html2canvas(element, {
        scale: 2.5, // High DPI for crystal-clear text and borders
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: '#ffffff'
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pageWidth = 210;
      const pageHeight = 297;
      const margin = 10;
      const printableWidth = pageWidth - (margin * 2);
      const imgHeight = (canvas.height * printableWidth) / canvas.width;

      if (imgHeight <= pageHeight - (margin * 2)) {
        // Fits on a single A4 page
        pdf.addImage(imgData, 'PNG', margin, margin, printableWidth, imgHeight, undefined, 'FAST');
      } else {
        // Multi-page slicing if content exceeds single page
        let heightLeft = imgHeight;
        let position = margin;

        pdf.addImage(imgData, 'PNG', margin, position, printableWidth, imgHeight, undefined, 'FAST');
        heightLeft -= (pageHeight - margin);

        while (heightLeft > 0) {
          position = heightLeft - imgHeight;
          pdf.addPage();
          pdf.addImage(imgData, 'PNG', margin, position, printableWidth, imgHeight, undefined, 'FAST');
          heightLeft -= pageHeight;
        }
      }

      pdf.save(filename);
      return true;
    } catch (err) {
      console.warn('html2canvas capture had an issue, falling back to direct vector PDF generator:', err);
    }
  }

  // High-fidelity vector PDF fallback matching the exact Payslip Format
  return generateVectorVoucherPdf(settlement, company, filename, employee, previousSettlements, roundLogoUrl);
}

/**
 * Direct Vector PDF generator for Leave Settlement Voucher using jsPDF drawing commands.
 * Adopts the exact Payslip boxed layout, header structure, table formatting, and 4-tier signature section.
 */
export function generateVectorVoucherPdf(
  settlement: LeaveSalarySettlement,
  company?: CompanyProfile,
  customFilename?: string,
  employee?: Employee,
  previousSettlements: LeaveSalarySettlement[] = [],
  roundLogoDataUrl?: string
): boolean {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = 210;
  const margin = 10;
  const contentWidth = pageWidth - (margin * 2);

  // Exact Employee Category & Work Location matching Employee Directory
  const exactCategory = employee?.category || (settlement as any).category || getEmployeeCategory(employee || {
    designation: settlement.designation,
    department: settlement.department,
    basicSalary: settlement.monthlySalaryAmount
  });
  const exactLocation = employee?.workLocation || employee?.project || employee?.department || settlement.department || 'DOHA';
  
  // Approved By strictly from settlement or General Manager
  const approvedByName = (settlement.approvedBy || 'General Manager').replace(/\s*\([^)]*\)/g, '').trim() || 'General Manager';
  
  // Prepared By strictly from settlement or Payroll Officer
  const preparedByName = settlement.preparedBy || 'Payroll Officer';

  // Round off figures to nearest whole integer value (Up/Down)
  const roundedLeaveSalary = Math.round(settlement.leaveSalaryAmount);
  const roundedNetPayable = Math.round(settlement.netPayableQAR);
  const roundedTicket = settlement.ticketAllowanceQAR ? Math.round(settlement.ticketAllowanceQAR) : 0;
  const roundedOther = settlement.otherAllowanceQAR ? Math.round(settlement.otherAllowanceQAR) : 0;
  const roundedDeductions = settlement.deductionsQAR ? Math.round(settlement.deductionsQAR) : 0;

  // Earnings items
  const earningsList: { label: string; amount: number }[] = [
    {
      label: `Annual Leave Salary (Art. 79) [${settlement.settledDays}d @ ${settlement.dailyRate.toFixed(2)}]`,
      amount: roundedLeaveSalary
    }
  ];
  if (roundedTicket > 0) {
    earningsList.push({ label: 'Air Flight Ticket Allowance', amount: roundedTicket });
  }
  if (roundedOther > 0) {
    earningsList.push({ label: 'Other Approved Allowances', amount: roundedOther });
  }

  // Deductions items
  const deductionsList: { label: string; amount: number }[] = [];
  if (roundedDeductions > 0) {
    deductionsList.push({ label: 'Loan / Salary Advance Recovery', amount: roundedDeductions });
  }

  const totalEarnings = earningsList.reduce((sum, item) => sum + item.amount, 0);
  const totalDeductions = deductionsList.reduce((sum, item) => sum + item.amount, 0);

  // 1. Calculate History Table Height
  const historyDisplayed = previousSettlements.slice(0, 4);
  const histTableH = historyDisplayed.length > 0 ? (4.5 + (historyDisplayed.length * 4.5)) : 6.5;
  const historySectionH = 4 + histTableH + 1.5;

  // 2. Calculate Earnings & Deductions Breakdown Height
  const maxRowsCount = Math.max(earningsList.length, deductionsList.length, 3);
  const breakH = 6 + (maxRowsCount * 4.5) + 6; // table height
  const hasRemarks = Boolean(settlement.notes);

  // Calculate Outer Border Box Height to wrap content tightly
  const outerHeight = 21 + 25 + 10.5 + historySectionH + breakH + 6.5 + 8 + (hasRemarks ? 7.5 : 0) + 24;

  // Outer Border Box (Exact Payslip border styling)
  pdf.setDrawColor(0, 0, 0);
  pdf.setLineWidth(0.4);
  pdf.rect(margin, margin, contentWidth, outerHeight);

  // 2. Header Section (Leave Settlement Voucher as Main Heading in Bold)
  // Left: Anupom Logo only (no grey round around logo)
  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const compInitials = getCompanyShortName(compName).slice(0, 2).toUpperCase() || 'CO';
  try {
    const logoToUse = roundLogoDataUrl || company?.logo || COMPANY_LOGO_URL;
    pdf.addImage(logoToUse, 'PNG', margin + 3, margin + 2, 17, 17, undefined, 'FAST');
  } catch (err) {
    pdf.setTextColor(14, 116, 144);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.text(compInitials, margin + 11.5, margin + 11.5, { align: 'center' });
  }

  // Center: Leave Settlement Voucher Main Heading in Bold
  const centerX = margin + contentWidth / 2 + 5;
  pdf.setTextColor(0, 0, 0);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.text('LEAVE SETTLEMENT VOUCHER', centerX, margin + 6, { align: 'center' });

  // Company Name
  pdf.setTextColor(2, 132, 199); // Sky-700
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.text(compName.toUpperCase(), centerX, margin + 10.5, { align: 'center' });

  // CR Number & Address
  pdf.setTextColor(0, 0, 0);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.text(
    `CR NUMBER: ${company?.crNumber || ''}, ${company?.address || ''}`,
    centerX,
    margin + 14.5,
    { align: 'center' }
  );

  // Voucher Ref & Date
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.text(
    `Voucher Ref: ${settlement.voucherNumber}    •    Date: ${settlement.settlementDate}`,
    centerX,
    margin + 18.5,
    { align: 'center' }
  );

  // Top Divider line
  pdf.setDrawColor(0, 0, 0);
  pdf.setLineWidth(0.3);
  pdf.line(margin, margin + 21, margin + contentWidth, margin + 21);

  // 3. Employee Info Table (2 Columns, Exact Payslip Format)
  const infoY = margin + 21;
  const leftX = margin + 3;
  const midX = margin + contentWidth / 2 + 3;
  const col1ValX = leftX + 32;
  const col2ValX = midX + 38;
  const lineH = 4.8;

  pdf.setFontSize(8.5);

  const drawInfoRow = (
    label1: string, val1: string,
    label2: string, val2: string,
    rowY: number
  ) => {
    // Left col
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(0, 0, 0);
    pdf.text(label1, leftX, rowY);
    pdf.text(':', leftX + 28, rowY);
    pdf.setFont('helvetica', 'bold');
    pdf.text(val1, col1ValX, rowY);

    // Right col
    pdf.setFont('helvetica', 'normal');
    pdf.text(label2, midX, rowY);
    pdf.text(':', midX + 34, rowY);
    pdf.setFont('helvetica', 'bold');
    pdf.text(val2, col2ValX, rowY);
  };

  drawInfoRow('Emp ID', settlement.empNo, 'Employee Name', settlement.employeeName.toUpperCase().substring(0, 28), infoY + lineH);
  drawInfoRow('Location', exactLocation.substring(0, 24), 'Employee Category', exactCategory.substring(0, 24), infoY + lineH * 2);
  drawInfoRow('Designation', (settlement.designation || employee?.designation || 'Staff').substring(0, 24), 'Passport No./QID', settlement.qid || employee?.qid || (employee as any)?.passportNo || 'N/A', infoY + lineH * 3);
  drawInfoRow('Bank Name', `${settlement.bankName || employee?.bankName || 'QNB'}${settlement.iban ? ` - ${settlement.iban}` : (employee?.iban ? ` - ${employee.iban}` : '')}`.substring(0, 28), 'Date of Join', settlement.doj || employee?.doj || 'N/A', infoY + lineH * 4);
  drawInfoRow(
    'Basic Salary',
    `${settlement.monthlySalaryAmount.toFixed(2)} (${settlement.salaryBasis})`,
    'Daily Rate',
    `QAR ${settlement.dailyRate.toFixed(2)} / day`,
    infoY + lineH * 5
  );

  // 4. Leave Accrual & Vacation Days Matrix Bar
  const matrixY = infoY + (lineH * 5) + 1;
  const matrixH = 10;
  const matrixCols = [
    { title: 'Total Accrued', val: `${settlement.totalAccruedDays} d`, w: 26 },
    { title: 'Balance Before', val: `${settlement.balanceBeforeSettlement} d`, w: 26 },
    { title: 'Days Settled', val: `${settlement.settledDays} d`, w: 26 },
    { title: 'Balance Remaining', val: `${settlement.balanceAfterSettlement} d`, w: 30 },
    { title: 'Daily Wage (QAR)', val: settlement.dailyRate.toFixed(2), w: 30 },
    {
      title: 'Approved Vacation Period',
      val: settlement.leaveStartDate && settlement.leaveEndDate
        ? `${settlement.leaveStartDate} to ${settlement.leaveEndDate}`
        : 'Annual Leave Payout',
      w: 52
    }
  ];

  pdf.rect(margin, matrixY, contentWidth, matrixH);
  pdf.line(margin, matrixY + 4.8, margin + contentWidth, matrixY + 4.8);

  let currentMatX = margin;
  matrixCols.forEach((col, idx) => {
    if (idx > 0) {
      pdf.line(currentMatX, matrixY, currentMatX, matrixY + matrixH);
    }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(0, 0, 0);
    pdf.text(col.title, currentMatX + col.w / 2, matrixY + 3.5, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.text(col.val, currentMatX + col.w / 2, matrixY + 8.5, { align: 'center' });
    currentMatX += col.w;
  });

  // 5. Previous Leave Settled History Table
  const historyY = matrixY + matrixH + 1.5;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(0, 0, 0);
  pdf.text(
    `PREVIOUS LEAVE SETTLED HISTORY (${previousSettlements.length > 0 ? `${previousSettlements.length} prior settlement${previousSettlements.length > 1 ? 's' : ''} on record` : 'No prior settlements'})`,
    margin + 1,
    historyY + 3
  );

  if (previousSettlements.length > 0) {
    const totalPriorDays = previousSettlements.reduce((s, x) => s + x.settledDays, 0);
    const totalPriorQAR = previousSettlements.reduce((s, x) => s + Math.round(x.netPayableQAR), 0);
    pdf.setFontSize(7);
    pdf.text(`Total Prior Settled: ${totalPriorDays} days • QAR ${totalPriorQAR.toFixed(2)}`, margin + contentWidth - 1, historyY + 3, { align: 'right' });
  }

  const histTableY = historyY + 4;
  pdf.rect(margin, histTableY, contentWidth, histTableH);

  if (historyDisplayed.length > 0) {
    const histCols = [
      { title: 'Voucher #', w: 30, align: 'center' as const },
      { title: 'Settled Date', w: 24, align: 'center' as const },
      { title: 'Leave Period', w: 50, align: 'center' as const },
      { title: 'Days', w: 18, align: 'center' as const },
      { title: 'Daily Rate', w: 24, align: 'right' as const },
      { title: 'Net Paid (QAR)', w: 24, align: 'right' as const },
      { title: 'Status', w: 20, align: 'center' as const }
    ];

    // Header background line
    pdf.setFillColor(245, 245, 245);
    pdf.rect(margin, histTableY, contentWidth, 4.5, 'F');
    pdf.line(margin, histTableY + 4.5, margin + contentWidth, histTableY + 4.5);

    let hX = margin;
    histCols.forEach((col, idx) => {
      if (idx > 0) {
        pdf.line(hX, histTableY, hX, histTableY + histTableH);
      }
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.setTextColor(0, 0, 0);
      const textX = col.align === 'center' ? hX + col.w / 2 : (col.align === 'right' ? hX + col.w - 1.5 : hX + 1.5);
      pdf.text(col.title, textX, histTableY + 3.2, { align: col.align });
      hX += col.w;
    });

    // Rows
    let rY = histTableY + 4.5;
    historyDisplayed.forEach((prev, rIdx) => {
      if (rIdx > 0) {
        pdf.line(margin, rY, margin + contentWidth, rY);
      }
      let cellX = margin;
      const periodStr = prev.leaveStartDate && prev.leaveEndDate
        ? `${prev.leaveStartDate} to ${prev.leaveEndDate}`
        : 'Annual Leave Payout';

      const rowVals = [
        { text: prev.voucherNumber, bold: true, align: 'center' as const },
        { text: prev.settlementDate, bold: false, align: 'center' as const },
        { text: periodStr.substring(0, 28), bold: false, align: 'center' as const },
        { text: `${prev.settledDays} d`, bold: true, align: 'center' as const },
        { text: prev.dailyRate ? prev.dailyRate.toFixed(2) : '-', bold: false, align: 'right' as const },
        { text: Math.round(prev.netPayableQAR).toFixed(2), bold: true, align: 'right' as const },
        { text: prev.status === 'Settled / Paid' ? 'Settled' : prev.status, bold: false, align: 'center' as const }
      ];

      pdf.setFontSize(7);
      rowVals.forEach((val, cIdx) => {
        pdf.setFont('helvetica', val.bold ? 'bold' : 'normal');
        const colDef = histCols[cIdx];
        const textX = val.align === 'center' ? cellX + colDef.w / 2 : (val.align === 'right' ? cellX + colDef.w - 1.5 : cellX + 1.5);
        pdf.text(val.text, textX, rY + 3.2, { align: val.align });
        cellX += colDef.w;
      });
      rY += 4.5;
    });
  } else {
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(7.5);
    pdf.setTextColor(80, 80, 80);
    pdf.text(
      'No previous leave settlement history recorded for this employee (Initial Vacation / First Article 79 Settlement Cycle).',
      margin + contentWidth / 2,
      histTableY + 4.2,
      { align: 'center' }
    );
  }

  // 6. Earnings & Deductions Breakdown Table
  const breakY = histTableY + histTableH + 1.5;
  const halfW = contentWidth / 2;

  // Outer border & header divider
  pdf.rect(margin, breakY, contentWidth, breakH);
  pdf.line(margin + halfW, breakY, margin + halfW, breakY + breakH);
  pdf.line(margin, breakY + 5.5, margin + contentWidth, breakY + 5.5);

  // Column Sub-dividers (Amount columns)
  const earnAmtX = margin + halfW - 24;
  const dedAmtX = margin + contentWidth - 24;
  pdf.line(earnAmtX, breakY, earnAmtX, breakY + breakH);
  pdf.line(dedAmtX, breakY, dedAmtX, breakY + breakH);

  // Headers
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(0, 0, 0);
  pdf.text('Earnings', margin + 3, breakY + 4);
  pdf.text('Amount (QAR)', margin + halfW - 2, breakY + 4, { align: 'right' });
  pdf.text('Deductions', margin + halfW + 3, breakY + 4);
  pdf.text('Amount (QAR)', margin + contentWidth - 2, breakY + 4, { align: 'right' });

  // Rows
  const rowH = 4.5;
  for (let i = 0; i < maxRowsCount; i++) {
    const curY = breakY + 5.5 + (i * rowH) + 3.3;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);

    if (earningsList[i]) {
      pdf.text(earningsList[i].label.substring(0, 36), margin + 3, curY);
      pdf.text(earningsList[i].amount.toFixed(2), margin + halfW - 2, curY, { align: 'right' });
    }

    if (deductionsList[i]) {
      pdf.text(deductionsList[i].label.substring(0, 36), margin + halfW + 3, curY);
      pdf.text(deductionsList[i].amount.toFixed(2), margin + contentWidth - 2, curY, { align: 'right' });
    }
  }

  // Totals Row Divider
  const totalRowY = breakY + breakH - 5.5;
  pdf.line(margin, totalRowY, margin + contentWidth, totalRowY);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.text('Total Earnings', margin + 3, totalRowY + 4);
  pdf.text(totalEarnings.toFixed(2), margin + halfW - 2, totalRowY + 4, { align: 'right' });

  pdf.text('Total Deductions', margin + halfW + 3, totalRowY + 4);
  pdf.text(totalDeductions.toFixed(2), margin + contentWidth - 2, totalRowY + 4, { align: 'right' });

  // 7. Net Payable Banner
  const netBannerY = breakY + breakH;
  const netBannerH = 6.5;
  pdf.rect(margin, netBannerY, contentWidth, netBannerH);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.text('NET SALARY PAYABLE:', margin + 3, netBannerY + 4.5);
  pdf.setFontSize(9.5);
  pdf.text(`QAR ${roundedNetPayable.toFixed(2)}`, margin + 50, netBannerY + 4.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  const wordsText = `(${numberToQARWords(roundedNetPayable)})`;
  pdf.text(wordsText.substring(0, 75), margin + contentWidth - 3, netBannerY + 4.5, { align: 'right' });

  // 8. Payment Mode Table
  const payTableY = netBannerY + netBannerH;
  const payTableH = 7.5;
  pdf.rect(margin, payTableY, contentWidth, payTableH);
  pdf.line(margin, payTableY + 3.8, margin + contentWidth, payTableY + 3.8);

  const pCol1 = margin + 50;
  const pCol2 = margin + 135;
  pdf.line(pCol1, payTableY, pCol1, payTableY + payTableH);
  pdf.line(pCol2, payTableY, pCol2, payTableY + payTableH);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.text('Payment Mode', margin + 3, payTableY + 2.8);
  pdf.text('Disbursement Details / Bank', pCol1 + 3, payTableY + 2.8);
  pdf.text('Net Transfer Amount', margin + contentWidth - 3, payTableY + 2.8, { align: 'right' });

  pdf.setFont('helvetica', 'normal');
  pdf.text(settlement.paymentMethod || 'Bank Transfer (WPS)', margin + 3, payTableY + 6.6);
  pdf.text(
    `${settlement.bankName || employee?.bankName || 'QNB'}${settlement.iban ? ` - ${settlement.iban}` : (employee?.iban ? ` - ${employee.iban}` : '')}`.substring(0, 48),
    pCol1 + 3,
    payTableY + 6.6
  );
  pdf.setFont('helvetica', 'bold');
  pdf.text(`QAR ${roundedNetPayable.toFixed(2)}`, margin + contentWidth - 3, payTableY + 6.6, { align: 'right' });

  // Remarks if present
  let currentAfterPayY = payTableY + payTableH + 1;
  if (hasRemarks) {
    pdf.rect(margin, currentAfterPayY, contentWidth, 6.5);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.text('Remarks: ', margin + 3, currentAfterPayY + 4.2);
    pdf.setFont('helvetica', 'normal');
    pdf.text(settlement.notes.substring(0, 110), margin + 18, currentAfterPayY + 4.2);
    currentAfterPayY += 7.5;
  }

  // 9. 4-Column Official Signatures
  // Columns: Prepared By Payroll Officer, Reviewed By HR Manager, Approved By General Manager, Beneficiary Receipt
  const sigBoxY = currentAfterPayY + 1;
  const sigBoxH = 22;
  pdf.rect(margin, sigBoxY, contentWidth, sigBoxH);

  const sigColW = contentWidth / 4;
  for (let i = 1; i < 4; i++) {
    pdf.line(margin + (i * sigColW), sigBoxY, margin + (i * sigColW), sigBoxY + sigBoxH);
  }

  // Signatory Column 1: Prepared By Payroll Officer
  const sc1Center = margin + sigColW / 2;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(0, 0, 0);
  pdf.text('PREPARED BY', sc1Center, sigBoxY + 4.5, { align: 'center' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.text(preparedByName, sc1Center, sigBoxY + 8.2, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6);
  pdf.setTextColor(80, 80, 80);
  pdf.text('Payroll Department', sc1Center, sigBoxY + 11.5, { align: 'center' });

  pdf.setDrawColor(120, 120, 120);
  pdf.line(margin + 4, sigBoxY + 17, margin + sigColW - 4, sigBoxY + 17);
  pdf.setFont('helvetica', 'italic');
  pdf.setFontSize(6);
  pdf.text('Signature & Date', sc1Center, sigBoxY + 20.2, { align: 'center' });

  // Signatory Column 2: Reviewed By HR Manager
  const sc2Center = margin + sigColW + sigColW / 2;
  pdf.setDrawColor(0, 0, 0);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(0, 0, 0);
  pdf.text('REVIEWED BY', sc2Center, sigBoxY + 4.5, { align: 'center' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.text(settlement.reviewedBy || 'HR Manager', sc2Center, sigBoxY + 8.2, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6);
  pdf.setTextColor(80, 80, 80);
  pdf.text('Human Resources', sc2Center, sigBoxY + 11.5, { align: 'center' });

  pdf.setDrawColor(120, 120, 120);
  pdf.line(margin + sigColW + 4, sigBoxY + 17, margin + sigColW * 2 - 4, sigBoxY + 17);
  pdf.setFont('helvetica', 'italic');
  pdf.setFontSize(6);
  pdf.text('Signature & Date', sc2Center, sigBoxY + 20.2, { align: 'center' });

  // Signatory Column 3: Approved By General Manager
  const sc3Center = margin + sigColW * 2 + sigColW / 2;
  pdf.setDrawColor(0, 0, 0);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(0, 0, 0);
  pdf.text('APPROVED BY', sc3Center, sigBoxY + 4.5, { align: 'center' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.text(approvedByName, sc3Center, sigBoxY + 8.2, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6);
  pdf.setTextColor(80, 80, 80);
  pdf.text('General Manager', sc3Center, sigBoxY + 11.5, { align: 'center' });

  pdf.setDrawColor(120, 120, 120);
  pdf.line(margin + sigColW * 2 + 4, sigBoxY + 17, margin + sigColW * 3 - 4, sigBoxY + 17);
  pdf.setFont('helvetica', 'italic');
  pdf.setFontSize(6);
  pdf.text('Signature & Stamp', sc3Center, sigBoxY + 20.2, { align: 'center' });

  // Signatory Column 4: Beneficiary Receipt
  const sc4Center = margin + sigColW * 3 + sigColW / 2;
  pdf.setDrawColor(0, 0, 0);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(0, 0, 0);
  pdf.text('BENEFICIARY RECEIPT', sc4Center, sigBoxY + 4.5, { align: 'center' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.text(settlement.employeeName.substring(0, 22), sc4Center, sigBoxY + 8.2, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6);
  pdf.setTextColor(80, 80, 80);
  pdf.text('Received & Acknowledged', sc4Center, sigBoxY + 11.5, { align: 'center' });

  pdf.setDrawColor(120, 120, 120);
  pdf.line(margin + sigColW * 3 + 4, sigBoxY + 17, margin + sigColW * 4 - 4, sigBoxY + 17);
  pdf.setFont('helvetica', 'italic');
  pdf.setFontSize(6);
  pdf.text('Signature / Thumbprint', sc4Center, sigBoxY + 20.2, { align: 'center' });

  // 10. Statutory Disclaimer Footer
  const disclaimerY = sigBoxY + sigBoxH + 4.5;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.5);
  pdf.setTextColor(0, 0, 0);
  pdf.text(
    `**Qatar Labour Law (Law No. 14 of 2004, Art. 79) Statutory Leave Settlement Voucher • ${compName}**`,
    margin + contentWidth / 2,
    disclaimerY,
    { align: 'center' }
  );

  const cleanEmpName = (settlement.employeeName || 'Employee').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = customFilename || `Leave_Settlement_Voucher_${settlement.voucherNumber}_${cleanEmpName}.pdf`;
  pdf.save(filename);
  return true;
}

/**
 * Generates and downloads a complete Employee Settlement History Statement (PDF).
 * Lists all previous and current settlements, with service tenure, basic wages,
 * days settled, net amounts paid, and running balance reconciliation.
 */
export function exportEmployeeSettlementHistoryPdf(
  employee: Employee | undefined,
  settlements: LeaveSalarySettlement[],
  company?: CompanyProfile
): boolean {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = 210;
  const margin = 14;
  let y = 14;

  const empName = employee?.name || settlements[0]?.employeeName || 'Employee';
  const empNo = employee?.empNo || settlements[0]?.empNo || 'N/A';
  const cleanEmpName = empName.replace(/[^a-zA-Z0-9_-]/g, '_');

  // Header - Clean White Official Stationery with Corporate Blue Branding (No black background)
  // Company Logo (Keep logo only, remove grey/blue round around logo)
  try {
    const logoToUse = COMPANY_LOGO_URL;
    pdf.addImage(logoToUse, 'PNG', margin + 2.5, y + 2.5, 18, 18, undefined, 'FAST');
  } catch (err) {
    pdf.setTextColor(30, 64, 175);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.text('TC', margin + 11.5, y + 13, { align: 'center' });
  }

  // Company Name & Official Details
  pdf.setTextColor(30, 64, 175); // Corporate Blue #1E40AF
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.text((company?.name?.trim() || DEFAULT_COMPANY_NAME_EN).toUpperCase(), margin + 25, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.2);
  pdf.setTextColor(71, 85, 105); // Slate 600
  pdf.text(company?.address || ', Doha, State of Qatar', margin + 25, y + 11);
  pdf.text(`CR No: ${company?.crNumber || ''}  |  Tax Card: ${company?.taxNumber || ''}  |  Tel: ${company?.phone || ''}`, margin + 25, y + 15.8);

  // Right-aligned Statement Title Badge in Corporate Blue
  pdf.setFillColor(30, 64, 175); // Corporate Blue #1E40AF
  pdf.roundedRect(pageWidth - margin - 72, y + 1.5, 68, 6.5, 1, 1, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text('LEAVE SETTLEMENT AUDIT STATEMENT', pageWidth - margin - 38, y + 5.8, { align: 'center' });
  
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42); // Slate 900
  pdf.text(`Qatar Labour Law Article 79 Ledger`, pageWidth - margin - 5, y + 12, { align: 'right' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(100, 116, 139); // Slate 500
  pdf.text(`Generated: ${new Date().toISOString().split('T')[0]}`, pageWidth - margin - 5, y + 16.5, { align: 'right' });

  // Corporate Blue Underline Accent
  pdf.setDrawColor(30, 64, 175); // Corporate Blue #1E40AF
  pdf.setLineWidth(0.8);
  pdf.line(margin, y + 23, pageWidth - margin, y + 23);

  y += 27;

  // Employee Information Box
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(203, 213, 225);
  pdf.rect(margin, y, pageWidth - (margin * 2), 19, 'FD');

  pdf.setFontSize(8);
  const col1 = margin + 4;
  const col2 = margin + 55;
  const col3 = margin + 105;
  const col4 = margin + 145;

  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  pdf.text('Employee Name:', col1, y + 4.5);
  pdf.text('Employee Code:', col2, y + 4.5);
  pdf.text('Qatar ID (QID):', col3, y + 4.5);
  pdf.text('Designation:', col4, y + 4.5);

  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text(empName, col1, y + 8.5);
  pdf.text(`EMP #${empNo}`, col2, y + 8.5);
  pdf.text(employee?.qid || settlements[0]?.qid || 'N/A', col3, y + 8.5);
  pdf.text(employee?.designation || settlements[0]?.designation || 'N/A', col4, y + 8.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  pdf.text('Department:', col1, y + 13.5);
  pdf.text('Date of Joining:', col2, y + 13.5);
  pdf.text('Basic Salary:', col3, y + 13.5);
  pdf.text('Payment Method:', col4, y + 13.5);

  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text(employee?.department || settlements[0]?.department || 'N/A', col1, y + 17.5);
  pdf.text(employee?.doj || settlements[0]?.doj || 'N/A', col2, y + 17.5);
  pdf.text(`QAR ${(employee?.basicSalary || settlements[0]?.monthlySalaryAmount || 0).toLocaleString()}`, col3, y + 17.5);
  pdf.text(settlements[0]?.paymentMethod || 'Bank / WPS Transfer', col4, y + 17.5);

  y += 23;

  // Summary Metrics (Total Settled Days, Total Net Disbursed, Total Settlements, Current Balance)
  const totalDays = settlements.reduce((sum, s) => sum + (s.settledDays || 0), 0);
  const totalPaid = settlements.reduce((sum, s) => sum + Math.round(s.netPayableQAR || 0), 0);
  const historicalCount = settlements.filter(s => s.isHistoricalBackdated).length;
  const currentCount = settlements.length - historicalCount;
  const latestBalance = settlements[settlements.length - 1]?.balanceAfterSettlement ?? 0;

  const cardW = (pageWidth - (margin * 2) - 9) / 4;

  // Card 1
  pdf.setFillColor(241, 245, 249);
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(margin, y, cardW, 14, 1, 1, 'FD');
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text('TOTAL SETTLEMENTS', margin + (cardW / 2), y + 4, { align: 'center' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(`${settlements.length} (${historicalCount} Hist, ${currentCount} Curr)`, margin + (cardW / 2), y + 9.5, { align: 'center' });

  // Card 2
  const c2 = margin + cardW + 3;
  pdf.setFillColor(236, 253, 245);
  pdf.setDrawColor(16, 185, 129);
  pdf.roundedRect(c2, y, cardW, 14, 1, 1, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.5);
  pdf.setTextColor(6, 95, 70);
  pdf.text('TOTAL DAYS SETTLED', c2 + (cardW / 2), y + 4, { align: 'center' });
  pdf.setFontSize(11);
  pdf.setTextColor(4, 120, 87);
  pdf.text(`${totalDays} Days`, c2 + (cardW / 2), y + 9.5, { align: 'center' });

  // Card 3
  const c3 = c2 + cardW + 3;
  pdf.setFillColor(236, 253, 245);
  pdf.setDrawColor(16, 185, 129);
  pdf.roundedRect(c3, y, cardW, 14, 1, 1, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.5);
  pdf.setTextColor(6, 95, 70);
  pdf.text('TOTAL PAID (QAR)', c3 + (cardW / 2), y + 4, { align: 'center' });
  pdf.setFontSize(10);
  pdf.setTextColor(4, 120, 87);
  pdf.text(`QAR ${totalPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, c3 + (cardW / 2), y + 9.5, { align: 'center' });

  // Card 4
  const c4 = c3 + cardW + 3;
  pdf.setFillColor(239, 246, 255);
  pdf.setDrawColor(59, 130, 246);
  pdf.roundedRect(c4, y, cardW, 14, 1, 1, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.5);
  pdf.setTextColor(30, 64, 175);
  pdf.text('REMAINING LEAVE BALANCE', c4 + (cardW / 2), y + 4, { align: 'center' });
  pdf.setFontSize(11);
  pdf.setTextColor(29, 78, 216);
  pdf.text(`${latestBalance} Days`, c4 + (cardW / 2), y + 9.5, { align: 'center' });

  y += 18;

  // Table of all settlements (Previous History + Current)
  pdf.setFillColor(241, 245, 249);
  pdf.setDrawColor(203, 213, 225);
  pdf.rect(margin, y, pageWidth - (margin * 2), 6, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(51, 65, 85);
  pdf.text('HISTORICAL & CURRENT LEAVE SALARY SETTLEMENT LEDGER', margin + 3, y + 4.2);
  y += 6;

  // Table header
  pdf.setFillColor(15, 23, 42);
  pdf.rect(margin, y, pageWidth - (margin * 2), 6, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.setTextColor(255, 255, 255);
  pdf.text('DATE / REF', margin + 3, y + 4.2);
  pdf.text('TYPE / STATUS', margin + 38, y + 4.2);
  pdf.text('PERIOD / TENURE', margin + 74, y + 4.2);
  pdf.text('DAYS', margin + 112, y + 4.2);
  pdf.text('DAILY RATE', margin + 125, y + 4.2);
  pdf.text('BALANCE AFTER', margin + 147, y + 4.2);
  pdf.text('NET PAID (QAR)', pageWidth - margin - 3, y + 4.2, { align: 'right' });
  y += 6;

  // Sort settlements chronologically
  const sorted = [...settlements].sort((a, b) => new Date(a.settlementDate).getTime() - new Date(b.settlementDate).getTime());

  sorted.forEach((st, idx) => {
    const isEven = idx % 2 === 0;
    pdf.setFillColor(isEven ? 255 : 248, isEven ? 255 : 250, isEven ? 255 : 252);
    pdf.setDrawColor(226, 232, 240);
    pdf.rect(margin, y, pageWidth - (margin * 2), 8.5, 'FD');

    // Date / Voucher
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(st.settlementDate, margin + 3, y + 3.8);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(st.voucherNumber, margin + 3, y + 7.2);

    // Type / Status
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    if (st.isHistoricalBackdated) {
      pdf.setTextColor(180, 83, 9);
      pdf.text('HISTORICAL', margin + 38, y + 3.8);
    } else {
      pdf.setTextColor(37, 99, 235);
      pdf.text('CURRENT', margin + 38, y + 3.8);
    }
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(71, 85, 105);
    pdf.text(st.status, margin + 38, y + 7.2);

    // Period / Tenure
    pdf.setFontSize(6.5);
    pdf.setTextColor(15, 23, 42);
    if (st.leaveStartDate && st.leaveEndDate) {
      pdf.text(`${st.leaveStartDate} - ${st.leaveEndDate}`, margin + 74, y + 3.8);
    } else {
      pdf.text('Encashment Payout', margin + 74, y + 3.8);
    }
    pdf.setTextColor(100, 116, 139);
    pdf.text(st.serviceYearsFormatted || 'Tenure recorded', margin + 74, y + 7.2);

    // Settled Days
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(180, 83, 9);
    pdf.text(`${st.settledDays} d`, margin + 112, y + 5.5);

    // Daily Rate
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(15, 23, 42);
    pdf.text(`QAR ${st.dailyRate.toFixed(2)}`, margin + 125, y + 4);
    pdf.setFontSize(6);
    pdf.setTextColor(100, 116, 139);
    pdf.text(st.salaryBasis, margin + 125, y + 7.2);

    // Balance After
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(4, 120, 87);
    pdf.text(`${st.balanceAfterSettlement} d`, margin + 147, y + 5.5);

    // Net Paid
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(15, 23, 42);
    pdf.text(
      `QAR ${Math.round(st.netPayableQAR).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      pageWidth - margin - 3,
      y + 5.5,
      { align: 'right' }
    );

    y += 8.5;
  });

  // Total Summary Footer Row
  pdf.setFillColor(241, 245, 249);
  pdf.setDrawColor(15, 23, 42);
  pdf.rect(margin, y, pageWidth - (margin * 2), 7, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('CUMULATIVE AUDIT TOTALS:', margin + 4, y + 4.8);
  pdf.text(`${totalDays} Settled Days`, margin + 112, y + 4.8);
  pdf.setFontSize(8.5);
  pdf.text(`QAR ${totalPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, pageWidth - margin - 3, y + 4.8, { align: 'right' });
  y += 12;

  // Verification & Sign-off
  y = Math.max(y, 242);
  const sigColW = (pageWidth - (margin * 2) - 16) / 2;

  // HR Sign
  pdf.setDrawColor(148, 163, 184);
  pdf.line(margin, y + 14, margin + sigColW, y + 14);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('HR & PAYROLL AUDITOR', margin + (sigColW / 2), y + 18, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(100, 116, 139);
  pdf.text('Verified Accrual & Payout History', margin + (sigColW / 2), y + 21.5, { align: 'center' });

  // General Manager / Finance
  const sig2 = margin + sigColW + 16;
  pdf.line(sig2, y + 14, sig2 + sigColW, y + 14);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text('GENERAL MANAGER / FINANCE APPROVAL', sig2 + (sigColW / 2), y + 18, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.text('Authorized Signatory • General Management', sig2 + (sigColW / 2), y + 21.5, { align: 'center' });

  // Page Footer
  pdf.setFontSize(6.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(
    `Official Leave Salary Settlement History • Qatar Labour Law Art. 79 • Employee #${empNo} • Page 1 of 1`,
    pageWidth / 2,
    285,
    { align: 'center' }
  );

  const filename = `Leave_Settlement_History_${empNo}_${cleanEmpName}.pdf`;
  pdf.save(filename);
  return true;
}

/**
 * Exports a PDF register of all leave salary settlements (current + previous history).
 */
export function exportSettlementRegisterPdf(
  settlements: LeaveSalarySettlement[],
  filterTitle: string = 'All Records',
  company?: CompanyProfile
): boolean {
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = 297;
  const pageHeight = 210;
  const margin = 12;
  let y = 12;

  // Header - Clean White Official Stationery with Corporate Blue Branding (No black background)
  // Company Logo (Keep logo only, remove grey/blue round around logo)
  try {
    const logoToUse = COMPANY_LOGO_URL;
    pdf.addImage(logoToUse, 'PNG', margin + 2.5, y + 2, 17, 17, undefined, 'FAST');
  } catch (err) {
    pdf.setTextColor(30, 64, 175);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.text('TC', margin + 11, y + 12, { align: 'center' });
  }

  // Company Name & Official Details
  pdf.setTextColor(30, 64, 175); // Corporate Blue #1E40AF
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.text((company?.name?.trim() || DEFAULT_COMPANY_NAME_EN).toUpperCase(), margin + 24, y + 6);
  
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.2);
  pdf.setTextColor(71, 85, 105); // Slate 600
  pdf.text(`CR No: ${company?.crNumber || ''} | Tax Card: ${company?.taxNumber || ''} | ${company?.address || ', Doha, State of Qatar'}`, margin + 24, y + 11.5);

  // Corporate Blue Title Badge
  pdf.setFillColor(30, 64, 175); // Corporate Blue #1E40AF
  pdf.roundedRect(pageWidth - margin - 96, y + 1.5, 92, 6.5, 1, 1, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text(`LEAVE SALARY SETTLEMENT REGISTER (${filterTitle.toUpperCase()})`, pageWidth - margin - 50, y + 5.8, { align: 'center' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.2);
  pdf.setTextColor(100, 116, 139); // Slate 500
  pdf.text(`Qatar Labour Law Art. 79 • Generated: ${new Date().toISOString().split('T')[0]} • Total: ${settlements.length} Records`, pageWidth - margin - 5, y + 13, { align: 'right' });

  // Corporate Blue Underline
  pdf.setDrawColor(30, 64, 175); // Corporate Blue #1E40AF
  pdf.setLineWidth(0.8);
  pdf.line(margin, y + 21, pageWidth - margin, y + 21);

  y += 25;

  // Table headers
  pdf.setFillColor(15, 23, 42); // slate-900
  pdf.rect(margin, y, pageWidth - (margin * 2), 7, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.setTextColor(255, 255, 255);

  pdf.text('VOUCHER #', margin + 3, y + 4.8);
  pdf.text('DATE', margin + 28, y + 4.8);
  pdf.text('TYPE', margin + 46, y + 4.8);
  pdf.text('EMPLOYEE NAME', margin + 66, y + 4.8);
  pdf.text('EMP #', margin + 115, y + 4.8);
  pdf.text('DEPARTMENT', margin + 130, y + 4.8);
  pdf.text('SETTLED', margin + 172, y + 4.8);
  pdf.text('RATE / BASIS', margin + 190, y + 4.8);
  pdf.text('NET (QAR)', margin + 225, y + 4.8);
  pdf.text('REMAINING', margin + 248, y + 4.8);
  pdf.text('STATUS', pageWidth - margin - 3, y + 4.8, { align: 'right' });

  y += 7;

  let totalDays = 0;
  let totalDisbursed = 0;

  settlements.forEach((st, idx) => {
    if (y > pageHeight - 20) {
      pdf.addPage();
      y = 12;
      // Repeat header
      pdf.setFillColor(15, 23, 42);
      pdf.rect(margin, y, pageWidth - (margin * 2), 7, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.setTextColor(255, 255, 255);
      pdf.text('VOUCHER #', margin + 3, y + 4.8);
      pdf.text('DATE', margin + 28, y + 4.8);
      pdf.text('TYPE', margin + 46, y + 4.8);
      pdf.text('EMPLOYEE NAME', margin + 66, y + 4.8);
      pdf.text('EMP #', margin + 115, y + 4.8);
      pdf.text('DEPARTMENT', margin + 130, y + 4.8);
      pdf.text('SETTLED', margin + 172, y + 4.8);
      pdf.text('RATE / BASIS', margin + 190, y + 4.8);
      pdf.text('NET (QAR)', margin + 225, y + 4.8);
      pdf.text('REMAINING', margin + 248, y + 4.8);
      pdf.text('STATUS', pageWidth - margin - 3, y + 4.8, { align: 'right' });
      y += 7;
    }

    totalDays += st.settledDays || 0;
    totalDisbursed += Math.round(st.netPayableQAR || 0);

    const isEven = idx % 2 === 0;
    pdf.setFillColor(isEven ? 255 : 248, isEven ? 255 : 250, isEven ? 255 : 252);
    pdf.setDrawColor(226, 232, 240);
    pdf.rect(margin, y, pageWidth - (margin * 2), 6.5, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(15, 23, 42);
    pdf.text(st.voucherNumber, margin + 3, y + 4.2);

    pdf.setFont('helvetica', 'normal');
    pdf.text(st.settlementDate, margin + 28, y + 4.2);

    if (st.isHistoricalBackdated) {
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(159, 18, 57); // rose-900
      pdf.text('HISTORICAL', margin + 46, y + 4.2);
    } else {
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(4, 120, 87); // emerald-700
      pdf.text('CURRENT', margin + 46, y + 4.2);
    }

    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(15, 23, 42);
    pdf.text(st.employeeName, margin + 66, y + 4.2);

    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(71, 85, 105);
    pdf.text(st.empNo, margin + 115, y + 4.2);
    pdf.text(st.department, margin + 130, y + 4.2);

    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(4, 120, 87);
    pdf.text(`${st.settledDays} d`, margin + 172, y + 4.2);

    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(71, 85, 105);
    pdf.text(`QAR ${st.dailyRate.toFixed(1)}/d (${st.salaryBasis.split(' ')[0]})`, margin + 190, y + 4.2);

    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(15, 23, 42);
    pdf.text(`QAR ${Math.round(st.netPayableQAR).toFixed(2)}`, margin + 225, y + 4.2);

    pdf.setTextColor(4, 120, 87);
    pdf.text(`${st.balanceAfterSettlement} d`, margin + 248, y + 4.2);

    pdf.setTextColor(71, 85, 105);
    pdf.text(st.status, pageWidth - margin - 3, y + 4.2, { align: 'right' });

    y += 6.5;
  });

  // Footer totals (Payroll palette)
  pdf.setFillColor(15, 23, 42); // slate-900
  pdf.setDrawColor(59, 130, 246); // corporate blue accent
  pdf.rect(margin, y, pageWidth - (margin * 2), 8, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text(`REGISTER TOTALS (${settlements.length} Settlements):`, margin + 4, y + 5.2);
  pdf.setTextColor(16, 185, 129); // emerald-400
  pdf.text(`${totalDays} Days`, margin + 172, y + 5.2);
  pdf.text(`QAR ${totalDisbursed.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, margin + 225, y + 5.2);

  const filename = `Leave_Salary_Settlement_Register_${new Date().toISOString().split('T')[0]}.pdf`;
  pdf.save(filename);
  return true;
}
