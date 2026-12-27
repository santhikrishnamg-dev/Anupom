/**
 * Overtime & Hourly Wage Calculator
 * Formula requested: (Basic salary / total calendar days / 8) * multiplier
 * 
 * Rules:
 * 1. Standard Working Hours: 8 hours/day
 * 2. Basic Hourly Wage: (Basic Monthly Salary / total calendar days / 8)
 * 3. Normal Overtime: (Basic salary / total calendar days / 8) * 1.25 * normalOtHours
 * 4. Special / Holiday Overtime: (Basic salary / total calendar days / 8) * 1.50 * specialOtHours
 * 5. Ramadan Overtime: (Basic salary / total calendar days / 8) * 1.25 * ramadanOtHours
 * 6. Contractual Fixed Overtime: Paid as fixed contractual allowance, prorated upon unpaid absent days.
 */

/**
 * Calculates the basic hourly rate based on total calendar days in the month and 8 working hours.
 * Formula: (Basic Salary / total calendar days / 8)
 */
export function getStatutoryHourlyRate(basicSalary: number, totalCalendarDays: number = 30): number {
  if (!basicSalary || basicSalary <= 0) return 0;
  const days = Math.max(1, totalCalendarDays || 30);
  return (basicSalary / days) / 8;
}

/**
 * Normal Overtime Pay: (Basic salary / total calendar days / 8) * 1.25 * hours
 */
export function calculateNormalOtAmount(
  basicSalary: number, 
  hours: number, 
  totalCalendarDays: number = 30
): number {
  if (!basicSalary || basicSalary <= 0 || !hours || hours <= 0) return 0;
  const hourlyRate = getStatutoryHourlyRate(basicSalary, totalCalendarDays);
  return Math.round(hourlyRate * 1.25 * hours * 100) / 100;
}

/**
 * Special / Holiday Overtime Pay: (Basic salary / total calendar days / 8) * 1.50 * hours
 */
export function calculateSpecialOtAmount(
  basicSalary: number, 
  hours: number, 
  totalCalendarDays: number = 30
): number {
  if (!basicSalary || basicSalary <= 0 || !hours || hours <= 0) return 0;
  const hourlyRate = getStatutoryHourlyRate(basicSalary, totalCalendarDays);
  return Math.round(hourlyRate * 1.50 * hours * 100) / 100;
}

/**
 * Ramadan Overtime Pay: (Basic salary / total calendar days / 8) * 1.25 * hours
 */
export function calculateRamadanOtAmount(
  basicSalary: number, 
  hours: number, 
  totalCalendarDays: number = 30
): number {
  if (!basicSalary || basicSalary <= 0 || !hours || hours <= 0) return 0;
  const hourlyRate = getStatutoryHourlyRate(basicSalary, totalCalendarDays);
  return Math.round(hourlyRate * 1.25 * hours * 100) / 100;
}

/**
 * Prorates Contractual Fixed Overtime allowance based on unpaid / absent days, GP Expiry days, and Sick Leave (SL) days.
 * (Fixed OT allowance is not earned on GP Expiry or Sick Leave days per basic-salary-only rule).
 */
export function calculateProratedFixedOt(
  fixedOtAllowance: number,
  totalCalendarDays: number,
  unpaidDays: number,
  gpExpiryDays: number = 0,
  sickLeaveDays: number = 0
): {
  fixedOtEarned: number;
  fixedOtDeduction: number;
} {
  const base = Math.max(0, fixedOtAllowance || 0);
  const calDays = Math.max(1, totalCalendarDays || 30);
  const totalExcluded = Math.max(0, Math.min(calDays, (unpaidDays || 0) + (gpExpiryDays || 0) + (sickLeaveDays || 0)));
  const daysEligible = Math.max(0, calDays - totalExcluded);

  if (base === 0) {
    return { fixedOtEarned: 0, fixedOtDeduction: 0 };
  }

  const fixedOtEarned = Math.round((base * (daysEligible / calDays)) * 100) / 100;
  const fixedOtDeduction = Math.round((base - fixedOtEarned) * 100) / 100;

  return { fixedOtEarned, fixedOtDeduction };
}

/**
 * Prorates Contractual Other Allowance based on attendance, unpaid/absent days, GP Expiry days, and Sick Leave (SL) days.
 * Formula: (Contractual Other Allowance / Total Calendar Days) * Eligible Attendance Days
 * (Other Allowance is earned on duty days; not earned on unpaid days, GP Expiry, or Sick Leave days).
 */
export function calculateProratedOtherAllowance(
  otherAllowance: number,
  totalCalendarDays: number,
  unpaidDays: number,
  gpExpiryDays: number = 0,
  sickLeaveDays: number = 0
): {
  otherAllowanceEarned: number;
  otherAllowanceDeduction: number;
} {
  const base = Math.max(0, otherAllowance || 0);
  const calDays = Math.max(1, totalCalendarDays || 30);
  const totalExcluded = Math.max(0, Math.min(calDays, (unpaidDays || 0) + (gpExpiryDays || 0) + (sickLeaveDays || 0)));
  const daysEligible = Math.max(0, calDays - totalExcluded);

  if (base === 0) {
    return { otherAllowanceEarned: 0, otherAllowanceDeduction: 0 };
  }

  const otherAllowanceEarned = Math.round((base * (daysEligible / calDays)) * 100) / 100;
  const otherAllowanceDeduction = Math.round((base - otherAllowanceEarned) * 100) / 100;

  return { otherAllowanceEarned, otherAllowanceDeduction };
}

/**
 * Comprehensive Overtime breakdown calculation
 */
export function calculateAllOvertime(params: {
  basicSalary: number;
  fixedOtAllowance: number;
  totalCalendarDays: number;
  unpaidDays: number;
  gpExpiryDays?: number;
  sickLeaveDays?: number;
  normalOtHours: number;
  specialOtHours: number;
  ramadanOtHours?: number;
}): {
  hourlyRate: number;
  normalOtRate: number;
  specialOtRate: number;
  normalOtAmount: number;
  specialOtAmount: number;
  ramadanOtAmount: number;
  fixedOtEarned: number;
  fixedOtDeduction: number;
  variableOtTotal: number;
  totalOtAmount: number;
} {
  const {
    basicSalary,
    fixedOtAllowance,
    totalCalendarDays,
    unpaidDays,
    gpExpiryDays = 0,
    sickLeaveDays = 0,
    normalOtHours,
    specialOtHours,
    ramadanOtHours = 0
  } = params;

  const calDays = Math.max(1, totalCalendarDays || 30);
  const hourlyRate = getStatutoryHourlyRate(basicSalary, calDays);
  const normalOtRate = Math.round(hourlyRate * 1.25 * 100) / 100;
  const specialOtRate = Math.round(hourlyRate * 1.50 * 100) / 100;

  const normalOtAmount = calculateNormalOtAmount(basicSalary, normalOtHours, calDays);
  const specialOtAmount = calculateSpecialOtAmount(basicSalary, specialOtHours, calDays);
  const ramadanOtAmount = calculateRamadanOtAmount(basicSalary, ramadanOtHours, calDays);

  const { fixedOtEarned, fixedOtDeduction } = calculateProratedFixedOt(
    fixedOtAllowance,
    calDays,
    unpaidDays,
    gpExpiryDays,
    sickLeaveDays
  );

  const variableOtTotal = Math.round((normalOtAmount + specialOtAmount + ramadanOtAmount) * 100) / 100;
  const totalOtAmount = Math.round((fixedOtEarned + variableOtTotal) * 100) / 100;

  return {
    hourlyRate,
    normalOtRate,
    specialOtRate,
    normalOtAmount,
    specialOtAmount,
    ramadanOtAmount,
    fixedOtEarned,
    fixedOtDeduction,
    variableOtTotal,
    totalOtAmount
  };
}
