import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import { Employee, CompanyProfile, PayrollAdjustmentRecord, MonthlyPayrollApproval } from '../types';
import { calculateNormalOtAmount, calculateSpecialOtAmount } from './overtimeCalculator';
import { computeAllPayrollDeductions } from './payrollCalculator';
import { COMPANY_LOGO_URL, COMPANY_LOGO_DATA_URL } from '../components/CompanyLogo';
import { getEmployeePayrollHead, PayrollHead, PAYROLL_HEAD_DETAILS } from './categoryUtils';
import {
  DEFAULT_COMPANY_NAME_EN,
  DEFAULT_COMPANY_NAME_AR,
  getCompanySlug,
  translateCompanyNameToArabic,
} from './companyBrandSync';

function resolvePayrollLogoDataUrl(company?: CompanyProfile): { dataUrl: string; format: 'PNG' | 'JPEG'; base64?: string; extension?: 'png' | 'jpeg' } {
  const candidates = [company?.logo, company?.logoUrl, COMPANY_LOGO_DATA_URL];
  for (const candidate of candidates) {
    if (candidate && typeof candidate === 'string') {
      const match = candidate.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
      if (match) {
        const extRaw = match[1].toLowerCase();
        const isPng = extRaw === 'png' || extRaw === 'webp';
        return {
          dataUrl: candidate,
          format: isPng ? 'PNG' : 'JPEG',
          base64: match[2],
          extension: isPng ? 'png' : 'jpeg'
        };
      }
    }
  }
  const fallbackMatch = COMPANY_LOGO_DATA_URL.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
  return {
    dataUrl: COMPANY_LOGO_DATA_URL,
    format: 'PNG',
    base64: fallbackMatch ? fallbackMatch[2] : undefined,
    extension: 'png'
  };
}

function resolvePayrollLogoForImg(company?: CompanyProfile): string {
  return company?.logo || company?.logoUrl || COMPANY_LOGO_DATA_URL || COMPANY_LOGO_URL;
}

export const parseMonthIndex = (monthName: string | number): number => {
  if (typeof monthName === 'number') {
    if (monthName >= 1 && monthName <= 12) return monthName - 1;
    if (monthName >= 0 && monthName <= 11) return monthName;
    return 7;
  }
  if (!monthName) return 7;
  const str = String(monthName).trim().toLowerCase();
  const num = parseInt(str, 10);
  if (!isNaN(num) && num >= 1 && num <= 12 && String(num) === str.replace(/^0+/, '')) {
    return num - 1;
  }
  const monthNames = [
    'january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december'
  ];
  const shortNames = [
    'jan', 'feb', 'mar', 'apr', 'may', 'jun',
    'jul', 'aug', 'sep', 'oct', 'nov', 'dec'
  ];
  let idx = monthNames.findIndex(m => str.startsWith(m) || str === m);
  if (idx === -1) {
    idx = shortNames.findIndex(m => str.startsWith(m) || str === m);
  }
  if (idx === -1) {
    idx = monthNames.findIndex(m => str.includes(m));
  }
  return idx !== -1 ? idx : 7;
};

export const getDaysInMonth = (monthName: string | number, year: number): number => {
  const monthIndex = parseMonthIndex(monthName);
  return new Date(year, monthIndex + 1, 0).getDate();
};


/** Convert 1-based column index to Excel column letter (1 -> A, 27 -> AA) */
export function excelColLetter(colIndex: number): string {
  let n = colIndex;
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}


export interface ProcessedPayrollExportRow {
  emp: Employee;
  adj: PayrollAdjustmentRecord;
  fixedAllowances?: number;
  allowances: number;
  deductions: number;
  netPay: number;
  periodMonth?: string;
  periodYear?: number;
  periodLabel?: string;
  monthsCount?: number;
}

export type PayrollReportGroupBy =
  | 'payrollHead'
  | 'project'
  | 'department'
  | 'employee'
  | 'period'
  | 'category'
  | 'workLocation'
  | 'wpsBank'
  | 'none';

export type PayrollAggregationMode = 'itemized' | 'consolidated';

export interface PayrollColumnDefinition {
  id: string;
  label: string;
  category: 'employee' | 'contract' | 'earnings' | 'deductions' | 'summary';
  defaultSelected: boolean;
  widthPdf: number; // proportional width
  widthExcel: number; // characters
  align: 'left' | 'center' | 'right';
  getValue: (row: ProcessedPayrollExportRow, index: number, month: string, year: number) => string | number;
  isNumeric?: boolean;
}

export const ALL_PAYROLL_COLUMNS: PayrollColumnDefinition[] = [
  // 1. Employee Identification
  {
    id: 'sno',
    label: 'S.No',
    category: 'employee',
    defaultSelected: true,
    widthPdf: 8,
    widthExcel: 6,
    align: 'center',
    getValue: (_r, idx) => idx + 1,
    isNumeric: true
  },
  {
    id: 'period',
    label: 'Pay Period',
    category: 'employee',
    defaultSelected: false,
    widthPdf: 14,
    widthExcel: 14,
    align: 'center',
    getValue: (r, _idx, month, year) =>
      r.periodLabel ||
      (r.periodMonth && r.periodYear
        ? `${String(r.periodMonth).slice(0, 3)} ${r.periodYear}`
        : `${String(month).slice(0, 3)} ${year}`)
  },
  {
    id: 'empNo',
    label: 'Emp ID',
    category: 'employee',
    defaultSelected: true,
    widthPdf: 11,
    widthExcel: 11,
    align: 'left',
    getValue: (r) => r.emp.empNo
  },
  {
    id: 'name',
    label: 'Employee Name',
    category: 'employee',
    defaultSelected: true,
    widthPdf: 28,
    widthExcel: 26,
    align: 'left',
    getValue: (r) => r.emp.name
  },
  {
    id: 'qid',
    label: 'Qatar ID (QID)',
    category: 'employee',
    defaultSelected: true,
    widthPdf: 19,
    widthExcel: 16,
    align: 'center',
    getValue: (r) => r.emp.qid || '—'
  },
  {
    id: 'designation',
    label: 'Designation',
    category: 'employee',
    defaultSelected: true,
    widthPdf: 22,
    widthExcel: 20,
    align: 'left',
    getValue: (r) => r.emp.designation || '—'
  },
  {
    id: 'department',
    label: 'Dept / Project',
    category: 'employee',
    defaultSelected: true,
    widthPdf: 16,
    widthExcel: 22,
    align: 'left',
    getValue: (r) => r.emp.project || r.emp.department || '—'
  },
  {
    id: 'project',
    label: 'Project',
    category: 'employee',
    defaultSelected: false,
    widthPdf: 18,
    widthExcel: 22,
    align: 'left',
    getValue: (r) => r.emp.project?.trim() || 'Unassigned'
  },
  {
    id: 'exactDepartment',
    label: 'Department',
    category: 'employee',
    defaultSelected: false,
    widthPdf: 16,
    widthExcel: 18,
    align: 'left',
    getValue: (r) => r.emp.department?.trim() || 'Unassigned'
  },
  {
    id: 'workLocation',
    label: 'Work Location',
    category: 'employee',
    defaultSelected: false,
    widthPdf: 16,
    widthExcel: 18,
    align: 'left',
    getValue: (r) => r.emp.workLocation?.trim() || '—'
  },
  {
    id: 'category',
    label: 'Category',
    category: 'employee',
    defaultSelected: false,
    widthPdf: 14,
    widthExcel: 12,
    align: 'center',
    getValue: (r) => r.emp.category || 'Worker'
  },
  {
    id: 'doj',
    label: 'Joining Date',
    category: 'employee',
    defaultSelected: false,
    widthPdf: 15,
    widthExcel: 13,
    align: 'center',
    getValue: (r) => r.emp.doj || '—'
  },
  {
    id: 'payrollHead',
    label: 'Payroll Head',
    category: 'employee',
    defaultSelected: false,
    widthPdf: 15,
    widthExcel: 12,
    align: 'center',
    getValue: (r) => getEmployeePayrollHead(r.emp)
  },
  {
    id: 'bankName',
    label: 'Bank Name',
    category: 'employee',
    defaultSelected: false,
    widthPdf: 16,
    widthExcel: 14,
    align: 'left',
    getValue: (r) => {
      if (r.emp.bankName && r.emp.bankName.trim()) return r.emp.bankName.trim();
      const isWorker = getEmployeePayrollHead(r.emp) === 'Site Workers' || (r.emp.category || '').toLowerCase().includes('worker');
      return isWorker ? 'Ipay' : 'Qatar National Bank';
    }
  },
  {
    id: 'iban',
    label: 'IBAN Number',
    category: 'employee',
    defaultSelected: false,
    widthPdf: 25,
    widthExcel: 28,
    align: 'left',
    getValue: (r) => r.emp.iban || '—'
  },

  // 2. Part A: Monthly Salary Structure / Contract Components (Fixed)
  {
    id: 'contractBasic',
    label: 'Basic Salary',
    category: 'contract',
    defaultSelected: true,
    widthPdf: 13,
    widthExcel: 14,
    align: 'right',
    getValue: (r) => r.adj.contractualBasicSalary ?? r.adj.basicSalary ?? r.emp.basicSalary ?? 0,
    isNumeric: true
  },
  {
    id: 'contractHousing',
    label: 'Housing Allow.',
    category: 'contract',
    defaultSelected: true,
    widthPdf: 12,
    widthExcel: 14,
    align: 'right',
    getValue: (r) => r.adj.housingAllowance !== undefined ? r.adj.housingAllowance : (r.emp.housingAllowance || 0),
    isNumeric: true
  },
  {
    id: 'contractFood',
    label: 'Food Allow.',
    category: 'contract',
    defaultSelected: true,
    widthPdf: 11,
    widthExcel: 13,
    align: 'right',
    getValue: (r) => r.adj.foodAllowance !== undefined ? r.adj.foodAllowance : (r.emp.foodAllowance || 0),
    isNumeric: true
  },
  {
    id: 'contractTransport',
    label: 'Transport Allow.',
    category: 'contract',
    defaultSelected: true,
    widthPdf: 11,
    widthExcel: 14,
    align: 'right',
    getValue: (r) => r.adj.transportAllowance !== undefined ? r.adj.transportAllowance : (r.emp.transportAllowance || 0),
    isNumeric: true
  },
  {
    id: 'contractOther',
    label: 'Other Allow.',
    category: 'contract',
    defaultSelected: true,
    widthPdf: 12,
    widthExcel: 13,
    align: 'right',
    getValue: (r) => (r.adj.contractualOtherAllowance !== undefined ? r.adj.contractualOtherAllowance : (r.adj.otherAllowance !== undefined ? r.adj.otherAllowance : (r.emp.otherAllowance || 0))),
    isNumeric: true
  },
  {
    id: 'contractFixedOt',
    label: 'Fixed OT',
    category: 'contract',
    defaultSelected: true,
    widthPdf: 11,
    widthExcel: 13,
    align: 'right',
    getValue: (r) => (r.adj.fixedOtAllowance !== undefined ? r.adj.fixedOtAllowance : (r.emp.otAllowance || 0)),
    isNumeric: true
  },
  {
    id: 'contractTotal',
    label: 'Total Contract',
    category: 'contract',
    defaultSelected: true,
    widthPdf: 13.5,
    widthExcel: 15,
    align: 'right',
    getValue: (r) => {
      const basic = r.adj.contractualBasicSalary ?? r.adj.basicSalary ?? r.emp.basicSalary ?? 0;
      const h = r.adj.housingAllowance !== undefined ? r.adj.housingAllowance : (r.emp.housingAllowance || 0);
      const f = r.adj.foodAllowance !== undefined ? r.adj.foodAllowance : (r.emp.foodAllowance || 0);
      const t = r.adj.transportAllowance !== undefined ? r.adj.transportAllowance : (r.emp.transportAllowance || 0);
      const o = r.adj.contractualOtherAllowance !== undefined ? r.adj.contractualOtherAllowance : (r.adj.otherAllowance !== undefined ? r.adj.otherAllowance : (r.emp.otherAllowance || 0));
      const ot = r.adj.fixedOtAllowance !== undefined ? r.adj.fixedOtAllowance : (r.emp.otAllowance || 0);
      return basic + h + f + t + o + ot;
    },
    isNumeric: true
  },

  // 3. Part B: Attendance & Actual Monthly Earnings Breakdown
  {
    id: 'calendarDays',
    label: 'Cal Days',
    category: 'earnings',
    defaultSelected: true,
    widthPdf: 8,
    widthExcel: 9,
    align: 'center',
    getValue: (r, _idx, month, year) => (r.adj as any)?.totalCalendarDays || getDaysInMonth(r.periodMonth || month, r.periodYear || year),
    isNumeric: true
  },
  {
    id: 'daysPresent',
    label: 'Present',
    category: 'earnings',
    defaultSelected: true,
    widthPdf: 8,
    widthExcel: 9,
    align: 'center',
    getValue: (r, _idx, month, year) => {
      if (r.adj.daysPresent !== undefined && r.adj.daysPresent !== null) return r.adj.daysPresent;
      const calDays = (r.adj as any)?.totalCalendarDays || getDaysInMonth(r.periodMonth || month, r.periodYear || year);
      return Math.max(0, calDays - (r.adj.unpaidDays || 0));
    },
    isNumeric: true
  },
  {
    id: 'unpaidDays',
    label: 'Unpaid Days',
    category: 'earnings',
    defaultSelected: true,
    widthPdf: 8,
    widthExcel: 11,
    align: 'center',
    getValue: (r) => r.adj.unpaidDays || 0,
    isNumeric: true
  },
  {
    id: 'earnedBasic',
    label: 'Earned Basic',
    category: 'earnings',
    defaultSelected: true,
    widthPdf: 13,
    widthExcel: 14,
    align: 'right',
    getValue: (r) => {
      if (r.adj.earnedBasicSalary !== undefined && r.adj.earnedBasicSalary !== null) {
        return r.adj.earnedBasicSalary;
      }
      const basic = r.adj.basicSalary ?? r.emp.basicSalary ?? 0;
      const unpaidDed = r.adj.unpaidDeduction || 0;
      return Math.max(0, basic - unpaidDed);
    },
    isNumeric: true
  },
  {
    id: 'leaveSalary',
    label: 'Leave Salary',
    category: 'earnings',
    defaultSelected: true,
    widthPdf: 12,
    widthExcel: 14,
    align: 'right',
    getValue: (r) => (r.adj as any)?.leaveSalaryAmount || 0,
    isNumeric: true
  },
  {
    id: 'earnedFixedOt',
    label: 'Fixed OT',
    category: 'earnings',
    defaultSelected: true,
    widthPdf: 11,
    widthExcel: 13,
    align: 'right',
    getValue: (r) => (r.adj.fixedOtEarned !== undefined ? r.adj.fixedOtEarned : (r.adj.fixedOtAllowance || r.emp.otAllowance || 0)),
    isNumeric: true
  },
  {
    id: 'normalOtHours',
    label: 'Normal OT Hrs',
    category: 'earnings',
    defaultSelected: true,
    widthPdf: 9,
    widthExcel: 12,
    align: 'center',
    getValue: (r) => (r.adj.normalOtHours !== undefined ? r.adj.normalOtHours : (r.adj.otHoursNormal || 0)),
    isNumeric: true
  },
  {
    id: 'normalOtAmount',
    label: 'Normal OT Pay',
    category: 'earnings',
    defaultSelected: true,
    widthPdf: 12,
    widthExcel: 14,
    align: 'right',
    getValue: (r) => {
      const basic = r.adj.basicSalary || r.emp.basicSalary || 0;
      const hrs = r.adj.normalOtHours !== undefined ? r.adj.normalOtHours : (r.adj.otHoursNormal || 0);
      return r.adj.normalOtAmount !== undefined ? r.adj.normalOtAmount : calculateNormalOtAmount(basic, hrs, 30);
    },
    isNumeric: true
  },
  {
    id: 'specialOtHours',
    label: 'Friday OT Hrs',
    category: 'earnings',
    defaultSelected: true,
    widthPdf: 9,
    widthExcel: 12,
    align: 'center',
    getValue: (r) => (r.adj.specialOtHours !== undefined ? r.adj.specialOtHours : (r.adj.otHoursSpecial || 0)),
    isNumeric: true
  },
  {
    id: 'specialOtAmount',
    label: 'Friday OT Pay',
    category: 'earnings',
    defaultSelected: true,
    widthPdf: 12,
    widthExcel: 14,
    align: 'right',
    getValue: (r) => {
      const basic = r.adj.basicSalary || r.emp.basicSalary || 0;
      const hrs = r.adj.specialOtHours !== undefined ? r.adj.specialOtHours : (r.adj.otHoursSpecial || 0);
      return r.adj.specialOtAmount !== undefined ? r.adj.specialOtAmount : calculateSpecialOtAmount(basic, hrs, 30);
    },
    isNumeric: true
  },
  {
    id: 'arrearsAmount',
    label: 'Arrears / Bonus',
    category: 'earnings',
    defaultSelected: true,
    widthPdf: 12,
    widthExcel: 14,
    align: 'right',
    getValue: (r) => r.adj.arrearsAmount || 0,
    isNumeric: true
  },
  {
    id: 'grossEarnings',
    label: 'Gross Earned',
    category: 'earnings',
    defaultSelected: true,
    widthPdf: 13.5,
    widthExcel: 16,
    align: 'right',
    getValue: (r) => r.adj.grossEarnings || 0,
    isNumeric: true
  },

  // 4. Part C: Monthly Deductions & Net Pay
  {
    id: 'unpaidDeduction',
    label: 'Unpaid Ded.',
    category: 'deductions',
    defaultSelected: true,
    widthPdf: 12,
    widthExcel: 14,
    align: 'right',
    getValue: (r) => r.adj.unpaidDeduction || 0,
    isNumeric: true
  },
  {
    id: 'advanceRecovery',
    label: 'Advance Rec.',
    category: 'deductions',
    defaultSelected: true,
    widthPdf: 12,
    widthExcel: 14,
    align: 'right',
    getValue: (r) => r.adj.salaryAdvanceRecovery || 0,
    isNumeric: true
  },
  {
    id: 'loanRecovery',
    label: 'Loan Recovery',
    category: 'deductions',
    defaultSelected: true,
    widthPdf: 12,
    widthExcel: 14,
    align: 'right',
    getValue: (r) => r.adj.loanRecovery || 0,
    isNumeric: true
  },
  {
    id: 'penaltyOther',
    label: 'Penalty / Other',
    category: 'deductions',
    defaultSelected: true,
    widthPdf: 12,
    widthExcel: 14,
    align: 'right',
    getValue: (r) => (r.adj.penaltyDeduction || 0) + (r.adj.otherDeduction || 0) + (r.adj.gpExpiryAllowanceDeduction || 0) + (r.adj.slAllowanceDeduction || 0),
    isNumeric: true
  },
  {
    id: 'otherAllowanceDeduction',
    label: 'Other Allow. Ded.',
    category: 'deductions',
    defaultSelected: false,
    widthPdf: 11,
    widthExcel: 14,
    align: 'right',
    getValue: (r) => {
      if (r.adj.otherAllowanceDeduction !== undefined) return Math.max(0, r.adj.otherAllowanceDeduction);
      const cOther = r.adj.contractualOtherAllowance ?? r.adj.otherAllowance ?? r.emp.otherAllowance ?? 0;
      const eOther = r.adj.otherAllowanceEarned ?? r.adj.otherAllowance ?? 0;
      return Math.max(0, Math.round((cOther - eOther) * 100) / 100);
    },
    isNumeric: true
  },
  {
    id: 'fixedOtDeduction',
    label: 'Fixed OT Ded.',
    category: 'deductions',
    defaultSelected: false,
    widthPdf: 11,
    widthExcel: 14,
    align: 'right',
    getValue: (r) => {
      if (r.adj.fixedOtDeduction !== undefined) return Math.max(0, r.adj.fixedOtDeduction);
      const baseOt = r.adj.fixedOtAllowance ?? r.emp.otAllowance ?? 0;
      const earnedOt = r.adj.fixedOtEarned ?? baseOt;
      return Math.max(0, Math.round((baseOt - earnedOt) * 100) / 100);
    },
    isNumeric: true
  },
  {
    id: 'totalDeductions',
    label: 'Total Deductions',
    category: 'deductions',
    defaultSelected: true,
    widthPdf: 13,
    widthExcel: 16,
    align: 'right',
    getValue: (r) => computeAllPayrollDeductions(r.adj),
    isNumeric: true
  },
  {
    id: 'netSalary',
    label: 'Net Payable',
    category: 'summary',
    defaultSelected: true,
    widthPdf: 14.5,
    widthExcel: 18,
    align: 'right',
    getValue: (r) => r.netPay,
    isNumeric: true
  },
  {
    id: 'wpsStatus',
    label: 'WPS Routing',
    category: 'summary',
    defaultSelected: false,
    widthPdf: 14,
    widthExcel: 15,
    align: 'center',
    getValue: (r) => (r.emp.iban ? 'WPS Direct' : 'Cash Disbursal')
  },
  {
    id: 'remarks',
    label: 'Notes & Remarks',
    category: 'summary',
    defaultSelected: false,
    widthPdf: 18,
    widthExcel: 24,
    align: 'left',
    getValue: (r) => r.adj.deductionNotes || (r.adj.unpaidDays ? `${r.adj.unpaidDays}d unpaid` : 'Verified')
  }
];

export interface CustomPayrollExportOptions {
  selectedColumnIds: string[];
  departmentFilter?: string;
  categoryFilter?: string;
  includeSignatures?: boolean;
  includeWpsFooter?: boolean;
  landscapeOrientation?: boolean;
  groupBy?: PayrollReportGroupBy;
  periodTitle?: string;
  periodRangeText?: string;
  filterSummary?: string;
  aggregationMode?: PayrollAggregationMode;
  fileSlug?: string;
}

/**
 * Filter columns based on options
 */
export function getActiveColumns(selectedIds: string[]): PayrollColumnDefinition[] {
  const selectedSet = new Set(selectedIds);
  return ALL_PAYROLL_COLUMNS.filter(c => selectedSet.has(c.id));
}

export interface PayrollHeadGroup {
  head: PayrollHead;
  title: string;
  records: ProcessedPayrollExportRow[];
  totals: Record<string, number>;
  employeeCount: number;
}

export interface PayrollReportGroup {
  key: string;
  title: string;
  accent: 'purple' | 'sky' | 'amber' | 'blue' | 'emerald' | 'slate';
  records: ProcessedPayrollExportRow[];
  totals: Record<string, number>;
  employeeCount: number;
  uniqueEmployeeCount: number;
}

export function computeGroupNumericTotals(
  groupRecords: ProcessedPayrollExportRow[],
  activeCols: PayrollColumnDefinition[],
  month: string,
  year: number
): Record<string, number> {
  const totals: Record<string, number> = {};
  activeCols.forEach(col => {
    if (col.isNumeric && col.id !== 'sno') {
      totals[col.id] = groupRecords.reduce((sum, r, idx) => {
        const val = col.getValue(r, idx, r.periodMonth || month, r.periodYear || year);
        return sum + (typeof val === 'number' ? val : 0);
      }, 0);
    }
  });
  return totals;
}

export interface MonthlySubBucket {
  periodKey: string;
  month: string;
  year: number;
  sortOrder: number;
  label: string;
  records: ProcessedPayrollExportRow[];
  totals: Record<string, number>;
  employeeCount: number;
  uniqueEmployeeCount: number;
}

export function partitionRecordsByMonth(
  records: ProcessedPayrollExportRow[],
  activeCols: PayrollColumnDefinition[],
  fallbackMonth: string,
  fallbackYear: number
): MonthlySubBucket[] {
  if (!records || records.length === 0) return [];
  const bucketMap = new Map<
    string,
    { month: string; year: number; sortOrder: number; label: string; records: ProcessedPayrollExportRow[] }
  >();

  records.forEach(r => {
    const rMonth = r.periodMonth || r.adj?.month || fallbackMonth;
    const rYear = Number(r.periodYear || r.adj?.year || fallbackYear);
    const mIdx = parseMonthIndex(rMonth);
    const key = `${rYear}-${String(mIdx + 1).padStart(2, '0')}`;
    const existing = bucketMap.get(key);
    if (existing) {
      existing.records.push(r);
    } else {
      bucketMap.set(key, {
        month: rMonth,
        year: rYear,
        sortOrder: rYear * 12 + mIdx,
        label: `${String(rMonth).slice(0, 3).toUpperCase()} ${rYear}`,
        records: [r]
      });
    }
  });

  return Array.from(bucketMap.entries())
    .sort((a, b) => a[1].sortOrder - b[1].sortOrder)
    .map(([periodKey, b]) => ({
      periodKey,
      month: b.month,
      year: b.year,
      sortOrder: b.sortOrder,
      label: b.label,
      records: b.records,
      totals: computeGroupNumericTotals(b.records, activeCols, b.month, b.year),
      employeeCount: b.records.length,
      uniqueEmployeeCount: new Set(b.records.map(r => r.emp.id)).size
    }));
}

export function groupRecordsForPayrollReport(
  records: ProcessedPayrollExportRow[],
  activeCols: PayrollColumnDefinition[],
  groupBy: PayrollReportGroupBy,
  month: string,
  year: number
): PayrollReportGroup[] {
  if (groupBy === 'none') {
    const uniqueCount = new Set(records.map(r => r.emp.id)).size;
    return [
      {
        key: 'all',
        title: 'COMPLETE WORKFORCE REGISTER',
        accent: 'blue',
        records,
        totals: computeGroupNumericTotals(records, activeCols, month, year),
        employeeCount: records.length,
        uniqueEmployeeCount: uniqueCount
      }
    ];
  }

  if (groupBy === 'payrollHead') {
    const heads: Array<{ head: PayrollHead; title: string; accent: 'purple' | 'sky' | 'amber' }> = [
      { head: 'HO Staff', title: 'HO STAFF (HEAD OFFICE & MANAGEMENT)', accent: 'purple' },
      { head: 'Site Staff', title: 'SITE STAFF (ENGINEERS, FOREMEN & TECHNICAL)', accent: 'sky' },
      { head: 'Site Workers', title: 'SITE WORKERS (SITE OPERATIVES & LABOUR)', accent: 'amber' }
    ];
    return heads
      .map(h => {
        const headRecords = records.filter(r => getEmployeePayrollHead(r.emp) === h.head);
        return {
          key: h.head,
          title: h.title,
          accent: h.accent,
          records: headRecords,
          totals: computeGroupNumericTotals(headRecords, activeCols, month, year),
          employeeCount: headRecords.length,
          uniqueEmployeeCount: new Set(headRecords.map(r => r.emp.id)).size
        };
      })
      .filter(g => g.employeeCount > 0);
  }

  const bucketMap = new Map<string, { title: string; sortKey: string | number; records: ProcessedPayrollExportRow[] }>();

  records.forEach(r => {
    let key = '';
    let title = '';
    let sortKey: string | number = '';
    const rMonth = r.periodMonth || month;
    const rYear = r.periodYear || year;

    switch (groupBy) {
      case 'project': {
        const val = r.emp.project?.trim() || 'Unassigned Project';
        key = val;
        title = `PROJECT: ${val.toUpperCase()}`;
        sortKey = val === 'Unassigned Project' ? 'zzzz_' + val : val.toLowerCase();
        break;
      }
      case 'department': {
        const val = r.emp.department?.trim() || 'Unassigned Department';
        key = val;
        title = `DEPARTMENT: ${val.toUpperCase()}`;
        sortKey = val === 'Unassigned Department' ? 'zzzz_' + val : val.toLowerCase();
        break;
      }
      case 'employee': {
        key = r.emp.id;
        title = `${r.emp.empNo} — ${r.emp.name.toUpperCase()}${r.emp.designation ? ` (${r.emp.designation})` : ''}`;
        sortKey = `${r.emp.empNo}_${r.emp.name}`.toLowerCase();
        break;
      }
      case 'period': {
        const mIdx = parseMonthIndex(rMonth);
        key = `${rYear}-${String(mIdx + 1).padStart(2, '0')}`;
        title = `PAY PERIOD: ${rMonth.toUpperCase()} ${rYear}`;
        sortKey = rYear * 100 + mIdx;
        break;
      }
      case 'category': {
        const val = r.emp.category?.trim() || getEmployeePayrollHead(r.emp);
        key = val;
        title = `CATEGORY: ${val.toUpperCase()}`;
        sortKey = val.toLowerCase();
        break;
      }
      case 'workLocation': {
        const val = r.emp.workLocation?.trim() || 'Unassigned Location';
        key = val;
        title = `WORK LOCATION: ${val.toUpperCase()}`;
        sortKey = val === 'Unassigned Location' ? 'zzzz_' + val : val.toLowerCase();
        break;
      }
      case 'wpsBank': {
        const bankLabel = r.emp.iban
          ? (r.emp.bankName?.trim() || 'WPS Direct Bank')
          : 'Cash Disbursal (No IBAN)';
        key = bankLabel;
        title = r.emp.iban ? `WPS BANK: ${bankLabel.toUpperCase()}` : 'CASH DISBURSAL (NO IBAN)';
        sortKey = r.emp.iban ? bankLabel.toLowerCase() : 'zzzz_cash';
        break;
      }
    }

    const existing = bucketMap.get(key);
    if (existing) {
      existing.records.push(r);
    } else {
      bucketMap.set(key, { title, sortKey, records: [r] });
    }
  });

  const sortedEntries = Array.from(bucketMap.entries()).sort((a, b) => {
    const ka = a[1].sortKey;
    const kb = b[1].sortKey;
    if (typeof ka === 'number' && typeof kb === 'number') return ka - kb;
    return String(ka).localeCompare(String(kb), undefined, { numeric: true });
  });

  const accents: Array<'blue' | 'sky' | 'emerald' | 'purple' | 'amber'> = ['blue', 'sky', 'emerald', 'purple', 'amber'];

  return sortedEntries.map(([key, bucket], idx) => ({
    key,
    title: bucket.title,
    accent: accents[idx % accents.length],
    records: bucket.records,
    totals: computeGroupNumericTotals(bucket.records, activeCols, month, year),
    employeeCount: bucket.records.length,
    uniqueEmployeeCount: new Set(bucket.records.map(r => r.emp.id)).size
  }));
}

/**
 * Groups processed payroll rows into separate heads: HO Staff, Site Staff, and Site Workers
 * and calculates sub-totals for each head.
 */
export function groupRecordsByPayrollHead(
  records: ProcessedPayrollExportRow[],
  activeCols: PayrollColumnDefinition[],
  month: string,
  year: number
): PayrollHeadGroup[] {
  const heads: PayrollHead[] = ['HO Staff', 'Site Staff', 'Site Workers'];
  const titles: Record<string, string> = {
    'HO Staff': 'HO STAFF (HEAD OFFICE & MANAGEMENT)',
    'Site Staff': 'SITE STAFF (ENGINEERS, FOREMEN & TECHNICAL)',
    'Site Workers': 'SITE WORKERS (SITE OPERATIVES & LABOUR)',
    HO: 'HO STAFF (HEAD OFFICE & MANAGEMENT)',
    Staff: 'SITE STAFF (ENGINEERS, FOREMEN & TECHNICAL)',
    Worker: 'SITE WORKERS (SITE OPERATIVES & LABOUR)'
  };

  return heads.map(head => {
    const headRecords = records.filter(r => getEmployeePayrollHead(r.emp) === head);
    const totals = computeGroupNumericTotals(headRecords, activeCols, month, year);

    return {
      head,
      title: titles[head] || head,
      records: headRecords,
      totals,
      employeeCount: headRecords.length
    };
  }).filter(g => g.employeeCount > 0);
}

/**
 * Export Custom Monthly Master Payroll Statement to Excel (.xlsx) with HO, Staff & Worker separate heads and sub-totals
 * Formatted with the exact color palette, corporate styling, typography, and structure as the PDF Payroll Report.
 */
export async function exportCustomMonthlyPayrollToExcel(
  records: ProcessedPayrollExportRow[],
  company: CompanyProfile,
  month: string,
  year: number,
  selectedColumnIds: string[],
  options?: Partial<CustomPayrollExportOptions>
): Promise<void> {
  const activeCols = getActiveColumns(selectedColumnIds);
  if (activeCols.length === 0) return;

  const groupBy: PayrollReportGroupBy = options?.groupBy || 'payrollHead';
  const includeSignatures = options?.includeSignatures !== false;
  const includeWpsFooter = options?.includeWpsFooter !== false;
  const periodTitle = options?.periodTitle || `${month.toUpperCase()} ${year}`;
  const uniqueStaffCount = new Set(records.map(r => r.emp.id)).size;
  const countDisplay =
    records.length !== uniqueStaffCount
      ? `${records.length} Entries (${uniqueStaffCount} Staff)`
      : `${records.length} Staff`;

  const workbook = new ExcelJS.Workbook();
  const companyDisplay = company.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const companySlug = getCompanySlug(companyDisplay);
  workbook.creator = `${companyDisplay} HRMIS`;
  workbook.lastModifiedBy = `${companyDisplay} HRMIS`;
  workbook.created = new Date();
  workbook.modified = new Date();

  const safeMonth = month.slice(0, 3);
  const rawSheetName = (options?.fileSlug || `${safeMonth}_${year}_Master_Payroll`).replace(/[\\/?*[\]:]/g, '_');
  const sheetName = rawSheetName.slice(0, 31) || 'Payroll_Report';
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

  const totalCols = activeCols.length;
  const numDays = getDaysInMonth(month, year);
  const periodRangeText =
    options?.periodRangeText || `01 ${month.slice(0, 3)} ${year} – ${numDays} ${month.slice(0, 3)} ${year}`;

  // Group records according to selected grouping dimension
  const reportGroups = groupRecordsForPayrollReport(records, activeCols, groupBy, month, year);

  // Grand numeric totals map & financial stats
  const grandTotals: Record<string, number> = {};
  activeCols.forEach(c => {
    if (c.isNumeric && c.id !== 'sno') {
      grandTotals[c.id] = 0;
    }
  });

  let totalBasic = 0;
  let totalGross = 0;
  let totalDeductions = 0;
  let totalNet = 0;

  records.forEach(r => {
    totalBasic += Number(r.adj.contractualBasicSalary ?? r.adj.basicSalary ?? r.emp.basicSalary ?? 0);
    totalGross += Number(r.adj.grossEarnings ?? 0);
    totalDeductions += computeAllPayrollDeductions(r.adj);
    totalNet += Number(r.netPay ?? r.adj.netSalary ?? 0);
  });

  // Reusable Styling Constants (Matched with PDF palette)
  const fontName = 'Segoe UI';
  const borderThinSlate: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
  };
  const borderBlueAccent: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FFBFDBFE' } },
    left: { style: 'thin', color: { argb: 'FFBFDBFE' } },
    bottom: { style: 'thin', color: { argb: 'FFBFDBFE' } },
    right: { style: 'thin', color: { argb: 'FFBFDBFE' } }
  };

  // ----------------------------------------------------
  // COMPANY LOGO + ROW 1-3: BRANDING HEADER
  // ----------------------------------------------------
  const resolvedExcelLogo = resolvePayrollLogoDataUrl(company);
  let hasEmbeddedLogo = false;
  if (resolvedExcelLogo.base64 && resolvedExcelLogo.extension) {
    try {
      const logoImgId = workbook.addImage({
        base64: resolvedExcelLogo.base64,
        extension: resolvedExcelLogo.extension
      });
      worksheet.addImage(logoImgId, {
        tl: { col: 0.15, row: 0.15 },
        ext: { width: 52, height: 52 }
      });
      hasEmbeddedLogo = true;
    } catch {
      hasEmbeddedLogo = false;
    }
  }

  // ----------------------------------------------------
  // ROW 1: COMPANY TITLE (Corporate Blue)
  // ----------------------------------------------------
  const row1 = worksheet.getRow(1);
  row1.height = 26;
  const cell1 = row1.getCell(1);
  cell1.value = company.name.toUpperCase();
  cell1.font = { name: fontName, size: 14, bold: true, color: { argb: 'FF1E40AF' } }; // Corporate Blue
  cell1.alignment = { vertical: 'middle', horizontal: 'left', indent: hasEmbeddedLogo ? 8 : 0 };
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
  cell2.alignment = { vertical: 'middle', horizontal: 'left', indent: hasEmbeddedLogo ? 8 : 0 };
  worksheet.mergeCells(2, 1, 2, totalCols);

  // ----------------------------------------------------
  // ROW 3: REGISTRATION & STATUTORY CR INFO
  // ----------------------------------------------------
  const row3 = worksheet.getRow(3);
  row3.height = 18;
  const cell3 = row3.getCell(1);
  cell3.value = `CR NUMBER: ${company.crNumber || ''}, ${company.address || ', Doha'} • Tax ID: ${company.taxNumber || ''} • Qatar Labour Law & Wages Protection System (WPS) Standard`;
  cell3.font = { name: fontName, size: 8.5, color: { argb: 'FF64748B' } };
  cell3.alignment = { vertical: 'middle', horizontal: 'left', indent: hasEmbeddedLogo ? 8 : 0 };
  worksheet.mergeCells(3, 1, 3, totalCols);

  // ----------------------------------------------------
  // ROW 4: PAYROLL STATEMENT TITLE BANNER (Blue 50 fill, Blue 700 text)
  // ----------------------------------------------------
  const row4 = worksheet.getRow(4);
  row4.height = 28;
  for (let c = 1; c <= totalCols; c++) {
    const cell = row4.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } }; // Blue 50
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFBFDBFE' } },
      bottom: { style: 'thin', color: { argb: 'FFBFDBFE' } }
    };
  }
  const cell4 = row4.getCell(1);
  cell4.value = `PAYROLL STATEMENT: ${periodTitle}`;
  cell4.font = { name: fontName, size: 12.5, bold: true, color: { argb: 'FF1E40AF' } };
  cell4.alignment = { vertical: 'middle', horizontal: 'center' };
  worksheet.mergeCells(4, 1, 4, totalCols);

  // ----------------------------------------------------
  // ROW 5: PERIOD & GENERATION METADATA
  // ----------------------------------------------------
  const row5 = worksheet.getRow(5);
  row5.height = 18;
  const cell5 = row5.getCell(1);
  const filterMeta = options?.filterSummary ? ` • ${options.filterSummary}` : '';
  cell5.value = `Pay Period: ${periodRangeText}${filterMeta} • Generated: ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()} • Records: ${countDisplay}`;
  cell5.font = { name: fontName, size: 8.5, italic: true, color: { argb: 'FF64748B' } };
  cell5.alignment = { vertical: 'middle', horizontal: 'center' };
  worksheet.mergeCells(5, 1, 5, totalCols);

  // ----------------------------------------------------
  // ROW 6: KPI EXECUTIVE METRIC STRIP (Matched with PDF Header Box)
  // ----------------------------------------------------
  const row6 = worksheet.getRow(6);
  row6.height = 24;
  for (let c = 1; c <= totalCols; c++) {
    const cell = row6.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
    cell.border = borderBlueAccent;
  }
  const cell6 = row6.getCell(1);
  cell6.value = `Records: ${countDisplay}   |   Basic Pool: QAR ${totalBasic.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}   |   Gross Earnings: QAR ${totalGross.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}   |   Total Deductions: QAR ${totalDeductions.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}   |   Net Disbursal Pool: QAR ${totalNet.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  cell6.font = { name: fontName, size: 9, bold: true, color: { argb: 'FF1E40AF' } };
  cell6.alignment = { vertical: 'middle', horizontal: 'center' };
  worksheet.mergeCells(6, 1, 6, totalCols);

  // ----------------------------------------------------
  // ROW 7: SPACER ROW
  // ----------------------------------------------------
  const row7 = worksheet.getRow(7);
  row7.height = 8;

  // ----------------------------------------------------
  // ROW 8: SUPER-CATEGORY HEADER (Deep Corporate Blue #1E40AF)
  // ----------------------------------------------------
  const row8 = worksheet.getRow(8);
  row8.height = 22;

  // Identify contiguous category blocks
  interface CatSpan {
    label: string;
    startCol: number;
    endCol: number;
  }
  const categorySpans: CatSpan[] = [];
  let currentCat = '';
  let currentStart = 1;

  activeCols.forEach((col, idx) => {
    let catTitle = 'EMPLOYEE IDENTIFICATION';
    if (col.category === 'contract') catTitle = 'PART 1: FIXED SALARY STRUCTURE';
    else if (col.category === 'earnings') catTitle = 'PART 2: ATTENDANCE & EARNINGS';
    else if (col.category === 'deductions') catTitle = 'PART 3: DEDUCTIONS';
    else if (col.category === 'summary') catTitle = 'NET PAY & WPS';

    if (catTitle !== currentCat) {
      if (currentCat) {
        categorySpans.push({ label: currentCat, startCol: currentStart, endCol: idx });
      }
      currentCat = catTitle;
      currentStart = idx + 1;
    }
    if (idx === activeCols.length - 1) {
      categorySpans.push({ label: currentCat, startCol: currentStart, endCol: idx + 1 });
    }
  });

  // Apply super category styles and merges
  for (let c = 1; c <= totalCols; c++) {
    const cell = row8.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E40AF' } }; // Deep Corporate Blue
    cell.font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF3B82F6' } },
      bottom: { style: 'thin', color: { argb: 'FF3B82F6' } },
      left: { style: 'thin', color: { argb: 'FF3B82F6' } },
      right: { style: 'thin', color: { argb: 'FF3B82F6' } }
    };
  }

  categorySpans.forEach(span => {
    const cell = row8.getCell(span.startCol);
    cell.value = span.label;
    if (span.endCol > span.startCol) {
      worksheet.mergeCells(8, span.startCol, 8, span.endCol);
    }
  });

  // ----------------------------------------------------
  // ROW 9: COLUMN HEADERS ROW (Royal Blue #1D4ED8)
  // ----------------------------------------------------
  const row9 = worksheet.getRow(9);
  row9.height = 26;
  activeCols.forEach((col, idx) => {
    const colNum = idx + 1;
    const cell = row9.getCell(colNum);
    cell.value = col.label;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } }; // Royal Blue
    cell.font = { name: fontName, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: col.align === 'right' ? 'right' : col.align === 'center' ? 'center' : 'left',
      wrapText: true
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF3B82F6' } },
      bottom: { style: 'medium', color: { argb: 'FF1E3A8A' } },
      left: { style: 'thin', color: { argb: 'FF3B82F6' } },
      right: { style: 'thin', color: { argb: 'FF3B82F6' } }
    };
  });

  // ----------------------------------------------------
  // POPULATE DATA ROWS WITH CATEGORY BANNERS & SUBTOTALS
  // Uses real Excel formulas for calculated columns, subtotals, and grand totals
  // ----------------------------------------------------
  let currentRowIdx = 10;
  let globalIndex = 0;

  // Map column id -> 1-based Excel column number (among active columns)
  const colIndexById: Record<string, number> = {};
  activeCols.forEach((col, idx) => {
    colIndexById[col.id] = idx + 1;
  });

  // All data row numbers written & per-section SUB-TOTAL row indices (for grand-total SUM formulas)
  const allDataRows: number[] = [];
  const groupSubtotalRows: number[] = [];
  const monthSummarySourceRows = new Map<string, number[]>();

  const isConsolidated =
    options?.aggregationMode === 'consolidated' || records.some(r => (r.monthsCount || 1) > 1);
  const overallMonthlyBuckets = !isConsolidated
    ? partitionRecordsByMonth(records, activeCols, month, year)
    : [];
  const hasOverallMultiMonth = !isConsolidated && overallMonthlyBuckets.length > 1;

  /**
   * Build an Excel formula for a calculated payroll column when source columns exist
   * AND the Excel formula mathematically equals the authoritative ledger figure (within 0.015 QAR).
   * Otherwise returns null so the caller writes the exact ledger figure without double-deduction or rounding drift.
   */
  const buildRowFormula = (
    colId: string,
    excelRow: number,
    record: ProcessedPayrollExportRow,
    numericRawVal: number
  ): string | null => {
    const ref = (id: string) => {
      const ci = colIndexById[id];
      return ci ? `${excelColLetter(ci)}${excelRow}` : null;
    };
    const matchesRaw = (computed: number) => Math.abs(computed - numericRawVal) < 0.015;

    if (colId === 'contractTotal') {
      const candidates: Array<{ id: string; ref: string | null }> = [
        { id: 'contractBasic', ref: ref('contractBasic') },
        { id: 'contractHousing', ref: ref('contractHousing') },
        { id: 'contractFood', ref: ref('contractFood') },
        { id: 'contractTransport', ref: ref('contractTransport') },
        { id: 'contractOther', ref: ref('contractOther') },
        { id: 'contractFixedOt', ref: ref('contractFixedOt') }
      ];
      const activeParts = candidates.filter(c => c.ref !== null);
      if (activeParts.length >= 2) {
        const sum = activeParts.reduce((acc, part) => {
          const colDef = activeCols.find(c => c.id === part.id);
          const v = colDef ? colDef.getValue(record, 0, record.periodMonth || month, record.periodYear || year) : 0;
          return acc + (typeof v === 'number' ? v : 0);
        }, 0);
        if (matchesRaw(sum)) {
          return activeParts.map(p => p.ref!).join('+');
        }
      }
      return null;
    }

    if (colId === 'totalDeductions') {
      const uRef = ref('unpaidDeduction');
      const aRef = ref('advanceRecovery');
      const lRef = ref('loanRecovery');
      const pRef = ref('penaltyOther');
      const oaRef = ref('otherAllowanceDeduction');
      const foRef = ref('fixedOtDeduction');
      if (uRef && aRef && lRef && pRef) {
        const oaVal = oaRef ? (record.adj.otherAllowanceDeduction || 0) : 0;
        const foVal = foRef ? (record.adj.fixedOtDeduction || 0) : 0;
        const sum =
          (record.adj.unpaidDeduction || 0) +
          (record.adj.salaryAdvanceRecovery || 0) +
          (record.adj.loanRecovery || 0) +
          (record.adj.penaltyDeduction || 0) +
          (record.adj.otherDeduction || 0) +
          (record.adj.gpExpiryAllowanceDeduction || 0) +
          (record.adj.slAllowanceDeduction || 0) +
          oaVal +
          foVal;
        if (matchesRaw(sum)) {
          return [uRef, oaRef, foRef, aRef, lRef, pRef].filter(Boolean).join('+');
        }
      }
      return null;
    }

    if (colId === 'netSalary') {
      const grossRef = ref('grossEarnings');
      const advRef = ref('advanceRecovery');
      const loanRef = ref('loanRecovery');
      const penRef = ref('penaltyOther');
      if (grossRef && advRef && loanRef && penRef && (record.adj.gpExpiryAllowanceDeduction || 0) === 0 && (record.adj.slAllowanceDeduction || 0) === 0) {
        const gross = record.adj.grossEarnings ?? 0;
        const nonUnpaid =
          (record.adj.salaryAdvanceRecovery || 0) +
          (record.adj.loanRecovery || 0) +
          (record.adj.penaltyDeduction || 0) +
          (record.adj.otherDeduction || 0);
        if (matchesRaw(Math.max(0, gross - nonUnpaid))) {
          return `${grossRef}-(${advRef}+${loanRef}+${penRef})`;
        }
      }
      const dedRef = ref('totalDeductions');
      const unpaidRef = ref('unpaidDeduction');
      if (grossRef && dedRef && unpaidRef &&
        (record.adj.gpExpiryAllowanceDeduction || 0) === 0 &&
        (record.adj.slAllowanceDeduction || 0) === 0 &&
        (record.adj.otherAllowanceDeduction || 0) === 0 &&
        (record.adj.fixedOtDeduction || 0) === 0) {
        const computed = (record.adj.grossEarnings ?? 0) + (record.adj.unpaidDeduction || 0) - computeAllPayrollDeductions(record.adj);
        if (matchesRaw(computed)) {
          return `${grossRef}+${unpaidRef}-${dedRef}`;
        }
      }
      return null;
    }

    if (colId === 'earnedBasic') {
      const basicRef = ref('contractBasic');
      const presentRef = ref('daysPresent');
      const calRef = ref('calendarDays');
      if (basicRef && presentRef && calRef) {
        const basic = record.adj.contractualBasicSalary ?? record.adj.basicSalary ?? record.emp.basicSalary ?? 0;
        const cal = (record.adj as any)?.totalCalendarDays || getDaysInMonth(record.periodMonth || month, record.periodYear || year);
        const present = record.adj.daysPresent ?? Math.max(0, cal - (record.adj.unpaidDays || 0));
        const computed = cal === 0 ? 0 : (basic * present) / cal;
        if (matchesRaw(computed)) {
          return `IF(${calRef}=0,0,${basicRef}*${presentRef}/${calRef})`;
        }
      }
      return null;
    }

    return null;
  };

  const accentPalette: Record<PayrollReportGroup['accent'], { bg: string; text: string; border: string }> = {
    purple: { bg: 'FFF3E8FF', text: 'FF6B21A8', border: 'FFD8B4FE' },
    sky: { bg: 'FFE0F2FE', text: 'FF0369A1', border: 'FFBAE6FD' },
    amber: { bg: 'FFFEF3C7', text: 'FFB45309', border: 'FFFDE68A' },
    blue: { bg: 'FFEFF6FF', text: 'FF1E40AF', border: 'FFBFDBFE' },
    emerald: { bg: 'FFECFDF5', text: 'FF065F46', border: 'FFA7F3D0' },
    slate: { bg: 'FFF1F5F9', text: 'FF334155', border: 'FFCBD5E1' }
  };

  const writeExcelDataRecordRow = (record: ProcessedPayrollExportRow, rowSequenceIdx: number) => {
    globalIndex++;
    const dataRow = worksheet.getRow(currentRowIdx);
    dataRow.height = 20;
    allDataRows.push(currentRowIdx);

    const isEven = rowSequenceIdx % 2 === 0;
    const rowBgArgb = isEven ? 'FFFFFFFF' : 'FFF8FAFC';
    const excelRow = currentRowIdx;
    const recMonth = record.periodMonth || month;
    const recYear = record.periodYear || year;

    activeCols.forEach((col, cIdx) => {
      const colNum = cIdx + 1;
      const cell = dataRow.getCell(colNum);
      const rawVal = col.getValue(record, globalIndex - 1, recMonth, recYear);

      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBgArgb } };
      cell.border = borderThinSlate;

      const numericForFormula = typeof rawVal === 'number' ? rawVal : Number(rawVal) || 0;
      const formula = col.isNumeric && typeof rawVal === 'number'
        ? buildRowFormula(col.id, excelRow, record, numericForFormula)
        : null;

      if (formula) {
        const numericResult = typeof rawVal === 'number' ? rawVal : Number(rawVal) || 0;
        cell.value = { formula, result: numericResult };
        if (col.id !== 'sno') {
          grandTotals[col.id] = (grandTotals[col.id] || 0) + numericResult;
        }
        if (col.id === 'sno' || col.id === 'calendarDays' || col.id === 'daysPresent' || col.id === 'unpaidDays' || col.id.includes('Hours')) {
          cell.numFmt = numericResult % 1 !== 0 ? '0.0' : '0';
        } else {
          cell.numFmt = '#,##0.00';
        }
      } else if (col.isNumeric && typeof rawVal === 'number') {
        cell.value = rawVal;
        if (col.id !== 'sno') {
          grandTotals[col.id] = (grandTotals[col.id] || 0) + rawVal;
        }
        if (col.id === 'sno' || col.id === 'calendarDays' || col.id === 'daysPresent' || col.id === 'unpaidDays' || col.id.includes('Hours')) {
          cell.numFmt = rawVal % 1 !== 0 ? '0.0' : '0';
        } else {
          cell.numFmt = '#,##0.00';
        }
      } else {
        cell.value = rawVal !== undefined && rawVal !== null ? String(rawVal) : '';
      }

      cell.alignment = {
        vertical: 'middle',
        horizontal: col.align === 'right' ? 'right' : col.align === 'center' ? 'center' : 'left'
      };

      if (col.id === 'netSalary') {
        cell.font = { name: fontName, size: 9, bold: true, color: { argb: 'FF047857' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
      } else if (col.id === 'empNo' || col.id === 'name') {
        cell.font = { name: fontName, size: 9, bold: true, color: { argb: 'FF0F172A' } };
      } else if ((col.id === 'unpaidDeduction' || col.id === 'totalDeductions') && typeof rawVal === 'number' && rawVal > 0) {
        cell.font = { name: fontName, size: 9, bold: true, color: { argb: 'FFDC2626' } };
      } else {
        cell.font = { name: fontName, size: 9, color: { argb: 'FF1E293B' } };
      }
    });

    currentRowIdx++;
  };

  const writeExcelTotalRow = (opts: {
    tag: string;
    detail: string;
    totals: Record<string, number>;
    rowRefs?: number[];
    range?: { start: number; end: number };
    bgArgb: string;
    borderTopArgb: string;
    borderBottomArgb: string;
    textArgb: string;
    netArgb: string;
    height?: number;
  }) => {
    const row = worksheet.getRow(currentRowIdx);
    row.height = opts.height || 21;

    for (let c = 1; c <= totalCols; c++) {
      const cell = row.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: opts.bgArgb } };
      cell.border = {
        top: { style: 'thin', color: { argb: opts.borderTopArgb } },
        bottom: { style: 'thin', color: { argb: opts.borderBottomArgb } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };
      cell.font = { name: fontName, size: 9, bold: true, color: { argb: opts.textArgb } };
    }

    const firstNumericExcelIdx = activeCols.findIndex(c => c.isNumeric && c.id !== 'sno');
    const detailColIdx = firstNumericExcelIdx > 1 ? 1 : -1;

    activeCols.forEach((col, cIdx) => {
      const colNum = cIdx + 1;
      const cell = row.getCell(colNum);

      if (cIdx === 0 && (!col.isNumeric || col.id === 'sno')) {
        cell.value = detailColIdx === -1 ? `${opts.tag}: ${opts.detail}` : opts.tag;
        cell.alignment = { vertical: 'middle', horizontal: detailColIdx === -1 ? 'left' : 'center' };
      } else if (cIdx === detailColIdx) {
        cell.value = opts.detail;
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else if (col.isNumeric && col.id !== 'sno') {
        const letter = excelColLetter(colNum);
        let formula: string | null = null;
        if (opts.rowRefs && opts.rowRefs.length > 0) {
          formula = `SUM(${opts.rowRefs.map(r => `${letter}${r}`).join(',')})`;
        } else if (opts.range && opts.range.end >= opts.range.start) {
          formula = `SUM(${letter}${opts.range.start}:${letter}${opts.range.end})`;
        }
        const totVal = opts.totals[col.id] || 0;
        cell.value = formula ? { formula, result: totVal } : totVal;
        cell.alignment = { vertical: 'middle', horizontal: 'right' };

        if (col.id === 'calendarDays' || col.id === 'daysPresent' || col.id === 'unpaidDays' || col.id.includes('Hours')) {
          cell.numFmt = totVal % 1 !== 0 ? '0.0' : '0';
        } else {
          cell.numFmt = '#,##0.00';
        }

        if (col.id === 'netSalary') {
          cell.font = { name: fontName, size: 9.5, bold: true, color: { argb: opts.netArgb } };
        }
      }
    });

    const writtenRowIdx = currentRowIdx;
    currentRowIdx++;
    return writtenRowIdx;
  };

  reportGroups.forEach(group => {
    if (groupBy !== 'none') {
      // 1. Group Section Banner Row
      const bannerRow = worksheet.getRow(currentRowIdx);
      bannerRow.height = 22;

      const palette = accentPalette[group.accent] || accentPalette.blue;
      for (let c = 1; c <= totalCols; c++) {
        const cell = bannerRow.getCell(c);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.bg } };
        cell.border = {
          top: { style: 'thin', color: { argb: palette.border } },
          bottom: { style: 'thin', color: { argb: palette.border } }
        };
      }

      const groupCountLabel =
        group.employeeCount !== group.uniqueEmployeeCount
          ? `${group.employeeCount} Entries · ${group.uniqueEmployeeCount} Staff`
          : `${group.employeeCount} Personnel`;

      const bannerCell = bannerRow.getCell(1);
      bannerCell.value = `  ${group.title} — (${groupCountLabel})`;
      bannerCell.font = { name: fontName, size: 9.5, bold: true, color: { argb: palette.text } };
      bannerCell.alignment = { vertical: 'middle', horizontal: 'left' };
      worksheet.mergeCells(currentRowIdx, 1, currentRowIdx, totalCols);
      currentRowIdx++;
    }

    const groupMonthBuckets = !isConsolidated
      ? partitionRecordsByMonth(group.records, activeCols, month, year)
      : [];
    const splitByMonthInsideGroup =
      groupBy !== 'period' && !isConsolidated && groupMonthBuckets.length > 1;

    const groupDataStartRow = currentRowIdx;
    const groupDataRows: number[] = [];
    const groupMonthlySubRows: number[] = [];

    if (splitByMonthInsideGroup) {
      groupMonthBuckets.forEach(mBucket => {
        const sliceStartRow = currentRowIdx;
        mBucket.records.forEach((record, rIdx) => {
          groupDataRows.push(currentRowIdx);
          writeExcelDataRecordRow(record, rIdx);
        });
        const sliceEndRow = currentRowIdx - 1;

        const mSubRow = writeExcelTotalRow({
          tag: 'MONTH SUB',
          detail: `${mBucket.label} Sub-Total (${mBucket.employeeCount} Staff)`,
          totals: mBucket.totals,
          range: { start: sliceStartRow, end: sliceEndRow },
          bgArgb: 'FFF8FAFC',
          borderTopArgb: 'FFCBD5E1',
          borderBottomArgb: 'FFCBD5E1',
          textArgb: 'FF334155',
          netArgb: 'FF047857',
          height: 20
        });
        groupMonthlySubRows.push(mSubRow);
        if (groupBy === 'none') {
          groupSubtotalRows.push(mSubRow);
        }
        const existingMonthRefs = monthSummarySourceRows.get(mBucket.periodKey) || [];
        existingMonthRefs.push(mSubRow);
        monthSummarySourceRows.set(mBucket.periodKey, existingMonthRefs);
      });
    } else {
      const sortedRecords = hasOverallMultiMonth && groupMonthBuckets.length > 0
        ? groupMonthBuckets.flatMap(b => b.records)
        : group.records;
      sortedRecords.forEach((record, rIdx) => {
        groupDataRows.push(currentRowIdx);
        writeExcelDataRecordRow(record, rIdx);
      });
    }

    const groupDataEndRow = groupDataRows.length > 0 ? groupDataRows[groupDataRows.length - 1] : groupDataStartRow - 1;

    if (groupBy !== 'none') {
      const subRowIdx = writeExcelTotalRow({
        tag: 'SUB-TOTAL',
        detail: `${group.key}: ${group.employeeCount} ${group.employeeCount !== group.uniqueEmployeeCount ? 'Entries' : 'Staff'}`,
        totals: group.totals,
        rowRefs: groupMonthlySubRows.length > 0 ? groupMonthlySubRows : undefined,
        range: groupMonthlySubRows.length === 0 && groupDataRows.length > 0
          ? { start: groupDataStartRow, end: groupDataEndRow }
          : undefined,
        bgArgb: 'FFF1F5F9',
        borderTopArgb: 'FF94A3B8',
        borderBottomArgb: 'FF94A3B8',
        textArgb: 'FF0F172A',
        netArgb: 'FF047857',
        height: 22
      });

      if (groupDataRows.length > 0) {
        groupSubtotalRows.push(subRowIdx);
        if (!splitByMonthInsideGroup && hasOverallMultiMonth && groupMonthBuckets.length === 1) {
          const singleKey = groupMonthBuckets[0].periodKey;
          const existingMonthRefs = monthSummarySourceRows.get(singleKey) || [];
          existingMonthRefs.push(subRowIdx);
          monthSummarySourceRows.set(singleKey, existingMonthRefs);
        }
      }

      const spacerRow = worksheet.getRow(currentRowIdx);
      spacerRow.height = 6;
      currentRowIdx++;
    }
  });

  // ----------------------------------------------------
  // OVERALL MONTHLY TOTALS SUMMARY (Multi-Month Itemized across Groups)
  // ----------------------------------------------------
  if (hasOverallMultiMonth && groupBy !== 'period' && groupBy !== 'none' && overallMonthlyBuckets.length > 1) {
    const sumBannerRow = worksheet.getRow(currentRowIdx);
    sumBannerRow.height = 21;
    for (let c = 1; c <= totalCols; c++) {
      const cell = sumBannerRow.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF7DD3FC' } },
        bottom: { style: 'thin', color: { argb: 'FF7DD3FC' } }
      };
    }
    const sumBannerCell = sumBannerRow.getCell(1);
    sumBannerCell.value = `  MONTHLY TOTALS SUMMARY (${overallMonthlyBuckets.length} MONTHS)`;
    sumBannerCell.font = { name: fontName, size: 9.5, bold: true, color: { argb: 'FF0369A1' } };
    sumBannerCell.alignment = { vertical: 'middle', horizontal: 'left' };
    worksheet.mergeCells(currentRowIdx, 1, currentRowIdx, totalCols);
    currentRowIdx++;

    overallMonthlyBuckets.forEach(mBucket => {
      const sourceRows = monthSummarySourceRows.get(mBucket.periodKey) || [];
      writeExcelTotalRow({
        tag: 'MONTH TOTAL',
        detail: `${mBucket.label} Total (${mBucket.employeeCount} Staff)`,
        totals: mBucket.totals,
        rowRefs: sourceRows.length > 0 ? sourceRows : undefined,
        bgArgb: 'FFF0F9FF',
        borderTopArgb: 'FFBAE6FD',
        borderBottomArgb: 'FFBAE6FD',
        textArgb: 'FF0C4A6E',
        netArgb: 'FF047857',
        height: 21
      });
    });

    const spacerRow = worksheet.getRow(currentRowIdx);
    spacerRow.height = 6;
    currentRowIdx++;
  }

  // ----------------------------------------------------
  // GRAND TOTAL ROW — SUM formulas over ALL data rows
  // ----------------------------------------------------
  const grandRow = worksheet.getRow(currentRowIdx);
  grandRow.height = 26;

  for (let c = 1; c <= totalCols; c++) {
    const cell = grandRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF1E40AF' } },
      bottom: { style: 'double', color: { argb: 'FF1E40AF' } },
      left: { style: 'thin', color: { argb: 'FFBFDBFE' } },
      right: { style: 'thin', color: { argb: 'FFBFDBFE' } }
    };
    cell.font = { name: fontName, size: 10, bold: true, color: { argb: 'FF1E3A8A' } };
  }

  const grandFirstNumericIdx = activeCols.findIndex(c => c.isNumeric && c.id !== 'sno');
  const grandDetailColIdx = grandFirstNumericIdx > 1 ? 1 : -1;

  activeCols.forEach((col, cIdx) => {
    const colNum = cIdx + 1;
    const cell = grandRow.getCell(colNum);

    if (cIdx === 0 && (!col.isNumeric || col.id === 'sno')) {
      cell.value = grandDetailColIdx === -1 ? `GRAND TOTAL: ${countDisplay}` : 'GRAND TOTAL';
      cell.alignment = { vertical: 'middle', horizontal: grandDetailColIdx === -1 ? 'left' : 'center' };
    } else if (cIdx === grandDetailColIdx) {
      cell.value = `Total: ${countDisplay}`;
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    } else if (col.isNumeric && col.id !== 'sno' && allDataRows.length > 0) {
      const letter = excelColLetter(colNum);
      const formula = groupSubtotalRows.length > 0
        ? `SUM(${groupSubtotalRows.map(r => `${letter}${r}`).join(',')})`
        : `SUM(${letter}${allDataRows[0]}:${letter}${allDataRows[allDataRows.length - 1]})`;
      const gVal = grandTotals[col.id] || 0;
      cell.value = { formula, result: gVal };
      cell.alignment = { vertical: 'middle', horizontal: 'right' };

      if (col.id === 'calendarDays' || col.id === 'daysPresent' || col.id === 'unpaidDays' || col.id.includes('Hours')) {
        cell.numFmt = gVal % 1 !== 0 ? '0.0' : '0';
      } else {
        cell.numFmt = '#,##0.00';
      }

      if (col.id === 'netSalary') {
        cell.font = { name: fontName, size: 10.5, bold: true, color: { argb: 'FF065F46' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
      }
    }
  });

  currentRowIdx += 2; // Add 2 spacer rows

  if (includeSignatures) {
    // ----------------------------------------------------
    // OFFICIAL 3-TIER EXECUTIVE SIGNATURE & AUDIT BLOCK
    // ----------------------------------------------------
    const sigBannerRow = worksheet.getRow(currentRowIdx);
    sigBannerRow.height = 20;
    for (let c = 1; c <= totalCols; c++) {
      const cell = sigBannerRow.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
      cell.border = borderBlueAccent;
    }
    const sigBannerCell = sigBannerRow.getCell(1);
    sigBannerCell.value = 'STATUTORY PAYROLL VERIFICATION & EXECUTIVE SIGN-OFF (QATAR LABOUR LAW COMPLIANT)';
    sigBannerCell.font = { name: fontName, size: 9, bold: true, color: { argb: 'FF1E40AF' } };
    sigBannerCell.alignment = { vertical: 'middle', horizontal: 'center' };
    worksheet.mergeCells(currentRowIdx, 1, currentRowIdx, totalCols);
    currentRowIdx++;

    // Signature Content Row
    const sigRow = worksheet.getRow(currentRowIdx);
    sigRow.height = 42;

    const thirdCol = Math.max(2, Math.floor(totalCols / 3));
    const twoThirdsCol = Math.max(4, Math.floor((totalCols * 2) / 3));

    for (let c = 1; c <= totalCols; c++) {
      const cell = sigRow.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      cell.border = borderThinSlate;
    }

    const box1Cell = sigRow.getCell(1);
    box1Cell.value = `PREPARED BY:\nPayroll & Accounts Officer\nStatus: ✓ Prepared & Balanced\nPeriod: ${periodTitle}`;
    box1Cell.font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FF1E293B' } };
    box1Cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    worksheet.mergeCells(currentRowIdx, 1, currentRowIdx, thirdCol);

    const box2Cell = sigRow.getCell(thirdCol + 1);
    box2Cell.value = `VERIFIED BY:\nHR & Admin Manager (Authorized Signatory)\nStatus: ✓ Verified (Labour Law Clearance)\nSignature on File`;
    box2Cell.font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FF1E40AF' } };
    box2Cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    worksheet.mergeCells(currentRowIdx, thirdCol + 1, currentRowIdx, twoThirdsCol);

    const box3Cell = sigRow.getCell(twoThirdsCol + 1);
    box3Cell.value = `APPROVED BY:\nGeneral Manager / Director (General Manager)\nStatus: ✓ Executive Disbursal Authorized for WPS\nSignature on File`;
    box3Cell.font = { name: fontName, size: 8.5, bold: true, color: { argb: 'FF065F46' } };
    box3Cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    worksheet.mergeCells(currentRowIdx, twoThirdsCol + 1, currentRowIdx, totalCols);
    currentRowIdx++;
  }

  if (includeWpsFooter) {
    // Disclaimer Row
    const discRow = worksheet.getRow(currentRowIdx);
    discRow.height = 18;
    const discCell = discRow.getCell(1);
    discCell.value = `Official Qatar Central Bank (QCB) Wages Protection System (WPS) Master Statement • Strictly Confidential • ${companyDisplay} HRMIS`;
    discCell.font = { name: fontName, size: 7.5, italic: true, color: { argb: 'FF64748B' } };
    discCell.alignment = { vertical: 'middle', horizontal: 'center' };
    worksheet.mergeCells(currentRowIdx, 1, currentRowIdx, totalCols);
  }

  // ----------------------------------------------------
  // AUTO-FIT COLUMN WIDTHS
  // ----------------------------------------------------
  activeCols.forEach((col, idx) => {
    const colNum = idx + 1;
    let maxLen = col.label.length + 3;

    // Sample first 40 records for content length
    records.slice(0, 40).forEach(r => {
      const v = col.getValue(r, 0, r.periodMonth || month, r.periodYear || year);
      if (v !== undefined && v !== null) {
        const str = typeof v === 'number' ? v.toLocaleString('en-US', { minimumFractionDigits: 2 }) : String(v);
        if (str.length > maxLen) maxLen = str.length;
      }
    });

    const targetWidth = Math.min(38, Math.max(col.widthExcel || 12, maxLen + 2.5));
    worksheet.getColumn(colNum).width = targetWidth;
  });

  // ----------------------------------------------------
  // WRITE AND TRIGGER BROWSER DOWNLOAD (.xlsx)
  // ----------------------------------------------------
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeSlug = options?.fileSlug
    ? options.fileSlug.replace(/[^a-zA-Z0-9_-]+/g, '_')
    : `${month}_${year}`;
  a.download = options?.fileSlug
    ? `${companySlug}_Payroll_Report_${safeSlug}.xlsx`
    : `${companySlug}_Monthly_Payroll_Master_${month}_${year}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Export Custom Monthly Master Payroll Statement to Landscape PDF with HO, Staff & Worker separate heads and sub-totals
 */
export function exportCustomMonthlyPayrollToPDF(
  records: ProcessedPayrollExportRow[],
  company: CompanyProfile,
  month: string,
  year: number,
  options: CustomPayrollExportOptions
): void {
  const activeCols = getActiveColumns(options.selectedColumnIds);
  if (activeCols.length === 0) return;

  const groupBy: PayrollReportGroupBy = options.groupBy || 'payrollHead';
  const periodTitle = options.periodTitle || `${month.toUpperCase()} ${year}`;
  const uniqueStaffCount = new Set(records.map(r => r.emp.id)).size;
  const countDisplay =
    records.length !== uniqueStaffCount
      ? `${records.length} Entries (${uniqueStaffCount} Staff)`
      : `${records.length} Active`;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = 297;
  const pageHeight = 210;
  const margin = 8;
  const contentWidth = pageWidth - margin * 2;

  // Calculate proportional column widths based on available contentWidth
  const totalWeight = activeCols.reduce((sum, c) => sum + c.widthPdf, 0);
  const colWidths = activeCols.map(c => (c.widthPdf / totalWeight) * contentWidth);
  const colX: number[] = [margin];
  for (let i = 0; i < colWidths.length - 1; i++) {
    colX.push(colX[i] + colWidths[i]);
  }

  // Find index of first numeric column for subtotal and grand total labels
  const firstNumericIdx = activeCols.findIndex(c => c.isNumeric && c.id !== 'sno');
  const nonNumericWidth = firstNumericIdx > 0 
    ? colX[firstNumericIdx] - margin 
    : colWidths[0];

  // Summary totals for header
  const totalEmployees = records.length;
  const totalBasic = records.reduce((sum, r) => sum + (r.adj.contractualBasicSalary ?? r.adj.basicSalary ?? r.emp.basicSalary ?? 0), 0);
  const totalGross = records.reduce((sum, r) => sum + (r.adj.grossEarnings ?? 0), 0);
  const totalDeductions = records.reduce((sum, r) => sum + computeAllPayrollDeductions(r.adj), 0);
  const totalNet = records.reduce((sum, r) => sum + (r.netPay ?? r.adj.netSalary ?? 0), 0);

  // Group records according to selected grouping mode
  const reportGroups = groupRecordsForPayrollReport(records, activeCols, groupBy, month, year);

  // Grand numeric totals map
  const grandTotals: Record<string, number> = {};
  activeCols.forEach(c => {
    if (c.isNumeric && c.id !== 'sno') {
      grandTotals[c.id] = records.reduce((sum, r, idx) => {
        const val = c.getValue(r, idx, r.periodMonth || month, r.periodYear || year);
        return sum + (typeof val === 'number' ? val : 0);
      }, 0);
    }
  });

  // Build Itemized Render Queue for clean pagination
  type PDFRenderItem = 
    | { type: 'group_header'; groupKey: string; accent: PayrollReportGroup['accent']; title: string; count: number; uniqueCount: number }
    | { type: 'record'; row: ProcessedPayrollExportRow; globalIdx: number }
    | { type: 'month_subtotal'; label: string; count: number; totals: Record<string, number> }
    | { type: 'group_subtotal'; groupKey: string; title: string; count: number; uniqueCount: number; totals: Record<string, number> }
    | { type: 'grand_total'; count: number; totals: Record<string, number> };

  const renderItems: PDFRenderItem[] = [];
  let gIdx = 0;

  const isConsolidated =
    options.aggregationMode === 'consolidated' || records.some(r => (r.monthsCount || 1) > 1);
  const overallMonthlyBuckets = !isConsolidated
    ? partitionRecordsByMonth(records, activeCols, month, year)
    : [];
  const hasOverallMultiMonth = !isConsolidated && overallMonthlyBuckets.length > 1;

  reportGroups.forEach(group => {
    if (groupBy !== 'none') {
      renderItems.push({
        type: 'group_header',
        groupKey: group.key,
        accent: group.accent,
        title: group.title,
        count: group.employeeCount,
        uniqueCount: group.uniqueEmployeeCount
      });
    }

    const groupMonthBuckets = !isConsolidated
      ? partitionRecordsByMonth(group.records, activeCols, month, year)
      : [];
    const splitByMonthInsideGroup =
      groupBy !== 'period' && !isConsolidated && groupMonthBuckets.length > 1;

    if (splitByMonthInsideGroup) {
      groupMonthBuckets.forEach(mBucket => {
        mBucket.records.forEach(row => {
          gIdx++;
          renderItems.push({
            type: 'record',
            row,
            globalIdx: gIdx
          });
        });
        renderItems.push({
          type: 'month_subtotal',
          label: `MONTHLY SUB-TOTAL: ${mBucket.label} (${mBucket.employeeCount} Staff)`,
          count: mBucket.employeeCount,
          totals: mBucket.totals
        });
      });
    } else {
      const sortedRecords = hasOverallMultiMonth && groupMonthBuckets.length > 0
        ? groupMonthBuckets.flatMap(b => b.records)
        : group.records;
      sortedRecords.forEach(row => {
        gIdx++;
        renderItems.push({
          type: 'record',
          row,
          globalIdx: gIdx
        });
      });
    }

    if (groupBy !== 'none') {
      renderItems.push({
        type: 'group_subtotal',
        groupKey: group.key,
        title: group.title,
        count: group.employeeCount,
        uniqueCount: group.uniqueEmployeeCount,
        totals: group.totals
      });
    }
  });

  if (hasOverallMultiMonth && groupBy !== 'period' && groupBy !== 'none' && overallMonthlyBuckets.length > 1) {
    renderItems.push({
      type: 'group_header',
      groupKey: 'monthly_summary',
      accent: 'sky',
      title: 'MONTHLY TOTALS SUMMARY',
      count: records.length,
      uniqueCount: uniqueStaffCount
    });
    overallMonthlyBuckets.forEach(mBucket => {
      renderItems.push({
        type: 'month_subtotal',
        label: `MONTHLY TOTAL — ${mBucket.label} (${mBucket.employeeCount} Staff)`,
        count: mBucket.employeeCount,
        totals: mBucket.totals
      });
    });
  }

  renderItems.push({
    type: 'grand_total',
    count: records.length,
    totals: grandTotals
  });

  const drawHeader = (pageNumber: number) => {
    // Clean Header Background
    doc.setFillColor(255, 255, 255);
    doc.rect(margin, margin, contentWidth, 17, 'F');
    doc.setDrawColor(59, 130, 246); // Blue 500
    doc.setLineWidth(0.4);
    doc.line(margin, margin + 16.5, margin + contentWidth, margin + 16.5);

    // ----------------------------------------------------
    // 1. LEFT ZONE: COMPANY BRANDING & REGISTRATION
    // ----------------------------------------------------
    const logoX = margin;
    const logoY = margin + 1;
    const logoW = 12;
    const logoH = 12;

    doc.setFillColor(255, 255, 255);
    doc.circle(logoX + logoW / 2, logoY + logoH / 2, logoW / 2 + 0.5, 'F');

    const resolvedPdfLogo = resolvePayrollLogoDataUrl(company);
    try {
      doc.addImage(resolvedPdfLogo.dataUrl, resolvedPdfLogo.format, logoX, logoY, logoW, logoH, undefined, 'FAST');
    } catch {
      doc.setFillColor(30, 64, 175);
      doc.roundedRect(logoX, logoY, logoW, logoH, 1.5, 1.5, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text('TC', logoX + logoW / 2, logoY + 7.5, { align: 'center' });
    }

    const compTextX = margin + 14;
    const maxCompWidth = 66;

    doc.setTextColor(30, 64, 175);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(company.name.toUpperCase(), compTextX, margin + 4.5, { maxWidth: maxCompWidth });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.0);
    doc.setTextColor(71, 85, 105);
    doc.text(`CR NUMBER: ${company.crNumber || ''}`, compTextX, margin + 8.2, { maxWidth: maxCompWidth });
    doc.text(company.address || `, Al Dafna, Doha.`, compTextX, margin + 11.8, { maxWidth: maxCompWidth });

    // ----------------------------------------------------
    // 2. CENTER ZONE: STATEMENT TITLE & SUBTITLES
    // ----------------------------------------------------
    const centerX = pageWidth / 2;

    doc.setTextColor(30, 64, 175);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.text(`PAYROLL STATEMENT: ${periodTitle}`, centerX, margin + 4.8, { align: 'center', maxWidth: 120 });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(37, 99, 235);
    doc.text(
      options.periodRangeText || `Qatar Labour Law & Wages Protection System (WPS) Standard Register`,
      centerX,
      margin + 8.8,
      { align: 'center', maxWidth: 125 }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      options.filterSummary || `HO Staff • Site Technical Staff • Site Workers & Crew`,
      centerX,
      margin + 12.2,
      { align: 'center', maxWidth: 125 }
    );

    // ----------------------------------------------------
    // 3. RIGHT ZONE: WORKFORCE & METADATA SUMMARY BADGE
    // ----------------------------------------------------
    const rightBoxW = 50;
    const rightBoxX = pageWidth - margin - rightBoxW;
    const rightBoxY = margin + 1;
    const rightBoxH = 13.5;

    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(191, 219, 254);
    doc.setLineWidth(0.3);
    doc.roundedRect(rightBoxX, rightBoxY, rightBoxW, rightBoxH, 1.5, 1.5, 'FD');

    doc.setTextColor(30, 64, 175);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.text(`Records: ${countDisplay}`, rightBoxX + 3.0, margin + 4.8, { maxWidth: rightBoxW - 5 });

    doc.setFontSize(6.0);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`Columns: ${activeCols.length} Headings`, rightBoxX + 3.0, margin + 8.4);
    doc.text(`Generated: ${new Date().toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' })}`, rightBoxX + 3.0, margin + 12.0);

    // ----------------------------------------------------
    // 4. SUMMARY METRIC STRIP (PAGE 1 ONLY)
    // ----------------------------------------------------
    if (pageNumber === 1) {
      const metricY = margin + 18.0;
      const metricH = 7.0;

      doc.setFillColor(239, 246, 255);
      doc.setDrawColor(191, 219, 254);
      doc.setLineWidth(0.3);
      doc.roundedRect(margin, metricY, contentWidth, metricH, 1.5, 1.5, 'FD');

      const colGap = contentWidth / 5;
      const textBaseY = metricY + 4.6;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(71, 85, 105);
      doc.text('Records / Staff:', margin + 3.0, textBaseY);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 64, 175);
      doc.text(
        totalEmployees !== uniqueStaffCount ? `${totalEmployees} / ${uniqueStaffCount}` : `${totalEmployees}`,
        margin + 20.5,
        textBaseY
      );

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text('Basic Pool:', margin + colGap * 1 + 2.0, textBaseY);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 64, 175);
      doc.text(`QAR ${totalBasic.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, margin + colGap * 1 + 15.5, textBaseY);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text('Gross Earnings:', margin + colGap * 2 + 2.0, textBaseY);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 64, 175);
      doc.text(`QAR ${totalGross.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, margin + colGap * 2 + 20.0, textBaseY);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text('Total Deductions:', margin + colGap * 3 + 2.0, textBaseY);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(220, 38, 38);
      doc.text(`QAR ${totalDeductions.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, margin + colGap * 3 + 22.0, textBaseY);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text('Net Disbursal:', margin + colGap * 4 + 2.0, textBaseY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(4, 120, 87);
      doc.text(`QAR ${totalNet.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, margin + colGap * 4 + 17.5, textBaseY);
    }
  };

  const drawTableHeader = (startY: number) => {
    const headerRowH = 7.5;
    doc.setFillColor(30, 64, 175);
    doc.rect(margin, startY, contentWidth, headerRowH, 'F');
    doc.setDrawColor(29, 78, 216);
    doc.setLineWidth(0.3);
    doc.rect(margin, startY, contentWidth, headerRowH, 'S');

    const headerFontSize = activeCols.length > 20 ? 4.9 : activeCols.length > 15 ? 5.3 : 5.8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(headerFontSize);
    doc.setTextColor(255, 255, 255);

    activeCols.forEach((col, i) => {
      const x = colX[i];
      const w = colWidths[i];

      if (i > 0) {
        doc.setDrawColor(59, 130, 246);
        doc.setLineWidth(0.2);
        doc.line(x, startY, x, startY + headerRowH);
      }

      const maxTextW = Math.max(w - 1.2, 4);
      const splitLines = doc.splitTextToSize(col.label, maxTextW);

      if (splitLines.length === 1) {
        const textY = startY + 4.8;
        if (col.align === 'right') {
          doc.text(splitLines[0], x + w - 1.0, textY, { align: 'right' });
        } else if (col.align === 'center') {
          doc.text(splitLines[0], x + w / 2, textY, { align: 'center' });
        } else {
          doc.text(splitLines[0], x + 1.0, textY, { align: 'left' });
        }
      } else {
        const line1 = splitLines[0];
        let line2 = splitLines.slice(1).join(' ');
        if (doc.getTextWidth(line2) > maxTextW) {
          while (line2.length > 2 && doc.getTextWidth(line2 + '..') > maxTextW) {
            line2 = line2.slice(0, -1);
          }
          line2 += '..';
        }
        const textY1 = startY + 3.0;
        const textY2 = startY + 5.8;

        if (col.align === 'right') {
          doc.text(line1, x + w - 1.0, textY1, { align: 'right' });
          doc.text(line2, x + w - 1.0, textY2, { align: 'right' });
        } else if (col.align === 'center') {
          doc.text(line1, x + w / 2, textY1, { align: 'center' });
          doc.text(line2, x + w / 2, textY2, { align: 'center' });
        } else {
          doc.text(line1, x + 1.0, textY1, { align: 'left' });
          doc.text(line2, x + 1.0, textY2, { align: 'left' });
        }
      }
    });

    return startY + headerRowH;
  };

  const drawFooter = (pageNumber: number, totalPages: number) => {
    const footerY = pageHeight - margin - 11;
    doc.setDrawColor(59, 130, 246);
    doc.setLineWidth(0.4);
    doc.line(margin, footerY, pageWidth - margin, footerY);

    if (options.includeSignatures !== false) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.0);
      doc.setTextColor(30, 64, 175);
      doc.text('Prepared By: Payroll & Accounts Officer', margin + 4, footerY + 4.2);
      doc.text('Verified By: HR & Admin Manager (Authorized Signatory)', margin + 95, footerY + 4.2);
      doc.text('Approved By: General Manager / Director (General Manager)', margin + 195, footerY + 4.2);
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.3);
    doc.setTextColor(37, 99, 235);
    doc.text(`${company.name?.trim() || DEFAULT_COMPANY_NAME_EN} HRMIS • Generated: ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()} • Page ${pageNumber} of ${totalPages}`, margin + 4, footerY + 8.8);
    if (options.includeWpsFooter !== false) {
      doc.text(`Official Qatar Central Bank (QCB) WPS Register • Confidential`, pageWidth - margin - 75, footerY + 8.8);
    }
  };

  const pdfAccentColors: Record<PayrollReportGroup['accent'], { bg: [number, number, number]; text: [number, number, number] }> = {
    purple: { bg: [243, 232, 255], text: [107, 33, 168] },
    sky: { bg: [224, 242, 254], text: [3, 105, 161] },
    amber: { bg: [254, 243, 199], text: [180, 83, 9] },
    blue: { bg: [239, 246, 255], text: [30, 64, 175] },
    emerald: { bg: [236, 253, 245], text: [6, 95, 70] },
    slate: { bg: [241, 245, 249], text: [51, 65, 85] }
  };

  let currentPage = 1;
  const maxContentY = pageHeight - margin - 13;
  let currentY = margin + 27.5;

  drawHeader(1);
  currentY = drawTableHeader(currentY);

  renderItems.forEach((item) => {
    let itemH = 6.8;
    if (item.type === 'group_header') itemH = 6.2;
    else if (item.type === 'month_subtotal') itemH = 6.3;
    else if (item.type === 'group_subtotal') itemH = 6.8;
    else if (item.type === 'grand_total') itemH = 7.5;

    if (currentY + itemH > maxContentY) {
      doc.addPage('a4', 'landscape');
      currentPage++;
      drawHeader(currentPage);
      currentY = drawTableHeader(margin + 18.5);
    }

    if (item.type === 'group_header') {
      const palette = pdfAccentColors[item.accent] || pdfAccentColors.blue;
      doc.setFillColor(palette.bg[0], palette.bg[1], palette.bg[2]);
      doc.rect(margin, currentY, contentWidth, itemH, 'F');
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin, currentY, contentWidth, itemH, 'S');

      const countStr =
        item.count !== item.uniqueCount
          ? `${item.count} Entries · ${item.uniqueCount} Staff`
          : `${item.count} Personnel`;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(palette.text[0], palette.text[1], palette.text[2]);
      doc.text(`${item.title} — (${countStr})`, margin + 3, currentY + 4.2);

      currentY += itemH;
    } else if (item.type === 'record') {
      const isEven = item.globalIdx % 2 === 0;
      doc.setFillColor(isEven ? 255 : 248, isEven ? 255 : 250, isEven ? 255 : 252);
      doc.rect(margin, currentY, contentWidth, itemH, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, currentY + itemH, margin + contentWidth, currentY + itemH);

      const dataFontSize = activeCols.length > 20 ? 4.9 : activeCols.length > 15 ? 5.3 : 5.8;
      doc.setFontSize(dataFontSize);

      const recMonth = item.row.periodMonth || month;
      const recYear = item.row.periodYear || year;

      activeCols.forEach((col, cIdx) => {
        const val = col.getValue(item.row, item.globalIdx - 1, recMonth, recYear);
        const x = colX[cIdx];
        const w = colWidths[cIdx];

        let formattedText = String(val !== undefined && val !== null ? val : '');
        if (col.isNumeric && typeof val === 'number') {
          if (col.id === 'sno' || col.id === 'calendarDays' || col.id === 'daysPresent' || col.id === 'unpaidDays' || col.id.includes('Hours')) {
            formattedText = val.toString();
          } else {
            formattedText = val.toFixed(2);
          }
        }

        if (col.id === 'netSalary') {
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(4, 120, 87);
        } else if (col.id === 'empNo' || col.id === 'name') {
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(15, 23, 42);
        } else if (col.id === 'unpaidDeduction' || col.id === 'totalDeductions') {
          if (typeof val === 'number' && val > 0) {
            doc.setTextColor(220, 38, 38);
          } else {
            doc.setTextColor(71, 85, 105);
          }
          doc.setFont('helvetica', 'normal');
        } else {
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(30, 41, 59);
        }

        const maxTextW = w - 1.2;
        let textToPrint = formattedText;
        if (doc.getTextWidth(textToPrint) > maxTextW) {
          while (textToPrint.length > 2 && doc.getTextWidth(textToPrint + '..') > maxTextW) {
            textToPrint = textToPrint.slice(0, -1);
          }
          textToPrint += '..';
        }

        if (col.align === 'right') {
          doc.text(textToPrint, x + w - 1.0, currentY + 4.5, { align: 'right' });
        } else if (col.align === 'center') {
          doc.text(textToPrint, x + w / 2, currentY + 4.5, { align: 'center' });
        } else {
          doc.text(textToPrint, x + 1.0, currentY + 4.5, { align: 'left' });
        }
      });

      currentY += itemH;
    } else if (item.type === 'month_subtotal') {
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, currentY, contentWidth, itemH, 'F');
      doc.setDrawColor(203, 213, 225);
      doc.line(margin, currentY, margin + contentWidth, currentY);
      doc.line(margin, currentY + itemH, margin + contentWidth, currentY + itemH);

      doc.setFont('helvetica', 'bold');
      const mFontSize = activeCols.length > 20 ? 4.9 : 5.3;
      doc.setFontSize(mFontSize);
      doc.setTextColor(51, 65, 85);

      let printMonthLabel = item.label;
      const maxMonthLabelW = Math.max(nonNumericWidth - 2.0, 20);
      if (doc.getTextWidth(printMonthLabel) > maxMonthLabelW) {
        while (printMonthLabel.length > 3 && doc.getTextWidth(printMonthLabel + '..') > maxMonthLabelW) {
          printMonthLabel = printMonthLabel.slice(0, -1);
        }
        printMonthLabel += '..';
      }
      doc.text(printMonthLabel, margin + 2.0, currentY + 4.2, { align: 'left' });

      activeCols.forEach((col, cIdx) => {
        if (cIdx >= firstNumericIdx && col.isNumeric && col.id !== 'sno') {
          const x = colX[cIdx];
          const w = colWidths[cIdx];
          const totVal = item.totals[col.id] || 0;
          const totStr = (col.id.includes('Days') || col.id.includes('Hours')) ? totVal.toString() : totVal.toFixed(2);

          if (col.id === 'netSalary') {
            doc.setTextColor(4, 120, 87);
          } else if (col.id === 'totalDeductions') {
            doc.setTextColor(220, 38, 38);
          } else {
            doc.setTextColor(51, 65, 85);
          }

          if (col.align === 'right') {
            doc.text(totStr, x + w - 1.0, currentY + 4.2, { align: 'right' });
          } else if (col.align === 'center') {
            doc.text(totStr, x + w / 2, currentY + 4.2, { align: 'center' });
          } else {
            doc.text(totStr, x + 1.0, currentY + 4.2, { align: 'left' });
          }
        }
      });

      currentY += itemH;
    } else if (item.type === 'group_subtotal') {
      doc.setFillColor(239, 246, 255);
      doc.rect(margin, currentY, contentWidth, itemH, 'F');
      doc.setDrawColor(191, 219, 254);
      doc.line(margin, currentY, margin + contentWidth, currentY);
      doc.line(margin, currentY + itemH, margin + contentWidth, currentY + itemH);

      doc.setFont('helvetica', 'bold');
      const subFontSize = activeCols.length > 20 ? 5.0 : 5.5;
      doc.setFontSize(subFontSize);
      doc.setTextColor(30, 64, 175);

      const subLabel = `SUB-TOTAL: ${item.title} (${item.count} ${item.count !== item.uniqueCount ? 'Entries' : 'Staff'})`;
      let printSubLabel = subLabel;
      const maxSubLabelW = Math.max(nonNumericWidth - 2.0, 20);
      if (doc.getTextWidth(printSubLabel) > maxSubLabelW) {
        while (printSubLabel.length > 3 && doc.getTextWidth(printSubLabel + '..') > maxSubLabelW) {
          printSubLabel = printSubLabel.slice(0, -1);
        }
        printSubLabel += '..';
      }
      doc.text(printSubLabel, margin + 2.0, currentY + 4.5, { align: 'left' });

      activeCols.forEach((col, cIdx) => {
        if (cIdx >= firstNumericIdx && col.isNumeric && col.id !== 'sno') {
          const x = colX[cIdx];
          const w = colWidths[cIdx];
          const totVal = item.totals[col.id] || 0;
          const totStr = (col.id.includes('Days') || col.id.includes('Hours')) ? totVal.toString() : totVal.toFixed(2);
          
          if (col.id === 'netSalary') {
            doc.setTextColor(4, 120, 87);
          } else if (col.id === 'totalDeductions') {
            doc.setTextColor(220, 38, 38);
          } else {
            doc.setTextColor(30, 64, 175);
          }

          if (col.align === 'right') {
            doc.text(totStr, x + w - 1.0, currentY + 4.5, { align: 'right' });
          } else if (col.align === 'center') {
            doc.text(totStr, x + w / 2, currentY + 4.5, { align: 'center' });
          } else {
            doc.text(totStr, x + 1.0, currentY + 4.5, { align: 'left' });
          }
        }
      });

      currentY += itemH;
    } else if (item.type === 'grand_total') {
      doc.setFillColor(30, 64, 175);
      doc.rect(margin, currentY, contentWidth, itemH, 'F');

      doc.setFont('helvetica', 'bold');
      const grandFontSize = activeCols.length > 20 ? 5.3 : 6.0;
      doc.setFontSize(grandFontSize);
      doc.setTextColor(255, 255, 255);

      const grandLabel = `GRAND TOTAL: WORKFORCE REGISTER (${countDisplay})`;
      let printGrandLabel = grandLabel;
      const maxGrandLabelW = Math.max(nonNumericWidth - 2.0, 20);
      if (doc.getTextWidth(printGrandLabel) > maxGrandLabelW) {
        while (printGrandLabel.length > 3 && doc.getTextWidth(printGrandLabel + '..') > maxGrandLabelW) {
          printGrandLabel = printGrandLabel.slice(0, -1);
        }
        printGrandLabel += '..';
      }
      doc.text(printGrandLabel, margin + 2.0, currentY + 5.0, { align: 'left' });

      activeCols.forEach((col, cIdx) => {
        if (cIdx >= firstNumericIdx && col.isNumeric && col.id !== 'sno') {
          const x = colX[cIdx];
          const w = colWidths[cIdx];
          const totVal = item.totals[col.id] || 0;
          const totStr = (col.id.includes('Days') || col.id.includes('Hours')) ? totVal.toString() : totVal.toFixed(2);
          
          if (col.id === 'netSalary') {
            doc.setTextColor(254, 240, 138);
          } else {
            doc.setTextColor(255, 255, 255);
          }

          if (col.align === 'right') {
            doc.text(totStr, x + w - 1.0, currentY + 5.0, { align: 'right' });
          } else if (col.align === 'center') {
            doc.text(totStr, x + w / 2, currentY + 5.0, { align: 'center' });
          } else {
            doc.text(totStr, x + 1.0, currentY + 5.0, { align: 'left' });
          }
        }
      });

      currentY += itemH;
    }
  });

  const totalPages = doc.internal.pages.length - 1;
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    drawFooter(p, totalPages);
  }

  const safeSlug = options.fileSlug
    ? options.fileSlug.replace(/[^a-zA-Z0-9_-]+/g, '_')
    : `${month}_${year}`;
  const pdfSlug = getCompanySlug(company.name);
  const filename = options.fileSlug
    ? `${pdfSlug}_Payroll_Report_${safeSlug}.pdf`
    : `${pdfSlug}_Monthly_Payroll_Master_${month}_${year}.pdf`;
  doc.save(filename);
}

const escapeHtml = (val: unknown): string => {
  const s = String(val ?? '');
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

/**
 * Open high-fidelity printable HTML master report window with flexible grouping (Project, Dept, Employee, Category, Period, etc.) and sub-totals
 */
export function openCustomMonthlyPayrollPrintWindow(
  records: ProcessedPayrollExportRow[],
  company: CompanyProfile,
  month: string,
  year: number,
  selectedColumnIds: string[],
  options?: Partial<CustomPayrollExportOptions>
): void {
  const activeCols = getActiveColumns(selectedColumnIds);
  if (activeCols.length === 0) return;

  const groupBy: PayrollReportGroupBy = options?.groupBy || 'payrollHead';
  const periodTitle = options?.periodTitle || `${month.toUpperCase()} ${year}`;
  const includeSignatures = options?.includeSignatures !== false;
  const uniqueStaffCount = new Set(records.map(r => r.emp.id)).size;
  const countDisplay =
    records.length !== uniqueStaffCount
      ? `${records.length} Entries (${uniqueStaffCount} Staff)`
      : `${records.length} Active`;

  const totalEmployees = records.length;
  const totalBasic = records.reduce((sum, r) => sum + (r.adj.contractualBasicSalary ?? r.adj.basicSalary ?? r.emp.basicSalary ?? 0), 0);
  const totalGross = records.reduce((sum, r) => sum + (r.adj.grossEarnings ?? 0), 0);
  const totalDeductions = records.reduce((sum, r) => sum + computeAllPayrollDeductions(r.adj), 0);
  const totalNet = records.reduce((sum, r) => sum + (r.netPay ?? r.adj.netSalary ?? 0), 0);

  const reportGroups = groupRecordsForPayrollReport(records, activeCols, groupBy, month, year);
  const firstNumIdx = activeCols.findIndex(c => c.isNumeric && c.id !== 'sno');
  const nonNumColSpan = firstNumIdx > 0 ? firstNumIdx : 1;

  const grandTotals: Record<string, number> = {};
  activeCols.forEach(c => {
    if (c.isNumeric && c.id !== 'sno') {
      grandTotals[c.id] = records.reduce((sum, r, idx) => {
        const val = c.getValue(r, idx, r.periodMonth || month, r.periodYear || year);
        return sum + (typeof val === 'number' ? val : 0);
      }, 0);
    }
  });

  const headerCells = activeCols.map(c => `
    <th style="text-align: ${c.align}; padding: 6px 4px; font-size: 8px; border: 1px solid #1d4ed8; background: #1e40af; color: #ffffff; white-space: nowrap;">
      ${escapeHtml(c.label)}
    </th>
  `).join('');

  const htmlAccent: Record<PayrollReportGroup['accent'], { bg: string; text: string }> = {
    purple: { bg: '#f3e8ff', text: '#6b21a8' },
    sky: { bg: '#e0f2fe', text: '#0369a1' },
    amber: { bg: '#fef3c7', text: '#b45309' },
    blue: { bg: '#eff6ff', text: '#1e40af' },
    emerald: { bg: '#ecfdf5', text: '#065f46' },
    slate: { bg: '#f1f5f9', text: '#334155' }
  };

  let globalIndex = 0;
  let tableBodyContent = '';

  const isConsolidated =
    options?.aggregationMode === 'consolidated' || records.some(r => (r.monthsCount || 1) > 1);
  const overallMonthlyBuckets = !isConsolidated
    ? partitionRecordsByMonth(records, activeCols, month, year)
    : [];
  const hasOverallMultiMonth = !isConsolidated && overallMonthlyBuckets.length > 1;

  const buildHtmlSummaryRow = (label: string, totals: Record<string, number>, styleType: 'month' | 'group') => {
    const bg = styleType === 'month' ? '#f1f5f9' : '#eff6ff';
    const baseText = styleType === 'month' ? '#334155' : '#1e40af';
    const borderCol = styleType === 'month' ? '#cbd5e1' : '#bfdbfe';
    let rowCells = `<td colspan="${nonNumColSpan}" style="padding: 5.5px 6px; font-weight: bold; background: ${bg}; color: ${baseText}; border: 1px solid ${borderCol}; text-align: left;">${escapeHtml(label)}</td>`;

    for (let cIdx = firstNumIdx; cIdx < activeCols.length; cIdx++) {
      const col = activeCols[cIdx];
      if (col.isNumeric && col.id !== 'sno') {
        const totVal = totals[col.id] || 0;
        const totStr = (col.id.includes('Days') || col.id.includes('Hours')) ? totVal.toString() : totVal.toFixed(2);
        const textColor = col.id === 'netSalary' ? '#047857' : col.id === 'totalDeductions' ? '#dc2626' : baseText;
        rowCells += `<td style="padding: 5.5px 4px; text-align: ${col.align}; font-weight: bold; background: ${bg}; color: ${textColor}; border: 1px solid ${borderCol}; white-space: nowrap;">${totStr}</td>`;
      } else {
        rowCells += `<td style="padding: 5.5px 4px; background: ${bg}; border: 1px solid ${borderCol};"></td>`;
      }
    }

    const rowBorder = styleType === 'group' ? 'border-bottom: 2px solid #94a3b8;' : '';
    return `<tr style="${rowBorder}">${rowCells}</tr>`;
  };

  reportGroups.forEach(group => {
    const palette = htmlAccent[group.accent] || htmlAccent.blue;
    const countLabel =
      group.employeeCount !== group.uniqueEmployeeCount
        ? `${group.employeeCount} Entries · ${group.uniqueEmployeeCount} Staff`
        : `${group.employeeCount} Personnel`;

    if (groupBy !== 'none') {
      tableBodyContent += `
        <tr style="background: ${palette.bg}; font-weight: bold; border-top: 2px solid #94a3b8; border-bottom: 1.5px solid #cbd5e1;">
          <td colspan="${activeCols.length}" style="padding: 7px 8px; font-size: 9px; color: ${palette.text}; text-transform: uppercase; letter-spacing: 0.3px;">
            <strong>${escapeHtml(group.title)}</strong> — (${escapeHtml(countLabel)})
          </td>
        </tr>
      `;
    }

    const groupMonthBuckets = !isConsolidated
      ? partitionRecordsByMonth(group.records, activeCols, month, year)
      : [];
    const splitByMonthInsideGroup =
      groupBy !== 'period' && !isConsolidated && groupMonthBuckets.length > 1;

    const appendRecordHtml = (row: ProcessedPayrollExportRow) => {
      globalIndex++;
      const recMonth = row.periodMonth || month;
      const recYear = row.periodYear || year;
      const cells = activeCols.map(col => {
        const val = col.getValue(row, globalIndex - 1, recMonth, recYear);
        let text = String(val !== undefined && val !== null ? val : '');
        if (col.isNumeric && typeof val === 'number') {
          text = (col.id === 'sno' || col.id.includes('Days') || col.id.includes('Hours')) ? val.toString() : val.toFixed(2);
        }
        let style = `text-align: ${col.align}; padding: 4.5px 4px; font-size: 8px; border: 1px solid #e2e8f0; white-space: nowrap;`;
        if (col.id === 'netSalary') {
          style += ' font-weight: bold; color: #047857; background: #ecfdf5;';
        } else if (col.id === 'empNo' || col.id === 'name') {
          style += ' font-weight: 600; color: #0f172a;';
        } else if (col.id === 'unpaidDeduction' || col.id === 'totalDeductions') {
          if (typeof val === 'number' && val > 0) style += ' color: #dc2626; font-weight: 600;';
        }
        return `<td style="${style}">${escapeHtml(text)}</td>`;
      }).join('');

      tableBodyContent += `<tr style="background: ${globalIndex % 2 === 0 ? '#ffffff' : '#f8fafc'};">${cells}</tr>`;
    };

    if (splitByMonthInsideGroup) {
      groupMonthBuckets.forEach(mBucket => {
        mBucket.records.forEach(appendRecordHtml);
        tableBodyContent += buildHtmlSummaryRow(
          `MONTHLY SUB-TOTAL: ${mBucket.label} (${mBucket.employeeCount} Staff)`,
          mBucket.totals,
          'month'
        );
      });
    } else {
      const sortedRecords = hasOverallMultiMonth && groupMonthBuckets.length > 0
        ? groupMonthBuckets.flatMap(b => b.records)
        : group.records;
      sortedRecords.forEach(appendRecordHtml);
    }

    if (groupBy !== 'none') {
      tableBodyContent += buildHtmlSummaryRow(
        `SUB-TOTAL: ${group.title} (${group.employeeCount} ${group.employeeCount !== group.uniqueEmployeeCount ? 'Entries' : 'Staff'})`,
        group.totals,
        'group'
      );
    }
  });

  if (hasOverallMultiMonth && groupBy !== 'period' && groupBy !== 'none' && overallMonthlyBuckets.length > 1) {
    tableBodyContent += `
      <tr style="background: #e0f2fe; font-weight: bold; border-top: 2px solid #7dd3fc; border-bottom: 1.5px solid #7dd3fc;">
        <td colspan="${activeCols.length}" style="padding: 7px 8px; font-size: 9px; color: #0369a1; text-transform: uppercase; letter-spacing: 0.3px;">
          <strong>MONTHLY TOTALS SUMMARY</strong> — (${overallMonthlyBuckets.length} Months)
        </td>
      </tr>
    `;
    overallMonthlyBuckets.forEach(mBucket => {
      tableBodyContent += buildHtmlSummaryRow(
        `MONTHLY TOTAL — ${mBucket.label} (${mBucket.employeeCount} Staff)`,
        mBucket.totals,
        'month'
      );
    });
  }

  let grandTotalRowCells = `<td colspan="${nonNumColSpan}" style="padding: 7px 6px; font-weight: 900; background: #1e40af; color: #fff; border: 1px solid #1e40af; text-align: left;">GRAND TOTAL: WORKFORCE MASTER REGISTER (${escapeHtml(countDisplay)})</td>`;
  
  for (let cIdx = firstNumIdx; cIdx < activeCols.length; cIdx++) {
    const col = activeCols[cIdx];
    if (col.isNumeric && col.id !== 'sno') {
      const totVal = grandTotals[col.id] || 0;
      const totStr = (col.id.includes('Days') || col.id.includes('Hours')) ? totVal.toString() : totVal.toFixed(2);
      const textColor = col.id === 'netSalary' ? '#fef08a' : '#ffffff';
      grandTotalRowCells += `<td style="padding: 7px 4px; text-align: ${col.align}; font-weight: 900; background: #1e40af; color: ${textColor}; border: 1px solid #1e40af; white-space: nowrap;">${totStr}</td>`;
    } else {
      grandTotalRowCells += `<td style="padding: 7px 4px; background: #1e40af; color: #fff; border: 1px solid #1e40af;"></td>`;
    }
  }

  tableBodyContent += `<tr>${grandTotalRowCells}</tr>`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <title>Payroll Statement - ${escapeHtml(periodTitle)}</title>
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
        <div class="company-info">
          <img src="${resolvePayrollLogoForImg(company)}" alt="Logo" class="company-logo" onerror="this.onerror=null;this.src='${COMPANY_LOGO_DATA_URL}';" />
          <div>
            <h2 class="company-name">${escapeHtml(company.name)}</h2>
            <div class="company-cr">CR NUMBER: ${escapeHtml(company.crNumber || '')}, ${escapeHtml(company.address || ', Doha')}.</div>
          </div>
        </div>

        <div class="header-center">
          <h1 class="statement-title">PAYROLL STATEMENT: ${escapeHtml(periodTitle)}</h1>
          <div class="statement-subtitle">${escapeHtml(options?.periodRangeText || 'Qatar Labour Law & WPS Standard Master Register')}</div>
          <div class="statement-heads">${escapeHtml(options?.filterSummary || 'HO Staff • Site Technical Staff • Site Workers & Crew')}</div>
        </div>

        <div class="header-right">
          <div class="badge-pill">Records: ${escapeHtml(countDisplay)}</div>
          <div>Headings: ${activeCols.length} Columns</div>
          <div>Generated: ${new Date().toLocaleDateString()}</div>
        </div>
      </div>

      <div class="metric-strip">
        <div>Records / Staff: <span style="color:#1e40af; font-weight:bold;">${totalEmployees !== uniqueStaffCount ? `${totalEmployees} / ${uniqueStaffCount}` : totalEmployees}</span></div>
        <div>Basic Pool: <span style="color:#1e40af; font-weight:bold;">QAR ${totalBasic.toLocaleString(undefined, {minimumFractionDigits:2, maximumFractionDigits:2})}</span></div>
        <div>Gross Earnings: <span style="color:#1e40af; font-weight:bold;">QAR ${totalGross.toLocaleString(undefined, {minimumFractionDigits:2, maximumFractionDigits:2})}</span></div>
        <div>Total Deductions: <span style="color:#dc2626; font-weight:bold;">QAR ${totalDeductions.toLocaleString(undefined, {minimumFractionDigits:2, maximumFractionDigits:2})}</span></div>
        <div>Net Disbursal Pool: <span style="color:#047857; font-weight:bold; font-size:9px;">QAR ${totalNet.toLocaleString(undefined, {minimumFractionDigits:2, maximumFractionDigits:2})}</span></div>
      </div>

      <table>
        <thead>
          <tr>${headerCells}</tr>
        </thead>
        <tbody>
          ${tableBodyContent}
        </tbody>
      </table>

      ${includeSignatures ? `
      <div class="footer-sigs">
        <div><strong>Prepared By:</strong> Payroll & Accounts Officer</div>
        <div><strong>Verified By:</strong> HR & Admin Manager (Authorized Signatory)</div>
        <div><strong>Approved By:</strong> General Manager / Director (General Manager)</div>
      </div>
      ` : ''}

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

  // Hidden iframe print (iFrame-friendly, avoids window.open blockers)
  let printedInIframe = false;
  try {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          printedInIframe = true;
        } catch (iframeErr) {
          console.warn('Iframe print blocked by sandbox restrictions, downloading PDF report:', iframeErr);
          exportCustomMonthlyPayrollToPDF(records, company, month, year, {
            selectedColumnIds,
            includeSignatures,
            includeWpsFooter: options?.includeWpsFooter !== false,
            ...options
          });
        } finally {
          setTimeout(() => {
            if (document.body.contains(iframe)) document.body.removeChild(iframe);
          }, 3500);
        }
      }, 500);
      return;
    }
  } catch (err) {
    console.warn('Iframe print setup failed:', err);
  }

  if (!printedInIframe) {
    exportCustomMonthlyPayrollToPDF(records, company, month, year, {
      selectedColumnIds,
      includeSignatures,
      includeWpsFooter: options?.includeWpsFooter !== false,
      ...options
    });
  }
}

// Backward compatibility export aliases (use default selected master payroll heads)
export const exportMonthlyPayrollToExcel = (records: ProcessedPayrollExportRow[], company: CompanyProfile, month: string, year: number) => {
  exportCustomMonthlyPayrollToExcel(
    records,
    company,
    month,
    year,
    ALL_PAYROLL_COLUMNS.filter(c => c.defaultSelected).map(c => c.id)
  );
};

export const exportMonthlyPayrollToPDF = (records: ProcessedPayrollExportRow[], company: CompanyProfile, month: string, year: number) => {
  exportCustomMonthlyPayrollToPDF(records, company, month, year, {
    selectedColumnIds: ALL_PAYROLL_COLUMNS.filter(c => c.defaultSelected).map(c => c.id),
    includeSignatures: true,
    includeWpsFooter: true
  });
};

