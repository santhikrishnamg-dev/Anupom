import ExcelJS from 'exceljs';
import { Employee, CompanyProfile, LoanRecord } from '../types';
import { EOSBCalculationResult, calculateEOSBLiabilityDetails, calculateServicePeriod, isAnupomSponsor } from './eosbCalculator';
import { DEFAULT_COMPANY_NAME_EN, getCompanySlug } from './companyBrandSync';

export interface EosbDraftExportOptions {
  targetDate: string; // The future as-of projection date (YYYY-MM-DD)
  company: CompanyProfile;
  loans: LoanRecord[];
  calculateEOSB: (emp: Employee, asOfDate: string) => EOSBCalculationResult;
  calculateLeave: (emp: Employee, asOfDate: string) => { leaveBalance: number; [key: string]: any };
  scopeLabel?: string; // e.g. "All Active Employees (53)" or "Selected Employees (12)"
  scenarioName?: string; // e.g. "Year-End 2027 EOSB Projection"
  includeDepartmentBreakdown?: boolean;
}

export interface EosbProjectedRow {
  sno: number;
  emp: Employee;
  calc: EOSBCalculationResult;
  leaveBalance: number;
  leaveEncashment: number;
  pendingLoans: number;
  netPayout: number;
  serviceFormatted: string;
}

/**
 * Computes the projection details for an employee as of a future date.
 */
export function getEosbProjectedRow(
  emp: Employee,
  targetDate: string,
  loans: LoanRecord[],
  calculateEOSB: (emp: Employee, asOfDate: string) => EOSBCalculationResult,
  calculateLeave: (emp: Employee, asOfDate: string) => { leaveBalance: number; [key: string]: any },
  sno: number = 1
): EosbProjectedRow {
  const calc = calculateEOSB(emp, targetDate);
  const leaveCalc = calculateLeave(emp, targetDate);
  const leaveBalance = Math.max(0, leaveCalc?.leaveBalance || 0);

  const dailyBasic = calc.dailyBasicSalary || (emp.basicSalary ? Math.round((emp.basicSalary / 30) * 100) / 100 : 0);
  const leaveEncashment = calc.isEligible
    ? (Math.abs(leaveBalance - calc.leaveDaysAccrued) < 0.01
        ? calc.leaveSalaryAccruedQAR
        : Math.round(leaveBalance * dailyBasic * 100) / 100)
    : 0;

  const empLoans = loans.filter(l => l.employeeId === emp.id && l.status === 'Active');
  const pendingLoans = empLoans.reduce((sum, l) => sum + (l.remainingBalance || 0), 0);

  const gratuity = calc.isEligible ? (calc.totalGratuityQAR || 0) : 0;
  const netPayout = Math.max(0, Math.round((gratuity + leaveEncashment - pendingLoans) * 100) / 100);

  const effectiveDate = calc.effectiveEndDate || targetDate;
  const period = calculateServicePeriod(emp.doj || targetDate, effectiveDate);

  return {
    sno,
    emp,
    calc,
    leaveBalance,
    leaveEncashment,
    pendingLoans,
    netPayout,
    serviceFormatted: period.formatted
  };
}

/**
 * Generates and downloads the executive-formatted Excel workbook (.xlsx)
 * with future date projection for active or selected employees.
 */
export async function exportEOSBDraftReportToExcel(
  employees: Employee[],
  options: EosbDraftExportOptions
): Promise<void> {
  const {
    targetDate,
    company,
    loans,
    calculateEOSB,
    calculateLeave,
    scopeLabel = `Active Workforce (${employees.length} Staff)`,
    scenarioName = 'Workforce EOSB Draft Projection',
    includeDepartmentBreakdown = true
  } = options;

  if (!employees || employees.length === 0) {
    throw new Error('No employees provided for EOSB draft export.');
  }

  // Pre-calculate projection for all employees
  const projectedRows: EosbProjectedRow[] = employees.map((emp, idx) => 
    getEosbProjectedRow(emp, targetDate, loans, calculateEOSB, calculateLeave, idx + 1)
  );

  const workbook = new ExcelJS.Workbook();
  workbook.creator = `${company.name || DEFAULT_COMPANY_NAME_EN} Human Resources`;
  workbook.created = new Date();

  const fontName = 'Segoe UI';

  // Summary Metrics
  const totalEmployees = projectedRows.length;
  const eligibleEmployees = projectedRows.filter(r => r.calc.isEligible).length;
  const underOneYearEmployees = projectedRows.filter(r => r.calc.isAnupomSponsored && !r.calc.hasCompletedOneYear).length;
  const externalSponsoredEmployees = projectedRows.filter(r => !r.calc.isAnupomSponsored).length;

  const totalBasic = projectedRows.reduce((sum, r) => sum + (r.emp.basicSalary || 0), 0);
  const totalGratuity = projectedRows.reduce((sum, r) => sum + (r.calc.isEligible ? r.calc.totalGratuityQAR : 0), 0);
  const totalLeaveLiability = projectedRows.reduce((sum, r) => sum + r.leaveEncashment, 0);
  const totalLoanDeductions = projectedRows.reduce((sum, r) => sum + r.pendingLoans, 0);
  const totalNetPayout = projectedRows.reduce((sum, r) => sum + r.netPayout, 0);

  // =========================================================================
  // SHEET 1: EOSB Draft Projection
  // =========================================================================
  const ws = workbook.addWorksheet('EOSB Draft Projection', {
    views: [{ showGridLines: true, state: 'frozen', xSplit: 3, ySplit: 7 }],
    properties: { defaultRowHeight: 20 }
  });

  const totalCols = 21;

  // Set explicit column widths
  const colWidths = [
    6,   // 1. S.No
    11,  // 2. Emp No
    25,  // 3. Employee Name
    16,  // 4. QID
    22,  // 5. Designation
    20,  // 6. Department / Project
    28,  // 7. Sponsor
    13,  // 8. Date of Joining
    14,  // 9. Projected As-Of
    22,  // 10. Projected Service
    12,  // 11. Decimal Yrs
    17,  // 12. Monthly Basic
    15,  // 13. Daily Wage
    14,  // 14. Gratuity Days
    18,  // 15. Projected Gratuity
    15,  // 16. Leave Days
    18,  // 17. Leave Encashment
    17,  // 18. Pending Loans
    20,  // 19. Net Payout
    18,  // 20. EOSB Status
    32   // 21. Remarks / Ineligibility
  ];

  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });

  // Convert col index to letter (1 -> A, 21 -> U)
  const getColLetter = (idx: number): string => {
    let temp = idx;
    let letter = '';
    while (temp > 0) {
      const mod = (temp - 1) % 26;
      letter = String.fromCharCode(65 + mod) + letter;
      temp = Math.floor((temp - mod) / 26);
    }
    return letter;
  };
  const lastColLetter = getColLetter(totalCols); // 'U'

  // ROW 1: Main Title Banner
  ws.mergeCells(`A1:${lastColLetter}1`);
  const r1 = ws.getCell('A1');
  r1.value = `${(company.name || DEFAULT_COMPANY_NAME_EN).toUpperCase()} — EOSB & FINAL SETTLEMENT DRAFT PROJECTION REPORT`;
  r1.font = { name: fontName, size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  r1.alignment = { vertical: 'middle', horizontal: 'center' };
  r1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }; // Deep Navy Slate
  ws.getRow(1).height = 30;

  // ROW 2: Subtitle & Projection Parameters
  ws.mergeCells(`A2:${lastColLetter}2`);
  const r2 = ws.getCell('A2');
  const nowStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  r2.value = `Scenario: ${scenarioName}  |  Projected As-Of Date: ${targetDate}  |  Generated On: ${nowStr}  |  Scope: ${scopeLabel}  |  Legal Basis: Qatar Labour Law Art. 54 & Art. 79`;
  r2.font = { name: fontName, size: 9, italic: true, color: { argb: 'FF94A3B8' } };
  r2.alignment = { vertical: 'middle', horizontal: 'center' };
  r2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  ws.getRow(2).height = 20;

  // ROW 3: Draft Disclaimer Banner
  ws.mergeCells(`A3:${lastColLetter}3`);
  const r3 = ws.getCell('A3');
  r3.value = `⚠️  OFFICIAL DRAFT & PROVISIONING ESTIMATE: Figures are statutorily projected as of ${targetDate} assuming continuous active service. Final separation settlements require reconciliation against actual final attendance, approved leave records, and pending loan statements.`;
  r3.font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FF92400E' } }; // Amber-900
  r3.alignment = { vertical: 'middle', horizontal: 'center' };
  r3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } }; // Amber-100
  ws.getRow(3).height = 22;

  // ROW 4: Metric KPI Strip
  ws.mergeCells('A4:C4');
  ws.getCell('A4').value = `Total Staff: ${totalEmployees} (${eligibleEmployees} Eligible)`;
  ws.getCell('A4').font = { name: fontName, size: 9, bold: true, color: { argb: 'FF1E40AF' } };
  ws.getCell('A4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
  ws.getCell('A4').alignment = { vertical: 'middle', horizontal: 'center' };

  ws.mergeCells('D4:G4');
  ws.getCell('D4').value = `Projected Gratuity (Art. 54): QAR ${totalGratuity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  ws.getCell('D4').font = { name: fontName, size: 9, bold: true, color: { argb: 'FFB45309' } }; // Amber
  ws.getCell('D4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
  ws.getCell('D4').alignment = { vertical: 'middle', horizontal: 'center' };

  ws.mergeCells('H4:L4');
  ws.getCell('H4').value = `Projected Leave Encashment (Art. 79): QAR ${totalLeaveLiability.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  ws.getCell('H4').font = { name: fontName, size: 9, bold: true, color: { argb: 'FF047857' } }; // Emerald
  ws.getCell('H4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
  ws.getCell('H4').alignment = { vertical: 'middle', horizontal: 'center' };

  ws.mergeCells('M4:P4');
  ws.getCell('M4').value = `Pending Loan Recoveries: QAR ${totalLoanDeductions.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  ws.getCell('M4').font = { name: fontName, size: 9, bold: true, color: { argb: 'FFB91C1C' } }; // Red
  ws.getCell('M4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
  ws.getCell('M4').alignment = { vertical: 'middle', horizontal: 'center' };

  ws.mergeCells(`Q4:${lastColLetter}4`);
  ws.getCell('Q4').value = `NET PROJECTED SETTLEMENT: QAR ${totalNetPayout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  ws.getCell('Q4').font = { name: fontName, size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getCell('Q4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF047857' } }; // Bold Emerald
  ws.getCell('Q4').alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(4).height = 24;

  // ROW 5: Spacer Row
  ws.getRow(5).height = 6;

  // ROW 6: Super Categories Header
  const superHeaders = [
    { start: 1, end: 7, title: 'PART 1: EMPLOYEE IDENTIFICATION', color: 'FF1E40AF' }, // Blue
    { start: 8, end: 13, title: `PART 2: SERVICE & SALARY PROFILE (AS OF ${targetDate})`, color: 'FF0369A1' }, // Sky
    { start: 14, end: 17, title: 'PART 3: PROJECTED STATUTORY ACCRUALS (QAR)', color: 'FF0F766E' }, // Teal
    { start: 18, end: 19, title: 'PART 4: DEDUCTIONS & NET SETTLEMENT', color: 'FF047857' }, // Emerald
    { start: 20, end: 21, title: 'PART 5: STATUTORY ELIGIBILITY & AUDIT', color: 'FF334155' } // Slate
  ];

  superHeaders.forEach(sh => {
    ws.mergeCells(6, sh.start, 6, sh.end);
    const cell = ws.getCell(6, sh.start);
    cell.value = sh.title;
    cell.font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: sh.color } };
  });
  ws.getRow(6).height = 22;

  // ROW 7: Detailed Column Headers
  const columnHeaders = [
    'S.No',
    'Emp No',
    'Employee Name',
    'QID Number',
    'Designation',
    'Department / Project',
    'Legal Sponsor',
    'Date of Joining (DOJ)',
    `Projected As-Of`,
    'Projected Service Period',
    'Service Yrs (Dec)',
    'Monthly Basic (QAR)',
    'Daily Wage (QAR)',
    'Gratuity Days',
    'Projected Gratuity (QAR)',
    'Leave Days',
    'Projected Leave Salary (QAR)',
    'Pending Loans (QAR)',
    'Net Projected Payout (QAR)',
    'EOSB Status',
    'Statutory Eligibility Remarks'
  ];

  const headerRow = ws.getRow(7);
  headerRow.height = 26;
  columnHeaders.forEach((colTitle, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = colTitle;
    cell.font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } }; // Dark Slate
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF475569' } },
      bottom: { style: 'medium', color: { argb: 'FF0284C7' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } }
    };
  });

  // DATA ROWS
  let currentRowIdx = 8;
  const borderThin = {
    top: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
    bottom: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
    left: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
    right: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } }
  };

  projectedRows.forEach((row, idx) => {
    const dataRow = ws.getRow(currentRowIdx);
    dataRow.height = 20;
    const isEven = idx % 2 === 0;
    const rowBg = isEven ? 'FFFFFFFF' : 'FFF8FAFC';

    // 1. S.No
    const c1 = dataRow.getCell(1);
    c1.value = row.sno;
    c1.alignment = { vertical: 'middle', horizontal: 'center' };
    c1.font = { name: fontName, size: 8.5, color: { argb: 'FF64748B' } };

    // 2. Emp No
    const c2 = dataRow.getCell(2);
    c2.value = row.emp.empNo;
    c2.alignment = { vertical: 'middle', horizontal: 'center' };
    c2.font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FFB45309' } }; // Amber

    // 3. Employee Name
    const c3 = dataRow.getCell(3);
    c3.value = row.emp.name;
    c3.alignment = { vertical: 'middle', horizontal: 'left' };
    c3.font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FF0F172A' } };

    // 4. QID
    const c4 = dataRow.getCell(4);
    c4.value = row.emp.qid || '—';
    c4.alignment = { vertical: 'middle', horizontal: 'center' };
    c4.font = { name: fontName, size: 8.5, color: { argb: 'FF334155' } };

    // 5. Designation
    const c5 = dataRow.getCell(5);
    c5.value = row.emp.designation;
    c5.alignment = { vertical: 'middle', horizontal: 'left' };
    c5.font = { name: fontName, size: 8.5, color: { argb: 'FF334155' } };

    // 6. Department / Project
    const c6 = dataRow.getCell(6);
    c6.value = row.emp.project || row.emp.department;
    c6.alignment = { vertical: 'middle', horizontal: 'left' };
    c6.font = { name: fontName, size: 8.5, color: { argb: 'FF334155' } };

    // 7. Sponsor
    const c7 = dataRow.getCell(7);
    c7.value = row.emp.sponsor || 'Anupom Trading & Contracting Company';
    c7.alignment = { vertical: 'middle', horizontal: 'left' };
    c7.font = { name: fontName, size: 8, color: { argb: row.calc.isAnupomSponsored ? 'FF047857' : 'FFBE123C' } };

    // 8. DOJ
    const c8 = dataRow.getCell(8);
    c8.value = row.emp.doj;
    c8.alignment = { vertical: 'middle', horizontal: 'center' };
    c8.font = { name: fontName, size: 8.5, color: { argb: 'FF334155' } };

    // 9. Projected As-Of (capped at marked LWD if earlier)
    const c9 = dataRow.getCell(9);
    c9.value = row.calc.effectiveEndDate || targetDate;
    c9.alignment = { vertical: 'middle', horizontal: 'center' };
    c9.font = { name: fontName, size: 8.5, color: { argb: 'FF0284C7' } };

    // 10. Projected Service
    const c10 = dataRow.getCell(10);
    c10.value = row.serviceFormatted;
    c10.alignment = { vertical: 'middle', horizontal: 'center' };
    c10.font = { name: fontName, size: 8.5, color: { argb: 'FF0F172A' } };

    // 11. Decimal Years
    const c11 = dataRow.getCell(11);
    c11.value = Math.round(row.calc.totalYearsDecimal * 100) / 100;
    c11.alignment = { vertical: 'middle', horizontal: 'right' };
    c11.numFmt = '0.00';
    c11.font = { name: fontName, size: 8.5, color: { argb: 'FF0F172A' } };

    // 12. Monthly Basic Salary
    const c12 = dataRow.getCell(12);
    c12.value = row.emp.basicSalary || 0;
    c12.alignment = { vertical: 'middle', horizontal: 'right' };
    c12.numFmt = '"QAR "#,##0.00';
    c12.font = { name: fontName, size: 8.5, color: { argb: 'FF0F172A' } };

    // 13. Daily Wage
    const c13 = dataRow.getCell(13);
    c13.value = Math.round(((row.emp.basicSalary || 0) / 30) * 100) / 100;
    c13.alignment = { vertical: 'middle', horizontal: 'right' };
    c13.numFmt = '"QAR "#,##0.00';
    c13.font = { name: fontName, size: 8.5, color: { argb: 'FF475569' } };

    // 14. Gratuity Days
    const c14 = dataRow.getCell(14);
    c14.value = row.calc.isEligible ? row.calc.gratuityDays : 0;
    c14.alignment = { vertical: 'middle', horizontal: 'right' };
    c14.numFmt = '0.0';
    c14.font = { name: fontName, size: 8.5, color: { argb: row.calc.isEligible ? 'FF0F172A' : 'FF94A3B8' } };

    // 15. Projected Gratuity
    const c15 = dataRow.getCell(15);
    c15.value = row.calc.isEligible ? row.calc.totalGratuityQAR : 0;
    c15.alignment = { vertical: 'middle', horizontal: 'right' };
    c15.numFmt = '"QAR "#,##0.00';
    c15.font = { name: fontName, size: 8.5, bold: row.calc.isEligible, color: { argb: row.calc.isEligible ? 'FFB45309' : 'FF94A3B8' } };

    // 16. Leave Days
    const c16 = dataRow.getCell(16);
    c16.value = row.calc.isEligible ? Math.round(row.leaveBalance * 10) / 10 : 0;
    c16.alignment = { vertical: 'middle', horizontal: 'right' };
    c16.numFmt = '0.0';
    c16.font = { name: fontName, size: 8.5, color: { argb: 'FF0F172A' } };

    // 17. Leave Encashment
    const c17 = dataRow.getCell(17);
    c17.value = row.leaveEncashment;
    c17.alignment = { vertical: 'middle', horizontal: 'right' };
    c17.numFmt = '"QAR "#,##0.00';
    c17.font = { name: fontName, size: 8.5, color: { argb: row.leaveEncashment > 0 ? 'FF047857' : 'FF94A3B8' } };

    // 18. Pending Loans
    const c18 = dataRow.getCell(18);
    c18.value = row.pendingLoans;
    c18.alignment = { vertical: 'middle', horizontal: 'right' };
    c18.numFmt = '"QAR "#,##0.00';
    c18.font = { name: fontName, size: 8.5, bold: row.pendingLoans > 0, color: { argb: row.pendingLoans > 0 ? 'FFDC2626' : 'FF94A3B8' } };

    // 19. Net Payout
    const c19 = dataRow.getCell(19);
    c19.value = row.netPayout;
    c19.alignment = { vertical: 'middle', horizontal: 'right' };
    c19.numFmt = '"QAR "#,##0.00';
    c19.font = { name: fontName, size: 9, bold: true, color: { argb: 'FF047857' } };
    c19.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } }; // Light emerald accent

    // 20. EOSB Status
    const c20 = dataRow.getCell(20);
    c20.value = row.calc.isEligible 
      ? 'Eligible (Art. 54)' 
      : !row.calc.isAnupomSponsored 
        ? 'External / Partner Sponsor' 
        : '< 1 Year Continuous';
    c20.alignment = { vertical: 'middle', horizontal: 'center' };
    c20.font = { 
      name: fontName, 
      size: 8, 
      bold: true, 
      color: { argb: row.calc.isEligible ? 'FF047857' : !row.calc.isAnupomSponsored ? 'FFBE123C' : 'FFD97706' } 
    };

    // 21. Remarks
    const c21 = dataRow.getCell(21);
    c21.value = row.calc.isEligible 
      ? `Continuous service: ${row.serviceFormatted}. 21 days basic/yr.`
      : row.calc.ineligibilityReason || 'Under 1 yr service';
    c21.alignment = { vertical: 'middle', horizontal: 'left' };
    c21.font = { name: fontName, size: 8, italic: true, color: { argb: 'FF64748B' } };

    // Apply borders and zebra fill (except for c19 which has highlight)
    for (let c = 1; c <= totalCols; c++) {
      const cell = dataRow.getCell(c);
      cell.border = borderThin;
      if (c !== 19) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      }
    }

    currentRowIdx++;
  });

  // GRAND TOTAL ROW
  const grandTotalRow = ws.getRow(currentRowIdx);
  grandTotalRow.height = 24;

  for (let c = 1; c <= totalCols; c++) {
    const cell = grandTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E40AF' } }; // Deep Corporate Blue
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF93C5FD' } },
      bottom: { style: 'double', color: { argb: 'FF93C5FD' } },
      left: { style: 'thin', color: { argb: 'FF3B82F6' } },
      right: { style: 'thin', color: { argb: 'FF3B82F6' } }
    };
  }

  // Label
  ws.mergeCells(currentRowIdx, 1, currentRowIdx, 11);
  const totalLabel = grandTotalRow.getCell(1);
  totalLabel.value = `GRAND TOTAL: WORKFORCE EOSB DRAFT PROJECTION (${totalEmployees} Staff  |  ${eligibleEmployees} Statutory Eligible)`;
  totalLabel.font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
  totalLabel.alignment = { vertical: 'middle', horizontal: 'left' };

  // Col 12: Basic Salary Sum
  const totalBasicCell = grandTotalRow.getCell(12);
  totalBasicCell.value = { formula: `SUM(L8:L${currentRowIdx - 1})`, result: totalBasic };
  totalBasicCell.numFmt = '"QAR "#,##0.00';
  totalBasicCell.font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
  totalBasicCell.alignment = { vertical: 'middle', horizontal: 'right' };

  // Col 13: Empty
  grandTotalRow.getCell(13).value = '';

  // Col 14: Gratuity Days Sum
  const totalGratDaysCell = grandTotalRow.getCell(14);
  totalGratDaysCell.value = { formula: `SUM(N8:N${currentRowIdx - 1})` };
  totalGratDaysCell.numFmt = '#,##0.0';
  totalGratDaysCell.font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
  totalGratDaysCell.alignment = { vertical: 'middle', horizontal: 'right' };

  // Col 15: Projected Gratuity Sum
  const totalGratuityCell = grandTotalRow.getCell(15);
  totalGratuityCell.value = { formula: `SUM(O8:O${currentRowIdx - 1})`, result: totalGratuity };
  totalGratuityCell.numFmt = '"QAR "#,##0.00';
  totalGratuityCell.font = { name: fontName, size: 9.5, bold: true, color: { argb: 'FFFDE047' } }; // Light amber
  totalGratuityCell.alignment = { vertical: 'middle', horizontal: 'right' };

  // Col 16: Leave Days Sum
  const totalLeaveDaysCell = grandTotalRow.getCell(16);
  totalLeaveDaysCell.value = { formula: `SUM(P8:P${currentRowIdx - 1})` };
  totalLeaveDaysCell.numFmt = '#,##0.0';
  totalLeaveDaysCell.font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
  totalLeaveDaysCell.alignment = { vertical: 'middle', horizontal: 'right' };

  // Col 17: Leave Encashment Sum
  const totalLeaveCell = grandTotalRow.getCell(17);
  totalLeaveCell.value = { formula: `SUM(Q8:Q${currentRowIdx - 1})`, result: totalLeaveLiability };
  totalLeaveCell.numFmt = '"QAR "#,##0.00';
  totalLeaveCell.font = { name: fontName, size: 9, bold: true, color: { argb: 'FF86EFAC' } }; // Light emerald
  totalLeaveCell.alignment = { vertical: 'middle', horizontal: 'right' };

  // Col 18: Pending Loans Sum
  const totalLoansCell = grandTotalRow.getCell(18);
  totalLoansCell.value = { formula: `SUM(R8:R${currentRowIdx - 1})`, result: totalLoanDeductions };
  totalLoansCell.numFmt = '"QAR "#,##0.00';
  totalLoansCell.font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFCA5A5' } }; // Light red
  totalLoansCell.alignment = { vertical: 'middle', horizontal: 'right' };

  // Col 19: Net Payout Sum
  const totalNetCell = grandTotalRow.getCell(19);
  totalNetCell.value = { formula: `SUM(S8:S${currentRowIdx - 1})`, result: totalNetPayout };
  totalNetCell.numFmt = '"QAR "#,##0.00';
  totalNetCell.font = { name: fontName, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
  totalNetCell.alignment = { vertical: 'middle', horizontal: 'right' };

  currentRowIdx += 2;

  // ----------------------------------------------------
  // OFFICIAL 3-TIER SIGNATURE BLOCK
  // ----------------------------------------------------
  const sigRow1 = ws.getRow(currentRowIdx);
  sigRow1.height = 18;
  const sigRow2 = ws.getRow(currentRowIdx + 1);
  sigRow2.height = 20;

  const colP1 = 2;
  const colP2 = 9;
  const colP3 = 17;

  sigRow1.getCell(colP1).value = 'PREPARED BY (PAYROLL & ACCOUNTS):';
  sigRow1.getCell(colP1).font = { name: fontName, size: 8, bold: true, color: { argb: 'FF64748B' } };

  sigRow1.getCell(colP2).value = 'VERIFIED BY (HR & ADMIN MANAGER):';
  sigRow1.getCell(colP2).font = { name: fontName, size: 8, bold: true, color: { argb: 'FF64748B' } };

  sigRow1.getCell(colP3).value = 'APPROVED BY (GENERAL MANAGER / DIRECTOR):';
  sigRow1.getCell(colP3).font = { name: fontName, size: 8, bold: true, color: { argb: 'FF64748B' } };

  sigRow2.getCell(colP1).value = 'Payroll & Accounts Officer';
  sigRow2.getCell(colP1).font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FF0F172A' } };

  sigRow2.getCell(colP2).value = 'Authorized Signatory';
  sigRow2.getCell(colP2).font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FF0F172A' } };

  sigRow2.getCell(colP3).value = 'General Manager';
  sigRow2.getCell(colP3).font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FF0F172A' } };

  // =========================================================================
  // SHEET 2: Department Summary (Aggregation)
  // =========================================================================
  if (includeDepartmentBreakdown) {
    const wsDept = workbook.addWorksheet('Department Summary', {
      views: [{ showGridLines: true }],
      properties: { defaultRowHeight: 20 }
    });

    const deptColWidths = [6, 25, 14, 14, 18, 18, 18, 18, 20, 14];
    deptColWidths.forEach((w, idx) => {
      wsDept.getColumn(idx + 1).width = w;
    });

    // Title
    wsDept.mergeCells('A1:J1');
    const deptTitle = wsDept.getCell('A1');
    deptTitle.value = `${(company.name || DEFAULT_COMPANY_NAME_EN).toUpperCase()} — EOSB PROJECTION BY DEPARTMENT / PROJECT`;
    deptTitle.font = { name: fontName, size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
    deptTitle.alignment = { vertical: 'middle', horizontal: 'center' };
    deptTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    wsDept.getRow(1).height = 28;

    wsDept.mergeCells('A2:J2');
    wsDept.getCell('A2').value = `Projected As-Of Date: ${targetDate}  |  Department Allocation & Gratuity Provisioning`;
    wsDept.getCell('A2').font = { name: fontName, size: 9, italic: true, color: { argb: 'FF94A3B8' } };
    wsDept.getCell('A2').alignment = { vertical: 'middle', horizontal: 'center' };
    wsDept.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    wsDept.getRow(2).height = 18;

    // Headers
    const deptHeaders = [
      'S.No',
      'Department / Project',
      'Headcount',
      'Eligible Staff',
      'Monthly Basic (QAR)',
      'Projected Gratuity (QAR)',
      'Leave Encashment (QAR)',
      'Pending Loans (QAR)',
      'Net Projected Payout (QAR)',
      '% of Total Liability'
    ];

    const deptHeaderRow = wsDept.getRow(4);
    deptHeaderRow.height = 24;
    deptHeaders.forEach((dh, idx) => {
      const cell = deptHeaderRow.getCell(idx + 1);
      cell.value = dh;
      cell.font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E40AF' } };
      cell.border = borderThin;
    });

    // Grouping
    const deptMap = new Map<string, EosbProjectedRow[]>();
    projectedRows.forEach(row => {
      const dept = row.emp.project || row.emp.department || 'General Head Office';
      if (!deptMap.has(dept)) deptMap.set(dept, []);
      deptMap.get(dept)!.push(row);
    });

    let deptRowIdx = 5;
    let deptSno = 1;

    deptMap.forEach((rowsInDept, deptName) => {
      const dRow = wsDept.getRow(deptRowIdx);
      dRow.height = 20;
      const isEven = deptSno % 2 === 0;
      const bg = isEven ? 'FFFFFFFF' : 'FFF8FAFC';

      const dCount = rowsInDept.length;
      const dEligible = rowsInDept.filter(r => r.calc.isEligible).length;
      const dBasic = rowsInDept.reduce((s, r) => s + (r.emp.basicSalary || 0), 0);
      const dGrat = rowsInDept.reduce((s, r) => s + (r.calc.isEligible ? r.calc.totalGratuityQAR : 0), 0);
      const dLeave = rowsInDept.reduce((s, r) => s + r.leaveEncashment, 0);
      const dLoans = rowsInDept.reduce((s, r) => s + r.pendingLoans, 0);
      const dNet = rowsInDept.reduce((s, r) => s + r.netPayout, 0);
      const dPct = totalNetPayout > 0 ? (dNet / totalNetPayout) : 0;

      dRow.getCell(1).value = deptSno;
      dRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };

      dRow.getCell(2).value = deptName;
      dRow.getCell(2).font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FF0F172A' } };

      dRow.getCell(3).value = dCount;
      dRow.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };

      dRow.getCell(4).value = dEligible;
      dRow.getCell(4).alignment = { vertical: 'middle', horizontal: 'center' };
      dRow.getCell(4).font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FF047857' } };

      dRow.getCell(5).value = dBasic;
      dRow.getCell(5).numFmt = '"QAR "#,##0.00';
      dRow.getCell(5).alignment = { vertical: 'middle', horizontal: 'right' };

      dRow.getCell(6).value = dGrat;
      dRow.getCell(6).numFmt = '"QAR "#,##0.00';
      dRow.getCell(6).alignment = { vertical: 'middle', horizontal: 'right' };
      dRow.getCell(6).font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FFB45309' } };

      dRow.getCell(7).value = dLeave;
      dRow.getCell(7).numFmt = '"QAR "#,##0.00';
      dRow.getCell(7).alignment = { vertical: 'middle', horizontal: 'right' };

      dRow.getCell(8).value = dLoans;
      dRow.getCell(8).numFmt = '"QAR "#,##0.00';
      dRow.getCell(8).alignment = { vertical: 'middle', horizontal: 'right' };

      dRow.getCell(9).value = dNet;
      dRow.getCell(9).numFmt = '"QAR "#,##0.00';
      dRow.getCell(9).alignment = { vertical: 'middle', horizontal: 'right' };
      dRow.getCell(9).font = { name: fontName, size: 9, bold: true, color: { argb: 'FF047857' } };

      dRow.getCell(10).value = dPct;
      dRow.getCell(10).numFmt = '0.0%';
      dRow.getCell(10).alignment = { vertical: 'middle', horizontal: 'right' };

      for (let c = 1; c <= 10; c++) {
        const cell = dRow.getCell(c);
        cell.border = borderThin;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      }

      deptSno++;
      deptRowIdx++;
    });

    // Grand total for departments
    const dTotRow = wsDept.getRow(deptRowIdx);
    dTotRow.height = 22;
    for (let c = 1; c <= 10; c++) {
      const cell = dTotRow.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E40AF' } };
      cell.border = {
        top: { style: 'medium', color: { argb: 'FF93C5FD' } },
        bottom: { style: 'double', color: { argb: 'FF93C5FD' } }
      };
    }
    wsDept.mergeCells(deptRowIdx, 1, deptRowIdx, 2);
    dTotRow.getCell(1).value = 'TOTAL WORKFORCE SUMMARY';
    dTotRow.getCell(1).font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    dTotRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };

    dTotRow.getCell(3).value = totalEmployees;
    dTotRow.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };
    dTotRow.getCell(3).font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };

    dTotRow.getCell(4).value = eligibleEmployees;
    dTotRow.getCell(4).alignment = { vertical: 'middle', horizontal: 'center' };
    dTotRow.getCell(4).font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };

    dTotRow.getCell(5).value = totalBasic;
    dTotRow.getCell(5).numFmt = '"QAR "#,##0.00';
    dTotRow.getCell(5).alignment = { vertical: 'middle', horizontal: 'right' };
    dTotRow.getCell(5).font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };

    dTotRow.getCell(6).value = totalGratuity;
    dTotRow.getCell(6).numFmt = '"QAR "#,##0.00';
    dTotRow.getCell(6).alignment = { vertical: 'middle', horizontal: 'right' };
    dTotRow.getCell(6).font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };

    dTotRow.getCell(7).value = totalLeaveLiability;
    dTotRow.getCell(7).numFmt = '"QAR "#,##0.00';
    dTotRow.getCell(7).alignment = { vertical: 'middle', horizontal: 'right' };
    dTotRow.getCell(7).font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };

    dTotRow.getCell(8).value = totalLoanDeductions;
    dTotRow.getCell(8).numFmt = '"QAR "#,##0.00';
    dTotRow.getCell(8).alignment = { vertical: 'middle', horizontal: 'right' };
    dTotRow.getCell(8).font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };

    dTotRow.getCell(9).value = totalNetPayout;
    dTotRow.getCell(9).numFmt = '"QAR "#,##0.00';
    dTotRow.getCell(9).alignment = { vertical: 'middle', horizontal: 'right' };
    dTotRow.getCell(9).font = { name: fontName, size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };

    dTotRow.getCell(10).value = 1.0;
    dTotRow.getCell(10).numFmt = '0.0%';
    dTotRow.getCell(10).alignment = { vertical: 'middle', horizontal: 'right' };
    dTotRow.getCell(10).font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
  }

  // Generate buffer and trigger browser download
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeScope = scopeLabel.toLowerCase().includes('selected') ? 'Selected' : 'Workforce';
  const fileName = `${getCompanySlug(company.name)}_EOSB_Draft_Report_${safeScope}_${targetDate}.xlsx`;
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
