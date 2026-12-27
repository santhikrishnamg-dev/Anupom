/**
 * Statutory-aligned leave entitlement defaults for new employees.
 *
 * Qatar Labour Law Article 79:
 *   - Annual leave: not less than three weeks (21 days) after one year of continuous service.
 *   - After five years of continuous service: not less than four weeks (28 days).
 *
 * The previous seed value of 30 days conflicted with the Art. 79 accrual engine
 * and the statutory floor. New records should open at the statutory minimum (21).
 * Casual leave is company policy (7 days is a common internal allocation).
 * Sick leave opening balance is set to 15 as a practical starting point;
 * actual sick-leave pay rules under Qatar law are more detailed (up to 12 weeks
 * with decreasing pay percentages) and are handled by the payroll/leave engines.
 */

export const STATUTORY_ANNUAL_LEAVE_DAYS_AFTER_1_YEAR = 21;
export const STATUTORY_ANNUAL_LEAVE_DAYS_AFTER_5_YEARS = 28;

export const DEFAULT_LEAVE_BALANCE = {
  annual: STATUTORY_ANNUAL_LEAVE_DAYS_AFTER_1_YEAR, // 21 – statutory minimum
  casual: 7,                                         // company policy
  sick: 15,                                          // practical opening balance
  used: 0,
  total: STATUTORY_ANNUAL_LEAVE_DAYS_AFTER_1_YEAR,
} as const;

/**
 * Returns a fresh leaveBalance object for a newly created employee.
 * Call this from employee onboarding / Excel import / seed generators.
 */
export function createDefaultLeaveBalance(
  overrides?: Partial<typeof DEFAULT_LEAVE_BALANCE>
): { annual: number; casual: number; sick: number; used: number; total: number } {
  return {
    annual: overrides?.annual ?? DEFAULT_LEAVE_BALANCE.annual,
    casual: overrides?.casual ?? DEFAULT_LEAVE_BALANCE.casual,
    sick: overrides?.sick ?? DEFAULT_LEAVE_BALANCE.sick,
    used: overrides?.used ?? 0,
    total: overrides?.total ?? (overrides?.annual ?? DEFAULT_LEAVE_BALANCE.annual),
  };
}

/**
 * Art. 79 entitlement for a given completed service years.
 * Use this in accrual engines instead of a fixed 30-day constant.
 */
export function getStatutoryAnnualLeaveEntitlement(completedServiceYears: number): number {
  if (completedServiceYears < 1) return 0;
  if (completedServiceYears >= 5) return STATUTORY_ANNUAL_LEAVE_DAYS_AFTER_5_YEARS;
  return STATUTORY_ANNUAL_LEAVE_DAYS_AFTER_1_YEAR;
}
