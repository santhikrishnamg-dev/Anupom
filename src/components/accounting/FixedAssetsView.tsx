import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Building,
  Calculator,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FolderCog,
  HardHat,
  Layers,
  PackageCheck,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ApprovalWorkflowConfig, CompanyAsset, Employee } from '../../types';
import { LiquidCard } from '../../design-system/LiquidCard';
import { calculateAssetDepreciation } from '../../utils/assetDepreciation';
import { downloadBlobFile } from '../../utils/printIframe';
import { formatQAR, getQatarTodayISO, roundQAR, sanitizeCsvCell } from '../../utils/qatarDateMoney';
import {
  AccAccount,
  AccActor,
  AccAssetAccounting,
  AccAssetCategoryMapping,
  AccAssetCwip,
  AccAssetDepreciationRun,
  AccAssetDisposalPosting,
  AccCostCentreRef,
  AccDepreciationMethod,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  buildDefaultCategoryMapping,
  bulkInitialiseAssetOverlays,
  fetchAssetAccountingOverlays,
  fetchAssetCategoryMappings,
  fetchCwipItems,
  fetchDepreciationRuns,
  fetchDisposalPostings,
  fetchReadOnlyAssets,
  formatDDMMYYYY,
  getEffectiveBookDeprRule,
  getEffectiveTaxDeprRate,
  getTotalOverlayAccumDepr,
  KNOWN_ASSET_CATEGORIES,
  postMonthlyDepreciationRun,
  previewMonthlyDepreciationRun,
  sanitizeCategoryId,
  saveAssetCategoryMapping,
  seedDefaultAssetCategoryMappings,
} from '../../services/accounting';
import {
  AssetDisposalModal,
  AssetOverlayModal,
  CwipCostModal,
  CwipTransferModal,
} from './FixedAssetsModals';
import { JournalDetailModal } from './JournalDetailModal';

interface FixedAssetsViewProps {
  assets: CompanyAsset[];
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  costCentres: AccCostCentreRef[];
  workflowConfigs: ApprovalWorkflowConfig[];
  currentUser?: Employee | null;
  currentRole: string;
  actor: AccActor;
  canEdit: boolean;
  canPost: boolean;
  onSelectSubModule?: (subTabId: string) => void;
  onSettingsUpdated?: (next: AccSettings) => void;
  onRefreshLedger: () => Promise<void>;
}

type FaSubTab = 'register' | 'mappings' | 'depreciation' | 'disposals' | 'reports';
type FaReportKind = 'register' | 'deprSchedule' | 'disposals';

interface EditableCategoryDraft {
  category: string;
  costAccountId: string;
  accumDeprAccountId: string;
  deprExpenseAccountId: string;
  defaultMethod: AccDepreciationMethod;
  defaultUsefulLifeMonths: number;
  defaultAnnualRatePct: number;
  defaultTaxDeprRatePct: number;
}

function buildCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const head = headers.map(h => sanitizeCsvCell(h)).join(',');
  const body = rows.map(r => r.map(c => sanitizeCsvCell(c ?? '')).join(','));
  return `\uFEFF${[head, ...body].join('\r\n')}`;
}

export const FixedAssetsView: React.FC<FixedAssetsViewProps> = ({
  assets: hrAssets,
  accounts,
  fiscalYears,
  periods,
  journals,
  settings,
  rateSettings,
  costCentres,
  workflowConfigs,
  currentUser,
  currentRole,
  actor,
  canEdit,
  canPost,
  onSelectSubModule,
  onSettingsUpdated: _onSettingsUpdated,
  onRefreshLedger,
}) => {
  const todayISO = useMemo(() => getQatarTodayISO(), []);
  const [activeTab, setActiveTab] = useState<FaSubTab>('register');
  const [reportKind, setReportKind] = useState<FaReportKind>('register');

  const [assets, setAssets] = useState<CompanyAsset[]>(hrAssets);
  const [overlays, setOverlays] = useState<AccAssetAccounting[]>([]);
  const [categoryMappings, setCategoryMappings] = useState<AccAssetCategoryMapping[]>([]);
  const [deprRuns, setDeprRuns] = useState<AccAssetDepreciationRun[]>([]);
  const [disposals, setDisposals] = useState<AccAssetDisposalPosting[]>([]);
  const [cwipItems, setCwipItems] = useState<AccAssetCwip[]>([]);

  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Register filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [overlayFilter, setOverlayFilter] = useState<'ALL' | 'CONFIGURED' | 'UNMAPPED'>('ALL');

  // Category mapping inline drafts
  const [mappingDrafts, setMappingDrafts] = useState<Record<string, EditableCategoryDraft>>({});

  // Monthly depreciation run state
  const openPeriods = useMemo(
    () =>
      periods
        .filter(p => p.status !== 'Hard-close' && fiscalYears.some(f => f.id === p.fiscalYearId && f.status === 'Open'))
        .sort((a, b) => a.monthKey.localeCompare(b.monthKey)),
    [periods, fiscalYears]
  );
  const [runPeriodId, setRunPeriodId] = useState('');
  const [excludedAssetIds, setExcludedAssetIds] = useState<Set<string>>(new Set());
  const [runNotes, setRunNotes] = useState('');

  // Modals
  const [editingOverlayAsset, setEditingOverlayAsset] = useState<CompanyAsset | null>(null);
  const [disposingPair, setDisposingPair] = useState<{ asset: CompanyAsset; overlay: AccAssetAccounting } | null>(null);
  const [cwipCostModal, setCwipCostModal] = useState<{ open: boolean; existing?: AccAssetCwip | null }>({ open: false });
  const [transferringCwip, setTransferringCwip] = useState<AccAssetCwip | null>(null);
  const [inspectJournalId, setInspectJournalId] = useState<string | null>(null);

  useEffect(() => {
    if (!runPeriodId && openPeriods.length > 0) {
      const curKey = todayISO.slice(0, 7);
      const match = openPeriods.find(p => p.monthKey === curKey) || openPeriods[openPeriods.length - 1];
      setRunPeriodId(match.id);
    }
  }, [runPeriodId, openPeriods, todayISO]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [aList, oList, mList, rList, dList, cList] = await Promise.all([
        fetchReadOnlyAssets(hrAssets),
        fetchAssetAccountingOverlays(),
        fetchAssetCategoryMappings(),
        fetchDepreciationRuns(),
        fetchDisposalPostings(),
        fetchCwipItems(),
      ]);
      setAssets(aList);
      setOverlays(oList);
      setCategoryMappings(mList);
      setDeprRuns(rList);
      setDisposals(dList);
      setCwipItems(cList);
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to load Fixed Assets accounting records.' });
    } finally {
      setLoading(false);
    }
  }, [hrAssets]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const allCategories = useMemo(() => {
    const set = new Set<string>(KNOWN_ASSET_CATEGORIES);
    assets.forEach(a => {
      if (a.category) set.add(a.category);
    });
    categoryMappings.forEach(m => {
      if (m.category) set.add(m.category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [assets, categoryMappings]);

  useEffect(() => {
    const byId = new Map(categoryMappings.map(m => [m.id, m]));
    const next: Record<string, EditableCategoryDraft> = {};
    allCategories.forEach(cat => {
      const id = sanitizeCategoryId(cat);
      const src = byId.get(id) || buildDefaultCategoryMapping(cat, 'System Default', rateSettings);
      next[cat] = {
        category: cat,
        costAccountId: src.costAccountId,
        accumDeprAccountId: src.accumDeprAccountId,
        deprExpenseAccountId: src.deprExpenseAccountId,
        defaultMethod: src.defaultMethod,
        defaultUsefulLifeMonths: src.defaultUsefulLifeMonths,
        defaultAnnualRatePct: src.defaultAnnualRatePct,
        defaultTaxDeprRatePct: src.defaultTaxDeprRatePct,
      };
    });
    setMappingDrafts(next);
  }, [allCategories, categoryMappings, rateSettings]);

  const handleSuccess = async (msg: string, refreshLedger = true) => {
    setBanner({ type: 'success', text: msg });
    await loadData();
    if (refreshLedger) await onRefreshLedger();
  };

  const overlayMap = useMemo(() => new Map(overlays.map(o => [o.assetId, o])), [overlays]);
  const mappingIdSet = useMemo(() => new Set(categoryMappings.map(m => m.id)), [categoryMappings]);
  const disposalAssetSet = useMemo(() => new Set(disposals.map(d => d.assetId)), [disposals]);
  const accountMap = useMemo(() => new Map(accounts.map(a => [a.id, a])), [accounts]);
  const journalMap = useMemo(() => new Map(journals.map(j => [j.id, j])), [journals]);

  const assetPostingAccounts = useMemo(
    () =>
      accounts
        .filter(a => a.level === 'Posting' && a.active && a.type === 'Asset')
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [accounts]
  );

  const expensePostingAccounts = useMemo(
    () =>
      accounts
        .filter(
          a =>
            a.level === 'Posting' &&
            a.active &&
            (a.type === 'OperatingExpense' || a.type === 'COGS' || a.type === 'FinanceOther')
        )
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [accounts]
  );

  const activeAssets = useMemo(() => assets.filter(a => a.status !== 'Disposed'), [assets]);
  const unmappedActiveCount = useMemo(
    () => activeAssets.filter(a => !overlayMap.has(a.id)).length,
    [activeAssets, overlayMap]
  );

  const pendingDisposals = useMemo(
    () => assets.filter(a => (a.status === 'Disposed' || Boolean(a.disposalInfo)) && !disposalAssetSet.has(a.id)),
    [assets, disposalAssetSet]
  );

  const kpis = useMemo(() => {
    const hrCost = roundQAR(activeAssets.reduce((s, a) => s + Number(a.valueQAR ?? a.value ?? 0), 0));
    const capOverlays = overlays.filter(o => o.capitalised && !o.disposalPosted);
    const capAssetCost = roundQAR(
      capOverlays.reduce((s, o) => {
        const a = assets.find(x => x.id === o.assetId);
        return s + (a ? Number(a.valueQAR ?? a.value ?? 0) : 0);
      }, 0)
    );
    const glAccum = roundQAR(capOverlays.reduce((s, o) => s + getTotalOverlayAccumDepr(o), 0));
    const glNbv = Math.max(0, roundQAR(capAssetCost - glAccum));
    const activeCwip = cwipItems.filter(c => c.status === 'In Progress');
    const cwipTotal = roundQAR(activeCwip.reduce((s, c) => s + (c.accumulatedCostQAR || 0), 0));
    return {
      hrCost,
      hrCount: activeAssets.length,
      capCount: capOverlays.length,
      capAssetCost,
      glAccum,
      glNbv,
      cwipCount: activeCwip.length,
      cwipTotal,
      pendingDisposalsCount: pendingDisposals.length,
    };
  }, [activeAssets, overlays, assets, cwipItems, pendingDisposals]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter(a => {
      if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
      const hasOv = overlayMap.has(a.id);
      if (overlayFilter === 'CONFIGURED' && !hasOv) return false;
      if (overlayFilter === 'UNMAPPED' && hasOv) return false;
      if (!q) return true;
      return (
        (a.assetCode || '').toLowerCase().includes(q) ||
        (a.name || '').toLowerCase().includes(q) ||
        (a.serialNumber || '').toLowerCase().includes(q) ||
        (a.plateNumber || '').toLowerCase().includes(q) ||
        (a.category || '').toLowerCase().includes(q)
      );
    });
  }, [assets, search, categoryFilter, overlayFilter, overlayMap]);

  const selectedRunPeriod = useMemo(
    () => openPeriods.find(p => p.id === runPeriodId) || null,
    [openPeriods, runPeriodId]
  );

  const runPreview = useMemo(() => {
    if (!selectedRunPeriod) {
      return { lines: [], alreadyPostedCount: 0, totalDepreciationQAR: 0, totalTaxDepreciationQAR: 0, ruleVersionId: undefined };
    }
    return previewMonthlyDepreciationRun({
      assets,
      overlays,
      runs: deprRuns,
      period: selectedRunPeriod,
      categoryMappings,
      rateSettings,
    });
  }, [assets, overlays, deprRuns, selectedRunPeriod, categoryMappings, rateSettings]);

  useEffect(() => {
    setExcludedAssetIds(new Set());
  }, [runPeriodId]);

  const selectedRunLines = useMemo(
    () => runPreview.lines.filter(l => !excludedAssetIds.has(l.assetId)),
    [runPreview.lines, excludedAssetIds]
  );

  const selectedTotals = useMemo(
    () => ({
      book: roundQAR(selectedRunLines.reduce((s, l) => s + l.depreciationQAR, 0)),
      tax: roundQAR(selectedRunLines.reduce((s, l) => s + l.taxDepreciationQAR, 0)),
    }),
    [selectedRunLines]
  );

  // Actions
  const handleBulkInitialise = async () => {
    setBusyKey('bulk_init');
    setBanner(null);
    try {
      const count = await bulkInitialiseAssetOverlays({
        assets,
        existingOverlays: overlays,
        categoryMappings,
        rateSettings,
        markCapitalised: true,
        actor,
      });
      await handleSuccess(
        count > 0
          ? `Initialised capitalised accounting overlays for ${count} active HR asset(s).`
          : 'All active HR assets already have accounting overlays.',
        false
      );
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Bulk initialise failed.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSeedMappings = async () => {
    setBusyKey('seed_maps');
    setBanner(null);
    try {
      const count = await seedDefaultAssetCategoryMappings(
        assets.map(a => a.category),
        categoryMappings,
        actor
      );
      await handleSuccess(
        count > 0
          ? `Seeded ${count} default category-to-GL mapping(s).`
          : 'All categories already have saved GL mappings.',
        false
      );
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to seed category mappings.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveCategoryMapping = async (cat: string) => {
    const draft = mappingDrafts[cat];
    if (!draft) return;
    setBusyKey(`map_${cat}`);
    setBanner(null);
    try {
      await saveAssetCategoryMapping(draft, actor);
      await handleSuccess(`Saved GL mapping for "${cat}".`, false);
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || `Failed to save mapping for ${cat}.` });
    } finally {
      setBusyKey(null);
    }
  };

  const handlePostDeprRun = async () => {
    if (!selectedRunPeriod) return;
    const fy = fiscalYears.find(f => f.id === selectedRunPeriod.fiscalYearId);
    if (!fy) {
      setBanner({ type: 'error', text: 'Fiscal year not found for the selected period.' });
      return;
    }
    if (selectedRunLines.length === 0) {
      setBanner({ type: 'error', text: 'Select at least one eligible asset line to post.' });
      return;
    }
    setBusyKey('post_run');
    setBanner(null);
    try {
      const run = await postMonthlyDepreciationRun({
        fiscalYear: fy,
        period: selectedRunPeriod,
        lines: selectedRunLines,
        overlays,
        ruleVersionId: runPreview.ruleVersionId,
        notes: runNotes.trim() || undefined,
        actor,
      });
      setRunNotes('');
      await handleSuccess(
        `Posted ${selectedRunPeriod.label} depreciation run for ${run.assetCount} asset(s) — ${formatQAR(run.totalDepreciationQAR)} (${run.journalDocNo}).`,
        true
      );
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to post depreciation run.' });
    } finally {
      setBusyKey(null);
    }
  };

  const toggleAssetLine = (assetId: string) => {
    setExcludedAssetIds(prev => {
      const next = new Set(prev);
      if (next.has(assetId)) next.delete(assetId);
      else next.add(assetId);
      return next;
    });
  };

  // Report rows & exports
  const registerReportRows = useMemo(() => {
    return assets.map(a => {
      const ov = overlayMap.get(a.id);
      const cost = roundQAR(Number(a.valueQAR ?? a.value ?? 0));
      const hrDep = calculateAssetDepreciation(a);
      const glAccum = getTotalOverlayAccumDepr(ov);
      const glNbv = ov ? Math.max(0, roundQAR(cost - glAccum)) : 0;
      const taxAccum = ov ? roundQAR(ov.postedTaxAccumDeprQAR || 0) : 0;
      const taxNbv = ov ? Math.max(0, roundQAR(cost - taxAccum)) : 0;
      const costGl = ov ? accountMap.get(ov.costAccountId) : undefined;
      return { asset: a, ov, cost, hrDep, glAccum, glNbv, taxAccum, taxNbv, costGl };
    });
  }, [assets, overlayMap, accountMap]);

  const exportReportCsv = () => {
    if (reportKind === 'register') {
      const csv = buildCsv(
        [
          'Asset Code',
          'Asset Name',
          'Category',
          'HR Status',
          'Purchase Date',
          'Cost (QAR)',
          'Cost GL',
          'Method',
          'Book Rate %',
          'Tax Rate %',
          'Capitalised',
          'Opening Accum (QAR)',
          'GL Posted Accum (QAR)',
          'Total GL Accum (QAR)',
          'GL NBV (QAR)',
          'HR Ref NBV (QAR)',
        ],
        registerReportRows.map(r => [
          r.asset.assetCode,
          r.asset.name,
          r.asset.category,
          r.asset.status,
          formatDDMMYYYY(r.asset.purchaseDate),
          r.cost.toFixed(2),
          r.costGl ? `${r.costGl.code} ${r.costGl.nameEn}` : 'Unmapped',
          r.ov?.method || '',
          r.ov ? r.ov.annualDeprRatePct.toFixed(2) : '',
          r.ov ? r.ov.taxDeprRatePct.toFixed(2) : '',
          r.ov?.capitalised ? 'Yes' : 'No',
          r.ov ? (r.ov.openingAccumDeprQAR || 0).toFixed(2) : '0.00',
          r.ov ? (r.ov.postedAccumDeprQAR || 0).toFixed(2) : '0.00',
          r.glAccum.toFixed(2),
          r.ov ? r.glNbv.toFixed(2) : '',
          r.hrDep.currentValue.toFixed(2),
        ])
      );
      downloadBlobFile(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `Fixed_Asset_Register_${todayISO}.csv`);
      return;
    }

    if (reportKind === 'deprSchedule') {
      const csv = buildCsv(
        [
          'Asset Code',
          'Asset Name',
          'Category',
          'Cost (QAR)',
          'Book Rate %',
          'Tax Rate %',
          'Months Posted',
          'Book Accum Depr (QAR)',
          'Book NBV (QAR)',
          'Tax Posted Depr (QAR)',
          'Tax WDV (QAR)',
          'Book vs Tax Timing Diff (QAR)',
        ],
        registerReportRows
          .filter(r => r.ov)
          .map(r => [
            r.asset.assetCode,
            r.asset.name,
            r.asset.category,
            r.cost.toFixed(2),
            r.ov!.annualDeprRatePct.toFixed(2),
            r.ov!.taxDeprRatePct.toFixed(2),
            r.ov!.postedMonthKeys?.length || 0,
            r.glAccum.toFixed(2),
            r.glNbv.toFixed(2),
            r.taxAccum.toFixed(2),
            r.taxNbv.toFixed(2),
            roundQAR(r.glAccum - r.taxAccum).toFixed(2),
          ])
      );
      downloadBlobFile(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `Depreciation_Schedule_Book_vs_Tax_${todayISO}.csv`);
      return;
    }

    const csv = buildCsv(
      [
        'Disposal Date',
        'Asset Code',
        'Asset Name',
        'Category',
        'Reason',
        'Buyer / Recipient',
        'Cost (QAR)',
        'Accum Depr (QAR)',
        'NBV at Disposal (QAR)',
        'Sale Proceeds (QAR)',
        'Gain / (Loss) (QAR)',
        'Journal Ref',
      ],
      disposals.map(d => [
        formatDDMMYYYY(d.disposalDate),
        d.assetCode,
        d.assetName,
        d.category,
        d.reason,
        d.buyerOrRecipient || '',
        d.costQAR.toFixed(2),
        d.accumDeprQAR.toFixed(2),
        d.nbvAtDisposalQAR.toFixed(2),
        d.saleProceedsQAR.toFixed(2),
        d.gainLossQAR.toFixed(2),
        d.journalDocNo,
      ])
    );
    downloadBlobFile(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `Fixed_Asset_Disposals_${todayISO}.csv`);
  };

  const inspectedJournal = inspectJournalId ? journalMap.get(inspectJournalId) || null : null;

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">Fixed Assets Accounting</h2>
          <p className="text-xs text-slate-400">
            GL accounting overlay on read-only Company Assets master, category mappings, idempotent monthly depreciation (Book vs Qatar tax), disposals, and CWIP.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {canEdit && unmappedActiveCount > 0 && (
            <button
              type="button"
              disabled={busyKey === 'bulk_init'}
              onClick={() => void handleBulkInitialise()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {busyKey === 'bulk_init' ? 'Initialising...' : `Bulk Initialise Overlays (${unmappedActiveCount})`}
            </button>
          )}
          {canPost && (
            <button
              type="button"
              onClick={() => setCwipCostModal({ open: true, existing: null })}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400"
            >
              <Plus className="w-3.5 h-3.5" />
              New CWIP Project
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">HR Asset Cost</div>
          <div className="mt-1 text-lg font-bold text-white tabular-nums">{formatQAR(kpis.hrCost)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{kpis.hrCount} active HR assets</div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Capitalised Cost</div>
          <div className="mt-1 text-lg font-bold text-cyan-300 tabular-nums">{formatQAR(kpis.capAssetCost)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{kpis.capCount} overlays capitalised</div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">GL Accum. Depr</div>
          <div className="mt-1 text-lg font-bold text-amber-300 tabular-nums">{formatQAR(kpis.glAccum)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{deprRuns.length} monthly run(s)</div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">GL Net Book Value</div>
          <div className="mt-1 text-lg font-bold text-emerald-300 tabular-nums">{formatQAR(kpis.glNbv)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Cost less GL accum.</div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Active CWIP</div>
          <div className="mt-1 text-lg font-bold text-purple-300 tabular-nums">{formatQAR(kpis.cwipTotal)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{kpis.cwipCount} in progress</div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Pending Disposals</div>
          <div className="mt-1 text-lg font-bold text-rose-300 tabular-nums">{kpis.pendingDisposalsCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{disposals.length} posted to GL</div>
        </LiquidCard>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-2">
        {(
          [
            { id: 'register', label: `Asset Register & Overlays (${assets.length})`, icon: Building },
            { id: 'mappings', label: `Category GL Mappings (${categoryMappings.length})`, icon: FolderCog },
            { id: 'depreciation', label: `Monthly Depreciation Run (${deprRuns.length})`, icon: Calculator },
            {
              id: 'disposals',
              label: `Disposals & CWIP (${pendingDisposals.length + kpis.cwipCount})`,
              icon: HardHat,
            },
            { id: 'reports', label: 'Reports & CSV', icon: FileSpreadsheet },
          ] as const
        ).map(tab => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                active
                  ? 'bg-cyan-500/20 text-cyan-100 border-cyan-400/50'
                  : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ASSET REGISTER & OVERLAYS */}
      {activeTab === 'register' && (
        <LiquidCard className="p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search code, asset name, serial, plate..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-white"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-slate-200"
            >
              <option value="ALL">All Categories</option>
              {allCategories.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={overlayFilter}
              onChange={e => setOverlayFilter(e.target.value as 'ALL' | 'CONFIGURED' | 'UNMAPPED')}
              className="px-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-slate-200"
            >
              <option value="ALL">All Overlays</option>
              <option value="CONFIGURED">Configured ({overlays.length})</option>
              <option value="UNMAPPED">Not Configured</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3">Asset</th>
                  <th className="py-2 pr-3">Category / Date</th>
                  <th className="py-2 pr-3 text-right">Cost (QAR)</th>
                  <th className="py-2 pr-3">Method / Rates</th>
                  <th className="py-2 pr-3 text-right">HR Ref NBV</th>
                  <th className="py-2 pr-3 text-right">GL Accum</th>
                  <th className="py-2 pr-3 text-right">GL NBV</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Overlay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 tabular-nums">
                {filteredAssets.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-400">
                      {loading ? 'Loading company assets...' : 'No assets match your filters.'}
                    </td>
                  </tr>
                ) : (
                  filteredAssets.map(a => {
                    const ov = overlayMap.get(a.id);
                    const cost = roundQAR(Number(a.valueQAR ?? a.value ?? 0));
                    const hrRef = calculateAssetDepreciation(a);
                    const glAccum = getTotalOverlayAccumDepr(ov);
                    const glNbv = ov ? Math.max(0, roundQAR(cost - glAccum)) : 0;
                    const costGl = ov ? accountMap.get(ov.costAccountId) : undefined;
                    return (
                      <tr key={a.id} className="hover:bg-white/[0.03]">
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-white">{a.name}</div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {a.assetCode}{a.plateNumber ? ` • Plate ${a.plateNumber}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">
                          <div>{a.category}</div>
                          <div className="text-[10px] text-slate-400">{formatDDMMYYYY(a.purchaseDate)}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-medium text-white whitespace-nowrap">{formatQAR(cost)}</td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {ov ? (
                            <div>
                              <div className="text-slate-200 text-[11px]">
                                {ov.method === 'ReducingBalance' ? 'RB' : 'SL'} • {ov.annualDeprRatePct}% / Tax {ov.taxDeprRatePct}%
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {costGl ? costGl.code : ov.costAccountId}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-500 text-[11px]">Unmapped</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-right text-slate-300 whitespace-nowrap">{formatQAR(hrRef.currentValue)}</td>
                        <td className="py-2.5 pr-3 text-right text-amber-200 whitespace-nowrap">
                          {ov ? formatQAR(glAccum) : '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-semibold text-emerald-200 whitespace-nowrap">
                          {ov ? formatQAR(glNbv) : '—'}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {ov?.disposalPosted || disposalAssetSet.has(a.id) ? (
                            <span className="px-2 py-0.5 rounded text-[10px] border border-purple-500/35 bg-purple-500/15 text-purple-200">
                              Disposed (GL)
                            </span>
                          ) : ov?.capitalised ? (
                            <span className="px-2 py-0.5 rounded text-[10px] border border-emerald-500/35 bg-emerald-500/15 text-emerald-200">
                              Capitalised
                            </span>
                          ) : ov ? (
                            <span className="px-2 py-0.5 rounded text-[10px] border border-amber-500/35 bg-amber-500/15 text-amber-200">
                              Draft Overlay
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] border border-white/10 bg-white/5 text-slate-400">
                              HR Only
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => setEditingOverlayAsset(a)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-white/15 bg-white/5 text-slate-100 hover:bg-white/10"
                              >
                                <Edit3 className="w-3 h-3" />
                                {ov ? 'Edit' : 'Configure'}
                              </button>
                            )}
                            {canPost && ov && !ov.disposalPosted && !disposalAssetSet.has(a.id) && (
                              <button
                                type="button"
                                onClick={() => setDisposingPair({ asset: a, overlay: ov })}
                                title="Post disposal journal to GL"
                                className="p-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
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
      )}

      {/* TAB 2: CATEGORY GL MAPPINGS */}
      {activeTab === 'mappings' && (
        <LiquidCard className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-white">Asset Category → GL Account Defaults</h3>
                {(() => {
                  const taxRules = Object.values(rateSettings?.rules || {}).filter(r => r.ruleType === 'TAX_DEPRECIATION');
                  const reviewed = taxRules.filter(r => Boolean(r.reviewedOn));
                  const allReviewed = taxRules.length > 0 && reviewed.length === taxRules.length;
                  const latest = reviewed.sort((a, b) => String(b.reviewedOn || '').localeCompare(String(a.reviewedOn || '')))[0];
                  return allReviewed && latest?.reviewedOn ? (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-semibold">
                      Reviewed {formatDDMMYYYY(latest.reviewedOn)}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                      Review in Rules &amp; Rates
                    </span>
                  );
                })()}
              </div>
              <p className="text-[11px] text-slate-400">
                Edit GL account mappings here. Book depreciation methods and Qatar Tax depreciation rates are governed centrally in Rules &amp; Rates.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onSelectSubModule && (
                <button
                  type="button"
                  onClick={() => onSelectSubModule('acc-rules')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Edit Rates in Rules &amp; Rates
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  disabled={busyKey === 'seed_maps'}
                  onClick={() => void handleSeedMappings()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                >
                  <PackageCheck className="w-3.5 h-3.5" />
                  {busyKey === 'seed_maps' ? 'Seeding...' : 'Seed Default Mappings'}
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-2">Category</th>
                  <th className="py-2 pr-2">Cost GL</th>
                  <th className="py-2 pr-2">Accum. Depr GL</th>
                  <th className="py-2 pr-2">Depr Expense GL</th>
                  <th className="py-2 pr-2">Method (Rules)</th>
                  <th className="py-2 pr-2 w-20 text-right">Book %</th>
                  <th className="py-2 pr-2 w-20 text-right">Tax %</th>
                  <th className="py-2 text-right">Save GL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {allCategories.map(cat => {
                  const d = mappingDrafts[cat];
                  if (!d) return null;
                  const saved = mappingIdSet.has(sanitizeCategoryId(cat));
                  const effBook = getEffectiveBookDeprRule(rateSettings, categoryMappings, cat);
                  const effTax = getEffectiveTaxDeprRate(rateSettings, categoryMappings, cat);
                  const update = (patch: Partial<EditableCategoryDraft>) =>
                    setMappingDrafts(prev => ({ ...prev, [cat]: { ...prev[cat], ...patch } }));
                  return (
                    <tr key={cat}>
                      <td className="py-2 pr-2 whitespace-nowrap">
                        <div className="font-semibold text-white">{cat}</div>
                        <div className={`text-[10px] ${saved ? 'text-emerald-300' : 'text-amber-300'}`}>
                          {saved ? 'Saved' : 'Default (unsaved)'}
                        </div>
                      </td>
                      <td className="py-2 pr-2">
                        <select
                          disabled={!canEdit}
                          value={d.costAccountId}
                          onChange={e => update({ costAccountId: e.target.value })}
                          className="w-44 px-2 py-1.5 rounded-lg bg-slate-900/70 border border-white/10 text-[11px] text-white disabled:opacity-60"
                        >
                          {assetPostingAccounts.map(a => (
                            <option key={a.id} value={a.id}>
                              {a.code} — {a.nameEn}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-2">
                        <select
                          disabled={!canEdit}
                          value={d.accumDeprAccountId}
                          onChange={e => update({ accumDeprAccountId: e.target.value })}
                          className="w-44 px-2 py-1.5 rounded-lg bg-slate-900/70 border border-white/10 text-[11px] text-white disabled:opacity-60"
                        >
                          {assetPostingAccounts.map(a => (
                            <option key={a.id} value={a.id}>
                              {a.code} — {a.nameEn}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-2">
                        <select
                          disabled={!canEdit}
                          value={d.deprExpenseAccountId}
                          onChange={e => update({ deprExpenseAccountId: e.target.value })}
                          className="w-44 px-2 py-1.5 rounded-lg bg-slate-900/70 border border-white/10 text-[11px] text-white disabled:opacity-60"
                        >
                          {expensePostingAccounts.map(a => (
                            <option key={a.id} value={a.id}>
                              {a.code} — {a.nameEn}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-2 text-[11px] text-slate-300 whitespace-nowrap">
                        {effBook.value.method === 'ReducingBalance' ? 'Reducing Bal' : 'Straight Line'}
                      </td>
                      <td className="py-2 pr-2 text-right font-mono text-[11px] text-cyan-200 tabular-nums">
                        {effBook.value.annualDeprRatePct}%
                      </td>
                      <td className="py-2 pr-2 text-right font-mono text-[11px] text-amber-200 tabular-nums">
                        {effTax.taxDeprRatePct}%
                      </td>
                      <td className="py-2 text-right">
                        {canEdit && (
                          <button
                            type="button"
                            disabled={busyKey === `map_${cat}`}
                            onClick={() => void handleSaveCategoryMapping(cat)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white/10 text-white hover:bg-white/15 disabled:opacity-40"
                          >
                            <Save className="w-3 h-3" />
                            Save
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      )}

      {/* TAB 3: MONTHLY DEPRECIATION RUN */}
      {activeTab === 'depreciation' && (
        <div className="space-y-5">
          <LiquidCard className="p-4 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">Preview & Post Monthly Depreciation Run</h3>
                <p className="text-[11px] text-slate-400">
                  Idempotent per asset per YYYY-MM. Already-posted assets for the selected month are skipped automatically.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={runPeriodId}
                  onChange={e => setRunPeriodId(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-white"
                >
                  {openPeriods.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.monthKey})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={runNotes}
                  onChange={e => setRunNotes(e.target.value)}
                  placeholder="Optional voucher note..."
                  className="px-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-white w-48"
                />
                {canPost && (
                  <button
                    type="button"
                    disabled={!selectedRunPeriod || selectedRunLines.length === 0 || busyKey === 'post_run'}
                    onClick={() => void handlePostDeprRun()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {busyKey === 'post_run' ? 'Posting...' : `Post Run (${selectedRunLines.length})`}
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="px-2.5 py-1 rounded-lg border border-cyan-500/35 bg-cyan-500/10 text-cyan-200 tabular-nums">
                Selected Book Depr: <strong>{formatQAR(selectedTotals.book)}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg border border-purple-500/35 bg-purple-500/10 text-purple-200 tabular-nums">
                Tax Depr Memo: <strong>{formatQAR(selectedTotals.tax)}</strong>
              </span>
              {runPreview.alreadyPostedCount > 0 && (
                <span className="px-2.5 py-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-200">
                  {runPreview.alreadyPostedCount} asset(s) already posted for {selectedRunPeriod?.monthKey}
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-2 w-8">
                      <input
                        type="checkbox"
                        checked={runPreview.lines.length > 0 && excludedAssetIds.size === 0}
                        onChange={e =>
                          setExcludedAssetIds(
                            e.target.checked ? new Set() : new Set(runPreview.lines.map(l => l.assetId))
                          )
                        }
                        className="rounded border-white/20 bg-slate-900 text-cyan-400"
                      />
                    </th>
                    <th className="py-2 pr-3">Asset</th>
                    <th className="py-2 pr-3">Category / Method</th>
                    <th className="py-2 pr-3 text-right">Days</th>
                    <th className="py-2 pr-3 text-right">Cost</th>
                    <th className="py-2 pr-3 text-right">Prior Accum</th>
                    <th className="py-2 pr-3 text-right">Book Depr</th>
                    <th className="py-2 pr-3 text-right">Tax Depr</th>
                    <th className="py-2 text-right">Closing NBV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 tabular-nums">
                  {runPreview.lines.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400">
                        {runPreview.alreadyPostedCount > 0
                          ? `All eligible capitalised assets have already been depreciated for ${selectedRunPeriod?.label}.`
                          : 'No eligible capitalised assets to depreciate for this period. Bulk-initialise overlays first.'}
                      </td>
                    </tr>
                  ) : (
                    runPreview.lines.map(l => {
                      const checked = !excludedAssetIds.has(l.assetId);
                      return (
                        <tr key={l.assetId} className={checked ? 'hover:bg-white/[0.03]' : 'opacity-45'}>
                          <td className="py-2 pr-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleAssetLine(l.assetId)}
                              className="rounded border-white/20 bg-slate-900 text-cyan-400"
                            />
                          </td>
                          <td className="py-2 pr-3">
                            <div className="font-semibold text-white">{l.assetName}</div>
                            <div className="text-[10px] font-mono text-slate-400">{l.assetCode}</div>
                          </td>
                          <td className="py-2 pr-3 text-slate-300">
                            {l.category} • {l.method === 'ReducingBalance' ? 'RB' : 'SL'}
                          </td>
                          <td className="py-2 pr-3 text-right text-slate-300">{l.activeDays}</td>
                          <td className="py-2 pr-3 text-right text-slate-200">{l.costQAR.toFixed(2)}</td>
                          <td className="py-2 pr-3 text-right text-slate-400">{l.priorAccumDeprQAR.toFixed(2)}</td>
                          <td className="py-2 pr-3 text-right font-semibold text-cyan-200">{l.depreciationQAR.toFixed(2)}</td>
                          <td className="py-2 pr-3 text-right text-purple-200">{l.taxDepreciationQAR.toFixed(2)}</td>
                          <td className="py-2 text-right text-emerald-200">{l.closingNbvQAR.toFixed(2)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </LiquidCard>

          <LiquidCard className="p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">Posted Depreciation Run History ({deprRuns.length})</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Month</th>
                    <th className="py-2 pr-3">Period</th>
                    <th className="py-2 pr-3 text-right">Assets</th>
                    <th className="py-2 pr-3 text-right">Book Depr (QAR)</th>
                    <th className="py-2 pr-3 text-right">Tax Depr (QAR)</th>
                    <th className="py-2 pr-3">Posted By</th>
                    <th className="py-2 text-right">FA Voucher</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 tabular-nums">
                  {deprRuns.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400">
                        No depreciation runs posted yet.
                      </td>
                    </tr>
                  ) : (
                    deprRuns.map(r => (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-3 font-mono text-white">{r.monthKey}</td>
                        <td className="py-2.5 pr-3 text-slate-300">{r.periodLabel}</td>
                        <td className="py-2.5 pr-3 text-right text-slate-200">{r.assetCount}</td>
                        <td className="py-2.5 pr-3 text-right font-semibold text-cyan-200">{formatQAR(r.totalDepreciationQAR)}</td>
                        <td className="py-2.5 pr-3 text-right text-purple-200">{formatQAR(r.totalTaxDepreciationQAR)}</td>
                        <td className="py-2.5 pr-3 text-slate-300">
                          {r.postedBy} • {formatDDMMYYYY(r.runDate)}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => setInspectJournalId(r.journalId)}
                            className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300 hover:underline"
                          >
                            {r.journalDocNo}
                            <ExternalLink className="w-3 h-3" />
                          </button>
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

      {/* TAB 4: DISPOSALS & CWIP */}
      {activeTab === 'disposals' && (
        <div className="space-y-5">
          {/* Unposted Disposed HR Assets Queue */}
          <LiquidCard className="p-4 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-white">Disposed HR Assets Pending GL Posting ({pendingDisposals.length})</h3>
              <p className="text-[11px] text-slate-400">
                Assets marked Disposed in the read-only Company Assets register awaiting derecognition & gain/loss posting.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Asset</th>
                    <th className="py-2 pr-3">Disposal Date / Reason</th>
                    <th className="py-2 pr-3 text-right">Cost</th>
                    <th className="py-2 pr-3 text-right">Proceeds (HR)</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 tabular-nums">
                  {pendingDisposals.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        No unposted disposed assets. You can also dispose any configured asset from the Register tab.
                      </td>
                    </tr>
                  ) : (
                    pendingDisposals.map(a => {
                      const ov = overlayMap.get(a.id);
                      return (
                        <tr key={a.id}>
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-white">{a.name}</div>
                            <div className="text-[10px] font-mono text-slate-400">{a.assetCode}</div>
                          </td>
                          <td className="py-2.5 pr-3 text-slate-300">
                            {formatDDMMYYYY(a.disposalInfo?.disposalDate)} • {a.disposalInfo?.reason || 'Disposed'}
                          </td>
                          <td className="py-2.5 pr-3 text-right text-white">{formatQAR(Number(a.valueQAR ?? a.value ?? 0))}</td>
                          <td className="py-2.5 pr-3 text-right text-emerald-200">
                            {formatQAR(Number(a.disposalInfo?.saleValueQAR || 0))}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            {ov ? (
                              canPost ? (
                                <button
                                  type="button"
                                  onClick={() => setDisposingPair({ asset: a, overlay: ov })}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-500/20 text-rose-100 border border-rose-500/35 hover:bg-rose-500/30"
                                >
                                  Post Disposal JV
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-500">Pending</span>
                              )
                            ) : canEdit ? (
                              <button
                                type="button"
                                onClick={() => setEditingOverlayAsset(a)}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                              >
                                Configure Overlay First
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-500">No overlay</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </LiquidCard>

          {/* CWIP Register */}
          <LiquidCard className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-purple-300" />
                  Capital Work-in-Progress (CWIP) Register ({cwipItems.length})
                </h3>
                <p className="text-[11px] text-slate-400">
                  Accumulate construction or commissioning spend in CWIP GL and transfer to Property, Plant & Equipment once ready for use.
                </p>
              </div>
              {canPost && (
                <button
                  type="button"
                  onClick={() => setCwipCostModal({ open: true, existing: null })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-purple-500/20 text-purple-100 border border-purple-500/35 hover:bg-purple-500/30"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New CWIP
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Code / Title</th>
                    <th className="py-2 pr-3">Category / Project</th>
                    <th className="py-2 pr-3">Start Date</th>
                    <th className="py-2 pr-3 text-right">Entries</th>
                    <th className="py-2 pr-3 text-right">Accumulated Cost</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 tabular-nums">
                  {cwipItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400">
                        No CWIP projects recorded yet.
                      </td>
                    </tr>
                  ) : (
                    cwipItems.map(c => (
                      <tr key={c.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-white">{c.title}</div>
                          <div className="text-[10px] font-mono text-purple-200">{c.code}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300">
                          {c.category}{c.project ? ` • ${c.project}` : ''}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">{formatDDMMYYYY(c.startDate)}</td>
                        <td className="py-2.5 pr-3 text-right text-slate-300">{c.entries?.length || 0}</td>
                        <td className="py-2.5 pr-3 text-right font-semibold text-white">{formatQAR(c.accumulatedCostQAR)}</td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              c.status === 'Capitalised'
                                ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35'
                                : 'bg-amber-500/15 text-amber-200 border-amber-500/35'
                            }`}
                          >
                            {c.status}
                          </span>
                          {c.linkedAssetCode && <div className="text-[10px] font-mono text-slate-400">→ {c.linkedAssetCode}</div>}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          {c.status === 'In Progress' && canPost ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setCwipCostModal({ open: true, existing: c })}
                                className="px-2 py-1 rounded-lg text-[11px] font-semibold border border-white/15 bg-white/5 text-slate-100 hover:bg-white/10"
                              >
                                + Add Cost
                              </button>
                              <button
                                type="button"
                                onClick={() => setTransferringCwip(c)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-500/35 hover:bg-emerald-500/30"
                              >
                                <ArrowRightLeft className="w-3 h-3" />
                                Transfer to PPE
                              </button>
                            </div>
                          ) : c.transferJournalId ? (
                            <button
                              type="button"
                              onClick={() => setInspectJournalId(c.transferJournalId!)}
                              className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300 hover:underline"
                            >
                              {c.transferJournalDocNo}
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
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

      {/* TAB 5: REPORTS & CSV */}
      {activeTab === 'reports' && (
        <LiquidCard className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'register', label: 'Fixed Asset Register' },
                  { id: 'deprSchedule', label: 'Depreciation Schedule (Book vs Tax)' },
                  { id: 'disposals', label: `Disposals Register (${disposals.length})` },
                ] as const
              ).map(r => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setReportKind(r.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                    reportKind === r.id
                      ? 'bg-cyan-500/20 text-cyan-100 border-cyan-400/50'
                      : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={exportReportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>

          {reportKind === 'register' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Cost GL</th>
                    <th className="py-2 pr-3 text-right">Cost</th>
                    <th className="py-2 pr-3 text-right">GL Accum</th>
                    <th className="py-2 pr-3 text-right">GL NBV</th>
                    <th className="py-2 text-right">HR Ref NBV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {registerReportRows.map(r => (
                    <tr key={r.asset.id}>
                      <td className="py-2 pr-3 font-mono text-white">{r.asset.assetCode}</td>
                      <td className="py-2 pr-3 text-slate-200">{r.asset.name}</td>
                      <td className="py-2 pr-3 text-slate-300">{r.asset.category}</td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-slate-400">{r.costGl ? r.costGl.code : '—'}</td>
                      <td className="py-2 pr-3 text-right text-white">{r.cost.toFixed(2)}</td>
                      <td className="py-2 pr-3 text-right text-amber-200">{r.glAccum.toFixed(2)}</td>
                      <td className="py-2 pr-3 text-right text-emerald-200 font-semibold">{r.ov ? r.glNbv.toFixed(2) : '—'}</td>
                      <td className="py-2 text-right text-slate-300">{r.hrDep.currentValue.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {reportKind === 'deprSchedule' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Asset</th>
                    <th className="py-2 pr-3 text-right">Cost</th>
                    <th className="py-2 pr-3 text-right">Book % / Tax %</th>
                    <th className="py-2 pr-3 text-right">Months</th>
                    <th className="py-2 pr-3 text-right">Book Accum</th>
                    <th className="py-2 pr-3 text-right">Book NBV</th>
                    <th className="py-2 pr-3 text-right">Tax Accum</th>
                    <th className="py-2 pr-3 text-right">Tax WDV</th>
                    <th className="py-2 text-right">Timing Diff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {registerReportRows
                    .filter(r => r.ov)
                    .map(r => (
                      <tr key={r.asset.id}>
                        <td className="py-2 pr-3">
                          <div className="text-white font-medium">{r.asset.name}</div>
                          <div className="text-[10px] font-mono text-slate-400">{r.asset.assetCode}</div>
                        </td>
                        <td className="py-2 pr-3 text-right text-white">{r.cost.toFixed(2)}</td>
                        <td className="py-2 pr-3 text-right text-slate-300">
                          {r.ov!.annualDeprRatePct}% / {r.ov!.taxDeprRatePct}%
                        </td>
                        <td className="py-2 pr-3 text-right text-slate-300">{r.ov!.postedMonthKeys?.length || 0}</td>
                        <td className="py-2 pr-3 text-right text-cyan-200">{r.glAccum.toFixed(2)}</td>
                        <td className="py-2 pr-3 text-right text-emerald-200">{r.glNbv.toFixed(2)}</td>
                        <td className="py-2 pr-3 text-right text-purple-200">{r.taxAccum.toFixed(2)}</td>
                        <td className="py-2 pr-3 text-right text-slate-200">{r.taxNbv.toFixed(2)}</td>
                        <td className="py-2 text-right font-semibold text-amber-200">
                          {roundQAR(r.glAccum - r.taxAccum).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}

          {reportKind === 'disposals' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Asset</th>
                    <th className="py-2 pr-3">Reason / Buyer</th>
                    <th className="py-2 pr-3 text-right">Cost</th>
                    <th className="py-2 pr-3 text-right">Accum Depr</th>
                    <th className="py-2 pr-3 text-right">NBV</th>
                    <th className="py-2 pr-3 text-right">Proceeds</th>
                    <th className="py-2 pr-3 text-right">Gain / (Loss)</th>
                    <th className="py-2 text-right">Journal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {disposals.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400">
                        No posted asset disposals yet.
                      </td>
                    </tr>
                  ) : (
                    disposals.map(d => (
                      <tr key={d.id}>
                        <td className="py-2 pr-3 text-slate-300 whitespace-nowrap">{formatDDMMYYYY(d.disposalDate)}</td>
                        <td className="py-2 pr-3">
                          <div className="text-white font-medium">{d.assetName}</div>
                          <div className="text-[10px] font-mono text-slate-400">{d.assetCode}</div>
                        </td>
                        <td className="py-2 pr-3 text-slate-300">
                          {d.reason}{d.buyerOrRecipient ? ` • ${d.buyerOrRecipient}` : ''}
                        </td>
                        <td className="py-2 pr-3 text-right text-white">{d.costQAR.toFixed(2)}</td>
                        <td className="py-2 pr-3 text-right text-amber-200">{d.accumDeprQAR.toFixed(2)}</td>
                        <td className="py-2 pr-3 text-right text-slate-200">{d.nbvAtDisposalQAR.toFixed(2)}</td>
                        <td className="py-2 pr-3 text-right text-cyan-200">{d.saleProceedsQAR.toFixed(2)}</td>
                        <td
                          className={`py-2 pr-3 text-right font-semibold ${
                            d.gainLossQAR >= 0 ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          {d.gainLossQAR >= 0 ? `+${d.gainLossQAR.toFixed(2)}` : d.gainLossQAR.toFixed(2)}
                        </td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() => setInspectJournalId(d.journalId)}
                            className="inline-flex items-center gap-1 font-mono text-[11px] text-cyan-300 hover:underline"
                          >
                            {d.journalDocNo}
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </LiquidCard>
      )}

      {/* Modals */}
      {editingOverlayAsset && (
        <AssetOverlayModal
          asset={editingOverlayAsset}
          existing={overlayMap.get(editingOverlayAsset.id) || null}
          categoryMappings={categoryMappings}
          accounts={accounts}
          fiscalYears={fiscalYears}
          periods={periods}
          costCentres={costCentres}
          settings={settings}
          rateSettings={rateSettings}
          actor={actor}
          onClose={() => setEditingOverlayAsset(null)}
          onSaved={async msg => {
            setEditingOverlayAsset(null);
            await handleSuccess(msg, true);
          }}
        />
      )}

      {disposingPair && (
        <AssetDisposalModal
          asset={disposingPair.asset}
          overlay={disposingPair.overlay}
          accounts={accounts}
          fiscalYears={fiscalYears}
          periods={periods}
          settings={settings}
          actor={actor}
          onClose={() => setDisposingPair(null)}
          onPosted={async msg => {
            setDisposingPair(null);
            await handleSuccess(msg, true);
          }}
        />
      )}

      {cwipCostModal.open && (
        <CwipCostModal
          existing={cwipCostModal.existing || null}
          existingCount={cwipItems.length}
          accounts={accounts}
          fiscalYears={fiscalYears}
          periods={periods}
          costCentres={costCentres}
          settings={settings}
          actor={actor}
          onClose={() => setCwipCostModal({ open: false })}
          onPosted={async msg => {
            setCwipCostModal({ open: false });
            await handleSuccess(msg, true);
          }}
        />
      )}

      {transferringCwip && (
        <CwipTransferModal
          cwip={transferringCwip}
          assets={assets}
          accounts={accounts}
          fiscalYears={fiscalYears}
          periods={periods}
          rateSettings={rateSettings}
          actor={actor}
          onClose={() => setTransferringCwip(null)}
          onTransferred={async msg => {
            setTransferringCwip(null);
            await handleSuccess(msg, true);
          }}
        />
      )}

      {inspectedJournal && (
        <JournalDetailModal
          journal={inspectedJournal}
          periods={periods}
          settings={settings}
          workflowConfigs={workflowConfigs}
          currentUser={currentUser}
          currentRole={currentRole}
          actor={actor}
          canEdit={false}
          canPostOrReverse={canPost}
          onClose={() => setInspectJournalId(null)}
          onEditDraft={() => setInspectJournalId(null)}
          onSelectLinkedJournalId={id => setInspectJournalId(id)}
          onActionCompleted={async msg => {
            setInspectJournalId(null);
            await handleSuccess(msg, true);
          }}
        />
      )}
    </div>
  );
};
