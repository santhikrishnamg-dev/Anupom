import JSZip from 'jszip';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas-pro';
import { Employee, CompanyProfile, PayrollAdjustmentRecord } from '../types';
import { COMPANY_LOGO_URL, COMPANY_LOGO_DATA_URL } from '../components/CompanyLogo';
import { calculateNormalOtAmount, calculateSpecialOtAmount } from './overtimeCalculator';
import { computeAllPayrollDeductions } from './payrollCalculator';
import { printHtmlViaIframe } from './printIframe';
import {
  DEFAULT_COMPANY_NAME_AR,
  getCompanySlug,
  translateCompanyNameToArabic,
} from './companyBrandSync';

export interface PayslipRecordData {
  emp: Employee;
  adj: PayrollAdjustmentRecord;
  allowances: number;
  deductions: number;
  netPay: number;
}

export interface PayslipGeneratorOptions {
  includeSeal?: boolean;
  sealUrl?: string;
  signatureUrl?: string;
  signatoryName?: string;
  signatoryRole?: string;
  currency?: string;
  autoPrint?: boolean;
}

export function getMonthDays(month: string, year: number): number {
  const monthMap: Record<string, number> = {
    january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
    july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
    jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
  };
  const mIndex = monthMap[(month || '').trim().toLowerCase()];
  if (mIndex !== undefined && year) {
    return new Date(year, mIndex + 1, 0).getDate();
  }
  return 30;
}

/**
 * Utility: Convert Numerical QAR to words
 */
export function numberToQARWords(num: number): string {
  if (isNaN(num) || num === 0) return 'Zero Qatari Riyals Only';

  const units = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  const teens = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const convertChunk = (n: number): string => {
    let str = '';
    if (n >= 100) {
      str += units[Math.floor(n / 100)] + ' Hundred ';
      n %= 100;
    }
    if (n >= 20) {
      str += tens[Math.floor(n / 10)] + ' ';
      n %= 10;
    } else if (n >= 10) {
      str += teens[n - 10] + ' ';
      n = 0;
    }
    if (n > 0) {
      str += units[n] + ' ';
    }
    return str.trim();
  };

  const integerPart = Math.floor(Math.abs(num));
  const decimalPart = Math.round((Math.abs(num) - integerPart) * 100);

  let result = '';
  if (integerPart >= 1000000) {
    result += convertChunk(Math.floor(integerPart / 1000000)) + ' Million ';
  }
  const thousands = Math.floor((integerPart % 1000000) / 1000);
  if (thousands > 0) {
    result += convertChunk(thousands) + ' Thousand ';
  }
  const remainder = integerPart % 1000;
  if (remainder > 0) {
    result += convertChunk(remainder) + ' ';
  }

  result = result.trim() + ' Qatari Riyals';
  if (decimalPart > 0) {
    result += ' and ' + convertChunk(decimalPart) + ' Dirhams';
  }
  return result + ' Only';
}

/**
 * Generate Clean, High-Precision Standalone HTML for an Employee Payslip
 * Matching the elegant boxed format from the template
 */
export function generateIndividualPayslipHTML(
  data: PayslipRecordData,
  company: CompanyProfile,
  month: string,
  year: number,
  options: PayslipGeneratorOptions = {}
): string {
  const { emp, adj, netPay } = data;
  const logoUrl = company?.logo || company?.logoUrl || COMPANY_LOGO_DATA_URL || COMPANY_LOGO_URL;
  const netInWords = numberToQARWords(netPay);
  const totalCalDays = getMonthDays(month, year);
  const attendanceDays = adj.daysPresent ?? (totalCalDays - (adj.unpaidDays || 0));
  const unpaidDays = adj.unpaidDays || 0;

  const fixedOtBase = adj.fixedOtAllowance !== undefined ? adj.fixedOtAllowance : (emp.otAllowance || 0);
  const fixedOtEarned = adj.fixedOtEarned !== undefined 
    ? adj.fixedOtEarned 
    : (adj.unpaidDays > 0 ? Math.max(0, Math.round((fixedOtBase * (attendanceDays / totalCalDays)) * 100) / 100) : fixedOtBase);
  const normalOtHrs = adj.normalOtHours !== undefined ? adj.normalOtHours : (adj.otHoursNormal || 0);
  const normalOtAmt = adj.normalOtAmount !== undefined 
    ? adj.normalOtAmount 
    : calculateNormalOtAmount(adj.basicSalary || 0, normalOtHrs, totalCalDays);
  const specialOtHrs = adj.specialOtHours !== undefined ? adj.specialOtHours : (adj.otHoursSpecial || 0);
  const specialOtAmt = adj.specialOtAmount !== undefined 
    ? adj.specialOtAmount 
    : calculateSpecialOtAmount(adj.basicSalary || 0, specialOtHrs, totalCalDays);

  const bonusHours = (adj as any).bonusHours || 0;
  const holidayOtHours = (adj as any).holidayOtHours !== undefined ? (adj as any).holidayOtHours : specialOtHrs;
  const incentiveOtHours = (adj as any).incentiveOtHours || (adj as any).fixedOtHours || 0;

  const totalAllowances = (adj.housingAllowance || 0) + (adj.foodAllowance || 0) + (adj.transportAllowance || 0) + (adj.otherAllowance || 0);

  // Format Date of Joining nicely (DD/MM/YYYY)
  let formattedDoj = emp.doj || (emp as any).joiningDate || 'N/A';
  if (formattedDoj && formattedDoj.includes('-')) {
    const parts = formattedDoj.split('-');
    if (parts.length === 3) {
      formattedDoj = parts[0].length === 4 ? `${parts[2]}/${parts[1]}/${parts[0]}` : `${parts[0]}/${parts[1]}/${parts[2]}`;
    }
  }

  // Build earnings items
  const isHourly = adj.payType === 'Hourly';
  const earningsList: { label: string; amount: number }[] = [];
  if (isHourly) {
    const rateLabel = (adj.hourlyRatesUsed && adj.hourlyRatesUsed.length > 0)
      ? ` @ ${adj.hourlyRatesUsed.map(r => r.toFixed(2)).join('/')}`
      : '';
    earningsList.push({
      label: `Normal Hours (${(adj.hourlyNormalHours || 0).toFixed(2)}h${rateLabel})`,
      amount: adj.hourlyNormalPay ?? adj.basicSalary ?? 0,
    });
    if ((adj.hourlyNormalOtPay || 0) > 0) {
      earningsList.push({ label: `Normal OT (${(adj.hourlyNormalOtHours || 0).toFixed(2)}h)`, amount: adj.hourlyNormalOtPay || 0 });
    }
    if ((adj.hourlyNightOtPay || 0) > 0) {
      earningsList.push({ label: `Night OT (${(adj.hourlyNightOtHours || 0).toFixed(2)}h)`, amount: adj.hourlyNightOtPay || 0 });
    }
    if ((adj.hourlyFridayOtPay || 0) > 0) {
      earningsList.push({ label: `Friday OT (${(adj.hourlyFridayOtHours || 0).toFixed(2)}h)`, amount: adj.hourlyFridayOtPay || 0 });
    }
    if ((adj.hourlyHolidayOtPay || 0) > 0) {
      earningsList.push({ label: `Holiday OT (${(adj.hourlyHolidayOtHours || 0).toFixed(2)}h)`, amount: adj.hourlyHolidayOtPay || 0 });
    }
    if ((adj.manualPaidLeaveAddition || 0) > 0) {
      earningsList.push({ label: 'Approved Paid Leave Addition', amount: adj.manualPaidLeaveAddition || 0 });
    }
    if ((adj.manualAllowanceAddition || adj.otherAllowance || 0) > 0) {
      earningsList.push({ label: 'Manual Allowances', amount: adj.manualAllowanceAddition || adj.otherAllowance || 0 });
    }
    if ((adj.minWageAdjustmentAmount || 0) > 0) {
      earningsList.push({ label: 'Minimum Wage Adjustment', amount: adj.minWageAdjustmentAmount || 0 });
    }
  } else {
    earningsList.push({ label: 'Basic Salary', amount: adj.basicSalary || emp.basicSalary || 0 });
    if (adj.housingAllowance > 0) earningsList.push({ label: 'Housing Allowance', amount: adj.housingAllowance });
    if (adj.foodAllowance > 0) earningsList.push({ label: 'Food Allowance', amount: adj.foodAllowance });
    if (adj.transportAllowance > 0) earningsList.push({ label: 'Transport Allowance', amount: adj.transportAllowance });
    if (adj.otherAllowance > 0) {
      const isProrated = (adj.otherAllowanceDeduction && adj.otherAllowanceDeduction > 0) || (unpaidDays > 0 && !!adj.contractualOtherAllowance);
      const otherLabel = isProrated ? `Other Allowance (${attendanceDays}/${totalCalDays}d)` : 'Other Allowance';
      earningsList.push({ label: otherLabel, amount: adj.otherAllowance });
    }
    if (fixedOtEarned > 0) earningsList.push({ label: 'Fixed Overtime Allowance', amount: fixedOtEarned });
    if (normalOtAmt > 0) earningsList.push({ label: `Normal OT (${normalOtHrs} hrs)`, amount: normalOtAmt });
    if (specialOtAmt > 0) earningsList.push({ label: `Holiday / Special OT (${specialOtHrs} hrs)`, amount: specialOtAmt });
    if (adj.otAmount > 0 && normalOtAmt === 0 && specialOtAmt === 0 && fixedOtEarned === 0) {
      earningsList.push({ label: 'Overtime Pay', amount: adj.otAmount });
    }
    if (adj.arrearsAmount > 0) earningsList.push({ label: 'Bonus / Arrears', amount: adj.arrearsAmount });
  }

  // Build deductions items
  const otherAllowDedHtml = adj.otherAllowanceDeduction !== undefined
    ? Math.max(0, adj.otherAllowanceDeduction)
    : Math.max(0, Math.round(((adj.contractualOtherAllowance ?? adj.otherAllowance ?? 0) - (adj.otherAllowanceEarned ?? adj.otherAllowance ?? 0)) * 100) / 100);
  const fixedOtDedHtml = adj.fixedOtDeduction !== undefined
    ? Math.max(0, adj.fixedOtDeduction)
    : Math.max(0, Math.round(((adj.fixedOtAllowance ?? 0) - (adj.fixedOtEarned ?? adj.fixedOtAllowance ?? 0)) * 100) / 100);
  const deductionsList: { label: string; amount: number }[] = [];
  if (adj.unpaidDeduction > 0) deductionsList.push({ label: `Absent / Unpaid (${unpaidDays}d)`, amount: adj.unpaidDeduction });
  if ((adj.gpExpiryAllowanceDeduction || 0) > 0) deductionsList.push({ label: `GP Expiry Allow. Ded. (${adj.gpExpiryDays || 0}d)`, amount: adj.gpExpiryAllowanceDeduction || 0 });
  if ((adj.slAllowanceDeduction || 0) > 0) deductionsList.push({ label: `Sick Leave Allow. Ded. (${adj.sickLeaveDays || 0}d)`, amount: adj.slAllowanceDeduction || 0 });
  if (otherAllowDedHtml > 0) deductionsList.push({ label: 'Other Allow. Proration Ded.', amount: otherAllowDedHtml });
  if (fixedOtDedHtml > 0) deductionsList.push({ label: 'Fixed OT Proration Ded.', amount: fixedOtDedHtml });
  if (adj.salaryAdvanceRecovery > 0) deductionsList.push({ label: 'Salary Advance Recovery', amount: adj.salaryAdvanceRecovery });
  if (adj.loanRecovery > 0) deductionsList.push({ label: 'Loan Installment', amount: adj.loanRecovery });
  if (adj.penaltyDeduction > 0) deductionsList.push({ label: 'Penalty / Safety Fine', amount: adj.penaltyDeduction });
  if (adj.otherDeduction > 0) deductionsList.push({ label: 'Other Deductions', amount: adj.otherDeduction });
  const totalDeductionsHtmlVal = computeAllPayrollDeductions(adj);

  const maxRows = Math.max(earningsList.length, deductionsList.length, 7);
  const escHtml = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const clientSiteRows = isHourly ? (adj.hourlyClientSiteBreakdown || []) : [];
  const totalHourlySum =
    adj.hourlyTotalHours ??
    ((adj.hourlyNormalHours || 0) +
      (adj.hourlyNormalOtHours || 0) +
      (adj.hourlyNightOtHours || 0) +
      (adj.hourlyFridayOtHours || 0) +
      (adj.hourlyHolidayOtHours || 0));

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Payslip_${emp.name.replace(/[^a-zA-Z0-9]/g, '_')}_${emp.empNo}_${month}_${year}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
      margin: 0;
      padding: 0;
      background-color: #f8fafc;
      color: #000000;
      font-size: 11px;
      line-height: 1.3;
    }
    .payslip-page {
      padding: 12mm;
    }
    .payslip-wrapper {
      max-width: 820px;
      margin: 0 auto;
      background: #ffffff;
      padding: 12px;
      border: 1.5px solid #000000;
      position: relative;
    }
    @media print {
      html, body {
        width: 210mm;
        background: #ffffff !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      .payslip-page {
        width: 210mm;
        padding: 12mm;
        margin: 0;
        background: #ffffff;
        page-break-inside: avoid;
        break-inside: avoid;
      }
      .payslip-page.has-next-page {
        page-break-after: always !important;
        break-after: page !important;
      }
      .payslip-wrapper {
        margin: 0;
        padding: 10px;
        border: 1.5px solid #000000;
        max-width: 100%;
      }
      .no-print {
        display: none !important;
      }
    }

    /* Header */
    .header-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 2px;
    }
    .header-logo {
      width: 18%;
      vertical-align: middle;
      text-align: left;
      padding: 4px;
    }
    .header-logo img {
      max-height: 52px;
      max-width: 120px;
      object-fit: contain;
    }
    .header-center {
      width: 82%;
      vertical-align: middle;
      text-align: center;
      padding: 4px;
    }
    .company-title {
      font-size: 16px;
      font-weight: bold;
      color: #0284c7;
      margin: 0;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }
    .company-address {
      font-size: 10.5px;
      color: #000000;
      margin: 2px 0;
      font-weight: 500;
    }
    .payslip-month-title {
      font-size: 11px;
      color: #000000;
      margin: 2px 0 0 0;
      font-weight: normal;
    }

    /* Section divider line */
    .divider {
      border-top: 1px solid #000000;
      margin: 4px 0;
    }

    /* Info Table */
    .info-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5px;
      margin: 4px 0 6px 0;
    }
    .info-table td {
      padding: 2.5px 4px;
      vertical-align: top;
    }
    .label-col {
      width: 18%;
      font-weight: 500;
      color: #000000;
    }
    .colon-col {
      width: 2%;
      text-align: center;
      font-weight: bold;
    }
    .val-col {
      width: 30%;
      font-weight: 600;
      color: #000000;
    }

    /* Matrix Table (Days & OT) */
    .matrix-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
      text-align: center;
      margin-bottom: 6px;
      border: 1px solid #000000;
    }
    .matrix-table th {
      border: 1px solid #000000;
      padding: 4px 2px;
      font-weight: bold;
      background: #ffffff;
      color: #000000;
    }
    .matrix-table td {
      border: 1px solid #000000;
      padding: 4px 2px;
      font-weight: 600;
    }

    /* Earnings & Deductions Matrix Table */
    .breakdown-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5px;
      border: 1px solid #000000;
    }
    .breakdown-table th {
      border: 1px solid #000000;
      padding: 5px 6px;
      font-weight: bold;
      background: #ffffff;
    }
    .breakdown-table td {
      border-left: 1px solid #000000;
      border-right: 1px solid #000000;
      padding: 3px 6px;
      height: 18px;
    }
    .col-desc {
      width: 35%;
      text-align: left;
    }
    .col-amt {
      width: 15%;
      text-align: right;
      font-weight: 500;
    }
    .total-row td {
      border-top: 1px solid #000000;
      border-bottom: 1px solid #000000;
      padding: 5px 6px;
      font-weight: bold;
    }

    /* Single Strip Bars */
    .strip-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5px;
      border-left: 1px solid #000000;
      border-right: 1px solid #000000;
      border-bottom: 1px solid #000000;
    }
    .strip-table td {
      padding: 4.5px 6px;
    }

    /* Payment Details Table */
    .payment-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
      border: 1px solid #000000;
      margin-top: 2px;
    }
    .payment-table th {
      border: 1px solid #000000;
      padding: 4px 6px;
      font-weight: bold;
      background: #ffffff;
    }
    .payment-table td {
      border: 1px solid #000000;
      padding: 4px 6px;
      font-weight: 500;
    }

    /* Disclaimer */
    .disclaimer {
      text-align: center;
      font-size: 9.5px;
      font-weight: bold;
      color: #000000;
      margin-top: 10px;
      padding: 4px 0;
    }
  </style>
</head>
<body>
  <div class="payslip-page">
  <div class="payslip-wrapper">
    <!-- Header -->
    <table class="header-table">
      <tr>
        <td class="header-logo">
          <img src="${logoUrl}" alt="Company Logo" onerror="this.onerror=null;this.src='${COMPANY_LOGO_DATA_URL}';">
        </td>
        <td class="header-center">
          <div class="company-title">${company.name || 'Anupom Trading & Contracting Company'}</div>
          <div class="company-address">CR NUMBER: ${company.crNumber || ''}, ${company.address || ''}</div>
          <div class="payslip-month-title">Payslip for the month of ${month} , ${year}</div>
        </td>
      </tr>
    </table>

    <div class="divider"></div>

    <!-- Employee Information Grid -->
    <table class="info-table">
      <tr>
        <td class="label-col">Emp ID</td>
        <td class="colon-col">:</td>
        <td class="val-col">${emp.empNo}</td>
        <td class="label-col">Employee Name</td>
        <td class="colon-col">:</td>
        <td class="val-col">${emp.name.toUpperCase()}</td>
      </tr>
      <tr>
        <td class="label-col">Location</td>
        <td class="colon-col">:</td>
        <td class="val-col">${emp.project || emp.department || 'DOHA'}</td>
        <td class="label-col">Grade</td>
        <td class="colon-col">:</td>
        <td class="val-col">${(emp as any).grade || emp.category || 'WORKER'}</td>
      </tr>
      <tr>
        <td class="label-col">Designation</td>
        <td class="colon-col">:</td>
        <td class="val-col">${emp.designation}</td>
        <td class="label-col">Passport No./QID</td>
        <td class="colon-col">:</td>
        <td class="val-col">${emp.qid || (emp as any).passportNo || 'N/A'}</td>
      </tr>
      <tr>
        <td class="label-col">Bank Name</td>
        <td class="colon-col">:</td>
        <td class="val-col">${emp.bankName || 'QNB'}</td>
        <td class="label-col">Date of Join</td>
        <td class="colon-col">:</td>
        <td class="val-col">${formattedDoj}</td>
      </tr>
      <tr>
        <td class="label-col">${isHourly ? 'Pay Type / Rate' : 'Basic Salary'}</td>
        <td class="colon-col">:</td>
        <td class="val-col">${isHourly ? `Hourly (${(adj.hourlyRatesUsed || []).map(r => r.toFixed(2)).join(' / ') || '0.00'} QAR/hr)` : (adj.basicSalary || emp.basicSalary || 0).toFixed(2)}</td>
        <td class="label-col">${isHourly ? 'Total Hours' : 'Allowance'}</td>
        <td class="colon-col">:</td>
        <td class="val-col">${isHourly ? `${(adj.hourlyTotalHours || 0).toFixed(2)} hrs` : totalAllowances.toFixed(2)}</td>
      </tr>
    </table>

    <!-- Attendance & OT Matrix -->
    <table class="matrix-table">
      <thead>
        <tr>
          ${isHourly ? `
          <th>Days Worked</th>
          <th>Normal Hrs</th>
          <th>Normal OT</th>
          <th>Night OT</th>
          <th>Friday OT</th>
          <th>Holiday OT</th>
          <th>Total Hours</th>` : `
          <th>Total Days</th>
          <th>Days Present</th>
          <th>Absent</th>
          <th>Normal OT</th>
          <th>Bonus Hours</th>
          <th>Holiday OT</th>
          <th>Incentive OT</th>`}
        </tr>
      </thead>
      <tbody>
        <tr>
          ${isHourly ? `
          <td>${attendanceDays}</td>
          <td>${(adj.hourlyNormalHours || 0).toFixed(2)}</td>
          <td>${(adj.hourlyNormalOtHours || 0).toFixed(2)}</td>
          <td>${(adj.hourlyNightOtHours || 0).toFixed(2)}</td>
          <td>${(adj.hourlyFridayOtHours || 0).toFixed(2)}</td>
          <td>${(adj.hourlyHolidayOtHours || 0).toFixed(2)}</td>
          <td><strong>${totalHourlySum.toFixed(2)}</strong></td>` : `
          <td>${totalCalDays}</td>
          <td>${attendanceDays}</td>
          <td>${unpaidDays}</td>
          <td>${normalOtHrs}</td>
          <td>${bonusHours}</td>
          <td>${holidayOtHours}</td>
          <td>${incentiveOtHours}</td>`}
        </tr>
      </tbody>
    </table>

    ${isHourly && clientSiteRows.length > 0 ? `
    <!-- Client / Site Working Hours Breakdown -->
    <div style="font-weight: bold; font-size: 9.5px; margin: 2px 0 2px 1px;">Working Hours by Client / Site${clientSiteRows.length > 1 ? ` (${clientSiteRows.length} assignments)` : ''} :</div>
    <table class="matrix-table" style="font-size: 9.5px;">
      <thead>
        <tr>
          <th style="text-align: left; padding-left: 4px;">Client / Project</th>
          <th style="text-align: left; padding-left: 4px;">Site / Location</th>
          <th>Days</th>
          <th style="text-align: right; padding-right: 4px;">Normal</th>
          <th style="text-align: right; padding-right: 4px;">Norm OT</th>
          <th style="text-align: right; padding-right: 4px;">Spec OT</th>
          <th style="text-align: right; padding-right: 4px;">Total Hrs</th>
          <th style="text-align: right; padding-right: 4px;">Amount (QAR)</th>
        </tr>
      </thead>
      <tbody>
        ${clientSiteRows.map(row => {
          const specOt = (row.nightOtHours || 0) + (row.fridayOtHours || 0) + (row.holidayOtHours || 0);
          return `
        <tr>
          <td style="text-align: left; padding-left: 4px;">${escHtml(row.clientName)}</td>
          <td style="text-align: left; padding-left: 4px;">${escHtml(row.siteName || '-')}</td>
          <td>${row.workedDays}</td>
          <td style="text-align: right; padding-right: 4px;">${(row.normalHours || 0).toFixed(2)}</td>
          <td style="text-align: right; padding-right: 4px;">${(row.normalOtHours || 0).toFixed(2)}</td>
          <td style="text-align: right; padding-right: 4px;">${specOt.toFixed(2)}</td>
          <td style="text-align: right; padding-right: 4px;"><strong>${(row.totalHours || 0).toFixed(2)}</strong></td>
          <td style="text-align: right; padding-right: 4px;">${(row.totalPayQAR || 0).toFixed(2)}</td>
        </tr>`;
        }).join('')}
        ${clientSiteRows.length > 1 ? `
        <tr style="background: #f1f5f9;">
          <td colspan="3" style="text-align: left; padding-left: 4px; font-weight: bold;">Total Across All Clients / Sites</td>
          <td style="text-align: right; padding-right: 4px; font-weight: bold;">${clientSiteRows.reduce((s, r) => s + (r.normalHours || 0), 0).toFixed(2)}</td>
          <td style="text-align: right; padding-right: 4px; font-weight: bold;">${clientSiteRows.reduce((s, r) => s + (r.normalOtHours || 0), 0).toFixed(2)}</td>
          <td style="text-align: right; padding-right: 4px; font-weight: bold;">${clientSiteRows.reduce((s, r) => s + (r.nightOtHours || 0) + (r.fridayOtHours || 0) + (r.holidayOtHours || 0), 0).toFixed(2)}</td>
          <td style="text-align: right; padding-right: 4px; font-weight: bold;">${clientSiteRows.reduce((s, r) => s + (r.totalHours || 0), 0).toFixed(2)}</td>
          <td style="text-align: right; padding-right: 4px; font-weight: bold;">${clientSiteRows.reduce((s, r) => s + (r.totalPayQAR || 0), 0).toFixed(2)}</td>
        </tr>` : ''}
      </tbody>
    </table>` : ''}

    <!-- Earnings & Deductions Breakdown -->
    <table class="breakdown-table">
      <thead>
        <tr>
          <th class="col-desc">Earnings</th>
          <th class="col-amt">Amount</th>
          <th class="col-desc">Deductions</th>
          <th class="col-amt">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${Array.from({ length: maxRows }).map((_, i) => {
          const e = earningsList[i];
          const d = deductionsList[i];
          return `
          <tr>
            <td class="col-desc">${e ? e.label : ''}</td>
            <td class="col-amt">${e ? e.amount.toFixed(2) : ''}</td>
            <td class="col-desc">${d ? d.label : ''}</td>
            <td class="col-amt">${d ? d.amount.toFixed(2) : ''}</td>
          </tr>`;
        }).join('')}
        <tr class="total-row">
          <td>Total Earnings :</td>
          <td class="col-amt">${(adj.grossEarnings !== undefined ? adj.grossEarnings : (adj.totalEarnings !== undefined ? adj.totalEarnings : earningsList.reduce((s, x) => s + x.amount, 0))).toFixed(2)}</td>
          <td>Total Deduction :</td>
          <td class="col-amt">${totalDeductionsHtmlVal.toFixed(2)}</td>
        </tr>
      </tbody>
    </table>

    <!-- Net Pay Row -->
    <table class="strip-table">
      <tr>
        <td style="width: 50%; font-weight: bold; text-align: center; font-size: 11px;">Net Pay :</td>
        <td style="width: 50%; font-weight: bold; text-align: right; font-size: 11px; padding-right: 12px;">${netPay.toFixed(2)}</td>
      </tr>
    </table>

    <!-- Amount in Words Row -->
    <table class="strip-table">
      <tr>
        <td style="width: 16%; font-weight: bold; font-style: italic;">Qatari Riyal :</td>
        <td style="width: 84%; font-weight: 500;">${netInWords}</td>
      </tr>
    </table>

    <!-- Payment Details Section -->
    <div style="font-weight: bold; font-size: 10.5px; margin: 6px 0 2px 2px;">Payment Details :</div>
    <table class="payment-table">
      <thead>
        <tr>
          <th style="width: 25%; text-align: left;">Mode of Payment</th>
          <th style="width: 50%; text-align: center;">Employee Bank</th>
          <th style="width: 25%; text-align: right;">Amount (QAR)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="text-align: left;">BANK</td>
          <td style="text-align: center;">${emp.bankName || 'QNB'}${emp.iban ? ` - ${emp.iban}` : ''}</td>
          <td style="text-align: right; font-weight: bold;">${netPay.toFixed(2)}</td>
        </tr>
      </tbody>
    </table>

    ${isHourly && adj.belowMinimumWage ? `<div style="margin-top:6px;padding:4px 8px;border:1px solid #d97706;background:#fef3c7;font-size:9.5px;color:#92400e;"><strong>Note:</strong> Gross pay is below configured full-month minimum wage threshold (QAR ${(adj.minWageThresholdQAR || 0).toFixed(2)}, shortfall QAR ${(adj.minWageShortfallQAR || 0).toFixed(2)}). Flagged for HR/Finance review.</div>` : ''}
    <!-- Disclaimer -->
    <div class="disclaimer">
      **This is a computer generated Payslip and doesn't require any signature**
    </div>
  </div>
  </div>

  ${options.autoPrint ? `
  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 400);
    };
  </script>` : ''}
</body>
</html>`;
}

/**
 * Build high-resolution Direct Vector PDF Document of an individual employee's Salary Statement
 * Matching the elegant official Qatar WPS boxed format from the template
 */
export function buildDirectPayslipPDFDoc(
  data: PayslipRecordData,
  company: CompanyProfile,
  month: string,
  year: number
): jsPDF {
  const { emp, adj, netPay } = data;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 10;
  const contentWidth = pageWidth - margin * 2;

  const totalCalDays = getMonthDays(month, year);
  const attendanceDays = adj.daysPresent ?? (totalCalDays - (adj.unpaidDays || 0));
  const unpaidDays = adj.unpaidDays || 0;

  const fixedOtBase = adj.fixedOtAllowance !== undefined ? adj.fixedOtAllowance : (emp.otAllowance || 0);
  const fixedOtEarned = adj.fixedOtEarned !== undefined 
    ? adj.fixedOtEarned 
    : (unpaidDays > 0 ? Math.max(0, Math.round((fixedOtBase * (attendanceDays / totalCalDays)) * 100) / 100) : fixedOtBase);
  const normalOtHrs = adj.normalOtHours !== undefined ? adj.normalOtHours : (adj.otHoursNormal || 0);
  const normalOtAmt = adj.normalOtAmount !== undefined 
    ? adj.normalOtAmount 
    : calculateNormalOtAmount(adj.basicSalary || 0, normalOtHrs, totalCalDays);
  const specialOtHrs = adj.specialOtHours !== undefined ? adj.specialOtHours : (adj.otHoursSpecial || 0);
  const specialOtAmt = adj.specialOtAmount !== undefined 
    ? adj.specialOtAmount 
    : calculateSpecialOtAmount(adj.basicSalary || 0, specialOtHrs, totalCalDays);

  const bonusHours = (adj as any).bonusHours || 0;
  const holidayOtHours = (adj as any).holidayOtHours !== undefined ? (adj as any).holidayOtHours : specialOtHrs;
  const incentiveOtHours = (adj as any).incentiveOtHours || (adj as any).fixedOtHours || 0;

  const totalAllowances = (adj.housingAllowance || 0) + (adj.foodAllowance || 0) + (adj.transportAllowance || 0) + (adj.otherAllowance || 0);

  // Format Date of Joining nicely (DD/MM/YYYY)
  let formattedDoj = emp.doj || (emp as any).joiningDate || 'N/A';
  if (formattedDoj && formattedDoj.includes('-')) {
    const parts = formattedDoj.split('-');
    if (parts.length === 3) {
      formattedDoj = parts[0].length === 4 ? `${parts[2]}/${parts[1]}/${parts[0]}` : `${parts[0]}/${parts[1]}/${parts[2]}`;
    }
  }

  // Earnings items
  const isHourlyPdf = adj.payType === 'Hourly';
  const earningsList: { label: string; amount: number }[] = [];
  if (isHourlyPdf) {
    earningsList.push({
      label: `Normal Hrs (${(adj.hourlyNormalHours || 0).toFixed(2)}h)`,
      amount: adj.hourlyNormalPay ?? adj.basicSalary ?? 0,
    });
    if ((adj.hourlyNormalOtPay || 0) > 0) earningsList.push({ label: `Normal OT (${(adj.hourlyNormalOtHours || 0).toFixed(2)}h)`, amount: adj.hourlyNormalOtPay || 0 });
    if ((adj.hourlyNightOtPay || 0) > 0) earningsList.push({ label: `Night OT (${(adj.hourlyNightOtHours || 0).toFixed(2)}h)`, amount: adj.hourlyNightOtPay || 0 });
    if ((adj.hourlyFridayOtPay || 0) > 0) earningsList.push({ label: `Friday OT (${(adj.hourlyFridayOtHours || 0).toFixed(2)}h)`, amount: adj.hourlyFridayOtPay || 0 });
    if ((adj.hourlyHolidayOtPay || 0) > 0) earningsList.push({ label: `Holiday OT (${(adj.hourlyHolidayOtHours || 0).toFixed(2)}h)`, amount: adj.hourlyHolidayOtPay || 0 });
    if ((adj.manualPaidLeaveAddition || 0) > 0) earningsList.push({ label: 'Approved Paid Leave', amount: adj.manualPaidLeaveAddition || 0 });
    if ((adj.manualAllowanceAddition || adj.otherAllowance || 0) > 0) earningsList.push({ label: 'Manual Allowances', amount: adj.manualAllowanceAddition || adj.otherAllowance || 0 });
    if ((adj.minWageAdjustmentAmount || 0) > 0) earningsList.push({ label: 'Min Wage Adjustment', amount: adj.minWageAdjustmentAmount || 0 });
  } else {
    earningsList.push({ label: 'Basic Salary', amount: adj.basicSalary || emp.basicSalary || 0 });
    if (adj.housingAllowance > 0) earningsList.push({ label: 'Housing Allowance', amount: adj.housingAllowance });
    if (adj.foodAllowance > 0) earningsList.push({ label: 'Food Allowance', amount: adj.foodAllowance });
    if (adj.transportAllowance > 0) earningsList.push({ label: 'Transport Allowance', amount: adj.transportAllowance });
    if (adj.otherAllowance > 0) earningsList.push({ label: 'Other Allowance', amount: adj.otherAllowance });
    if (fixedOtEarned > 0) earningsList.push({ label: 'Fixed Overtime Allowance', amount: fixedOtEarned });
    if (normalOtAmt > 0) earningsList.push({ label: `Normal OT (${normalOtHrs} hrs)`, amount: normalOtAmt });
    if (specialOtAmt > 0) earningsList.push({ label: `Holiday / Special OT (${specialOtHrs} hrs)`, amount: specialOtAmt });
    if (adj.otAmount > 0 && normalOtAmt === 0 && specialOtAmt === 0 && fixedOtEarned === 0) {
      earningsList.push({ label: 'Overtime Pay', amount: adj.otAmount });
    }
    if (adj.arrearsAmount > 0) earningsList.push({ label: 'Bonus / Arrears', amount: adj.arrearsAmount });
  }

  // Deductions items
  const otherAllowDedPdf = adj.otherAllowanceDeduction !== undefined
    ? Math.max(0, adj.otherAllowanceDeduction)
    : Math.max(0, Math.round(((adj.contractualOtherAllowance ?? adj.otherAllowance ?? 0) - (adj.otherAllowanceEarned ?? adj.otherAllowance ?? 0)) * 100) / 100);
  const fixedOtDedPdf = adj.fixedOtDeduction !== undefined
    ? Math.max(0, adj.fixedOtDeduction)
    : Math.max(0, Math.round(((adj.fixedOtAllowance ?? 0) - (adj.fixedOtEarned ?? adj.fixedOtAllowance ?? 0)) * 100) / 100);
  const deductionsList: { label: string; amount: number }[] = [];
  if (adj.unpaidDeduction > 0) deductionsList.push({ label: `Absent / Unpaid (${unpaidDays}d)`, amount: adj.unpaidDeduction });
  if ((adj.gpExpiryAllowanceDeduction || 0) > 0) deductionsList.push({ label: `GP Expiry Allow. Ded. (${adj.gpExpiryDays || 0}d)`, amount: adj.gpExpiryAllowanceDeduction || 0 });
  if ((adj.slAllowanceDeduction || 0) > 0) deductionsList.push({ label: `Sick Leave Allow. Ded. (${adj.sickLeaveDays || 0}d)`, amount: adj.slAllowanceDeduction || 0 });
  if (otherAllowDedPdf > 0) deductionsList.push({ label: 'Other Allow. Proration Ded.', amount: otherAllowDedPdf });
  if (fixedOtDedPdf > 0) deductionsList.push({ label: 'Fixed OT Proration Ded.', amount: fixedOtDedPdf });
  if (adj.salaryAdvanceRecovery > 0) deductionsList.push({ label: 'Salary Advance Recovery', amount: adj.salaryAdvanceRecovery });
  if (adj.loanRecovery > 0) deductionsList.push({ label: 'Loan Installment', amount: adj.loanRecovery });
  if (adj.penaltyDeduction > 0) deductionsList.push({ label: 'Penalty / Safety Fine', amount: adj.penaltyDeduction });
  if (adj.otherDeduction > 0) deductionsList.push({ label: 'Other Deductions', amount: adj.otherDeduction });

  const pdfClientSiteRows = isHourlyPdf ? (adj.hourlyClientSiteBreakdown || []) : [];
  const pdfTotalHourlySum =
    adj.hourlyTotalHours ??
    ((adj.hourlyNormalHours || 0) +
      (adj.hourlyNormalOtHours || 0) +
      (adj.hourlyNightOtHours || 0) +
      (adj.hourlyFridayOtHours || 0) +
      (adj.hourlyHolidayOtHours || 0));
  const pdfSiteTableExtraH =
    isHourlyPdf && pdfClientSiteRows.length > 0
      ? 11 + pdfClientSiteRows.length * 5 + (pdfClientSiteRows.length > 1 ? 5 : 0)
      : 0;

  // Outer Border Box
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  const outerHeight = Math.min(pageHeight - margin * 2, 162 + pdfSiteTableExtraH);
  doc.rect(margin, margin, contentWidth, outerHeight);

  // 1. Header Section
  // Left: Anupom Logo
  doc.setFillColor(255, 255, 255);
  doc.circle(margin + 12, margin + 10, 8.5, 'F');
  const customDataLogo = [company?.logo, company?.logoUrl].find(c => typeof c === 'string' && c.startsWith('data:image/'));
  const logoToEmbed = customDataLogo || COMPANY_LOGO_DATA_URL || COMPANY_LOGO_URL;
  try {
    const imgFormat = logoToEmbed.startsWith('data:image/jpeg') || logoToEmbed.startsWith('data:image/jpg') ? 'JPEG' : 'PNG';
    doc.addImage(logoToEmbed, imgFormat, margin + 3, margin + 2.5, 20, 15, undefined, 'FAST');
  } catch (err) {
    doc.setFillColor(255, 255, 255);
    doc.circle(margin + 12, margin + 10, 8, 'F');
    doc.setDrawColor(139, 29, 36);
    doc.setLineWidth(0.8);
    doc.circle(margin + 12, margin + 10, 8, 'S');
    doc.setTextColor(139, 29, 36);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('ATC', margin + 12, margin + 11.5, { align: 'center' });
  }

  // Center: Company Name & Address & Payslip Month
  doc.setTextColor(2, 132, 199); // Sky/Blue
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(company.name.toUpperCase(), margin + contentWidth / 2 + 5, margin + 7.5, { align: 'center' });

  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`CR NUMBER: ${company.crNumber || ''}, `, margin + contentWidth / 2 + 5, margin + 12.5, { align: 'center' });

  doc.setFontSize(9);
  doc.text(`Payslip for the month of ${month} , ${year}`, margin + contentWidth / 2 + 5, margin + 17, { align: 'center' });

  // Top Divider line
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.3);
  doc.line(margin, margin + 20, margin + contentWidth, margin + 20);

  // 2. Employee Info Table (2 Columns)
  const infoY = margin + 21;
  const leftX = margin + 3;
  const midX = margin + contentWidth / 2 + 3;
  const col1ValX = leftX + 32;
  const col2ValX = midX + 36;
  const lineH = 4.8;

  doc.setFontSize(8.5);

  const drawInfoRow = (
    label1: string, val1: string,
    label2: string, val2: string,
    y: number
  ) => {
    // Left col
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(0, 0, 0);
    doc.text(label1, leftX, y);
    doc.text(':', leftX + 28, y);
    doc.setFont('helvetica', 'bold');
    doc.text(val1, col1ValX, y);

    // Right col
    doc.setFont('helvetica', 'normal');
    doc.text(label2, midX, y);
    doc.text(':', midX + 32, y);
    doc.setFont('helvetica', 'bold');
    doc.text(val2, col2ValX, y);
  };

  drawInfoRow('Emp ID', emp.empNo, 'Employee Name', emp.name.toUpperCase().substring(0, 28), infoY + lineH);
  drawInfoRow('Location', (emp.project || emp.department || 'DOHA').substring(0, 22), 'Grade', ((emp as any).grade || emp.category || 'WORKER').substring(0, 20), infoY + lineH * 2);
  drawInfoRow('Designation', (emp.designation || 'Staff').substring(0, 22), 'Passport No./QID', emp.qid || (emp as any).passportNo || 'N/A', infoY + lineH * 3);
  drawInfoRow('Bank Name', (emp.bankName || 'QNB').substring(0, 22), 'Date of Join', formattedDoj, infoY + lineH * 4);
  if (isHourlyPdf) {
    const rateTxt = (adj.hourlyRatesUsed && adj.hourlyRatesUsed.length > 0)
      ? adj.hourlyRatesUsed.map(r => r.toFixed(2)).join(' / ')
      : '0.00';
    drawInfoRow('Pay Type / Rate', `Hourly (${rateTxt}/hr)`.substring(0, 28), 'Total Hours', `${pdfTotalHourlySum.toFixed(2)} hrs`, infoY + lineH * 5);
  } else {
    drawInfoRow('Basic Salary', (adj.basicSalary || emp.basicSalary || 0).toFixed(2), 'Allowance', totalAllowances.toFixed(2), infoY + lineH * 5);
  }

  // 3. Attendance & Overtime Matrix Bar Table
  const matrixY = infoY + lineH * 5 + 3;
  const matrixH = 11;
  const matrixCols = isHourlyPdf
    ? [
        { title: 'Days Worked', val: attendanceDays.toString() },
        { title: 'Normal Hrs', val: (adj.hourlyNormalHours || 0).toFixed(2) },
        { title: 'Normal OT', val: (adj.hourlyNormalOtHours || 0).toFixed(2) },
        { title: 'Night OT', val: (adj.hourlyNightOtHours || 0).toFixed(2) },
        { title: 'Friday OT', val: (adj.hourlyFridayOtHours || 0).toFixed(2) },
        { title: 'Holiday OT', val: (adj.hourlyHolidayOtHours || 0).toFixed(2) },
        { title: 'Total Hours', val: pdfTotalHourlySum.toFixed(2) },
      ]
    : [
        { title: 'Total Days', val: totalCalDays.toString() },
        { title: 'Days Present', val: attendanceDays.toString() },
        { title: 'Absent', val: unpaidDays.toString() },
        { title: 'Normal OT', val: normalOtHrs.toString() },
        { title: 'Bonus Hours', val: bonusHours.toString() },
        { title: 'Holiday OT', val: holidayOtHours.toString() },
        { title: 'Incentive OT', val: incentiveOtHours.toString() },
      ];
  const colW = contentWidth / matrixCols.length;

  doc.rect(margin, matrixY, contentWidth, matrixH);
  doc.line(margin, matrixY + 5.5, margin + contentWidth, matrixY + 5.5);

  matrixCols.forEach((col, idx) => {
    const x = margin + idx * colW;
    if (idx > 0) {
      doc.line(x, matrixY, x, matrixY + matrixH);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(0, 0, 0);
    doc.text(col.title, x + colW / 2, matrixY + 4, { align: 'center' });

    doc.setFont('helvetica', isHourlyPdf && idx === matrixCols.length - 1 ? 'bold' : 'normal');
    doc.text(col.val, x + colW / 2, matrixY + 9.5, { align: 'center' });
  });

  // 3b. Client / Site Working Hours Breakdown (Hourly employees)
  let breakY = matrixY + matrixH;
  if (isHourlyPdf && pdfClientSiteRows.length > 0) {
    const csTitleY = breakY + 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(0, 0, 0);
    doc.text(
      `Working Hours by Client / Site${pdfClientSiteRows.length > 1 ? ` (${pdfClientSiteRows.length} assignments)` : ''} :`,
      margin + 1,
      csTitleY
    );

    const csTableY = csTitleY + 1.5;
    const csRowH = 5;
    const hasCsTotal = pdfClientSiteRows.length > 1;
    const csTableH = csRowH + pdfClientSiteRows.length * csRowH + (hasCsTotal ? csRowH : 0);
    // Column widths summing to contentWidth (190mm)
    const cw = [
      contentWidth * 0.24, // Client
      contentWidth * 0.20, // Site
      contentWidth * 0.07, // Days
      contentWidth * 0.10, // Normal
      contentWidth * 0.09, // Norm OT
      contentWidth * 0.09, // Spec OT
      contentWidth * 0.10, // Total Hrs
      contentWidth * 0.11, // Amount
    ];
    const cx: number[] = [];
    let accX = margin;
    for (const w of cw) {
      cx.push(accX);
      accX += w;
    }

    doc.rect(margin, csTableY, contentWidth, csTableH);
    doc.line(margin, csTableY + csRowH, margin + contentWidth, csTableY + csRowH);
    for (let i = 1; i < cx.length; i++) {
      doc.line(cx[i], csTableY, cx[i], csTableY + csTableH);
    }

    const csHeaders = ['Client / Project', 'Site', 'Days', 'Normal', 'Norm OT', 'Spec OT', 'Total Hrs', 'QAR'];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.7);
    csHeaders.forEach((h, i) => {
      if (i <= 1) doc.text(h, cx[i] + 1.5, csTableY + 3.5);
      else if (i === 2) doc.text(h, cx[i] + cw[i] / 2, csTableY + 3.5, { align: 'center' });
      else doc.text(h, cx[i] + cw[i] - 1.5, csTableY + 3.5, { align: 'right' });
    });

    pdfClientSiteRows.forEach((row, idx) => {
      const ry = csTableY + csRowH + idx * csRowH;
      if (idx > 0) doc.line(margin, ry, margin + contentWidth, ry);
      const specOt = (row.nightOtHours || 0) + (row.fridayOtHours || 0) + (row.holidayOtHours || 0);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.text(String(row.clientName || '-').substring(0, 24), cx[0] + 1.5, ry + 3.5);
      doc.text(String(row.siteName || '-').substring(0, 20), cx[1] + 1.5, ry + 3.5);
      doc.text(String(row.workedDays), cx[2] + cw[2] / 2, ry + 3.5, { align: 'center' });
      doc.text((row.normalHours || 0).toFixed(2), cx[3] + cw[3] - 1.5, ry + 3.5, { align: 'right' });
      doc.text((row.normalOtHours || 0).toFixed(2), cx[4] + cw[4] - 1.5, ry + 3.5, { align: 'right' });
      doc.text(specOt.toFixed(2), cx[5] + cw[5] - 1.5, ry + 3.5, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text((row.totalHours || 0).toFixed(2), cx[6] + cw[6] - 1.5, ry + 3.5, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.text((row.totalPayQAR || 0).toFixed(2), cx[7] + cw[7] - 1.5, ry + 3.5, { align: 'right' });
    });

    if (hasCsTotal) {
      const ty = csTableY + csRowH + pdfClientSiteRows.length * csRowH;
      doc.line(margin, ty, margin + contentWidth, ty);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.text('Total', cx[0] + 1.5, ty + 3.5);
      doc.text(pdfClientSiteRows.reduce((s, r) => s + (r.normalHours || 0), 0).toFixed(2), cx[3] + cw[3] - 1.5, ty + 3.5, { align: 'right' });
      doc.text(pdfClientSiteRows.reduce((s, r) => s + (r.normalOtHours || 0), 0).toFixed(2), cx[4] + cw[4] - 1.5, ty + 3.5, { align: 'right' });
      doc.text(
        pdfClientSiteRows.reduce((s, r) => s + (r.nightOtHours || 0) + (r.fridayOtHours || 0) + (r.holidayOtHours || 0), 0).toFixed(2),
        cx[5] + cw[5] - 1.5,
        ty + 3.5,
        { align: 'right' }
      );
      doc.text(pdfClientSiteRows.reduce((s, r) => s + (r.totalHours || 0), 0).toFixed(2), cx[6] + cw[6] - 1.5, ty + 3.5, { align: 'right' });
      doc.text(pdfClientSiteRows.reduce((s, r) => s + (r.totalPayQAR || 0), 0).toFixed(2), cx[7] + cw[7] - 1.5, ty + 3.5, { align: 'right' });
    }

    breakY = csTableY + csTableH + 0.5;
  }

  // 4. Earnings & Deductions Breakdown Table
  const breakH = 56;
  const halfW = contentWidth / 2;

  // Box and header
  doc.rect(margin, breakY, contentWidth, breakH);
  doc.line(margin, breakY + 6, margin + contentWidth, breakY + 6);
  // Center vertical split
  doc.line(margin + halfW, breakY, margin + halfW, breakY + breakH);

  // Earnings Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Earnings', margin + 8, breakY + 4.5);
  doc.text('Amount', margin + halfW - 8, breakY + 4.5, { align: 'right' });

  // Deductions Header
  doc.text('Deductions', margin + halfW + 8, breakY + 4.5);
  doc.text('Amount', margin + contentWidth - 8, breakY + 4.5, { align: 'right' });

  // Draw row items
  const rowStartY = breakY + 10;
  const maxRowsCount = Math.max(earningsList.length, deductionsList.length, 6);
  const rowSpacing = 4.8;

  for (let i = 0; i < maxRowsCount; i++) {
    const yPos = rowStartY + i * rowSpacing;
    const e = earningsList[i];
    const d = deductionsList[i];

    if (e) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(e.label, margin + 4, yPos);
      doc.text(e.amount.toFixed(2), margin + halfW - 6, yPos, { align: 'right' });
    }

    if (d) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(d.label, margin + halfW + 4, yPos);
      doc.text(d.amount.toFixed(2), margin + contentWidth - 6, yPos, { align: 'right' });
    }
  }

  // Total Row at bottom of table
  const totalRowY = breakY + breakH - 6;
  doc.line(margin, totalRowY, margin + contentWidth, totalRowY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Total Earnings :', margin + 4, totalRowY + 4.5);
  const totalEarningsPdfVal = adj.grossEarnings !== undefined ? adj.grossEarnings : (adj.totalEarnings !== undefined ? adj.totalEarnings : earningsList.reduce((s, x) => s + x.amount, 0));
  const totalDeductionsPdfVal = computeAllPayrollDeductions(adj);
  doc.text(totalEarningsPdfVal.toFixed(2), margin + halfW - 6, totalRowY + 4.5, { align: 'right' });

  doc.text('Total Deduction :', margin + halfW + 4, totalRowY + 4.5);
  doc.text(totalDeductionsPdfVal.toFixed(2), margin + contentWidth - 6, totalRowY + 4.5, { align: 'right' });

  // 5. Net Pay Row
  const netRowY = breakY + breakH;
  doc.rect(margin, netRowY, contentWidth, 7);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Net Pay :', margin + halfW, netRowY + 5, { align: 'center' });
  doc.text(netPay.toFixed(2), margin + contentWidth - 6, netRowY + 5, { align: 'right' });

  // 6. Qatari Riyal Words Row
  const wordsRowY = netRowY + 7;
  doc.rect(margin, wordsRowY, contentWidth, 7);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Qatari Riyal :', margin + 4, wordsRowY + 4.8);
  doc.setFont('helvetica', 'normal');
  doc.text(numberToQARWords(netPay), margin + 28, wordsRowY + 4.8);

  // 7. Payment Details Section
  const payTitleY = wordsRowY + 11;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Payment Details :', margin + 2, payTitleY);

  const payTableY = payTitleY + 2;
  const payTableH = 11;
  doc.rect(margin, payTableY, contentWidth, payTableH);
  doc.line(margin, payTableY + 5.5, margin + contentWidth, payTableY + 5.5);

  const pCol1 = contentWidth * 0.25;
  const pCol2 = contentWidth * 0.50;
  doc.line(margin + pCol1, payTableY, margin + pCol1, payTableY + payTableH);
  doc.line(margin + pCol1 + pCol2, payTableY, margin + pCol1 + pCol2, payTableY + payTableH);

  // Headers
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('Mode of Payment', margin + 4, payTableY + 4);
  doc.text('Employee Bank', margin + pCol1 + pCol2 / 2, payTableY + 4, { align: 'center' });
  doc.text('Amount (QAR)', margin + contentWidth - 6, payTableY + 4, { align: 'right' });

  // Row
  doc.setFont('helvetica', 'normal');
  doc.text('BANK', margin + 4, payTableY + 9.5);
  doc.text(`${emp.bankName || 'QNB'}${emp.iban ? ` - ${emp.iban}` : ''}`, margin + pCol1 + pCol2 / 2, payTableY + 9.5, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text(netPay.toFixed(2), margin + contentWidth - 6, payTableY + 9.5, { align: 'right' });

  // 8. Disclaimer Footer & Real-Time Generation Timestamp
  const disclaimerY = payTableY + payTableH + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(0, 0, 0);
  doc.text('**This is a computer generated Payslip and doesn\'t require any signature**', margin + contentWidth / 2, disclaimerY, { align: 'center' });

  const now = new Date();
  const realTimeStr = now.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' + now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 100, 100);
  doc.text(`Official Salary Statement • Generated in Real-Time: ${realTimeStr} • WPS Ref: QCB-WPS-${(month || '').slice(0, 3).toUpperCase()}${year}-${emp.empNo}`, margin + contentWidth / 2, disclaimerY + 4, { align: 'center' });

  return doc;
}

/**
 * Trigger high-resolution Direct Vector PDF download of an individual employee's Salary Statement
 */
export function downloadDirectPayslipPDF(
  data: PayslipRecordData,
  company: CompanyProfile,
  month: string,
  year: number,
  customFilename?: string
): void {
  const doc = buildDirectPayslipPDFDoc(data, company, month, year);
  const cleanName = data.emp.name.replace(/[^a-zA-Z0-9]/g, '_');
  const filename = customFilename || `Salary_Statement_${cleanName}_${data.emp.empNo}_${month}_${year}.pdf`;
  doc.save(filename);
}

/**
 * Generate high-resolution Direct Vector PDF Base64 string for an individual employee's Salary Statement
 * Used for official email attachments so recipients receive only official .pdf payslip files.
 */
export function generateDirectPayslipPDFBase64(
  data: PayslipRecordData,
  company: CompanyProfile,
  month: string,
  year: number
): string {
  const doc = buildDirectPayslipPDFDoc(data, company, month, year);
  const dataUri = doc.output('datauristring');
  const commaIndex = dataUri.indexOf(',');
  if (commaIndex !== -1) {
    return dataUri.substring(commaIndex + 1);
  }
  return dataUri;
}

/**
 * Trigger high-resolution PDF download of an individual employee's Salary Statement
 * Automatically attempts DOM capture and falls back smoothly to high-fidelity direct vector PDF.
 */
export async function downloadPayslipElementAsPDF(
  elementIdOrElement: string | HTMLElement,
  filename: string,
  fallbackData?: { data: PayslipRecordData; company: CompanyProfile; month: string; year: number }
): Promise<void> {
  const element = typeof elementIdOrElement === 'string' 
    ? document.getElementById(elementIdOrElement) 
    : elementIdOrElement;
  
  if (!element && fallbackData) {
    downloadDirectPayslipPDF(fallbackData.data, fallbackData.company, fallbackData.month, fallbackData.year, filename);
    return;
  }

  if (!element) {
    throw new Error('Salary Statement document container not found');
  }

  try {
    const canvas = await html2canvas(element, {
      scale: 2,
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

    const imgWidth = 210;
    const pageHeight = 297;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;
    
    let heightLeft = imgHeight;
    let position = 0;

    pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight, undefined, 'FAST');
    heightLeft -= pageHeight;

    while (heightLeft > 0) {
      position = heightLeft - imgHeight;
      pdf.addPage();
      pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight, undefined, 'FAST');
      heightLeft -= pageHeight;
    }

    pdf.save(filename);
  } catch (err) {
    console.warn('html2canvas capture encountered an issue, generating high-fidelity vector PDF:', err);
    if (fallbackData) {
      downloadDirectPayslipPDF(fallbackData.data, fallbackData.company, fallbackData.month, fallbackData.year, filename);
    } else {
      throw err;
    }
  }
}

/**
 * Open dedicated, high-fidelity print window for an individual employee's Salary Statement
 * Automatically uses popup window or isolated hidden iframe to guarantee clean print in any browser or iframe.
 */
export function openSinglePayslipPrintWindow(
  data: PayslipRecordData,
  company: CompanyProfile,
  month: string,
  year: number
): void {
  const htmlContent = generateIndividualPayslipHTML(data, company, month, year, { autoPrint: false });
  printHtmlViaIframe(htmlContent, 'single-payslip-print-iframe');
}

/**
 * Trigger single-click download of an individual employee's payslip as an official PDF file
 */
export function downloadSingleEmployeePayslip(
  data: PayslipRecordData,
  company: CompanyProfile,
  month: string,
  year: number
): void {
  downloadDirectPayslipPDF(data, company, month, year);
}

/**
 * Trigger single-click download of all/selected employees' payslips inside a ZIP file
 * Each file in the zip is clearly named with the employee's name and ID.
 */
export async function downloadBulkPayslipsZip(
  records: PayslipRecordData[],
  company: CompanyProfile,
  month: string,
  year: number,
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  const zip = new JSZip();
  const folder = zip.folder(`Payslips_${month}_${year}`) || zip;
  const usedNames = new Set<string>();

  for (let i = 0; i < records.length; i++) {
    const item = records[i];
    const pdfDoc = buildDirectPayslipPDFDoc(item, company, month, year);
    const pdfArrayBuffer = pdfDoc.output('arraybuffer');

    const rawName = (item.emp.name || 'Employee')
      .trim()
      .replace(/[<>:"/\\|?*]+/g, '')
      .replace(/\s+/g, '_');
    let baseName = `${rawName}_${item.emp.empNo}_${month}_${year}`;
    if (usedNames.has(baseName.toLowerCase())) {
      baseName = `${baseName}_${i + 1}`;
    }
    usedNames.add(baseName.toLowerCase());

    folder.file(`${baseName}.pdf`, pdfArrayBuffer);

    if (onProgress) {
      onProgress(i + 1, records.length);
    }

    if (i % 15 === 14) {
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(zipBlob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${getCompanySlug(company?.name)}_Payslips_${month}_${year}_(${records.length}_Employees).zip`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Open Single-Click Printable Document Window for Selected or All Employees
 * Formats each payslip cleanly on its own A4 page without browser headers/footers.
 */
export function openBulkPayslipsPrintWindow(
  records: PayslipRecordData[],
  company: CompanyProfile,
  month: string,
  year: number
): void {
  if (!records || records.length === 0) return;

  const firstHtml = generateIndividualPayslipHTML(records[0], company, month, year, { autoPrint: false });
  const styleMatch = firstHtml.match(/<style>([\s\S]*?)<\/style>/i);
  const extractedStyles = styleMatch ? styleMatch[1] : '';

  const individualPages = records.map((r, idx) => {
    const fullHtml = generateIndividualPayslipHTML(r, company, month, year, { autoPrint: false });
    const bodyMatch = fullHtml.match(/<div class="payslip-page">([\s\S]*?)<\/div>\s*<\/body>/i);
    const hasNext = idx < records.length - 1;
    if (bodyMatch) {
      return `<div class="payslip-page${hasNext ? ' has-next-page' : ''}">${bodyMatch[1]}</div>`;
    }
    return fullHtml;
  }).join('\n');

  const combinedHTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Payslips_${month}_${year}_(${records.length}_Employees)</title>
  <style>${extractedStyles}</style>
</head>
<body>
  ${individualPages}
  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 450);
    };
  </script>
</body>
</html>`;

  printHtmlViaIframe(combinedHTML, 'batch-payslip-print-iframe');
}

/**
 * Generate formatted HTML email body for sending to employee
 */
export function generatePayslipEmailContent(
  data: PayslipRecordData,
  company: CompanyProfile,
  month: string,
  year: number
): { subject: string; htmlBody: string } {
  const { emp, adj, netPay } = data;
  const companyName = company.name || 'Anupom Trading & Contracting Company';
  const subject = `Your Payslip for ${month}, ${year} - ${companyName}`;
  const totalCalDays = getMonthDays(month, year);
  const attendanceDays = adj.daysPresent ?? (totalCalDays - (adj.unpaidDays || 0));

  // Determine Payment Date
  const paymentDate = adj.paymentDate || `${year}-${String(month.toLowerCase().startsWith('aug') ? '08' : '09').padStart(2, '0')}-${String(totalCalDays).padStart(2, '0')}`;
  const paymentDateFormatted = new Date(paymentDate).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }) || `${totalCalDays} ${month} ${year}`;

  const fixedOtBase = adj.fixedOtAllowance !== undefined ? adj.fixedOtAllowance : (emp.otAllowance || 0);
  const fixedOtEarned = adj.fixedOtEarned !== undefined 
    ? adj.fixedOtEarned 
    : (adj.unpaidDays > 0 ? Math.max(0, Math.round((fixedOtBase * (attendanceDays / totalCalDays)) * 100) / 100) : fixedOtBase);
  const normalOtHrs = adj.normalOtHours !== undefined ? adj.normalOtHours : (adj.otHoursNormal || 0);
  const normalOtAmt = adj.normalOtAmount !== undefined 
    ? adj.normalOtAmount 
    : calculateNormalOtAmount(adj.basicSalary || 0, normalOtHrs, totalCalDays);
  const specialOtHrs = adj.specialOtHours !== undefined ? adj.specialOtHours : (adj.otHoursSpecial || 0);
  const specialOtAmt = adj.specialOtAmount !== undefined 
    ? adj.specialOtAmount 
    : calculateSpecialOtAmount(adj.basicSalary || 0, specialOtHrs, totalCalDays);

  const wpsRef = `QCB-WPS-${year}-${emp.empNo}`;

  const htmlBody = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; color: #0f172a; margin: 0; padding: 24px; }
    .email-card { max-width: 620px; margin: 0 auto; background: #ffffff; border-radius: 14px; border: 1px solid #cbd5e1; overflow: hidden; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.08); }
    .header { background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); color: #ffffff; padding: 28px 24px; text-align: center; border-bottom: 4px solid #8B1D24; }
    .company-name { font-size: 19px; font-weight: 800; margin: 0; letter-spacing: -0.3px; color: #ffffff; }
    .company-sub { color: #94a3b8; font-size: 12px; margin-top: 4px; }
    .period-badge { display: inline-block; background: #8B1D24; color: #ffffff; padding: 5px 16px; border-radius: 20px; font-size: 12px; font-weight: 700; margin-top: 12px; text-transform: uppercase; letter-spacing: 0.5px; }
    .content { padding: 28px 24px; }
    .greeting { font-size: 16px; font-weight: 700; color: #0f172a; margin: 0 0 14px 0; }
    .intro-text { font-size: 13.5px; color: #334155; line-height: 1.6; margin: 0 0 20px 0; }
    
    /* Summary Details Highlights Card */
    .summary-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px; margin-bottom: 22px; }
    .summary-title { font-size: 11px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 12px; display: block; }
    .summary-grid { width: 100%; border-collapse: collapse; }
    .summary-grid td { padding: 8px 10px; font-size: 13px; }
    .summary-label { color: #64748b; font-weight: 600; width: 38%; }
    .summary-value { color: #0f172a; font-weight: 700; }
    
    /* Net Salary Feature Box */
    .net-box { background: linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%); border: 2px solid #10b981; border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 24px; }
    .net-title { font-size: 11.5px; color: #065f46; text-transform: uppercase; font-weight: 800; letter-spacing: 0.6px; }
    .net-val { font-size: 28px; font-weight: 900; color: #047857; margin-top: 4px; font-family: monospace; }
    .net-words { font-size: 11.5px; color: #065f46; margin-top: 4px; font-style: italic; }

    /* Breakdown Table */
    .breakdown-table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-bottom: 22px; }
    .breakdown-table th { background: #f1f5f9; padding: 8px 12px; text-align: left; font-weight: 700; color: #475569; border-bottom: 1px solid #cbd5e1; }
    .breakdown-table td { padding: 8px 12px; border-bottom: 1px solid #f1f5f9; color: #334155; }
    .amount-cell { text-align: right; font-family: monospace; font-weight: 600; }

    /* Download / Attachment Action Box */
    .action-box { background: #eff6ff; border: 1.5px dashed #3b82f6; border-radius: 12px; padding: 18px; text-align: center; margin-bottom: 20px; }
    .action-text { font-size: 13px; color: #1e40af; font-weight: 600; margin: 0 0 10px 0; }
    .action-btn { display: inline-block; background: #2563eb; color: #ffffff !important; text-decoration: none; font-weight: 700; font-size: 13px; padding: 10px 22px; border-radius: 8px; box-shadow: 0 4px 6px -1px rgba(37, 99, 235, 0.3); }
    .attachment-notice { font-size: 11.5px; color: #64748b; margin-top: 10px; display: block; }

    .footer { background: #f8fafc; padding: 20px 24px; text-align: center; font-size: 11.5px; color: #64748b; border-top: 1px solid #e2e8f0; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="email-card">
    <div class="header">
      <h1 class="company-name">${companyName}</h1>
      <div class="company-sub">${company.nameArabic || (company.name ? translateCompanyNameToArabic(company.name) : DEFAULT_COMPANY_NAME_AR)}</div>
      <div class="period-badge">Monthly Salary Statement: ${month} ${year}</div>
    </div>
    
    <div class="content">
      <p class="greeting">Dear ${emp.name},</p>
      
      <p class="intro-text">
        Your official payslip for <strong>${month}, ${year}</strong> has been disbursed in compliance with the Qatar Wages Protection System (WPS) and Qatar Labour Law No. 14 of 2004. Please review your summary details below.
      </p>

      <!-- Mandatory Summary Details -->
      <div class="summary-card">
        <span class="summary-title">Payroll Summary Details</span>
        <table class="summary-grid">
          <tr>
            <td class="summary-label">Pay Period:</td>
            <td class="summary-value">${month} ${year}</td>
          </tr>
          <tr>
            <td class="summary-label">Net Salary:</td>
            <td class="summary-value" style="color: #047857; font-size: 14px;">QAR ${netPay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
          <tr>
            <td class="summary-label">Payment Date:</td>
            <td class="summary-value">${paymentDateFormatted}</td>
          </tr>
          <tr>
            <td class="summary-label">Employee ID & QID:</td>
            <td class="summary-value">${emp.empNo} • QID: ${emp.qid || 'N/A'}</td>
          </tr>
          <tr>
            <td class="summary-label">WPS Reference:</td>
            <td class="summary-value" style="font-family: monospace;">${wpsRef}</td>
          </tr>
          <tr>
            <td class="summary-label">Disbursal Account:</td>
            <td class="summary-value">${emp.bankName || 'QNB'} ${emp.iban ? `(IBAN: ${emp.iban.slice(0, 10)}...)` : ''}</td>
          </tr>
        </table>
      </div>

      <!-- Net Salary Highlight -->
      <div class="net-box">
        <div class="net-title">Total Net Salary Credited</div>
        <div class="net-val">QAR ${netPay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
        <div class="net-words">${numberToQARWords(netPay)}</div>
      </div>

      <!-- Itemized Salary Breakdown -->
      <table class="breakdown-table">
        <thead>
          <tr>
            <th>Earnings Item</th>
            <th style="text-align: right;">Amount (QAR)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Basic Salary</td>
            <td class="amount-cell">QAR ${(adj.basicSalary || emp.basicSalary || 0).toFixed(2)}</td>
          </tr>
          <tr>
            <td>Fixed Allowances (Housing, Food, Transport)</td>
            <td class="amount-cell">QAR ${(adj.housingAllowance + adj.foodAllowance + adj.transportAllowance + adj.otherAllowance).toFixed(2)}</td>
          </tr>
          ${fixedOtBase > 0 ? `
          <tr>
            <td>Fixed Overtime ${adj.unpaidDays > 0 ? `(Prorated ${attendanceDays}/${totalCalDays}d)` : '(Full)'}</td>
            <td class="amount-cell" style="color: #047857;">+QAR ${fixedOtEarned.toFixed(2)}</td>
          </tr>` : ''}
          ${(normalOtHrs > 0 || normalOtAmt > 0) ? `
          <tr>
            <td>Normal Overtime (${normalOtHrs} hrs @ 1.25x)</td>
            <td class="amount-cell" style="color: #b45309;">+QAR ${normalOtAmt.toFixed(2)}</td>
          </tr>` : ''}
          ${(specialOtHrs > 0 || specialOtAmt > 0) ? `
          <tr>
            <td>Holiday / Weekend Overtime (${specialOtHrs} hrs @ 1.50x)</td>
            <td class="amount-cell" style="color: #0369a1;">+QAR ${specialOtAmt.toFixed(2)}</td>
          </tr>` : ''}
          ${adj.arrearsAmount > 0 ? `
          <tr>
            <td>Arrears / Retroactive Addition</td>
            <td class="amount-cell" style="color: #1d4ed8;">+QAR ${adj.arrearsAmount.toFixed(2)}</td>
          </tr>` : ''}
          ${adj.totalDeductions > 0 ? `
          <tr style="background: #fef2f2;">
            <td style="color: #b91c1c; font-weight: 600;">Statutory / Advance Deductions</td>
            <td class="amount-cell" style="color: #dc2626;">-QAR ${adj.totalDeductions.toFixed(2)}</td>
          </tr>` : ''}
        </tbody>
      </table>

      <!-- Attached or Downloadable PDF Link for the Payslip -->
      <div class="action-box">
        <p class="action-text">📄 Official Statement Attached</p>
        <p style="font-size: 12px; color: #475569; margin: 0 0 12px 0;">
          Your itemized, signed and sealed electronic monthly payslip has been attached to this email. You can view or save it directly for your records.
        </p>
        <span class="attachment-notice">📎 Attached Document: <strong>Payslip_${emp.name.replace(/[^a-zA-Z0-9]/g, '_')}_${month}_${year}.pdf</strong></span>
      </div>

    </div>

    <div class="footer">
      <strong>${companyName}</strong> • Human Resources & Payroll Administration<br>
      CR No. ${company.crNumber || ''} • Doha, State of Qatar<br>
      This is an automated WPS payroll transmission. For questions or disputes, contact HR at ${company.email || ''}.
    </div>
  </div>
</body>
</html>
  `;

  return { subject, htmlBody };
}
