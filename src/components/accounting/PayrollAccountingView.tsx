import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  HandCoins,
  Lock,
  Plane,
  Plus,
  RefreshCw,
  Save,
  Scale,
  Send,
  Settings2,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { LiquidCard } from '../../design-system/LiquidCard';
import {
  ApprovalWorkflowConfig,
  CompanyProfile,
  Employee,
  FinalSettlementRecord,
  LeaveSalarySettlement,
  LoanRecord,
  MonthlyPayrollApproval,
  SeparationRequest,
} from '../../types';
import { downloadBlobFile } from '../../utils/printIframe';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import {
  ACCOUNTING_PAYROLL_SYNCED_EVENT,
  AccAccount,
  AccActor,
  AccBalance,
  AccFiscalYear,
  AccJournalVoucher,
  AccPayrollComponentMappings,
  AccPayrollPosting,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  AccSourcePosting,
  buildEosbReportCsv,
  buildPayrollJournalPreview,
  buildPayrollReconCsv,
  computeAccountBalanceNormal,
  computeEosbLiabilityReport,
  computeLeaveTicketAccrualReport,
  computePayrollReconciliation,
  fetchPayrollPostings,
  fetchReadOnlyFinalSettlements,
  fetchReadOnlyLeaveSalarySettlements,
  fetchReadOnlyLoans,
  fetchReadOnlyPayrollApprovals,
  fetchReadOnlySeparationRequests,
  fetchSourcePostings,
  findPeriodForDate,
  findPeriodForMonthKey,
  formatDDMMYYYY,
  formatMonthKeyLabel,
  getActivePayrollPostingsByMonth,
  getEffectiveLeaveTicketPolicy,
  getEffectiveVisaAmortisation,
  getLockedApprovedPayrolls,
  getMonthEndISO,
  getPendingPayrollApprovals,
  mergePaidSeparationSettlements,
  postEosbMonthlyMovementToGl,
  postFinalSettlementToGl,
  postLeaveSalarySettlementToGl,
  postLeaveTicketAccrualToGl,
  postPayrollMonthToGl,
  postPayrollSifPaymentToGl,
  postPrepaidHrFeeAmortisation,
  postStaffLoanDisbursementToGl,
  postVisaAmortisationMonth,
  registerAndPostPrepaidHrFee,
  resolveEffectivePayrollMappings,
  saveAccountingSettings,
  syncPendingPaidSettlementsToAccounting,
} from '../../services/accounting';
import { JournalDetailModal } from './JournalDetailModal';

type PayrollSubTab = 'payroll' | 'eosb' | 'leave' | 'loans-fees' | 'reconciliation' | 'mapping';

interface PayrollAccountingViewProps {
  company: CompanyProfile;
  employees: Employee[];
  payrollApprovals: Record<string, MonthlyPayrollApproval>;
  finalSettlements: FinalSettlementRecord[];
  leaveSalarySettlements?: LeaveSalarySettlement[];
  separationRequests?: SeparationRequest[];
  loans: LoanRecord[];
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
  hasAccess: boolean;
  canPost: boolean;
  onSelectSubModule?: (subTabId: string) => void;
  onSettingsUpdated: (next: AccSettings) => void;
  onRefreshLedger: () => Promise<void>;
}

const EXPENSE_TYPES = new Set(['OperatingExpense', 'COGS', 'FinanceOther']);

export const PayrollAccountingView: React.FC<PayrollAccountingViewProps> = ({
  company,
  employees,
  payrollApprovals: hrApprovalsProp,
  finalSettlements: hrSettlementsProp,
  leaveSalarySettlements: hrLeaveSettlementsProp = [],
  separationRequests: hrSeparationsProp = [],
  loans: hrLoansProp,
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
  hasAccess,
  canPost,
  onSelectSubModule,
  onSettingsUpdated,
  onRefreshLedger,
}) => {
  const todayISO = getQatarTodayISO();
  const [subTab, setSubTab] = useState<PayrollSubTab>('payroll');
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [postings, setPostings] = useState<AccPayrollPosting[]>([]);
  const [visaSourcePostings, setVisaSourcePostings] = useState<AccSourcePosting[]>([]);
  const [approvalsMap, setApprovalsMap] = useState<Record<string, MonthlyPayrollApproval>>(hrApprovalsProp || {});
  const [settlements, setSettlements] = useState<FinalSettlementRecord[]>(() =>
    mergePaidSeparationSettlements(hrSettlementsProp || [], hrSeparationsProp || [], employees)
  );
  const [leaveSettlements, setLeaveSettlements] = useState<LeaveSalarySettlement[]>(hrLeaveSettlementsProp || []);
  const [separationReqs, setSeparationReqs] = useState<SeparationRequest[]>(hrSeparationsProp || []);
  const [loans, setLoans] = useState<LoanRecord[]>(hrLoansProp || []);
  const [selectedJournalId, setSelectedJournalId] = useState<string | null>(null);

  // Preview & Post Payroll modal
  const [previewTarget, setPreviewTarget] = useState<{ periodKey: string; monthKey: string; approval: MonthlyPayrollApproval } | null>(null);
  const [previewPostingDate, setPreviewPostingDate] = useState(todayISO);

  // SIF Payment modal
  const [sifTarget, setSifTarget] = useState<AccPayrollPosting | null>(null);
  const [sifBankId, setSifBankId] = useState('');
  const [sifLiabId, setSifLiabId] = useState('');
  const [sifDate, setSifDate] = useState(todayISO);
  const [sifAmount, setSifAmount] = useState('');
  const [sifRef, setSifRef] = useState('');
  const [sifNotes, setSifNotes] = useState('');

  // EOSB controls
  const [eosbMonthKey, setEosbMonthKey] = useState(todayISO.slice(0, 7));
  const [eosbAsOfMode, setEosbAsOfMode] = useState<'today' | 'month-end'>('today');
  const [eosbNotes, setEosbNotes] = useState('');
  const [eosbShowRows, setEosbShowRows] = useState(false);
  const [eosbEligibleOnly, setEosbEligibleOnly] = useState(true);

  // Final settlement modal
  const [fsTarget, setFsTarget] = useState<FinalSettlementRecord | null>(null);
  const [fsBankId, setFsBankId] = useState('');
  const [fsDate, setFsDate] = useState(todayISO);
  const [fsRef, setFsRef] = useState('');

  // Leave Salary Settlement modal
  const [lssTarget, setLssTarget] = useState<LeaveSalarySettlement | null>(null);
  const [lssBankId, setLssBankId] = useState('');
  const [lssDate, setLssDate] = useState(todayISO);
  const [lssRef, setLssRef] = useState('');

  // Leave & Air-Ticket controls
  const effectiveMappings = useMemo(() => resolveEffectivePayrollMappings(settings), [settings]);
  const effectiveLeavePolicy = useMemo(
    () => getEffectiveLeaveTicketPolicy(rateSettings, settings),
    [rateSettings, settings]
  );
  const effectiveVisaRule = useMemo(
    () => getEffectiveVisaAmortisation(rateSettings, settings),
    [rateSettings, settings]
  );
  const [leaveMonthKey, setLeaveMonthKey] = useState(todayISO.slice(0, 7));
  const [leaveTicketAnnual, setLeaveTicketAnnual] = useState(
    String(effectiveLeavePolicy.value.annualAirTicketAmountQAR || 0)
  );
  const [leaveOneYearOnly, setLeaveOneYearOnly] = useState(false);
  const [leaveOverride, setLeaveOverride] = useState('');
  const [leaveNotes, setLeaveNotes] = useState('');
  const [leaveShowRows, setLeaveShowRows] = useState(false);

  // Staff Loan modal
  const [loanTarget, setLoanTarget] = useState<LoanRecord | null>(null);
  const [loanBankId, setLoanBankId] = useState('');
  const [loanDate, setLoanDate] = useState(todayISO);
  const [loanRef, setLoanRef] = useState('');

  // Prepaid HR Fee modal & amortisation month
  const [showFeeModal, setShowFeeModal] = useState(false);
  const [feeCategory, setFeeCategory] = useState<'Visa' | 'QID' | 'Ministry' | 'Medical' | 'Other'>('Visa');
  const [feeDesc, setFeeDesc] = useState('');
  const [feeRef, setFeeRef] = useState('');
  const [feeEmpId, setFeeEmpId] = useState('');
  const [feeAmount, setFeeAmount] = useState('');
  const [feeMonths, setFeeMonths] = useState(String(effectiveVisaRule.value.defaultMonths || 12));
  const [feeDate, setFeeDate] = useState(todayISO);
  const [feeStartMonth, setFeeStartMonth] = useState(todayISO.slice(0, 7));
  const [feeBankId, setFeeBankId] = useState('');
  const [amortMonthKey, setAmortMonthKey] = useState(todayISO.slice(0, 7));

  // Reconciliation as-of date
  const [reconAsOf, setReconAsOf] = useState(todayISO);

  // Mapping editor state
  const [draftMappings, setDraftMappings] = useState<AccPayrollComponentMappings>(effectiveMappings);
  useEffect(() => {
    setDraftMappings(effectiveMappings);
  }, [effectiveMappings]);

  useEffect(() => {
    setLeaveTicketAnnual(String(effectiveLeavePolicy.value.annualAirTicketAmountQAR || 0));
  }, [effectiveLeavePolicy.value.annualAirTicketAmountQAR]);

  useEffect(() => {
    setFeeMonths(String(effectiveVisaRule.value.defaultMonths || 12));
  }, [effectiveVisaRule.value.defaultMonths]);

  const loadModuleData = useCallback(async () => {
    if (!hasAccess) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [pList, spList, apMap, fsList, lssList, sepList, loanList] = await Promise.all([
        fetchPayrollPostings(),
        fetchSourcePostings().catch(() => [] as AccSourcePosting[]),
        fetchReadOnlyPayrollApprovals(hrApprovalsProp),
        fetchReadOnlyFinalSettlements(hrSettlementsProp),
        fetchReadOnlyLeaveSalarySettlements(hrLeaveSettlementsProp),
        fetchReadOnlySeparationRequests(hrSeparationsProp),
        fetchReadOnlyLoans(hrLoansProp),
      ]);
      setPostings(pList);
      setVisaSourcePostings(spList);
      setApprovalsMap(apMap);
      setSeparationReqs(sepList);
      setSettlements(mergePaidSeparationSettlements(fsList, sepList, employees));
      setLeaveSettlements(lssList);
      setLoans(loanList);
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load payroll accounting records.',
      });
    } finally {
      setLoading(false);
    }
  }, [hasAccess, hrApprovalsProp, hrSettlementsProp, hrLeaveSettlementsProp, hrSeparationsProp, hrLoansProp, employees]);

  useEffect(() => {
    loadModuleData();
  }, [loadModuleData]);

  useEffect(() => {
    const handlePayrollSynced = () => {
      loadModuleData();
    };
    window.addEventListener(ACCOUNTING_PAYROLL_SYNCED_EVENT, handlePayrollSynced);
    return () => window.removeEventListener(ACCOUNTING_PAYROLL_SYNCED_EVENT, handlePayrollSynced);
  }, [loadModuleData]);

  const postingAccounts = useMemo(
    () => accounts.filter(a => a.level === 'Posting' && a.active).sort((a, b) => a.code.localeCompare(b.code)),
    [accounts]
  );
  const expenseAccounts = useMemo(
    () => postingAccounts.filter(a => EXPENSE_TYPES.has(a.type)),
    [postingAccounts]
  );
  const assetAccounts = useMemo(
    () => postingAccounts.filter(a => a.type === 'Asset'),
    [postingAccounts]
  );
  const liabilityAccounts = useMemo(
    () => postingAccounts.filter(a => a.type === 'Liability'),
    [postingAccounts]
  );
  const bankCashAccounts = useMemo(
    () => assetAccounts.filter(a => a.code.startsWith('111') || a.nameEn.toLowerCase().includes('bank') || a.nameEn.toLowerCase().includes('cash')),
    [assetAccounts]
  );
  const openPeriods = useMemo(() => {
    const openFyIds = new Set(fiscalYears.filter(f => f.status === 'Open').map(f => f.id));
    return periods.filter(p => openFyIds.has(p.fiscalYearId) && p.status !== 'Hard-close');
  }, [fiscalYears, periods]);

  const approvedPayrolls = useMemo(() => getLockedApprovedPayrolls(approvalsMap), [approvalsMap]);
  const pendingPayrolls = useMemo(() => getPendingPayrollApprovals(approvalsMap), [approvalsMap]);
  const {
    prByMonth,
    payByMonth,
    eosbByMonth,
    leaveByMonth,
    finalSettlementById: fsById,
    leaveSettlementById: lssById,
    loanById,
    reversedJournalIds,
  } = useMemo(() => getActivePayrollPostingsByMonth(postings, journals), [postings, journals]);
  const eosbPostings = useMemo(
    () => postings.filter(p => p.sourceType === 'EOSB_MOVEMENT' && !reversedJournalIds.has(p.journalId)),
    [postings, reversedJournalIds]
  );
  const leavePostings = useMemo(
    () => postings.filter(p => p.sourceType === 'LEAVE_TICKET_ACCRUAL' && !reversedJournalIds.has(p.journalId)),
    [postings, reversedJournalIds]
  );
  const hrPrepaidFees = useMemo(
    () => postings.filter(p => p.sourceType === 'HR_PREPAID_FEE' && !reversedJournalIds.has(p.journalId)),
    [postings, reversedJournalIds]
  );
  const hrPrepaidAmorts = useMemo(
    () => postings.filter(p => p.sourceType === 'HR_PREPAID_AMORT' && !reversedJournalIds.has(p.journalId)),
    [postings, reversedJournalIds]
  );
  const bankPrepaidVisas = useMemo(
    () => visaSourcePostings.filter(s => s.sourceType === 'VISA_REQ' && s.mode === 'Prepaid' && !reversedJournalIds.has(s.journalId)),
    [visaSourcePostings, reversedJournalIds]
  );
  const bankVisaAmorts = useMemo(
    () => visaSourcePostings.filter(s => s.sourceType === 'VISA_AMORT' && !reversedJournalIds.has(s.journalId)),
    [visaSourcePostings, reversedJournalIds]
  );

  const activePreview = useMemo(() => {
    if (!previewTarget) return null;
    return buildPayrollJournalPreview({
      periodKey: previewTarget.periodKey,
      approval: previewTarget.approval,
      employees,
      mappings: effectiveMappings,
      accounts,
    });
  }, [previewTarget, employees, effectiveMappings, accounts]);

  const isEosbCurrentMonth = eosbMonthKey === todayISO.slice(0, 7);
  const eosbAsOfISO = useMemo(
    () => (isEosbCurrentMonth && eosbAsOfMode === 'today' ? todayISO : getMonthEndISO(eosbMonthKey)),
    [eosbMonthKey, isEosbCurrentMonth, eosbAsOfMode, todayISO]
  );
  const eosbReport = useMemo(
    () =>
      computeEosbLiabilityReport({
        employees,
        finalSettlements: settlements,
        separationRequests: separationReqs,
        asOfDateISO: eosbAsOfISO,
        companyProfile: company,
        accounts,
        balances,
        journals,
        settings,
      }),
    [employees, settlements, separationReqs, eosbAsOfISO, company, accounts, balances, journals, settings]
  );
  const liveEosbReport = useMemo(
    () =>
      eosbAsOfISO === todayISO
        ? eosbReport
        : computeEosbLiabilityReport({
            employees,
            finalSettlements: settlements,
            separationRequests: separationReqs,
            asOfDateISO: todayISO,
            companyProfile: company,
            accounts,
            balances,
            journals,
            settings,
          }),
    [eosbAsOfISO, todayISO, eosbReport, employees, settlements, separationReqs, company, accounts, balances, journals, settings]
  );
  const paidSettlements = useMemo(() => settlements.filter(s => s.status === 'Paid'), [settlements]);
  const unpaidHrSettlements = useMemo(() => settlements.filter(s => s.status !== 'Paid'), [settlements]);
  const paidLeaveSettlements = useMemo(
    () => leaveSettlements.filter(s => s.status === 'Settled / Paid'),
    [leaveSettlements]
  );
  const unpaidLeaveSettlements = useMemo(
    () => leaveSettlements.filter(s => s.status !== 'Settled / Paid'),
    [leaveSettlements]
  );
  const eosbMonthAlreadyPosted = eosbByMonth.has(eosbMonthKey);

  const leaveAsOfISO = useMemo(() => getMonthEndISO(leaveMonthKey), [leaveMonthKey]);
  const leaveReport = useMemo(
    () =>
      computeLeaveTicketAccrualReport({
        employees,
        finalSettlements: settlements,
        separationRequests: separationReqs,
        asOfDateISO: leaveAsOfISO,
        defaultAnnualAirTicketQAR: Number(leaveTicketAnnual) || 0,
        leaveDaysSource: effectiveLeavePolicy.value.leaveDaysSource,
        customAnnualLeaveDays: effectiveLeavePolicy.value.customAnnualLeaveDays,
        onlyAfterOneYear: leaveOneYearOnly,
        companyProfile: company,
        rateSettings,
      }),
    [
      employees,
      settlements,
      separationReqs,
      leaveAsOfISO,
      leaveTicketAnnual,
      effectiveLeavePolicy.value.leaveDaysSource,
      effectiveLeavePolicy.value.customAnnualLeaveDays,
      leaveOneYearOnly,
      company,
      rateSettings,
    ]
  );
  const leaveGlBalance = useMemo(
    () =>
      computeAccountBalanceNormal({
        accountId: effectiveMappings.leaveTicketProvisionAccountId,
        accounts,
        balances,
        journals,
      }),
    [effectiveMappings.leaveTicketProvisionAccountId, accounts, balances, journals]
  );
  const leaveMonthAlreadyPosted = leaveByMonth.has(leaveMonthKey);

  const recon = useMemo(
    () =>
      computePayrollReconciliation({
        approvalsMap,
        employees,
        loans,
        finalSettlements: settlements,
        separationRequests: separationReqs,
        postings,
        accounts,
        balances,
        journals,
        settings,
        asOfDateISO: reconAsOf,
        companyProfile: company,
      }),
    [approvalsMap, employees, loans, settlements, separationReqs, postings, accounts, balances, journals, settings, reconAsOf, company]
  );

  const selectedJournal = useMemo(
    () => (selectedJournalId ? journals.find(j => j.id === selectedJournalId) || null : null),
    [selectedJournalId, journals]
  );

  const syncAfterAction = async (msg: string) => {
    await Promise.all([loadModuleData(), onRefreshLedger()]);
    setBanner({ type: 'success', text: msg });
  };

  if (!hasAccess) {
    return (
      <LiquidCard variant="glass" padding="lg">
        <div className="max-w-lg mx-auto text-center py-10 space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-300 mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-white">Salary-Confidential Module Restricted</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Payroll, EOSB, Final Settlements, and Staff Loan GL postings are protected under salary confidentiality rules.
            Contact a Super Admin to authorise access for your role.
          </p>
        </div>
      </LiquidCard>
    );
  }

  const unpostedPayrollCount = approvedPayrolls.filter(p => !prByMonth.has(p.monthKey)).length;
  const unpaidPayrollCount = approvedPayrolls.filter(p => prByMonth.has(p.monthKey) && !payByMonth.has(p.monthKey)).length;
  const pendingFsCount = paidSettlements.filter(s => !fsById.has(s.id)).length;
  const pendingLssCount = paidLeaveSettlements.filter(s => !lssById.has(s.id)).length;
  const unpostedLoanCount = loans.filter(l => !loanById.has(l.id) && l.principalAmount > 0).length;

  const openPayrollPreview = (item: { periodKey: string; monthKey: string; approval: MonthlyPayrollApproval }) => {
    setBanner(null);
    setPreviewTarget(item);
    setPreviewPostingDate(getMonthEndISO(item.monthKey));
  };

  const handleConfirmPostPayroll = async () => {
    if (!previewTarget || !activePreview) return;
    const fp = findPeriodForDate(previewPostingDate, fiscalYears, periods) || findPeriodForMonthKey(previewTarget.monthKey, fiscalYears, periods);
    if (!fp) {
      setBanner({ type: 'error', text: `No Fiscal Period matches ${formatDDMMYYYY(previewPostingDate)}. Create the Fiscal Year in Accounting Settings first.` });
      return;
    }
    setBusyKey(`pr_${previewTarget.monthKey}`);
    setBanner(null);
    try {
      const rec = await postPayrollMonthToGl({
        periodKey: previewTarget.periodKey,
        approval: previewTarget.approval,
        employees,
        accounts,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        existingPostings: postings,
        journals,
        postingDate: previewPostingDate,
        actor,
      });
      setPreviewTarget(null);
      await syncAfterAction(`Posted ${activePreview.monthLabel} payroll to GL as ${rec.journalDocNo} (${formatQAR(rec.amountQAR)} net).`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to post payroll to GL.' });
    } finally {
      setBusyKey(null);
    }
  };

  const openSifModal = (pr: AccPayrollPosting) => {
    setBanner(null);
    setSifTarget(pr);
    setSifBankId(effectiveMappings.wpsBankAccountId || effectiveMappings.defaultBankAccountId || bankCashAccounts[0]?.id || '');
    setSifLiabId(pr.liabilityAccountId || effectiveMappings.salariesPayableAccountId);
    setSifDate(todayISO);
    setSifAmount(roundQAR(pr.amountQAR).toFixed(2));
    setSifRef(`SIF-${(pr.monthKey || pr.sourceId).replace('-', '')}`);
    setSifNotes('');
  };

  const handleConfirmSifPayment = async () => {
    if (!sifTarget) return;
    const fp = findPeriodForDate(sifDate, fiscalYears, periods);
    if (!fp) {
      setBanner({ type: 'error', text: `No Fiscal Period covers ${formatDDMMYYYY(sifDate)}.` });
      return;
    }
    setBusyKey(`pay_${sifTarget.sourceId}`);
    setBanner(null);
    try {
      const rec = await postPayrollSifPaymentToGl({
        payrollPosting: sifTarget,
        existingPostings: postings,
        bankAccountId: sifBankId,
        liabilityAccountId: sifLiabId,
        paymentDate: sifDate,
        amountQAR: Number(sifAmount) || 0,
        sifReference: sifRef,
        notes: sifNotes,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        actor,
      });
      setSifTarget(null);
      await syncAfterAction(`Recorded salary / WPS payment ${rec.journalDocNo} (${formatQAR(rec.amountQAR)}, Ref: ${rec.sifReference}).`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to post salary payment.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handlePostEosbMovement = async () => {
    const fp = findPeriodForMonthKey(eosbMonthKey, fiscalYears, periods) || findPeriodForDate(eosbAsOfISO, fiscalYears, periods);
    if (!fp) {
      setBanner({ type: 'error', text: `No Fiscal Period exists for ${formatMonthKeyLabel(eosbMonthKey)}.` });
      return;
    }
    setBusyKey(`eosb_${eosbMonthKey}`);
    setBanner(null);
    try {
      const rec = await postEosbMonthlyMovementToGl({
        report: eosbReport,
        monthKey: eosbMonthKey,
        existingPostings: postings,
        journals,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        notes: eosbNotes,
        actor,
      });
      setEosbNotes('');
      await syncAfterAction(`Posted EOSB movement ${rec.journalDocNo} (${rec.amountQAR >= 0 ? '+' : ''}${formatQAR(rec.amountQAR)}).`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to post EOSB movement.' });
    } finally {
      setBusyKey(null);
    }
  };

  const openFsModal = (fs: FinalSettlementRecord) => {
    setBanner(null);
    setFsTarget(fs);
    setFsBankId(effectiveMappings.defaultBankAccountId || bankCashAccounts[0]?.id || '');
    setFsDate((fs.settlementDate || todayISO).slice(0, 10));
    setFsRef(`EOSB-FS-${fs.empNo || fs.id.slice(0, 6)}`);
  };

  const handleConfirmPostFs = async () => {
    if (!fsTarget) return;
    const fp = findPeriodForDate(fsDate, fiscalYears, periods);
    if (!fp) {
      setBanner({ type: 'error', text: `No Fiscal Period covers ${formatDDMMYYYY(fsDate)}.` });
      return;
    }
    setBusyKey(`fs_${fsTarget.id}`);
    setBanner(null);
    try {
      const emp = employees.find(e => e.id === fsTarget.employeeId);
      const rec = await postFinalSettlementToGl({
        settlement: fsTarget,
        employee: emp,
        existingPostings: postings,
        journals,
        bankAccountId: fsBankId,
        postingDate: fsDate,
        referenceNo: fsRef,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        actor,
      });
      setFsTarget(null);
      await syncAfterAction(`Posted Final Settlement for ${fsTarget.employeeName} as ${rec.journalDocNo}.`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to post final settlement.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handlePostLeaveAccrual = async () => {
    const fp = findPeriodForMonthKey(leaveMonthKey, fiscalYears, periods);
    if (!fp) {
      setBanner({ type: 'error', text: `No Fiscal Period exists for ${formatMonthKeyLabel(leaveMonthKey)}.` });
      return;
    }
    setBusyKey(`lvt_${leaveMonthKey}`);
    setBanner(null);
    try {
      const overrideVal = leaveOverride.trim() ? Number(leaveOverride) : undefined;
      const rec = await postLeaveTicketAccrualToGl({
        report: leaveReport,
        monthKey: leaveMonthKey,
        overrideAmountQAR: overrideVal,
        existingPostings: postings,
        journals,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        rateSettings,
        notes: leaveNotes,
        actor,
      });
      setLeaveOverride('');
      setLeaveNotes('');
      await syncAfterAction(`Posted Leave & Air-Ticket accrual ${rec.journalDocNo} (${formatQAR(rec.amountQAR)}).`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to post leave accrual.' });
    } finally {
      setBusyKey(null);
    }
  };

  const openLssModal = (lss: LeaveSalarySettlement) => {
    setBanner(null);
    setLssTarget(lss);
    const defaultCredit =
      lss.paymentMethod === 'Cash Voucher'
        ? settings.defaultMappings.cashOnHandAccountId || bankCashAccounts[0]?.id || ''
        : lss.paymentMethod === 'Payroll Addition'
        ? effectiveMappings.salariesPayableAccountId
        : effectiveMappings.defaultBankAccountId || bankCashAccounts[0]?.id || '';
    setLssBankId(defaultCredit);
    setLssDate((lss.settlementDate || todayISO).slice(0, 10));
    setLssRef(lss.paymentReference || lss.voucherNumber || `LSS-${lss.empNo}`);
  };

  const handleConfirmPostLss = async () => {
    if (!lssTarget) return;
    const fp = findPeriodForDate(lssDate, fiscalYears, periods);
    if (!fp) {
      setBanner({ type: 'error', text: `No Fiscal Period covers ${formatDDMMYYYY(lssDate)}.` });
      return;
    }
    setBusyKey(`lss_${lssTarget.id}`);
    setBanner(null);
    try {
      const rec = await postLeaveSalarySettlementToGl({
        settlement: lssTarget,
        existingPostings: postings,
        journals,
        bankAccountId: lssBankId,
        postingDate: lssDate,
        referenceNo: lssRef,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        actor,
      });
      setLssTarget(null);
      await syncAfterAction(`Posted Leave Salary Settlement ${lssTarget.voucherNumber} as ${rec.journalDocNo}.`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to post leave salary settlement.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSyncAllSettlements = async (scope: 'final' | 'leave') => {
    setBusyKey(`sync_${scope}`);
    setBanner(null);
    try {
      const res = await syncPendingPaidSettlementsToAccounting({
        finalSettlements: scope === 'final' ? settlements : [],
        separationRequests: scope === 'final' ? separationReqs : [],
        leaveSalarySettlements: scope === 'leave' ? leaveSettlements : [],
        employees,
        company,
        actor,
        accounts,
        fiscalYears,
        periods,
        settings,
        existingPostings: postings,
        journals,
      });
      if (res.posted.length > 0) {
        await syncAfterAction(
          `Synced ${res.posted.length} paid ${scope === 'final' ? 'Final Settlement' : 'Leave Settlement'} release voucher(s) to GL${
            res.skipped.length > 0 ? ` (${res.skipped.length} skipped — check period/mapping)` : ''
          }.`
        );
      } else {
        setBanner({
          type: 'error',
          text:
            res.skipped[0]?.reason ||
            `No pending paid ${scope === 'final' ? 'final settlements' : 'leave settlements'} could be posted.`,
        });
      }
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Batch settlement sync failed.' });
    } finally {
      setBusyKey(null);
    }
  };

  const openLoanModal = (loan: LoanRecord) => {
    setBanner(null);
    setLoanTarget(loan);
    setLoanBankId(
      loan.disbursementMode === 'Cash Voucher'
        ? settings.defaultMappings.pettyCashAccountId || settings.defaultMappings.cashOnHandAccountId
        : effectiveMappings.defaultBankAccountId || bankCashAccounts[0]?.id || ''
    );
    setLoanDate((loan.disbursementDate || loan.date || todayISO).slice(0, 10));
    setLoanRef(`LOAN-${loan.empNo || loan.id.slice(0, 6)}`);
  };

  const handleConfirmPostLoan = async () => {
    if (!loanTarget) return;
    const fp = findPeriodForDate(loanDate, fiscalYears, periods);
    if (!fp) {
      setBanner({ type: 'error', text: `No Fiscal Period covers ${formatDDMMYYYY(loanDate)}.` });
      return;
    }
    setBusyKey(`loan_${loanTarget.id}`);
    setBanner(null);
    try {
      const rec = await postStaffLoanDisbursementToGl({
        loan: loanTarget,
        existingPostings: postings,
        journals,
        accounts,
        bankAccountId: loanBankId,
        postingDate: loanDate,
        referenceNo: loanRef,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        actor,
      });
      setLoanTarget(null);
      await syncAfterAction(`Posted ${loanTarget.type} for ${loanTarget.employeeName} as ${rec.journalDocNo} (${formatQAR(rec.amountQAR)}).`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to post staff loan disbursement.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleRegisterPrepaidFee = async () => {
    const fp = findPeriodForDate(feeDate, fiscalYears, periods);
    if (!fp) {
      setBanner({ type: 'error', text: `No Fiscal Period covers ${formatDDMMYYYY(feeDate)}.` });
      return;
    }
    setBusyKey('register_fee');
    setBanner(null);
    try {
      const emp = feeEmpId ? employees.find(e => e.id === feeEmpId) || null : null;
      const rec = await registerAndPostPrepaidHrFee({
        feeCategory,
        description: feeDesc,
        referenceNo: feeRef,
        employee: emp,
        amountQAR: Number(feeAmount) || 0,
        amortisationMonths: Number(feeMonths) || effectiveVisaRule.value.defaultMonths || 12,
        postingDate: feeDate,
        startMonthKey: feeStartMonth,
        bankAccountId: feeBankId,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        rateSettings,
        actor,
      });
      setShowFeeModal(false);
      setFeeDesc('');
      setFeeRef('');
      setFeeEmpId('');
      setFeeAmount('');
      await syncAfterAction(`Registered prepaid ${feeCategory} fee ${rec.journalDocNo} (${formatQAR(rec.amountQAR)}).`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to register prepaid fee.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleAmortiseHrFee = async (parentFee: AccPayrollPosting) => {
    const fp = findPeriodForMonthKey(amortMonthKey, fiscalYears, periods);
    if (!fp) {
      setBanner({ type: 'error', text: `No Fiscal Period exists for ${formatMonthKeyLabel(amortMonthKey)}.` });
      return;
    }
    setBusyKey(`fam_${parentFee.id}`);
    setBanner(null);
    try {
      const rec = await postPrepaidHrFeeAmortisation({
        parentFee,
        existingAmorts: hrPrepaidAmorts,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        actor,
      });
      await syncAfterAction(`Posted amortisation ${rec.journalDocNo} (${formatQAR(rec.amountQAR)}) for ${fp.period.label}.`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to post fee amortisation.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleAmortiseBankingVisa = async (parentPosting: AccSourcePosting) => {
    const fp = findPeriodForMonthKey(amortMonthKey, fiscalYears, periods);
    if (!fp) {
      setBanner({ type: 'error', text: `No Fiscal Period exists for ${formatMonthKeyLabel(amortMonthKey)}.` });
      return;
    }
    setBusyKey(`bam_${parentPosting.id}`);
    setBanner(null);
    try {
      const rec = await postVisaAmortisationMonth({
        parentPosting,
        existingAmorts: bankVisaAmorts,
        fiscalYear: fp.fiscalYear,
        period: fp.period,
        settings,
        actor,
      });
      await syncAfterAction(`Posted visa amortisation ${rec.journalDocNo} (${formatQAR(rec.amountQAR)}) for ${fp.period.label}.`);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to amortise prepaid visa.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveMappings = async () => {
    setBusyKey('save_mappings');
    setBanner(null);
    try {
      const updated = await saveAccountingSettings(
        {
          ...settings,
          payrollMappings: {
            ...draftMappings,
            defaultAnnualAirTicketQAR:
              settings.payrollMappings?.defaultAnnualAirTicketQAR ??
              effectiveLeavePolicy.value.annualAirTicketAmountQAR,
          },
          defaultMappings: {
            ...settings.defaultMappings,
            salariesPayableAccountId: draftMappings.salariesPayableAccountId,
            wpsPayableAccountId: draftMappings.wpsPayableAccountId,
            staffLoansAccountId: draftMappings.staffLoansAccountId,
            eosbProvisionAccountId: draftMappings.eosbProvisionAccountId,
            leaveTicketProvisionAccountId: draftMappings.leaveTicketProvisionAccountId,
            prepaidVisaAccountId: draftMappings.prepaidHrFeesAccountId,
            visaExpenseAccountId: draftMappings.hrFeesExpenseAccountId,
          },
        },
        settings,
        actor
      );
      onSettingsUpdated(updated);
      setBanner({ type: 'success', text: 'Saved payroll & EOSB GL component mappings to Accounting Settings.' });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save mappings.' });
    } finally {
      setBusyKey(null);
    }
  };

  const exportPayrollReconCsv = () => {
    const csv = buildPayrollReconCsv(recon);
    downloadBlobFile(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }), `Payroll_GL_Reconciliation_${reconAsOf}.csv`);
  };

  const exportEosbCsv = () => {
    const csv = buildEosbReportCsv(eosbReport);
    downloadBlobFile(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }), `EOSB_Liability_Schedule_${eosbAsOfISO}.csv`);
  };

  const accountLabel = (id: string) => {
    const acc = accounts.find(a => a.id === id);
    return acc ? `${acc.code} — ${acc.nameEn}` : id;
  };

  const tabs: Array<{ id: PayrollSubTab; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }> = [
    { id: 'payroll', label: 'Monthly Payroll & SIF', icon: FileSpreadsheet, count: unpostedPayrollCount + unpaidPayrollCount },
    { id: 'eosb', label: 'EOSB & Final Settlements', icon: Users, count: pendingFsCount },
    { id: 'leave', label: 'Leave & Air-Ticket', icon: Plane, count: pendingLssCount },
    { id: 'loans-fees', label: 'Loans & Visa/QID Fees', icon: HandCoins, count: unpostedLoanCount },
    { id: 'reconciliation', label: 'Reconciliation', icon: Scale },
    { id: 'mapping', label: 'GL Mapping', icon: Settings2 },
  ];

  const mappingFields: Array<{
    key: keyof AccPayrollComponentMappings;
    label: string;
    hint: string;
    options: AccAccount[];
  }> = [
    { key: 'basicSalaryAccountId', label: 'Basic Salary (HO / Admin)', hint: 'Debit for HO Staff basic salary (or all staff if split disabled)', options: expenseAccounts },
    { key: 'directLabourAccountId', label: 'Direct Labour & Site Payroll', hint: 'Debit for Site Staff & Site Workers basic salary and OT when split enabled', options: expenseAccounts },
    { key: 'housingAllowanceAccountId', label: 'Housing Allowance', hint: 'Debit posting account for monthly housing allowance', options: expenseAccounts },
    { key: 'transportAllowanceAccountId', label: 'Transport Allowance', hint: 'Debit posting account for monthly transport allowance', options: expenseAccounts },
    { key: 'foodAllowanceAccountId', label: 'Food Allowance', hint: 'Debit posting account for monthly food allowance', options: expenseAccounts },
    { key: 'otherAllowancesAccountId', label: 'Other Allowances', hint: 'Debit posting account for other earned monthly allowances', options: expenseAccounts },
    { key: 'overtimeAccountId', label: 'Overtime (HO / Admin)', hint: 'Debit posting account for non-site overtime earnings', options: expenseAccounts },
    { key: 'arrearsLeavePayAccountId', label: 'Arrears & In-Payroll Leave Pay', hint: 'Debit posting account for arrears and leave salary line items', options: expenseAccounts },
    { key: 'deductionsOffsetAccountId', label: 'Deductions & Penalties Offset', hint: 'Credit offset for payroll penalties and non-loan deductions', options: postingAccounts },
    { key: 'salariesPayableAccountId', label: 'Accrued Salaries Payable', hint: 'Liability credited on monthly PR posting (default)', options: liabilityAccounts },
    { key: 'wpsPayableAccountId', label: 'WPS Salary Payable', hint: 'Optional WPS clearing liability account', options: liabilityAccounts },
    { key: 'wpsBankAccountId', label: 'WPS Payroll Bank Account', hint: 'Default credit bank GL when posting SIF salary transfer', options: bankCashAccounts.length > 0 ? bankCashAccounts : assetAccounts },
    { key: 'defaultBankAccountId', label: 'Default Operating Bank', hint: 'Default bank GL for settlements, loans, and prepaid HR fees', options: bankCashAccounts.length > 0 ? bankCashAccounts : assetAccounts },
    { key: 'staffLoansAccountId', label: 'Staff Loans & Advances Receivable', hint: 'Debited on loan disbursement; credited on payroll & exit recovery', options: assetAccounts },
    { key: 'eosbExpenseAccountId', label: 'EOSB Gratuity Expense', hint: 'Debited on EOSB provision increase (credited on release)', options: expenseAccounts },
    { key: 'eosbProvisionAccountId', label: 'EOSB Gratuity Provision (Liability)', hint: 'Non-current gratuity provision reconciled to calculateEOSBLiabilityDetails', options: liabilityAccounts },
    { key: 'leaveTicketExpenseAccountId', label: 'Leave & Air-Ticket Expense', hint: 'Debited for monthly Article 79 leave and air-ticket accrual', options: expenseAccounts },
    { key: 'leaveTicketProvisionAccountId', label: 'Leave & Air-Ticket Provision', hint: 'Liability accrued monthly and debited on paid final settlement encashment', options: liabilityAccounts },
    { key: 'finalSettlementOtherAccountId', label: 'Final Settlement Other Dues', hint: 'Air ticket, notice pay, and miscellaneous additions on final settlement', options: expenseAccounts },
    { key: 'prepaidHrFeesAccountId', label: 'Prepaid Visa / QID / Ministry Fees', hint: 'Current asset debited when registering prepaid government/visa fees', options: assetAccounts },
    { key: 'hrFeesExpenseAccountId', label: 'Visa / QID / Ministry Fee Expense', hint: 'Expense debited each month on prepayment amortisation', options: expenseAccounts },
  ];

  const renderMonthOptions = (value: string, onChange: (mk: string) => void) => {
    const keys = Array.from(new Set([value, todayISO.slice(0, 7), ...periods.map(p => p.monthKey)])).sort().reverse();
    return (
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
      >
        {keys.map(mk => {
          const p = periods.find(x => x.monthKey === mk);
          return (
            <option key={mk} value={mk}>
              {formatMonthKeyLabel(mk)}{p ? ` (${p.status})` : ' (No Period)'}
            </option>
          );
        })}
      </select>
    );
  };

  return (
    <div className="space-y-4">
      {/* Confidentiality & Read-Only Notice Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-900/80 border border-cyan-500/25 text-xs">
        <div className="flex items-center gap-2 text-cyan-200">
          <Lock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span>
            <strong className="text-white">Salary-Confidential GL Bridge:</strong> HR payroll snapshots, EOSB, final settlements, and loans are read-only inputs. Every GL posting is atomic and idempotent.
          </span>
        </div>
        <button
          type="button"
          onClick={loadModuleData}
          disabled={loading}
          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh HR Feed</span>
        </button>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">GM-Approved Payrolls</div>
          <div className="text-xl font-black text-white mt-1">{approvedPayrolls.length}</div>
          <div className={`text-[11px] mt-0.5 ${unpostedPayrollCount > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
            {unpostedPayrollCount} pending GL post
          </div>
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Pending SIF Clearing</div>
          <div className="text-xl font-black text-white mt-1">{unpaidPayrollCount}</div>
          <div className="text-[11px] text-cyan-300 mt-0.5 font-mono">{formatQAR(recon.glCombinedPayrollPayableQAR)} GL</div>
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">EOSB Liability (Art. 54)</div>
          <div className="text-base font-black text-white mt-1 font-mono">{formatQAR(liveEosbReport.totalComputedLiabilityQAR)}</div>
          <div className={`text-[11px] mt-0.5 font-mono ${Math.abs(liveEosbReport.movementDeltaQAR) > 0.01 ? 'text-amber-300' : 'text-emerald-300'}`}>
            Δ {liveEosbReport.movementDeltaQAR >= 0 ? '+' : ''}{formatQAR(liveEosbReport.movementDeltaQAR)} • {formatDDMMYYYY(todayISO)}
          </div>
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Paid Final Settlements</div>
          <div className="text-xl font-black text-white mt-1">{paidSettlements.length}</div>
          <div className={`text-[11px] mt-0.5 ${pendingFsCount > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
            {pendingFsCount} pending release
          </div>
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Leave &amp; Ticket Prov. GL</div>
          <div className="text-base font-black text-white mt-1 font-mono">{formatQAR(leaveGlBalance)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5 font-mono">{formatQAR(leaveReport.totalMonthlyAccrualQAR)}/mo</div>
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Staff Loans (HR vs GL)</div>
          <div className="text-base font-black text-white mt-1 font-mono">{formatQAR(recon.glStaffLoansBalanceQAR)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5 font-mono">HR: {formatQAR(recon.hrActiveLoansRemainingQAR)}</div>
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
              {typeof t.count === 'number' && t.count > 0 && (
                <span className="px-1.5 py-0.2 rounded-md bg-amber-500/20 text-amber-300 text-[10px] font-mono">
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: MONTHLY PAYROLL & SIF */}
      {subTab === 'payroll' && (
        <LiquidCard variant="glass" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-white">Locked GM-Approved Monthly Payroll Runs</h3>
              <p className="text-xs text-slate-400">
                Automatically reflects GM-approved &amp; locked payroll runs as one idempotent PR journal per month by department / cost centre, followed by a SIF bank clearing voucher (PV).
              </p>
            </div>
            <span className="text-[11px] text-slate-400">
              Payable GL: <span className="font-mono text-cyan-300">{accountLabel(effectiveMappings.useWpsPayableOnAccrual ? effectiveMappings.wpsPayableAccountId : effectiveMappings.salariesPayableAccountId)}</span>
            </span>
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-400">Reading locked payroll approvals...</div>
          ) : (
            <>
              {approvedPayrolls.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No locked monthly payroll runs with status <strong className="text-white">"Approved by GM"</strong> were found. Approve and lock a payroll month in the Payroll module first.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] text-slate-400 uppercase">
                        <th className="py-2 pr-3">Month</th>
                        <th className="py-2 px-2 text-right">Staff</th>
                        <th className="py-2 px-2 text-right">Gross (QAR)</th>
                        <th className="py-2 px-2 text-right">Deductions</th>
                        <th className="py-2 px-2 text-right">Net Payable</th>
                        <th className="py-2 px-2">GM Approved</th>
                        <th className="py-2 px-2">Accrual (PR)</th>
                        <th className="py-2 px-2">SIF Payment (PV)</th>
                        <th className="py-2 pl-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {approvedPayrolls.map(item => {
                        const pr = prByMonth.get(item.monthKey);
                        const pay = payByMonth.get(item.monthKey);
                        const snapTotals = item.approval.lockedSnapshot?.totals;
                        const staffCount = snapTotals?.staffCount ?? Object.keys(item.approval.lockedSnapshot?.rows || {}).length;
                        const gross = roundQAR(Number(snapTotals?.grossPool ?? 0));
                        const deds = roundQAR(Number(snapTotals?.deductionsPool ?? 0));
                        const net = roundQAR(Number(snapTotals?.netPool ?? 0));
                        return (
                          <tr key={item.periodKey} className="hover:bg-slate-900/40">
                            <td className="py-2.5 pr-3 font-semibold text-white">{formatMonthKeyLabel(item.monthKey)}</td>
                            <td className="py-2.5 px-2 text-right font-mono text-slate-300">{staffCount}</td>
                            <td className="py-2.5 px-2 text-right font-mono text-slate-200">{formatQAR(gross)}</td>
                            <td className="py-2.5 px-2 text-right font-mono text-slate-400">{formatQAR(deds)}</td>
                            <td className="py-2.5 px-2 text-right font-mono font-bold text-emerald-300">{formatQAR(net)}</td>
                            <td className="py-2.5 px-2 text-slate-300">
                              <div>{item.approval.gmApproval?.approvedBy || 'GM Approved'}</div>
                              <div className="text-[10px] text-slate-500">{formatDDMMYYYY(item.approval.gmApproval?.date || item.approval.lockedSnapshot?.lockedAt)}</div>
                            </td>
                            <td className="py-2.5 px-2">
                              {pr ? (
                                <button
                                  type="button"
                                  onClick={() => setSelectedJournalId(pr.journalId)}
                                  className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-[11px] hover:bg-emerald-500/25 cursor-pointer"
                                >
                                  {pr.journalDocNo}
                                </button>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-semibold">
                                  Not Posted
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-2">
                              {pay ? (
                                <div className="space-y-0.5">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedJournalId(pay.journalId)}
                                    className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 font-mono text-[11px] hover:bg-cyan-500/25 cursor-pointer"
                                  >
                                    {pay.journalDocNo}
                                  </button>
                                  <div className="text-[10px] text-slate-400 font-mono">{pay.sifReference}</div>
                                </div>
                              ) : pr ? (
                                <span className="text-[11px] text-amber-300">Unpaid</span>
                              ) : (
                                <span className="text-[11px] text-slate-600">—</span>
                              )}
                            </td>
                            <td className="py-2.5 pl-2 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {!pr ? (
                                  <button
                                    type="button"
                                    onClick={() => openPayrollPreview(item)}
                                    className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    {canPost ? <Send className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                                    <span>{canPost ? 'Post payroll to GL' : 'Preview GL'}</span>
                                  </button>
                                ) : !pay && canPost ? (
                                  <button
                                    type="button"
                                    onClick={() => openSifModal(pr)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Banknote className="w-3 h-3" />
                                    <span>Record SIF Payment</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openPayrollPreview(item)}
                                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>Breakdown</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {pendingPayrolls.length > 0 && (
                <div className="mt-4 pt-3 border-t border-slate-800/80">
                  <div className="text-[11px] font-bold text-slate-400 uppercase mb-2">
                    In-Progress HR Payroll Periods (Awaiting GM Approval &amp; Lock)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                          <th className="py-1.5 pr-3">Month</th>
                          <th className="py-1.5 px-2">HR Workflow Status</th>
                          <th className="py-1.5 px-2">Prepared / HR Verified</th>
                          <th className="py-1.5 pl-2">GL Readiness</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {pendingPayrolls.map(item => (
                          <tr key={item.periodKey}>
                            <td className="py-2 pr-3 font-semibold text-white">{formatMonthKeyLabel(item.monthKey)}</td>
                            <td className="py-2 px-2">
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-semibold">
                                {item.approval.status}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-slate-300">
                              {item.approval.hrVerification?.verifiedBy || item.approval.preparedBy?.name || 'HR Payroll'}
                              {item.approval.lastModifiedAt ? ` • ${formatDDMMYYYY(item.approval.lastModifiedAt)}` : ''}
                            </td>
                            <td className="py-2 pl-2 text-slate-400">
                              Auto-posts to GL as soon as GM approves &amp; locks in Payroll
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </LiquidCard>
      )}

      {/* TAB 2: EOSB & FINAL SETTLEMENTS */}
      {subTab === 'eosb' && (
        <div className="space-y-4">
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-white">Article 54 EOSB Monthly Movement Posting</h3>
                <p className="text-xs text-slate-400">
                  Liability computed directly via <span className="font-mono text-cyan-300">calculateEOSBLiabilityDetails</span> (no duplicate formula). Posts only the delta vs GL {accountLabel(effectiveMappings.eosbProvisionAccountId)}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {renderMonthOptions(eosbMonthKey, setEosbMonthKey)}
                {isEosbCurrentMonth && (
                  <div className="inline-flex rounded-xl bg-slate-900 border border-slate-700 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setEosbAsOfMode('today')}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                        eosbAsOfMode === 'today' ? 'bg-cyan-600 text-white' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Live Today ({formatDDMMYYYY(todayISO)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setEosbAsOfMode('month-end')}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                        eosbAsOfMode === 'month-end' ? 'bg-cyan-600 text-white' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Month-End ({formatDDMMYYYY(getMonthEndISO(eosbMonthKey))})
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={exportEosbCsv}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-4">
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-[11px] text-slate-400">As of Date</div>
                <div className="text-sm font-bold text-white mt-0.5 font-mono">{formatDDMMYYYY(eosbAsOfISO)}</div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {eosbReport.eligibleCount} eligible / {eosbReport.evaluatedCount} active ({eosbReport.excludedSettledCount} settled excluded)
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-[11px] text-slate-400">Computed Total Liability</div>
                <div className="text-lg font-black text-cyan-300 mt-0.5 font-mono">{formatQAR(eosbReport.totalComputedLiabilityQAR)}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-[11px] text-slate-400">GL Provision Balance</div>
                <div className="text-lg font-black text-white mt-0.5 font-mono">{formatQAR(eosbReport.glProvisionBalanceQAR)}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/70 border border-amber-500/30">
                <div className="text-[11px] text-slate-400">Movement Delta ({eosbReport.movementDeltaQAR >= 0 ? 'Charge' : 'Release'})</div>
                <div className={`text-lg font-black mt-0.5 font-mono ${eosbReport.movementDeltaQAR > 0.01 ? 'text-amber-300' : eosbReport.movementDeltaQAR < -0.01 ? 'text-purple-300' : 'text-emerald-300'}`}>
                  {eosbReport.movementDeltaQAR >= 0 ? '+' : ''}{formatQAR(eosbReport.movementDeltaQAR)}
                </div>
              </div>
            </div>

            {canPost && (
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <input
                  type="text"
                  value={eosbNotes}
                  onChange={e => setEosbNotes(e.target.value)}
                  placeholder="Optional remark for EOSB movement journal..."
                  className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handlePostEosbMovement}
                  disabled={eosbMonthAlreadyPosted || Math.abs(eosbReport.movementDeltaQAR) < 0.01 || busyKey === `eosb_${eosbMonthKey}`}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {eosbMonthAlreadyPosted
                      ? `${formatMonthKeyLabel(eosbMonthKey)} Already Posted`
                      : busyKey === `eosb_${eosbMonthKey}`
                      ? 'Posting...'
                      : `Post EOSB Movement (${formatMonthKeyLabel(eosbMonthKey)})`}
                  </span>
                </button>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
              <button
                type="button"
                onClick={() => setEosbShowRows(v => !v)}
                className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
              >
                {eosbShowRows ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                <span>{eosbShowRows ? 'Hide' : 'Show'} Per-Employee EOSB Breakdown ({eosbReport.rows.length})</span>
              </button>
              {eosbShowRows && (
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={eosbEligibleOnly}
                    onChange={e => setEosbEligibleOnly(e.target.checked)}
                    className="rounded border-slate-700"
                  />
                  <span>Eligible only (&ge; 1 yr)</span>
                </label>
              )}
            </div>

            {eosbShowRows && (
              <div className="overflow-x-auto mt-3 max-h-80 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="sticky top-0 bg-slate-950/95">
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-1.5 pr-2">Emp No</th>
                      <th className="py-1.5 px-2">Employee</th>
                      <th className="py-1.5 px-2">Dept</th>
                      <th className="py-1.5 px-2">DOJ</th>
                      <th className="py-1.5 px-2">Service</th>
                      <th className="py-1.5 px-2 text-right">Basic</th>
                      <th className="py-1.5 px-2 text-right">Days</th>
                      <th className="py-1.5 pl-2 text-right">EOSB (QAR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {eosbReport.rows
                      .filter(r => !eosbEligibleOnly || r.isEligible)
                      .map(r => (
                        <tr key={r.employeeId}>
                          <td className="py-1.5 pr-2 font-mono text-slate-400">{r.empNo || '—'}</td>
                          <td className="py-1.5 px-2 text-white">{r.employeeName}</td>
                          <td className="py-1.5 px-2 text-slate-300">{r.department}</td>
                          <td className="py-1.5 px-2 font-mono text-slate-400">{formatDDMMYYYY(r.doj)}</td>
                          <td className="py-1.5 px-2 text-slate-300">{r.serviceYearsFormatted}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-300">{formatQAR(r.basicSalaryQAR)}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-300">{r.gratuityDays.toFixed(2)}</td>
                          <td className="py-1.5 pl-2 text-right font-mono font-semibold text-cyan-300">{formatQAR(r.totalGratuityQAR)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}

            {eosbPostings.length > 0 && (
              <div className="mt-4 pt-3 border-t border-slate-800">
                <div className="text-[11px] font-bold text-slate-400 uppercase mb-2">Posted EOSB Movements</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                        <th className="py-1.5 pr-2">Period</th>
                        <th className="py-1.5 px-2">Date</th>
                        <th className="py-1.5 px-2 text-right">GL Before</th>
                        <th className="py-1.5 px-2 text-right">Computed Target</th>
                        <th className="py-1.5 px-2 text-right">Posted Delta</th>
                        <th className="py-1.5 pl-2">Voucher</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {eosbPostings.map(p => (
                        <tr key={p.id}>
                          <td className="py-1.5 pr-2 text-white font-semibold">{p.periodLabel}</td>
                          <td className="py-1.5 px-2 font-mono text-slate-400">{formatDDMMYYYY(p.postingDate)}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-300">{formatQAR(p.glBalanceBeforeQAR || 0)}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-cyan-300">{formatQAR(p.computedLiabilityQAR || 0)}</td>
                          <td className={`py-1.5 px-2 text-right font-mono font-bold ${p.amountQAR >= 0 ? 'text-amber-300' : 'text-purple-300'}`}>
                            {p.amountQAR >= 0 ? '+' : ''}{formatQAR(p.amountQAR)}
                          </td>
                          <td className="py-1.5 pl-2">
                            <button
                              type="button"
                              onClick={() => setSelectedJournalId(p.journalId)}
                              className="text-emerald-300 font-mono underline cursor-pointer"
                            >
                              {p.journalDocNo}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </LiquidCard>

          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-white">Paid Final Settlements — EOSB Release Queue</h3>
                <p className="text-xs text-slate-400">
                  Read-only <span className="font-mono">FinalSettlementRecord</span> &amp; Separation DCF entries with status &quot;Paid&quot;. Releases EOSB &amp; leave provisions, recovers active loans, and credits net bank payout.
                </p>
              </div>
              {canPost && pendingFsCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleSyncAllSettlements('final')}
                  disabled={busyKey === 'sync_final'}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{busyKey === 'sync_final' ? 'Syncing...' : `Sync All Pending Releases (${pendingFsCount})`}</span>
                </button>
              )}
            </div>
            {paidSettlements.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">No Paid Final Settlements found.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-2 pr-2">Employee</th>
                      <th className="py-2 px-2">Date</th>
                      <th className="py-2 px-2">Reason</th>
                      <th className="py-2 px-2 text-right">EOSB Release</th>
                      <th className="py-2 px-2 text-right">Leave Enc.</th>
                      <th className="py-2 px-2 text-right">Pro-Rata / Other</th>
                      <th className="py-2 px-2 text-right">Loan Rec.</th>
                      <th className="py-2 px-2 text-right">Net Payout</th>
                      <th className="py-2 pl-2 text-right">GL Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {paidSettlements.map(fs => {
                      const posted = fsById.get(fs.id);
                      return (
                        <tr key={fs.id}>
                          <td className="py-2 pr-2">
                            <div className="font-semibold text-white">{fs.employeeName}</div>
                            <div className="text-[10px] text-slate-400">{fs.empNo} • {fs.department}</div>
                          </td>
                          <td className="py-2 px-2 font-mono text-slate-300">{formatDDMMYYYY(fs.settlementDate)}</td>
                          <td className="py-2 px-2 text-slate-300">{fs.reasonForLeaving}</td>
                          <td className="py-2 px-2 text-right font-mono text-cyan-300">{formatQAR(fs.gratuityAmount)}</td>
                          <td className="py-2 px-2 text-right font-mono text-slate-200">{formatQAR(fs.leaveEncashmentAmount)}</td>
                          <td className="py-2 px-2 text-right font-mono text-slate-300">{formatQAR(roundQAR((fs.proratedSalaryAmount || 0) + (fs.otherAdditions || 0)))}</td>
                          <td className="py-2 px-2 text-right font-mono text-amber-300">{formatQAR(fs.pendingLoansDeduction)}</td>
                          <td className="py-2 px-2 text-right font-mono font-bold text-emerald-300">{formatQAR(fs.netSettlementPayout)}</td>
                          <td className="py-2 pl-2 text-right">
                            {posted ? (
                              <button
                                type="button"
                                onClick={() => setSelectedJournalId(posted.journalId)}
                                className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-[11px] cursor-pointer"
                              >
                                {posted.journalDocNo}
                              </button>
                            ) : canPost ? (
                              <button
                                type="button"
                                onClick={() => openFsModal(fs)}
                                className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-bold cursor-pointer"
                              >
                                Post Release
                              </button>
                            ) : (
                              <span className="text-[11px] text-amber-300">Pending</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {unpaidHrSettlements.length > 0 && (
              <div className="mt-4 pt-3 border-t border-slate-800/80">
                <div className="text-[11px] font-bold text-slate-400 uppercase mb-2">
                  HR-Issued Settlements Awaiting Payment Confirmation ({unpaidHrSettlements.length})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                        <th className="py-1.5 pr-2">Employee</th>
                        <th className="py-1.5 px-2">Date</th>
                        <th className="py-1.5 px-2">Status</th>
                        <th className="py-1.5 px-2 text-right">Gratuity</th>
                        <th className="py-1.5 pl-2 text-right">Net Payout</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {unpaidHrSettlements.map(fs => (
                        <tr key={fs.id}>
                          <td className="py-1.5 pr-2 text-white font-semibold">
                            {fs.employeeName} <span className="text-[10px] text-slate-400 font-normal">({fs.empNo})</span>
                          </td>
                          <td className="py-1.5 px-2 font-mono text-slate-400">{formatDDMMYYYY(fs.settlementDate)}</td>
                          <td className="py-1.5 px-2">
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-semibold">
                              {fs.status || 'Approved'}
                            </span>
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-cyan-300">{formatQAR(fs.gratuityAmount)}</td>
                          <td className="py-1.5 pl-2 text-right font-mono text-slate-200">{formatQAR(fs.netSettlementPayout)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </LiquidCard>
        </div>
      )}

      {/* TAB 3: LEAVE & AIR-TICKET PROVISION */}
      {subTab === 'leave' && (
        <div className="space-y-4">
        <LiquidCard variant="glass" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-white">Monthly Leave &amp; Air-Ticket Provision Accrual</h3>
              <p className="text-xs text-slate-400">
                Article 79 basis (21 days/yr &lt; 5 yrs, 28 days/yr &ge; 5 yrs: Basic &divide; 30 &times; Days &divide; 12) plus configurable annual air-ticket &divide; 12.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {renderMonthOptions(leaveMonthKey, setLeaveMonthKey)}
              <div className="flex items-center gap-1.5 text-xs text-slate-300">
                <span>Ticket/yr QAR:</span>
                <input
                  type="number"
                  min={0}
                  step="50"
                  value={leaveTicketAnnual}
                  onChange={e => setLeaveTicketAnnual(e.target.value)}
                  className="w-24 px-2 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={leaveOneYearOnly}
                  onChange={e => setLeaveOneYearOnly(e.target.checked)}
                />
                <span>&ge; 1 yr only</span>
              </label>
              {onSelectSubModule && (
                <button
                  type="button"
                  onClick={() => onSelectSubModule('acc-rules')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" />
                  Leave &amp; Ticket Policy
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-4">
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
              <div className="text-[11px] text-slate-400">Included Active Staff</div>
              <div className="text-xl font-black text-white mt-0.5">{leaveReport.staffCount}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
              <div className="text-[11px] text-slate-400">Monthly Leave Accrual</div>
              <div className="text-lg font-black text-cyan-300 mt-0.5 font-mono">{formatQAR(leaveReport.totalMonthlyLeaveQAR)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
              <div className="text-[11px] text-slate-400">Monthly Air-Ticket Accrual</div>
              <div className="text-lg font-black text-purple-300 mt-0.5 font-mono">{formatQAR(leaveReport.totalMonthlyTicketQAR)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/70 border border-emerald-500/30">
              <div className="text-[11px] text-slate-400">Total Monthly Accrual</div>
              <div className="text-lg font-black text-emerald-300 mt-0.5 font-mono">{formatQAR(leaveReport.totalMonthlyAccrualQAR)}</div>
              <div className="text-[10px] text-slate-400 font-mono">Current GL: {formatQAR(leaveGlBalance)}</div>
            </div>
          </div>

          {canPost && (
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <input
                type="number"
                min={0}
                step="0.01"
                value={leaveOverride}
                onChange={e => setLeaveOverride(e.target.value)}
                placeholder={`Optional override (default ${leaveReport.totalMonthlyAccrualQAR.toFixed(2)})`}
                className="w-60 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white"
              />
              <input
                type="text"
                value={leaveNotes}
                onChange={e => setLeaveNotes(e.target.value)}
                placeholder="Optional narration note..."
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
              />
              <button
                type="button"
                onClick={handlePostLeaveAccrual}
                disabled={leaveMonthAlreadyPosted || busyKey === `lvt_${leaveMonthKey}`}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>{leaveMonthAlreadyPosted ? `${formatMonthKeyLabel(leaveMonthKey)} Posted` : `Post Monthly Accrual`}</span>
              </button>
            </div>
          )}

          {leaveReport.deptTotals.length > 0 && (
            <div className="overflow-x-auto mb-3">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-1.5 pr-2">Department / Cost Centre</th>
                    <th className="py-1.5 px-2 text-right">Staff</th>
                    <th className="py-1.5 px-2 text-right">Leave / mo</th>
                    <th className="py-1.5 px-2 text-right">Air Ticket / mo</th>
                    <th className="py-1.5 pl-2 text-right">Total / mo (QAR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {leaveReport.deptTotals.map(d => (
                    <tr key={d.department}>
                      <td className="py-1.5 pr-2 text-white font-medium">{d.department}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-slate-300">{d.staffCount}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-cyan-300">{formatQAR(d.leaveQAR)}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-purple-300">{formatQAR(d.ticketQAR)}</td>
                      <td className="py-1.5 pl-2 text-right font-mono font-bold text-white">{formatQAR(d.totalQAR)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <button
            type="button"
            onClick={() => setLeaveShowRows(v => !v)}
            className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
          >
            {leaveShowRows ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{leaveShowRows ? 'Hide' : 'Show'} Per-Employee Calculation ({leaveReport.rows.length})</span>
          </button>

          {leaveShowRows && (
            <div className="overflow-x-auto mt-3 max-h-72 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-1.5 pr-2">Employee</th>
                    <th className="py-1.5 px-2">Dept</th>
                    <th className="py-1.5 px-2 text-right">Basic</th>
                    <th className="py-1.5 px-2 text-right">Yrs / Days</th>
                    <th className="py-1.5 px-2 text-right">Leave/mo</th>
                    <th className="py-1.5 px-2 text-right">Ticket/mo</th>
                    <th className="py-1.5 pl-2 text-right">Total/mo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {leaveReport.rows.map(r => (
                    <tr key={r.employeeId}>
                      <td className="py-1.5 pr-2 text-white">{r.employeeName} <span className="text-slate-500 font-mono">{r.empNo}</span></td>
                      <td className="py-1.5 px-2 text-slate-300">{r.department}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-slate-300">{formatQAR(r.basicSalaryQAR)}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-slate-300">{r.completedYears}y / {r.annualLeaveDays}d</td>
                      <td className="py-1.5 px-2 text-right font-mono text-cyan-300">{formatQAR(r.monthlyLeaveAccrualQAR)}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-purple-300">{formatQAR(r.monthlyTicketAccrualQAR)}</td>
                      <td className="py-1.5 pl-2 text-right font-mono font-semibold text-white">{formatQAR(r.monthlyTotalQAR)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {leavePostings.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-800">
              <div className="text-[11px] font-bold text-slate-400 uppercase mb-2">Posted Leave &amp; Air-Ticket Accruals</div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-1.5 pr-2">Period</th>
                      <th className="py-1.5 px-2">Date</th>
                      <th className="py-1.5 px-2 text-right">Amount (QAR)</th>
                      <th className="py-1.5 px-2">Notes</th>
                      <th className="py-1.5 pl-2">Voucher</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {leavePostings.map(p => (
                      <tr key={p.id}>
                        <td className="py-1.5 pr-2 text-white font-semibold">{p.periodLabel}</td>
                        <td className="py-1.5 px-2 font-mono text-slate-400">{formatDDMMYYYY(p.postingDate)}</td>
                        <td className="py-1.5 px-2 text-right font-mono text-emerald-300 font-bold">{formatQAR(p.amountQAR)}</td>
                        <td className="py-1.5 px-2 text-slate-400">{p.notes || '—'}</td>
                        <td className="py-1.5 pl-2">
                          <button type="button" onClick={() => setSelectedJournalId(p.journalId)} className="text-emerald-300 font-mono underline cursor-pointer">
                            {p.journalDocNo}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </LiquidCard>

        <LiquidCard variant="glass" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-white">Paid Leave Salary Settlements — 2124 Provision Release Queue</h3>
              <p className="text-xs text-slate-400">
                Read-only <span className="font-mono">LeaveSalarySettlement</span> vouchers with status &quot;Settled / Paid&quot;. Debits {accountLabel(effectiveMappings.leaveTicketProvisionAccountId)} and credits bank, cash, or salaries payable.
              </p>
            </div>
            {canPost && pendingLssCount > 0 && (
              <button
                type="button"
                onClick={() => handleSyncAllSettlements('leave')}
                disabled={busyKey === 'sync_leave'}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{busyKey === 'sync_leave' ? 'Syncing...' : `Sync All Paid Leave Settlements (${pendingLssCount})`}</span>
              </button>
            )}
          </div>
          {paidLeaveSettlements.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">No Settled / Paid Leave Salary Settlements found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2 pr-2">Voucher / Employee</th>
                    <th className="py-2 px-2">Date</th>
                    <th className="py-2 px-2 text-right">Days</th>
                    <th className="py-2 px-2 text-right">Leave Salary</th>
                    <th className="py-2 px-2 text-right">Air Ticket</th>
                    <th className="py-2 px-2 text-right">Other / Ded</th>
                    <th className="py-2 px-2 text-right">Net Payable</th>
                    <th className="py-2 px-2">Method</th>
                    <th className="py-2 pl-2 text-right">GL Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {paidLeaveSettlements.map(lss => {
                    const posted = lssById.get(lss.id);
                    const otherNet = roundQAR(Number(lss.otherAllowanceQAR || 0) - Number(lss.deductionsQAR || 0));
                    return (
                      <tr key={lss.id}>
                        <td className="py-2 pr-2">
                          <div className="font-semibold text-white">{lss.voucherNumber} — {lss.employeeName}</div>
                          <div className="text-[10px] text-slate-400">{lss.empNo} • {lss.department}</div>
                        </td>
                        <td className="py-2 px-2 font-mono text-slate-300">{formatDDMMYYYY(lss.settlementDate)}</td>
                        <td className="py-2 px-2 text-right font-mono text-slate-300">{lss.settledDays}</td>
                        <td className="py-2 px-2 text-right font-mono text-cyan-300">{formatQAR(lss.leaveSalaryAmount)}</td>
                        <td className="py-2 px-2 text-right font-mono text-purple-300">{formatQAR(lss.ticketAllowanceQAR || 0)}</td>
                        <td className="py-2 px-2 text-right font-mono text-slate-300">{formatQAR(otherNet)}</td>
                        <td className="py-2 px-2 text-right font-mono font-bold text-emerald-300">{formatQAR(lss.netPayableQAR)}</td>
                        <td className="py-2 px-2 text-slate-300">{lss.paymentMethod}</td>
                        <td className="py-2 pl-2 text-right">
                          {posted ? (
                            <button
                              type="button"
                              onClick={() => setSelectedJournalId(posted.journalId)}
                              className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-[11px] cursor-pointer"
                            >
                              {posted.journalDocNo}
                            </button>
                          ) : canPost ? (
                            <button
                              type="button"
                              onClick={() => openLssModal(lss)}
                              className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Post Release
                            </button>
                          ) : (
                            <span className="text-[11px] text-amber-300">Pending</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {unpaidLeaveSettlements.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-800/80 text-[11px] text-slate-400">
              {unpaidLeaveSettlements.length} draft / pending leave settlement(s) awaiting payment confirmation before GL release.
            </div>
          )}
        </LiquidCard>
        </div>
      )}

      {/* TAB 4: STAFF LOANS & PREPAID VISA/QID/MINISTRY FEES */}
      {subTab === 'loans-fees' && (
        <div className="space-y-4">
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-white">Staff Loans &amp; Advances — Disbursement Feed (Read-Only HR)</h3>
                <p className="text-xs text-slate-400">
                  Posts Dr {accountLabel(effectiveMappings.staffLoansAccountId)} / Cr Bank or Cash. Monthly recoveries are credited automatically when posting locked payrolls.
                </p>
              </div>
              <div className="text-xs font-mono text-cyan-300">
                GL Balance: {formatQAR(recon.glStaffLoansBalanceQAR)}
              </div>
            </div>
            {loans.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">No staff loan or advance records found in HR.</div>
            ) : (
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="sticky top-0 bg-slate-950/95">
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-2 pr-2">Employee</th>
                      <th className="py-2 px-2">Type</th>
                      <th className="py-2 px-2">Disbursed</th>
                      <th className="py-2 px-2 text-right">Principal</th>
                      <th className="py-2 px-2 text-right">Repaid</th>
                      <th className="py-2 px-2 text-right">Remaining</th>
                      <th className="py-2 px-2">HR Status</th>
                      <th className="py-2 pl-2 text-right">GL Posting</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {loans.map(loan => {
                      const posted = loanById.get(loan.id);
                      return (
                        <tr key={loan.id}>
                          <td className="py-2 pr-2">
                            <div className="font-semibold text-white">{loan.employeeName}</div>
                            <div className="text-[10px] text-slate-400">{loan.empNo} • {loan.department || '—'}</div>
                          </td>
                          <td className="py-2 px-2 text-slate-300">{loan.type}</td>
                          <td className="py-2 px-2 font-mono text-slate-400">{formatDDMMYYYY(loan.disbursementDate || loan.date)}</td>
                          <td className="py-2 px-2 text-right font-mono text-white">{formatQAR(loan.principalAmount)}</td>
                          <td className="py-2 px-2 text-right font-mono text-slate-400">{formatQAR(loan.totalRepaid)}</td>
                          <td className="py-2 px-2 text-right font-mono text-amber-300">{formatQAR(loan.remainingBalance)}</td>
                          <td className="py-2 px-2 text-slate-300">{loan.status}</td>
                          <td className="py-2 pl-2 text-right">
                            {posted ? (
                              <button
                                type="button"
                                onClick={() => setSelectedJournalId(posted.journalId)}
                                className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-[11px] cursor-pointer"
                              >
                                {posted.journalDocNo}
                              </button>
                            ) : canPost ? (
                              <button
                                type="button"
                                onClick={() => openLoanModal(loan)}
                                className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-bold cursor-pointer"
                              >
                                Post to GL
                              </button>
                            ) : (
                              <span className="text-[11px] text-amber-300">Unposted</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </LiquidCard>

          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-sm font-bold text-white">Prepaid Visa, QID &amp; Ministry Fees — Amortisation Schedule</h3>
                <p className="text-xs text-slate-400">
                  Combines prepaid Visa Requisitions from Banking and directly registered Visa / QID / Ministry / Medical prepayments ({accountLabel(effectiveMappings.prepaidHrFeesAccountId)} &rarr; {accountLabel(effectiveMappings.hrFeesExpenseAccountId)}).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-slate-400">Amortise Month:</span>
                {renderMonthOptions(amortMonthKey, setAmortMonthKey)}
                {canPost && (
                  <button
                    type="button"
                    onClick={() => {
                      setFeeBankId(effectiveMappings.defaultBankAccountId || bankCashAccounts[0]?.id || '');
                      setFeeMonths(String(effectiveVisaRule.value.defaultMonths || 12));
                      setFeeStartMonth(todayISO.slice(0, 7));
                      setFeeDate(todayISO);
                      setShowFeeModal(true);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Register Prepaid Fee</span>
                  </button>
                )}
              </div>
            </div>

            {hrPrepaidFees.length === 0 && bankPrepaidVisas.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No active prepaid Visa, QID, or Ministry fees yet. Register one above or post a Visa Requisition as "Prepaid" in Banking.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-2 pr-2">Description / Source</th>
                      <th className="py-2 px-2">Origin</th>
                      <th className="py-2 px-2">Date</th>
                      <th className="py-2 px-2 text-right">Original</th>
                      <th className="py-2 px-2 text-right">Amortised</th>
                      <th className="py-2 px-2 text-right">Remaining</th>
                      <th className="py-2 px-2 text-center">Progress</th>
                      <th className="py-2 px-2">Voucher</th>
                      <th className="py-2 pl-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {hrPrepaidFees.map(fee => {
                      const done = hrPrepaidAmorts.filter(a => a.parentPostingId === fee.id);
                      const amortised = roundQAR(done.reduce((s, a) => s + a.amountQAR, 0));
                      const remaining = roundQAR(fee.amountQAR - amortised);
                      const monthDone = done.some(a => a.monthKey === amortMonthKey);
                      return (
                        <tr key={fee.id}>
                          <td className="py-2 pr-2 text-white font-medium">{fee.sourceLabel}</td>
                          <td className="py-2 px-2 text-cyan-300 text-[11px]">{fee.feeCategory || 'HR Fee'}</td>
                          <td className="py-2 px-2 font-mono text-slate-400">{formatDDMMYYYY(fee.postingDate)}</td>
                          <td className="py-2 px-2 text-right font-mono text-slate-200">{formatQAR(fee.amountQAR)}</td>
                          <td className="py-2 px-2 text-right font-mono text-slate-400">{formatQAR(amortised)}</td>
                          <td className="py-2 px-2 text-right font-mono text-amber-300 font-semibold">{formatQAR(remaining)}</td>
                          <td className="py-2 px-2 text-center font-mono text-slate-300">{done.length}/{fee.amortisationMonths || 12}</td>
                          <td className="py-2 px-2">
                            <button type="button" onClick={() => setSelectedJournalId(fee.journalId)} className="text-emerald-300 font-mono underline cursor-pointer">
                              {fee.journalDocNo}
                            </button>
                          </td>
                          <td className="py-2 pl-2 text-right">
                            {remaining <= 0.005 ? (
                              <span className="text-[11px] text-emerald-300 font-semibold">Completed</span>
                            ) : monthDone ? (
                              <span className="text-[11px] text-slate-400">{formatMonthKeyLabel(amortMonthKey)} done</span>
                            ) : canPost ? (
                              <button
                                type="button"
                                onClick={() => handleAmortiseHrFee(fee)}
                                disabled={busyKey === `fam_${fee.id}`}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                Post {formatMonthKeyLabel(amortMonthKey)}
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">Active</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {bankPrepaidVisas.map(vp => {
                      const done = bankVisaAmorts.filter(a => a.parentSourceId === vp.sourceId);
                      const amortised = roundQAR(done.reduce((s, a) => s + a.amountQAR, 0));
                      const remaining = roundQAR(vp.amountQAR - amortised);
                      const monthDone = done.some(a => a.monthKey === amortMonthKey);
                      return (
                        <tr key={vp.id}>
                          <td className="py-2 pr-2 text-white font-medium">{vp.sourceLabel}</td>
                          <td className="py-2 px-2 text-purple-300 text-[11px]">Visa Req (Banking)</td>
                          <td className="py-2 px-2 font-mono text-slate-400">{formatDDMMYYYY(vp.postingDate)}</td>
                          <td className="py-2 px-2 text-right font-mono text-slate-200">{formatQAR(vp.amountQAR)}</td>
                          <td className="py-2 px-2 text-right font-mono text-slate-400">{formatQAR(amortised)}</td>
                          <td className="py-2 px-2 text-right font-mono text-amber-300 font-semibold">{formatQAR(remaining)}</td>
                          <td className="py-2 px-2 text-center font-mono text-slate-300">{done.length}/{vp.amortisationMonths || 12}</td>
                          <td className="py-2 px-2">
                            <button type="button" onClick={() => setSelectedJournalId(vp.journalId)} className="text-emerald-300 font-mono underline cursor-pointer">
                              {vp.journalDocNo}
                            </button>
                          </td>
                          <td className="py-2 pl-2 text-right">
                            {remaining <= 0.005 ? (
                              <span className="text-[11px] text-emerald-300 font-semibold">Completed</span>
                            ) : monthDone ? (
                              <span className="text-[11px] text-slate-400">{formatMonthKeyLabel(amortMonthKey)} done</span>
                            ) : canPost ? (
                              <button
                                type="button"
                                onClick={() => handleAmortiseBankingVisa(vp)}
                                disabled={busyKey === `bam_${vp.id}`}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                Post {formatMonthKeyLabel(amortMonthKey)}
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">Active</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </LiquidCard>
        </div>
      )}

      {/* TAB 5: RECONCILIATION */}
      {subTab === 'reconciliation' && (
        <div className="space-y-4">
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-white">Payroll, EOSB &amp; HR Control Account Reconciliation</h3>
                <p className="text-xs text-slate-400">Compares read-only HR records against live General Ledger control balances as of the selected date.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={reconAsOf}
                  onChange={e => setReconAsOf(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white"
                />
                <button
                  type="button"
                  onClick={exportPayrollReconCsv}
                  className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Payroll Recon CSV</span>
                </button>
                <button
                  type="button"
                  onClick={exportEosbCsv}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>EOSB Schedule CSV</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-5 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white">1. Salaries &amp; WPS Payable</div>
                <div className="flex justify-between"><span className="text-slate-400">Posted Net Unpaid:</span><span className="font-mono text-white">{formatQAR(recon.totalUnpaidNetQAR)}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">GL Accrued Salaries:</span><span className="font-mono text-slate-300">{formatQAR(recon.glSalariesPayableQAR)}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">GL WPS Payable:</span><span className="font-mono text-slate-300">{formatQAR(recon.glWpsPayableQAR)}</span></div>
                <div className="flex justify-between pt-1.5 border-t border-slate-800 font-bold">
                  <span className="text-slate-300">Variance:</span>
                  <span className={`font-mono ${Math.abs(recon.payableReconVarianceQAR) <= 0.05 ? 'text-emerald-300' : 'text-amber-300'}`}>
                    {formatQAR(recon.payableReconVarianceQAR)}
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white">2. EOSB Gratuity Provision (Art. 54)</div>
                <div className="flex justify-between"><span className="text-slate-400">HR Computed Liability:</span><span className="font-mono text-cyan-300">{formatQAR(recon.eosbComputedQAR)}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">GL Provision Balance:</span><span className="font-mono text-white">{formatQAR(recon.eosbGlProvisionQAR)}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">As of Date:</span><span className="font-mono text-slate-400">{formatDDMMYYYY(recon.asOfDate)}</span></div>
                <div className="flex justify-between pt-1.5 border-t border-slate-800 font-bold">
                  <span className="text-slate-300">Delta (Computed &minus; GL):</span>
                  <span className={`font-mono ${Math.abs(recon.eosbVarianceQAR) <= 0.05 ? 'text-emerald-300' : 'text-amber-300'}`}>
                    {recon.eosbVarianceQAR >= 0 ? '+' : ''}{formatQAR(recon.eosbVarianceQAR)}
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white">3. Staff Loans &amp; Other HR Balances</div>
                <div className="flex justify-between"><span className="text-slate-400">HR Active Loans Rem.:</span><span className="font-mono text-white">{formatQAR(recon.hrActiveLoansRemainingQAR)}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">GL Staff Loans (1131):</span><span className="font-mono text-slate-200">{formatQAR(recon.glStaffLoansBalanceQAR)}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Leave &amp; Ticket GL:</span><span className="font-mono text-slate-300">{formatQAR(recon.glLeaveTicketProvisionQAR)}</span></div>
                <div className="flex justify-between pt-1.5 border-t border-slate-800 font-bold">
                  <span className="text-slate-300">Loans Variance:</span>
                  <span className={`font-mono ${Math.abs(recon.staffLoansVarianceQAR) <= 0.05 ? 'text-emerald-300' : 'text-amber-300'}`}>
                    {formatQAR(recon.staffLoansVarianceQAR)}
                  </span>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2 pr-2">Month</th>
                    <th className="py-2 px-2 text-right">Staff</th>
                    <th className="py-2 px-2 text-right">HR Locked Gross</th>
                    <th className="py-2 px-2 text-right">HR Locked Net</th>
                    <th className="py-2 px-2 text-right">GL Posted Net</th>
                    <th className="py-2 px-2 text-right">Post Var.</th>
                    <th className="py-2 px-2 text-right">Paid SIF</th>
                    <th className="py-2 px-2 text-right">Unpaid Net</th>
                    <th className="py-2 px-2">Vouchers</th>
                    <th className="py-2 pl-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {recon.months.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-slate-400">No locked GM-approved payroll runs to reconcile yet.</td>
                    </tr>
                  ) : (
                    recon.months.map(m => (
                      <tr key={m.periodKey}>
                        <td className="py-2 pr-2 font-semibold text-white">{m.monthLabel}</td>
                        <td className="py-2 px-2 text-right font-mono text-slate-300">{m.staffCount}</td>
                        <td className="py-2 px-2 text-right font-mono text-slate-300">{formatQAR(m.hrGrossQAR)}</td>
                        <td className="py-2 px-2 text-right font-mono text-white">{formatQAR(m.hrNetQAR)}</td>
                        <td className="py-2 px-2 text-right font-mono text-cyan-300">{formatQAR(m.postedNetQAR)}</td>
                        <td className={`py-2 px-2 text-right font-mono ${Math.abs(m.postingVarianceQAR) > 0.05 ? 'text-amber-300' : 'text-emerald-300'}`}>
                          {formatQAR(m.postingVarianceQAR)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono text-emerald-300">{formatQAR(m.paidSifQAR)}</td>
                        <td className="py-2 px-2 text-right font-mono text-slate-200">{formatQAR(m.unpaidNetQAR)}</td>
                        <td className="py-2 px-2 font-mono text-[11px] space-x-1.5">
                          {m.prJournalId && (
                            <button type="button" onClick={() => setSelectedJournalId(m.prJournalId!)} className="text-emerald-300 underline cursor-pointer">
                              {m.prJournalDocNo}
                            </button>
                          )}
                          {m.payJournalId && (
                            <button type="button" onClick={() => setSelectedJournalId(m.payJournalId!)} className="text-cyan-300 underline cursor-pointer">
                              {m.payJournalDocNo}
                            </button>
                          )}
                          {!m.prJournalId && <span className="text-slate-600">—</span>}
                        </td>
                        <td className="py-2 pl-2 text-right">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                              m.status === 'Posted & Paid'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : m.status === 'Posted - Unpaid'
                                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                            }`}
                          >
                            {m.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </LiquidCard>
        </div>
      )}

      {/* TAB 6: GL COMPONENT MAPPING */}
      {subTab === 'mapping' && (
        <LiquidCard variant="glass" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-white">Payroll, EOSB &amp; HR Component GL Mapping</h3>
              <p className="text-xs text-slate-400">
                Saved in <span className="font-mono">acc_settings/default</span>. Nothing is hard-coded to a single company structure.
              </p>
            </div>
            {canPost && (
              <button
                type="button"
                onClick={handleSaveMappings}
                disabled={busyKey === 'save_mappings'}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{busyKey === 'save_mappings' ? 'Saving...' : 'Save Payroll GL Mappings'}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4 p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canPost}
                checked={draftMappings.splitDirectLabourByHead}
                onChange={e => setDraftMappings(prev => ({ ...prev, splitDirectLabourByHead: e.target.checked }))}
                className="mt-0.5"
              />
              <span>
                <strong className="text-white block">Split Site vs HO Payroll Head</strong>
                <span className="text-slate-400 text-[11px]">Route Site Staff &amp; Site Workers basic/OT to Direct Labour (COGS).</span>
              </span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canPost}
                checked={draftMappings.useWpsPayableOnAccrual}
                onChange={e => setDraftMappings(prev => ({ ...prev, useWpsPayableOnAccrual: e.target.checked }))}
                className="mt-0.5"
              />
              <span>
                <strong className="text-white block">Credit WPS Payable Directly</strong>
                <span className="text-slate-400 text-[11px]">Use WPS Salary Payable instead of Accrued Salaries on PR posting.</span>
              </span>
            </label>
            <div className="flex flex-col justify-between gap-2 p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
              <div>
                <div className="text-[11px] font-semibold text-white">Default Annual Air-Ticket (Rules &amp; Rates)</div>
                <div className="text-xs font-mono text-cyan-300 mt-0.5">
                  {formatQAR(effectiveLeavePolicy.value.annualAirTicketAmountQAR)} / staff &bull; {effectiveLeavePolicy.value.leaveDaysSource}
                </div>
              </div>
              {onSelectSubModule && (
                <button
                  type="button"
                  onClick={() => onSelectSubModule('acc-rules')}
                  className="inline-flex items-center gap-1 self-start px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" />
                  Edit in Rules &amp; Rates
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {mappingFields.map(field => (
              <div key={field.key} className="p-3 rounded-xl bg-slate-900/50 border border-slate-800">
                <label className="block text-xs font-semibold text-white">{field.label}</label>
                <p className="text-[10px] text-slate-400 mb-1.5">{field.hint}</p>
                <select
                  disabled={!canPost}
                  value={String(draftMappings[field.key] || '')}
                  onChange={e => setDraftMappings(prev => ({ ...prev, [field.key]: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 disabled:opacity-60"
                >
                  {field.options.map(acc => (
                    <option key={acc.id} value={acc.id}>
                      {acc.code} — {acc.nameEn}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </LiquidCard>
      )}

      {/* MODAL: PAYROLL PREVIEW & POST */}
      {previewTarget && activePreview && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">Payroll Journal Preview — {activePreview.monthLabel}</h3>
                <p className="text-xs text-slate-400">
                  {activePreview.staffCount} staff • Gross {formatQAR(activePreview.totalGrossQAR)} • Loan Recoveries {formatQAR(activePreview.totalLoanRecoveriesQAR)} • Net {formatQAR(activePreview.totalNetPayableQAR)}
                </p>
              </div>
              <button type="button" onClick={() => setPreviewTarget(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {activePreview.warnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 space-y-1">
                {activePreview.warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                <div className="text-[10px] text-slate-400">Basic Salary</div>
                <div className="font-mono font-bold text-white">{formatQAR(activePreview.totalBasicQAR)}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                <div className="text-[10px] text-slate-400">Allowances (H/T/F/O)</div>
                <div className="font-mono font-bold text-white">
                  {formatQAR(roundQAR(activePreview.totalHousingQAR + activePreview.totalTransportQAR + activePreview.totalFoodQAR + activePreview.totalOtherAllowancesQAR))}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                <div className="text-[10px] text-slate-400">Overtime + Arrears</div>
                <div className="font-mono font-bold text-white">{formatQAR(roundQAR(activePreview.totalOvertimeQAR + activePreview.totalArrearsLeaveQAR))}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-950/70 border border-emerald-500/30">
                <div className="text-[10px] text-slate-400">Net Payable</div>
                <div className="font-mono font-bold text-emerald-300">{formatQAR(activePreview.totalNetPayableQAR)}</div>
              </div>
            </div>

            {activePreview.deptBreakdown.length > 0 && (
              <div>
                <div className="text-[11px] font-bold text-slate-400 uppercase mb-1.5">Department Summary</div>
                <div className="overflow-x-auto max-h-40 overflow-y-auto border border-slate-800 rounded-xl">
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-slate-950 text-slate-400">
                      <tr>
                        <th className="py-1.5 px-2.5">Department</th>
                        <th className="py-1.5 px-2 text-right">Staff</th>
                        <th className="py-1.5 px-2 text-right">Basic</th>
                        <th className="py-1.5 px-2 text-right">Allowances</th>
                        <th className="py-1.5 px-2 text-right">OT</th>
                        <th className="py-1.5 px-2 text-right">Loans</th>
                        <th className="py-1.5 px-2.5 text-right">Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {activePreview.deptBreakdown.map(d => (
                        <tr key={d.department}>
                          <td className="py-1 px-2.5 text-white">{d.department}</td>
                          <td className="py-1 px-2 text-right font-mono text-slate-300">{d.staffCount}</td>
                          <td className="py-1 px-2 text-right font-mono text-slate-300">{formatQAR(d.basicQAR)}</td>
                          <td className="py-1 px-2 text-right font-mono text-slate-300">{formatQAR(d.allowancesQAR)}</td>
                          <td className="py-1 px-2 text-right font-mono text-slate-300">{formatQAR(d.overtimeQAR)}</td>
                          <td className="py-1 px-2 text-right font-mono text-amber-300">{formatQAR(d.loanRecoveryQAR)}</td>
                          <td className="py-1 px-2.5 text-right font-mono text-emerald-300 font-semibold">{formatQAR(d.netPayableQAR)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div>
              <div className="text-[11px] font-bold text-slate-400 uppercase mb-1.5">Balanced PR Journal Lines ({activePreview.lines.length})</div>
              <div className="overflow-x-auto max-h-56 overflow-y-auto border border-slate-800 rounded-xl">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-slate-950 text-slate-400">
                    <tr>
                      <th className="py-1.5 px-2.5">Account</th>
                      <th className="py-1.5 px-2">Cost Centre</th>
                      <th className="py-1.5 px-2">Description</th>
                      <th className="py-1.5 px-2 text-right">Debit (QAR)</th>
                      <th className="py-1.5 px-2.5 text-right">Credit (QAR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {activePreview.lines.map((l, idx) => (
                      <tr key={idx}>
                        <td className="py-1 px-2.5 font-mono text-cyan-300 whitespace-nowrap">{l.accountCode} {l.accountName}</td>
                        <td className="py-1 px-2 text-slate-400">{l.costCentre || '—'}</td>
                        <td className="py-1 px-2 text-slate-200">{l.description}</td>
                        <td className="py-1 px-2 text-right font-mono text-white">{l.debitQAR > 0 ? formatQAR(l.debitQAR) : ''}</td>
                        <td className="py-1 px-2.5 text-right font-mono text-white">{l.creditQAR > 0 ? formatQAR(l.creditQAR) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-950 font-bold text-white border-t border-slate-700">
                    <tr>
                      <td colSpan={3} className="py-1.5 px-2.5 text-right">Totals ({activePreview.isBalanced ? 'Balanced' : 'Out of Balance'}):</td>
                      <td className="py-1.5 px-2 text-right font-mono">{formatQAR(activePreview.totalDebitQAR)}</td>
                      <td className="py-1.5 px-2.5 text-right font-mono">{formatQAR(activePreview.totalCreditQAR)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              {!prByMonth.has(previewTarget.monthKey) && canPost ? (
                <div className="flex items-center gap-2 text-xs">
                  <label className="text-slate-300">Posting Date:</label>
                  <input
                    type="date"
                    value={previewPostingDate}
                    onChange={e => setPreviewPostingDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-white"
                  />
                </div>
              ) : (
                <span className="text-xs text-emerald-300">
                  {prByMonth.has(previewTarget.monthKey) ? `Already posted as ${prByMonth.get(previewTarget.monthKey)?.journalDocNo}` : 'Read-only preview'}
                </span>
              )}
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setPreviewTarget(null)} className="px-3.5 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer">
                  Close
                </button>
                {!prByMonth.has(previewTarget.monthKey) && canPost && (
                  <button
                    type="button"
                    onClick={handleConfirmPostPayroll}
                    disabled={!activePreview.isBalanced || busyKey === `pr_${previewTarget.monthKey}` || openPeriods.length === 0}
                    className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {busyKey === `pr_${previewTarget.monthKey}` ? 'Posting...' : 'Confirm & Post PR Journal'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: RECORD SIF PAYMENT */}
      {sifTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h3 className="text-sm font-bold text-white">Record WPS / SIF Salary Payment</h3>
              <button type="button" onClick={() => setSifTarget(null)} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 flex justify-between">
              <span className="text-slate-400">{sifTarget.sourceLabel} ({sifTarget.journalDocNo})</span>
              <span className="font-mono font-bold text-emerald-300">{formatQAR(sifTarget.amountQAR)}</span>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Debit Liability Account</label>
              <select value={sifLiabId} onChange={e => setSifLiabId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                {liabilityAccounts.map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Credit Bank / WPS Clearing GL</label>
              <select value={sifBankId} onChange={e => setSifBankId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                {(bankCashAccounts.length > 0 ? bankCashAccounts : assetAccounts).map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-300 mb-1">Transfer Date</label>
                <input type="date" value={sifDate} onChange={e => setSifDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Amount (QAR)</label>
                <input type="number" step="0.01" min={0} value={sifAmount} onChange={e => setSifAmount(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">WPS SIF Filename / Bank Batch Ref *</label>
              <input type="text" value={sifRef} onChange={e => setSifRef(e.target.value)} placeholder="e.g. SIF_12345678_202610_01.csv" className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Notes</label>
              <input type="text" value={sifNotes} onChange={e => setSifNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setSifTarget(null)} className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 cursor-pointer">Cancel</button>
              <button type="button" onClick={handleConfirmSifPayment} disabled={busyKey === `pay_${sifTarget.sourceId}`} className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50">
                {busyKey === `pay_${sifTarget.sourceId}` ? 'Posting...' : 'Post Payment PV'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: POST PAID FINAL SETTLEMENT */}
      {fsTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h3 className="text-sm font-bold text-white">Post Final Settlement Release</h3>
              <button type="button" onClick={() => setFsTarget(null)} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
              <div className="font-bold text-white">{fsTarget.employeeName} ({fsTarget.empNo})</div>
              <div className="flex justify-between"><span className="text-slate-400">Dr EOSB Provision:</span><span className="font-mono text-cyan-300">{formatQAR(fsTarget.gratuityAmount)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Dr Leave Provision:</span><span className="font-mono text-white">{formatQAR(fsTarget.leaveEncashmentAmount)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Dr Pro-Rata &amp; Other Dues:</span><span className="font-mono text-white">{formatQAR(roundQAR((fsTarget.proratedSalaryAmount || 0) + (fsTarget.otherAdditions || 0)))}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Cr Staff Loans Recovery:</span><span className="font-mono text-amber-300">{formatQAR(fsTarget.pendingLoansDeduction)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Cr Other Deductions:</span><span className="font-mono text-slate-300">{formatQAR(fsTarget.otherDeductions)}</span></div>
              <div className="flex justify-between border-t border-slate-800 pt-1 font-bold"><span className="text-slate-300">Cr Net Payout:</span><span className="font-mono text-emerald-300">{formatQAR(fsTarget.netSettlementPayout)}</span></div>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Credit Bank / Cash / Payable GL</label>
              <select value={fsBankId} onChange={e => setFsBankId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                {postingAccounts.filter(a => a.type === 'Asset' || a.type === 'Liability').map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-300 mb-1">Posting Date</label>
                <input type="date" value={fsDate} onChange={e => setFsDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Reference</label>
                <input type="text" value={fsRef} onChange={e => setFsRef(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setFsTarget(null)} className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 cursor-pointer">Cancel</button>
              <button type="button" onClick={handleConfirmPostFs} disabled={busyKey === `fs_${fsTarget.id}`} className="px-4 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer disabled:opacity-50">
                {busyKey === `fs_${fsTarget.id}` ? 'Posting...' : 'Post Settlement PV'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: POST PAID LEAVE SALARY SETTLEMENT */}
      {lssTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h3 className="text-sm font-bold text-white">Post Leave Salary Settlement Release</h3>
              <button type="button" onClick={() => setLssTarget(null)} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
              <div className="font-bold text-white">{lssTarget.voucherNumber} — {lssTarget.employeeName} ({lssTarget.empNo})</div>
              <div className="flex justify-between"><span className="text-slate-400">Dr Leave &amp; Ticket Provision (2124):</span><span className="font-mono text-cyan-300">{formatQAR(roundQAR((lssTarget.leaveSalaryAmount || 0) + (lssTarget.ticketAllowanceQAR || 0)))}</span></div>
              {(lssTarget.otherAllowanceQAR || 0) > 0 && (
                <div className="flex justify-between"><span className="text-slate-400">Dr Other Allowance:</span><span className="font-mono text-white">{formatQAR(lssTarget.otherAllowanceQAR || 0)}</span></div>
              )}
              {(lssTarget.deductionsQAR || 0) > 0 && (
                <div className="flex justify-between"><span className="text-slate-400">Cr Deductions:</span><span className="font-mono text-slate-300">{formatQAR(lssTarget.deductionsQAR || 0)}</span></div>
              )}
              <div className="flex justify-between border-t border-slate-800 pt-1 font-bold"><span className="text-slate-300">Cr Net Payout ({lssTarget.paymentMethod}):</span><span className="font-mono text-emerald-300">{formatQAR(lssTarget.netPayableQAR)}</span></div>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Credit Bank / Cash / Payable GL</label>
              <select value={lssBankId} onChange={e => setLssBankId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                {postingAccounts.filter(a => a.type === 'Asset' || a.type === 'Liability').map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-300 mb-1">Posting Date</label>
                <input type="date" value={lssDate} onChange={e => setLssDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Reference</label>
                <input type="text" value={lssRef} onChange={e => setLssRef(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setLssTarget(null)} className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 cursor-pointer">Cancel</button>
              <button type="button" onClick={handleConfirmPostLss} disabled={busyKey === `lss_${lssTarget.id}`} className="px-4 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer disabled:opacity-50">
                {busyKey === `lss_${lssTarget.id}` ? 'Posting...' : 'Post Leave Release PV'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: POST STAFF LOAN DISBURSEMENT */}
      {loanTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h3 className="text-sm font-bold text-white">Post Staff Loan Disbursement</h3>
              <button type="button" onClick={() => setLoanTarget(null)} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
              <div className="font-bold text-white">{loanTarget.employeeName} ({loanTarget.empNo})</div>
              <div className="text-slate-400">{loanTarget.type} • {loanTarget.tenureMonths} months</div>
              <div className="flex justify-between pt-1 border-t border-slate-800 font-bold">
                <span className="text-slate-300">Dr {accountLabel(effectiveMappings.staffLoansAccountId)}:</span>
                <span className="font-mono text-emerald-300">{formatQAR(loanTarget.principalAmount)}</span>
              </div>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Credit Bank / Cash / Petty Cash GL</label>
              <select value={loanBankId} onChange={e => setLoanBankId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                {(bankCashAccounts.length > 0 ? bankCashAccounts : assetAccounts).map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-300 mb-1">Disbursement Date</label>
                <input type="date" value={loanDate} onChange={e => setLoanDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Reference</label>
                <input type="text" value={loanRef} onChange={e => setLoanRef(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setLoanTarget(null)} className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 cursor-pointer">Cancel</button>
              <button type="button" onClick={handleConfirmPostLoan} disabled={busyKey === `loan_${loanTarget.id}`} className="px-4 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer disabled:opacity-50">
                {busyKey === `loan_${loanTarget.id}` ? 'Posting...' : 'Post Loan PV'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: REGISTER PREPAID VISA/QID/MINISTRY FEE */}
      {showFeeModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h3 className="text-sm font-bold text-white">Register Prepaid Visa / QID / Ministry Fee</h3>
              <button type="button" onClick={() => setShowFeeModal(false)} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-300 mb-1">Category</label>
                <select value={feeCategory} onChange={e => setFeeCategory(e.target.value as 'Visa' | 'QID' | 'Ministry' | 'Medical' | 'Other')} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                  <option value="Visa">Visa</option>
                  <option value="QID">QID Renewal</option>
                  <option value="Ministry">Ministry / MOL / MOI</option>
                  <option value="Medical">Medical / Health Card</option>
                  <option value="Other">Other HR Fee</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Amortisation Months</label>
                <input type="number" min={1} max={60} value={feeMonths} onChange={e => setFeeMonths(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Description *</label>
              <input type="text" value={feeDesc} onChange={e => setFeeDesc(e.target.value)} placeholder="e.g. 2-year QID renewal batch" className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Employee (Optional)</label>
              <select value={feeEmpId} onChange={e => setFeeEmpId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                <option value="">Company / Batch Fee</option>
                {employees.slice().sort((a, b) => a.name.localeCompare(b.name)).map(e => (
                  <option key={e.id} value={e.id}>{e.name} ({e.empNo})</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-300 mb-1">Amount (QAR) *</label>
                <input type="number" min={0} step="0.01" value={feeAmount} onChange={e => setFeeAmount(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Receipt / Metrash Ref</label>
                <input type="text" value={feeRef} onChange={e => setFeeRef(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-300 mb-1">Payment Date</label>
                <input type="date" value={feeDate} onChange={e => setFeeDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white" />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Start Month</label>
                {renderMonthOptions(feeStartMonth, setFeeStartMonth)}
              </div>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Credit Bank / Cash / Petty Cash GL</label>
              <select value={feeBankId} onChange={e => setFeeBankId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                {(bankCashAccounts.length > 0 ? bankCashAccounts : assetAccounts).map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setShowFeeModal(false)} className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 cursor-pointer">Cancel</button>
              <button type="button" onClick={handleRegisterPrepaidFee} disabled={busyKey === 'register_fee'} className="px-4 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer disabled:opacity-50">
                {busyKey === 'register_fee' ? 'Posting...' : 'Register & Post PV'}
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
          onActionCompleted={async msg => {
            await syncAfterAction(msg);
          }}
        />
      )}
    </div>
  );
};
