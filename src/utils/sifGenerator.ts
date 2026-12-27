/**
 * Qatar Central Bank (QCB) / MADLSA Wages Protection System – Salary Information File (SIF)
 *
 * Generates a bank-ready SIF CSV per common QCB Circular layouts:
 *  - Two header lines (field titles + values)
 *  - One Employee Detail Record (EDR) per worker
 *  - Filename pattern: SIF_<EmployerEID>_<BANK>_YYYYMMDD_HHMM.csv
 *
 * Always cross-check the exact column order against your bank’s current WPS guide
 * before the first live upload.
 */

import {
  getQatarDateTimeParts,
  isValidQatarIBAN,
  isValidQatarQID,
  roundQAR,
  sanitizeCsvCell,
} from './qatarDateMoney';

export interface SifCompanyInfo {
  /** Employer Establishment ID / Computer Card Number (7–8 digits) */
  employerEID: string;
  /** Payer Establishment ID (usually same as employerEID) */
  payerEID?: string;
  /** Payer QID (optional; some banks require it) */
  payerQID?: string;
  /** Bank short name, e.g. QNB, CBQ, QIB, Doha (max 4 chars typically) */
  payerBankShortName: string;
  /** Payer IBAN (company salary account) */
  payerIBAN: string;
  /** Company display name (for logging only) */
  companyName?: string;
}

export interface SifEmployeeRecord {
  empNo: string;
  qid?: string | null;
  visaId?: string | null;
  name: string;
  /** Employee bank short name (e.g. QNB, CBQ). Required for WPS. */
  bankShortName?: string | null;
  iban?: string | null;
  /** Net salary to be paid this period (QAR) */
  netSalary: number;
  basicSalary: number;
  housingAllowance?: number;
  foodAllowance?: number;
  transportAllowance?: number;
  overtimeAllowance?: number; // OT amount in QAR
  /** Actual extra hours worked (defaults to 0 when omitted so QAR money is not duplicated as hours) */
  overtimeHours?: number;
  otherExtraIncome?: number;
  deductions?: number;
  /** Working days in the salary period (usually calendar days worked or contractual) */
  workingDays: number;
  /** Salary frequency: 1 = Monthly (default) */
  salaryFrequency?: 1 | 2 | 3; // 1=Monthly, 2=Weekly, 3=Daily (bank-specific)
  notes?: string;
}

export interface SifGenerationOptions {
  /** Salary year-month YYYYMM */
  salaryYearMonth: string;
  company: SifCompanyInfo;
  employees: SifEmployeeRecord[];
  /** Override file creation timestamp (defaults to now) */
  createdAt?: Date;
  /** SIF version – commonly "1" or "01" */
  sifVersion?: string;
}

export interface SifValidationIssue {
  level: 'error' | 'warning';
  code: string;
  message: string;
  empNo?: string;
}

export interface SifGenerationResult {
  csvContent: string;
  fileName: string;
  totalSalaries: number;
  recordCount: number;
  issues: SifValidationIssue[];
  isValidForUpload: boolean;
}

export function validateIban(iban?: string | null): boolean {
  return isValidQatarIBAN(iban);
}

export function validateQid(qid?: string | null): boolean {
  return isValidQatarQID(qid);
}

const QATAR_BANK_SHORT_CODES: Array<[RegExp, string]> = [
  [/\bQNB\b|QATAR\s+NATIONAL/i, 'QNB'],
  [/\bCBQ\b|COMMERCIAL\s+BANK/i, 'CBQ'],
  [/\bQIIB\b|QATAR\s+INTERNATIONAL\s+ISLAMIC/i, 'QIIB'],
  [/\bQIB\b|QATAR\s+ISLAMIC/i, 'QIB'],
  [/\bDOHA\b|\bDHB\b/i, 'DOHA'],
  [/\bMARQ\b|MASRAF\s+AL\s*RAYAN|AL\s*RAYAN/i, 'MARQ'],
  [/\bABQ\b|AHLI\s+BANK/i, 'ABQ'],
  [/\bDUKH\b|DUKHAN|BARWA/i, 'DUKH'],
  [/\bKCB\b|KHALIJI/i, 'KCB'],
  [/\bARAB\b|ARAB\s+BANK/i, 'ARAB'],
  [/\bHSBC\b/i, 'HSBC'],
  [/\bSCB\b|STANDARD\s+CHARTERED/i, 'SCB'],
  [/\bMASHREQ\b/i, 'MSHQ'],
];

export function resolveBankShortName(bankNameOrCode?: string | null): string {
  const raw = String(bankNameOrCode || '').trim();
  if (!raw) return '';
  for (const [pattern, code] of QATAR_BANK_SHORT_CODES) {
    if (pattern.test(raw)) return code;
  }
  const cleaned = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return cleaned.slice(0, 4);
}

/**
 * Build a bank-valid SIF CSV string and suggested filename.
 */
export function generateSifFile(options: SifGenerationOptions): SifGenerationResult {
  const {
    salaryYearMonth,
    company,
    employees,
    createdAt = new Date(),
    sifVersion = '1',
  } = options;

  const issues: SifValidationIssue[] = [];
  const employerEID = String(company.employerEID || '').replace(/\D/g, '').slice(0, 8);
  const payerEID = String(company.payerEID || employerEID).replace(/\D/g, '').slice(0, 8);
  const payerBank = (company.payerBankShortName || 'QNB').toUpperCase().slice(0, 4);
  const payerIBAN = (company.payerIBAN || '').replace(/\s+/g, '').toUpperCase();

  if (!employerEID || employerEID.length < 7) {
    issues.push({ level: 'error', code: 'EID', message: 'Employer EID (CR / Computer Card number) must be 7–8 digits.' });
  }
  if (!validateIban(payerIBAN)) {
    issues.push({ level: 'error', code: 'PAYER_IBAN', message: 'Payer IBAN is missing or not a valid Qatar IBAN (QA…).' });
  }

  const qatarDt = getQatarDateTimeParts(createdAt);
  const fileDate = `${qatarDt.yyyy}${qatarDt.mm}${qatarDt.dd}`;
  const fileTime = `${qatarDt.hh}${qatarDt.mi}`;

  // Filter / prepare EDR rows
  const edrRows: string[] = [];
  let totalSalaries = 0;
  let seq = 0;

  for (const emp of employees) {
    const rawNet = Number(emp.netSalary) || 0;
    const net = roundQAR(rawNet);
    if (net < 0) {
      issues.push({
        level: 'error',
        code: 'NEGATIVE_NET',
        message: `Negative Net Salary (${net.toFixed(2)} QAR) for employee ${emp.empNo} is rejected by QCB WPS.`,
        empNo: emp.empNo,
      });
    } else if (net === 0) {
      issues.push({
        level: 'warning',
        code: 'ZERO_NET',
        message: `Net Salary is QAR 0.00 for employee ${emp.empNo}; verify unpaid/settlement status before WPS upload.`,
        empNo: emp.empNo,
      });
    }

    seq += 1;
    totalSalaries += Math.max(0, net);

    const qid = (emp.qid || '').toString().trim();
    const visa = (emp.visaId || '').toString().trim();
    if (!qid && !visa) {
      issues.push({
        level: 'error',
        code: 'NO_ID',
        message: `Neither QID nor Visa ID present for employee ${emp.empNo}.`,
        empNo: emp.empNo,
      });
    } else if (qid && !validateQid(qid)) {
      issues.push({
        level: 'warning',
        code: 'QID_FORMAT',
        message: `QID for ${emp.empNo} is not 11 digits.`,
        empNo: emp.empNo,
      });
    }

    const empIban = (emp.iban || '').replace(/\s+/g, '').toUpperCase();
    if (!empIban) {
      issues.push({
        level: 'warning',
        code: 'MISSING_EMP_IBAN',
        message: `IBAN missing for ${emp.empNo}.`,
        empNo: emp.empNo,
      });
    } else if (!validateIban(empIban)) {
      issues.push({
        level: 'warning',
        code: 'EMP_IBAN',
        message: `IBAN for ${emp.empNo} fails Qatar ISO 7064 Mod-97 checksum or format.`,
        empNo: emp.empNo,
      });
    }

    const bankShort = resolveBankShortName(emp.bankShortName) || payerBank;
    if (!bankShort) {
      issues.push({
        level: 'warning',
        code: 'BANK',
        message: `No bank short name for ${emp.empNo}; using payer bank.`,
        empNo: emp.empNo,
      });
    }

    const workingDays = Math.max(0, Math.min(31, Number(emp.workingDays) || 0));
    const frequency = emp.salaryFrequency ?? 1;
    const basic = roundQAR(Math.max(0, Number(emp.basicSalary) || 0));
    const housing = roundQAR(Math.max(0, Number(emp.housingAllowance) || 0));
    const food = roundQAR(Math.max(0, Number(emp.foodAllowance) || 0));
    const transport = roundQAR(Math.max(0, Number(emp.transportAllowance) || 0));
    const ot = roundQAR(Math.max(0, Number(emp.overtimeAllowance) || 0));
    const extraHours = roundQAR(Math.max(0, Number(emp.overtimeHours) || 0));
    const extra = roundQAR(Math.max(0, Number(emp.otherExtraIncome) || 0));
    const ded = roundQAR(Math.max(0, Number(emp.deductions) || 0));
    const safeNotes = emp.notes ? sanitizeCsvCell(emp.notes, true) : '';

    const row = [
      String(seq).padStart(6, '0'),
      qid || '',
      visa ? sanitizeCsvCell(visa) : '',
      sanitizeCsvCell(emp.name || '', true),
      bankShort,
      empIban,
      String(frequency),
      String(workingDays),
      net.toFixed(2),
      basic.toFixed(2),
      extraHours.toFixed(2),
      extra.toFixed(2),
      ded.toFixed(2),
      housing.toFixed(2),
      food.toFixed(2),
      transport.toFixed(2),
      ot.toFixed(2),
      safeNotes,
    ].join(',');

    edrRows.push(row);
  }

  const recordCount = edrRows.length;
  totalSalaries = roundQAR(totalSalaries);

  // Header titles (line 1) + values (line 2)
  const headerTitles = [
    'Employer EID',
    'File Creation Date',
    'File Creation Time',
    'Payer EID',
    'Payer QID',
    'Payer Bank Short Name',
    'Payer IBAN',
    'Salary Year and Month',
    'Total Salaries',
    'Total Records',
    'SIF Version',
  ].join(',');

  const headerValues = [
    employerEID,
    fileDate,
    fileTime,
    payerEID,
    company.payerQID || '',
    payerBank,
    payerIBAN,
    salaryYearMonth,
    totalSalaries.toFixed(2),
    String(recordCount),
    sifVersion,
  ].join(',');

  // Optional EDR column header row (some banks accept it; others prefer pure data after header values)
  const edrHeader = [
    'Record Sequence',
    'Employee QID',
    'Employee Visa ID',
    'Employee Name',
    'Employee Bank Short Name',
    'Employee Account',
    'Salary Frequency',
    'Number of Working Days',
    'Net Salary',
    'Basic Salary',
    'Extra Hours',
    'Extra Income',
    'Deductions',
    'Housing Allowance',
    'Food Allowance',
    'Transportation Allowance',
    'Overtime Allowance',
    'Notes',
  ].join(',');

  const csvContent = [headerTitles, headerValues, edrHeader, ...edrRows].join('\r\n') + '\r\n';

  const fileName = `SIF_${employerEID || '00000000'}_${payerBank}_${fileDate}_${fileTime}.csv`;

  const hasErrors = issues.some((i) => i.level === 'error');
  return {
    csvContent,
    fileName,
    totalSalaries,
    recordCount,
    issues,
    isValidForUpload: !hasErrors && recordCount > 0,
  };
}
