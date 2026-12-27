import { Employee, PayrollAdjustmentRecord } from '../types';
import { calculateProratedFixedOt } from './overtimeCalculator';

/**
 * Standard RFC 4180 CSV parser supporting:
 * - Multi-line quoted cells (embedded \r\n or \n)
 * - Escaped double quotes ("")
 * - Trailing/leading whitespace trimming
 * - Byte Order Mark (BOM) stripping
 */
export function parseRFC4180Csv(text: string): string[][] {
  if (!text) return [];

  // Strip BOM if present
  const cleanText = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [''];
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const char = cleanText[i];
    const nextChar = cleanText[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentRow[currentRow.length - 1] += '"';
        i++; // skip next quote
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      currentRow.push('');
    } else if ((char === '\r' || char === '\n') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++; // skip \n
      }
      // If row has at least one non-empty value or multiple cells, commit it
      if (currentRow.length > 1 || currentRow[0].trim() !== '') {
        rows.push(currentRow.map(c => c.trim().replace(/[\r\n]+/g, ' ')));
      }
      currentRow = [''];
    } else {
      currentRow[currentRow.length - 1] += char;
    }
  }

  if (currentRow.length > 1 || (currentRow.length === 1 && currentRow[0].trim() !== '')) {
    rows.push(currentRow.map(c => c.trim().replace(/[\r\n]+/g, ' ')));
  }

  return rows;
}

export interface ParsedMonthlyOtRow {
  empNo: string;
  qid: string;
  empName: string;
  department: string;
  project: string;
  matchedEmp?: Employee;
  basicSalary: number;
  hourlyRate: number; // Base hourly rate: (Basic / CalendarDays / 8)
  csvHourlyRate?: number; // Hourly wage as stated in CSV file (if provided)
  normalOtHours: number; // 1.25x statutory rate (Art 74)
  normalOtAmount: number;
  specialOtHours: number; // 1.50x statutory rate (Friday & Public Holidays - Art 75)
  specialOtAmount: number;
  ramadanOtHours: number; // 1.25x reduced schedule
  ramadanOtAmount: number;
  totalOtHours: number; // Sum of worked overtime hours
  workedOtAmount: number; // Pure worked overtime earnings: Normal OT + Special OT + Ramadan OT (or Direct Override)
  fixedOtAllowance: number; // Contractual fixed OT
  fixedOtEarned: number; // Prorated fixed OT allowance
  totalOtAmount: number; // Combined total for Payroll ledger (fixedOtEarned + workedOtAmount)
  notes: string;
  hasWorkedOt: boolean; // True if employee has > 0 OT hours or direct override
  status: 'Matched' | 'Employee Not Found';
}

export interface MonthlyOtParseResult {
  rows: ParsedMonthlyOtRow[];
  totalRows: number;
  matchedCount: number;
  unmatchedCount: number;
  rowsWithWorkedOtCount: number;
  totalNormalOtHours: number;
  totalSpecialOtHours: number;
  totalRamadanOtHours: number;
  totalOtHours: number;
  totalNormalOtAmount: number;
  totalSpecialOtAmount: number;
  totalRamadanOtAmount: number;
  totalWorkedOtAmount: number; // Actual overtime earned from hours
  totalFixedOtEarned: number;
  totalCombinedOtAmount: number;
}

/**
 * Parses Monthly Overtime CSV data with full Qatar Labour Law compliance.
 * Accurate calculations:
 * - Basic Hourly Rate = (Basic Salary / Calendar Days in Month / 8)
 * - Normal OT (Art. 74) = Hourly Rate * 1.25 * Normal OT Hours
 * - Friday/Holiday OT (Art. 75) = Hourly Rate * 1.50 * Friday OT Hours
 * - Ramadan OT = Hourly Rate * 1.25 * Ramadan OT Hours
 * - Pure Worked Overtime = Normal OT + Friday OT + Ramadan OT (or Direct Override)
 * - Total Payroll OT = Prorated Fixed OT Allowance + Pure Worked Overtime
 */
export function parseMonthlyOvertimeCsvData(
  content: string,
  totalCalDays: number,
  employees: Employee[],
  existingAdjustments: Record<string, PayrollAdjustmentRecord>,
  selectedMonth: string,
  selectedYear: number
): MonthlyOtParseResult {
  const rawRows = parseRFC4180Csv(content);
  if (rawRows.length === 0) {
    return {
      rows: [],
      totalRows: 0,
      matchedCount: 0,
      unmatchedCount: 0,
      rowsWithWorkedOtCount: 0,
      totalNormalOtHours: 0,
      totalSpecialOtHours: 0,
      totalRamadanOtHours: 0,
      totalOtHours: 0,
      totalNormalOtAmount: 0,
      totalSpecialOtAmount: 0,
      totalRamadanOtAmount: 0,
      totalWorkedOtAmount: 0,
      totalFixedOtEarned: 0,
      totalCombinedOtAmount: 0
    };
  }

  const firstRow = rawRows[0] || [];
  const firstRowJoined = firstRow.join(' ').toLowerCase();

  const hasHeader =
    firstRowJoined.includes('emp') ||
    firstRowJoined.includes('qid') ||
    firstRowJoined.includes('name') ||
    firstRowJoined.includes('ot') ||
    firstRowJoined.includes('overtime') ||
    firstRowJoined.includes('hours') ||
    firstRowJoined.includes('basic');

  const headerCols = hasHeader
    ? firstRow.map(c => c.trim().toLowerCase())
    : [];

  const findColIdx = (patterns: string[], fallbackIdx: number): number => {
    if (!hasHeader) return fallbackIdx;
    const idx = headerCols.findIndex(h => patterns.some(p => h.includes(p)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const empNoIdx = findColIdx(['emp no', 'employee id', 'empid', 'emp_id', 'emp code', 'code', 'emp'], 0);
  const qidIdx = findColIdx(['qid', 'qatar id', 'civil id'], 1);
  const nameIdx = findColIdx(['employee name', 'emp name', 'name', 'full name'], 2);
  const deptIdx = findColIdx(['department', 'dept'], 3);
  const projIdx = findColIdx(['project', 'site', 'location'], 4);
  const basicIdx = findColIdx(['basic salary', 'basic wage', 'basic'], 5);
  const hourlyIdx = findColIdx(['hourly basic wage', 'hourly wage', 'hourly rate', 'hourly'], 6);
  const normOtIdx = findColIdx(['normal ot hours', 'normal ot', 'standard ot', 'regular ot', '1.25', '125%'], 7);
  const friOtIdx = findColIdx(['holiday & friday', 'friday ot', 'holiday ot', 'special ot', 'friday', 'holiday', '1.50', '150%'], 8);
  const ramOtIdx = findColIdx(['ramadan ot', 'ramadan', 'fasting'], 9);
  const directAmtIdx = findColIdx(['direct ot amount override', 'direct ot', 'amount override', 'ot amount override', 'override'], 10);
  const notesIdx = findColIdx(['site / project remarks', 'remarks', 'remark', 'note', 'notes', 'comments'], 11);

  const startRowIdx = hasHeader ? 1 : 0;
  const parsedRows: ParsedMonthlyOtRow[] = [];

  const calDays = Math.max(1, totalCalDays || 30);

  for (let i = startRowIdx; i < rawRows.length; i++) {
    const cols = rawRows[i];
    if (cols.length === 0 || cols.every(c => !c.trim())) continue;

    const rawEmpNo = (cols[empNoIdx] || '').trim();
    const rawQid = (cols[qidIdx] || '').trim().replace(/\D/g, '');
    const rawName = (cols[nameIdx] || '').trim().replace(/\s+/g, ' ');

    // Match employee
    const matchedEmp = employees.find(e => {
      if (rawEmpNo && (e.empNo.trim().toLowerCase() === rawEmpNo.toLowerCase() || e.id.toLowerCase() === rawEmpNo.toLowerCase())) {
        return true;
      }
      if (rawQid && e.qid && e.qid.trim().replace(/\D/g, '') === rawQid) {
        return true;
      }
      if (rawName && e.name.toLowerCase().replace(/\s+/g, ' ') === rawName.toLowerCase()) {
        return true;
      }
      return false;
    });

    const basic = matchedEmp ? matchedEmp.basicSalary : (parseFloat(cols[basicIdx]) || 0);
    const statutoryHourlyRate = calDays > 0 ? (basic / calDays / 8) : 0;
    const csvHourlyRate = hourlyIdx >= 0 ? (parseFloat(cols[hourlyIdx]) || 0) : undefined;

    const normalOtHours = normOtIdx >= 0 ? (parseFloat(cols[normOtIdx]) || 0) : 0;
    const specialOtHours = friOtIdx >= 0 ? (parseFloat(cols[friOtIdx]) || 0) : 0;
    const ramadanOtHours = ramOtIdx >= 0 ? (parseFloat(cols[ramOtIdx]) || 0) : 0;
    const directAmountOverride = directAmtIdx >= 0 ? (parseFloat(cols[directAmtIdx]) || 0) : 0;
    const notes = notesIdx >= 0 ? (cols[notesIdx] || '').trim() : '';

    // Calculate exact statutory amounts:
    // Art 74: Normal OT = Hourly Wage * 1.25 * normalOtHours
    const normalOtAmount = Math.round(statutoryHourlyRate * 1.25 * normalOtHours * 100) / 100;
    // Art 75: Friday / Holiday OT = Hourly Wage * 1.50 * specialOtHours
    const specialOtAmount = Math.round(statutoryHourlyRate * 1.50 * specialOtHours * 100) / 100;
    // Ramadan OT = Hourly Wage * 1.25 * ramadanOtHours
    const ramadanOtAmount = Math.round(statutoryHourlyRate * 1.25 * ramadanOtHours * 100) / 100;

    // Pure worked overtime earned from site hours
    const calculatedWorkedOt = Math.round((normalOtAmount + specialOtAmount + ramadanOtAmount) * 100) / 100;
    const effectiveWorkedOt = directAmountOverride > 0 ? directAmountOverride : calculatedWorkedOt;

    // Fixed contractual OT allowance
    const fixedOtAllowance = matchedEmp ? (matchedEmp.otAllowance || 0) : 0;

    // Get existing absence deduction impact on fixed OT
    const key = `${selectedMonth}_${selectedYear}_${matchedEmp?.id}`;
    const existingAdj = existingAdjustments[key];
    const unpaidDays = existingAdj?.unpaidDays || 0;
    const gpExpiryDays = existingAdj?.gpExpiryDays || 0;
    const sickLeaveDays = existingAdj?.sickLeaveDays || 0;

    const { fixedOtEarned } = calculateProratedFixedOt(
      fixedOtAllowance,
      calDays,
      unpaidDays,
      gpExpiryDays,
      sickLeaveDays
    );

    // Total Combined Overtime for Payroll Ledger
    const totalCombinedOt = Math.round((fixedOtEarned + effectiveWorkedOt) * 100) / 100;
    const totalOtHours = normalOtHours + specialOtHours + ramadanOtHours;
    const hasWorkedOt = totalOtHours > 0 || directAmountOverride > 0;

    parsedRows.push({
      empNo: matchedEmp ? matchedEmp.empNo : (rawEmpNo || 'N/A'),
      qid: matchedEmp ? (matchedEmp.qid || '') : (rawQid || ''),
      empName: matchedEmp ? matchedEmp.name : (rawName || 'Unknown'),
      department: matchedEmp?.department || cols[deptIdx] || 'Site Operations',
      project: matchedEmp?.project || cols[projIdx] || 'General',
      matchedEmp,
      basicSalary: basic,
      hourlyRate: statutoryHourlyRate,
      csvHourlyRate,
      normalOtHours,
      normalOtAmount,
      specialOtHours,
      specialOtAmount,
      ramadanOtHours,
      ramadanOtAmount,
      totalOtHours,
      workedOtAmount: effectiveWorkedOt,
      fixedOtAllowance,
      fixedOtEarned,
      totalOtAmount: totalCombinedOt,
      notes,
      hasWorkedOt,
      status: matchedEmp ? 'Matched' : 'Employee Not Found'
    });
  }

  // Summary aggregates
  const matchedCount = parsedRows.filter(r => r.matchedEmp).length;
  const unmatchedCount = parsedRows.length - matchedCount;
  const rowsWithWorkedOt = parsedRows.filter(r => r.hasWorkedOt);
  const rowsWithWorkedOtCount = rowsWithWorkedOt.length;

  const totalNormalOtHours = Math.round(parsedRows.reduce((acc, r) => acc + r.normalOtHours, 0) * 10) / 10;
  const totalSpecialOtHours = Math.round(parsedRows.reduce((acc, r) => acc + r.specialOtHours, 0) * 10) / 10;
  const totalRamadanOtHours = Math.round(parsedRows.reduce((acc, r) => acc + r.ramadanOtHours, 0) * 10) / 10;
  const totalOtHours = Math.round((totalNormalOtHours + totalSpecialOtHours + totalRamadanOtHours) * 10) / 10;

  const totalNormalOtAmount = Math.round(parsedRows.reduce((acc, r) => acc + r.normalOtAmount, 0) * 100) / 100;
  const totalSpecialOtAmount = Math.round(parsedRows.reduce((acc, r) => acc + r.specialOtAmount, 0) * 100) / 100;
  const totalRamadanOtAmount = Math.round(parsedRows.reduce((acc, r) => acc + r.ramadanOtAmount, 0) * 100) / 100;
  const totalWorkedOtAmount = Math.round(parsedRows.reduce((acc, r) => acc + r.workedOtAmount, 0) * 100) / 100;
  const totalFixedOtEarned = Math.round(parsedRows.reduce((acc, r) => acc + r.fixedOtEarned, 0) * 100) / 100;
  const totalCombinedOtAmount = Math.round((totalWorkedOtAmount + totalFixedOtEarned) * 100) / 100;

  return {
    rows: parsedRows,
    totalRows: parsedRows.length,
    matchedCount,
    unmatchedCount,
    rowsWithWorkedOtCount,
    totalNormalOtHours,
    totalSpecialOtHours,
    totalRamadanOtHours,
    totalOtHours,
    totalNormalOtAmount,
    totalSpecialOtAmount,
    totalRamadanOtAmount,
    totalWorkedOtAmount,
    totalFixedOtEarned,
    totalCombinedOtAmount
  };
}
