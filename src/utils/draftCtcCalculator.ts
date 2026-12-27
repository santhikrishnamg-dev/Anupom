export type DraftCTCType = 'local' | 'international';

export interface DraftPositionRow {
  id: string;
  projectName: string;
  positionTitle: string;
  department: string;
  category: 'Staff' | 'Skilled' | 'Semi-Skilled' | 'Unskilled';
  headCount: number;

  // 1. Direct Compensation Parameters
  basicSalary: number; // QAR
  workingDays: number; // default: 26
  standardDailyHours: number; // default: 8
  overtimeHoursPerDay: number; // default: 2 (0 for staff)
  overtimeDaysPerMonth: number; // default: 26
  overtimeMultiplier: number; // default: 1.25
  overtimeAmount: number; // Calculated

  // 2. Direct Cash Allowances
  foodAllowance: number; // QAR
  housingAllowance: number; // QAR
  transportAllowance: number; // QAR
  otherAllowance: number; // QAR
  grossMonthlySalary: number; // Calculated: basic + OT + cash allowances

  // 3. Statutory Benefits Accruals (Monthly per Head)
  leaveSalaryMonthly: number; // Basic / 12 (30 days/yr)
  gratuityMonthly: number; // (Basic * 21 / 30) / 12
  annualAirTicketCost: number; // default: 1200
  airTicketTenureMonths: number; // default: 12 or 24 months
  airTicketMonthly: number; // annualAirTicketCost / airTicketTenureMonths
  totalStatutoryMonthly: number; // Calculated

  // 4. Indirect Welfare, Site & Master Overheads (Monthly per Head)
  campAccommodationMonthly: number; // default: 575 (2300/4)
  campFoodCateringMonthly: number; // default: 480 (16*30)
  siteTransportationMonthly: number; // default: 500 (2500/5)
  ppeSafetyGearMonthly: number; // default: 33.33 (200/6)
  workmensCompInsuranceMonthly: number; // default: 3.75 (45/12)
  qidGovtFeesMonthly: number; // default: 101.67 (1220/12)
  supportStaffCostMonthly: number; // default: 100.00 (Support staff cost per head monthly)
  trainingCostMonthly: number; // default: 50.00 (Training & safety induction cost per head monthly)
  otherOverheadsMonthly: number; // default: 50
  totalIndirectMonthly: number; // Calculated

  // 5. ADDITIONAL HIRING / MOBILIZATION MODULES:
  // --- International Hiring Modules ---
  qvcCostAnnual: number; // default: 360
  qvcAmortizationMonths: number; // default: 12 -> 360 / 12 = 30.00
  qvcMonthly: number; // 30.00

  visaCostAnnual: number; // default: 360
  visaAmortizationMonths: number; // default: 12 -> 360 / 12 = 30.00
  visaCostMonthly: number; // 30.00

  joiningTicketCost: number; // default: 750
  joiningTicketAmortizationMonths: number; // default: 12 -> 750 / 12 = 62.50
  joiningTicketMonthly: number; // 62.50

  // --- Local Transfer Modules ---
  visaTransferCost: number; // default: 2200
  visaTransferAmortizationMonths: number; // default: 12 -> 2200 / 12 = 183.33
  visaTransferMonthly: number; // 183.33

  eContractCost: number; // default: 60
  eContractAmortizationMonths: number; // default: 12 -> 60 / 12 = 5.00
  eContractMonthly: number; // 5.00

  otherLocalCost: number; // default: 0
  otherLocalAmortizationMonths: number; // default: 12 -> 0 / 12 = 0.00
  otherLocalMonthly: number; // 0.00

  // Total Mobilization / Hiring Monthly Cost per Head
  totalHiringMonthly: number;

  // 6. TOTAL CTC OUTPUTS
  monthlyCtcPerHead: number; // gross + statutory + indirect + hiring
  annualCtcPerHead: number; // monthlyCtcPerHead * 12
  totalMonthlyCtcPosition: number; // monthlyCtcPerHead * headCount
  totalAnnualCtcPosition: number; // annualCtcPerHead * headCount

  // 7. HOURLY RATES
  basicHourlyRate: number; // basicSalary / (workingDays * standardDailyHours)
  hourlyCtcRate: number; // monthlyCtcPerHead / (workingDays * (standardDailyHours + overtimeHoursPerDay))
  dailyCtcRate: number; // monthlyCtcPerHead / workingDays

  notes?: string;
}

export interface DraftProjectSummary {
  totalPositions: number;
  totalHeadCount: number;
  totalBasicMonthly: number;
  totalGrossMonthly: number;
  totalStatutoryMonthly: number;
  totalIndirectMonthly: number;
  totalHiringMonthly: number;
  totalMonthlyCtc: number;
  totalAnnualCtc: number;
  averageCtcPerHead: number;
  averageHourlyRate: number;
  categoryBreakdown: {
    category: string;
    headCount: number;
    monthlyCtc: number;
    pct: number;
  }[];
}

/**
 * Calculates all derived fields for a draft position row
 */
export function calculateDraftPositionRow(
  raw: Partial<DraftPositionRow>, 
  type: DraftCTCType = 'local'
): DraftPositionRow {
  const id = raw.id || `pos-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const projectName = raw.projectName || 'New Tender Project';
  const positionTitle = raw.positionTitle || 'Custom Site Position';
  const department = raw.department || 'Operations';
  const category = raw.category || 'Skilled';
  const headCount = Math.max(1, Number(raw.headCount) || 1);

  // Direct Compensation
  const basicSalary = Math.max(0, Number(raw.basicSalary) || 1500);
  const workingDays = Math.max(1, Number(raw.workingDays) || 26);
  const standardDailyHours = Math.max(1, Number(raw.standardDailyHours) || 8);
  const overtimeHoursPerDay = category === 'Staff' ? 0 : Math.max(0, Number(raw.overtimeHoursPerDay) !== undefined ? Number(raw.overtimeHoursPerDay) : 2);
  const overtimeDaysPerMonth = Math.max(0, Number(raw.overtimeDaysPerMonth) || workingDays);
  const overtimeMultiplier = Number(raw.overtimeMultiplier) || 1.25;

  // Basic Hourly Rate: Basic / (workingDays * standardDailyHours)
  const basicHourlyRate = Math.round((basicSalary / (workingDays * standardDailyHours)) * 100) / 100;

  // Calculated OT Amount
  const overtimeAmount = raw.overtimeAmount !== undefined && raw.overtimeAmount > 0 && category !== 'Staff'
    ? raw.overtimeAmount
    : Math.round((basicHourlyRate * overtimeMultiplier * overtimeHoursPerDay * overtimeDaysPerMonth) * 100) / 100;

  // Cash allowances
  const foodAllowance = Math.max(0, Number(raw.foodAllowance) || 0);
  const housingAllowance = Math.max(0, Number(raw.housingAllowance) || 0);
  const transportAllowance = Math.max(0, Number(raw.transportAllowance) || 0);
  const otherAllowance = Math.max(0, Number(raw.otherAllowance) || 0);

  const grossMonthlySalary = Math.round((basicSalary + overtimeAmount + foodAllowance + housingAllowance + transportAllowance + otherAllowance) * 100) / 100;

  // Statutory Accruals
  const leaveSalaryMonthly = Math.round((basicSalary / 12) * 100) / 100; // 30 days basic pay per year
  const gratuityMonthly = Math.round(((basicSalary * 21 / 30) / 12) * 100) / 100; // Qatar Labour Law Article 54 (21 days/year)
  const annualAirTicketCost = Number(raw.annualAirTicketCost) !== undefined ? Number(raw.annualAirTicketCost) : 1200;
  const airTicketTenureMonths = Number(raw.airTicketTenureMonths) || 24;
  const airTicketMonthly = airTicketTenureMonths > 0 ? Math.round((annualAirTicketCost / airTicketTenureMonths) * 100) / 100 : 0;
  const totalStatutoryMonthly = Math.round((leaveSalaryMonthly + gratuityMonthly + airTicketMonthly) * 100) / 100;

  // Indirect / Site Overheads
  // If cash allowances are provided (e.g. staff), site camp/mess/transp is usually 0
  const isProvidingCashHousing = housingAllowance > 0 || category === 'Staff';
  const isProvidingCashFood = foodAllowance > 0 || category === 'Staff';
  const isProvidingCashTransp = transportAllowance > 0 || category === 'Staff';

  const campAccommodationMonthly = isProvidingCashHousing 
    ? (Number(raw.campAccommodationMonthly) || 0)
    : (raw.campAccommodationMonthly !== undefined ? Number(raw.campAccommodationMonthly) : 575); // 2300/4

  const campFoodCateringMonthly = isProvidingCashFood 
    ? (Number(raw.campFoodCateringMonthly) || 0)
    : (raw.campFoodCateringMonthly !== undefined ? Number(raw.campFoodCateringMonthly) : 480); // 16*30

  const siteTransportationMonthly = isProvidingCashTransp 
    ? (Number(raw.siteTransportationMonthly) || 0)
    : (raw.siteTransportationMonthly !== undefined ? Number(raw.siteTransportationMonthly) : 500); // 2500/5

  const ppeSafetyGearMonthly = raw.ppeSafetyGearMonthly !== undefined ? Number(raw.ppeSafetyGearMonthly) : 33.33; // 200/6
  const workmensCompInsuranceMonthly = raw.workmensCompInsuranceMonthly !== undefined ? Number(raw.workmensCompInsuranceMonthly) : 3.75; // 45/12
  const qidGovtFeesMonthly = raw.qidGovtFeesMonthly !== undefined ? Number(raw.qidGovtFeesMonthly) : 101.67; // 1220/12
  const supportStaffCostMonthly = raw.supportStaffCostMonthly !== undefined ? Number(raw.supportStaffCostMonthly) : 100.00;
  const trainingCostMonthly = raw.trainingCostMonthly !== undefined ? Number(raw.trainingCostMonthly) : 50.00;
  const otherOverheadsMonthly = raw.otherOverheadsMonthly !== undefined ? Number(raw.otherOverheadsMonthly) : 50.00;

  const totalIndirectMonthly = Math.round((
    campAccommodationMonthly + 
    campFoodCateringMonthly + 
    siteTransportationMonthly + 
    ppeSafetyGearMonthly + 
    workmensCompInsuranceMonthly + 
    qidGovtFeesMonthly + 
    supportStaffCostMonthly + 
    trainingCostMonthly + 
    otherOverheadsMonthly
  ) * 100) / 100;

  // Additional Specific Hiring Modules:
  let totalHiringMonthly = 0;

  // International Module fields: QVC (360/12), Visa Cost (360/12), Joining Ticket (750/12)
  const qvcCostAnnual = raw.qvcCostAnnual !== undefined ? Number(raw.qvcCostAnnual) : 360;
  const qvcAmortizationMonths = Number(raw.qvcAmortizationMonths) || 12;
  const qvcMonthly = qvcAmortizationMonths > 0 ? Math.round((qvcCostAnnual / qvcAmortizationMonths) * 100) / 100 : 30.00;

  const visaCostAnnual = raw.visaCostAnnual !== undefined ? Number(raw.visaCostAnnual) : 360;
  const visaAmortizationMonths = Number(raw.visaAmortizationMonths) || 12;
  const visaCostMonthly = visaAmortizationMonths > 0 ? Math.round((visaCostAnnual / visaAmortizationMonths) * 100) / 100 : 30.00;

  const joiningTicketCost = raw.joiningTicketCost !== undefined ? Number(raw.joiningTicketCost) : 750;
  const joiningTicketAmortizationMonths = Number(raw.joiningTicketAmortizationMonths) || 12;
  const joiningTicketMonthly = joiningTicketAmortizationMonths > 0 ? Math.round((joiningTicketCost / joiningTicketAmortizationMonths) * 100) / 100 : 62.50;

  // Local Module fields: Visa Transfer Cost (2200/12), E-Contract (60/12), Other Cost (0/12)
  const visaTransferCost = raw.visaTransferCost !== undefined ? Number(raw.visaTransferCost) : 2200;
  const visaTransferAmortizationMonths = Number(raw.visaTransferAmortizationMonths) || 12;
  const visaTransferMonthly = visaTransferAmortizationMonths > 0 ? Math.round((visaTransferCost / visaTransferAmortizationMonths) * 100) / 100 : 183.33;

  const eContractCost = raw.eContractCost !== undefined ? Number(raw.eContractCost) : 60;
  const eContractAmortizationMonths = Number(raw.eContractAmortizationMonths) || 12;
  const eContractMonthly = eContractAmortizationMonths > 0 ? Math.round((eContractCost / eContractAmortizationMonths) * 100) / 100 : 5.00;

  const otherLocalCost = raw.otherLocalCost !== undefined ? Number(raw.otherLocalCost) : 0;
  const otherLocalAmortizationMonths = Number(raw.otherLocalAmortizationMonths) || 12;
  const otherLocalMonthly = otherLocalAmortizationMonths > 0 ? Math.round((otherLocalCost / otherLocalAmortizationMonths) * 100) / 100 : 0.00;

  if (type === 'international') {
    totalHiringMonthly = Math.round((qvcMonthly + visaCostMonthly + joiningTicketMonthly) * 100) / 100;
  } else {
    totalHiringMonthly = Math.round((visaTransferMonthly + eContractMonthly + otherLocalMonthly) * 100) / 100;
  }

  // Total CTC Calculations
  const monthlyCtcPerHead = Math.round((grossMonthlySalary + totalStatutoryMonthly + totalIndirectMonthly + totalHiringMonthly) * 100) / 100;
  const annualCtcPerHead = Math.round((monthlyCtcPerHead * 12) * 100) / 100;
  const totalMonthlyCtcPosition = Math.round((monthlyCtcPerHead * headCount) * 100) / 100;
  const totalAnnualCtcPosition = Math.round((annualCtcPerHead * headCount) * 100) / 100;

  // Hourly Rate Calculation:
  // Total working hours per month = workingDays * (standardDailyHours + overtimeHoursPerDay)
  const totalMonthlyWorkingHours = workingDays * (standardDailyHours + overtimeHoursPerDay);
  const hourlyCtcRate = totalMonthlyWorkingHours > 0 ? Math.round((monthlyCtcPerHead / totalMonthlyWorkingHours) * 100) / 100 : 0;
  const dailyCtcRate = workingDays > 0 ? Math.round((monthlyCtcPerHead / workingDays) * 100) / 100 : 0;

  return {
    id,
    projectName,
    positionTitle,
    department,
    category,
    headCount,
    basicSalary,
    workingDays,
    standardDailyHours,
    overtimeHoursPerDay,
    overtimeDaysPerMonth,
    overtimeMultiplier,
    overtimeAmount,
    foodAllowance,
    housingAllowance,
    transportAllowance,
    otherAllowance,
    grossMonthlySalary,
    leaveSalaryMonthly,
    gratuityMonthly,
    annualAirTicketCost,
    airTicketTenureMonths,
    airTicketMonthly,
    totalStatutoryMonthly,
    campAccommodationMonthly,
    campFoodCateringMonthly,
    siteTransportationMonthly,
    ppeSafetyGearMonthly,
    workmensCompInsuranceMonthly,
    qidGovtFeesMonthly,
    supportStaffCostMonthly,
    trainingCostMonthly,
    otherOverheadsMonthly,
    totalIndirectMonthly,
    qvcCostAnnual,
    qvcAmortizationMonths,
    qvcMonthly,
    visaCostAnnual,
    visaAmortizationMonths,
    visaCostMonthly,
    joiningTicketCost,
    joiningTicketAmortizationMonths,
    joiningTicketMonthly,
    visaTransferCost,
    visaTransferAmortizationMonths,
    visaTransferMonthly,
    eContractCost,
    eContractAmortizationMonths,
    eContractMonthly,
    otherLocalCost,
    otherLocalAmortizationMonths,
    otherLocalMonthly,
    totalHiringMonthly,
    monthlyCtcPerHead,
    annualCtcPerHead,
    totalMonthlyCtcPosition,
    totalAnnualCtcPosition,
    basicHourlyRate,
    hourlyCtcRate,
    dailyCtcRate,
    notes: raw.notes || ''
  };
}

/**
 * Default sample positions for Local Draft CTC Report
 */
export function getDefaultLocalDraftPositions(): DraftPositionRow[] {
  const pName = 'New Project (Local Sourcing)';
  return [
    calculateDraftPositionRow({
      projectName: pName,
      positionTitle: 'Site Operations Manager',
      department: 'Project Management',
      category: 'Staff',
      headCount: 1,
      basicSalary: 6000,
      housingAllowance: 2000,
      transportAllowance: 800,
      foodAllowance: 500,
      overtimeHoursPerDay: 0,
      notes: 'Local transfer with transferable NOC'
    }, 'local'),
    calculateDraftPositionRow({
      projectName: pName,
      positionTitle: 'Senior QA/QC Inspector',
      department: 'Quality Assurance',
      category: 'Staff',
      headCount: 2,
      basicSalary: 4200,
      housingAllowance: 1500,
      transportAllowance: 500,
      foodAllowance: 300,
      overtimeHoursPerDay: 0,
      notes: 'UPDA / CSWIP Certified local hire'
    }, 'local'),
    calculateDraftPositionRow({
      projectName: pName,
      positionTitle: '6G Pipe Welder (TIG / ARC)',
      department: 'Piping & Mechanical',
      category: 'Skilled',
      headCount: 6,
      basicSalary: 1800,
      overtimeHoursPerDay: 2,
      notes: 'Qatar ID holder with transferable NOC'
    }, 'local'),
    calculateDraftPositionRow({
      projectName: pName,
      positionTitle: 'Structural Steel Fabricator',
      department: 'Structural Engineering',
      category: 'Skilled',
      headCount: 8,
      basicSalary: 1600,
      overtimeHoursPerDay: 2,
      notes: 'Experienced in industrial pre-fab'
    }, 'local'),
    calculateDraftPositionRow({
      projectName: pName,
      positionTitle: 'Certified Scaffolder (CITB / CISRS)',
      department: 'Site Safety & Scaffolding',
      category: 'Semi-Skilled',
      headCount: 6,
      basicSalary: 1300,
      overtimeHoursPerDay: 2,
      notes: 'Valid Qatar third-party certificate'
    }, 'local'),
    calculateDraftPositionRow({
      projectName: pName,
      positionTitle: 'General Trades Helper',
      department: 'Site Operations',
      category: 'Unskilled',
      headCount: 12,
      basicSalary: 1000,
      overtimeHoursPerDay: 2,
      notes: 'Local labor transfer'
    }, 'local')
  ];
}

/**
 * Default sample positions for International Draft CTC Report
 */
export function getDefaultInternationalDraftPositions(): DraftPositionRow[] {
  const pName = 'New Project (International Mobilization)';
  return [
    calculateDraftPositionRow({
      projectName: pName,
      positionTitle: 'Project Construction Manager',
      department: 'Project Management',
      category: 'Staff',
      headCount: 1,
      basicSalary: 7500,
      housingAllowance: 2500,
      transportAllowance: 1000,
      foodAllowance: 600,
      overtimeHoursPerDay: 0,
      annualAirTicketCost: 2400,
      notes: 'Direct overseas hire with single status package'
    }, 'international'),
    calculateDraftPositionRow({
      projectName: pName,
      positionTitle: 'Senior Piping Engineer',
      department: 'Mechanical',
      category: 'Staff',
      headCount: 2,
      basicSalary: 5000,
      housingAllowance: 1800,
      transportAllowance: 600,
      foodAllowance: 400,
      overtimeHoursPerDay: 0,
      annualAirTicketCost: 1800,
      notes: 'Recruited directly through overseas agency'
    }, 'international'),
    calculateDraftPositionRow({
      projectName: pName,
      positionTitle: '6G Inconel / Alloy Welder',
      department: 'Welding & Fab',
      category: 'Skilled',
      headCount: 10,
      basicSalary: 1600,
      overtimeHoursPerDay: 2,
      annualAirTicketCost: 1200,
      notes: 'Trade test passed overseas at QVC center'
    }, 'international'),
    calculateDraftPositionRow({
      projectName: pName,
      positionTitle: 'Industrial Pipe Fitter',
      department: 'Mechanical',
      category: 'Skilled',
      headCount: 12,
      basicSalary: 1400,
      overtimeHoursPerDay: 2,
      annualAirTicketCost: 1200,
      notes: 'Recruited via overseas recruitment campaign'
    }, 'international'),
    calculateDraftPositionRow({
      projectName: pName,
      positionTitle: 'Rigger / Scaffolding Erector',
      department: 'Site Operations',
      category: 'Semi-Skilled',
      headCount: 8,
      basicSalary: 1200,
      overtimeHoursPerDay: 2,
      annualAirTicketCost: 1200,
      notes: 'GAMCA medical cleared'
    }, 'international'),
    calculateDraftPositionRow({
      projectName: pName,
      positionTitle: 'Site Construction Helper',
      department: 'Civil Operations',
      category: 'Unskilled',
      headCount: 15,
      basicSalary: 1000,
      overtimeHoursPerDay: 2,
      annualAirTicketCost: 1200,
      notes: 'Direct entry work visa'
    }, 'international')
  ];
}

/**
 * Calculates project-level summary metrics
 */
export function calculateDraftProjectSummary(
  rows: DraftPositionRow[], 
  type: DraftCTCType
): DraftProjectSummary {
  const totalPositions = rows.length;
  const totalHeadCount = rows.reduce((acc, r) => acc + r.headCount, 0);

  const totalBasicMonthly = rows.reduce((acc, r) => acc + (r.basicSalary * r.headCount), 0);
  const totalGrossMonthly = rows.reduce((acc, r) => acc + (r.grossMonthlySalary * r.headCount), 0);
  const totalStatutoryMonthly = rows.reduce((acc, r) => acc + (r.totalStatutoryMonthly * r.headCount), 0);
  const totalIndirectMonthly = rows.reduce((acc, r) => acc + (r.totalIndirectMonthly * r.headCount), 0);
  const totalHiringMonthly = rows.reduce((acc, r) => acc + (r.totalHiringMonthly * r.headCount), 0);
  const totalMonthlyCtc = rows.reduce((acc, r) => acc + r.totalMonthlyCtcPosition, 0);
  const totalAnnualCtc = rows.reduce((acc, r) => acc + r.totalAnnualCtcPosition, 0);

  const averageCtcPerHead = totalHeadCount > 0 ? Math.round(totalMonthlyCtc / totalHeadCount) : 0;

  // Weighted average hourly rate: (sum of hourly rate * total hours per position) / total hours
  const totalProjectHours = rows.reduce((acc, r) => acc + (r.workingDays * (r.standardDailyHours + r.overtimeHoursPerDay) * r.headCount), 0);
  const averageHourlyRate = totalProjectHours > 0 ? Math.round((totalMonthlyCtc / totalProjectHours) * 100) / 100 : 0;

  // Breakdown by category
  const categories: ('Staff' | 'Skilled' | 'Semi-Skilled' | 'Unskilled')[] = ['Staff', 'Skilled', 'Semi-Skilled', 'Unskilled'];
  const categoryBreakdown = categories.map(cat => {
    const catRows = rows.filter(r => r.category === cat);
    const headCount = catRows.reduce((acc, r) => acc + r.headCount, 0);
    const monthlyCtc = catRows.reduce((acc, r) => acc + r.totalMonthlyCtcPosition, 0);
    const pct = totalMonthlyCtc > 0 ? Math.round((monthlyCtc / totalMonthlyCtc) * 100) : 0;
    return {
      category: cat,
      headCount,
      monthlyCtc,
      pct
    };
  }).filter(c => c.headCount > 0);

  return {
    totalPositions,
    totalHeadCount,
    totalBasicMonthly,
    totalGrossMonthly,
    totalStatutoryMonthly,
    totalIndirectMonthly,
    totalHiringMonthly,
    totalMonthlyCtc,
    totalAnnualCtc,
    averageCtcPerHead,
    averageHourlyRate,
    categoryBreakdown
  };
}

/**
 * Exports Draft CTC Report to CSV
 */
export function exportDraftCtcToCSV(
  rows: DraftPositionRow[], 
  type: DraftCTCType, 
  projectName: string
): void {
  const isIntl = type === 'international';
  const headers = [
    'Position Title',
    'Department',
    'Category',
    'Head Count',
    'Basic Salary (QAR)',
    'OT Hours/Day',
    'OT Amount (QAR)',
    'Gross Monthly (QAR)',
    'Leave Salary/Mo (QAR)',
    'Gratuity/Mo (QAR)',
    'Air Ticket/Mo (QAR)',
    'Statutory Total/Mo (QAR)',
    'Camp Acc/Mo (QAR)',
    'Food Mess/Mo (QAR)',
    'Site Transp/Mo (QAR)',
    'PPE/Mo (QAR)',
    'QID Govt/Mo (QAR)',
    'Insurance/Mo (QAR)',
    'Support Staff/Mo (QAR)',
    'Training Cost/Mo (QAR)',
    'Site Overheads/Mo (QAR)',
    'Total Indirect/Mo (QAR)',
    isIntl ? 'QVC Cost (360/12) /Mo' : 'Visa Transfer (2200/12) /Mo',
    isIntl ? 'Visa Cost (360/12) /Mo' : 'E-Contract (60/12) /Mo',
    isIntl ? 'Joining Ticket (750/12) /Mo' : 'Other Cost (0/12) /Mo',
    isIntl ? 'Total Intl Hiring/Mo' : 'Total Local Transfer/Mo',
    'Monthly CTC / Head (QAR)',
    'Annual CTC / Head (QAR)',
    'Total Monthly CTC (QAR)',
    'Total Annual CTC (QAR)',
    'Basic Hourly Rate (QAR/hr)',
    'Total CTC Hourly Rate (QAR/hr)',
    'Notes'
  ];

  const csvRows = [headers.join(',')];

  rows.forEach(r => {
    const rowValues = [
      `"${r.positionTitle.replace(/"/g, '""')}"`,
      `"${r.department.replace(/"/g, '""')}"`,
      r.category,
      r.headCount,
      r.basicSalary,
      r.overtimeHoursPerDay,
      r.overtimeAmount,
      r.grossMonthlySalary,
      r.leaveSalaryMonthly,
      r.gratuityMonthly,
      r.airTicketMonthly,
      r.totalStatutoryMonthly,
      r.campAccommodationMonthly,
      r.campFoodCateringMonthly,
      r.siteTransportationMonthly,
      r.ppeSafetyGearMonthly,
      r.qidGovtFeesMonthly,
      r.workmensCompInsuranceMonthly,
      r.supportStaffCostMonthly,
      r.trainingCostMonthly,
      r.otherOverheadsMonthly,
      r.totalIndirectMonthly,
      isIntl ? r.qvcMonthly : r.visaTransferMonthly,
      isIntl ? r.visaCostMonthly : r.eContractMonthly,
      isIntl ? r.joiningTicketMonthly : r.otherLocalMonthly,
      r.totalHiringMonthly,
      r.monthlyCtcPerHead,
      r.annualCtcPerHead,
      r.totalMonthlyCtcPosition,
      r.totalAnnualCtcPosition,
      r.basicHourlyRate,
      r.hourlyCtcRate,
      `"${(r.notes || '').replace(/"/g, '""')}"`
    ];
    csvRows.push(rowValues.join(','));
  });

  const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + encodeURIComponent(csvRows.join('\n'));
  const link = document.createElement('a');
  link.setAttribute('href', csvContent);
  const cleanName = (projectName || 'Draft_CTC').replace(/[^a-zA-Z0-9]/g, '_');
  link.setAttribute('download', `${cleanName}_${type.toUpperCase()}_CTC_Report.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// Re-export the ExcelJS export function for Draft CTC Reports
export { exportDraftCTCToExcel } from './ctcExportUtils';
