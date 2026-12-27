import ExcelJS from 'exceljs';
import { 
  DraftPositionRow, 
  DraftCTCType, 
  DraftProjectSummary,
  calculateDraftProjectSummary 
} from './draftCtcCalculator';
import { DEFAULT_COMPANY_NAME_EN } from './companyBrandSync';

/**
 * Exports the Draft CTC Report (Local or International) to a beautifully formatted
 * Excel (.xlsx) workbook using ExcelJS, matching the exact Master CTC format.
 */
export async function exportDraftCTCToExcel(
  rows: DraftPositionRow[],
  type: DraftCTCType,
  projectName: string = 'New Tender Project',
  companyName: string = DEFAULT_COMPANY_NAME_EN
): Promise<void> {
  const isIntl = type === 'international';
  const summary: DraftProjectSummary = calculateDraftProjectSummary(rows, type);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = `${companyName} Human Resources`;
  workbook.created = new Date();

  const sheetName = isIntl ? 'Draft CTC Intl' : 'Draft CTC Local';
  const worksheet = workbook.addWorksheet(sheetName, {
    views: [{ showGridLines: true }],
    properties: { defaultRowHeight: 20 }
  });

  const totalCols = 37;
  // Convert col index (1-based) to letter
  const getColLetter = (colIdx: number): string => {
    let temp = colIdx;
    let letter = '';
    while (temp > 0) {
      const mod = (temp - 1) % 26;
      letter = String.fromCharCode(65 + mod) + letter;
      temp = Math.floor((temp - mod) / 26);
    }
    return letter;
  };
  const lastColLetter = getColLetter(totalCols); // 'AK'

  // 1. Title Banner (Row 1)
  worksheet.mergeCells(`A1:${lastColLetter}1`);
  const titleCell = worksheet.getCell('A1');
  titleCell.value = `${companyName.toUpperCase()} - DRAFT COST TO COMPANY (CTC) REPORT [${
    isIntl ? 'INTERNATIONAL MOBILIZATION' : 'LOCAL TRANSFERS'
  }] - ${projectName.toUpperCase()}`;
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: isIntl ? 'FF1E1B4B' : 'FF064E3B' } // Dark Indigo / Dark Emerald
  };
  worksheet.getRow(1).height = 32;

  // 2. Subtitle / Metadata (Row 2)
  worksheet.mergeCells(`A2:${lastColLetter}2`);
  const subCell = worksheet.getCell('A2');
  subCell.value = isIntl
    ? `Tender / Project: ${projectName} | Sourcing Model: Direct Overseas Recruitment | Inclusions: QVC (360/12=30.00), Visa Cost (360/12=30.00), Joining Ticket (750/12=62.50) | Hourly Rate Basis: 26 Working Days | Qatar Labour Law Compliant`
    : `Tender / Project: ${projectName} | Sourcing Model: In-Country Qatar Transfer (NOC) | Inclusions: Visa Transfer (2200/12=183.33), E-Contract (60/12=5.00), Other Cost (0/12=0.00) | Hourly Rate Basis: 26 Working Days | Qatar Labour Law Compliant`;
  subCell.font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF94A3B8' } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  subCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F172A' }
  };
  worksheet.getRow(2).height = 18;

  // 3. Summary KPIs Banner (Row 3)
  worksheet.mergeCells('A3:E3');
  worksheet.getCell('A3').value = `Total Headcount: ${summary.totalHeadCount} Heads (${rows.length} Positions)`;
  worksheet.getCell('A3').font = { bold: true, size: 9.5, color: { argb: 'FF0284C7' } };

  worksheet.mergeCells('F3:L3');
  worksheet.getCell('F3').value = `Total Monthly CTC: QAR ${summary.totalMonthlyCtc.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
  worksheet.getCell('F3').font = { bold: true, size: 9.5, color: { argb: 'FF047857' } };

  worksheet.mergeCells('M3:S3');
  worksheet.getCell('M3').value = `Total Annual CTC: QAR ${summary.totalAnnualCtc.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
  worksheet.getCell('M3').font = { bold: true, size: 9.5, color: { argb: 'FF15803D' } };

  worksheet.mergeCells('T3:Z3');
  worksheet.getCell('T3').value = `Average CTC/Head: QAR ${summary.averageCtcPerHead.toLocaleString('en-US', { minimumFractionDigits: 2 })} / mo`;
  worksheet.getCell('T3').font = { bold: true, size: 9.5, color: { argb: 'FFD97706' } };

  worksheet.mergeCells(`AA3:${getColLetter(33)}3`);
  worksheet.getCell('AA3').value = `Weighted Avg Hourly Rate: QAR ${summary.averageHourlyRate.toFixed(2)} / hr`;
  worksheet.getCell('AA3').font = { bold: true, size: 9.5, color: { argb: 'FF7C3AED' } };

  worksheet.mergeCells(`${getColLetter(34)}3:${lastColLetter}3`);
  worksheet.getCell(`${getColLetter(34)}3`).value = `Total ${isIntl ? 'Intl Mobilization' : 'Local Transfer'}: QAR ${summary.totalHiringMonthly.toLocaleString('en-US', { minimumFractionDigits: 2 })} / mo`;
  worksheet.getCell(`${getColLetter(34)}3`).font = { bold: true, size: 9.5, color: { argb: isIntl ? 'FF4338CA' : 'FF059669' } };
  worksheet.getRow(3).height = 22;

  // 4. Section Super Headers (Row 4)
  // Cols 1 to 5 (A to E): POSITION & TRADE PROFILE
  worksheet.mergeCells('A4:E4');
  worksheet.getCell('A4').value = 'POSITION & WORKFORCE PROFILE';
  worksheet.getCell('A4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } }; // Blue 900
  worksheet.getCell('A4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('A4').alignment = { horizontal: 'center', vertical: 'middle' };

  // Cols 6 to 13 (F to M): DIRECT COMPENSATION & ALLOWANCES (QAR)
  worksheet.mergeCells('F4:M4');
  worksheet.getCell('F4').value = 'DIRECT COMPENSATION & CASH ALLOWANCES (QAR)';
  worksheet.getCell('F4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0369A1' } }; // Cyan 700
  worksheet.getCell('F4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('F4').alignment = { horizontal: 'center', vertical: 'middle' };

  // Cols 14 to 17 (N to Q): STATUTORY PROVISIONS (MONTHLY ACCRUAL - QAR)
  worksheet.mergeCells('N4:Q4');
  worksheet.getCell('N4').value = 'STATUTORY PROVISIONS (MONTHLY ACCRUAL - QAR)';
  worksheet.getCell('N4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB45309' } }; // Amber 700
  worksheet.getCell('N4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('N4').alignment = { horizontal: 'center', vertical: 'middle' };

  // Cols 18 to 25 (R to Y): INDIRECT WELFARE & SITE OVERHEADS (QAR)
  worksheet.mergeCells('R4:Y4');
  worksheet.getCell('R4').value = 'INDIRECT WELFARE & SITE OVERHEADS (QAR)';
  worksheet.getCell('R4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4C1D95' } }; // Purple 900
  worksheet.getCell('R4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('R4').alignment = { horizontal: 'center', vertical: 'middle' };

  // Cols 26 to 29 (Z to AC): ADDITIONAL HIRING / MOBILIZATION MODULES
  worksheet.mergeCells('Z4:AC4');
  worksheet.getCell('Z4').value = isIntl 
    ? '★ INTERNATIONAL HIRING MODULES (12-MO AMORTIZATION - QAR)' 
    : '★ LOCAL TRANSFER MODULES (12-MO AMORTIZATION - QAR)';
  worksheet.getCell('Z4').fill = { 
    type: 'pattern', 
    pattern: 'solid', 
    fgColor: { argb: isIntl ? 'FF3730A3' : 'FF047857' } // Indigo 800 or Emerald 700
  };
  worksheet.getCell('Z4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('Z4').alignment = { horizontal: 'center', vertical: 'middle' };

  // Cols 30 to 33 (AD to AG): TOTAL COST TO COMPANY (CTC) METRICS
  worksheet.mergeCells('AD4:AG4');
  worksheet.getCell('AD4').value = 'TOTAL COST TO COMPANY (CTC) METRICS';
  worksheet.getCell('AD4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF115E59' } }; // Teal 800
  worksheet.getCell('AD4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('AD4').alignment = { horizontal: 'center', vertical: 'middle' };

  // Cols 34 to 37 (AH to AK): HOURLY SELLING RATES & REMARKS
  worksheet.mergeCells('AH4:AK4');
  worksheet.getCell('AH4').value = 'HOURLY SELLING RATES & PROPOSAL REMARKS';
  worksheet.getCell('AH4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF92400E' } }; // Amber 800
  worksheet.getCell('AH4').font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
  worksheet.getCell('AH4').alignment = { horizontal: 'center', vertical: 'middle' };

  worksheet.getRow(4).height = 22;

  // 5. Column Headers (Row 5)
  const headers = [
    'S.No', 'Position Title', 'Department', 'Category', 'Qty (Heads)',
    'Basic Salary', 'OT Hrs/Day', 'OT Amount', 'Food Allow', 'Housing Allow', 'Transport Allow', 'Other Allow', 'Gross Monthly',
    'Leave Salary', 'EOSB Gratuity', 'Air Ticket Mth', 'Total Statutory',
    'Camp Housing', 'Camp Food/Mess', 'Site Transport', 'PPE & Safety', 'QID Govt Fees', 'WC/Insurance', 'Other Overheads', 'Total Indirect',
    isIntl ? 'QVC Cost (360/12)' : 'Visa Transfer (2200/12)',
    isIntl ? 'Visa Cost (360/12)' : 'E-Contract (60/12)',
    isIntl ? 'Joining Ticket (750/12)' : 'Other Cost (0/12)',
    isIntl ? 'Total Intl Hiring/Mo' : 'Total Local Transfer/Mo',
    'Monthly CTC / Head', 'Annual CTC / Head', 'Total Monthly CTC', 'Total Annual CTC',
    'Basic Hourly Rate', 'Total CTC Hourly Rate', 'Daily CTC Rate', 'Tender Notes / Remarks'
  ];

  const colWidths = [
    6, 26, 18, 12, 10,
    14, 11, 14, 12, 12, 12, 12, 16,
    14, 14, 13, 16,
    13, 13, 13, 12, 13, 13, 13, 16,
    18, 16, 18, 19,
    18, 18, 18, 18,
    15, 18, 15, 24
  ];

  const row5 = worksheet.getRow(5);
  row5.height = 25;
  headers.forEach((h, idx) => {
    const cell = row5.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: idx < 5 ? 'center' : 'right', vertical: 'middle', wrapText: true };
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

  // 6. Data Rows (Rows 6+)
  let currentRowIdx = 6;
  rows.forEach((r, idx) => {
    const dataRow = worksheet.getRow(currentRowIdx);
    dataRow.height = 20;
    const isEven = idx % 2 === 0;
    const bgArgb = isEven ? 'FFFFFFFF' : 'FFF8FAFC';

    const values = [
      idx + 1,
      r.positionTitle,
      r.department,
      r.category,
      r.headCount,
      r.basicSalary,
      r.category === 'Staff' ? 0 : r.overtimeHoursPerDay,
      r.category === 'Staff' ? 0 : r.overtimeAmount,
      r.foodAllowance,
      r.housingAllowance,
      r.transportAllowance,
      r.otherAllowance,
      r.grossMonthlySalary,
      r.leaveSalaryMonthly,
      r.gratuityMonthly,
      r.airTicketMonthly,
      r.totalStatutoryMonthly,
      r.campAccommodationMonthly,
      r.campFoodCateringMonthly,
      r.siteTransportationMonthly,
      r.ppeSafetyGearMonthly,
      r.qidGovtFeesMonthly,
      r.workmensCompInsuranceMonthly,
      r.otherOverheadsMonthly,
      r.totalIndirectMonthly,
      isIntl ? r.qvcMonthly : r.visaTransferMonthly,
      isIntl ? r.visaCostMonthly : r.eContractMonthly,
      isIntl ? r.joiningTicketMonthly : r.otherLocalMonthly,
      r.totalHiringMonthly,
      r.monthlyCtcPerHead,
      r.annualCtcPerHead,
      r.totalMonthlyCtcPosition,
      r.totalAnnualCtcPosition,
      r.basicHourlyRate,
      r.hourlyCtcRate,
      r.dailyCtcRate,
      r.notes || ''
    ];

    values.forEach((val, cIdx) => {
      const cell = dataRow.getCell(cIdx + 1);
      cell.value = val;
      cell.font = { name: 'Calibri', size: 9 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };

      if (cIdx === 0 || cIdx === 3 || cIdx === 4 || cIdx === 6) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (cIdx === 1 || cIdx === 2 || cIdx === 36) {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = '#,##0.00';
      }

      // Highlight key totals and hourly rate
      if (cIdx === 12) {
        // Gross Monthly
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF0369A1' } };
      } else if (cIdx === 16) {
        // Statutory Total
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFB45309' } };
      } else if (cIdx === 24) {
        // Indirect Total
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF4C1D95' } };
      } else if (cIdx === 28) {
        // Total Hiring / Mobilization
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: isIntl ? 'FF3730A3' : 'FF047857' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isIntl ? 'FFEEF2FF' : 'FFECFDF5' } };
      } else if (cIdx === 29 || cIdx === 31) {
        // Monthly CTC / Head & Total Position CTC
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF15803D' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
      } else if (cIdx === 34) {
        // Total CTC Hourly Rate (Crucial selling rate!)
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFB45309' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } }; // Warm Amber highlight
      }
    });

    currentRowIdx++;
  });

  // 7. Grand Totals Summary Row
  const totalRow = worksheet.getRow(currentRowIdx);
  totalRow.height = 25;
  worksheet.mergeCells(`A${currentRowIdx}:D${currentRowIdx}`);
  const totalTitleCell = totalRow.getCell(1);
  totalTitleCell.value = `GRAND TOTAL / PROJECT CTC SUMMARY (${summary.totalHeadCount} HEADS - ${rows.length} POSITIONS)`;
  totalTitleCell.font = { bold: true, size: 9.5, color: { argb: 'FFFFFFFF' } };
  totalTitleCell.alignment = { horizontal: 'left', vertical: 'middle' };

  totalRow.getCell(5).value = summary.totalHeadCount;
  totalRow.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
  totalRow.getCell(5).font = { bold: true, size: 9.5, color: { argb: 'FFFFFFFF' } };

  // Set numeric totals across columns
  totalRow.getCell(6).value = summary.totalBasicMonthly;
  totalRow.getCell(13).value = summary.totalGrossMonthly;
  totalRow.getCell(17).value = summary.totalStatutoryMonthly;
  totalRow.getCell(25).value = summary.totalIndirectMonthly;
  totalRow.getCell(29).value = summary.totalHiringMonthly;
  totalRow.getCell(30).value = summary.averageCtcPerHead;
  totalRow.getCell(31).value = summary.averageCtcPerHead * 12;
  totalRow.getCell(32).value = summary.totalMonthlyCtc;
  totalRow.getCell(33).value = summary.totalAnnualCtc;
  totalRow.getCell(35).value = summary.averageHourlyRate; // Weighted Project Hourly Rate

  for (let c = 1; c <= totalCols; c++) {
    const cell = totalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF0284C7' } },
      bottom: { style: 'double', color: { argb: 'FF0284C7' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } }
    };
    if (c >= 5 && c <= 36) {
      cell.numFmt = '#,##0.00';
      cell.font = { bold: true, size: 9.5, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }

  // 8. Generate Buffer & Download File
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const cleanProject = projectName.replace(/[^a-zA-Z0-9]/g, '_');
  const typeTag = isIntl ? 'International' : 'Local';
  link.download = `Draft_CTC_Report_${typeTag}_${cleanProject}_${companyName.replace(/[^a-zA-Z0-9]/g, '_')}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
