import { Employee, LeaveRequest, PayrollAdjustmentRecord } from '../types';
import {
  daysInCalendarMonth,
  enumerateISODates,
  parseISODateParts,
  roundQAR,
} from './qatarDateMoney';

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

/**
 * Get number of days in a specific calendar month
 */
export const getDaysInMonth = (month: string, year: number): number => {
  const monthIdx = MONTH_NAMES.indexOf(month);
  if (monthIdx === -1) return 30;
  return daysInCalendarMonth(year, monthIdx + 1);
};

export interface LeavePayrollImpact {
  lopDays: number;
  lopDates: string[];
  paidLeaveDays: number;
  paidLeaveDates: string[];
  leaveSalaryAmount: number;
  leaveDescriptions: string[];
}

/**
 * Computes the exact Loss of Pay (LOP) and Paid Leave days for an employee
 * within a specific payroll month based on all approved leave applications.
 */
export const calculateEmployeeLeavePayrollImpact = (
  emp: Employee,
  leaveRequests: LeaveRequest[],
  month: string,
  year: number
): LeavePayrollImpact => {
  const monthIdx = MONTH_NAMES.indexOf(month);
  if (monthIdx === -1) {
    return {
      lopDays: 0,
      lopDates: [],
      paidLeaveDays: 0,
      paidLeaveDates: [],
      leaveSalaryAmount: 0,
      leaveDescriptions: []
    };
  }

  const totalCalDays = getDaysInMonth(month, year);
  const mNumStr = String(monthIdx + 1).padStart(2, '0');
  const monthStartStr = `${year}-${mNumStr}-01`;
  const monthEndStr = `${year}-${mNumStr}-${String(totalCalDays).padStart(2, '0')}`;

  const lopDatesSet = new Set<string>();
  const paidDatesSet = new Set<string>();
  const descriptions: string[] = [];

  // Filter approved leave requests for this employee
  const approvedLeaves = leaveRequests.filter(r => 
    (r.employeeId === emp.id || (emp.empNo && r.empNo === emp.empNo)) &&
    r.status === 'Approved'
  );

  approvedLeaves.forEach(req => {
    // Check date overlap with this month
    const startStr = req.startDate < monthStartStr ? monthStartStr : req.startDate;
    const endStr = req.endDate > monthEndStr ? monthEndStr : req.endDate;

    if (startStr > endStr || req.endDate < monthStartStr || req.startDate > monthEndStr) {
      return; // No overlap with this month
    }

    // Determine the leave pay type
    const isUnpaidType = req.leaveType === 'Unpaid' || (req.leaveType as string) === 'Unpaid Leave';
    const isLop = req.payType === 'Loss of Pay' || isUnpaidType;
    const isPartial = req.payType === 'Partial' && (req.unpaidDays || 0) > 0;

    // Collect all overlapping calendar dates without UTC Date shifts
    const overlapDates = enumerateISODates(startStr, endStr).filter(
      dStr => dStr >= monthStartStr && dStr <= monthEndStr
    );

    if (overlapDates.length === 0) return;

    if (isLop) {
      // 100% Loss of Pay
      overlapDates.forEach(d => lopDatesSet.add(d));
      descriptions.push(`Approved LOP Leave: ${overlapDates.length}d (${startStr} to ${endStr})`);
    } else if (isPartial) {
      // Partial Split
      const totalReqDays = Math.max(1, req.days || overlapDates.length);
      const unpaidPortion = req.unpaidDays || 0;
      const lopOverlapCount = Math.min(overlapDates.length, Math.round((unpaidPortion / totalReqDays) * overlapDates.length));
      const paidOverlapCount = overlapDates.length - lopOverlapCount;

      for (let i = 0; i < overlapDates.length; i++) {
        if (i < lopOverlapCount) {
          lopDatesSet.add(overlapDates[i]);
        } else {
          paidDatesSet.add(overlapDates[i]);
        }
      }
      descriptions.push(`Approved Split Leave: ${paidOverlapCount}d Paid + ${lopOverlapCount}d LOP (${startStr} to ${endStr})`);
    } else {
      // 100% Paid Leave (Annual, Casual, Sick, etc.)
      overlapDates.forEach(d => paidDatesSet.add(d));
      descriptions.push(`Approved Paid Leave: ${overlapDates.length}d ${req.leaveType} (${startStr} to ${endStr})`);
    }
  });

  const lopDays = lopDatesSet.size;
  const paidLeaveDays = paidDatesSet.size;

  // Qatar Labour Law standard daily rate for leave salary:
  // Base on Gross Salary divided by 30 (rounded only at final total to prevent drift)
  const monthlySalary = Math.max(0, emp.grossSalary || (
    (emp.basicSalary || 0) + 
    (emp.housingAllowance || 0) + 
    (emp.foodAllowance || 0) + 
    (emp.transportAllowance || 0) + 
    (emp.otherAllowance || 0)
  ));
  const leaveSalaryAmount = roundQAR((monthlySalary * paidLeaveDays) / 30);

  return {
    lopDays,
    lopDates: Array.from(lopDatesSet).sort(),
    paidLeaveDays,
    paidLeaveDates: Array.from(paidDatesSet).sort(),
    leaveSalaryAmount,
    leaveDescriptions: descriptions
  };
};

/**
 * Updates or synchronizes the Payroll Adjustment Record for an employee when an approved
 * leave request (either Loss of Pay or Paid Leave) is finalized.
 */
export const syncApprovedLeaveToPayroll = (
  leave: LeaveRequest,
  employees: Employee[],
  currentAdjustments: Record<string, PayrollAdjustmentRecord>,
  lockedPeriodKeys?: Set<string>
): Record<string, PayrollAdjustmentRecord> => {
  const emp = employees.find(e => e.id === leave.employeeId || (leave.empNo && e.empNo === leave.empNo));
  if (!emp) return currentAdjustments;

  const startParts = parseISODateParts(leave.startDate);
  const endParts = parseISODateParts(leave.endDate);
  if (!startParts || !endParts || leave.endDate < leave.startDate) {
    return currentAdjustments;
  }

  let newAdjustments: Record<string, PayrollAdjustmentRecord> | null = null;

  let curSerialMonth = startParts.year * 12 + (startParts.month - 1);
  const endSerialMonth = endParts.year * 12 + (endParts.month - 1);

  while (curSerialMonth <= endSerialMonth) {
    const y = Math.floor(curSerialMonth / 12);
    const mIdx = curSerialMonth % 12;
    const mName = MONTH_NAMES[mIdx];
    const periodKey = `${mName}_${y}`;
    if (lockedPeriodKeys && lockedPeriodKeys.has(periodKey)) {
      curSerialMonth += 1;
      continue;
    }
    const key = `${mName}_${y}_${emp.id}`;
    const totalCalDays = getDaysInMonth(mName, y);

    // Compute impact for this month
    const impact = calculateEmployeeLeavePayrollImpact(emp, [leave], mName, y);

    const sourceMap = newAdjustments || currentAdjustments;
    const existing = sourceMap[key];

    const basic = existing?.basicSalary ?? emp.basicSalary ?? 0;
    const housing = existing?.housingAllowance ?? emp.housingAllowance ?? 0;
    const food = existing?.foodAllowance ?? emp.foodAllowance ?? 0;
    const transport = existing?.transportAllowance ?? emp.transportAllowance ?? 0;
    const contractualOther = existing?.contractualOtherAllowance ?? existing?.otherAllowance ?? emp.otherAllowance ?? 0;
    const fixedOtAllowance = existing?.fixedOtAllowance ?? emp.otAllowance ?? 0;

    const baseSalary = Math.max(0, basic + housing + food + transport);
    const totalMonthlySalary = Math.max(0, baseSalary + contractualOther);

    // Loss of Pay updates unpaidDays directly
    const currentUnpaidDays = existing?.unpaidDays ?? 0;
    const updatedUnpaidDays = Math.min(totalCalDays, Math.max(currentUnpaidDays, impact.lopDays));
    const unpaidDeduction = totalCalDays > 0 ? roundQAR((baseSalary * updatedUnpaidDays) / totalCalDays) : 0;
    const daysPresent = Math.max(0, totalCalDays - updatedUnpaidDays);

    const gpExpiryDays = existing?.gpExpiryDays || 0;
    const sickLeaveDays = existing?.sickLeaveDays || 0;
    const totalExcluded = Math.max(0, Math.min(totalCalDays, updatedUnpaidDays + gpExpiryDays + sickLeaveDays));
    const daysEligible = Math.max(0, totalCalDays - totalExcluded);

    const otherAllowanceEarned = contractualOther > 0 && totalCalDays > 0
      ? roundQAR(contractualOther * (daysEligible / totalCalDays))
      : 0;
    const otherAllowanceDeduction = Math.max(0, roundQAR(contractualOther - otherAllowanceEarned));

    // Paid Leave updates leaveSalaryDays and leaveSalaryAmount without premature daily rounding drift
    const currentPaidLeaveDays = existing?.leaveSalaryDays ?? 0;
    const updatedPaidLeaveDays = Math.max(currentPaidLeaveDays, impact.paidLeaveDays);
    const updatedLeaveSalaryAmount = roundQAR((totalMonthlySalary * updatedPaidLeaveDays) / 30);

    const normalOtAmount = existing?.normalOtAmount ?? 0;
    const specialOtAmount = existing?.specialOtAmount ?? 0;
    const fixedOtEarned = existing?.fixedOtEarned ?? (fixedOtAllowance > 0 && totalCalDays > 0 ? roundQAR(fixedOtAllowance * (daysEligible / totalCalDays)) : fixedOtAllowance);
    const fixedOtDeduction = Math.max(0, roundQAR(fixedOtAllowance - fixedOtEarned));
    const otAmount = existing?.otAmount ?? roundQAR(fixedOtEarned + normalOtAmount + specialOtAmount);
    const arrearsAmount = Math.max(0, existing?.arrearsAmount ?? 0);

    const salaryAdvanceRecovery = Math.max(0, existing?.salaryAdvanceRecovery ?? 0);
    const loanRecovery = Math.max(0, existing?.loanRecovery ?? 0);
    const penaltyDeduction = Math.max(0, existing?.penaltyDeduction ?? 0);
    const otherDeduction = Math.max(0, existing?.otherDeduction ?? 0);
    const gpExpiryAllowanceDeduction = Math.max(0, existing?.gpExpiryAllowanceDeduction ?? 0);
    const slAllowanceDeduction = Math.max(0, existing?.slAllowanceDeduction ?? 0);

    const grossEarnings = Math.max(0, roundQAR((baseSalary - unpaidDeduction - gpExpiryAllowanceDeduction - slAllowanceDeduction) + otherAllowanceEarned + otAmount + arrearsAmount));
    const totalDeductions = roundQAR(unpaidDeduction + gpExpiryAllowanceDeduction + slAllowanceDeduction + otherAllowanceDeduction + fixedOtDeduction + salaryAdvanceRecovery + loanRecovery + penaltyDeduction + otherDeduction);
    const netSalary = Math.max(0, roundQAR(grossEarnings - (salaryAdvanceRecovery + loanRecovery + penaltyDeduction + otherDeduction)));

    const noteAdditions: string[] = [];
    if (impact.lopDays > 0) {
      noteAdditions.push(`Approved LOP Leave: ${impact.lopDays}d`);
    }
    if (impact.paidLeaveDays > 0) {
      noteAdditions.push(`Approved Paid Leave: ${impact.paidLeaveDays}d (Leave Salary QAR ${impact.leaveSalaryAmount.toFixed(2)})`);
    }

    const currentNotes = existing?.notes || '';
    const updatedNotes = noteAdditions.length > 0 && !noteAdditions.every(n => currentNotes.includes(n))
      ? (currentNotes ? `${currentNotes} | ${noteAdditions.join(' • ')}` : noteAdditions.join(' • '))
      : currentNotes;

    const isUnchanged = Boolean(
      existing &&
      existing.unpaidDays === updatedUnpaidDays &&
      existing.unpaidDeduction === unpaidDeduction &&
      existing.daysPresent === daysPresent &&
      (existing.unpaidLeaveDays ?? 0) === impact.lopDays &&
      (existing.paidLeaveDays ?? 0) === impact.paidLeaveDays &&
      (existing.leaveSalaryDays ?? 0) === updatedPaidLeaveDays &&
      (existing.leaveSalaryAmount ?? 0) === updatedLeaveSalaryAmount &&
      existing.grossEarnings === grossEarnings &&
      existing.totalDeductions === totalDeductions &&
      existing.netSalary === netSalary &&
      (existing.notes || '') === updatedNotes
    );

    if (!isUnchanged) {
      if (!newAdjustments) newAdjustments = { ...currentAdjustments };
      newAdjustments[key] = {
        id: existing?.id || `payroll_adj_${key}`,
        employeeId: emp.id,
        month: mName,
        year: y,
        basicSalary: basic,
        housingAllowance: housing,
        foodAllowance: food,
        transportAllowance: transport,
        contractualOtherAllowance: contractualOther,
        otherAllowance: otherAllowanceEarned,
        otherAllowanceEarned,
        otherAllowanceDeduction,
        fixedOtAllowance,
        fixedOtEarned,
        fixedOtDeduction,
        otAmount,
        arrearsAmount,
        daysPresent,
        unpaidDays: updatedUnpaidDays,
        unpaidDeduction,
        unpaidLeaveDays: impact.lopDays,
        paidLeaveDays: impact.paidLeaveDays,
        leaveSalaryDays: updatedPaidLeaveDays,
        leaveSalaryAmount: updatedLeaveSalaryAmount,
        gpExpiryDays,
        gpExpiryAllowanceDeduction,
        sickLeaveDays,
        slAllowanceDeduction,
        salaryAdvanceRecovery,
        loanRecovery,
        penaltyDeduction,
        otherDeduction,
        deductionNotes: existing?.deductionNotes || (impact.lopDays > 0 ? `${impact.lopDays}d Approved LOP` : undefined),
        notes: updatedNotes,
        grossEarnings,
        totalDeductions,
        netSalary,
        netPayable: netSalary,
        status: existing?.status || 'Draft'
      };
    }

    curSerialMonth += 1;
  }

  return newAdjustments || currentAdjustments;
};
