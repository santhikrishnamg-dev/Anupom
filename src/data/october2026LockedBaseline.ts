import {
  Employee,
  MonthlyOvertimeRecord,
  MonthlyPayrollApproval,
  PayrollAdjustmentRecord,
  PayrollAuditLogEntry
} from '../types';

export interface October2026BaselineRowDef {
  sno: number;
  empNo: string;
  name: string;
  qid: string;
  designation: string;
  deptProject: string;
  doj: string;
  bankName: string;
  payrollHead: 'HO Staff' | 'Site Staff' | 'Site Workers';
  basicSalary: number;
  housingAllowance: number;
  foodAllowance: number;
  transportAllowance: number;
  otherAllowance: number;
  contractualOtherAllowance?: number;
  fixedOtAllowance: number;
  totalCalendarDays: number;
  daysPresent: number;
  unpaidDays: number;
  earnedBasicSalary: number;
  leaveSalaryAmount: number;
  fixedOtEarned: number;
  normalOtHours: number;
  normalOtAmount: number;
  specialOtHours: number;
  specialOtAmount: number;
  arrearsAmount: number;
  grossEarnings: number;
  unpaidDeduction: number;
  salaryAdvanceRecovery: number;
  loanRecovery: number;
  otherDeduction: number;
  totalDeductions: number;
  netSalary: number;
}

/**
 * Legacy locked payroll baseline removed for clean Anupom Trading & Contracting Company onboarding.
 */
export const OCT_2026_LOCKED_ROWS: readonly October2026BaselineRowDef[] = [];

export const OCT_2026_LOCKED_TOTALS = {
  staffCount: 0,
  basicPool: 0,
  allowancesPool: 0,
  grossPool: 0,
  deductionsPool: 0,
  netPool: 0
} as const;

export function buildOctober2026LockedBaseline(_employees: Employee[] = []): {
  adjustments: Record<string, PayrollAdjustmentRecord>;
  approval: MonthlyPayrollApproval;
  overtimeRecords: MonthlyOvertimeRecord[];
  auditEntry: PayrollAuditLogEntry;
} {
  const nowIso = new Date().toISOString();
  const approval: MonthlyPayrollApproval = {
    month: 'October',
    year: 2026,
    status: 'Draft',
    preparedBy: { name: '', role: '', date: '' },
    locked: false,
    baselineRestored: false,
    lastModifiedAt: nowIso,
    lastModifiedBy: 'System'
  };
  const auditEntry: PayrollAuditLogEntry = {
    id: `audit-baseline-removed-${Date.now()}`,
    periodKey: 'October_2026',
    month: 'October',
    year: 2026,
    timestamp: nowIso,
    actorName: 'System',
    actorRole: 'System',
    action: 'BASELINE_LOCK',
    reason: 'No legacy payroll baseline loaded.',
    afterNetPool: 0,
    summary: 'Legacy baseline disabled for Anupom Trading & Contracting Company.'
  };
  return { adjustments: {}, approval, overtimeRecords: [], auditEntry };
}
