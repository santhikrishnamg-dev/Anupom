import {
  AttendanceRecord,
  CompanyDepartment,
  CompanyProject,
  Employee,
  EmployeeCareerHistoryRecord,
  EmployeeFileChangeLog,
  FinalSettlementRecord,
  LeaveRequest,
  LoanRecord,
  ManpowerPeriodLock,
  ManpowerRequirementRecord,
  MonthlyPayrollApproval,
  PayrollAdjustmentRecord,
  SeparationRequest,
} from '../../types';
import type { AccBudget } from '../accounting/accountingTypes';
import { calculateEmployeePayrollRecord } from '../../utils/payrollCalculator';
import { computeLiveAttritionReport } from '../../utils/dashboardMetricsUtils';
import { isQatariNationalityQID, roundQAR } from '../../utils/qatarDateMoney';
import {
  computeManpowerVarianceReport,
  doesEmployeeMatchProject,
  formatMonthKeyLabel,
  getMonthKeyNow,
  isEmployeeActiveInMonth,
  isValidMonthKey,
  ManpowerProjectVarianceRow,
  ManpowerVarianceReportResult,
  resolveEffectiveProjectForPlanningMonth,
} from './manpowerVarianceService';

export type HrmisReportType =
  | 'Executive Full MIS Review'
  | 'Project Manpower Variance'
  | 'Payroll & Budget Review'
  | 'Workforce & Qatarization Brief';

export interface HrmisExecutiveKpis {
  totalActiveHeadcount: number;
  prevHalfHeadcountAvg: number;
  headcountChangeVsPrevHalfPct: number;
  openPositionsCount: number;

  monthlyPayrollCostQAR: number | null;
  monthlyPayrollBudgetQAR: number | null;
  monthlyPayrollVsBudgetPct: number | null;
  ytdPayrollCostQAR: number | null;

  ytdBudgetQAR: number | null;
  ytdBudgetVarianceQAR: number | null; // Actual - Budget (negative = under budget / favorable)
  ytdBudgetVariancePct: number | null;

  fulfillmentPct: number;
  requiredHeadcount: number;
  actualHeadcount: number;
  deficitHeadcount: number;

  turnoverAttritionPct: number;
  attritionTargetPct: number;
  voluntaryAttritionPct: number;
  totalExitsCount: number;
  voluntaryExitsCount: number;
}

export interface HrmisPayrollComponentMonthPoint {
  monthKey: string;
  monthLabel: string;
  shortLabel: string;
  baseSalaryQAR: number;
  overtimeAndAllowancesQAR: number;
  eosbAndBenefitsQAR: number;
  pensionAndSocialInsQAR: number;
  totalPayrollQAR: number;
  budgetBaselineQAR: number;
  headcount: number;
}

export interface HrmisYtdVarianceMonthPoint {
  monthKey: string;
  monthLabel: string;
  shortLabel: string;
  actualCostQAR: number;
  budgetCostQAR: number;
  varianceQAR: number; // Actual - Budget
  variancePct: number; // ((Actual - Budget) / Budget) * 100
  isFutureInYear?: boolean;
}

export interface HrmisProjectBarPoint {
  projectId: string;
  code: string;
  name: string;
  division: string;
  required: number;
  actual: number;
  gap: number;
  fulfillmentPct: number;
  isCriticalDeficit: boolean;
}

export interface HrmisExecutiveSummaryRow {
  category:
    | 'Headcount & Manpower Action'
    | 'Payroll & Cost Efficiency'
    | 'Overtime Surge Alert'
    | 'Key Ratios';
  statusLabel: string;
  statusTone: 'positive' | 'warning' | 'critical' | 'neutral';
  headlineMetric: string;
  insightDetail: string;
}

export interface HrmisExecutiveMisReport {
  reportId: string;
  reportType: HrmisReportType;
  generatedAt: string;
  lastSyncedWithManpowerAt: string;
  fromMonth: string;
  toMonth: string;
  scopeKey: string;
  scopeLabel: string;
  financialsIncluded: boolean;
  kpis: HrmisExecutiveKpis;
  projectChart: {
    bars: HrmisProjectBarPoint[];
    totalRequired: number;
    totalActual: number;
    overallGap: number;
    shortfallPct: number;
    criticalDeficitProject: HrmisProjectBarPoint | null;
  };
  payrollSixMonths: {
    months: HrmisPayrollComponentMonthPoint[];
    sixMonthTotalQAR: number | null;
    monthlyAverageQAR: number | null;
    budgetBaselineAvgQAR: number | null;
  };
  ytdVarianceSeries: {
    year: number;
    months: HrmisYtdVarianceMonthPoint[];
    ytdActualQAR: number | null;
    ytdBudgetQAR: number | null;
    ytdVarianceQAR: number | null;
    ytdVariancePct: number | null;
  };
  keyRatios: {
    qatarizationRatePct: number;
    qatarisCount: number;
    overtimeSharePct: number;
    overtimeCostQAR: number | null;
    avgCostPerEmployeeQAR: number | null;
  };
  executiveSummaryRows: HrmisExecutiveSummaryRow[];
  varianceReport: ManpowerVarianceReportResult;
  projectsBreakdown: ManpowerProjectVarianceRow[];
  dataSourceNote: string;
}

export interface BuildHrmisExecutiveMisInput {
  reportType: HrmisReportType;
  fromMonth: string;
  toMonth: string;
  scopeKey: string; // 'ALL' | 'proj:<id>' | 'dept:<name>'
  projects: CompanyProject[];
  departments: CompanyDepartment[];
  manpowerPlans: ManpowerRequirementRecord[];
  manpowerPeriodLocks: ManpowerPeriodLock[];
  employees: Employee[];
  employeeHistory: EmployeeCareerHistoryRecord[];
  employeeChangeLogs: EmployeeFileChangeLog[];
  payrollAdjustments: Record<string, PayrollAdjustmentRecord>;
  payrollApprovals: Record<string, MonthlyPayrollApproval>;
  loans: LoanRecord[];
  leaveRequests: LeaveRequest[];
  attendanceRecords: AttendanceRecord[];
  separationRequests: SeparationRequest[];
  finalSettlements: FinalSettlementRecord[];
  accBudgets?: AccBudget[];
  includeFinancials: boolean;
  precomputedVariance?: ManpowerVarianceReportResult;
  lastSyncedWithManpowerAt?: string;
}

const FULL_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function norm(v?: string | null): string {
  return String(v || '').trim().toLowerCase();
}

export function formatExactQAR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(Number(amount))) {
    return 'Confidential';
  }
  const n = roundQAR(Number(amount));
  const absFormatted = Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return n < 0 ? `-QAR ${absFormatted}` : `QAR ${absFormatted}`;
}

export function formatCompactQAR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(Number(amount))) {
    return 'Restricted';
  }
  const n = Number(amount);
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}QAR ${(abs / 1_000_000_000).toFixed(2)}B`;
  }
  if (abs >= 1_000_000) {
    return `${sign}QAR ${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (abs >= 10_000) {
    return `${sign}QAR ${(abs / 1_000).toFixed(1)}K`;
  }
  return `${sign}QAR ${Math.round(abs).toLocaleString('en-US')}`;
}

function getShortMonthLabel(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) return monthKey;
  const [yStr, mStr] = monthKey.split('-');
  const idx = Number(mStr) - 1;
  return `${SHORT_MONTH_NAMES[idx] || mStr} '${yStr.slice(-2)}`;
}

function monthKeyToParts(monthKey: string): { year: number; monthNum: number; monthName: string } {
  const safe = isValidMonthKey(monthKey) ? monthKey : getMonthKeyNow();
  const [yStr, mStr] = safe.split('-');
  const year = Number(yStr);
  const monthNum = Math.min(12, Math.max(1, Number(mStr) || 1));
  return {
    year,
    monthNum,
    monthName: FULL_MONTH_NAMES[monthNum - 1],
  };
}

function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const { year, monthNum } = monthKeyToParts(monthKey);
  const total = year * 12 + (monthNum - 1) + deltaMonths;
  const y = Math.floor(total / 12);
  const m = (((total % 12) + 12) % 12) + 1;
  return `${y}-${String(m).padStart(2, '0')}`;
}

function isQatariNational(emp: Employee): boolean {
  const nat = norm(emp.nationality);
  if (nat === 'qatar' || nat === 'qatari' || nat.includes('qatari')) return true;
  if (isQatariNationalityQID(emp.qid)) return true;
  return false;
}

function matchesDepartmentScope(emp: Employee, deptName: string): boolean {
  const target = norm(deptName);
  if (!target) return true;
  const empDept = norm(emp.department);
  return empDept === target || empDept.includes(target) || target.includes(empDept);
}

/**
 * Resolves monthly payroll components (Base, Overtime & Allowances, EOSB Gratuity & Benefits,
 * Pension & Qatarization Social Ins.) and Budget baseline for any YYYY-MM month.
 */
function computeMonthlyPayrollComponents(params: {
  monthKey: string;
  employees: Employee[];
  projects: CompanyProject[];
  manpowerPlans: ManpowerRequirementRecord[];
  employeeHistory: EmployeeCareerHistoryRecord[];
  employeeChangeLogs: EmployeeFileChangeLog[];
  payrollAdjustments: Record<string, PayrollAdjustmentRecord>;
  payrollApprovals: Record<string, MonthlyPayrollApproval>;
  loans: LoanRecord[];
  leaveRequests: LeaveRequest[];
  attendanceRecords: AttendanceRecord[];
  accBudgets: AccBudget[];
  scopeProjectId?: string;
  scopeDeptName?: string;
}): HrmisPayrollComponentMonthPoint {
  const {
    monthKey,
    employees,
    projects,
    manpowerPlans,
    employeeHistory,
    employeeChangeLogs,
    payrollAdjustments,
    payrollApprovals,
    loans,
    leaveRequests,
    attendanceRecords,
    accBudgets,
    scopeProjectId,
    scopeDeptName,
  } = params;

  const { year, monthName } = monthKeyToParts(monthKey);
  const approvalKey = `${monthName}_${year}`;
  const approval = payrollApprovals[approvalKey];

  const scopedProject = scopeProjectId ? projects.find(p => p.id === scopeProjectId) || null : null;

  const activeEmpsForMonth = employees.filter(emp => {
    if (!isEmployeeActiveInMonth(emp, monthKey)) return false;
    if (scopeDeptName && !matchesDepartmentScope(emp, scopeDeptName)) return false;
    if (scopedProject) {
      const effProj = resolveEffectiveProjectForPlanningMonth(
        emp,
        monthKey,
        projects,
        employeeHistory,
        employeeChangeLogs
      );
      if (!doesEmployeeMatchProject(effProj, scopedProject)) return false;
    }
    return true;
  });

  let baseSalaryQAR = 0;
  let overtimeAndAllowancesQAR = 0;
  let eosbAndBenefitsQAR = 0;
  let pensionAndSocialInsQAR = 0;
  let overtimeOnlyQAR = 0;

  for (const emp of activeEmpsForMonth) {
    const calc = calculateEmployeePayrollRecord({
      emp,
      month: monthName,
      year,
      adjustments: payrollAdjustments,
      loans,
      leaveRequests,
      attendanceRecords,
      employeeHistory,
      approval,
      payrollApprovals,
    });

    const adj = calc.adj;
    const basicEarned = Number(adj.earnedBasicSalary ?? adj.basicSalary ?? emp.basicSalary ?? 0);
    const housing = Number(adj.housingAllowance ?? emp.housingAllowance ?? 0);
    const food = Number(adj.foodAllowance ?? emp.foodAllowance ?? 0);
    const transport = Number(adj.transportAllowance ?? emp.transportAllowance ?? 0);
    const otherAllow = Number(adj.otherAllowanceEarned ?? adj.otherAllowance ?? emp.otherAllowance ?? 0);
    const otPay = Number(adj.otAmount ?? adj.fixedOtEarned ?? 0);
    const leaveSal = Number(adj.leaveSalaryAmount ?? 0);
    const bonusOrArrears = Number(adj.arrearsAmount ?? 0);

    // Monthly EOSB service accrual per Qatar Labour Law Art. 54 (~21 days/yr = 21/360 = 5.833% of monthly basic)
    // plus prorated annual leave/air-ticket accrual (~1/12th annual basic/30*21 ~ 5.8% basic)
    const monthlyEosbAccrual = basicEarned * (21 / 360);
    // Qatar GRSIA Pension / Social Insurance (Employer 10% of basic + housing for Qatari nationals)
    const qatarPension = isQatariNational(emp) ? (basicEarned + housing) * 0.1 : 0;

    baseSalaryQAR += basicEarned;
    overtimeAndAllowancesQAR += housing + food + transport + otherAllow + otPay + bonusOrArrears;
    overtimeOnlyQAR += otPay;
    eosbAndBenefitsQAR += monthlyEosbAccrual + leaveSal;
    pensionAndSocialInsQAR += qatarPension;
  }

  // Determine Monthly Budget Baseline:
  // 1) Sum Approved Manpower Planning budgeted cost for this month & scope
  const approvedPlansForMonth = manpowerPlans.filter(pl => {
    if (pl.status !== 'Approved' || pl.monthKey !== monthKey) return false;
    if (scopedProject) {
      return (
        pl.projectId === scopedProject.id ||
        (pl.projectCode && norm(pl.projectCode) === norm(scopedProject.code))
      );
    }
    if (scopeDeptName) {
      const matchingProj = projects.find(p => p.id === pl.projectId);
      if (matchingProj && norm(matchingProj.division) === norm(scopeDeptName)) return true;
      return false;
    }
    return true;
  });

  let budgetBaselineQAR = approvedPlansForMonth.reduce((sum, pl) => {
    const val =
      Number(pl.totalBudgetedCostQAR || 0) > 0
        ? Number(pl.totalBudgetedCostQAR)
        : Number(pl.requiredHeadcount || 0) * Number(pl.monthlyCostPerHeadQAR || 0);
    return sum + Math.max(0, val);
  }, 0);

  // 2) Fallback / augment from Approved Accounting Budget payroll lines if Manpower Planning cost budget is 0
  if (budgetBaselineQAR <= 0 && accBudgets.length > 0) {
    const approvedAccBudget =
      accBudgets.find(b => b.status === 'Approved' && (b.periodMonthKeys || []).includes(monthKey)) ||
      accBudgets.find(b => b.status === 'Approved');
    if (approvedAccBudget) {
      const mIdx = (approvedAccBudget.periodMonthKeys || []).indexOf(monthKey);
      if (mIdx >= 0) {
        const payrollLines = (approvedAccBudget.lines || []).filter(ln => {
          const name = norm(ln.accountNameEn);
          const isHrExpense =
            ln.accountType !== 'Revenue' &&
            (name.includes('salary') ||
              name.includes('payroll') ||
              name.includes('wage') ||
              name.includes('staff') ||
              name.includes('eosb') ||
              name.includes('allowance') ||
              name.includes('manpower'));
          if (!isHrExpense) return false;
          if (scopedProject) {
            return (
              norm(ln.project) === norm(scopedProject.name) ||
              norm(ln.project) === norm(scopedProject.code)
            );
          }
          if (scopeDeptName) {
            return norm(ln.costCentre) === norm(scopeDeptName);
          }
          return true;
        });
        budgetBaselineQAR = payrollLines.reduce(
          (s, ln) => s + Math.max(0, Number(ln.months?.[mIdx] || 0)),
          0
        );
      }
    }
  }

  // 3) If neither approved Manpower cost budget nor Accounting budget exists yet, derive baseline from Approved headcount × average cost or active roster contractual base
  const totalPayrollQAR = roundQAR(
    baseSalaryQAR + overtimeAndAllowancesQAR + eosbAndBenefitsQAR + pensionAndSocialInsQAR
  );

  if (budgetBaselineQAR <= 0) {
    const approvedReqHc = approvedPlansForMonth.reduce(
      (s, pl) => s + Math.max(0, Number(pl.requiredHeadcount || 0)),
      0
    );
    const avgCost = activeEmpsForMonth.length > 0 ? totalPayrollQAR / activeEmpsForMonth.length : 0;
    if (approvedReqHc > 0 && avgCost > 0) {
      budgetBaselineQAR = approvedReqHc * avgCost;
    } else if (scopedProject && Number(scopedProject.budgetQAR || 0) > 0) {
      budgetBaselineQAR = Number(scopedProject.budgetQAR) / 12;
    } else {
      // Contractual base + allowances without unscheduled OT as neutral baseline
      budgetBaselineQAR = Math.max(0, totalPayrollQAR - overtimeOnlyQAR * 0.5);
    }
  }

  return {
    monthKey,
    monthLabel: formatMonthKeyLabel(monthKey),
    shortLabel: getShortMonthLabel(monthKey),
    baseSalaryQAR: roundQAR(baseSalaryQAR),
    overtimeAndAllowancesQAR: roundQAR(overtimeAndAllowancesQAR),
    eosbAndBenefitsQAR: roundQAR(eosbAndBenefitsQAR),
    pensionAndSocialInsQAR: roundQAR(pensionAndSocialInsQAR),
    totalPayrollQAR,
    budgetBaselineQAR: roundQAR(budgetBaselineQAR),
    headcount: activeEmpsForMonth.length,
  };
}

export function buildHrmisExecutiveMisReport(
  input: BuildHrmisExecutiveMisInput
): HrmisExecutiveMisReport {
  const {
    reportType,
    scopeKey,
    projects,
    departments,
    manpowerPlans,
    manpowerPeriodLocks,
    employees,
    employeeHistory,
    employeeChangeLogs,
    payrollAdjustments,
    payrollApprovals,
    loans,
    leaveRequests,
    attendanceRecords,
    separationRequests,
    finalSettlements,
    accBudgets = [],
    includeFinancials,
  } = input;

  const fromMonth = isValidMonthKey(input.fromMonth) ? input.fromMonth : getMonthKeyNow();
  const toMonth = isValidMonthKey(input.toMonth) ? input.toMonth : fromMonth;
  const effectiveToMonth = toMonth >= fromMonth ? toMonth : fromMonth;

  const scopeProjectId = scopeKey.startsWith('proj:') ? scopeKey.slice(5) : undefined;
  const scopeDeptName = scopeKey.startsWith('dept:') ? scopeKey.slice(5) : undefined;

  let scopeLabel = 'All Projects & Departments';
  if (scopeProjectId) {
    const proj = projects.find(p => p.id === scopeProjectId);
    scopeLabel = proj ? `[${proj.code}] ${proj.name}` : 'Selected Project';
  } else if (scopeDeptName) {
    scopeLabel = `${scopeDeptName} Department`;
  }

  // Filter projects & employees when Department filter is selected
  const filteredProjects = scopeDeptName
    ? projects.filter(p => norm(p.division) === norm(scopeDeptName))
    : projects;
  const filteredEmployees = scopeDeptName
    ? employees.filter(e => matchesDepartmentScope(e, scopeDeptName))
    : employees;

  // 1. Manpower Planning Variance (uses Approved Manpower Plans vs Live Project Allocations)
  const varianceReport =
    input.precomputedVariance ||
    computeManpowerVarianceReport({
      from: fromMonth,
      to: effectiveToMonth,
      project_id: scopeProjectId,
      projects: filteredProjects.length > 0 ? filteredProjects : projects,
      manpowerPlans,
      manpowerPeriodLocks,
      employees: filteredEmployees,
      employeeHistory,
      employeeChangeLogs,
      payrollAdjustments,
      includeFinancials,
    });

  // 2. Active Headcount & Prev-Half Comparison
  const currentMonthEmps = filteredEmployees.filter(emp => {
    if (!isEmployeeActiveInMonth(emp, effectiveToMonth)) return false;
    if (scopeProjectId) {
      const proj = projects.find(p => p.id === scopeProjectId);
      if (!proj) return true;
      const effProj = resolveEffectiveProjectForPlanningMonth(
        emp,
        effectiveToMonth,
        projects,
        employeeHistory,
        employeeChangeLogs
      );
      return doesEmployeeMatchProject(effProj, proj);
    }
    return true;
  });

  const totalActiveHeadcount = currentMonthEmps.length;

  // Previous 6-month headcount average (months -12..-7 or trailing 6 prior months before toMonth)
  const trailing6Keys = Array.from({ length: 6 }, (_, i) => shiftMonthKey(effectiveToMonth, -(5 - i)));
  const prevHalf6Keys = Array.from({ length: 6 }, (_, i) => shiftMonthKey(effectiveToMonth, -(11 - i)));

  const prevHalfHeadcountAvgRaw =
    prevHalf6Keys.reduce((sum, mk) => {
      const count = filteredEmployees.filter(emp => {
        if (!isEmployeeActiveInMonth(emp, mk)) return false;
        if (scopeProjectId) {
          const proj = projects.find(p => p.id === scopeProjectId);
          if (!proj) return true;
          const eff = resolveEffectiveProjectForPlanningMonth(
            emp,
            mk,
            projects,
            employeeHistory,
            employeeChangeLogs
          );
          return doesEmployeeMatchProject(eff, proj);
        }
        return true;
      }).length;
      return sum + count;
    }, 0) / 6;

  const prevHalfHeadcountAvg = Math.round(prevHalfHeadcountAvgRaw * 10) / 10;
  const headcountChangeVsPrevHalfPct =
    prevHalfHeadcountAvg > 0
      ? Math.round(((totalActiveHeadcount - prevHalfHeadcountAvg) / prevHalfHeadcountAvg) * 1000) / 10
      : 0;

  // 3. Last 6 Months Payroll Component Breakdown
  const sixMonthPoints = trailing6Keys.map(mk =>
    computeMonthlyPayrollComponents({
      monthKey: mk,
      employees: filteredEmployees,
      projects,
      manpowerPlans,
      employeeHistory,
      employeeChangeLogs,
      payrollAdjustments,
      payrollApprovals,
      loans,
      leaveRequests,
      attendanceRecords,
      accBudgets,
      scopeProjectId,
      scopeDeptName,
    })
  );

  const sixMonthTotalRaw = roundQAR(sixMonthPoints.reduce((s, p) => s + p.totalPayrollQAR, 0));
  const monthlyAverageRaw = roundQAR(sixMonthTotalRaw / 6);
  const budgetBaselineAvgRaw = roundQAR(
    sixMonthPoints.reduce((s, p) => s + p.budgetBaselineQAR, 0) / 6
  );

  // 4. YTD Monthly Payroll Cost vs Budget Variance (Jan..effectiveToMonth)
  const { year: ytdYear, monthNum: ytdEndMonthNum } = monthKeyToParts(effectiveToMonth);
  const ytdMonthKeys = Array.from(
    { length: ytdEndMonthNum },
    (_, idx) => `${ytdYear}-${String(idx + 1).padStart(2, '0')}`
  );

  const ytdSeriesPoints: HrmisYtdVarianceMonthPoint[] = ytdMonthKeys.map(mk => {
    const existingSix = sixMonthPoints.find(p => p.monthKey === mk);
    const comp =
      existingSix ||
      computeMonthlyPayrollComponents({
        monthKey: mk,
        employees: filteredEmployees,
        projects,
        manpowerPlans,
        employeeHistory,
        employeeChangeLogs,
        payrollAdjustments,
        payrollApprovals,
        loans,
        leaveRequests,
        attendanceRecords,
        accBudgets,
        scopeProjectId,
        scopeDeptName,
      });

    const varianceQAR = roundQAR(comp.totalPayrollQAR - comp.budgetBaselineQAR);
    const variancePct =
      comp.budgetBaselineQAR > 0
        ? Math.round((varianceQAR / comp.budgetBaselineQAR) * 1000) / 10
        : 0;

    return {
      monthKey: mk,
      monthLabel: comp.monthLabel,
      shortLabel: SHORT_MONTH_NAMES[monthKeyToParts(mk).monthNum - 1],
      actualCostQAR: comp.totalPayrollQAR,
      budgetCostQAR: comp.budgetBaselineQAR,
      varianceQAR,
      variancePct,
    };
  });

  const currentMonthPayroll =
    sixMonthPoints[sixMonthPoints.length - 1] ||
    computeMonthlyPayrollComponents({
      monthKey: effectiveToMonth,
      employees: filteredEmployees,
      projects,
      manpowerPlans,
      employeeHistory,
      employeeChangeLogs,
      payrollAdjustments,
      payrollApprovals,
      loans,
      leaveRequests,
      attendanceRecords,
      accBudgets,
      scopeProjectId,
      scopeDeptName,
    });

  const ytdActualRaw = roundQAR(ytdSeriesPoints.reduce((s, p) => s + p.actualCostQAR, 0));
  const ytdBudgetRaw = roundQAR(ytdSeriesPoints.reduce((s, p) => s + p.budgetCostQAR, 0));
  const ytdVarianceRaw = roundQAR(ytdActualRaw - ytdBudgetRaw);
  const ytdVariancePct =
    ytdBudgetRaw > 0 ? Math.round((ytdVarianceRaw / ytdBudgetRaw) * 1000) / 10 : 0;

  const monthlyPayrollVsBudgetPct =
    currentMonthPayroll.budgetBaselineQAR > 0
      ? Math.round(
          ((currentMonthPayroll.totalPayrollQAR - currentMonthPayroll.budgetBaselineQAR) /
            currentMonthPayroll.budgetBaselineQAR) *
            1000
        ) / 10
      : 0;

  // 5. Turnover & Attrition (using live attrition calculator)
  const scopedEmpsForAttrition = scopeProjectId
    ? filteredEmployees.filter(emp => {
        const proj = projects.find(p => p.id === scopeProjectId);
        return proj ? doesEmployeeMatchProject(emp.project, proj) : true;
      })
    : filteredEmployees;

  const attritionSummary = computeLiveAttritionReport(
    scopedEmpsForAttrition,
    separationRequests,
    finalSettlements,
    new Date()
  );

  const voluntaryExitsCount = attritionSummary.exitRecords.filter(rec => {
    const t = norm(rec.exitType);
    const r = norm(rec.exitReason);
    return t.includes('resign') || r.includes('resign') || r.includes('voluntary') || r.includes('personal');
  }).length;
  const denomAttrition = Math.max(1, totalActiveHeadcount || attritionSummary.activeHeadcount);
  const voluntaryAttritionPct = Math.round((voluntaryExitsCount / denomAttrition) * 1000) / 10;

  // 6. Project Manpower Bar Chart Data + Critical Deficit detection
  const projectRows = varianceReport.projects;
  let criticalProjectId: string | null = null;
  let minGap = 0;
  for (const p of projectRows) {
    if (p.gap < minGap) {
      minGap = p.gap;
      criticalProjectId = p.project_id;
    }
  }

  const bars: HrmisProjectBarPoint[] = projectRows.map(p => ({
    projectId: p.project_id,
    code: p.project_code || p.project_name.slice(0, 10),
    name: p.project_name,
    division: p.division || 'Operations',
    required: p.required_headcount,
    actual: p.actual_headcount,
    gap: p.gap,
    fulfillmentPct: p.fulfillment_pct,
    isCriticalDeficit: p.project_id === criticalProjectId && p.gap < 0,
  }));

  const criticalDeficitProject = bars.find(b => b.isCriticalDeficit) || null;
  const totalRequired = varianceReport.totals.required_headcount;
  const totalActual = varianceReport.totals.actual_headcount;
  const overallGap = varianceReport.totals.gap;
  const shortfallPct =
    totalRequired > 0 && overallGap < 0
      ? Math.round((Math.abs(overallGap) / totalRequired) * 1000) / 10
      : 0;
  const openPositionsCount = Math.max(0, totalRequired - totalActual);

  // 7. Key Ratios (Qatarization Rate, Overtime Share, Average Cost/Employee)
  const qatarisCount = currentMonthEmps.filter(isQatariNational).length;
  const qatarizationRatePct =
    currentMonthEmps.length > 0
      ? Math.round((qatarisCount / currentMonthEmps.length) * 1000) / 10
      : 0;

  // Compute exact OT share for effectiveToMonth
  const { year: toYr, monthName: toMoName } = monthKeyToParts(effectiveToMonth);
  let totalCurrentOtQAR = 0;
  for (const emp of currentMonthEmps) {
    const calc = calculateEmployeePayrollRecord({
      emp,
      month: toMoName,
      year: toYr,
      adjustments: payrollAdjustments,
      loans,
      leaveRequests,
      attendanceRecords,
      employeeHistory,
      approval: payrollApprovals[`${toMoName}_${toYr}`],
      payrollApprovals,
    });
    totalCurrentOtQAR += Number(calc.adj.otAmount ?? calc.adj.fixedOtEarned ?? 0);
  }
  totalCurrentOtQAR = roundQAR(totalCurrentOtQAR);

  const overtimeSharePct =
    currentMonthPayroll.totalPayrollQAR > 0
      ? Math.round((totalCurrentOtQAR / currentMonthPayroll.totalPayrollQAR) * 1000) / 10
      : 0;

  const avgCostPerEmployeeQAR =
    totalActiveHeadcount > 0
      ? roundQAR(currentMonthPayroll.totalPayrollQAR / totalActiveHeadcount)
      : 0;

  // 8. Structured 4-Row Management Insight & Executive Summary
  const prevMonthPayroll =
    sixMonthPoints.length >= 2 ? sixMonthPoints[sixMonthPoints.length - 2] : currentMonthPayroll;
  const otDeltaVsPrevPct =
    prevMonthPayroll.overtimeAndAllowancesQAR > 0
      ? Math.round(
          ((currentMonthPayroll.overtimeAndAllowancesQAR - prevMonthPayroll.overtimeAndAllowancesQAR) /
            prevMonthPayroll.overtimeAndAllowancesQAR) *
            1000
        ) / 10
      : 0;

  const headcountActionRow: HrmisExecutiveSummaryRow = {
    category: 'Headcount & Manpower Action',
    statusLabel:
      overallGap < 0
        ? `Deficit (${overallGap})`
        : overallGap > 0
          ? `Surplus (+${overallGap})`
          : totalRequired === 0
            ? 'Pending Plan'
            : 'Balanced',
    statusTone: overallGap < 0 ? 'warning' : totalRequired === 0 ? 'neutral' : 'positive',
    headlineMetric: `${varianceReport.totals.fulfillment_pct.toFixed(1)}% Fulfilled`,
    insightDetail:
      totalRequired === 0
        ? `0 Approved headcount lines recorded in Manpower Planning for ${formatMonthKeyLabel(effectiveToMonth)}. Approve monthly project rosters to activate variance tracking (${varianceReport.unapprovedSummary.submittedHeadcount} Submitted / ${varianceReport.unapprovedSummary.draftHeadcount} Draft awaiting approval).`
        : criticalDeficitProject
          ? `Priority mobilization required for [${criticalDeficitProject.code}] ${criticalDeficitProject.name} (${criticalDeficitProject.actual} actual vs ${criticalDeficitProject.required} approved, gap ${criticalDeficitProject.gap}). Portfolio stands at ${totalActual} / ${totalRequired} approved personnel.`
          : `All ${projectRows.length} active project(s) meet approved Manpower Planning targets (${totalActual} deployed vs ${totalRequired} required).`,
  };

  const payrollEfficiencyRow: HrmisExecutiveSummaryRow = {
    category: 'Payroll & Cost Efficiency',
    statusLabel: !includeFinancials
      ? 'Restricted'
      : ytdVarianceRaw <= 0
        ? 'Under Budget'
        : 'Over Budget',
    statusTone: !includeFinancials ? 'neutral' : ytdVarianceRaw <= 0 ? 'positive' : 'critical',
    headlineMetric: includeFinancials
      ? `${ytdVarianceRaw > 0 ? '+' : ''}${formatCompactQAR(ytdVarianceRaw)} YTD`
      : 'Restricted',
    insightDetail: !includeFinancials
      ? 'Payroll QAR values are hidden for your current access profile.'
      : ytdVarianceRaw <= 0
        ? `YTD payroll spend of ${formatCompactQAR(ytdActualRaw)} tracks ${Math.abs(ytdVariancePct).toFixed(1)}% below budget baseline (${formatCompactQAR(ytdBudgetRaw)}), driven by controlled hiring and staggered mobilization.`
        : `YTD payroll spend of ${formatCompactQAR(ytdActualRaw)} exceeds budget baseline (${formatCompactQAR(ytdBudgetRaw)}) by ${Math.abs(ytdVariancePct).toFixed(1)}%. Review high-variance project allocations and overtime authorization.`,
  };

  const otSurgeElevated = overtimeSharePct >= 12 || otDeltaVsPrevPct >= 10;
  const overtimeAlertRow: HrmisExecutiveSummaryRow = {
    category: 'Overtime Surge Alert',
    statusLabel: !includeFinancials
      ? 'Restricted'
      : otSurgeElevated
        ? 'Elevated OT'
        : 'Within Threshold',
    statusTone: !includeFinancials ? 'neutral' : otSurgeElevated ? 'warning' : 'positive',
    headlineMetric: includeFinancials ? `${overtimeSharePct.toFixed(1)}% of Payroll` : 'Restricted',
    insightDetail: !includeFinancials
      ? 'Overtime cost ratios are restricted to payroll-authorized roles.'
      : otSurgeElevated
        ? `Overtime accounts for ${formatCompactQAR(totalCurrentOtQAR)} (${overtimeSharePct.toFixed(1)}% of monthly payroll, ${otDeltaVsPrevPct >= 0 ? '+' : ''}${otDeltaVsPrevPct.toFixed(1)}% MoM allowances variance). Expedite open requisitions on deficit projects to reduce shift extensions.`
        : `Overtime exposure remains controlled at ${formatCompactQAR(totalCurrentOtQAR)} (${overtimeSharePct.toFixed(1)}% of monthly payroll), within the 12% executive governance threshold.`,
  };

  const keyRatiosRow: HrmisExecutiveSummaryRow = {
    category: 'Key Ratios',
    statusLabel: qatarizationRatePct >= 15 ? 'On Target' : 'Monitor',
    statusTone: qatarizationRatePct >= 15 ? 'positive' : 'neutral',
    headlineMetric: `${qatarizationRatePct.toFixed(1)}% Qatarization`,
    insightDetail: includeFinancials
      ? `Qatarization Rate: ${qatarizationRatePct.toFixed(1)}% (${qatarisCount}/${currentMonthEmps.length}) • Overtime Share: ${overtimeSharePct.toFixed(1)}% • Average Cost / Employee: ${formatCompactQAR(avgCostPerEmployeeQAR)}/mo.`
      : `Qatarization Rate: ${qatarizationRatePct.toFixed(1)}% (${qatarisCount}/${currentMonthEmps.length}) • Financial cost ratios restricted.`,
  };

  const nowIso = new Date().toISOString();
  const reportIdSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const reportId = `HRMIS-MIS-${effectiveToMonth.replace('-', '')}-${reportIdSuffix}`;

  const dataSourceNote = `Data Sources: HRMS Live Employee Directory (${filteredEmployees.length} records), Human Resources > Manpower Planning (${manpowerPlans.length} lines, Approved status filter enforced), Live Payroll Calculator (${departments.length} departments, ${projects.length} projects)${accBudgets.length > 0 ? ', Accounting Approved Budgets' : ''}.`;

  return {
    reportId,
    reportType,
    generatedAt: nowIso,
    lastSyncedWithManpowerAt: input.lastSyncedWithManpowerAt || nowIso,
    fromMonth,
    toMonth: effectiveToMonth,
    scopeKey,
    scopeLabel,
    financialsIncluded: includeFinancials,
    kpis: {
      totalActiveHeadcount,
      prevHalfHeadcountAvg,
      headcountChangeVsPrevHalfPct,
      openPositionsCount,

      monthlyPayrollCostQAR: includeFinancials ? currentMonthPayroll.totalPayrollQAR : null,
      monthlyPayrollBudgetQAR: includeFinancials ? currentMonthPayroll.budgetBaselineQAR : null,
      monthlyPayrollVsBudgetPct: includeFinancials ? monthlyPayrollVsBudgetPct : null,
      ytdPayrollCostQAR: includeFinancials ? ytdActualRaw : null,

      ytdBudgetQAR: includeFinancials ? ytdBudgetRaw : null,
      ytdBudgetVarianceQAR: includeFinancials ? ytdVarianceRaw : null,
      ytdBudgetVariancePct: includeFinancials ? ytdVariancePct : null,

      fulfillmentPct: varianceReport.totals.fulfillment_pct,
      requiredHeadcount: totalRequired,
      actualHeadcount: totalActual,
      deficitHeadcount: openPositionsCount,

      turnoverAttritionPct: attritionSummary.attritionRatePct,
      attritionTargetPct: 10.0,
      voluntaryAttritionPct,
      totalExitsCount: attritionSummary.totalExits,
      voluntaryExitsCount,
    },
    projectChart: {
      bars,
      totalRequired,
      totalActual,
      overallGap,
      shortfallPct,
      criticalDeficitProject,
    },
    payrollSixMonths: {
      months: sixMonthPoints,
      sixMonthTotalQAR: includeFinancials ? sixMonthTotalRaw : null,
      monthlyAverageQAR: includeFinancials ? monthlyAverageRaw : null,
      budgetBaselineAvgQAR: includeFinancials ? budgetBaselineAvgRaw : null,
    },
    ytdVarianceSeries: {
      year: ytdYear,
      months: ytdSeriesPoints,
      ytdActualQAR: includeFinancials ? ytdActualRaw : null,
      ytdBudgetQAR: includeFinancials ? ytdBudgetRaw : null,
      ytdVarianceQAR: includeFinancials ? ytdVarianceRaw : null,
      ytdVariancePct: includeFinancials ? ytdVariancePct : null,
    },
    keyRatios: {
      qatarizationRatePct,
      qatarisCount,
      overtimeSharePct: includeFinancials ? overtimeSharePct : 0,
      overtimeCostQAR: includeFinancials ? totalCurrentOtQAR : null,
      avgCostPerEmployeeQAR: includeFinancials ? avgCostPerEmployeeQAR : null,
    },
    executiveSummaryRows: [
      headcountActionRow,
      payrollEfficiencyRow,
      overtimeAlertRow,
      keyRatiosRow,
    ],
    varianceReport,
    projectsBreakdown: projectRows,
    dataSourceNote,
  };
}
