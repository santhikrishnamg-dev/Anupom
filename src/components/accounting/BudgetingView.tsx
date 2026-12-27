import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Copy,
  Download,
  GitBranch,
  History,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Search,
  Send,
  ShoppingCart,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { LiquidCard } from '../../design-system/LiquidCard';
import {
  ApprovalWorkflowConfig,
  ApproverRef,
  CompanyProfile,
  CompanyProject,
  Employee,
  PurchaseOrder,
} from '../../types';
import { downloadBlobFile } from '../../utils/printIframe';
import { formatQAR, isEmployeeRecordActive, roundQAR } from '../../utils/qatarDateMoney';
import { createApproverRefFromEmployee, resolveApprover } from '../../utils/workflowApproverUtils';
import {
  AccAccount,
  AccAccountType,
  AccActor,
  AccApBill,
  AccBalance,
  AccBudget,
  AccBudgetGroupBy,
  AccBudgetLine,
  AccBudgetPeriodMode,
  AccBudgetStatus,
  AccCostCentreRef,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  approveBudgetVersion,
  buildBudgetLinesFromPriorActuals,
  buildBudgetVarianceCsv,
  computeBudgetAlerts,
  computeBudgetVsActual,
  computeOpenPoCommitments,
  createBudgetDraft,
  createNewBudgetVersion,
  formatDDMMYYYY,
  formatMonthKeyLabel,
  getEffectiveBudgetThresholds,
  isBudgetableAccountType,
  MAX_BUDGET_LINES,
  recalculateBudgetLinesAndTotals,
  resolveYtdMonthCount,
  returnBudgetToDraft,
  saveBudgetDraftChanges,
  spreadAnnualAcrossMonths,
  submitBudgetForApproval,
} from '../../services/accounting';

type BudgetSubTab = 'bva' | 'grid' | 'commitments' | 'versions';

interface BudgetingViewProps {
  company: CompanyProfile;
  employees: Employee[];
  projects: CompanyProject[];
  purchaseOrders: PurchaseOrder[];
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  apBills: AccApBill[];
  budgets: AccBudget[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  costCentres: AccCostCentreRef[];
  workflowConfigs: ApprovalWorkflowConfig[];
  actor: AccActor;
  canEdit: boolean;
  canApprove: boolean;
  onSelectSubModule?: (subModuleId: string) => void;
  onRefreshLedger: () => Promise<void>;
}

const STATUS_BADGE: Record<AccBudgetStatus, string> = {
  Draft: 'bg-slate-800 text-slate-200 border-slate-700',
  'Pending Approval': 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  Approved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  Superseded: 'bg-purple-500/15 text-purple-300 border-purple-500/35',
};

function widthClassForPct(pct: number): string {
  const clamped = Math.max(0, Math.min(100, pct));
  if (clamped <= 0) return 'w-0';
  if (clamped < 10) return 'w-[8%]';
  if (clamped < 20) return 'w-[18%]';
  if (clamped < 30) return 'w-1/4';
  if (clamped < 40) return 'w-1/3';
  if (clamped < 50) return 'w-[45%]';
  if (clamped < 60) return 'w-1/2';
  if (clamped < 70) return 'w-2/3';
  if (clamped < 80) return 'w-3/4';
  if (clamped < 90) return 'w-[84%]';
  if (clamped < 100) return 'w-[92%]';
  return 'w-full';
}

interface TooltipPayloadItem {
  name?: string;
  value?: number;
  dataKey?: string;
}

const ChartTooltip: React.FC<{ active?: boolean; label?: string; payload?: TooltipPayloadItem[] }> = ({
  active,
  label,
  payload,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl bg-slate-950/95 border border-slate-700 px-3 py-2 text-xs shadow-xl space-y-1">
      <div className="font-bold text-white border-b border-slate-800 pb-1">{label}</div>
      {payload.map(item => (
        <div key={String(item.dataKey)} className="flex items-center justify-between gap-4">
          <span className="text-slate-300">{item.name}</span>
          <span className="font-mono font-semibold text-cyan-200">{formatQAR(Number(item.value || 0))}</span>
        </div>
      ))}
    </div>
  );
};

export const BudgetingView: React.FC<BudgetingViewProps> = ({
  company,
  employees,
  projects,
  purchaseOrders,
  accounts,
  fiscalYears,
  periods,
  balances,
  journals,
  apBills,
  budgets,
  settings,
  rateSettings,
  costCentres,
  workflowConfigs,
  actor,
  canEdit,
  canApprove,
  onSelectSubModule,
  onRefreshLedger,
}) => {
  const effectiveBudgetRule = useMemo(
    () => getEffectiveBudgetThresholds(rateSettings, settings),
    [rateSettings, settings]
  );
  const defaultBudgetCfg = effectiveBudgetRule.value;

  const [subTab, setSubTab] = useState<BudgetSubTab>('bva');
  const [selectedFyId, setSelectedFyId] = useState<string>(() => fiscalYears.find(f => f.status === 'Open')?.id || fiscalYears[0]?.id || '');
  const [selectedBudgetId, setSelectedBudgetId] = useState<string>('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Filters for Budget vs Actual
  const [periodMode, setPeriodMode] = useState<AccBudgetPeriodMode>('YTD');
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number>(0);
  const [groupBy, setGroupBy] = useState<AccBudgetGroupBy>('line');
  const [ccFilter, setCcFilter] = useState<string>('');
  const [prjFilter, setPrjFilter] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<AccAccountType | 'ALL'>('ALL');
  const [includeCommitments, setIncludeCommitments] = useState<boolean>(defaultBudgetCfg.includePoCommitmentsInAlerts);

  // Local editable draft state (explicit Save Draft; never writes on keystroke)
  const [draftName, setDraftName] = useState<string>('');
  const [draftVersionLabel, setDraftVersionLabel] = useState<string>('');
  const [draftWarnPct, setDraftWarnPct] = useState<number>(defaultBudgetCfg.warningThresholdPct);
  const [draftCritPct, setDraftCritPct] = useState<number>(defaultBudgetCfg.criticalThresholdPct);
  const [draftLines, setDraftLines] = useState<AccBudgetLine[]>([]);
  const [revisionNote, setRevisionNote] = useState<string>('');
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [spreadRowId, setSpreadRowId] = useState<string | null>(null);
  const [spreadValue, setSpreadValue] = useState<string>('');

  // Commitments tab filters
  const [poAllYears, setPoAllYears] = useState<boolean>(false);
  const [poSearch, setPoSearch] = useState<string>('');

  // Version comparison picker
  const [compareVersionId, setCompareVersionId] = useState<string>('');

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newVersionLabel, setNewVersionLabel] = useState('v1.0 Original');
  const [newDesc, setNewDesc] = useState('');
  const [newWarn, setNewWarn] = useState<number>(defaultBudgetCfg.warningThresholdPct);
  const [newCrit, setNewCrit] = useState<number>(defaultBudgetCfg.criticalThresholdPct);
  const [newCopyFyId, setNewCopyFyId] = useState<string>('');
  const [newCopyAdjPct, setNewCopyAdjPct] = useState<string>('0');

  const [showCopyModal, setShowCopyModal] = useState(false);
  const [copySourceFyId, setCopySourceFyId] = useState<string>('');
  const [copyCcFilter, setCopyCcFilter] = useState<string>('');
  const [copyPrjFilter, setCopyPrjFilter] = useState<string>('');
  const [copyAdjPct, setCopyAdjPct] = useState<string>('0');
  const [copyMode, setCopyMode] = useState<'replace' | 'merge'>('replace');

  const [showNewVerModal, setShowNewVerModal] = useState(false);
  const [branchLabel, setBranchLabel] = useState('');
  const [branchSummary, setBranchSummary] = useState('');

  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [checkerEmpId, setCheckerEmpId] = useState('');
  const [gmEmpId, setGmEmpId] = useState('');
  const [submitComment, setSubmitComment] = useState('');

  const [showDecisionModal, setShowDecisionModal] = useState<'approve' | 'return' | null>(null);
  const [decisionNote, setDecisionNote] = useState('');

  const budgetableAccounts = useMemo(
    () =>
      accounts
        .filter(a => a.level === 'Posting' && a.active && isBudgetableAccountType(a.type))
        .sort((a, b) => a.code.localeCompare(b.code)),
    [accounts]
  );

  const costCentreNames = useMemo(
    () => Array.from(new Set(costCentres.map(c => c.name).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [costCentres]
  );

  const projectNames = useMemo(
    () => Array.from(new Set(projects.map(p => p.name).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [projects]
  );

  useEffect(() => {
    if (!selectedFyId && fiscalYears.length > 0) {
      setSelectedFyId(fiscalYears.find(f => f.status === 'Open')?.id || fiscalYears[0].id);
    }
  }, [fiscalYears, selectedFyId]);

  const selectedFy = useMemo(
    () => fiscalYears.find(f => f.id === selectedFyId) || null,
    [fiscalYears, selectedFyId]
  );

  const fyBudgets = useMemo(
    () =>
      budgets
        .filter(b => !selectedFyId || b.fiscalYearId === selectedFyId)
        .sort((a, b) => {
          if (a.isActiveBaseline !== b.isActiveBaseline) return a.isActiveBaseline ? -1 : 1;
          return a.name.localeCompare(b.name) || b.versionNumber - a.versionNumber;
        }),
    [budgets, selectedFyId]
  );

  useEffect(() => {
    if (fyBudgets.length === 0) {
      setSelectedBudgetId('');
      return;
    }
    if (!fyBudgets.some(b => b.id === selectedBudgetId)) {
      setSelectedBudgetId(fyBudgets[0].id);
    }
  }, [fyBudgets, selectedBudgetId]);

  const activeBudget = useMemo(
    () => fyBudgets.find(b => b.id === selectedBudgetId) || null,
    [fyBudgets, selectedBudgetId]
  );

  // Sync editable draft when switching selected budget or refreshing after commit
  useEffect(() => {
    if (!activeBudget) {
      setDraftName('');
      setDraftVersionLabel('');
      setDraftLines([]);
      setIsDirty(false);
      return;
    }
    setDraftName(activeBudget.name);
    setDraftVersionLabel(activeBudget.versionLabel);
    setDraftWarnPct(activeBudget.warningThresholdPct);
    setDraftCritPct(activeBudget.criticalThresholdPct);
    setDraftLines(activeBudget.lines.map(l => ({ ...l, months: [...l.months] })));
    setRevisionNote('');
    setIsDirty(false);
    setSpreadRowId(null);
  }, [activeBudget]);

  const seriesVersions = useMemo(() => {
    if (!activeBudget) return [];
    return budgets
      .filter(b => b.seriesId === activeBudget.seriesId)
      .sort((a, b) => b.versionNumber - a.versionNumber);
  }, [budgets, activeBudget]);

  useEffect(() => {
    if (!activeBudget) {
      setCompareVersionId('');
      return;
    }
    const other = seriesVersions.find(v => v.id !== activeBudget.id);
    if (!seriesVersions.some(v => v.id === compareVersionId && v.id !== activeBudget.id)) {
      setCompareVersionId(other?.id || '');
    }
  }, [seriesVersions, activeBudget, compareVersionId]);

  const compareBudget = useMemo(
    () => seriesVersions.find(v => v.id === compareVersionId) || null,
    [seriesVersions, compareVersionId]
  );

  const ytdCount = useMemo(
    () => (activeBudget ? resolveYtdMonthCount(activeBudget.periodMonthKeys) : 12),
    [activeBudget]
  );

  const activeMonthIndices = useMemo(() => {
    if (periodMode === 'FY') return Array.from({ length: 12 }, (_, i) => i);
    if (periodMode === 'YTD') return Array.from({ length: ytdCount }, (_, i) => i);
    const clamped = Math.min(11, Math.max(0, selectedMonthIdx));
    return [clamped];
  }, [periodMode, ytdCount, selectedMonthIdx]);

  const activePeriodLabel = useMemo(() => {
    if (!activeBudget) return selectedFy?.code || '—';
    if (periodMode === 'FY') return `Full Year (${activeBudget.fiscalYearCode})`;
    if (periodMode === 'YTD') return `YTD (through ${formatMonthKeyLabel(activeBudget.periodMonthKeys[ytdCount - 1])})`;
    return formatMonthKeyLabel(activeBudget.periodMonthKeys[Math.min(11, Math.max(0, selectedMonthIdx))]);
  }, [activeBudget, selectedFy, periodMode, ytdCount, selectedMonthIdx]);

  const poCommitmentsFy = useMemo(
    () => computeOpenPoCommitments({ purchaseOrders, apBills, fiscalYear: selectedFy, includeAllFiscalYears: false }),
    [purchaseOrders, apBills, selectedFy]
  );

  const poCommitmentsTabList = useMemo(() => {
    const base = poAllYears
      ? computeOpenPoCommitments({ purchaseOrders, apBills, fiscalYear: selectedFy, includeAllFiscalYears: true })
      : poCommitmentsFy;
    const q = poSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      r =>
        r.poNumber.toLowerCase().includes(q) ||
        r.vendorName.toLowerCase().includes(q) ||
        r.project.toLowerCase().includes(q) ||
        r.costCentre.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        r.categoryScope.toLowerCase().includes(q)
    );
  }, [poAllYears, purchaseOrders, apBills, selectedFy, poCommitmentsFy, poSearch]);

  const bva = useMemo(() => {
    if (!activeBudget) return null;
    return computeBudgetVsActual({
      budget: activeBudget,
      accounts,
      journals,
      poCommitments: poCommitmentsFy,
      activeMonthIndices,
      groupBy,
      costCentreFilter: ccFilter,
      projectFilter: prjFilter,
      accountTypeFilter: typeFilter,
      includeCommitments,
    });
  }, [activeBudget, accounts, journals, poCommitmentsFy, activeMonthIndices, groupBy, ccFilter, prjFilter, typeFilter, includeCommitments]);

  const fyAlerts = useMemo(
    () =>
      computeBudgetAlerts({
        budgets: fyBudgets,
        fiscalYears,
        accounts,
        journals,
        purchaseOrders,
        apBills,
        settings,
        rateSettings,
      }),
    [fyBudgets, fiscalYears, accounts, journals, purchaseOrders, apBills, settings, rateSettings]
  );

  const draftTotals = useMemo(() => recalculateBudgetLinesAndTotals(draftLines), [draftLines]);

  const eligibleCheckers = useMemo(
    () =>
      employees
        .filter(e => isEmployeeRecordActive(e) && e.id !== actor.userId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [employees, actor.userId]
  );

  const canModifyDraft = Boolean(
    canEdit && activeBudget && activeBudget.status === 'Draft' && selectedFy?.status !== 'Closed'
  );
  const isSelfSubmission = Boolean(activeBudget?.submittedById && activeBudget.submittedById === actor.userId);

  const openCreateModal = () => {
    const priorFy = fiscalYears.find(f => f.id !== selectedFyId && selectedFy && f.endDate < selectedFy.startDate) || null;
    setNewName(selectedFy ? `${selectedFy.code} Operating Budget` : 'Annual Operating Budget');
    setNewVersionLabel('v1.0 Original');
    setNewDesc('');
    setNewWarn(defaultBudgetCfg.warningThresholdPct);
    setNewCrit(defaultBudgetCfg.criticalThresholdPct);
    setNewCopyFyId(priorFy?.id || '');
    setNewCopyAdjPct('0');
    setShowCreateModal(true);
  };

  const openCopyModal = () => {
    const priorFy = fiscalYears.find(f => f.id !== selectedFyId) || fiscalYears[0] || null;
    setCopySourceFyId(priorFy?.id || '');
    setCopyCcFilter('');
    setCopyPrjFilter('');
    setCopyAdjPct('0');
    setCopyMode('replace');
    setShowCopyModal(true);
  };

  const openNewVersionModal = () => {
    if (!activeBudget) return;
    const nextNum = seriesVersions.reduce((m, v) => Math.max(m, v.versionNumber), activeBudget.versionNumber) + 1;
    setBranchLabel(`v${nextNum}.0 Revised`);
    setBranchSummary('');
    setShowNewVerModal(true);
  };

  const openSubmitModal = () => {
    if (!activeBudget) return;
    if (isDirty) {
      setBanner({ type: 'error', text: 'Save your draft edits in the 12-Month Edit Grid before submitting for approval.' });
      return;
    }
    const cfgChecker = resolveApprover(workflowConfigs, 'accountingBudget', 'financeChecker');
    const cfgGm = resolveApprover(workflowConfigs, 'accountingBudget', 'gmApproval');
    const preChecker = cfgChecker?.employeeId && cfgChecker.employeeId !== actor.userId ? cfgChecker.employeeId : '';
    const preGm = cfgGm?.employeeId && cfgGm.employeeId !== actor.userId ? cfgGm.employeeId : '';
    setCheckerEmpId(preChecker || eligibleCheckers[0]?.id || '');
    setGmEmpId(preGm && preGm !== preChecker ? preGm : '');
    setSubmitComment('');
    setShowSubmitModal(true);
  };

  const handleCreateBudget = async () => {
    if (!selectedFy) return;
    setBusyKey('create');
    setBanner(null);
    try {
      let initialLines: AccBudgetLine[] = [];
      let sourceCode: string | undefined;
      let adj: number | undefined;
      if (newCopyFyId) {
        const srcFy = fiscalYears.find(f => f.id === newCopyFyId);
        if (srcFy) {
          adj = Number(newCopyAdjPct) || 0;
          initialLines = buildBudgetLinesFromPriorActuals({
            sourceFiscalYear: srcFy,
            periods,
            accounts,
            journals,
            balances,
            adjustmentPct: adj,
          });
          sourceCode = srcFy.code;
        }
      }
      const created = await createBudgetDraft({
        name: newName,
        description: newDesc,
        fiscalYear: selectedFy,
        periods,
        versionLabel: newVersionLabel,
        warningThresholdPct: newWarn,
        criticalThresholdPct: newCrit,
        initialLines,
        sourceCopiedFromFyCode: sourceCode,
        sourceAdjustmentPct: adj,
        rateSettings,
        actor,
      });
      setShowCreateModal(false);
      await onRefreshLedger();
      setSelectedBudgetId(created.id);
      setSubTab('grid');
      setBanner({
        type: 'success',
        text: `Created "${created.name}" (${created.versionLabel})${sourceCode ? ` with ${created.lines.length} line(s) copied from ${sourceCode}` : ''}.`,
      });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to create budget draft.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveDraft = async () => {
    if (!activeBudget) return;
    setBusyKey('save');
    setBanner(null);
    try {
      await saveBudgetDraftChanges({
        budget: activeBudget,
        fiscalYear: selectedFy || undefined,
        name: draftName,
        versionLabel: draftVersionLabel,
        warningThresholdPct: draftWarnPct,
        criticalThresholdPct: draftCritPct,
        lines: draftLines,
        revisionAction: 'Updated',
        revisionSummary: revisionNote.trim() || `Saved ${draftLines.length} allocation line(s)`,
        actor,
      });
      await onRefreshLedger();
      setIsDirty(false);
      setRevisionNote('');
      setBanner({ type: 'success', text: `Saved draft changes to "${draftName}" (${draftVersionLabel}).` });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save budget draft.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopyPriorActuals = async () => {
    if (!activeBudget) return;
    const srcFy = fiscalYears.find(f => f.id === copySourceFyId);
    if (!srcFy) {
      setBanner({ type: 'error', text: 'Select a source fiscal year to copy actuals from.' });
      return;
    }
    const adj = Number(copyAdjPct) || 0;
    const copied = buildBudgetLinesFromPriorActuals({
      sourceFiscalYear: srcFy,
      periods,
      accounts,
      journals,
      balances,
      costCentreFilter: copyCcFilter,
      projectFilter: copyPrjFilter,
      adjustmentPct: adj,
    });
    if (copied.length === 0) {
      setBanner({ type: 'error', text: `No posted P&L actuals found in ${srcFy.code} matching the selected filters.` });
      return;
    }
    const nextLines =
      copyMode === 'replace'
        ? copied
        : (() => {
            const byKey = new Map(draftLines.map(l => [`${l.accountId}||${l.costCentre.toLowerCase()}||${l.project.toLowerCase()}`, l]));
            copied.forEach(c => {
              byKey.set(`${c.accountId}||${c.costCentre.toLowerCase()}||${c.project.toLowerCase()}`, c);
            });
            return Array.from(byKey.values()).slice(0, MAX_BUDGET_LINES);
          })();

    setBusyKey('copy');
    setBanner(null);
    try {
      await saveBudgetDraftChanges({
        budget: activeBudget,
        fiscalYear: selectedFy || undefined,
        lines: nextLines,
        revisionAction: 'CopiedActuals',
        revisionSummary: `${copyMode === 'replace' ? 'Replaced' : 'Merged'} ${copied.length} line(s) from ${srcFy.code} actuals (${adj >= 0 ? '+' : ''}${adj}%)`,
        sourceCopiedFromFyCode: srcFy.code,
        sourceAdjustmentPct: adj,
        actor,
      });
      setShowCopyModal(false);
      await onRefreshLedger();
      setSubTab('grid');
      setBanner({ type: 'success', text: `Copied ${copied.length} line(s) from ${srcFy.code} actuals into ${activeBudget.versionLabel}.` });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to copy prior actuals.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateNewVersion = async () => {
    if (!activeBudget) return;
    setBusyKey('version');
    setBanner(null);
    try {
      const created = await createNewBudgetVersion({
        sourceBudget: activeBudget,
        seriesBudgets: seriesVersions,
        fiscalYear: selectedFy || undefined,
        versionLabel: branchLabel,
        summary: branchSummary,
        actor,
      });
      setShowNewVerModal(false);
      await onRefreshLedger();
      setSelectedBudgetId(created.id);
      setSubTab('grid');
      setBanner({ type: 'success', text: `Created new Draft version "${created.versionLabel}" from ${activeBudget.versionLabel}.` });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to create new version.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSubmit = async () => {
    if (!activeBudget) return;
    const checker = eligibleCheckers.find(e => e.id === checkerEmpId);
    if (!checker) {
      setBanner({ type: 'error', text: 'Select an authorised checker (different from maker).' });
      return;
    }
    const assignedApprovers: Record<string, ApproverRef> = {
      financeChecker: createApproverRefFromEmployee(checker),
    };
    const gm = eligibleCheckers.find(e => e.id === gmEmpId && e.id !== checker.id);
    if (gm) assignedApprovers.gmApproval = createApproverRefFromEmployee(gm);

    setBusyKey('submit');
    setBanner(null);
    try {
      await submitBudgetForApproval({ budget: activeBudget, assignedApprovers, comment: submitComment, actor });
      setShowSubmitModal(false);
      await onRefreshLedger();
      setBanner({ type: 'success', text: `Submitted "${activeBudget.name}" (${activeBudget.versionLabel}) for checker approval.` });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to submit budget.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDecision = async () => {
    if (!activeBudget || !showDecisionModal) return;
    setBusyKey('decision');
    setBanner(null);
    try {
      if (showDecisionModal === 'approve') {
        await approveBudgetVersion({ budget: activeBudget, seriesBudgets: seriesVersions, comment: decisionNote, actor });
        setBanner({ type: 'success', text: `Approved "${activeBudget.name}" (${activeBudget.versionLabel}) as active baseline.` });
      } else {
        await returnBudgetToDraft({ budget: activeBudget, reason: decisionNote, actor });
        setBanner({ type: 'success', text: `Returned "${activeBudget.name}" (${activeBudget.versionLabel}) to Draft.` });
      }
      setShowDecisionModal(null);
      setDecisionNote('');
      await onRefreshLedger();
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Action failed.' });
    } finally {
      setBusyKey(null);
    }
  };

  const addDraftLine = () => {
    if (!canModifyDraft || draftLines.length >= MAX_BUDGET_LINES) return;
    const defaultAcc = budgetableAccounts.find(a => a.type === 'OperatingExpense') || budgetableAccounts[0];
    if (!defaultAcc) {
      setBanner({ type: 'error', text: 'Seed posting Revenue/Expense accounts in the Chart of Accounts first.' });
      return;
    }
    setDraftLines(prev => [
      ...prev,
      {
        id: `bl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        accountId: defaultAcc.id,
        accountCode: defaultAcc.code,
        accountNameEn: defaultAcc.nameEn,
        accountType: defaultAcc.type,
        costCentre: '',
        project: '',
        months: new Array<number>(12).fill(0),
        annualTotalQAR: 0,
      },
    ]);
    setIsDirty(true);
  };

  const updateLineAccount = (rowId: string, accountId: string) => {
    const acc = budgetableAccounts.find(a => a.id === accountId);
    if (!acc) return;
    setDraftLines(prev =>
      prev.map(l =>
        l.id === rowId
          ? { ...l, accountId: acc.id, accountCode: acc.code, accountNameEn: acc.nameEn, accountType: acc.type }
          : l
      )
    );
    setIsDirty(true);
  };

  const updateLineField = (rowId: string, field: 'costCentre' | 'project', value: string) => {
    setDraftLines(prev => prev.map(l => (l.id === rowId ? { ...l, [field]: value } : l)));
    setIsDirty(true);
  };

  const updateLineMonth = (rowId: string, mIdx: number, raw: string) => {
    const num = raw === '' ? 0 : roundQAR(Number(raw) || 0);
    setDraftLines(prev =>
      prev.map(l => {
        if (l.id !== rowId) return l;
        const months = [...l.months];
        months[mIdx] = num;
        return { ...l, months, annualTotalQAR: roundQAR(months.reduce((s, v) => s + v, 0)) };
      })
    );
    setIsDirty(true);
  };

  const applySpreadAnnual = (rowId: string) => {
    const annual = roundQAR(Number(spreadValue) || 0);
    const months = spreadAnnualAcrossMonths(annual);
    setDraftLines(prev => prev.map(l => (l.id === rowId ? { ...l, months, annualTotalQAR: annual } : l)));
    setSpreadRowId(null);
    setSpreadValue('');
    setIsDirty(true);
  };

  const duplicateDraftLine = (line: AccBudgetLine) => {
    if (!canModifyDraft || draftLines.length >= MAX_BUDGET_LINES) return;
    setDraftLines(prev => [
      ...prev,
      { ...line, id: `bl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, months: [...line.months] },
    ]);
    setIsDirty(true);
  };

  const removeDraftLine = (rowId: string) => {
    if (!canModifyDraft) return;
    setDraftLines(prev => prev.filter(l => l.id !== rowId));
    setIsDirty(true);
  };

  const handleExportCsv = () => {
    if (!activeBudget || !bva) return;
    const csv = buildBudgetVarianceCsv({
      company,
      budget: activeBudget,
      periodLabel: activePeriodLabel,
      includeCommitments,
      rows: bva.rows,
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    downloadBlobFile(blob, `budget_vs_actual_${activeBudget.fiscalYearCode}_v${activeBudget.versionNumber}.csv`);
  };

  const overCount = fyAlerts.filter(a => a.severity === 'over').length;
  const warnCount = fyAlerts.filter(a => a.severity === 'warning').length;

  const poTotals = useMemo(
    () =>
      poCommitmentsTabList.reduce(
        (acc, r) => ({
          gross: roundQAR(acc.gross + r.totalAmountQAR),
          billed: roundQAR(acc.billed + r.billedAmountQAR),
          open: roundQAR(acc.open + r.openCommitmentQAR),
        }),
        { gross: 0, billed: 0, open: 0 }
      ),
    [poCommitmentsTabList]
  );

  const poByProjectRollup = useMemo(() => {
    const map = new Map<string, { project: string; count: number; openQAR: number; budgetQAR: number }>();
    poCommitmentsTabList.forEach(r => {
      const label = r.project || 'General / Non-Project';
      const k = label.toLowerCase();
      const cur = map.get(k) || { project: label, count: 0, openQAR: 0, budgetQAR: 0 };
      cur.count += 1;
      cur.openQAR = roundQAR(cur.openQAR + r.openCommitmentQAR);
      map.set(k, cur);
    });
    if (activeBudget) {
      activeBudget.lines.forEach(l => {
        if (l.accountType === 'Revenue') return;
        const label = l.project || 'General / Non-Project';
        const k = label.toLowerCase();
        const cur = map.get(k);
        if (cur) cur.budgetQAR = roundQAR(cur.budgetQAR + l.annualTotalQAR);
      });
    }
    return Array.from(map.values()).sort((a, b) => b.openQAR - a.openQAR);
  }, [poCommitmentsTabList, activeBudget]);

  const monthHeaders = useMemo(
    () => (activeBudget ? activeBudget.periodMonthKeys.map(mk => formatMonthKeyLabel(mk)) : []),
    [activeBudget]
  );

  const editColumnTotals = useMemo(() => {
    const rev = new Array<number>(12).fill(0);
    const exp = new Array<number>(12).fill(0);
    draftLines.forEach(l => {
      for (let i = 0; i < 12; i++) {
        if (l.accountType === 'Revenue') rev[i] = roundQAR(rev[i] + (l.months[i] || 0));
        else exp[i] = roundQAR(exp[i] + (l.months[i] || 0));
      }
    });
    return { rev, exp };
  }, [draftLines]);

  return (
    <div className="space-y-4">
      {banner && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Selector & Action Bar */}
      <LiquidCard variant="glass" padding="md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">Fiscal Year</label>
              <select
                value={selectedFyId}
                onChange={e => setSelectedFyId(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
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
              <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">Budget &amp; Version</label>
              <select
                value={selectedBudgetId}
                onChange={e => setSelectedBudgetId(e.target.value)}
                disabled={fyBudgets.length === 0}
                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white min-w-[240px] disabled:opacity-50"
              >
                {fyBudgets.length === 0 && <option value="">No budgets for this fiscal year</option>}
                {fyBudgets.map(b => (
                  <option key={b.id} value={b.id}>
                    {b.name} — {b.versionLabel} [{b.status}{b.isActiveBaseline ? ' • Baseline' : ''}]
                  </option>
                ))}
              </select>
            </div>

            {activeBudget && (
              <div className="pt-4 flex items-center gap-1.5 flex-wrap">
                <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${STATUS_BADGE[activeBudget.status]}`}>
                  {activeBudget.status}
                  {activeBudget.isActiveBaseline ? ' • Active Baseline' : ''}
                </span>
                {isDirty && (
                  <span className="px-2 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/15 text-[10px] font-bold text-amber-300">
                    Unsaved edits
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && selectedFy && selectedFy.status !== 'Closed' && (
              <button
                type="button"
                onClick={openCreateModal}
                className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Budget</span>
              </button>
            )}
            {canModifyDraft && (
              <button
                type="button"
                onClick={openCopyModal}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Prior Actuals</span>
              </button>
            )}
            {canEdit && activeBudget && selectedFy?.status !== 'Closed' && (
              <button
                type="button"
                onClick={openNewVersionModal}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>New Version</span>
              </button>
            )}
            {canModifyDraft && (
              <button
                type="button"
                onClick={openSubmitModal}
                disabled={busyKey !== null || draftLines.length === 0}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Submit for Approval</span>
              </button>
            )}
            {canApprove && activeBudget?.status === 'Pending Approval' && (
              <>
                <button
                  type="button"
                  disabled={isSelfSubmission || busyKey !== null}
                  title={isSelfSubmission ? 'Maker and checker must be different people' : 'Return budget to Draft'}
                  onClick={() => {
                    setDecisionNote('');
                    setShowDecisionModal('return');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Return</span>
                </button>
                <button
                  type="button"
                  disabled={isSelfSubmission || busyKey !== null}
                  title={isSelfSubmission ? 'Maker and checker must be different people' : 'Approve & set active baseline'}
                  onClick={() => {
                    setDecisionNote('');
                    setShowDecisionModal('approve');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Approve Baseline</span>
                </button>
              </>
            )}
            {activeBudget && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            )}
          </div>
        </div>

        {activeBudget?.returnReason && activeBudget.status === 'Draft' && (
          <div className="mt-3 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-center gap-2">
            <RotateCcw className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>
              <strong>Returned to Draft:</strong> {activeBudget.returnReason}
            </span>
          </div>
        )}
        {activeBudget?.status === 'Pending Approval' && isSelfSubmission && (
          <div className="mt-3 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>You submitted this budget version. Maker and checker must be different people — another authorised approver must approve or return it.</span>
          </div>
        )}
      </LiquidCard>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <LiquidCard variant="surface" padding="md">
          <div className="text-[11px] text-slate-400">Revenue ({activePeriodLabel})</div>
          <div className="text-lg font-black text-white font-mono mt-1">{formatQAR(bva?.totals.actualRevenue ?? 0)}</div>
          <div className="text-[11px] text-cyan-300 font-mono mt-0.5">Budget: {formatQAR(bva?.totals.budgetRevenue ?? 0)}</div>
        </LiquidCard>

        <LiquidCard variant="surface" padding="md">
          <div className="text-[11px] text-slate-400">Expenses ({activePeriodLabel})</div>
          <div className="text-lg font-black text-white font-mono mt-1">{formatQAR(bva?.totals.actualExpense ?? 0)}</div>
          <div className="text-[11px] text-slate-300 font-mono mt-0.5">Budget: {formatQAR(bva?.totals.budgetExpense ?? 0)}</div>
        </LiquidCard>

        <LiquidCard variant="surface" padding="md">
          <div className="text-[11px] text-slate-400 flex items-center justify-between">
            <span>Open PO Commitments</span>
            <ShoppingCart className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-lg font-black text-amber-300 font-mono mt-1">{formatQAR(bva?.totals.committedExpense ?? poTotals.open)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{poCommitmentsFy.length} open PO(s) • Read-only</div>
        </LiquidCard>

        <LiquidCard variant="surface" padding="md">
          <div className="text-[11px] text-slate-400">Net Profit (Actual vs Budget)</div>
          <div className={`text-lg font-black font-mono mt-1 ${(bva?.totals.actualNet ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
            {formatQAR(bva?.totals.actualNet ?? 0)}
          </div>
          <div className="text-[11px] text-slate-400 font-mono mt-0.5">Budget Net: {formatQAR(bva?.totals.budgetNet ?? 0)}</div>
        </LiquidCard>

        <LiquidCard variant="surface" padding="md">
          <div className="text-[11px] text-slate-400 flex items-center justify-between">
            <span>Active Budget Alerts</span>
            <AlertTriangle className={`w-3.5 h-3.5 ${overCount > 0 ? 'text-rose-400' : warnCount > 0 ? 'text-amber-400' : 'text-emerald-400'}`} />
          </div>
          <div className="text-lg font-black text-white mt-1">{fyAlerts.length}</div>
          <div className="text-[11px] mt-0.5 flex items-center gap-2">
            <span className="text-rose-300 font-semibold">{overCount} over</span>
            <span className="text-slate-600">•</span>
            <span className="text-amber-300 font-semibold">{warnCount} warning</span>
          </div>
        </LiquidCard>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'bva', label: 'Budget vs Actual', icon: BarChart3 },
            { id: 'grid', label: '12-Month Edit Grid', icon: Table2 },
            { id: 'commitments', label: `PO Commitments (${poCommitmentsFy.length})`, icon: ShoppingCart },
            { id: 'versions', label: `Versions & Alerts (${fyAlerts.length})`, icon: History },
          ] as Array<{ id: BudgetSubTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer ${
                subTab === t.id
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Sub-Tab 1: Budget vs Actual */}
      {subTab === 'bva' && (
        !activeBudget || !bva ? (
          <LiquidCard variant="glass" padding="lg">
            <div className="py-10 text-center space-y-3">
              <BarChart3 className="w-10 h-10 text-cyan-400 mx-auto opacity-75" />
              <div className="text-sm font-bold text-white">No budget configured for {selectedFy?.code || 'the selected fiscal year'}</div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Create a new budget from scratch or seed it directly from a prior fiscal year&apos;s posted P&amp;L actuals.
              </p>
              {canEdit && selectedFy && selectedFy.status !== 'Closed' && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create {selectedFy.code} Budget</span>
                </button>
              )}
            </div>
          </LiquidCard>
        ) : (
          <div className="space-y-4">
            <LiquidCard variant="glass" padding="md">
              <div className="flex flex-wrap items-end gap-3 text-xs">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Period Scope</label>
                  <select
                    value={periodMode}
                    onChange={e => setPeriodMode(e.target.value as AccBudgetPeriodMode)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  >
                    <option value="YTD">Year-to-Date ({ytdCount} mo)</option>
                    <option value="FY">Full Fiscal Year (12 mo)</option>
                    <option value="MONTH">Single Month</option>
                  </select>
                </div>
                {periodMode === 'MONTH' && (
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Month</label>
                    <select
                      value={selectedMonthIdx}
                      onChange={e => setSelectedMonthIdx(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    >
                      {monthHeaders.map((lbl, i) => (
                        <option key={lbl} value={i}>{lbl}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Group By</label>
                  <select
                    value={groupBy}
                    onChange={e => setGroupBy(e.target.value as AccBudgetGroupBy)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  >
                    <option value="line">Account × Cost Centre × Project</option>
                    <option value="account">By Account</option>
                    <option value="costCentre">By Cost Centre</option>
                    <option value="project">By Project</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Account Type</label>
                  <select
                    value={typeFilter}
                    onChange={e => setTypeFilter(e.target.value as AccAccountType | 'ALL')}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  >
                    <option value="ALL">All P&amp;L Types</option>
                    <option value="Revenue">Revenue</option>
                    <option value="COGS">COGS</option>
                    <option value="OperatingExpense">Operating Expense</option>
                    <option value="FinanceOther">Finance &amp; Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Cost Centre</label>
                  <select
                    value={ccFilter}
                    onChange={e => setCcFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  >
                    <option value="">All Cost Centres</option>
                    {costCentreNames.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Project</label>
                  <select
                    value={prjFilter}
                    onChange={e => setPrjFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  >
                    <option value="">All Projects</option>
                    {projectNames.map(p => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900/80 border border-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeCommitments}
                    onChange={e => setIncludeCommitments(e.target.checked)}
                    className="rounded border-slate-600"
                  />
                  <span className="text-slate-200 font-semibold">Include Open POs</span>
                </label>
              </div>
            </LiquidCard>

            {/* Monthly Comparison Chart */}
            <LiquidCard variant="glass" padding="md">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Monthly Budget vs Actual Expenses &amp; Open PO Commitments (QAR)
                </h3>
                <span className="text-[11px] text-slate-400">
                  Thresholds: Warning ≥ {activeBudget.warningThresholdPct}% • Alert ≥ {activeBudget.criticalThresholdPct}%
                </span>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={bva.monthlySeries} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip content={<ChartTooltip />} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="budgetExpense" name="Budget Expense" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="actualExpense" name="Actual Expense" stackId="used" fill="#10b981" />
                    {includeCommitments && (
                      <Bar dataKey="committedExpense" name="Open PO Commitments" stackId="used" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                    )}
                    <Line type="monotone" dataKey="budgetRevenue" name="Budget Revenue" stroke="#a855f7" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="actualRevenue" name="Actual Revenue" stroke="#22d3ee" strokeWidth={2} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </LiquidCard>

            {includeCommitments && bva.totals.unassignedCommittedExpense > 0 && (groupBy === 'line' || groupBy === 'account') && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center justify-between gap-3 flex-wrap">
                <span>
                  Open PO commitments of <strong className="font-mono">{formatQAR(bva.totals.unassignedCommittedExpense)}</strong> are tagged by Project &amp; Cost Centre (read-only POs do not store GL account codes). Switch <strong>Group By</strong> to Project or Cost Centre for line-level commitment allocation.
                </span>
                <button
                  type="button"
                  onClick={() => setGroupBy('project')}
                  className="px-2.5 py-1 rounded-lg bg-amber-600/80 hover:bg-amber-500 text-white font-bold cursor-pointer"
                >
                  Group by Project
                </button>
              </div>
            )}

            {/* Variance Table */}
            <LiquidCard variant="glass" padding="none">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-900/90 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="text-left px-3 py-2.5 font-semibold">Line / Dimension</th>
                      {groupBy === 'line' && (
                        <>
                          <th className="text-left px-3 py-2.5 font-semibold">Cost Centre</th>
                          <th className="text-left px-3 py-2.5 font-semibold">Project</th>
                        </>
                      )}
                      <th className="text-right px-3 py-2.5 font-semibold">Budget</th>
                      <th className="text-right px-3 py-2.5 font-semibold">Actual</th>
                      {(groupBy === 'project' || groupBy === 'costCentre') && includeCommitments && (
                        <th className="text-right px-3 py-2.5 font-semibold">Open POs</th>
                      )}
                      <th className="text-right px-3 py-2.5 font-semibold">Variance</th>
                      <th className="text-right px-3 py-2.5 font-semibold">Var %</th>
                      <th className="text-left px-3 py-2.5 font-semibold min-w-[140px]">Utilization</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {bva.rows.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                          No budgeted or actual P&amp;L entries match the current filters.
                        </td>
                      </tr>
                    ) : (
                      bva.rows.map(row => {
                        const displayVar = includeCommitments ? row.varianceWithPoQAR : row.varianceQAR;
                        const varColor =
                          row.severity === 'over'
                            ? 'text-rose-300'
                            : row.severity === 'warning'
                              ? 'text-amber-300'
                              : 'text-emerald-300';
                        const rowTint =
                          row.severity === 'over'
                            ? 'bg-rose-500/5 hover:bg-rose-500/10'
                            : row.severity === 'warning'
                              ? 'bg-amber-500/5 hover:bg-amber-500/10'
                              : 'hover:bg-slate-900/50';
                        const barColor =
                          row.severity === 'over'
                            ? 'bg-rose-500'
                            : row.severity === 'warning'
                              ? 'bg-amber-400'
                              : 'bg-emerald-500';
                        return (
                          <tr key={row.key} className={rowTint}>
                            <td className="px-3 py-2 text-white font-medium">
                              <div className="flex items-center gap-2">
                                <span>{row.label}</span>
                                {row.isRevenue && (
                                  <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[10px] font-bold">REV</span>
                                )}
                                {row.isUnbudgeted && (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 text-[10px] font-bold">Unbudgeted</span>
                                )}
                              </div>
                            </td>
                            {groupBy === 'line' && (
                              <>
                                <td className="px-3 py-2 text-slate-300">{row.costCentre}</td>
                                <td className="px-3 py-2 text-slate-300">{row.project}</td>
                              </>
                            )}
                            <td className="px-3 py-2 text-right font-mono text-slate-200">{formatQAR(row.budgetQAR)}</td>
                            <td className="px-3 py-2 text-right font-mono text-white">{formatQAR(row.actualQAR)}</td>
                            {(groupBy === 'project' || groupBy === 'costCentre') && includeCommitments && (
                              <td className="px-3 py-2 text-right font-mono text-amber-300">{formatQAR(row.committedQAR)}</td>
                            )}
                            <td className={`px-3 py-2 text-right font-mono font-bold ${varColor}`}>
                              {displayVar >= 0 ? '+' : ''}
                              {formatQAR(displayVar)}
                            </td>
                            <td className={`px-3 py-2 text-right font-mono font-bold ${varColor}`}>
                              {row.variancePct === null ? '—' : `${row.variancePct >= 0 ? '+' : ''}${row.variancePct.toFixed(1)}%`}
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                                  <div className={`h-full rounded-full ${barColor} ${widthClassForPct(row.utilizationPct ?? (row.isUnbudgeted ? 100 : 0))}`} />
                                </div>
                                <span className={`font-mono text-[11px] w-12 text-right ${varColor}`}>
                                  {row.utilizationPct === null ? 'N/A' : `${row.utilizationPct.toFixed(0)}%`}
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </LiquidCard>
          </div>
        )
      )}

      {/* Sub-Tab 2: 12-Month Edit Grid */}
      {subTab === 'grid' && (
        !activeBudget ? (
          <LiquidCard variant="glass" padding="lg">
            <div className="py-10 text-center text-xs text-slate-400">Select or create a budget to edit monthly allocations.</div>
          </LiquidCard>
        ) : (
          <LiquidCard variant="glass" padding="md">
            {!canModifyDraft && (
              <div className="mb-3 p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-300 flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Read-only ({selectedFy?.status === 'Closed' ? 'Closed Fiscal Year' : activeBudget.status}).
                  {canEdit && selectedFy?.status !== 'Closed' ? ' Click "New Version" above to branch an editable Draft revision.' : ''}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-4 text-xs">
              <div className="lg:col-span-2">
                <label className="block text-[10px] text-slate-400 mb-1">Budget Name</label>
                <input
                  type="text"
                  value={draftName}
                  disabled={!canModifyDraft}
                  maxLength={140}
                  onChange={e => {
                    setDraftName(e.target.value);
                    setIsDirty(true);
                  }}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Version Label</label>
                <input
                  type="text"
                  value={draftVersionLabel}
                  disabled={!canModifyDraft}
                  maxLength={60}
                  onChange={e => {
                    setDraftVersionLabel(e.target.value);
                    setIsDirty(true);
                  }}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Warning Threshold (%)</label>
                <input
                  type="number"
                  min={10}
                  max={200}
                  value={draftWarnPct}
                  disabled={!canModifyDraft}
                  onChange={e => {
                    setDraftWarnPct(Number(e.target.value) || 80);
                    setIsDirty(true);
                  }}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Over-Budget Alert (%)</label>
                <input
                  type="number"
                  min={10}
                  max={300}
                  value={draftCritPct}
                  disabled={!canModifyDraft}
                  onChange={e => {
                    setDraftCritPct(Number(e.target.value) || 100);
                    setIsDirty(true);
                  }}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono disabled:opacity-60"
                />
              </div>
            </div>

            {canModifyDraft && (
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={addDraftLine}
                    disabled={draftLines.length >= MAX_BUDGET_LINES}
                    className="px-3 py-1.5 rounded-lg bg-cyan-600/85 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Line ({draftLines.length}/{MAX_BUDGET_LINES})</span>
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="Revision note (optional)"
                    value={revisionNote}
                    maxLength={200}
                    onChange={e => setRevisionNote(e.target.value)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white w-60"
                  />
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    disabled={!isDirty || busyKey !== null}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{busyKey === 'save' ? 'Saving...' : 'Save Draft'}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-[11px] min-w-[1520px]">
                <thead className="bg-slate-900 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="text-left px-2 py-2 font-semibold min-w-[210px]">GL Account (P&amp;L)</th>
                    <th className="text-left px-2 py-2 font-semibold min-w-[130px]">Cost Centre</th>
                    <th className="text-left px-2 py-2 font-semibold min-w-[130px]">Project</th>
                    {monthHeaders.map(lbl => (
                      <th key={lbl} className="text-right px-1.5 py-2 font-semibold min-w-[82px]">{lbl}</th>
                    ))}
                    <th className="text-right px-2 py-2 font-semibold min-w-[100px]">Annual Total</th>
                    {canModifyDraft && <th className="text-center px-2 py-2 font-semibold w-24">Tools</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {draftLines.length === 0 ? (
                    <tr>
                      <td colSpan={canModifyDraft ? 17 : 16} className="px-4 py-8 text-center text-slate-400">
                        No allocation lines yet. Click &quot;Add Line&quot; or &quot;Copy Prior Actuals&quot;.
                      </td>
                    </tr>
                  ) : (
                    draftLines.map(line => (
                      <tr key={line.id} className="hover:bg-slate-900/40">
                        <td className="px-2 py-1.5">
                          <select
                            value={line.accountId}
                            disabled={!canModifyDraft}
                            onChange={e => updateLineAccount(line.id, e.target.value)}
                            className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-white disabled:opacity-70"
                          >
                            {!budgetableAccounts.some(a => a.id === line.accountId) && (
                              <option value={line.accountId}>{line.accountCode} — {line.accountNameEn}</option>
                            )}
                            {budgetableAccounts.map(acc => (
                              <option key={acc.id} value={acc.id}>
                                {acc.code} — {acc.nameEn}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5">
                          <select
                            value={line.costCentre}
                            disabled={!canModifyDraft}
                            onChange={e => updateLineField(line.id, 'costCentre', e.target.value)}
                            className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200 disabled:opacity-70"
                          >
                            <option value="">Company-wide</option>
                            {line.costCentre && !costCentreNames.includes(line.costCentre) && (
                              <option value={line.costCentre}>{line.costCentre}</option>
                            )}
                            {costCentreNames.map(c => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5">
                          <select
                            value={line.project}
                            disabled={!canModifyDraft}
                            onChange={e => updateLineField(line.id, 'project', e.target.value)}
                            className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200 disabled:opacity-70"
                          >
                            <option value="">General</option>
                            {line.project && !projectNames.includes(line.project) && (
                              <option value={line.project}>{line.project}</option>
                            )}
                            {projectNames.map(p => (
                              <option key={p} value={p}>{p}</option>
                            ))}
                          </select>
                        </td>
                        {line.months.map((val, mIdx) => (
                          <td key={mIdx} className="px-1 py-1">
                            <input
                              type="number"
                              step="0.01"
                              value={val === 0 ? '' : val}
                              placeholder="0"
                              disabled={!canModifyDraft}
                              onChange={e => updateLineMonth(line.id, mIdx, e.target.value)}
                              className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-800 text-right font-mono text-white disabled:opacity-70"
                            />
                          </td>
                        ))}
                        <td className="px-2 py-1.5 text-right font-mono font-bold text-cyan-200">
                          {spreadRowId === line.id ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="0.01"
                                value={spreadValue}
                                onChange={e => setSpreadValue(e.target.value)}
                                placeholder="Annual"
                                className="w-20 px-1 py-0.5 rounded bg-slate-900 border border-cyan-500 text-right text-white font-mono"
                              />
                              <button
                                type="button"
                                onClick={() => applySpreadAnnual(line.id)}
                                className="px-1.5 py-0.5 rounded bg-cyan-600 text-white text-[10px] font-bold cursor-pointer"
                              >
                                ÷12
                              </button>
                            </div>
                          ) : (
                            formatQAR(line.annualTotalQAR)
                          )}
                        </td>
                        {canModifyDraft && (
                          <td className="px-1.5 py-1.5 text-center">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                title="Spread annual amount evenly across 12 months"
                                onClick={() => {
                                  setSpreadRowId(spreadRowId === line.id ? null : line.id);
                                  setSpreadValue(String(line.annualTotalQAR || ''));
                                }}
                                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[10px] font-bold cursor-pointer"
                              >
                                ÷12
                              </button>
                              <button
                                type="button"
                                title="Duplicate row"
                                onClick={() => duplicateDraftLine(line)}
                                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                title="Remove draft row"
                                onClick={() => removeDraftLine(line.id)}
                                className="p-1 rounded bg-slate-800 hover:bg-rose-600/80 text-rose-300 hover:text-white cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="bg-slate-900/90 border-t border-slate-700 font-mono text-[11px]">
                  <tr className="text-cyan-300">
                    <td colSpan={3} className="px-2 py-2 font-sans font-bold">Total Budgeted Revenue</td>
                    {editColumnTotals.rev.map((v, i) => (
                      <td key={i} className="px-1.5 py-2 text-right">{formatQAR(v, 0)}</td>
                    ))}
                    <td className="px-2 py-2 text-right font-bold">{formatQAR(draftTotals.totalRevenueQAR)}</td>
                    {canModifyDraft && <td />}
                  </tr>
                  <tr className="text-amber-300 border-t border-slate-800">
                    <td colSpan={3} className="px-2 py-2 font-sans font-bold">Total Budgeted Expenses</td>
                    {editColumnTotals.exp.map((v, i) => (
                      <td key={i} className="px-1.5 py-2 text-right">{formatQAR(v, 0)}</td>
                    ))}
                    <td className="px-2 py-2 text-right font-bold">{formatQAR(draftTotals.totalExpenseQAR)}</td>
                    {canModifyDraft && <td />}
                  </tr>
                  <tr className="text-emerald-300 border-t border-slate-700 font-bold">
                    <td colSpan={3} className="px-2 py-2 font-sans">Net Budgeted Profit / (Loss)</td>
                    {editColumnTotals.rev.map((v, i) => (
                      <td key={i} className="px-1.5 py-2 text-right">{formatQAR(roundQAR(v - editColumnTotals.exp[i]), 0)}</td>
                    ))}
                    <td className="px-2 py-2 text-right">{formatQAR(draftTotals.netBudgetQAR)}</td>
                    {canModifyDraft && <td />}
                  </tr>
                </tfoot>
              </table>
            </div>
          </LiquidCard>
        )
      )}

      {/* Sub-Tab 3: Read-Only Open PO Commitments */}
      {subTab === 'commitments' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <LiquidCard variant="surface" padding="md">
              <div className="text-[11px] text-slate-400">Gross Open PO Value ({poCommitmentsTabList.length} POs)</div>
              <div className="text-lg font-black text-white font-mono mt-1">{formatQAR(poTotals.gross)}</div>
            </LiquidCard>
            <LiquidCard variant="surface" padding="md">
              <div className="text-[11px] text-slate-400">Already Billed in AP (Net of Debit Notes)</div>
              <div className="text-lg font-black text-emerald-300 font-mono mt-1">{formatQAR(poTotals.billed)}</div>
            </LiquidCard>
            <LiquidCard variant="surface" padding="md">
              <div className="text-[11px] text-slate-400">Net Unbilled PO Commitment</div>
              <div className="text-lg font-black text-amber-300 font-mono mt-1">{formatQAR(poTotals.open)}</div>
            </LiquidCard>
          </div>

          {poByProjectRollup.length > 0 && (
            <LiquidCard variant="glass" padding="md">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-2.5">
                Open PO Commitments by Project (vs Annual Project Expense Budget)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {poByProjectRollup.map(row => (
                  <div key={row.project} className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{row.project}</div>
                      <div className="text-[11px] text-slate-400">
                        {row.count} PO(s){row.budgetQAR > 0 ? ` • FY Budget ${formatQAR(row.budgetQAR, 0)}` : ' • No project line budget'}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-amber-300 shrink-0">{formatQAR(row.openQAR)}</span>
                  </div>
                ))}
              </div>
            </LiquidCard>
          )}

          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={poSearch}
                  onChange={e => setPoSearch(e.target.value)}
                  placeholder="Search PO #, vendor, project, cost centre..."
                  className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white w-72"
                />
              </div>
              <div className="flex items-center gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={poAllYears} onChange={e => setPoAllYears(e.target.checked)} />
                  <span>Include POs across all fiscal years</span>
                </label>
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-300">
                  Read-Only Purchase Orders
                </span>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-slate-900 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="text-left px-3 py-2">PO Number</th>
                    <th className="text-left px-3 py-2">Date</th>
                    <th className="text-left px-3 py-2">Status</th>
                    <th className="text-left px-3 py-2">Vendor</th>
                    <th className="text-left px-3 py-2">Cost Centre</th>
                    <th className="text-left px-3 py-2">Project</th>
                    <th className="text-right px-3 py-2">PO Total</th>
                    <th className="text-right px-3 py-2">AP Billed</th>
                    <th className="text-right px-3 py-2">Open Commitment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {poCommitmentsTabList.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                        No open unbilled purchase orders ({poAllYears ? 'all years' : selectedFy?.code || 'selected FY'}).
                      </td>
                    </tr>
                  ) : (
                    poCommitmentsTabList.map(r => (
                      <tr key={r.poId} className="hover:bg-slate-900/40">
                        <td className="px-3 py-2 font-mono font-semibold text-cyan-200">{r.poNumber}</td>
                        <td className="px-3 py-2 text-slate-300">{formatDDMMYYYY(r.poDate)}</td>
                        <td className="px-3 py-2">
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-200">{r.status}</span>
                        </td>
                        <td className="px-3 py-2 text-white">{r.vendorName}</td>
                        <td className="px-3 py-2 text-slate-300">{r.costCentre || '—'}</td>
                        <td className="px-3 py-2 text-slate-300">{r.project || '—'}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-300">{formatQAR(r.totalAmountQAR)}</td>
                        <td className="px-3 py-2 text-right font-mono text-emerald-300">{formatQAR(r.billedAmountQAR)}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-amber-300">{formatQAR(r.openCommitmentQAR)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </LiquidCard>
        </div>
      )}

      {/* Sub-Tab 4: Versions, Side-by-Side Comparison & Alerts */}
      {subTab === 'versions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <LiquidCard variant="glass" padding="md">
            <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              <span>Budget Utilization Alerts ({fyAlerts.length})</span>
            </h3>
            {fyAlerts.length === 0 ? (
              <div className="py-8 text-center text-xs text-emerald-300 flex flex-col items-center gap-2">
                <CheckCircle2 className="w-6 h-6" />
                <span>All monitored expense budgets for {selectedFy?.code || 'this fiscal year'} are within threshold.</span>
              </div>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1 text-xs">
                {fyAlerts.map(al => (
                  <div
                    key={al.id}
                    className={`p-3 rounded-xl border ${
                      al.severity === 'over'
                        ? 'bg-rose-500/10 border-rose-500/35'
                        : 'bg-amber-500/10 border-amber-500/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-white truncate">
                        {al.label}
                        {al.isDraftPreview && <span className="ml-1.5 text-[10px] text-slate-300">(Draft preview)</span>}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                          al.severity === 'over' ? 'bg-rose-500/20 text-rose-200' : 'bg-amber-500/20 text-amber-200'
                        }`}
                      >
                        {al.utilizationPct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 mt-1 flex flex-wrap justify-between gap-2">
                      <span>{al.detail}</span>
                      <span className="font-mono">
                        Used {formatQAR(roundQAR(al.actualQAR + al.committedQAR))} / {formatQAR(al.budgetQAR)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </LiquidCard>

          <LiquidCard variant="glass" padding="md">
            <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-cyan-400" />
              <span>Versions &amp; Baseline Comparison</span>
            </h3>
            {!activeBudget ? (
              <p className="text-xs text-slate-400">Select a budget to inspect its versions.</p>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="space-y-1.5">
                  {seriesVersions.map(v => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedBudgetId(v.id)}
                      className={`w-full text-left p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer ${
                        v.id === activeBudget.id
                          ? 'bg-cyan-500/15 border-cyan-500/40'
                          : 'bg-slate-900/60 border-slate-800 hover:bg-slate-800/70'
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-white">
                          v{v.versionNumber} — {v.versionLabel}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Updated {formatDDMMYYYY(v.updatedAt.slice(0, 10))} by {v.updatedBy} • {v.lines.length} lines
                        </div>
                      </div>
                      <div className="text-right">
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${STATUS_BADGE[v.status]}`}>
                          {v.status}
                        </span>
                        <div className="font-mono text-[11px] text-slate-300 mt-1">Net {formatQAR(v.netBudgetQAR, 0)}</div>
                      </div>
                    </button>
                  ))}
                </div>

                {seriesVersions.length > 1 && (
                  <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-200">Compare {activeBudget.versionLabel} vs:</span>
                      <select
                        value={compareVersionId}
                        onChange={e => setCompareVersionId(e.target.value)}
                        className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white text-xs"
                      >
                        {seriesVersions
                          .filter(v => v.id !== activeBudget.id)
                          .map(v => (
                            <option key={v.id} value={v.id}>
                              v{v.versionNumber} — {v.versionLabel} ({v.status})
                            </option>
                          ))}
                      </select>
                    </div>
                    {compareBudget && (
                      <div className="grid grid-cols-3 gap-2 font-mono text-[11px] pt-1">
                        {[
                          { label: 'Revenue Δ', val: roundQAR(activeBudget.totalRevenueQAR - compareBudget.totalRevenueQAR) },
                          { label: 'Expense Δ', val: roundQAR(activeBudget.totalExpenseQAR - compareBudget.totalExpenseQAR) },
                          { label: 'Net Δ', val: roundQAR(activeBudget.netBudgetQAR - compareBudget.netBudgetQAR) },
                        ].map(d => (
                          <div key={d.label} className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                            <div className="text-slate-400 font-sans text-[10px]">{d.label}</div>
                            <div className="text-cyan-200 font-bold mt-0.5">
                              {d.val >= 0 ? '+' : ''}
                              {formatQAR(d.val)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </LiquidCard>

          {activeBudget && (
            <LiquidCard variant="glass" padding="md" className="lg:col-span-2">
              <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                <History className="w-4 h-4 text-purple-400" />
                <span>Revision History — {activeBudget.name} ({activeBudget.versionLabel})</span>
              </h3>
              <div className="overflow-x-auto border border-slate-800 rounded-xl">
                <table className="w-full text-xs">
                  <thead className="bg-slate-900 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="text-left px-3 py-2">Rev #</th>
                      <th className="text-left px-3 py-2">Date</th>
                      <th className="text-left px-3 py-2">User</th>
                      <th className="text-left px-3 py-2">Action</th>
                      <th className="text-left px-3 py-2">Summary</th>
                      <th className="text-right px-3 py-2">Revenue</th>
                      <th className="text-right px-3 py-2">Expenses</th>
                      <th className="text-right px-3 py-2">Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {[...(activeBudget.revisions || [])].reverse().map(rev => (
                      <tr key={rev.revisionNo}>
                        <td className="px-3 py-2 font-mono text-slate-300">#{rev.revisionNo}</td>
                        <td className="px-3 py-2 text-slate-300">{formatDDMMYYYY(rev.editedAt.slice(0, 10))}</td>
                        <td className="px-3 py-2 text-white">{rev.editedByName}</td>
                        <td className="px-3 py-2">
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-semibold text-cyan-300">
                            {rev.action}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-300">{rev.summary}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-200">{formatQAR(rev.totalRevenueQAR)}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-200">{formatQAR(rev.totalExpenseQAR)}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-300">{formatQAR(rev.netBudgetQAR)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </LiquidCard>
          )}
        </div>
      )}

      {/* Modal: Create New Budget */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Create Budget — {selectedFy?.code}</h3>
              <button type="button" onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-slate-400 mb-1">Budget Name</label>
                <input
                  type="text"
                  value={newName}
                  maxLength={140}
                  onChange={e => setNewName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Version Label</label>
                  <input
                    type="text"
                    value={newVersionLabel}
                    maxLength={60}
                    onChange={e => setNewVersionLabel(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Warning %</label>
                  <input
                    type="number"
                    min={10}
                    max={200}
                    value={newWarn}
                    onChange={e => setNewWarn(Number(e.target.value) || 80)}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Alert %</label>
                  <input
                    type="number"
                    min={10}
                    max={300}
                    value={newCrit}
                    onChange={e => setNewCrit(Number(e.target.value) || 100)}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
                  />
                </div>
              </div>
              {onSelectSubModule && (
                <div className="flex items-center justify-between text-[11px] text-slate-400 bg-slate-950/60 border border-slate-800 rounded-lg px-2.5 py-1.5">
                  <span>Default thresholds ({defaultBudgetCfg.warningThresholdPct}% / {defaultBudgetCfg.criticalThresholdPct}%) come from Rules &amp; Rates.</span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateModal(false);
                      onSelectSubModule('acc-rules');
                    }}
                    className="text-cyan-300 hover:underline font-semibold cursor-pointer"
                  >
                    Edit defaults
                  </button>
                </div>
              )}
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-slate-400 mb-1">Seed from Prior Year Actuals (optional)</label>
                  <select
                    value={newCopyFyId}
                    onChange={e => setNewCopyFyId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  >
                    <option value="">Start blank (0 lines)</option>
                    {fiscalYears.map(fy => (
                      <option key={fy.id} value={fy.id}>{fy.code} actuals</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Adjustment %</label>
                  <input
                    type="number"
                    step="0.5"
                    disabled={!newCopyFyId}
                    value={newCopyAdjPct}
                    onChange={e => setNewCopyAdjPct(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono disabled:opacity-50"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Notes / Assumptions</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreateModal(false)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={handleCreateBudget}
                className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {busyKey === 'create' ? 'Creating...' : 'Create Draft'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Copy Prior Actuals */}
      {showCopyModal && activeBudget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Copy Prior Actuals into {activeBudget.versionLabel}</h3>
              <button type="button" onClick={() => setShowCopyModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-slate-400 mb-1">Source Fiscal Year</label>
                <select
                  value={copySourceFyId}
                  onChange={e => setCopySourceFyId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
                >
                  {fiscalYears.map(fy => (
                    <option key={fy.id} value={fy.id}>{fy.code} ({fy.status})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Cost Centre (optional)</label>
                  <select value={copyCcFilter} onChange={e => setCopyCcFilter(e.target.value)} className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white">
                    <option value="">All</option>
                    {costCentreNames.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Project (optional)</label>
                  <select value={copyPrjFilter} onChange={e => setCopyPrjFilter(e.target.value)} className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white">
                    <option value="">All</option>
                    {projectNames.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Uplift / Cut (%)</label>
                  <input type="number" step="0.5" value={copyAdjPct} onChange={e => setCopyAdjPct(e.target.value)} className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono" />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Import Mode</label>
                  <select value={copyMode} onChange={e => setCopyMode(e.target.value as 'replace' | 'merge')} className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white">
                    <option value="replace">Replace existing draft lines</option>
                    <option value="merge">Merge with existing lines</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCopyModal(false)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 cursor-pointer">Cancel</button>
              <button type="button" disabled={busyKey !== null} onClick={handleCopyPriorActuals} className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer disabled:opacity-50">
                {busyKey === 'copy' ? 'Copying...' : 'Copy Actuals'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: New Version */}
      {showNewVerModal && activeBudget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Branch New Version from {activeBudget.versionLabel}</h3>
              <button type="button" onClick={() => setShowNewVerModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-slate-400 mb-1">New Version Label</label>
                <input type="text" maxLength={60} value={branchLabel} onChange={e => setBranchLabel(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Reason for Revision</label>
                <textarea rows={2} maxLength={200} value={branchSummary} onChange={e => setBranchSummary(e.target.value)} placeholder="e.g. Q2 reforecast after new project mobilization" className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowNewVerModal(false)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 cursor-pointer">Cancel</button>
              <button type="button" disabled={busyKey !== null} onClick={handleCreateNewVersion} className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer disabled:opacity-50">
                {busyKey === 'version' ? 'Creating...' : 'Create Draft Version'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Submit for Approval (Maker != Checker) */}
      {showSubmitModal && activeBudget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Submit Budget for Checker Approval</h3>
              <button type="button" onClick={() => setShowSubmitModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-300">
              Select approvers from the Employee Directory (workflow: <span className="font-mono text-cyan-300">accountingBudget</span>). Your own account is excluded to enforce Maker ≠ Checker.
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-slate-400 mb-1">Finance Checker (Required)</label>
                <select value={checkerEmpId} onChange={e => setCheckerEmpId(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white">
                  <option value="">Select employee...</option>
                  {eligibleCheckers.map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} {emp.designation ? `— ${emp.designation}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">GM Authorization (Optional)</label>
                <select value={gmEmpId} onChange={e => setGmEmpId(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white">
                  <option value="">None</option>
                  {eligibleCheckers.filter(e => e.id !== checkerEmpId).map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} {emp.designation ? `— ${emp.designation}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Submission Comment</label>
                <textarea rows={2} maxLength={200} value={submitComment} onChange={e => setSubmitComment(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowSubmitModal(false)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 cursor-pointer">Cancel</button>
              <button type="button" disabled={!checkerEmpId || busyKey !== null} onClick={handleSubmit} className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer disabled:opacity-50">
                {busyKey === 'submit' ? 'Submitting...' : 'Submit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Approve / Return */}
      {showDecisionModal && activeBudget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {showDecisionModal === 'approve' ? 'Approve & Activate Baseline' : 'Return Budget to Draft'}
              </h3>
              <button type="button" onClick={() => setShowDecisionModal(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-300">
              {showDecisionModal === 'approve'
                ? `Approving "${activeBudget.name}" (${activeBudget.versionLabel}) locks this version permanently and supersedes any previously active baseline in the same series.`
                : `Enter feedback explaining why "${activeBudget.name}" (${activeBudget.versionLabel}) is being returned to Draft.`}
            </p>
            <textarea
              rows={3}
              maxLength={220}
              value={decisionNote}
              onChange={e => setDecisionNote(e.target.value)}
              placeholder={showDecisionModal === 'approve' ? 'Approval comment (optional)' : 'Required return reason...'}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowDecisionModal(null)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 cursor-pointer">Cancel</button>
              <button
                type="button"
                disabled={busyKey !== null || (showDecisionModal === 'return' && !decisionNote.trim())}
                onClick={handleDecision}
                className={`px-4 py-1.5 rounded-lg text-white font-bold cursor-pointer disabled:opacity-50 ${
                  showDecisionModal === 'approve' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {busyKey === 'decision' ? 'Processing...' : showDecisionModal === 'approve' ? 'Confirm Approval' : 'Return to Draft'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
