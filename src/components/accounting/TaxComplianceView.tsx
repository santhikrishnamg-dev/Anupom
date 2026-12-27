import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Percent,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { LiquidCard } from '../../design-system/LiquidCard';
import { ApprovalWorkflowConfig, ApproverRef, CompanyProfile, Employee, Vendor } from '../../types';
import { downloadBlobFile } from '../../utils/printIframe';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import {
  AccAccount,
  AccActor,
  AccApPayment,
  AccAssetDepreciationRun,
  AccBalance,
  AccFiscalYear,
  AccJournalVoucher,
  AccPayrollPosting,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  AccTaxAdjustmentItem,
  AccTaxComputation,
  AccVatEntry,
  AccVendorProfile,
  AccWhtRemittance,
  buildCitScheduleCsv,
  buildVatReturnCsv,
  buildVatReturnSummary,
  buildWhtRegisterCsv,
  buildWhtRegisterReport,
  computeAccountingProfitFromLedger,
  computeComplianceDeadlines,
  computeFiscalYearDepreciationTotals,
  fetchApPayments,
  fetchDepreciationRuns,
  fetchPayrollPostings,
  fetchTaxComputations,
  fetchVatEntries,
  fetchVendorProfiles,
  fetchWhtRemittances,
  findPeriodForDate,
  formatDDMMYYYY,
  formatMonthKeyLabel,
  getEffectiveCitRule,
  getEffectiveFilingDeadlines,
  getEffectiveLossCarryForwardRule,
  getEffectivePillarTwoRule,
  getEffectiveRecordRetentionYears,
  getEffectiveVatRule,
  getEffectiveWhtCategories,
  postTaxComputationProvision,
  postVatEntryToGl,
  postWhtRemittanceToGl,
  recalculateCitComputation,
  rejectTaxComputationToDraft,
  resolveEffectiveTaxRate,
  saveAccountingSettings,
  saveTaxComputationDraft,
  submitTaxComputationForApproval,
  TAX_ADVISORY_NOTE,
} from '../../services/accounting';
import { JournalDetailModal } from './JournalDetailModal';

type TaxSubTab = 'cit' | 'wht' | 'vat' | 'rules' | 'compliance';

interface TaxComplianceViewProps {
  company: CompanyProfile;
  employees: Employee[];
  vendors: Vendor[];
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  workflowConfigs: ApprovalWorkflowConfig[];
  currentUser?: Employee | null;
  currentRole: string;
  actor: AccActor;
  canEdit: boolean;
  canPost: boolean;
  canViewPayrollPosting: boolean;
  onSelectSubModule: (tabId: string) => void;
  onSettingsUpdated: (next: AccSettings) => void;
  onRefreshLedger: () => Promise<void>;
}

const RETENTION_COLLECTIONS = [
  { col: 'acc_journals', label: 'General Ledger Journals & Reversals', rule: 'Immutable once posted; reverse only (`allow delete: if false`)' },
  { col: 'acc_balances', label: 'Period Account Balances', rule: 'System-maintained rollups (`allow delete: if false`)' },
  { col: 'acc_ar_invoices', label: 'AR Customer Invoices & Credit Notes', rule: 'Posted receivables retained permanently (`allow delete: if false`)' },
  { col: 'acc_ar_receipts', label: 'AR Customer Receipts', rule: 'Posted receipts retained permanently (`allow delete: if false`)' },
  { col: 'acc_ap_bills', label: 'AP Supplier Bills & Debit Notes', rule: 'Posted payables retained permanently (`allow delete: if false`)' },
  { col: 'acc_ap_payments', label: 'AP Supplier & WHT Payments', rule: 'Source records for WHT register (`allow delete: if false`)' },
  { col: 'acc_cheques', label: 'Cheque & PDC Register', rule: 'Full lifecycle trail retained (`allow delete: if false`)' },
  { col: 'acc_bank_transfers', label: 'Inter-Bank Transfer Vouchers', rule: 'Immutable posted transfers (`allow delete: if false`)' },
  { col: 'acc_bank_statement_lines', label: 'Matched Bank Statement Lines', rule: 'Delete blocked once Auto-Matched or Manual-Matched' },
  { col: 'acc_asset_accounting', label: 'Depreciated / Disposed Asset Overlays', rule: 'Delete blocked once depreciation posted or asset disposed' },
  { col: 'acc_asset_depreciation_runs', label: 'Book vs Tax Depreciation Runs', rule: 'Audit support for Law 24/2018 CIT (`allow delete: if false`)' },
  { col: 'acc_payroll_postings', label: 'Payroll, SIF, EOSB & HR Postings', rule: 'Salary-confidential immutable ledger (`allow delete: if false`)' },
  { col: 'acc_tax_computations', label: 'Corporate Income Tax Computations', rule: 'Drafts editable; posted locked forever (`allow delete: if false`)' },
  { col: 'acc_wht_remittances', label: 'WHT Authority Remittances', rule: 'Immutable filing receipts (`allow delete: if false`)' },
];

export const TaxComplianceView: React.FC<TaxComplianceViewProps> = ({
  company,
  employees,
  vendors,
  accounts,
  fiscalYears,
  periods,
  balances,
  journals,
  settings,
  rateSettings,
  workflowConfigs,
  currentUser,
  currentRole,
  actor,
  canEdit,
  canPost,
  canViewPayrollPosting,
  onSelectSubModule,
  onSettingsUpdated,
  onRefreshLedger,
}) => {
  const todayISO = getQatarTodayISO();
  const effectiveVatRuleToday = useMemo(
    () => getEffectiveVatRule(rateSettings, settings, todayISO),
    [rateSettings, settings, todayISO]
  );
  const effectiveP2RuleToday = useMemo(
    () => getEffectivePillarTwoRule(rateSettings, settings, todayISO),
    [rateSettings, settings, todayISO]
  );
  const effectiveCitRuleToday = useMemo(
    () => getEffectiveCitRule(rateSettings, settings, todayISO),
    [rateSettings, settings, todayISO]
  );
  const effectiveWhtCategoriesToday = useMemo(
    () => getEffectiveWhtCategories(rateSettings, settings, todayISO),
    [rateSettings, settings, todayISO]
  );
  const effectiveDeadlinesToday = useMemo(
    () => getEffectiveFilingDeadlines(rateSettings, settings, todayISO),
    [rateSettings, settings, todayISO]
  );
  const effectiveRetentionYearsToday = useMemo(
    () => getEffectiveRecordRetentionYears(rateSettings, settings, todayISO).value.recordRetentionYears,
    [rateSettings, settings, todayISO]
  );
  const effectiveLcfYears = useMemo(
    () => getEffectiveLossCarryForwardRule(rateSettings, todayISO).value.maxYears,
    [rateSettings, todayISO]
  );

  const vatEnabled = Boolean(effectiveVatRuleToday.value.enabled);
  const pillarTwoEnabled = Boolean(effectiveP2RuleToday.value.enabled);

  const [subTab, setSubTab] = useState<TaxSubTab>('cit');
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [computations, setComputations] = useState<AccTaxComputation[]>([]);
  const [apPayments, setApPayments] = useState<AccApPayment[]>([]);
  const [vendorProfiles, setVendorProfiles] = useState<AccVendorProfile[]>([]);
  const [whtRemittances, setWhtRemittances] = useState<AccWhtRemittance[]>([]);
  const [deprRuns, setDeprRuns] = useState<AccAssetDepreciationRun[]>([]);
  const [vatEntries, setVatEntries] = useState<AccVatEntry[]>([]);
  const [payrollPostings, setPayrollPostings] = useState<AccPayrollPosting[]>([]);
  const [selectedJournalId, setSelectedJournalId] = useState<string | null>(null);

  // If VAT gets turned OFF while viewing the VAT tab, switch back immediately
  useEffect(() => {
    if (!vatEnabled && subTab === 'vat') setSubTab('cit');
  }, [vatEnabled, subTab]);

  // Selected FY for CIT computation
  const [selectedFyId, setSelectedFyId] = useState<string>(() => fiscalYears[0]?.id || '');
  useEffect(() => {
    if (!selectedFyId && fiscalYears.length > 0) setSelectedFyId(fiscalYears[0].id);
  }, [fiscalYears, selectedFyId]);

  // CIT Draft Form Fields
  const [nonDeductibleItems, setNonDeductibleItems] = useState<AccTaxAdjustmentItem[]>([]);
  const [exemptIncomeItems, setExemptIncomeItems] = useState<AccTaxAdjustmentItem[]>([]);
  const [useManualDepr, setUseManualDepr] = useState(false);
  const [manualBookDepr, setManualBookDepr] = useState('0');
  const [manualTaxDepr, setManualTaxDepr] = useState('0');
  const [lossCarryForward, setLossCarryForward] = useState('0');
  const [qatariPct, setQatariPct] = useState(String(settings.taxSettings.qatariGccOwnershipPct ?? 0));
  const [manualPillarTwoTopUp, setManualPillarTwoTopUp] = useState('');
  const [pillarTwoReturnRef, setPillarTwoReturnRef] = useState('');
  const [citNotes, setCitNotes] = useState('');

  // CIT Submit / Post / Reject modals
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [selectedCheckerEmpId, setSelectedCheckerEmpId] = useState('');
  const [showPostCitModal, setShowPostCitModal] = useState(false);
  const [citPostDate, setCitPostDate] = useState(todayISO);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  // WHT filters & remittance modal
  const [whtFyFilter, setWhtFyFilter] = useState('');
  const [whtMonthFilter, setWhtMonthFilter] = useState('');
  const [whtCatFilter, setWhtCatFilter] = useState('');
  const [showRemitModal, setShowRemitModal] = useState(false);
  const [remitMonthKey, setRemitMonthKey] = useState(todayISO.slice(0, 7));
  const [remitDate, setRemitDate] = useState(todayISO);
  const [remitAmount, setRemitAmount] = useState('');
  const [remitBankId, setRemitBankId] = useState('');
  const [remitRef, setRemitRef] = useState('');
  const [remitNotes, setRemitNotes] = useState('');

  // VAT Return & Entry modal (only rendered when vatEnabled === true)
  const [vatFromDate, setVatFromDate] = useState(`${todayISO.slice(0, 7)}-01`);
  const [vatToDate, setVatToDate] = useState(todayISO);
  const [showVatModal, setShowVatModal] = useState(false);
  const [vatEntryType, setVatEntryType] = useState<'Output' | 'Input'>('Output');
  const [vatCodeSel, setVatCodeSel] = useState('VAT-STD');
  const [vatDate, setVatDate] = useState(todayISO);
  const [vatParty, setVatParty] = useState('');
  const [vatTin, setVatTin] = useState('');
  const [vatInvoiceRef, setVatInvoiceRef] = useState('');
  const [vatBase, setVatBase] = useState('');
  const [vatOffsetAccId, setVatOffsetAccId] = useState('');
  const [vatNotes, setVatNotes] = useState('');

  // Tax GL Account & Ownership confirmation state (non-rate settings)
  const [incomeTaxAccountIdDraft, setIncomeTaxAccountIdDraft] = useState(
    settings.taxSettings.incomeTaxExpenseAccountId || 'acc_7117'
  );
  const [ownershipConfirmedDraft, setOwnershipConfirmedDraft] = useState(
    Boolean(settings.taxSettings.ownershipConfirmed)
  );

  useEffect(() => {
    setIncomeTaxAccountIdDraft(settings.taxSettings.incomeTaxExpenseAccountId || 'acc_7117');
    setOwnershipConfirmedDraft(Boolean(settings.taxSettings.ownershipConfirmed));
  }, [settings]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cList, payList, vpList, remList, depList, vList, ppList] = await Promise.all([
        fetchTaxComputations(),
        fetchApPayments(),
        fetchVendorProfiles(),
        fetchWhtRemittances(),
        fetchDepreciationRuns(),
        vatEnabled ? fetchVatEntries() : Promise.resolve([] as AccVatEntry[]),
        canViewPayrollPosting ? fetchPayrollPostings().catch(() => [] as AccPayrollPosting[]) : Promise.resolve([] as AccPayrollPosting[]),
      ]);
      setComputations(cList);
      setApPayments(payList);
      setVendorProfiles(vpList);
      setWhtRemittances(remList);
      setDeprRuns(depList);
      setVatEntries(vList);
      setPayrollPostings(ppList);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to load tax records from Firestore.' });
    } finally {
      setLoading(false);
    }
  }, [vatEnabled, canViewPayrollPosting]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const postingAccounts = useMemo(
    () => accounts.filter(a => a.level === 'Posting' && a.active).sort((a, b) => a.code.localeCompare(b.code)),
    [accounts]
  );
  const expenseAccounts = useMemo(
    () => postingAccounts.filter(a => a.type === 'OperatingExpense' || a.type === 'COGS' || a.type === 'FinanceOther'),
    [postingAccounts]
  );
  const bankAccounts = useMemo(
    () => postingAccounts.filter(a => a.type === 'Asset' && (a.code.startsWith('111') || a.nameEn.toLowerCase().includes('bank'))),
    [postingAccounts]
  );
  const eligibleCheckers = useMemo(
    () => employees.filter(e => e.id !== actor.userId).sort((a, b) => a.name.localeCompare(b.name)),
    [employees, actor.userId]
  );

  const selectedFy = useMemo(
    () => fiscalYears.find(f => f.id === selectedFyId) || fiscalYears[0] || null,
    [fiscalYears, selectedFyId]
  );
  const savedComp = useMemo(
    () => (selectedFy ? computations.find(c => c.fiscalYearId === selectedFy.id) || null : null),
    [computations, selectedFy]
  );

  // Sync CIT editor state when switching FY or loading saved computation
  useEffect(() => {
    if (savedComp) {
      setNonDeductibleItems(savedComp.nonDeductibleItems || []);
      setExemptIncomeItems(savedComp.exemptIncomeItems || []);
      setUseManualDepr(Boolean(savedComp.useManualDepreciation));
      setManualBookDepr(String(savedComp.bookDepreciationQAR ?? 0));
      setManualTaxDepr(String(savedComp.taxDepreciationQAR ?? 0));
      setLossCarryForward(String(savedComp.lossCarryForwardAvailableQAR ?? 0));
      setQatariPct(String(savedComp.qatariGccOwnershipPct ?? effectiveCitRuleToday.value.qatariGccOwnershipPct ?? 0));
      setManualPillarTwoTopUp(savedComp.pillarTwoTopUpTaxQAR ? String(savedComp.pillarTwoTopUpTaxQAR) : '');
      setPillarTwoReturnRef(savedComp.pillarTwoReturnRef || '');
      setCitNotes(savedComp.notes || '');
    } else {
      setNonDeductibleItems([]);
      setExemptIncomeItems([]);
      setUseManualDepr(false);
      setManualBookDepr('0');
      setManualTaxDepr('0');
      setLossCarryForward('0');
      setQatariPct(String(effectiveCitRuleToday.value.qatariGccOwnershipPct ?? 0));
      setManualPillarTwoTopUp('');
      setPillarTwoReturnRef('');
      setCitNotes('');
    }
  }, [savedComp, selectedFyId, effectiveCitRuleToday.value.qatariGccOwnershipPct]);

  const liveProfit = useMemo(() => {
    if (!selectedFy) return { revenueTotalQAR: 0, cogsTotalQAR: 0, opexTotalQAR: 0, financeOtherNetQAR: 0, accountingProfitQAR: 0 };
    return computeAccountingProfitFromLedger({
      fiscalYear: selectedFy,
      accounts,
      journals,
      incomeTaxExpenseAccountId: settings.taxSettings.incomeTaxExpenseAccountId || 'acc_7117',
    });
  }, [selectedFy, accounts, journals, settings.taxSettings.incomeTaxExpenseAccountId]);

  const liveDepr = useMemo(
    () => (selectedFy ? computeFiscalYearDepreciationTotals(selectedFy.id, deprRuns) : { bookDepreciationQAR: 0, taxDepreciationQAR: 0, runCount: 0 }),
    [selectedFy, deprRuns]
  );

  const effectiveCitRule = useMemo(
    () =>
      resolveEffectiveTaxRate({
        rateSettings,
        taxSettings: settings.taxSettings,
        taxType: 'CIT',
        asOfDateISO: selectedFy?.endDate || todayISO,
      }),
    [rateSettings, settings.taxSettings, selectedFy?.endDate, todayISO]
  );

  const effectiveP2Rule = useMemo(
    () =>
      resolveEffectiveTaxRate({
        rateSettings,
        taxSettings: settings.taxSettings,
        taxType: 'PILLAR_TWO',
        asOfDateISO: selectedFy?.endDate || todayISO,
      }),
    [rateSettings, settings.taxSettings, selectedFy?.endDate, todayISO]
  );

  const fyP2Enabled = useMemo(
    () => getEffectivePillarTwoRule(rateSettings, settings, selectedFy?.endDate || todayISO).value.enabled,
    [rateSettings, settings, selectedFy?.endDate, todayISO]
  );

  const fyDeadlines = useMemo(
    () => getEffectiveFilingDeadlines(rateSettings, settings, selectedFy?.endDate || todayISO).value,
    [rateSettings, settings, selectedFy?.endDate, todayISO]
  );

  const fyLcfMaxYears = useMemo(
    () => getEffectiveLossCarryForwardRule(rateSettings, selectedFy?.endDate || todayISO).value.maxYears,
    [rateSettings, selectedFy?.endDate, todayISO]
  );

  const activeCit: AccTaxComputation | null = useMemo(() => {
    if (!selectedFy) return null;
    if (savedComp?.status === 'Posted') return savedComp;
    return recalculateCitComputation({
      fiscalYear: selectedFy,
      base: liveProfit,
      nonDeductibleItems,
      exemptIncomeItems,
      bookDepreciationQAR: useManualDepr ? Number(manualBookDepr) || 0 : liveDepr.bookDepreciationQAR,
      taxDepreciationQAR: useManualDepr ? Number(manualTaxDepr) || 0 : liveDepr.taxDepreciationQAR,
      useManualDepreciation: useManualDepr,
      lossCarryForwardAvailableQAR: Number(lossCarryForward) || 0,
      qatariGccOwnershipPct: Number(qatariPct) || 0,
      citRatePct: effectiveCitRule.ratePct,
      citRateEffectiveFrom: effectiveCitRule.effectiveFrom,
      pillarTwoEnabled: fyP2Enabled,
      pillarTwoMinRatePct: effectiveP2Rule.ratePct,
      manualPillarTwoTopUpQAR: manualPillarTwoTopUp.trim() ? Number(manualPillarTwoTopUp) : 0,
      pillarTwoReturnRef,
      citFilingMonthsAfterYearEnd: fyDeadlines.citFilingMonthsAfterYearEnd || 4,
      rateSettings,
      ruleVersionId: effectiveCitRule.versionId,
      lossCarryForwardMaxYears: fyLcfMaxYears,
      existing: savedComp,
      actor,
      notes: citNotes,
    });
  }, [
    selectedFy, savedComp, liveProfit, nonDeductibleItems, exemptIncomeItems,
    useManualDepr, manualBookDepr, manualTaxDepr, liveDepr, lossCarryForward,
    qatariPct, effectiveCitRule, fyP2Enabled, effectiveP2Rule, manualPillarTwoTopUp,
    pillarTwoReturnRef, fyDeadlines.citFilingMonthsAfterYearEnd, rateSettings, fyLcfMaxYears, actor, citNotes,
  ]);

  const whtReport = useMemo(
    () =>
      buildWhtRegisterReport({
        payments: apPayments,
        vendorProfiles,
        vendors,
        whtCategories: effectiveWhtCategoriesToday,
        remittances: whtRemittances,
        monthFilter: whtMonthFilter,
        fiscalYearFilter: whtFyFilter,
        categoryFilter: whtCatFilter,
        accounts,
        balances,
        journals,
        settings,
        rateSettings,
      }),
    [apPayments, vendorProfiles, vendors, effectiveWhtCategoriesToday, whtRemittances, whtMonthFilter, whtFyFilter, whtCatFilter, accounts, balances, journals, settings, rateSettings]
  );

  const vatReturn = useMemo(
    () =>
      vatEnabled
        ? buildVatReturnSummary({
            entries: vatEntries,
            vatCodes: effectiveVatRuleToday.value.codes || [],
            fromDate: vatFromDate,
            toDate: vatToDate,
            accounts,
            balances,
            journals,
            settings,
            rateSettings,
          })
        : null,
    [vatEnabled, vatEntries, effectiveVatRuleToday.value.codes, vatFromDate, vatToDate, accounts, balances, journals, settings, rateSettings]
  );

  const deadlines = useMemo(
    () =>
      computeComplianceDeadlines({
        fiscalYears,
        taxComputations: computations,
        whtPayments: apPayments,
        whtRemittances,
        payrollPostings,
        includeWps: canViewPayrollPosting,
        taxSettings: settings.taxSettings,
        rateSettings,
        todayISO,
      }),
    [fiscalYears, computations, apPayments, whtRemittances, payrollPostings, canViewPayrollPosting, settings.taxSettings, rateSettings, todayISO]
  );

  const selectedJournal = useMemo(
    () => (selectedJournalId ? journals.find(j => j.id === selectedJournalId) || null : null),
    [selectedJournalId, journals]
  );

  const syncAll = async (msg: string) => {
    await Promise.all([loadData(), onRefreshLedger()]);
    setBanner({ type: 'success', text: msg });
  };

  const citLocked = activeCit?.status === 'Posted';
  const canOwnerSelfApproveCit = Boolean(
    settings.approvalThresholds.allowOwnerSelfApproval === true &&
      (actor.role === 'Super Admin' || actor.role === 'General Manager')
  );
  const isSelfSubmitted = Boolean(
    activeCit?.status === 'Pending Approval' &&
      !canOwnerSelfApproveCit &&
      (activeCit.submittedById === actor.userId ||
        (activeCit.makerId && activeCit.makerId === actor.userId))
  );
  const canModifyCitDraft = canEdit && !citLocked && activeCit?.status !== 'Pending Approval';

  const handleSaveCitDraft = async () => {
    if (!activeCit) return;
    setBusyKey('cit_draft');
    setBanner(null);
    try {
      const saved = await saveTaxComputationDraft(activeCit, actor);
      await syncAll(`Saved draft CIT computation for ${saved.fiscalYearCode} (${formatQAR(saved.totalTaxProvisionQAR)}).`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save draft computation.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSubmitCit = async () => {
    if (!activeCit) return;
    const emp = eligibleCheckers.find(e => e.id === selectedCheckerEmpId) || null;
    const checker: ApproverRef | null = emp
      ? {
          employeeId: emp.id,
          empNo: emp.empNo || '',
          name: emp.name,
          designation: emp.designation || emp.role || 'Approver',
          department: emp.department,
          email: emp.email || '',
        }
      : null;
    setBusyKey('cit_submit');
    setBanner(null);
    try {
      await submitTaxComputationForApproval(activeCit, checker, actor);
      setShowSubmitModal(false);
      await syncAll(`Submitted ${activeCit.fiscalYearCode} CIT computation for checker approval.`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to submit for approval.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleRejectCit = async () => {
    if (!activeCit) return;
    setBusyKey('cit_reject');
    setBanner(null);
    try {
      await rejectTaxComputationToDraft(activeCit, rejectReason, actor);
      setShowRejectModal(false);
      setRejectReason('');
      await syncAll(`Returned ${activeCit.fiscalYearCode} CIT computation to Draft.`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to return computation to Draft.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handlePostCit = async () => {
    if (!activeCit || !selectedFy) return;
    const fp = findPeriodForDate(citPostDate, [selectedFy], periods);
    if (!fp) {
      setBanner({ type: 'error', text: `Select a posting date inside ${selectedFy.code} (${formatDDMMYYYY(selectedFy.startDate)} – ${formatDDMMYYYY(selectedFy.endDate)}).` });
      return;
    }
    setBusyKey('cit_post');
    setBanner(null);
    try {
      const posted = await postTaxComputationProvision({
        computation: activeCit,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        postingDate: citPostDate,
        settings,
        actor,
      });
      setShowPostCitModal(false);
      await syncAll(`Posted ${selectedFy.code} CIT provision (${formatQAR(posted.totalTaxProvisionQAR)}) as ${posted.journalDocNo}.`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to post CIT provision.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handlePostWhtRemittance = async () => {
    const fp = findPeriodForDate(remitDate, fiscalYears, periods);
    if (!fp) {
      setBanner({ type: 'error', text: `No Fiscal Period covers ${formatDDMMYYYY(remitDate)}.` });
      return;
    }
    const matchingIds = apPayments
      .filter(p => p.status === 'Posted' && p.whtAmountQAR > 0 && String(p.paymentDate).slice(0, 7) === remitMonthKey)
      .map(p => p.id);
    setBusyKey('wht_remit');
    setBanner(null);
    try {
      const rec = await postWhtRemittanceToGl({
        monthKey: remitMonthKey,
        paymentDate: remitDate,
        amountQAR: Number(remitAmount) || 0,
        bankAccountId: remitBankId,
        referenceNo: remitRef,
        includedPaymentIds: matchingIds,
        notes: remitNotes,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        actor,
      });
      setShowRemitModal(false);
      setRemitRef('');
      setRemitNotes('');
      await syncAll(`Posted WHT remittance ${rec.journalDocNo} (${formatQAR(rec.amountQAR)}, Ref: ${rec.referenceNo}).`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to post WHT remittance.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handlePostVatEntry = async () => {
    const fp = findPeriodForDate(vatDate, fiscalYears, periods);
    if (!fp) {
      setBanner({ type: 'error', text: `No Fiscal Period covers ${formatDDMMYYYY(vatDate)}.` });
      return;
    }
    const codes = getEffectiveVatRule(rateSettings, settings, vatDate).value.codes || [];
    const codeObj = codes.find(c => c.code === vatCodeSel);
    if (!codeObj) {
      setBanner({ type: 'error', text: 'Select a valid active VAT tax code.' });
      return;
    }
    setBusyKey('vat_post');
    setBanner(null);
    try {
      const rec = await postVatEntryToGl({
        entryType: vatEntryType,
        vatCode: codeObj,
        entryDate: vatDate,
        counterpartyName: vatParty,
        counterpartyTin: vatTin,
        invoiceRef: vatInvoiceRef,
        taxableAmountQAR: Number(vatBase) || 0,
        offsetAccountId: vatOffsetAccId,
        notes: vatNotes,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        rateSettings,
        actor,
      });
      setShowVatModal(false);
      setVatParty('');
      setVatTin('');
      setVatInvoiceRef('');
      setVatBase('');
      setVatNotes('');
      await syncAll(`Posted ${rec.entryType} VAT (${rec.taxCode}) — VAT ${formatQAR(rec.vatAmountQAR)} as ${rec.journalDocNo}.`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to post VAT entry.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveTaxGlMapping = async () => {
    setBusyKey('save_rules');
    setBanner(null);
    try {
      const updated = await saveAccountingSettings(
        {
          ...settings,
          taxSettings: {
            ...settings.taxSettings,
            incomeTaxExpenseAccountId: incomeTaxAccountIdDraft,
            ownershipConfirmed: ownershipConfirmedDraft,
          },
        },
        settings,
        actor
      );
      onSettingsUpdated(updated);
      setBanner({ type: 'success', text: 'Saved Income Tax GL mapping & ownership confirmation in Accounting Settings.' });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save tax GL mapping.' });
    } finally {
      setBusyKey(null);
    }
  };

  const whtMonths = useMemo(
    () => Array.from(new Set(apPayments.filter(p => p.whtAmountQAR > 0).map(p => String(p.paymentDate).slice(0, 7)))).sort().reverse(),
    [apPayments]
  );
  const urgentDeadlinesCount = deadlines.filter(d => d.status === 'Overdue' || d.status === 'Due Soon').length;
  const retentionYears = effectiveRetentionYearsToday || 10;

  const oldestJournalYear = useMemo(() => {
    const dates = journals.map(j => j.journalDate).filter(Boolean).sort();
    return dates[0] ? Number(dates[0].slice(0, 4)) : null;
  }, [journals]);

  const tabs: Array<{ id: TaxSubTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }> = [
    { id: 'cit', label: 'Corporate Income Tax', icon: FileSpreadsheet },
    { id: 'wht', label: 'WHT Register & Payable', icon: Receipt, badge: whtReport.allTimeUnremittedQAR > 0.05 ? 1 : 0 },
    ...(vatEnabled ? [{ id: 'vat' as TaxSubTab, label: 'VAT & Return', icon: Percent }] : []),
    { id: 'rules', label: 'Tax Rules & Rates', icon: Settings2 },
    { id: 'compliance', label: 'Deadlines & Retention', icon: CalendarClock, badge: urgentDeadlinesCount },
  ];

  const activeVatCodes = (effectiveVatRuleToday.value.codes || []).filter(c => c.active);
  const previewVatRate = activeVatCodes.find(c => c.code === vatCodeSel)?.ratePct ?? 0;
  const previewVatAmt = roundQAR((Number(vatBase) || 0) * (previewVatRate / 100));

  return (
    <div className="space-y-4">
      {/* Mandatory Auditor / GTA Confirmation Advisory Note */}
      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>{TAX_ADVISORY_NOTE}</span>
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="px-2.5 py-1 rounded-lg bg-slate-900/80 hover:bg-slate-800 text-slate-200 border border-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {banner && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Tax Card / CR</div>
          <div className="text-sm font-black text-white mt-1 font-mono truncate">{company.taxNumber || 'Not set'}</div>
          <div className="text-[10px] text-slate-400 font-mono truncate">CR: {company.crNumber || '—'}</div>
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">CIT Provision ({selectedFy?.code || 'FY'})</div>
          <div className="text-base font-black text-cyan-300 mt-1 font-mono">{formatQAR(activeCit?.totalTaxProvisionQAR || 0)}</div>
          <div className="text-[10px] text-slate-400">
            {activeCit ? `Due ${formatDDMMYYYY(activeCit.filingDueDate)} • ${activeCit.status}` : 'Create fiscal year'}
          </div>
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">WHT Payable (GL 2131)</div>
          <div className="text-base font-black text-amber-300 mt-1 font-mono">{formatQAR(whtReport.glWhtPayableQAR)}</div>
          <div className="text-[10px] text-slate-400 font-mono">Unremitted: {formatQAR(whtReport.allTimeUnremittedQAR)}</div>
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">VAT Regime</div>
          {vatEnabled && vatReturn ? (
            <>
              <div className="text-base font-black text-emerald-300 mt-1 font-mono">{formatQAR(vatReturn.netVatPayableQAR)}</div>
              <div className="text-[10px] text-slate-400">Enabled • {vatReturn.netVatPayableQAR >= 0 ? 'Net Payable' : 'Net Refundable'}</div>
            </>
          ) : (
            <>
              <div className="text-sm font-black text-slate-300 mt-1">OFF (Default)</div>
              <div className="text-[10px] text-slate-500">Qatar — VAT not active</div>
            </>
          )}
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Record Retention</div>
          <div className="text-sm font-black text-emerald-300 mt-1">{retentionYears} Years Locked</div>
          <div className="text-[10px] text-slate-400">
            Pillar Two: {pillarTwoEnabled ? 'Manual (Adviser)' : 'OFF'} • {urgentDeadlinesCount} alert{urgentDeadlinesCount === 1 ? '' : 's'}
          </div>
        </LiquidCard>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 pb-2.5">
        {tabs.map(t => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer ${
                active
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {typeof t.badge === 'number' && t.badge > 0 && (
                <span className="px-1.5 rounded-md bg-amber-500/20 text-amber-300 text-[10px] font-mono">{t.badge}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: CORPORATE INCOME TAX (LAW 24/2018) */}
      {subTab === 'cit' && (
        <div className="space-y-4">
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-white">Corporate Income Tax Computation Schedule (Law 24/2018)</h3>
                <p className="text-xs text-slate-400">
                  Ownership split × effective-dated rate ({effectiveCitRule.ratePct}% eff. {formatDDMMYYYY(effectiveCitRule.effectiveFrom)}), pulling live P&amp;L and Phase 6 book-vs-tax depreciation.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedFy?.id || ''}
                  onChange={e => setSelectedFyId(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white font-semibold"
                >
                  {fiscalYears.length === 0 && <option value="">No Fiscal Years</option>}
                  {fiscalYears.map(fy => (
                    <option key={fy.id} value={fy.id}>
                      {fy.code} ({formatDDMMYYYY(fy.startDate)} – {formatDDMMYYYY(fy.endDate)})
                    </option>
                  ))}
                </select>
                {activeCit && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadBlobFile(
                        new Blob([`\uFEFF${buildCitScheduleCsv(activeCit, company)}`], { type: 'text/csv;charset=utf-8;' }),
                        `CIT_Schedule_${activeCit.fiscalYearCode}.csv`
                      )
                    }
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                )}
              </div>
            </div>

            {!settings.taxSettings.ownershipConfirmed && (
              <div className="mb-3 p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-200 flex items-center justify-between gap-2">
                <span>Confirm your entity&apos;s Qatari/GCC vs Foreign shareholder ownership split in <strong>Tax Rules &amp; Rates</strong> per your CR / Articles of Association.</span>
                <button type="button" onClick={() => setSubTab('rules')} className="text-cyan-300 underline font-semibold cursor-pointer shrink-0">Review Rules</button>
              </div>
            )}

            {!activeCit ? (
              <div className="py-10 text-center text-xs text-slate-400">Create a Fiscal Year in Accounting Settings to prepare the Corporate Income Tax computation.</div>
            ) : (
              <div className="space-y-4">
                {/* Status Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold text-[11px] border ${
                        activeCit.status === 'Posted'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                          : activeCit.status === 'Pending Approval'
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                          : 'bg-slate-800 text-slate-200 border-slate-700'
                      }`}
                    >
                      {activeCit.status}
                    </span>
                    <span className="text-slate-400">
                      Filing Due ({settings.taxSettings.citFilingMonthsAfterYearEnd || 4} mos post year-end):{' '}
                      <strong className="font-mono text-white">{formatDDMMYYYY(activeCit.filingDueDate)}</strong>
                    </span>
                    {activeCit.journalDocNo && (
                      activeCit.journalId && activeCit.journalId !== 'NIL_RETURN' ? (
                        <button
                          type="button"
                          onClick={() => setSelectedJournalId(activeCit.journalId!)}
                          className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-[11px] cursor-pointer"
                        >
                          {activeCit.journalDocNo}
                        </button>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 font-mono text-[11px]">{activeCit.journalDocNo}</span>
                      )
                    )}
                    {citLocked && (
                      <span className="text-[11px] text-emerald-300 inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Immutable (Retention Locked)
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canModifyCitDraft && (
                      <>
                        <button
                          type="button"
                          onClick={handleSaveCitDraft}
                          disabled={busyKey === 'cit_draft'}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Save Draft</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCheckerEmpId(settings.approvers.journalChecker?.employeeId || '');
                            setShowSubmitModal(true);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-amber-600/80 hover:bg-amber-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Submit for Checker</span>
                        </button>
                      </>
                    )}
                    {activeCit.status === 'Pending Approval' && canPost && !isSelfSubmitted && (
                      <button
                        type="button"
                        onClick={() => setShowRejectModal(true)}
                        className="px-3 py-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Return to Draft</span>
                      </button>
                    )}
                    {!citLocked && canPost && !isSelfSubmitted && (
                      <button
                        type="button"
                        onClick={() => {
                          setCitPostDate(selectedFy?.endDate || todayISO);
                          setShowPostCitModal(true);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{activeCit.status === 'Pending Approval' ? 'Approve & Post Provision' : 'Post Tax Provision'}</span>
                      </button>
                    )}
                    {isSelfSubmitted && (
                      <span className="text-[11px] text-amber-300 font-semibold">
                        Submitted by you — a different checker must approve &amp; post.
                      </span>
                    )}
                  </div>
                </div>

                {/* Waterfall Schedule */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                  {/* Left: Editable Adjustments */}
                  <div className="space-y-3">
                    <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">(+) Non-Deductible Expenses</span>
                        {canModifyCitDraft && (
                          <button
                            type="button"
                            onClick={() =>
                              setNonDeductibleItems(prev => [...prev, { id: `nd_${Date.now()}`, label: '', amountQAR: 0, note: '' }])
                            }
                            className="px-2 py-0.5 rounded-md bg-cyan-600/80 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" /> Add Item
                          </button>
                        )}
                      </div>
                      {nonDeductibleItems.length === 0 ? (
                        <div className="text-[11px] text-slate-500">None added (e.g. fines/penalties, non-business expenses, general provisions).</div>
                      ) : (
                        nonDeductibleItems.map(item => (
                          <div key={item.id} className="grid grid-cols-12 gap-1.5 items-center">
                            <input
                              type="text"
                              disabled={!canModifyCitDraft}
                              value={item.label}
                              placeholder="Expense description"
                              onChange={e => setNonDeductibleItems(prev => prev.map(x => (x.id === item.id ? { ...x, label: e.target.value } : x)))}
                              className="col-span-6 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-white disabled:opacity-60"
                            />
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              disabled={!canModifyCitDraft}
                              value={item.amountQAR}
                              onChange={e => setNonDeductibleItems(prev => prev.map(x => (x.id === item.id ? { ...x, amountQAR: Number(e.target.value) || 0 } : x)))}
                              className="col-span-5 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 font-mono text-right text-white disabled:opacity-60"
                            />
                            {canModifyCitDraft && (
                              <button
                                type="button"
                                onClick={() => setNonDeductibleItems(prev => prev.filter(x => x.id !== item.id))}
                                className="col-span-1 text-rose-400 hover:text-rose-300 flex justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">(&minus;) Exempt Income</span>
                        {canModifyCitDraft && (
                          <button
                            type="button"
                            onClick={() =>
                              setExemptIncomeItems(prev => [...prev, { id: `ex_${Date.now()}`, label: '', amountQAR: 0, note: '' }])
                            }
                            className="px-2 py-0.5 rounded-md bg-emerald-600/80 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" /> Add Item
                          </button>
                        )}
                      </div>
                      {exemptIncomeItems.length === 0 ? (
                        <div className="text-[11px] text-slate-500">None added (e.g. exempt dividends, bank interest exemptions per Law 24/2018).</div>
                      ) : (
                        exemptIncomeItems.map(item => (
                          <div key={item.id} className="grid grid-cols-12 gap-1.5 items-center">
                            <input
                              type="text"
                              disabled={!canModifyCitDraft}
                              value={item.label}
                              placeholder="Exempt income description"
                              onChange={e => setExemptIncomeItems(prev => prev.map(x => (x.id === item.id ? { ...x, label: e.target.value } : x)))}
                              className="col-span-6 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-white disabled:opacity-60"
                            />
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              disabled={!canModifyCitDraft}
                              value={item.amountQAR}
                              onChange={e => setExemptIncomeItems(prev => prev.map(x => (x.id === item.id ? { ...x, amountQAR: Number(e.target.value) || 0 } : x)))}
                              className="col-span-5 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 font-mono text-right text-white disabled:opacity-60"
                            />
                            {canModifyCitDraft && (
                              <button
                                type="button"
                                onClick={() => setExemptIncomeItems(prev => prev.filter(x => x.id !== item.id))}
                                className="col-span-1 text-rose-400 hover:text-rose-300 flex justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">Book vs Tax Depreciation ({liveDepr.runCount} Phase 6 runs)</span>
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={!canModifyCitDraft}
                            checked={useManualDepr}
                            onChange={e => {
                              const next = e.target.checked;
                              setUseManualDepr(next);
                              if (next && manualBookDepr === '0' && manualTaxDepr === '0') {
                                setManualBookDepr(String(liveDepr.bookDepreciationQAR));
                                setManualTaxDepr(String(liveDepr.taxDepreciationQAR));
                              }
                            }}
                          />
                          <span>Override</span>
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-0.5">Book Depreciation (QAR)</label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            disabled={!canModifyCitDraft || !useManualDepr}
                            value={useManualDepr ? manualBookDepr : activeCit.bookDepreciationQAR}
                            onChange={e => setManualBookDepr(e.target.value)}
                            className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 font-mono text-white disabled:opacity-60"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-0.5">Tax Depreciation (QAR)</label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            disabled={!canModifyCitDraft || !useManualDepr}
                            value={useManualDepr ? manualTaxDepr : activeCit.taxDepreciationQAR}
                            onChange={e => setManualTaxDepr(e.target.value)}
                            className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 font-mono text-white disabled:opacity-60"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800">
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-0.5">Loss Carry-Forward Brought Forward</label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            disabled={!canModifyCitDraft}
                            value={lossCarryForward}
                            onChange={e => setLossCarryForward(e.target.value)}
                            className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 font-mono text-white disabled:opacity-60"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-0.5">Qatari / GCC Ownership % (Exempt)</label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.01"
                            disabled={!canModifyCitDraft}
                            value={qatariPct}
                            onChange={e => setQatariPct(e.target.value)}
                            className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 font-mono text-white disabled:opacity-60"
                          />
                          <div className="text-[10px] text-cyan-300 mt-0.5">Foreign taxable share: {activeCit.foreignOwnershipPct}%</div>
                        </div>
                      </div>
                      {pillarTwoEnabled && (
                        <div className="pt-2 border-t border-slate-800 space-y-2">
                          <div className="p-2 rounded-lg bg-purple-500/10 border border-purple-500/30 text-[11px] text-purple-200">
                            Calculated outside this system by your tax adviser per the GTA&apos;s Pillar Two decisions.
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] text-purple-300 mb-0.5">
                                Pillar Two Top-Up Tax (QAR — Manual Entry)
                              </label>
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                disabled={!canModifyCitDraft}
                                value={manualPillarTwoTopUp}
                                placeholder="0.00"
                                onChange={e => setManualPillarTwoTopUp(e.target.value)}
                                className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-purple-500/40 font-mono text-white disabled:opacity-60"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-purple-300 mb-0.5">
                                Adviser Filing / Return Ref
                              </label>
                              <input
                                type="text"
                                disabled={!canModifyCitDraft}
                                value={pillarTwoReturnRef}
                                placeholder="e.g. GTA-P2-2025-001"
                                onChange={e => setPillarTwoReturnRef(e.target.value)}
                                className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-purple-500/40 font-mono text-white disabled:opacity-60"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">Working Paper Notes</label>
                        <input
                          type="text"
                          disabled={!canModifyCitDraft}
                          value={citNotes}
                          onChange={e => setCitNotes(e.target.value)}
                          placeholder="Optional tax advisor reference or assumptions..."
                          className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-white disabled:opacity-60"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Right: Computed Tax Waterfall */}
                  <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                    <div className="text-xs font-bold text-cyan-300 uppercase tracking-wide pb-1 border-b border-slate-800">
                      Taxable Income &amp; Provision Summary — {activeCit.fiscalYearCode}
                    </div>
                    <div className="flex justify-between text-slate-400"><span>Revenue</span><span className="font-mono">{formatQAR(activeCit.revenueTotalQAR)}</span></div>
                    <div className="flex justify-between text-slate-400"><span>Less: Cost of Sales (COGS)</span><span className="font-mono">({formatQAR(activeCit.cogsTotalQAR)})</span></div>
                    <div className="flex justify-between text-slate-400"><span>Less: Operating Expenses</span><span className="font-mono">({formatQAR(activeCit.opexTotalQAR)})</span></div>
                    <div className="flex justify-between text-slate-400"><span>Finance &amp; Other Net (excl. Tax)</span><span className="font-mono">{formatQAR(activeCit.financeOtherNetQAR)}</span></div>
                    <div className="flex justify-between font-bold text-white pt-1.5 border-t border-slate-800">
                      <span>Accounting Profit / (Loss) Before Tax</span>
                      <span className="font-mono">{formatQAR(activeCit.accountingProfitQAR)}</span>
                    </div>
                    <div className="flex justify-between text-amber-200"><span>(+) Non-Deductible Expenses</span><span className="font-mono">+{formatQAR(activeCit.nonDeductibleTotalQAR)}</span></div>
                    <div className="flex justify-between text-emerald-200"><span>(&minus;) Exempt Income</span><span className="font-mono">&minus;{formatQAR(activeCit.exemptIncomeTotalQAR)}</span></div>
                    <div className="flex justify-between text-slate-200">
                      <span>(+/&minus;) Book &minus; Tax Depreciation Diff.</span>
                      <span className="font-mono">{activeCit.depreciationDiffQAR >= 0 ? '+' : ''}{formatQAR(activeCit.depreciationDiffQAR)}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-white pt-1.5 border-t border-slate-800">
                      <span>Adjusted Profit / (Loss)</span>
                      <span className="font-mono">{formatQAR(activeCit.adjustedProfitBeforeLossQAR)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-200">
                      <span>(&minus;) Loss Carry-Forward Utilised</span>
                      <span className="font-mono">&minus;{formatQAR(activeCit.lossCarryForwardUtilisedQAR)}</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>Closing Loss Carry-Forward</span>
                      <span className="font-mono">{formatQAR(activeCit.lossCarryForwardClosingQAR)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-white pt-1.5 border-t border-slate-800">
                      <span>Net Taxable Income (100%)</span>
                      <span className="font-mono">{formatQAR(activeCit.netTaxableIncomeQAR)}</span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>Qatari / GCC Share ({activeCit.qatariGccOwnershipPct}%) — Exempt</span>
                      <span className="font-mono">{formatQAR(activeCit.exemptQatariShareQAR)}</span>
                    </div>
                    <div className="flex justify-between text-cyan-200 font-semibold">
                      <span>Foreign Taxable Share ({activeCit.foreignOwnershipPct}%)</span>
                      <span className="font-mono">{formatQAR(activeCit.taxableForeignShareQAR)}</span>
                    </div>
                    <div className="flex justify-between text-white pt-1.5 border-t border-slate-800">
                      <span>Current CIT @ {activeCit.citRatePct}%</span>
                      <span className="font-mono font-bold">{formatQAR(activeCit.currentCitTaxQAR)}</span>
                    </div>
                    {activeCit.pillarTwoEnabled && (
                      <div className="flex justify-between text-purple-300">
                        <span>
                          (+) Pillar Two Top-Up (Manual{activeCit.pillarTwoReturnRef ? ` — Ref: ${activeCit.pillarTwoReturnRef}` : ''})
                        </span>
                        <span className="font-mono font-bold">{formatQAR(activeCit.pillarTwoTopUpTaxQAR)}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center text-sm font-black text-cyan-300 pt-2 mt-1 border-t-2 border-cyan-500/40">
                      <span>Total Tax Provision</span>
                      <span className="font-mono">{formatQAR(activeCit.totalTaxProvisionQAR)}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </LiquidCard>
        </div>
      )}

      {/* TAB 2: WITHHOLDING TAX REGISTER & PAYABLE REPORT */}
      {subTab === 'wht' && (
        <div className="space-y-4">
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-white">Withholding Tax (WHT) Register — Non-Resident Payments</h3>
                <p className="text-xs text-slate-400">Tied live to posted Phase 4 AP payments with WHT withheld and reconciled to GL WHT Payable (2131).</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select value={whtFyFilter} onChange={e => setWhtFyFilter(e.target.value)} className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white">
                  <option value="">All Fiscal Years</option>
                  {fiscalYears.map(fy => <option key={fy.id} value={fy.id}>{fy.code}</option>)}
                </select>
                <select value={whtMonthFilter} onChange={e => setWhtMonthFilter(e.target.value)} className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white">
                  <option value="">All Months</option>
                  {whtMonths.map(mk => <option key={mk} value={mk}>{formatMonthKeyLabel(mk)}</option>)}
                </select>
                <select value={whtCatFilter} onChange={e => setWhtCatFilter(e.target.value)} className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white">
                  <option value="">All Categories</option>
                  {effectiveWhtCategoriesToday.map(c => (
                    <option key={c.code} value={c.code}>{c.code} ({c.ratePct}%)</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    downloadBlobFile(
                      new Blob([`\uFEFF${buildWhtRegisterCsv(whtReport, company)}`], { type: 'text/csv;charset=utf-8;' }),
                      `WHT_Register_${whtMonthFilter || todayISO}.csv`
                    )
                  }
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
                {canPost && (
                  <button
                    type="button"
                    onClick={() => {
                      setRemitMonthKey(whtMonthFilter || whtMonths[0] || todayISO.slice(0, 7));
                      setRemitBankId(settings.defaultMappings.defaultBankAccountId || bankAccounts[0]?.id || '');
                      setRemitDate(todayISO);
                      setRemitAmount(Math.max(0, whtReport.netPayableInFilterQAR || whtReport.allTimeUnremittedQAR).toFixed(2));
                      setShowRemitModal(true);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> Record Remittance
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 mb-4 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800"><div className="text-[10px] text-slate-400">Gross Non-Resident Paid</div><div className="font-mono font-bold text-white mt-0.5">{formatQAR(whtReport.totalGrossQAR)}</div></div>
              <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800"><div className="text-[10px] text-slate-400">WHT Withheld (Filter)</div><div className="font-mono font-bold text-amber-300 mt-0.5">{formatQAR(whtReport.totalWithheldQAR)}</div></div>
              <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800"><div className="text-[10px] text-slate-400">WHT Remitted (Filter)</div><div className="font-mono font-bold text-emerald-300 mt-0.5">{formatQAR(whtReport.totalRemittedInFilterQAR)}</div></div>
              <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800"><div className="text-[10px] text-slate-400">GL WHT Payable (2131)</div><div className="font-mono font-bold text-cyan-300 mt-0.5">{formatQAR(whtReport.glWhtPayableQAR)}</div></div>
              <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800"><div className="text-[10px] text-slate-400">Register vs GL Var.</div><div className={`font-mono font-bold mt-0.5 ${Math.abs(whtReport.glVarianceQAR) <= 0.05 ? 'text-emerald-300' : 'text-rose-300'}`}>{formatQAR(whtReport.glVarianceQAR)}</div></div>
            </div>

            {whtReport.byCategory.length > 0 && (
              <div className="overflow-x-auto mb-4">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-1.5 pr-2">Category</th>
                      <th className="py-1.5 px-2">Effective From</th>
                      <th className="py-1.5 px-2 text-right">Rate %</th>
                      <th className="py-1.5 px-2 text-right">Payments</th>
                      <th className="py-1.5 px-2 text-right">Gross (QAR)</th>
                      <th className="py-1.5 pl-2 text-right">WHT Withheld (QAR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {whtReport.byCategory.map(c => (
                      <tr key={c.code}>
                        <td className="py-1.5 pr-2 text-white font-medium">{c.code} — {c.label}</td>
                        <td className="py-1.5 px-2 font-mono text-slate-400">{formatDDMMYYYY(c.effectiveFrom)}</td>
                        <td className="py-1.5 px-2 text-right font-mono text-slate-300">{c.configuredRatePct.toFixed(2)}%</td>
                        <td className="py-1.5 px-2 text-right font-mono text-slate-300">{c.paymentCount}</td>
                        <td className="py-1.5 px-2 text-right font-mono text-slate-200">{formatQAR(c.grossAmountQAR)}</td>
                        <td className="py-1.5 pl-2 text-right font-mono font-bold text-amber-300">{formatQAR(c.whtAmountQAR)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2 pr-2">Date</th>
                    <th className="py-2 px-2">Payment No</th>
                    <th className="py-2 px-2">Supplier</th>
                    <th className="py-2 px-2">Category</th>
                    <th className="py-2 px-2 text-right">Rate</th>
                    <th className="py-2 px-2 text-right">Gross (QAR)</th>
                    <th className="py-2 px-2 text-right">WHT (QAR)</th>
                    <th className="py-2 px-2 text-right">Net Paid</th>
                    <th className="py-2 pl-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {whtReport.rows.length === 0 ? (
                    <tr><td colSpan={9} className="py-8 text-center text-slate-400">No posted AP supplier payments with WHT match the current filter.</td></tr>
                  ) : (
                    whtReport.rows.map(r => (
                      <tr key={r.payment.id}>
                        <td className="py-2 pr-2 font-mono text-slate-400">{formatDDMMYYYY(r.payment.paymentDate)}</td>
                        <td className="py-2 px-2">
                          {r.payment.journalId ? (
                            <button type="button" onClick={() => setSelectedJournalId(r.payment.journalId!)} className="font-mono text-cyan-300 underline cursor-pointer">
                              {r.payment.docNo}
                            </button>
                          ) : (
                            <span className="font-mono text-white">{r.payment.docNo}</span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-white">{r.payment.vendorName} <span className="text-[10px] text-slate-400">({r.vendorTaxId})</span></td>
                        <td className="py-2 px-2 font-mono text-slate-300">{r.categoryCode}</td>
                        <td className="py-2 px-2 text-right font-mono text-slate-300">{r.payment.whtRatePct}%</td>
                        <td className="py-2 px-2 text-right font-mono text-slate-200">{formatQAR(r.payment.grossAmountQAR)}</td>
                        <td className="py-2 px-2 text-right font-mono font-bold text-amber-300">{formatQAR(r.payment.whtAmountQAR)}</td>
                        <td className="py-2 px-2 text-right font-mono text-slate-300">{formatQAR(r.payment.netDisbursedQAR)}</td>
                        <td className="py-2 pl-2 text-right">
                          {r.remitted ? (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-semibold">
                              Remitted ({r.remittanceRef})
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-semibold">Payable</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {whtRemittances.length > 0 && (
              <div className="mt-4 pt-3 border-t border-slate-800">
                <div className="text-[11px] font-bold text-slate-400 uppercase mb-2">Posted WHT Remittances (Immutable)</div>
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-1.5 pr-2">Return Month</th>
                      <th className="py-1.5 px-2">Payment Date</th>
                      <th className="py-1.5 px-2">GTA / Receipt Ref</th>
                      <th className="py-1.5 px-2 text-right">Amount (QAR)</th>
                      <th className="py-1.5 pl-2 text-right">Voucher</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {whtRemittances.map(r => (
                      <tr key={r.id}>
                        <td className="py-1.5 pr-2 text-white font-semibold">{formatMonthKeyLabel(r.monthKey)}</td>
                        <td className="py-1.5 px-2 font-mono text-slate-400">{formatDDMMYYYY(r.paymentDate)}</td>
                        <td className="py-1.5 px-2 font-mono text-slate-200">{r.referenceNo}</td>
                        <td className="py-1.5 px-2 text-right font-mono font-bold text-emerald-300">{formatQAR(r.amountQAR)}</td>
                        <td className="py-1.5 pl-2 text-right">
                          <button type="button" onClick={() => setSelectedJournalId(r.journalId)} className="font-mono text-emerald-300 underline cursor-pointer">{r.journalDocNo}</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </LiquidCard>
        </div>
      )}

      {/* TAB 3: OPTIONAL VAT & RETURN (RENDERED ONLY WHEN vatEnabled === true) */}
      {subTab === 'vat' && vatEnabled && vatReturn && (
        <div className="space-y-4">
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-white">VAT Return Report (Input / Output VAT)</h3>
                <p className="text-xs text-slate-400">Visible only because VAT is enabled in Tax Rules &amp; Rates.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input type="date" value={vatFromDate} onChange={e => setVatFromDate(e.target.value)} className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white" />
                <span className="text-xs text-slate-500">to</span>
                <input type="date" value={vatToDate} onChange={e => setVatToDate(e.target.value)} className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white" />
                <button
                  type="button"
                  onClick={() =>
                    downloadBlobFile(
                      new Blob([`\uFEFF${buildVatReturnCsv(vatReturn, company)}`], { type: 'text/csv;charset=utf-8;' }),
                      `VAT_Return_${vatFromDate}_${vatToDate}.csv`
                    )
                  }
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
                {canPost && (
                  <button
                    type="button"
                    onClick={() => {
                      setVatCodeSel(activeVatCodes[0]?.code || 'VAT-STD');
                      setVatOffsetAccId(settings.defaultMappings.defaultBankAccountId || postingAccounts[0]?.id || '');
                      setShowVatModal(true);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Post VAT Entry
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-[10px] text-slate-400">Output VAT (Sales)</div>
                <div className="text-lg font-black text-amber-300 font-mono">{formatQAR(vatReturn.totalOutputVatQAR)}</div>
                <div className="text-[10px] text-slate-400 font-mono">Base: {formatQAR(vatReturn.totalOutputBaseQAR)} • GL 2133: {formatQAR(vatReturn.glOutputVatQAR)}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-[10px] text-slate-400">Input VAT (Recoverable Purchases)</div>
                <div className="text-lg font-black text-cyan-300 font-mono">{formatQAR(vatReturn.totalInputVatQAR)}</div>
                <div className="text-[10px] text-slate-400 font-mono">Base: {formatQAR(vatReturn.totalInputBaseQAR)} • GL 1143: {formatQAR(vatReturn.glInputVatQAR)}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/70 border border-emerald-500/30">
                <div className="text-[10px] text-slate-400">Net VAT {vatReturn.netVatPayableQAR >= 0 ? 'Payable' : 'Refundable'}</div>
                <div className="text-lg font-black text-emerald-300 font-mono">{formatQAR(vatReturn.netVatPayableQAR)}</div>
                <div className="text-[10px] text-slate-400 font-mono">GL Net (2133 &minus; 1143): {formatQAR(vatReturn.glNetVatQAR)}</div>
              </div>
            </div>

            <div className="overflow-x-auto mb-4">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-1.5 pr-2">Date</th>
                    <th className="py-1.5 px-2">Type</th>
                    <th className="py-1.5 px-2">Code</th>
                    <th className="py-1.5 px-2">Counterparty</th>
                    <th className="py-1.5 px-2">Invoice Ref</th>
                    <th className="py-1.5 px-2 text-right">Base (QAR)</th>
                    <th className="py-1.5 px-2 text-right">VAT (QAR)</th>
                    <th className="py-1.5 pl-2 text-right">Voucher</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {vatEntries.filter(e => e.entryDate >= vatFromDate && e.entryDate <= vatToDate).length === 0 ? (
                    <tr><td colSpan={8} className="py-6 text-center text-slate-400">No posted VAT entries in the selected period.</td></tr>
                  ) : (
                    vatEntries
                      .filter(e => e.entryDate >= vatFromDate && e.entryDate <= vatToDate)
                      .map(e => (
                        <tr key={e.id}>
                          <td className="py-1.5 pr-2 font-mono text-slate-400">{formatDDMMYYYY(e.entryDate)}</td>
                          <td className="py-1.5 px-2 font-semibold text-white">{e.entryType}</td>
                          <td className="py-1.5 px-2 font-mono text-cyan-300">{e.taxCode} ({e.ratePct}%)</td>
                          <td className="py-1.5 px-2 text-slate-200">{e.counterpartyName}</td>
                          <td className="py-1.5 px-2 font-mono text-slate-300">{e.invoiceRef}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-200">{formatQAR(e.taxableAmountQAR)}</td>
                          <td className="py-1.5 px-2 text-right font-mono font-bold text-amber-300">{formatQAR(e.vatAmountQAR)}</td>
                          <td className="py-1.5 pl-2 text-right font-mono">
                            {e.journalId !== 'ZERO_VAT' ? (
                              <button type="button" onClick={() => setSelectedJournalId(e.journalId)} className="text-emerald-300 underline cursor-pointer">{e.journalDocNo}</button>
                            ) : (
                              <span className="text-slate-400">{e.journalDocNo}</span>
                            )}
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">Effective VAT Tax Codes (Governed in Rules &amp; Rates)</span>
                <button
                  type="button"
                  onClick={() => onSelectSubModule('acc-rules')}
                  className="px-3 py-1 rounded-lg bg-cyan-600/25 hover:bg-cyan-600/35 border border-cyan-500/40 text-cyan-200 text-[11px] font-bold cursor-pointer"
                >
                  Manage in Rules &amp; Rates
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400 text-left">
                      <th className="py-1 pr-2">Code</th>
                      <th className="py-1 px-1">Label</th>
                      <th className="py-1 px-1">Treatment</th>
                      <th className="py-1 px-1">Rate %</th>
                      <th className="py-1 px-1">Effective From</th>
                      <th className="py-1 pl-1 text-center">Active</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {(effectiveVatRuleToday.value.codes || []).map((c, idx) => (
                      <tr key={c.code || idx}>
                        <td className="py-1.5 pr-2 font-mono text-white">{c.code}</td>
                        <td className="py-1.5 px-1 text-slate-200">{c.label}</td>
                        <td className="py-1.5 px-1 text-slate-300">{c.treatment}</td>
                        <td className="py-1.5 px-1 font-mono text-cyan-300">{c.ratePct}%</td>
                        <td className="py-1.5 px-1 font-mono text-slate-400">{formatDDMMYYYY(c.effectiveFrom)}</td>
                        <td className="py-1.5 pl-1 text-center text-slate-300">{c.active ? 'Yes' : 'No'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </LiquidCard>
        </div>
      )}

      {/* TAB 4: TAX RULES & EFFECTIVE-DATED RATES (READ-ONLY SUMMARY -> RULES & RATES) */}
      {subTab === 'rules' && (
        <LiquidCard variant="glass" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-white">Effective Tax Rules, Regimes &amp; WHT Rates</h3>
              <p className="text-xs text-slate-400">
                All statutory percentages, regimes, deadlines, and retention rules are governed in Rules &amp; Rates with 2-person approval and immutable audit history.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectSubModule('acc-rules')}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Manage / Edit in Rules &amp; Rates</span>
              </button>
              {canPost && (
                <button
                  type="button"
                  onClick={handleSaveTaxGlMapping}
                  disabled={busyKey === 'save_rules'}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{busyKey === 'save_rules' ? 'Saving...' : 'Save Tax GL Mapping'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2.5">
              <div className="font-bold text-white">Corporate Income Tax &amp; Ownership Split</div>
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[10px] text-slate-400">Effective CIT Rate</div>
                  <div className="font-mono font-bold text-white mt-0.5">{effectiveCitRuleToday.value.ratePct}%</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[10px] text-slate-400">Effective From</div>
                  <div className="font-mono text-cyan-300 mt-0.5">{formatDDMMYYYY(effectiveCitRuleToday.effectiveFrom)}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[10px] text-slate-400">Qatari / GCC Share</div>
                  <div className="font-mono text-white mt-0.5">{effectiveCitRuleToday.value.qatariGccOwnershipPct}%</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[10px] text-slate-400">Foreign Share (Taxable)</div>
                  <div className="font-mono text-cyan-300 mt-0.5">{effectiveCitRuleToday.value.foreignOwnershipPct}%</div>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  disabled={!canPost}
                  checked={ownershipConfirmedDraft}
                  onChange={e => setOwnershipConfirmedDraft(e.target.checked)}
                />
                <span>Shareholder ownership split confirmed against CR / Articles of Association</span>
              </label>
              <div>
                <label className="block text-[10px] text-slate-400 mb-0.5">Income Tax Expense GL Account</label>
                <select
                  disabled={!canPost}
                  value={incomeTaxAccountIdDraft}
                  onChange={e => setIncomeTaxAccountIdDraft(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                >
                  {expenseAccounts.map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
                </select>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2.5">
              <div className="font-bold text-white">Regime Toggles, Carry-Forward &amp; Deadlines</div>
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[10px] text-slate-400">VAT Regime</div>
                  <div className="font-bold text-white mt-0.5">
                    {effectiveVatRuleToday.value.enabled ? `ON (${effectiveVatRuleToday.value.ratePct}%)` : 'OFF (Default)'}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[10px] text-slate-400">OECD Pillar Two</div>
                  <div className="font-bold text-white mt-0.5">
                    {effectiveP2RuleToday.value.enabled ? `ON (${effectiveP2RuleToday.value.minRatePct}%)` : 'OFF (Default)'}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[10px] text-slate-400">Loss Carry-Forward Limit</div>
                  <div className="font-mono text-white mt-0.5">{effectiveLcfYears === 0 ? 'Unlimited' : `${effectiveLcfYears} years`}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[10px] text-slate-400">Record Retention</div>
                  <div className="font-mono text-emerald-300 mt-0.5">{retentionYears} years</div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[10px] text-slate-400">CIT Due</div>
                  <div className="font-mono text-white">+{effectiveDeadlinesToday.value.citFilingMonthsAfterYearEnd} mos</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[10px] text-slate-400">WHT Day</div>
                  <div className="font-mono text-white">Day {effectiveDeadlinesToday.value.whtFilingDayOfNextMonth}</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="text-[10px] text-slate-400">WPS Day</div>
                  <div className="font-mono text-white">Day {effectiveDeadlinesToday.value.wpsMonthlyDueDay}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-white">Withholding Tax Categories (Synced from Rules &amp; Rates)</span>
              <button
                type="button"
                onClick={() => onSelectSubModule('acc-rules')}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] font-semibold cursor-pointer"
              >
                Edit WHT Rates in Rules &amp; Rates
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-1.5 pr-2">Code</th>
                    <th className="py-1.5 px-2">Description</th>
                    <th className="py-1.5 px-2">Rate %</th>
                    <th className="py-1.5 px-2">Effective From</th>
                    <th className="py-1.5 pl-2 text-center">Active</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {effectiveWhtCategoriesToday.map(c => (
                    <tr key={c.code}>
                      <td className="py-1.5 pr-2 font-mono text-white">{c.code}</td>
                      <td className="py-1.5 px-2 text-slate-200">{c.label}</td>
                      <td className="py-1.5 px-2 font-mono text-amber-300">{c.ratePct}%</td>
                      <td className="py-1.5 px-2 font-mono text-slate-400">{formatDDMMYYYY(c.effectiveFrom)}</td>
                      <td className="py-1.5 pl-2 text-center text-slate-300">{c.active ? 'Yes' : 'No'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </LiquidCard>
      )}

      {/* TAB 5: DEADLINES & RECORD RETENTION */}
      {subTab === 'compliance' && (
        <div className="space-y-4">
          <LiquidCard variant="glass" padding="md">
            <h3 className="text-sm font-bold text-white mb-1">Statutory Filing &amp; Payment Deadlines</h3>
            <p className="text-xs text-slate-400 mb-3">Also surfaced on the Accounting Executive Dashboard. Due dates follow the configurable rules in Tax Rules &amp; Rates.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2 pr-2">Obligation</th>
                    <th className="py-2 px-2">Due Date</th>
                    <th className="py-2 px-2">Countdown</th>
                    <th className="py-2 px-2">Detail</th>
                    <th className="py-2 pl-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {deadlines.map(d => (
                    <tr key={d.id}>
                      <td className="py-2 pr-2 font-semibold text-white">
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono text-[10px] mr-1.5">{d.category}</span>
                        {d.title}
                      </td>
                      <td className="py-2 px-2 font-mono text-slate-200">{formatDDMMYYYY(d.dueDate)}</td>
                      <td className="py-2 px-2 font-mono text-slate-400">
                        {d.status === 'Completed' ? 'Done' : d.daysRemaining < 0 ? `${Math.abs(d.daysRemaining)}d overdue` : `${d.daysRemaining}d left`}
                      </td>
                      <td className="py-2 px-2 text-slate-300">
                        {d.detail}
                        {typeof d.amountQAR === 'number' && d.amountQAR > 0 ? ` (${formatQAR(d.amountQAR)})` : ''}
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <button
                          type="button"
                          onClick={() => (d.targetSubModule === 'acc-tax' ? setSubTab(d.category === 'WHT' ? 'wht' : 'cit') : onSelectSubModule(d.targetSubModule))}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer ${
                            d.status === 'Completed'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                              : d.status === 'Overdue'
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                              : d.status === 'Due Soon'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                              : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                          }`}
                        >
                          {d.status}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </LiquidCard>

          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Record Retention &amp; Posted-Record Immutability Matrix</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Policy window: <strong className="text-white">{retentionYears} years</strong>
                  {oldestJournalYear ? ` (oldest loaded journal ${oldestJournalYear} → retain until ${oldestJournalYear + retentionYears})` : ''}. Deletion of posted records is blocked in both the UI and Firestore security rules.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
              {[
                ...RETENTION_COLLECTIONS,
                ...(vatEnabled ? [{ col: 'acc_vat_entries', label: 'Posted VAT Entries & Adjustments', rule: 'Immutable VAT return support (`allow delete: if false`)' }] : []),
              ].map(item => (
                <div key={item.col} className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800 flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-white">{item.label}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{item.col}</div>
                    <div className="text-[11px] text-slate-300 mt-0.5">{item.rule}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold shrink-0">
                    Protected
                  </span>
                </div>
              ))}
            </div>
          </LiquidCard>
        </div>
      )}

      {/* MODAL: SUBMIT CIT FOR CHECKER */}
      {showSubmitModal && activeCit && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-white">Submit CIT Computation for Approval</h3>
              <button type="button" onClick={() => setShowSubmitModal(false)} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-slate-300">
              Submitting <strong className="text-white">{activeCit.fiscalYearCode}</strong> ({formatQAR(activeCit.totalTaxProvisionQAR)}). Maker and checker must be different people.
            </p>
            <div>
              <label className="block text-slate-300 mb-1">Assign Checker (Employee Directory)</label>
              <select value={selectedCheckerEmpId} onChange={e => setSelectedCheckerEmpId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                <option value="">Any Authorised Manager / Checker</option>
                {eligibleCheckers.map(e => <option key={e.id} value={e.id}>{e.name} ({e.role || e.designation})</option>)}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setShowSubmitModal(false)} className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 cursor-pointer">Cancel</button>
              <button type="button" onClick={handleSubmitCit} disabled={busyKey === 'cit_submit'} className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer disabled:opacity-50">Submit</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: RETURN CIT TO DRAFT */}
      {showRejectModal && activeCit && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-white">Return CIT Computation to Draft</h3>
              <button type="button" onClick={() => setShowRejectModal(false)} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <input type="text" value={rejectReason} onChange={e => setRejectReason(e.target.value)} placeholder="Reason for requesting revision..." className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setShowRejectModal(false)} className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 cursor-pointer">Cancel</button>
              <button type="button" onClick={handleRejectCit} disabled={busyKey === 'cit_reject'} className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer disabled:opacity-50">Return to Draft</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: POST CIT PROVISION */}
      {showPostCitModal && activeCit && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-white">Post Corporate Income Tax Provision</h3>
              <button type="button" onClick={() => setShowPostCitModal(false)} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
              <div className="flex justify-between"><span className="text-slate-400">Fiscal Year:</span><span className="font-bold text-white">{activeCit.fiscalYearCode}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Current CIT ({activeCit.citRatePct}%):</span><span className="font-mono text-white">{formatQAR(activeCit.currentCitTaxQAR)}</span></div>
              {activeCit.pillarTwoEnabled && (
                <div className="flex justify-between"><span className="text-slate-400">Pillar Two Top-Up:</span><span className="font-mono text-purple-300">{formatQAR(activeCit.pillarTwoTopUpTaxQAR)}</span></div>
              )}
              <div className="flex justify-between border-t border-slate-800 pt-1 font-bold text-cyan-300">
                <span>Total Provision (Immutable):</span>
                <span className="font-mono">{formatQAR(activeCit.totalTaxProvisionQAR)}</span>
              </div>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Posting Date (within {activeCit.fiscalYearCode})</label>
              <input type="date" value={citPostDate} onChange={e => setCitPostDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
            </div>
            <p className="text-[11px] text-amber-300">Once posted, this computation cannot be edited or deleted (reverse the JV in General Ledger if needed).</p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setShowPostCitModal(false)} className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 cursor-pointer">Cancel</button>
              <button type="button" onClick={handlePostCit} disabled={busyKey === 'cit_post'} className="px-4 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer disabled:opacity-50">
                {busyKey === 'cit_post' ? 'Posting...' : activeCit.totalTaxProvisionQAR < 0.01 ? 'Lock Nil Return' : 'Confirm & Post JV'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: RECORD WHT REMITTANCE */}
      {showRemitModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-white">Record WHT Remittance to Tax Authority</h3>
              <button type="button" onClick={() => setShowRemitModal(false)} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-300 mb-1">Return Month (YYYY-MM)</label>
                <input type="month" value={remitMonthKey} onChange={e => setRemitMonthKey(e.target.value)} className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Payment Date</label>
                <input type="date" value={remitDate} onChange={e => setRemitDate(e.target.value)} className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-300 mb-1">Amount (QAR)</label>
                <input type="number" step="0.01" min={0} value={remitAmount} onChange={e => setRemitAmount(e.target.value)} className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">GTA / Dhareeba Receipt *</label>
                <input type="text" value={remitRef} onChange={e => setRemitRef(e.target.value)} className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Credit Bank GL Account</label>
              <select value={remitBankId} onChange={e => setRemitBankId(e.target.value)} className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                {(bankAccounts.length > 0 ? bankAccounts : postingAccounts.filter(a => a.type === 'Asset')).map(a => (
                  <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>
                ))}
              </select>
            </div>
            <input type="text" value={remitNotes} onChange={e => setRemitNotes(e.target.value)} placeholder="Optional note..." className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setShowRemitModal(false)} className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 cursor-pointer">Cancel</button>
              <button type="button" onClick={handlePostWhtRemittance} disabled={busyKey === 'wht_remit'} className="px-4 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer disabled:opacity-50">
                {busyKey === 'wht_remit' ? 'Posting...' : 'Post Remittance PV'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: POST VAT ENTRY (ONLY WHEN VAT ENABLED) */}
      {showVatModal && vatEnabled && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-white">Post VAT Transaction Entry</h3>
              <button type="button" onClick={() => setShowVatModal(false)} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select value={vatEntryType} onChange={e => setVatEntryType(e.target.value as 'Output' | 'Input')} className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                <option value="Output">Output VAT (Sales)</option>
                <option value="Input">Input VAT (Purchases)</option>
              </select>
              <select value={vatCodeSel} onChange={e => setVatCodeSel(e.target.value)} className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                {activeVatCodes.map(c => <option key={c.code} value={c.code}>{c.code} ({c.ratePct}%)</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={vatDate} onChange={e => setVatDate(e.target.value)} className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              <input type="text" value={vatInvoiceRef} onChange={e => setVatInvoiceRef(e.target.value)} placeholder="Invoice / Ref *" className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="text" value={vatParty} onChange={e => setVatParty(e.target.value)} placeholder="Customer / Supplier *" className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white" />
              <input type="text" value={vatTin} onChange={e => setVatTin(e.target.value)} placeholder="Tax Reg / TIN" className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <input type="number" step="0.01" min={0} value={vatBase} onChange={e => setVatBase(e.target.value)} placeholder="Taxable Base (QAR) *" className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              <div className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 font-mono text-amber-300">
                VAT ({previewVatRate}%): {formatQAR(previewVatAmt)}
              </div>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Offset GL Account (AR / AP / Bank / Clearing)</label>
              <select value={vatOffsetAccId} onChange={e => setVatOffsetAccId(e.target.value)} className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                {postingAccounts.map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
              </select>
            </div>
            <input type="text" value={vatNotes} onChange={e => setVatNotes(e.target.value)} placeholder="Notes (optional)" className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setShowVatModal(false)} className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 cursor-pointer">Cancel</button>
              <button type="button" onClick={handlePostVatEntry} disabled={busyKey === 'vat_post'} className="px-4 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer disabled:opacity-50">
                {busyKey === 'vat_post' ? 'Posting...' : 'Post VAT Entry'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* JOURNAL DRILL-DOWN MODAL */}
      {selectedJournal && (
        <JournalDetailModal
          journal={selectedJournal}
          periods={periods}
          settings={settings}
          workflowConfigs={workflowConfigs}
          currentUser={currentUser}
          currentRole={currentRole}
          actor={actor}
          canEdit={false}
          canPostOrReverse={canPost}
          onClose={() => setSelectedJournalId(null)}
          onEditDraft={() => setSelectedJournalId(null)}
          onSelectLinkedJournalId={id => setSelectedJournalId(id)}
          onActionCompleted={async msg => syncAll(msg)}
        />
      )}
    </div>
  );
};
