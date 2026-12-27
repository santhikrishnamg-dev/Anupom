import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FileSpreadsheet,
  Landmark,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import { LiquidCard } from '../../design-system/LiquidCard';
import { lazyWithRetry } from '../../utils/moduleLoaders';
import { replaceCompanyNameInText, translateCompanyNameToArabic } from '../../utils/companyBrandSync';
import { ErrorBoundary } from '../ErrorBoundary';
import {
  AccAccount,
  AccActor,
  AccApBill,
  AccApPayment,
  AccAuditLog,
  AccBalance,
  AccBudget,
  AccCounter,
  AccFiscalYear,
  AccJournalVoucher,
  AccPayrollPosting,
  AccPeriod,
  AccRateSettings,
  AccRecurringTemplate,
  AccRuleChange,
  AccSettings,
  AccTaxComputation,
  AccWhtRemittance,
  buildDefaultAccSettings,
  buildDefaultRateSettings,
  computeBudgetAlerts,
  computeUnreviewedStatutoryRules,
  deriveCostCentresFromHR,
  fetchAccountingSettings,
  fetchApBills,
  fetchApPayments,
  fetchAuditLogs,
  fetchBalances,
  fetchBudgets,
  fetchChartOfAccounts,
  fetchCounters,
  fetchFiscalYears,
  fetchJournals,
  fetchPayrollPostings,
  fetchPeriods,
  fetchRateSettings,
  fetchRecurringTemplates,
  fetchRuleChanges,
  fetchTaxComputations,
  fetchWhtRemittances,
  ACCOUNTING_COMPANY_SYNCED_EVENT,
  ACCOUNTING_OPERATIONS_SYNCED_EVENT,
  ACCOUNTING_PAYROLL_SYNCED_EVENT,
  fetchReadOnlyFleetBundle,
  fetchReadOnlyInventoryItems,
  fetchReadOnlyItemIssuances,
  fetchReadOnlyPayrollApprovals,
  fetchSourcePostings,
  getActivePayrollPostingsByMonth,
  getLockedApprovedPayrolls,
  syncAccountingOnCompanyRename,
  syncPendingDisbursedVisaRequisitionsToAccounting,
  syncPendingLoanDisbursementsToAccounting,
  syncPendingLockedPayrollsToAccounting,
  syncPendingOperationsToAccounting,
  syncPendingPaidSettlementsToAccounting,
} from '../../services/accounting';
import { AccountingSettingsView } from './AccountingSettingsView';
import { ChartOfAccountsView } from './ChartOfAccountsView';
import { OpeningBalanceWizardView } from './OpeningBalanceWizardView';

const JournalVouchersView = lazyWithRetry('acc-journals-view', () =>
  import('./JournalVouchersView').then(m => ({ default: m.JournalVouchersView }))
);
const AccountLedgerView = lazyWithRetry('acc-ledger-view', () =>
  import('./AccountLedgerView').then(m => ({ default: m.AccountLedgerView }))
);
const PeriodYearEndCloseModal = lazyWithRetry('acc-year-end-close', () =>
  import('./PeriodYearEndCloseModal').then(m => ({ default: m.PeriodYearEndCloseModal }))
);
const AccountsReceivableView = lazyWithRetry('acc-ar-view', () =>
  import('./AccountsReceivableView').then(m => ({ default: m.AccountsReceivableView }))
);
const AccountsPayableView = lazyWithRetry('acc-ap-view', () =>
  import('./AccountsPayableView').then(m => ({ default: m.AccountsPayableView }))
);
const BankingView = lazyWithRetry('acc-bank-view', () =>
  import('./BankingView').then(m => ({ default: m.BankingView }))
);
const FixedAssetsView = lazyWithRetry('acc-assets-view', () =>
  import('./FixedAssetsView').then(m => ({ default: m.FixedAssetsView }))
);
const InventoryFleetBridgeView = lazyWithRetry('acc-operations-view', () =>
  import('./InventoryFleetBridgeView').then(m => ({ default: m.InventoryFleetBridgeView }))
);
const PayrollAccountingView = lazyWithRetry('acc-payroll-posting-view', () =>
  import('./PayrollAccountingView').then(m => ({ default: m.PayrollAccountingView }))
);
const TaxComplianceView = lazyWithRetry('acc-tax-view', () =>
  import('./TaxComplianceView').then(m => ({ default: m.TaxComplianceView }))
);
const BudgetingView = lazyWithRetry('acc-budget-view', () =>
  import('./BudgetingView').then(m => ({ default: m.BudgetingView }))
);
const FinancialReportsView = lazyWithRetry('acc-reports-view', () =>
  import('./FinancialReportsView').then(m => ({ default: m.FinancialReportsView }))
);
const AccountingDashboardView = lazyWithRetry('acc-dashboard-view', () =>
  import('./AccountingDashboardView').then(m => ({ default: m.AccountingDashboardView }))
);
const RulesAndRatesView = lazyWithRetry('acc-rules-view', () =>
  import('./RulesAndRatesView').then(m => ({ default: m.RulesAndRatesView }))
);

export type AccountingSubModuleId =
  | 'acc-dashboard'
  | 'acc-coa'
  | 'acc-journals'
  | 'acc-ar'
  | 'acc-ap'
  | 'acc-bank'
  | 'acc-assets'
  | 'acc-operations'
  | 'acc-payroll-posting'
  | 'acc-tax'
  | 'acc-budget'
  | 'acc-reports'
  | 'acc-rules'
  | 'acc-settings';

interface AccountingShellViewProps {
  activeSubModule: string;
  onSelectSubModule: (tabId: string) => void;
}

const SUBMODULE_META: Record<AccountingSubModuleId, { title: string; subtitle: string; phaseLabel: string }> = {
  'acc-dashboard': {
    title: 'Accounts Executive Dashboard',
    subtitle: 'Executive KPIs, cash & revenue trends, ageing, budget vs actuals, and compliance alerts',
    phaseLabel: 'Phases 1–11 Active',
  },
  'acc-coa': {
    title: 'Chart of Accounts & Opening Balances',
    subtitle: 'IFRS hierarchical tree (Class > Group > Control > Posting), CSV import/export, and opening balance migration',
    phaseLabel: 'Phase 1 Active',
  },
  'acc-settings': {
    title: 'Accounts Settings, Periods & Audit Log',
    subtitle: 'Company fiscal calendar, Open/Soft/Hard-close periods, FX rates, GL mappings, approvers & cost centres',
    phaseLabel: 'Phase 2 Active',
  },
  'acc-journals': {
    title: 'General Ledger & Journal Vouchers',
    subtitle: 'Manual, recurring, reversing & adjusting vouchers, Account Ledger inquiry, and Year-End Close',
    phaseLabel: 'Phase 2 Active',
  },
  'acc-ar': {
    title: 'Accounts Receivable (AR)',
    subtitle: 'Customers, manual & linked project invoices, receipts, retentions, PDC lifecycle, ageing, statements, IFRS 9 ECL & write-offs',
    phaseLabel: 'Phase 3 Active',
  },
  'acc-ap': {
    title: 'Accounts Payable (AP)',
    subtitle: 'Supplier accounting overlays, LPO-linked bills & variance, Maker-Checker payments, WHT register, ageing & PDF statements',
    phaseLabel: 'Phase 4 Active',
  },
  'acc-bank': {
    title: 'Banking, Cheques & GL Integrations',
    subtitle: 'Bank & cash accounts, CSV statement reconciliation, PDC register & maturity alerts, transfers, petty cash & visa GL',
    phaseLabel: 'Phase 5 Active',
  },
  'acc-assets': {
    title: 'Fixed Assets & Depreciation GL',
    subtitle: 'PPE accounting overlay on read-only Company Assets, category GL mappings, monthly depreciation runs, disposals & CWIP',
    phaseLabel: 'Phase 6 Active',
  },
  'acc-operations': {
    title: 'Inventory & Fleet Operational GL Bridge',
    subtitle: 'Warehouse stock & consumables COGS (1141 / 5113) plus Fleet fuel, maintenance, parts, fines & accidents GL integration',
    phaseLabel: 'Phase 6B Active',
  },
  'acc-payroll-posting': {
    title: 'Payroll, EOSB & HR GL Posting',
    subtitle: 'Idempotent monthly payroll & WPS SIF clearing, Article 54 EOSB movements, final settlements, leave/ticket accruals, loans & prepaid HR fees',
    phaseLabel: 'Phase 7 Active',
  },
  'acc-tax': {
    title: 'Tax & Compliance',
    subtitle: 'Qatar Law 24/2018 CIT, WHT register & remittances, optional VAT (off by default), retention & filing deadlines',
    phaseLabel: 'Phase 8 Active',
  },
  'acc-budget': {
    title: 'Budgets & Cost Centres',
    subtitle: 'Monthly budgets by account, cost centre & project, version history, prior-year actuals copy, variance & open PO commitments',
    phaseLabel: 'Phase 9 Active',
  },
  'acc-reports': {
    title: 'Financial Reports Hub (IFRS & Operational)',
    subtitle: '20 IFRS financial statements, sub-ledger schedules & tax registers with drill-down, bilingual print, Excel & Management Pack PDF',
    phaseLabel: 'Phase 10 Active',
  },
  'acc-rules': {
    title: 'Rules & Rates Governance',
    subtitle: 'Effective-dated statutory tax/reserve rates, company policy matrices, 2-person approval queue, annual reviews & audit history',
    phaseLabel: 'Policy Engine',
  },
};

function AccountingShellInner({ activeSubModule, onSelectSubModule }: AccountingShellViewProps) {
  const {
    company,
    employees,
    projects,
    projectRevenues,
    departments,
    vendors,
    purchaseOrders,
    pettyCashStatements,
    visaRequisitions,
    assets,
    payrollApprovals,
    finalSettlements,
    separationRequests,
    leaveSalarySettlements,
    inventoryItems,
    itemIssuances,
    fleetServiceRecords,
    fleetMaintenanceRecords,
    fleetPartReplacements,
    fleetAccidentCases,
    fleetFines,
    fleetFuelEntries,
    loans,
    currentUser,
    currentRole,
    approvalWorkflowConfigs,
    getUserSubModuleAccess,
  } = useHR();

  const normalizedSubTab: AccountingSubModuleId =
    activeSubModule in SUBMODULE_META
      ? (activeSubModule as AccountingSubModuleId)
      : 'acc-dashboard';

  const [showOpeningWizard, setShowOpeningWizard] = useState(false);
  const [journalTabMode, setJournalTabMode] = useState<'vouchers' | 'ledger'>('vouchers');
  const [showYearEndModal, setShowYearEndModal] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<AccAccount[]>([]);
  const [settings, setSettings] = useState<AccSettings>(() =>
    buildDefaultAccSettings(company?.tenantId || 'anupom_trading', company?.fiscalYearStartMonth || 1)
  );
  const [fiscalYears, setFiscalYears] = useState<AccFiscalYear[]>([]);
  const [periods, setPeriods] = useState<AccPeriod[]>([]);
  const [counters, setCounters] = useState<AccCounter[]>([]);
  const [auditLogs, setAuditLogs] = useState<AccAuditLog[]>([]);
  const [journals, setJournals] = useState<AccJournalVoucher[]>([]);
  const [balances, setBalances] = useState<AccBalance[]>([]);
  const [recurringTemplates, setRecurringTemplates] = useState<AccRecurringTemplate[]>([]);
  const [taxComputations, setTaxComputations] = useState<AccTaxComputation[]>([]);
  const [apPaymentsForTax, setApPaymentsForTax] = useState<AccApPayment[]>([]);
  const [whtRemittances, setWhtRemittances] = useState<AccWhtRemittance[]>([]);
  const [payrollPostingsForTax, setPayrollPostingsForTax] = useState<AccPayrollPosting[]>([]);
  const [budgets, setBudgets] = useState<AccBudget[]>([]);
  const [apBillsForBudget, setApBillsForBudget] = useState<AccApBill[]>([]);
  const [rateSettings, setRateSettings] = useState<AccRateSettings>(() =>
    buildDefaultRateSettings(null, undefined, currentUser?.name || 'System')
  );
  const [ruleChanges, setRuleChanges] = useState<AccRuleChange[]>([]);

  const actor: AccActor = useMemo(
    () => ({
      userId: currentUser?.id || 'unknown',
      empNo: currentUser?.empNo || '',
      userName: currentUser?.name || currentRole || 'User',
      role: currentRole,
    }),
    [currentUser, currentRole]
  );

  const costCentres = useMemo(
    () => deriveCostCentresFromHR(company, projects, departments),
    [company, projects, departments]
  );

  const subAccess = getUserSubModuleAccess(normalizedSubTab, 'accounting', currentUser, currentRole);
  const coaAccess = getUserSubModuleAccess('acc-coa', 'accounting', currentUser, currentRole);
  const settingsAccess = getUserSubModuleAccess('acc-settings', 'accounting', currentUser, currentRole);
  const journalsAccess = getUserSubModuleAccess('acc-journals', 'accounting', currentUser, currentRole);
  const arAccess = getUserSubModuleAccess('acc-ar', 'accounting', currentUser, currentRole);
  const apAccess = getUserSubModuleAccess('acc-ap', 'accounting', currentUser, currentRole);
  const bankAccess = getUserSubModuleAccess('acc-bank', 'accounting', currentUser, currentRole);
  const assetsAccess = getUserSubModuleAccess('acc-assets', 'accounting', currentUser, currentRole);
  const operationsAccess = getUserSubModuleAccess('acc-operations', 'accounting', currentUser, currentRole);
  const payrollAccess = getUserSubModuleAccess('acc-payroll-posting', 'accounting', currentUser, currentRole);
  const taxAccess = getUserSubModuleAccess('acc-tax', 'accounting', currentUser, currentRole);
  const budgetAccess = getUserSubModuleAccess('acc-budget', 'accounting', currentUser, currentRole);
  const rulesAccess = getUserSubModuleAccess('acc-rules', 'accounting', currentUser, currentRole);

  const isManagerRole =
    currentRole === 'Super Admin' ||
    currentRole === 'General Manager' ||
    currentRole === 'Finance/Payroll Officer';

  // Admin is strictly view-only on ledger views, but authorised on Rules & Rates; Accounts is data-entry-only
  const canManageCoa = isManagerRole && coaAccess === 'edit';
  const canManageSettings = isManagerRole && settingsAccess === 'edit';
  const canPostOpeningBalances = canManageCoa;
  const canCreateJournalDraft =
    (isManagerRole || currentRole === 'Accounts') && journalsAccess === 'edit';
  const canPostOrReverseJournal = isManagerRole && journalsAccess === 'edit';
  const canArDataEntry = (isManagerRole || currentRole === 'Accounts') && arAccess === 'edit';
  const canArPost = isManagerRole && arAccess === 'edit';
  const canApDataEntry = (isManagerRole || currentRole === 'Accounts') && apAccess === 'edit';
  const canApPost = isManagerRole && apAccess === 'edit';
  const canBankEdit = (isManagerRole || currentRole === 'Accounts') && bankAccess === 'edit';
  const canBankPost = isManagerRole && bankAccess === 'edit';
  const canAssetsEdit = (isManagerRole || currentRole === 'Accounts') && assetsAccess === 'edit';
  const canAssetsPost = isManagerRole && assetsAccess === 'edit';
  const canOpsPost = isManagerRole && operationsAccess === 'edit';
  const canViewPayrollPosting = payrollAccess !== 'none';
  const canPostPayroll = isManagerRole && payrollAccess === 'edit';
  const canTaxEdit = (isManagerRole || currentRole === 'Accounts') && taxAccess === 'edit';
  const canTaxPost = isManagerRole && taxAccess === 'edit';
  const canBudgetEdit = (isManagerRole || currentRole === 'Accounts') && budgetAccess === 'edit';
  const canBudgetApprove = isManagerRole && budgetAccess === 'edit';
  const canEditRules =
    (currentRole === 'Super Admin' ||
      currentRole === 'Admin' ||
      currentRole === 'Finance/Payroll Officer') &&
    rulesAccess === 'edit';

  const loadAllAccountingData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [
        coaList,
        loadedSettings,
        fyList,
        periodList,
        counterList,
        logList,
        jvList,
        balList,
        tplList,
        taxCompList,
        apPayList,
        whtRemitList,
        payPostList,
        budgetList,
        apBillList,
        loadedRuleChanges,
      ] = await Promise.all([
        fetchChartOfAccounts(),
        fetchAccountingSettings(company?.tenantId || 'anupom_trading', company?.fiscalYearStartMonth || 1),
        fetchFiscalYears(),
        fetchPeriods(),
        fetchCounters(),
        fetchAuditLogs(150),
        fetchJournals(500),
        fetchBalances(),
        fetchRecurringTemplates(),
        fetchTaxComputations().catch(() => [] as AccTaxComputation[]),
        fetchApPayments().catch(() => [] as AccApPayment[]),
        fetchWhtRemittances().catch(() => [] as AccWhtRemittance[]),
        canViewPayrollPosting ? fetchPayrollPostings().catch(() => [] as AccPayrollPosting[]) : Promise.resolve([] as AccPayrollPosting[]),
        fetchBudgets().catch(() => [] as AccBudget[]),
        fetchApBills().catch(() => [] as AccApBill[]),
        fetchRuleChanges().catch(() => [] as AccRuleChange[]),
      ]);
      const loadedRateSettings = await fetchRateSettings({
        settings: loadedSettings,
      }).catch(() => buildDefaultRateSettings(loadedSettings));
      setAccounts(coaList);
      setSettings(loadedSettings);
      setFiscalYears(fyList);
      setPeriods(periodList);
      setCounters(counterList);
      setAuditLogs(logList);
      setJournals(jvList);
      setBalances(balList);
      setRecurringTemplates(tplList);
      setTaxComputations(taxCompList);
      setApPaymentsForTax(apPayList);
      setWhtRemittances(whtRemitList);
      setPayrollPostingsForTax(payPostList);
      setBudgets(budgetList);
      setApBillsForBudget(apBillList);
      setRateSettings(loadedRateSettings);
      setRuleChanges(loadedRuleChanges);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load accounting collections from Firestore.');
    } finally {
      setLoading(false);
    }
  }, [company?.tenantId, company?.fiscalYearStartMonth, canViewPayrollPosting]);

  const dashboardBudgetAlerts = useMemo(
    () =>
      computeBudgetAlerts({
        budgets,
        fiscalYears,
        accounts,
        journals,
        purchaseOrders,
        apBills: apBillsForBudget,
        settings,
        rateSettings,
      }),
    [budgets, fiscalYears, accounts, journals, purchaseOrders, apBillsForBudget, settings, rateSettings]
  );

  const rulesAttentionCount = useMemo(
    () =>
      ruleChanges.filter(c => c.status === 'Pending').length +
      computeUnreviewedStatutoryRules(rateSettings).length,
    [ruleChanges, rateSettings]
  );

  useEffect(() => {
    loadAllAccountingData();
  }, [loadAllAccountingData]);

  const isAutoSyncingPayrollRef = useRef(false);
  const autoSyncedPayrollMonthsRef = useRef<Set<string>>(new Set());
  const isAutoSyncingSettlementsRef = useRef(false);
  const autoSyncedSettlementsDoneRef = useRef(false);
  const isAutoSyncingLoansAndVisaRef = useRef(false);
  const autoSyncedLoansAndVisaDoneRef = useRef(false);
  const isAutoSyncingOpsRef = useRef(false);
  const autoSyncedOpsDoneRef = useRef(false);

  useEffect(() => {
    const handleCompanySynced = () => {
      loadAllAccountingData();
    };
    const handlePayrollSynced = (ev: Event) => {
      const detail = (ev as CustomEvent<{ action?: string; monthKey?: string }>).detail;
      if (detail?.action === 'REVERSE_PAYROLL_ON_REOPEN' && detail.monthKey) {
        autoSyncedPayrollMonthsRef.current.delete(detail.monthKey);
      }
      if (
        !isAutoSyncingPayrollRef.current &&
        !isAutoSyncingSettlementsRef.current &&
        !isAutoSyncingLoansAndVisaRef.current
      ) {
        loadAllAccountingData();
      }
    };
    const handleOpsSynced = () => {
      if (!isAutoSyncingOpsRef.current) {
        loadAllAccountingData();
      }
    };
    window.addEventListener(ACCOUNTING_COMPANY_SYNCED_EVENT, handleCompanySynced);
    window.addEventListener(ACCOUNTING_PAYROLL_SYNCED_EVENT, handlePayrollSynced);
    window.addEventListener(ACCOUNTING_OPERATIONS_SYNCED_EVENT, handleOpsSynced);
    return () => {
      window.removeEventListener(ACCOUNTING_COMPANY_SYNCED_EVENT, handleCompanySynced);
      window.removeEventListener(ACCOUNTING_PAYROLL_SYNCED_EVENT, handlePayrollSynced);
      window.removeEventListener(ACCOUNTING_OPERATIONS_SYNCED_EVENT, handleOpsSynced);
    };
  }, [loadAllAccountingData]);

  useEffect(() => {
    if (
      loading ||
      loadError ||
      !isManagerRole ||
      !canPostPayroll ||
      employees.length === 0 ||
      isAutoSyncingPayrollRef.current
    ) {
      return;
    }

    let cancelled = false;
    const reconcileLockedPayrolls = async () => {
      const mergedApprovals = await fetchReadOnlyPayrollApprovals(payrollApprovals).catch(() => payrollApprovals);
      if (cancelled) return;
      const lockedList = getLockedApprovedPayrolls(mergedApprovals);
      if (lockedList.length === 0) return;

      const { prByMonth, eosbByMonth, leaveByMonth } = getActivePayrollPostingsByMonth(payrollPostingsForTax, journals);
      const pending = lockedList.filter(
        item =>
          (!prByMonth.has(item.monthKey) ||
            !eosbByMonth.has(item.monthKey) ||
            !leaveByMonth.has(item.monthKey)) &&
          !autoSyncedPayrollMonthsRef.current.has(item.monthKey)
      );
      if (pending.length === 0) return;

      pending.forEach(item => autoSyncedPayrollMonthsRef.current.add(item.monthKey));
      isAutoSyncingPayrollRef.current = true;
      try {
        const res = await syncPendingLockedPayrollsToAccounting({
          approvalsMap: mergedApprovals,
          employees,
          company,
          actor,
          accounts,
          fiscalYears,
          periods,
          settings,
          rateSettings,
          finalSettlements,
          separationRequests,
          existingPostings: payrollPostingsForTax,
          journals,
        });
        if (!cancelled && res.posted.length > 0) {
          await loadAllAccountingData();
        }
      } finally {
        isAutoSyncingPayrollRef.current = false;
      }
    };

    reconcileLockedPayrolls().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    loading,
    loadError,
    isManagerRole,
    canPostPayroll,
    employees,
    payrollApprovals,
    payrollPostingsForTax,
    journals,
    company,
    actor,
    accounts,
    fiscalYears,
    periods,
    settings,
    rateSettings,
    finalSettlements,
    separationRequests,
    loadAllAccountingData,
  ]);

  useEffect(() => {
    if (
      loading ||
      loadError ||
      !isManagerRole ||
      !canPostPayroll ||
      autoSyncedSettlementsDoneRef.current ||
      isAutoSyncingSettlementsRef.current ||
      (finalSettlements.length === 0 &&
        separationRequests.length === 0 &&
        leaveSalarySettlements.length === 0)
    ) {
      return;
    }

    autoSyncedSettlementsDoneRef.current = true;
    isAutoSyncingSettlementsRef.current = true;
    let cancelled = false;
    syncPendingPaidSettlementsToAccounting({
      finalSettlements,
      separationRequests,
      leaveSalarySettlements,
      employees,
      company,
      actor,
      accounts,
      fiscalYears,
      periods,
      settings,
      existingPostings: payrollPostingsForTax,
      journals,
    })
      .then(res => {
        if (!cancelled && res.posted.length > 0) {
          return loadAllAccountingData();
        }
        return undefined;
      })
      .catch(() => {})
      .finally(() => {
        isAutoSyncingSettlementsRef.current = false;
      });
    return () => {
      cancelled = true;
    };
  }, [
    loading,
    loadError,
    isManagerRole,
    canPostPayroll,
    finalSettlements,
    separationRequests,
    leaveSalarySettlements,
    employees,
    company,
    actor,
    accounts,
    fiscalYears,
    periods,
    settings,
    payrollPostingsForTax,
    journals,
    loadAllAccountingData,
  ]);

  useEffect(() => {
    if (
      loading ||
      loadError ||
      !isManagerRole ||
      (!canPostPayroll && !canBankPost) ||
      autoSyncedLoansAndVisaDoneRef.current ||
      isAutoSyncingLoansAndVisaRef.current ||
      (loans.length === 0 && visaRequisitions.length === 0)
    ) {
      return;
    }

    autoSyncedLoansAndVisaDoneRef.current = true;
    isAutoSyncingLoansAndVisaRef.current = true;
    let cancelled = false;
    const reconcileLoansAndVisa = async () => {
      let postedTotal = 0;
      if (canPostPayroll && loans.length > 0) {
        const loanRes = await syncPendingLoanDisbursementsToAccounting({
          loans,
          company,
          actor,
          accounts,
          fiscalYears,
          periods,
          settings,
          existingPostings: payrollPostingsForTax,
          journals,
        });
        postedTotal += loanRes.posted.length;
      }
      if (canBankPost && visaRequisitions.length > 0) {
        const existingSourcePostings = await fetchSourcePostings().catch(() => []);
        if (cancelled) return;
        const visaRes = await syncPendingDisbursedVisaRequisitionsToAccounting({
          visaRequisitions,
          company,
          actor,
          accounts,
          fiscalYears,
          periods,
          settings,
          rateSettings,
          existingSourcePostings,
          journals,
        });
        postedTotal += visaRes.posted.length;
      }
      if (!cancelled && postedTotal > 0) {
        await loadAllAccountingData();
      }
    };

    reconcileLoansAndVisa()
      .catch(() => {})
      .finally(() => {
        isAutoSyncingLoansAndVisaRef.current = false;
      });
    return () => {
      cancelled = true;
    };
  }, [
    loading,
    loadError,
    isManagerRole,
    canPostPayroll,
    canBankPost,
    loans,
    visaRequisitions,
    company,
    actor,
    accounts,
    fiscalYears,
    periods,
    settings,
    rateSettings,
    payrollPostingsForTax,
    journals,
    loadAllAccountingData,
  ]);

  useEffect(() => {
    if (
      loading ||
      loadError ||
      !isManagerRole ||
      !canOpsPost ||
      autoSyncedOpsDoneRef.current ||
      isAutoSyncingOpsRef.current
    ) {
      return;
    }

    autoSyncedOpsDoneRef.current = true;
    isAutoSyncingOpsRef.current = true;
    let cancelled = false;
    const reconcileOperations = async () => {
      const [invItems, issList, fleetBundle, existingSourcePostings] = await Promise.all([
        fetchReadOnlyInventoryItems(inventoryItems),
        fetchReadOnlyItemIssuances(itemIssuances),
        fetchReadOnlyFleetBundle({
          serviceRecords: fleetServiceRecords,
          maintenanceRecords: fleetMaintenanceRecords,
          partReplacements: fleetPartReplacements,
          accidentCases: fleetAccidentCases,
          fines: fleetFines,
          fuelEntries: fleetFuelEntries,
        }),
        fetchSourcePostings().catch(() => []),
      ]);
      if (cancelled) return;
      const res = await syncPendingOperationsToAccounting({
        itemIssuances: issList,
        inventoryItems: invItems,
        fleet: fleetBundle,
        assets,
        company,
        actor,
        accounts,
        fiscalYears,
        periods,
        settings,
        existingPostings: existingSourcePostings,
        journals,
      });
      if (!cancelled && res.posted.length > 0) {
        await loadAllAccountingData();
      }
    };

    reconcileOperations()
      .catch(() => {})
      .finally(() => {
        isAutoSyncingOpsRef.current = false;
      });
    return () => {
      cancelled = true;
    };
  }, [
    loading,
    loadError,
    isManagerRole,
    canOpsPost,
    inventoryItems,
    itemIssuances,
    fleetServiceRecords,
    fleetMaintenanceRecords,
    fleetPartReplacements,
    fleetAccidentCases,
    fleetFines,
    fleetFuelEntries,
    assets,
    company,
    actor,
    accounts,
    fiscalYears,
    periods,
    settings,
    journals,
    loadAllAccountingData,
  ]);

  const syncedBrandKeyRef = useRef<string>('');
  useEffect(() => {
    if (loading || !canManageCoa || !company?.name || accounts.length === 0) return;
    const nextName = company.name.trim();
    const nextNameAr = (company.nameArabic || '').trim() || translateCompanyNameToArabic(nextName);
    const brandKey = `${nextName}|${nextNameAr}`;
    if (syncedBrandKeyRef.current === brandKey) return;

    const hasStaleAccount = accounts.some(acc => {
      const nextEn = replaceCompanyNameInText(acc.nameEn, { nextName, nextNameArabic: nextNameAr });
      const nextAr = replaceCompanyNameInText(acc.nameAr || '', { nextName, nextNameArabic: nextNameAr });
      return nextEn !== acc.nameEn || nextAr !== (acc.nameAr || '');
    });

    syncedBrandKeyRef.current = brandKey;
    if (hasStaleAccount) {
      syncAccountingOnCompanyRename({
        nextName,
        nextNameArabic: nextNameAr,
        actor,
      }).catch(() => {});
    }
  }, [loading, canManageCoa, company?.name, company?.nameArabic, accounts, actor]);

  useEffect(() => {
    if (normalizedSubTab !== 'acc-coa') {
      setShowOpeningWizard(false);
    }
  }, [normalizedSubTab]);

  const meta = SUBMODULE_META[normalizedSubTab];
  const postedJvCount = journals.filter(j => j.status === 'Posted').length;

  return (
    <div className="space-y-5 max-w-[1600px] mx-auto">
      {/* Header */}
      <LiquidCard variant="glass" padding="md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-cyan-500/25 to-teal-500/20 border border-cyan-500/35 flex items-center justify-center text-cyan-300">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg font-black text-white tracking-tight">{meta.title}</h1>
                <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-[10px] font-bold text-cyan-300">
                  {meta.phaseLabel}
                </span>
                {(normalizedSubTab === 'acc-rules' ? !canEditRules : subAccess === 'view') && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[10px] font-bold text-amber-300 inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Read-Only
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">{meta.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-dashboard')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-dashboard'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => {
                setShowOpeningWizard(false);
                onSelectSubModule('acc-coa');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-coa' && !showOpeningWizard
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Chart of Accounts
            </button>
            <button
              type="button"
              onClick={() => {
                setJournalTabMode('vouchers');
                onSelectSubModule('acc-journals');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-journals' && journalTabMode === 'vouchers'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Journals ({postedJvCount})
            </button>
            <button
              type="button"
              onClick={() => {
                setJournalTabMode('ledger');
                onSelectSubModule('acc-journals');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-journals' && journalTabMode === 'ledger'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Account Ledger
            </button>
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-ar')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-ar'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Receivables (AR)
            </button>
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-ap')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-ap'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Payables (AP)
            </button>
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-bank')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-bank'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Banking
            </button>
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-assets')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-assets'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Fixed Assets
            </button>
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-operations')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-operations'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Inventory &amp; Fleet
            </button>
            {canViewPayrollPosting && (
              <button
                type="button"
                onClick={() => onSelectSubModule('acc-payroll-posting')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                  normalizedSubTab === 'acc-payroll-posting'
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                    : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                }`}
              >
                Payroll &amp; EOSB
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-tax')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-tax'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Tax &amp; Compliance
            </button>
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-budget')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-budget'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Budgets{dashboardBudgetAlerts.length > 0 ? ` (${dashboardBudgetAlerts.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-reports')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-reports'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Financial Reports
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectSubModule('acc-coa');
                setShowOpeningWizard(true);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-coa' && showOpeningWizard
                  ? 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Opening Balances
            </button>
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-rules')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-rules'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Rules &amp; Rates{rulesAttentionCount > 0 ? ` (${rulesAttentionCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => onSelectSubModule('acc-settings')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                normalizedSubTab === 'acc-settings'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              Settings &amp; Periods
            </button>
            <button
              type="button"
              onClick={loadAllAccountingData}
              disabled={loading}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>
          </div>
        </div>
      </LiquidCard>

      {loadError && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {loading && accounts.length === 0 && fiscalYears.length === 0 ? (
        <LiquidCard variant="glass" padding="lg">
          <div className="flex flex-col items-center justify-center py-12 gap-3">
            <div className="w-8 h-8 rounded-full border-2 border-cyan-500/30 border-t-cyan-400 animate-spin" />
            <span className="text-xs text-slate-400">Loading Accounting ledger configuration from Firestore...</span>
          </div>
        </LiquidCard>
      ) : normalizedSubTab === 'acc-rules' ? (
        <Suspense
          fallback={
            <LiquidCard variant="glass" padding="lg">
              <div className="py-10 text-center text-xs text-slate-400">Loading Rules &amp; Rates Engine...</div>
            </LiquidCard>
          }
        >
          <RulesAndRatesView
            company={company}
            rateSettings={rateSettings}
            ruleChanges={ruleChanges}
            legacySettings={settings}
            periods={periods}
            workflowConfigs={approvalWorkflowConfigs}
            actor={actor}
            canEdit={canEditRules}
            onRateSettingsUpdated={setRateSettings}
            onRefresh={loadAllAccountingData}
          />
        </Suspense>
      ) : normalizedSubTab === 'acc-settings' ? (
        <AccountingSettingsView
          company={company}
          employees={employees}
          accounts={accounts}
          settings={settings}
          rateSettings={rateSettings}
          fiscalYears={fiscalYears}
          periods={periods}
          counters={counters}
          auditLogs={auditLogs}
          costCentres={costCentres}
          journals={journals}
          balances={balances}
          actor={actor}
          canEdit={canManageSettings}
          onRefresh={loadAllAccountingData}
          onSettingsUpdated={setSettings}
          onSelectSubModule={onSelectSubModule}
          onOpenYearEndClose={canManageSettings ? () => setShowYearEndModal(true) : undefined}
        />
      ) : normalizedSubTab === 'acc-journals' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setJournalTabMode('vouchers')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer ${
                  journalTabMode === 'vouchers'
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                    : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Journal Vouchers &amp; Recurring</span>
              </button>
              <button
                type="button"
                onClick={() => setJournalTabMode('ledger')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer ${
                  journalTabMode === 'ledger'
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                    : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Account Ledger</span>
              </button>
            </div>

            {canManageSettings && fiscalYears.some(y => y.status === 'Open') && (
              <button
                type="button"
                onClick={() => setShowYearEndModal(true)}
                className="px-3.5 py-2 rounded-xl bg-amber-600/80 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Year-End Close Wizard</span>
              </button>
            )}
          </div>

          <Suspense
            fallback={
              <LiquidCard variant="glass" padding="lg">
                <div className="py-10 text-center text-xs text-slate-400">Loading General Ledger view...</div>
              </LiquidCard>
            }
          >
            {journalTabMode === 'vouchers' ? (
              <JournalVouchersView
                accounts={accounts}
                fiscalYears={fiscalYears}
                periods={periods}
                journals={journals}
                recurringTemplates={recurringTemplates}
                settings={settings}
                rateSettings={rateSettings}
                costCentres={costCentres}
                workflowConfigs={approvalWorkflowConfigs}
                currentUser={currentUser}
                currentRole={currentRole}
                actor={actor}
                canCreateDraft={canCreateJournalDraft}
                canPostOrReverse={canPostOrReverseJournal}
                onRefresh={loadAllAccountingData}
              />
            ) : (
              <AccountLedgerView
                accounts={accounts}
                fiscalYears={fiscalYears}
                periods={periods}
                balances={balances}
                journals={journals}
                settings={settings}
                rateSettings={rateSettings}
                costCentres={costCentres}
                workflowConfigs={approvalWorkflowConfigs}
                currentUser={currentUser}
                currentRole={currentRole}
                actor={actor}
                canEditDraft={canCreateJournalDraft}
                canPostOrReverse={canPostOrReverseJournal}
                onRefresh={loadAllAccountingData}
              />
            )}
          </Suspense>
        </div>
      ) : normalizedSubTab === 'acc-ar' ? (
        <Suspense
          fallback={
            <LiquidCard variant="glass" padding="lg">
              <div className="py-10 text-center text-xs text-slate-400">Loading Accounts Receivable view...</div>
            </LiquidCard>
          }
        >
          <AccountsReceivableView
            company={company}
            projectRevenues={projectRevenues}
            accounts={accounts}
            fiscalYears={fiscalYears}
            periods={periods}
            balances={balances}
            journals={journals}
            settings={settings}
            rateSettings={rateSettings}
            costCentres={costCentres}
            workflowConfigs={approvalWorkflowConfigs}
            currentUser={currentUser}
            currentRole={currentRole}
            actor={actor}
            canDataEntry={canArDataEntry}
            canPost={canArPost}
            onSelectSubModule={onSelectSubModule}
            onSettingsUpdated={setSettings}
            onRefreshLedger={loadAllAccountingData}
          />
        </Suspense>
      ) : normalizedSubTab === 'acc-ap' ? (
        <Suspense
          fallback={
            <LiquidCard variant="glass" padding="lg">
              <div className="py-10 text-center text-xs text-slate-400">Loading Accounts Payable view...</div>
            </LiquidCard>
          }
        >
          <AccountsPayableView
            company={company}
            vendors={vendors}
            purchaseOrders={purchaseOrders}
            accounts={accounts}
            fiscalYears={fiscalYears}
            periods={periods}
            journals={journals}
            settings={settings}
            rateSettings={rateSettings}
            costCentres={costCentres}
            workflowConfigs={approvalWorkflowConfigs}
            currentUser={currentUser}
            currentRole={currentRole}
            actor={actor}
            canDataEntry={canApDataEntry}
            canPost={canApPost}
            onSelectSubModule={onSelectSubModule}
            onSettingsUpdated={setSettings}
            onRefreshLedger={loadAllAccountingData}
          />
        </Suspense>
      ) : normalizedSubTab === 'acc-bank' ? (
        <Suspense
          fallback={
            <LiquidCard variant="glass" padding="lg">
              <div className="py-10 text-center text-xs text-slate-400">Loading Banking &amp; GL Integrations view...</div>
            </LiquidCard>
          }
        >
          <BankingView
            pettyCashStatements={pettyCashStatements}
            visaRequisitions={visaRequisitions}
            accounts={accounts}
            fiscalYears={fiscalYears}
            periods={periods}
            balances={balances}
            journals={journals}
            settings={settings}
            rateSettings={rateSettings}
            costCentres={costCentres}
            workflowConfigs={approvalWorkflowConfigs}
            currentUser={currentUser}
            currentRole={currentRole}
            actor={actor}
            canEdit={canBankEdit}
            canPost={canBankPost}
            onSelectSubModule={onSelectSubModule}
            onSettingsUpdated={setSettings}
            onRefreshLedger={loadAllAccountingData}
          />
        </Suspense>
      ) : normalizedSubTab === 'acc-assets' ? (
        <Suspense
          fallback={
            <LiquidCard variant="glass" padding="lg">
              <div className="py-10 text-center text-xs text-slate-400">Loading Fixed Assets view...</div>
            </LiquidCard>
          }
        >
          <FixedAssetsView
            assets={assets}
            accounts={accounts}
            fiscalYears={fiscalYears}
            periods={periods}
            journals={journals}
            settings={settings}
            rateSettings={rateSettings}
            costCentres={costCentres}
            workflowConfigs={approvalWorkflowConfigs}
            currentUser={currentUser}
            currentRole={currentRole}
            actor={actor}
            canEdit={canAssetsEdit}
            canPost={canAssetsPost}
            onSelectSubModule={onSelectSubModule}
            onSettingsUpdated={setSettings}
            onRefreshLedger={loadAllAccountingData}
          />
        </Suspense>
      ) : normalizedSubTab === 'acc-operations' ? (
        <Suspense
          fallback={
            <LiquidCard variant="glass" padding="lg">
              <div className="py-10 text-center text-xs text-slate-400">Loading Inventory &amp; Fleet GL Bridge...</div>
            </LiquidCard>
          }
        >
          <InventoryFleetBridgeView
            inventoryItems={inventoryItems}
            itemIssuances={itemIssuances}
            assets={assets}
            fleetServiceRecords={fleetServiceRecords}
            fleetMaintenanceRecords={fleetMaintenanceRecords}
            fleetPartReplacements={fleetPartReplacements}
            fleetAccidentCases={fleetAccidentCases}
            fleetFines={fleetFines}
            fleetFuelEntries={fleetFuelEntries}
            accounts={accounts}
            fiscalYears={fiscalYears}
            periods={periods}
            balances={balances}
            journals={journals}
            settings={settings}
            costCentres={costCentres}
            workflowConfigs={approvalWorkflowConfigs}
            currentUser={currentUser}
            currentRole={currentRole}
            actor={actor}
            canPost={canOpsPost}
            onSelectSubModule={onSelectSubModule}
            onRefreshLedger={loadAllAccountingData}
          />
        </Suspense>
      ) : normalizedSubTab === 'acc-payroll-posting' ? (
        <Suspense
          fallback={
            <LiquidCard variant="glass" padding="lg">
              <div className="py-10 text-center text-xs text-slate-400">Loading Payroll &amp; EOSB GL Posting view...</div>
            </LiquidCard>
          }
        >
          <PayrollAccountingView
            company={company}
            employees={employees}
            payrollApprovals={payrollApprovals}
            finalSettlements={finalSettlements}
            separationRequests={separationRequests}
            leaveSalarySettlements={leaveSalarySettlements}
            loans={loans}
            accounts={accounts}
            fiscalYears={fiscalYears}
            periods={periods}
            balances={balances}
            journals={journals}
            settings={settings}
            rateSettings={rateSettings}
            workflowConfigs={approvalWorkflowConfigs}
            currentUser={currentUser}
            currentRole={currentRole}
            actor={actor}
            hasAccess={canViewPayrollPosting}
            canPost={canPostPayroll}
            onSelectSubModule={onSelectSubModule}
            onSettingsUpdated={setSettings}
            onRefreshLedger={loadAllAccountingData}
          />
        </Suspense>
      ) : normalizedSubTab === 'acc-tax' ? (
        <Suspense
          fallback={
            <LiquidCard variant="glass" padding="lg">
              <div className="py-10 text-center text-xs text-slate-400">Loading Tax &amp; Compliance view...</div>
            </LiquidCard>
          }
        >
          <TaxComplianceView
            company={company}
            employees={employees}
            vendors={vendors}
            accounts={accounts}
            fiscalYears={fiscalYears}
            periods={periods}
            balances={balances}
            journals={journals}
            settings={settings}
            rateSettings={rateSettings}
            workflowConfigs={approvalWorkflowConfigs}
            currentUser={currentUser}
            currentRole={currentRole}
            actor={actor}
            canEdit={canTaxEdit}
            canPost={canTaxPost}
            canViewPayrollPosting={canViewPayrollPosting}
            onSelectSubModule={onSelectSubModule}
            onSettingsUpdated={setSettings}
            onRefreshLedger={loadAllAccountingData}
          />
        </Suspense>
      ) : normalizedSubTab === 'acc-budget' ? (
        <Suspense
          fallback={
            <LiquidCard variant="glass" padding="lg">
              <div className="py-10 text-center text-xs text-slate-400">Loading Budgeting &amp; Variance view...</div>
            </LiquidCard>
          }
        >
          <BudgetingView
            company={company}
            employees={employees}
            projects={projects}
            purchaseOrders={purchaseOrders}
            accounts={accounts}
            fiscalYears={fiscalYears}
            periods={periods}
            balances={balances}
            journals={journals}
            apBills={apBillsForBudget}
            budgets={budgets}
            settings={settings}
            rateSettings={rateSettings}
            costCentres={costCentres}
            workflowConfigs={approvalWorkflowConfigs}
            actor={actor}
            canEdit={canBudgetEdit}
            canApprove={canBudgetApprove}
            onSelectSubModule={onSelectSubModule}
            onRefreshLedger={loadAllAccountingData}
          />
        </Suspense>
      ) : normalizedSubTab === 'acc-coa' ? (
        showOpeningWizard ? (
          <OpeningBalanceWizardView
            accounts={accounts}
            fiscalYears={fiscalYears}
            periods={periods}
            settings={settings}
            costCentres={costCentres}
            employees={employees}
            actor={actor}
            canPost={canPostOpeningBalances}
            onRefresh={loadAllAccountingData}
            onBackToCoa={() => setShowOpeningWizard(false)}
          />
        ) : (
          <ChartOfAccountsView
            accounts={accounts}
            actor={actor}
            canEdit={canManageCoa}
            companyName={company?.name}
            onRefresh={loadAllAccountingData}
            onOpenOpeningWizard={() => setShowOpeningWizard(true)}
          />
        )
      ) : normalizedSubTab === 'acc-dashboard' ? (
        <Suspense
          fallback={
            <LiquidCard variant="glass" padding="lg">
              <div className="py-10 text-center text-xs text-slate-400">Loading Accounting Executive Dashboard...</div>
            </LiquidCard>
          }
        >
          <AccountingDashboardView
            company={company}
            accounts={accounts}
            fiscalYears={fiscalYears}
            periods={periods}
            balances={balances}
            journals={journals}
            settings={settings}
            rateSettings={rateSettings}
            costCentres={costCentres}
            projects={projects}
            vendors={vendors}
            purchaseOrders={purchaseOrders}
            employees={employees}
            payrollApprovals={payrollApprovals}
            finalSettlements={finalSettlements}
            separationRequests={separationRequests}
            taxComputations={taxComputations}
            whtRemittances={whtRemittances}
            budgets={budgets}
            budgetAlerts={dashboardBudgetAlerts}
            apBills={apBillsForBudget}
            apPayments={apPaymentsForTax}
            payrollPostings={payrollPostingsForTax}
            canViewPayrollPosting={canViewPayrollPosting}
            onSelectSubModule={onSelectSubModule}
            onOpenJournals={() => {
              setJournalTabMode('vouchers');
              onSelectSubModule('acc-journals');
            }}
            onRefreshLedger={loadAllAccountingData}
          />
        </Suspense>
      ) : (
        <Suspense
          fallback={
            <LiquidCard variant="glass" padding="lg">
              <div className="py-10 text-center text-xs text-slate-400">Loading Financial Reports Hub...</div>
            </LiquidCard>
          }
        >
          <FinancialReportsView
            company={company}
            accounts={accounts}
            fiscalYears={fiscalYears}
            periods={periods}
            balances={balances}
            journals={journals}
            settings={settings}
            rateSettings={rateSettings}
            costCentres={costCentres}
            projects={projects}
            departments={departments}
            vendors={vendors}
            purchaseOrders={purchaseOrders}
            assets={assets}
            employees={employees}
            payrollApprovals={payrollApprovals}
            finalSettlements={finalSettlements}
            separationRequests={separationRequests}
            loans={loans}
            taxComputations={taxComputations}
            whtRemittances={whtRemittances}
            budgets={budgets}
            apBills={apBillsForBudget}
            apPayments={apPaymentsForTax}
            payrollPostings={payrollPostingsForTax}
            workflowConfigs={approvalWorkflowConfigs}
            currentUser={currentUser}
            currentRole={currentRole}
            actor={actor}
            canViewPayrollPosting={canViewPayrollPosting}
            canCreateJournalDraft={canCreateJournalDraft}
            canPostOrReverseJournal={canPostOrReverseJournal}
            onRefreshLedger={loadAllAccountingData}
          />
        </Suspense>
      )}

      {showYearEndModal && (
        <Suspense fallback={null}>
          <PeriodYearEndCloseModal
            fiscalYears={fiscalYears}
            periods={periods}
            accounts={accounts}
            balances={balances}
            journals={journals}
            settings={settings}
            rateSettings={rateSettings}
            employees={employees}
            workflowConfigs={approvalWorkflowConfigs}
            currentUser={currentUser}
            currentRole={currentRole}
            actor={actor}
            onClose={() => setShowYearEndModal(false)}
            onCompleted={async () => {
              await loadAllAccountingData();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

export const AccountingShellView: React.FC<AccountingShellViewProps> = props => (
  <ErrorBoundary>
    <AccountingShellInner {...props} />
  </ErrorBoundary>
);
