import ExcelJS from 'exceljs';
import { Employee, CompanyProfile, EmployeeDocument } from '../types';
import { COMPANY_LOGO_URL } from '../components/CompanyLogo';
import { getEmployeeCategory } from './categoryUtils';
import { printHtmlViaIframe } from './printIframe';
import {
  DEFAULT_COMPANY_NAME_AR,
  DEFAULT_COMPANY_NAME_EN,
  getCompanySlug,
  translateCompanyNameToArabic,
} from './companyBrandSync';

export interface EmployeeReportGroup {
  groupName: string;
  count: number;
  employees: Employee[];
  totalBasic: number;
  totalGross: number;
  avgGross?: number;
}

export interface EmployeeReportExportOptions {
  reportType: 'master-roster' | 'department-wise' | 'designation-wise' | 'category-wise' | 'nationality-wise';
  employees: Employee[];
  company: CompanyProfile;
  includeSalaries: boolean;
  includeExpiries: boolean;
  filterSummary?: string;
  documents?: EmployeeDocument[];
  groups?: EmployeeReportGroup[];
}

interface ColumnDef {
  id: string;
  label: string;
  part: string;
  widthExcel: number;
  align: 'left' | 'center' | 'right';
  isNumeric?: boolean;
  getValue: (emp: Employee, index: number, docs?: EmployeeDocument[]) => string | number;
}

/**
 * Get gate pass expiry date for an employee
 */
export function getGatePassExpiry(emp: Employee, docs?: EmployeeDocument[]): string {
  if (emp.gatePassExpiry) return emp.gatePassExpiry;
  if (docs && docs.length > 0) {
    const doc = docs.find(d => 
      (d.employeeId === emp.id || d.empNo === emp.empNo) && 
      (d.docType === 'Gate Pass' || (d.docType || '').toLowerCase().includes('gate pass') || (d.docType || '').toLowerCase().includes('gatepass'))
    );
    if (doc?.expiryDate) return doc.expiryDate;
  }
  return '2026-10-15'; // Default operational gate pass validity
}

/**
 * Build column definitions for Employee Report
 * Expiring Document show ONLY QID, Passport and Gate Pass expiry!
 */
function buildReportColumns(includeSalaries: boolean, includeExpiries: boolean, defaultCompanyName = DEFAULT_COMPANY_NAME_EN): ColumnDef[] {
  const cols: ColumnDef[] = [
    // PART 1: IDENTIFICATION & CIVIC IDS
    {
      id: 'sno',
      label: 'SL No',
      part: 'PART 1: IDENTIFICATION & CIVIC IDS',
      widthExcel: 7,
      align: 'center',
      isNumeric: true,
      getValue: (_emp, idx) => idx + 1
    },
    {
      id: 'empNo',
      label: 'Emp ID',
      part: 'PART 1: IDENTIFICATION & CIVIC IDS',
      widthExcel: 11,
      align: 'center',
      getValue: (emp) => emp.empNo
    },
    {
      id: 'name',
      label: 'Employee Full Name',
      part: 'PART 1: IDENTIFICATION & CIVIC IDS',
      widthExcel: 28,
      align: 'left',
      getValue: (emp) => emp.name
    },
    {
      id: 'qid',
      label: 'Qatar ID (QID)',
      part: 'PART 1: IDENTIFICATION & CIVIC IDS',
      widthExcel: 16,
      align: 'center',
      getValue: (emp) => emp.qid || '—'
    },
    {
      id: 'passportNo',
      label: 'Passport No',
      part: 'PART 1: IDENTIFICATION & CIVIC IDS',
      widthExcel: 14,
      align: 'center',
      getValue: (emp) => emp.passportNo || '—'
    },

    // PART 2: DESIGNATION, DEPARTMENT & PLACEMENT
    {
      id: 'designation',
      label: 'Designation / Title',
      part: 'PART 2: DESIGNATION, DEPARTMENT & PLACEMENT',
      widthExcel: 26,
      align: 'left',
      getValue: (emp) => emp.designation
    },
    {
      id: 'department',
      label: 'Department',
      part: 'PART 2: DESIGNATION, DEPARTMENT & PLACEMENT',
      widthExcel: 22,
      align: 'left',
      getValue: (emp) => emp.department || 'Operations'
    },
    {
      id: 'project',
      label: 'Project Assignment',
      part: 'PART 2: DESIGNATION, DEPARTMENT & PLACEMENT',
      widthExcel: 26,
      align: 'left',
      getValue: (emp) => emp.project || 'General Operations'
    },
    {
      id: 'workLocation',
      label: 'Work Location',
      part: 'PART 2: DESIGNATION, DEPARTMENT & PLACEMENT',
      widthExcel: 22,
      align: 'left',
      getValue: (emp) => emp.workLocation || 'Site'
    },
    {
      id: 'category',
      label: 'Staff Category',
      part: 'PART 2: DESIGNATION, DEPARTMENT & PLACEMENT',
      widthExcel: 14,
      align: 'center',
      getValue: (emp) => getEmployeeCategory(emp)
    },
    {
      id: 'nationality',
      label: 'Nationality',
      part: 'PART 2: DESIGNATION, DEPARTMENT & PLACEMENT',
      widthExcel: 14,
      align: 'left',
      getValue: (emp) => emp.nationality || '—'
    },

    // PART 3: CONTRACT & STATUTORY STATUS
    {
      id: 'doj',
      label: 'Join Date (DOJ)',
      part: 'PART 3: CONTRACT & STATUTORY STATUS',
      widthExcel: 14,
      align: 'center',
      getValue: (emp) => emp.doj || '—'
    },
    {
      id: 'contractType',
      label: 'Contract Type',
      part: 'PART 3: CONTRACT & STATUTORY STATUS',
      widthExcel: 14,
      align: 'center',
      getValue: (emp) => (emp.contractType || 'unlimited').toUpperCase()
    },
    {
      id: 'status',
      label: 'Status',
      part: 'PART 3: CONTRACT & STATUTORY STATUS',
      widthExcel: 12,
      align: 'center',
      getValue: (emp) => emp.status
    }
  ];

  // PART 4: MONTHLY SALARY STRUCTURE (QAR)
  if (includeSalaries) {
    cols.push(
      {
        id: 'basicSalary',
        label: 'Basic Salary (QAR)',
        part: 'PART 4: MONTHLY REMUNERATION (QAR)',
        widthExcel: 18,
        align: 'right',
        isNumeric: true,
        getValue: (emp) => Number(emp.basicSalary || 0)
      },
      {
        id: 'allowances',
        label: 'Allowances (QAR)',
        part: 'PART 4: MONTHLY REMUNERATION (QAR)',
        widthExcel: 18,
        align: 'right',
        isNumeric: true,
        getValue: (emp) => Math.max(0, Number(emp.grossSalary || 0) - Number(emp.basicSalary || 0))
      },
      {
        id: 'grossSalary',
        label: 'Gross Salary (QAR)',
        part: 'PART 4: MONTHLY REMUNERATION (QAR)',
        widthExcel: 18,
        align: 'right',
        isNumeric: true,
        getValue: (emp) => Number(emp.grossSalary || 0)
      }
    );
  }

  // PART 5: STATUTORY DOCUMENT EXPIRIES (Strictly QID and Gate Pass Tracker)
  if (includeExpiries) {
    cols.push(
      {
        id: 'qidExpiry',
        label: 'QID Expiry',
        part: 'PART 5: STATUTORY DOCUMENT EXPIRIES (QID & GATE PASS TRACKER)',
        widthExcel: 15,
        align: 'center',
        getValue: (emp) => emp.qidExpiry || '—'
      },
      {
        id: 'gatePassExpiry',
        label: 'Gate Pass Expiry',
        part: 'PART 5: STATUTORY DOCUMENT EXPIRIES (QID & GATE PASS TRACKER)',
        widthExcel: 16,
        align: 'center',
        getValue: (emp, _idx, docs) => getGatePassExpiry(emp, docs)
      }
    );
  }

  // PART 6: SPONSORSHIP
  cols.push({
    id: 'sponsor',
    label: 'Legal Sponsor / Entity',
    part: 'PART 6: SPONSORSHIP & COMPLIANCE',
    widthExcel: 30,
    align: 'left',
    getValue: (emp) => emp.sponsor || defaultCompanyName
  });

  return cols;
}

/**
 * Get readable title for the report
 */
function getReportHeadline(reportType: EmployeeReportExportOptions['reportType']): { title: string; subtitle: string } {
  switch (reportType) {
    case 'department-wise':
      return {
        title: 'DEPARTMENT & PROJECT WORKFORCE REPORT',
        subtitle: 'Official Departmental & Project Breakdown • Qatar Labour Law Compliance'
      };
    case 'designation-wise':
      return {
        title: 'DESIGNATION & OCCUPATIONAL CLASSIFICATION REPORT',
        subtitle: 'Job Title, Position & Skill Matrix Register • Qatar Labour Law Compliance'
      };
    case 'category-wise':
      return {
        title: 'WORKFORCE CATEGORY CLASSIFICATION REPORT',
        subtitle: 'HO Management, Site Technical Staff & Labour Crew Master Breakdown'
      };
    case 'nationality-wise':
      return {
        title: 'WORKFORCE DEMOGRAPHIC & NATIONALITY REPORT',
        subtitle: 'Qatar Ministry of Labour Nationality Diversity & Compliance Register'
      };
    case 'master-roster':
    default:
      return {
        title: 'WORKFORCE REGISTER / MASTER EMPLOYEE ROSTER',
        subtitle: 'Master Workforce Compliance Register • Qatar Labour Law No. 14 of 2004 Standard'
      };
  }
}

/**
 * Export Employee Report to Excel (.xlsx) using the exact same style, colors,
 * fonts, and structure as the Payroll Report.
 */
export async function exportEmployeeReportToExcel(options: EmployeeReportExportOptions): Promise<void> {
  const {
    reportType,
    employees,
    company,
    includeSalaries,
    includeExpiries,
    filterSummary,
    documents,
    groups
  } = options;

  if (!employees || employees.length === 0) return;

  const cols = buildReportColumns(includeSalaries, includeExpiries, company?.name || DEFAULT_COMPANY_NAME_EN);
  const totalCols = cols.length;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Anupom HRMIS';
  workbook.lastModifiedBy = 'Anupom HRMIS';
  workbook.created = new Date();
  workbook.modified = new Date();

  const sheetName = 'Workforce_Register';
  const worksheet = workbook.addWorksheet(sheetName, {
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9, // A4
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 }
    },
    views: [
      { state: 'frozen', xSplit: 3, ySplit: 9 }
    ]
  });

  const fontName = 'Segoe UI';

  // Metrics
  const totalEmployees = employees.length;
  const activeCount = employees.filter(e => e.status === 'Active' || e.status === 'Probation').length;
  const totalBasic = employees.reduce((sum, e) => sum + (e.basicSalary || 0), 0);
  const totalGross = employees.reduce((sum, e) => sum + (e.grossSalary || 0), 0);
  const totalAllowances = Math.max(0, totalGross - totalBasic);
  const avgGross = totalEmployees > 0 ? Math.round(totalGross / totalEmployees) : 0;

  const { title: headlineTitle, subtitle: headlineSubtitle } = getReportHeadline(reportType);

  // ----------------------------------------------------
  // ROW 1: COMPANY TITLE (Corporate Blue #1E40AF)
  // ----------------------------------------------------
  const row1 = worksheet.getRow(1);
  row1.height = 26;
  const cell1 = row1.getCell(1);
  cell1.value = company.name.toUpperCase();
  cell1.font = { name: fontName, size: 14, bold: true, color: { argb: 'FF1E40AF' } };
  cell1.alignment = { vertical: 'middle', horizontal: 'left' };
  worksheet.mergeCells(1, 1, 1, totalCols);

  // ----------------------------------------------------
  // ROW 2: COMPANY ARABIC / SUB-NAME
  // ----------------------------------------------------
  const row2 = worksheet.getRow(2);
  row2.height = 18;
  const cell2 = row2.getCell(1);
  cell2.value =
    company.nameArabic ||
    (company.name ? translateCompanyNameToArabic(company.name) : DEFAULT_COMPANY_NAME_AR);
  cell2.font = { name: fontName, size: 9.5, color: { argb: 'FF475569' } };
  cell2.alignment = { vertical: 'middle', horizontal: 'left' };
  worksheet.mergeCells(2, 1, 2, totalCols);

  // ----------------------------------------------------
  // ROW 3: REGISTRATION & STATUTORY CR INFO
  // ----------------------------------------------------
  const row3 = worksheet.getRow(3);
  row3.height = 18;
  const cell3 = row3.getCell(1);
  cell3.value = `CR NUMBER: ${company.crNumber || ''}, , Doha • Tax ID: ${company.taxNumber || ''} • Qatar Labour Law No. 14 of 2004 Regulatory Standard`;
  cell3.font = { name: fontName, size: 8.5, color: { argb: 'FF64748B' } };
  cell3.alignment = { vertical: 'middle', horizontal: 'left' };
  worksheet.mergeCells(3, 1, 3, totalCols);

  // ----------------------------------------------------
  // ROW 4: STATEMENT TITLE BANNER (Blue 50 fill #EFF6FF, Blue 800 text #1E40AF)
  // ----------------------------------------------------
  const row4 = worksheet.getRow(4);
  row4.height = 28;
  for (let c = 1; c <= totalCols; c++) {
    const cell = row4.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFBFDBFE' } },
      bottom: { style: 'thin', color: { argb: 'FFBFDBFE' } }
    };
  }
  const cell4 = row4.getCell(1);
  cell4.value = `${headlineTitle}`;
  cell4.font = { name: fontName, size: 12.5, bold: true, color: { argb: 'FF1E40AF' } };
  cell4.alignment = { vertical: 'middle', horizontal: 'center' };
  worksheet.mergeCells(4, 1, 4, totalCols);

  // ----------------------------------------------------
  // ROW 5: PERIOD & GENERATION METADATA
  // ----------------------------------------------------
  const row5 = worksheet.getRow(5);
  row5.height = 18;
  const cell5 = row5.getCell(1);
  cell5.value = `${headlineSubtitle} • Generated: ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()} • Total Workforce: ${totalEmployees} Staff (${activeCount} Active)${filterSummary ? ` • Filter: ${filterSummary}` : ''}`;
  cell5.font = { name: fontName, size: 8.5, italic: true, color: { argb: 'FF64748B' } };
  cell5.alignment = { vertical: 'middle', horizontal: 'center' };
  worksheet.mergeCells(5, 1, 5, totalCols);

  // ----------------------------------------------------
  // ROW 6: KPI EXECUTIVE METRIC STRIP (Soft Blue Fill #EFF6FF)
  // ----------------------------------------------------
  const row6 = worksheet.getRow(6);
  row6.height = 24;
  for (let c = 1; c <= totalCols; c++) {
    const cell = row6.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFBFDBFE' } },
      bottom: { style: 'thin', color: { argb: 'FFBFDBFE' } }
    };
  }
  const cell6 = row6.getCell(1);
  const salaryMetrics = includeSalaries
    ? `   |   Basic Salary Pool: QAR ${totalBasic.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}   |   Gross Salary Pool: QAR ${totalGross.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}   |   Avg Gross: QAR ${avgGross.toLocaleString()}`
    : '';
  cell6.value = `Total Staff: ${totalEmployees}   |   Active Personnel: ${activeCount}${salaryMetrics}`;
  cell6.font = { name: fontName, size: 9, bold: true, color: { argb: 'FF1E40AF' } };
  cell6.alignment = { vertical: 'middle', horizontal: 'center' };
  worksheet.mergeCells(6, 1, 6, totalCols);

  // ----------------------------------------------------
  // ROW 7: SPACER ROW
  // ----------------------------------------------------
  const row7 = worksheet.getRow(7);
  row7.height = 8;

  // ----------------------------------------------------
  // ROW 8: SUPER-CATEGORY HEADER (Corporate Blue Fill #1E40AF, White text)
  // ----------------------------------------------------
  const row8 = worksheet.getRow(8);
  row8.height = 22;

  // Group columns by part
  const parts: { name: string; startCol: number; endCol: number }[] = [];
  let currentPart = '';
  let partStart = 1;

  cols.forEach((c, idx) => {
    const colNum = idx + 1;
    if (c.part !== currentPart) {
      if (currentPart !== '') {
        parts.push({ name: currentPart, startCol: partStart, endCol: colNum - 1 });
      }
      currentPart = c.part;
      partStart = colNum;
    }
  });
  if (currentPart !== '') {
    parts.push({ name: currentPart, startCol: partStart, endCol: totalCols });
  }

  // Style cells in row 8
  for (let c = 1; c <= totalCols; c++) {
    const cell = row8.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E40AF' } };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF3B82F6' } },
      left: { style: 'thin', color: { argb: 'FF3B82F6' } },
      right: { style: 'thin', color: { argb: 'FF3B82F6' } },
      bottom: { style: 'thin', color: { argb: 'FF3B82F6' } }
    };
  }

  parts.forEach(p => {
    const cell = row8.getCell(p.startCol);
    cell.value = p.name;
    cell.font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    if (p.startCol < p.endCol) {
      worksheet.mergeCells(8, p.startCol, 8, p.endCol);
    }
  });

  // ----------------------------------------------------
  // ROW 9: COLUMN HEADERS (Royal Blue Fill #1D4ED8, White text)
  // ----------------------------------------------------
  const row9 = worksheet.getRow(9);
  row9.height = 26;
  cols.forEach((col, idx) => {
    const cell = row9.getCell(idx + 1);
    cell.value = col.label;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    cell.font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: col.align, wrapText: false };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF3B82F6' } },
      left: { style: 'thin', color: { argb: 'FF3B82F6' } },
      right: { style: 'thin', color: { argb: 'FF3B82F6' } },
      bottom: { style: 'medium', color: { argb: 'FF1E3A8A' } }
    };
  });

  // Borders helper
  const borderThinSlate: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
  };

  let currentRowIdx = 10;
  let runningIndex = 0;

  // First numeric column index for subtotal span
  const firstNumColIdx = cols.findIndex(c => c.isNumeric && c.id !== 'sno') + 1;
  const nonNumColSpan = firstNumColIdx > 1 ? firstNumColIdx - 1 : 1;

  // Render Rows: Either grouped or flat roster
  const effectiveGroups = groups && groups.length > 0 ? groups : [{
    groupName: 'ALL EMPLOYEES',
    count: employees.length,
    employees,
    totalBasic,
    totalGross
  }];

  const isGrouped = Boolean(groups && groups.length > 0 && reportType !== 'master-roster');

  effectiveGroups.forEach((grp, gIdx) => {
    if (grp.employees.length === 0) return;

    if (isGrouped) {
      // Group Banner Row
      const groupBannerRow = worksheet.getRow(currentRowIdx);
      groupBannerRow.height = 22;
      for (let c = 1; c <= totalCols; c++) {
        const cell = groupBannerRow.getCell(c);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFBFDBFE' } },
          bottom: { style: 'thin', color: { argb: 'FFBFDBFE' } }
        };
      }
      const bannerCell = groupBannerRow.getCell(1);
      const grossInfo = includeSalaries ? `  |  Group Gross: QAR ${grp.totalGross.toLocaleString(undefined, { minimumFractionDigits: 2 })}` : '';
      bannerCell.value = `${gIdx + 1}. ${grp.groupName.toUpperCase()} — (${grp.count} Staff Members${grossInfo})`;
      bannerCell.font = { name: fontName, size: 9, bold: true, color: { argb: 'FF1E40AF' } };
      bannerCell.alignment = { vertical: 'middle', horizontal: 'left' };
      worksheet.mergeCells(currentRowIdx, 1, currentRowIdx, totalCols);
      currentRowIdx++;
    }

    // Employees in this group
    grp.employees.forEach((emp) => {
      runningIndex++;
      const dataRow = worksheet.getRow(currentRowIdx);
      dataRow.height = 20;
      const isEven = runningIndex % 2 === 0;
      const rowBgColor = isEven ? 'FFFFFFFF' : 'FFF8FAFC';

      cols.forEach((col, cIdx) => {
        const cell = dataRow.getCell(cIdx + 1);
        const val = col.getValue(emp, runningIndex - 1, documents);
        cell.value = val;
        cell.border = borderThinSlate;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBgColor } };

        if (col.isNumeric && typeof val === 'number') {
          if (col.id === 'sno') {
            cell.font = { name: fontName, size: 8.5, color: { argb: 'FF64748B' } };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
          } else {
            cell.numFmt = '"QAR "#,##0.00';
            if (col.id === 'grossSalary') {
              cell.font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FF047857' } };
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
            } else {
              cell.font = { name: fontName, size: 8.5, color: { argb: 'FF0F172A' } };
            }
            cell.alignment = { vertical: 'middle', horizontal: 'right' };
          }
        } else {
          if (col.id === 'empNo') {
            cell.font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FF1E40AF' } };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
          } else if (col.id === 'name') {
            cell.font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FF0F172A' } };
            cell.alignment = { vertical: 'middle', horizontal: 'left' };
          } else if (col.id === 'qid' || col.id === 'passportNo') {
            cell.font = { name: 'Consolas', size: 8.5, color: { argb: 'FF334155' } };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
          } else if (col.id.includes('Expiry')) {
            cell.font = { name: 'Consolas', size: 8.5, bold: true, color: { argb: 'FF0F172A' } };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
          } else if (col.id === 'status') {
            const isAct = val === 'Active';
            cell.font = { name: fontName, size: 8.5, bold: true, color: { argb: isAct ? 'FF047857' : 'FFB45309' } };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
          } else {
            cell.font = { name: fontName, size: 8.5, color: { argb: 'FF334155' } };
            cell.alignment = { vertical: 'middle', horizontal: col.align };
          }
        }
      });

      currentRowIdx++;
    });

    // Subtotal Row for this group (when grouped and includeSalaries is true)
    if (isGrouped && includeSalaries) {
      const subtotalRow = worksheet.getRow(currentRowIdx);
      subtotalRow.height = 22;

      for (let c = 1; c <= totalCols; c++) {
        const cell = subtotalRow.getCell(c);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFBFDBFE' } },
          bottom: { style: 'thin', color: { argb: 'FFBFDBFE' } }
        };
      }

      const labelCell = subtotalRow.getCell(1);
      labelCell.value = `SUB-TOTAL: ${grp.groupName.toUpperCase()} (${grp.count} Staff)`;
      labelCell.font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FF1E40AF' } };
      labelCell.alignment = { vertical: 'middle', horizontal: 'left' };

      if (nonNumColSpan > 1) {
        worksheet.mergeCells(currentRowIdx, 1, currentRowIdx, nonNumColSpan);
      }

      // Numeric sums
      cols.forEach((col, cIdx) => {
        const colNum = cIdx + 1;
        if (col.isNumeric && col.id !== 'sno') {
          const cell = subtotalRow.getCell(colNum);
          if (col.id === 'basicSalary') {
            cell.value = grp.totalBasic;
          } else if (col.id === 'allowances') {
            cell.value = Math.max(0, grp.totalGross - grp.totalBasic);
          } else if (col.id === 'grossSalary') {
            cell.value = grp.totalGross;
          }
          cell.numFmt = '"QAR "#,##0.00';
          cell.font = { name: fontName, size: 8.5, bold: true, color: { argb: col.id === 'grossSalary' ? 'FF047857' : 'FF1E40AF' } };
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        }
      });

      currentRowIdx++;
    }
  });

  // ----------------------------------------------------
  // GRAND TOTAL ROW (Corporate Blue Fill #1E40AF, White text)
  // ----------------------------------------------------
  const grandTotalRow = worksheet.getRow(currentRowIdx);
  grandTotalRow.height = 26;

  for (let c = 1; c <= totalCols; c++) {
    const cell = grandTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E40AF' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF1E40AF' } },
      bottom: { style: 'medium', color: { argb: 'FF1E40AF' } }
    };
  }

  const grandLabelCell = grandTotalRow.getCell(1);
  grandLabelCell.value = `GRAND TOTAL: WORKFORCE REGISTER (${totalEmployees} Staff Members)`;
  grandLabelCell.font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
  grandLabelCell.alignment = { vertical: 'middle', horizontal: 'left' };

  if (nonNumColSpan > 1) {
    worksheet.mergeCells(currentRowIdx, 1, currentRowIdx, nonNumColSpan);
  }

  if (includeSalaries) {
    cols.forEach((col, cIdx) => {
      const colNum = cIdx + 1;
      if (col.isNumeric && col.id !== 'sno') {
        const cell = grandTotalRow.getCell(colNum);
        if (col.id === 'basicSalary') {
          cell.value = totalBasic;
        } else if (col.id === 'allowances') {
          cell.value = totalAllowances;
        } else if (col.id === 'grossSalary') {
          cell.value = totalGross;
        }
        cell.numFmt = '"QAR "#,##0.00';
        cell.font = { name: fontName, size: 9, bold: true, color: { argb: col.id === 'grossSalary' ? 'FFFEF08A' : 'FFFFFFFF' } };
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      }
    });
  }

  currentRowIdx += 2;

  // ----------------------------------------------------
  // OFFICIAL 3-TIER SIGNATURE BLOCK IN EXCEL
  // ----------------------------------------------------
  const sigRow1 = worksheet.getRow(currentRowIdx);
  sigRow1.height = 18;
  const sigRow2 = worksheet.getRow(currentRowIdx + 1);
  sigRow2.height = 20;

  const colP1 = 2;
  const colP2 = Math.round(totalCols / 2);
  const colP3 = Math.max(colP2 + 2, totalCols - 2);

  const cellSig1 = sigRow1.getCell(colP1);
  cellSig1.value = 'PREPARED BY:';
  cellSig1.font = { name: fontName, size: 8, bold: true, color: { argb: 'FF64748B' } };

  const cellSig2 = sigRow1.getCell(colP2);
  cellSig2.value = 'VERIFIED BY:';
  cellSig2.font = { name: fontName, size: 8, bold: true, color: { argb: 'FF64748B' } };

  const cellSig3 = sigRow1.getCell(colP3);
  cellSig3.value = 'APPROVED BY:';
  cellSig3.font = { name: fontName, size: 8, bold: true, color: { argb: 'FF64748B' } };

  const cellSigVal1 = sigRow2.getCell(colP1);
  cellSigVal1.value = 'HR & Admin Officer';
  cellSigVal1.font = { name: fontName, size: 9, bold: true, color: { argb: 'FF1E40AF' } };

  const cellSigVal2 = sigRow2.getCell(colP2);
  cellSigVal2.value = 'HR & Admin Manager (Authorized Signatory)';
  cellSigVal2.font = { name: fontName, size: 9, bold: true, color: { argb: 'FF1E40AF' } };

  const cellSigVal3 = sigRow2.getCell(colP3);
  cellSigVal3.value = 'General Manager / Director (General Manager)';
  cellSigVal3.font = { name: fontName, size: 9, bold: true, color: { argb: 'FF1E40AF' } };

  // Set explicit column widths
  cols.forEach((col, idx) => {
    worksheet.getColumn(idx + 1).width = Math.max(col.widthExcel, 10);
  });

  // Generate and download .xlsx
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const fileName = `${getCompanySlug(company?.name)}_${reportType.replace(/-/g, '_')}_${new Date().toISOString().split('T')[0]}.xlsx`;
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Open high-fidelity printable HTML master report window formatted with the
 * exact Corporate Blue header box, logo, metric strip, typography, sub-totals,
 * grand total, and 3-tier signature block as the Payroll Report.
 */
export function openEmployeeReportPrintWindow(options: EmployeeReportExportOptions): void {
  const {
    reportType,
    employees,
    company,
    includeSalaries,
    includeExpiries,
    filterSummary,
    documents,
    groups
  } = options;

  if (!employees || employees.length === 0) return;

  const cols = buildReportColumns(includeSalaries, includeExpiries, company?.name || DEFAULT_COMPANY_NAME_EN);
  const totalEmployees = employees.length;
  const activeCount = employees.filter(e => e.status === 'Active' || e.status === 'Probation').length;
  const totalBasic = employees.reduce((sum, e) => sum + (e.basicSalary || 0), 0);
  const totalGross = employees.reduce((sum, e) => sum + (e.grossSalary || 0), 0);
  const totalAllowances = Math.max(0, totalGross - totalBasic);
  const avgGross = totalEmployees > 0 ? Math.round(totalGross / totalEmployees) : 0;

  const { title: headlineTitle, subtitle: headlineSubtitle } = getReportHeadline(reportType);

  const headerCells = cols.map(c => `
    <th style="text-align: ${c.align}; padding: 6px 4px; font-size: 8px; border: 1px solid #1d4ed8; background: #1e40af; color: #ffffff; white-space: nowrap;">
      ${c.label}
    </th>
  `).join('');

  const firstNumColIdx = cols.findIndex(c => c.isNumeric && c.id !== 'sno');
  const nonNumColSpan = firstNumColIdx > 0 ? firstNumColIdx : 1;

  let globalIndex = 0;
  let tableBodyContent = '';

  const effectiveGroups = groups && groups.length > 0 ? groups : [{
    groupName: 'ALL EMPLOYEES',
    count: employees.length,
    employees,
    totalBasic,
    totalGross
  }];

  const isGrouped = Boolean(groups && groups.length > 0 && reportType !== 'master-roster');

  effectiveGroups.forEach((group, gIdx) => {
    if (group.employees.length === 0) return;

    if (isGrouped) {
      const bannerBg = '#eff6ff';
      const bannerText = '#1e40af';
      const grossInfo = includeSalaries ? ` | Total Gross: QAR ${group.totalGross.toLocaleString(undefined, { minimumFractionDigits: 2 })}` : '';

      tableBodyContent += `
        <tr style="background: ${bannerBg}; font-weight: bold; border-top: 2px solid #94a3b8; border-bottom: 1.5px solid #cbd5e1;">
          <td colspan="${cols.length}" style="padding: 7px 8px; font-size: 9px; color: ${bannerText}; text-transform: uppercase; letter-spacing: 0.3px;">
            <strong>${gIdx + 1}. ${group.groupName.toUpperCase()}</strong> — (${group.count} Personnel${grossInfo})
          </td>
        </tr>
      `;
    }

    group.employees.forEach(emp => {
      globalIndex++;
      const cells = cols.map(col => {
        const val = col.getValue(emp, globalIndex - 1, documents);
        let text = String(val !== undefined && val !== null ? val : '');
        if (col.isNumeric && typeof val === 'number') {
          text = col.id === 'sno' ? val.toString() : val.toFixed(2);
        }

        let style = `text-align: ${col.align}; padding: 4.5px 4px; font-size: 8px; border: 1px solid #e2e8f0; white-space: nowrap;`;
        if (col.id === 'grossSalary') {
          style += ' font-weight: bold; color: #047857; background: #ecfdf5;';
        } else if (col.id === 'empNo' || col.id === 'name') {
          style += ' font-weight: 600; color: #0f172a;';
        } else if (col.id === 'qid' || col.id === 'passportNo' || col.id.includes('Expiry')) {
          style += ' font-family: monospace; color: #334155;';
        } else if (col.id === 'status') {
          const isAct = val === 'Active';
          style += ` font-weight: bold; color: ${isAct ? '#047857' : '#b45309'};`;
        }

        return `<td style="${style}">${text}</td>`;
      }).join('');

      tableBodyContent += `<tr style="background: ${globalIndex % 2 === 0 ? '#ffffff' : '#f8fafc'};">${cells}</tr>`;
    });

    if (isGrouped && includeSalaries) {
      let subtotalRowCells = `<td colspan="${nonNumColSpan}" style="padding: 6px 6px; font-weight: bold; background: #eff6ff; color: #1e40af; border: 1px solid #bfdbfe; text-align: left;">SUB-TOTAL: ${group.groupName.toUpperCase()} (${group.count} Staff)</td>`;

      for (let cIdx = firstNumColIdx; cIdx < cols.length; cIdx++) {
        const col = cols[cIdx];
        if (col.isNumeric && col.id !== 'sno') {
          let totVal = 0;
          if (col.id === 'basicSalary') totVal = group.totalBasic;
          else if (col.id === 'allowances') totVal = Math.max(0, group.totalGross - group.totalBasic);
          else if (col.id === 'grossSalary') totVal = group.totalGross;

          const textColor = col.id === 'grossSalary' ? '#047857' : '#1e40af';
          subtotalRowCells += `<td style="padding: 6px 4px; text-align: ${col.align}; font-weight: bold; background: #eff6ff; color: ${textColor}; border: 1px solid #bfdbfe; white-space: nowrap;">${totVal.toFixed(2)}</td>`;
        } else {
          subtotalRowCells += `<td style="padding: 6px 4px; background: #eff6ff; border: 1px solid #bfdbfe;"></td>`;
        }
      }

      tableBodyContent += `<tr style="border-bottom: 2px solid #94a3b8;">${subtotalRowCells}</tr>`;
    }
  });

  // Grand Total Row
  let grandTotalRowCells = `<td colspan="${nonNumColSpan}" style="padding: 7px 6px; font-weight: 900; background: #1e40af; color: #fff; border: 1px solid #1e40af; text-align: left;">GRAND TOTAL: WORKFORCE REGISTER (${totalEmployees} Staff Members)</td>`;

  for (let cIdx = firstNumColIdx; cIdx < cols.length; cIdx++) {
    const col = cols[cIdx];
    if (includeSalaries && col.isNumeric && col.id !== 'sno') {
      let totVal = 0;
      if (col.id === 'basicSalary') totVal = totalBasic;
      else if (col.id === 'allowances') totVal = totalAllowances;
      else if (col.id === 'grossSalary') totVal = totalGross;

      const textColor = col.id === 'grossSalary' ? '#fef08a' : '#ffffff';
      grandTotalRowCells += `<td style="padding: 7px 4px; text-align: ${col.align}; font-weight: 900; background: #1e40af; color: ${textColor}; border: 1px solid #1e40af; white-space: nowrap;">${totVal.toFixed(2)}</td>`;
    } else {
      grandTotalRowCells += `<td style="padding: 7px 4px; background: #1e40af; color: #fff; border: 1px solid #1e40af;"></td>`;
    }
  }

  tableBodyContent += `<tr>${grandTotalRowCells}</tr>`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <title>${headlineTitle} - ${company?.name || DEFAULT_COMPANY_NAME_EN}</title>
      <style>
        @page { size: A4 landscape; margin: 8mm; }
        * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; font-size: 8px; color: #0f172a; margin: 0; padding: 10px; background: #fff; }
        .header-box { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #3b82f6; padding-bottom: 8px; margin-bottom: 8px; }
        .company-info { display: flex; align-items: center; gap: 10px; }
        .company-logo { height: 40px; width: auto; object-fit: contain; }
        .company-name { font-size: 12px; font-weight: 800; color: #1e40af; margin: 0; text-transform: uppercase; letter-spacing: -0.2px; }
        .company-cr { font-size: 7.5px; color: #475569; font-weight: 500; margin-top: 2px; }
        .header-center { text-align: center; }
        .statement-title { font-size: 12px; font-weight: 900; color: #1e40af; margin: 0; letter-spacing: 0.5px; text-transform: uppercase; }
        .statement-subtitle { font-size: 7.5px; color: #2563eb; margin-top: 2px; font-weight: 600; }
        .statement-heads { font-size: 7px; color: #64748b; margin-top: 1px; }
        .header-right { text-align: right; font-size: 7px; color: #64748b; }
        .badge-pill { display: inline-block; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 4px; padding: 2px 6px; font-weight: 700; color: #1e40af; margin-bottom: 2px; font-size: 8px; }
        .metric-strip { display: flex; justify-content: space-between; background: #eff6ff; border: 1px solid #bfdbfe; padding: 5px 10px; border-radius: 6px; margin-bottom: 8px; font-size: 8px; font-weight: 600; }
        table { width: 100%; border-collapse: collapse; margin-top: 4px; table-layout: auto; }
        .footer-sigs { display: flex; justify-content: space-between; margin-top: 16px; font-size: 7.5px; border-top: 1.5px solid #3b82f6; padding-top: 6px; color: #1e40af; }
      </style>
    </head>
    <body>
      <div class="header-box">
        <!-- Left Side: Company Logo & Details -->
        <div class="company-info">
          <img src="${COMPANY_LOGO_URL}" alt="Logo" class="company-logo" onerror="this.style.display='none'" />
          <div>
            <h2 class="company-name">${company.name}</h2>
            <div class="company-cr">CR NUMBER: ${company.crNumber || ''}, , Doha.</div>
          </div>
        </div>

        <!-- Center: Headline Title & Regulatory Subtitle -->
        <div class="header-center">
          <h1 class="statement-title">${headlineTitle}</h1>
          <div class="statement-subtitle">${headlineSubtitle}</div>
          <div class="statement-heads">${filterSummary ? `Filter Applied: ${filterSummary}` : 'Complete Registered Personnel • Qatar Labour Law Standard'}</div>
        </div>

        <!-- Right Side: Metadata -->
        <div class="header-right">
          <div class="badge-pill">Total Staff: ${totalEmployees} (${activeCount} Active)</div>
          <div>Headings: ${cols.length} Columns</div>
          <div>Generated: ${new Date().toLocaleDateString()}</div>
        </div>
      </div>

      <div class="metric-strip">
        <div>Total Staff: <span style="color:#1e40af; font-weight:bold;">${totalEmployees}</span></div>
        <div>Active Personnel: <span style="color:#047857; font-weight:bold;">${activeCount}</span></div>
        ${includeSalaries ? `
          <div>Basic Pool: <span style="color:#1e40af; font-weight:bold;">QAR ${totalBasic.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
          <div>Gross Pool: <span style="color:#047857; font-weight:bold;">QAR ${totalGross.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
          <div>Average Gross: <span style="color:#1e40af; font-weight:bold;">QAR ${avgGross.toLocaleString()}</span></div>
        ` : '<div>Statutory Expiries: <span style="color:#1e40af; font-weight:bold;">QID • Gate Pass</span></div>'}
      </div>

      <table>
        <thead>
          <tr>${headerCells}</tr>
        </thead>
        <tbody>
          ${tableBodyContent}
        </tbody>
      </table>

      <div class="footer-sigs">
        <div><strong>Prepared By:</strong> HR & Admin Officer</div>
        <div><strong>Verified By:</strong> HR & Admin Manager (Authorized Signatory)</div>
        <div><strong>Approved By:</strong> General Manager / Director (General Manager)</div>
      </div>

      <div class="no-print" style="margin-top: 24px; padding: 12px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; text-align: center;">
        <button onclick="window.print()" style="background: #1e40af; color: #ffffff; border: none; padding: 8px 20px; font-size: 13px; font-weight: bold; border-radius: 6px; cursor: pointer;">
          🖨️ Click to Print Report / Save as PDF
        </button>
        <div style="font-size: 11px; color: #64748b; margin-top: 6px;">
          If the print dialog did not open automatically, click the button above or press Ctrl+P (Cmd+P on Mac).
        </div>
      </div>

      <script>
        window.onload = function() {
          setTimeout(function() {
            try {
              window.focus();
              window.print();
            } catch (e) {
              console.warn('Auto print error:', e);
            }
          }, 350);
        };
      </script>
    </body>
    </html>
  `;

  printHtmlViaIframe(html, 'employee-report-print-iframe');
}
