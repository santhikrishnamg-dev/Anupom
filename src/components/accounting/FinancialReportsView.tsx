import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Briefcase,
  Eye,
  FileDown,
  FileSpreadsheet,
  FolderKanban,
  Layers,
  Lock,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { LiquidCard } from '../../design-system/LiquidCard';
import {
  ACC_REPORT_CATALOG,
  AccAccount,
  AccActor,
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
  AccCostCentreRef,
  AccCustomer,
  AccFiscalYear,
  AccJournalVoucher,
  AccPayrollPosting,
  AccPeriod,
  AccRateSettings,
  AccReportCategory,
  AccReportFilter,
  AccReportId,
  AccSettings,
  AccTaxComputation,
  AccVendorProfile,
  AccWhtRemittance,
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
  fetchBudgets,
  fetchCheques,
  fetchDepreciationRuns,
  fetchPayrollPostings,
  fetchTaxComputations,
  fetchVendorProfiles,
  fetchWhtRemittances,
  formatDDMMYYYY,
  generateFinancialReport,
  ReportGenerationDataset,
  resolveReportPeriodScope,
} from '../../services/accounting';
import {
  ApprovalWorkflowConfig,
  CompanyAsset,
  CompanyDepartment,
  CompanyProfile,
  CompanyProject,
  Employee,
  FinalSettlementRecord,
  LoanRecord,
  MonthlyPayrollApproval,
  PurchaseOrder,
  Vendor,
} from '../../types';
import {
  exportAccountingReportToExcel,
  exportAccountingReportToPdf,
  exportManagementPackPdf,
  formatReportCellText,
  printAccountingReportViaIframe,
  resolveAccountingSignOffs,
} from '../../utils/accountingReportExports';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import { OfficialLetterHead } from '../OfficialLetterHead';
import { JournalDetailModal } from './JournalDetailModal';

interface FinancialReportsViewProps {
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
  departments: CompanyDepartment[];
  vendors: Vendor[];
  purchaseOrders: PurchaseOrder[];
  assets: CompanyAsset[];
  employees: Employee[];
  payrollApprovals: Record<string, MonthlyPayrollApproval>;
  finalSettlements: FinalSettlementRecord[];
  separationRequests?: import('../../types').SeparationRequest[];
  loans: LoanRecord[];
  taxComputations: AccTaxComputation[];
  whtRemittances: AccWhtRemittance[];
  budgets: AccBudget[];
  apBills: AccApBill[];
  apPayments: AccApPayment[];
  payrollPostings: AccPayrollPosting[];
  workflowConfigs: ApprovalWorkflowConfig[];
  currentUser?: Employee | null;
  currentRole: string;
  actor: AccActor;
  canViewPayrollPosting: boolean;
  canCreateJournalDraft: boolean;
  canPostOrReverseJournal: boolean;
  onRefreshLedger: () => Promise<void>;
}

const CATEGORIES: AccReportCategory[] = [
  'Core Statements',
  'Books & Registers',
  'Sub-Ledgers & Operations',
  'Governance & Ratios',
];

export const FinancialReportsView: React.FC<FinancialReportsViewProps> = ({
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
  departments,
  vendors,
  purchaseOrders,
  assets,
  employees,
  payrollApprovals,
  finalSettlements,
  separationRequests,
  loans,
  taxComputations: propTaxComputations,
  whtRemittances: propWhtRemittances,
  budgets: propBudgets,
  apBills: propApBills,
  apPayments: propApPayments,
  payrollPostings: propPayrollPostings,
  workflowConfigs,
  currentUser,
  currentRole,
  actor,
  canViewPayrollPosting,
  canCreateJournalDraft,
  canPostOrReverseJournal,
  onRefreshLedger,
}) => {
  const defaultFy = useMemo(
    () =>
      fiscalYears.find(f => f.status === 'Open') ||
      [...fiscalYears].sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ||
      null,
    [fiscalYears]
  );

  const [selectedReportId, setSelectedReportId] = useState<AccReportId>('income-statement');
  const [filter, setFilter] = useState<AccReportFilter>(() => ({
    fiscalYearId: defaultFy?.id || '',
    periodMode: 'FY',
    periodId: '',
    fromDate: defaultFy?.startDate || `${getQatarTodayISO().slice(0, 4)}-01-01`,
    toDate: defaultFy?.endDate || getQatarTodayISO(),
    comparativeFiscalYearId: '',
    costCentre: '',
    project: '',
    department: '',
  }));

  useEffect(() => {
    if (!filter.fiscalYearId && defaultFy?.id) {
      setFilter(prev => ({
        ...prev,
        fiscalYearId: defaultFy.id,
        fromDate: defaultFy.startDate,
        toDate: defaultFy.endDate,
      }));
    }
  }, [defaultFy, filter.fiscalYearId]);

  const [selectedLedgerAccountId, setSelectedLedgerAccountId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showLetterheadPreview, setShowLetterheadPreview] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Lazy sub-ledger state
  const [subLoading, setSubLoading] = useState<boolean>(true);
  const [customers, setCustomers] = useState<AccCustomer[]>([]);
  const [arInvoices, setArInvoices] = useState<AccArInvoice[]>([]);
  const [arReceipts, setArReceipts] = useState<AccArReceipt[]>([]);
  const [arWriteOffs, setArWriteOffs] = useState<AccArWriteOff[]>([]);
  const [vendorProfiles, setVendorProfiles] = useState<AccVendorProfile[]>([]);
  const [apBills, setApBills] = useState<AccApBill[]>(propApBills);
  const [apPayments, setApPayments] = useState<AccApPayment[]>(propApPayments);
  const [bankAccounts, setBankAccounts] = useState<AccBankAccount[]>([]);
  const [bankStatements, setBankStatements] = useState<AccBankStatement[]>([]);
  const [bankStatementLines, setBankStatementLines] = useState<AccBankStatementLine[]>([]);
  const [cheques, setCheques] = useState<AccCheque[]>([]);
  const [assetOverlays, setAssetOverlays] = useState<AccAssetAccounting[]>([]);
  const [assetCategoryMappings, setAssetCategoryMappings] = useState<AccAssetCategoryMapping[]>([]);
  const [depreciationRuns, setDepreciationRuns] = useState<AccAssetDepreciationRun[]>([]);
  const [taxComputations, setTaxComputations] = useState<AccTaxComputation[]>(propTaxComputations);
  const [whtRemittances, setWhtRemittances] = useState<AccWhtRemittance[]>(propWhtRemittances);
  const [budgets, setBudgets] = useState<AccBudget[]>(propBudgets);
  const [payrollPostings, setPayrollPostings] = useState<AccPayrollPosting[]>(propPayrollPostings);

  // Drill-down modals
  const [drillAccount, setDrillAccount] = useState<AccAccount | null>(null);
  const [drillJournal, setDrillJournal] = useState<AccJournalVoucher | null>(null);

  const loadSubLedgerData = useCallback(async () => {
    setSubLoading(true);
    try {
      const [
        custs,
        invs,
        rcpts,
        woffs,
        vps,
        bills,
        pays,
        bAccts,
        bStmts,
        bLines,
        chqs,
        aOv,
        aMap,
        depRuns,
        txComps,
        whtRems,
        bdgs,
        payPosts,
      ] = await Promise.all([
        fetchArCustomers().catch(() => [] as AccCustomer[]),
        fetchArInvoices().catch(() => [] as AccArInvoice[]),
        fetchArReceipts().catch(() => [] as AccArReceipt[]),
        fetchArWriteOffs().catch(() => [] as AccArWriteOff[]),
        fetchVendorProfiles().catch(() => [] as AccVendorProfile[]),
        propApBills.length ? Promise.resolve(propApBills) : fetchApBills().catch(() => [] as AccApBill[]),
        propApPayments.length ? Promise.resolve(propApPayments) : fetchApPayments().catch(() => [] as AccApPayment[]),
        fetchBankAccounts().catch(() => [] as AccBankAccount[]),
        fetchBankStatements().catch(() => [] as AccBankStatement[]),
        fetchBankStatementLines().catch(() => [] as AccBankStatementLine[]),
        fetchCheques().catch(() => [] as AccCheque[]),
        fetchAssetAccountingOverlays().catch(() => [] as AccAssetAccounting[]),
        fetchAssetCategoryMappings().catch(() => [] as AccAssetCategoryMapping[]),
        fetchDepreciationRuns().catch(() => [] as AccAssetDepreciationRun[]),
        propTaxComputations.length ? Promise.resolve(propTaxComputations) : fetchTaxComputations().catch(() => [] as AccTaxComputation[]),
        propWhtRemittances.length ? Promise.resolve(propWhtRemittances) : fetchWhtRemittances().catch(() => [] as AccWhtRemittance[]),
        propBudgets.length ? Promise.resolve(propBudgets) : fetchBudgets().catch(() => [] as AccBudget[]),
        canViewPayrollPosting
          ? (propPayrollPostings.length ? Promise.resolve(propPayrollPostings) : fetchPayrollPostings().catch(() => [] as AccPayrollPosting[]))
          : Promise.resolve([] as AccPayrollPosting[]),
      ]);
      setCustomers(custs);
      setArInvoices(invs);
      setArReceipts(rcpts);
      setArWriteOffs(woffs);
      setVendorProfiles(vps);
      setApBills(bills);
      setApPayments(pays);
      setBankAccounts(bAccts);
      setBankStatements(bStmts);
      setBankStatementLines(bLines);
      setCheques(chqs);
      setAssetOverlays(aOv);
      setAssetCategoryMappings(aMap);
      setDepreciationRuns(depRuns);
      setTaxComputations(txComps);
      setWhtRemittances(whtRems);
      setBudgets(bdgs);
      setPayrollPostings(payPosts);
    } finally {
      setSubLoading(false);
    }
  }, [
    canViewPayrollPosting,
    propApBills,
    propApPayments,
    propTaxComputations,
    propWhtRemittances,
    propBudgets,
    propPayrollPostings,
  ]);

  useEffect(() => {
    loadSubLedgerData();
  }, [loadSubLedgerData]);

  const authorizedCatalog = useMemo(
    () => ACC_REPORT_CATALOG.filter(r => !r.salaryConfidential || canViewPayrollPosting),
    [canViewPayrollPosting]
  );

  useEffect(() => {
    if (selectedReportId === 'payroll-cost-summary' && !canViewPayrollPosting) {
      setSelectedReportId('income-statement');
    }
  }, [selectedReportId, canViewPayrollPosting]);

  const dataset: ReportGenerationDataset = useMemo(
    () => ({
      company,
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
      bankStatements,
      bankStatementLines,
      cheques,
      assets,
      assetOverlays,
      assetCategoryMappings,
      depreciationRuns,
      taxComputations,
      whtRemittances,
      budgets,
      employees,
      payrollApprovals,
      payrollPostings,
      finalSettlements,
      separationRequests,
      loans,
      canViewPayrollPosting,
    }),
    [
      company,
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
      bankStatements,
      bankStatementLines,
      cheques,
      assets,
      assetOverlays,
      assetCategoryMappings,
      depreciationRuns,
      taxComputations,
      whtRemittances,
      budgets,
      employees,
      payrollApprovals,
      payrollPostings,
      finalSettlements,
      separationRequests,
      loans,
      canViewPayrollPosting,
    ]
  );

  const scope = useMemo(
    () => resolveReportPeriodScope({ filter, fiscalYears, periods }),
    [filter, fiscalYears, periods]
  );

  const reportDoc = useMemo(
    () =>
      generateFinancialReport(selectedReportId, filter, dataset, {
        selectedLedgerAccountId: selectedLedgerAccountId || undefined,
      }),
    [selectedReportId, filter, dataset, selectedLedgerAccountId]
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return reportDoc.rows;
    return reportDoc.rows.filter(r => {
      if (r.rowType === 'section' || r.rowType === 'total') return true;
      return Object.values(r.cells).some(v => String(v ?? '').toLowerCase().includes(q));
    });
  }, [reportDoc.rows, searchQuery]);

  const signoffs = useMemo(
    () => resolveAccountingSignOffs({ actor, settings, workflowConfigs }),
    [actor, settings, workflowConfigs]
  );

  const fyPeriods = useMemo(
    () =>
      periods
        .filter(p => p.fiscalYearId === (scope.fiscalYear?.id || ''))
        .sort((a, b) => a.periodNumber - b.periodNumber),
    [periods, scope.fiscalYear?.id]
  );

  const postingAccounts = useMemo(
    () =>
      accounts
        .filter(a => a.level === 'Posting')
        .sort((a, b) => a.code.localeCompare(b.code)),
    [accounts]
  );

  const projectNames = useMemo(
    () => Array.from(new Set(projects.map(p => p.name).filter(Boolean))).sort(),
    [projects]
  );

  const departmentNames = useMemo(
    () => Array.from(new Set(departments.map(d => d.name).filter(Boolean))).sort(),
    [departments]
  );

  const drillAccountVouchers = useMemo(() => {
    if (!drillAccount) return [];
    const ccF = (filter.costCentre || '').trim().toLowerCase();
    const prjF = (filter.project || '').trim().toLowerCase();
    const deptF = (filter.department || '').trim().toLowerCase();

    return journals
      .filter(j => {
        if (j.status !== 'Posted' && j.status !== 'Reversed') return false;
        if (filter.periodMode !== 'DATE_RANGE' && scope.fiscalYear && j.fiscalYearId !== scope.fiscalYear.id) {
          return false;
        }
        if (j.journalDate < scope.fromDate || j.journalDate > scope.toDate) return false;
        return j.lines.some(l => {
          if (l.accountId !== drillAccount.id) return false;
          if (ccF && (l.costCentre || '').toLowerCase() !== ccF && (l.department || '').toLowerCase() !== ccF) {
            return false;
          }
          if (prjF && (l.project || '').toLowerCase() !== prjF) return false;
          if (deptF && (l.department || '').toLowerCase() !== deptF && (l.costCentre || '').toLowerCase() !== deptF) {
            return false;
          }
          return true;
        });
      })
      .sort((a, b) => b.journalDate.localeCompare(a.journalDate));
  }, [drillAccount, journals, filter, scope]);

  const handleExportPdf = async () => {
    setBusyAction('pdf');
    setErrorMessage(null);
    try {
      await exportAccountingReportToPdf({ doc: reportDoc, company, signoffs });
      setStatusMessage(`Exported "${reportDoc.titleEn}" to PDF.`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to export PDF.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportExcel = async () => {
    setBusyAction('excel');
    setErrorMessage(null);
    try {
      await exportAccountingReportToExcel({ doc: reportDoc, company, signoffs });
      setStatusMessage(`Exported "${reportDoc.titleEn}" to Excel (.xlsx).`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to export Excel.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrint = () => {
    setErrorMessage(null);
    const ok = printAccountingReportViaIframe({ doc: reportDoc, company, signoffs });
    if (!ok) {
      setErrorMessage('Print preview could not be launched in this browser frame.');
    } else {
      setStatusMessage(`Sent "${reportDoc.titleEn}" to Official Letterhead print frame.`);
    }
  };

  const handleExportManagementPack = async () => {
    setBusyAction('pack');
    setErrorMessage(null);
    try {
      const packIds = authorizedCatalog.filter(r => r.includeInManagementPack).map(r => r.id);
      const packDocs = packIds.map(id => generateFinancialReport(id, filter, dataset));
      await exportManagementPackPdf({
        docs: packDocs,
        company,
        periodLabel: scope.periodLabel,
        filterSummary: reportDoc.filterSummary,
        signoffs,
      });
      setStatusMessage(`Generated Consolidated Management Pack PDF (${packDocs.length} reports).`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to generate Management Pack PDF.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRowDrill = (rowId: string, drillAccountId?: string, drillJournalId?: string) => {
    if (drillJournalId) {
      const j = journals.find(x => x.id === drillJournalId);
      if (j) {
        setDrillJournal(j);
        return;
      }
    }
    if (drillAccountId) {
      const acc = accounts.find(a => a.id === drillAccountId);
      if (acc) {
        setDrillAccount(acc);
        return;
      }
    }
    void rowId;
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar: Management Pack + Export Actions */}
      <LiquidCard variant="glass" padding="md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-black text-white">Financial Reports Hub</h2>
              <span className="text-xs font-bold text-cyan-300" dir="rtl">
                مركز التقارير والقوائم المالية
              </span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-300">
                {authorizedCatalog.length} Authorised Reports
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Aggregates from <code className="text-cyan-300">acc_balances</code> for instant reporting with voucher-level drill-down, IFRS comparatives, Arabic RTL labels &amp; Official Letterhead exports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await Promise.all([onRefreshLedger(), loadSubLedgerData()]);
              }}
              disabled={subLoading}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${subLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setShowLetterheadPreview(v => !v)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                showLetterheadPreview
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{showLetterheadPreview ? 'Table View' : 'Letterhead Preview'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-cyan-300" />
              <span>Print</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleExportExcel}
              className="px-3 py-1.5 rounded-xl bg-emerald-600/80 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{busyAction === 'excel' ? 'Exporting...' : 'Excel'}</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleExportPdf}
              className="px-3 py-1.5 rounded-xl bg-cyan-600/85 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{busyAction === 'pdf' ? 'Building PDF...' : 'PDF'}</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleExportManagementPack}
              className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-lg"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{busyAction === 'pack' ? 'Compiling Pack...' : 'Management Pack PDF'}</span>
            </button>
          </div>
        </div>

        {/* Report Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 mt-4 pt-3 border-t border-slate-800/80 text-xs">
          <div>
            <label className="block text-[10px] uppercase text-slate-400 font-bold mb-1">Fiscal Year</label>
            <select
              value={filter.fiscalYearId}
              onChange={e => {
                const fy = fiscalYears.find(f => f.id === e.target.value);
                setFilter(prev => ({
                  ...prev,
                  fiscalYearId: e.target.value,
                  periodId: '',
                  fromDate: fy?.startDate || prev.fromDate,
                  toDate: fy?.endDate || prev.toDate,
                }));
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
            >
              {fiscalYears.map(f => (
                <option key={f.id} value={f.id}>
                  {f.code} ({f.status})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase text-slate-400 font-bold mb-1">Period Scope</label>
            <select
              value={filter.periodMode}
              onChange={e =>
                setFilter(prev => ({
                  ...prev,
                  periodMode: e.target.value as AccReportFilter['periodMode'],
                  periodId: prev.periodId || fyPeriods[fyPeriods.length - 1]?.id || '',
                }))
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
            >
              <option value="FY">Full Fiscal Year</option>
              <option value="THROUGH_PERIOD">YTD Through Period</option>
              <option value="SINGLE_PERIOD">Single Period</option>
              <option value="DATE_RANGE">Custom Date Range</option>
            </select>
          </div>

          {filter.periodMode === 'DATE_RANGE' ? (
            <>
              <div>
                <label className="block text-[10px] uppercase text-slate-400 font-bold mb-1">From Date</label>
                <input
                  type="date"
                  value={filter.fromDate || ''}
                  onChange={e => setFilter(prev => ({ ...prev, fromDate: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase text-slate-400 font-bold mb-1">To Date</label>
                <input
                  type="date"
                  value={filter.toDate || ''}
                  onChange={e => setFilter(prev => ({ ...prev, toDate: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </div>
            </>
          ) : (
            <div>
              <label className="block text-[10px] uppercase text-slate-400 font-bold mb-1">Target Period</label>
              <select
                disabled={filter.periodMode === 'FY'}
                value={filter.periodId || ''}
                onChange={e => setFilter(prev => ({ ...prev, periodId: e.target.value }))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white disabled:opacity-45"
              >
                <option value="">Latest / Full FY</option>
                {fyPeriods.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.status})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[10px] uppercase text-slate-400 font-bold mb-1">Comparative FY</label>
            <select
              value={filter.comparativeFiscalYearId || ''}
              onChange={e => setFilter(prev => ({ ...prev, comparativeFiscalYearId: e.target.value }))}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
            >
              <option value="">Auto Prior FY</option>
              <option value="NONE">No Comparative</option>
              {fiscalYears
                .filter(f => f.id !== filter.fiscalYearId)
                .map(f => (
                  <option key={f.id} value={f.id}>
                    {f.code}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase text-slate-400 font-bold mb-1 flex items-center gap-1">
              <Layers className="w-3 h-3 text-cyan-400" /> Cost Centre
            </label>
            <select
              value={filter.costCentre || ''}
              onChange={e => setFilter(prev => ({ ...prev, costCentre: e.target.value }))}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
            >
              <option value="">All Cost Centres</option>
              {costCentres.map(cc => (
                <option key={cc.id} value={cc.name}>
                  {cc.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase text-slate-400 font-bold mb-1 flex items-center gap-1">
              <FolderKanban className="w-3 h-3 text-emerald-400" /> Project
            </label>
            <select
              value={filter.project || ''}
              onChange={e => setFilter(prev => ({ ...prev, project: e.target.value }))}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
            >
              <option value="">All Projects</option>
              {projectNames.map(p => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase text-slate-400 font-bold mb-1 flex items-center gap-1">
              <Briefcase className="w-3 h-3 text-amber-400" /> Department
            </label>
            <select
              value={filter.department || ''}
              onChange={e => setFilter(prev => ({ ...prev, department: e.target.value }))}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
            >
              <option value="">All Departments</option>
              {departmentNames.map(d => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>
      </LiquidCard>

      {statusMessage && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-200 flex items-center justify-between">
          <span>{statusMessage}</span>
          <button type="button" onClick={() => setStatusMessage(null)} className="text-emerald-300 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Split: 20-Report Catalog + Active Report Output */}
      <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-4 items-start">
        {/* Left Catalog */}
        <LiquidCard variant="glass" padding="sm">
          <div className="space-y-3">
            {CATEGORIES.map(cat => {
              const items = authorizedCatalog.filter(r => r.category === cat);
              if (!items.length) return null;
              return (
                <div key={cat}>
                  <div className="px-2 py-1 text-[10px] font-black uppercase tracking-wider text-cyan-400/90">
                    {cat}
                  </div>
                  <div className="space-y-1">
                    {items.map(item => {
                      const active = item.id === selectedReportId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSelectedReportId(item.id);
                            setSearchQuery('');
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-cyan-500/20 border-cyan-500/45 text-white font-bold'
                              : 'bg-slate-950/50 border-slate-800/80 text-slate-300 hover:bg-slate-900 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate">{item.titleEn}</span>
                            {item.salaryConfidential && (
                              <Lock className="w-3 h-3 text-amber-400 shrink-0" />
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate mt-0.5" dir="rtl">
                            {item.titleAr}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </LiquidCard>

        {/* Right Report Workspace */}
        <div className="space-y-4 min-w-0">
          {/* Summary KPI Strip */}
          {reportDoc.summaryCards && reportDoc.summaryCards.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {reportDoc.summaryCards.map((card, i) => (
                <LiquidCard key={i} variant="surface" padding="sm">
                  <div className="text-[10px] uppercase tracking-wide text-slate-400 font-bold">
                    {card.label}
                  </div>
                  <div
                    className={`text-sm font-black font-mono mt-1 ${
                      card.tone === 'positive'
                        ? 'text-emerald-300'
                        : card.tone === 'negative'
                        ? 'text-rose-300'
                        : card.tone === 'warning'
                        ? 'text-amber-300'
                        : 'text-white'
                    }`}
                  >
                    {card.value}
                  </div>
                </LiquidCard>
              ))}
            </div>
          )}

          {showLetterheadPreview ? (
            <div className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800 overflow-x-auto">
              <OfficialLetterHead
                companyName={company.name}
                companyNameArabic={company.nameArabic}
                companyCrNumber={company.crNumber}
                companyTaxNumber={company.taxNumber}
                companyAddress={company.address}
                companyCity={company.city}
                companyCountry={company.country}
                companyPhone={company.phone}
                companyEmail={company.email}
                companyWebsite={company.website}
                companyPobox={company.pobox}
                logoUrl={company.logo || company.logoUrl}
              >
                <div className="space-y-3 text-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 border border-slate-300 rounded px-3 py-2">
                    <div>
                      <div className="text-sm font-black text-slate-950">{reportDoc.titleEn}</div>
                      <div className="text-[10px] text-slate-600">{reportDoc.subtitle}</div>
                    </div>
                    {reportDoc.titleAr && (
                      <div className="text-sm font-bold text-sky-800" dir="rtl">
                        {reportDoc.titleAr}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap justify-between text-[10px] text-slate-600 border-b border-slate-300 pb-1.5">
                    <span>
                      <strong>Filters:</strong> {reportDoc.filterSummary}
                    </span>
                    <span>
                      <strong>Currency:</strong> QAR • <strong>Printed:</strong>{' '}
                      {formatDDMMYYYY(getQatarTodayISO())}
                      {company.taxNumber ? ` • Tax Card: ${company.taxNumber}` : ''}
                    </span>
                  </div>

                  <table className="w-full border-collapse text-[10.5px]">
                    <thead>
                      <tr className="bg-slate-900 text-white">
                        {reportDoc.columns.map(col => (
                          <th
                            key={col.key}
                            dir={col.isArabicColumn ? 'rtl' : 'ltr'}
                            className={`px-2 py-1.5 border border-slate-700 font-bold ${
                              col.isArabicColumn
                                ? 'text-right'
                                : col.align === 'right'
                                ? 'text-right'
                                : 'text-left'
                            }`}
                          >
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map(r => (
                        <tr
                          key={r.id}
                          className={
                            r.rowType === 'section'
                              ? 'bg-sky-100 font-bold text-sky-900'
                              : r.rowType === 'subtotal'
                              ? 'bg-slate-100 font-bold text-slate-900'
                              : r.rowType === 'total'
                              ? 'bg-slate-900 text-white font-black'
                              : 'border-b border-slate-200'
                          }
                        >
                          {reportDoc.columns.map(col => (
                            <td
                              key={col.key}
                              dir={col.isArabicColumn ? 'rtl' : 'ltr'}
                              className={`px-2 py-1 border-x border-slate-200 ${
                                col.isArabicColumn
                                  ? 'text-right'
                                  : col.align === 'right'
                                  ? 'text-right font-mono'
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

                  {/* Prepared / Reviewed / Approved Footer */}
                  <div className="grid grid-cols-3 gap-4 pt-6 mt-4 border-t border-slate-300">
                    {[
                      { head: 'PREPARED BY', name: signoffs.preparedByName, role: signoffs.preparedByRole },
                      { head: 'REVIEWED BY', name: signoffs.reviewedByName, role: signoffs.reviewedByRole },
                      { head: 'APPROVED BY', name: signoffs.approvedByName, role: signoffs.approvedByRole },
                    ].map(sig => (
                      <div key={sig.head} className="border border-slate-300 rounded p-2.5 text-center bg-slate-50">
                        <div className="text-[9px] font-bold text-slate-500 uppercase">{sig.head}</div>
                        <div className="border-b border-dashed border-slate-400 h-7 mb-1.5" />
                        <div className="text-[11px] font-bold text-slate-900">{sig.name}</div>
                        <div className="text-[9.5px] text-slate-600">{sig.role}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </OfficialLetterHead>
            </div>
          ) : (
            <LiquidCard variant="glass" padding="md">
              {/* Report Title + Search + GL Account selector */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-slate-800">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-black text-white">{reportDoc.titleEn}</h3>
                    {reportDoc.titleAr && (
                      <span className="text-xs font-bold text-cyan-300" dir="rtl">
                        {reportDoc.titleAr}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {reportDoc.filterSummary}
                    {reportDoc.comparativeLabel ? `  •  Comparative: ${reportDoc.comparativeLabel}` : ''}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedReportId === 'general-ledger' && (
                    <select
                      value={selectedLedgerAccountId}
                      onChange={e => setSelectedLedgerAccountId(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white max-w-[260px]"
                    >
                      <option value="">All Accounts Summary</option>
                      {postingAccounts.map(a => (
                        <option key={a.id} value={a.id}>
                          {a.code} — {a.nameEn}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Filter rows..."
                      className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white w-44"
                    />
                  </div>
                </div>
              </div>

              {/* Interactive Report Table */}
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-950 border-b border-slate-800 text-slate-300 uppercase text-[10.5px]">
                      {reportDoc.columns.map(col => (
                        <th
                          key={col.key}
                          dir={col.isArabicColumn ? 'rtl' : 'ltr'}
                          className={`py-2.5 px-3 font-bold ${
                            col.isArabicColumn
                              ? 'text-right'
                              : col.align === 'right'
                              ? 'text-right'
                              : 'text-left'
                          }`}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {filteredRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={reportDoc.columns.length}
                          className="py-8 text-center text-slate-400 text-xs"
                        >
                          No matching balances or transactions found for the selected filter criteria.
                        </td>
                      </tr>
                    ) : (
                      filteredRows.map(row => {
                        const isClickable = Boolean(row.drillAccountId || row.drillJournalId);
                        const rowBg =
                          row.rowType === 'section'
                            ? 'bg-cyan-500/15 text-cyan-200 font-bold uppercase'
                            : row.rowType === 'subtotal'
                            ? 'bg-slate-900/90 text-white font-bold'
                            : row.rowType === 'total'
                            ? 'bg-slate-800 text-emerald-200 font-black'
                            : row.rowType === 'note'
                            ? 'bg-slate-950/60 text-slate-300 italic'
                            : isClickable
                            ? 'hover:bg-cyan-500/10 cursor-pointer text-slate-200'
                            : 'hover:bg-slate-900/50 text-slate-200';

                        return (
                          <tr
                            key={row.id}
                            onClick={
                              isClickable
                                ? () => handleRowDrill(row.id, row.drillAccountId, row.drillJournalId)
                                : undefined
                            }
                            className={rowBg}
                          >
                            {reportDoc.columns.map((col, idx) => {
                              const formatted = formatReportCellText(row.cells[col.key], col);
                              const indentCls = idx === 1 && row.indent ? 'pl-6' : '';
                              return (
                                <td
                                  key={col.key}
                                  dir={col.isArabicColumn ? 'rtl' : 'ltr'}
                                  className={`py-2 px-3 ${indentCls} ${
                                    col.isArabicColumn
                                      ? 'text-right text-slate-300'
                                      : col.align === 'right'
                                      ? 'text-right font-mono'
                                      : 'text-left'
                                  }`}
                                >
                                  {formatted}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Footer Sign-offs & Notes */}
              {reportDoc.notes && reportDoc.notes.length > 0 && (
                <div className="mt-3 p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 text-[11px] text-slate-400 space-y-1">
                  {reportDoc.notes.map((n, i) => (
                    <div key={i}>• {n}</div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-3 border-t border-slate-800/80 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Prepared By</div>
                  <div className="font-bold text-white mt-0.5">{signoffs.preparedByName}</div>
                  <div className="text-[11px] text-slate-400">{signoffs.preparedByRole}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Reviewed By</div>
                  <div className="font-bold text-white mt-0.5">{signoffs.reviewedByName}</div>
                  <div className="text-[11px] text-slate-400">{signoffs.reviewedByRole}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Approved By</div>
                  <div className="font-bold text-white mt-0.5">{signoffs.approvedByName}</div>
                  <div className="text-[11px] text-slate-400">{signoffs.approvedByRole}</div>
                </div>
              </div>
            </LiquidCard>
          )}
        </div>
      </div>

      {/* Account Drill-Down Modal -> Voucher Inspection */}
      {drillAccount && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full p-5 space-y-4 shadow-2xl max-h-[88vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-cyan-400" />
                  <h3 className="text-sm font-black text-white">
                    Voucher Drill-Down: {drillAccount.code} — {drillAccount.nameEn}
                  </h3>
                  {drillAccount.nameAr && (
                    <span className="text-xs text-cyan-300 font-bold" dir="rtl">
                      {drillAccount.nameAr}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Scope: {scope.periodLabel} • Click any voucher row to open the full Journal Voucher details
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrillAccount(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {drillAccountVouchers.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No posted journal vouchers affect this account inside the selected period/dimension scope (closing balance reflects opening rollover).
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-slate-950 border-b border-slate-800 text-slate-400 uppercase text-[10.5px]">
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Doc No</th>
                      <th className="py-2 px-3">Type</th>
                      <th className="py-2 px-3">Narration / Line Description</th>
                      <th className="py-2 px-3 text-right">Debit (QAR)</th>
                      <th className="py-2 px-3 text-right">Credit (QAR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {drillAccountVouchers.map(jv => {
                      const matchingLines = jv.lines.filter(l => l.accountId === drillAccount.id);
                      const dr = roundQAR(matchingLines.reduce((s, l) => s + (l.debitQAR || 0), 0));
                      const cr = roundQAR(matchingLines.reduce((s, l) => s + (l.creditQAR || 0), 0));
                      return (
                        <tr
                          key={jv.id}
                          onClick={() => setDrillJournal(jv)}
                          className="hover:bg-cyan-500/10 cursor-pointer"
                        >
                          <td className="py-2 px-3 font-mono text-slate-300">
                            {formatDDMMYYYY(jv.journalDate)}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-cyan-300">{jv.docNo}</td>
                          <td className="py-2 px-3 text-slate-300">{jv.docType}</td>
                          <td className="py-2 px-3 text-slate-200">
                            {matchingLines[0]?.description || jv.narration}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-emerald-300">
                            {dr > 0 ? formatQAR(dr) : '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-amber-300">
                            {cr > 0 ? formatQAR(cr) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Journal Voucher Detail Modal */}
      {drillJournal && (
        <JournalDetailModal
          journal={drillJournal}
          periods={periods}
          settings={settings}
          workflowConfigs={workflowConfigs}
          currentUser={currentUser}
          currentRole={currentRole}
          actor={actor}
          canEdit={canCreateJournalDraft}
          canPostOrReverse={canPostOrReverseJournal}
          onClose={() => setDrillJournal(null)}
          onEditDraft={() => setDrillJournal(null)}
          onSelectLinkedJournalId={linkedId => {
            const linked = journals.find(j => j.id === linkedId);
            if (linked) setDrillJournal(linked);
          }}
          onActionCompleted={async msg => {
            setStatusMessage(msg);
            await onRefreshLedger();
          }}
        />
      )}
    </div>
  );
};
