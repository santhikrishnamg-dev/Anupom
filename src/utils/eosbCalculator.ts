import { Employee, CompanyProfile } from '../types';
import {
  DEFAULT_COMPANY_NAME_EN,
  isCompanySponsoredEmployee,
} from './companyBrandSync';
import {
  daysInCalendarMonth,
  getQatarTodayISO,
  parseISODateParts,
  roundQAR,
} from './qatarDateMoney';

const partsToSerial = (p: { year: number; month: number; day: number }): number =>
  Math.floor(Date.UTC(p.year, p.month - 1, p.day) / 86400000);

export interface EOSBCalculationResult {
  serviceDays: number;
  serviceYearsFormatted: string;
  totalYearsDecimal: number;
  completedYears: number;
  dailyBasicSalary: number;
  gratuityDays: number;
  totalGratuityQAR: number;
  eosbAmount: number; // Alias for totalGratuityQAR
  leaveSalaryAccruedQAR: number;
  leaveDaysAccrued: number;
  isEligible: boolean; // Both Anupom sponsored & >= 1 Year service
  isAnupomSponsored: boolean;
  hasCompletedOneYear: boolean;
  ineligibilityReason?: string;
  /** Effective calculation cutoff date used (LWD if marked, otherwise target date / today) */
  effectiveEndDate?: string;
  /** Marked Last Working Day (YYYY-MM-DD) applied as cutoff, if any */
  lastWorkingDayApplied?: string;
  /** Policy rates used for this calculation (for audit trail) */
  policyRatesUsed?: {
    daysPerYearFirstPeriod: number;
    daysPerYearAfterThreshold: number;
    thresholdYears: number;
  };
}

/**
 * Configurable gratuity (EOSB) policy.
 *
 * Qatar Labour Law Article 54 sets a **statutory minimum** of three weeks’
 * basic wage for every year of service, with **no upper cap**. Parties may
 * agree a more generous formula but may not go below the statutory floor.
 *
 * The 21 / 28 day split that previously lived here belongs to **annual leave
 * (Article 79)**, not to gratuity. It is therefore removed as a hard-coded rule.
 *
 * Defaults below implement the statutory minimum (21 days per year for the
 * entire service period). Raise `daysPerYearAfterThreshold` (or the first-period
 * rate) via company settings if the employment contract grants a higher rate.
 */
export interface EosbGratuityPolicy {
  /** Days of basic wage per year for the first `thresholdYears` (statutory floor = 21) */
  daysPerYearFirstPeriod: number;
  /** Years after which the higher rate applies (0 = same rate for whole service) */
  thresholdYears: number;
  /** Days of basic wage per year after the threshold (must be >= daysPerYearFirstPeriod) */
  daysPerYearAfterThreshold: number;
}

/** Statutory minimum – three weeks’ basic wage per year, no cap. */
export const STATUTORY_MIN_GRATUITY_DAYS_PER_YEAR = 21;

export const DEFAULT_EOSB_GRATUITY_POLICY: EosbGratuityPolicy = {
  daysPerYearFirstPeriod: STATUTORY_MIN_GRATUITY_DAYS_PER_YEAR,
  thresholdYears: 0, // same rate for entire service unless company policy raises it
  daysPerYearAfterThreshold: STATUTORY_MIN_GRATUITY_DAYS_PER_YEAR,
};

/**
 * Optional company-policy override example (still >= statutory floor):
 * {
 *   daysPerYearFirstPeriod: 21,
 *   thresholdYears: 5,
 *   daysPerYearAfterThreshold: 28   // only if the contract / policy grants it
 * }
 */

/** Today's date as 'YYYY-MM-DD' in Asia/Qatar (UTC+3). */
export const getTodayISO = (): string => getQatarTodayISO();

/**
 * Determines whether an employee has a valid marked Last Working Day (LWD) that should freeze
 * EOSB, continuous service, leave accrual, and net estimated payout.
 * Note: "On Leave" employees sometimes store pre-vacation lastWorkingDay for payroll proration only;
 * their EOSB is only frozen at LWD if `eosbSettled` is true.
 */
export const hasMarkedLastWorkingDay = (
  employee: { eosbSettled?: boolean; lastWorkingDay?: string; status?: string } | null | undefined
): boolean => {
  if (!employee?.lastWorkingDay) return false;
  const lwd = String(employee.lastWorkingDay).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lwd)) return false;
  if (employee.status === 'On Leave' && !employee.eosbSettled) return false;
  return true;
};

/**
 * EOSB & Final Settlement cutoff date:
 * Whenever an employee's Last Working Day (LWD) is marked (or settled), continuous service, gratuity,
 * leave accrual, and Net Estimated Payout are calculated strictly until that Last Working Day.
 * - When no explicit `asOfDateStr` is supplied, returns the marked LWD if present, else today.
 * - When an explicit `asOfDateStr` is supplied (e.g., future projection), caps at the marked LWD.
 */
export const getEosbEffectiveDate = (
  employee: { eosbSettled?: boolean; lastWorkingDay?: string; status?: string } | null | undefined,
  asOfDateStr?: string | null
): string => {
  const markedLwd = hasMarkedLastWorkingDay(employee)
    ? String(employee!.lastWorkingDay).trim().slice(0, 10)
    : '';
  if (!asOfDateStr) {
    return markedLwd || getTodayISO();
  }
  if (markedLwd && asOfDateStr > markedLwd) {
    return markedLwd;
  }
  return asOfDateStr;
};

export interface ServicePeriod {
  serviceDays: number;
  years: number;
  months: number;
  days: number;
  totalYearsDecimal: number;
  formatted: string;
}

/**
 * Continuous service from Date of Joining (DOJ) to the given end date
 * (Last Day of Service / Settlement Date). If no end date is given, Asia/Qatar today is used.
 * Uses true calendar years / months / days via timezone-independent UTC serial day arithmetic.
 */
export const calculateServicePeriod = (dojStr: string, endDateStr?: string | null): ServicePeriod => {
  const start = parseISODateParts(dojStr);
  const end = parseISODateParts(endDateStr || getQatarTodayISO());

  if (!start || !end) {
    return { serviceDays: 0, years: 0, months: 0, days: 0, totalYearsDecimal: 0, formatted: '0 yrs 0 mos 0 days' };
  }

  const startSerial = partsToSerial(start);
  const endSerial = partsToSerial(end);

  if (endSerial < startSerial) {
    return { serviceDays: 0, years: 0, months: 0, days: 0, totalYearsDecimal: 0, formatted: '0 yrs 0 mos 0 days' };
  }

  // Add n whole months to the start date (clamping the day for short months, e.g. 31 Jan + 1 mo = 28/29 Feb)
  const addMonths = (n: number) => {
    const zeroMonth = (start.month - 1) + n;
    const y = start.year + Math.floor(zeroMonth / 12);
    const m = (((zeroMonth % 12) + 12) % 12) + 1;
    const dim = daysInCalendarMonth(y, m);
    return { year: y, month: m, day: Math.min(start.day, dim) };
  };

  let totalMonths = (end.year - start.year) * 12 + (end.month - start.month);
  if (partsToSerial(addMonths(totalMonths)) > endSerial) totalMonths -= 1;
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  const days = endSerial - partsToSerial(addMonths(totalMonths));

  const serviceDays = endSerial - startSerial;

  // Exact fractional year = completed years + (days since last anniversary / days in that anniversary year)
  const lastAnnivDay = Math.min(start.day, daysInCalendarMonth(start.year + years, start.month));
  const lastAnnivSerial = partsToSerial({ year: start.year + years, month: start.month, day: lastAnnivDay });
  const nextAnnivDay = Math.min(start.day, daysInCalendarMonth(start.year + years + 1, start.month));
  const nextAnnivSerial = partsToSerial({ year: start.year + years + 1, month: start.month, day: nextAnnivDay });
  const annivSpan = Math.max(1, nextAnnivSerial - lastAnnivSerial);
  const fraction = (endSerial - lastAnnivSerial) / annivSpan;
  const totalYearsDecimal = years + Math.max(0, fraction);

  return {
    serviceDays,
    years,
    months,
    days,
    totalYearsDecimal,
    formatted: `${years} yrs ${months} mos ${days} days`
  };
};

/**
 * Checks if an employee is under "Anupom Trading & Contracting Company"
 * Under company policy, EOSB & Leave Salary are only applicable to directly sponsored employees
 * of Anupom Trading & Contracting Company (and not third-party/secondment sponsors like Partner Secondment, Self, etc.).
 */
export const isAnupomSponsor = (employee?: Employee | null, companyProfile?: CompanyProfile | null): boolean => {
  return isCompanySponsoredEmployee(employee, companyProfile);
};

/**
 * Normalise and enforce statutory floor on a gratuity policy.
 * Any rate below 21 is raised to 21; after-threshold rate cannot be lower than the first-period rate.
 */
export const normaliseGratuityPolicy = (policy?: Partial<EosbGratuityPolicy> | null): EosbGratuityPolicy => {
  const base = { ...DEFAULT_EOSB_GRATUITY_POLICY, ...(policy || {}) };
  const first = Math.max(STATUTORY_MIN_GRATUITY_DAYS_PER_YEAR, Number(base.daysPerYearFirstPeriod) || STATUTORY_MIN_GRATUITY_DAYS_PER_YEAR);
  const after = Math.max(first, Number(base.daysPerYearAfterThreshold) || first);
  const threshold = Math.max(0, Number(base.thresholdYears) || 0);
  return {
    daysPerYearFirstPeriod: first,
    thresholdYears: threshold,
    daysPerYearAfterThreshold: after,
  };
};

/**
 * Compute gratuity days from service years and a (normalised) policy.
 */
export const computeGratuityDays = (
  totalYearsDecimal: number,
  policy?: Partial<EosbGratuityPolicy> | null
): number => {
  const p = normaliseGratuityPolicy(policy);
  if (totalYearsDecimal <= 0) return 0;

  if (p.thresholdYears <= 0 || totalYearsDecimal <= p.thresholdYears) {
    return totalYearsDecimal * p.daysPerYearFirstPeriod;
  }
  const firstPart = p.thresholdYears * p.daysPerYearFirstPeriod;
  const remainder = (totalYearsDecimal - p.thresholdYears) * p.daysPerYearAfterThreshold;
  return firstPart + remainder;
};

/**
 * Calculates Qatar Labour Law Article 54 End-of-Service Benefits (EOSB) Gratuity
 * and Article 79 Leave Salary.
 *
 * Statutory & Enterprise Rules:
 * 1. 1-Year Completed Service Rule: Employee MUST have completed at least 1 full year of continuous service.
 *    Accrued gratuity and leave salary display as 0.00 until the 1-year anniversary of DOJ.
 * 2. Enterprise Sponsor Rule: Gratuity & Leave Salary are ONLY applicable to directly sponsored company employees.
 * 3. Gratuity (Article 54):
 *    - Daily Basic Wage = Basic Monthly Salary / 30
 *    - Statutory minimum = 21 days’ basic wage per year of service (no upper cap)
 *    - Company may configure a more generous rate via EosbGratuityPolicy (never below 21)
 * 4. Leave Salary (Article 79) – separate from gratuity:
 *    - Leave Salary Accrued = Unutilized Leave Balance * Daily Basic Wage
 *    - Annual leave entitlement itself is 21 days after 1 year, 28 days after 5 years (Art. 79)
 */
export const calculateEOSBLiabilityDetails = (
  employee: Employee,
  asOfDateStr?: string,
  companyProfile?: CompanyProfile | null,
  unutilizedLeaveDays: number = 0,
  gratuityPolicy?: Partial<EosbGratuityPolicy> | null
): EOSBCalculationResult => {
  const markedLwd = hasMarkedLastWorkingDay(employee)
    ? String(employee.lastWorkingDay).trim().slice(0, 10)
    : undefined;
  const effectiveEndDate = getEosbEffectiveDate(employee, asOfDateStr);
  const lastWorkingDayApplied = markedLwd && effectiveEndDate === markedLwd ? markedLwd : undefined;

  if (!employee || !employee.doj) {
    return {
      serviceDays: 0,
      serviceYearsFormatted: '0 yrs 0 mos',
      totalYearsDecimal: 0,
      completedYears: 0,
      dailyBasicSalary: 0,
      gratuityDays: 0,
      totalGratuityQAR: 0,
      eosbAmount: 0,
      leaveSalaryAccruedQAR: 0,
      leaveDaysAccrued: 0,
      isEligible: false,
      isAnupomSponsored: false,
      hasCompletedOneYear: false,
      effectiveEndDate,
      lastWorkingDayApplied,
      ineligibilityReason: 'Missing date of joining (DOJ)'
    };
  }

  // Continuous service = Date of Joining -> Last Day of Service (or today). Stops at marked LWD.
  const period = calculateServicePeriod(employee.doj, effectiveEndDate);
  const serviceDays = period.serviceDays;
  const totalYearsDecimal = period.totalYearsDecimal;
  const completedYears = period.years;
  const serviceYearsFormatted = period.formatted;

  const safeBasicSalary = Math.max(0, Number(employee.basicSalary) || 0);
  const dailyBasicSalary = roundQAR(safeBasicSalary / 30);
  
  // Rule 1: Check 1-year continuous service completion (>= 1.0 yr / 365 days)
  const hasCompletedOneYear = completedYears >= 1;

  // Rule 2: Check company sponsorship applicability
  const isAnupomSponsored = isAnupomSponsor(employee, companyProfile);

  // Ineligibility breakdown
  if (!isAnupomSponsored) {
    const sponsorName = employee.sponsor || 'External / Partner Sponsor';
    const companyDisplay = companyProfile?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
    return {
      serviceDays,
      serviceYearsFormatted,
      totalYearsDecimal,
      completedYears,
      dailyBasicSalary,
      gratuityDays: 0,
      totalGratuityQAR: 0,
      eosbAmount: 0,
      leaveSalaryAccruedQAR: 0,
      leaveDaysAccrued: 0,
      isEligible: false,
      isAnupomSponsored: false,
      hasCompletedOneYear,
      effectiveEndDate,
      lastWorkingDayApplied,
      ineligibilityReason: `EOSB & Leave Salary not applicable (Sponsor: ${sponsorName}). Applicable only for ${companyDisplay} staff.`
    };
  }

  if (!hasCompletedOneYear) {
    return {
      serviceDays,
      serviceYearsFormatted,
      totalYearsDecimal,
      completedYears,
      dailyBasicSalary,
      gratuityDays: 0,
      totalGratuityQAR: 0,
      eosbAmount: 0,
      leaveSalaryAccruedQAR: 0,
      leaveDaysAccrued: 0,
      isEligible: false,
      isAnupomSponsored: true,
      hasCompletedOneYear: false,
      effectiveEndDate,
      lastWorkingDayApplied,
      ineligibilityReason: `Under 1 year of continuous service (${serviceYearsFormatted}). Gratuity & Leave Salary accrue only after completing 1 year of service.`
    };
  }

  // Eligible calculation under Article 54 – configurable policy, statutory floor enforced
  const policy = normaliseGratuityPolicy(gratuityPolicy);
  const gratuityDays = computeGratuityDays(totalYearsDecimal, policy);
  const safeLeaveDays = Math.max(0, Number(unutilizedLeaveDays) || 0);

  const totalGratuityQAR = roundQAR((safeBasicSalary * gratuityDays) / 30);
  const leaveSalaryAccruedQAR = roundQAR((safeBasicSalary * safeLeaveDays) / 30);

  return {
    serviceDays,
    serviceYearsFormatted,
    totalYearsDecimal,
    completedYears,
    dailyBasicSalary,
    gratuityDays: roundQAR(gratuityDays),
    totalGratuityQAR,
    eosbAmount: totalGratuityQAR,
    leaveSalaryAccruedQAR,
    leaveDaysAccrued: unutilizedLeaveDays,
    isEligible: true,
    isAnupomSponsored: true,
    hasCompletedOneYear: true,
    effectiveEndDate,
    lastWorkingDayApplied,
    policyRatesUsed: {
      daysPerYearFirstPeriod: policy.daysPerYearFirstPeriod,
      daysPerYearAfterThreshold: policy.daysPerYearAfterThreshold,
      thresholdYears: policy.thresholdYears,
    },
  };
};
