import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  FolderTree,
  Landmark,
  Layers,
  PieChart as PieChartIcon,
  Receipt,
  RefreshCw,
  Scale,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { LiquidCard } from '../../design-system/LiquidCard';
import {
  AccAccount,
  AccApBill,
  AccApPayment,
  AccArInvoice,
  AccArReceipt,
  AccArWriteOff,
  AccBalance,
  AccBankAccount,
  AccBankStatementLine,
  AccBudget,
  AccBudgetAlert,
  AccCheque,
  AccCostCentreRef,
  AccCustomer,
  AccDashboardAlertItem,
  AccDashboardAlertSeverity,
  AccFiscalYear,
  AccJournalVoucher,
  AccPayrollPosting,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  AccTaxComputation,
  AccVendorProfile,
  AccWhtRemittance,
  TAX_ADVISORY_NOTE,
  checkTrialBalanceIntegrity,
  computeAccountingDashboardData,
  fetchApBills,
  fetchApPayments,
  fetchArCustomers,
  fetchArInvoices,
  fetchArReceipts,
  fetchArWriteOffs,
  fetchBankAccounts,
  fetchBankStatementLines,
  fetchCheques,
  fetchReadOnlyFinalSettlements,
  fetchReadOnlyPayrollApprovals,
  fetchReadOnlySeparationRequests,
  fetchVendorProfiles,
  getEffectiveFxRate,
  getEffectiveVatRule,
  resolveYtdTargetPeriod,
} from '../../services/accounting';
import {
  CompanyProfile,
  CompanyProject,
  Employee,
  FinalSettlementRecord,
  MonthlyPayrollApproval,
  PurchaseOrder,
  SeparationRequest,
  Vendor,
} from '../../types';
import { formatQAR, roundQAR } from '../../utils/qatarDateMoney';

interface AccountingDashboardViewProps {
  company: CompanyProfile;
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  costCentres: AccCostCentreRef[];
  projects: CompanyProject[];
  vendors: Vendor[];
  purchaseOrders: PurchaseOrder[];
  employees: Employee[];
  payrollApprovals: Record<string, MonthlyPayrollApproval>;
  finalSettlements: FinalSettlementRecord[];
  separationRequests?: SeparationRequest[];
  taxComputations: AccTaxComputation[];
  whtRemittances: AccWhtRemittance[];
  budgets: AccBudget[];
  budgetAlerts: AccBudgetAlert[];
  apBills: AccApBill[];
  apPayments: AccApPayment[];
  payrollPostings: AccPayrollPosting[];
  canViewPayrollPosting: boolean;
  onSelectSubModule: (subModuleId: string) => void;
  onOpenJournals: () => void;
  onRefreshLedger: () => Promise<void>;
}

const EXPENSE_COLORS = ['#06b6d4', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#64748b'];

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
}

interface CustomChartTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  label?: string;
}

const ChartTooltip: React.FC<CustomChartTooltipProps> = ({ active, payload, label }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl bg-slate-950/95 border border-slate-700 px-3 py-2 shadow-xl text-xs space-y-1">
      {label && <div className="font-bold text-white border-b border-slate-800 pb-1">{label}</div>}
      {payload.map((entry, idx) => (
        <div key={`${entry.name || 'val'}_${idx}`} className="flex items-center justify-between gap-4">
          <span className="text-slate-300">{entry.name}:</span>
          <span className="font-mono font-bold text-cyan-300">
            {typeof entry.value === 'number' ? formatQAR(entry.value, 0) : String(entry.value ?? '')}
          </span>
        </div>
      ))}
    </div>
  );
};

function formatCompactQar(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(0)}k`;
  return `${sign}${abs.toFixed(0)}`;
}

const SEVERITY_BADGE: Record<AccDashboardAlertSeverity, string> = {
  critical: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  warning: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  info: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
};

export const AccountingDashboardView: React.FC<AccountingDashboardViewProps> = ({
  company,
  accounts,
  fiscalYears,
  periods,
  balances,
  journals,
  settings,
  rateSettings,
  costCentres,
  projects,
  vendors,
  purchaseOrders,
  employees,
  payrollApprovals,
  finalSettlements,
  separationRequests = [],
  taxComputations,
  whtRemittances,
  budgets,
  budgetAlerts,
  apBills: propApBills,
  apPayments: propApPayments,
  payrollPostings,
  canViewPayrollPosting,
  onSelectSubModule,
  onOpenJournals,
  onRefreshLedger,
}) => {
  const defaultFy = useMemo(() => {
    const sorted = [...fiscalYears].sort((a, b) => a.startDate.localeCompare(b.startDate));
    return (
      fiscalYears.find(f => f.status === 'Open') ||
      sorted[sorted.length - 1] ||
      null
    );
  }, [fiscalYears]);

  const [selectedFyId, setSelectedFyId] = useState<string>(() => defaultFy?.id || '');
  const [throughPeriodId, setThroughPeriodId] = useState<string>('');
  const [costCentreFilter, setCostCentreFilter] = useState<string>('');
  const [projectFilter, setProjectFilter] = useState<string>('');
  const [counterpartyTab, setCounterpartyTab] = useState<'customers' | 'suppliers'>('customers');
  const [severityFilter, setSeverityFilter] = useState<'all' | AccDashboardAlertSeverity>('all');

  const [subLoading, setSubLoading] = useState<boolean>(true);
  const [customers, setCustomers] = useState<AccCustomer[]>([]);
  const [arInvoices, setArInvoices] = useState<AccArInvoice[]>([]);
  const [arReceipts, setArReceipts] = useState<AccArReceipt[]>([]);
  const [arWriteOffs, setArWriteOffs] = useState<AccArWriteOff[]>([]);
  const [vendorProfiles, setVendorProfiles] = useState<AccVendorProfile[]>([]);
  const [fetchedApBills, setFetchedApBills] = useState<AccApBill[]>([]);
  const [fetchedApPayments, setFetchedApPayments] = useState<AccApPayment[]>([]);
  const [bankAccounts, setBankAccounts] = useState<AccBankAccount[]>([]);
  const [bankStatementLines, setBankStatementLines] = useState<AccBankStatementLine[]>([]);
  const [cheques, setCheques] = useState<AccCheque[]>([]);
  const [roApprovals, setRoApprovals] = useState<Record<string, MonthlyPayrollApproval>>(payrollApprovals || {});
  const [roSettlements, setRoSettlements] = useState<FinalSettlementRecord[]>(finalSettlements || []);
  const [roSeparations, setRoSeparations] = useState<SeparationRequest[]>(separationRequests || []);

  useEffect(() => {
    setRoApprovals(prev => ({ ...prev, ...(payrollApprovals || {}) }));
  }, [payrollApprovals]);
  useEffect(() => {
    if ((finalSettlements || []).length > 0) setRoSettlements(finalSettlements);
  }, [finalSettlements]);
  useEffect(() => {
    if ((separationRequests || []).length > 0) setRoSeparations(separationRequests);
  }, [separationRequests]);

  const loadSubLedgers = useCallback(async () => {
    setSubLoading(true);
    try {
      const [custList, invList, recList, woList, vpList, billList, payList, bankList, lineList, chqList, apMap, fsList, sepList] =
        await Promise.all([
          fetchArCustomers().catch(() => [] as AccCustomer[]),
          fetchArInvoices().catch(() => [] as AccArInvoice[]),
          fetchArReceipts().catch(() => [] as AccArReceipt[]),
          fetchArWriteOffs().catch(() => [] as AccArWriteOff[]),
          fetchVendorProfiles().catch(() => [] as AccVendorProfile[]),
          propApBills.length > 0 ? Promise.resolve(propApBills) : fetchApBills().catch(() => [] as AccApBill[]),
          propApPayments.length > 0 ? Promise.resolve(propApPayments) : fetchApPayments().catch(() => [] as AccApPayment[]),
          fetchBankAccounts().catch(() => [] as AccBankAccount[]),
          fetchBankStatementLines().catch(() => [] as AccBankStatementLine[]),
          fetchCheques().catch(() => [] as AccCheque[]),
          canViewPayrollPosting ? fetchReadOnlyPayrollApprovals(payrollApprovals).catch(() => payrollApprovals) : Promise.resolve({}),
          canViewPayrollPosting ? fetchReadOnlyFinalSettlements(finalSettlements).catch(() => finalSettlements) : Promise.resolve([]),
          canViewPayrollPosting ? fetchReadOnlySeparationRequests(separationRequests).catch(() => separationRequests) : Promise.resolve([]),
        ]);
      setCustomers(custList);
      setArInvoices(invList);
      setArReceipts(recList);
      setArWriteOffs(woList);
      setVendorProfiles(vpList);
      setFetchedApBills(billList);
      setFetchedApPayments(payList);
      setBankAccounts(bankList);
      setBankStatementLines(lineList);
      setCheques(chqList);
      if (canViewPayrollPosting) {
        setRoApprovals(apMap);
        setRoSettlements(fsList);
        setRoSeparations(sepList);
      }
    } finally {
      setSubLoading(false);
    }
  }, [propApBills, propApPayments]);

  useEffect(() => {
    loadSubLedgers();
  }, [loadSubLedgers]);

  // Synchronize default Fiscal Year & YTD Period when loaded from Firestore
  useEffect(() => {
    if (!selectedFyId && defaultFy) {
      setSelectedFyId(defaultFy.id);
    }
  }, [selectedFyId, defaultFy]);

  const activeFy = useMemo(
    () => fiscalYears.find(f => f.id === selectedFyId) || defaultFy,
    [fiscalYears, selectedFyId, defaultFy]
  );

  const fyPeriods = useMemo(
    () =>
      activeFy
        ? periods
            .filter(p => p.fiscalYearId === activeFy.id)
            .sort((a, b) => a.periodNumber - b.periodNumber)
        : [],
    [periods, activeFy]
  );

  useEffect(() => {
    if (!activeFy || fyPeriods.length === 0) return;
    if (!throughPeriodId || !fyPeriods.some(p => p.id === throughPeriodId)) {
      const ytd = resolveYtdTargetPeriod(activeFy, periods);
      setThroughPeriodId(ytd?.id || fyPeriods[fyPeriods.length - 1].id);
    }
  }, [activeFy, fyPeriods, periods, throughPeriodId]);

  const apBills = propApBills.length > 0 ? propApBills : fetchedApBills;
  const apPayments = propApPayments.length > 0 ? propApPayments : fetchedApPayments;

  const summary = useMemo(
    () =>
      computeAccountingDashboardData({
        fiscalYearId: activeFy?.id || '',
        throughPeriodId: throughPeriodId || undefined,
        costCentre: costCentreFilter,
        project: projectFilter,
        accounts,
        fiscalYears,
        periods,
        balances,
        journals,
        settings,
        rateSettings,
        customers,
        arInvoices,
        arReceipts,
        arWriteOffs,
        vendors,
        vendorProfiles,
        apBills,
        apPayments,
        purchaseOrders,
        bankAccounts,
        bankStatementLines,
        cheques,
        taxComputations,
        whtRemittances,
        budgets,
        employees,
        companyProfile: company,
        payrollApprovals: roApprovals,
        payrollPostings: canViewPayrollPosting ? payrollPostings : [],
        finalSettlements: roSettlements,
        separationRequests: roSeparations,
        canViewPayrollPosting,
      }),
    [
      activeFy?.id,
      throughPeriodId,
      costCentreFilter,
      projectFilter,
      accounts,
      fiscalYears,
      periods,
      balances,
      journals,
      settings,
      rateSettings,
      customers,
      arInvoices,
      arReceipts,
      arWriteOffs,
      vendors,
      vendorProfiles,
      apBills,
      apPayments,
      purchaseOrders,
      bankAccounts,
      bankStatementLines,
      cheques,
      taxComputations,
      whtRemittances,
      budgets,
      employees,
      company,
      roApprovals,
      payrollPostings,
      roSettlements,
      roSeparations,
      canViewPayrollPosting,
    ]
  );

  const visibleAlerts = useMemo(() => {
    const base = canViewPayrollPosting
      ? summary.alerts
      : summary.alerts.filter(a => a.category !== 'EOSB_GAP' && a.category !== 'UNPOSTED_PAYROLL');
    if (severityFilter === 'all') return base;
    return base.filter(a => a.severity === severityFilter);
  }, [summary.alerts, severityFilter, canViewPayrollPosting]);

  const severityCounts = useMemo(() => {
    const base = canViewPayrollPosting
      ? summary.alerts
      : summary.alerts.filter(a => a.category !== 'EOSB_GAP' && a.category !== 'UNPOSTED_PAYROLL');
    return {
      all: base.length,
      critical: base.filter(a => a.severity === 'critical').length,
      warning: base.filter(a => a.severity === 'warning').length,
      info: base.filter(a => a.severity === 'info').length,
    };
  }, [summary.alerts, canViewPayrollPosting]);

  const profitMarginPct =
    summary.kpis.revenueYtdQAR > 0.01
      ? (summary.kpis.netProfitYtdQAR / summary.kpis.revenueYtdQAR) * 100
      : 0;

  const activePostingCount = useMemo(
    () => accounts.filter(a => a.level === 'Posting' && a.active).length,
    [accounts]
  );
  const openPeriodsCount = useMemo(
    () => periods.filter(p => p.status === 'Open').length,
    [periods]
  );
  const postedJvCount = useMemo(
    () => journals.filter(j => j.status === 'Posted').length,
    [journals]
  );

  const tbIntegrity = useMemo(
    () => checkTrialBalanceIntegrity({ balances, journals, periods }),
    [balances, journals, periods]
  );

  const handleFullRefresh = async () => {
    await Promise.all([onRefreshLedger(), loadSubLedgers()]);
  };

  const expenseTotalForPie = useMemo(
    () => summary.charts.expenseBreakdown.reduce((s, item) => s + item.amount, 0),
    [summary.charts.expenseBreakdown]
  );

  const counterpartyRows =
    counterpartyTab === 'customers' ? summary.charts.topCustomers : summary.charts.topSuppliers;

  return (
    <div className="space-y-5">
      {!tbIntegrity.isBalanced && (
        <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/45 text-xs text-rose-100 flex flex-wrap items-center justify-between gap-3 shadow-lg">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-rose-200 text-sm">
                Trial Balance Integrity Warning — Ledger Out of Balance
              </div>
              <p className="text-rose-100/90">
                {tbIntegrity.message ||
                  'Stored period balances or posted journals show a Trial Balance discrepancy.'}
              </p>
              <div className="text-[11px] font-mono text-rose-200/80">
                Posted Journals: Dr {formatQAR(tbIntegrity.overallJournalDebit)} vs Cr{' '}
                {formatQAR(tbIntegrity.overallJournalCredit)} | Stored Balances: Dr{' '}
                {formatQAR(tbIntegrity.overallStoredDebit)} vs Cr{' '}
                {formatQAR(tbIntegrity.overallStoredCredit)}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectSubModule('acc-settings')}
            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            Verify and rebuild balances
          </button>
        </div>
      )}

      {/* Scope Filters & Actions */}
      <LiquidCard variant="glass" padding="md">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1 min-w-[280px]">
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">Fiscal Year</label>
              <select
                aria-label="Dashboard Fiscal Year"
                value={activeFy?.id || ''}
                onChange={e => {
                  setSelectedFyId(e.target.value);
                  setThroughPeriodId('');
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                {fiscalYears.length === 0 && <option value="">No Fiscal Years</option>}
                {fiscalYears.map(fy => (
                  <option key={fy.id} value={fy.id}>
                    {fy.code} ({fy.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">Through Period (YTD)</label>
              <select
                aria-label="Dashboard Through Period"
                value={throughPeriodId}
                onChange={e => setThroughPeriodId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                {fyPeriods.length === 0 && <option value="">Full Fiscal Year</option>}
                {fyPeriods.map(p => (
                  <option key={p.id} value={p.id}>
                    P{p.periodNumber} — {p.label} ({p.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">Cost Centre</label>
              <select
                aria-label="Dashboard Cost Centre"
                value={costCentreFilter}
                onChange={e => setCostCentreFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="">All Cost Centres</option>
                {costCentres.map(cc => (
                  <option key={cc.id} value={cc.name}>
                    {cc.code} — {cc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">Project</label>
              <select
                aria-label="Dashboard Project"
                value={projectFilter}
                onChange={e => setProjectFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="">All Projects</option>
                {projects.map(p => (
                  <option key={p.id} value={p.name}>
                    {p.code ? `${p.code} — ` : ''}
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(costCentreFilter || projectFilter) && (
              <button
                type="button"
                onClick={() => {
                  setCostCentreFilter('');
                  setProjectFilter('');
                }}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Clear Dimensions
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-reports')}
              className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Financial Reports Hub (20)</span>
            </button>
            <button
              type="button"
              onClick={handleFullRefresh}
              disabled={subLoading}
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${subLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="mt-2.5 pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>
            Scope: <strong className="text-slate-200">{summary.periodLabel}</strong>
            {costCentreFilter ? ` • CC: ${costCentreFilter}` : ''}
            {projectFilter ? ` • Project: ${projectFilter}` : ''}
          </span>
          <span>
            Source: {costCentreFilter || projectFilter ? 'acc_journals (dimension filtered)' : 'acc_balances (fast GL rollup)'} • Base Currency: QAR
          </span>
        </div>
      </LiquidCard>

      {/* 7 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
        <button
          type="button"
          onClick={() => onSelectSubModule('acc-bank')}
          className="text-left group cursor-pointer"
        >
          <LiquidCard variant="surface" padding="md">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-400">Cash &amp; Bank</span>
              <Landmark className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition-transform" />
            </div>
            <div className="text-lg font-black text-white mt-2 font-mono">
              {formatQAR(summary.kpis.cashAndBankQAR, 0)}
            </div>
            <div className="text-[11px] text-emerald-300 mt-1 flex items-center gap-1">
              <span>Treasury &amp; Petty Cash</span>
              <ArrowUpRight className="w-3 h-3" />
            </div>
          </LiquidCard>
        </button>

        <button
          type="button"
          onClick={() => onSelectSubModule('acc-ar')}
          className="text-left group cursor-pointer"
        >
          <LiquidCard variant="surface" padding="md">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-400">Receivables (AR)</span>
              <Receipt className="w-4 h-4 text-cyan-400 group-hover:scale-110 transition-transform" />
            </div>
            <div className="text-lg font-black text-white mt-2 font-mono">
              {formatQAR(summary.kpis.receivablesArQAR, 0)}
            </div>
            <div className="text-[11px] text-cyan-300 mt-1 flex items-center gap-1">
              <span>Net of ECL &amp; PDCs</span>
              <ArrowUpRight className="w-3 h-3" />
            </div>
          </LiquidCard>
        </button>

        <button
          type="button"
          onClick={() => onSelectSubModule('acc-ap')}
          className="text-left group cursor-pointer"
        >
          <LiquidCard variant="surface" padding="md">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-400">Payables (AP)</span>
              <CreditCard className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform" />
            </div>
            <div className="text-lg font-black text-white mt-2 font-mono">
              {formatQAR(summary.kpis.payablesApQAR, 0)}
            </div>
            <div className="text-[11px] text-amber-300 mt-1 flex items-center gap-1">
              <span>Suppliers &amp; Retention</span>
              <ArrowUpRight className="w-3 h-3" />
            </div>
          </LiquidCard>
        </button>

        <button
          type="button"
          onClick={() => onSelectSubModule('acc-reports')}
          className="text-left group cursor-pointer"
        >
          <LiquidCard variant="surface" padding="md">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-400">Revenue (YTD)</span>
              <TrendingUp className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition-transform" />
            </div>
            <div className="text-lg font-black text-white mt-2 font-mono">
              {formatQAR(summary.kpis.revenueYtdQAR, 0)}
            </div>
            <div className="text-[11px] text-slate-300 mt-1 font-mono">
              MTD: <span className="text-emerald-300 font-semibold">{formatQAR(summary.kpis.revenueMtdQAR, 0)}</span>
            </div>
          </LiquidCard>
        </button>

        <button
          type="button"
          onClick={() => onSelectSubModule('acc-reports')}
          className="text-left group cursor-pointer"
        >
          <LiquidCard variant="surface" padding="md">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-400">Expenses (YTD)</span>
              <TrendingDown className="w-4 h-4 text-rose-400 group-hover:scale-110 transition-transform" />
            </div>
            <div className="text-lg font-black text-white mt-2 font-mono">
              {formatQAR(summary.kpis.expensesYtdQAR, 0)}
            </div>
            <div className="text-[11px] text-rose-300 mt-1 flex items-center gap-1">
              <span>COGS, OpEx &amp; Tax</span>
              <ArrowUpRight className="w-3 h-3" />
            </div>
          </LiquidCard>
        </button>

        <button
          type="button"
          onClick={() => onSelectSubModule('acc-reports')}
          className="text-left group cursor-pointer"
        >
          <LiquidCard variant="surface" padding="md">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-400">Net Profit (YTD)</span>
              <Banknote
                className={`w-4 h-4 group-hover:scale-110 transition-transform ${
                  summary.kpis.netProfitYtdQAR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              />
            </div>
            <div
              className={`text-lg font-black mt-2 font-mono ${
                summary.kpis.netProfitYtdQAR >= 0 ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {formatQAR(summary.kpis.netProfitYtdQAR, 0)}
            </div>
            <div className="text-[11px] text-slate-300 mt-1 font-mono">
              Margin: {profitMarginPct.toFixed(1)}%
            </div>
          </LiquidCard>
        </button>

        <button
          type="button"
          onClick={() => onSelectSubModule('acc-reports')}
          className="text-left group cursor-pointer"
        >
          <LiquidCard variant="surface" padding="md">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-400">Working Capital</span>
              <Wallet
                className={`w-4 h-4 group-hover:scale-110 transition-transform ${
                  summary.kpis.workingCapitalQAR >= 0 ? 'text-cyan-400' : 'text-amber-400'
                }`}
              />
            </div>
            <div className="text-lg font-black text-white mt-2 font-mono">
              {formatQAR(summary.kpis.workingCapitalQAR, 0)}
            </div>
            <div className="text-[11px] text-cyan-300 mt-1 flex items-center gap-1">
              <span>Current Assets − Liab</span>
              <ArrowUpRight className="w-3 h-3" />
            </div>
          </LiquidCard>
        </button>
      </div>

      {/* Charts Row 1: Revenue vs Expense + Cash Trend */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <LiquidCard variant="glass" padding="md">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-cyan-400" />
                <span>Revenue vs Expense by Month</span>
              </h3>
              <p className="text-[11px] text-slate-400">Monthly P&amp;L movement across the selected fiscal year (QAR)</p>
            </div>
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-reports')}
              className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              Open P&amp;L
            </button>
          </div>
          <div className="h-64 w-full">
            {summary.charts.monthlyRevExp.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No fiscal periods available for monthly trend.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.charts.monthlyRevExp} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} tickFormatter={formatCompactQar} />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="revenue" name="Revenue" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expense" name="Expenses" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </LiquidCard>

        <LiquidCard variant="glass" padding="md">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <span>Cumulative Cash &amp; Bank Trend</span>
              </h3>
              <p className="text-[11px] text-slate-400">Running Cash &amp; Bank balance progression across periods (QAR)</p>
            </div>
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-bank')}
              className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              Open Banking
            </button>
          </div>
          <div className="h-64 w-full">
            {summary.charts.cashTrend.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No cash movement periods available.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={summary.charts.cashTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="accCashGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} tickFormatter={formatCompactQar} />
                  <Tooltip content={<ChartTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="cashBalance"
                    name="Cash & Bank"
                    stroke="#06b6d4"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#accCashGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </LiquidCard>
      </div>

      {/* Charts Row 2: Top 5 Customers & Suppliers + Expense Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <LiquidCard variant="glass" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-cyan-400" />
                <span>
                  Top 5 {counterpartyTab === 'customers' ? 'Customers (AR)' : 'Suppliers (AP)'}
                </span>
              </h3>
              <p className="text-[11px] text-slate-400">Open balance vs overdue exposure as of {summary.asOfDate}</p>
            </div>
            <div className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setCounterpartyTab('customers')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  counterpartyTab === 'customers'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Customers ({summary.charts.topCustomers.length})
              </button>
              <button
                type="button"
                onClick={() => setCounterpartyTab('suppliers')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  counterpartyTab === 'suppliers'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-500/35'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Suppliers ({summary.charts.topSuppliers.length})
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            {counterpartyRows.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No open {counterpartyTab === 'customers' ? 'customer AR' : 'supplier AP'} balances found.
              </div>
            ) : counterpartyTab === 'customers' ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary.charts.topCustomers}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis type="number" stroke="#94a3b8" fontSize={11} tickFormatter={formatCompactQar} />
                  <YAxis type="category" dataKey="name" stroke="#cbd5e1" fontSize={11} width={125} />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="totalAR" name="Total Receivable" fill="#06b6d4" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="overdueAR" name="Overdue AR" fill="#f59e0b" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary.charts.topSuppliers}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis type="number" stroke="#94a3b8" fontSize={11} tickFormatter={formatCompactQar} />
                  <YAxis type="category" dataKey="name" stroke="#cbd5e1" fontSize={11} width={125} />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="totalAP" name="Total Payable" fill="#8b5cf6" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="overdueAP" name="Overdue AP" fill="#f43f5e" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </LiquidCard>

        <LiquidCard variant="glass" padding="md">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <PieChartIcon className="w-4 h-4 text-purple-400" />
                <span>Expense Breakdown (Top Accounts YTD)</span>
              </h3>
              <p className="text-[11px] text-slate-400">COGS, Operating &amp; Finance expense share by GL account</p>
            </div>
            <span className="text-xs font-mono font-bold text-slate-200">
              {formatQAR(expenseTotalForPie, 0)}
            </span>
          </div>

          {summary.charts.expenseBreakdown.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">
              No posted expense balances in the selected period scope.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={summary.charts.expenseBreakdown}
                      dataKey="amount"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {summary.charts.expenseBreakdown.map((entry, idx) => (
                        <Cell key={entry.name} fill={EXPENSE_COLORS[idx % EXPENSE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 text-xs">
                {summary.charts.expenseBreakdown.map((item, idx) => {
                  const pct = expenseTotalForPie > 0 ? (item.amount / expenseTotalForPie) * 100 : 0;
                  return (
                    <div
                      key={item.name}
                      className="p-2 rounded-xl bg-slate-900/60 border border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            idx === 0
                              ? 'bg-cyan-500'
                              : idx === 1
                                ? 'bg-emerald-500'
                                : idx === 2
                                  ? 'bg-amber-500'
                                  : idx === 3
                                    ? 'bg-purple-500'
                                    : idx === 4
                                      ? 'bg-pink-500'
                                      : 'bg-slate-500'
                          }`}
                        />
                        <span className="text-slate-200 truncate">{item.name}</span>
                      </div>
                      <div className="text-right shrink-0 font-mono">
                        <div className="text-white font-semibold">{formatQAR(item.amount, 0)}</div>
                        <div className="text-[10px] text-slate-400">{pct.toFixed(1)}%</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </LiquidCard>
      </div>

      {/* Charts Row 3: Receivables Ageing + Budget vs Actual */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <LiquidCard variant="glass" padding="md">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Receipt className="w-4 h-4 text-amber-400" />
                <span>Receivables Ageing Distribution</span>
              </h3>
              <p className="text-[11px] text-slate-400">Customer open receivables by overdue bucket (QAR)</p>
            </div>
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-ar')}
              className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              AR Ageing Details
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.charts.arAgeingBuckets} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="bucket" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} tickFormatter={formatCompactQar} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="amount" name="Open AR" radius={[4, 4, 0, 0]}>
                  {summary.charts.arAgeingBuckets.map((b, idx) => (
                    <Cell
                      key={b.bucket}
                      fill={
                        idx === 0
                          ? '#10b981'
                          : idx === 1
                            ? '#06b6d4'
                            : idx === 2
                              ? '#f59e0b'
                              : idx === 3
                                ? '#fb923c'
                                : '#f43f5e'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </LiquidCard>

        <LiquidCard variant="glass" padding="md">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Scale className="w-4 h-4 text-cyan-400" />
                <span>Budget vs Actual (Operating Spend)</span>
              </h3>
              <p className="text-[11px] text-slate-400">
                Active fiscal year budget baseline vs actual posted expenses (QAR)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-budget')}
              className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              Open Budgets
            </button>
          </div>
          <div className="h-60 w-full">
            {summary.charts.budgetVsActual.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Create a fiscal year budget to view monthly variance trends.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={summary.charts.budgetVsActual} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} tickFormatter={formatCompactQar} />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="budgetExpense" name="Budget Expense" fill="#475569" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="actualExpense" name="Actual Expense" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                  <Line type="monotone" dataKey="actualRevenue" name="Actual Revenue" stroke="#10b981" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </LiquidCard>
      </div>

      {/* Alerts & Governance Section */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* All 8 Alert Categories Panel */}
        <div className="xl:col-span-2">
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-amber-400" />
                  <span>Financial Controls &amp; Action Alerts</span>
                </h3>
                <p className="text-[11px] text-slate-400">
                  PDCs, overdue AR, bank reconciliation, pending approvals, period close, tax{canViewPayrollPosting ? ', EOSB gap & payroll' : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(['all', 'critical', 'warning', 'info'] as const).map(sev => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer capitalize ${
                      severityFilter === sev
                        ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                        : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    {sev} ({severityCounts[sev]})
                  </button>
                ))}
              </div>
            </div>

            {visibleAlerts.length === 0 ? (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>No pending accounting control exceptions or upcoming deadlines in this filter view.</span>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                {visibleAlerts.map((alert: AccDashboardAlertItem) => (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => onSelectSubModule(alert.targetSubModule)}
                    className="w-full text-left p-3 rounded-xl bg-slate-900/65 hover:bg-slate-800/85 border border-slate-800 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${SEVERITY_BADGE[alert.severity]}`}>
                          {alert.categoryLabel}
                        </span>
                        <span className="font-semibold text-white">{alert.title}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1 truncate">{alert.detail}</div>
                    </div>
                    <div className="text-right shrink-0 flex items-center gap-2">
                      {typeof alert.amountQAR === 'number' && alert.amountQAR > 0 && (
                        <span className="font-mono font-bold text-slate-200">
                          {formatQAR(alert.amountQAR, 0)}
                        </span>
                      )}
                      <ArrowUpRight className="w-4 h-4 text-slate-400" />
                    </div>
                  </button>
                ))}
              </div>
            )}

            <div className="mt-3 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200/90 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>{TAX_ADVISORY_NOTE}</span>
            </div>
          </LiquidCard>
        </div>

        {/* Right Column: Entity Guardrails, Budget Utilization & Quick Module Links */}
        <div className="space-y-4">
          <LiquidCard variant="glass" padding="md">
            <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-cyan-400" />
              <span>Entity Profile &amp; Ledger Status</span>
            </h3>
            <div className="space-y-2 text-xs text-slate-300">
              <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800 flex justify-between gap-2">
                <span className="text-slate-400">Legal Entity</span>
                <span className="font-semibold text-white text-right truncate">{company.name || 'Not configured'}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800 flex justify-between gap-2">
                <span className="text-slate-400">CR / Tax Card</span>
                <span className="font-mono text-white">{company.crNumber || '—'} / {company.taxNumber || '—'}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800 flex justify-between gap-2">
                <span className="text-slate-400">COA / Periods / JVs</span>
                <span className="font-mono text-cyan-300">
                  {activePostingCount} A/C • {openPeriodsCount} Open • {postedJvCount} JVs
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800 flex justify-between gap-2">
                <span className="text-slate-400">USD Peg / VAT</span>
                <span className="font-mono text-emerald-300">
                  {getEffectiveFxRate(rateSettings, settings, 'USD').rateToQAR} QAR • {getEffectiveVatRule(rateSettings, settings).value.enabled ? 'VAT ON' : 'VAT OFF'}
                </span>
              </div>
            </div>
          </LiquidCard>

          <LiquidCard variant="glass" padding="md">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-cyan-400" />
                <span>Budget Threshold Alerts</span>
              </h3>
              <button
                type="button"
                onClick={() => onSelectSubModule('acc-budget')}
                className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
              >
                Manage
              </button>
            </div>
            {budgets.length === 0 ? (
              <p className="text-xs text-slate-400">
                No fiscal budgets created yet.
              </p>
            ) : budgetAlerts.length === 0 ? (
              <div className="text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>All active expense budgets are within threshold.</span>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                {budgetAlerts.slice(0, 4).map(al => (
                  <button
                    key={al.id}
                    type="button"
                    onClick={() => onSelectSubModule('acc-budget')}
                    className="w-full text-left p-2.5 rounded-xl bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{al.label}</div>
                      <div className="text-[11px] text-slate-400 font-mono truncate">
                        {formatQAR(roundQAR(al.actualQAR + al.committedQAR), 0)} / {formatQAR(al.budgetQAR, 0)}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${
                        al.severity === 'over'
                          ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                      }`}
                    >
                      {al.utilizationPct.toFixed(0)}%
                    </span>
                  </button>
                ))}
              </div>
            )}
          </LiquidCard>

          <LiquidCard variant="glass" padding="md">
            <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
              <Layers className="w-4 h-4 text-purple-400" />
              <span>Quick Accounting Modules</span>
            </h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={onOpenJournals}
                className="p-2 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-left text-slate-200 font-semibold flex items-center gap-2 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="truncate">Journals</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectSubModule('acc-reports')}
                className="p-2 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-left text-slate-200 font-semibold flex items-center gap-2 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">Reports (20)</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectSubModule('acc-coa')}
                className="p-2 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-left text-slate-200 font-semibold flex items-center gap-2 cursor-pointer"
              >
                <FolderTree className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="truncate">Chart of A/C</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectSubModule('acc-assets')}
                className="p-2 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-left text-slate-200 font-semibold flex items-center gap-2 cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                <span className="truncate">Fixed Assets</span>
              </button>
              {canViewPayrollPosting && (
                <button
                  type="button"
                  onClick={() => onSelectSubModule('acc-payroll-posting')}
                  className="p-2 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-left text-slate-200 font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Banknote className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">Payroll &amp; EOSB</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onSelectSubModule('acc-tax')}
                className="p-2 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-left text-slate-200 font-semibold flex items-center gap-2 cursor-pointer"
              >
                <Scale className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">Tax &amp; WHT</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectSubModule('acc-rules')}
                className="p-2 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-left text-slate-200 font-semibold flex items-center gap-2 cursor-pointer"
              >
                <Scale className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="truncate">Rules &amp; Rates</span>
              </button>
            </div>
          </LiquidCard>
        </div>
      </div>
    </div>
  );
};
