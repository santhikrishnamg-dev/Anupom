import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AccAccount,
  AccApBill,
  AccApPayment,
  AccArInvoice,
  AccArReceipt,
  AccArWriteOff,
  AccAssetAccounting,
  AccAssetCategoryMapping,
  AccAssetDepreciationRun,
  AccBalance,
  AccBankAccount,
  AccBankStatement,
  AccBankStatementLine,
  AccBudget,
  AccCheque,
  AccCustomer,
  AccFiscalYear,
  AccJournalVoucher,
  AccPayrollPosting,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  AccSourcePosting,
  AccTaxComputation,
  AccVendorProfile,
  AccWhtRemittance,
  computeAccountBalanceNormal,
  computeApAgeing,
  computeArAgeing,
  computeBudgetVsActual,
  computeEosbLiabilityReport,
  computeGlBookBalance,
  computeLeaveTicketAccrualReport,
  computeOpenPoCommitments,
  fetchAccountingSettings,
  fetchApBills,
  fetchApPayments,
  fetchArCustomers,
  fetchArInvoices,
  fetchArReceipts,
  fetchArWriteOffs,
  fetchAssetAccountingOverlays,
  fetchAssetCategoryMappings,
  fetchBankAccounts,
  fetchBankStatementLines,
  fetchBankStatements,
  fetchBalances,
  fetchBudgets,
  fetchChartOfAccounts,
  fetchCheques,
  fetchDepreciationRuns,
  fetchFiscalYears,
  fetchJournals,
  fetchPayrollPostings,
  fetchPeriods,
  fetchRateSettings,
  fetchSourcePostings,
  fetchTaxComputations,
  fetchVendorProfiles,
  fetchWhtRemittances,
  formatDDMMYYYY,
  formatMonthKeyLabel,
  resolveYtdMonthCount,
} from '../accounting';
import { buildDefaultAccSettings } from '../accounting/accountingSettingsService';
import {
  AttendanceRecord,
  CompanyAsset,
  CompanyDepartment,
  CompanyProfile,
  CompanyProject,
  DailyProgressReportRecord,
  Employee,
  EmployeeCareerHistoryRecord,
  EmployeeDocument,
  EmployeeFileChangeLog,
  FinalSettlementRecord,
  FleetAccidentCase,
  FleetFine,
  FleetFuelEntry,
  FleetMaintenanceRecord,
  FleetPartReplacement,
  FleetServiceRecord,
  InventoryItem,
  ItemIssuanceRecord,
  JobPosting,
  LeaveRequest,
  LeaveSalarySettlement,
  LoanRecord,
  MonthlyPayrollApproval,
  PayrollAdjustmentRecord,
  PerformanceAppraisalRequest,
  PettyCashMonthlyStatement,
  ProjectRevenueRecord,
  PurchaseOrder,
  PurchaseRequest,
  RecruitmentCandidate,
  SeparationRequest,
  Vendor,
  VisaRenewalRequisition,
} from '../../types';
import { calculateEmployeePayrollRecord } from '../../utils/payrollCalculator';
import { withEffectiveProjectForPeriod } from '../../utils/careerHistoryUtils';
import { computeLiveAttritionReport } from '../../utils/dashboardMetricsUtils';
import {
  daysInCalendarMonth,
  escapeHtml,
  getQatarTodayISO,
  roundQAR,
  sanitizeCsvCell,
} from '../../utils/qatarDateMoney';
import { downloadBlobFile, printHtmlViaIframe } from '../../utils/printIframe';
import { buildCompanyHeaderDetails } from '../../components/OfficialLetterHead';

export const REPORT_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

export interface LiveAccountingReportingSnapshot {
  loadedAt: string;
  loadError: string | null;
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
  rateSettings: AccRateSettings | null;
  customers: AccCustomer[];
  arInvoices: AccArInvoice[];
  arReceipts: AccArReceipt[];
  arWriteOffs: AccArWriteOff[];
  vendorProfiles: AccVendorProfile[];
  apBills: AccApBill[];
  apPayments: AccApPayment[];
  bankAccounts: AccBankAccount[];
  bankStatements: AccBankStatement[];
  bankStatementLines: AccBankStatementLine[];
  cheques: AccCheque[];
  assetOverlays: AccAssetAccounting[];
  assetCategoryMappings: AccAssetCategoryMapping[];
  depreciationRuns: AccAssetDepreciationRun[];
  taxComputations: AccTaxComputation[];
  whtRemittances: AccWhtRemittance[];
  budgets: AccBudget[];
  payrollPostings: AccPayrollPosting[];
  sourcePostings: AccSourcePosting[];
}

export interface LiveHRReportingSnapshot {
  company: CompanyProfile;
  employees: Employee[];
  departments: CompanyDepartment[];
  projects: CompanyProject[];
  projectRevenues: ProjectRevenueRecord[];
  dailyProgressReports: DailyProgressReportRecord[];
  documents: EmployeeDocument[];
  leaveRequests: LeaveRequest[];
  leaveSalarySettlements: LeaveSalarySettlement[];
  attendanceRecords: AttendanceRecord[];
  separationRequests: SeparationRequest[];
  finalSettlements: FinalSettlementRecord[];
  loans: LoanRecord[];
  payrollAdjustments: Record<string, PayrollAdjustmentRecord>;
  payrollApprovals: Record<string, MonthlyPayrollApproval>;
  employeeHistory: EmployeeCareerHistoryRecord[];
  employeeChangeLogs: EmployeeFileChangeLog[];
  purchaseRequests: PurchaseRequest[];
  purchaseOrders: PurchaseOrder[];
  vendors: Vendor[];
  inventoryItems: InventoryItem[];
  itemIssuances: ItemIssuanceRecord[];
  assets: CompanyAsset[];
  fleetServiceRecords: FleetServiceRecord[];
  fleetMaintenanceRecords: FleetMaintenanceRecord[];
  fleetPartReplacements: FleetPartReplacement[];
  fleetAccidentCases: FleetAccidentCase[];
  fleetFines: FleetFine[];
  fleetFuelEntries: FleetFuelEntry[];
  recruitmentCandidates: RecruitmentCandidate[];
  jobPostings: JobPosting[];
  appraisalRequests: PerformanceAppraisalRequest[];
  pettyCashStatements: PettyCashMonthlyStatement[];
  visaRequisitions: VisaRenewalRequisition[];
  getExpiringDocuments?: (days: number) => EmployeeDocument[];
}

export function createEmptyAccountingSnapshot(
  tenantId: string = 'anupom_trading',
  settingsOverride?: AccSettings,
  loadError: string | null = null
): LiveAccountingReportingSnapshot {
  return {
    loadedAt: '',
    loadError,
    accounts: [],
    fiscalYears: [],
    periods: [],
    balances: [],
    journals: [],
    settings: settingsOverride || buildDefaultAccSettings(tenantId, 1),
    rateSettings: null,
    customers: [],
    arInvoices: [],
    arReceipts: [],
    arWriteOffs: [],
    vendorProfiles: [],
    apBills: [],
    apPayments: [],
    bankAccounts: [],
    bankStatements: [],
    bankStatementLines: [],
    cheques: [],
    assetOverlays: [],
    assetCategoryMappings: [],
    depreciationRuns: [],
    taxComputations: [],
    whtRemittances: [],
    budgets: [],
    payrollPostings: [],
    sourcePostings: [],
  };
}

async function safeFetch<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

export async function fetchLiveReportingAccountingSnapshot(
  company: CompanyProfile
): Promise<LiveAccountingReportingSnapshot> {
  const tenantId = company?.name?.trim() ? company.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') : 'anupom_trading';
  const defaultSettings = await safeFetch(
    () => fetchAccountingSettings(tenantId, 1),
    buildDefaultAccSettings(tenantId, 1)
  );

  let loadError: string | null = null;
  try {
    const [
      accounts,
      fiscalYears,
      periods,
      balances,
      journals,
      rateSettings,
      customers,
      arInvoices,
      arReceipts,
      arWriteOffs,
      vendorProfiles,
      apBills,
      apPayments,
      bankAccounts,
      bankStatements,
      bankStatementLines,
      cheques,
      assetOverlays,
      assetCategoryMappings,
      depreciationRuns,
      taxComputations,
      whtRemittances,
      budgets,
      payrollPostings,
      sourcePostings,
    ] = await Promise.all([
      safeFetch(() => fetchChartOfAccounts(), []),
      safeFetch(() => fetchFiscalYears(), []),
      safeFetch(() => fetchPeriods(), []),
      safeFetch(() => fetchBalances(), []),
      safeFetch(() => fetchJournals(), []),
      safeFetch(() => fetchRateSettings(), null),
      safeFetch(() => fetchArCustomers(), []),
      safeFetch(() => fetchArInvoices(), []),
      safeFetch(() => fetchArReceipts(), []),
      safeFetch(() => fetchArWriteOffs(), []),
      safeFetch(() => fetchVendorProfiles(), []),
      safeFetch(() => fetchApBills(), []),
      safeFetch(() => fetchApPayments(), []),
      safeFetch(() => fetchBankAccounts(), []),
      safeFetch(() => fetchBankStatements(), []),
      safeFetch(() => fetchBankStatementLines(), []),
      safeFetch(() => fetchCheques(), []),
      safeFetch(() => fetchAssetAccountingOverlays(), []),
      safeFetch(() => fetchAssetCategoryMappings(), []),
      safeFetch(() => fetchDepreciationRuns(), []),
      safeFetch(() => fetchTaxComputations(), []),
      safeFetch(() => fetchWhtRemittances(), []),
      safeFetch(() => fetchBudgets(), []),
      safeFetch(() => fetchPayrollPostings(), []),
      safeFetch(() => fetchSourcePostings(), []),
    ]);

    return {
      loadedAt: new Date().toISOString(),
      loadError,
      accounts,
      fiscalYears,
      periods,
      balances,
      journals,
      settings: defaultSettings,
      rateSettings,
      customers,
      arInvoices,
      arReceipts,
      arWriteOffs,
      vendorProfiles,
      apBills,
      apPayments,
      bankAccounts,
      bankStatements,
      bankStatementLines,
      cheques,
      assetOverlays,
      assetCategoryMappings,
      depreciationRuns,
      taxComputations,
      whtRemittances,
      budgets,
      payrollPostings,
      sourcePostings,
    };
  } catch (err: any) {
    loadError = err?.message || 'Unable to fetch live accounting ledger snapshot.';
    return {
      loadedAt: new Date().toISOString(),
      loadError,
      accounts: [],
      fiscalYears: [],
      periods: [],
      balances: [],
      journals: [],
      settings: defaultSettings,
      rateSettings: null,
      customers: [],
      arInvoices: [],
      arReceipts: [],
      arWriteOffs: [],
      vendorProfiles: [],
      apBills: [],
      apPayments: [],
      bankAccounts: [],
      bankStatements: [],
      bankStatementLines: [],
      cheques: [],
      assetOverlays: [],
      assetCategoryMappings: [],
      depreciationRuns: [],
      taxComputations: [],
      whtRemittances: [],
      budgets: [],
      payrollPostings: [],
      sourcePostings: [],
    };
  }
}

export function normalizeMonthKey(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const isoMatch = s.match(/^(\d{4})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}`;
  const ddmmyyyy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (ddmmyyyy) return `${ddmmyyyy[3]}-${String(Number(ddmmyyyy[2])).padStart(2, '0')}`;
  // "August 2026" or "Aug 2026"
  const parts = s.split(/[\s_-]+/);
  if (parts.length >= 2) {
    const mIdx = REPORT_MONTH_NAMES.findIndex(
      m => m.toLowerCase() === parts[0].toLowerCase() || m.slice(0, 3).toLowerCase() === parts[0].slice(0, 3).toLowerCase()
    );
    const yr = Number(parts[1]);
    if (mIdx >= 0 && Number.isFinite(yr) && yr > 1990) {
      return `${yr}-${String(mIdx + 1).padStart(2, '0')}`;
    }
  }
  return '';
}

export function getPreviousMonthKey(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  let y = Number(yStr) || 2026;
  let m = Number(mStr) || 1;
  m -= 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export function getTrailingMonthKeys(monthKey: string, count: number = 6): string[] {
  const out: string[] = [];
  let cur = monthKey;
  for (let i = 0; i < count; i++) {
    out.unshift(cur);
    cur = getPreviousMonthKey(cur);
  }
  return out;
}

export function monthKeyToNameYear(monthKey: string): { monthName: string; year: number; monthNum: number } {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr) || 2026;
  const monthNum = Math.min(12, Math.max(1, Number(mStr) || 1));
  return {
    monthName: REPORT_MONTH_NAMES[monthNum - 1],
    year,
    monthNum,
  };
}

function matchesScope(val: string | undefined | null, scopeFilter: string): boolean {
  if (!scopeFilter || scopeFilter === 'All') return true;
  const a = String(val || '').trim().toLowerCase();
  const b = scopeFilter.trim().toLowerCase();
  return a === b || a.includes(b) || b.includes(a);
}

export interface MonthlyMisTrendPoint {
  monthKey: string;
  label: string;
  revenueQAR: number;
  directAndOpexQAR: number;
  payrollQAR: number;
  netProfitQAR: number;
  lpoSpendQAR: number;
  fleetCostQAR: number;
}

export interface MonthlyMisDepartmentRow {
  name: string;
  code: string;
  activeHeadcount: number;
  newJoiners: number;
  exits: number;
  overtimeHours: number;
  leaveDays: number;
  monthlyPayrollQAR: number;
  eosbLiabilityQAR: number;
  projectRevenueQAR: number;
  lpoSpendQAR: number;
  consumablesAndFleetQAR: number;
}

export interface MonthlyMisReportData {
  monthKey: string;
  monthLabel: string;
  prevMonthKey: string;
  prevMonthLabel: string;
  scopeFilter: string;
  fiscalYearCode: string;
  glPeriodStatus: string;
  payrollApprovalStatus: string;
  isPayrollLocked: boolean;
  isGlPayrollPosted: boolean;
  accountingLastLoadedAt: string;
  canViewFinancial: boolean;
  financial: {
    monthlyRevenueQAR: number;
    prevMonthRevenueQAR: number;
    monthlyCogsQAR: number;
    monthlyOpexQAR: number;
    monthlyNetProfitQAR: number;
    prevMonthNetProfitQAR: number;
    grossMarginPct: number;
    ytdRevenueQAR: number;
    ytdExpenseQAR: number;
    ytdNetProfitQAR: number;
    cashAndBankQAR: number;
    arOutstandingQAR: number;
    arOverdueQAR: number;
    apOutstandingQAR: number;
    apOverdueQAR: number;
    openPoCommitmentsQAR: number;
    budgetUtilizationPct: number | null;
    budgetAnnualTotalQAR: number;
    budgetActualYtdQAR: number;
    postedVouchersInMonth: number;
    pendingApprovalVouchers: number;
    totalMonthlyTaxWhtQAR: number;
    revenueSourceNote: string;
  };
  hr: {
    totalEmployees: number;
    activeHeadcount: number;
    onLeaveCount: number;
    newJoinersInMonth: number;
    exitsInMonth: number;
    monthlyAttritionPct: number;
    annualizedAttritionPct: number;
    retentionPct: number;
    attendanceLogsCount: number;
    presentLogsCount: number;
    lateLogsCount: number;
    absentLogsCount: number;
    normalOtHours: number;
    specialOtHours: number;
    leaveRequestsInMonth: number;
    approvedLeaveDaysInMonth: number;
    pendingLeavesTotal: number;
    expiredDocsCount: number;
    expiring30DocsCount: number;
    expiring60DocsCount: number;
    complianceHealthPct: number;
    openJobsCount: number;
    activeCandidatesCount: number;
    pendingAppraisalsCount: number;
  };
  payroll: {
    staffPaidCount: number;
    totalBasicQAR: number;
    totalAllowancesQAR: number;
    totalOtPayQAR: number;
    totalLeaveSalaryQAR: number;
    totalGrossQAR: number;
    totalDeductionsQAR: number;
    totalNetWpsQAR: number;
    prevMonthNetWpsQAR: number;
    glPostedAmountQAR: number;
    pendingSifClearingQAR: number;
    totalEosbLiabilityQAR: number;
    eosbGlLiabilityQAR: number;
    monthlyLeaveTicketAccrualQAR: number;
    activeLoansOutstandingQAR: number;
    activeLoansCount: number;
  };
  operations: {
    activeProjectsCount: number;
    totalContractValueQAR: number;
    billedRevenueInMonthQAR: number;
    collectedRevenueInMonthQAR: number;
    dprCountInMonth: number;
    prsInMonthCount: number;
    prsInMonthValueQAR: number;
    posInMonthCount: number;
    posInMonthValueQAR: number;
    pendingProcurementCount: number;
    activeVendorsCount: number;
    inventorySkuCount: number;
    lowStockCount: number;
    inventoryValuationQAR: number;
    issuancesInMonthCount: number;
    issuancesInMonthValueQAR: number;
    fixedAssetsCount: number;
    fixedAssetsGrossValueQAR: number;
    fleetUnitsCount: number;
    fleetInWorkshopCount: number;
    fuelLitresInMonth: number;
    fuelSpendInMonthQAR: number;
    serviceMaintInMonthQAR: number;
    partsSpendInMonthQAR: number;
    finesInMonthCount: number;
    finesInMonthQAR: number;
    openAccidentsCount: number;
    pettyCashClosingBalanceQAR: number;
  };
  trends: MonthlyMisTrendPoint[];
  departmentScorecards: MonthlyMisDepartmentRow[];
}

function summarizeGlMonthFromJournals(params: {
  monthKey: string;
  journals: AccJournalVoucher[];
  accountsById: Map<string, AccAccount>;
  scopeFilter: string;
}): {
  revenue: number;
  cogs: number;
  opex: number;
  financeOtherNet: number;
  voucherCount: number;
} {
  const { monthKey, journals, accountsById, scopeFilter } = params;
  let revenue = 0;
  let cogs = 0;
  let opex = 0;
  let financeOtherNet = 0;
  let voucherCount = 0;

  journals.forEach(j => {
    if (j.status !== 'Posted' || j.journalType === 'Closing') return;
    if (String(j.journalDate || '').slice(0, 7) !== monthKey) return;
    let touched = false;
    (j.lines || []).forEach(line => {
      if (scopeFilter !== 'All') {
        const lineScope = line.department || line.project || line.costCentre || '';
        if (!matchesScope(lineScope, scopeFilter)) return;
      }
      const acc = accountsById.get(line.accountId);
      if (!acc) return;
      touched = true;
      const d = Number(line.debitQAR || 0);
      const c = Number(line.creditQAR || 0);
      if (acc.type === 'Revenue') revenue += c - d;
      else if (acc.type === 'COGS') cogs += d - c;
      else if (acc.type === 'OperatingExpense') opex += d - c;
      else if (acc.type === 'FinanceOther') financeOtherNet += d - c;
    });
    if (touched) voucherCount += 1;
  });

  return {
    revenue: roundQAR(revenue),
    cogs: roundQAR(cogs),
    opex: roundQAR(opex),
    financeOtherNet: roundQAR(financeOtherNet),
    voucherCount,
  };
}

export function buildMonthlyMisReport(params: {
  monthKey: string;
  scopeFilter?: string;
  hr: LiveHRReportingSnapshot;
  acc: LiveAccountingReportingSnapshot;
  canViewFinancial: boolean;
}): MonthlyMisReportData {
  const { monthKey, scopeFilter = 'All', hr, acc, canViewFinancial } = params;
  const prevMonthKey = getPreviousMonthKey(monthKey);
  const { monthName, year } = monthKeyToNameYear(monthKey);
  const prevParsed = monthKeyToNameYear(prevMonthKey);
  const monthEndDay = daysInCalendarMonth(year, monthKeyToNameYear(monthKey).monthNum);
  const asOfDateISO = `${monthKey}-${String(monthEndDay).padStart(2, '0')}`;

  const accountsById = new Map(acc.accounts.map(a => [a.id, a]));
  const monthPeriod = acc.periods.find(p => p.monthKey === monthKey) || null;
  const fy =
    (monthPeriod && acc.fiscalYears.find(f => f.id === monthPeriod.fiscalYearId)) ||
    acc.fiscalYears.find(f => f.startDate.slice(0, 7) <= monthKey && f.endDate.slice(0, 7) >= monthKey) ||
    acc.fiscalYears.find(f => f.status === 'Open') ||
    acc.fiscalYears[0] ||
    null;

  // Scoped employees
  const scopedEmployees = hr.employees.filter(
    e => scopeFilter === 'All' || matchesScope(e.department, scopeFilter) || matchesScope(e.project, scopeFilter)
  );
  const scopedEmpIds = new Set(scopedEmployees.map(e => e.id));

  // Payroll summary helper for any monthKey
  const computePayrollForMonth = (mKey: string) => {
    const { monthName: mName, year: mYear } = monthKeyToNameYear(mKey);
    const approvalKey = `${mName}_${mYear}`;
    const approval = hr.payrollApprovals?.[approvalKey];
    const isLocked = Boolean(approval?.locked || approval?.status === 'Approved by GM');

    let targetEmps: Employee[] = scopedEmployees;
    if (isLocked && approval?.lockedSnapshot?.employeeIds?.length) {
      const empMap = new Map(hr.employees.map(e => [e.id, e]));
      targetEmps = approval.lockedSnapshot.employeeIds
        .map(id => {
          const live = empMap.get(id);
          const meta = approval.lockedSnapshot?.employeeMeta?.[id];
          const snapRow = approval.lockedSnapshot?.rows?.[id];
          if (live) {
            return meta
              ? { ...live, department: meta.department || live.department, project: meta.project ?? live.project }
              : live;
          }
          if (!meta) return null;
          return {
            id,
            empNo: meta.empNo || id,
            name: meta.name || id,
            qid: meta.qid || '',
            qidExpiry: '',
            passportNo: '',
            passportExpiry: '',
            nationality: '',
            doj: meta.doj || '',
            designation: meta.designation || '',
            department: meta.department || '',
            project: meta.project || '',
            category: meta.category || 'Site Workers',
            status: 'Active',
            basicSalary: snapRow?.contractualBasicSalary ?? snapRow?.basicSalary ?? 0,
            housingAllowance: snapRow?.housingAllowance ?? 0,
            foodAllowance: snapRow?.foodAllowance ?? 0,
            transportAllowance: snapRow?.transportAllowance ?? 0,
            otherAllowance: snapRow?.otherAllowance ?? 0,
            otAllowance: snapRow?.fixedOtAllowance ?? 0,
            grossSalary: snapRow?.grossEarnings ?? 0,
            bankName: meta.bankName || '',
            bankShortCode: meta.bankShortCode || '',
            iban: meta.iban || '',
            phone: '',
            email: '',
            visaType: 'Employment',
            visaExpiry: '',
            workPermitExpiry: '',
            sponsor: '',
            maritalStatus: 'Single',
            dependents: 0,
            contractType: 'unlimited',
            probationEndDate: '',
            workLocation: meta.project || 'Head Office',
            role: 'Employee',
          } as Employee;
        })
        .filter((e): e is Employee => Boolean(e))
        .filter(e => scopeFilter === 'All' || matchesScope(e.department, scopeFilter) || matchesScope(e.project, scopeFilter));
    } else {
      targetEmps = scopedEmployees.map(emp =>
        withEffectiveProjectForPeriod(emp, mName, mYear, hr.employeeHistory, hr.employeeChangeLogs, undefined, hr.projects)
      );
    }

    let staffPaidCount = 0;
    let totalBasicQAR = 0;
    let totalAllowancesQAR = 0;
    let totalOtPayQAR = 0;
    let totalLeaveSalaryQAR = 0;
    let totalGrossQAR = 0;
    let totalDeductionsQAR = 0;
    let totalNetWpsQAR = 0;
    const perEmpNet = new Map<string, number>();

    targetEmps.forEach(emp => {
      const calc = calculateEmployeePayrollRecord({
        emp,
        month: mName,
        year: mYear,
        adjustments: hr.payrollAdjustments,
        loans: hr.loans,
        leaveRequests: hr.leaveRequests,
        attendanceRecords: hr.attendanceRecords,
        employeeHistory: hr.employeeHistory,
        approval,
        payrollApprovals: hr.payrollApprovals,
      });
      const adj = calc.adj;
      const basic = adj.contractualBasicSalary ?? adj.basicSalary ?? 0;
      const allow =
        (adj.housingAllowance || 0) +
        (adj.foodAllowance || 0) +
        (adj.transportAllowance || 0) +
        (adj.otherAllowance || 0);
      totalBasicQAR += basic;
      totalAllowancesQAR += allow;
      totalOtPayQAR += adj.otAmount || 0;
      totalLeaveSalaryQAR += adj.leaveSalaryAmount || 0;
      totalGrossQAR += calc.grossPayable;
      totalDeductionsQAR += calc.deductionsTotal;
      totalNetWpsQAR += calc.netPayable;
      if (calc.netPayable > 0) staffPaidCount += 1;
      perEmpNet.set(emp.id, calc.netPayable);
    });

    return {
      approvalStatus: approval?.status || 'Draft / Open',
      isLocked,
      staffPaidCount,
      totalBasicQAR: roundQAR(totalBasicQAR),
      totalAllowancesQAR: roundQAR(totalAllowancesQAR),
      totalOtPayQAR: roundQAR(totalOtPayQAR),
      totalLeaveSalaryQAR: roundQAR(totalLeaveSalaryQAR),
      totalGrossQAR: roundQAR(totalGrossQAR),
      totalDeductionsQAR: roundQAR(totalDeductionsQAR),
      totalNetWpsQAR: roundQAR(totalNetWpsQAR),
      perEmpNet,
    };
  };

  const curPayroll = computePayrollForMonth(monthKey);
  const prevPayroll = computePayrollForMonth(prevMonthKey);

  // Payroll GL postings for monthKey
  const monthPayrollPosting =
    acc.payrollPostings.find(p => p.monthKey === monthKey && p.sourceType === 'PAYROLL_MONTH') || null;
  const isGlPayrollPosted = Boolean(
    monthPayrollPosting ||
      acc.journals.some(
        j =>
          j.status === 'Posted' &&
          (j.sourceType === 'PAYROLL' || j.sourceType === 'Payroll') &&
          String(j.journalDate || '').slice(0, 7) === monthKey
      )
  );
  const clearedPayrollIds = new Set(
    acc.payrollPostings
      .filter(p => p.sourceType === 'PAYROLL_PAYMENT' && p.parentPostingId)
      .map(p => p.parentPostingId!)
  );
  const paidPayrollMonthKeys = new Set(
    acc.payrollPostings
      .filter(p => p.sourceType === 'PAYROLL_PAYMENT' && p.monthKey)
      .map(p => p.monthKey!)
  );
  const pendingSifClearingQAR = acc.payrollPostings
    .filter(
      p =>
        p.sourceType === 'PAYROLL_MONTH' &&
        !clearedPayrollIds.has(p.id) &&
        !(p.monthKey && paidPayrollMonthKeys.has(p.monthKey))
    )
    .reduce((sum, p) => sum + Number(p.amountQAR || 0), 0);

  // EOSB & Leave-Ticket Provision Reports (Qatar Article 54 & Company Policy)
  const eosbReport = computeEosbLiabilityReport({
    employees: scopedEmployees,
    finalSettlements: hr.finalSettlements,
    separationRequests: hr.separationRequests,
    asOfDateISO,
    companyProfile: hr.company,
    accounts: acc.accounts,
    balances: acc.balances,
    journals: acc.journals,
    settings: acc.settings,
  });

  const leaveTicketReport = computeLeaveTicketAccrualReport({
    employees: scopedEmployees,
    finalSettlements: hr.finalSettlements,
    separationRequests: hr.separationRequests,
    asOfDateISO,
    companyProfile: hr.company,
    rateSettings: acc.rateSettings,
  });

  const activeLoans = hr.loans.filter(
    l =>
      l.status === 'Active' &&
      (scopeFilter === 'All' || scopedEmpIds.has(l.employeeId))
  );
  const activeLoansOutstandingQAR = roundQAR(
    activeLoans.reduce((s, l) => s + Number(l.remainingBalance || 0), 0)
  );

  // Financial GL Summary
  const curGl = summarizeGlMonthFromJournals({
    monthKey,
    journals: acc.journals,
    accountsById,
    scopeFilter,
  });
  const prevGl = summarizeGlMonthFromJournals({
    monthKey: prevMonthKey,
    journals: acc.journals,
    accountsById,
    scopeFilter,
  });

  // Project revenues in month (real operational billing fallback/reference)
  const monthProjRevs = hr.projectRevenues.filter(r => {
    const mk = normalizeMonthKey(r.month) || normalizeMonthKey(r.invoiceDate);
    if (mk !== monthKey) return false;
    return scopeFilter === 'All' || matchesScope(r.projectName, scopeFilter) || matchesScope(r.company, scopeFilter);
  });
  const billedProjectRevInMonth = roundQAR(monthProjRevs.reduce((s, r) => s + Number(r.invoiceValue || 0), 0));
  const collectedProjectRevInMonth = roundQAR(monthProjRevs.reduce((s, r) => s + Number(r.amountReceived || 0), 0));

  const effectiveCurRev = curGl.revenue !== 0 ? curGl.revenue : billedProjectRevInMonth;
  const prevMonthProjRev = roundQAR(
    hr.projectRevenues
      .filter(r => {
        const mk = normalizeMonthKey(r.month) || normalizeMonthKey(r.invoiceDate);
        return mk === prevMonthKey && (scopeFilter === 'All' || matchesScope(r.projectName, scopeFilter));
      })
      .reduce((s, r) => s + Number(r.invoiceValue || 0), 0)
  );
  const effectivePrevRev = prevGl.revenue !== 0 ? prevGl.revenue : prevMonthProjRev;

  // Include HR payroll if GL payroll journal isn't posted yet so MIS reflects true cost? No — clearly keep GL actuals OR disclose!
  // Actually: if GL opex/cogs is 0 for unposted month, show GL posted figure + note if unposted, OR if curGl has no payroll posted yet, add curPayroll to management expense estimate cleanly while showing exact numbers. Let's compute pure GL first, and if curGl has zero expenses at all (e.g. payroll not posted to GL yet), reflect GL + unposted payroll estimate cleanly! Even cleaner: use exact GL revenue/expenses when journals exist, and clearly indicate in `revenueSourceNote` whether GL journals or live operational billings were used.
  const monthlyCogsQAR = curGl.cogs;
  const monthlyOpexQAR = curGl.opex;
  const monthlyNetProfitQAR = roundQAR(effectiveCurRev - monthlyCogsQAR - monthlyOpexQAR - curGl.financeOtherNet);
  const prevMonthNetProfitQAR = roundQAR(effectivePrevRev - prevGl.cogs - prevGl.opex - prevGl.financeOtherNet);
  const grossMarginPct = effectiveCurRev > 0 ? roundQAR(((effectiveCurRev - monthlyCogsQAR) / effectiveCurRev) * 100) : 0;

  // YTD through selected monthKey
  const fyStartMonthKey = fy?.startDate.slice(0, 7) || `${year}-01`;
  let ytdRevenueQAR = 0;
  let ytdExpenseQAR = 0;
  acc.journals.forEach(j => {
    if (j.status !== 'Posted' || j.journalType === 'Closing') return;
    const mk = String(j.journalDate || '').slice(0, 7);
    if (mk < fyStartMonthKey || mk > monthKey) return;
    (j.lines || []).forEach(line => {
      if (scopeFilter !== 'All') {
        const lineScope = line.department || line.project || line.costCentre || '';
        if (!matchesScope(lineScope, scopeFilter)) return;
      }
      const account = accountsById.get(line.accountId);
      if (!account) return;
      const d = Number(line.debitQAR || 0);
      const c = Number(line.creditQAR || 0);
      if (account.type === 'Revenue') ytdRevenueQAR += c - d;
      else if (account.type === 'COGS' || account.type === 'OperatingExpense' || account.type === 'FinanceOther') {
        ytdExpenseQAR += d - c;
      }
    });
  });

  // Cash & Bank GL Liquidity
  const activeBankAccounts = acc.bankAccounts.filter(b => b.active);
  const bankCashTotal = activeBankAccounts.reduce((sum, ba) => {
    return sum + computeGlBookBalance({ glAccountId: ba.glAccountId, accounts: acc.accounts, balances: acc.balances, journals: acc.journals });
  }, 0);
  const cashOnHandId = acc.settings.defaultMappings?.cashOnHandAccountId || 'acc_1111';
  const pettyCashId = acc.settings.defaultMappings?.pettyCashAccountId || 'acc_1112';
  const cashOnHandQAR = acc.accounts.some(a => a.id === cashOnHandId)
    ? computeAccountBalanceNormal({ accountId: cashOnHandId, accounts: acc.accounts, balances: acc.balances, journals: acc.journals })
    : 0;
  const pettyCashGlQAR = acc.accounts.some(a => a.id === pettyCashId)
    ? computeAccountBalanceNormal({ accountId: pettyCashId, accounts: acc.accounts, balances: acc.balances, journals: acc.journals })
    : 0;
  const cashAndBankQAR = roundQAR(bankCashTotal + cashOnHandQAR + pettyCashGlQAR);

  // AR & AP Ageing
  const arAgeing = computeArAgeing({
    asOfDate: getQatarTodayISO(),
    customers: acc.customers,
    invoices: acc.arInvoices,
    receipts: acc.arReceipts,
  });
  const apAgeing = computeApAgeing({
    asOfDate: getQatarTodayISO(),
    vendors: hr.vendors,
    profiles: acc.vendorProfiles,
    bills: acc.apBills,
    payments: acc.apPayments,
  });

  const openPoCommitments = computeOpenPoCommitments({
    purchaseOrders: hr.purchaseOrders,
    apBills: acc.apBills,
  });
  const openPoCommitmentsQAR = roundQAR(
    openPoCommitments
      .filter(po => scopeFilter === 'All' || matchesScope(po.department, scopeFilter) || matchesScope(po.project, scopeFilter))
      .reduce((s, po) => s + Number(po.openCommitmentQAR || 0), 0)
  );

  // Approved Budget Utilization
  const approvedBudget =
    (fy && acc.budgets.find(b => b.fiscalYearId === fy.id && b.status === 'Approved')) ||
    acc.budgets.find(b => b.status === 'Approved') ||
    null;
  let budgetUtilizationPct: number | null = null;
  let budgetAnnualTotalQAR = 0;
  let budgetActualYtdQAR = 0;
  if (approvedBudget && fy) {
    const fyPeriodKeys = acc.periods
      .filter(p => p.fiscalYearId === fy.id)
      .map(p => p.monthKey)
      .filter(Boolean)
      .sort();
    const ytdCount = resolveYtdMonthCount(
      fyPeriodKeys.length > 0 ? fyPeriodKeys : approvedBudget.periodMonthKeys || [],
      monthKey
    );
    const activeMonthIndices = Array.from({ length: Math.max(1, ytdCount) }, (_, i) => i);
    const budgetCalc = computeBudgetVsActual({
      budget: approvedBudget,
      accounts: acc.accounts,
      journals: acc.journals,
      poCommitments: openPoCommitments,
      activeMonthIndices,
      groupBy: 'line',
      includeCommitments: true,
    });
    budgetAnnualTotalQAR = roundQAR(budgetCalc.totals.budgetExpense);
    budgetActualYtdQAR = roundQAR(budgetCalc.totals.actualExpense);
    budgetUtilizationPct =
      budgetAnnualTotalQAR > 0 ? roundQAR((budgetActualYtdQAR / budgetAnnualTotalQAR) * 100) : null;
  }

  const postedVouchersInMonth = acc.journals.filter(
    j => j.status === 'Posted' && String(j.journalDate || '').slice(0, 7) === monthKey
  ).length;
  const pendingApprovalVouchers = acc.journals.filter(j => j.status === 'Pending Approval').length;
  const totalMonthlyTaxWhtQAR = roundQAR(
    acc.apPayments
      .filter(p => p.status === 'Posted' && String(p.paymentDate || '').slice(0, 7) === monthKey)
      .reduce((s, p) => s + Number(p.whtAmountQAR || 0), 0)
  );

  // HR Workforce & Compliance
  const activeEmps = scopedEmployees.filter(
    e => e.status === 'Active' || e.status === 'Probation' || e.status === 'On Leave'
  );
  const onLeaveCount = scopedEmployees.filter(e => e.status === 'On Leave').length;
  const newJoinersInMonth = scopedEmployees.filter(e => normalizeMonthKey(e.doj) === monthKey).length;
  const exitsInMonthList = hr.separationRequests.filter(s => {
    const exitMk = normalizeMonthKey(s.actualLastWorkingDay || s.proposedLastWorkingDay || s.noticeDate);
    if (exitMk !== monthKey) return false;
    return scopeFilter === 'All' || matchesScope(s.department, scopeFilter) || matchesScope(s.project, scopeFilter);
  });
  const attritionReport = computeLiveAttritionReport(
    scopedEmployees,
    hr.separationRequests,
    hr.finalSettlements,
    new Date(`${asOfDateISO}T12:00:00Z`)
  );
  const monthlyAttritionPct =
    activeEmps.length > 0 ? roundQAR((exitsInMonthList.length / activeEmps.length) * 100) : 0;

  // Attendance & Leave in monthKey
  const monthAttendance = hr.attendanceRecords.filter(
    a => String(a.date || '').slice(0, 7) === monthKey && (scopeFilter === 'All' || scopedEmpIds.has(a.employeeId))
  );
  const presentLogsCount = monthAttendance.filter(a => a.status === 'Present' || a.status === 'Late').length;
  const lateLogsCount = monthAttendance.filter(a => a.status === 'Late').length;
  const absentLogsCount = monthAttendance.filter(a => a.status === 'Absent').length;
  const normalOtHours = roundQAR(
    monthAttendance.reduce((s, a) => s + Number(a.overtimeHours || 0), 0)
  );
  const specialOtHours = 0;

  const monthLeaves = hr.leaveRequests.filter(l => {
    const startMk = String(l.startDate || '').slice(0, 7);
    const endMk = String(l.endDate || '').slice(0, 7);
    const touches = (startMk <= monthKey && endMk >= monthKey) || startMk === monthKey;
    return touches && (scopeFilter === 'All' || scopedEmpIds.has(l.employeeId) || matchesScope(l.department, scopeFilter));
  });
  const approvedLeaveDaysInMonth = monthLeaves
    .filter(l => l.status === 'Approved')
    .reduce((s, l) => s + Number(l.days || 0), 0);
  const pendingLeavesTotal = hr.leaveRequests.filter(
    l =>
      (l.status === 'Pending' || String(l.status).includes('Pending')) &&
      (scopeFilter === 'All' || scopedEmpIds.has(l.employeeId) || matchesScope(l.department, scopeFilter))
  ).length;

  // Document Compliance
  const scopedDocs = hr.documents.filter(d => {
    if (d.docType !== 'QID' && d.docType !== 'Gate Pass' && d.docType !== 'Passport') return false;
    return scopeFilter === 'All' || matchesScope(d.department, scopeFilter) || scopedEmpIds.has(d.employeeId);
  });
  const expiredDocsCount = scopedDocs.filter(d => d.daysRemaining < 0).length;
  const expiring30DocsCount = scopedDocs.filter(d => d.daysRemaining >= 0 && d.daysRemaining <= 30).length;
  const expiring60DocsCount = scopedDocs.filter(d => d.daysRemaining > 30 && d.daysRemaining <= 60).length;
  const complianceHealthPct =
    scopedDocs.length > 0
      ? roundQAR(((scopedDocs.length - expiredDocsCount) / scopedDocs.length) * 100)
      : 100;

  // Operations: Projects, PRs, LPOs, Inventory, Assets, Fleet
  const scopedProjects = hr.projects.filter(
    p => scopeFilter === 'All' || matchesScope(p.name, scopeFilter) || matchesScope(p.code, scopeFilter)
  );
  const activeProjectsCount = scopedProjects.filter(p => p.status === 'Active').length;
  const totalContractValueQAR = roundQAR(
    scopedProjects.reduce((s, p) => s + Number(p.contractValueQAR || p.budgetQAR || 0), 0)
  );
  const dprCountInMonth = hr.dailyProgressReports.filter(
    d =>
      (normalizeMonthKey(d.month) || normalizeMonthKey(d.createdDate) || normalizeMonthKey(d.lastUpdated)) === monthKey &&
      (scopeFilter === 'All' || matchesScope(d.projectName, scopeFilter))
  ).length;

  const prsInMonth = hr.purchaseRequests.filter(
    pr =>
      String(pr.requestDate || '').slice(0, 7) === monthKey &&
      (scopeFilter === 'All' || matchesScope(pr.department, scopeFilter) || matchesScope(pr.projectName, scopeFilter))
  );
  const posInMonth = hr.purchaseOrders.filter(
    po =>
      normalizeMonthKey(po.date) === monthKey &&
      po.status !== 'Cancelled' &&
      po.status !== 'Rejected' &&
      (scopeFilter === 'All' || matchesScope(po.department, scopeFilter) || matchesScope(po.project, scopeFilter))
  );
  const pendingProcurementCount =
    hr.purchaseRequests.filter(pr => String(pr.status).includes('Pending')).length +
    hr.purchaseOrders.filter(po => String(po.status).includes('Pending')).length;

  const invPriceMap = new Map(hr.inventoryItems.map(i => [i.id, Number(i.unitPriceQAR || 0)]));
  const inventoryValuationQAR = roundQAR(
    hr.inventoryItems.reduce((s, i) => s + Number(i.totalStockValueQAR || i.balanceStock * i.unitPriceQAR || 0), 0)
  );
  const lowStockCount = hr.inventoryItems.filter(i => i.status === 'Low Stock' || i.status === 'Out of Stock').length;
  const issuancesInMonth = hr.itemIssuances.filter(
    iss =>
      String(iss.issueDate || '').slice(0, 7) === monthKey &&
      (scopeFilter === 'All' || matchesScope(iss.department, scopeFilter) || matchesScope(iss.project, scopeFilter))
  );
  const issuancesInMonthValueQAR = roundQAR(
    issuancesInMonth.reduce((s, iss) => s + Number(iss.quantity || 0) * (invPriceMap.get(iss.itemId || '') || 0), 0)
  );

  const scopedAssets = hr.assets.filter(
    a => scopeFilter === 'All' || matchesScope(a.department, scopeFilter) || matchesScope(a.project, scopeFilter)
  );
  const vehicleAssets = scopedAssets.filter(a => String(a.category || '').toLowerCase().includes('vehicle'));
  const fixedAssetsGrossValueQAR = roundQAR(
    scopedAssets.reduce((s, a) => s + Number(a.value ?? a.valueQAR ?? 0), 0)
  );
  const vehicleIdSet = new Set(vehicleAssets.map(v => v.id));

  const fuelInMonth = hr.fleetFuelEntries.filter(
    f => String(f.date || '').slice(0, 7) === monthKey && (scopeFilter === 'All' || vehicleIdSet.has(f.vehicleId))
  );
  const serviceInMonth = hr.fleetServiceRecords.filter(
    srv =>
      String(srv.outDate || srv.scheduledDate || '').slice(0, 7) === monthKey &&
      srv.status !== 'Cancelled' &&
      (scopeFilter === 'All' || vehicleIdSet.has(srv.vehicleId))
  );
  const maintInMonth = hr.fleetMaintenanceRecords.filter(
    m =>
      !m.serviceRecordId &&
      String(m.date || '').slice(0, 7) === monthKey &&
      (scopeFilter === 'All' || vehicleIdSet.has(m.vehicleId))
  );
  const partsInMonth = hr.fleetPartReplacements.filter(
    p => String(p.replacementDate || '').slice(0, 7) === monthKey && (scopeFilter === 'All' || vehicleIdSet.has(p.vehicleId))
  );
  const finesInMonth = hr.fleetFines.filter(
    f => String(f.date || '').slice(0, 7) === monthKey && (scopeFilter === 'All' || vehicleIdSet.has(f.vehicleId))
  );

  const pettyCashClosingBalanceQAR = roundQAR(
    hr.pettyCashStatements
      .filter(p => {
        const mk = `${p.year}-${String(p.month).padStart(2, '0')}`;
        return mk === monthKey && (scopeFilter === 'All' || matchesScope(p.department, scopeFilter));
      })
      .reduce((s, p) => s + Number(p.closingBalance || 0), 0)
  );

  // 6-Month Live Financial & Ops Trend
  const trailingKeys = getTrailingMonthKeys(monthKey, 6);
  const trends: MonthlyMisTrendPoint[] = trailingKeys.map(mk => {
    const glM = summarizeGlMonthFromJournals({
      monthKey: mk,
      journals: acc.journals,
      accountsById,
      scopeFilter,
    });
    const projRevM = hr.projectRevenues
      .filter(r => (normalizeMonthKey(r.month) || normalizeMonthKey(r.invoiceDate)) === mk && (scopeFilter === 'All' || matchesScope(r.projectName, scopeFilter)))
      .reduce((s, r) => s + Number(r.invoiceValue || 0), 0);
    const rev = glM.revenue !== 0 ? glM.revenue : roundQAR(projRevM);
    const expenses = roundQAR(glM.cogs + glM.opex + glM.financeOtherNet);
    const payM = mk === monthKey ? curPayroll.totalNetWpsQAR : mk === prevMonthKey ? prevPayroll.totalNetWpsQAR : computePayrollForMonth(mk).totalNetWpsQAR;
    const lpoM = roundQAR(
      hr.purchaseOrders
        .filter(po => normalizeMonthKey(po.date) === mk && po.status !== 'Cancelled' && po.status !== 'Rejected' && (scopeFilter === 'All' || matchesScope(po.department, scopeFilter) || matchesScope(po.project, scopeFilter)))
        .reduce((s, po) => s + Number(po.totalAmount || 0), 0)
    );
    const fleetM = roundQAR(
      hr.fleetFuelEntries.filter(f => String(f.date || '').slice(0, 7) === mk).reduce((s, f) => s + Number(f.totalQAR || 0), 0) +
        hr.fleetServiceRecords.filter(sr => String(sr.outDate || sr.scheduledDate || '').slice(0, 7) === mk && sr.status !== 'Cancelled').reduce((s, sr) => s + Number(sr.totalCostQAR || 0), 0)
    );
    return {
      monthKey: mk,
      label: formatMonthKeyLabel(mk),
      revenueQAR: rev,
      directAndOpexQAR: expenses,
      payrollQAR: canViewFinancial ? payM : 0,
      netProfitQAR: roundQAR(rev - expenses),
      lpoSpendQAR: lpoM,
      fleetCostQAR: fleetM,
    };
  });

  // Department Scorecards
  const deptNames = Array.from(
    new Set([
      ...hr.departments.map(d => d.name),
      ...scopedEmployees.map(e => e.department).filter(Boolean),
    ])
  ).filter(d => scopeFilter === 'All' || matchesScope(d, scopeFilter));

  const departmentScorecards: MonthlyMisDepartmentRow[] = deptNames.map(dName => {
    const deptObj = hr.departments.find(d => d.name.toLowerCase() === dName.toLowerCase());
    const dEmps = scopedEmployees.filter(e => String(e.department || '').toLowerCase() === dName.toLowerCase());
    const dEmpIds = new Set(dEmps.map(e => e.id));
    const dActive = dEmps.filter(e => e.status === 'Active' || e.status === 'Probation' || e.status === 'On Leave').length;
    const dJoiners = dEmps.filter(e => normalizeMonthKey(e.doj) === monthKey).length;
    const dExits = hr.separationRequests.filter(
      s =>
        normalizeMonthKey(s.actualLastWorkingDay || s.proposedLastWorkingDay || s.noticeDate) === monthKey &&
        String(s.department || '').toLowerCase() === dName.toLowerCase()
    ).length;
    const dAtt = monthAttendance.filter(a => dEmpIds.has(a.employeeId));
    const dOtHours = roundQAR(dAtt.reduce((s, a) => s + Number(a.overtimeHours || 0), 0));
    const dLeaveDays = monthLeaves
      .filter(l => l.status === 'Approved' && (dEmpIds.has(l.employeeId) || String(l.department || '').toLowerCase() === dName.toLowerCase()))
      .reduce((s, l) => s + Number(l.days || 0), 0);
    const dPay = canViewFinancial
      ? roundQAR(dEmps.reduce((s, e) => s + Number(curPayroll.perEmpNet.get(e.id) || 0), 0))
      : 0;
    const dEosb = canViewFinancial
      ? roundQAR(
          eosbReport.rows
            .filter(r => dEmpIds.has(r.employeeId))
            .reduce((s, r) => s + Number(r.totalGratuityQAR || 0), 0)
        )
      : 0;
    const dProjRev = roundQAR(
      monthProjRevs
        .filter(r => matchesScope(r.projectName, dName) || (deptObj?.code && matchesScope(r.projectName, deptObj.code)))
        .reduce((s, r) => s + Number(r.invoiceValue || 0), 0)
    );
    const dLpo = roundQAR(
      posInMonth
        .filter(po => String(po.department || '').toLowerCase() === dName.toLowerCase())
        .reduce((s, po) => s + Number(po.totalAmount || 0), 0)
    );
    const dCons = roundQAR(
      issuancesInMonth
        .filter(iss => String(iss.department || '').toLowerCase() === dName.toLowerCase())
        .reduce((s, iss) => s + Number(iss.quantity || 0) * (invPriceMap.get(iss.itemId || '') || 0), 0)
    );
    return {
      name: dName,
      code: deptObj?.code || dName.slice(0, 6).toUpperCase(),
      activeHeadcount: dActive,
      newJoiners: dJoiners,
      exits: dExits,
      overtimeHours: dOtHours,
      leaveDays: dLeaveDays,
      monthlyPayrollQAR: dPay,
      eosbLiabilityQAR: dEosb,
      projectRevenueQAR: dProjRev,
      lpoSpendQAR: dLpo,
      consumablesAndFleetQAR: dCons,
    };
  });

  return {
    monthKey,
    monthLabel: `${monthName} ${year}`,
    prevMonthKey,
    prevMonthLabel: `${prevParsed.monthName} ${prevParsed.year}`,
    scopeFilter,
    fiscalYearCode: fy?.code || `FY${year}`,
    glPeriodStatus: monthPeriod?.status || 'Open',
    payrollApprovalStatus: curPayroll.approvalStatus,
    isPayrollLocked: curPayroll.isLocked,
    isGlPayrollPosted,
    accountingLastLoadedAt: acc.loadedAt,
    canViewFinancial,
    financial: {
      monthlyRevenueQAR: effectiveCurRev,
      prevMonthRevenueQAR: effectivePrevRev,
      monthlyCogsQAR,
      monthlyOpexQAR,
      monthlyNetProfitQAR,
      prevMonthNetProfitQAR,
      grossMarginPct,
      ytdRevenueQAR: roundQAR(ytdRevenueQAR),
      ytdExpenseQAR: roundQAR(ytdExpenseQAR),
      ytdNetProfitQAR: roundQAR(ytdRevenueQAR - ytdExpenseQAR),
      cashAndBankQAR,
      arOutstandingQAR: roundQAR(arAgeing.totals.totalReceivable),
      arOverdueQAR: roundQAR(
        arAgeing.totals.d1_30 +
          arAgeing.totals.d31_60 +
          arAgeing.totals.d61_90 +
          arAgeing.totals.d91_120 +
          arAgeing.totals.over120
      ),
      apOutstandingQAR: roundQAR(apAgeing.totals.totalPayable),
      apOverdueQAR: roundQAR(
        apAgeing.totals.d1_30 +
          apAgeing.totals.d31_60 +
          apAgeing.totals.d61_90 +
          apAgeing.totals.d91_120 +
          apAgeing.totals.over120
      ),
      openPoCommitmentsQAR,
      budgetUtilizationPct,
      budgetAnnualTotalQAR,
      budgetActualYtdQAR,
      postedVouchersInMonth,
      pendingApprovalVouchers,
      totalMonthlyTaxWhtQAR,
      revenueSourceNote:
        curGl.revenue !== 0
          ? 'Live Posted GL Journals'
          : billedProjectRevInMonth > 0
            ? 'Live Project Revenue Ledger (GL unposted)'
            : 'Live GL (No revenue entries in month)',
    },
    hr: {
      totalEmployees: scopedEmployees.length,
      activeHeadcount: activeEmps.length,
      onLeaveCount,
      newJoinersInMonth,
      exitsInMonth: exitsInMonthList.length,
      monthlyAttritionPct,
      annualizedAttritionPct: attritionReport.attritionRatePct,
      retentionPct: attritionReport.retentionRatePct,
      attendanceLogsCount: monthAttendance.length,
      presentLogsCount,
      lateLogsCount,
      absentLogsCount,
      normalOtHours,
      specialOtHours,
      leaveRequestsInMonth: monthLeaves.length,
      approvedLeaveDaysInMonth,
      pendingLeavesTotal,
      expiredDocsCount,
      expiring30DocsCount,
      expiring60DocsCount,
      complianceHealthPct,
      openJobsCount: hr.jobPostings.filter(j => j.status === 'Active').length,
      activeCandidatesCount: hr.recruitmentCandidates.filter(
        c => !c.isCompleted && c.currentStage !== 'Completed' && (!c.exitStatus || c.exitStatus === 'Active')
      ).length,
      pendingAppraisalsCount: hr.appraisalRequests.filter(
        a => a.status !== 'Released & Completed' && a.status !== 'Rejected'
      ).length,
    },
    payroll: {
      staffPaidCount: curPayroll.staffPaidCount,
      totalBasicQAR: canViewFinancial ? curPayroll.totalBasicQAR : 0,
      totalAllowancesQAR: canViewFinancial ? curPayroll.totalAllowancesQAR : 0,
      totalOtPayQAR: canViewFinancial ? curPayroll.totalOtPayQAR : 0,
      totalLeaveSalaryQAR: canViewFinancial ? curPayroll.totalLeaveSalaryQAR : 0,
      totalGrossQAR: canViewFinancial ? curPayroll.totalGrossQAR : 0,
      totalDeductionsQAR: canViewFinancial ? curPayroll.totalDeductionsQAR : 0,
      totalNetWpsQAR: canViewFinancial ? curPayroll.totalNetWpsQAR : 0,
      prevMonthNetWpsQAR: canViewFinancial ? prevPayroll.totalNetWpsQAR : 0,
      glPostedAmountQAR:
        canViewFinancial && monthPayrollPosting
          ? roundQAR(monthPayrollPosting.grossQAR ?? monthPayrollPosting.amountQAR ?? 0)
          : 0,
      pendingSifClearingQAR: canViewFinancial ? roundQAR(pendingSifClearingQAR) : 0,
      totalEosbLiabilityQAR: canViewFinancial ? eosbReport.totalComputedLiabilityQAR : 0,
      eosbGlLiabilityQAR: canViewFinancial ? eosbReport.glProvisionBalanceQAR : 0,
      monthlyLeaveTicketAccrualQAR: canViewFinancial ? leaveTicketReport.totalMonthlyAccrualQAR : 0,
      activeLoansOutstandingQAR: canViewFinancial ? activeLoansOutstandingQAR : 0,
      activeLoansCount: activeLoans.length,
    },
    operations: {
      activeProjectsCount,
      totalContractValueQAR,
      billedRevenueInMonthQAR: billedProjectRevInMonth,
      collectedRevenueInMonthQAR: collectedProjectRevInMonth,
      dprCountInMonth,
      prsInMonthCount: prsInMonth.length,
      prsInMonthValueQAR: roundQAR(prsInMonth.reduce((s, p) => s + Number(p.totalEstimatedAmount || 0), 0)),
      posInMonthCount: posInMonth.length,
      posInMonthValueQAR: roundQAR(posInMonth.reduce((s, p) => s + Number(p.totalAmount || 0), 0)),
      pendingProcurementCount,
      activeVendorsCount: hr.vendors.length,
      inventorySkuCount: hr.inventoryItems.length,
      lowStockCount,
      inventoryValuationQAR,
      issuancesInMonthCount: issuancesInMonth.length,
      issuancesInMonthValueQAR,
      fixedAssetsCount: scopedAssets.length,
      fixedAssetsGrossValueQAR,
      fleetUnitsCount: vehicleAssets.length,
      fleetInWorkshopCount: vehicleAssets.filter(v => v.status === 'Under Maintenance').length,
      fuelLitresInMonth: roundQAR(fuelInMonth.reduce((s, f) => s + Number(f.litres || 0), 0)),
      fuelSpendInMonthQAR: roundQAR(fuelInMonth.reduce((s, f) => s + Number(f.totalQAR || 0), 0)),
      serviceMaintInMonthQAR: roundQAR(
        serviceInMonth.reduce((s, sr) => s + Number(sr.totalCostQAR || 0), 0) +
          maintInMonth.reduce((s, m) => s + Number(m.costQAR || 0), 0)
      ),
      partsSpendInMonthQAR: roundQAR(partsInMonth.reduce((s, p) => s + Number(p.totalCostQAR || 0), 0)),
      finesInMonthCount: finesInMonth.length,
      finesInMonthQAR: roundQAR(finesInMonth.reduce((s, f) => s + Number(f.amountQAR || 0), 0)),
      openAccidentsCount: hr.fleetAccidentCases.filter(a => a.status !== 'Closed').length,
      pettyCashClosingBalanceQAR,
    },
    trends,
    departmentScorecards,
  };
}

// ============================================================================
// MONTHLY MIS EXCEL, PDF & CORPORATE PRINT EXPORTERS
// ============================================================================

export async function exportMonthlyMisToExcel(
  mis: MonthlyMisReportData,
  company: CompanyProfile
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = company.name || 'Company';
  wb.created = new Date();

  const summarySheet = wb.addWorksheet('Executive MIS');
  summarySheet.columns = [
    { width: 34 },
    { width: 22 },
    { width: 34 },
    { width: 22 },
  ];

  summarySheet.mergeCells('A1:D1');
  const titleCell = summarySheet.getCell('A1');
  titleCell.value = sanitizeCsvCell(`${company.name} — Monthly Management Information System (MIS) Report`);
  titleCell.font = { bold: true, size: 13, color: { argb: 'FF0369A1' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  summarySheet.getRow(1).height = 24;

  summarySheet.mergeCells('A2:D2');
  const subCell = summarySheet.getCell('A2');
  subCell.value = sanitizeCsvCell(`Period: ${mis.monthLabel} | Scope: ${mis.scopeFilter} | FY: ${mis.fiscalYearCode} (${mis.glPeriodStatus}) | Payroll: ${mis.payrollApprovalStatus}`);
  subCell.font = { size: 10, color: { argb: 'FF475569' } };
  subCell.alignment = { horizontal: 'center' };

  const pairs: Array<[string, string | number, string, string | number]> = [
    ['FINANCIAL PERFORMANCE (QAR)', '', 'WORKFORCE & COMPLIANCE', ''],
    ['Monthly Revenue', mis.financial.monthlyRevenueQAR, 'Active Headcount', mis.hr.activeHeadcount],
    ['Direct / COGS Costs', mis.financial.monthlyCogsQAR, 'New Joiners (Month)', mis.hr.newJoinersInMonth],
    ['Operating Expenses', mis.financial.monthlyOpexQAR, 'Separations / Exits (Month)', mis.hr.exitsInMonth],
    ['Monthly Net Profit / (Loss)', mis.financial.monthlyNetProfitQAR, 'Annualized Attrition %', `${mis.hr.annualizedAttritionPct}%`],
    ['Gross Margin %', `${mis.financial.grossMarginPct}%`, 'Overtime Hours (Normal + Special)', roundQAR(mis.hr.normalOtHours + mis.hr.specialOtHours)],
    ['YTD Net Profit', mis.financial.ytdNetProfitQAR, 'Approved Leave Days (Month)', mis.hr.approvedLeaveDaysInMonth],
    ['Cash & Bank Liquidity', mis.financial.cashAndBankQAR, 'Expired QID / Documents', mis.hr.expiredDocsCount],
    ['AR Outstanding (Overdue)', `${mis.financial.arOutstandingQAR} (${mis.financial.arOverdueQAR})`, 'Expiring <=30 Days', mis.hr.expiring30DocsCount],
    ['AP Outstanding (Overdue)', `${mis.financial.apOutstandingQAR} (${mis.financial.apOverdueQAR})`, 'Compliance Health %', `${mis.hr.complianceHealthPct}%`],
    ['PAYROLL & STATUTORY (QAR)', '', 'PROJECTS, PROCUREMENT & FLEET', ''],
    ['Monthly Basic Salaries', mis.canViewFinancial ? mis.payroll.totalBasicQAR : 'Confidential', 'Active Projects', mis.operations.activeProjectsCount],
    ['Monthly Gross Earnings', mis.canViewFinancial ? mis.payroll.totalGrossQAR : 'Confidential', 'Project Revenue Billed (Month)', mis.operations.billedRevenueInMonthQAR],
    ['Net WPS Payout', mis.canViewFinancial ? mis.payroll.totalNetWpsQAR : 'Confidential', 'LPOs Issued (Month QAR)', mis.operations.posInMonthValueQAR],
    ['Statutory EOSB Liability (Art. 54)', mis.canViewFinancial ? mis.payroll.totalEosbLiabilityQAR : 'Confidential', 'Inventory Valuation QAR', mis.operations.inventoryValuationQAR],
    ['Monthly Leave & Ticket Accrual', mis.canViewFinancial ? mis.payroll.monthlyLeaveTicketAccrualQAR : 'Confidential', 'Consumables Issued (Month QAR)', mis.operations.issuancesInMonthValueQAR],
    ['Staff Loans Outstanding', mis.canViewFinancial ? mis.payroll.activeLoansOutstandingQAR : 'Confidential', 'Fleet Operating Spend (Month QAR)', roundQAR(mis.operations.fuelSpendInMonthQAR + mis.operations.serviceMaintInMonthQAR + mis.operations.partsSpendInMonthQAR + mis.operations.finesInMonthQAR)],
  ];

  let r = 4;
  pairs.forEach(p => {
    const row = summarySheet.getRow(r++);
    row.values = p.map(v => (typeof v === 'string' ? sanitizeCsvCell(v) : v));
    const isHeader = p[1] === '' && p[3] === '';
    if (isHeader) {
      row.eachCell(cell => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      });
    } else {
      [2, 4].forEach(colIdx => {
        const c = row.getCell(colIdx);
        if (typeof c.value === 'number') {
          c.numFmt = '#,##0.00';
        }
      });
    }
  });

  // Department Scorecard Sheet
  const deptSheet = wb.addWorksheet('Department MIS');
  deptSheet.addRow([
    'Department',
    'Code',
    'Active Staff',
    'Joiners',
    'Exits',
    'OT Hours',
    'Leave Days',
    ...(mis.canViewFinancial ? ['Monthly Payroll (QAR)', 'EOSB Liability (QAR)'] : []),
    'Project Revenue (QAR)',
    'LPO Spend (QAR)',
    'Consumables Issued (QAR)',
  ]);
  deptSheet.getRow(1).eachCell(c => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  });
  mis.departmentScorecards.forEach(d => {
    deptSheet.addRow([
      sanitizeCsvCell(d.name),
      sanitizeCsvCell(d.code),
      d.activeHeadcount,
      d.newJoiners,
      d.exits,
      d.overtimeHours,
      d.leaveDays,
      ...(mis.canViewFinancial ? [d.monthlyPayrollQAR, d.eosbLiabilityQAR] : []),
      d.projectRevenueQAR,
      d.lpoSpendQAR,
      d.consumablesAndFleetQAR,
    ]);
  });
  deptSheet.columns.forEach(col => {
    col.width = 20;
  });

  // 6-Month Trend Sheet
  const trendSheet = wb.addWorksheet('6M Financial Trend');
  trendSheet.addRow(['Month', 'Revenue (QAR)', 'GL Direct & Opex (QAR)', ...(mis.canViewFinancial ? ['Net Payroll (QAR)'] : []), 'Net Profit (QAR)', 'LPO Spend (QAR)', 'Fleet Spend (QAR)']);
  trendSheet.getRow(1).eachCell(c => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  });
  mis.trends.forEach(t => {
    trendSheet.addRow([
      sanitizeCsvCell(t.label),
      t.revenueQAR,
      t.directAndOpexQAR,
      ...(mis.canViewFinancial ? [t.payrollQAR] : []),
      t.netProfitQAR,
      t.lpoSpendQAR,
      t.fleetCostQAR,
    ]);
  });
  trendSheet.columns.forEach(col => {
    col.width = 20;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlobFile(blob, `MIS_Report_${mis.monthKey}_${(company.name || 'Company').replace(/[^a-zA-Z0-9]/g, '_')}.xlsx`);
}

export function exportMonthlyMisToPdf(
  mis: MonthlyMisReportData,
  company: CompanyProfile
): void {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const hdr = buildCompanyHeaderDetails({
    companyName: company.name,
    companyNameArabic: company.nameArabic,
    companyCrNumber: company.crNumber,
    companyTaxNumber: company.taxNumber,
    companyAddress: company.address,
    companyCity: company.city,
    companyCountry: company.country,
  });

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.setTextColor(3, 105, 161);
  pdf.text(`${hdr.name} — Monthly MIS Report`, 14, 14);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(71, 85, 105);
  pdf.text(
    `Period: ${mis.monthLabel}  |  Scope: ${mis.scopeFilter}  |  Fiscal Year: ${mis.fiscalYearCode} (${mis.glPeriodStatus})  |  Generated: ${formatDDMMYYYY(getQatarTodayISO())}`,
    14,
    20
  );

  autoTable(pdf, {
    startY: 25,
    head: [['Executive Domain', 'Key Metric', 'Value (QAR / Count)', 'Secondary Indicator']],
    body: [
      ['Accounts & GL', 'Monthly Revenue / Net Profit', `${mis.financial.monthlyRevenueQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })} / ${mis.financial.monthlyNetProfitQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, `Gross Margin ${mis.financial.grossMarginPct}% · Cash ${mis.financial.cashAndBankQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}`],
      ['AR / AP & Commitments', 'Receivables / Payables Due', `AR ${mis.financial.arOutstandingQAR.toLocaleString()} · AP ${mis.financial.apOutstandingQAR.toLocaleString()}`, `Open LPO Commitments: QAR ${mis.financial.openPoCommitmentsQAR.toLocaleString()}`],
      ['Human Resources', 'Active Headcount / Attrition', `${mis.hr.activeHeadcount} Staff (${mis.hr.newJoinersInMonth} Joiners, ${mis.hr.exitsInMonth} Exits)`, `Attrition ${mis.hr.annualizedAttritionPct}% · Compliance ${mis.hr.complianceHealthPct}% (${mis.hr.expiredDocsCount} Expired)`],
      ['Payroll & Statutory', 'Net WPS Payout / EOSB Liability', mis.canViewFinancial ? `WPS ${mis.payroll.totalNetWpsQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })} · EOSB ${mis.payroll.totalEosbLiabilityQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : 'Confidential', `Leave/Ticket Accrual: ${mis.canViewFinancial ? `QAR ${mis.payroll.monthlyLeaveTicketAccrualQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : 'Restricted'} · GL: ${mis.isGlPayrollPosted ? 'Posted' : 'Pending'}`],
      ['Projects & Procurement', 'Active Projects / LPOs Issued', `${mis.operations.activeProjectsCount} Projects · ${mis.operations.posInMonthCount} LPOs`, `PR Value QAR ${mis.operations.prsInMonthValueQAR.toLocaleString()} · LPO QAR ${mis.operations.posInMonthValueQAR.toLocaleString()}`],
      ['Inventory & Fleet', 'Stock Valuation / Fleet Spend', `Stock QAR ${mis.operations.inventoryValuationQAR.toLocaleString()} · ${mis.operations.fleetUnitsCount} Vehicles`, `Fuel QAR ${mis.operations.fuelSpendInMonthQAR.toLocaleString()} · Service/Parts QAR ${(mis.operations.serviceMaintInMonthQAR + mis.operations.partsSpendInMonthQAR).toLocaleString()}`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
  });

  const afterSummaryY = (pdf as any).lastAutoTable?.finalY ? (pdf as any).lastAutoTable.finalY + 8 : 95;
  autoTable(pdf, {
    startY: afterSummaryY,
    head: [[
      'Department',
      'Staff',
      'Joiners',
      'Exits',
      'OT Hrs',
      ...(mis.canViewFinancial ? ['Payroll (QAR)', 'EOSB (QAR)'] : []),
      'Proj. Rev (QAR)',
      'LPOs (QAR)',
    ]],
    body: mis.departmentScorecards.map(d => [
      d.name,
      d.activeHeadcount,
      d.newJoiners,
      d.exits,
      d.overtimeHours,
      ...(mis.canViewFinancial ? [d.monthlyPayrollQAR.toFixed(2), d.eosbLiabilityQAR.toFixed(2)] : []),
      d.projectRevenueQAR.toFixed(2),
      d.lpoSpendQAR.toFixed(2),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [3, 105, 161], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 7.5 },
  });

  pdf.save(`MIS_Report_${mis.monthKey}_${(company.name || 'Company').replace(/[^a-zA-Z0-9]/g, '_')}.pdf`);
}

export function printMonthlyMisReport(
  mis: MonthlyMisReportData,
  company: CompanyProfile
): void {
  const hdr = buildCompanyHeaderDetails({
    companyName: company.name,
    companyNameArabic: company.nameArabic,
    companyCrNumber: company.crNumber,
    companyTaxNumber: company.taxNumber,
    companyAddress: company.address,
    companyCity: company.city,
    companyCountry: company.country,
  });

  const deptRowsHtml = mis.departmentScorecards
    .map(
      d => `
      <tr>
        <td><strong>${escapeHtml(d.name)}</strong> <span style="color:#64748b">(${escapeHtml(d.code)})</span></td>
        <td style="text-align:right">${d.activeHeadcount}</td>
        <td style="text-align:right">${d.newJoiners}</td>
        <td style="text-align:right">${d.exits}</td>
        <td style="text-align:right">${d.overtimeHours.toFixed(1)}</td>
        ${
          mis.canViewFinancial
            ? `<td style="text-align:right;font-family:monospace">${d.monthlyPayrollQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
               <td style="text-align:right;font-family:monospace">${d.eosbLiabilityQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>`
            : ''
        }
        <td style="text-align:right;font-family:monospace">${d.projectRevenueQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
        <td style="text-align:right;font-family:monospace">${d.lpoSpendQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
      </tr>
    `
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Monthly MIS Report - ${escapeHtml(mis.monthLabel)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: Arial, "Segoe UI", sans-serif; color: #0f172a; margin: 0; font-size: 10px; }
    .hdr { border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: flex-end; }
    .title { font-size: 15px; font-weight: 800; color: #0369a1; }
    .sub { font-size: 9px; color: #475569; margin-top: 2px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
    .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; background: #f8fafc; }
    .box h4 { margin: 0 0 6px 0; font-size: 9px; text-transform: uppercase; color: #0369a1; border-bottom: 1px solid #e2e8f0; padding-bottom: 3px; }
    .kv { display: flex; justify-content: space-between; padding: 2px 0; font-size: 9px; }
    .kv span:last-child { font-family: monospace; font-weight: 700; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th { background: #0f172a; color: #fff; padding: 5px 6px; font-size: 8.5px; text-align: left; }
    td { padding: 4px 6px; border-bottom: 1px solid #e2e8f0; font-size: 8.5px; }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <div class="title">${escapeHtml(hdr.name)} — Monthly MIS Executive Report</div>
      <div class="sub">${escapeHtml(hdr.crAndAddressLine)} | Period: <strong>${escapeHtml(mis.monthLabel)}</strong> | Scope: <strong>${escapeHtml(mis.scopeFilter)}</strong></div>
    </div>
    <div style="text-align:right; font-size:9px; color:#475569;">
      <div>FY: <strong>${escapeHtml(mis.fiscalYearCode)}</strong> (${escapeHtml(mis.glPeriodStatus)})</div>
      <div>Payroll: <strong>${escapeHtml(mis.payrollApprovalStatus)}</strong> · GL Sync: <strong>${mis.isGlPayrollPosted ? 'Posted' : 'Pending'}</strong></div>
    </div>
  </div>
  <div class="grid">
    <div class="box">
      <h4>Accounts &amp; Financial GL</h4>
      <div class="kv"><span>Monthly Revenue</span><span>QAR ${mis.financial.monthlyRevenueQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
      <div class="kv"><span>COGS + OpEx</span><span>QAR ${(mis.financial.monthlyCogsQAR + mis.financial.monthlyOpexQAR).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
      <div class="kv"><span>Monthly Net Profit</span><span>QAR ${mis.financial.monthlyNetProfitQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
      <div class="kv"><span>Cash &amp; Bank</span><span>QAR ${mis.financial.cashAndBankQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
      <div class="kv"><span>AR / AP Due</span><span>${Math.round(mis.financial.arOutstandingQAR).toLocaleString()} / ${Math.round(mis.financial.apOutstandingQAR).toLocaleString()}</span></div>
    </div>
    <div class="box">
      <h4>Workforce &amp; Compliance</h4>
      <div class="kv"><span>Active Headcount</span><span>${mis.hr.activeHeadcount}</span></div>
      <div class="kv"><span>Joiners / Exits</span><span>+${mis.hr.newJoinersInMonth} / -${mis.hr.exitsInMonth}</span></div>
      <div class="kv"><span>Attrition Rate</span><span>${mis.hr.annualizedAttritionPct.toFixed(2)}%</span></div>
      <div class="kv"><span>OT Hours (Month)</span><span>${(mis.hr.normalOtHours + mis.hr.specialOtHours).toFixed(1)} hrs</span></div>
      <div class="kv"><span>Expired / 30d Docs</span><span>${mis.hr.expiredDocsCount} / ${mis.hr.expiring30DocsCount}</span></div>
    </div>
    <div class="box">
      <h4>Payroll &amp; Provisions (Law 14)</h4>
      <div class="kv"><span>Net WPS Payout</span><span>${mis.canViewFinancial ? `QAR ${mis.payroll.totalNetWpsQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : 'Confidential'}</span></div>
      <div class="kv"><span>Gross Payroll</span><span>${mis.canViewFinancial ? `QAR ${mis.payroll.totalGrossQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : 'Confidential'}</span></div>
      <div class="kv"><span>EOSB Liability</span><span>${mis.canViewFinancial ? `QAR ${mis.payroll.totalEosbLiabilityQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : 'Confidential'}</span></div>
      <div class="kv"><span>Leave/Ticket Accrual</span><span>${mis.canViewFinancial ? `QAR ${mis.payroll.monthlyLeaveTicketAccrualQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : 'Confidential'}</span></div>
      <div class="kv"><span>Staff Loans Due</span><span>${mis.canViewFinancial ? `QAR ${mis.payroll.activeLoansOutstandingQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : 'Confidential'}</span></div>
    </div>
    <div class="box">
      <h4>Projects, Procurement &amp; Fleet</h4>
      <div class="kv"><span>Active Projects</span><span>${mis.operations.activeProjectsCount} (QAR ${Math.round(mis.operations.totalContractValueQAR).toLocaleString()})</span></div>
      <div class="kv"><span>LPOs Issued (Month)</span><span>${mis.operations.posInMonthCount} (QAR ${mis.operations.posInMonthValueQAR.toLocaleString()})</span></div>
      <div class="kv"><span>Stock Valuation</span><span>QAR ${mis.operations.inventoryValuationQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
      <div class="kv"><span>Fleet Fuel (Month)</span><span>${mis.operations.fuelLitresInMonth.toFixed(0)} L (QAR ${mis.operations.fuelSpendInMonthQAR.toLocaleString()})</span></div>
      <div class="kv"><span>Fleet Maint &amp; Parts</span><span>QAR ${(mis.operations.serviceMaintInMonthQAR + mis.operations.partsSpendInMonthQAR).toLocaleString()}</span></div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Department</th>
        <th style="text-align:right">Staff</th>
        <th style="text-align:right">Joiners</th>
        <th style="text-align:right">Exits</th>
        <th style="text-align:right">OT Hrs</th>
        ${mis.canViewFinancial ? '<th style="text-align:right">Net Payroll (QAR)</th><th style="text-align:right">EOSB Liability (QAR)</th>' : ''}
        <th style="text-align:right">Project Revenue (QAR)</th>
        <th style="text-align:right">LPO Spend (QAR)</th>
      </tr>
    </thead>
    <tbody>${deptRowsHtml}</tbody>
  </table>
</body>
</html>`;

  printHtmlViaIframe(html);
}
