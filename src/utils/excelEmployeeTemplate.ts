import ExcelJS from 'exceljs';
import { Employee, EmployeeCategory, ContractType, EmployeeStatus, UserRole, ExternalUser } from '../types';
import { getEmployeeCategory } from './categoryUtils';
import { createDefaultLeaveBalance } from './leaveEntitlementDefaults';
import { generateEmployeePassword, DEFAULT_EMPLOYEE_PASSWORD } from './passwordUtils';
import { DEFAULT_COMPANY_NAME_EN, getCompanySlug } from './companyBrandSync';

export interface EmployeeImportRow {
  rowNumber: number;
  data: Omit<Employee, 'id'>;
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

export interface ParsedEmployeeResult {
  fileName: string;
  totalRows: number;
  validRows: EmployeeImportRow[];
  invalidRows: EmployeeImportRow[];
  allRows: EmployeeImportRow[];
  summary: {
    total: number;
    valid: number;
    invalid: number;
    withWarnings: number;
    categories: Record<string, number>;
    totalMonthlyGross: number;
  };
}

// Template Column Definitions
export const TEMPLATE_COLUMNS = [
  { header: 'Employee No *', key: 'empNo', width: 16, note: 'Unique Employee ID (e.g. 1001, EMP-05)' },
  { header: 'Full Name *', key: 'name', width: 30, note: 'Full legal name as per Passport / QID' },
  { header: 'Date of Birth (DD-MM-YYYY)', key: 'dob', width: 24, note: 'Date of birth (e.g. 15-08-1988). Used for upcoming birthday alerts.' },
  { header: 'Qatar QID (11 Digits)', key: 'qid', width: 22, note: '11-digit Qatar ID (e.g. 29063400192)' },
  { header: 'QID Expiry (DD-MM-YYYY)', key: 'qidExpiry', width: 22, note: 'Date in DD-MM-YYYY format (e.g. 31-12-2027)' },
  { header: 'Passport Number', key: 'passportNo', width: 18, note: 'Passport number' },
  { header: 'Passport Expiry (DD-MM-YYYY)', key: 'passportExpiry', width: 24, note: 'Date in DD-MM-YYYY format (e.g. 30-06-2029)' },
  { header: 'Designation / Job Title *', key: 'designation', width: 28, note: 'Job title (e.g. Project Engineer, Safety Officer, Driver, Mason)' },
  { header: 'Department *', key: 'department', width: 24, note: 'Department name (e.g. Engineering, Safety, Finance, Operations)' },
  { header: 'Category', key: 'category', width: 16, note: 'Staff, Labour, Driver, Executive (auto-detected if blank)' },
  { header: 'Project / Worksite', key: 'project', width: 28, note: 'Current site / project allocation' },
  { header: 'Date of Joining (DD-MM-YYYY) *', key: 'doj', width: 24, note: 'Date of joining in DD-MM-YYYY (e.g. 15-01-2023)' },
  { header: 'Contract Type', key: 'contractType', width: 18, note: 'unlimited or limited (default: unlimited)' },
  { header: 'Basic Salary (QAR) *', key: 'basicSalary', width: 20, note: 'Monthly basic salary in QAR (Required for WPS)' },
  { header: 'Housing Allowance (QAR)', key: 'housingAllowance', width: 22, note: 'Monthly housing allowance in QAR' },
  { header: 'Food Allowance (QAR)', key: 'foodAllowance', width: 20, note: 'Monthly food allowance in QAR' },
  { header: 'Transport Allowance (QAR)', key: 'transportAllowance', width: 22, note: 'Monthly transport allowance in QAR' },
  { header: 'Overtime Allowance (QAR)', key: 'otAllowance', width: 22, note: 'Estimated or fixed overtime allowance in QAR' },
  { header: 'Other Allowance (QAR)', key: 'otherAllowance', width: 20, note: 'Other monthly allowances in QAR' },
  { header: 'Gross Salary (QAR)', key: 'grossSalary', width: 20, note: 'Auto-calculated if left blank' },
  { header: 'Nationality', key: 'nationality', width: 18, note: 'Country of citizenship (e.g. Qatari, Indian, Nepali, Filipino)' },
  { header: 'Visa Type', key: 'visaType', width: 18, note: 'Work Visa, Business Visa, Family Visa, GCC National' },
  { header: 'Visa Expiry (DD-MM-YYYY)', key: 'visaExpiry', width: 22, note: 'Date in DD-MM-YYYY format (e.g. 31-12-2027)' },
  { header: 'Work Permit Expiry (DD-MM-YYYY)', key: 'workPermitExpiry', width: 26, note: 'Date in DD-MM-YYYY format (e.g. 31-12-2027)' },
  { header: 'Sponsoring Entity', key: 'sponsor', width: 28, note: `Company sponsor (default: ${DEFAULT_COMPANY_NAME_EN})` },
  { header: 'Work Location', key: 'workLocation', width: 26, note: 'Worksite or office location in Qatar' },
  { header: 'Mobile Phone', key: 'phone', width: 20, note: 'Contact phone number' },
  { header: 'Email Address', key: 'email', width: 28, note: 'Corporate or personal email address' },
  { header: 'Bank Name', key: 'bankName', width: 28, note: 'WPS Salary Bank (e.g. Qatar National Bank (QNB), CBQ, Doha Bank)' },
  { header: 'IBAN (QA...)', key: 'iban', width: 28, note: 'Qatar IBAN number (29 characters starting with QA)' },
  { header: 'Status', key: 'status', width: 16, note: 'Active, Probation, On Leave, Inactive (default: Active)' },
  { header: 'System Access Role', key: 'role', width: 20, note: 'Employee, HR Admin, Finance/Payroll Officer, Project Manager, Project Engineer, Department Manager, Super Admin' },
  { header: 'Emergency Contact Name', key: 'emergencyName', width: 24, note: 'Emergency contact person' },
  { header: 'Emergency Contact Phone', key: 'emergencyPhone', width: 24, note: 'Emergency contact phone number' },
  { header: 'Billing Designation', key: 'billingDesignation', width: 26, note: 'Approved designation used for client billing (from designation master)' },
  { header: 'Client / Contractor', key: 'clientName', width: 28, note: 'Registered client or contractor name' },
  { header: 'Project / Site', key: 'siteName', width: 28, note: 'Project site under the selected client/contractor' },
  { header: 'Assignment Effective Date (DD-MM-YYYY)', key: 'assignmentEffectiveDate', width: 28, note: 'Effective date of current client/site assignment' },
  { header: 'Pay Type (Hourly/Monthly)', key: 'payType', width: 22, note: 'Hourly (default) or Monthly (office staff only)' },
  { header: 'Salary Hourly Rate (QAR)', key: 'salaryHourlyRate', width: 22, note: 'Hourly pay rate in QAR (confidential)' },
  { header: 'Hourly Rate Effective Date (DD-MM-YYYY)', key: 'salaryHourlyRateEffectiveDate', width: 30, note: 'Effective date for the hourly pay rate' }
];

export const SAMPLE_EMPLOYEES_DATA = [
  {
    'Employee No *': '1001',
    'Full Name *': 'AHMED MOHAMMED AL-KUWARI',
    'Date of Birth (DD-MM-YYYY)': '18-09-1989',
    'Qatar QID (11 Digits)': '28963400192',
    'QID Expiry (DD-MM-YYYY)': '31-12-2027',
    'Passport Number': 'QA9876543',
    'Passport Expiry (DD-MM-YYYY)': '15-05-2030',
    'Designation / Job Title *': 'PROJECT MANAGER',
    'Department *': 'Executive Management',
    'Category': 'Staff',
    'Project / Worksite': 'HQ Administration & Overhead',
    'Date of Joining (DD-MM-YYYY) *': '15-01-2023',
    'Contract Type': 'unlimited',
    'Basic Salary (QAR) *': 18000,
    'Housing Allowance (QAR)': 5000,
    'Food Allowance (QAR)': 1500,
    'Transport Allowance (QAR)': 1500,
    'Overtime Allowance (QAR)': 0,
    'Other Allowance (QAR)': 0,
    'Gross Salary (QAR)': 26000,
    'Nationality': 'Qatari',
    'Visa Type': 'GCC National',
    'Visa Expiry (DD-MM-YYYY)': '31-12-2030',
    'Work Permit Expiry (DD-MM-YYYY)': '31-12-2030',
    'Sponsoring Entity': DEFAULT_COMPANY_NAME_EN,
    'Work Location': 'Doha Head Office (West Bay)',
    'Mobile Phone': '+974 5512 3456',
    'Email Address': 'ahmed.alkuwari@anupomtrading.local',
    'Bank Name': 'Qatar National Bank (QNB)',
    'IBAN (QA...)': 'QA12QNBA0000000010011000',
    'Status': 'Active',
    'System Access Role': 'Project Manager',
    'Emergency Contact Name': 'Mohammed Al-Kuwari',
    'Emergency Contact Phone': '+974 5511 2233',
    'Billing Designation': 'PROJECT MANAGER',
    'Client / Contractor': '',
    'Project / Site': '',
    'Assignment Effective Date (DD-MM-YYYY)': '15-01-2023',
    'Pay Type (Hourly/Monthly)': 'Monthly',
    'Salary Hourly Rate (QAR)': '',
    'Hourly Rate Effective Date (DD-MM-YYYY)': ''
  },
  {
    'Employee No *': '1004',
    'Full Name *': 'ARJUN MENON',
    'Date of Birth (DD-MM-YYYY)': '24-08-1988',
    'Qatar QID (11 Digits)': '28835610928',
    'QID Expiry (DD-MM-YYYY)': '20-08-2027',
    'Passport Number': 'M4829104',
    'Passport Expiry (DD-MM-YYYY)': '10-11-2029',
    'Designation / Job Title *': 'SAFETY OFFICER',
    'Department *': 'Quality & Safety',
    'Category': 'Staff',
    'Project / Worksite': 'Lusail Commercial Tower Operations',
    'Date of Joining (DD-MM-YYYY) *': '10-04-2023',
    'Contract Type': 'unlimited',
    'Basic Salary (QAR) *': 5500,
    'Housing Allowance (QAR)': 1500,
    'Food Allowance (QAR)': 600,
    'Transport Allowance (QAR)': 600,
    'Overtime Allowance (QAR)': 0,
    'Other Allowance (QAR)': 300,
    'Gross Salary (QAR)': 8500,
    'Nationality': 'Indian',
    'Visa Type': 'Work Visa',
    'Visa Expiry (DD-MM-YYYY)': '20-08-2027',
    'Work Permit Expiry (DD-MM-YYYY)': '20-08-2027',
    'Sponsoring Entity': DEFAULT_COMPANY_NAME_EN,
    'Work Location': 'Lusail Commercial District',
    'Mobile Phone': '+974 6691 2244',
    'Email Address': 'arjun.menon@anupomtrading.local',
    'Bank Name': 'Commercial Bank of Qatar (CBQ)',
    'IBAN (QA...)': 'QA34CBQA0000000010041000',
    'Status': 'Active',
    'System Access Role': 'Employee',
    'Emergency Contact Name': 'Meera Menon',
    'Emergency Contact Phone': '+91 9847 123456',
    'Billing Designation': 'SAFETY OFFICER',
    'Client / Contractor': '',
    'Project / Site': '',
    'Assignment Effective Date (DD-MM-YYYY)': '10-04-2023',
    'Pay Type (Hourly/Monthly)': 'Monthly',
    'Salary Hourly Rate (QAR)': '',
    'Hourly Rate Effective Date (DD-MM-YYYY)': ''
  },
  {
    'Employee No *': '4012',
    'Full Name *': 'SANJAY THAPA',
    'Date of Birth (DD-MM-YYYY)': '29-08-1994',
    'Qatar QID (11 Digits)': '29452409812',
    'QID Expiry (DD-MM-YYYY)': '30-11-2026',
    'Passport Number': 'N8192041',
    'Passport Expiry (DD-MM-YYYY)': '14-09-2028',
    'Designation / Job Title *': 'FIREPROOFING APPLICATOR / MASON',
    'Department *': 'Site Operations',
    'Category': 'Labour',
    'Project / Worksite': 'Lusail Plaza Tower 3 (LPT-03)',
    'Date of Joining (DD-MM-YYYY) *': '01-08-2023',
    'Contract Type': 'unlimited',
    'Basic Salary (QAR) *': 1800,
    'Housing Allowance (QAR)': 600,
    'Food Allowance (QAR)': 400,
    'Transport Allowance (QAR)': 300,
    'Overtime Allowance (QAR)': 400,
    'Other Allowance (QAR)': 0,
    'Gross Salary (QAR)': 3500,
    'Nationality': 'Nepali',
    'Visa Type': 'Work Visa',
    'Visa Expiry (DD-MM-YYYY)': '30-11-2026',
    'Work Permit Expiry (DD-MM-YYYY)': '30-11-2026',
    'Sponsoring Entity': DEFAULT_COMPANY_NAME_EN,
    'Work Location': 'Lusail Marina Workfront',
    'Mobile Phone': '+974 7723 9988',
    'Email Address': '',
    'Bank Name': 'Doha Bank',
    'IBAN (QA...)': 'QA55DOHB0000000040121000',
    'Status': 'Active',
    'System Access Role': 'Employee',
    'Emergency Contact Name': 'Badri Chaudhary',
    'Emergency Contact Phone': '+977 9801 234567',
    'Billing Designation': 'MASON',
    'Client / Contractor': '',
    'Project / Site': '',
    'Assignment Effective Date (DD-MM-YYYY)': '01-08-2023',
    'Pay Type (Hourly/Monthly)': 'Hourly',
    'Salary Hourly Rate (QAR)': 12,
    'Hourly Rate Effective Date (DD-MM-YYYY)': '01-08-2023'
  }
];

export const INSTRUCTIONS_DATA = [
  { 'Section': 'Mandatory Fields', 'Guidelines & Requirements': 'Columns with (*) are strictly mandatory: Employee No, Full Name, Designation, Department, Date of Joining, and Basic Salary.' },
  { 'Section': 'Qatar WPS Compliance', 'Guidelines & Requirements': 'Basic Salary must be specified in numeric QAR. Gross Salary will be automatically calculated as (Basic + Housing + Food + Transport + OT + Other) if omitted.' },
  { 'Section': 'Qatar QID Requirements', 'Guidelines & Requirements': 'Qatar Civil IDs (QID) should be 11 numeric digits (e.g. 29063400192). The system checks expiration dates against Qatar Labour Law standards.' },
  { 'Section': 'Date Formatting (DD-MM-YYYY)', 'Guidelines & Requirements': 'Dates MUST be in DD-MM-YYYY format (e.g. 15-01-2023, 31-12-2027) or standard Excel date format.' },
  { 'Section': 'Employee Categories', 'Guidelines & Requirements': 'Accepted values: "Staff", "Labour", "Driver", "Executive". If left blank, category will be auto-assigned based on job designation.' },
  { 'Section': 'Status & Roles', 'Guidelines & Requirements': 'Status: "Active", "Probation", "On Leave", "Inactive". System Roles: "Employee", "HR Admin", "Finance/Payroll Officer", "Project Manager", "Project Engineer", "Department Manager", "Super Admin".' },
  { 'Section': 'Duplicate Prevention', 'Guidelines & Requirements': 'Employee numbers and QIDs must be unique. The import wizard will alert you to any conflicting duplicates before saving.' }
];

/**
 * Triggers instant browser download of an ExcelJS Workbook.
 */
function downloadWorkbook(workbook: ExcelJS.Workbook, filename: string): void {
  workbook.xlsx.writeBuffer().then(buffer => {
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  });
}

/**
 * Generates an Excel Workbook formatted with Template, Sample Data, and Instructions.
 */
export function generateEmployeeTemplateWorkbook(): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();

  // 1. Template Sheet (Empty with headers and 1 prompt row)
  const wsTemplate = wb.addWorksheet('Employee_Template');
  wsTemplate.columns = TEMPLATE_COLUMNS.map(c => ({ header: c.header, key: c.header, width: c.width }));
  const emptyRow: Record<string, string> = {};
  TEMPLATE_COLUMNS.forEach(c => {
    emptyRow[c.header] = '';
  });
  wsTemplate.addRow(emptyRow);

  // 2. Sample Data Sheet
  const wsSample = wb.addWorksheet('Sample_3_Employees');
  wsSample.columns = TEMPLATE_COLUMNS.map(c => ({ header: c.header, key: c.header, width: c.width }));
  SAMPLE_EMPLOYEES_DATA.forEach(row => {
    wsSample.addRow(row);
  });

  // 3. Instructions Sheet
  const wsInstructions = wb.addWorksheet('Import_Guidelines');
  wsInstructions.columns = [
    { header: 'Section', key: 'Section', width: 25 },
    { header: 'Guidelines & Requirements', key: 'Guidelines & Requirements', width: 90 }
  ];
  INSTRUCTIONS_DATA.forEach(row => {
    wsInstructions.addRow(row);
  });

  return wb;
}

/**
 * Triggers instant browser download of the Excel Template (.xlsx).
 */
export function downloadExcelTemplate(companyName?: string): void {
  const wb = generateEmployeeTemplateWorkbook();
  const slug = getCompanySlug(companyName || DEFAULT_COMPANY_NAME_EN);
  downloadWorkbook(wb, `${slug}_Employee_Import_Template.xlsx`);
}

export interface UserCredentialSheetRow {
  sno: number;
  accountType: 'Employee' | 'External User';
  empNo: string;
  name: string;
  department: string;
  designation: string;
  role: string;
  loginStatus: 'Enabled' | 'Suspended';
  username: string;
  password: string;
  email: string;
  qid: string;
  lastLogin: string;
}

export function buildAllUserCredentialRows(
  employees: Employee[],
  externalUsers: ExternalUser[] = []
): UserCredentialSheetRow[] {
  const sortedEmployees = [...(employees || [])].sort((a, b) =>
    String(a.empNo || a.name).localeCompare(String(b.empNo || b.name), undefined, { numeric: true })
  );
  const sortedExternal = [...(externalUsers || [])].sort((a, b) =>
    String(a.userCode || a.name).localeCompare(String(b.userCode || b.name), undefined, { numeric: true })
  );

  const empRows: UserCredentialSheetRow[] = sortedEmployees.map((e, idx) => ({
    sno: idx + 1,
    accountType: 'Employee',
    empNo: e.empNo || '',
    name: String(e.name || '').replace(/[\r\n]+/g, ' ').trim(),
    department: e.department || '',
    designation: e.designation || '',
    role: e.role || 'Employee',
    loginStatus: e.loginEnabled !== false ? 'Enabled' : 'Suspended',
    username: (e.username || e.empNo || '').trim().toLowerCase().replace(/^@/, ''),
    password: (e.loginPassword || (e.name ? generateEmployeePassword(e.name, e.empNo) : DEFAULT_EMPLOYEE_PASSWORD)).trim(),
    email: e.email || '',
    qid: e.qid || '',
    lastLogin: e.lastLoginAt ? formatDateToDDMMYYYY(e.lastLoginAt) : 'Never'
  }));

  const extRows: UserCredentialSheetRow[] = sortedExternal.map((u, idx) => ({
    sno: empRows.length + idx + 1,
    accountType: 'External User',
    empNo: u.userCode || `EXT-${idx + 1}`,
    name: String(u.name || '').replace(/[\r\n]+/g, ' ').trim(),
    department: u.organization || 'External Access',
    designation: u.designation || 'External User',
    role: u.role || 'Employee',
    loginStatus: u.loginEnabled !== false ? 'Enabled' : 'Suspended',
    username: (u.username || u.userCode || '').trim().toLowerCase().replace(/^@/, ''),
    password: (u.loginPassword || '(Set via Cloud / Password Reset)').trim(),
    email: u.email || u.authEmail || '',
    qid: '-',
    lastLogin: u.lastLoginAt ? formatDateToDDMMYYYY(u.lastLoginAt) : 'Never'
  }));

  return [...empRows, ...extRows];
}

/**
 * Generates and downloads a print-ready formatted Excel workbook (.xlsx)
 * containing all users' User IDs (Usernames) and Passwords with A4 Landscape print setup.
 */
export function exportAllUserCredentialsToExcel(
  rows: UserCredentialSheetRow[],
  options?: {
    companyName?: string;
    generatedBy?: string;
    filename?: string;
  }
): void {
  const wb = new ExcelJS.Workbook();
  wb.creator = options?.generatedBy || 'HR Administration';
  wb.created = new Date();

  const ws = wb.addWorksheet('All_User_Credentials', {
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.35,
        right: 0.35,
        top: 0.45,
        bottom: 0.45,
        header: 0.25,
        footer: 0.25
      },
      printTitlesRow: '1:4'
    },
    views: [{ state: 'frozen', ySplit: 4 }]
  });

  const companyTitle = options?.companyName || DEFAULT_COMPANY_NAME_EN;
  const generatedStamp = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  // Row 1: Company Banner
  ws.mergeCells('A1:J1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `${companyTitle} — MASTER USER LOGIN ID & PASSWORD REGISTER`;
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF8B1D24' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 28;

  // Row 2: Subtitle / Metadata
  ws.mergeCells('A2:J2');
  const metaCell = ws.getCell('A2');
  metaCell.value = `CONFIDENTIAL HR / IT PRINTABLE REGISTER  •  Total Accounts: ${rows.length}  •  Generated By: ${options?.generatedBy || 'HR Admin'}  •  Date: ${generatedStamp}`;
  metaCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF334155' } };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
  metaCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 20;

  // Row 3: Blank spacer
  ws.getRow(3).height = 8;

  // Columns configuration (applied without auto header row)
  ws.columns = [
    { key: 'sno', width: 7 },
    { key: 'empNo', width: 12 },
    { key: 'name', width: 32 },
    { key: 'department', width: 22 },
    { key: 'designation', width: 24 },
    { key: 'role', width: 22 },
    { key: 'accountType', width: 14 },
    { key: 'loginStatus', width: 12 },
    { key: 'username', width: 20 },
    { key: 'password', width: 22 }
  ];

  // Row 4: Column Headers
  const headerValues = [
    'S.No',
    'Emp ID',
    'Employee / User Name',
    'Department',
    'Designation',
    'System Role',
    'Account Type',
    'Access',
    'User ID (Username)',
    'Password'
  ];
  const headerRow = ws.getRow(4);
  headerRow.values = headerValues;
  headerRow.height = 24;
  headerRow.eachCell(cell => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF334155' } },
      bottom: { style: 'medium', color: { argb: 'FF8B1D24' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } }
    };
  });

  ws.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 4 + rows.length, column: 10 }
  };

  rows.forEach((rec, idx) => {
    const excelRow = ws.addRow({
      sno: idx + 1,
      empNo: rec.empNo,
      name: rec.name,
      department: rec.department || '-',
      designation: rec.designation || '-',
      role: rec.role || 'Employee',
      accountType: rec.accountType,
      loginStatus: rec.loginStatus,
      username: rec.username,
      password: rec.password
    });
    excelRow.height = 21;
    const isEven = idx % 2 === 1;
    const rowBg = isEven ? 'FFF8FAFC' : 'FFFFFFFF';

    excelRow.eachCell((cell, colNumber) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
      };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

      if (colNumber === 1) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF475569' } };
      } else if (colNumber === 2) {
        cell.font = { name: 'Consolas', size: 10, bold: true, color: { argb: 'FF92400E' } };
      } else if (colNumber === 3) {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      } else if (colNumber === 8) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: true,
          color: { argb: rec.loginStatus === 'Enabled' ? 'FF047857' : 'FFB91C1C' }
        };
      } else if (colNumber === 9) {
        cell.font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF0369A1' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F9FF' } };
      } else if (colNumber === 10) {
        cell.font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF065F46' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
      }
    });
  });

  const safeDate = new Date().toISOString().split('T')[0];
  const compSlug = getCompanySlug(companyTitle);
  downloadWorkbook(wb, options?.filename || `${compSlug}_All_Users_ID_Password_Sheet_${safeDate}.xlsx`);
}

/**
 * Triggers instant browser download of the CSV Template (.csv).
 */
export function downloadCSVTemplate(companyName?: string): void {
  const templateHeaders = TEMPLATE_COLUMNS.map(c => c.header);
  const sampleRows = SAMPLE_EMPLOYEES_DATA.map(row => {
    return templateHeaders.map(h => {
      const val = h === 'Sponsoring Entity' && companyName ? companyName : (row[h as keyof typeof row] ?? '');
      // Escape commas and quotes for CSV
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    }).join(',');
  });

  const csvContent = '\uFEFF' + [
    templateHeaders.map(h => `"${h.replace(/"/g, '""')}"`).join(','),
    ...sampleRows
  ].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  const compSlug = getCompanySlug(companyName || DEFAULT_COMPANY_NAME_EN);
  link.setAttribute('download', `${compSlug}_Employee_Import_Template.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Formats a date string (e.g. YYYY-MM-DD or ISO) into DD-MM-YYYY format.
 */
export function formatDateToDDMMYYYY(dateStr?: string): string {
  if (!dateStr) return '';
  const trimmed = String(dateStr).trim();
  if (!trimmed) return '';

  // If already in DD-MM-YYYY format
  if (/^\d{2}-\d{2}-\d{4}$/.test(trimmed)) {
    return trimmed;
  }

  // If in DD/MM/YYYY or DD.MM.YYYY
  if (/^\d{2}[/.]\d{2}[/.]\d{4}$/.test(trimmed)) {
    return trimmed.replace(/[/.]/g, '-');
  }

  // If in YYYY-MM-DD format
  const ymdMatch = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (ymdMatch) {
    const [, yyyy, mm, dd] = ymdMatch;
    return `${dd.padStart(2, '0')}-${mm.padStart(2, '0')}-${yyyy}`;
  }

  const d = new Date(trimmed);
  if (!isNaN(d.getTime())) {
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }

  return trimmed;
}

/**
 * Exports current employee roster to a formatted Excel file (.xlsx) with DD-MM-YYYY dates.
 */
export function exportEmployeesToExcel(employees: Employee[], filename?: string, includeSalaries: boolean = true, companyName?: string): void {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Employees_Master');
  const activeColumns = includeSalaries
    ? TEMPLATE_COLUMNS
    : TEMPLATE_COLUMNS.filter(c => !c.header.includes('(QAR)'));
  ws.columns = activeColumns.map(c => ({ header: c.header, key: c.header, width: c.width }));
  const resolvedCompanyName = companyName?.trim() || DEFAULT_COMPANY_NAME_EN;

  const exportData = employees.map(emp => {
    const baseRow: Record<string, any> = {
      'Employee No *': emp.empNo,
      'Full Name *': emp.name,
      'Date of Birth (DD-MM-YYYY)': formatDateToDDMMYYYY(emp.dob),
      'Qatar QID (11 Digits)': emp.qid || '',
      'QID Expiry (DD-MM-YYYY)': formatDateToDDMMYYYY(emp.qidExpiry),
      'Passport Number': emp.passportNo || '',
      'Passport Expiry (DD-MM-YYYY)': formatDateToDDMMYYYY(emp.passportExpiry),
      'Designation / Job Title *': emp.designation,
      'Department *': emp.department,
      'Category': emp.category || getEmployeeCategory(emp),
      'Project / Worksite': emp.project || '',
      'Date of Joining (DD-MM-YYYY) *': formatDateToDDMMYYYY(emp.doj),
      'Contract Type': emp.contractType || 'unlimited',
      'Nationality': emp.nationality || '',
      'Visa Type': emp.visaType || 'Work Visa',
      'Visa Expiry (DD-MM-YYYY)': formatDateToDDMMYYYY(emp.visaExpiry),
      'Work Permit Expiry (DD-MM-YYYY)': formatDateToDDMMYYYY(emp.workPermitExpiry),
      'Sponsoring Entity': emp.sponsor || resolvedCompanyName,
      'Work Location': emp.workLocation || '',
      'Mobile Phone': emp.phone || '',
      'Email Address': emp.email || '',
      'Bank Name': emp.bankName || '',
      'IBAN (QA...)': emp.iban || '',
      'Status': emp.status || 'Active',
      'System Access Role': emp.role || 'Employee',
      'Emergency Contact Name': emp.emergencyContact?.name || '',
      'Emergency Contact Phone': emp.emergencyContact?.phone || '',
      'Billing Designation': emp.billingDesignation || '',
      'Client / Contractor': emp.clientName || '',
      'Project / Site': emp.siteName || '',
      'Assignment Effective Date (DD-MM-YYYY)': formatDateToDDMMYYYY(emp.assignmentEffectiveDate),
      'Pay Type (Hourly/Monthly)': emp.payType || 'Hourly',
      'Hourly Rate Effective Date (DD-MM-YYYY)': formatDateToDDMMYYYY(emp.salaryHourlyRateEffectiveDate)
    };
    if (includeSalaries) {
      baseRow['Basic Salary (QAR) *'] = emp.basicSalary || 0;
      baseRow['Housing Allowance (QAR)'] = emp.housingAllowance || 0;
      baseRow['Food Allowance (QAR)'] = emp.foodAllowance || 0;
      baseRow['Transport Allowance (QAR)'] = emp.transportAllowance || 0;
      baseRow['Overtime Allowance (QAR)'] = emp.otAllowance || 0;
      baseRow['Other Allowance (QAR)'] = emp.otherAllowance || 0;
      baseRow['Gross Salary (QAR)'] = emp.grossSalary || (emp.basicSalary + (emp.housingAllowance || 0) + (emp.foodAllowance || 0) + (emp.transportAllowance || 0) + (emp.otAllowance || 0) + (emp.otherAllowance || 0));
      baseRow['Salary Hourly Rate (QAR)'] = emp.salaryHourlyRate ?? '';
    }
    return baseRow;
  });

  exportData.forEach(row => ws.addRow(row));

  const compSlug = getCompanySlug(resolvedCompanyName);
  const defaultFilename = `${compSlug}_Employees_Export_${formatDateToDDMMYYYY(new Date().toISOString().split('T')[0])}.xlsx`;
  downloadWorkbook(wb, filename || defaultFilename);
}

/**
 * Normalizes input date to standardized YYYY-MM-DD format for storage and date operations.
 * Supports DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY, YYYY-MM-DD, and Excel numeric serial numbers.
 */
export function normalizeDate(raw: any): string {
  if (!raw && raw !== 0) return '';
  
  if (typeof raw === 'number') {
    // Excel date serial number to JS Date
    // 25569 = Days between 1900-01-01 and 1970-01-01
    const date = new Date(Math.round((raw - 25569) * 86400 * 1000));
    if (!isNaN(date.getTime())) {
      const year = date.getUTCFullYear();
      const month = String(date.getUTCMonth() + 1).padStart(2, '0');
      const day = String(date.getUTCDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
  }

  const str = String(raw).trim();
  if (!str) return '';

  // 1. Check DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY (Primary requested format)
  // e.g. 31-12-2027, 05/08/2026, 1-1-2025
  const dmyMatch = str.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  // 2. Check YYYY-MM-DD (ISO format fallback)
  const ymdMatch = str.match(/^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})$/);
  if (ymdMatch) {
    const year = ymdMatch[1];
    const month = ymdMatch[2].padStart(2, '0');
    const day = ymdMatch[3].padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // 3. Fallback: JS Date parsing
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    const year = parsed.getFullYear();
    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    const day = String(parsed.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  return str;
}

function parseNumber(val: any, fallback = 0): number {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'number') return isNaN(val) ? fallback : val;
  const cleaned = String(val).replace(/[^0-9.-]/g, '');
  const num = parseFloat(cleaned);
  return isNaN(num) ? fallback : num;
}

/**
 * Parses an Excel or CSV file from user input.
 */
export async function parseEmployeeExcelFile(file: File): Promise<ParsedEmployeeResult> {
  const data = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(data);

  // Use first sheet or 'Employee_Template'
  const worksheet = workbook.getWorksheet('Employee_Template') || workbook.worksheets[0];
  if (!worksheet) {
    throw new Error('No valid sheet found in uploaded spreadsheet.');
  }

  // Convert to JSON with raw headers
  const rawRows: any[] = [];
  let headerRow: string[] = [];

  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const values = Array.isArray(row.values) ? row.values.slice(1) : [];
    if (rowNumber === 1) {
      headerRow = values.map(v => String(v ?? '').trim());
    } else {
      const rowObj: Record<string, any> = {};
      headerRow.forEach((h, colIdx) => {
        const cellVal = values[colIdx];
        if (cellVal !== undefined && cellVal !== null) {
          if (cellVal instanceof Date) {
            rowObj[h] = cellVal.toISOString().slice(0, 10);
          } else if (typeof cellVal === 'object' && cellVal && 'result' in cellVal) {
            rowObj[h] = (cellVal as any).result;
          } else if (typeof cellVal === 'object' && cellVal && 'text' in cellVal) {
            rowObj[h] = (cellVal as any).text;
          } else {
            rowObj[h] = cellVal;
          }
        } else {
          rowObj[h] = '';
        }
      });
      rawRows.push(rowObj);
    }
  });

  const validRows: EmployeeImportRow[] = [];
  const invalidRows: EmployeeImportRow[] = [];
  const allRows: EmployeeImportRow[] = [];

  const seenEmpNos = new Set<string>();

  rawRows.forEach((row, index) => {
    const rowNumber = index + 2; // Excel row (1-indexed + 1 for header)

    // Normalize keys
    const getVal = (...aliases: string[]): any => {
      for (const alias of aliases) {
        const lowerAlias = alias.toLowerCase().replace(/[^a-z0-9]/g, '');
        for (const key of Object.keys(row)) {
          const lowerKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (lowerKey === lowerAlias || lowerKey.includes(lowerAlias)) {
            if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') {
              return row[key];
            }
          }
        }
      }
      return '';
    };

    const empNo = String(getVal('Employee No', 'empNo', 'Employee ID', 'Emp No', 'Employee #', 'ID') || '').trim();
    const name = String(getVal('Full Name', 'name', 'Employee Name', 'Name', 'FullName') || '').trim().toUpperCase();
    const dob = normalizeDate(getVal('Date of Birth (DD-MM-YYYY)', 'Date of Birth (YYYY-MM-DD)', 'Date of Birth', 'DOB', 'dob', 'Birth Date', 'BirthDate'));
    const qid = String(getVal('Qatar QID', 'qid', 'Qatar ID', 'QID (11 Digits)', 'QID') || '').trim().replace(/[^0-9]/g, '');
    const qidExpiry = normalizeDate(getVal('QID Expiry (DD-MM-YYYY)', 'QID Expiry (YYYY-MM-DD)', 'QID Expiry', 'qidExpiry', 'QID Exp'));
    const passportNo = String(getVal('Passport Number', 'passportNo', 'Passport', 'Passport #') || '').trim().toUpperCase();
    const passportExpiry = normalizeDate(getVal('Passport Expiry (DD-MM-YYYY)', 'Passport Expiry (YYYY-MM-DD)', 'Passport Expiry', 'passportExpiry', 'Passport Exp'));
    const designation = String(getVal('Designation', 'designation', 'Job Title', 'Role Title', 'Position') || '').trim().toUpperCase();
    const department = String(getVal('Department', 'department', 'Dept') || '').trim();
    let category = String(getVal('Category', 'category', 'Employee Category') || '').trim() as EmployeeCategory;
    const project = String(getVal('Project', 'project', 'Worksite', 'Work Site', 'Location') || 'HQ Administration & Overhead').trim();
    const doj = normalizeDate(getVal('Date of Joining (DD-MM-YYYY)', 'Date of Joining (YYYY-MM-DD)', 'Date of Joining', 'doj', 'Joining Date', 'DOJ', 'Hire Date')) || new Date().toISOString().split('T')[0];
    const contractType = (String(getVal('Contract Type', 'contractType') || 'unlimited').toLowerCase().includes('limit') ? 'limited' : 'unlimited') as ContractType;
    
    // Salaries
    const basicSalary = parseNumber(getVal('Basic Salary', 'basicSalary', 'Basic'));
    const housingAllowance = parseNumber(getVal('Housing Allowance', 'housingAllowance', 'Housing'));
    const foodAllowance = parseNumber(getVal('Food Allowance', 'foodAllowance', 'Food'));
    const transportAllowance = parseNumber(getVal('Transport Allowance', 'transportAllowance', 'Transport'));
    const otAllowance = parseNumber(getVal('Overtime Allowance', 'otAllowance', 'Overtime', 'OT'));
    const otherAllowance = parseNumber(getVal('Other Allowance', 'otherAllowance', 'Other'));
    
    let grossSalary = parseNumber(getVal('Gross Salary', 'grossSalary', 'Gross', 'Total Salary'));
    if (grossSalary <= 0) {
      grossSalary = basicSalary + housingAllowance + foodAllowance + transportAllowance + otAllowance + otherAllowance;
    }

    const nationality = String(getVal('Nationality', 'nationality', 'Country') || 'Indian').trim();
    const visaType = (String(getVal('Visa Type', 'visaType') || 'Work Visa').trim()) as any;
    const visaExpiry = normalizeDate(getVal('Visa Expiry (DD-MM-YYYY)', 'Visa Expiry (YYYY-MM-DD)', 'Visa Expiry', 'visaExpiry'));
    const workPermitExpiry = normalizeDate(getVal('Work Permit Expiry (DD-MM-YYYY)', 'Work Permit Expiry (YYYY-MM-DD)', 'Work Permit Expiry', 'workPermitExpiry'));
    const sponsor = String(getVal('Sponsoring Entity', 'sponsor', 'Sponsor') || DEFAULT_COMPANY_NAME_EN).trim();
    const workLocation = String(getVal('Work Location', 'workLocation', 'Site Location') || 'Doha, Qatar').trim();
    const phone = String(getVal('Mobile Phone', 'phone', 'Mobile', 'Contact') || '').trim();
    const email = String(getVal('Email Address', 'email', 'Email') || '').trim();
    const rawBankName = String(getVal('Bank Name', 'bankName', 'Bank') || '').trim();
    const iban = String(getVal('IBAN', 'iban', 'Account') || '').trim();
    
    let statusRaw = String(getVal('Status', 'status') || 'Active').trim();
    let status: EmployeeStatus = 'Active';
    if (/probation/i.test(statusRaw)) status = 'Probation';
    else if (/leave/i.test(statusRaw)) status = 'On Leave';
    else if (/inactive|resigned|terminated/i.test(statusRaw)) status = 'Inactive';

    let roleRaw = String(getVal('System Access Role', 'role', 'Role') || 'Employee').trim();
    let role: UserRole = 'Employee';
    if (/super/i.test(roleRaw)) role = 'Super Admin';
    else if (/general manager|gm/i.test(roleRaw)) role = 'General Manager';
    else if (/hr/i.test(roleRaw)) role = 'HR Admin';
    else if (/finance|payroll/i.test(roleRaw)) role = 'Finance/Payroll Officer';
    else if (/project manager/i.test(roleRaw)) role = 'Project Manager';
    else if (/engineer/i.test(roleRaw)) role = 'Project Engineer';
    else if (/department manager|manager/i.test(roleRaw)) role = 'Department Manager';

    const emergencyName = String(getVal('Emergency Contact Name', 'emergencyName') || '').trim();
    const emergencyPhone = String(getVal('Emergency Contact Phone', 'emergencyPhone') || '').trim();

    const billingDesignation = String(getVal('Billing Designation', 'billingDesignation') || '').trim().toUpperCase();
    const clientName = String(getVal('Client / Contractor', 'Client', 'Contractor', 'clientName') || '').trim();
    const siteName = String(getVal('Project / Site', 'siteName') || '').trim();
    const assignmentEffectiveDate = normalizeDate(getVal('Assignment Effective Date (DD-MM-YYYY)', 'Assignment Effective Date', 'assignmentEffectiveDate'));
    const payTypeRaw = String(getVal('Pay Type (Hourly/Monthly)', 'Pay Type', 'payType') || 'Hourly').trim();
    const payType: 'Hourly' | 'Monthly' = /month/i.test(payTypeRaw) ? 'Monthly' : 'Hourly';
    const rawHourlyRate = getVal('Salary Hourly Rate (QAR)', 'Salary Hourly Rate', 'Hourly Rate', 'salaryHourlyRate');
    const salaryHourlyRate = rawHourlyRate !== '' ? Math.round(parseNumber(rawHourlyRate) * 100) / 100 : undefined;
    const salaryHourlyRateEffectiveDate = normalizeDate(getVal('Hourly Rate Effective Date (DD-MM-YYYY)', 'Hourly Rate Effective Date', 'salaryHourlyRateEffectiveDate'));

    // Auto-derive category if not specified or unrecognized
    if (!['Staff', 'Labour', 'Driver', 'Executive', 'Site Workers', 'HO Staff'].includes(category)) {
      category = getEmployeeCategory({ designation, department, basicSalary });
    }
    const isWorkerRow =
      category === 'Site Workers' ||
      category === 'Labour' ||
      category.toLowerCase().includes('worker');
    const bankName = rawBankName || (isWorkerRow ? 'Ipay' : 'Qatar National Bank (QNB)');

    const errors: string[] = [];
    const warnings: string[] = [];

    // Skip entirely empty row
    if (!empNo && !name && !designation && basicSalary === 0) {
      return;
    }

    // Validation checks
    if (!empNo) errors.push('Employee No is required');
    if (!name) errors.push('Full Name is required');
    if (!designation) errors.push('Designation is required');
    if (!department) errors.push('Department is required');
    if (basicSalary <= 0) errors.push('Basic Salary must be greater than 0 QAR (Qatar WPS requirement)');

    if (empNo && seenEmpNos.has(empNo)) {
      errors.push(`Duplicate Employee No "${empNo}" in spreadsheet`);
    } else if (empNo) {
      seenEmpNos.add(empNo);
    }

    if (qid && qid.length !== 11) {
      warnings.push(`QID "${qid}" is not 11 digits`);
    }

    if (iban && !iban.toUpperCase().startsWith('QA')) {
      warnings.push('Qatar IBAN should start with "QA"');
    }

    const employeeData: Omit<Employee, 'id'> = {
      empNo: empNo || `TEMP-${rowNumber}`,
      name: name || `Employee Row ${rowNumber}`,
      dob: dob || undefined,
      qid: qid || '00000000000',
      qidExpiry: qidExpiry || '2028-12-31',
      passportNo: passportNo || '',
      passportExpiry: passportExpiry || '',
      designation: designation || 'GENERAL STAFF',
      department: department || 'General Administration',
      category,
      project,
      doj,
      contractType,
      basicSalary,
      housingAllowance,
      foodAllowance,
      transportAllowance,
      otAllowance,
      otherAllowance,
      grossSalary,
      nationality,
      visaType,
      visaExpiry: visaExpiry || qidExpiry || '2028-12-31',
      workPermitExpiry: workPermitExpiry || qidExpiry || '2028-12-31',
      sponsor,
      workLocation,
      phone,
      email,
      bankName,
      iban,
      status,
      role,
      emergencyContact: emergencyName ? { name: emergencyName, phone: emergencyPhone, relation: 'Emergency Contact' } : undefined,
      maritalStatus: 'Single',
      dependents: 0,
      probationEndDate: '',
      leaveBalance: createDefaultLeaveBalance(),
      loginPassword: (name ? generateEmployeePassword(name, empNo) : DEFAULT_EMPLOYEE_PASSWORD),
      loginEnabled: true,
      billingDesignation: billingDesignation || undefined,
      clientName: clientName || undefined,
      siteName: siteName || undefined,
      assignmentEffectiveDate: assignmentEffectiveDate || undefined,
      payType,
      salaryHourlyRate: salaryHourlyRate && salaryHourlyRate > 0 ? salaryHourlyRate : undefined,
      salaryHourlyRateEffectiveDate: salaryHourlyRateEffectiveDate || undefined
    };

    const importRow: EmployeeImportRow = {
      rowNumber,
      data: employeeData,
      isValid: errors.length === 0,
      errors,
      warnings
    };

    allRows.push(importRow);
    if (importRow.isValid) {
      validRows.push(importRow);
    } else {
      invalidRows.push(importRow);
    }
  });

  const categories: Record<string, number> = {};
  let totalMonthlyGross = 0;
  validRows.forEach(r => {
    const cat = r.data.category || 'Staff';
    categories[cat] = (categories[cat] || 0) + 1;
    totalMonthlyGross += r.data.grossSalary;
  });

  return {
    fileName: file.name,
    totalRows: allRows.length,
    validRows,
    invalidRows,
    allRows,
    summary: {
      total: allRows.length,
      valid: validRows.length,
      invalid: invalidRows.length,
      withWarnings: allRows.filter(r => r.warnings.length > 0).length,
      categories,
      totalMonthlyGross
    }
  };
}
