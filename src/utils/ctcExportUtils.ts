import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CTCRow, CTCMatrixSummary, formatQAR, MasterOverheadMatrix, DEFAULT_MASTER_OVERHEAD_MATRIX } from './ctcCalculator';
import { DraftPositionRow, DraftProjectSummary, DraftCTCType } from './draftCtcCalculator';
import { CompanyProfile } from '../types';
import { DEFAULT_COMPANY_NAME_EN, getCompanyShortName, getCompanySlug } from './companyBrandSync';

/**
 * Exports the complete CTC Matrix to a beautifully formatted Excel (.xlsx) workbook using ExcelJS
 */
export async function exportCTCToExcel(
  rows: CTCRow[],
  summary: CTCMatrixSummary,
  companyName: string = DEFAULT_COMPANY_NAME_EN,
  month: string = 'August',
  year: number = 2026,
  masterMatrix: MasterOverheadMatrix = DEFAULT_MASTER_OVERHEAD_MATRIX
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = `${companyName} Human Resources`;
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('Workforce CTC Matrix', {
    views: [{ showGridLines: true }],
    properties: { defaultRowHeight: 20 }
  });

  // 1. Title Banner
  worksheet.mergeCells('A1:AH1');
  const titleCell = worksheet.getCell('A1');
  titleCell.value = `${companyName.toUpperCase()} - COST TO COMPANY (CTC) REPORT & WORKFORCE MATRIX`;
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F172A' } // Dark Navy #0F172A
  };
  worksheet.getRow(1).height = 30;

  // 2. Subtitle / Metadata with Master Matrix formula definition
  worksheet.mergeCells('A2:AH2');
  const subCell = worksheet.getCell('A2');
  subCell.value = `Payroll Basis: ${month} ${year} Actual Payroll Data | Overheads Matrix: Air Ticket=${masterMatrix.airTicketCost}/${masterMatrix.airTicketTenureMonths}, QID=${masterMatrix.qidAnnualFee}/${masterMatrix.qidMonths}, Insurance=${masterMatrix.insuranceAnnualFee}/${masterMatrix.insuranceMonths}, PPE=${masterMatrix.ppeCost}/${masterMatrix.ppeMonths}, Camp Acc.=${masterMatrix.campRoomRent}/${masterMatrix.campOccupantsPerRoom}, Mess=${masterMatrix.messDailyRate}X${masterMatrix.messDaysPerMonth}, Support Staff=${masterMatrix.supportStaffCost || 100}/mo, Training=${masterMatrix.trainingCost || 600}/${masterMatrix.trainingMonths || 12} | Qatar Labour Law Compliant`;
  subCell.font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF94A3B8' } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  subCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E293B' }
  };
  worksheet.getRow(2).height = 18;

  // 3. Summary KPIs Banner
  worksheet.mergeCells('A3:E3');
  worksheet.getCell('A3').value = `Total Headcount: ${summary.totalHeadCount} Heads (${rows.length} Positions)`;
  worksheet.getCell('A3').font = { bold: true, size: 10, color: { argb: 'FF0284C7' } };

  worksheet.mergeCells('F3:K3');
  worksheet.getCell('F3').value = `Total Monthly CTC: QAR ${summary.totalMonthlyCtc.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
  worksheet.getCell('F3').font = { bold: true, size: 10, color: { argb: 'FF047857' } };

  worksheet.mergeCells('L3:Q3');
  worksheet.getCell('L3').value = `Total Annual CTC: QAR ${summary.totalAnnualCtc.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
  worksheet.getCell('L3').font = { bold: true, size: 10, color: { argb: 'FF15803D' } };

  worksheet.mergeCells('R3:W3');
  worksheet.getCell('R3').value = `Avg CTC/Head/Mth: QAR ${summary.avgMonthlyCtcPerHead.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
  worksheet.getCell('R3').font = { bold: true, size: 10, color: { argb: 'FFD97706' } };

  worksheet.mergeCells('X3:AH3');
  worksheet.getCell('X3').value = `Cost Split: Direct Wages ${summary.directSalaryPercentage}% | Statutory ${summary.statutoryPercentage}% | Site Overheads ${summary.indirectPercentage}%`;
  worksheet.getCell('X3').font = { bold: true, size: 10, color: { argb: 'FF64748B' } };
  worksheet.getRow(3).height = 22;

  // 4. Section Super Headers (Row 4)
  worksheet.mergeCells('A4:G4');
  worksheet.getCell('A4').value = 'EMPLOYEE & TRADE PROFILE';
  worksheet.getCell('A4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } }; // Blue 900
  worksheet.getCell('A4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('A4').alignment = { horizontal: 'center' };

  worksheet.mergeCells('H4:N4');
  worksheet.getCell('H4').value = 'DIRECT COMPENSATION & ALLOWANCES (QAR)';
  worksheet.getCell('H4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0369A1' } }; // Cyan 700
  worksheet.getCell('H4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('H4').alignment = { horizontal: 'center' };

  worksheet.mergeCells('O4:R4');
  worksheet.getCell('O4').value = 'STATUTORY PROVISIONS (MONTHLY ACCRUAL - QAR)';
  worksheet.getCell('O4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB45309' } }; // Amber 700
  worksheet.getCell('O4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('O4').alignment = { horizontal: 'center' };

  worksheet.mergeCells('S4:AB4');
  worksheet.getCell('S4').value = 'INDIRECT WELFARE & SITE OVERHEADS (QAR)';
  worksheet.getCell('S4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF047857' } }; // Emerald 700
  worksheet.getCell('S4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('S4').alignment = { horizontal: 'center' };

  worksheet.mergeCells('AC4:AH4');
  worksheet.getCell('AC4').value = 'TOTAL COST TO COMPANY (CTC) METRICS';
  worksheet.getCell('AC4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4C1D95' } }; // Purple 900
  worksheet.getCell('AC4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('AC4').alignment = { horizontal: 'center' };
  worksheet.getRow(4).height = 20;

  // 5. Column Headers (Row 5)
  const headers = [
    'S.No', 'Emp ID', 'Employee Name', 'Designation / Trade', 'Department', 'Category', 'Qty',
    'Basic Salary', 'OT Allowance', 'Food Allow', 'Housing Allow', 'Transport Allow', 'Other Allow', 'Gross Monthly',
    'Leave Salary', 'EOSB Gratuity', 'Air Ticket Mth', 'Total Statutory',
    'WC/Medical Ins', 'Visa/QID Fees', 'PPE & Safety', 'Camp Housing', 'Camp Food', 'Site Transport', 'Support Staff', 'Training Cost', 'Other Overheads', 'Total Indirect',
    'Monthly CTC / Head', 'Annual CTC / Head', 'Total Monthly CTC', 'Total Annual CTC', 'Hourly CTC Rate', 'Daily CTC Rate'
  ];

  const colWidths = [
    6, 10, 24, 20, 18, 12, 6,
    14, 14, 12, 12, 12, 12, 16,
    14, 14, 13, 16,
    13, 13, 12, 13, 13, 13, 13, 13, 13, 16,
    18, 18, 18, 18, 14, 14
  ];

  const row5 = worksheet.getRow(5);
  row5.height = 24;
  headers.forEach((h, idx) => {
    const cell = row5.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: idx < 7 ? 'center' : 'right', vertical: 'middle', wrapText: true };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF334155' } // Slate 700
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF64748B' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FF475569' } },
      right: { style: 'thin', color: { argb: 'FF475569' } }
    };
    worksheet.getColumn(idx + 1).width = colWidths[idx] || 12;
  });

  // 6. Data Rows
  let currentRowIdx = 6;
  rows.forEach((r, idx) => {
    const dataRow = worksheet.getRow(currentRowIdx);
    dataRow.height = 19;
    const isEven = idx % 2 === 0;
    const bgArgb = isEven ? 'FFFFFFFF' : 'FFF8FAFC';

    const rIdx = currentRowIdx;
    const values: (string | number | { formula: string; result?: number | string })[] = [
      idx + 1,
      r.empNo || r.employeeId || `CTC-${idx + 1}`,
      r.name,
      r.designation,
      r.department,
      r.category,
      r.headCount,
      r.basicSalary,
      r.overtimeAmount,
      r.foodAllowance,
      r.housingAllowance,
      r.transportAllowance,
      r.otherAllowance,
      { formula: `SUM(H${rIdx}:M${rIdx})`, result: r.grossMonthlySalary },
      { formula: `ROUND((H${rIdx}/30)*21/12, 2)`, result: r.leaveSalaryMonthly },
      { formula: `ROUND((H${rIdx}/30)*21/12, 2)`, result: r.gratuityMonthly },
      r.airTicketMonthly,
      { formula: `SUM(O${rIdx}:Q${rIdx})`, result: r.totalStatutoryMonthly },
      r.workmensCompInsuranceMonthly,
      r.visaQidGovtFeesMonthly,
      r.ppeSafetyGearMonthly,
      r.campAccommodationMonthly,
      r.campFoodCateringMonthly,
      r.siteTransportationMonthly,
      r.supportStaffCostMonthly,
      r.trainingCostMonthly,
      r.otherOverheadsMonthly,
      { formula: `SUM(S${rIdx}:AA${rIdx})`, result: r.totalIndirectMonthly },
      { formula: `N${rIdx}+R${rIdx}+AB${rIdx}`, result: r.monthlyCtcPerHead },
      { formula: `AC${rIdx}*12`, result: r.annualCtcPerHead },
      { formula: `AC${rIdx}*G${rIdx}`, result: r.totalMonthlyCtc },
      { formula: `AE${rIdx}*12`, result: r.totalAnnualCtc },
      { formula: `ROUND(AC${rIdx}/240, 2)`, result: r.hourlyCtcRate },
      { formula: `ROUND(AC${rIdx}/26, 2)`, result: r.dailyCtcRate }
    ];

    values.forEach((val, cIdx) => {
      const cell = dataRow.getCell(cIdx + 1);
      cell.value = val as any;
      cell.font = { name: 'Calibri', size: 9 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };

      if (cIdx === 0 || cIdx === 1 || cIdx === 5 || cIdx === 6) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (cIdx === 2 || cIdx === 3 || cIdx === 4) {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = '#,##0.00';
      }

      // Highlight totals
      if (cIdx === 13) {
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF0369A1' } };
      } else if (cIdx === 17) {
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFB45309' } };
      } else if (cIdx === 27) {
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF047857' } };
      } else if (cIdx === 30 || cIdx === 31) {
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF15803D' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
      }
    });

    currentRowIdx++;
  });

  // 7. Totals Summary Row
  const totalRow = worksheet.getRow(currentRowIdx);
  totalRow.height = 24;
  totalRow.getCell(1).value = 'TOTAL';
  worksheet.mergeCells(`A${currentRowIdx}:F${currentRowIdx}`);
  const totalTitleCell = totalRow.getCell(1);
  totalTitleCell.value = `GRAND TOTAL / WORKFORCE CTC SUMMARY (${summary.totalHeadCount} HEADS)`;
  totalTitleCell.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
  totalTitleCell.alignment = { horizontal: 'left', vertical: 'middle' };

  const startRow = 6;
  const endRow = Math.max(startRow, currentRowIdx - 1);

  // Total Headcount (Col G = 7)
  totalRow.getCell(7).value = rows.length > 0 ? { formula: `SUM(G${startRow}:G${endRow})`, result: summary.totalHeadCount } : summary.totalHeadCount;
  totalRow.getCell(7).alignment = { horizontal: 'center', vertical: 'middle' };
  totalRow.getCell(7).font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };

  // Set numeric totals with live formulas and precalculated results
  if (rows.length > 0) {
    // Direct Compensation (H to M) & Gross (N)
    totalRow.getCell(8).value = { formula: `SUM(H${startRow}:H${endRow})` };
    totalRow.getCell(9).value = { formula: `SUM(I${startRow}:I${endRow})` };
    totalRow.getCell(10).value = { formula: `SUM(J${startRow}:J${endRow})` };
    totalRow.getCell(11).value = { formula: `SUM(K${startRow}:K${endRow})` };
    totalRow.getCell(12).value = { formula: `SUM(L${startRow}:L${endRow})` };
    totalRow.getCell(13).value = { formula: `SUM(M${startRow}:M${endRow})` };
    totalRow.getCell(14).value = { formula: `SUM(N${startRow}:N${endRow})`, result: summary.totalDirectSalaryMonthly };

    // Statutory Provisions (O to Q) & Total Statutory (R)
    totalRow.getCell(15).value = { formula: `SUM(O${startRow}:O${endRow})` };
    totalRow.getCell(16).value = { formula: `SUM(P${startRow}:P${endRow})` };
    totalRow.getCell(17).value = { formula: `SUM(Q${startRow}:Q${endRow})` };
    totalRow.getCell(18).value = { formula: `SUM(R${startRow}:R${endRow})`, result: summary.totalStatutoryMonthly };

    // Indirect Overheads (S to AA) & Total Indirect (AB)
    totalRow.getCell(19).value = { formula: `SUM(S${startRow}:S${endRow})` };
    totalRow.getCell(20).value = { formula: `SUM(T${startRow}:T${endRow})` };
    totalRow.getCell(21).value = { formula: `SUM(U${startRow}:U${endRow})` };
    totalRow.getCell(22).value = { formula: `SUM(V${startRow}:V${endRow})` };
    totalRow.getCell(23).value = { formula: `SUM(W${startRow}:W${endRow})` };
    totalRow.getCell(24).value = { formula: `SUM(X${startRow}:X${endRow})` };
    totalRow.getCell(25).value = { formula: `SUM(Y${startRow}:Y${endRow})` };
    totalRow.getCell(26).value = { formula: `SUM(Z${startRow}:Z${endRow})` };
    totalRow.getCell(27).value = { formula: `SUM(AA${startRow}:AA${endRow})` };
    totalRow.getCell(28).value = { formula: `SUM(AB${startRow}:AB${endRow})`, result: summary.totalIndirectMonthly };

    // Total CTC Metrics (AC to AH)
    totalRow.getCell(29).value = { formula: `AVERAGE(AC${startRow}:AC${endRow})`, result: summary.avgMonthlyCtcPerHead };
    totalRow.getCell(30).value = { formula: `AVERAGE(AD${startRow}:AD${endRow})`, result: summary.avgAnnualCtcPerHead };
    totalRow.getCell(31).value = { formula: `SUM(AE${startRow}:AE${endRow})`, result: summary.totalMonthlyCtc };
    totalRow.getCell(32).value = { formula: `SUM(AF${startRow}:AF${endRow})`, result: summary.totalAnnualCtc };
    totalRow.getCell(33).value = { formula: `AVERAGE(AG${startRow}:AG${endRow})`, result: summary.avgHourlyCtcRate };
    totalRow.getCell(34).value = { formula: `AVERAGE(AH${startRow}:AH${endRow})` };
  } else {
    totalRow.getCell(14).value = summary.totalDirectSalaryMonthly;
    totalRow.getCell(18).value = summary.totalStatutoryMonthly;
    totalRow.getCell(28).value = summary.totalIndirectMonthly;
    totalRow.getCell(29).value = summary.avgMonthlyCtcPerHead;
    totalRow.getCell(30).value = summary.avgAnnualCtcPerHead;
    totalRow.getCell(31).value = summary.totalMonthlyCtc;
    totalRow.getCell(32).value = summary.totalAnnualCtc;
    totalRow.getCell(33).value = summary.avgHourlyCtcRate;
  }

  for (let c = 1; c <= 34; c++) {
    const cell = totalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF0284C7' } },
      bottom: { style: 'double', color: { argb: 'FF0284C7' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } }
    };
    if (c >= 8) {
      cell.numFmt = '#,##0.00';
      cell.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }

  // Write and trigger download
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  if (rows.length === 1) {
    const cleanName = rows[0].name.replace(/[^a-zA-Z0-9]/g, '_');
    const empNo = rows[0].empNo || 'EMP';
    link.download = `CTC_Report_${empNo}_${cleanName}_${month}_${year}.xlsx`;
  } else {
    const compSlug = getCompanySlug(companyName);
    link.download = `CTC_Report_${rows.length}_Employees_${month}_${year}_${compSlug}.xlsx`;
  }
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Downloads a vector PDF of the complete CTC Matrix with landscape layout, corporate headers, and sign-offs
 */
export function downloadCTCPdf(
  rows: CTCRow[],
  summary: CTCMatrixSummary,
  company: CompanyProfile,
  month: string = 'August',
  year: number = 2026,
  masterMatrix: MasterOverheadMatrix = DEFAULT_MASTER_OVERHEAD_MATRIX
): void {
  // Use A3 landscape for comprehensive multi-column visibility without truncating numbers
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a3'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;

  // Header Background Banner
  doc.setFillColor(15, 23, 42); // Slate 900
  doc.rect(0, 0, pageWidth, 28, 'F');

  // Accent Line
  doc.setFillColor(2, 132, 199); // Sky 600
  doc.rect(0, 28, pageWidth, 2, 'F');

  // Corporate Title
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  const compName = company.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  doc.text(compName.toUpperCase(), margin, 12);

  // Subtitle with Master Formula Matrix
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`COST TO COMPANY (CTC) REPORT & WORKFORCE MATRIX • PAYROLL PERIOD: ${month.toUpperCase()} ${year}`, margin, 17.5);
  doc.setFontSize(6.8);
  doc.setTextColor(148, 163, 184);
  doc.text(`Overheads Matrix: Ticket=${masterMatrix.airTicketCost}/${masterMatrix.airTicketTenureMonths} | QID=${masterMatrix.qidAnnualFee}/${masterMatrix.qidMonths} | Ins=${masterMatrix.insuranceAnnualFee}/${masterMatrix.insuranceMonths} | PPE=${masterMatrix.ppeCost}/${masterMatrix.ppeMonths} | Camp=${masterMatrix.campRoomRent}/${masterMatrix.campOccupantsPerRoom} | Mess=${masterMatrix.messDailyRate}X${masterMatrix.messDaysPerMonth} | Transp=${masterMatrix.transportationCost}/${masterMatrix.transportationHeads} | Other=${masterMatrix.otherOverheadsMonthly ?? 50} | CR: ${company.crNumber || ''}`, margin, 23.5);

  // Right Header Info
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(56, 189, 248);
  doc.text('OFFICIAL MANAGEMENT AUDIT RECORD', pageWidth - margin, 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Generated: ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}`, pageWidth - margin, 18, { align: 'right' });
  doc.text(`Total Workforce: ${summary.totalHeadCount} Heads | ${rows.length} Positions`, pageWidth - margin, 24, { align: 'right' });

  // KPI Summary Bar
  let currentY = 34;
  const kpiBoxWidth = (pageWidth - margin * 2 - 20) / 5;
  const kpis = [
    { label: 'TOTAL WORKFORCE', value: `${summary.totalHeadCount} Heads`, color: [30, 58, 138] },
    { label: 'TOTAL MONTHLY CTC', value: `QAR ${summary.totalMonthlyCtc.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, color: [3, 105, 161] },
    { label: 'TOTAL ANNUAL CTC', value: `QAR ${summary.totalAnnualCtc.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, color: [4, 120, 87] },
    { label: 'AVG CTC / HEAD / MTH', value: `QAR ${summary.avgMonthlyCtcPerHead.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, color: [180, 83, 9] },
    { label: 'AVG HOURLY RATE', value: `QAR ${summary.avgHourlyCtcRate.toFixed(2)}/hr`, color: [109, 40, 217] }
  ];

  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (kpiBoxWidth + 5);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, currentY, kpiBoxWidth, 14, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
    doc.text(kpi.label, x + kpiBoxWidth / 2, currentY + 4.5, { align: 'center' });

    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(kpi.value, x + kpiBoxWidth / 2, currentY + 11, { align: 'center' });
  });

  currentY += 18;

  // Build AutoTable
  const headers = [
    [
      { content: 'EMPLOYEE / TRADE', colSpan: 6, styles: { halign: 'center', fillColor: [30, 58, 138] } },
      { content: 'DIRECT SALARY & OT (QAR)', colSpan: 6, styles: { halign: 'center', fillColor: [3, 105, 161] } },
      { content: 'STATUTORY PROVISIONS (QAR)', colSpan: 4, styles: { halign: 'center', fillColor: [180, 83, 9] } },
      { content: 'SITE & WELFARE OVERHEADS (QAR)', colSpan: 8, styles: { halign: 'center', fillColor: [4, 120, 87] } },
      { content: 'TOTAL CTC METRICS', colSpan: 5, styles: { halign: 'center', fillColor: [76, 29, 149] } }
    ],
    [
      'S.No', 'Emp ID', 'Employee Name', 'Designation', 'Dept', 'Qty',
      'Basic', 'OT Pay', 'Food', 'House', 'Trans', 'Gross',
      'Leave Sal', 'EOSB Gratuity', 'Air Ticket', 'Tot Stat',
      'Insurance', 'Visa/QID', 'PPE', 'Camp House', 'Camp Food', 'Site Trans', 'Other Overheads', 'Tot Indirect',
      'Monthly / Head', 'Annual / Head', 'Tot Monthly CTC', 'Tot Annual CTC', 'Hourly'
    ]
  ];

  const bodyData = rows.map((r, i) => [
    i + 1,
    r.empNo || r.employeeId || `E-${i + 1}`,
    r.name,
    r.designation,
    r.department.replace(' Site Operations', '').slice(0, 14),
    r.headCount,
    r.basicSalary.toLocaleString(),
    r.overtimeAmount.toLocaleString(),
    r.foodAllowance.toLocaleString(),
    r.housingAllowance.toLocaleString(),
    r.transportAllowance.toLocaleString(),
    r.grossMonthlySalary.toLocaleString(),
    r.leaveSalaryMonthly.toLocaleString(),
    r.gratuityMonthly.toLocaleString(),
    r.airTicketMonthly.toLocaleString(),
    r.totalStatutoryMonthly.toLocaleString(),
    r.workmensCompInsuranceMonthly.toLocaleString(),
    r.visaQidGovtFeesMonthly.toLocaleString(),
    r.ppeSafetyGearMonthly.toLocaleString(),
    r.campAccommodationMonthly.toLocaleString(),
    r.campFoodCateringMonthly.toLocaleString(),
    r.siteTransportationMonthly.toLocaleString(),
    r.otherOverheadsMonthly.toLocaleString(),
    r.totalIndirectMonthly.toLocaleString(),
    r.monthlyCtcPerHead.toLocaleString(),
    r.annualCtcPerHead.toLocaleString(),
    r.totalMonthlyCtc.toLocaleString(),
    r.totalAnnualCtc.toLocaleString(),
    r.hourlyCtcRate.toFixed(2)
  ]);

  // Grand Total Row
  const totalRow = [
    'TOTAL',
    '',
    `TOTAL WORKFORCE (${summary.totalHeadCount} HEADS)`,
    '',
    '',
    summary.totalHeadCount,
    '',
    '',
    '',
    '',
    '',
    summary.totalDirectSalaryMonthly.toLocaleString(),
    '',
    '',
    '',
    summary.totalStatutoryMonthly.toLocaleString(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    summary.totalIndirectMonthly.toLocaleString(),
    summary.avgMonthlyCtcPerHead.toLocaleString(),
    summary.avgAnnualCtcPerHead.toLocaleString(),
    summary.totalMonthlyCtc.toLocaleString(),
    summary.totalAnnualCtc.toLocaleString(),
    summary.avgHourlyCtcRate.toFixed(2)
  ];

  autoTable(doc, {
    head: headers as any,
    body: [...bodyData, totalRow] as any,
    startY: currentY,
    theme: 'grid',
    styles: {
      fontSize: 6.5,
      cellPadding: 1.5,
      valign: 'middle',
      font: 'helvetica'
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center'
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { halign: 'center', cellWidth: 16 },
      2: { halign: 'left', cellWidth: 32, fontStyle: 'bold' },
      3: { halign: 'left', cellWidth: 26 },
      4: { halign: 'center', cellWidth: 18 },
      5: { halign: 'center', cellWidth: 10, fontStyle: 'bold' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
      10: { halign: 'right' },
      11: { halign: 'right', fontStyle: 'bold', textColor: [3, 105, 161] },
      12: { halign: 'right' },
      13: { halign: 'right' },
      14: { halign: 'right' },
      15: { halign: 'right', fontStyle: 'bold', textColor: [180, 83, 9] },
      16: { halign: 'right' },
      17: { halign: 'right' },
      18: { halign: 'right' },
      19: { halign: 'right' },
      20: { halign: 'right' },
      21: { halign: 'right', fontStyle: 'bold', textColor: [4, 120, 87] },
      22: { halign: 'right', fontStyle: 'bold' },
      23: { halign: 'right' },
      24: { halign: 'right', fontStyle: 'bold', textColor: [21, 128, 61], fillColor: [240, 253, 244] },
      25: { halign: 'right', fontStyle: 'bold', textColor: [21, 128, 61] },
      26: { halign: 'center', fontStyle: 'bold' }
    },
    didParseCell: (data) => {
      // Style the summary/total row
      if (data.row.index === bodyData.length) {
        data.cell.styles.fillColor = [15, 23, 42];
        data.cell.styles.textColor = [255, 255, 255];
        data.cell.styles.fontStyle = 'bold';
      }
    }
  });

  // Footer & Compliance Statements
  const finalY = (doc as any).lastAutoTable ? (doc as any).lastAutoTable.finalY + 8 : pageHeight - 35;
  if (finalY < pageHeight - 30) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Statutory Compliance Notes: Leave Salary computed under Qatar Labour Law Art. 79 (30 days/yr basic wage). EOSB Gratuity computed under Art. 54 (21 days/yr basic wage). Overtime computed under Art. 74 at basic hourly wage x 1.25.',
      margin,
      finalY
    );

    // Signature blocks
    const signY = finalY + 8;
    const signBoxWidth = 60;
    const signBoxes = [
      { role: 'HR & Admin Director', name: 'Authorized Signatory', x: margin },
      { role: 'Finance / Payroll Controller', name: 'Accounts Department', x: margin + signBoxWidth + 20 },
      { role: 'General Manager Approval', name: 'General Manager', x: margin + (signBoxWidth + 20) * 2 },
      { role: 'Corporate Seal & Stamp', name: `${getCompanyShortName(compName)} W.L.L.`, x: pageWidth - margin - signBoxWidth }
    ];

    signBoxes.forEach(sb => {
      doc.setDrawColor(203, 213, 225);
      doc.line(sb.x, signY + 12, sb.x + signBoxWidth, signBoxWidth + 12 > 0 ? signY + 12 : signY + 12);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(sb.name, sb.x + signBoxWidth / 2, signY + 16, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(sb.role, sb.x + signBoxWidth / 2, signY + 20, { align: 'center' });
    });
  }

  if (rows.length === 1) {
    const cleanName = rows[0].name.replace(/[^a-zA-Z0-9]/g, '_');
    const empNo = rows[0].empNo || 'EMP';
    doc.save(`CTC_Report_${empNo}_${cleanName}_${month}_${year}.pdf`);
  } else {
    const compSlug = getCompanySlug(compName);
    doc.save(`CTC_Report_${rows.length}_Employees_${month}_${year}_${compSlug}.pdf`);
  }
}

/**
 * Downloads a clean single-page Portrait PDF Statement for an Individual Employee
 */
export function downloadIndividualEmployeePdf(
  row: CTCRow,
  company: CompanyProfile,
  month: string = 'August',
  year: number = 2026
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setFillColor(2, 132, 199);
  doc.rect(0, 26, pageWidth, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text((company.name?.trim() || DEFAULT_COMPANY_NAME_EN).toUpperCase(), margin, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text('EMPLOYEE COST TO COMPANY (CTC) BREAKDOWN STATEMENT', margin, 18);
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text(`Payroll Period: ${month} ${year} | Qatar Labour Law Compliant`, margin, 23);

  // Employee Profile Card
  let currentY = 34;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, currentY, pageWidth - margin * 2, 24, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(row.name, margin + 6, currentY + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Emp No: ${row.empNo || 'N/A'} | Designation: ${row.designation}`, margin + 6, currentY + 14);
  doc.text(`Department: ${row.department} | Category: ${row.category} | Qty: ${row.headCount}`, margin + 6, currentY + 19);

  // Highlights Card Right
  const rightCardX = pageWidth - margin - 50;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(2, 132, 199);
  doc.text('TOTAL MONTHLY CTC', rightCardX, currentY + 8);
  doc.setFontSize(12);
  doc.setTextColor(21, 128, 61);
  doc.text(formatQAR(row.monthlyCtcPerHead), rightCardX, currentY + 16);
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`${formatQAR(row.annualCtcPerHead)} / year`, rightCardX, currentY + 21);

  currentY += 30;

  // Breakdown Sections Table
  const tableData = [
    // 1. Direct Compensation
    [{ content: '1. DIRECT MONTHLY COMPENSATION & OVERTIME', colSpan: 2, styles: { fillColor: [3, 105, 161], textColor: [255, 255, 255], fontStyle: 'bold' } }],
    ['Contractual Basic Salary', formatQAR(row.basicSalary)],
    ['Overtime Allowance / Worked OT Pay', formatQAR(row.overtimeAmount)],
    ['Food Allowance', formatQAR(row.foodAllowance)],
    ['Housing Allowance', formatQAR(row.housingAllowance)],
    ['Transport Allowance', formatQAR(row.transportAllowance)],
    ['Other Allowances', formatQAR(row.otherAllowance)],
    [{ content: 'Total Gross Monthly Salary (Take Home)', styles: { fontStyle: 'bold' } }, { content: formatQAR(row.grossMonthlySalary), styles: { fontStyle: 'bold', textColor: [3, 105, 161] } }],

    // 2. Statutory Provisions
    [{ content: '2. STATUTORY ACCRUALS (QATAR LABOUR LAW)', colSpan: 2, styles: { fillColor: [180, 83, 9], textColor: [255, 255, 255], fontStyle: 'bold' } }],
    ['Annual Leave Salary Provision (Basic / 30 * 21 / 12)', formatQAR(row.leaveSalaryMonthly)],
    ['End of Service Gratuity (EOSB Art. 54 - 21 days/yr)', formatQAR(row.gratuityMonthly)],
    ['Annual Air Ticket Amortization (Annual / 12)', formatQAR(row.airTicketMonthly)],
    [{ content: 'Total Statutory Accruals Monthly', styles: { fontStyle: 'bold' } }, { content: formatQAR(row.totalStatutoryMonthly), styles: { fontStyle: 'bold', textColor: [180, 83, 9] } }],

    // 3. Indirect Welfare & Site Overheads
    [{ content: '3. INDIRECT WELFARE & SITE OPERATIONAL OVERHEADS', colSpan: 2, styles: { fillColor: [4, 120, 87], textColor: [255, 255, 255], fontStyle: 'bold' } }],
    ["Workmen's Compensation & Health Insurance", formatQAR(row.workmensCompInsuranceMonthly)],
    ['QID Residency Permit & Govt Visa Renewal Amortization', formatQAR(row.visaQidGovtFeesMonthly)],
    ['PPE, Safety Gear & Site Uniform Amortization', formatQAR(row.ppeSafetyGearMonthly)],
    ['Camp Accommodation / Utilities (Company Provided)', formatQAR(row.campAccommodationMonthly)],
    ['Camp Catering / Mess Food (Company Provided)', formatQAR(row.campFoodCateringMonthly)],
    ['Site Transportation & Logistics (Company Provided)', formatQAR(row.siteTransportationMonthly)],
    ['Support Staff Cost (Admin, Camp Boss, Safety Assistants)', formatQAR(row.supportStaffCostMonthly)],
    ['Technical & Safety Induction Training Cost', formatQAR(row.trainingCostMonthly)],
    ['Other Operational & Camp Overheads', formatQAR(row.otherOverheadsMonthly)],
    [{ content: 'Total Indirect Site Overheads Monthly', styles: { fontStyle: 'bold' } }, { content: formatQAR(row.totalIndirectMonthly), styles: { fontStyle: 'bold', textColor: [4, 120, 87] } }],

    // 4. Grand CTC Summary
    [{ content: '4. TOTAL COST TO COMPANY SUMMARY', colSpan: 2, styles: { fillColor: [76, 29, 149], textColor: [255, 255, 255], fontStyle: 'bold' } }],
    [{ content: 'Total Monthly CTC per Employee', styles: { fontStyle: 'bold', fontSize: 9 } }, { content: formatQAR(row.monthlyCtcPerHead), styles: { fontStyle: 'bold', fontSize: 9, textColor: [21, 128, 61] } }],
    [{ content: 'Total Annual CTC (12-Month Projection)', styles: { fontStyle: 'bold', fontSize: 9 } }, { content: formatQAR(row.annualCtcPerHead), styles: { fontStyle: 'bold', fontSize: 9, textColor: [21, 128, 61] } }],
    ['Effective Hourly CTC Cost Rate', `${formatQAR(row.hourlyCtcRate)} / hour`],
    ['Effective Daily CTC Cost Rate', `${formatQAR(row.dailyCtcRate)} / day`]
  ];

  autoTable(doc, {
    body: tableData as any,
    startY: currentY,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, font: 'helvetica' },
    columnStyles: {
      0: { cellWidth: 125 },
      1: { cellWidth: 55, halign: 'right' }
    }
  });

  const finalY = (doc as any).lastAutoTable ? (doc as any).lastAutoTable.finalY + 12 : 220;

  // Sign-off Block
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, finalY + 14, margin + 50, finalY + 14);
  doc.line(pageWidth - margin - 50, finalY + 14, pageWidth - margin, finalY + 14);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('Prepared by HR Department', margin + 25, finalY + 18, { align: 'center' });
  doc.text('Approved by Finance / GM', pageWidth - margin - 25, finalY + 18, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  const indCompName = company.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  doc.text(`${indCompName} - Official Record`, margin + 25, finalY + 22, { align: 'center' });
  doc.text('Doha, State of Qatar', pageWidth - margin - 25, finalY + 22, { align: 'center' });

  doc.save(`CTC_Statement_${row.empNo || 'EMP'}_${row.name.replace(/\s+/g, '_')}.pdf`);
}

/**
 * Downloads a single employee formatted Excel Statement (.xlsx)
 */
export async function downloadIndividualEmployeeExcel(
  row: CTCRow,
  companyName: string = DEFAULT_COMPANY_NAME_EN,
  month: string = 'August',
  year: number = 2026
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = `${companyName} Human Resources`;

  const sheet = workbook.addWorksheet(`CTC - ${row.empNo || 'Employee'}`, {
    views: [{ showGridLines: true }]
  });

  sheet.getColumn(1).width = 40;
  sheet.getColumn(2).width = 25;
  sheet.getColumn(3).width = 30;

  sheet.mergeCells('A1:C1');
  const h1 = sheet.getCell('A1');
  h1.value = `${companyName.toUpperCase()} - EMPLOYEE CTC STATEMENT`;
  h1.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
  h1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  h1.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 28;

  sheet.mergeCells('A2:C2');
  const h2 = sheet.getCell('A2');
  h2.value = `Employee: ${row.name} (${row.empNo || 'N/A'}) | Designation: ${row.designation} | Dept: ${row.department} | Month: ${month} ${year}`;
  h2.font = { italic: true, size: 9, color: { argb: 'FF94A3B8' } };
  h2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  h2.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(2).height = 20;

  const rowsData: [string, number | string | { formula: string; result?: number | string }, string][] = [
    ['--- 1. DIRECT SALARY & OVERTIME ---', '', ''],
    ['Basic Salary', row.basicSalary, 'Contractual or actual basic from payroll'],
    ['Overtime Allowance (Fixed + Worked)', row.overtimeAmount, 'Actual OT from payroll report'],
    ['Food Allowance', row.foodAllowance, 'Cash food allowance'],
    ['Housing Allowance', row.housingAllowance, 'Cash housing allowance'],
    ['Transport Allowance', row.transportAllowance, 'Cash transport allowance'],
    ['Other Allowances', row.otherAllowance, 'Special/site allowances'],
    ['Total Gross Monthly Salary', { formula: 'SUM(B5:B10)', result: row.grossMonthlySalary }, 'Direct monthly take-home wages'],
    ['--- 2. STATUTORY ACCRUALS (QATAR LAW) ---', '', ''],
    ['Annual Leave Salary Monthly Accrual', { formula: 'ROUND((B5/30)*21/12, 2)', result: row.leaveSalaryMonthly }, 'Formula: Basic / 30 * 21 / 12'],
    ['End of Service Gratuity (EOSB)', { formula: 'ROUND((B5/30)*21/12, 2)', result: row.gratuityMonthly }, 'Amortized 21 days basic pay per year (Art. 54)'],
    ['Air Ticket Monthly Provision', row.airTicketMonthly, 'Amortized annual flight ticket allowance'],
    ['Total Statutory Accruals Monthly', { formula: 'SUM(B13:B15)', result: row.totalStatutoryMonthly }, 'Mandatory legal accruals'],
    ['--- 3. INDIRECT WELFARE & SITE OVERHEADS ---', '', ''],
    ["Workmen's Compensation / Medical Insurance", row.workmensCompInsuranceMonthly, 'Insurance coverage per head'],
    ['Visa, QID & Labour Govt Fees', row.visaQidGovtFeesMonthly, 'Amortized 1,200 QAR/yr residence permit'],
    ['PPE, Safety Gear & Tools', row.ppeSafetyGearMonthly, 'Boots, helmet, harness, safety kit'],
    ['Camp Accommodation & Utilities', row.campAccommodationMonthly, 'Bed space in camp'],
    ['Camp Catering / Food Mess', row.campFoodCateringMonthly, 'Mess catering expenses'],
    ['Site Transportation & Bus Logistics', row.siteTransportationMonthly, 'Bus transport to site'],
    ['Support Staff Allocation', row.supportStaffCostMonthly, 'Camp boss, admin clerk, safety assist'],
    ['Technical & HSE Training', row.trainingCostMonthly, 'Induction, certifications & training matrix'],
    ['Other Site & Administrative Overheads', row.otherOverheadsMonthly, 'Supervision, camp ops'],
    ['Total Indirect Site Overheads Monthly', { formula: 'SUM(B18:B26)', result: row.totalIndirectMonthly }, 'Operational site burden'],
    ['--- 4. FINAL CTC TOTALS ---', '', ''],
    ['TOTAL MONTHLY CTC', { formula: 'B11+B16+B27', result: row.monthlyCtcPerHead }, 'Direct + Statutory + Overheads'],
    ['TOTAL ANNUAL CTC', { formula: 'B29*12', result: row.annualCtcPerHead }, '12-Month Projected CTC'],
    ['Hourly CTC Cost Rate (QAR/hr)', { formula: 'ROUND(B29/240, 2)', result: row.hourlyCtcRate }, 'Total CTC / Monthly Working & OT Hours'],
    ['Daily CTC Cost Rate (QAR/day)', { formula: 'ROUND(B29/26, 2)', result: row.dailyCtcRate }, 'Total CTC / Working Days']
  ];

  let rIdx = 4;
  rowsData.forEach(([label, val, note]) => {
    const r = sheet.getRow(rIdx);
    const isSection = label.startsWith('---');
    if (isSection) {
      sheet.mergeCells(`A${rIdx}:C${rIdx}`);
      r.getCell(1).value = label.replace(/---/g, '').trim();
      r.getCell(1).font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
      r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
      r.height = 20;
    } else {
      r.getCell(1).value = label;
      r.getCell(2).value = val as any;
      r.getCell(3).value = note;
      r.getCell(1).font = { size: 9 };
      r.getCell(2).font = { size: 9, bold: label.includes('TOTAL') || label.includes('Total') };
      r.getCell(3).font = { size: 8, italic: true, color: { argb: 'FF64748B' } };
      if (typeof val === 'number' || (val && typeof val === 'object' && 'formula' in val)) {
        r.getCell(2).numFmt = '#,##0.00';
      }
      r.height = 18;
    }
    rIdx++;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `CTC_Statement_${row.empNo || 'EMP'}_${row.name.replace(/\s+/g, '_')}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Exports Draft Project CTC (Local or International) to Excel (.xlsx) matching the MASTER CTC format
 */
export async function exportDraftCTCToExcel(
  rows: DraftPositionRow[],
  summary: DraftProjectSummary,
  projectName: string,
  type: DraftCTCType,
  companyName: string = DEFAULT_COMPANY_NAME_EN
): Promise<void> {
  const isIntl = type === 'international';
  const workbook = new ExcelJS.Workbook();
  workbook.creator = `${companyName} Human Resources Tender Engine`;
  workbook.created = new Date();

  const sheetName = isIntl ? 'Draft CTC - International' : 'Draft CTC - Local';
  const worksheet = workbook.addWorksheet(sheetName, {
    views: [{ showGridLines: true }],
    properties: { defaultRowHeight: 20 }
  });

  // 1. Title Banner
  worksheet.mergeCells('A1:AL1');
  const titleCell = worksheet.getCell('A1');
  titleCell.value = `${companyName.toUpperCase()} - DRAFT CTC REPORT: ${isIntl ? 'INTERNATIONAL HIRING & MOBILIZATION' : 'LOCAL SOURCING & TRANSFER'}`;
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: isIntl ? 'FF312E81' : 'FF064E3B' } // Deep Indigo or Emerald
  };
  worksheet.getRow(1).height = 32;

  // 2. Subtitle / Metadata
  worksheet.mergeCells('A2:AL2');
  const subCell = worksheet.getCell('A2');
  const hiringFormulaDesc = isIntl
    ? 'International Mobilization Cost Matrix: QVC=360/12 (30.00/mo) | Visa Cost=360/12 (30.00/mo) | Joining Ticket=750/12 (62.50/mo) | Total Intl Hiring = 122.50/mo'
    : 'Local Sourcing Cost Matrix: Visa Transfer Cost=2200/12 (183.33/mo) | E-Contract=60/12 (5.00/mo) | Other Cost=0/12 (0.00/mo) | Total Local Sourcing = 188.33/mo';
  subCell.value = `Project: ${projectName} | Overheads: Air Ticket=1200/24, QID=1220/12, Insurance=45/12, PPE=200/6, Camp Acc.=2300/4, Mess=16x30, Support Staff=100/mo, Training=600/12 (50/mo) | ${hiringFormulaDesc} | Qatar Labour Law Compliant`;
  subCell.font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF94A3B8' } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  subCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F172A' }
  };
  worksheet.getRow(2).height = 20;

  // 3. Summary KPIs Banner
  worksheet.mergeCells('A3:E3');
  worksheet.getCell('A3').value = `Total Positions: ${rows.length} (${summary.totalHeadCount} Heads)`;
  worksheet.getCell('A3').font = { bold: true, size: 10, color: { argb: 'FF0284C7' } };

  worksheet.mergeCells('F3:L3');
  worksheet.getCell('F3').value = `Total Monthly CTC: QAR ${summary.totalMonthlyCtc.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
  worksheet.getCell('F3').font = { bold: true, size: 10, color: { argb: 'FF047857' } };

  worksheet.mergeCells('M3:S3');
  worksheet.getCell('M3').value = `Total Annual CTC: QAR ${summary.totalAnnualCtc.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
  worksheet.getCell('M3').font = { bold: true, size: 10, color: { argb: 'FF15803D' } };

  worksheet.mergeCells('T3:Z3');
  worksheet.getCell('T3').value = `Avg CTC/Head/Mth: QAR ${summary.averageCtcPerHead.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
  worksheet.getCell('T3').font = { bold: true, size: 10, color: { argb: 'FFD97706' } };

  worksheet.mergeCells('AA3:AF3');
  worksheet.getCell('AA3').value = `Avg Hourly Rate: QAR ${summary.averageHourlyRate.toFixed(2)} / hr`;
  worksheet.getCell('AA3').font = { bold: true, size: 10, color: { argb: 'FF7C3AED' } };

  worksheet.mergeCells('AG3:AL3');
  worksheet.getCell('AG3').value = `Total Mobilization: QAR ${summary.totalHiringMonthly.toLocaleString('en-US', { minimumFractionDigits: 2 })}/mo`;
  worksheet.getCell('AG3').font = { bold: true, size: 10, color: { argb: 'FFBE185D' } };
  worksheet.getRow(3).height = 22;

  // 4. Section Super Headers (Row 4)
  worksheet.mergeCells('A4:F4');
  worksheet.getCell('A4').value = 'POSITION & MANPOWER PROFILE';
  worksheet.getCell('A4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } }; // Blue 900
  worksheet.getCell('A4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('A4').alignment = { horizontal: 'center' };

  worksheet.mergeCells('G4:M4');
  worksheet.getCell('G4').value = 'DIRECT COMPENSATION & OVERTIME (QAR)';
  worksheet.getCell('G4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0369A1' } }; // Cyan 700
  worksheet.getCell('G4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('G4').alignment = { horizontal: 'center' };

  worksheet.mergeCells('N4:Q4');
  worksheet.getCell('N4').value = 'STATUTORY ACCRUALS (QAR)';
  worksheet.getCell('N4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB45309' } }; // Amber 700
  worksheet.getCell('N4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('N4').alignment = { horizontal: 'center' };

  worksheet.mergeCells('R4:AA4');
  worksheet.getCell('R4').value = 'INDIRECT WELFARE & SITE OVERHEADS (QAR)';
  worksheet.getCell('R4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF047857' } }; // Emerald 700
  worksheet.getCell('R4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('R4').alignment = { horizontal: 'center' };

  worksheet.mergeCells('AB4:AE4');
  worksheet.getCell('AB4').value = isIntl ? 'INTERNATIONAL HIRING MODULES (QAR)' : 'LOCAL SOURCING MODULES (QAR)';
  worksheet.getCell('AB4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isIntl ? 'FF4338CA' : 'FF0F766E' } }; // Indigo 700 or Teal 700
  worksheet.getCell('AB4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('AB4').alignment = { horizontal: 'center' };

  worksheet.mergeCells('AF4:AK4');
  worksheet.getCell('AF4').value = 'TOTAL CTC & HOURLY RATES (QAR)';
  worksheet.getCell('AF4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF581C87' } }; // Purple 900
  worksheet.getCell('AF4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('AF4').alignment = { horizontal: 'center' };

  worksheet.mergeCells('AL4:AL4');
  worksheet.getCell('AL4').value = 'NOTES';
  worksheet.getCell('AL4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF475569' } }; // Slate 600
  worksheet.getCell('AL4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('AL4').alignment = { horizontal: 'center' };
  worksheet.getRow(4).height = 20;

  // 5. Column Headers (Row 5)
  const headers = [
    'S.No', 
    'Position Title', 
    'Department', 
    'Category', 
    'Head Count',
    'Standard Hours / OT',
    'Basic Salary', 
    'OT Amount', 
    'Food Allow', 
    'Housing Allow', 
    'Transport Allow', 
    'Other Allow', 
    'Gross Monthly',
    'Leave Salary / Mo', 
    'Gratuity / Mo', 
    'Air Ticket / Mo', 
    'Total Statutory',
    'Camp Housing', 
    'Camp Food / Mess', 
    'Site Transport', 
    'PPE Safety Gear', 
    'QID Govt Fees', 
    'Insurance', 
    'Support Staff',
    'Training Cost',
    'Site Overheads', 
    'Total Overheads',
    isIntl ? 'QVC Cost (360/12)' : 'Visa Transfer (2200/12)',
    isIntl ? 'Visa Cost (360/12)' : 'E-Contract (60/12)',
    isIntl ? 'Joining Ticket (750/12)' : 'Other Cost (0/12)',
    isIntl ? 'Total Intl Hiring / Mo' : 'Total Local Transfer / Mo',
    'Monthly CTC / Head', 
    'Annual CTC / Head', 
    'Total Monthly CTC', 
    'Total Annual CTC', 
    'Basic Hourly Rate', 
    'Total CTC Hourly Rate',
    'Notes'
  ];

  const colWidths = [
    6, 24, 18, 14, 10, 16,
    14, 14, 12, 12, 12, 12, 16,
    14, 14, 14, 16,
    14, 14, 14, 13, 13, 13, 14, 14, 14, 16,
    18, 18, 18, 20,
    18, 18, 18, 18, 16, 16,
    22
  ];

  const row5 = worksheet.getRow(5);
  row5.height = 26;
  headers.forEach((h, idx) => {
    const cell = row5.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: idx < 6 ? 'center' : 'right', vertical: 'middle', wrapText: true };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF334155' } // Slate 700
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF64748B' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FF475569' } },
      right: { style: 'thin', color: { argb: 'FF475569' } }
    };
    worksheet.getColumn(idx + 1).width = colWidths[idx] || 14;
  });

  // 6. Data Rows
  let currentRowIdx = 6;
  rows.forEach((r, idx) => {
    const dataRow = worksheet.getRow(currentRowIdx);
    dataRow.height = 20;
    const isEven = idx % 2 === 0;
    const bgArgb = isEven ? 'FFFFFFFF' : 'FFF8FAFC';

    const rIdx = currentRowIdx;
    const values: (string | number | { formula: string; result?: number | string })[] = [
      idx + 1,
      r.positionTitle,
      r.department,
      r.category,
      r.headCount,
      `${r.standardDailyHours}h + ${r.overtimeHoursPerDay}h OT`,
      r.basicSalary,
      r.overtimeAmount,
      r.foodAllowance,
      r.housingAllowance,
      r.transportAllowance,
      r.otherAllowance,
      { formula: `SUM(G${rIdx}:L${rIdx})`, result: r.grossMonthlySalary },
      { formula: `ROUND((G${rIdx}/30)*21/12, 2)`, result: r.leaveSalaryMonthly },
      { formula: `ROUND((G${rIdx}/30)*21/12, 2)`, result: r.gratuityMonthly },
      r.airTicketMonthly,
      { formula: `SUM(N${rIdx}:P${rIdx})`, result: r.totalStatutoryMonthly },
      r.campAccommodationMonthly,
      r.campFoodCateringMonthly,
      r.siteTransportationMonthly,
      r.ppeSafetyGearMonthly,
      r.qidGovtFeesMonthly,
      r.workmensCompInsuranceMonthly,
      r.supportStaffCostMonthly,
      r.trainingCostMonthly,
      r.otherOverheadsMonthly,
      { formula: `SUM(R${rIdx}:Z${rIdx})`, result: r.totalIndirectMonthly },
      isIntl ? r.qvcMonthly : r.visaTransferMonthly,
      isIntl ? r.visaCostMonthly : r.eContractMonthly,
      isIntl ? r.joiningTicketMonthly : r.otherLocalMonthly,
      { formula: `SUM(AB${rIdx}:AD${rIdx})`, result: r.totalHiringMonthly },
      { formula: `M${rIdx}+Q${rIdx}+AA${rIdx}+AE${rIdx}`, result: r.monthlyCtcPerHead },
      { formula: `AF${rIdx}*12`, result: r.annualCtcPerHead },
      { formula: `AF${rIdx}*E${rIdx}`, result: r.totalMonthlyCtcPosition },
      { formula: `AH${rIdx}*12`, result: r.totalAnnualCtcPosition },
      { formula: `ROUND(G${rIdx}/240, 2)`, result: r.basicHourlyRate },
      { formula: `ROUND(AF${rIdx}/240, 2)`, result: r.hourlyCtcRate },
      r.notes || ''
    ];

    values.forEach((val, cIdx) => {
      const cell = dataRow.getCell(cIdx + 1);
      cell.value = val as any;
      cell.font = { name: 'Calibri', size: 9 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };

      if (cIdx === 0 || cIdx === 3 || cIdx === 4 || cIdx === 5) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (cIdx === 1 || cIdx === 2 || cIdx === 37) {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        if (typeof val === 'number' || (val && typeof val === 'object' && 'formula' in val)) {
          cell.numFmt = '#,##0.00';
        }
      }

      // Highlight calculated summary milestones
      if (cIdx === 12) { // Gross Monthly
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF0369A1' } };
      } else if (cIdx === 16) { // Total Statutory
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFB45309' } };
      } else if (cIdx === 26) { // Total Overheads
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF047857' } };
      } else if (cIdx === 30) { // Total Hiring
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: isIntl ? 'FF4338CA' : 'FF0F766E' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isIntl ? 'FFEEF2FF' : 'FFF0FDFA' } };
      } else if (cIdx === 33 || cIdx === 34) { // Total Position Monthly & Annual CTC
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF15803D' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
      } else if (cIdx === 36) { // Total CTC Hourly Rate
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF7C3AED' } };
      }
    });

    currentRowIdx++;
  });

  // 7. Totals Summary Row
  const totalRow = worksheet.getRow(currentRowIdx);
  totalRow.height = 24;
  const startRow = 6;
  const endRow = Math.max(startRow, currentRowIdx - 1);

  for (let c = 1; c <= headers.length; c++) {
    const cell = totalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF0F172A' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF334155' } },
      bottom: { style: 'double', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
    };
  }

  totalRow.getCell(1).value = '';
  totalRow.getCell(2).value = 'TOTALS / WEIGHTED AVERAGE';
  totalRow.getCell(2).alignment = { horizontal: 'left', vertical: 'middle' };

  // Sum for Head Count (Col E = 5)
  totalRow.getCell(5).value = rows.length > 0 ? { formula: `SUM(E${startRow}:E${endRow})`, result: summary.totalHeadCount } : summary.totalHeadCount;
  totalRow.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };

  // Sums for Direct Compensation, Statutory, Overheads, Hiring & Total CTC
  const sumCols = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 34, 35];
  sumCols.forEach(colIdx => {
    const colLetter = worksheet.getColumn(colIdx).letter;
    const cell = totalRow.getCell(colIdx);
    let resultVal: number | undefined;
    if (colIdx === 7) resultVal = summary.totalBasicMonthly;
    else if (colIdx === 13) resultVal = summary.totalGrossMonthly;
    else if (colIdx === 17) resultVal = summary.totalStatutoryMonthly;
    else if (colIdx === 27) resultVal = summary.totalIndirectMonthly;
    else if (colIdx === 31) resultVal = summary.totalHiringMonthly;
    else if (colIdx === 34) resultVal = summary.totalMonthlyCtc;
    else if (colIdx === 35) resultVal = summary.totalAnnualCtc;

    cell.value = rows.length > 0 ? { formula: `SUM(${colLetter}${startRow}:${colLetter}${endRow})`, result: resultVal } : (resultVal ?? 0);
    cell.numFmt = '#,##0.00';
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });

  // Average for Rates & Per-Head
  const avgCols = [32, 33, 36, 37];
  avgCols.forEach(colIdx => {
    const colLetter = worksheet.getColumn(colIdx).letter;
    const cell = totalRow.getCell(colIdx);
    let resultVal: number | undefined;
    if (colIdx === 32) resultVal = summary.averageCtcPerHead;
    else if (colIdx === 37) resultVal = summary.averageHourlyRate;

    cell.value = rows.length > 0 ? { formula: `AVERAGE(${colLetter}${startRow}:${colLetter}${endRow})`, result: resultVal } : (resultVal ?? 0);
    cell.numFmt = '#,##0.00';
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });

  // Save and trigger browser download
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const cleanName = (projectName || 'Draft_Project').replace(/[^a-zA-Z0-9]/g, '_');
  link.download = `${cleanName}_${type.toUpperCase()}_CTC_Report.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
