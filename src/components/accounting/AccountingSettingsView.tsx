import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarRange,
  CheckCircle2,
  DollarSign,
  Hash,
  History,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sliders,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import { LiquidCard } from '../../design-system/LiquidCard';
import { ApproverRef, CompanyProfile, Employee } from '../../types';
import { formatQAR, getQatarTodayISO } from '../../utils/qatarDateMoney';
import { createApproverRefFromEmployee } from '../../utils/workflowApproverUtils';
import { EmployeeSearchPicker } from '../EmployeeSearchPicker';
import {
  AccAccount,
  AccActor,
  AccAuditLog,
  AccBalance,
  AccCostCentreRef,
  AccCounter,
  AccDefaultAccountMappings,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccPeriodStatus,
  AccRateSettings,
  AccSettings,
  BalanceVerifyResult,
  MappingHealthItem,
  checkTrialBalanceIntegrity,
  createFiscalYearWithPeriods,
  formatDDMMYYYY,
  formatNumberSeriesPreview,
  getEffectiveApprovalThresholds,
  getEffectiveCitRule,
  getEffectiveFxRatesTable,
  getEffectiveLegalReserveRule,
  getEffectiveVatRule,
  getEffectiveWhtCategories,
  rebuildBalancesFromJournals,
  saveAccountingSettings,
  updateCounterSeriesConfig,
  validateAndTransitionPeriodStatus,
  validateMappings,
  verifyBalancesFromJournals,
} from '../../services/accounting';

interface AccountingSettingsViewProps {
  company: CompanyProfile;
  employees: Employee[];
  accounts: AccAccount[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  counters: AccCounter[];
  auditLogs: AccAuditLog[];
  costCentres: AccCostCentreRef[];
  journals?: AccJournalVoucher[];
  balances?: AccBalance[];
  actor: AccActor;
  canEdit: boolean;
  onRefresh: () => Promise<void>;
  onSettingsUpdated: (next: AccSettings) => void;
  onSelectSubModule?: (tabId: string) => void;
  onOpenYearEndClose?: () => void;
}

type SettingsTab = 'company-periods' | 'counters' | 'mappings' | 'approvers' | 'cost-centres' | 'audit';

const MAPPING_FIELDS: Array<{ key: keyof AccDefaultAccountMappings; label: string; hint: string }> = [
  { key: 'arControlAccountId', label: 'Accounts Receivable (AR Control)', hint: 'Default trade receivables control account' },
  { key: 'apControlAccountId', label: 'Accounts Payable (AP Control)', hint: 'Default trade payables control account' },
  { key: 'retainedEarningsAccountId', label: 'Retained Earnings', hint: 'Prior-years accumulated profits/losses' },
  { key: 'currentYearEarningsAccountId', label: 'Current Year Earnings', hint: 'Year-end P&L closing account' },
  { key: 'openingBalanceEquityAccountId', label: 'Opening Balance Equity', hint: 'Suspense offset for opening balance migrations' },
  { key: 'cashOnHandAccountId', label: 'Cash on Hand', hint: 'Primary physical cash GL account' },
  { key: 'pettyCashAccountId', label: 'Petty Cash Control', hint: 'Branch & HQ petty cash imprest GL account' },
  { key: 'defaultBankAccountId', label: 'Default Operating Bank', hint: 'Primary corporate bank account' },
  { key: 'salariesPayableAccountId', label: 'Accrued Salaries Payable', hint: 'Monthly payroll accrual liability' },
  { key: 'wpsPayableAccountId', label: 'WPS Salary Payable', hint: 'Qatar Wage Protection System clearing' },
  { key: 'leaveTicketProvisionAccountId', label: 'Leave & Air-Ticket Provision', hint: 'Article 79 leave & air-ticket accrual' },
  { key: 'eosbProvisionAccountId', label: 'EOSB Provision', hint: 'Article 54 end-of-service gratuity provision' },
  { key: 'retentionReceivableAccountId', label: 'Retention Receivable', hint: 'Contract customer holdbacks' },
  { key: 'retentionPayableAccountId', label: 'Retention Payable', hint: 'Subcontractor/vendor holdbacks' },
  { key: 'advanceToSuppliersAccountId', label: 'Advances to Suppliers', hint: 'Prepaid supplier deposits' },
  { key: 'advanceFromCustomersAccountId', label: 'Advances from Customers', hint: 'Unearned customer mobilization deposits' },
  { key: 'staffLoansAccountId', label: 'Staff Loans & Advances', hint: 'Employee payroll loan recovery GL' },
  { key: 'depreciationExpenseAccountId', label: 'Depreciation Expense', hint: 'Default monthly PPE depreciation debit' },
  { key: 'bankChargesAccountId', label: 'Bank Charges & Commission', hint: 'Bank fees and remittance charges' },
  { key: 'fxGainLossAccountId', label: 'FX Gain / (Loss)', hint: 'Realized & unrealized foreign exchange variance' },
  { key: 'whtPayableAccountId', label: 'Withholding Tax (WHT) Payable', hint: 'Qatar GTA withholding tax liability' },
  { key: 'incomeTaxPayableAccountId', label: 'Corporate Income Tax Payable', hint: 'Annual GTA corporate income tax liability' },
  { key: 'pdcReceivableAccountId', label: 'Post-Dated Cheques (PDC) Receivable', hint: 'Holding GL account for unmatured customer PDCs' },
  { key: 'eclAllowanceAccountId', label: 'Allowance for Expected Credit Losses (ECL)', hint: 'IFRS 9 contra-asset impairment allowance on AR' },
  { key: 'badDebtExpenseAccountId', label: 'Bad Debt / ECL Impairment Expense', hint: 'P&L charge for IFRS 9 ECL provisions & direct write-offs' },
  { key: 'defaultRevenueAccountId', label: 'Default Sales / Project Revenue', hint: 'Default credit account on AR & linked project invoices' },
  { key: 'salesDiscountsAccountId', label: 'Sales Discounts & Back-Charge Deductions', hint: 'Credit notes and GP/Medical deductions from project invoices' },
  { key: 'pdcPayableAccountId', label: 'Post-Dated Cheques (PDC) Payable', hint: 'Holding GL account for unmatured issued supplier PDCs' },
  { key: 'prepaidVisaAccountId', label: 'Prepaid Visa & Residence Permit Fees', hint: 'Prepayment asset amortised monthly from HR visa requisitions' },
  { key: 'visaExpenseAccountId', label: 'Visa & Immigration Renewal Expense', hint: 'P&L charge for direct visa postings and monthly amortisation' },
  { key: 'defaultExpenseAccountId', label: 'Default Operating / General Expense', hint: 'Fallback debit account for purchase bills and petty cash lines' },
  { key: 'cwipAccountId', label: 'Capital Work-in-Progress (CWIP)', hint: 'Accumulated capital expenditure prior to transfer to PPE' },
  { key: 'assetDisposalGainLossAccountId', label: 'Gain / (Loss) on Disposal of Fixed Assets', hint: 'P&L derecognition account when disposing fixed assets' },
  { key: 'inventoryAccountId', label: 'Inventory & Site Consumables', hint: 'Warehouse stock asset account debited on restock and credited on issuance' },
  { key: 'inventoryCogsAccountId', label: 'Direct Materials & Consumables Expense', hint: 'Cost of sales account debited when consumables/PPE stock are issued to projects' },
  { key: 'fleetFuelAccountId', label: 'Project Fuel & Transportation', hint: 'Direct cost account for fleet fuel vouchers & monthly fuel batches' },
  { key: 'fleetMaintenanceAccountId', label: 'Repairs, Maintenance & Fleet Operating', hint: 'Expense account for vehicle servicing, spare parts, fines & accident net costs' },
  { key: 'vatInputAccountId', label: 'Input VAT Recoverable (Inactive)', hint: 'Placeholder for future GCC VAT' },
  { key: 'vatOutputAccountId', label: 'Output VAT Payable (Inactive)', hint: 'Placeholder for future GCC VAT' },
];

export const AccountingSettingsView: React.FC<AccountingSettingsViewProps> = ({
  company,
  employees,
  accounts,
  settings,
  rateSettings,
  fiscalYears,
  periods,
  counters,
  auditLogs,
  costCentres,
  journals = [],
  balances = [],
  actor,
  canEdit,
  onRefresh,
  onSettingsUpdated,
  onSelectSubModule,
  onOpenYearEndClose,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SettingsTab>('company-periods');
  const [draftSettings, setDraftSettings] = useState<AccSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Fiscal Year Creation Modal
  const [showNewFyModal, setShowNewFyModal] = useState(false);
  const currentYear = Number(getQatarTodayISO().slice(0, 4)) || 2026;
  const [newFyStartYear, setNewFyStartYear] = useState<number>(currentYear);
  const [newFyStartMonth, setNewFyStartMonth] = useState<number>(company?.fiscalYearStartMonth || settings.fiscalYearStartMonth || 1);
  const [selectedFyId, setSelectedFyId] = useState<string>(fiscalYears[0]?.id || '');
  const [creatingFy, setCreatingFy] = useState(false);

  // Period Status Transition Modal
  const [periodModalTarget, setPeriodModalTarget] = useState<{ period: AccPeriod; nextStatus: AccPeriodStatus } | null>(null);
  const [periodCheckerEmpId, setPeriodCheckerEmpId] = useState<string>(settings.approvers.periodCloseController?.employeeId || '');
  const [periodReason, setPeriodReason] = useState<string>('');
  const [updatingPeriod, setUpdatingPeriod] = useState(false);

  // Counter Editing
  const [editingCounter, setEditingCounter] = useState<AccCounter | null>(null);
  const [counterPrefixInput, setCounterPrefixInput] = useState('');
  const [counterPaddingInput, setCounterPaddingInput] = useState(5);
  const [savingCounter, setSavingCounter] = useState(false);

  // Audit Log Inspection
  const [auditSearch, setAuditSearch] = useState('');
  const [selectedAudit, setSelectedAudit] = useState<AccAuditLog | null>(null);

  // Cost Centre Filter
  const [ccFilter, setCcFilter] = useState('');

  // Mapping Health & Verify/Rebuild Balances
  const [focusedMappingKey, setFocusedMappingKey] = useState<string | null>(null);
  const [showAllMappingsHealth, setShowAllMappingsHealth] = useState(false);
  const [verifyingBalances, setVerifyingBalances] = useState(false);
  const [rebuildingBalances, setRebuildingBalances] = useState(false);
  const [balanceVerifyResult, setBalanceVerifyResult] = useState<BalanceVerifyResult | null>(null);

  const canApplyRebuild =
    actor.role === 'Super Admin' || actor.role === 'Finance/Payroll Officer';

  React.useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  React.useEffect(() => {
    if (!selectedFyId && fiscalYears.length > 0) {
      setSelectedFyId(fiscalYears[0].id);
    }
  }, [fiscalYears, selectedFyId]);

  const activePostingAccounts = useMemo(
    () =>
      accounts
        .filter(a => a.level === 'Posting')
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [accounts]
  );

  const activeEmployees = useMemo(
    () =>
      employees.filter(e => {
        const s = (e.status || 'Active').toLowerCase();
        return s === 'active' || s === 'probation' || s === 'on leave' || e.is_active === true;
      }),
    [employees]
  );

  const activeFiscalPeriods = useMemo(() => {
    const targetId = selectedFyId || fiscalYears[0]?.id;
    return periods
      .filter(p => p.fiscalYearId === targetId)
      .sort((a, b) => a.periodNumber - b.periodNumber);
  }, [periods, selectedFyId, fiscalYears]);

  const activeFiscalCounters = useMemo(() => {
    const targetYear = fiscalYears.find(y => y.id === (selectedFyId || fiscalYears[0]?.id));
    const fyCode = targetYear?.code;
    if (!fyCode) return counters;
    return counters.filter(c => c.fiscalYearCode === fyCode);
  }, [counters, fiscalYears, selectedFyId]);

  const filteredCostCentres = useMemo(() => {
    const q = ccFilter.trim().toLowerCase();
    if (!q) return costCentres;
    return costCentres.filter(
      c =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.source.toLowerCase().includes(q)
    );
  }, [costCentres, ccFilter]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      l =>
        l.userName.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.entityType.toLowerCase().includes(q) ||
        l.summary.toLowerCase().includes(q)
    );
  }, [auditLogs, auditSearch]);

  const mappingHealth = useMemo(
    () => validateMappings(accounts, draftSettings),
    [accounts, draftSettings]
  );

  const todayISO = getQatarTodayISO();
  const effectiveCitRule = useMemo(
    () => getEffectiveCitRule(rateSettings, settings, todayISO).value,
    [rateSettings, settings, todayISO]
  );
  const effectiveVatRule = useMemo(
    () => getEffectiveVatRule(rateSettings, settings, todayISO).value,
    [rateSettings, settings, todayISO]
  );
  const effectiveDefaultWhtRatePct = useMemo(() => {
    const cats = getEffectiveWhtCategories(rateSettings, settings, todayISO);
    const activeNonZero = cats.find(c => c.active && c.ratePct > 0);
    return activeNonZero?.ratePct ?? settings.taxSettings?.defaultWhtRatePct ?? 5;
  }, [rateSettings, settings, todayISO]);
  const effectiveFxTable = useMemo(
    () => getEffectiveFxRatesTable(rateSettings, settings, todayISO),
    [rateSettings, settings, todayISO]
  );
  const effectiveLegalReserve = useMemo(
    () => getEffectiveLegalReserveRule(rateSettings, settings, todayISO).value,
    [rateSettings, settings, todayISO]
  );
  const effectiveApprovalThresholds = useMemo(
    () => getEffectiveApprovalThresholds(rateSettings, settings, todayISO).value,
    [rateSettings, settings, todayISO]
  );

  const tbIntegrity = useMemo(
    () => checkTrialBalanceIntegrity({ balances, journals, periods }),
    [balances, journals, periods]
  );

  const handleSaveSettings = async () => {
    if (!canEdit) return;
    setSavingSettings(true);
    setBanner(null);
    try {
      const saved = await saveAccountingSettings(draftSettings, settings, actor);
      onSettingsUpdated(saved);
      await onRefresh();
      setBanner({ type: 'success', text: 'Accounting settings saved to Firestore and recorded in the audit log.' });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to save Accounting Settings.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateFiscalYear = async () => {
    if (!canEdit) return;
    setCreatingFy(true);
    setBanner(null);
    try {
      const created = await createFiscalYearWithPeriods({
        startYear: newFyStartYear,
        startMonth: newFyStartMonth,
        existingYears: fiscalYears,
        actor,
      });
      setShowNewFyModal(false);
      setSelectedFyId(created.fiscalYear.id);
      await onRefresh();
      setBanner({
        type: 'success',
        text: `Created ${created.fiscalYear.code} with 12 Open periods and ${created.counters.length} number series counters.`,
      });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Could not create fiscal year.' });
    } finally {
      setCreatingFy(false);
    }
  };

  const handleConfirmPeriodChange = async () => {
    if (!periodModalTarget || !canEdit) return;
    const checkerEmp = activeEmployees.find(e => e.id === periodCheckerEmpId);
    const checkerRef: ApproverRef | null = checkerEmp ? createApproverRefFromEmployee(checkerEmp) : null;

    if (!checkerRef) {
      setBanner({ type: 'error', text: 'Select a Checker from the Employee Directory to authorize period status change.' });
      return;
    }

    setUpdatingPeriod(true);
    setBanner(null);
    try {
      const updated = await validateAndTransitionPeriodStatus({
        periodId: periodModalTarget.period.id,
        nextStatus: periodModalTarget.nextStatus,
        reason: periodReason,
        checker: checkerRef,
        journals,
        actor,
      });
      setPeriodModalTarget(null);
      setPeriodReason('');
      await onRefresh();
      if (updated._tbWarning) {
        setBanner({
          type: 'error',
          text: `Period ${updated.label} updated to ${updated.status}, BUT post-close Trial Balance check flagged: ${updated._tbWarning}. Run "Verify and rebuild balances" below.`,
        });
      } else {
        setBanner({
          type: 'success',
          text: `Period ${updated.label} updated to ${updated.status} (verified by ${checkerRef.name}; Trial Balance check passed).`,
        });
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to update period status.' });
    } finally {
      setUpdatingPeriod(false);
    }
  };

  const handleVerifyBalances = async () => {
    setVerifyingBalances(true);
    setBanner(null);
    try {
      const result = await verifyBalancesFromJournals();
      setBalanceVerifyResult(result);
      if (!result.hasDiscrepancies && result.isBalancedOverall) {
        setBanner({
          type: 'success',
          text: `Verified ${result.journalCount} posted journals: all stored period balances match and Trial Balance is balanced (${formatQAR(result.ledgerTotalDebit)}).`,
        });
      } else {
        setBanner({
          type: 'error',
          text: `Verification found ${result.discrepancies.length} balance cache discrepancy(ies) across ${result.unbalancedPeriods.length} period(s).`,
        });
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to verify balances against journals.' });
    } finally {
      setVerifyingBalances(false);
    }
  };

  const handleRebuildBalances = async () => {
    if (!canApplyRebuild) return;
    setRebuildingBalances(true);
    setBanner(null);
    try {
      const res = await rebuildBalancesFromJournals({ actor });
      setBalanceVerifyResult(res.verification);
      await onRefresh();
      setBanner({
        type: 'success',
        text: `Rebuild complete: updated ${res.updatedCount} balance doc(s) and zeroed ${res.zeroedCount} stale doc(s) from ${res.verification.journalCount} posted journals.`,
      });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to rebuild acc_balances.' });
    } finally {
      setRebuildingBalances(false);
    }
  };

  const handleJumpToMappingField = (item: MappingHealthItem) => {
    if (item.settingsTab === 'external' && item.externalSubModule && onSelectSubModule) {
      onSelectSubModule(item.externalSubModule);
      return;
    }
    if (!item.fieldKey) return;
    setFocusedMappingKey(item.fieldKey);
    const el = document.getElementById(`mapping-field-${item.fieldKey}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus();
    }
  };

  const handleSaveCounter = async () => {
    if (!editingCounter || !canEdit) return;
    setSavingCounter(true);
    setBanner(null);
    try {
      await updateCounterSeriesConfig(
        editingCounter,
        { prefix: counterPrefixInput, padding: counterPaddingInput },
        actor
      );
      setEditingCounter(null);
      await onRefresh();
      setBanner({ type: 'success', text: `Number series ${editingCounter.id} updated.` });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to update number series.' });
    } finally {
      setSavingCounter(false);
    }
  };

  const setApproverField = (key: keyof AccSettings['approvers'], emp: Employee) => {
    setDraftSettings(prev => ({
      ...prev,
      approvers: {
        ...prev.approvers,
        [key]: createApproverRefFromEmployee(emp),
      },
    }));
  };

  const tabBtnClass = (tab: SettingsTab) =>
    `px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
      activeSubTab === tab
        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40 shadow'
        : 'bg-slate-900/60 text-slate-400 border border-slate-800 hover:text-white hover:bg-slate-800/70'
    }`;

  return (
    <div className="space-y-5">
      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setActiveSubTab('company-periods')} className={tabBtnClass('company-periods')}>
            <CalendarRange className="w-3.5 h-3.5" />
            <span>Company &amp; Fiscal Periods</span>
          </button>
          <button type="button" onClick={() => setActiveSubTab('counters')} className={tabBtnClass('counters')}>
            <Hash className="w-3.5 h-3.5" />
            <span>Number Series Counters</span>
          </button>
          <button type="button" onClick={() => setActiveSubTab('mappings')} className={tabBtnClass('mappings')}>
            <Sliders className="w-3.5 h-3.5" />
            <span>Default GL Mappings &amp; Tax</span>
          </button>
          <button type="button" onClick={() => setActiveSubTab('approvers')} className={tabBtnClass('approvers')}>
            <UserCheck className="w-3.5 h-3.5" />
            <span>Approvers &amp; Thresholds</span>
          </button>
          <button type="button" onClick={() => setActiveSubTab('cost-centres')} className={tabBtnClass('cost-centres')}>
            <Layers className="w-3.5 h-3.5" />
            <span>Cost Centres ({costCentres.length})</span>
          </button>
          <button type="button" onClick={() => setActiveSubTab('audit')} className={tabBtnClass('audit')}>
            <History className="w-3.5 h-3.5" />
            <span>Audit Log ({auditLogs.length})</span>
          </button>
        </div>

        {(activeSubTab === 'mappings' || activeSubTab === 'approvers') && canEdit && (
          <button
            type="button"
            onClick={handleSaveSettings}
            disabled={savingSettings}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-500 hover:to-teal-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingSettings ? 'Saving...' : 'Save Accounting Settings'}</span>
          </button>
        )}
      </div>

      {/* TAB 1: Company Identity & Fiscal Periods */}
      {activeSubTab === 'company-periods' && (
        <div className="space-y-5">
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Company Statutory Identity (Read-Only from CompanyProfile)</h3>
                  <p className="text-xs text-slate-400">
                    All statutory identifiers, IBAN, and fiscal start month inherit dynamically from Company Settings.
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700 text-[11px] font-mono text-cyan-300">
                Base Currency: QAR
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-slate-400 text-[11px]">Legal Company Name</div>
                <div className="text-white font-semibold mt-0.5">{company.name || 'Not configured in Company Settings'}</div>
                {company.nameArabic && <div className="text-slate-400 text-[11px] mt-0.5" dir="rtl">{company.nameArabic}</div>}
              </div>
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-slate-400 text-[11px]">CR Number &amp; Tax Card</div>
                <div className="text-white font-mono mt-0.5">CR: {company.crNumber || '—'}</div>
                <div className="text-slate-300 font-mono text-[11px] mt-0.5">Tax ID: {company.taxNumber || '—'}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-slate-400 text-[11px]">Corporate IBAN &amp; Contact</div>
                <div className="text-white font-mono text-[11px] mt-0.5 break-all">{company.iban || 'IBAN not configured'}</div>
                <div className="text-slate-400 text-[11px] mt-0.5">{company.email || company.phone || '—'}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-slate-400 text-[11px]">Fiscal Year Start Month</div>
                <div className="text-cyan-300 font-bold mt-0.5">
                  Month {company.fiscalYearStartMonth || settings.fiscalYearStartMonth || 1} ({new Date(2026, (company.fiscalYearStartMonth || 1) - 1, 1).toLocaleString('en-US', { month: 'long' })})
                </div>
                <div className="text-slate-400 text-[11px] mt-0.5">{company.city ? `${company.city}, ${company.country || 'Qatar'}` : company.country || 'Qatar'}</div>
              </div>
            </div>
          </LiquidCard>

          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-white">Fiscal Years &amp; 12-Month Period Matrix</h3>
                <p className="text-xs text-slate-400">
                  Manage Open, Soft-close, and Hard-close monthly accounting periods. Closed periods block postings.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {fiscalYears.length > 0 && (
                  <select
                    value={selectedFyId}
                    onChange={e => setSelectedFyId(e.target.value)}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                  >
                    {fiscalYears.map(fy => (
                      <option key={fy.id} value={fy.id}>
                        {fy.code} ({formatDDMMYYYY(fy.startDate)} – {formatDDMMYYYY(fy.endDate)})
                      </option>
                    ))}
                  </select>
                )}
                {canEdit && onOpenYearEndClose && fiscalYears.some(y => y.status === 'Open') && (
                  <button
                    type="button"
                    onClick={onOpenYearEndClose}
                    className="px-3.5 py-2 rounded-xl bg-amber-600/80 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Year-End Close</span>
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setShowNewFyModal(true)}
                    className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Fiscal Year</span>
                  </button>
                )}
              </div>
            </div>

            {fiscalYears.length === 0 ? (
              <div className="p-8 text-center rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
                <CalendarRange className="w-8 h-8 text-cyan-400 mx-auto" />
                <p className="text-sm font-semibold text-white">No Fiscal Years Configured</p>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Create your first fiscal year using CompanyProfile&apos;s fiscal start month to generate 12 monthly Open periods and gapless document number series.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 uppercase text-[11px]">
                      <th className="py-2.5 px-3">Period</th>
                      <th className="py-2.5 px-3">Month</th>
                      <th className="py-2.5 px-3">Date Range (DD/MM/YYYY)</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Last Action</th>
                      <th className="py-2.5 px-3 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {activeFiscalPeriods.map(period => (
                      <tr key={period.id} className="hover:bg-slate-900/40">
                        <td className="py-2.5 px-3 font-mono text-slate-300">P{String(period.periodNumber).padStart(2, '0')}</td>
                        <td className="py-2.5 px-3 font-semibold text-white">{period.label}</td>
                        <td className="py-2.5 px-3 text-slate-300 font-mono">
                          {formatDDMMYYYY(period.startDate)} – {formatDDMMYYYY(period.endDate)}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                              period.status === 'Open'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : period.status === 'Soft-close'
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                            }`}
                          >
                            {period.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-400 text-[11px]">
                          {period.updatedBy} ({formatDDMMYYYY(period.updatedAt)})
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {canEdit && (
                            <div className="inline-flex items-center gap-1.5">
                              {period.status === 'Open' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPeriodModalTarget({ period, nextStatus: 'Soft-close' });
                                      setPeriodReason('');
                                    }}
                                    className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Soft-close
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPeriodModalTarget({ period, nextStatus: 'Hard-close' });
                                      setPeriodReason('');
                                    }}
                                    className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Hard-close
                                  </button>
                                </>
                              )}
                              {period.status === 'Soft-close' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPeriodModalTarget({ period, nextStatus: 'Open' });
                                      setPeriodReason('');
                                    }}
                                    className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Reopen
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPeriodModalTarget({ period, nextStatus: 'Hard-close' });
                                      setPeriodReason('');
                                    }}
                                    className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Hard-close
                                  </button>
                                </>
                              )}
                              {period.status === 'Hard-close' && actor.role === 'Super Admin' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPeriodModalTarget({ period, nextStatus: 'Soft-close' });
                                    setPeriodReason('');
                                  }}
                                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Unlock className="w-3 h-3" />
                                  <span>Admin Unlock</span>
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </LiquidCard>

          {/* Verify and rebuild balances */}
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-cyan-400" />
                  <span>Verify and rebuild balances</span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                      tbIntegrity.isBalanced
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                    }`}
                  >
                    {tbIntegrity.isBalanced ? 'TB Balanced' : 'Out of Balance'}
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Recomputes expected period account balances directly from posted/reversed <code className="text-slate-300">acc_journals</code> and repairs stale <code className="text-slate-300">acc_balances</code> cache records.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={verifyingBalances || rebuildingBalances}
                  onClick={handleVerifyBalances}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${verifyingBalances ? 'animate-spin' : ''}`} />
                  <span>{verifyingBalances ? 'Verifying...' : 'Verify Balances'}</span>
                </button>
                {canApplyRebuild ? (
                  <button
                    type="button"
                    disabled={rebuildingBalances || verifyingBalances}
                    onClick={handleRebuildBalances}
                    className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{rebuildingBalances ? 'Rebuilding...' : 'Apply Rebuild'}</span>
                  </button>
                ) : (
                  <span className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-[11px] text-slate-400">
                    Apply Rebuild requires Super Admin or Finance/Payroll Officer
                  </span>
                )}
              </div>
            </div>

            {!tbIntegrity.isBalanced && (
              <div className="mb-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{tbIntegrity.message}</span>
              </div>
            )}

            {balanceVerifyResult && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800">
                    <div className="text-[11px] text-slate-400">Posted Journals Checked</div>
                    <div className="font-mono font-bold text-white mt-0.5">
                      {balanceVerifyResult.journalCount}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800">
                    <div className="text-[11px] text-slate-400">Journals Dr / Cr</div>
                    <div className="font-mono font-bold text-cyan-300 mt-0.5">
                      {formatQAR(balanceVerifyResult.ledgerTotalDebit)} / {formatQAR(balanceVerifyResult.ledgerTotalCredit)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800">
                    <div className="text-[11px] text-slate-400">Stored Balances Dr / Cr</div>
                    <div className="font-mono font-bold text-slate-200 mt-0.5">
                      {formatQAR(balanceVerifyResult.storedTotalDebit)} / {formatQAR(balanceVerifyResult.storedTotalCredit)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800">
                    <div className="text-[11px] text-slate-400">Discrepancies</div>
                    <div
                      className={`font-mono font-bold mt-0.5 ${
                        balanceVerifyResult.discrepancies.length === 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {balanceVerifyResult.discrepancies.length} row(s)
                    </div>
                  </div>
                </div>

                {balanceVerifyResult.discrepancies.length > 0 && (
                  <div className="overflow-x-auto max-h-60 overflow-y-auto border border-slate-800 rounded-xl">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-900/90 sticky top-0">
                        <tr className="border-b border-slate-800 text-slate-400 uppercase">
                          <th className="py-2 px-3">Period</th>
                          <th className="py-2 px-3">Account</th>
                          <th className="py-2 px-3">Issue</th>
                          <th className="py-2 px-3 text-right">Stored Dr / Cr</th>
                          <th className="py-2 px-3 text-right">Expected Dr / Cr</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {balanceVerifyResult.discrepancies.map(d => (
                          <tr key={d.balanceId} className="hover:bg-slate-900/40">
                            <td className="py-2 px-3 text-white">{d.periodLabel}</td>
                            <td className="py-2 px-3 font-mono text-slate-200">
                              {d.accountCode} — {d.accountNameEn}
                            </td>
                            <td className="py-2 px-3">
                              <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 uppercase font-bold text-[10px]">
                                {d.issue}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-slate-300">
                              {formatQAR(d.storedDebit)} / {formatQAR(d.storedCredit)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-emerald-300">
                              {formatQAR(d.expectedDebit)} / {formatQAR(d.expectedCredit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </LiquidCard>
        </div>
      )}

      {/* TAB 2: Number Series Counters */}
      {activeSubTab === 'counters' && (
        <LiquidCard variant="glass" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-white">Document Number Series (Transactional Counters — Zero Gaps)</h3>
              <p className="text-xs text-slate-400">
                Each document type maintains a dedicated Firestore transactional counter per fiscal year.
              </p>
            </div>
            {fiscalYears.length > 0 && (
              <select
                value={selectedFyId}
                onChange={e => setSelectedFyId(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
              >
                {fiscalYears.map(fy => (
                  <option key={fy.id} value={fy.id}>{fy.code}</option>
                ))}
              </select>
            )}
          </div>

          {activeFiscalCounters.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 bg-slate-900/50 rounded-xl border border-slate-800">
              Create a fiscal year in Company &amp; Fiscal Periods to initialize document number series counters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 uppercase text-[11px]">
                    <th className="py-2.5 px-3">Doc Type</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3">Fiscal Year</th>
                    <th className="py-2.5 px-3">Prefix</th>
                    <th className="py-2.5 px-3">Next Seq</th>
                    <th className="py-2.5 px-3">Next Formatted Preview</th>
                    <th className="py-2.5 px-3">Last Issued</th>
                    {canEdit && <th className="py-2.5 px-3 text-right">Edit</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {activeFiscalCounters.map(counter => (
                    <tr key={counter.id} className="hover:bg-slate-900/40">
                      <td className="py-2.5 px-3 font-mono font-bold text-cyan-300">{counter.docType}</td>
                      <td className="py-2.5 px-3 text-white">{counter.docTypeLabel}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-300">{counter.fiscalYearCode}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-200">{counter.prefix}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-200">{counter.nextNumber}</td>
                      <td className="py-2.5 px-3 font-mono text-emerald-300">
                        {formatNumberSeriesPreview(counter.prefix, counter.fiscalYearCode, counter.nextNumber, counter.padding)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-400">{counter.lastIssuedNumber || '—'}</td>
                      {canEdit && (
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCounter(counter);
                              setCounterPrefixInput(counter.prefix);
                              setCounterPaddingInput(counter.padding);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold cursor-pointer"
                          >
                            Configure
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </LiquidCard>
      )}

      {/* TAB 3: Default Account Mappings & Tax Rates */}
      {activeSubTab === 'mappings' && (
        <div className="space-y-5">
          {/* Mapping health panel */}
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  {mappingHealth.allOk ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-400" />
                  )}
                  <span>Mapping health</span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                      mappingHealth.allOk
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                    }`}
                  >
                    {mappingHealth.allOk
                      ? `All ${mappingHealth.totalCount} Mappings Valid`
                      : `${mappingHealth.failedCount} of ${mappingHealth.totalCount} Broken`}
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Every control account mapping across GL, AR, AP, Banking, Fixed Assets, Payroll, Tax, and Legal Reserve must point to an active Posting account of the expected IFRS type before postings proceed.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAllMappingsHealth(prev => !prev)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {showAllMappingsHealth ? 'Show Issues Only' : `Show All (${mappingHealth.totalCount})`}
              </button>
            </div>

            {mappingHealth.failedCount === 0 && !showAllMappingsHealth ? (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  All {mappingHealth.totalCount} control account mappings resolve to active Posting accounts of matching IFRS account classes.
                </span>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-72 overflow-y-auto border border-slate-800 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/90 sticky top-0">
                    <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                      <th className="py-2 px-3">Module</th>
                      <th className="py-2 px-3">Mapping</th>
                      <th className="py-2 px-3">Resolved GL Account</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {(showAllMappingsHealth ? mappingHealth.items : mappingHealth.failedItems).map(item => (
                      <tr key={item.id} className="hover:bg-slate-900/40">
                        <td className="py-2 px-3 text-slate-300 font-semibold">{item.moduleLabel}</td>
                        <td className="py-2 px-3 text-white">{item.label}</td>
                        <td className="py-2 px-3 font-mono text-slate-300">
                          {item.accountCode ? `${item.accountCode} — ${item.accountName}` : item.accountId || 'Unmapped'}
                        </td>
                        <td className="py-2 px-3">
                          {item.ok ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                              {item.skipped ? 'Optional' : 'OK'}
                            </span>
                          ) : (
                            <div className="space-y-0.5">
                              <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/35 text-[10px] font-bold">
                                Broken
                              </span>
                              <div className="text-[11px] text-rose-200">{item.issue}</div>
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right">
                          {!item.ok && (item.fieldKey || item.externalSubModule) && (
                            <button
                              type="button"
                              onClick={() => handleJumpToMappingField(item)}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-[11px] font-bold cursor-pointer"
                            >
                              {item.settingsTab === 'external' ? 'Open Module' : 'Fix Mapping'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </LiquidCard>

          <LiquidCard variant="glass" padding="md">
            <div className="mb-4">
              <h3 className="text-sm font-bold text-white">Default Control &amp; System GL Account Mappings</h3>
              <p className="text-xs text-slate-400">
                Sub-ledgers (AR, AP, Payroll, EOSB, Banking, Fixed Assets, Tax) post automatically using these configured GL posting accounts.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {MAPPING_FIELDS.map(field => (
                <div
                  key={field.key}
                  className={`p-3 rounded-xl bg-slate-900/60 border space-y-1.5 transition-all ${
                    focusedMappingKey === field.key
                      ? 'border-amber-400 ring-2 ring-amber-400/50'
                      : 'border-slate-800'
                  }`}
                >
                  <label htmlFor={`mapping-field-${field.key}`} className="block text-xs font-semibold text-white">
                    {field.label}
                  </label>
                  <select
                    id={`mapping-field-${field.key}`}
                    disabled={!canEdit}
                    value={draftSettings.defaultMappings[field.key] || ''}
                    onChange={e => {
                      if (focusedMappingKey === field.key) setFocusedMappingKey(null);
                      setDraftSettings(prev => ({
                        ...prev,
                        defaultMappings: {
                          ...prev.defaultMappings,
                          [field.key]: e.target.value,
                        },
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 disabled:opacity-60"
                  >
                    <option value="">-- Select GL Account --</option>
                    {activePostingAccounts.map(acc => (
                      <option key={acc.id} value={acc.id}>
                        {acc.code} — {acc.nameEn}{!acc.active ? ' (Inactive)' : ''}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400">{field.hint}</p>
                </div>
              ))}
            </div>
          </LiquidCard>

          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-white">Qatar Tax &amp; Withholding Configuration</h3>
                <p className="text-xs text-slate-400">
                  Rates and statutory toggles are governed in Rules &amp; Rates with effective dating and 2-person approval.
                </p>
              </div>
              {onSelectSubModule && (
                <button
                  type="button"
                  onClick={() => onSelectSubModule('acc-rules')}
                  className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-xs font-bold text-cyan-200 cursor-pointer"
                >
                  Edit in Rules &amp; Rates
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Corporate Income Tax (%)</div>
                <div className="text-base font-black text-white font-mono">{effectiveCitRule.ratePct}%</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Default WHT Rate (%)</div>
                <div className="text-base font-black text-white font-mono">{effectiveDefaultWhtRatePct}%</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">VAT Standard Rate (%)</div>
                <div className="text-base font-black text-white font-mono">{effectiveVatRule.ratePct}%</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">VAT Regime</div>
                <div className={`text-sm font-bold ${effectiveVatRule.enabled ? 'text-emerald-300' : 'text-slate-300'}`}>
                  {effectiveVatRule.enabled ? 'VAT Enabled' : 'OFF (Qatar Default)'}
                </div>
              </div>
            </div>
          </LiquidCard>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <LiquidCard variant="glass" padding="md">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                    <DollarSign className="w-4 h-4 text-cyan-400" />
                    <span>Foreign Currency Exchange Rates (to QAR)</span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Effective FX reference table managed in Rules &amp; Rates (USD 3.64 QAR peg default).
                  </p>
                </div>
                {onSelectSubModule && (
                  <button
                    type="button"
                    onClick={() => onSelectSubModule('acc-rules')}
                    className="px-2.5 py-1 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-[11px] font-bold text-cyan-200 cursor-pointer"
                  >
                    Edit in Rules &amp; Rates
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                {Object.entries(effectiveFxTable).map(([ccy, rate]) => (
                  <div key={ccy} className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800">
                    <div className="text-slate-400 font-mono font-bold mb-1">1 {ccy} = QAR</div>
                    <div className="font-mono font-bold text-white">{Number(rate).toFixed(4)}</div>
                  </div>
                ))}
              </div>
            </LiquidCard>

            <LiquidCard variant="glass" padding="md">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <h3 className="text-sm font-bold text-white">Statutory / Legal Reserve Appropriation Rules</h3>
                {onSelectSubModule && (
                  <button
                    type="button"
                    onClick={() => onSelectSubModule('acc-rules')}
                    className="px-2.5 py-1 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-[11px] font-bold text-cyan-200 cursor-pointer"
                  >
                    Edit Rates in Rules &amp; Rates
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-400 mb-3">
                Reserve percentages are governed in Rules &amp; Rates; Share Capital and Legal Reserve GL accounts stay mapped here.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                  <div className="text-slate-400 font-semibold mb-1">Annual Legal Reserve Transfer (%)</div>
                  <div className="text-base font-black text-white font-mono">{effectiveLegalReserve.legalReservePct}%</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                  <div className="text-slate-400 font-semibold mb-1">Reserve Cap (% of Share Capital)</div>
                  <div className="text-base font-black text-white font-mono">{effectiveLegalReserve.legalReserveCapPct}%</div>
                </div>
                <div
                  className={`p-3 rounded-xl bg-slate-900/60 border ${
                    focusedMappingKey === 'shareCapitalAccountId'
                      ? 'border-amber-400 ring-2 ring-amber-400/50'
                      : 'border-slate-800'
                  }`}
                >
                  <label htmlFor="mapping-field-shareCapitalAccountId" className="block text-slate-300 font-semibold mb-1">
                    Share Capital Account
                  </label>
                  <select
                    id="mapping-field-shareCapitalAccountId"
                    disabled={!canEdit}
                    value={draftSettings.statutoryReserve?.shareCapitalAccountId || 'acc_3111'}
                    onChange={e => {
                      if (focusedMappingKey === 'shareCapitalAccountId') setFocusedMappingKey(null);
                      setDraftSettings(prev => ({
                        ...prev,
                        statutoryReserve: {
                          ...prev.statutoryReserve,
                          shareCapitalAccountId: e.target.value,
                        },
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  >
                    {activePostingAccounts.map(acc => (
                      <option key={acc.id} value={acc.id}>
                        {acc.code} — {acc.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
                <div
                  className={`p-3 rounded-xl bg-slate-900/60 border ${
                    focusedMappingKey === 'legalReserveAccountId'
                      ? 'border-amber-400 ring-2 ring-amber-400/50'
                      : 'border-slate-800'
                  }`}
                >
                  <label htmlFor="mapping-field-legalReserveAccountId" className="block text-slate-300 font-semibold mb-1">
                    Legal Reserve Account
                  </label>
                  <select
                    id="mapping-field-legalReserveAccountId"
                    disabled={!canEdit}
                    value={draftSettings.statutoryReserve?.legalReserveAccountId || 'acc_3112'}
                    onChange={e => {
                      if (focusedMappingKey === 'legalReserveAccountId') setFocusedMappingKey(null);
                      setDraftSettings(prev => ({
                        ...prev,
                        statutoryReserve: {
                          ...prev.statutoryReserve,
                          legalReserveAccountId: e.target.value,
                        },
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  >
                    {activePostingAccounts.map(acc => (
                      <option key={acc.id} value={acc.id}>
                        {acc.code} — {acc.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </LiquidCard>
          </div>
        </div>
      )}

      {/* TAB 4: Approvers & Thresholds */}
      {activeSubTab === 'approvers' && (
        <div className="space-y-5">
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-white">Approval Amount Thresholds (QAR) &amp; Maker-Checker Rule</h3>
                <p className="text-xs text-slate-400">
                  Threshold amounts are governed in Rules &amp; Rates. Maker and Checker must remain distinct employees when verifying journals, opening balances, and period closes.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onSelectSubModule && (
                  <button
                    type="button"
                    onClick={() => onSelectSubModule('acc-rules')}
                    className="px-2.5 py-1 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-[11px] font-bold text-cyan-200 cursor-pointer"
                  >
                    Edit Thresholds in Rules &amp; Rates
                  </button>
                )}
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Maker != Checker Enforced</span>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Sub-ledger Auto-Post Limit (QAR)</div>
                <div className="text-sm font-black text-white font-mono">
                  {formatQAR(effectiveApprovalThresholds.autoPostLimitQAR)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Finance Checker Required Above (QAR)</div>
                <div className="text-sm font-black text-white font-mono">
                  {formatQAR(effectiveApprovalThresholds.financeCheckerAboveQAR)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Supplier Payment Approval Above (QAR)</div>
                <div className="text-sm font-black text-white font-mono">
                  {formatQAR(effectiveApprovalThresholds.supplierPaymentApprovalAboveQAR)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">General Manager Approval Above (QAR)</div>
                <div className="text-sm font-black text-white font-mono">
                  {formatQAR(effectiveApprovalThresholds.gmApprovalAboveQAR)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                <div className="text-slate-400 font-semibold mb-1">Executive Dual Sign-Off Above (QAR)</div>
                <div className="text-sm font-black text-white font-mono">
                  {formatQAR(effectiveApprovalThresholds.dualSignOffAboveQAR)}
                </div>
              </div>
            </div>

            <div className="mt-4 p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-semibold text-white">Allow Owner / GM Self-Approval Override (Solo-Admin Exception)</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Default is OFF (maker must always differ from checker). Enable only for single-owner companies where Super Admin or General Manager must self-approve pending submissions; every override is logged in the audit trail.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={Boolean(draftSettings.approvalThresholds.allowOwnerSelfApproval)}
                  onChange={e =>
                    setDraftSettings(prev => ({
                      ...prev,
                      approvalThresholds: {
                        ...prev.approvalThresholds,
                        allowOwnerSelfApproval: e.target.checked,
                      },
                    }))
                  }
                  className="rounded border-slate-600"
                />
                <span className={draftSettings.approvalThresholds.allowOwnerSelfApproval ? 'text-amber-300 font-semibold' : 'text-slate-300'}>
                  {draftSettings.approvalThresholds.allowOwnerSelfApproval ? 'Override Enabled (Audit Logged)' : 'Strict Maker != Checker (Default)'}
                </span>
              </label>
            </div>
          </LiquidCard>

          <LiquidCard variant="glass" padding="md">
            <h3 className="text-sm font-bold text-white mb-1">Designated Accounting Approvers (Employee Directory)</h3>
            <p className="text-xs text-slate-400 mb-4">
              Choose approvers per function directly from the active Employee Directory for {company.name || 'this company'}.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(
                [
                  ['openingBalanceChecker', 'Opening Balance Checker'],
                  ['journalChecker', 'Journal Voucher Checker'],
                  ['journalGmApprover', 'Journal Voucher GM Approver'],
                  ['periodCloseController', 'Period Close Finance Controller'],
                  ['periodCloseGmSignOff', 'Period Hard-Close GM Sign-Off'],
                  ['paymentApprover', 'Bank & AP Payment Authorizer'],
                ] as Array<[keyof AccSettings['approvers'], string]>
              ).map(([fieldKey, title]) => {
                const currentRef = draftSettings.approvers[fieldKey];
                return (
                  <div key={fieldKey} className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{title}</span>
                      {currentRef?.empNo && (
                        <span className="text-[11px] font-mono text-cyan-300">EMP #{currentRef.empNo}</span>
                      )}
                    </div>
                    <EmployeeSearchPicker
                      employees={activeEmployees}
                      selectedEmployeeId={currentRef?.employeeId || ''}
                      onSelectEmployee={emp => setApproverField(fieldKey, emp)}
                      label=""
                      required={false}
                      disabled={!canEdit}
                      placeholder="Select approver from Employee Directory..."
                    />
                  </div>
                );
              })}
            </div>
          </LiquidCard>
        </div>
      )}

      {/* TAB 5: Cost Centres (Read-Only HR Sync) */}
      {activeSubTab === 'cost-centres' && (
        <LiquidCard variant="glass" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-white">Cost Centres Directory (Live Read-Only Sync from HR &amp; Projects)</h3>
              <p className="text-xs text-slate-400">
                Read directly from CompanyProfile.costCenters, Projects, and Departments. Never duplicated or modified here.
              </p>
            </div>
            <input
              type="text"
              value={ccFilter}
              onChange={e => setCcFilter(e.target.value)}
              placeholder="Filter cost centres..."
              className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white w-56"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 uppercase text-[11px]">
                  <th className="py-2.5 px-3">Code</th>
                  <th className="py-2.5 px-3">Cost Centre Name</th>
                  <th className="py-2.5 px-3">Master Source</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredCostCentres.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-400">
                      No matching cost centres found in Company Profile, Projects, or Departments.
                    </td>
                  </tr>
                ) : (
                  filteredCostCentres.map(cc => (
                    <tr key={cc.id} className="hover:bg-slate-900/40">
                      <td className="py-2.5 px-3 font-mono text-cyan-300">{cc.code}</td>
                      <td className="py-2.5 px-3 font-semibold text-white">{cc.name}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[11px] text-slate-300">
                          {cc.source}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px]">
                          {cc.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      )}

      {/* TAB 6: Immutable Audit Log */}
      {activeSubTab === 'audit' && (
        <LiquidCard variant="glass" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-white">Accounting Audit Trail (Immutable)</h3>
              <p className="text-xs text-slate-400">
                Append-only Firestore log capturing actor, timestamp, action, and before/after snapshots.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={auditSearch}
                onChange={e => setAuditSearch(e.target.value)}
                placeholder="Search user, action, entity..."
                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white w-56"
              />
              <button
                type="button"
                onClick={onRefresh}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 uppercase text-[11px]">
                  <th className="py-2.5 px-3">Qatar Time</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Entity</th>
                  <th className="py-2.5 px-3">Summary</th>
                  <th className="py-2.5 px-3 text-right">Snapshot</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-400">
                      No accounting audit entries recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredAuditLogs.map(log => (
                    <tr key={log.id} className="hover:bg-slate-900/40">
                      <td className="py-2.5 px-3 font-mono text-slate-300 whitespace-nowrap">{log.qatarTimestamp}</td>
                      <td className="py-2.5 px-3 text-white">
                        {log.userName} {log.empNo ? <span className="text-slate-400 font-mono">(#{log.empNo})</span> : ''}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-cyan-300">{log.action}</td>
                      <td className="py-2.5 px-3 text-slate-300">{log.entityType}</td>
                      <td className="py-2.5 px-3 text-slate-200 max-w-md truncate">{log.summary}</td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedAudit(log)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold cursor-pointer"
                        >
                          Diff
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      )}

      {/* Modal: Create Fiscal Year */}
      {showNewFyModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h4 className="text-sm font-bold text-white">Create Fiscal Year &amp; 12 Periods</h4>
              <button type="button" onClick={() => setShowNewFyModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Starting Calendar Year</label>
                <input
                  type="number"
                  min={2020}
                  max={2040}
                  value={newFyStartYear}
                  onChange={e => setNewFyStartYear(Number(e.target.value || currentYear))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Fiscal Year Start Month (1 = January)</label>
                <select
                  value={newFyStartMonth}
                  onChange={e => setNewFyStartMonth(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                >
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map(m => (
                    <option key={m} value={m}>
                      {m} — {new Date(2026, m - 1, 1).toLocaleString('en-US', { month: 'long' })}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewFyModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={creatingFy}
                onClick={handleCreateFiscalYear}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {creatingFy ? 'Creating...' : 'Create Fiscal Year'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Period Status Change */}
      {periodModalTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h4 className="text-sm font-bold text-white">
                Update Period {periodModalTarget.period.label} → {periodModalTarget.nextStatus}
              </h4>
              <button type="button" onClick={() => setPeriodModalTarget(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <p className="text-slate-300">
                Maker: <strong className="text-white">{actor.userName}</strong>. Choose a separate Checker from Employee Directory to verify this period control change.
              </p>
              <EmployeeSearchPicker
                employees={activeEmployees}
                selectedEmployeeId={periodCheckerEmpId}
                onSelectEmployee={emp => setPeriodCheckerEmpId(emp.id)}
                label="Checker (Must Differ from Maker)"
              />
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Reason / Audit Note {periodModalTarget.period.status === 'Hard-close' ? '(Required)' : '(Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={periodReason}
                  onChange={e => setPeriodReason(e.target.value)}
                  placeholder="Document month-end reconciliation or reopen justification..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPeriodModalTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingPeriod}
                onClick={handleConfirmPeriodChange}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {updatingPeriod ? 'Updating...' : 'Confirm Status Change'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Counter Config */}
      {editingCounter && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h4 className="text-sm font-bold text-white">Configure Counter: {editingCounter.docTypeLabel}</h4>
              <button type="button" onClick={() => setEditingCounter(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Prefix (1–8 chars)</label>
                <input
                  type="text"
                  maxLength={8}
                  value={counterPrefixInput}
                  onChange={e => setCounterPrefixInput(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Zero Padding Digits (3–8)</label>
                <input
                  type="number"
                  min={3}
                  max={8}
                  value={counterPaddingInput}
                  onChange={e => setCounterPaddingInput(Number(e.target.value || 5))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                />
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-emerald-300 font-mono">
                Preview: {formatNumberSeriesPreview(counterPrefixInput || editingCounter.prefix, editingCounter.fiscalYearCode, editingCounter.nextNumber, counterPaddingInput)}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCounter(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingCounter}
                onClick={handleSaveCounter}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {savingCounter ? 'Saving...' : 'Save Counter'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Audit Log Diff */}
      {selectedAudit && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-5 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h4 className="text-sm font-bold text-white">{selectedAudit.action} — {selectedAudit.entityType}</h4>
                <p className="text-[11px] text-slate-400">{selectedAudit.qatarTimestamp} by {selectedAudit.userName}</p>
              </div>
              <button type="button" onClick={() => setSelectedAudit(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-200">{selectedAudit.summary}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <div className="font-bold text-amber-300 mb-1.5">Before</div>
                <pre className="text-slate-300 whitespace-pre-wrap break-all font-mono">
                  {JSON.stringify(selectedAudit.before, null, 2)}
                </pre>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <div className="font-bold text-emerald-300 mb-1.5">After</div>
                <pre className="text-slate-300 whitespace-pre-wrap break-all font-mono">
                  {JSON.stringify(selectedAudit.after, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
