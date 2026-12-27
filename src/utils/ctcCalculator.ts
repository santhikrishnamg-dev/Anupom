import { CompanyProject, Employee, CompanyProfile, PayrollAdjustmentRecord, EmployeeCareerHistoryRecord, EmployeeFileChangeLog, MonthlyPayrollApproval } from '../types';
import { calculateNormalOtAmount, calculateSpecialOtAmount } from './overtimeCalculator';
import { getEffectiveEmployeeSalaryForMonth, withEffectiveProjectForPeriod } from './careerHistoryUtils';
import { DEFAULT_COMPANY_NAME_EN } from './companyBrandSync';

export interface CTCRow {
  id: string;
  employeeId?: string;
  empNo?: string;
  name: string;
  designation: string;
  department: string;
  category: 'Staff' | 'Skilled' | 'Semi-Skilled' | 'Unskilled';
  headCount: number;

  // Direct Compensation Parameters
  basicSalary: number; // QAR
  calendarDays: number; // default: 30
  workingDays: number; // default: 26
  standardDailyHours: number; // default: 8
  overtimeHoursPerDay: number; // default: 2
  overtimeDaysPerMonth: number; // default: 26
  overtimeMultiplier: number; // default: 1.25
  isOtManual?: boolean;
  overtimeAmount: number; // QAR

  // Direct Cash Allowances
  foodAllowance: number; // QAR
  housingAllowance: number; // QAR
  transportAllowance: number; // QAR
  otherAllowance: number; // QAR
  grossMonthlySalary: number; // Calculated: basic + OT + cash allowances

  // Statutory Benefits Accruals (Monthly per Head)
  leaveDaysPerYear: number; // default: 30
  isLeaveSalaryManual?: boolean;
  leaveSalaryMonthly: number; // Default: basicSalary / 12
  gratuityDaysPerYear: number; // default: 21
  isGratuityManual?: boolean;
  gratuityMonthly: number; // Default: (basicSalary * 21 / 30) / 12
  annualAirTicketCost: number; // default: 1200
  isAirTicketManual?: boolean;
  airTicketMonthly: number; // Default: annualAirTicketCost / 12
  totalStatutoryMonthly: number; // Calculated

  // Indirect Welfare, Govt & Site Overheads (Monthly per Head)
  workmensCompInsuranceMonthly: number; // default: 50
  visaQidGovtFeesMonthly: number; // default: 100 (amortized 1200/yr)
  ppeSafetyGearMonthly: number; // default: 50
  campAccommodationMonthly: number; // default: 350
  campFoodCateringMonthly: number; // default: 350
  siteTransportationMonthly: number; // default: 200
  supportStaffCostMonthly: number; // default: 100 (Support staff cost per head monthly)
  trainingCostMonthly: number; // default: 50 (Training & induction cost per head monthly)
  otherOverheadsMonthly: number; // default: 50
  totalIndirectMonthly: number; // Calculated

  // Total CTC Outputs
  monthlyCtcPerHead: number; // Calculated
  annualCtcPerHead: number; // Calculated: monthlyCtcPerHead * 12
  totalMonthlyCtc: number; // Calculated: monthlyCtcPerHead * headCount
  totalAnnualCtc: number; // Calculated: annualCtcPerHead * headCount
  hourlyCtcRate: number; // Calculated: monthlyCtcPerHead / (workingDays * (standardDailyHours + overtimeHoursPerDay))
  dailyCtcRate: number; // Calculated: monthlyCtcPerHead / workingDays
  notes?: string;

  // Live Payroll Linkage
  payrollMonth?: string;
  payrollYear?: number;
  hasPayrollAdjustment?: boolean;
  actualOtBreakdown?: {
    fixedOt: number;
    normalOt: number;
    specialOt: number;
  };
}

export interface MasterOverheadMatrix {
  airTicketCost: number; // 1200
  airTicketTenureMonths: number; // 24 -> 1200 / 24 = 50.00
  qidAnnualFee: number; // 1220
  qidMonths: number; // 12 -> 1220 / 12 = 101.67
  insuranceAnnualFee: number; // 45
  insuranceMonths: number; // 12 -> 45 / 12 = 3.75
  ppeCost: number; // 200
  ppeMonths: number; // 6 -> 200 / 6 = 33.33
  campRoomRent: number; // 2300
  campOccupantsPerRoom: number; // 4 -> 2300 / 4 = 575.00
  messDailyRate: number; // 16
  messDaysPerMonth: number; // 30 -> 16 * 30 = 480.00
  transportationCost: number; // 2500
  transportationHeads: number; // 5 -> 2500 / 5 = 500.00
  supportStaffCost: number; // 100 -> default monthly support staff allocation per head (or pool/heads)
  supportStaffHeads?: number; // 1 -> heads sharing support staff cost
  trainingCost: number; // 600 -> technical & HSE training cost
  trainingMonths?: number; // 12 -> 600 / 12 = 50.00
  otherOverheadsMonthly: number; // 50 -> 50.00
}

export const DEFAULT_MASTER_OVERHEAD_MATRIX: MasterOverheadMatrix = {
  airTicketCost: 1200,
  airTicketTenureMonths: 24,
  qidAnnualFee: 1220,
  qidMonths: 12,
  insuranceAnnualFee: 45,
  insuranceMonths: 12,
  ppeCost: 200,
  ppeMonths: 6,
  campRoomRent: 2300,
  campOccupantsPerRoom: 4,
  messDailyRate: 16,
  messDaysPerMonth: 30,
  transportationCost: 2500,
  transportationHeads: 5,
  supportStaffCost: 100,
  supportStaffHeads: 1,
  trainingCost: 600,
  trainingMonths: 12,
  otherOverheadsMonthly: 50
};

export function calculateMasterOverheads(m: MasterOverheadMatrix) {
  const airTicketMonthly = m.airTicketTenureMonths > 0 ? Math.round((m.airTicketCost / m.airTicketTenureMonths) * 100) / 100 : 0;
  const qidMonthly = m.qidMonths > 0 ? Math.round((m.qidAnnualFee / m.qidMonths) * 100) / 100 : 0;
  const insuranceMonthly = m.insuranceMonths > 0 ? Math.round((m.insuranceAnnualFee / m.insuranceMonths) * 100) / 100 : 0;
  const ppeMonthly = m.ppeMonths > 0 ? Math.round((m.ppeCost / m.ppeMonths) * 100) / 100 : 0;
  const campAccMonthly = m.campOccupantsPerRoom > 0 ? Math.round((m.campRoomRent / m.campOccupantsPerRoom) * 100) / 100 : 0;
  const messMonthly = Math.round((m.messDailyRate * m.messDaysPerMonth) * 100) / 100;
  const transportationMonthly = (m.transportationHeads && m.transportationHeads > 0)
    ? Math.round(((m.transportationCost || 2500) / m.transportationHeads) * 100) / 100
    : 500;
  const supportStaffMonthly = (m.supportStaffHeads && m.supportStaffHeads > 0)
    ? Math.round(((m.supportStaffCost !== undefined ? m.supportStaffCost : 100) / m.supportStaffHeads) * 100) / 100
    : (m.supportStaffCost !== undefined ? Number(m.supportStaffCost) : 100);
  const trainingMonthly = (m.trainingMonths && m.trainingMonths > 0)
    ? Math.round(((m.trainingCost !== undefined ? m.trainingCost : 600) / m.trainingMonths) * 100) / 100
    : (m.trainingCost !== undefined ? Number(m.trainingCost) : 50);
  const otherOverheadsMonthly = m.otherOverheadsMonthly !== undefined ? Number(m.otherOverheadsMonthly) : 50;

  return {
    airTicketMonthly,
    qidMonthly,
    insuranceMonthly,
    ppeMonthly,
    campAccMonthly,
    messMonthly,
    transportationMonthly,
    supportStaffMonthly,
    trainingMonthly,
    otherOverheadsMonthly,
    totalMonthlyOverheadsPerHead: Math.round((
      airTicketMonthly + 
      qidMonthly + 
      insuranceMonthly + 
      ppeMonthly + 
      campAccMonthly + 
      messMonthly + 
      transportationMonthly + 
      supportStaffMonthly +
      trainingMonthly +
      otherOverheadsMonthly
    ) * 100) / 100
  };
}

/**
 * Applies master overhead matrix values across an individual CTCRow
 */
export function applyMasterOverheadsToRow(
  row: CTCRow, 
  matrix: MasterOverheadMatrix,
  options?: { forceAccommodation?: boolean; forceMess?: boolean; forceTransportation?: boolean }
): CTCRow {
  const calc = calculateMasterOverheads(matrix);
  const isStaff = row.category === 'Staff';

  const campAcc = (row.housingAllowance > 0 && !options?.forceAccommodation) ? 0 : calc.campAccMonthly;
  const campMess = (row.foodAllowance > 0 && !options?.forceMess) ? 0 : calc.messMonthly;
  const transport = (row.transportAllowance > 0 && !options?.forceTransportation) ? 0 : calc.transportationMonthly;

  return calculateCTCRow({
    ...row,
    airTicketMonthly: calc.airTicketMonthly,
    isAirTicketManual: true,
    annualAirTicketCost: matrix.airTicketCost,
    visaQidGovtFeesMonthly: calc.qidMonthly,
    workmensCompInsuranceMonthly: calc.insuranceMonthly,
    ppeSafetyGearMonthly: isStaff ? Math.round((calc.ppeMonthly * 0.5) * 100) / 100 : calc.ppeMonthly,
    campAccommodationMonthly: campAcc,
    campFoodCateringMonthly: campMess,
    siteTransportationMonthly: transport,
    supportStaffCostMonthly: calc.supportStaffMonthly,
    trainingCostMonthly: calc.trainingMonthly,
    otherOverheadsMonthly: calc.otherOverheadsMonthly
  });
}

export interface CTCMatrixSummary {
  totalHeadCount: number;
  totalMonthlyCtc: number;
  totalAnnualCtc: number;
  avgMonthlyCtcPerHead: number;
  avgAnnualCtcPerHead: number;
  avgHourlyCtcRate: number;
  totalDirectSalaryMonthly: number;
  totalStatutoryMonthly: number;
  totalIndirectMonthly: number;
  directSalaryPercentage: number;
  statutoryPercentage: number;
  indirectPercentage: number;
}

/**
 * Calculates all automatic CTC formulas for a row
 */
export function calculateCTCRow(row: Partial<CTCRow>): CTCRow {
  const id = row.id || `ctc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const name = row.name || 'New Position';
  const designation = row.designation || 'Technician';
  const department = row.department || 'Operations Division';
  const category = row.category || 'Skilled';
  const headCount = Math.max(1, Number(row.headCount) || 1);

  // Direct Compensation Parameters
  const basicSalary = Math.max(0, Number(row.basicSalary) || 0);
  const calendarDays = Math.max(1, Number(row.calendarDays) || 30);
  const workingDays = Math.max(1, Number(row.workingDays) || 26);
  const standardDailyHours = Math.max(1, Number(row.standardDailyHours) || 8);
  const overtimeHoursPerDay = Math.max(0, Number(row.overtimeHoursPerDay) || 0);
  const overtimeDaysPerMonth = Math.max(0, Number(row.overtimeDaysPerMonth) || 0);
  const overtimeMultiplier = Number(row.overtimeMultiplier) || 1.25;

  // Overtime Calculation
  // Statutory Hourly Wage: (Basic Monthly Salary / calendarDays / standardDailyHours)
  const hourlyRate = (basicSalary / calendarDays) / standardDailyHours;
  const autoOtAmount = Math.round(hourlyRate * overtimeMultiplier * (overtimeHoursPerDay * overtimeDaysPerMonth) * 100) / 100;
  const overtimeAmount = row.isOtManual && row.overtimeAmount !== undefined ? Math.max(0, Number(row.overtimeAmount)) : autoOtAmount;

  // Direct Cash Allowances
  const foodAllowance = Math.max(0, Number(row.foodAllowance) || 0);
  const housingAllowance = Math.max(0, Number(row.housingAllowance) || 0);
  const transportAllowance = Math.max(0, Number(row.transportAllowance) || 0);
  const otherAllowance = Math.max(0, Number(row.otherAllowance) || 0);

  const grossMonthlySalary = Math.round((basicSalary + overtimeAmount + foodAllowance + housingAllowance + transportAllowance + otherAllowance) * 100) / 100;

  // Statutory Benefits Accruals
  const leaveDaysPerYear = Number(row.leaveDaysPerYear) || 21;
  // Leave salary calculation based on Basic = Basic / 30 X 21 / 12
  const autoLeaveSalary = Math.round(((basicSalary / 30) * 21 / 12) * 100) / 100;
  const leaveSalaryMonthly = row.isLeaveSalaryManual && row.leaveSalaryMonthly !== undefined ? Math.max(0, Number(row.leaveSalaryMonthly)) : autoLeaveSalary;

  const gratuityDaysPerYear = Number(row.gratuityDaysPerYear) || 21;
  // Qatar Law: 21 days basic salary per completed year of service = (Basic / 30 * 21) / 12
  const autoGratuity = Math.round(((basicSalary / 30) * 21 / 12) * 100) / 100;
  const gratuityMonthly = row.isGratuityManual && row.gratuityMonthly !== undefined ? Math.max(0, Number(row.gratuityMonthly)) : autoGratuity;

  const airTicketMonthly = (row.isAirTicketManual && row.airTicketMonthly !== undefined)
    ? Math.max(0, Number(row.airTicketMonthly))
    : (row.airTicketMonthly !== undefined && row.airTicketMonthly > 0
        ? Number(row.airTicketMonthly)
        : Math.round((Number(row.annualAirTicketCost || 1200) / 24) * 100) / 100);
  const annualAirTicketCost = row.annualAirTicketCost !== undefined ? Number(row.annualAirTicketCost) : Math.round(airTicketMonthly * 24 * 100) / 100;

  const totalStatutoryMonthly = Math.round((leaveSalaryMonthly + gratuityMonthly + airTicketMonthly) * 100) / 100;

  // Indirect Welfare & Site Overheads
  const workmensCompInsuranceMonthly = Math.max(0, Number(row.workmensCompInsuranceMonthly) || 0);
  const visaQidGovtFeesMonthly = Math.max(0, Number(row.visaQidGovtFeesMonthly) || 0);
  const ppeSafetyGearMonthly = Math.max(0, Number(row.ppeSafetyGearMonthly) || 0);
  const campAccommodationMonthly = Math.max(0, Number(row.campAccommodationMonthly) || 0);
  const campFoodCateringMonthly = Math.max(0, Number(row.campFoodCateringMonthly) || 0);
  const siteTransportationMonthly = row.siteTransportationMonthly !== undefined ? Math.max(0, Number(row.siteTransportationMonthly)) : 500;
  const supportStaffCostMonthly = row.supportStaffCostMonthly !== undefined ? Math.max(0, Number(row.supportStaffCostMonthly)) : 100;
  const trainingCostMonthly = row.trainingCostMonthly !== undefined ? Math.max(0, Number(row.trainingCostMonthly)) : 50;
  const otherOverheadsMonthly = row.otherOverheadsMonthly !== undefined ? Math.max(0, Number(row.otherOverheadsMonthly)) : 50;

  const totalIndirectMonthly = Math.round((
    workmensCompInsuranceMonthly +
    visaQidGovtFeesMonthly +
    ppeSafetyGearMonthly +
    campAccommodationMonthly +
    campFoodCateringMonthly +
    siteTransportationMonthly +
    supportStaffCostMonthly +
    trainingCostMonthly +
    otherOverheadsMonthly
  ) * 100) / 100;

  // CTC Totals
  const monthlyCtcPerHead = Math.round((grossMonthlySalary + totalStatutoryMonthly + totalIndirectMonthly) * 100) / 100;
  const annualCtcPerHead = Math.round(monthlyCtcPerHead * 12 * 100) / 100;
  const totalMonthlyCtc = Math.round(monthlyCtcPerHead * headCount * 100) / 100;
  const totalAnnualCtc = Math.round(annualCtcPerHead * headCount * 100) / 100;

  const totalMonthlyHours = Math.max(1, workingDays * (standardDailyHours + overtimeHoursPerDay));
  const hourlyCtcRate = Math.round((monthlyCtcPerHead / totalMonthlyHours) * 100) / 100;
  const dailyCtcRate = Math.round((monthlyCtcPerHead / workingDays) * 100) / 100;

  return {
    id,
    employeeId: row.employeeId,
    empNo: row.empNo,
    name,
    designation,
    department,
    category,
    headCount,
    basicSalary,
    calendarDays,
    workingDays,
    standardDailyHours,
    overtimeHoursPerDay,
    overtimeDaysPerMonth,
    overtimeMultiplier,
    isOtManual: row.isOtManual || false,
    overtimeAmount,
    foodAllowance,
    housingAllowance,
    transportAllowance,
    otherAllowance,
    grossMonthlySalary,
    leaveDaysPerYear,
    isLeaveSalaryManual: row.isLeaveSalaryManual || false,
    leaveSalaryMonthly,
    gratuityDaysPerYear,
    isGratuityManual: row.isGratuityManual || false,
    gratuityMonthly,
    annualAirTicketCost,
    isAirTicketManual: row.isAirTicketManual || false,
    airTicketMonthly,
    totalStatutoryMonthly,
    workmensCompInsuranceMonthly,
    visaQidGovtFeesMonthly,
    ppeSafetyGearMonthly,
    campAccommodationMonthly,
    campFoodCateringMonthly,
    siteTransportationMonthly,
    supportStaffCostMonthly,
    trainingCostMonthly,
    otherOverheadsMonthly,
    totalIndirectMonthly,
    monthlyCtcPerHead,
    annualCtcPerHead,
    totalMonthlyCtc,
    totalAnnualCtc,
    hourlyCtcRate,
    dailyCtcRate,
    notes: row.notes || ''
  };
}

/**
 * Calculates cumulative matrix KPIs
 */
export function calculateMatrixSummary(rows: CTCRow[]): CTCMatrixSummary {
  if (!rows || rows.length === 0) {
    return {
      totalHeadCount: 0,
      totalMonthlyCtc: 0,
      totalAnnualCtc: 0,
      avgMonthlyCtcPerHead: 0,
      avgAnnualCtcPerHead: 0,
      avgHourlyCtcRate: 0,
      totalDirectSalaryMonthly: 0,
      totalStatutoryMonthly: 0,
      totalIndirectMonthly: 0,
      directSalaryPercentage: 0,
      statutoryPercentage: 0,
      indirectPercentage: 0
    };
  }

  let totalHeadCount = 0;
  let totalMonthlyCtc = 0;
  let totalAnnualCtc = 0;
  let totalDirectSalaryMonthly = 0;
  let totalStatutoryMonthly = 0;
  let totalIndirectMonthly = 0;
  let sumHourlyRateWeight = 0;

  rows.forEach(r => {
    const qty = r.headCount || 1;
    totalHeadCount += qty;
    totalMonthlyCtc += r.totalMonthlyCtc;
    totalAnnualCtc += r.totalAnnualCtc;
    totalDirectSalaryMonthly += (r.grossMonthlySalary * qty);
    totalStatutoryMonthly += (r.totalStatutoryMonthly * qty);
    totalIndirectMonthly += (r.totalIndirectMonthly * qty);
    sumHourlyRateWeight += (r.hourlyCtcRate * qty);
  });

  const avgMonthlyCtcPerHead = totalHeadCount > 0 ? Math.round((totalMonthlyCtc / totalHeadCount) * 100) / 100 : 0;
  const avgAnnualCtcPerHead = totalHeadCount > 0 ? Math.round((totalAnnualCtc / totalHeadCount) * 100) / 100 : 0;
  const avgHourlyCtcRate = totalHeadCount > 0 ? Math.round((sumHourlyRateWeight / totalHeadCount) * 100) / 100 : 0;

  const directSalaryPercentage = totalMonthlyCtc > 0 ? Math.round((totalDirectSalaryMonthly / totalMonthlyCtc) * 1000) / 10 : 0;
  const statutoryPercentage = totalMonthlyCtc > 0 ? Math.round((totalStatutoryMonthly / totalMonthlyCtc) * 1000) / 10 : 0;
  const indirectPercentage = totalMonthlyCtc > 0 ? Math.round((totalIndirectMonthly / totalMonthlyCtc) * 1000) / 10 : 0;

  return {
    totalHeadCount,
    totalMonthlyCtc: Math.round(totalMonthlyCtc * 100) / 100,
    totalAnnualCtc: Math.round(totalAnnualCtc * 100) / 100,
    avgMonthlyCtcPerHead,
    avgAnnualCtcPerHead,
    avgHourlyCtcRate,
    totalDirectSalaryMonthly: Math.round(totalDirectSalaryMonthly * 100) / 100,
    totalStatutoryMonthly: Math.round(totalStatutoryMonthly * 100) / 100,
    totalIndirectMonthly: Math.round(totalIndirectMonthly * 100) / 100,
    directSalaryPercentage,
    statutoryPercentage,
    indirectPercentage
  };
}

/**
 * Standard Qatar Construction & Contracting Trade Matrix
 */
export function getDefaultQatarCTCMatrix(): CTCRow[] {
  const seedTradeDefinitions: Partial<CTCRow>[] = [
    {
      id: 'ctc-trade-1',
      name: 'Site Project Engineer',
      designation: 'Site Engineer',
      department: 'Operations Division',
      category: 'Staff',
      headCount: 1,
      basicSalary: 4500,
      calendarDays: 30,
      workingDays: 26,
      standardDailyHours: 8,
      overtimeHoursPerDay: 2,
      overtimeDaysPerMonth: 26,
      overtimeMultiplier: 1.25,
      foodAllowance: 500,
      housingAllowance: 1200,
      transportAllowance: 500,
      otherAllowance: 300,
      leaveDaysPerYear: 30,
      gratuityDaysPerYear: 21,
      annualAirTicketCost: 1800,
      workmensCompInsuranceMonthly: 60,
      visaQidGovtFeesMonthly: 100,
      ppeSafetyGearMonthly: 50,
      campAccommodationMonthly: 0, // Staff allowance provided in cash
      campFoodCateringMonthly: 0,
      siteTransportationMonthly: 0,
      otherOverheadsMonthly: 100,
      notes: 'Supervisory site staff with cash accommodation & transport'
    },
    {
      id: 'ctc-trade-2',
      name: 'Site Operations Foreman',
      designation: 'Fireproofing Foreman',
      department: 'Operations Division',
      category: 'Staff',
      headCount: 2,
      basicSalary: 3200,
      calendarDays: 30,
      workingDays: 26,
      standardDailyHours: 8,
      overtimeHoursPerDay: 2,
      overtimeDaysPerMonth: 26,
      overtimeMultiplier: 1.25,
      foodAllowance: 400,
      housingAllowance: 600,
      transportAllowance: 300,
      otherAllowance: 200,
      leaveDaysPerYear: 30,
      gratuityDaysPerYear: 21,
      annualAirTicketCost: 1500,
      workmensCompInsuranceMonthly: 50,
      visaQidGovtFeesMonthly: 100,
      ppeSafetyGearMonthly: 60,
      campAccommodationMonthly: 0,
      campFoodCateringMonthly: 0,
      siteTransportationMonthly: 150,
      otherOverheadsMonthly: 75,
      notes: 'Foreman in charge of site crew & fireproofing application'
    },
    {
      id: 'ctc-trade-3',
      name: 'Certified Pin Welder',
      designation: 'Pin Welder',
      department: 'Operations Division',
      category: 'Skilled',
      headCount: 4,
      basicSalary: 1800,
      calendarDays: 30,
      workingDays: 26,
      standardDailyHours: 8,
      overtimeHoursPerDay: 2,
      overtimeDaysPerMonth: 26,
      overtimeMultiplier: 1.25,
      foodAllowance: 0, // Camp food provided
      housingAllowance: 0, // Camp housing provided
      transportAllowance: 0,
      otherAllowance: 100,
      leaveDaysPerYear: 30,
      gratuityDaysPerYear: 21,
      annualAirTicketCost: 1200,
      workmensCompInsuranceMonthly: 50,
      visaQidGovtFeesMonthly: 100,
      ppeSafetyGearMonthly: 75, // Welding visor, leather gloves, apron
      campAccommodationMonthly: 350,
      campFoodCateringMonthly: 350,
      siteTransportationMonthly: 200,
      otherOverheadsMonthly: 50,
      notes: 'Specialized structural pin welder with camp food & board'
    },
    {
      id: 'ctc-trade-4',
      name: 'Fire Proofing Sprayer',
      designation: 'Fire Proofing Sprayer',
      department: 'Operations Division',
      category: 'Skilled',
      headCount: 6,
      basicSalary: 1600,
      calendarDays: 30,
      workingDays: 26,
      standardDailyHours: 8,
      overtimeHoursPerDay: 2,
      overtimeDaysPerMonth: 26,
      overtimeMultiplier: 1.25,
      foodAllowance: 0,
      housingAllowance: 0,
      transportAllowance: 0,
      otherAllowance: 100,
      leaveDaysPerYear: 30,
      gratuityDaysPerYear: 21,
      annualAirTicketCost: 1200,
      workmensCompInsuranceMonthly: 50,
      visaQidGovtFeesMonthly: 100,
      ppeSafetyGearMonthly: 80, // Respirator masks, spray suits, eye protection
      campAccommodationMonthly: 350,
      campFoodCateringMonthly: 350,
      siteTransportationMonthly: 200,
      otherOverheadsMonthly: 50,
      notes: 'Machine applicator for cementitious fireproofing'
    },
    {
      id: 'ctc-trade-5',
      name: 'Skilled Mason',
      designation: 'Mason',
      department: 'Operations Division',
      category: 'Skilled',
      headCount: 5,
      basicSalary: 1400,
      calendarDays: 30,
      workingDays: 26,
      standardDailyHours: 8,
      overtimeHoursPerDay: 2,
      overtimeDaysPerMonth: 26,
      overtimeMultiplier: 1.25,
      foodAllowance: 0,
      housingAllowance: 0,
      transportAllowance: 0,
      otherAllowance: 50,
      leaveDaysPerYear: 30,
      gratuityDaysPerYear: 21,
      annualAirTicketCost: 1200,
      workmensCompInsuranceMonthly: 50,
      visaQidGovtFeesMonthly: 100,
      ppeSafetyGearMonthly: 50,
      campAccommodationMonthly: 350,
      campFoodCateringMonthly: 350,
      siteTransportationMonthly: 200,
      otherOverheadsMonthly: 50,
      notes: 'Plastering, screed & masonry work'
    },
    {
      id: 'ctc-trade-6',
      name: 'Steel Fixer',
      designation: 'Steel Fixer',
      department: 'Operations Division',
      category: 'Skilled',
      headCount: 4,
      basicSalary: 1400,
      calendarDays: 30,
      workingDays: 26,
      standardDailyHours: 8,
      overtimeHoursPerDay: 2,
      overtimeDaysPerMonth: 26,
      overtimeMultiplier: 1.25,
      foodAllowance: 0,
      housingAllowance: 0,
      transportAllowance: 0,
      otherAllowance: 50,
      leaveDaysPerYear: 30,
      gratuityDaysPerYear: 21,
      annualAirTicketCost: 1200,
      workmensCompInsuranceMonthly: 50,
      visaQidGovtFeesMonthly: 100,
      ppeSafetyGearMonthly: 50,
      campAccommodationMonthly: 350,
      campFoodCateringMonthly: 350,
      siteTransportationMonthly: 200,
      otherOverheadsMonthly: 50,
      notes: 'Reinforcement & wire tying crew'
    },
    {
      id: 'ctc-trade-7',
      name: 'Heavy Equipment / Machine Operator',
      designation: 'Machine Operator',
      department: 'Operations Division',
      category: 'Skilled',
      headCount: 2,
      basicSalary: 1900,
      calendarDays: 30,
      workingDays: 26,
      standardDailyHours: 8,
      overtimeHoursPerDay: 2,
      overtimeDaysPerMonth: 26,
      overtimeMultiplier: 1.25,
      foodAllowance: 0,
      housingAllowance: 0,
      transportAllowance: 0,
      otherAllowance: 100,
      leaveDaysPerYear: 30,
      gratuityDaysPerYear: 21,
      annualAirTicketCost: 1200,
      workmensCompInsuranceMonthly: 50,
      visaQidGovtFeesMonthly: 100,
      ppeSafetyGearMonthly: 50,
      campAccommodationMonthly: 350,
      campFoodCateringMonthly: 350,
      siteTransportationMonthly: 200,
      otherOverheadsMonthly: 50,
      notes: 'Pumps, mixers & generator operator'
    },
    {
      id: 'ctc-trade-8',
      name: 'Light / Heavy Driver',
      designation: 'Driver',
      department: 'Operations Division',
      category: 'Semi-Skilled',
      headCount: 2,
      basicSalary: 1800,
      calendarDays: 30,
      workingDays: 26,
      standardDailyHours: 8,
      overtimeHoursPerDay: 2,
      overtimeDaysPerMonth: 26,
      overtimeMultiplier: 1.25,
      foodAllowance: 0,
      housingAllowance: 0,
      transportAllowance: 0,
      otherAllowance: 100,
      leaveDaysPerYear: 30,
      gratuityDaysPerYear: 21,
      annualAirTicketCost: 1200,
      workmensCompInsuranceMonthly: 50,
      visaQidGovtFeesMonthly: 100,
      ppeSafetyGearMonthly: 40,
      campAccommodationMonthly: 350,
      campFoodCateringMonthly: 350,
      siteTransportationMonthly: 0, // Operates vehicle
      otherOverheadsMonthly: 50,
      notes: 'Material logistics & staff transport driver'
    },
    {
      id: 'ctc-trade-9',
      name: 'Site General Helper',
      designation: 'Helper',
      department: 'Operations Division',
      category: 'Unskilled',
      headCount: 10,
      basicSalary: 1000, // Qatar statutory minimum wage (Law No. 17 of 2020)
      calendarDays: 30,
      workingDays: 26,
      standardDailyHours: 8,
      overtimeHoursPerDay: 2,
      overtimeDaysPerMonth: 26,
      overtimeMultiplier: 1.25,
      foodAllowance: 0, // Camp provided
      housingAllowance: 0, // Camp provided
      transportAllowance: 0,
      otherAllowance: 0,
      leaveDaysPerYear: 30,
      gratuityDaysPerYear: 21,
      annualAirTicketCost: 1200,
      workmensCompInsuranceMonthly: 50,
      visaQidGovtFeesMonthly: 100,
      ppeSafetyGearMonthly: 50,
      campAccommodationMonthly: 350,
      campFoodCateringMonthly: 350,
      siteTransportationMonthly: 200,
      otherOverheadsMonthly: 50,
      notes: 'General manual site labor complying with Qatar 1,000 QAR basic minimum'
    }
  ];

  return seedTradeDefinitions.map(calculateCTCRow);
}

/**
 * Extracted Employee Payroll Components from live payroll record
 */
export interface EmployeePayrollComponents {
  employeeId: string;
  empNo: string;
  name: string;
  designation: string;
  department: string;
  category: 'Staff' | 'Skilled' | 'Semi-Skilled' | 'Unskilled';
  contractualBasic: number;
  actualBasic: number;
  fixedOtAllowance: number;
  normalOtHours: number;
  normalOtPay: number;
  specialOtHours: number;
  specialOtPay: number;
  totalOtPay: number;
  foodAllowance: number;
  housingAllowance: number;
  transportAllowance: number;
  otherAllowance: number;
  grossEarnings: number;
  hasPayrollAdjustment: boolean;
  unpaidDays: number;
  unpaidDeduction: number;
  netSalary: number;
}

/**
 * Extracts payroll components for an employee considering actual basic and OT allowance from payroll adjustments
 */
export function extractEmployeePayrollComponents(
  emp: Employee,
  month: string = 'August',
  year: number = 2026,
  adjustments?: Record<string, PayrollAdjustmentRecord>,
  employeeHistory?: EmployeeCareerHistoryRecord[],
  payrollApprovals?: Record<string, MonthlyPayrollApproval>,
  employeeChangeLogs?: EmployeeFileChangeLog[],
  projects?: CompanyProject[]
): EmployeePayrollComponents {
  const key = `${month}_${year}_${emp.id}`;
  const periodKey = `${month}_${year}`;
  const periodApproval = payrollApprovals?.[periodKey];
  const isLocked = Boolean(periodApproval?.locked || periodApproval?.status === 'Approved by GM');
  const lockedRow = isLocked ? periodApproval?.lockedSnapshot?.rows?.[emp.id] : undefined;
  const lockedMeta = isLocked ? periodApproval?.lockedSnapshot?.employeeMeta?.[emp.id] : undefined;
  const resolvedEmp = withEffectiveProjectForPeriod(
    emp,
    month,
    year,
    employeeHistory || [],
    employeeChangeLogs || [],
    lockedMeta,
    projects || []
  );
  const adj = lockedRow || (adjustments ? adjustments[key] : undefined);

  const effSalary = getEffectiveEmployeeSalaryForMonth(emp, month, year, employeeHistory || []);

  const contractualBasic = lockedRow
    ? (lockedRow.contractualBasicSalary ?? lockedRow.basicSalary ?? emp.basicSalary ?? 0)
    : effSalary.contractualBasicSalary;

  const actualBasic = lockedRow
    ? (lockedRow.basicSalary ?? contractualBasic)
    : (effSalary.hasCareerChange ? effSalary.basicSalary : (adj?.basicSalary !== undefined ? adj.basicSalary : effSalary.basicSalary));

  const fixedOtAllowance = lockedRow
    ? (lockedRow.fixedOtEarned !== undefined ? lockedRow.fixedOtEarned : (lockedRow.fixedOtAllowance ?? 0))
    : (effSalary.hasCareerChange
        ? effSalary.otAllowance
        : (adj?.fixedOtEarned !== undefined
            ? adj.fixedOtEarned
            : (adj?.fixedOtAllowance !== undefined ? adj.fixedOtAllowance : effSalary.otAllowance)));

  const normalOtHours = adj?.normalOtHours !== undefined
    ? adj.normalOtHours
    : (adj?.otHoursNormal || 0);

  const normalOtPay = (lockedRow && lockedRow.normalOtAmount !== undefined)
    ? lockedRow.normalOtAmount
    : (normalOtHours > 0
        ? calculateNormalOtAmount(actualBasic, normalOtHours, 30)
        : (adj?.normalOtAmount ?? 0));

  const specialOtHours = adj?.specialOtHours !== undefined
    ? adj.specialOtHours
    : (adj?.otHoursSpecial || 0);

  const specialOtPay = (lockedRow && lockedRow.specialOtAmount !== undefined)
    ? lockedRow.specialOtAmount
    : (specialOtHours > 0
        ? calculateSpecialOtAmount(actualBasic, specialOtHours, 30)
        : (adj?.specialOtAmount ?? 0));

  // Total OT Pay from payroll
  let totalOtPay = 0;
  if (lockedRow && lockedRow.otAmount !== undefined) {
    totalOtPay = lockedRow.otAmount;
  } else if (adj && adj.otAmount !== undefined && adj.otAmount > 0 && !effSalary.hasCareerChange) {
    totalOtPay = adj.otAmount;
  } else {
    totalOtPay = Math.round((fixedOtAllowance + normalOtPay + specialOtPay) * 100) / 100;
  }
  if (totalOtPay === 0 && fixedOtAllowance > 0) {
    totalOtPay = fixedOtAllowance;
  }

  const foodAllowance = lockedRow
    ? (lockedRow.foodAllowance ?? 0)
    : (effSalary.hasCareerChange ? effSalary.foodAllowance : (adj?.foodAllowance !== undefined ? adj.foodAllowance : effSalary.foodAllowance));
  const housingAllowance = lockedRow
    ? (lockedRow.housingAllowance ?? 0)
    : (effSalary.hasCareerChange ? effSalary.housingAllowance : (adj?.housingAllowance !== undefined ? adj.housingAllowance : effSalary.housingAllowance));
  const transportAllowance = lockedRow
    ? (lockedRow.transportAllowance ?? 0)
    : (effSalary.hasCareerChange ? effSalary.transportAllowance : (adj?.transportAllowance !== undefined ? adj.transportAllowance : effSalary.transportAllowance));
  const otherAllowance = lockedRow
    ? (lockedRow.contractualOtherAllowance ?? lockedRow.otherAllowance ?? 0)
    : (effSalary.hasCareerChange
        ? effSalary.otherAllowance
        : (adj?.contractualOtherAllowance !== undefined
            ? adj.contractualOtherAllowance
            : (adj?.otherAllowance !== undefined ? adj.otherAllowance : effSalary.otherAllowance)));

  const grossEarnings = (adj?.grossEarnings !== undefined && !effSalary.hasCareerChange)
    ? adj.grossEarnings
    : Math.round((actualBasic + totalOtPay + foodAllowance + housingAllowance + transportAllowance + otherAllowance) * 100) / 100;

  const isStaff = (emp.category || '').toLowerCase().includes('staff') || contractualBasic >= 3000;
  const category: CTCRow['category'] = isStaff ? 'Staff' : 'Skilled';

  return {
    employeeId: emp.id,
    empNo: emp.empNo,
    name: emp.name,
    designation: emp.designation || 'Technician',
    department: resolvedEmp.project || resolvedEmp.department || 'Operations Division',
    category,
    contractualBasic,
    actualBasic,
    fixedOtAllowance,
    normalOtHours,
    normalOtPay,
    specialOtHours,
    specialOtPay,
    totalOtPay,
    foodAllowance,
    housingAllowance,
    transportAllowance,
    otherAllowance,
    grossEarnings,
    hasPayrollAdjustment: !!adj,
    unpaidDays: adj?.unpaidDays || 0,
    unpaidDeduction: adj?.unpaidDeduction || 0,
    netSalary: (adj?.netSalary || adj?.netPayable) && !effSalary.hasCareerChange ? (adj?.netSalary || adj?.netPayable || grossEarnings) : grossEarnings
  };
}

/**
 * Builds a CTCRow for an employee populated with actual payroll components
 */
export function createCTCRowFromEmployeePayroll(
  emp: Employee,
  month: string = 'August',
  year: number = 2026,
  adjustments?: Record<string, PayrollAdjustmentRecord>,
  customOverheads?: Partial<CTCRow>,
  masterMatrix: MasterOverheadMatrix = DEFAULT_MASTER_OVERHEAD_MATRIX,
  employeeHistory?: EmployeeCareerHistoryRecord[],
  payrollApprovals?: Record<string, MonthlyPayrollApproval>,
  employeeChangeLogs?: EmployeeFileChangeLog[],
  projects?: CompanyProject[]
): CTCRow {
  const p = extractEmployeePayrollComponents(emp, month, year, adjustments, employeeHistory, payrollApprovals, employeeChangeLogs, projects);
  const isStaff = p.category === 'Staff';
  const masterCalcs = calculateMasterOverheads(masterMatrix);

  const campAccommodationMonthly = customOverheads?.campAccommodationMonthly !== undefined
    ? customOverheads.campAccommodationMonthly
    : (p.housingAllowance > 0 ? 0 : masterCalcs.campAccMonthly);

  const campFoodCateringMonthly = customOverheads?.campFoodCateringMonthly !== undefined
    ? customOverheads.campFoodCateringMonthly
    : (p.foodAllowance > 0 ? 0 : masterCalcs.messMonthly);

  const siteTransportationMonthly = customOverheads?.siteTransportationMonthly !== undefined
    ? customOverheads.siteTransportationMonthly
    : (p.transportAllowance > 0 ? 0 : masterCalcs.transportationMonthly);

  const airTicketMonthly = customOverheads?.airTicketMonthly !== undefined
    ? customOverheads.airTicketMonthly
    : masterCalcs.airTicketMonthly;

  const annualAirTicketCost = customOverheads?.annualAirTicketCost !== undefined
    ? customOverheads.annualAirTicketCost
    : masterMatrix.airTicketCost;

  const ppeSafetyGearMonthly = customOverheads?.ppeSafetyGearMonthly !== undefined
    ? customOverheads.ppeSafetyGearMonthly
    : (isStaff ? Math.round((masterCalcs.ppeMonthly * 0.5) * 100) / 100 : masterCalcs.ppeMonthly);

  const visaQidGovtFeesMonthly = customOverheads?.visaQidGovtFeesMonthly !== undefined
    ? customOverheads.visaQidGovtFeesMonthly
    : masterCalcs.qidMonthly;

  const workmensCompInsuranceMonthly = customOverheads?.workmensCompInsuranceMonthly !== undefined
    ? customOverheads.workmensCompInsuranceMonthly
    : masterCalcs.insuranceMonthly;

  const row = calculateCTCRow({
    id: `ctc-emp-${emp.id}`,
    employeeId: emp.id,
    empNo: emp.empNo,
    name: emp.name,
    designation: emp.designation || 'Technician',
    department: p.department || 'Operations Division',
    category: p.category,
    headCount: customOverheads?.headCount || 1,

    // Direct compensation derived directly from payroll report
    basicSalary: p.actualBasic,
    calendarDays: customOverheads?.calendarDays || 30,
    workingDays: customOverheads?.workingDays || 26,
    standardDailyHours: customOverheads?.standardDailyHours || 8,
    overtimeHoursPerDay: isStaff ? 0 : (customOverheads?.overtimeHoursPerDay ?? 2),
    overtimeDaysPerMonth: isStaff ? 0 : (customOverheads?.overtimeDaysPerMonth ?? 26),
    overtimeMultiplier: customOverheads?.overtimeMultiplier || 1.25,
    isOtManual: true, // Preserve exact actual payroll OT allowance
    overtimeAmount: p.totalOtPay,

    // Allowances
    foodAllowance: p.foodAllowance,
    housingAllowance: p.housingAllowance,
    transportAllowance: p.transportAllowance,
    otherAllowance: p.otherAllowance,

    // Statutory Provisions
    leaveDaysPerYear: customOverheads?.leaveDaysPerYear || 21,
    gratuityDaysPerYear: customOverheads?.gratuityDaysPerYear || 21,
    airTicketMonthly,
    isAirTicketManual: true,
    annualAirTicketCost,

    // Site Overheads (Master Matrix formula values)
    workmensCompInsuranceMonthly,
    visaQidGovtFeesMonthly,
    ppeSafetyGearMonthly,
    campAccommodationMonthly,
    campFoodCateringMonthly,
    siteTransportationMonthly,
    supportStaffCostMonthly: customOverheads?.supportStaffCostMonthly ?? masterCalcs.supportStaffMonthly,
    trainingCostMonthly: customOverheads?.trainingCostMonthly ?? masterCalcs.trainingMonthly,
    otherOverheadsMonthly: customOverheads?.otherOverheadsMonthly ?? masterCalcs.otherOverheadsMonthly,

    notes: p.hasPayrollAdjustment 
      ? `Payroll Report: ${month} ${year} (Actual Basic & OT Sync)`
      : `Human Resources Payroll Profile (Emp #${emp.empNo})`
  });

  return {
    ...row,
    payrollMonth: month,
    payrollYear: year,
    hasPayrollAdjustment: p.hasPayrollAdjustment,
    actualOtBreakdown: {
      fixedOt: p.fixedOtAllowance,
      normalOt: p.normalOtPay,
      specialOt: p.specialOtPay
    }
  };
}

/**
 * Synchronizes all employees from the live employee directory and payroll adjustments
 */
export function syncAllEmployeesFromPayroll(
  employees: Employee[],
  month: string = 'August',
  year: number = 2026,
  adjustments?: Record<string, PayrollAdjustmentRecord>,
  existingRows?: CTCRow[],
  masterMatrix: MasterOverheadMatrix = DEFAULT_MASTER_OVERHEAD_MATRIX,
  employeeHistory?: EmployeeCareerHistoryRecord[],
  payrollApprovals?: Record<string, MonthlyPayrollApproval>,
  employeeChangeLogs?: EmployeeFileChangeLog[],
  projects?: CompanyProject[]
): CTCRow[] {
  if (!employees || employees.length === 0) return getDefaultQatarCTCMatrix();

  const activeEmployees = employees.filter(e => e.status === 'Active');
  const targetList = activeEmployees.length > 0 ? activeEmployees : employees;

  const existingMap = new Map<string, CTCRow>();
  if (existingRows) {
    existingRows.forEach(r => {
      if (r.employeeId) existingMap.set(r.employeeId, r);
      if (r.empNo) existingMap.set(r.empNo, r);
    });
  }

  return targetList.map(emp => {
    const existing = existingMap.get(emp.id) || (emp.empNo ? existingMap.get(emp.empNo) : undefined);
    const eff = getEffectiveEmployeeSalaryForMonth(emp, month, year, employeeHistory || []);
    const sameHousingMode = existing ? (existing.housingAllowance > 0) === (eff.housingAllowance > 0) : false;
    const sameFoodMode = existing ? (existing.foodAllowance > 0) === (eff.foodAllowance > 0) : false;
    const sameTransportMode = existing ? (existing.transportAllowance > 0) === (eff.transportAllowance > 0) : false;

    const customOverheads = existing ? {
      headCount: existing.headCount,
      calendarDays: existing.calendarDays,
      workingDays: existing.workingDays,
      standardDailyHours: existing.standardDailyHours,
      overtimeHoursPerDay: existing.overtimeHoursPerDay,
      overtimeDaysPerMonth: existing.overtimeDaysPerMonth,
      overtimeMultiplier: existing.overtimeMultiplier,
      leaveDaysPerYear: existing.leaveDaysPerYear,
      gratuityDaysPerYear: existing.gratuityDaysPerYear,
      annualAirTicketCost: existing.annualAirTicketCost,
      airTicketMonthly: existing.airTicketMonthly,
      workmensCompInsuranceMonthly: existing.workmensCompInsuranceMonthly,
      visaQidGovtFeesMonthly: existing.visaQidGovtFeesMonthly,
      ppeSafetyGearMonthly: existing.ppeSafetyGearMonthly,
      campAccommodationMonthly: sameHousingMode ? existing.campAccommodationMonthly : undefined,
      campFoodCateringMonthly: sameFoodMode ? existing.campFoodCateringMonthly : undefined,
      siteTransportationMonthly: sameTransportMode ? existing.siteTransportationMonthly : undefined,
      supportStaffCostMonthly: existing.supportStaffCostMonthly,
      trainingCostMonthly: existing.trainingCostMonthly,
      otherOverheadsMonthly: existing.otherOverheadsMonthly
    } : undefined;

    return createCTCRowFromEmployeePayroll(emp, month, year, adjustments, customOverheads, masterMatrix, employeeHistory, payrollApprovals, employeeChangeLogs, projects);
  });
}

/**
 * Maps active employees from the live Employee Directory to editable CTC Matrix rows
 */
export function convertEmployeesToCTCRows(employees: Employee[]): CTCRow[] {
  return syncAllEmployeesFromPayroll(employees, 'August', 2026);
}

/**
 * Formats QAR currency
 */
export function formatQAR(amount: number): string {
  return new Intl.NumberFormat('en-QA', {
    style: 'currency',
    currency: 'QAR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount || 0);
}

/**
 * Formats plain number with 2 decimals
 */
export function formatNum(val: number): string {
  return (val || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

/**
 * Exports CTC matrix to clean CSV
 */
export function exportCTCToCSV(rows: CTCRow[], summary: CTCMatrixSummary, companyName: string = DEFAULT_COMPANY_NAME_EN): void {
  const headers = [
    'S.No',
    'Position / Employee Name',
    'Designation / Trade',
    'Department',
    'Category',
    'Head Count',
    'Basic Salary (QAR)',
    'Working Days',
    'OT Hours/Day',
    'OT Multiplier',
    'Monthly OT Pay (QAR)',
    'Food Allow (QAR)',
    'Housing Allow (QAR)',
    'Transport Allow (QAR)',
    'Other Allow (QAR)',
    'Gross Monthly Salary (QAR)',
    'Leave Salary Provision (QAR)',
    'EOSB Gratuity Provision (QAR)',
    'Air Ticket Monthly (QAR)',
    'Total Statutory (QAR)',
    'Workmens Comp / Insurance (QAR)',
    'QID / Visa Fees (QAR)',
    'PPE & Safety Gear (QAR)',
    'Camp Accommodation (QAR)',
    'Camp Food Catering (QAR)',
    'Site Transport (QAR)',
    'Other Overheads (QAR)',
    'Total Indirect Costs (QAR)',
    'Monthly CTC / Head (QAR)',
    'Annual CTC / Head (QAR)',
    'Total Monthly CTC (QAR)',
    'Total Annual CTC (QAR)',
    'Hourly CTC Rate (QAR/hr)',
    'Daily CTC Rate (QAR/day)',
    'Notes'
  ];

  const escapeCSV = (val: any) => {
    if (val === undefined || val === null) return '""';
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };

  const dataLines = rows.map((r, idx) => [
    idx + 1,
    r.name,
    r.designation,
    r.department,
    r.category,
    r.headCount,
    r.basicSalary,
    r.workingDays,
    r.overtimeHoursPerDay,
    r.overtimeMultiplier,
    r.overtimeAmount,
    r.foodAllowance,
    r.housingAllowance,
    r.transportAllowance,
    r.otherAllowance,
    r.grossMonthlySalary,
    r.leaveSalaryMonthly,
    r.gratuityMonthly,
    r.airTicketMonthly,
    r.totalStatutoryMonthly,
    r.workmensCompInsuranceMonthly,
    r.visaQidGovtFeesMonthly,
    r.ppeSafetyGearMonthly,
    r.campAccommodationMonthly,
    r.campFoodCateringMonthly,
    r.siteTransportationMonthly,
    r.otherOverheadsMonthly,
    r.totalIndirectMonthly,
    r.monthlyCtcPerHead,
    r.annualCtcPerHead,
    r.totalMonthlyCtc,
    r.totalAnnualCtc,
    r.hourlyCtcRate,
    r.dailyCtcRate,
    r.notes || ''
  ].map(escapeCSV).join(','));

  // Summary row
  const summaryLine = [
    'TOTAL',
    `Workforce CTC (${summary.totalHeadCount} Heads)`,
    '',
    '',
    '',
    summary.totalHeadCount,
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    summary.totalDirectSalaryMonthly,
    '',
    '',
    '',
    summary.totalStatutoryMonthly,
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    summary.totalIndirectMonthly,
    summary.avgMonthlyCtcPerHead,
    summary.avgAnnualCtcPerHead,
    summary.totalMonthlyCtc,
    summary.totalAnnualCtc,
    summary.avgHourlyCtcRate,
    '',
    `Direct: ${summary.directSalaryPercentage}%, Stat: ${summary.statutoryPercentage}%, Indirect: ${summary.indirectPercentage}%`
  ].map(escapeCSV).join(',');

  const csvContent = [
    `# ${companyName} - COST TO COMPANY (CTC) REPORT - QATAR LABOUR LAW COMPLIANT`,
    `# Generated on: ${new Date().toISOString()}`,
    headers.map(escapeCSV).join(','),
    ...dataLines,
    summaryLine
  ].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `CTC_Calculation_Qatar_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
