import { 
  Employee, 
  PayrollAdjustmentRecord, 
  LoanRecord, 
  LeaveRequest, 
  AttendanceRecord,
  EmployeeCareerHistoryRecord,
  MonthlyPayrollApproval
} from '../types';
import { calculateEmployeeLeavePayrollImpact } from './leavePayrollSync';
import { calculateAllOvertime, calculateProratedOtherAllowance } from './overtimeCalculator';
import { getEffectiveEmployeeSalaryForMonth } from './careerHistoryUtils';
import {
  daysInCalendarMonth,
  enumerateISODates,
  isEmployeeRecordActive,
  roundQAR,
} from './qatarDateMoney';
import type {
  EmployeeRateHistoryRecord,
  PayrollSettings,
  TimesheetRecord,
} from '../types/operationsTypes';
import {
  DEFAULT_PAYROLL_SETTINGS,
  calculateHourlyEmployeePayroll,
  mapHourlyResultToAdjustmentRecord,
  normalizePeriodKeyYYYYMM,
} from './hourlyPayrollEngine';
import { summarizeEmployeeAttendanceMonth } from './attendanceRealtimeBridge';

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
  return daysInCalendarMonth(year, monthIndex + 1);
};

export interface PayrollLookupIndex {
  leavesByEmpId: Map<string, LeaveRequest[]>;
  leavesByEmpNo: Map<string, LeaveRequest[]>;
  attendanceByEmpId: Map<string, AttendanceRecord[]>;
  attendanceByEmpNo: Map<string, AttendanceRecord[]>;
  activeLoansByEmpId: Map<string, LoanRecord[]>;
  historyByEmpId: Map<string, EmployeeCareerHistoryRecord[]>;
  historyByEmpNo: Map<string, EmployeeCareerHistoryRecord[]>;
}

const pushToMap = <T>(map: Map<string, T[]>, key: string | undefined, item: T) => {
  if (!key) return;
  const arr = map.get(key);
  if (arr) arr.push(item);
  else map.set(key, [item]);
};

export function createPayrollLookupIndex(params: {
  leaveRequests?: LeaveRequest[];
  attendanceRecords?: AttendanceRecord[];
  loans?: LoanRecord[];
  employeeHistory?: EmployeeCareerHistoryRecord[];
}): PayrollLookupIndex {
  const leavesByEmpId = new Map<string, LeaveRequest[]>();
  const leavesByEmpNo = new Map<string, LeaveRequest[]>();
  for (const r of params.leaveRequests || []) {
    pushToMap(leavesByEmpId, r.employeeId, r);
    if (r.empNo && r.empNo !== r.employeeId) pushToMap(leavesByEmpNo, r.empNo, r);
  }

  const attendanceByEmpId = new Map<string, AttendanceRecord[]>();
  const attendanceByEmpNo = new Map<string, AttendanceRecord[]>();
  for (const r of params.attendanceRecords || []) {
    pushToMap(attendanceByEmpId, r.employeeId, r);
    if (r.empNo && r.empNo !== r.employeeId) pushToMap(attendanceByEmpNo, r.empNo, r);
  }

  const activeLoansByEmpId = new Map<string, LoanRecord[]>();
  for (const l of params.loans || []) {
    if (l.status === 'Active') {
      pushToMap(activeLoansByEmpId, l.employeeId, l);
    }
  }

  const historyByEmpId = new Map<string, EmployeeCareerHistoryRecord[]>();
  const historyByEmpNo = new Map<string, EmployeeCareerHistoryRecord[]>();
  for (const h of params.employeeHistory || []) {
    pushToMap(historyByEmpId, h.employeeId, h);
    if (h.employeeNumber && h.employeeNumber !== h.employeeId) pushToMap(historyByEmpNo, h.employeeNumber, h);
  }

  return {
    leavesByEmpId,
    leavesByEmpNo,
    attendanceByEmpId,
    attendanceByEmpNo,
    activeLoansByEmpId,
    historyByEmpId,
    historyByEmpNo
  };
}

export interface CalculateEmployeePayrollParams {
  emp: Employee;
  month: string;
  year: number;
  adjustments?: Record<string, PayrollAdjustmentRecord>;
  loans?: LoanRecord[];
  leaveRequests?: LeaveRequest[];
  attendanceRecords?: AttendanceRecord[];
  employeeHistory?: EmployeeCareerHistoryRecord[];
  approval?: MonthlyPayrollApproval;
  payrollApprovals?: Record<string, MonthlyPayrollApproval>;
  lookupIndex?: PayrollLookupIndex;
  timesheets?: TimesheetRecord[];
  employeeRateHistory?: EmployeeRateHistoryRecord[];
  payrollSettings?: PayrollSettings;
}

export interface EmployeePayrollCalculationResult {
  adj: PayrollAdjustmentRecord;
  allowancesTotal: number;
  deductionsTotal: number;
  grossPayable: number;
  netPayable: number;
  workingDays: number;
}

/**
 * Calculates the exact, authoritative payroll record for an employee for any month and year.
 * Links live attendance punches (absences & half-days), approved leave (unpaid & paid leave),
 * active loans/salary advances, overtime formulas, manual payroll adjustments, and dynamic career history salary changes.
 * When a payroll period is Locked (or Approved by GM), returns the frozen snapshot/stored record verbatim without live recalculation.
 */
/**
 * Computes ALL payroll deductions from Contract Salary or Gross Salary:
 * - Contract Salary deductions: Unpaid/LOP, GP Expiry allowances, Sick Leave allowances,
 *   prorated Other Allowance deduction, and prorated Fixed OT deduction
 * - Gross Salary deductions: Salary Advance recovery, Loan recovery, Penalty/Fine, Other deductions
 */
export function computeAllPayrollDeductions(adj: Partial<PayrollAdjustmentRecord>): number {
  const contractualOther =
    adj.contractualOtherAllowance !== undefined
      ? adj.contractualOtherAllowance
      : (adj.otherAllowance ?? 0);
  const earnedOther = adj.otherAllowanceEarned ?? adj.otherAllowance ?? contractualOther;
  const otherAllowDed = Math.max(
    0,
    adj.otherAllowanceDeduction !== undefined
      ? adj.otherAllowanceDeduction
      : roundQAR(contractualOther - earnedOther)
  );

  const contractualFixedOt = adj.fixedOtAllowance ?? 0;
  const earnedFixedOt = adj.fixedOtEarned ?? contractualFixedOt;
  const fixedOtDed = Math.max(
    0,
    adj.fixedOtDeduction !== undefined
      ? adj.fixedOtDeduction
      : roundQAR(contractualFixedOt - earnedFixedOt)
  );

  return roundQAR(
    Math.max(0, adj.unpaidDeduction || 0) +
    Math.max(0, adj.gpExpiryAllowanceDeduction || 0) +
    Math.max(0, adj.slAllowanceDeduction || 0) +
    otherAllowDed +
    fixedOtDed +
    Math.max(0, adj.salaryAdvanceRecovery || 0) +
    Math.max(0, adj.loanRecovery || 0) +
    Math.max(0, adj.penaltyDeduction || 0) +
    Math.max(0, adj.otherDeduction || 0)
  );
}

export function calculateEmployeePayrollRecord({
  emp,
  month,
  year,
  adjustments = {},
  loans = [],
  leaveRequests = [],
  attendanceRecords = [],
  employeeHistory = [],
  approval,
  payrollApprovals,
  lookupIndex,
  timesheets,
  employeeRateHistory,
  payrollSettings
}: CalculateEmployeePayrollParams): EmployeePayrollCalculationResult {
  const key = `${month}_${year}_${emp.id}`;
  const periodKey = `${month}_${year}`;
  const effectiveApproval = approval || payrollApprovals?.[periodKey];
  const isPeriodLocked = Boolean(effectiveApproval?.locked || effectiveApproval?.status === 'Approved by GM');

  if (isPeriodLocked) {
    const lockedRow = effectiveApproval?.lockedSnapshot?.rows?.[emp.id];
    if (lockedRow) {
      const contractualOther = lockedRow.contractualOtherAllowance ?? lockedRow.otherAllowance ?? 0;
      const earnedOther = lockedRow.otherAllowanceEarned ?? lockedRow.otherAllowance ?? contractualOther;
      const otherAllowanceDeduction = lockedRow.otherAllowanceDeduction !== undefined
        ? lockedRow.otherAllowanceDeduction
        : Math.max(0, roundQAR(contractualOther - earnedOther));
      const fixedOtDeduction = lockedRow.fixedOtDeduction !== undefined
        ? lockedRow.fixedOtDeduction
        : Math.max(0, roundQAR((lockedRow.fixedOtAllowance ?? 0) - (lockedRow.fixedOtEarned ?? lockedRow.fixedOtAllowance ?? 0)));
      const totalDeductions = computeAllPayrollDeductions({
        ...lockedRow,
        otherAllowanceDeduction,
        fixedOtDeduction
      });
      const frozenAdj: PayrollAdjustmentRecord = {
        ...lockedRow,
        otherAllowanceDeduction,
        fixedOtDeduction,
        totalDeductions,
        netPayable: lockedRow.netSalary ?? lockedRow.netPayable ?? 0
      };
      const fixedAllowances =
        (frozenAdj.housingAllowance || 0) +
        (frozenAdj.foodAllowance || 0) +
        (frozenAdj.transportAllowance || 0) +
        (frozenAdj.otherAllowance || 0);
      const allowancesTotal = fixedAllowances + (frozenAdj.otAmount || 0) + (frozenAdj.arrearsAmount || 0);
      return {
        adj: frozenAdj,
        allowancesTotal,
        deductionsTotal: totalDeductions,
        grossPayable: frozenAdj.grossEarnings ?? 0,
        netPayable: frozenAdj.netSalary ?? frozenAdj.netPayable ?? 0,
        workingDays: frozenAdj.daysPresent ?? 0
      };
    }

    if (effectiveApproval?.lockedSnapshot?.employeeIds && effectiveApproval.lockedSnapshot.employeeIds.length > 0) {
      const totalCal = getDaysInMonth(month, year);
      const zeroAdj: PayrollAdjustmentRecord = {
        id: key,
        employeeId: emp.id,
        month,
        year,
        contractualBasicSalary: emp.basicSalary || 0,
        basicSalary: 0,
        earnedBasicSalary: 0,
        housingAllowance: 0,
        foodAllowance: 0,
        transportAllowance: 0,
        contractualOtherAllowance: 0,
        otherAllowance: 0,
        otherAllowanceEarned: 0,
        otherAllowanceDeduction: 0,
        fixedOtAllowance: 0,
        fixedOtEarned: 0,
        fixedOtDeduction: 0,
        otHoursNormal: 0,
        normalOtHours: 0,
        normalOtAmount: 0,
        otHoursSpecial: 0,
        specialOtHours: 0,
        specialOtAmount: 0,
        otHoursRamadan: 0,
        ramadanOtAmount: 0,
        otAmount: 0,
        arrearsAmount: 0,
        arrearsDescription: '',
        daysPresent: 0,
        unpaidDays: totalCal,
        unpaidDeduction: 0,
        gpExpiryDays: 0,
        gpExpiryAllowanceDeduction: 0,
        sickLeaveDays: 0,
        slAllowanceDeduction: 0,
        salaryAdvanceRecovery: 0,
        loanRecovery: 0,
        penaltyDeduction: 0,
        otherDeduction: 0,
        deductionNotes: 'Not part of locked payroll snapshot',
        grossEarnings: 0,
        totalDeductions: 0,
        netSalary: 0,
        netPayable: 0,
        status: 'Approved'
      };
      return {
        adj: zeroAdj,
        allowancesTotal: 0,
        deductionsTotal: 0,
        grossPayable: 0,
        netPayable: 0,
        workingDays: 0
      };
    }

    if (adjustments[key]) {
      const stored = adjustments[key];
      const contractualOther = stored.contractualOtherAllowance ?? stored.otherAllowance ?? 0;
      const earnedOther = stored.otherAllowanceEarned ?? stored.otherAllowance ?? contractualOther;
      const otherAllowanceDeduction = stored.otherAllowanceDeduction !== undefined
        ? stored.otherAllowanceDeduction
        : Math.max(0, roundQAR(contractualOther - earnedOther));
      const fixedOtDeduction = stored.fixedOtDeduction !== undefined
        ? stored.fixedOtDeduction
        : Math.max(0, roundQAR((stored.fixedOtAllowance ?? 0) - (stored.fixedOtEarned ?? stored.fixedOtAllowance ?? 0)));
      const totalDeductions = computeAllPayrollDeductions({
        ...stored,
        otherAllowanceDeduction,
        fixedOtDeduction
      });
      const frozenAdj: PayrollAdjustmentRecord = {
        ...stored,
        otherAllowanceDeduction,
        fixedOtDeduction,
        totalDeductions,
        netPayable: stored.netSalary ?? stored.netPayable ?? 0
      };
      const fixedAllowances =
        (frozenAdj.housingAllowance || 0) +
        (frozenAdj.foodAllowance || 0) +
        (frozenAdj.transportAllowance || 0) +
        (frozenAdj.otherAllowance || 0);
      const allowancesTotal = fixedAllowances + (frozenAdj.otAmount || 0) + (frozenAdj.arrearsAmount || 0);
      return {
        adj: frozenAdj,
        allowancesTotal,
        deductionsTotal: totalDeductions,
        grossPayable: frozenAdj.grossEarnings ?? 0,
        netPayable: frozenAdj.netSalary ?? frozenAdj.netPayable ?? 0,
        workingDays: frozenAdj.daysPresent ?? 0
      };
    }
  }

  // Prompt 4: Hourly pay type employees are paid strictly from APPROVED timesheets & effective-dated hourly rates.
  // Monthly pay type employees continue using the existing calculation below untouched.
  if (emp.payType === 'Hourly' && Array.isArray(timesheets)) {
    const stored = adjustments[key];
    const tsPeriodKey = normalizePeriodKeyYYYYMM(month, year);
    const empLoansSlice = lookupIndex
      ? (lookupIndex.activeLoansByEmpId.get(emp.id) || [])
      : loans;

    const calc = calculateHourlyEmployeePayroll({
      employee: emp,
      periodKey: tsPeriodKey,
      timesheets,
      rateHistory: employeeRateHistory || [],
      settings: payrollSettings || DEFAULT_PAYROLL_SETTINGS,
      manualAdditions: {
        approvedPaidLeave: stored?.manualPaidLeaveAddition ?? stored?.leaveSalaryAmount ?? 0,
        allowances: stored?.manualAllowanceAddition ?? 0,
        minWageAdjustment: stored?.minWageAdjustmentAmount ?? 0,
        notes: stored?.manualAdditionNotes,
      },
    });

    if ('exception' in calc) {
      const excludedAdj: PayrollAdjustmentRecord = {
        id: key,
        employeeId: emp.id,
        month,
        year,
        payType: 'Hourly',
        hourlyExcluded: true,
        hourlyExceptionReason: calc.exception.message,
        contractualBasicSalary: roundQAR(emp.basicSalary || 0),
        basicSalary: 0,
        earnedBasicSalary: 0,
        housingAllowance: 0,
        foodAllowance: 0,
        transportAllowance: 0,
        contractualOtherAllowance: 0,
        otherAllowance: 0,
        otherAllowanceEarned: 0,
        otherAllowanceDeduction: 0,
        fixedOtAllowance: 0,
        fixedOtEarned: 0,
        fixedOtDeduction: 0,
        otHoursNormal: 0,
        normalOtHours: 0,
        normalOtAmount: 0,
        otHoursSpecial: 0,
        specialOtHours: 0,
        specialOtAmount: 0,
        otHoursRamadan: 0,
        ramadanOtAmount: 0,
        otAmount: 0,
        arrearsAmount: 0,
        daysPresent: 0,
        unpaidDays: 0,
        unpaidDeduction: 0,
        gpExpiryDays: 0,
        gpExpiryAllowanceDeduction: 0,
        sickLeaveDays: 0,
        slAllowanceDeduction: 0,
        salaryAdvanceRecovery: 0,
        loanRecovery: 0,
        penaltyDeduction: 0,
        otherDeduction: 0,
        deductionNotes: calc.exception.message,
        grossEarnings: 0,
        totalDeductions: 0,
        netSalary: 0,
        netPayable: 0,
        status: 'Draft',
      };
      return {
        adj: excludedAdj,
        allowancesTotal: 0,
        deductionsTotal: 0,
        grossPayable: 0,
        netPayable: 0,
        workingDays: 0,
      };
    }

    const hourlyAdj = mapHourlyResultToAdjustmentRecord({
      employee: emp,
      month,
      year,
      result: calc.result,
      stored,
      loans: empLoansSlice,
    });
    const hourlyAdditions =
      (hourlyAdj.otAmount || 0) +
      (hourlyAdj.otherAllowance || 0) +
      (hourlyAdj.arrearsAmount || 0) +
      (hourlyAdj.leaveSalaryAmount || 0);
    return {
      adj: hourlyAdj,
      allowancesTotal: hourlyAdditions,
      deductionsTotal: hourlyAdj.totalDeductions,
      grossPayable: hourlyAdj.grossEarnings,
      netPayable: hourlyAdj.netSalary,
      workingDays: hourlyAdj.daysPresent,
    };
  }

  const totalCalendarDays = getDaysInMonth(month, year);

  const empLeaves = lookupIndex
    ? (() => {
        const byId = lookupIndex.leavesByEmpId.get(emp.id);
        const byNo = emp.empNo ? lookupIndex.leavesByEmpNo.get(emp.empNo) : undefined;
        if (!byId && !byNo) return [];
        if (byId && !byNo) return byId;
        if (!byId && byNo) return byNo;
        const seen = new Set(byId!);
        const merged = [...byId!];
        for (const r of byNo!) if (!seen.has(r)) merged.push(r);
        return merged;
      })()
    : leaveRequests;

  const empAttendance = lookupIndex
    ? (() => {
        const byId = lookupIndex.attendanceByEmpId.get(emp.id);
        const byNo = emp.empNo ? lookupIndex.attendanceByEmpNo.get(emp.empNo) : undefined;
        if (!byId && !byNo) return [];
        if (byId && !byNo) return byId;
        if (!byId && byNo) return byNo;
        const seen = new Set(byId!);
        const merged = [...byId!];
        for (const r of byNo!) if (!seen.has(r)) merged.push(r);
        return merged;
      })()
    : attendanceRecords;

  const empHistorySlice = lookupIndex
    ? (() => {
        const byId = lookupIndex.historyByEmpId.get(emp.id);
        const byNo = emp.empNo ? lookupIndex.historyByEmpNo.get(emp.empNo) : undefined;
        if (!byId && !byNo) return [];
        if (byId && !byNo) return byId;
        if (!byId && byNo) return byNo;
        const seen = new Set(byId!);
        const merged = [...byId!];
        for (const r of byNo!) if (!seen.has(r)) merged.push(r);
        return merged;
      })()
    : employeeHistory;

  const empLoansSlice = lookupIndex
    ? (lookupIndex.activeLoansByEmpId.get(emp.id) || [])
    : loans;

  // Dynamic salary resolution according to Career Revisions & effective date
  const effSalary = getEffectiveEmployeeSalaryForMonth(emp, month, year, empHistorySlice);

  const basic = effSalary.basicSalary;
  const housing = effSalary.housingAllowance;
  const food = effSalary.foodAllowance;
  const transport = effSalary.transportAllowance;
  const other = effSalary.otherAllowance;
  const fixedOtAllowance = effSalary.otAllowance ?? 0;
  const totalMonthlySalary = basic + housing + food + transport + other;

  // Current payroll month boundaries
  const monthIdx = parseMonthIndex(month);
  const monthNumStr = String(monthIdx + 1).padStart(2, '0');
  const monthStartStr = `${year}-${monthNumStr}-01`;
  const monthEndStr = `${year}-${monthNumStr}-${String(totalCalendarDays).padStart(2, '0')}`;

  // Get effective last working day & effective DOJ
  // Only honor emp.lastWorkingDay when the employee is actually separated/inactive/on-leave or EOSB-settled.
  // Active/Probation employees must never be erroneously prorated by a stray or leftover lastWorkingDay field.
  const empStatusNorm = (emp.status || 'Active').toLowerCase().trim();
  const canHonorEmpLwd =
    empStatusNorm === 'inactive' ||
    empStatusNorm === 'terminated' ||
    empStatusNorm === 'resigned' ||
    empStatusNorm === 'separated' ||
    empStatusNorm === 'left' ||
    empStatusNorm === 'on leave' ||
    Boolean(emp.eosbSettled);
  const storedLastWorkDay = adjustments[key]?.lastWorkingDay;
  const effectiveLastWorkingDay = storedLastWorkDay || (canHonorEmpLwd ? emp.lastWorkingDay : undefined);
  const effectiveDoj = emp.doj;

  let defaultUnpaidDays = 0;
  let startDayInMonth = 1;
  let endDayInMonth = totalCalendarDays;
  let dojProrateNote = '';

  if (effectiveDoj) {
    if (effectiveDoj > monthEndStr) {
      startDayInMonth = totalCalendarDays + 1;
      dojProrateNote = `Joined after payroll month (${effectiveDoj})`;
    } else if (effectiveDoj >= monthStartStr && effectiveDoj <= monthEndStr) {
      const joinDay = parseInt(effectiveDoj.split('-')[2], 10);
      startDayInMonth = Math.min(totalCalendarDays, Math.max(1, joinDay));
      dojProrateNote = `Joined mid-month on ${effectiveDoj}`;
    }
  }

  if (effectiveLastWorkingDay) {
    if (effectiveLastWorkingDay < monthStartStr) {
      endDayInMonth = 0;
    } else if (effectiveLastWorkingDay >= monthStartStr && effectiveLastWorkingDay <= monthEndStr) {
      const lastDay = parseInt(effectiveLastWorkingDay.split('-')[2], 10);
      endDayInMonth = Math.min(totalCalendarDays, Math.max(0, lastDay));
    }
  } else if (!isEmployeeRecordActive(emp) && empStatusNorm !== 'on leave') {
    endDayInMonth = 0;
  }

  const calculatedWorkedDays = Math.max(0, Math.min(totalCalendarDays, endDayInMonth - startDayInMonth + 1));
  defaultUnpaidDays = Math.max(0, totalCalendarDays - calculatedWorkedDays);

  // 1. Calculate approved unpaid leave requests overlapping with this payroll month
  const empApprovedUnpaidLeaves = empLeaves.filter(r => 
    (r.employeeId === emp.id || r.empNo === emp.empNo) &&
    r.status === 'Approved' &&
    (r.leaveType === 'Unpaid' || (r.leaveType as string) === 'Unpaid Leave' || r.leaveType === 'Hajj')
  );

  const leaveImpact = calculateEmployeeLeavePayrollImpact(emp, empLeaves, month, year);

  const unpaidDatesSet = new Set<string>();
  empApprovedUnpaidLeaves.forEach(req => {
    const sDate = req.startDate < monthStartStr ? monthStartStr : req.startDate;
    const eDate = req.endDate > monthEndStr ? monthEndStr : req.endDate;
    if (sDate <= eDate) {
      enumerateISODates(sDate, eDate).forEach(dStr => {
        if (dStr >= monthStartStr && dStr <= monthEndStr) {
          unpaidDatesSet.add(dStr);
        }
      });
    }
  });

  leaveImpact.lopDates.forEach(d => unpaidDatesSet.add(d));
  const approvedUnpaidLeaveDays = unpaidDatesSet.size;

  // 2. Calculate live attendance records for this employee within this payroll month (clamped by DOJ & LWD)
  const monthAttendanceRecords = empAttendance.filter(r => 
    (r.employeeId === emp.id || r.empNo === emp.empNo) && 
    r.date >= monthStartStr && 
    r.date <= monthEndStr &&
    (!effectiveDoj || r.date >= effectiveDoj) &&
    (!effectiveLastWorkingDay || r.date <= effectiveLastWorkingDay)
  );

  let bioAbsentCount = 0;
  let bioHalfDayCount = 0;
  monthAttendanceRecords.forEach(r => {
    if (r.status === 'Absent' || (r.status as string) === 'Unpaid Leave') {
      unpaidDatesSet.add(r.date);
      bioAbsentCount++;
    } else if (r.status === 'Half Day') {
      bioHalfDayCount++;
    }
  });

  const gpExpiryCount = monthAttendanceRecords.filter(r => 
    r.status === 'GP Expiry'
  ).length;

  const sickLeaveCount = monthAttendanceRecords.filter(r => 
    !r.isLockedByApprovedLeave &&
    !r.approvedLeaveId &&
    (r.status === 'Sick Leave' || (r.status as string) === 'SL' || (r.status as string) === 'Sick Leave (SL)')
  ).length;

  const liveAttSummary = summarizeEmployeeAttendanceMonth({
    attendanceRecords: monthAttendanceRecords,
    employee: emp,
    startISO: effectiveDoj && effectiveDoj > monthStartStr ? effectiveDoj : monthStartStr,
    endISO: effectiveLastWorkingDay && effectiveLastWorkingDay < monthEndStr ? effectiveLastWorkingDay : monthEndStr,
    holidays: [],
  });

  const totalAttendanceAbsentDays = unpaidDatesSet.size + (bioHalfDayCount * 0.5);
  const baseProratedUnpaidDays = Math.max(0, totalCalendarDays - calculatedWorkedDays);
  const combinedCalculatedUnpaidDays = Math.min(totalCalendarDays, baseProratedUnpaidDays + totalAttendanceAbsentDays);
  defaultUnpaidDays = combinedCalculatedUnpaidDays;

  const noteParts: string[] = [];
  if (dojProrateNote) {
    noteParts.push(`${dojProrateNote} (${calculatedWorkedDays}/${totalCalendarDays} worked days)`);
  }
  if (effectiveLastWorkingDay) {
    noteParts.push(`Last working day: ${effectiveLastWorkingDay}`);
  }
  if (leaveImpact.lopDays > 0) {
    noteParts.push(`Approved Loss of Pay (LOP): ${leaveImpact.lopDays} day(s)`);
  } else if (approvedUnpaidLeaveDays > 0) {
    noteParts.push(`Approved Unpaid Leave: ${approvedUnpaidLeaveDays} day(s)`);
  }
  if (leaveImpact.paidLeaveDays > 0) {
    noteParts.push(`Approved Paid Leave: ${leaveImpact.paidLeaveDays} day(s) (Leave Salary: QAR ${leaveImpact.leaveSalaryAmount.toFixed(2)})`);
  }
  if (bioAbsentCount > 0 || bioHalfDayCount > 0) {
    const absentDetails: string[] = [];
    if (bioAbsentCount > 0) absentDetails.push(`${bioAbsentCount} full day(s) Absent`);
    if (bioHalfDayCount > 0) absentDetails.push(`${bioHalfDayCount} Half Day(s) (0.5)`);
    noteParts.push(`Attendance: ${absentDetails.join(', ')}`);
  }
  if (totalAttendanceAbsentDays > 0) {
    noteParts.push(`(${totalAttendanceAbsentDays}d total unpaid deduction)`);
  }
  if (gpExpiryCount > 0) {
    noteParts.push(`GP Expiry: ${gpExpiryCount} day(s)`);
  }
  if (sickLeaveCount > 0) {
    noteParts.push(`Sick Leave (SL): ${sickLeaveCount} day(s) (Basic salary only; allowances excluded)`);
  }
  if (liveAttSummary.normalOtHours > 0 || liveAttSummary.specialOtHours > 0) {
    const otParts: string[] = [];
    if (liveAttSummary.normalOtHours > 0) otParts.push(`${liveAttSummary.normalOtHours.toFixed(2)}h N-OT`);
    if (liveAttSummary.specialOtHours > 0) otParts.push(`${liveAttSummary.specialOtHours.toFixed(2)}h Fri/Hol OT`);
    noteParts.push(`Live Attendance OT: ${otParts.join(', ')}`);
  }
  const defaultDeductionNote = noteParts.join(' | ');

  let adjResult: PayrollAdjustmentRecord;

  if (adjustments[key]) {
    const stored = adjustments[key];
    const sBasic = effSalary.hasCareerChange ? effSalary.basicSalary : (stored.basicSalary ?? basic);
    const sHousing = effSalary.hasCareerChange ? effSalary.housingAllowance : (stored.housingAllowance ?? housing);
    const sFood = effSalary.hasCareerChange ? effSalary.foodAllowance : (stored.foodAllowance ?? food);
    const sTransport = effSalary.hasCareerChange ? effSalary.transportAllowance : (stored.transportAllowance ?? transport);
    const contractualOther = effSalary.hasCareerChange 
      ? effSalary.otherAllowance 
      : (stored.contractualOtherAllowance !== undefined 
          ? stored.contractualOtherAllowance 
          : (stored.otherAllowance !== undefined ? stored.otherAllowance : other));
    const sBaseSalary = sBasic + sHousing + sFood + sTransport;

    let unpaidDays = combinedCalculatedUnpaidDays;
    if (effectiveDoj && effectiveDoj > monthEndStr) {
      unpaidDays = totalCalendarDays;
    } else if (effectiveLastWorkingDay && effectiveLastWorkingDay < monthStartStr) {
      unpaidDays = totalCalendarDays;
    } else if (stored.unpaidDays !== undefined && stored.unpaidDays > combinedCalculatedUnpaidDays) {
      unpaidDays = Math.min(totalCalendarDays, stored.unpaidDays);
    }

    const gpExpiryDays = stored.gpExpiryDays !== undefined ? stored.gpExpiryDays : gpExpiryCount;
    const sickLeaveDays = stored.sickLeaveDays !== undefined ? stored.sickLeaveDays : sickLeaveCount;

    // Prorate Other Allowance based on eligible attendance days and total monthly calendar days
    const {
      otherAllowanceEarned,
      otherAllowanceDeduction
    } = calculateProratedOtherAllowance(
      contractualOther,
      totalCalendarDays,
      unpaidDays,
      gpExpiryDays,
      sickLeaveDays
    );
    const sOther = otherAllowanceEarned;

    const sMonthlyCoreAllowances = sHousing + sFood + sTransport;
    const dailyAllowanceRate = totalCalendarDays > 0 ? (sMonthlyCoreAllowances / totalCalendarDays) : 0;
    const gpExpiryAllowanceDeduction = stored.gpExpiryAllowanceDeduction !== undefined
      ? stored.gpExpiryAllowanceDeduction
      : Math.round(gpExpiryDays * dailyAllowanceRate * 100) / 100;
    const slAllowanceDeduction = stored.slAllowanceDeduction !== undefined
      ? stored.slAllowanceDeduction
      : Math.round(sickLeaveDays * dailyAllowanceRate * 100) / 100;

    const daysPresent = Math.max(0, totalCalendarDays - unpaidDays);
    const dailyRate = totalCalendarDays > 0 ? (sBaseSalary / totalCalendarDays) : 0;
    const unpaidDeduction = Math.round(unpaidDays * dailyRate * 100) / 100;

    const storedNorm = stored.normalOtHours !== undefined ? stored.normalOtHours : (stored.otHoursNormal || 0);
    const storedSpec = stored.specialOtHours !== undefined ? stored.specialOtHours : (stored.otHoursSpecial || 0);
    const normHrs = storedNorm > 0 ? storedNorm : liveAttSummary.normalOtHours;
    const specHrs = storedSpec > 0 ? storedSpec : liveAttSummary.specialOtHours;
    const ramHrs = stored.otHoursRamadan || 0;

    const {
      normalOtAmount,
      specialOtAmount,
      ramadanOtAmount,
      fixedOtEarned,
      fixedOtDeduction,
      totalOtAmount: calculatedTotalOt
    } = calculateAllOvertime({
      basicSalary: sBasic,
      fixedOtAllowance,
      totalCalendarDays,
      unpaidDays,
      gpExpiryDays,
      sickLeaveDays,
      normalOtHours: normHrs,
      specialOtHours: specHrs,
      ramadanOtHours: ramHrs
    });

    let sOtAmount = calculatedTotalOt;
    if (normHrs === 0 && specHrs === 0 && ramHrs === 0 && fixedOtAllowance === 0 && stored.otAmount !== undefined) {
      sOtAmount = stored.otAmount;
    }

    const arrears = Math.max(0, stored.arrearsAmount || 0);
    const advRec = Math.max(0, stored.salaryAdvanceRecovery || 0);
    const loanRec = Math.max(0, stored.loanRecovery || 0);
    const penDed = Math.max(0, stored.penaltyDeduction || 0);
    const othDed = Math.max(0, stored.otherDeduction || 0);
    const gross = Math.max(0, roundQAR((sBaseSalary - unpaidDeduction - gpExpiryAllowanceDeduction - slAllowanceDeduction) + sOther + sOtAmount + arrears));
    const totalDeductions = roundQAR(
      unpaidDeduction +
      gpExpiryAllowanceDeduction +
      slAllowanceDeduction +
      otherAllowanceDeduction +
      fixedOtDeduction +
      advRec +
      loanRec +
      penDed +
      othDed
    );
    const netSalary = Math.max(0, roundQAR(gross - advRec - loanRec - penDed - othDed));

    adjResult = {
      ...stored,
      lastWorkingDay: effectiveLastWorkingDay,
      basicSalary: sBasic,
      housingAllowance: sHousing,
      foodAllowance: sFood,
      transportAllowance: sTransport,
      contractualOtherAllowance: contractualOther,
      otherAllowance: sOther,
      otherAllowanceEarned: otherAllowanceEarned,
      otherAllowanceDeduction: otherAllowanceDeduction,
      fixedOtAllowance,
      fixedOtEarned,
      fixedOtDeduction,
      otHoursNormal: normHrs,
      normalOtHours: normHrs,
      normalOtAmount,
      otHoursSpecial: specHrs,
      specialOtHours: specHrs,
      specialOtAmount,
      otHoursRamadan: ramHrs,
      ramadanOtAmount,
      otAmount: sOtAmount,
      arrearsAmount: arrears,
      daysPresent,
      unpaidDays,
      unpaidDeduction,
      gpExpiryDays,
      gpExpiryAllowanceDeduction,
      sickLeaveDays,
      slAllowanceDeduction,
      deductionNotes: stored.deductionNotes || defaultDeductionNote,
      grossEarnings: gross,
      totalDeductions,
      netSalary,
      status: stored.status || 'Draft',
      paymentStatus: stored.paymentStatus || 'Draft',
      paymentDate: stored.paymentDate,
      leaveSalaryDays: leaveImpact.paidLeaveDays,
      leaveSalaryAmount: leaveImpact.leaveSalaryAmount,
      unpaidLeaveDays: leaveImpact.lopDays
    };
  } else {
    // Default calculations if no manual record stored
    const empActiveLoans = empLoansSlice.filter(l => l.employeeId === emp.id && l.status === 'Active');
    const selectedMonthFormatted = `${year}-${monthNumStr}`;

    const getDueInstallment = (loan: LoanRecord) => {
      if (loan.status !== 'Active' || loan.remainingBalance <= 0) return 0;
      if (loan.schedule && loan.schedule.length > 0) {
        const item = loan.schedule.find(s => s.payrollMonth === selectedMonthFormatted || s.month === selectedMonthFormatted || s.month === month);
        if (item) {
          return item.status === 'Pending' ? Math.min(item.installmentAmount, loan.remainingBalance) : 0;
        }
      }
      return Math.min(loan.monthlyInstallment, loan.remainingBalance);
    };

    const autoSalaryAdvanceRecovery = empActiveLoans
      .filter(l => l.type === 'Salary Advance' || l.type === 'Emergency Advance')
      .reduce((sum, l) => sum + getDueInstallment(l), 0);

    const autoLoanRecovery = empActiveLoans
      .filter(l => l.type === 'Personal Loan' || l.type === 'Housing Loan')
      .reduce((sum, l) => sum + getDueInstallment(l), 0);

    const unpaidDays = defaultUnpaidDays;
    const gpExpiryDays = gpExpiryCount;
    const sickLeaveDays = sickLeaveCount;
    const daysPresent = Math.max(0, totalCalendarDays - unpaidDays);

    const contractualOther = other;
    const {
      otherAllowanceEarned,
      otherAllowanceDeduction
    } = calculateProratedOtherAllowance(
      contractualOther,
      totalCalendarDays,
      unpaidDays,
      gpExpiryDays,
      sickLeaveDays
    );

    const baseSalary = basic + housing + food + transport;
    const dailyRate = totalCalendarDays > 0 ? (baseSalary / totalCalendarDays) : 0;
    const unpaidDeduction = Math.round(unpaidDays * dailyRate * 100) / 100;

    const monthlyCoreAllowances = housing + food + transport;
    const dailyAllowanceRate = totalCalendarDays > 0 ? (monthlyCoreAllowances / totalCalendarDays) : 0;
    const gpExpiryAllowanceDeduction = Math.round(gpExpiryDays * dailyAllowanceRate * 100) / 100;
    const slAllowanceDeduction = Math.round(sickLeaveDays * dailyAllowanceRate * 100) / 100;

    const autoNormOtHrs = liveAttSummary.normalOtHours;
    const autoSpecOtHrs = liveAttSummary.specialOtHours;

    const {
      normalOtAmount,
      specialOtAmount,
      ramadanOtAmount,
      fixedOtEarned,
      fixedOtDeduction,
      totalOtAmount: autoTotalOtAmount,
    } = calculateAllOvertime({
      basicSalary: basic,
      fixedOtAllowance,
      totalCalendarDays,
      unpaidDays,
      gpExpiryDays,
      sickLeaveDays,
      normalOtHours: autoNormOtHrs,
      specialOtHours: autoSpecOtHrs,
      ramadanOtHours: 0
    });

    const otAmount = autoTotalOtAmount;
    const arrearsAmount = 0;
    const gross = Math.max(0, Math.round(((baseSalary - unpaidDeduction - gpExpiryAllowanceDeduction - slAllowanceDeduction) + otherAllowanceEarned + otAmount + arrearsAmount) * 100) / 100);
    const totalDeductions = Math.round((autoSalaryAdvanceRecovery + autoLoanRecovery + unpaidDeduction + gpExpiryAllowanceDeduction + slAllowanceDeduction + otherAllowanceDeduction + fixedOtDeduction) * 100) / 100;
    const netSalary = Math.max(0, Math.round((gross - autoSalaryAdvanceRecovery - autoLoanRecovery) * 100) / 100);

    adjResult = {
      id: key,
      employeeId: emp.id,
      month,
      year,
      lastWorkingDay: effectiveLastWorkingDay,
      basicSalary: basic,
      housingAllowance: housing,
      foodAllowance: food,
      transportAllowance: transport,
      contractualOtherAllowance: contractualOther,
      otherAllowance: otherAllowanceEarned,
      otherAllowanceEarned: otherAllowanceEarned,
      otherAllowanceDeduction: otherAllowanceDeduction,
      fixedOtAllowance,
      fixedOtEarned,
      fixedOtDeduction,
      otHoursNormal: autoNormOtHrs,
      normalOtHours: autoNormOtHrs,
      normalOtAmount,
      otHoursSpecial: autoSpecOtHrs,
      specialOtHours: autoSpecOtHrs,
      specialOtAmount,
      otHoursRamadan: 0,
      ramadanOtAmount: 0,
      otAmount,
      arrearsAmount,
      arrearsDescription: '',
      daysPresent,
      unpaidDays,
      unpaidDeduction,
      gpExpiryDays,
      gpExpiryAllowanceDeduction,
      sickLeaveDays,
      slAllowanceDeduction,
      salaryAdvanceRecovery: autoSalaryAdvanceRecovery,
      loanRecovery: autoLoanRecovery,
      penaltyDeduction: 0,
      otherDeduction: 0,
      deductionNotes: defaultDeductionNote,
      grossEarnings: gross,
      totalDeductions,
      netSalary,
      status: 'Draft',
      paymentStatus: 'Draft',
      paymentDate: undefined,
      leaveSalaryDays: leaveImpact.paidLeaveDays,
      leaveSalaryAmount: leaveImpact.leaveSalaryAmount,
      unpaidLeaveDays: leaveImpact.lopDays
    };
  }

  const fixedAllowances = adjResult.housingAllowance + adjResult.foodAllowance + adjResult.transportAllowance + adjResult.otherAllowance;
  const allowancesTotal = fixedAllowances + adjResult.otAmount + (adjResult.arrearsAmount || 0);

  return {
    adj: adjResult,
    allowancesTotal,
    deductionsTotal: adjResult.totalDeductions,
    grossPayable: adjResult.grossEarnings,
    netPayable: adjResult.netSalary,
    workingDays: adjResult.daysPresent
  };
}
