import React, { useCallback, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Calendar,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  DollarSign,
  FileSpreadsheet,
  FileText,
  Filter,
  Lock,
  Play,
  Printer,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  UserMinus,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useHR } from '../../context/HRContext';
import type { AccBudget } from '../../services/accounting/accountingTypes';
import {
  formatMonthKeyLabel,
  getMonthKeyNow,
  ManpowerVarianceReportResult,
} from '../../services/reports/manpowerVarianceService';
import {
  buildHrmisExecutiveMisReport,
  formatCompactQAR,
  formatExactQAR,
  HrmisExecutiveMisReport,
  HrmisReportType,
} from '../../services/reports/hrmisExecutiveMisService';
import {
  exportHrmisExecutiveExcelAllSheets,
  exportHrmisExecutivePdf,
} from '../../services/reports/hrmisExecutiveExportService';

export interface HrmisExecutiveManpowerReportTabProps {
  accBudgets?: AccBudget[];
}

const REPORT_TYPES: HrmisReportType[] = [
  'Executive Full MIS Review',
  'Project Manpower Variance',
  'Payroll & Budget Review',
  'Workforce & Qatarization Brief',
];

function formatBoardTimestamp(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 16);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Qatar',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

function formatAxisCompactQAR(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(0)}K`;
  return `${sign}${Math.round(abs)}`;
}

export const HrmisExecutiveManpowerReportTab: React.FC<HrmisExecutiveManpowerReportTabProps> = ({
  accBudgets = [],
}) => {
  const {
    company,
    departments = [],
    projects = [],
    manpowerPlans = [],
    manpowerPeriodLocks = [],
    employees = [],
    employeeHistory = [],
    employeeChangeLogs = [],
    payrollAdjustments = {},
    payrollApprovals = {},
    loans = [],
    leaveRequests = [],
    attendanceRecords = [],
    separationRequests = [],
    finalSettlements = [],
    currentRole,
    currentUser,
    canViewSalary,
  } = useHR();

  const canSeeFinancials = canViewSalary(currentRole, currentUser);

  // Top Control Bar State (does NOT auto-generate on mount per on-demand requirement)
  const [reportType, setReportType] = useState<HrmisReportType>('Executive Full MIS Review');
  const [fromMonth, setFromMonth] = useState<string>(() => getMonthKeyNow());
  const [toMonth, setToMonth] = useState<string>(() => getMonthKeyNow());
  const [scopeKey, setScopeKey] = useState<string>('ALL');

  const [report, setReport] = useState<HrmisExecutiveMisReport | null>(null);
  const [hasGenerated, setHasGenerated] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isExportingExcel, setIsExportingExcel] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(null);
  const [showDetailedTable, setShowDetailedTable] = useState<boolean>(false);

  const uniqueDepartments = useMemo(() => {
    const names = new Set<string>();
    departments.forEach(d => {
      if (d.name?.trim()) names.add(d.name.trim());
    });
    employees.forEach(e => {
      if (e.department?.trim()) names.add(e.department.trim());
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [departments, employees]);

  const handleGenerateReport = useCallback(async () => {
    setIsGenerating(true);

    const effectiveTo = toMonth >= fromMonth ? toMonth : fromMonth;
    const scopeProjId = scopeKey.startsWith('proj:') ? scopeKey.slice(5) : undefined;
    const isDeptScope = scopeKey.startsWith('dept:');
    let serverVariance: ManpowerVarianceReportResult | undefined;
    let syncedTimestamp = new Date().toISOString();

    try {
      // Push latest Manpower Planning & query server variance API when online and not department-only
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        await fetch('/api/v1/manpower-planning/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projects, manpowerPlans, manpowerPeriodLocks }),
        }).catch(() => {});

        syncedTimestamp = new Date().toISOString();

        if (!isDeptScope) {
          const params = new URLSearchParams({ from: fromMonth, to: effectiveTo });
          if (scopeProjId) params.set('project_id', scopeProjId);
          const res = await fetch(`/api/v1/reports/hrmis/manpower-variance?${params.toString()}`);
          if (res.ok) {
            const json = (await res.json()) as ManpowerVarianceReportResult;
            if (json?.totals && Array.isArray(json.projects)) {
              // Verify counts match local state in case server store didn't have latest browser employees
              const approvedLocalCount = manpowerPlans.filter(
                p =>
                  p.status === 'Approved' &&
                  p.monthKey >= fromMonth &&
                  p.monthKey <= effectiveTo &&
                  (!scopeProjId || p.projectId === scopeProjId)
              ).reduce((s, p) => s + Number(p.requiredHeadcount || 0), 0);

              if (
                json.totals.required_headcount === approvedLocalCount &&
                (json.projects.length > 0 || projects.length === 0)
              ) {
                serverVariance = json;
              }
            }
          }
        }
      }
    } catch {
      // Graceful fallback to deterministic client computation
    }

    // Brief micro-delay so the executive skeleton state renders crisply during heavy aggregation
    await new Promise(resolve => setTimeout(resolve, 180));

    const built = buildHrmisExecutiveMisReport({
      reportType,
      fromMonth,
      toMonth: effectiveTo,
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
      accBudgets,
      includeFinancials: canSeeFinancials,
      precomputedVariance: serverVariance,
      lastSyncedWithManpowerAt: syncedTimestamp,
    });

    setLastSyncedAt(syncedTimestamp);
    setReport(built);
    setHasGenerated(true);
    setIsGenerating(false);
  }, [
    reportType,
    fromMonth,
    toMonth,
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
    accBudgets,
    canSeeFinancials,
  ]);

  const handleExportPdf = () => {
    if (!report) return;
    exportHrmisExecutivePdf({
      report,
      companyName: company.name,
      generatedByName: currentUser?.name || currentRole || 'Authorized Executive',
    });
  };

  const handleExportExcel = async () => {
    if (!report || isExportingExcel) return;
    setIsExportingExcel(true);
    try {
      await exportHrmisExecutiveExcelAllSheets({
        report,
        companyName: company.name,
        generatedByName: currentUser?.name || currentRole || 'Authorized Executive',
      });
    } finally {
      setIsExportingExcel(false);
    }
  };

  const showManpowerSection =
    reportType === 'Executive Full MIS Review' || reportType === 'Project Manpower Variance';
  const showPayrollSection =
    reportType === 'Executive Full MIS Review' || reportType === 'Payroll & Budget Review';
  const showYtdSection =
    reportType === 'Executive Full MIS Review' || reportType === 'Payroll & Budget Review';

  return (
    <div className="bg-[#F8FAFC] text-slate-900 rounded-2xl border border-slate-200/90 p-5 sm:p-6 space-y-5 shadow-sm print:shadow-none print:border-0">
      {/* Breadcrumb + Executive Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 mb-1"
          >
            <span>Reports</span>
            <span>&gt;</span>
            <span className="text-slate-800 font-semibold">HRMIS Executive Management Report</span>
          </nav>
          <h2 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight">
            HRMIS Executive Management Report (QAR)
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Monthly Comprehensive HR Management Information System (MIS) Board View
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
          <div className="text-right mr-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700">
              <span
                className={`w-2 h-2 rounded-full ${
                  hasGenerated && report ? 'bg-emerald-500' : 'bg-slate-400'
                }`}
              />
              <span>
                {hasGenerated && report
                  ? `Report Generated: ${formatBoardTimestamp(report.generatedAt)}`
                  : 'Status: Ready to Generate'}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {lastSyncedAt
                ? `Last synced with Manpower Planning: ${formatBoardTimestamp(lastSyncedAt)}`
                : 'Auto-wired to Human Resources > Manpower Planning'}
            </div>
          </div>
        </div>
      </div>

      {/* Top Control Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3 items-end">
          {/* Report Type */}
          <div className="xl:col-span-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Report Type
            </label>
            <select
              value={reportType}
              onChange={e => setReportType(e.target.value as HrmisReportType)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500"
            >
              {REPORT_TYPES.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* Period From */}
          <div className="xl:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Period From
            </label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
              <input
                type="month"
                value={fromMonth}
                onChange={e => setFromMonth(e.target.value || getMonthKeyNow())}
                className="w-full bg-white border border-slate-300 rounded-lg pl-8 pr-2.5 py-2 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500"
              />
            </div>
          </div>

          {/* Period To */}
          <div className="xl:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Period To
            </label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
              <input
                type="month"
                value={toMonth}
                onChange={e => setToMonth(e.target.value || getMonthKeyNow())}
                className="w-full bg-white border border-slate-300 rounded-lg pl-8 pr-2.5 py-2 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500"
              />
            </div>
          </div>

          {/* Dept / Project Filter */}
          <div className="xl:col-span-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Department / Project Scope
            </label>
            <div className="relative">
              <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
              <select
                value={scopeKey}
                onChange={e => setScopeKey(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg pl-8 pr-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500"
              >
                <option value="ALL">All Projects &amp; Departments</option>
                {projects.length > 0 && (
                  <optgroup label="Manpower Planning Projects">
                    {projects.map(p => (
                      <option key={p.id} value={`proj:${p.id}`}>
                        [{p.code}] {p.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {uniqueDepartments.length > 0 && (
                  <optgroup label="Departments">
                    {uniqueDepartments.map(dept => (
                      <option key={dept} value={`dept:${dept}`}>
                        Dept: {dept}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          </div>

          {/* Primary Generate Action */}
          <div className="xl:col-span-2">
            <button
              type="button"
              onClick={handleGenerateReport}
              disabled={isGenerating}
              className="w-full px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating...</span>
                </>
              ) : hasGenerated ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Regenerate Report</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Generate Report</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Export Action Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="text-[11px] text-slate-500 flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              Automatically ingests <strong className="text-slate-700">Approved</strong> Manpower
              Planning budgets, Employee Directory allocations, and Payroll QAR ledgers.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={!report || isGenerating}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-45 border border-slate-300 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-rose-600" />
              <span>Export PDF</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={!report || isGenerating || isExportingExcel}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-45 border border-slate-300 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>{isExportingExcel ? 'Exporting...' : 'Export Excel (All Sheets)'}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              disabled={!report || isGenerating}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-45 border border-slate-300 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer print:hidden"
            >
              <Printer className="w-3.5 h-3.5 text-slate-600" />
              <span>Print</span>
            </button>
          </div>
        </div>
      </div>

      {/* STATE 1: Clean Empty State before First Generation */}
      {!hasGenerated && !isGenerating && (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center max-w-3xl mx-auto my-4">
          <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 text-[#0F172A] flex items-center justify-center mx-auto mb-4">
            <BarChart3 className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[#0F172A]">
            HRMIS Executive Management Report Ready to Compile
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 mt-1.5 max-w-xl mx-auto leading-relaxed">
            Configure your <strong className="text-slate-800">Report Type</strong>,{' '}
            <strong className="text-slate-800">Period Range</strong>, and{' '}
            <strong className="text-slate-800">Department / Project Scope</strong> above, then click{' '}
            <strong className="text-[#0F172A]">Generate Report</strong> to automatically ingest
            Approved Manpower Planning budgets, active allocations, payroll components, and QAR variance metrics.
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleGenerateReport}
              className="px-5 py-2.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-sm transition cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Generate Report</span>
            </button>
          </div>
          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-[11px] text-slate-500">
            <span>{projects.length} Manpower Projects Connected</span>
            <span>
              {manpowerPlans.filter(p => p.status === 'Approved').length} Approved Plan Rows
            </span>
            <span>{employees.length} Employee Directory Records</span>
          </div>
        </div>
      )}

      {/* STATE 2: Clean Skeleton Loader during Generation */}
      {isGenerating && (
        <div className="space-y-4 animate-pulse" aria-label="Generating HRMIS Executive Report">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
              >
                <div className="h-3 w-28 bg-slate-200 rounded" />
                <div className="h-7 w-24 bg-slate-200 rounded" />
                <div className="h-2.5 w-36 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="bg-white border border-slate-200 rounded-xl p-5 h-72 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="h-4 w-56 bg-slate-200 rounded" />
                  <div className="h-3 w-72 bg-slate-100 rounded" />
                </div>
                <div className="h-44 w-full bg-slate-100 rounded-lg" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* STATE 3: Generated Board Report */}
      {hasGenerated && !isGenerating && report && (
        <div className="space-y-5">
          {/* Unapproved Governance Advisory */}
          {(report.varianceReport.unapprovedSummary.draftHeadcount > 0 ||
            report.varianceReport.unapprovedSummary.submittedHeadcount > 0) && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Manpower Governance Notice:</strong>{' '}
                {report.varianceReport.unapprovedSummary.submittedHeadcount} Submitted and{' '}
                {report.varianceReport.unapprovedSummary.draftHeadcount} Draft headcount units in{' '}
                <em>HR &gt; Manpower Planning</em> are excluded until Approved.
              </span>
            </div>
          )}

          {/* SECTION 1: Top KPI Row (5 cards) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
            {/* KPI 1: Total Active Headcount */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Active Headcount
                </span>
                <Users className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <div className="mt-2.5 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-[#0F172A] tabular-nums">
                  {report.kpis.totalActiveHeadcount.toLocaleString('en-US')}
                </span>
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    report.kpis.headcountChangeVsPrevHalfPct >= 0
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                  }`}
                >
                  {report.kpis.headcountChangeVsPrevHalfPct >= 0 ? '+' : ''}
                  {report.kpis.headcountChangeVsPrevHalfPct.toFixed(1)}% vs. prev. half
                </span>
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-600 flex items-center justify-between">
                <span>Open Positions</span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  {report.kpis.openPositionsCount}
                </span>
              </div>
            </div>

            {/* KPI 2: Monthly Payroll Cost (QAR) */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Monthly Payroll Cost
                </span>
                {canSeeFinancials ? (
                  <DollarSign className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                )}
              </div>
              <div className="mt-2.5 flex items-baseline gap-2 flex-wrap">
                <span
                  className="text-2xl font-bold text-[#0F172A] tabular-nums cursor-help"
                  title={
                    canSeeFinancials
                      ? `Exact Monthly Payroll: ${formatExactQAR(report.kpis.monthlyPayrollCostQAR)}`
                      : 'Confidential Salary Data'
                  }
                >
                  {canSeeFinancials
                    ? formatCompactQAR(report.kpis.monthlyPayrollCostQAR)
                    : 'Confidential'}
                </span>
                {canSeeFinancials && report.kpis.monthlyPayrollVsBudgetPct !== null && (
                  <span
                    className={`text-xs font-semibold tabular-nums ${
                      report.kpis.monthlyPayrollVsBudgetPct <= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {report.kpis.monthlyPayrollVsBudgetPct > 0 ? '+' : ''}
                    {report.kpis.monthlyPayrollVsBudgetPct.toFixed(1)}% vs. budget
                  </span>
                )}
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-600 flex items-center justify-between">
                <span>YTD Cumulative</span>
                <span
                  className="font-semibold text-slate-800 tabular-nums cursor-help"
                  title={
                    canSeeFinancials
                      ? `Exact YTD Payroll: ${formatExactQAR(report.kpis.ytdPayrollCostQAR)}`
                      : 'Confidential'
                  }
                >
                  {canSeeFinancials ? formatCompactQAR(report.kpis.ytdPayrollCostQAR) : 'Restricted'}
                </span>
              </div>
            </div>

            {/* KPI 3: YTD Budget Variance (QAR) */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  YTD Budget Variance
                </span>
                {(report.kpis.ytdBudgetVarianceQAR ?? 0) <= 0 ? (
                  <TrendingDown className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <TrendingUp className="w-4 h-4 text-rose-600 shrink-0" />
                )}
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
                <span
                  className={`text-2xl font-bold tabular-nums cursor-help ${
                    !canSeeFinancials
                      ? 'text-slate-400'
                      : (report.kpis.ytdBudgetVarianceQAR ?? 0) <= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                  }`}
                  title={
                    canSeeFinancials
                      ? `Exact Variance: ${formatExactQAR(report.kpis.ytdBudgetVarianceQAR)} (Actual ${formatExactQAR(report.ytdVarianceSeries.ytdActualQAR)} vs Budget ${formatExactQAR(report.ytdVarianceSeries.ytdBudgetQAR)})`
                      : 'Confidential'
                  }
                >
                  {canSeeFinancials
                    ? `${(report.kpis.ytdBudgetVarianceQAR ?? 0) > 0 ? '+' : ''}${formatCompactQAR(
                        report.kpis.ytdBudgetVarianceQAR
                      )}`
                    : 'Confidential'}
                </span>
                {canSeeFinancials && report.kpis.ytdBudgetVariancePct !== null && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                      report.kpis.ytdBudgetVariancePct <= 0
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                    }`}
                  >
                    {Math.abs(report.kpis.ytdBudgetVariancePct).toFixed(1)}%{' '}
                    {report.kpis.ytdBudgetVariancePct <= 0 ? 'Under' : 'Over'}
                  </span>
                )}
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-600 flex items-center justify-between">
                <span>YTD Budget Baseline</span>
                <span
                  className="font-semibold text-slate-800 tabular-nums cursor-help"
                  title={
                    canSeeFinancials
                      ? `Exact YTD Budget: ${formatExactQAR(report.kpis.ytdBudgetQAR)}`
                      : 'Restricted'
                  }
                >
                  {canSeeFinancials ? formatCompactQAR(report.kpis.ytdBudgetQAR) : 'Restricted'}
                </span>
              </div>
            </div>

            {/* KPI 4: Project Manpower Fulfillment */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Manpower Fulfillment
                </span>
                <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
              </div>
              <div className="mt-2.5 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-[#0F172A] tabular-nums">
                  {report.kpis.fulfillmentPct.toFixed(1)}%
                </span>
                <span className="text-xs font-medium text-slate-500">of approved plan</span>
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-600 flex items-center justify-between gap-1 tabular-nums">
                <span>
                  Req: <strong className="text-slate-800">{report.kpis.requiredHeadcount}</strong>
                </span>
                <span>
                  Act: <strong className="text-slate-800">{report.kpis.actualHeadcount}</strong>
                </span>
                <span>
                  Deficit:{' '}
                  <strong
                    className={
                      report.kpis.deficitHeadcount > 0 ? 'text-rose-700' : 'text-emerald-700'
                    }
                  >
                    {report.kpis.deficitHeadcount}
                  </strong>
                </span>
              </div>
            </div>

            {/* KPI 5: Turnover & Attrition */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Turnover &amp; Attrition
                </span>
                <UserMinus className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <div className="mt-2.5 flex items-baseline gap-2">
                <span
                  className={`text-2xl font-bold tabular-nums ${
                    report.kpis.turnoverAttritionPct <= report.kpis.attritionTargetPct
                      ? 'text-[#0F172A]'
                      : 'text-amber-700'
                  }`}
                >
                  {report.kpis.turnoverAttritionPct.toFixed(1)}%
                </span>
                <span className="text-xs text-slate-500">
                  Target &le; {report.kpis.attritionTargetPct.toFixed(1)}%
                </span>
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-600 flex items-center justify-between tabular-nums">
                <span>Regulated Voluntary</span>
                <span className="font-semibold text-slate-800">
                  {report.kpis.voluntaryAttritionPct.toFixed(1)}% ({report.kpis.voluntaryExitsCount}{' '}
                  exits)
                </span>
              </div>
            </div>
          </div>

          {/* SECTION 2: Middle Row (2 cards side by side) */}
          {(showManpowerSection || showPayrollSection) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Left Card: Project Manpower Report: Actual vs Required Staffing */}
              {showManpowerSection && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                  <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                    <div>
                      <h3 className="text-sm font-bold text-[#0F172A]">
                        Project Manpower Report: Actual vs Required Staffing
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Approved Manpower Planning demand vs. live active personnel deployed (
                        {formatMonthKeyLabel(report.fromMonth)}
                        {report.fromMonth !== report.toMonth
                          ? ` – ${formatMonthKeyLabel(report.toMonth)}`
                          : ''}
                        )
                      </p>
                    </div>
                    {report.projectChart.criticalDeficitProject && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>
                          Critical Gap: {report.projectChart.criticalDeficitProject.code} (
                          {report.projectChart.criticalDeficitProject.gap})
                        </span>
                      </span>
                    )}
                  </div>

                  {report.projectChart.bars.length === 0 ? (
                    <div className="h-64 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                      No projects match the selected scope filter.
                    </div>
                  ) : (
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={report.projectChart.bars}
                          margin={{ top: 24, right: 14, left: -12, bottom: 8 }}
                          barGap={4}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                          <XAxis
                            dataKey="code"
                            stroke="#64748B"
                            fontSize={11}
                            tickLine={false}
                            axisLine={{ stroke: '#CBD5E1' }}
                          />
                          <YAxis
                            stroke="#64748B"
                            fontSize={11}
                            tickLine={false}
                            axisLine={false}
                            allowDecimals={false}
                          />
                          <RechartsTooltip
                            cursor={{ fill: '#F1F5F9' }}
                            content={({ active, payload }) => {
                              if (!active || !payload?.length) return null;
                              const row = payload[0]?.payload;
                              if (!row) return null;
                              return (
                                <div className="bg-white border border-slate-200 rounded-lg shadow-lg px-3 py-2 text-xs text-slate-800 space-y-1">
                                  <div className="font-bold text-[#0F172A]">
                                    [{row.code}] {row.name}
                                  </div>
                                  <div className="text-[11px] text-slate-500">{row.division}</div>
                                  <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 pt-1 border-t border-slate-100 tabular-nums">
                                    <span className="text-slate-500">Required (Approved):</span>
                                    <span className="font-semibold text-right text-slate-900">
                                      {row.required}
                                    </span>
                                    <span className="text-slate-500">Actual Active:</span>
                                    <span className="font-semibold text-right text-sky-700">
                                      {row.actual}
                                    </span>
                                    <span className="text-slate-500">Gap:</span>
                                    <span
                                      className={`font-bold text-right ${
                                        row.gap < 0
                                          ? 'text-rose-600'
                                          : row.gap > 0
                                            ? 'text-amber-600'
                                            : 'text-emerald-600'
                                      }`}
                                    >
                                      {row.gap > 0 ? `+${row.gap}` : row.gap}
                                    </span>
                                    <span className="text-slate-500">Fulfillment:</span>
                                    <span className="font-semibold text-right">
                                      {Number(row.fulfillmentPct).toFixed(1)}%
                                    </span>
                                  </div>
                                </div>
                              );
                            }}
                          />
                          <Legend
                            wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                            iconType="square"
                          />
                          <Bar
                            dataKey="required"
                            name="Required Manpower"
                            fill="#0F172A"
                            radius={[4, 4, 0, 0]}
                          />
                          <Bar
                            dataKey="actual"
                            name="Actual Manpower"
                            fill="#0284C7"
                            radius={[4, 4, 0, 0]}
                          >
                            <LabelList
                              dataKey="gap"
                              position="top"
                              content={(props: any) => {
                                const { x, y, width, value, index } = props;
                                const row = report.projectChart.bars[index];
                                if (x === undefined || y === undefined || !row) return null;
                                const gapVal = Number(value || 0);
                                const text = gapVal > 0 ? `+${gapVal}` : `${gapVal}`;
                                const fill =
                                  gapVal < 0 ? '#DC2626' : gapVal > 0 ? '#D97706' : '#059669';
                                return (
                                  <text
                                    x={Number(x) + Number(width || 0) / 2}
                                    y={Math.max(12, Number(y) - 6)}
                                    fill={fill}
                                    fontSize={10}
                                    fontWeight={700}
                                    textAnchor="middle"
                                  >
                                    {text}
                                  </text>
                                );
                              }}
                            />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  {/* Footer Totals */}
                  <div className="mt-3 pt-3 border-t border-slate-200 grid grid-cols-3 gap-2 text-xs tabular-nums">
                    <div>
                      <span className="text-[11px] text-slate-500 block">Total Required</span>
                      <span className="font-bold text-[#0F172A]">
                        {report.projectChart.totalRequired}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 block">Total Actual</span>
                      <span className="font-bold text-sky-700">
                        {report.projectChart.totalActual}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[11px] text-slate-500 block">Overall Gap</span>
                      <span
                        className={`font-bold ${
                          report.projectChart.overallGap < 0
                            ? 'text-rose-700'
                            : report.projectChart.overallGap > 0
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {report.projectChart.overallGap > 0
                          ? `+${report.projectChart.overallGap}`
                          : report.projectChart.overallGap}
                        {report.projectChart.shortfallPct > 0
                          ? ` (${report.projectChart.shortfallPct.toFixed(1)}% shortfall)`
                          : ''}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Right Card: Last 6 Months Payroll & Component Breakdown (QAR) */}
              {showPayrollSection && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                  <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                    <div>
                      <h3 className="text-sm font-bold text-[#0F172A]">
                        Last 6 Months Payroll &amp; Component Breakdown (QAR)
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Stacked QAR components vs. monthly approved budget baseline
                      </p>
                    </div>
                    {canSeeFinancials && (
                      <div className="flex items-center gap-4 text-right tabular-nums">
                        <div>
                          <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                            6-Month Total
                          </span>
                          <span
                            className="text-xs font-bold text-[#0F172A] cursor-help"
                            title={formatExactQAR(report.payrollSixMonths.sixMonthTotalQAR)}
                          >
                            {formatCompactQAR(report.payrollSixMonths.sixMonthTotalQAR)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                            Monthly Avg
                          </span>
                          <span
                            className="text-xs font-bold text-sky-700 cursor-help"
                            title={formatExactQAR(report.payrollSixMonths.monthlyAverageQAR)}
                          >
                            {formatCompactQAR(report.payrollSixMonths.monthlyAverageQAR)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {!canSeeFinancials ? (
                    <div className="h-72 flex flex-col items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg gap-2">
                      <Lock className="w-5 h-5 text-amber-500" />
                      <span>Payroll component breakdown is restricted to authorized roles.</span>
                    </div>
                  ) : (
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={report.payrollSixMonths.months}
                          margin={{ top: 24, right: 16, left: -4, bottom: 8 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                          <XAxis
                            dataKey="shortLabel"
                            stroke="#64748B"
                            fontSize={11}
                            tickLine={false}
                            axisLine={{ stroke: '#CBD5E1' }}
                          />
                          <YAxis
                            stroke="#64748B"
                            fontSize={11}
                            tickLine={false}
                            axisLine={false}
                            tickFormatter={v => formatAxisCompactQAR(Number(v))}
                          />
                          <RechartsTooltip
                            cursor={{ fill: '#F1F5F9' }}
                            content={({ active, payload }) => {
                              if (!active || !payload?.length) return null;
                              const row = payload[0]?.payload;
                              if (!row) return null;
                              return (
                                <div className="bg-white border border-slate-200 rounded-lg shadow-lg px-3 py-2 text-xs text-slate-800 space-y-1 min-w-[230px]">
                                  <div className="font-bold text-[#0F172A] flex items-center justify-between">
                                    <span>{row.monthLabel}</span>
                                    <span className="text-[11px] font-medium text-slate-500">
                                      {row.headcount} staff
                                    </span>
                                  </div>
                                  <div className="space-y-0.5 pt-1 border-t border-slate-100 tabular-nums">
                                    <div className="flex justify-between gap-4">
                                      <span className="text-slate-600">Base Salary:</span>
                                      <span className="font-semibold">
                                        {formatExactQAR(row.baseSalaryQAR)}
                                      </span>
                                    </div>
                                    <div className="flex justify-between gap-4">
                                      <span className="text-slate-600">Overtime &amp; Allowances:</span>
                                      <span className="font-semibold">
                                        {formatExactQAR(row.overtimeAndAllowancesQAR)}
                                      </span>
                                    </div>
                                    <div className="flex justify-between gap-4">
                                      <span className="text-slate-600">EOSB Gratuity &amp; Benefits:</span>
                                      <span className="font-semibold">
                                        {formatExactQAR(row.eosbAndBenefitsQAR)}
                                      </span>
                                    </div>
                                    <div className="flex justify-between gap-4">
                                      <span className="text-slate-600">Pension &amp; Qatarization:</span>
                                      <span className="font-semibold">
                                        {formatExactQAR(row.pensionAndSocialInsQAR)}
                                      </span>
                                    </div>
                                    <div className="flex justify-between gap-4 pt-1 border-t border-slate-100 font-bold text-[#0F172A]">
                                      <span>Total Payroll:</span>
                                      <span>{formatExactQAR(row.totalPayrollQAR)}</span>
                                    </div>
                                    <div className="flex justify-between gap-4 text-[11px] text-slate-500">
                                      <span>Budget Baseline:</span>
                                      <span>{formatExactQAR(row.budgetBaselineQAR)}</span>
                                    </div>
                                  </div>
                                </div>
                              );
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: '10px', paddingTop: '6px' }} />
                          {report.payrollSixMonths.budgetBaselineAvgQAR !== null &&
                            report.payrollSixMonths.budgetBaselineAvgQAR > 0 && (
                              <ReferenceLine
                                y={report.payrollSixMonths.budgetBaselineAvgQAR}
                                stroke="#DC2626"
                                strokeDasharray="4 4"
                                strokeWidth={1.5}
                                label={{
                                  value: `Budget Baseline (${formatCompactQAR(
                                    report.payrollSixMonths.budgetBaselineAvgQAR
                                  )})`,
                                  position: 'insideTopRight',
                                  fill: '#DC2626',
                                  fontSize: 10,
                                  fontWeight: 600,
                                }}
                              />
                            )}
                          <Bar
                            dataKey="baseSalaryQAR"
                            stackId="pay"
                            name="Base Salary"
                            fill="#0F172A"
                          />
                          <Bar
                            dataKey="overtimeAndAllowancesQAR"
                            stackId="pay"
                            name="Overtime & Allowances"
                            fill="#0284C7"
                          />
                          <Bar
                            dataKey="eosbAndBenefitsQAR"
                            stackId="pay"
                            name="EOSB & Benefits"
                            fill="#F59E0B"
                          />
                          <Bar
                            dataKey="pensionAndSocialInsQAR"
                            stackId="pay"
                            name="Pension & Qatarization"
                            fill="#10B981"
                            radius={[4, 4, 0, 0]}
                          >
                            <LabelList
                              dataKey="totalPayrollQAR"
                              position="top"
                              content={(props: any) => {
                                const { x, y, width, index } = props;
                                const row = report.payrollSixMonths.months[index];
                                if (x === undefined || y === undefined || !row) return null;
                                return (
                                  <text
                                    x={Number(x) + Number(width || 0) / 2}
                                    y={Math.max(12, Number(y) - 6)}
                                    fill="#0F172A"
                                    fontSize={9.5}
                                    fontWeight={700}
                                    textAnchor="middle"
                                  >
                                    {formatAxisCompactQAR(row.totalPayrollQAR)}
                                  </text>
                                );
                              }}
                            />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  <div className="mt-3 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums">
                    <span>Includes Qatar Labour Law Art. 54 EOSB accrual &amp; GRSIA 10%</span>
                    {canSeeFinancials && report.payrollSixMonths.budgetBaselineAvgQAR !== null && (
                      <span
                        className="font-semibold text-slate-800 cursor-help"
                        title={formatExactQAR(report.payrollSixMonths.budgetBaselineAvgQAR)}
                      >
                        Baseline Avg: {formatCompactQAR(report.payrollSixMonths.budgetBaselineAvgQAR)}/mo
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 3: Bottom Row (2 cards side by side) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Left Card: Monthly Payroll Cost vs Budget Variance (YTD) */}
            {showYtdSection && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      Monthly Payroll Cost vs Budget Variance (YTD {report.ytdVarianceSeries.year})
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Actual monthly payroll spend vs. approved budget with variance % labels
                    </p>
                  </div>
                  {canSeeFinancials && report.ytdVarianceSeries.ytdVariancePct !== null && (
                    <span
                      className={`text-xs font-bold tabular-nums cursor-help ${
                        report.ytdVarianceSeries.ytdVariancePct <= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                      title={`Actual: ${formatExactQAR(report.ytdVarianceSeries.ytdActualQAR)} vs Budget: ${formatExactQAR(report.ytdVarianceSeries.ytdBudgetQAR)}`}
                    >
                      YTD Net:{' '}
                      {(report.ytdVarianceSeries.ytdVarianceQAR ?? 0) > 0 ? '+' : ''}
                      {formatCompactQAR(report.ytdVarianceSeries.ytdVarianceQAR)} (
                      {report.ytdVarianceSeries.ytdVariancePct > 0 ? '+' : ''}
                      {report.ytdVarianceSeries.ytdVariancePct.toFixed(1)}%)
                    </span>
                  )}
                </div>

                {!canSeeFinancials ? (
                  <div className="h-72 flex flex-col items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg gap-2">
                    <Lock className="w-5 h-5 text-amber-500" />
                    <span>YTD payroll budget variance is restricted to authorized roles.</span>
                  </div>
                ) : (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart
                        data={report.ytdVarianceSeries.months}
                        margin={{ top: 24, right: 14, left: -4, bottom: 8 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                        <XAxis
                          dataKey="shortLabel"
                          stroke="#64748B"
                          fontSize={11}
                          tickLine={false}
                          axisLine={{ stroke: '#CBD5E1' }}
                        />
                        <YAxis
                          stroke="#64748B"
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                          tickFormatter={v => formatAxisCompactQAR(Number(v))}
                        />
                        <RechartsTooltip
                          cursor={{ fill: '#F1F5F9' }}
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const row = payload[0]?.payload;
                            if (!row) return null;
                            return (
                              <div className="bg-white border border-slate-200 rounded-lg shadow-lg px-3 py-2 text-xs text-slate-800 space-y-1 min-w-[220px]">
                                <div className="font-bold text-[#0F172A]">{row.monthLabel}</div>
                                <div className="space-y-0.5 pt-1 border-t border-slate-100 tabular-nums">
                                  <div className="flex justify-between gap-4">
                                    <span className="text-slate-600">Actual Payroll:</span>
                                    <span className="font-semibold text-[#0F172A]">
                                      {formatExactQAR(row.actualCostQAR)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span className="text-slate-600">Approved Budget:</span>
                                    <span className="font-semibold text-sky-700">
                                      {formatExactQAR(row.budgetCostQAR)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between gap-4 pt-1 border-t border-slate-100">
                                    <span className="text-slate-600">Variance:</span>
                                    <span
                                      className={`font-bold ${
                                        row.varianceQAR <= 0 ? 'text-emerald-700' : 'text-rose-700'
                                      }`}
                                    >
                                      {row.varianceQAR > 0 ? '+' : ''}
                                      {formatExactQAR(row.varianceQAR)} ({row.variancePct > 0 ? '+' : ''}
                                      {row.variancePct.toFixed(1)}%)
                                    </span>
                                  </div>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                        <Bar
                          dataKey="actualCostQAR"
                          name="Actual Payroll (QAR)"
                          fill="#0284C7"
                          radius={[4, 4, 0, 0]}
                          barSize={26}
                        >
                          <LabelList
                            dataKey="variancePct"
                            position="top"
                            content={(props: any) => {
                              const { x, y, width, index } = props;
                              const row = report.ytdVarianceSeries.months[index];
                              if (x === undefined || y === undefined || !row) return null;
                              const pct = Number(row.variancePct || 0);
                              const label = `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
                              const fill = pct <= 0 ? '#059669' : '#DC2626';
                              return (
                                <text
                                  x={Number(x) + Number(width || 0) / 2}
                                  y={Math.max(12, Number(y) - 6)}
                                  fill={fill}
                                  fontSize={9.5}
                                  fontWeight={700}
                                  textAnchor="middle"
                                >
                                  {label}
                                </text>
                              );
                            }}
                          />
                        </Bar>
                        <Line
                          type="monotone"
                          dataKey="budgetCostQAR"
                          name="Budget Baseline (QAR)"
                          stroke="#0F172A"
                          strokeWidth={2}
                          dot={{ r: 3, fill: '#0F172A' }}
                          activeDot={{ r: 5 }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                )}

                <div className="mt-3 pt-3 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-600 tabular-nums">
                  <span>Negative variance (%) indicates spending below approved budget</span>
                  {canSeeFinancials && (
                    <span
                      className="font-semibold text-slate-800 cursor-help"
                      title={`Actual ${formatExactQAR(report.ytdVarianceSeries.ytdActualQAR)} / Budget ${formatExactQAR(report.ytdVarianceSeries.ytdBudgetQAR)}`}
                    >
                      YTD Actual: {formatCompactQAR(report.ytdVarianceSeries.ytdActualQAR)}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Right Card: Management Insight & Executive Summary (4-row structured table) */}
            <div
              className={`bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between ${
                !showYtdSection ? 'lg:col-span-2' : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      Management Insight &amp; Executive Summary
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Automated board-level synthesis across staffing, payroll, overtime &amp; key ratios
                    </p>
                  </div>
                  <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                </div>

                <div className="overflow-hidden border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#0F172A] text-white text-[10px] uppercase tracking-wider font-semibold">
                      <tr>
                        <th className="py-2.5 px-3 w-[30%]">Executive Pillar</th>
                        <th className="py-2.5 px-3 w-[22%]">Indicator</th>
                        <th className="py-2.5 px-3">Board Finding &amp; Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {report.executiveSummaryRows.map(row => {
                        const toneClass =
                          row.statusTone === 'positive'
                            ? 'text-emerald-700'
                            : row.statusTone === 'warning'
                              ? 'text-amber-700'
                              : row.statusTone === 'critical'
                                ? 'text-rose-700'
                                : 'text-slate-700';

                        return (
                          <tr key={row.category} className="align-top hover:bg-slate-50/70">
                            <td className="py-3 px-3 font-semibold text-[#0F172A]">
                              <div>{row.category}</div>
                              <div className={`text-[10px] font-semibold mt-0.5 ${toneClass}`}>
                                {row.statusLabel}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-bold text-slate-900 tabular-nums">
                              {row.headlineMetric}
                            </td>
                            <td className="py-3 px-3 text-slate-600 leading-relaxed">
                              {row.insightDetail}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Key Ratios Micro-Strip */}
              <div className="mt-3 pt-3 border-t border-slate-200 grid grid-cols-3 gap-2 text-xs tabular-nums">
                <div>
                  <span className="text-[11px] text-slate-500 block">Qatarization Rate</span>
                  <span className="font-bold text-[#0F172A]">
                    {report.keyRatios.qatarizationRatePct.toFixed(1)}% ({report.keyRatios.qatarisCount})
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Overtime Share</span>
                  <span
                    className="font-bold text-[#0F172A] cursor-help"
                    title={
                      canSeeFinancials
                        ? `Exact OT Cost: ${formatExactQAR(report.keyRatios.overtimeCostQAR)}`
                        : 'Restricted'
                    }
                  >
                    {canSeeFinancials
                      ? `${report.keyRatios.overtimeSharePct.toFixed(1)}%`
                      : 'Restricted'}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-slate-500 block">Avg Cost / Employee</span>
                  <span
                    className="font-bold text-[#0F172A] cursor-help"
                    title={
                      canSeeFinancials
                        ? `Exact Avg Cost: ${formatExactQAR(report.keyRatios.avgCostPerEmployeeQAR)}`
                        : 'Restricted'
                    }
                  >
                    {canSeeFinancials
                      ? formatCompactQAR(report.keyRatios.avgCostPerEmployeeQAR)
                      : 'Restricted'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Expandable Project & Designation Variance Ledger */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowDetailedTable(prev => !prev)}
              className="w-full px-5 py-3 flex items-center justify-between text-left hover:bg-slate-50 transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                {showDetailedTable ? (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-500" />
                )}
                <div>
                  <span className="text-xs font-bold text-[#0F172A]">
                    Project &amp; Designation Manpower Variance Ledger
                  </span>
                  <span className="text-[11px] text-slate-500 ml-2">
                    ({report.projectsBreakdown.length} projects &bull; click to{' '}
                    {showDetailedTable ? 'collapse' : 'inspect role breakdown'})
                  </span>
                </div>
              </div>
              <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                Fulfillment: {report.kpis.fulfillmentPct.toFixed(1)}%
              </span>
            </button>

            {showDetailedTable && (
              <div className="border-t border-slate-200 overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4">Project</th>
                      <th className="py-2.5 px-3">Division</th>
                      <th className="py-2.5 px-3 text-right">Required HC</th>
                      <th className="py-2.5 px-3 text-right">Actual HC</th>
                      <th className="py-2.5 px-3 text-right">Gap</th>
                      <th className="py-2.5 px-3 text-right">Fulfillment %</th>
                      {canSeeFinancials && <th className="py-2.5 px-3 text-right">Budgeted QAR</th>}
                      {canSeeFinancials && <th className="py-2.5 px-3 text-right">Actual QAR</th>}
                      {canSeeFinancials && <th className="py-2.5 px-4 text-right">Variance QAR</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {report.projectsBreakdown.map(p => {
                      const isExpanded = expandedProjectId === p.project_id;
                      return (
                        <React.Fragment key={p.project_id}>
                          <tr
                            onClick={() => setExpandedProjectId(isExpanded ? null : p.project_id)}
                            className="hover:bg-slate-50 transition cursor-pointer"
                          >
                            <td className="py-2.5 px-4">
                              <div className="font-semibold text-[#0F172A]">{p.project_name}</div>
                              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                                <span className="font-mono text-slate-700">{p.project_code}</span>
                                {p.locked_months_count > 0 && (
                                  <span className="inline-flex items-center gap-0.5 text-amber-700">
                                    <Lock className="w-3 h-3" />
                                    Locked
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-slate-600">{p.division}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#0F172A] tabular-nums">
                              {p.required_headcount}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-semibold text-sky-700 tabular-nums">
                              {p.actual_headcount}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums ${
                                p.gap < 0
                                  ? 'text-rose-700'
                                  : p.gap > 0
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {p.gap > 0 ? `+${p.gap}` : p.gap}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                              {p.fulfillment_pct.toFixed(1)}%
                            </td>
                            {canSeeFinancials && (
                              <td
                                className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 cursor-help"
                                title={formatExactQAR(p.budgeted_cost_qar)}
                              >
                                {formatCompactQAR(p.budgeted_cost_qar)}
                              </td>
                            )}
                            {canSeeFinancials && (
                              <td
                                className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 cursor-help"
                                title={formatExactQAR(p.actual_cost_qar)}
                              >
                                {formatCompactQAR(p.actual_cost_qar)}
                              </td>
                            )}
                            {canSeeFinancials && (
                              <td
                                className={`py-2.5 px-4 text-right font-mono font-bold tabular-nums cursor-help ${
                                  (p.qar_cost_impact || 0) > 0
                                    ? 'text-rose-700'
                                    : (p.qar_cost_impact || 0) < 0
                                      ? 'text-emerald-700'
                                      : 'text-slate-700'
                                }`}
                                title={formatExactQAR(p.qar_cost_impact)}
                              >
                                {(p.qar_cost_impact || 0) > 0 ? '+' : ''}
                                {formatCompactQAR(p.qar_cost_impact)}
                              </td>
                            )}
                          </tr>
                          {isExpanded && p.roles.length > 0 && (
                            <tr className="bg-slate-50/80">
                              <td colSpan={canSeeFinancials ? 9 : 6} className="px-6 py-3">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                                  Designation-Wise Demand vs. Deployment — {p.project_code}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                  {p.roles.map((r, idx) => (
                                    <div
                                      key={idx}
                                      className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                                    >
                                      <div>
                                        <div className="font-semibold text-slate-900 text-xs">
                                          {r.roleOrDesignation}
                                        </div>
                                        <div className="text-[10px] text-slate-500">{r.category}</div>
                                      </div>
                                      <div className="text-right font-mono tabular-nums">
                                        <div className="text-xs text-slate-800">
                                          {r.actual_headcount} / {r.required_headcount}
                                        </div>
                                        <div
                                          className={`text-[10px] font-bold ${
                                            r.gap < 0
                                              ? 'text-rose-700'
                                              : r.gap > 0
                                                ? 'text-amber-700'
                                                : 'text-emerald-700'
                                          }`}
                                        >
                                          Gap: {r.gap > 0 ? `+${r.gap}` : r.gap}
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* SECTION 4: Report Footer */}
          <footer className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-2 text-[11px] text-slate-500">
            <div className="space-y-0.5">
              <div className="font-semibold text-slate-700">
                Report ID: <span className="font-mono">{report.reportId}</span> &bull;{' '}
                {report.reportType} &bull; Scope: {report.scopeLabel}
              </div>
              <div>{report.dataSourceNote}</div>
            </div>
            <div className="md:text-right shrink-0 space-y-0.5">
              <div className="font-bold text-[#0F172A] tracking-wide uppercase text-[10px]">
                CONFIDENTIAL — BOARD &amp; EXECUTIVE MANAGEMENT USE ONLY
              </div>
              <div>
                Generated by {currentUser?.name || currentRole || 'Executive User'} (
                {currentRole}) on {formatBoardTimestamp(report.generatedAt)}
              </div>
            </div>
          </footer>
        </div>
      )}
    </div>
  );
};
