import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Briefcase,
  Building2,
  Calculator,
  Landmark,
  Lock,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Truck,
  Users,
} from 'lucide-react';
import { CompanyDepartment, CompanyProfile } from '../../types';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import {
  buildMonthlyMisReport,
  exportMonthlyMisToExcel,
  exportMonthlyMisToPdf,
  LiveAccountingReportingSnapshot,
  LiveHRReportingSnapshot,
  printMonthlyMisReport,
  REPORT_MONTH_NAMES,
} from '../../services/reports/misAndCustomReportService';
import { CustomReportDatasetId } from '../../services/reports/customReportBuilderService';
import { ExcelDownloadIcon, PdfDownloadIcon } from '../FileDownloadIcons';

interface MonthlyMisReportTabProps {
  company: CompanyProfile;
  departments: CompanyDepartment[];
  hrSnapshot: LiveHRReportingSnapshot;
  accSnapshot: LiveAccountingReportingSnapshot;
  canViewFinancial: boolean;
  canAccessAccounting: boolean;
  onRefreshSync: () => Promise<void>;
  isSyncing: boolean;
  onOpenCustomBuilder: (datasetId: CustomReportDatasetId) => void;
}

export const MonthlyMisReportTab: React.FC<MonthlyMisReportTabProps> = ({
  company,
  departments,
  hrSnapshot,
  accSnapshot,
  canViewFinancial,
  canAccessAccounting,
  onRefreshSync,
  isSyncing,
  onOpenCustomBuilder,
}) => {
  const todayISO = getQatarTodayISO();
  const [selectedMonth, setSelectedMonth] = useState<string>(todayISO.slice(0, 7));
  const [scopeFilter, setScopeFilter] = useState<string>('All');
  const [exportingExcel, setExportingExcel] = useState(false);

  const monthOptions = useMemo(() => {
    const baseYear = Number(todayISO.slice(0, 4)) || 2026;
    const opts: Array<{ value: string; label: string }> = [];
    for (const yr of [baseYear + 1, baseYear, baseYear - 1]) {
      for (let m = 12; m >= 1; m--) {
        opts.push({
          value: `${yr}-${String(m).padStart(2, '0')}`,
          label: `${REPORT_MONTH_NAMES[m - 1]} ${yr}`,
        });
      }
    }
    return opts;
  }, [todayISO]);

  const mis = useMemo(
    () =>
      buildMonthlyMisReport({
        monthKey: selectedMonth,
        scopeFilter,
        hr: hrSnapshot,
        acc: accSnapshot,
        canViewFinancial,
      }),
    [selectedMonth, scopeFilter, hrSnapshot, accSnapshot, canViewFinancial]
  );

  const handleExcel = async () => {
    setExportingExcel(true);
    try {
      await exportMonthlyMisToExcel(mis, company);
    } finally {
      setExportingExcel(false);
    }
  };

  const fleetTotalMonthQAR = roundQAR(
    mis.operations.fuelSpendInMonthQAR +
      mis.operations.serviceMaintInMonthQAR +
      mis.operations.partsSpendInMonthQAR +
      mis.operations.finesInMonthQAR
  );

  const formatDeltaText = (current: number, previous: number, suffix = ''): string => {
    if (!previous && !current) return 'No prior movement';
    if (!previous) return `New in ${mis.monthLabel}`;
    const diffPct = ((current - previous) / Math.abs(previous)) * 100;
    const sign = diffPct >= 0 ? '+' : '';
    return `${sign}${diffPct.toFixed(1)}% vs ${mis.prevMonthLabel}${suffix}`;
  };

  const scoreTotals = useMemo(() => {
    return mis.departmentScorecards.reduce(
      (acc, d) => {
        acc.headcount += d.activeHeadcount;
        acc.joiners += d.newJoiners;
        acc.exits += d.exits;
        acc.ot += d.overtimeHours;
        acc.leave += d.leaveDays;
        acc.payroll += d.monthlyPayrollQAR;
        acc.eosb += d.eosbLiabilityQAR;
        acc.revenue += d.projectRevenueQAR;
        acc.lpo += d.lpoSpendQAR;
        acc.cons += d.consumablesAndFleetQAR;
        return acc;
      },
      { headcount: 0, joiners: 0, exits: 0, ot: 0, leave: 0, payroll: 0, eosb: 0, revenue: 0, lpo: 0, cons: 0 }
    );
  }, [mis.departmentScorecards]);

  return (
    <div className="space-y-6">
      {/* Control Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="font-semibold text-cyan-400 uppercase tracking-wider">Monthly Executive MIS</span>
            <span>·</span>
            <span>FY {mis.fiscalYearCode}</span>
            <span>·</span>
            <span>GL Period: {mis.glPeriodStatus}</span>
            <span>·</span>
            <span>Payroll: {mis.payrollApprovalStatus}</span>
            <span>·</span>
            <span>GL Payroll Sync: {mis.isGlPayrollPosted ? 'Posted' : 'Pending'}</span>
          </div>
          <h2 className="text-lg font-bold text-white tracking-tight">
            Management Information System — {mis.monthLabel}
          </h2>
          <p className="text-xs text-slate-400">
            Consolidated real-time position across Accounts GL, Human Resources, Payroll &amp; EOSB, Projects, Procurement, Inventory &amp; Fleet.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">MIS Month</label>
            <select
              value={selectedMonth}
              onChange={e => setSelectedMonth(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-amber-300 focus:outline-none focus:border-cyan-500"
            >
              {monthOptions.map(o => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Dept / Site Scope</label>
            <select
              value={scopeFilter}
              onChange={e => setScopeFilter(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              <option value="All">All Departments &amp; Projects</option>
              {departments.map(d => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => onRefreshSync()}
            disabled={isSyncing}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Syncing...' : 'Live Sync'}</span>
          </button>

          <button
            type="button"
            onClick={handleExcel}
            disabled={exportingExcel}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <ExcelDownloadIcon size={14} />
            <span>MIS Excel</span>
          </button>

          <button
            type="button"
            onClick={() => exportMonthlyMisToPdf(mis, company)}
            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <PdfDownloadIcon size={14} />
            <span>MIS PDF</span>
          </button>

          <button
            type="button"
            onClick={() => printMonthlyMisReport(mis, company)}
            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Pack</span>
          </button>
        </div>
      </div>

      {/* Top Executive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Monthly Revenue</div>
          <div className="text-xl font-bold text-white font-mono tabular-nums">
            {canAccessAccounting || canViewFinancial ? formatQAR(mis.financial.monthlyRevenueQAR) : 'Restricted'}
          </div>
          <div className="text-[11px] text-slate-400">
            {formatDeltaText(mis.financial.monthlyRevenueQAR, mis.financial.prevMonthRevenueQAR)}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Monthly Net Profit</div>
          <div
            className={`text-xl font-bold font-mono tabular-nums ${
              mis.financial.monthlyNetProfitQAR >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {canAccessAccounting || canViewFinancial ? formatQAR(mis.financial.monthlyNetProfitQAR) : 'Restricted'}
          </div>
          <div className="text-[11px] text-slate-400">
            YTD Net: {canAccessAccounting || canViewFinancial ? formatQAR(mis.financial.ytdNetProfitQAR) : '—'}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Active Workforce</div>
          <div className="text-xl font-bold text-white font-mono tabular-nums">
            {mis.hr.activeHeadcount} Staff
          </div>
          <div className="text-[11px] text-slate-400">
            +{mis.hr.newJoinersInMonth} joined · -{mis.hr.exitsInMonth} exited · {mis.hr.annualizedAttritionPct.toFixed(1)}% attr.
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Monthly WPS Net Payroll</div>
          <div className="text-xl font-bold text-amber-300 font-mono tabular-nums">
            {canViewFinancial ? formatQAR(mis.payroll.totalNetWpsQAR) : 'Confidential'}
          </div>
          <div className="text-[11px] text-slate-400">
            {canViewFinancial
              ? `${mis.payroll.staffPaidCount} paid · EOSB ${formatQAR(mis.payroll.totalEosbLiabilityQAR)}`
              : 'Restricted to authorized roles'}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Cash &amp; Working Capital</div>
          <div className="text-xl font-bold text-cyan-300 font-mono tabular-nums">
            {canAccessAccounting || canViewFinancial ? formatQAR(mis.financial.cashAndBankQAR) : 'Restricted'}
          </div>
          <div className="text-[11px] text-slate-400">
            AR Due: {Math.round(mis.financial.arOutstandingQAR).toLocaleString()} · AP: {Math.round(mis.financial.apOutstandingQAR).toLocaleString()}
          </div>
        </div>
      </div>

      {/* 6-Month Visual Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                6-Month Revenue, Operating Expenses &amp; Payroll Trend (QAR)
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">{mis.financial.revenueSourceNote}</p>
            </div>
            <BarChart3 className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={mis.trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <RechartsTooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '10px', fontSize: '12px' }}
                  formatter={(v: any) => [`QAR ${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`]}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Area type="monotone" dataKey="revenueQAR" name="Revenue (QAR)" stroke="#06b6d4" fill="#06b6d4" fillOpacity={0.18} strokeWidth={2} />
                <Area type="monotone" dataKey="directAndOpexQAR" name="GL Expenses (QAR)" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.14} strokeWidth={2} />
                {canViewFinancial && (
                  <Area type="monotone" dataKey="payrollQAR" name="Net Payroll (QAR)" stroke="#10b981" fill="#10b981" fillOpacity={0.12} strokeWidth={2} />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                6-Month LPO Procurement vs Fleet Spend (QAR)
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">Live PO commitments &amp; fuel/service costs</p>
            </div>
            <Truck className="w-4 h-4 text-amber-400" />
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={mis.trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <RechartsTooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '10px', fontSize: '12px' }}
                  formatter={(v: any) => [`QAR ${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`]}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="lpoSpendQAR" name="LPO Issued (QAR)" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="fleetCostQAR" name="Fleet Spend (QAR)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 4 Domain Scorecards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Domain 1: Accounts & GL */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
              <Landmark className="w-4 h-4 text-cyan-400" />
              <span>1. Accounts &amp; General Ledger</span>
            </div>
            {(canAccessAccounting || canViewFinancial) && (
              <button
                type="button"
                onClick={() => onOpenCustomBuilder('acc_trial_balance')}
                className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
              >
                <Sliders className="w-3 h-3" />
                <span>Custom Ledger Report</span>
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">COGS &amp; Direct Costs</span>
              <span className="text-sm font-bold text-white font-mono tabular-nums">{formatQAR(mis.financial.monthlyCogsQAR)}</span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">Operating Expenses</span>
              <span className="text-sm font-bold text-white font-mono tabular-nums">{formatQAR(mis.financial.monthlyOpexQAR)}</span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">AR Overdue / Total</span>
              <span className="text-sm font-bold text-amber-300 font-mono tabular-nums">
                {formatQAR(mis.financial.arOverdueQAR)}
              </span>
              <span className="text-[10px] text-slate-500 block">of {formatQAR(mis.financial.arOutstandingQAR)}</span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">AP Overdue / Total</span>
              <span className="text-sm font-bold text-rose-300 font-mono tabular-nums">
                {formatQAR(mis.financial.apOverdueQAR)}
              </span>
              <span className="text-[10px] text-slate-500 block">of {formatQAR(mis.financial.apOutstandingQAR)}</span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">Open LPO Commitments</span>
              <span className="text-sm font-bold text-slate-200 font-mono tabular-nums">{formatQAR(mis.financial.openPoCommitmentsQAR)}</span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">Budget Utilization (YTD)</span>
              <span className="text-sm font-bold text-emerald-300 font-mono tabular-nums">
                {mis.financial.budgetUtilizationPct !== null ? `${mis.financial.budgetUtilizationPct.toFixed(1)}%` : 'No Approved Budget'}
              </span>
              <span className="text-[10px] text-slate-500 block">
                {mis.financial.postedVouchersInMonth} posted JV · {mis.financial.pendingApprovalVouchers} pending
              </span>
            </div>
          </div>
        </div>

        {/* Domain 2: Workforce & Qatar Compliance */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
              <Users className="w-4 h-4 text-emerald-400" />
              <span>2. HR Workforce, Attendance &amp; Compliance</span>
            </div>
            <button
              type="button"
              onClick={() => onOpenCustomBuilder('hr_employees')}
              className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
            >
              <Sliders className="w-3 h-3" />
              <span>Custom HR Report</span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">Headcount &amp; On Leave</span>
              <span className="text-sm font-bold text-white font-mono tabular-nums">
                {mis.hr.activeHeadcount} Active ({mis.hr.onLeaveCount} On Leave)
              </span>
              <span className="text-[10px] text-slate-500 block">{mis.hr.totalEmployees} total in directory</span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">Retention &amp; Attrition</span>
              <span className="text-sm font-bold text-emerald-300 font-mono tabular-nums">
                {mis.hr.retentionPct.toFixed(1)}% Retained
              </span>
              <span className="text-[10px] text-slate-500 block">{mis.hr.annualizedAttritionPct.toFixed(2)}% annualized attrition</span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">Attendance &amp; OT (Month)</span>
              <span className="text-sm font-bold text-cyan-300 font-mono tabular-nums">
                {(mis.hr.normalOtHours + mis.hr.specialOtHours).toFixed(1)} OT hrs
              </span>
              <span className="text-[10px] text-slate-500 block">
                {mis.hr.presentLogsCount} present · {mis.hr.lateLogsCount} late · {mis.hr.absentLogsCount} absent
              </span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">Leaves (Month)</span>
              <span className="text-sm font-bold text-slate-200 font-mono tabular-nums">
                {mis.hr.approvedLeaveDaysInMonth} Approved Days
              </span>
              <span className="text-[10px] text-slate-500 block">{mis.hr.pendingLeavesTotal} pending requests</span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">QID / Document Compliance</span>
              <span className={`text-sm font-bold font-mono tabular-nums ${mis.hr.expiredDocsCount > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                {mis.hr.complianceHealthPct.toFixed(1)}% Compliant
              </span>
              <span className="text-[10px] text-slate-500 block">
                {mis.hr.expiredDocsCount} expired · {mis.hr.expiring30DocsCount} due ≤30d
              </span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">Talent &amp; Appraisals</span>
              <span className="text-sm font-bold text-slate-200 font-mono tabular-nums">
                {mis.hr.activeCandidatesCount} Candidates
              </span>
              <span className="text-[10px] text-slate-500 block">
                {mis.hr.openJobsCount} open roles · {mis.hr.pendingAppraisalsCount} appraisals
              </span>
            </div>
          </div>
        </div>

        {/* Domain 3: Payroll & Law 14 Provisions */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
              <Calculator className="w-4 h-4 text-amber-400" />
              <span>3. Payroll &amp; Statutory Provisions (Law 14)</span>
            </div>
            {canViewFinancial && (
              <button
                type="button"
                onClick={() => onOpenCustomBuilder('hr_payroll_monthly')}
                className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
              >
                <Sliders className="w-3 h-3" />
                <span>Custom Payroll Report</span>
              </button>
            )}
          </div>

          {!canViewFinancial ? (
            <div className="py-8 text-center space-y-2">
              <Lock className="w-6 h-6 text-amber-400 mx-auto" />
              <p className="text-xs text-slate-400">
                Payroll and statutory EOSB financial figures are restricted to authorized Finance, HR &amp; Management roles.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <span className="text-slate-400 block text-[11px]">Basic + Allowances</span>
                <span className="text-sm font-bold text-white font-mono tabular-nums">
                  {formatQAR(mis.payroll.totalBasicQAR + mis.payroll.totalAllowancesQAR)}
                </span>
                <span className="text-[10px] text-slate-500 block">
                  Basic {formatQAR(mis.payroll.totalBasicQAR)}
                </span>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <span className="text-slate-400 block text-[11px]">OT + Leave Salary</span>
                <span className="text-sm font-bold text-amber-300 font-mono tabular-nums">
                  {formatQAR(mis.payroll.totalOtPayQAR + mis.payroll.totalLeaveSalaryQAR)}
                </span>
                <span className="text-[10px] text-slate-500 block">
                  Gross: {formatQAR(mis.payroll.totalGrossQAR)}
                </span>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <span className="text-slate-400 block text-[11px]">Deductions &amp; Loan Rec.</span>
                <span className="text-sm font-bold text-rose-300 font-mono tabular-nums">
                  {formatQAR(mis.payroll.totalDeductionsQAR)}
                </span>
                <span className="text-[10px] text-slate-500 block">
                  Active Loans Due: {formatQAR(mis.payroll.activeLoansOutstandingQAR)}
                </span>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <span className="text-slate-400 block text-[11px]">GL Payroll &amp; SIF Clearing</span>
                <span className="text-sm font-bold text-emerald-400 font-mono tabular-nums">
                  {mis.isGlPayrollPosted ? formatQAR(mis.payroll.glPostedAmountQAR) : 'Not Posted Yet'}
                </span>
                <span className="text-[10px] text-slate-500 block">
                  Pending SIF: {formatQAR(mis.payroll.pendingSifClearingQAR)}
                </span>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <span className="text-slate-400 block text-[11px]">EOSB Gratuity Liability (Art. 54)</span>
                <span className="text-sm font-bold text-cyan-300 font-mono tabular-nums">
                  {formatQAR(mis.payroll.totalEosbLiabilityQAR)}
                </span>
                <span className="text-[10px] text-slate-500 block">
                  GL Provision: {formatQAR(mis.payroll.eosbGlLiabilityQAR)}
                </span>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <span className="text-slate-400 block text-[11px]">Monthly Leave &amp; Ticket Accrual</span>
                <span className="text-sm font-bold text-slate-200 font-mono tabular-nums">
                  {formatQAR(mis.payroll.monthlyLeaveTicketAccrualQAR)}
                </span>
                <span className="text-[10px] text-slate-500 block">Monthly run-rate provision</span>
              </div>
            </div>
          )}
        </div>

        {/* Domain 4: Projects, Procurement, Inventory & Fleet */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
              <Briefcase className="w-4 h-4 text-sky-400" />
              <span>4. Projects, Procurement, Inventory &amp; Fleet</span>
            </div>
            <button
              type="button"
              onClick={() => onOpenCustomBuilder('ops_procurement')}
              className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
            >
              <Sliders className="w-3 h-3" />
              <span>Custom Ops Report</span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">Projects &amp; Billed Revenue</span>
              <span className="text-sm font-bold text-white font-mono tabular-nums">
                {formatQAR(mis.operations.billedRevenueInMonthQAR)}
              </span>
              <span className="text-[10px] text-slate-500 block">
                {mis.operations.activeProjectsCount} active projects · {mis.operations.dprCountInMonth} DPRs
              </span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">Procurement (PR &amp; LPO)</span>
              <span className="text-sm font-bold text-sky-300 font-mono tabular-nums">
                {formatQAR(mis.operations.posInMonthValueQAR)}
              </span>
              <span className="text-[10px] text-slate-500 block">
                {mis.operations.posInMonthCount} LPOs · {mis.operations.prsInMonthCount} PRs · {mis.operations.pendingProcurementCount} pending
              </span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">Inventory Valuation &amp; Issues</span>
              <span className="text-sm font-bold text-emerald-300 font-mono tabular-nums">
                {formatQAR(mis.operations.inventoryValuationQAR)}
              </span>
              <span className="text-[10px] text-slate-500 block">
                {mis.operations.lowStockCount} low stock · Month issued {formatQAR(mis.operations.issuancesInMonthValueQAR)}
              </span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 block text-[11px]">Fixed Assets &amp; Petty Cash</span>
              <span className="text-sm font-bold text-slate-200 font-mono tabular-nums">
                {formatQAR(mis.operations.fixedAssetsGrossValueQAR)}
              </span>
              <span className="text-[10px] text-slate-500 block">
                {mis.operations.fixedAssetsCount} assets · Petty Cash {formatQAR(mis.operations.pettyCashClosingBalanceQAR)}
              </span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 col-span-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-slate-400 block text-[11px]">Vehicle Fleet Monthly Operating Spend</span>
                <span className="text-sm font-bold text-amber-300 font-mono tabular-nums">
                  {formatQAR(fleetTotalMonthQAR)}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono tabular-nums text-right">
                Fuel {mis.operations.fuelLitresInMonth.toFixed(0)}L ({formatQAR(mis.operations.fuelSpendInMonthQAR)}) ·
                Service/Parts {formatQAR(mis.operations.serviceMaintInMonthQAR + mis.operations.partsSpendInMonthQAR)} ·
                Fines {formatQAR(mis.operations.finesInMonthQAR)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Department / Cost-Centre MIS Matrix */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
            <Building2 className="w-4 h-4 text-amber-400" />
            <span>Department &amp; Cost-Centre MIS Breakdown — {mis.monthLabel}</span>
          </div>
          <span className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Real-time linked across HR, Payroll, EOSB, Projects &amp; Procurement</span>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
              <tr>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-3 text-right">Active Staff</th>
                <th className="py-3 px-3 text-right">Joiners</th>
                <th className="py-3 px-3 text-right">Exits</th>
                <th className="py-3 px-3 text-right">OT Hrs</th>
                <th className="py-3 px-3 text-right">Leave Days</th>
                {canViewFinancial && (
                  <>
                    <th className="py-3 px-3 text-right text-amber-300">Monthly Payroll</th>
                    <th className="py-3 px-3 text-right text-cyan-300">EOSB Liability</th>
                  </>
                )}
                <th className="py-3 px-3 text-right">Proj. Revenue</th>
                <th className="py-3 px-3 text-right">LPO Spend</th>
                <th className="py-3 px-3 text-right">Consumables</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {mis.departmentScorecards.map(row => (
                <tr key={row.name} className="hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-semibold text-white">
                    {row.name} <span className="text-[10px] text-slate-500 font-mono">({row.code})</span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.activeHeadcount}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-400">
                    {row.newJoiners > 0 ? `+${row.newJoiners}` : '0'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-400">
                    {row.exits}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.overtimeHours.toFixed(1)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.leaveDays}</td>
                  {canViewFinancial && (
                    <>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-300">
                        {formatQAR(row.monthlyPayrollQAR)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-cyan-300">
                        {formatQAR(row.eosbLiabilityQAR)}
                      </td>
                    </>
                  )}
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-300">
                    {formatQAR(row.projectRevenueQAR)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {formatQAR(row.lpoSpendQAR)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400">
                    {formatQAR(row.consumablesAndFleetQAR)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-950 border-t-2 border-slate-700 font-bold text-white">
              <tr>
                <td className="py-3 px-4">TOTALS ({mis.departmentScorecards.length} Departments)</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums">{scoreTotals.headcount}</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-400">{scoreTotals.joiners}</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-400">{scoreTotals.exits}</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums">{scoreTotals.ot.toFixed(1)}</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums">{scoreTotals.leave}</td>
                {canViewFinancial && (
                  <>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-300">
                      {formatQAR(scoreTotals.payroll)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-cyan-300">
                      {formatQAR(scoreTotals.eosb)}
                    </td>
                  </>
                )}
                <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-300">
                  {formatQAR(scoreTotals.revenue)}
                </td>
                <td className="py-3 px-3 text-right font-mono tabular-nums">{formatQAR(scoreTotals.lpo)}</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums">{formatQAR(scoreTotals.cons)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
