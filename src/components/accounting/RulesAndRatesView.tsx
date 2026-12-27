import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Edit3,
  FileSpreadsheet,
  History,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { LiquidCard } from '../../design-system/LiquidCard';
import {
  AccActor,
  AccApprovalThresholdsRuleValue,
  AccAssetCategoryMapping,
  AccBookDepreciationRuleValue,
  AccBudgetSettings,
  AccCitRuleValue,
  AccDepreciationMethod,
  AccEclMatrixSettings,
  AccFilingDeadlinesRuleValue,
  AccFxRateRuleValue,
  AccLeaveDaysSource,
  AccLeaveTicketPolicySettings,
  AccLegalReserveRuleValue,
  AccLossCarryForwardRuleValue,
  AccPeriod,
  AccPillarTwoRuleValue,
  AccRateSettings,
  AccRatioBenchmarkSettings,
  AccRecordRetentionRuleValue,
  AccRuleCategory,
  AccRuleChange,
  AccRuleEntry,
  AccRuleType,
  AccSettings,
  AccTaxDepreciationRuleValue,
  AccVatCode,
  AccVatConfigRuleValue,
  AccVisaAmortisationSettings,
  AccWhtCategoryRuleValue,
  RULES_RESPONSIBILITY_BANNER,
  STATUTORY_DEFAULTS_PACK_LABEL,
  STATUTORY_DEFAULTS_PACK_VERSION,
  applyStatutoryDefaultsPackV1,
  buildRuleKey,
  computeUnreviewedStatutoryRules,
  confirmRuleReviewed,
  fetchAssetCategoryMappings,
  formatDDMMYYYY,
  getEffectiveRule,
  rejectStatutoryRuleChange,
  resetRuleToDefault,
  approveStatutoryRuleChange,
  submitRuleChange,
  updateRuleGovernanceConfig,
} from '../../services/accounting';
import type { PrintableReportDocument } from '../../services/accounting';
import { ApprovalWorkflowConfig, CompanyProfile } from '../../types';
import {
  exportAccountingReportToExcel,
  exportAccountingReportToPdf,
  resolveAccountingSignOffs,
} from '../../utils/accountingReportExports';
import { getQatarTodayISO } from '../../utils/qatarDateMoney';

interface RulesAndRatesViewProps {
  company?: CompanyProfile | null;
  rateSettings: AccRateSettings;
  ruleChanges: AccRuleChange[];
  legacySettings: AccSettings;
  periods: AccPeriod[];
  workflowConfigs: ApprovalWorkflowConfig[];
  actor: AccActor;
  canEdit: boolean;
  onRateSettingsUpdated: (next: AccRateSettings) => void;
  onRefresh: () => Promise<void>;
}

type RulesSubTab = 'statutory' | 'policy' | 'history' | 'locked';

const STATUTORY_ORDER: AccRuleType[] = [
  'CIT_RATE',
  'WHT_CATEGORY',
  'VAT_CONFIG',
  'PILLAR_TWO',
  'LEGAL_RESERVE',
  'TAX_DEPRECIATION',
  'LOSS_CARRY_FORWARD',
  'FILING_DEADLINES',
  'RECORD_RETENTION',
];

const POLICY_ORDER: AccRuleType[] = [
  'ECL_MATRIX',
  'BOOK_DEPRECIATION',
  'LEAVE_TICKET_ACCRUAL',
  'VISA_AMORTISATION',
  'APPROVAL_THRESHOLDS',
  'BUDGET_THRESHOLDS',
  'RATIO_BENCHMARKS',
  'FX_RATE',
];

const RULE_TYPE_SECTION_TITLE: Record<AccRuleType, string> = {
  CIT_RATE: 'Corporate Income Tax (CIT)',
  WHT_CATEGORY: 'Withholding Tax (WHT) Categories',
  VAT_CONFIG: 'Value Added Tax (VAT — Off by Default)',
  PILLAR_TWO: 'OECD Pillar Two Global Minimum Tax (Off by Default)',
  LEGAL_RESERVE: 'Statutory Legal Reserve (Commercial Companies Law)',
  TAX_DEPRECIATION: 'Tax Depreciation Allowances by Asset Category',
  LOSS_CARRY_FORWARD: 'Tax Loss Carry-Forward Limit',
  FILING_DEADLINES: 'Statutory Return & WPS Filing Deadlines',
  RECORD_RETENTION: 'Statutory Books & Records Retention',
  ECL_MATRIX: 'IFRS 9 Expected Credit Loss (ECL) Provision Matrix',
  BOOK_DEPRECIATION: 'Book Depreciation Policies by Asset Category',
  LEAVE_TICKET_ACCRUAL: 'Leave Salary & Annual Air Ticket Accrual Policy',
  VISA_AMORTISATION: 'Visa & QID Fee Amortisation Policy',
  APPROVAL_THRESHOLDS: 'Journal & Supplier Payment Approval Thresholds',
  BUDGET_THRESHOLDS: 'Budget Alert & Over-Budget Enforcement',
  RATIO_BENCHMARKS: 'Financial Ratio Target Benchmarks',
  FX_RATE: 'Foreign Exchange Reference Rates (per 1 FCY to QAR)',
};

function summarizeRuleValue(ruleType: AccRuleType | 'GOVERNANCE_POLICY', val: unknown): string {
  if (!val || typeof val !== 'object') return String(val ?? '—');
  const v = val as Record<string, any>;
  switch (ruleType) {
    case 'CIT_RATE':
      return `${v.ratePct ?? 10}% CIT (Foreign ${v.foreignOwnershipPct ?? 100}% / Qatari-GCC ${v.qatariGccOwnershipPct ?? 0}%)`;
    case 'WHT_CATEGORY':
      return `${v.code || ''}: ${v.ratePct ?? 0}% (${v.active === false ? 'Inactive' : 'Active'})`;
    case 'VAT_CONFIG':
      return `${v.enabled ? 'ENABLED' : 'OFF'} • Standard ${v.ratePct ?? 0}% • ${(Array.isArray(v.codes) ? v.codes.length : 0)} codes`;
    case 'PILLAR_TWO':
      return `${v.enabled ? 'ENABLED' : 'OFF'} • Min Rate ${v.minRatePct ?? 15}%`;
    case 'LEGAL_RESERVE':
      return `${v.legalReservePct ?? 10}% of Net Profit up to ${v.legalReserveCapPct ?? 50}% Share Capital`;
    case 'TAX_DEPRECIATION':
      return `${v.category || ''}: ${v.taxDeprRatePct ?? 0}% p.a.`;
    case 'LOSS_CARRY_FORWARD':
      return Number(v.maxYears) === 0 ? 'Unlimited years' : `${v.maxYears ?? 5} years`;
    case 'FILING_DEADLINES':
      return `CIT +${v.citFilingMonthsAfterYearEnd ?? 4}m • WHT day ${v.whtFilingDayOfNextMonth ?? 16} • WPS day ${v.wpsMonthlyDueDay ?? 7}`;
    case 'RECORD_RETENTION':
      return `${v.recordRetentionYears ?? 10} years minimum`;
    case 'ECL_MATRIX':
      return `Curr ${v.currentPct ?? 0.5}% | 1-30d ${v.days1to30Pct ?? 1}% | 31-60d ${v.days31to60Pct ?? 3}% | 61-90d ${v.days61to90Pct ?? 10}% | 91-120d ${v.days91to120Pct ?? 25}% | >120d ${v.over120Pct ?? 60}%`;
    case 'BOOK_DEPRECIATION':
      return `${v.method || 'StraightLine'} • ${v.usefulLifeMonths ?? 60}m (${v.annualDeprRatePct ?? 20}% p.a.)`;
    case 'LEAVE_TICKET_ACCRUAL':
      return `Air Ticket QAR ${Number(v.annualAirTicketAmountQAR ?? 0).toFixed(0)}/yr • Basis: ${v.leaveDaysSource || 'qatar-law-tenure'}${v.leaveDaysSource === 'employee-entitlement' ? ` (${v.customAnnualLeaveDays ?? 21}d)` : ''}`;
    case 'VISA_AMORTISATION':
      return `${v.enabled ? `Amortise over ${v.amortisationMonths ?? v.defaultMonths ?? 12} months` : 'Immediate Expense'}`;
    case 'APPROVAL_THRESHOLDS':
      return `Auto <= ${v.autoPostLimitQAR ?? 0} | Checker > ${v.financeCheckerAboveQAR ?? 0} | GM > ${v.gmApprovalAboveQAR ?? 25000} | Dual > ${v.dualSignOffAboveQAR ?? 100000} | AP Pay > ${v.supplierPaymentApprovalAboveQAR ?? 10000}`;
    case 'BUDGET_THRESHOLDS':
      return `Warn ${v.warningThresholdPct ?? 80}% • Critical ${v.criticalThresholdPct ?? 100}% • PO Commit: ${v.includePoCommitmentsInAlerts !== false ? 'Yes' : 'No'}`;
    case 'RATIO_BENCHMARKS':
      return `CR ${v.currentRatioRange || '—'} • QR ${v.quickRatioMin || '—'} • DSO ${v.dsoMaxDays || '—'} • Debt/Assets <= ${v.debtToAssetsMaxPct ?? 65}%`;
    case 'FX_RATE':
      return `1 ${v.currency || ''} = ${Number(v.rateToQAR ?? 1).toFixed(4)} QAR`;
    case 'GOVERNANCE_POLICY':
      return `2nd Approval: ${v.requireStatutorySecondApproval ? 'ON' : 'OFF'} • Review Reminder: ${v.reviewReminderMonths ?? 12} months`;
    default:
      return JSON.stringify(val);
  }
}

export const RulesAndRatesView: React.FC<RulesAndRatesViewProps> = ({
  company,
  rateSettings,
  ruleChanges,
  legacySettings,
  periods,
  workflowConfigs,
  actor,
  canEdit,
  onRateSettingsUpdated,
  onRefresh,
}) => {
  const todayISO = getQatarTodayISO();

  const [subTab, setSubTab] = useState<RulesSubTab>('statutory');
  const [asOfDate, setAsOfDate] = useState<string>(todayISO);
  const [categoryMappings, setCategoryMappings] = useState<AccAssetCategoryMapping[]>([]);
  const [expandedHistoryRuleKey, setExpandedHistoryRuleKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ tone: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  // History filters
  const [historyCategoryFilter, setHistoryCategoryFilter] = useState<'all' | AccRuleCategory>('all');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | AccRuleChange['status']>('all');
  const [historySearch, setHistorySearch] = useState<string>('');

  // Modal state: Edit / Add Rule
  const [editModal, setEditModal] = useState<{
    mode: 'edit' | 'create-wht' | 'create-fx' | 'create-tax-depr' | 'create-book-depr';
    entry?: AccRuleEntry<unknown>;
    ruleType: AccRuleType;
    code: string;
    label: string;
    category: AccRuleCategory;
    draftValue: any;
    effectiveFrom: string;
    reason: string;
    reference: string;
  } | null>(null);

  // Modal state: Reset to Default
  const [resetModal, setResetModal] = useState<{
    entry: AccRuleEntry<unknown>;
    effectiveFrom: string;
    reason: string;
    reference: string;
  } | null>(null);

  // Modal state: Confirm Annual Review
  const [reviewModal, setReviewModal] = useState<{
    entry: AccRuleEntry<unknown>;
    reviewerNote: string;
  } | null>(null);

  // Modal state: Governance toggle / Reminder months
  const [governanceModal, setGovernanceModal] = useState<{
    requireStatutorySecondApproval: boolean;
    reviewReminderMonths: number;
    reason: string;
  } | null>(null);

  // Modal state: Statutory defaults pack v1
  const [packModal, setPackModal] = useState<{
    effectiveFrom: string;
    reference: string;
  } | null>(null);

  // Modal state: Approve / Reject statutory proposal
  const [decisionModal, setDecisionModal] = useState<{
    action: 'approve' | 'reject';
    change: AccRuleChange;
    note: string;
  } | null>(null);

  useEffect(() => {
    fetchAssetCategoryMappings()
      .then(setCategoryMappings)
      .catch(() => setCategoryMappings([]));
  }, [rateSettings.updatedAt]);

  const unreviewedAlerts = useMemo(
    () => computeUnreviewedStatutoryRules(rateSettings, todayISO),
    [rateSettings, todayISO]
  );
  const unreviewedMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeUnreviewedStatutoryRules>[number]>();
    unreviewedAlerts.forEach(a => map.set(a.ruleKey, a));
    return map;
  }, [unreviewedAlerts]);

  const pendingChanges = useMemo(
    () => ruleChanges.filter(c => c.status === 'Pending'),
    [ruleChanges]
  );

  const groupedEntries = useMemo(() => {
    const allEntries = Object.values(rateSettings.rules || {});
    const byType = new Map<AccRuleType, AccRuleEntry<unknown>[]>();
    allEntries.forEach(entry => {
      const list = byType.get(entry.ruleType) || [];
      list.push(entry);
      byType.set(entry.ruleType, list);
    });
    byType.forEach(list => list.sort((a, b) => a.code.localeCompare(b.code)));
    return byType;
  }, [rateSettings.rules]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return ruleChanges.filter(c => {
      if (historyCategoryFilter !== 'all' && c.category !== historyCategoryFilter) return false;
      if (historyStatusFilter !== 'all' && c.status !== historyStatusFilter) return false;
      if (!q) return true;
      const hay = `${c.label} ${c.code} ${c.ruleKey} ${c.proposerName} ${c.approverName || ''} ${c.reason || ''} ${c.reference || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [ruleChanges, historyCategoryFilter, historyStatusFilter, historySearch]);

  const openEditModal = (entry: AccRuleEntry<unknown>) => {
    const resolved = getEffectiveRule(rateSettings, entry.ruleType, entry.code, asOfDate, legacySettings);
    const baseVal = JSON.parse(JSON.stringify(resolved?.value ?? entry.defaultValue));
    setEditModal({
      mode: 'edit',
      entry,
      ruleType: entry.ruleType,
      code: entry.code,
      label: entry.label,
      category: entry.category,
      draftValue: baseVal,
      effectiveFrom: todayISO,
      reason: '',
      reference: '',
    });
    setStatusMessage(null);
  };

  const openCreateWhtModal = () => {
    setEditModal({
      mode: 'create-wht',
      ruleType: 'WHT_CATEGORY',
      code: '',
      label: '',
      category: 'statutory',
      draftValue: { code: '', label: '', ratePct: 5, active: true, notes: '' } as AccWhtCategoryRuleValue,
      effectiveFrom: todayISO,
      reason: '',
      reference: '',
    });
    setStatusMessage(null);
  };

  const openCreateFxModal = () => {
    setEditModal({
      mode: 'create-fx',
      ruleType: 'FX_RATE',
      code: '',
      label: 'FX Rate to QAR',
      category: 'policy',
      draftValue: { currency: '', rateToQAR: 1 } as AccFxRateRuleValue,
      effectiveFrom: todayISO,
      reason: '',
      reference: '',
    });
    setStatusMessage(null);
  };

  const handleSaveEditModal = async () => {
    if (!editModal) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      let targetCode = editModal.code;
      let targetLabel = editModal.label;
      let payload = editModal.draftValue;

      if (editModal.mode === 'create-wht') {
        targetCode = String(payload.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
        targetLabel = String(payload.label || '').trim() || `WHT — ${targetCode}`;
        if (!targetCode) throw new Error('Enter a WHT category code (e.g. NR_CONSULTING).');
        if (rateSettings.rules[buildRuleKey('WHT_CATEGORY', targetCode)]) {
          throw new Error(`WHT category "${targetCode}" already exists. Edit the existing rule instead.`);
        }
        payload = { ...payload, code: targetCode, label: targetLabel };
      } else if (editModal.mode === 'create-fx') {
        targetCode = String(payload.currency || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
        if (targetCode.length !== 3) throw new Error('Currency must be a 3-letter ISO code (e.g. EUR, SAR).');
        if (targetCode === 'QAR') throw new Error('Base currency QAR is locked at 1.0000.');
        if (rateSettings.rules[buildRuleKey('FX_RATE', targetCode)]) {
          throw new Error(`FX rate for ${targetCode} already exists. Edit the existing currency card instead.`);
        }
        targetLabel = `FX Rate ${targetCode} -> QAR`;
        payload = { currency: targetCode, rateToQAR: Number(payload.rateToQAR) };
      }

      const res = await submitRuleChange({
        rateSettings,
        legacySettings,
        categoryMappings,
        periods,
        ruleType: editModal.ruleType,
        code: targetCode,
        label: targetLabel,
        category: editModal.category,
        proposedValue: payload,
        effectiveFrom: editModal.effectiveFrom,
        reason: editModal.reason,
        reference: editModal.reference,
        actionKind: editModal.mode === 'edit' ? 'Edit' : 'Create',
        actor,
      });

      onRateSettingsUpdated(res.rateSettings);
      setEditModal(null);
      setStatusMessage({
        tone: res.pendingApproval ? 'warning' : 'success',
        text: res.pendingApproval
          ? `Statutory proposal "${targetLabel}" submitted for 2nd-person approval (effective ${formatDDMMYYYY(editModal.effectiveFrom)}).`
          : `Rule "${targetLabel}" updated and applied effective ${formatDDMMYYYY(editModal.effectiveFrom)}.`,
      });
      await onRefresh();
    } catch (err: any) {
      setStatusMessage({ tone: 'error', text: err?.message || 'Unable to save rule change.' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = async () => {
    if (!resetModal) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await resetRuleToDefault({
        rateSettings,
        legacySettings,
        categoryMappings,
        periods,
        ruleKey: resetModal.entry.ruleKey,
        effectiveFrom: resetModal.effectiveFrom,
        reason: resetModal.reason,
        reference: resetModal.reference,
        actor,
      });
      onRateSettingsUpdated(res.rateSettings);
      setResetModal(null);
      setStatusMessage({
        tone: res.pendingApproval ? 'warning' : 'success',
        text: res.pendingApproval
          ? `Reset to default for "${resetModal.entry.label}" queued for 2nd-person approval.`
          : `"${resetModal.entry.label}" reset to default effective ${formatDDMMYYYY(resetModal.effectiveFrom)}.`,
      });
      await onRefresh();
    } catch (err: any) {
      setStatusMessage({ tone: 'error', text: err?.message || 'Failed to reset rule to default.' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReview = async () => {
    if (!reviewModal) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const updated = await confirmRuleReviewed({
        rateSettings,
        legacySettings,
        categoryMappings,
        ruleKey: reviewModal.entry.ruleKey,
        reviewerNote: reviewModal.reviewerNote,
        actor,
      });
      onRateSettingsUpdated(updated);
      setReviewModal(null);
      setStatusMessage({
        tone: 'success',
        text: `Annual review confirmed for "${reviewModal.entry.label}" on ${formatDDMMYYYY(todayISO)}.`,
      });
      await onRefresh();
    } catch (err: any) {
      setStatusMessage({ tone: 'error', text: err?.message || 'Unable to confirm rule review.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveGovernance = async () => {
    if (!governanceModal) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await updateRuleGovernanceConfig({
        rateSettings,
        legacySettings,
        categoryMappings,
        requireStatutorySecondApproval: governanceModal.requireStatutorySecondApproval,
        reviewReminderMonths: governanceModal.reviewReminderMonths,
        reason: governanceModal.reason,
        actor,
      });
      onRateSettingsUpdated(res.rateSettings);
      setGovernanceModal(null);
      setStatusMessage({
        tone: 'success',
        text: `Governance updated: Second approval for statutory changes is now ${res.rateSettings.requireStatutorySecondApproval ? 'ON' : 'OFF'}; review reminder every ${res.rateSettings.reviewReminderMonths} months.`,
      });
      await onRefresh();
    } catch (err: any) {
      setStatusMessage({ tone: 'error', text: err?.message || 'Failed to update governance settings.' });
    } finally {
      setBusy(false);
    }
  };

  const handleApplyDefaultsPack = async () => {
    if (!packModal) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await applyStatutoryDefaultsPackV1({
        rateSettings,
        legacySettings,
        categoryMappings,
        periods,
        effectiveFrom: packModal.effectiveFrom,
        reference: packModal.reference,
        actor,
      });
      onRateSettingsUpdated(res.rateSettings);
      setPackModal(null);
      if (res.appliedCount === 0 && res.queuedCount === 0) {
        setStatusMessage({
          tone: 'success',
          text: `All statutory rules already match ${STATUTORY_DEFAULTS_PACK_VERSION} as of ${formatDDMMYYYY(packModal.effectiveFrom)}.`,
        });
      } else if (res.queuedCount > 0) {
        setStatusMessage({
          tone: 'warning',
          text: `${res.queuedCount} statutory updates from ${STATUTORY_DEFAULTS_PACK_VERSION} queued for 2nd-person approval.`,
        });
      } else {
        setStatusMessage({
          tone: 'success',
          text: `${res.appliedCount} statutory rules updated to ${STATUTORY_DEFAULTS_PACK_VERSION} effective ${formatDDMMYYYY(packModal.effectiveFrom)}.`,
        });
      }
      await onRefresh();
    } catch (err: any) {
      setStatusMessage({ tone: 'error', text: err?.message || 'Failed to apply defaults pack.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async () => {
    if (!decisionModal) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      if (decisionModal.action === 'approve') {
        const res = await approveStatutoryRuleChange({
          change: decisionModal.change,
          rateSettings,
          legacySettings,
          categoryMappings,
          periods,
          decisionNote: decisionModal.note,
          actor,
        });
        onRateSettingsUpdated(res.rateSettings);
        setStatusMessage({
          tone: 'success',
          text: `Approved statutory rule "${decisionModal.change.label}" effective ${formatDDMMYYYY(decisionModal.change.effectiveFrom)}.`,
        });
      } else {
        await rejectStatutoryRuleChange({
          change: decisionModal.change,
          decisionNote: decisionModal.note,
          actor,
        });
        setStatusMessage({
          tone: 'warning',
          text: `Rejected statutory proposal "${decisionModal.change.label}".`,
        });
      }
      setDecisionModal(null);
      await onRefresh();
    } catch (err: any) {
      setStatusMessage({ tone: 'error', text: err?.message || 'Approval decision failed.' });
    } finally {
      setBusy(false);
    }
  };

  const buildHistoryPrintableDoc = useCallback((): PrintableReportDocument => {
    return {
      reportId: 'rules_rates_change_history',
      titleEn: 'Accounting Rules & Rates — Change History & Governance Log',
      titleAr: 'سجل تعديلات القواعد والنسب المحاسبية',
      subtitle: `${STATUTORY_DEFAULTS_PACK_VERSION} (${STATUTORY_DEFAULTS_PACK_LABEL})`,
      periodLabel: `Generated ${formatDDMMYYYY(todayISO)}`,
      filterSummary: `Category: ${historyCategoryFilter} • Status: ${historyStatusFilter}${historySearch.trim() ? ` • Search: ${historySearch.trim()}` : ''}`,
      columns: [
        { key: 'requestedAt', label: 'Requested', align: 'left', format: 'text' },
        { key: 'category', label: 'Group', align: 'left', format: 'text' },
        { key: 'ruleLabel', label: 'Rule / Code', align: 'left', format: 'text' },
        { key: 'actionKind', label: 'Action', align: 'left', format: 'text' },
        { key: 'effectiveFrom', label: 'Effective From', align: 'left', format: 'text' },
        { key: 'previousSummary', label: 'Previous Value', align: 'left', format: 'text' },
        { key: 'proposedSummary', label: 'Proposed Value', align: 'left', format: 'text' },
        { key: 'status', label: 'Status', align: 'left', format: 'text' },
        { key: 'makerChecker', label: 'Proposer / Approver', align: 'left', format: 'text' },
        { key: 'refReason', label: 'Reference / Reason', align: 'left', format: 'text' },
      ],
      rows: filteredHistory.map(chg => ({
        id: chg.id,
        rowType: 'item',
        cells: {
          requestedAt: formatDDMMYYYY(chg.requestedAt.slice(0, 10)),
          category: chg.category === 'statutory' ? 'Government / Statutory' : 'Company Policy',
          ruleLabel: `${chg.label} (${chg.code})`,
          actionKind: chg.actionKind,
          effectiveFrom: formatDDMMYYYY(chg.effectiveFrom),
          previousSummary: summarizeRuleValue(chg.ruleType, chg.previousValue),
          proposedSummary: summarizeRuleValue(chg.ruleType, chg.proposedValue),
          status: chg.status,
          makerChecker: chg.approverName
            ? `${chg.proposerName} -> ${chg.approverName}`
            : chg.proposerName,
          refReason: [chg.reference, chg.reason, chg.decisionNote].filter(Boolean).join(' | ') || '—',
        },
      })),
      notes: [
        RULES_RESPONSIBILITY_BANNER,
        `Second approval for statutory changes: ${rateSettings.requireStatutorySecondApproval ? 'ENABLED' : 'OFF'} • Annual review reminder: ${rateSettings.reviewReminderMonths} months.`,
      ],
      generatedAtISO: new Date().toISOString(),
    };
  }, [
    filteredHistory,
    historyCategoryFilter,
    historySearch,
    historyStatusFilter,
    rateSettings.requireStatutorySecondApproval,
    rateSettings.reviewReminderMonths,
    todayISO,
  ]);

  const handleExportHistory = async (fmt: 'excel' | 'pdf') => {
    setBusy(true);
    try {
      const doc = buildHistoryPrintableDoc();
      const signoffs = resolveAccountingSignOffs({
        actor,
        settings: legacySettings,
        workflowConfigs,
      });
      if (fmt === 'excel') {
        await exportAccountingReportToExcel({ doc, company, signoffs });
      } else {
        await exportAccountingReportToPdf({ doc, company, signoffs });
      }
    } catch (err: any) {
      setStatusMessage({ tone: 'error', text: err?.message || `Failed to export ${fmt.toUpperCase()}.` });
    } finally {
      setBusy(false);
    }
  };

  const renderRuleCard = (entry: AccRuleEntry<unknown>) => {
    const resolved = getEffectiveRule(rateSettings, entry.ruleType, entry.code, asOfDate, legacySettings);
    const effectiveVal = resolved?.value ?? entry.defaultValue;
    const effectiveFrom = resolved?.effectiveFrom ?? entry.versions[0]?.effectiveFrom ?? '2019-01-01';
    const overdueAlert = entry.category === 'statutory' ? unreviewedMap.get(entry.ruleKey) : undefined;
    const isExpanded = expandedHistoryRuleKey === entry.ruleKey;
    const sortedVersions = [...(entry.versions || [])].sort((a, b) =>
      b.effectiveFrom.localeCompare(a.effectiveFrom) || b.changedAt.localeCompare(a.changedAt)
    );

    return (
      <div
        key={entry.ruleKey}
        className="p-4 rounded-2xl bg-slate-900/65 border border-slate-800 hover:border-slate-700 transition-colors space-y-3"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-white">{entry.label}</span>
              <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300">
                {entry.code}
              </span>
              {resolved?.isDefault ? (
                <span className="px-2 py-0.5 rounded-md bg-slate-800/80 border border-slate-700 text-[10px] font-semibold text-slate-400">
                  Default Baseline
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-bold text-cyan-300">
                  Customised
                </span>
              )}
              {entry.category === 'statutory' && (
                overdueAlert ? (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-[10px] font-bold text-amber-300 inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {overdueAlert.monthsSinceReview === null
                      ? 'Annual Review Due'
                      : `Review Overdue (${overdueAlert.monthsSinceReview}m)`}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-semibold text-emerald-300 inline-flex items-center gap-1">
                    <CalendarCheck className="w-3 h-3" />
                    Reviewed {entry.reviewedOn ? formatDDMMYYYY(entry.reviewedOn) : ''}
                  </span>
                )
              )}
            </div>

            <div className="text-xs font-semibold text-cyan-300 font-mono">
              Effective ({formatDDMMYYYY(asOfDate)}): {summarizeRuleValue(entry.ruleType, effectiveVal)}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
              <span>Effective From: <strong className="text-slate-200">{formatDDMMYYYY(effectiveFrom)}</strong></span>
              <span>Default: <span className="text-slate-300">{summarizeRuleValue(entry.ruleType, entry.defaultValue)}</span></span>
              {entry.lastChangedBy && (
                <span>
                  Last Changed: <span className="text-slate-300">{entry.lastChangedBy}</span>
                  {entry.lastChangedAt ? ` (${formatDDMMYYYY(entry.lastChangedAt.slice(0, 10))})` : ''}
                </span>
              )}
              {entry.lastReference && (
                <span>Ref: <span className="text-amber-300">{entry.lastReference}</span></span>
              )}
              {entry.lastReason && (
                <span>Reason: <span className="text-slate-300">{entry.lastReason}</span></span>
              )}
            </div>
            {entry.reviewedBy && entry.reviewedOn && (
              <div className="text-[11px] text-emerald-300/85">
                Last reviewed by <strong>{entry.reviewedBy}</strong> on {formatDDMMYYYY(entry.reviewedOn)}
                {entry.reviewerNote ? ` — "${entry.reviewerNote}"` : ''}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setExpandedHistoryRuleKey(isExpanded ? null : entry.ruleKey)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>Versions ({sortedVersions.length})</span>
            </button>

            {canEdit && entry.category === 'statutory' && (
              <button
                type="button"
                onClick={() => setReviewModal({ entry, reviewerNote: '' })}
                className="px-2.5 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 text-[11px] font-bold text-emerald-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <CalendarCheck className="w-3.5 h-3.5" />
                <span>Confirm Reviewed</span>
              </button>
            )}

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => openEditModal(entry)}
                  className="px-2.5 py-1.5 rounded-xl bg-cyan-600/25 hover:bg-cyan-600/35 border border-cyan-500/40 text-[11px] font-bold text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setResetModal({
                      entry,
                      effectiveFrom: todayISO,
                      reason: `Reset ${entry.label} to ${STATUTORY_DEFAULTS_PACK_VERSION}`,
                      reference: entry.category === 'statutory' ? `${STATUTORY_DEFAULTS_PACK_VERSION} reset` : '',
                    })
                  }
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                  title="Reset to Default"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </>
            )}
          </div>
        </div>

        {isExpanded && (
          <div className="pt-3 border-t border-slate-800 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Effective-Dated Version Timeline (never overwrites prior closed-period history)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-1.5 pr-3">Effective From</th>
                    <th className="py-1.5 pr-3">Value</th>
                    <th className="py-1.5 pr-3">Changed By</th>
                    <th className="py-1.5 pr-3">Approved By</th>
                    <th className="py-1.5">Reference / Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {sortedVersions.map(ver => (
                    <tr key={ver.versionId} className="text-slate-200">
                      <td className="py-1.5 pr-3 font-mono font-bold text-cyan-300">
                        {formatDDMMYYYY(ver.effectiveFrom)}
                      </td>
                      <td className="py-1.5 pr-3 font-mono">{summarizeRuleValue(entry.ruleType, ver.value)}</td>
                      <td className="py-1.5 pr-3">
                        {ver.changedByName} <span className="text-slate-500">({formatDDMMYYYY(ver.changedAt.slice(0, 10))})</span>
                      </td>
                      <td className="py-1.5 pr-3">{ver.approvedByName || 'Direct / Seed'}</td>
                      <td className="py-1.5 text-slate-400">
                        {[ver.reference, ver.reason, ver.sourcePack].filter(Boolean).join(' • ') || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderGroupList = (order: AccRuleType[], group: AccRuleCategory) => {
    return (
      <div className="space-y-4">
        {order.map(rt => {
          const items = groupedEntries.get(rt) || [];
          return (
            <LiquidCard key={rt} variant="glass" padding="md">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        group === 'statutory' ? 'bg-amber-400' : 'bg-cyan-400'
                      }`}
                    />
                    <span>{RULE_TYPE_SECTION_TITLE[rt]}</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {group === 'statutory'
                      ? 'Government / Statutory rule — law/GTA circular reference required; prior closed periods remain preserved.'
                      : 'Company policy matrix — business reason required; applied to open/future transactions from effective date.'}
                  </p>
                </div>

                {canEdit && rt === 'WHT_CATEGORY' && (
                  <button
                    type="button"
                    onClick={openCreateWhtModal}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-xs font-bold text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add WHT Category</span>
                  </button>
                )}

                {canEdit && rt === 'FX_RATE' && (
                  <button
                    type="button"
                    onClick={openCreateFxModal}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-xs font-bold text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Currency</span>
                  </button>
                )}
              </div>

              {items.length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-800 text-xs text-slate-400">
                  No rule entries registered for this section yet.
                </div>
              ) : (
                <div className="space-y-2.5">{items.map(renderRuleCard)}</div>
              )}
            </LiquidCard>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Mandatory Responsibility Banner */}
      <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/45 text-amber-100 flex items-start gap-3 shadow-lg">
        <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="text-sm font-bold text-amber-200">{RULES_RESPONSIBILITY_BANNER}</div>
          <p className="text-xs text-amber-100/85">
            Every rate change is effective-dated and never alters posted journals or closed periods retroactively. Statutory changes retain full proposer/approver and legal reference traceability.
          </p>
        </div>
      </div>

      {!canEdit && (
        <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-700 text-xs text-slate-300 flex items-center gap-2">
          <Lock className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Read-only access ({actor.role}). You may inspect all effective rates, version histories, and audit trails; edits and statutory approvals require Super Admin, Admin, or Finance/Payroll Officer privileges.
          </span>
        </div>
      )}

      {statusMessage && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            statusMessage.tone === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
              : statusMessage.tone === 'warning'
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                : 'bg-rose-500/15 border-rose-500/35 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMessage.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Governance Header Bar */}
      <LiquidCard variant="glass" padding="md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1 min-w-[280px]">
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
              <div className="text-[11px] text-slate-400">Pending 2nd Approval</div>
              <div className="text-lg font-black text-amber-300 font-mono mt-0.5">
                {pendingChanges.length}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
              <div className="text-[11px] text-slate-400">Annual Review Due</div>
              <div className={`text-lg font-black font-mono mt-0.5 ${unreviewedAlerts.length > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
                {unreviewedAlerts.length}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
              <div className="text-[11px] text-slate-400">Review Reminder</div>
              <div className="text-lg font-black text-cyan-300 font-mono mt-0.5">
                {rateSettings.reviewReminderMonths} mo
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
              <div className="text-[11px] text-slate-400">Statutory 2nd Approval</div>
              <div className={`text-lg font-black font-mono mt-0.5 ${rateSettings.requireStatutorySecondApproval ? 'text-emerald-300' : 'text-amber-300'}`}>
                {rateSettings.requireStatutorySecondApproval ? 'ON' : 'OFF'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-xs text-slate-300 bg-slate-900/80 border border-slate-800 px-3 py-1.5 rounded-xl">
              <span>Preview As-Of:</span>
              <input
                type="date"
                value={asOfDate}
                onChange={e => setAsOfDate(e.target.value || todayISO)}
                className="bg-transparent text-cyan-300 font-mono focus:outline-none"
              />
            </label>

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setGovernanceModal({
                      requireStatutorySecondApproval: rateSettings.requireStatutorySecondApproval,
                      reviewReminderMonths: rateSettings.reviewReminderMonths,
                      reason: '',
                    })
                  }
                  className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4 text-cyan-400" />
                  <span>Require second approval for statutory (Government) changes: {rateSettings.requireStatutorySecondApproval ? 'ON' : 'OFF'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPackModal({
                      effectiveFrom: todayISO,
                      reference: `${STATUTORY_DEFAULTS_PACK_VERSION} — confirmed with accountant/GTA`,
                    })
                  }
                  className="px-3 py-2 rounded-xl bg-amber-600/25 hover:bg-amber-600/35 border border-amber-500/40 text-xs font-bold text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  <span>{STATUTORY_DEFAULTS_PACK_VERSION} ({STATUTORY_DEFAULTS_PACK_LABEL})</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onRefresh}
              disabled={busy}
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t border-slate-800">
          <button
            type="button"
            onClick={() => setSubTab('statutory')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'statutory'
                ? 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:text-white'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Group A — Government / Statutory</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('policy')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'policy'
                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Group B — Company Policy</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'history'
                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40'
                : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>
              Approvals &amp; History ({ruleChanges.length})
              {pendingChanges.length > 0 ? ` • ${pendingChanges.length} Pending` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('locked')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'locked'
                ? 'bg-purple-500/20 text-purple-200 border-purple-500/40'
                : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:text-white'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Locked Governance Controls</span>
          </button>
        </div>
      </LiquidCard>

      {/* Main Content */}
      {subTab === 'statutory' && renderGroupList(STATUTORY_ORDER, 'statutory')}

      {subTab === 'policy' && renderGroupList(POLICY_ORDER, 'policy')}

      {subTab === 'history' && (
        <div className="space-y-4">
          {/* Pending Statutory Approvals */}
          <LiquidCard variant="glass" padding="md">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-400" />
                  <span>Pending Statutory Approval Queue ({pendingChanges.length})</span>
                </h3>
                <p className="text-[11px] text-slate-400">
                  Requires an authorised second user (self-approval blocked on both client and Firestore rules).
                </p>
              </div>
            </div>

            {pendingChanges.length === 0 ? (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>No pending statutory rate proposals waiting for approval.</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingChanges.map(chg => {
                  const isSelfProposer = actor.userId === chg.proposerId;
                  return (
                    <div
                      key={chg.id}
                      className="p-3.5 rounded-xl bg-slate-900/75 border border-amber-500/35 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-white">{chg.label}</span>
                          <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/35 text-[10px] font-bold">
                            Pending 2nd Approval
                          </span>
                          <span className="text-[11px] font-mono text-cyan-300">
                            Effective {formatDDMMYYYY(chg.effectiveFrom)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300 font-mono">
                          <span className="text-slate-400">Current:</span> {summarizeRuleValue(chg.ruleType, chg.previousValue)}{' '}
                          <span className="text-amber-300">→ Proposed:</span> {summarizeRuleValue(chg.ruleType, chg.proposedValue)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Proposed by <strong className="text-slate-200">{chg.proposerName}</strong> ({chg.proposerRole}) on{' '}
                          {formatDDMMYYYY(chg.requestedAt.slice(0, 10))}
                          {chg.reference ? ` • Ref: ${chg.reference}` : ''}
                          {chg.reason ? ` • Reason: ${chg.reason}` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!canEdit ? (
                          <span className="text-[11px] text-slate-400 italic">View-only role</span>
                        ) : isSelfProposer ? (
                          <span className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-[11px] font-semibold text-amber-200">
                            Proposed by you — 2nd reviewer required (self-approval blocked)
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => setDecisionModal({ action: 'approve', change: chg, note: '' })}
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDecisionModal({ action: 'reject', change: chg, note: '' })}
                              className="px-3 py-1.5 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </LiquidCard>

          {/* Immutable Change History */}
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-cyan-400" />
                  <span>Immutable Rule Change History ({filteredHistory.length})</span>
                </h3>
                <p className="text-[11px] text-slate-400">
                  Permanent audit trail stored in Firestore acc_rule_changes (delete blocked).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportHistory('excel')}
                  disabled={busy || filteredHistory.length === 0}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 text-xs font-bold text-emerald-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Export Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportHistory('pdf')}
                  disabled={busy || filteredHistory.length === 0}
                  className="px-3 py-1.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/35 text-xs font-bold text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export PDF</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3">
              <select
                value={historyCategoryFilter}
                onChange={e => setHistoryCategoryFilter(e.target.value as 'all' | AccRuleCategory)}
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
              >
                <option value="all">All Rule Groups</option>
                <option value="statutory">Government / Statutory</option>
                <option value="policy">Company Policy</option>
              </select>

              <select
                value={historyStatusFilter}
                onChange={e => setHistoryStatusFilter(e.target.value as 'all' | AccRuleChange['status'])}
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
              >
                <option value="all">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Applied">Applied</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
              </select>

              <input
                type="text"
                value={historySearch}
                onChange={e => setHistorySearch(e.target.value)}
                placeholder="Search rule, user, reference..."
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 text-[11px]">
                    <th className="py-2 pr-3">Requested</th>
                    <th className="py-2 pr-3">Rule</th>
                    <th className="py-2 pr-3">Effective From</th>
                    <th className="py-2 pr-3">Previous -&gt; Proposed</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Proposer / Reviewer</th>
                    <th className="py-2">Reference &amp; Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredHistory.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-500">
                        No rule changes match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredHistory.map(chg => (
                      <tr key={chg.id} className="hover:bg-slate-900/40">
                        <td className="py-2.5 pr-3 whitespace-nowrap font-mono text-slate-300">
                          {formatDDMMYYYY(chg.requestedAt.slice(0, 10))}
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-white">{chg.label}</div>
                          <div className="text-[10px] text-slate-400">
                            {chg.category === 'statutory' ? 'Statutory' : 'Policy'} • {chg.code} • {chg.actionKind}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap font-mono text-cyan-300">
                          {formatDDMMYYYY(chg.effectiveFrom)}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-300 max-w-xs">
                          <div className="text-slate-400 truncate">From: {summarizeRuleValue(chg.ruleType, chg.previousValue)}</div>
                          <div className="text-cyan-200 truncate">To: {summarizeRuleValue(chg.ruleType, chg.proposedValue)}</div>
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                              chg.status === 'Approved' || chg.status === 'Applied'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : chg.status === 'Pending'
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                  : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                            }`}
                          >
                            {chg.status}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-[11px] text-slate-300">
                          <div>{chg.proposerName}</div>
                          {chg.approverName && (
                            <div className="text-emerald-300">Checker: {chg.approverName}</div>
                          )}
                        </td>
                        <td className="py-2.5 text-[11px] text-slate-300 max-w-xs">
                          {chg.reference && <div className="text-amber-300">Ref: {chg.reference}</div>}
                          {chg.reason && <div>{chg.reason}</div>}
                          {chg.decisionNote && <div className="text-slate-400 italic">Note: {chg.decisionNote}</div>}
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

      {subTab === 'locked' && (
        <LiquidCard variant="glass" padding="md">
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-purple-400" />
                <span>Locked Governance &amp; Accounting Integrity Controls</span>
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                System-enforced guardrails designed to protect IFRS ledger integrity and statutory auditability. These controls cannot be unlocked from the UI.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-4 rounded-xl bg-slate-900/75 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-purple-400" />
                  <span>1. HR Gratuity / EOSB Policy (Read-Only from HR)</span>
                </div>
                <p className="text-slate-400">
                  End-of-Service Benefit (Qatar Labour Law No. 14) calculations stay owned by the HR Payroll &amp; EOSB engine. Accounting posts read-only EOSB provisions and settlements without overriding HR formulas.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-900/75 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-purple-400" />
                  <span>2. Strict Maker != Checker (enforceMakerChecker: true)</span>
                </div>
                <p className="text-slate-400">
                  Journals, AP supplier payments, Year-End Close requests, and pending Statutory Rule changes block self-approval by both service logic and Firestore security rules.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-900/75 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-purple-400" />
                  <span>3. Base Currency Locked to QAR</span>
                </div>
                <p className="text-slate-400">
                  All General Ledger balances, Trial Balance, and IFRS financial statements operate in QAR functional currency (QAR = 1.0000). Foreign currencies translate into QAR at transaction date.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-900/75 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-purple-400" />
                  <span>4. Immutable Ledgers &amp; Audit History (No Delete)</span>
                </div>
                <p className="text-slate-400">
                  Posted journal vouchers, closed period balances, rate settings versions, rule change logs (acc_rule_changes), and audit logs (acc_audit_log) cannot be deleted or retroactively altered.
                </p>
              </div>
            </div>
          </div>
        </LiquidCard>
      )}

      {/* Modal: Edit or Create Rule */}
      {editModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {editModal.mode === 'edit' ? `Edit Rule: ${editModal.label}` : `Add New ${RULE_TYPE_SECTION_TITLE[editModal.ruleType]}`}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {editModal.category === 'statutory'
                    ? rateSettings.requireStatutorySecondApproval
                      ? 'Statutory change: requires Law/Gazette/GTA reference and 2nd-person approval before activating.'
                      : 'Statutory change: Law/Gazette/GTA reference required.'
                    : 'Company Policy change: business reason required; applies immediately from Effective From date.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Dynamic value editor per ruleType */}
            <div className="space-y-3 text-xs">
              {editModal.ruleType === 'CIT_RATE' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">CIT Rate (%)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={editModal.draftValue.ratePct ?? 10}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, ratePct: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Qatari / GCC Ownership (%)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={editModal.draftValue.qatariGccOwnershipPct ?? 0}
                      onChange={e => {
                        const qat = Number(e.target.value);
                        setEditModal({
                          ...editModal,
                          draftValue: {
                            ...editModal.draftValue,
                            qatariGccOwnershipPct: qat,
                            foreignOwnershipPct: Math.max(0, Number((100 - qat).toFixed(2))),
                          },
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Foreign Ownership (%)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={editModal.draftValue.foreignOwnershipPct ?? 100}
                      onChange={e => {
                        const fgn = Number(e.target.value);
                        setEditModal({
                          ...editModal,
                          draftValue: {
                            ...editModal.draftValue,
                            foreignOwnershipPct: fgn,
                            qatariGccOwnershipPct: Math.max(0, Number((100 - fgn).toFixed(2))),
                          },
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                </div>
              )}

              {editModal.ruleType === 'WHT_CATEGORY' && (
                <div className="space-y-3">
                  {editModal.mode === 'create-wht' && (
                    <label className="block space-y-1">
                      <span className="text-slate-300 font-semibold">WHT Category Code</span>
                      <input
                        type="text"
                        value={editModal.draftValue.code ?? ''}
                        onChange={e =>
                          setEditModal({
                            ...editModal,
                            draftValue: { ...editModal.draftValue, code: e.target.value.toUpperCase() },
                          })
                        }
                        placeholder="e.g. NR_CONSULTING"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                      />
                    </label>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-slate-300 font-semibold">Description Label</span>
                      <input
                        type="text"
                        value={editModal.draftValue.label ?? ''}
                        onChange={e =>
                          setEditModal({
                            ...editModal,
                            label: e.target.value,
                            draftValue: { ...editModal.draftValue, label: e.target.value },
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-300 font-semibold">WHT Rate (%)</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="100"
                        value={editModal.draftValue.ratePct ?? 5}
                        onChange={e =>
                          setEditModal({
                            ...editModal,
                            draftValue: { ...editModal.draftValue, ratePct: Number(e.target.value) },
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                  </div>
                  <label className="inline-flex items-center gap-2 text-slate-200">
                    <input
                      type="checkbox"
                      checked={editModal.draftValue.active !== false}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, active: e.target.checked },
                        })
                      }
                    />
                    <span>Active category available for AP Supplier Payments</span>
                  </label>
                </div>
              )}

              {editModal.ruleType === 'VAT_CONFIG' && (
                <div className="space-y-3">
                  <label className="inline-flex items-center gap-2 text-slate-200 font-semibold">
                    <input
                      type="checkbox"
                      checked={Boolean(editModal.draftValue.enabled)}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, enabled: e.target.checked },
                        })
                      }
                    />
                    <span>Enable VAT (currently OFF by default unless GCC VAT is enacted)</span>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-slate-300 font-semibold">Standard VAT Rate (%)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={editModal.draftValue.ratePct ?? 0}
                      onChange={e => {
                        const rate = Number(e.target.value);
                        const nextCodes: AccVatCode[] = (editModal.draftValue.codes || []).map((c: AccVatCode) =>
                          c.treatment === 'Standard' ? { ...c, ratePct: rate } : c
                        );
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, ratePct: rate, codes: nextCodes },
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                </div>
              )}

              {editModal.ruleType === 'PILLAR_TWO' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <label className="inline-flex items-center gap-2 text-slate-200 font-semibold">
                    <input
                      type="checkbox"
                      checked={Boolean(editModal.draftValue.enabled)}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, enabled: e.target.checked },
                        })
                      }
                    />
                    <span>Enable OECD Pillar Two (15% MNE Top-Up)</span>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Minimum Effective Rate (%)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={editModal.draftValue.minRatePct ?? 15}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, minRatePct: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                </div>
              )}

              {editModal.ruleType === 'LEGAL_RESERVE' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Annual Transfer (% of Net Profit)</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      value={editModal.draftValue.legalReservePct ?? 10}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, legalReservePct: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Reserve Cap (% of Share Capital)</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      value={editModal.draftValue.legalReserveCapPct ?? 50}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, legalReserveCapPct: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                </div>
              )}

              {editModal.ruleType === 'TAX_DEPRECIATION' && (
                <label className="block space-y-1">
                  <span className="text-slate-300 font-semibold">Annual Tax Depreciation Allowance (% p.a.)</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="100"
                    value={editModal.draftValue.taxDeprRatePct ?? 0}
                    onChange={e =>
                      setEditModal({
                        ...editModal,
                        draftValue: { ...editModal.draftValue, taxDeprRatePct: Number(e.target.value) },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </label>
              )}

              {editModal.ruleType === 'LOSS_CARRY_FORWARD' && (
                <label className="block space-y-1">
                  <span className="text-slate-300 font-semibold">Max Carry-Forward Years (0 = Unlimited)</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="25"
                    value={editModal.draftValue.maxYears ?? 5}
                    onChange={e =>
                      setEditModal({
                        ...editModal,
                        draftValue: { ...editModal.draftValue, maxYears: Number(e.target.value) },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </label>
              )}

              {editModal.ruleType === 'FILING_DEADLINES' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">CIT Months After Year-End</span>
                    <input
                      type="number"
                      min="1"
                      max="12"
                      value={editModal.draftValue.citFilingMonthsAfterYearEnd ?? 4}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: {
                            ...editModal.draftValue,
                            citFilingMonthsAfterYearEnd: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">WHT Day of Next Month</span>
                    <input
                      type="number"
                      min="1"
                      max="28"
                      value={editModal.draftValue.whtFilingDayOfNextMonth ?? 16}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: {
                            ...editModal.draftValue,
                            whtFilingDayOfNextMonth: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">WPS Monthly Due Day</span>
                    <input
                      type="number"
                      min="1"
                      max="28"
                      value={editModal.draftValue.wpsMonthlyDueDay ?? 7}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, wpsMonthlyDueDay: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                </div>
              )}

              {editModal.ruleType === 'RECORD_RETENTION' && (
                <label className="block space-y-1">
                  <span className="text-slate-300 font-semibold">Record Retention Years (Minimum 10 per Law 24/2018)</span>
                  <input
                    type="number"
                    min="10"
                    max="99"
                    value={editModal.draftValue.recordRetentionYears ?? 10}
                    onChange={e =>
                      setEditModal({
                        ...editModal,
                        draftValue: { ...editModal.draftValue, recordRetentionYears: Number(e.target.value) },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </label>
              )}

              {editModal.ruleType === 'ECL_MATRIX' && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {(
                    [
                      ['currentPct', 'Current (%)'],
                      ['days1to30Pct', '1–30 Days (%)'],
                      ['days31to60Pct', '31–60 Days (%)'],
                      ['days61to90Pct', '61–90 Days (%)'],
                      ['days91to120Pct', '91–120 Days (%)'],
                      ['over120Pct', '> 120 Days (%)'],
                    ] as Array<[keyof AccEclMatrixSettings, string]>
                  ).map(([field, label]) => (
                    <label key={field} className="space-y-1">
                      <span className="text-slate-300 font-semibold">{label}</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="100"
                        value={editModal.draftValue[field] ?? 0}
                        onChange={e =>
                          setEditModal({
                            ...editModal,
                            draftValue: { ...editModal.draftValue, [field]: Number(e.target.value) },
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                  ))}
                </div>
              )}

              {editModal.ruleType === 'BOOK_DEPRECIATION' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Method</span>
                    <select
                      value={editModal.draftValue.method ?? 'StraightLine'}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: {
                            ...editModal.draftValue,
                            method: e.target.value as AccDepreciationMethod,
                          },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    >
                      <option value="StraightLine">Straight-Line</option>
                      <option value="ReducingBalance">Reducing Balance</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Useful Life (Months)</span>
                    <input
                      type="number"
                      min="1"
                      max="600"
                      value={editModal.draftValue.usefulLifeMonths ?? 60}
                      onChange={e => {
                        const m = Number(e.target.value);
                        const pct = m > 0 ? Number(((12 / m) * 100).toFixed(2)) : 0;
                        setEditModal({
                          ...editModal,
                          draftValue: {
                            ...editModal.draftValue,
                            usefulLifeMonths: m,
                            annualDeprRatePct: pct,
                          },
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Annual Rate (% p.a.)</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      value={editModal.draftValue.annualDeprRatePct ?? 20}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, annualDeprRatePct: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                </div>
              )}

              {editModal.ruleType === 'LEAVE_TICKET_ACCRUAL' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Default Annual Air Ticket (QAR)</span>
                    <input
                      type="number"
                      min="0"
                      step="50"
                      value={editModal.draftValue.annualAirTicketAmountQAR ?? 0}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: {
                            ...editModal.draftValue,
                            annualAirTicketAmountQAR: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Annual Leave Days Basis</span>
                    <select
                      value={editModal.draftValue.leaveDaysSource ?? 'qatar-law-tenure'}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: {
                            ...editModal.draftValue,
                            leaveDaysSource: e.target.value as AccLeaveDaysSource,
                          },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    >
                      <option value="qatar-law-tenure">Qatar Law 14 Tenure (21d &lt;5y / 28d &ge;5y)</option>
                      <option value="fixed-21">Fixed 21 Days / Year</option>
                      <option value="fixed-28">Fixed 28 Days / Year</option>
                      <option value="employee-entitlement">Custom Fixed / Entitlement Override</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Custom Leave Days</span>
                    <input
                      type="number"
                      min="0"
                      max="90"
                      value={editModal.draftValue.customAnnualLeaveDays ?? 21}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: {
                            ...editModal.draftValue,
                            customAnnualLeaveDays: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                </div>
              )}

              {editModal.ruleType === 'VISA_AMORTISATION' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <label className="inline-flex items-center gap-2 text-slate-200 font-semibold">
                    <input
                      type="checkbox"
                      checked={Boolean(editModal.draftValue.enabled)}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, enabled: e.target.checked },
                        })
                      }
                    />
                    <span>Prepay &amp; Amortise Visa/QID Fees (otherwise Immediate Expense)</span>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Default Amortisation Months</span>
                    <input
                      type="number"
                      min="1"
                      max="60"
                      value={editModal.draftValue.defaultMonths ?? 12}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, defaultMonths: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                </div>
              )}

              {editModal.ruleType === 'APPROVAL_THRESHOLDS' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    [
                      ['autoPostLimitQAR', 'Auto-Post Limit (QAR)'],
                      ['financeCheckerAboveQAR', 'Finance Checker Required Above (QAR)'],
                      ['gmApprovalAboveQAR', 'GM Approval Required Above (QAR)'],
                      ['dualSignOffAboveQAR', 'Dual Sign-Off Above (QAR)'],
                      ['supplierPaymentApprovalAboveQAR', 'AP Payment Approval Above (QAR)'],
                    ] as Array<[keyof AccApprovalThresholdsRuleValue, string]>
                  ).map(([field, label]) => (
                    <label key={field} className="space-y-1">
                      <span className="text-slate-300 font-semibold">{label}</span>
                      <input
                        type="number"
                        min="0"
                        step="500"
                        value={editModal.draftValue[field] ?? 0}
                        onChange={e =>
                          setEditModal({
                            ...editModal,
                            draftValue: { ...editModal.draftValue, [field]: Number(e.target.value) },
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                  ))}
                </div>
              )}

              {editModal.ruleType === 'BUDGET_THRESHOLDS' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Warning Alert (%)</span>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={editModal.draftValue.warningThresholdPct ?? 80}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, warningThresholdPct: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Critical Alert (%)</span>
                    <input
                      type="number"
                      min="1"
                      max="200"
                      value={editModal.draftValue.criticalThresholdPct ?? 100}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, criticalThresholdPct: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                  <label className="inline-flex items-center gap-2 text-slate-200 font-semibold pt-4">
                    <input
                      type="checkbox"
                      checked={editModal.draftValue.includePoCommitmentsInAlerts !== false}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: {
                            ...editModal.draftValue,
                            includePoCommitmentsInAlerts: e.target.checked,
                          },
                        })
                      }
                    />
                    <span>Include Open PO Commitments</span>
                  </label>
                </div>
              )}

              {editModal.ruleType === 'RATIO_BENCHMARKS' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    [
                      ['workingCapitalNote', 'Working Capital Target'],
                      ['currentRatioRange', 'Current Ratio Range'],
                      ['quickRatioMin', 'Quick Ratio Target'],
                      ['cashRatioMin', 'Cash Ratio Target'],
                      ['dsoMaxDays', 'DSO Max Days'],
                      ['dpoRangeDays', 'DPO Target Days'],
                      ['debtToEquityMax', 'Debt / Equity Target'],
                    ] as Array<[keyof AccRatioBenchmarkSettings, string]>
                  ).map(([field, label]) => (
                    <label key={field} className="space-y-1">
                      <span className="text-slate-300 font-semibold">{label}</span>
                      <input
                        type="text"
                        value={editModal.draftValue[field] ?? ''}
                        onChange={e =>
                          setEditModal({
                            ...editModal,
                            draftValue: { ...editModal.draftValue, [field]: e.target.value },
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                  ))}
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Debt / Assets Max (%)</span>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={editModal.draftValue.debtToAssetsMaxPct ?? 65}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: {
                            ...editModal.draftValue,
                            debtToAssetsMaxPct: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </label>
                </div>
              )}

              {editModal.ruleType === 'FX_RATE' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Currency ISO Code</span>
                    <input
                      type="text"
                      maxLength={3}
                      disabled={editModal.mode === 'edit'}
                      value={editModal.draftValue.currency ?? editModal.code}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: {
                            ...editModal.draftValue,
                            currency: e.target.value.toUpperCase(),
                          },
                        })
                      }
                      placeholder="EUR"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono disabled:opacity-60"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 font-semibold">Rate to 1 QAR</span>
                    <input
                      type="number"
                      step="0.0001"
                      min="0.0001"
                      value={editModal.draftValue.rateToQAR ?? 1}
                      onChange={e =>
                        setEditModal({
                          ...editModal,
                          draftValue: { ...editModal.draftValue, rateToQAR: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                    />
                  </label>
                </div>
              )}

              {/* Effective Date + Audit Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                <label className="space-y-1">
                  <span className="text-slate-300 font-semibold">Effective From *</span>
                  <input
                    type="date"
                    value={editModal.effectiveFrom}
                    onChange={e => setEditModal({ ...editModal, effectiveFrom: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                  <span className="block text-[10px] text-slate-400">
                    Cannot fall inside a Hard-closed period or before open ledger.
                  </span>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-300 font-semibold">
                    Law / Gazette / GTA Reference {editModal.category === 'statutory' ? '*' : '(Optional)'}
                  </span>
                  <input
                    type="text"
                    value={editModal.reference}
                    onChange={e => setEditModal({ ...editModal, reference: e.target.value })}
                    placeholder={editModal.category === 'statutory' ? 'e.g. Law 24/2018 Art. 9 / GTA Circular' : 'Optional policy memo ref'}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-slate-300 font-semibold">
                  Business Reason / Note {editModal.category === 'policy' ? '*' : '(Optional)'}
                </span>
                <textarea
                  rows={2}
                  value={editModal.reason}
                  onChange={e => setEditModal({ ...editModal, reason: e.target.value })}
                  placeholder="Describe why this rule/rate is changing..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveEditModal}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {editModal.category === 'statutory' && rateSettings.requireStatutorySecondApproval
                  ? 'Submit Statutory Proposal'
                  : 'Apply Rule Change'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Reset to Default */}
      {resetModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">Reset to Default: {resetModal.entry.label}</h3>
            <p className="text-xs text-slate-300">
              Target Default: <span className="font-mono text-cyan-300">{summarizeRuleValue(resetModal.entry.ruleType, resetModal.entry.defaultValue)}</span>
            </p>
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-slate-300 font-semibold">Effective From *</span>
                <input
                  type="date"
                  value={resetModal.effectiveFrom}
                  onChange={e => setResetModal({ ...resetModal, effectiveFrom: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-300 font-semibold">
                  Reference {resetModal.entry.category === 'statutory' ? '*' : '(Optional)'}
                </span>
                <input
                  type="text"
                  value={resetModal.reference}
                  onChange={e => setResetModal({ ...resetModal, reference: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-300 font-semibold">Reason</span>
                <input
                  type="text"
                  value={resetModal.reason}
                  onChange={e => setResetModal({ ...resetModal, reason: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmReset}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Annual Review Confirmation */}
      {reviewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">Confirm Annual Review: {reviewModal.entry.label}</h3>
            <p className="text-xs text-slate-300">
              Stamps today&apos;s Qatar date ({formatDDMMYYYY(todayISO)}) and your user identity on this statutory rule after verifying it against current Qatar law / GTA guidance.
            </p>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-300 font-semibold">Auditor / GTA Confirmation Note (Optional)</span>
              <input
                type="text"
                value={reviewModal.reviewerNote}
                onChange={e => setReviewModal({ ...reviewModal, reviewerNote: e.target.value })}
                placeholder="e.g. Verified with external auditor for FY2026"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmReview}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Confirm Reviewed Today
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Governance Policy */}
      {governanceModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">Rules &amp; Rates Governance Controls</h3>
            <div className="space-y-3 text-xs">
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={governanceModal.requireStatutorySecondApproval}
                  onChange={e =>
                    setGovernanceModal({
                      ...governanceModal,
                      requireStatutorySecondApproval: e.target.checked,
                    })
                  }
                  className="mt-0.5"
                />
                <span className="text-slate-200 font-semibold">
                  Require second approval for statutory (Government) changes
                </span>
              </label>
              <label className="block space-y-1">
                <span className="text-slate-300 font-semibold">Annual Review Reminder Interval (Months)</span>
                <input
                  type="number"
                  min="1"
                  max="60"
                  value={governanceModal.reviewReminderMonths}
                  onChange={e =>
                    setGovernanceModal({
                      ...governanceModal,
                      reviewReminderMonths: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-300 font-semibold">Reason for Governance Change *</span>
                <input
                  type="text"
                  value={governanceModal.reason}
                  onChange={e => setGovernanceModal({ ...governanceModal, reason: e.target.value })}
                  placeholder="Required audit reason..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGovernanceModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveGovernance}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Save Governance
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Statutory Defaults Pack v1 */}
      {packModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">Apply {STATUTORY_DEFAULTS_PACK_VERSION}</h3>
            <p className="text-xs text-amber-200/90">
              {STATUTORY_DEFAULTS_PACK_VERSION} provides {STATUTORY_DEFAULTS_PACK_LABEL}. Only statutory rules differing from the v1 starting values will be updated (or queued for 2nd approval if enabled).
            </p>
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-slate-300 font-semibold">Effective From *</span>
                <input
                  type="date"
                  value={packModal.effectiveFrom}
                  onChange={e => setPackModal({ ...packModal, effectiveFrom: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-300 font-semibold">Confirmation Reference *</span>
                <input
                  type="text"
                  value={packModal.reference}
                  onChange={e => setPackModal({ ...packModal, reference: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPackModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleApplyDefaultsPack}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Apply Defaults Pack
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Approve / Reject Statutory Proposal */}
      {decisionModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">
              {decisionModal.action === 'approve' ? 'Approve Statutory Proposal' : 'Reject Statutory Proposal'}
            </h3>
            <div className="text-xs text-slate-300 space-y-1">
              <div className="font-bold text-white">{decisionModal.change.label}</div>
              <div>Effective From: <span className="text-cyan-300 font-mono">{formatDDMMYYYY(decisionModal.change.effectiveFrom)}</span></div>
              <div>Proposed by: {decisionModal.change.proposerName}</div>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-300 font-semibold">
                {decisionModal.action === 'approve' ? 'Approval Note (Optional)' : 'Rejection Reason *'}
              </span>
              <textarea
                rows={2}
                value={decisionModal.note}
                onChange={e => setDecisionModal({ ...decisionModal, note: e.target.value })}
                placeholder={decisionModal.action === 'approve' ? 'Optional verification note...' : 'Explain why this proposal is rejected...'}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDecisionModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDecision}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-50 ${
                  decisionModal.action === 'approve'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {decisionModal.action === 'approve' ? 'Confirm Approval' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
