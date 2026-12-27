/**
 * GRSIA (General Retirement & Social Insurance Authority) – State of Qatar
 *
 * Applies to eligible Qatari nationals only (Law No. 1 of 2022 on Social Insurance:
 * standard 7% employee + 14% employer contribution, capped at QAR 100,000/month).
 * Rates remain configurable per company policy via `GrsiaRates`.
 */

export interface GrsiaRates {
  employeeRatePercent: number;
  employerRatePercent: number;
  monthlySalaryCapQAR: number | null;
}

export const QATAR_LAW_1_2022_GRSIA_RATES: GrsiaRates = {
  employeeRatePercent: 7,
  employerRatePercent: 14,
  monthlySalaryCapQAR: 100000,
};

export const DEFAULT_GRSIA_RATES: GrsiaRates = {
  ...QATAR_LAW_1_2022_GRSIA_RATES,
};

export interface GrsiaEligibilityInput {
  nationality?: string | null;
  qid?: string | null;
  forceEligible?: boolean | null;
}

export interface GrsiaCalculationResult {
  isEligible: boolean;
  reason: string;
  pensionableSalary: number;
  employeeContribution: number;
  employerContribution: number;
  totalContribution: number;
  ratesUsed: GrsiaRates;
}

import { isEmployeeRecordActive, isQatariNationalityQID, roundQAR } from './qatarDateMoney';

export function isQatariNational(input: GrsiaEligibilityInput): boolean {
  if (input.forceEligible === true) return true;
  if (input.forceEligible === false) return false;
  const nat = (input.nationality || '').trim().toLowerCase();
  if (nat.includes('qatar') || nat === 'qa') return true;
  return isQatariNationalityQID(input.qid);
}

export function calculateGrsiaContributions(
  basicSalary: number,
  input: GrsiaEligibilityInput,
  rates: GrsiaRates = DEFAULT_GRSIA_RATES
): GrsiaCalculationResult {
  if (!isQatariNational(input)) {
    return {
      isEligible: false,
      reason: 'Not a Qatari national – GRSIA contributions not applicable.',
      pensionableSalary: 0,
      employeeContribution: 0,
      employerContribution: 0,
      totalContribution: 0,
      ratesUsed: rates,
    };
  }

  let pensionable = Math.max(0, Number(basicSalary) || 0);
  if (rates.monthlySalaryCapQAR != null && rates.monthlySalaryCapQAR > 0) {
    pensionable = Math.min(pensionable, rates.monthlySalaryCapQAR);
  }

  const employeeContribution = roundQAR(pensionable * (rates.employeeRatePercent / 100));
  const employerContribution = roundQAR(pensionable * (rates.employerRatePercent / 100));

  return {
    isEligible: true,
    reason: 'Qatari national – GRSIA contributions calculated.',
    pensionableSalary: pensionable,
    employeeContribution,
    employerContribution,
    totalContribution: roundQAR(employeeContribution + employerContribution),
    ratesUsed: rates,
  };
}

export function computeQatarization(
  employees: Array<{ nationality?: string | null; qid?: string | null; status?: string | null; is_active?: boolean | null }>
) {
  const active = employees.filter(isEmployeeRecordActive);
  const qatariCount = active.filter((e) =>
    isQatariNational({ nationality: e.nationality, qid: e.qid })
  ).length;
  const totalActive = active.length;
  return {
    totalActive,
    qatariCount,
    nonQatariCount: totalActive - qatariCount,
    qatarizationPercent: totalActive === 0 ? 0 : Math.round((qatariCount / totalActive) * 10000) / 100,
  };
}
