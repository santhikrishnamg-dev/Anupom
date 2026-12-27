import {
  CompanyProject,
  Employee,
  EmployeeCareerHistoryRecord,
  EmployeeFileChangeLog,
  ManpowerPeriodLock,
  ManpowerRequirementRecord,
  PayrollAdjustmentRecord,
} from '../../types';
import { withEffectiveProjectForPeriod } from '../../utils/careerHistoryUtils';

const MONTH_NAMES = [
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
];

const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidMonthKey(val?: string | null): boolean {
  return typeof val === 'string' && MONTH_KEY_REGEX.test(val.trim());
}

export function getMonthKeyNow(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Qatar',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find(p => p.type === 'year')?.value || String(new Date().getUTCFullYear());
  const m = parts.find(p => p.type === 'month')?.value || '01';
  return `${y}-${m}`;
}

export function getPreviousMonthKey(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) return getMonthKeyNow();
  const [yStr, mStr] = monthKey.split('-');
  let y = Number(yStr);
  let m = Number(mStr) - 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export function formatMonthKeyLabel(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) return monthKey;
  const [yStr, mStr] = monthKey.split('-');
  const idx = Number(mStr) - 1;
  return `${MONTH_NAMES[idx] || mStr} ${yStr}`;
}

export function enumerateMonthKeys(fromMonth: string, toMonth: string): string[] {
  const start = isValidMonthKey(fromMonth) ? fromMonth.trim() : getMonthKeyNow();
  const end = isValidMonthKey(toMonth) ? toMonth.trim() : start;
  const [a, b] = start <= end ? [start, end] : [end, start];
  const [sy, sm] = a.split('-').map(Number);
  const [ey, em] = b.split('-').map(Number);
  const result: string[] = [];
  let y = sy;
  let m = sm;
  let safety = 0;
  while ((y < ey || (y === ey && m <= em)) && safety < 36) {
    result.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    safety += 1;
  }
  return result.length > 0 ? result : [a];
}

export interface ManpowerRoleBreakdownItem {
  roleOrDesignation: string;
  category: string;
  required_headcount: number;
  actual_headcount: number;
  gap: number;
  budgeted_cost_qar: number | null;
}

export interface ManpowerProjectVarianceRow {
  project_id: string;
  project_code: string;
  project_name: string;
  division: string;
  status: string;
  required_headcount: number;
  actual_headcount: number;
  gap: number; // actual - required (negative = shortage, positive = surplus)
  fulfillment_pct: number;
  required_man_months: number;
  actual_man_months: number;
  budgeted_cost_qar: number | null;
  actual_cost_qar: number | null;
  qar_cost_impact: number | null; // actual - budgeted
  approved_rows_count: number;
  draft_headcount: number;
  submitted_headcount: number;
  locked_months_count: number;
  roles: ManpowerRoleBreakdownItem[];
}

export interface ManpowerMonthlySeriesPoint {
  monthKey: string;
  monthLabel: string;
  required_headcount: number;
  actual_headcount: number;
  gap: number;
  fulfillment_pct: number;
  budgeted_cost_qar: number | null;
  actual_cost_qar: number | null;
  qar_cost_impact: number | null;
}

export interface ManpowerVarianceReportResult {
  period: {
    from: string;
    to: string;
    months: string[];
    monthCount: number;
    project_id: string | null;
    generatedAt: string;
    financialsIncluded: boolean;
  };
  totals: {
    projectCount: number;
    required_headcount: number;
    actual_headcount: number;
    gap: number;
    fulfillment_pct: number;
    required_man_months: number;
    actual_man_months: number;
    budgeted_cost_qar: number | null;
    actual_cost_qar: number | null;
    qar_cost_impact: number | null;
    shortageProjectsCount: number;
    surplusProjectsCount: number;
    balancedProjectsCount: number;
  };
  unapprovedSummary: {
    draftRowsCount: number;
    draftHeadcount: number;
    submittedRowsCount: number;
    submittedHeadcount: number;
  };
  projects: ManpowerProjectVarianceRow[];
  monthlySeries: ManpowerMonthlySeriesPoint[];
  managementInsights: string[];
  executiveSummary: string;
}

export interface ComputeManpowerVarianceInput {
  from?: string;
  to?: string;
  project_id?: string;
  projects: CompanyProject[];
  manpowerPlans: ManpowerRequirementRecord[];
  manpowerPeriodLocks?: ManpowerPeriodLock[];
  employees: Employee[];
  employeeHistory?: EmployeeCareerHistoryRecord[];
  employeeChangeLogs?: EmployeeFileChangeLog[];
  payrollAdjustments?: Record<string, PayrollAdjustmentRecord | any>;
  includeFinancials?: boolean;
}

function normalizeToken(val?: string | null): string {
  return String(val || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function extractDesignationTitle(desig: unknown): string {
  if (typeof desig === 'object' && desig !== null) {
    return String((desig as any).title || (desig as any).name || '').trim();
  }
  return String(desig || '').trim();
}

function roundMoney(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function roundPct(n: number): number {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function parseEmployeeMonthYear(isoOrDate?: string): string {
  const s = String(isoOrDate || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
  const d = new Date(s);
  if (!isNaN(d.getTime())) {
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  return '';
}

export function isEmployeeActiveInMonth(emp: Employee, monthKey: string): boolean {
  if (!emp || emp.is_active === false || emp.eosbSettled) return false;
  const st = normalizeToken(emp.status || 'Active');
  if (['terminated', 'resigned', 'inactive', 'separated', 'left'].includes(st)) {
    // Allow historical month counting only if lastWorkingDay >= monthKey
    const lwdYm = parseEmployeeMonthYear(emp.lastWorkingDay);
    if (!lwdYm || lwdYm < monthKey) return false;
  }
  const dojYm = parseEmployeeMonthYear(emp.doj);
  if (dojYm && dojYm > monthKey) return false;
  const lwdYm = parseEmployeeMonthYear(emp.lastWorkingDay);
  if (lwdYm && lwdYm < monthKey) return false;
  return true;
}

function resolveEmployeeMonthlyCostQAR(
  emp: Employee,
  monthName: string,
  yearNum: number,
  payrollAdjustments?: Record<string, PayrollAdjustmentRecord | any>
): number {
  const key = `${emp.id}_${monthName}_${yearNum}`;
  const adj = payrollAdjustments?.[key];
  if (adj && typeof adj === 'object') {
    const grossFromAdj = Number(adj.grossSalary ?? 0);
    if (grossFromAdj > 0) return grossFromAdj;
    const partsSum =
      Number(adj.earnedBasicSalary ?? adj.basicSalary ?? emp.basicSalary ?? 0) +
      Number(adj.housingAllowance ?? emp.housingAllowance ?? 0) +
      Number(adj.foodAllowance ?? emp.foodAllowance ?? 0) +
      Number(adj.transportAllowance ?? emp.transportAllowance ?? 0) +
      Number(adj.otherAllowanceEarned ?? adj.otherAllowance ?? emp.otherAllowance ?? 0) +
      Number(adj.otAmount ?? 0) +
      Number(adj.arrearsAmount ?? 0);
    if (partsSum > 0) return partsSum;
  }
  const explicitGross = Number(emp.grossSalary || 0);
  if (explicitGross > 0) return explicitGross;
  return (
    Number(emp.basicSalary || 0) +
    Number(emp.housingAllowance || 0) +
    Number(emp.foodAllowance || 0) +
    Number(emp.transportAllowance || 0) +
    Number(emp.otAllowance || 0) +
    Number(emp.otherAllowance || 0)
  );
}

export function doesEmployeeMatchProject(empProjectRaw: string | undefined, project: CompanyProject): boolean {
  const token = normalizeToken(empProjectRaw);
  if (!token || ['n/a', 'na', 'none', 'unassigned', '-', 'general'].includes(token)) return false;
  const idToken = normalizeToken(project.id);
  const codeToken = normalizeToken(project.code);
  const nameToken = normalizeToken(project.name);
  if (
    (idToken && token === idToken) ||
    (codeToken && token === codeToken) ||
    (nameToken && token === nameToken)
  ) {
    return true;
  }
  if (
    codeToken &&
    (token.startsWith(`${codeToken} `) ||
      token.startsWith(`${codeToken}-`) ||
      token.startsWith(`${codeToken}:`) ||
      token.includes(`[${codeToken}]`) ||
      token.includes(`(${codeToken})`))
  ) {
    return true;
  }
  if (nameToken && nameToken.length >= 4 && token.includes(nameToken)) {
    return true;
  }
  return false;
}

/**
 * Resolves an employee's effective project for a planning month (YYYY-MM).
 * For current/future months without a future-dated approved career transfer,
 * the live Employee Directory `emp.project` is authoritative so directory edits
 * update Manpower Planning immediately in real time.
 */
export function resolveEffectiveProjectForPlanningMonth(
  emp: Employee,
  monthKey: string,
  projects: CompanyProject[],
  employeeHistory: EmployeeCareerHistoryRecord[] = [],
  employeeChangeLogs: EmployeeFileChangeLog[] = []
): string {
  const mk = isValidMonthKey(monthKey) ? monthKey.trim() : getMonthKeyNow();
  const currentMonth = getMonthKeyNow();
  const [yStr, mStr] = mk.split('-');
  const yearNum = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const monthName = MONTH_NAMES[monthIdx] || 'January';

  const liveProject = String(emp.project || '').trim();
  const hasFutureProjectTransfer = (employeeHistory || []).some(h => {
    if (
      (h.employeeId === emp.id || (emp.empNo && h.employeeNumber === emp.empNo)) &&
      h.approvalStatus === 'Approved' &&
      (h.oldProject !== undefined || h.newProject !== undefined) &&
      typeof h.effectiveDate === 'string' &&
      h.effectiveDate.slice(0, 7) > mk
    ) {
      return String(h.oldProject || '').trim().toLowerCase() !== String(h.newProject || '').trim().toLowerCase();
    }
    return false;
  });

  if (mk >= currentMonth && liveProject && !hasFutureProjectTransfer) {
    return liveProject;
  }

  const eff = withEffectiveProjectForPeriod(
    emp,
    monthName,
    yearNum,
    employeeHistory,
    employeeChangeLogs,
    undefined,
    projects
  );
  return eff.project || liveProject || '';
}

export interface LiveProjectDesignationCount {
  projectId: string;
  roleOrDesignation: string;
  category: string;
  currentCount: number;
  avgMonthlyCostQAR: number;
}

export function computeLiveProjectDesignationMap(input: {
  monthKey: string;
  projects: CompanyProject[];
  employees: Employee[];
  employeeHistory?: EmployeeCareerHistoryRecord[];
  employeeChangeLogs?: EmployeeFileChangeLog[];
  payrollAdjustments?: Record<string, PayrollAdjustmentRecord | any>;
}): Map<string, LiveProjectDesignationCount[]> {
  const mk = isValidMonthKey(input.monthKey) ? input.monthKey.trim() : getMonthKeyNow();
  const [yStr, mStr] = mk.split('-');
  const yearNum = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const monthName = MONTH_NAMES[monthIdx] || 'January';

  const result = new Map<string, LiveProjectDesignationCount[]>();
  const allProjects = Array.isArray(input.projects) ? input.projects : [];
  const allEmployees = Array.isArray(input.employees) ? input.employees : [];
  const history = Array.isArray(input.employeeHistory) ? input.employeeHistory : [];
  const changeLogs = Array.isArray(input.employeeChangeLogs) ? input.employeeChangeLogs : [];

  const activeEntries = allEmployees
    .filter(emp => isEmployeeActiveInMonth(emp, mk))
    .map(emp => ({
      emp,
      effectiveProject: resolveEffectiveProjectForPlanningMonth(emp, mk, allProjects, history, changeLogs),
      monthlyCostQAR: resolveEmployeeMonthlyCostQAR(emp, monthName, yearNum, input.payrollAdjustments),
    }));

  for (const proj of allProjects) {
    const roleMap = new Map<
      string,
      { roleOrDesignation: string; category: string; count: number; costSum: number }
    >();

    for (const entry of activeEntries) {
      if (!doesEmployeeMatchProject(entry.effectiveProject, proj)) continue;
      const desigTitle = extractDesignationTitle(entry.emp.designation) || 'Unassigned Role';
      const roleKey = normalizeToken(desigTitle) || 'unassigned role';
      const cat = String(entry.emp.category || 'Site Operations').trim() || 'Site Operations';
      const cur = roleMap.get(roleKey) || {
        roleOrDesignation: desigTitle,
        category: cat,
        count: 0,
        costSum: 0,
      };
      cur.count += 1;
      cur.costSum += entry.monthlyCostQAR;
      roleMap.set(roleKey, cur);
    }

    const list: LiveProjectDesignationCount[] = Array.from(roleMap.values())
      .map(item => ({
        projectId: proj.id,
        roleOrDesignation: item.roleOrDesignation,
        category: item.category,
        currentCount: item.count,
        avgMonthlyCostQAR: item.count > 0 ? roundMoney(item.costSum / item.count) : 0,
      }))
      .sort((a, b) => a.roleOrDesignation.localeCompare(b.roleOrDesignation));

    result.set(proj.id, list);
  }

  return result;
}

export function computeManpowerVarianceReport(
  input: ComputeManpowerVarianceInput
): ManpowerVarianceReportResult {
  const currentMonth = getMonthKeyNow();
  const rawFrom = isValidMonthKey(input.from) ? input.from!.trim() : currentMonth;
  const rawTo = isValidMonthKey(input.to) ? input.to!.trim() : rawFrom;
  const [fromMonth, toMonth] = rawFrom <= rawTo ? [rawFrom, rawTo] : [rawTo, rawFrom];
  const months = enumerateMonthKeys(fromMonth, toMonth);
  const monthCount = months.length;
  const includeFinancials = input.includeFinancials !== false;

  const filterProjectId =
    input.project_id && input.project_id.trim() !== '' && input.project_id.trim().toUpperCase() !== 'ALL'
      ? input.project_id.trim()
      : null;

  const allProjects = Array.isArray(input.projects) ? input.projects : [];
  const allPlans = Array.isArray(input.manpowerPlans) ? input.manpowerPlans : [];
  const allLocks = Array.isArray(input.manpowerPeriodLocks) ? input.manpowerPeriodLocks : [];
  const allEmployees = Array.isArray(input.employees) ? input.employees : [];
  const history = Array.isArray(input.employeeHistory) ? input.employeeHistory : [];
  const changeLogs = Array.isArray(input.employeeChangeLogs) ? input.employeeChangeLogs : [];

  const targetProjects = filterProjectId
    ? allProjects.filter(
        p =>
          p.id === filterProjectId ||
          normalizeToken(p.code) === normalizeToken(filterProjectId) ||
          normalizeToken(p.name) === normalizeToken(filterProjectId)
      )
    : allProjects;

  const plansInWindow = allPlans.filter(
    pl => pl && isValidMonthKey(pl.monthKey) && pl.monthKey >= fromMonth && pl.monthKey <= toMonth
  );

  const plansMatchingProjectScope = filterProjectId
    ? plansInWindow.filter(pl =>
        targetProjects.some(
          p =>
            p.id === pl.projectId ||
            normalizeToken(p.code) === normalizeToken(pl.projectCode) ||
            normalizeToken(p.name) === normalizeToken(pl.projectName)
        )
      )
    : plansInWindow;

  const draftRows = plansMatchingProjectScope.filter(pl => pl.status === 'Draft');
  const submittedRows = plansMatchingProjectScope.filter(pl => pl.status === 'Submitted');

  // Strict enforcement: ONLY Approved requirements feed the HRMIS report
  const approvedPlans = plansMatchingProjectScope.filter(pl => pl.status === 'Approved');

  // Pre-resolve effective employee project allocations per month
  const resolvedByMonth = new Map<
    string,
    Array<{ emp: Employee; effectiveProject: string; monthlyCostQAR: number }>
  >();

  for (const mk of months) {
    const [yStr, mStr] = mk.split('-');
    const yearNum = Number(yStr);
    const monthIdx = Number(mStr) - 1;
    const monthName = MONTH_NAMES[monthIdx] || 'January';
    const monthEntries: Array<{ emp: Employee; effectiveProject: string; monthlyCostQAR: number }> = [];

    for (const emp of allEmployees) {
      if (!isEmployeeActiveInMonth(emp, mk)) continue;
      monthEntries.push({
        emp,
        effectiveProject: resolveEffectiveProjectForPlanningMonth(emp, mk, allProjects, history, changeLogs),
        monthlyCostQAR: resolveEmployeeMonthlyCostQAR(emp, monthName, yearNum, input.payrollAdjustments),
      });
    }
    resolvedByMonth.set(mk, monthEntries);
  }

  const projectRows: ManpowerProjectVarianceRow[] = targetProjects.map(proj => {
    const projApproved = approvedPlans.filter(
      pl =>
        pl.projectId === proj.id ||
        (pl.projectCode && normalizeToken(pl.projectCode) === normalizeToken(proj.code)) ||
        (pl.projectName && normalizeToken(pl.projectName) === normalizeToken(proj.name))
    );
    const projDrafts = draftRows.filter(pl => pl.projectId === proj.id);
    const projSubmitted = submittedRows.filter(pl => pl.projectId === proj.id);

    let reqManMonths = 0;
    let actManMonths = 0;
    let budgetedCostTotal = 0;
    let actualCostTotal = 0;

    const roleAccumulator = new Map<
      string,
      {
        roleOrDesignation: string;
        category: string;
        reqSum: number;
        actSum: number;
        budgetSum: number;
      }
    >();

    for (const mk of months) {
      const monthApproved = projApproved.filter(pl => pl.monthKey === mk);
      const monthReq = monthApproved.reduce((s, pl) => s + Math.max(0, Number(pl.requiredHeadcount || 0)), 0);
      const monthBudget = monthApproved.reduce((s, pl) => {
        const lineBudget =
          Number(pl.totalBudgetedCostQAR || 0) > 0
            ? Number(pl.totalBudgetedCostQAR)
            : Number(pl.requiredHeadcount || 0) * Number(pl.monthlyCostPerHeadQAR || 0);
        return s + Math.max(0, lineBudget);
      }, 0);

      const monthEmps = (resolvedByMonth.get(mk) || []).filter(entry =>
        doesEmployeeMatchProject(entry.effectiveProject, proj)
      );
      const monthAct = monthEmps.length;
      const monthActCost = monthEmps.reduce((s, entry) => s + entry.monthlyCostQAR, 0);

      reqManMonths += monthReq;
      actManMonths += monthAct;
      budgetedCostTotal += monthBudget;
      actualCostTotal += monthActCost;

      for (const pl of monthApproved) {
        const roleKey = normalizeToken(pl.roleOrDesignation) || 'general';
        const existing = roleAccumulator.get(roleKey) || {
          roleOrDesignation: pl.roleOrDesignation,
          category: pl.category || 'Site Operations',
          reqSum: 0,
          actSum: 0,
          budgetSum: 0,
        };
        const lineBudget =
          Number(pl.totalBudgetedCostQAR || 0) > 0
            ? Number(pl.totalBudgetedCostQAR)
            : Number(pl.requiredHeadcount || 0) * Number(pl.monthlyCostPerHeadQAR || 0);
        existing.reqSum += Math.max(0, Number(pl.requiredHeadcount || 0));
        existing.budgetSum += Math.max(0, lineBudget);
        roleAccumulator.set(roleKey, existing);
      }

      for (const entry of monthEmps) {
        const desig = extractDesignationTitle(entry.emp.designation) || 'Unassigned Role';
        const roleKey = normalizeToken(desig) || 'general';
        const existing = roleAccumulator.get(roleKey) || {
          roleOrDesignation: desig,
          category: String(entry.emp.category || 'Site Operations').trim() || 'Site Operations',
          reqSum: 0,
          actSum: 0,
          budgetSum: 0,
        };
        existing.actSum += 1;
        roleAccumulator.set(roleKey, existing);
      }
    }

    const reqHeadcount = monthCount === 1 ? reqManMonths : Math.round(reqManMonths / monthCount);
    const actHeadcount = monthCount === 1 ? actManMonths : Math.round(actManMonths / monthCount);
    const gap = actHeadcount - reqHeadcount;
    const fulfillmentPct =
      reqHeadcount > 0 ? roundPct((actHeadcount / reqHeadcount) * 100) : actHeadcount > 0 ? 100 : 0;

    const lockedMonthsCount = months.filter(mk =>
      allLocks.some(lk => lk.projectId === proj.id && lk.monthKey === mk && lk.locked)
    ).length;

    const roles: ManpowerRoleBreakdownItem[] = Array.from(roleAccumulator.values()).map(r => {
      const rReq = monthCount === 1 ? r.reqSum : Math.round(r.reqSum / monthCount);
      const rAct = monthCount === 1 ? r.actSum : Math.round(r.actSum / monthCount);
      return {
        roleOrDesignation: r.roleOrDesignation,
        category: r.category,
        required_headcount: rReq,
        actual_headcount: rAct,
        gap: rAct - rReq,
        budgeted_cost_qar: includeFinancials ? roundMoney(r.budgetSum) : null,
      };
    });

    const bCost = roundMoney(budgetedCostTotal);
    const aCost = roundMoney(actualCostTotal);
    const costImpact = roundMoney(aCost - bCost);

    return {
      project_id: proj.id,
      project_code: proj.code,
      project_name: proj.name,
      division: proj.division || 'General Operations',
      status: proj.status,
      required_headcount: reqHeadcount,
      actual_headcount: actHeadcount,
      gap,
      fulfillment_pct: fulfillmentPct,
      required_man_months: reqManMonths,
      actual_man_months: actManMonths,
      budgeted_cost_qar: includeFinancials ? bCost : null,
      actual_cost_qar: includeFinancials ? aCost : null,
      qar_cost_impact: includeFinancials ? costImpact : null,
      approved_rows_count: projApproved.length,
      draft_headcount: projDrafts.reduce((s, pl) => s + Number(pl.requiredHeadcount || 0), 0),
      submitted_headcount: projSubmitted.reduce((s, pl) => s + Number(pl.requiredHeadcount || 0), 0),
      locked_months_count: lockedMonthsCount,
      roles,
    };
  });

  // Order with highest demand / variance relevance first
  projectRows.sort((a, b) => {
    const scoreA = a.required_headcount + a.actual_headcount;
    const scoreB = b.required_headcount + b.actual_headcount;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.project_name.localeCompare(b.project_name);
  });

  // Monthly time series across selected window
  const monthlySeries: ManpowerMonthlySeriesPoint[] = months.map(mk => {
    const monthApproved = approvedPlans.filter(pl =>
      targetProjects.some(
        p =>
          p.id === pl.projectId ||
          (pl.projectCode && normalizeToken(p.code) === normalizeToken(pl.projectCode))
      ) && pl.monthKey === mk
    );
    const req = monthApproved.reduce((s, pl) => s + Math.max(0, Number(pl.requiredHeadcount || 0)), 0);
    const bCost = monthApproved.reduce((s, pl) => {
      const val =
        Number(pl.totalBudgetedCostQAR || 0) > 0
          ? Number(pl.totalBudgetedCostQAR)
          : Number(pl.requiredHeadcount || 0) * Number(pl.monthlyCostPerHeadQAR || 0);
      return s + Math.max(0, val);
    }, 0);

    const monthEmps = (resolvedByMonth.get(mk) || []).filter(entry =>
      targetProjects.some(proj => doesEmployeeMatchProject(entry.effectiveProject, proj))
    );
    const act = monthEmps.length;
    const aCost = monthEmps.reduce((s, entry) => s + entry.monthlyCostQAR, 0);

    return {
      monthKey: mk,
      monthLabel: formatMonthKeyLabel(mk),
      required_headcount: req,
      actual_headcount: act,
      gap: act - req,
      fulfillment_pct: req > 0 ? roundPct((act / req) * 100) : act > 0 ? 100 : 0,
      budgeted_cost_qar: includeFinancials ? roundMoney(bCost) : null,
      actual_cost_qar: includeFinancials ? roundMoney(aCost) : null,
      qar_cost_impact: includeFinancials ? roundMoney(aCost - bCost) : null,
    };
  });

  const totalRequired = projectRows.reduce((s, r) => s + r.required_headcount, 0);
  const totalActual = projectRows.reduce((s, r) => s + r.actual_headcount, 0);
  const totalGap = totalActual - totalRequired;
  const totalFulfillmentPct =
    totalRequired > 0 ? roundPct((totalActual / totalRequired) * 100) : totalActual > 0 ? 100 : 0;
  const totalReqManMonths = projectRows.reduce((s, r) => s + r.required_man_months, 0);
  const totalActManMonths = projectRows.reduce((s, r) => s + r.actual_man_months, 0);

  const totalBudgetedQAR = includeFinancials
    ? roundMoney(projectRows.reduce((s, r) => s + Number(r.budgeted_cost_qar || 0), 0))
    : null;
  const totalActualQAR = includeFinancials
    ? roundMoney(projectRows.reduce((s, r) => s + Number(r.actual_cost_qar || 0), 0))
    : null;
  const totalCostImpactQAR =
    includeFinancials && totalBudgetedQAR !== null && totalActualQAR !== null
      ? roundMoney(totalActualQAR - totalBudgetedQAR)
      : null;

  const shortageProjects = projectRows.filter(r => r.gap < 0).sort((a, b) => a.gap - b.gap);
  const surplusProjects = projectRows.filter(r => r.gap > 0).sort((a, b) => b.gap - a.gap);
  const balancedProjects = projectRows.filter(r => r.gap === 0 && r.required_headcount > 0);

  const draftHeadcount = draftRows.reduce((s, pl) => s + Number(pl.requiredHeadcount || 0), 0);
  const submittedHeadcount = submittedRows.reduce((s, pl) => s + Number(pl.requiredHeadcount || 0), 0);

  const managementInsights: string[] = [];
  const periodLabel =
    fromMonth === toMonth
      ? formatMonthKeyLabel(fromMonth)
      : `${formatMonthKeyLabel(fromMonth)} – ${formatMonthKeyLabel(toMonth)}`;

  if (totalRequired === 0) {
    managementInsights.push(
      `No Approved Manpower Planning requirements exist for ${periodLabel}. Only Approved plans feed Required Headcount.`
    );
  } else {
    const netWord =
      totalGap < 0
        ? `net deficit of ${Math.abs(totalGap)} personnel`
        : totalGap > 0
          ? `net surplus of +${totalGap} personnel`
          : 'exact headcount alignment';
    managementInsights.push(
      `Portfolio fulfillment stands at ${totalFulfillmentPct.toFixed(1)}% (${totalActual} actual vs. ${totalRequired} approved required across ${projectRows.length} project${projectRows.length === 1 ? '' : 's'}), resulting in a ${netWord}.`
    );
  }

  if (shortageProjects.length > 0) {
    const topShort = shortageProjects
      .slice(0, 3)
      .map(p => `${p.project_code} (${p.gap})`)
      .join(', ');
    managementInsights.push(
      `${shortageProjects.length} project${shortageProjects.length === 1 ? ' is' : 's are'} under-resourced against approved demand. Priority deployment needed for: ${topShort}.`
    );
  }

  if (surplusProjects.length > 0) {
    const topSurplus = surplusProjects
      .slice(0, 3)
      .map(p => `${p.project_code} (+${p.gap})`)
      .join(', ');
    managementInsights.push(
      `${surplusProjects.length} project${surplusProjects.length === 1 ? ' carries' : ' carry'} surplus allocation above approved manpower targets (${topSurplus})—candidate pool for inter-project mobilization.`
    );
  }

  if (includeFinancials && totalCostImpactQAR !== null && totalBudgetedQAR !== null) {
    if (totalBudgetedQAR === 0 && totalActualQAR && totalActualQAR > 0) {
      managementInsights.push(
        `Actual payroll allocation totals QAR ${totalActualQAR.toLocaleString('en-US', { maximumFractionDigits: 0 })} without an approved QAR manpower budget baseline in Manpower Planning.`
      );
    } else if (totalCostImpactQAR > 0) {
      managementInsights.push(
        `Actual project payroll spend exceeds approved manpower budget by QAR +${totalCostImpactQAR.toLocaleString('en-US', { maximumFractionDigits: 0 })} (Overrun risk).`
      );
    } else if (totalCostImpactQAR < 0) {
      managementInsights.push(
        `Actual project payroll spend is QAR ${Math.abs(totalCostImpactQAR).toLocaleString('en-US', { maximumFractionDigits: 0 })} below approved manpower budget, reflecting unfilled requisitions or lower grade mix.`
      );
    }
  }

  if (draftHeadcount > 0 || submittedHeadcount > 0) {
    managementInsights.push(
      `Pending governance alert: ${submittedHeadcount} Submitted and ${draftHeadcount} Draft headcount units in Manpower Planning are excluded until Approved.`
    );
  }

  const executiveSummary =
    totalRequired === 0
      ? `For ${periodLabel}, ${totalActual} active employees are allocated across ${projectRows.length} project(s), while 0 Approved manpower requirement lines are recorded.${submittedHeadcount + draftHeadcount > 0 ? ` ${submittedHeadcount} Submitted and ${draftHeadcount} Draft requirement units are pending approval before inclusion.` : ' Submit and approve monthly manpower budgets in HR -> Manpower Planning to enable Required vs. Actual variance tracking.'}`
      : `For ${periodLabel}, actual project deployment stands at ${totalActual} against ${totalRequired} approved required headcount (${totalFulfillmentPct.toFixed(1)}% fulfillment, net variance ${totalGap >= 0 ? `+${totalGap}` : totalGap}). ${shortageProjects.length} project(s) show staffing deficits while ${surplusProjects.length} project(s) carry surplus headcount.${includeFinancials && totalCostImpactQAR !== null ? ` Financial cost variance against approved manpower budget is QAR ${totalCostImpactQAR >= 0 ? `+${totalCostImpactQAR.toLocaleString('en-US', { maximumFractionDigits: 0 })}` : totalCostImpactQAR.toLocaleString('en-US', { maximumFractionDigits: 0 })}.` : ''}`;

  return {
    period: {
      from: fromMonth,
      to: toMonth,
      months,
      monthCount,
      project_id: filterProjectId,
      generatedAt: new Date().toISOString(),
      financialsIncluded: includeFinancials,
    },
    totals: {
      projectCount: projectRows.length,
      required_headcount: totalRequired,
      actual_headcount: totalActual,
      gap: totalGap,
      fulfillment_pct: totalFulfillmentPct,
      required_man_months: totalReqManMonths,
      actual_man_months: totalActManMonths,
      budgeted_cost_qar: totalBudgetedQAR,
      actual_cost_qar: totalActualQAR,
      qar_cost_impact: totalCostImpactQAR,
      shortageProjectsCount: shortageProjects.length,
      surplusProjectsCount: surplusProjects.length,
      balancedProjectsCount: balancedProjects.length,
    },
    unapprovedSummary: {
      draftRowsCount: draftRows.length,
      draftHeadcount,
      submittedRowsCount: submittedRows.length,
      submittedHeadcount,
    },
    projects: projectRows,
    monthlySeries,
    managementInsights,
    executiveSummary,
  };
}
