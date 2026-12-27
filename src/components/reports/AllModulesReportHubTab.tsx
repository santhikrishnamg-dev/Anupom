import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Calculator,
  FileText,
  Landmark,
  Layers,
  Lock,
  Package,
  Printer,
  RefreshCw,
  Sliders,
  TrendingDown,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  ACC_REPORT_CATALOG,
  AccActor,
  AccReportCategory,
  AccReportId,
  generateFinancialReport,
  PrintableReportDocument,
} from '../../services/accounting';
import { ApprovalWorkflowConfig, CompanyProfile } from '../../types';
import {
  exportAccountingReportToExcel,
  exportAccountingReportToPdf,
  formatReportCellText,
  printAccountingReportViaIframe,
  resolveAccountingSignOffs,
} from '../../utils/accountingReportExports';
import { formatQAR, getQatarTodayISO } from '../../utils/qatarDateMoney';
import { CustomReportDatasetId } from '../../services/reports/customReportBuilderService';
import {
  LiveAccountingReportingSnapshot,
  LiveHRReportingSnapshot,
} from '../../services/reports/misAndCustomReportService';
import { ExcelDownloadIcon, PdfDownloadIcon } from '../FileDownloadIcons';

export type BuiltInReportRouteTab = 'mis' | 'custom' | 'all-modules' | 'hrmis-executive' | 'employee' | 'payroll' | 'documents' | 'attrition' | 'ctc';

interface AllModulesReportHubTabProps {
  company: CompanyProfile;
  hrSnapshot: LiveHRReportingSnapshot;
  accSnapshot: LiveAccountingReportingSnapshot;
  workflowConfigs: ApprovalWorkflowConfig[];
  actor: AccActor;
  canViewFinancial: boolean;
  canAccessAccounting: boolean;
  onRefreshSync: () => Promise<void>;
  isSyncing: boolean;
  onNavigateTab: (tab: BuiltInReportRouteTab) => void;
  onOpenCustomDataset: (datasetId: CustomReportDatasetId) => void;
}

const ACC_CATEGORIES: AccReportCategory[] = [
  'Core Statements',
  'Books & Registers',
  'Sub-Ledgers & Operations',
  'Governance & Ratios',
];

export const AllModulesReportHubTab: React.FC<AllModulesReportHubTabProps> = ({
  company,
  hrSnapshot,
  accSnapshot,
  workflowConfigs,
  actor,
  canViewFinancial,
  canAccessAccounting,
  onRefreshSync,
  isSyncing,
  onNavigateTab,
  onOpenCustomDataset,
}) => {
  const [selectedAccCategory, setSelectedAccCategory] = useState<AccReportCategory | 'All'>('All');
  const [fiscalYearId, setFiscalYearId] = useState<string>(() => {
    const openFy = accSnapshot.fiscalYears.find(f => f.status === 'Open');
    return openFy?.id || accSnapshot.fiscalYears[0]?.id || '';
  });
  const [periodMode, setPeriodMode] = useState<'FY' | 'THROUGH_PERIOD' | 'SINGLE_PERIOD'>('FY');
  const [periodId, setPeriodId] = useState<string>('');
  const [previewDoc, setPreviewDoc] = useState<PrintableReportDocument | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const activeFyId = fiscalYearId || accSnapshot.fiscalYears.find(f => f.status === 'Open')?.id || accSnapshot.fiscalYears[0]?.id || '';
  const fyPeriods = useMemo(
    () =>
      accSnapshot.periods
        .filter(p => p.fiscalYearId === activeFyId)
        .sort((a, b) => a.periodNumber - b.periodNumber),
    [accSnapshot.periods, activeFyId]
  );

  const signoffs = useMemo(
    () => resolveAccountingSignOffs({ actor, settings: accSnapshot.settings, workflowConfigs }),
    [actor, accSnapshot.settings, workflowConfigs]
  );

  const runLiveAccountingStatement = (reportId: AccReportId) => {
    if (!canAccessAccounting && !canViewFinancial) return;
    setPreviewLoading(true);
    try {
      const doc = generateFinancialReport(
        reportId,
        {
          fiscalYearId: activeFyId,
          periodMode,
          periodId: periodId || fyPeriods[fyPeriods.length - 1]?.id,
          comparativeFiscalYearId: 'NONE',
        },
        {
          company,
          accounts: accSnapshot.accounts,
          fiscalYears: accSnapshot.fiscalYears,
          periods: accSnapshot.periods,
          balances: accSnapshot.balances,
          journals: accSnapshot.journals,
          settings: accSnapshot.settings,
          rateSettings: accSnapshot.rateSettings,
          customers: accSnapshot.customers,
          arInvoices: accSnapshot.arInvoices,
          arReceipts: accSnapshot.arReceipts,
          arWriteOffs: accSnapshot.arWriteOffs,
          vendors: hrSnapshot.vendors,
          vendorProfiles: accSnapshot.vendorProfiles,
          apBills: accSnapshot.apBills,
          apPayments: accSnapshot.apPayments,
          purchaseOrders: hrSnapshot.purchaseOrders,
          bankAccounts: accSnapshot.bankAccounts,
          bankStatements: accSnapshot.bankStatements,
          bankStatementLines: accSnapshot.bankStatementLines,
          cheques: accSnapshot.cheques,
          assets: hrSnapshot.assets,
          assetOverlays: accSnapshot.assetOverlays,
          assetCategoryMappings: accSnapshot.assetCategoryMappings,
          depreciationRuns: accSnapshot.depreciationRuns,
          taxComputations: accSnapshot.taxComputations,
          whtRemittances: accSnapshot.whtRemittances,
          budgets: accSnapshot.budgets,
          employees: hrSnapshot.employees,
          payrollApprovals: hrSnapshot.payrollApprovals,
          payrollPostings: accSnapshot.payrollPostings,
          finalSettlements: hrSnapshot.finalSettlements,
          separationRequests: hrSnapshot.separationRequests,
          loans: hrSnapshot.loans,
          canViewPayrollPosting: canViewFinancial,
        }
      );
      setPreviewDoc(doc);
    } finally {
      setPreviewLoading(false);
    }
  };

  const moduleCards: Array<{
    id: string;
    title: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
    liveMetricLabel: string;
    liveMetricValue: string;
    secondaryMetric: string;
    builtInTab?: BuiltInReportRouteTab;
    builtInLabel?: string;
    customDatasetId?: CustomReportDatasetId;
    restricted?: boolean;
  }> = [
    {
      id: 'mod-mis',
      title: 'Monthly MIS Executive Pack',
      description: 'Unified monthly KPI, GL profit & loss, HR attrition, WPS payroll, EOSB and operations report.',
      icon: Layers,
      liveMetricLabel: 'Live Period',
      liveMetricValue: getQatarTodayISO().slice(0, 7),
      secondaryMetric: `${hrSnapshot.departments.length} Departments · ${hrSnapshot.projects.length} Projects`,
      builtInTab: 'mis',
      builtInLabel: 'Open Monthly MIS',
    },
    {
      id: 'mod-hrmis-manpower',
      title: 'HRMIS Executive Manpower Variance',
      description: 'Project Manpower (Actual vs. Required) fed directly by Approved Manpower Planning requirements & live allocations.',
      icon: Users,
      liveMetricLabel: 'Active Projects',
      liveMetricValue: `${hrSnapshot.projects.filter(p => p.status === 'Active').length} Projects`,
      secondaryMetric: `Live Variance · Approved Plan Ingestion`,
      builtInTab: 'hrmis-executive',
      builtInLabel: 'Open HRMIS Report',
    },
    {
      id: 'mod-hr',
      title: 'Human Resources & Workforce',
      description: 'Department, category, designation headcount, joiners, attendance, overtime and leave reports.',
      icon: Users,
      liveMetricLabel: 'Workforce Directory',
      liveMetricValue: `${hrSnapshot.employees.length} Staff`,
      secondaryMetric: `${hrSnapshot.attendanceRecords.length} Attendance · ${hrSnapshot.leaveRequests.length} Leaves`,
      builtInTab: 'employee',
      builtInLabel: 'Employee Report',
      customDatasetId: 'hr_employees',
    },
    {
      id: 'mod-payroll',
      title: 'Payroll, WPS & CTC Matrix',
      description: 'Monthly salary ledger, OT earnings, leave salary, deductions, WPS SIF bank files and CTC matrix.',
      icon: Calculator,
      liveMetricLabel: 'Monthly Gross Pool',
      liveMetricValue: canViewFinancial
        ? formatQAR(hrSnapshot.employees.filter(e => e.status === 'Active' || e.status === 'Probation' || e.status === 'On Leave').reduce((s, e) => s + Number(e.grossSalary || 0), 0))
        : 'Restricted',
      secondaryMetric: `${Object.keys(hrSnapshot.payrollApprovals || {}).length} Payroll Periods Logged`,
      builtInTab: 'payroll',
      builtInLabel: 'Payroll Report',
      customDatasetId: 'hr_payroll_monthly',
      restricted: !canViewFinancial,
    },
    {
      id: 'mod-compliance',
      title: 'Compliance, QID Docs & EOSB',
      description: 'Qatar Labour Law No. 14 QID/Passport/Gate Pass expiry audit, separations & Art. 54 EOSB liability.',
      icon: FileText,
      liveMetricLabel: 'Tracked Documents',
      liveMetricValue: `${hrSnapshot.documents.length} Docs`,
      secondaryMetric: `${hrSnapshot.separationRequests.length} Separations · ${hrSnapshot.finalSettlements.length} Settlements`,
      builtInTab: 'documents',
      builtInLabel: 'Compliance Audit',
      customDatasetId: 'hr_documents_compliance',
    },
    {
      id: 'mod-attrition',
      title: 'Attrition, Separations & DCF',
      description: 'Monthly and annualized staff turnover curves, department retention and exit settlement summaries.',
      icon: TrendingDown,
      liveMetricLabel: 'Exit Records',
      liveMetricValue: `${hrSnapshot.separationRequests.length} Exits`,
      secondaryMetric: `${hrSnapshot.recruitmentCandidates.length} Pipeline Candidates`,
      builtInTab: 'attrition',
      builtInLabel: 'Attrition Report',
      customDatasetId: 'hr_separations',
    },
    {
      id: 'mod-accounts',
      title: 'Accounts & General Ledger',
      description: 'Chart of accounts, live trial balance, posted journals, AR/AP ageing, budgets & GL bridges.',
      icon: Landmark,
      liveMetricLabel: 'Chart of Accounts',
      liveMetricValue: `${accSnapshot.accounts.length} Accounts`,
      secondaryMetric: `${accSnapshot.journals.length} Vouchers · ${accSnapshot.arInvoices.length} AR · ${accSnapshot.apBills.length} AP`,
      customDatasetId: 'acc_trial_balance',
      restricted: !canAccessAccounting && !canViewFinancial,
    },
    {
      id: 'mod-projects',
      title: 'Projects & Contract Revenue',
      description: 'Active contracts, project billing invoices, advances, retentions and daily progress reports.',
      icon: Briefcase,
      liveMetricLabel: 'Active Projects',
      liveMetricValue: `${hrSnapshot.projects.filter(p => p.status === 'Active').length} / ${hrSnapshot.projects.length}`,
      secondaryMetric: `${hrSnapshot.projectRevenues.length} Invoices · ${hrSnapshot.dailyProgressReports.length} DPRs`,
      customDatasetId: 'ops_projects_revenue',
    },
    {
      id: 'mod-procurement',
      title: 'Procurement (PR, LPO & Vendors)',
      description: 'Purchase requisitions, approved LPOs, open commitments and supplier expenditure register.',
      icon: FileText,
      liveMetricLabel: 'PRs & LPOs',
      liveMetricValue: `${hrSnapshot.purchaseRequests.length} PR · ${hrSnapshot.purchaseOrders.length} LPO`,
      secondaryMetric: `${hrSnapshot.vendors.length} Registered Vendors`,
      customDatasetId: 'ops_procurement',
    },
    {
      id: 'mod-assets',
      title: 'Assets, Inventory & Fleet Costs',
      description: 'Warehouse stock valuation, consumables issued, fixed assets, fuel logs, workshop services & fines.',
      icon: Package,
      liveMetricLabel: 'Stock & Fleet Units',
      liveMetricValue: `${hrSnapshot.inventoryItems.length} SKUs · ${hrSnapshot.assets.length} Assets`,
      secondaryMetric: `${hrSnapshot.fleetFuelEntries.length} Fuel · ${hrSnapshot.fleetServiceRecords.length} Services`,
      customDatasetId: 'ops_fleet',
    },
  ];

  const visibleAccCatalog = ACC_REPORT_CATALOG.filter(item => {
    if (item.salaryConfidential && !canViewFinancial) return false;
    return selectedAccCategory === 'All' || item.category === selectedAccCategory;
  });

  return (
    <div className="space-y-6">
      {/* Top Status & Sync Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight">
            All-Module Real-Time Report Directory
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Every ERP module is live-linked here. Launch any module report, run custom filters, or generate IFRS financial statements directly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onRefreshSync()}
            disabled={isSyncing}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Refreshing...' : 'Sync All Modules'}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('custom')}
            className="px-3.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Open Custom Report Builder</span>
          </button>
        </div>
      </div>

      {/* All-Module Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {moduleCards.map(card => {
          const Icon = card.icon;
          return (
            <div
              key={card.id}
              className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-slate-700 transition"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-cyan-400">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white leading-tight">{card.title}</h3>
                      <span className="text-[10px] text-slate-400 uppercase tracking-wider">{card.liveMetricLabel}</span>
                    </div>
                  </div>
                  {card.restricted && <Lock className="w-4 h-4 text-amber-400 shrink-0" />}
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">{card.description}</p>

                <div className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between">
                  <span className="text-sm font-bold text-white font-mono tabular-nums">{card.liveMetricValue}</span>
                  <span className="text-[11px] text-slate-400">{card.secondaryMetric}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                {card.builtInTab && !card.restricted && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab(card.builtInTab!)}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer text-center"
                  >
                    {card.builtInLabel}
                  </button>
                )}
                {card.customDatasetId && !card.restricted && (
                  <button
                    type="button"
                    onClick={() => onOpenCustomDataset(card.customDatasetId!)}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-xs font-semibold cursor-pointer text-center"
                  >
                    Custom Builder
                  </button>
                )}
                {card.restricted && (
                  <span className="text-[11px] text-amber-400">Restricted to authorized Financial / HR roles</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Accounting & IFRS Financial Statements Launcher */}
      {(canAccessAccounting || canViewFinancial) && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Landmark className="w-4 h-4 text-amber-400" />
                <span>IFRS Accounting &amp; Statutory Statements ({visibleAccCatalog.length} Live Reports)</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Generated directly from live GL balances, journals, AR/AP sub-ledgers, Fixed Assets, Payroll &amp; Qatar Tax schedules.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={activeFyId}
                onChange={e => {
                  setFiscalYearId(e.target.value);
                  setPeriodId('');
                }}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-amber-300 font-semibold"
              >
                {accSnapshot.fiscalYears.map(fy => (
                  <option key={fy.id} value={fy.id}>
                    {fy.code} ({fy.status})
                  </option>
                ))}
              </select>

              <select
                value={periodMode}
                onChange={e => setPeriodMode(e.target.value as any)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200"
              >
                <option value="FY">Full Fiscal Year</option>
                <option value="THROUGH_PERIOD">YTD Through Period</option>
                <option value="SINGLE_PERIOD">Single Month</option>
              </select>

              {periodMode !== 'FY' && (
                <select
                  value={periodId || fyPeriods[fyPeriods.length - 1]?.id || ''}
                  onChange={e => setPeriodId(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200"
                >
                  {fyPeriods.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedAccCategory('All')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                selectedAccCategory === 'All'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700'
              }`}
            >
              All Statements
            </button>
            {ACC_CATEGORIES.map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedAccCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  selectedAccCategory === cat
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {visibleAccCatalog.map(rep => (
              <button
                key={rep.id}
                type="button"
                onClick={() => runLiveAccountingStatement(rep.id)}
                disabled={previewLoading}
                className="text-left bg-slate-950 hover:bg-slate-800/80 border border-slate-800 hover:border-cyan-500/40 rounded-xl p-3.5 transition space-y-1.5 cursor-pointer"
              >
                <div className="text-[10px] uppercase tracking-wider text-cyan-400 font-semibold">{rep.category}</div>
                <div className="text-xs font-bold text-white leading-snug">{rep.titleEn}</div>
                <div className="text-[11px] text-slate-500 line-clamp-2">{rep.subtitle}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Inline IFRS Statement Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  {previewDoc.titleEn} <span className="text-cyan-400 font-normal text-sm">{previewDoc.titleAr}</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {previewDoc.periodLabel} · {previewDoc.filterSummary}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportAccountingReportToExcel({ doc: previewDoc, company, signoffs })}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <ExcelDownloadIcon size={14} />
                  <span>Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportAccountingReportToPdf({ doc: previewDoc, company, signoffs })}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <PdfDownloadIcon size={14} />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => printAccountingReportViaIframe({ doc: previewDoc, company, signoffs })}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {previewDoc.summaryCards && previewDoc.summaryCards.length > 0 && (
              <div className="px-5 py-3 bg-slate-950/60 border-b border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3">
                {previewDoc.summaryCards.map((c, idx) => (
                  <div key={idx} className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
                    <div className="text-[10px] uppercase text-slate-400 font-semibold">{c.label}</div>
                    <div className="text-sm font-bold text-white font-mono tabular-nums mt-0.5">{c.value}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex-1 overflow-auto p-5">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider sticky top-0">
                  <tr>
                    {previewDoc.columns.map(col => (
                      <th
                        key={col.key}
                        className={`py-2.5 px-3 ${
                          col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                        }`}
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {previewDoc.rows.map(r => (
                    <tr
                      key={r.id}
                      className={
                        r.rowType === 'section'
                          ? 'bg-slate-800/60 font-bold text-cyan-300'
                          : r.rowType === 'total'
                            ? 'bg-slate-950 font-bold text-emerald-400 border-t-2 border-slate-700'
                            : r.rowType === 'subtotal'
                              ? 'bg-slate-950/70 font-semibold text-white'
                              : 'hover:bg-slate-800/40'
                      }
                    >
                      {previewDoc.columns.map(col => (
                        <td
                          key={col.key}
                          className={`py-2 px-3 ${
                            col.align === 'right'
                              ? 'text-right font-mono tabular-nums'
                              : col.align === 'center'
                                ? 'text-center'
                                : 'text-left'
                          }`}
                        >
                          {formatReportCellText(r.cells[col.key], col)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
