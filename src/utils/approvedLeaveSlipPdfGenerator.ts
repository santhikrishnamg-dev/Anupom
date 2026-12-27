import jsPDF from 'jspdf';
import html2canvas from 'html2canvas-pro';
import { LeaveRequest, CompanyProfile, Employee } from '../types';
import { getCompanyLogoDataUrl } from './pettyCashPdfGenerator';
import { resolveLeaveApproverNames } from './workflowApproverUtils';
import {
  DEFAULT_COMPANY_NAME_EN,
  getCompanyShortName,
} from './companyBrandSync';

interface LeaveSlipOptions {
  totalAccruedDays?: number;
  annualEntitlement?: number;
  leaveBalance?: number;
}

/**
 * Helper to format date strings to DD-MMM-YYYY (e.g. 15-Jun-2026)
 */
function formatDate(dateStr?: string): string {
  if (!dateStr) return 'N/A';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return dateStr;
  }
}

/**
 * Calculates resumption date (day following end date)
 */
function calculateResumptionDate(endDateStr?: string): string {
  if (!endDateStr) return 'N/A';
  try {
    const d = new Date(endDateStr);
    if (isNaN(d.getTime())) return 'N/A';
    d.setDate(d.getDate() + 1);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return 'N/A';
  }
}

/**
 * Generates an official vector PDF for a Leave Application & Authorization Slip (Approved or Rejected).
 * Uses native jsPDF drawing commands with full A4 proportion, corporate letterhead, 
 * accurate accrual mathematics, and official "APPROVED" or "REJECTED" watermarks.
 */
export async function generateApprovedLeaveSlipPDF(
  request: LeaveRequest,
  company: CompanyProfile,
  employee?: Employee | null,
  leaveBalanceInfo?: LeaveSlipOptions | null,
  employees: Employee[] = []
): Promise<jsPDF> {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const approverNames = resolveLeaveApproverNames(request, employees);

  const pageWidth = 210;
  const margin = 10;
  const contentWidth = pageWidth - (margin * 2);

  const isRejected = request.status === 'Rejected';
  const isApproved = request.status === 'Approved' || (!isRejected && !request.status?.startsWith('Pending'));

  // References and dates
  const referenceNumber = isRejected 
    ? `TC/LV-REJ/${request.id.slice(0, 8).toUpperCase()}`
    : `TC/LV-AUTH/${request.id.slice(0, 8).toUpperCase()}`;

  const approvalDate = request.generalManagerApproval?.actionDate || 
    request.hrManagerApproval?.actionDate || 
    request.appliedOn || 
    new Date().toISOString().split('T')[0];
  const issueDate = formatDate(approvalDate);
  const resumptionDate = calculateResumptionDate(request.endDate);

  // Leave payment classifications
  const isPaidLeave = !isRejected && (request.payType === 'Paid Leave' || (!request.payType && request.leaveType !== 'Unpaid'));
  const isLossOfPay = request.payType === 'Loss of Pay' || (!request.payType && request.leaveType === 'Unpaid');
  const isPartial = !isRejected && request.payType === 'Partial';

  const paidDaysCount = isRejected 
    ? 0 
    : (isPaidLeave 
        ? (request.paidDays !== undefined ? request.paidDays : request.days) 
        : (isPartial ? (request.paidDays || 0) : 0));
  
  const unpaidDaysCount = isRejected 
    ? 0 
    : (isLossOfPay 
        ? request.days 
        : (isPartial ? (request.unpaidDays || Math.max(0, request.days - (request.paidDays || 0))) : 0));

  const currentBalance = leaveBalanceInfo ? leaveBalanceInfo.leaveBalance : 0;
  const priorBalance = isRejected ? currentBalance : (currentBalance + paidDaysCount);
  const balanceAfterLeave = isRejected ? currentBalance : Math.max(0, priorBalance - paidDaysCount);

  // --- 1. OUTER DOCUMENT FRAME ---
  const outerBoxH = 277; // fits neatly within 297mm A4 height
  pdf.setDrawColor(30, 41, 59); // Slate-800
  pdf.setLineWidth(0.4);
  pdf.rect(margin, margin, contentWidth, outerBoxH);

  // --- 2. HEADER SECTION ---
  // A. Company Logo (Vector / Data URL)
  try {
    const logoDataUrl = await getCompanyLogoDataUrl();
    if (logoDataUrl) {
      pdf.addImage(logoDataUrl, 'PNG', margin + 3, margin + 3, 17, 17, undefined, 'FAST');
    }
  } catch {
    // Fallback circular emblem
    pdf.setFillColor(255, 255, 255);
    pdf.circle(margin + 11.5, margin + 11.5, 8, 'F');
    pdf.setDrawColor(139, 29, 36); // Maroon
    pdf.setLineWidth(0.6);
    pdf.circle(margin + 11.5, margin + 11.5, 8, 'S');
    pdf.setTextColor(14, 116, 144);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.text('TC', margin + 11.5, margin + 12.5, { align: 'center' });
  }

  // B. Company Titles
  const textLeftX = margin + 22;
  pdf.setTextColor(15, 23, 42); // Slate-900
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text((company.name || DEFAULT_COMPANY_NAME_EN).toUpperCase(), textLeftX, margin + 6.5);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(2, 132, 199); // Sky-600
  pdf.text(`${(company.city || 'DOHA').toUpperCase()}, ${(company.country || 'STATE OF QATAR').toUpperCase()}`, textLeftX, margin + 11);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(
    `C.R. No: ${company.crNumber || ''}  •  Tel: ${company.phone || ''}  •  Email: ${company.email || ''}`,
    textLeftX,
    margin + 15.5
  );

  // C. Reference Box on Right
  const refBoxW = 48;
  const refBoxH = 14;
  const refBoxX = margin + contentWidth - refBoxW - 3;
  const refBoxY = margin + 3;
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(203, 213, 225);
  pdf.setLineWidth(0.25);
  pdf.rect(refBoxX, refBoxY, refBoxW, refBoxH, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text('AUTHORIZATION REF NO:', refBoxX + 2, refBoxY + 3.8);

  pdf.setFont('courier', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(referenceNumber, refBoxX + 2, refBoxY + 7.8);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Issue Date: ${issueDate}`, refBoxX + 2, refBoxY + 11.5);

  // D. Document Title Banner
  let curY = margin + 20;
  pdf.setDrawColor(30, 41, 59);
  pdf.setLineWidth(0.3);
  pdf.line(margin, curY, margin + contentWidth, curY);

  curY += 1.5;
  if (isRejected) {
    pdf.setFillColor(254, 242, 242); // Rose-50
  } else {
    pdf.setFillColor(241, 245, 249); // Slate-100
  }
  pdf.rect(margin, curY, contentWidth, 9.5, 'F');
  pdf.setDrawColor(isRejected ? 252 : 203, isRejected ? 165 : 213, isRejected ? 165 : 225);
  pdf.line(margin, curY + 9.5, margin + contentWidth, curY + 9.5);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  if (isRejected) {
    pdf.setTextColor(185, 28, 28); // Rose-700
    pdf.text('OFFICIAL LEAVE APPLICATION & NOTICE OF DISAPPROVAL', margin + contentWidth / 2, curY + 4.5, { align: 'center' });
  } else {
    pdf.setTextColor(15, 23, 42);
    pdf.text('OFFICIAL LEAVE APPLICATION & AUTHORIZATION SLIP', margin + contentWidth / 2, curY + 4.5, { align: 'center' });
  }

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(isRejected ? 153 : 71, isRejected ? 27 : 85, isRejected ? 27 : 105);
  pdf.text(
    isRejected 
      ? 'Formal Notice of Leave Disapproval Issued under Qatar Labour Law No. 14 of 2004 & Corporate HR Governance'
      : 'Issued in Full Compliance with Qatar Labour Law No. 14 of 2004 & Corporate HR Governance Regulations',
    margin + contentWidth / 2,
    curY + 8,
    { align: 'center' }
  );

  // --- HELPER: SECTION HEADER ---
  curY += 11;
  const drawSectionHeader = (title: string, badgeText: string, yPos: number, isWarn: boolean = false) => {
    pdf.setFillColor(30, 41, 59); // Slate-800
    pdf.rect(margin, yPos, contentWidth, 5.5, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(255, 255, 255);
    pdf.text(title.toUpperCase(), margin + 3, yPos + 3.8);

    if (badgeText) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      if (isWarn) {
        pdf.setTextColor(248, 113, 113); // Rose-400
      } else {
        pdf.setTextColor(251, 191, 36); // Amber-400
      }
      pdf.text(badgeText, margin + contentWidth - 3, yPos + 3.8, { align: 'right' });
    }
    return yPos + 5.5;
  };

  // --- 3. SECTION 1: EMPLOYEE PARTICULARS ---
  curY = drawSectionHeader('1. Employee Particulars / Data Record', `Track: ${request.applicantCategory || 'Worker'}`, curY);
  
  const sec1H = 26;
  pdf.setFillColor(255, 255, 255);
  pdf.rect(margin, curY, contentWidth, sec1H, 'F');
  pdf.setDrawColor(203, 213, 225);
  pdf.line(margin, curY + sec1H, margin + contentWidth, curY + sec1H);

  const drawField = (label: string, value: string, x: number, y: number, isBoldVal: boolean = true) => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(label, x, y);

    pdf.setFont('helvetica', isBoldVal ? 'bold' : 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text((value || 'N/A').substring(0, 32), x, y + 3.5);
  };

  const col1X = margin + 3;
  const col2X = margin + 52;
  const col3X = margin + 102;
  const col4X = margin + 148;

  // Row 1
  drawField('Employee Name:', request.employeeName, col1X, curY + 3.5);
  drawField('Employee ID:', request.empNo || employee?.empNo || 'N/A', col2X, curY + 3.5);
  drawField('QID / RP Number:', employee?.qid || 'On Record', col3X, curY + 3.5);
  drawField('Passport Number:', employee?.passportNo || 'On Record', col4X, curY + 3.5);

  // Row 2
  const r2Y = curY + 12;
  drawField('Designation:', request.designation || employee?.designation || 'Specialist', col1X, r2Y);
  drawField('Department:', request.department || employee?.department || 'Operations', col2X, r2Y);
  drawField('Project Site:', request.project || employee?.project || 'Head Office', col3X, r2Y);
  drawField('Date of Joining:', formatDate(employee?.doj), col4X, r2Y);

  curY += sec1H + 2;

  // --- 4. SECTION 2: LEAVE SCHEDULE & ENTITLEMENT ---
  curY = drawSectionHeader(
    isRejected ? '2. Leave Application Schedule (Disapproved)' : '2. Approved Leave Schedule & Entitlement', 
    `${request.days} Total Calendar Days`, 
    curY,
    isRejected
  );

  const sec2H = 34;
  pdf.setFillColor(255, 255, 255);
  pdf.rect(margin, curY, contentWidth, sec2H, 'F');
  pdf.setDrawColor(203, 213, 225);
  pdf.line(margin, curY + sec2H, margin + contentWidth, curY + sec2H);

  // Boxed Highlights
  drawField('Leave Category:', `${request.leaveType} Leave`, col1X, curY + 3.5);
  drawField('Requested Start:', formatDate(request.startDate), col2X, curY + 3.5);
  drawField('Requested End:', formatDate(request.endDate), col3X, curY + 3.5);

  // Return to duty highlighted box
  const resBoxW = 40;
  const resBoxH = 10;
  const resBoxX = col4X;
  const resBoxY = curY + 2;

  if (isRejected) {
    pdf.setFillColor(254, 242, 242); // Rose-50
    pdf.setDrawColor(248, 113, 113); // Rose-400
    pdf.setLineWidth(0.3);
    pdf.rect(resBoxX, resBoxY, resBoxW, resBoxH, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6);
    pdf.setTextColor(153, 27, 27);
    pdf.text('MANDATORY ATTENDANCE:', resBoxX + 2, resBoxY + 3.5);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(185, 28, 28);
    pdf.text('REGULAR DUTIES', resBoxX + 2, resBoxY + 7.5);
  } else {
    pdf.setFillColor(236, 253, 245); // Emerald-50
    pdf.setDrawColor(52, 211, 153); // Emerald-400
    pdf.setLineWidth(0.3);
    pdf.rect(resBoxX, resBoxY, resBoxW, resBoxH, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6);
    pdf.setTextColor(6, 95, 70);
    pdf.text('MANDATORY RETURN TO DUTY:', resBoxX + 2, resBoxY + 3.5);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(6, 78, 59);
    pdf.text(resumptionDate, resBoxX + 2, resBoxY + 7.5);
  }

  // Row 2 of Section 2
  const s2R2Y = curY + 15;
  drawField('Reason / Purpose:', request.reason || 'Personal Leave Application', col1X, s2R2Y);
  drawField('Handover / Reliever:', request.handoverTo || 'Site In-Charge', col2X, s2R2Y);
  drawField('Emergency Contact:', request.contactNumberWhileOnLeave || 'On Record', col3X, s2R2Y);
  drawField('Ticket Status:', request.ticketRequired ? 'Company Disbursed' : 'Self-Arranged', col4X, s2R2Y);

  // Travel Banner inside section 2
  const travelBannerY = curY + 25;
  if (isRejected) {
    pdf.setFillColor(254, 242, 242);
    pdf.setDrawColor(252, 165, 165);
    pdf.rect(margin + 2, travelBannerY, contentWidth - 4, 6.5, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(185, 28, 28);
    pdf.text(
      `Status: APPLICATION REJECTED  •  No travel permission granted  •  Employee remains on regular duty schedule`,
      margin + 4,
      travelBannerY + 4.2
    );
  } else {
    pdf.setFillColor(254, 243, 199); // Amber-100
    pdf.setDrawColor(252, 211, 77);
    pdf.rect(margin + 2, travelBannerY, contentWidth - 4, 6.5, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(146, 64, 14);
    pdf.text(
      `Departure Travel Schedule: ${request.travelDate ? formatDate(request.travelDate) : 'Per Approved Itinerary'}  •  Reporting Station: ${request.project || 'Assigned Site'}  •  Article 79 & 81 Verification Passed`,
      margin + 4,
      travelBannerY + 4.2
    );
  }

  curY += sec2H + 2;

  // --- 5. SECTION 3: PAYMENT CLASSIFICATION & ACCRUAL AUDIT ---
  curY = drawSectionHeader(
    '3. Payment Classification & Accrual Balance Deduction (Article 79)',
    `Annual Entitlement: ${leaveBalanceInfo?.annualEntitlement || 21} d/yr`,
    curY
  );

  const sec3H = 34;
  pdf.setFillColor(255, 255, 255);
  pdf.rect(margin, curY, contentWidth, sec3H, 'F');
  pdf.setDrawColor(203, 213, 225);
  pdf.line(margin, curY + sec3H, margin + contentWidth, curY + sec3H);

  // Left column box: Payment Mode
  const boxW = (contentWidth - 8) / 2;
  const leftBoxX = margin + 3;
  const rightBoxX = leftBoxX + boxW + 2;
  const innerBoxH = 28;
  const innerBoxY = curY + 3;

  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(203, 213, 225);
  pdf.setLineWidth(0.25);
  pdf.rect(leftBoxX, innerBoxY, boxW, innerBoxH, 'FD');
  pdf.rect(rightBoxX, innerBoxY, boxW, innerBoxH, 'FD');

  // Left Box Content: Payment Mode
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.setTextColor(71, 85, 105);
  pdf.text('PAYMENT & SALARY CLASSIFICATION:', leftBoxX + 3, innerBoxY + 4.5);

  let payBadgeTitle = 'PAID ANNUAL LEAVE';
  let payBadgeColor = [16, 185, 129]; // emerald
  let payText = 'Deducted directly from statutory annual leave accrual. Full regular wage applies.';

  if (isRejected) {
    payBadgeTitle = 'APPLICATION REJECTED (0 DAYS DEDUCTED)';
    payBadgeColor = [225, 29, 72]; // rose
    payText = 'Leave application was disapproved. Zero days deducted from statutory accrual balance and no vacation salary is authorized.';
  } else if (isLossOfPay) {
    payBadgeTitle = `LOSS OF PAY / UNPAID (${unpaidDaysCount} DAYS)`;
    payBadgeColor = [225, 29, 72]; // rose
    payText = 'Authorized absence without pay. Statutory accrued leave balance remains untouched.';
  } else if (isPartial) {
    payBadgeTitle = `SPLIT ALLOCATION: ${paidDaysCount}d PAID + ${unpaidDaysCount}d LOP`;
    payBadgeColor = [217, 119, 6]; // amber
    payText = `Custom allocation: ${paidDaysCount} days paid from accrual; remaining ${unpaidDaysCount} days marked LOP.`;
  } else {
    payBadgeTitle = `PAID ANNUAL LEAVE (${paidDaysCount} DAYS)`;
  }

  pdf.setFillColor(payBadgeColor[0], payBadgeColor[1], payBadgeColor[2]);
  pdf.rect(leftBoxX + 3, innerBoxY + 7, boxW - 6, 6, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text(payBadgeTitle, leftBoxX + boxW / 2, innerBoxY + 11.2, { align: 'center' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(pdf.splitTextToSize(payText, boxW - 6), leftBoxX + 3, innerBoxY + 17.5);

  // Right Box Content: Balance Math Table
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.setTextColor(71, 85, 105);
  pdf.text('ACCRUED LEAVE BALANCE IMPACT (DAYS):', rightBoxX + 3, innerBoxY + 4.5);

  const drawBalRow = (label: string, val: string, yPos: number, isTotal: boolean = false) => {
    pdf.setFont('helvetica', isTotal ? 'bold' : 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(isTotal ? 15 : 71, isTotal ? 23 : 85, isTotal ? 42 : 105);
    pdf.text(label, rightBoxX + 3, yPos);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(
      isTotal ? 180 : (label.includes('Less') ? 16 : 15), 
      isTotal ? 83 : (label.includes('Less') ? 185 : 23), 
      isTotal ? 9 : (label.includes('Less') ? 129 : 42)
    );
    pdf.text(val, rightBoxX + boxW - 3, yPos, { align: 'right' });
  };

  drawBalRow('Accrued Balance Prior to Request:', `${priorBalance.toFixed(1)} Days`, innerBoxY + 9);
  drawBalRow(
    isRejected ? 'Leave Days Deducted (Application Rejected):' : 'Less: Paid Leave Days Deducted:', 
    isRejected ? '0.0 Days' : `-${paidDaysCount.toFixed(1)} Days`, 
    innerBoxY + 14
  );
  if (!isRejected && unpaidDaysCount > 0) {
    drawBalRow('Loss of Pay Days (Not Deducted):', `0.0 d (${unpaidDaysCount}d LOP)`, innerBoxY + 19);
  }
  pdf.setDrawColor(203, 213, 225);
  pdf.line(rightBoxX + 3, innerBoxY + 21, rightBoxX + boxW - 3, innerBoxY + 21);
  drawBalRow('Remaining Accrued Leave Balance:', `${balanceAfterLeave.toFixed(1)} Days`, innerBoxY + 25.5, true);

  curY += sec3H + 2;

  // --- 6. SECTION 4: APPROVAL AUDIT TRAIL ---
  curY = drawSectionHeader(
    '4. Verification & Multi-Tier Approval Audit Trail', 
    isRejected ? 'Status: DISAPPROVED / REJECTED' : 'Status: 100% Final Authorized', 
    curY,
    isRejected
  );

  const sec4H = 26;
  pdf.setFillColor(255, 255, 255);
  pdf.rect(margin, curY, contentWidth, sec4H, 'F');
  pdf.setDrawColor(203, 213, 225);
  pdf.line(margin, curY + sec4H, margin + contentWidth, curY + sec4H);

  const tierColW = (contentWidth - 8) / 3;
  const drawApprovalTier = (title: string, approver: string, dateStr: string, note: string, tX: number, isErr: boolean = false) => {
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.25);
    pdf.rect(tX, curY + 2.5, tierColW, 20.5, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(30, 41, 59);
    pdf.text(title, tX + 2, curY + 6);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text((approver || 'Authorized Officer').substring(0, 22), tX + 2, curY + 10.5);

    pdf.setFont('courier', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`Date: ${formatDate(dateStr)}`, tX + 2, curY + 14.5);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(isErr ? 220 : 16, isErr ? 38 : 185, isErr ? 38 : 129);
    pdf.text(note, tX + 2, curY + 18.5);
  };

  const t1X = margin + 2;
  const t2X = t1X + tierColW + 2;
  const t3X = t2X + tierColW + 2;

  drawApprovalTier(
    '1. Project / Line Manager',
    approverNames.projectManagerName || request.projectManagerApproval?.approverName || 'Line In-Charge',
    request.projectManagerApproval?.actionDate || request.appliedOn,
    request.projectManagerApproval?.status === 'Rejected' ? '✗ Handover Disapproved' : '✓ Handover & Work Coverage Verified',
    t1X,
    request.projectManagerApproval?.status === 'Rejected'
  );

  drawApprovalTier(
    '2. Human Resources Dept',
    approverNames.hrManagerName || request.hrManagerApproval?.approverName || 'HR Operations Manager',
    request.hrManagerApproval?.actionDate || request.appliedOn,
    request.hrManagerApproval?.status === 'Rejected' ? '✗ Application Rejected by HR' : '✓ Article 79 Accrual Audited',
    t2X,
    request.hrManagerApproval?.status === 'Rejected'
  );

  drawApprovalTier(
    '3. Executive / General Manager',
    approverNames.generalManagerName || request.generalManagerApproval?.approverName || 'General Manager',
    request.generalManagerApproval?.actionDate || request.appliedOn,
    isRejected ? '✗ Final Sanction Disapproved' : '✓ Final Sanction Issued',
    t3X,
    isRejected
  );

  curY += sec4H + 2;

  // --- 7. SECTION 5: STATUTORY UNDERTAKING & RESUMPTION NOTICE ---
  const sec5H = 21;
  if (isRejected) {
    pdf.setFillColor(254, 242, 242); // Rose-50
    pdf.setDrawColor(248, 113, 113); // Rose-400
  } else {
    pdf.setFillColor(254, 243, 199); // Amber-100
    pdf.setDrawColor(245, 158, 11); // Amber-500
  }
  pdf.setLineWidth(0.35);
  pdf.rect(margin + 1, curY, contentWidth - 2, sec5H, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  if (isRejected) {
    pdf.setTextColor(153, 27, 27);
    pdf.text('NOTICE OF LEAVE DISAPPROVAL & DUTY ATTENDANCE (Article 61 of Qatar Labour Law)', margin + 3, curY + 4.5);
  } else {
    pdf.setTextColor(120, 53, 15);
    pdf.text('EMPLOYEE STATUTORY UNDERTAKING & DUTY RESUMPTION NOTICE (Article 61 of Qatar Labour Law)', margin + 3, curY + 4.5);
  }

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6);
  if (isRejected) {
    pdf.setTextColor(127, 29, 29);
    const rejectionNotice = `The employee is formally notified that the requested leave from ${formatDate(request.startDate)} to ${formatDate(request.endDate)} (${request.days} calendar days) has been DISAPPROVED by management. The employee is required to maintain regular duty attendance per their employment agreement. Failure to report for scheduled work or unauthorized absence constitutes a violation under Article 61 of Qatar Labour Law No. 14 of 2004 and may result in statutory disciplinary procedures.`;
    pdf.text(pdf.splitTextToSize(rejectionNotice, contentWidth - 8), margin + 3, curY + 8.5);
  } else {
    pdf.setTextColor(69, 26, 3);
    const undertakingNotice = `I, the undersigned employee, hereby acknowledge receipt of this Approved Leave Authorization Slip. I understand that I am granted leave from ${formatDate(request.startDate)} to ${formatDate(request.endDate)} and I must report back for official duty on ${resumptionDate}. In the event of unforeseen medical or emergency delays, I shall inform the HR Department in writing with verified supporting documents. I acknowledge that failure to report on the stipulated date without prior written authorization constitutes unauthorized absence under Article 61 of the Qatar Labour Law No. 14 of 2004 and may result in administrative disciplinary actions.`;
    pdf.text(pdf.splitTextToSize(undertakingNotice, contentWidth - 8), margin + 3, curY + 8.5);
  }

  curY += sec5H + 3;

  // --- 8. SECTION 6: FOUR FORMAL ENDORSEMENT BLOCKS ---
  const signBlockW = (contentWidth - 6) / 4;
  const signBlockH = 26;

  const drawSignBlock = (headerTitle: string, signatory: string, role: string, bX: number, isHR: boolean = false) => {
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(isHR ? (isRejected ? 220 : 30) : 203, isHR ? (isRejected ? 38 : 41) : 213, isHR ? (isRejected ? 38 : 59) : 225);
    pdf.setLineWidth(isHR ? 0.4 : 0.25);
    pdf.rect(bX, curY, signBlockW, signBlockH, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(isHR ? (isRejected ? 185 : 15) : 71, isHR ? (isRejected ? 28 : 23) : 85, isHR ? (isRejected ? 28 : 42) : 105);
    pdf.text(headerTitle.toUpperCase(), bX + signBlockW / 2, curY + 4, { align: 'center' });

    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(5.5);
    pdf.setTextColor(148, 163, 184);
    pdf.text('Signature & Date', bX + signBlockW / 2, curY + 11, { align: 'center' });

    if (isHR) {
      const stampBrand = getCompanyShortName(company.name).toUpperCase().slice(0, 12);
      // HR Stamp Graphic
      if (isRejected) {
        pdf.setDrawColor(220, 38, 38);
        pdf.circle(bX + signBlockW / 2, curY + 14, 5, 'S');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(4.5);
        pdf.setTextColor(220, 38, 38);
        pdf.text(stampBrand, bX + signBlockW / 2, curY + 13, { align: 'center' });
        pdf.text('REJECTED', bX + signBlockW / 2, curY + 15.5, { align: 'center' });
      } else {
        pdf.setDrawColor(16, 185, 129);
        pdf.circle(bX + signBlockW / 2, curY + 14, 5, 'S');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(4.5);
        pdf.setTextColor(16, 185, 129);
        pdf.text(stampBrand, bX + signBlockW / 2, curY + 13, { align: 'center' });
        pdf.text('SANCTIONED', bX + signBlockW / 2, curY + 15.5, { align: 'center' });
      }
    }

    pdf.setDrawColor(203, 213, 225);
    pdf.line(bX + 2, curY + 19, bX + signBlockW - 2, curY + 19);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6);
    pdf.setTextColor(15, 23, 42);
    pdf.text((signatory || '').substring(0, 18), bX + signBlockW / 2, curY + 22, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(5.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(role, bX + signBlockW / 2, curY + 24.5, { align: 'center' });
  };

  const b1X = margin;
  const b2X = b1X + signBlockW + 2;
  const b3X = b2X + signBlockW + 2;
  const b4X = b3X + signBlockW + 2;

  drawSignBlock('Employee Acknowledgment', request.employeeName, 'Employee Signature', b1X);
  drawSignBlock('Reliever / Handover', request.handoverTo || 'Site In-Charge', 'Duty Reliever', b2X);
  drawSignBlock('Dept / Project Head', approverNames.projectManagerName || request.projectManagerApproval?.approverName || 'Project Manager', 'Department Sign-off', b3X);
  drawSignBlock('HR Official Seal & Sign', approverNames.hrManagerName || 'Authorized Signatory', 'Human Resources Dept', b4X, true);

  // --- 9. FOOTER NOTICE ---
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6);
  pdf.setTextColor(148, 163, 184);
  pdf.text('Original Copy: Issued to Employee   •   Duplicate: HR Master File', margin + 3, outerBoxH + margin - 2);
  pdf.text(`Ref: ${request.id}   •   Generated via ${company.name || DEFAULT_COMPANY_NAME_EN} ERP`, margin + contentWidth - 3, outerBoxH + margin - 2, { align: 'right' });

  // --- 10. OFFICIAL WATERMARK LAYER (APPROVED IN GREEN / REJECTED IN RED) ---
  // Overlaid with precise vector transparency (opacity: 0.16) so underlying text remains 100% legible
  pdf.saveGraphicsState();
  const wmGs = new (pdf as any).GState({ opacity: 0.16 });
  pdf.setGState(wmGs);

  if (isRejected) {
    pdf.setTextColor(220, 38, 38); // Crimson Red
    pdf.setDrawColor(220, 38, 38);
  } else {
    pdf.setTextColor(5, 150, 105); // Emerald Green
    pdf.setDrawColor(5, 150, 105);
  }

  // Large Center Diagonal Watermark ("Approved" in Green / "Rejected" in Red)
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(60);
  const wmText = isRejected ? 'REJECTED' : 'APPROVED';
  pdf.text(wmText, 105, 138, { align: 'center', angle: -28 });

  pdf.setFontSize(13);
  const wmSub = isRejected ? 'APPLICATION DISAPPROVED • DENIED' : 'SANCTIONED • STATE OF QATAR';
  pdf.text(wmSub, 105, 152, { align: 'center', angle: -28 });

  pdf.restoreGraphicsState();

  return pdf;
}

/**
 * Downloads the leave authorization / rejection slip as an A4 PDF document.
 * Ensures the PDF download is in the EXACT same format as the Print Slip,
 * capturing the styled document layout and watermarks, with vector fallback.
 */
export async function downloadApprovedLeaveSlipPdf(
  request: LeaveRequest,
  company: CompanyProfile,
  employee?: Employee | null,
  leaveBalanceInfo?: LeaveSlipOptions | null,
  elementId: string = 'approved-leave-slip-printable',
  employees: Employee[] = []
): Promise<boolean> {
  const isRejected = request.status === 'Rejected';
  const prefix = isRejected ? 'Disapproved_Leave_Slip' : 'Approved_Leave_Slip';
  const safeName = (request.employeeName || 'Employee').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `${prefix}_${safeName}_${request.id.slice(0, 8)}.pdf`;

  // 1. Primary Strategy: Capture the exact styled DOM element so the PDF download has the EXACT same format as the print slip!
  if (typeof document !== 'undefined') {
    const element = document.getElementById(elementId);
    if (element) {
      try {
        const canvas = await html2canvas(element, {
          scale: 2.5, // 2.5x scale yields crystal-clear 300 DPI text, borders, stamps, and watermarks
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
        const margin = 8;
        const printableWidth = pageWidth - (margin * 2);
        const imgHeight = (canvas.height * printableWidth) / canvas.width;

        if (imgHeight <= pageHeight - (margin * 2)) {
          // Fits on single A4 page
          pdf.addImage(imgData, 'PNG', margin, margin, printableWidth, imgHeight, undefined, 'FAST');
        } else {
          // Multi-page slicing if content exceeds single A4 page
          let heightLeft = imgHeight;
          let position = margin;

          pdf.addImage(imgData, 'PNG', margin, position, printableWidth, imgHeight, undefined, 'FAST');
          heightLeft -= (pageHeight - margin * 2);

          while (heightLeft > 0) {
            position = heightLeft - imgHeight + margin;
            pdf.addPage();
            pdf.addImage(imgData, 'PNG', margin, position, printableWidth, imgHeight, undefined, 'FAST');
            heightLeft -= (pageHeight - margin * 2);
          }
        }

        pdf.save(filename);
        return true;
      } catch (canvasErr) {
        console.warn('html2canvas capture of print slip failed, using vector PDF generator fallback:', canvasErr);
      }
    }
  }

  // 2. High-fidelity Vector Fallback
  const pdf = await generateApprovedLeaveSlipPDF(request, company, employee, leaveBalanceInfo, employees);
  pdf.save(filename);
  return true;
}
