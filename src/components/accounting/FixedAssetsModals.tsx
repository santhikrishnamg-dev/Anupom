import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Building2,
  HardHat,
  Trash2,
  X,
} from 'lucide-react';
import { CompanyAsset } from '../../types';
import { calculateAssetDepreciation } from '../../utils/assetDepreciation';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import {
  AccAccount,
  AccActor,
  AccAssetAccounting,
  AccAssetCategoryMapping,
  AccAssetCwip,
  AccCostCentreRef,
  AccDepreciationMethod,
  AccFiscalYear,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  buildDefaultCategoryMapping,
  createOrAddCwipCost,
  formatDDMMYYYY,
  getEffectiveBookDeprRule,
  getEffectiveTaxDeprRate,
  getTotalOverlayAccumDepr,
  KNOWN_ASSET_CATEGORIES,
  normalizeToIsoDate,
  postAssetDisposal,
  sanitizeCategoryId,
  saveAssetAccountingOverlay,
  transferCwipToPpe,
} from '../../services/accounting';

// ============================================================================
// 1. ASSET ACCOUNTING OVERLAY MODAL (read-only CompanyAsset never edited)
// ============================================================================

interface AssetOverlayModalProps {
  asset: CompanyAsset;
  existing?: AccAssetAccounting | null;
  categoryMappings: AccAssetCategoryMapping[];
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  costCentres: AccCostCentreRef[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  actor: AccActor;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}

export const AssetOverlayModal: React.FC<AssetOverlayModalProps> = ({
  asset,
  existing,
  categoryMappings,
  accounts,
  fiscalYears,
  periods,
  costCentres,
  settings,
  rateSettings,
  actor,
  onClose,
  onSaved,
}) => {
  const catDefault = useMemo(() => {
    const id = sanitizeCategoryId(asset.category);
    return categoryMappings.find(m => m.id === id) || buildDefaultCategoryMapping(asset.category, 'System Default', rateSettings);
  }, [asset.category, categoryMappings, rateSettings]);

  const effBookRule = useMemo(
    () => getEffectiveBookDeprRule(rateSettings, categoryMappings, asset.category),
    [rateSettings, categoryMappings, asset.category]
  );
  const effTaxRule = useMemo(
    () => getEffectiveTaxDeprRate(rateSettings, categoryMappings, asset.category),
    [rateSettings, categoryMappings, asset.category]
  );

  const hrCalc = useMemo(() => calculateAssetDepreciation(asset), [asset]);
  const openPeriods = useMemo(
    () => periods.filter(p => p.status === 'Open' && fiscalYears.some(f => f.id === p.fiscalYearId && f.status === 'Open')),
    [periods, fiscalYears]
  );
  const postingAccounts = useMemo(
    () => accounts.filter(a => a.level === 'Posting' && a.active).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [accounts]
  );

  const [costAccountId, setCostAccountId] = useState(existing?.costAccountId || catDefault.costAccountId);
  const [accumDeprAccountId, setAccumDeprAccountId] = useState(existing?.accumDeprAccountId || catDefault.accumDeprAccountId);
  const [deprExpenseAccountId, setDeprExpenseAccountId] = useState(existing?.deprExpenseAccountId || catDefault.deprExpenseAccountId);
  const [method, setMethod] = useState<AccDepreciationMethod>(existing?.method || effBookRule.value.method || catDefault.defaultMethod);
  const [annualDeprRatePct, setAnnualDeprRatePct] = useState<number>(
    existing?.annualDeprRatePct ?? asset.annualDepreciationPct ?? effBookRule.value.annualDeprRatePct ?? catDefault.defaultAnnualRatePct
  );
  const [usefulLifeMonths, setUsefulLifeMonths] = useState<number>(
    existing?.usefulLifeMonths ?? effBookRule.value.usefulLifeMonths ?? catDefault.defaultUsefulLifeMonths
  );
  const [taxDeprRatePct, setTaxDeprRatePct] = useState<number>(
    existing?.taxDeprRatePct ?? effTaxRule.taxDeprRatePct ?? catDefault.defaultTaxDeprRatePct
  );
  const [capitalised, setCapitalised] = useState<boolean>(existing?.capitalised ?? true);
  const [capitalisationDate, setCapitalisationDate] = useState<string>(
    existing?.capitalisationDate || normalizeToIsoDate(asset.purchaseDate, getQatarTodayISO())
  );
  const [openingAccumDeprQAR, setOpeningAccumDeprQAR] = useState<number>(existing?.openingAccumDeprQAR || 0);
  const [costCentre, setCostCentre] = useState<string>(existing?.costCentre || asset.costCenter || asset.department || '');
  const [notes, setNotes] = useState<string>(existing?.notes || '');
  const [postCapitalisationJv, setPostCapitalisationJv] = useState(false);
  const [capitalisationOffsetAccountId, setCapitalisationOffsetAccountId] = useState(
    settings.defaultMappings.defaultBankAccountId || settings.defaultMappings.openingBalanceEquityAccountId || 'acc_1113'
  );
  const [periodId, setPeriodId] = useState(openPeriods[0]?.id || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const period = openPeriods.find(p => p.id === periodId) || null;
    const fy = period ? fiscalYears.find(f => f.id === period.fiscalYearId) || null : null;
    setBusy(true);
    setError(null);
    try {
      const saved = await saveAssetAccountingOverlay({
        asset,
        existing,
        costAccountId,
        accumDeprAccountId,
        deprExpenseAccountId,
        method,
        usefulLifeMonths,
        annualDeprRatePct,
        taxDeprRatePct,
        capitalised,
        capitalisationDate,
        openingAccumDeprQAR,
        costCentre,
        notes,
        postCapitalisationJv,
        capitalisationOffsetAccountId,
        fiscalYear: fy,
        period,
        actor,
      });
      await onSaved(
        `Saved GL overlay for ${asset.assetCode}${saved.capitalisationJournalDocNo && postCapitalisationJv ? ` and posted capitalisation JV ${saved.capitalisationJournalDocNo}` : ''}.`
      );
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save asset accounting overlay.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-cyan-400" />
              <span>Fixed Asset Accounting Overlay</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {asset.assetCode} — {asset.name} ({asset.category}). Existing HR asset record is read-only.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Read-only snapshot from CompanyAsset + calculateAssetDepreciation */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-[11px]">
          <div>
            <div className="text-slate-400">Purchase Cost</div>
            <div className="font-mono font-bold text-white">{formatQAR(hrCalc.purchaseValue)}</div>
          </div>
          <div>
            <div className="text-slate-400">Salvage Value</div>
            <div className="font-mono text-slate-200">{formatQAR(hrCalc.salvageValue)}</div>
          </div>
          <div>
            <div className="text-slate-400">Purchase Date</div>
            <div className="text-slate-200">{formatDDMMYYYY(normalizeToIsoDate(asset.purchaseDate, ''))}</div>
          </div>
          <div>
            <div className="text-slate-400">HR Ref. Accum Depr</div>
            <div className="font-mono text-cyan-300">{formatQAR(hrCalc.accumulatedDepreciation)}</div>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="sm:col-span-2">
            <label className="block text-slate-300 font-semibold mb-1">PPE Cost GL Account *</label>
            <select value={costAccountId} onChange={e => setCostAccountId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
              {postingAccounts.map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Accumulated Depreciation GL *</label>
            <select value={accumDeprAccountId} onChange={e => setAccumDeprAccountId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
              {postingAccounts.map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Depreciation Expense GL *</label>
            <select value={deprExpenseAccountId} onChange={e => setDeprExpenseAccountId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
              {postingAccounts.map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Depreciation Method</label>
            <select value={method} onChange={e => setMethod(e.target.value as AccDepreciationMethod)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
              <option value="StraightLine">Straight-Line (Daily / 365)</option>
              <option value="ReducingBalance">Reducing Balance</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Useful Life (Months)</label>
            <input type="number" min={1} max={600} value={usefulLifeMonths} onChange={e => setUsefulLifeMonths(Number(e.target.value || 60))} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Annual Book Rate (%)</label>
            <input
              type="number"
              step="0.01"
              min={0}
              max={100}
              value={annualDeprRatePct}
              onChange={e => {
                const r = Number(e.target.value || 0);
                setAnnualDeprRatePct(r);
                if (r > 0) setUsefulLifeMonths(Math.max(12, Math.round((100 / r) * 12)));
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Qatar Tax Depreciation Rate (%)</label>
            <input type="number" step="0.01" min={0} max={100} value={taxDeprRatePct} onChange={e => setTaxDeprRatePct(Number(e.target.value || 0))} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Capitalisation Date</label>
            <input type="date" value={capitalisationDate} onChange={e => setCapitalisationDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Opening Accum. Depr (QAR)</label>
            <input type="number" step="0.01" min={0} value={openingAccumDeprQAR} onChange={e => setOpeningAccumDeprQAR(Number(e.target.value || 0))} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Cost Centre</label>
            <select value={costCentre} onChange={e => setCostCentre(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
              <option value="">— Optional —</option>
              {costCentres.map(cc => <option key={cc.id} value={cc.name}>{cc.code} — {cc.name}</option>)}
            </select>
          </div>
          <div className="flex flex-col justify-end">
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 cursor-pointer">
              <input type="checkbox" checked={capitalised} onChange={e => setCapitalised(e.target.checked)} className="rounded border-slate-600" />
              <span className="text-slate-200 font-semibold">Capitalised (Eligible for Depr)</span>
            </label>
          </div>
        </div>

        {!existing?.capitalisationJournalId && hrCalc.purchaseValue > 0 && (
          <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs space-y-2.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={postCapitalisationJv} onChange={e => setPostCapitalisationJv(e.target.checked)} className="rounded border-slate-600" />
              <span className="font-bold text-cyan-200">Post Capitalisation JV now (Dr PPE Cost / Cr Offset {formatQAR(hrCalc.purchaseValue)})</span>
            </label>
            {postCapitalisationJv && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-slate-300 mb-1">Offset Account (Bank / AP / CWIP / Opening)</label>
                  <select value={capitalisationOffsetAccountId} onChange={e => setCapitalisationOffsetAccountId(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                    {postingAccounts.map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Open Period</label>
                  <select value={periodId} onChange={e => setPeriodId(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                    {openPeriods.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="text-xs">
          <label className="block text-slate-300 mb-1">Notes</label>
          <input type="text" value={notes} onChange={e => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'Saving...' : 'Save Asset Overlay'}
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// 2. ASSET DISPOSAL GL POSTING MODAL
// ============================================================================

interface AssetDisposalModalProps {
  asset: CompanyAsset;
  overlay: AccAssetAccounting;
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  settings: AccSettings;
  actor: AccActor;
  onClose: () => void;
  onPosted: (message: string) => Promise<void>;
}

export const AssetDisposalModal: React.FC<AssetDisposalModalProps> = ({
  asset,
  overlay,
  accounts,
  fiscalYears,
  periods,
  settings,
  actor,
  onClose,
  onPosted,
}) => {
  const openOrSoftPeriods = useMemo(
    () => periods.filter(p => p.status !== 'Hard-close' && fiscalYears.some(f => f.id === p.fiscalYearId && f.status === 'Open')),
    [periods, fiscalYears]
  );
  const assetAccounts = useMemo(
    () => accounts.filter(a => a.level === 'Posting' && a.active && a.type === 'Asset').sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [accounts]
  );

  const costQAR = roundQAR(Math.max(0, Number(asset.valueQAR ?? asset.value ?? 0)));
  const defaultAccum = getTotalOverlayAccumDepr(overlay);
  const defaultProceeds = roundQAR(Number(asset.disposalInfo?.saleValueQAR || 0));
  const rawDate = normalizeToIsoDate(asset.disposalInfo?.disposalDate, getQatarTodayISO());
  const initialPeriod = openOrSoftPeriods.find(p => rawDate >= p.startDate && rawDate <= p.endDate) || openOrSoftPeriods[0];

  const [accumDeprQAR, setAccumDeprQAR] = useState(defaultAccum);
  const [saleProceedsQAR, setSaleProceedsQAR] = useState(defaultProceeds);
  const [proceedsAccountId, setProceedsAccountId] = useState(settings.defaultMappings.defaultBankAccountId || 'acc_1113');
  const [periodId, setPeriodId] = useState(initialPeriod?.id || '');
  const [disposalDate, setDisposalDate] = useState(
    initialPeriod && (rawDate < initialPeriod.startDate || rawDate > initialPeriod.endDate) ? initialPeriod.endDate : rawDate
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nbv = roundQAR(Math.max(0, costQAR - Math.min(costQAR, accumDeprQAR)));
  const gainLoss = roundQAR(saleProceedsQAR - nbv);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const period = openOrSoftPeriods.find(p => p.id === periodId);
    const fy = period ? fiscalYears.find(f => f.id === period.fiscalYearId) : null;
    if (!period || !fy) {
      setError('Select an Open or Soft-close accounting period.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const rec = await postAssetDisposal({
        asset,
        overlay,
        proceedsAccountId: saleProceedsQAR > 0 ? proceedsAccountId : undefined,
        overrideSaleProceedsQAR: saleProceedsQAR,
        overrideAccumDeprQAR: accumDeprQAR,
        disposalDate,
        fiscalYear: fy,
        period,
        settings,
        actor,
      });
      await onPosted(`Posted disposal of ${asset.assetCode} (${rec.journalDocNo}) — ${rec.gainLossQAR >= 0 ? 'Gain' : 'Loss'} ${formatQAR(Math.abs(rec.gainLossQAR))}.`);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to post asset disposal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-400" />
              <span>Post Asset Disposal to GL</span>
            </h3>
            <p className="text-xs text-slate-400">
              {asset.assetCode} — {asset.name} ({asset.disposalInfo?.reason || 'Disposed'})
              {asset.disposalInfo?.buyerOrRecipient ? ` • Buyer: ${asset.disposalInfo.buyerOrRecipient}` : ''}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">{error}</div>}

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Period *</label>
            <select
              value={periodId}
              onChange={e => {
                setPeriodId(e.target.value);
                const p = openOrSoftPeriods.find(x => x.id === e.target.value);
                if (p && (disposalDate < p.startDate || disposalDate > p.endDate)) setDisposalDate(p.endDate);
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {openOrSoftPeriods.map(p => <option key={p.id} value={p.id}>{p.label} ({p.status})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Disposal Date *</label>
            <input type="date" required value={disposalDate} onChange={e => setDisposalDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Accum. Depr to Reverse (QAR)</label>
            <input type="number" step="0.01" min={0} max={costQAR} value={accumDeprQAR} onChange={e => setAccumDeprQAR(Number(e.target.value || 0))} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Sale Proceeds (QAR)</label>
            <input type="number" step="0.01" min={0} value={saleProceedsQAR} onChange={e => setSaleProceedsQAR(Number(e.target.value || 0))} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono" />
          </div>
          {saleProceedsQAR > 0 && (
            <div className="col-span-2">
              <label className="block text-slate-300 font-semibold mb-1">Proceeds Account (Bank / Cash / Receivable) *</label>
              <select value={proceedsAccountId} onChange={e => setProceedsAccountId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                {assetAccounts.map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
              </select>
            </div>
          )}
        </div>

        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1 text-xs font-mono">
          <div className="flex justify-between text-slate-300"><span>Original Cost (Cr)</span><span>{formatQAR(costQAR)}</span></div>
          <div className="flex justify-between text-slate-300"><span>Less: Accum. Depreciation (Dr)</span><span>({formatQAR(accumDeprQAR)})</span></div>
          <div className="flex justify-between text-white font-semibold border-t border-slate-800 pt-1"><span>Net Book Value (NBV)</span><span>{formatQAR(nbv)}</span></div>
          <div className="flex justify-between text-cyan-300"><span>Sale Proceeds (Dr)</span><span>{formatQAR(saleProceedsQAR)}</span></div>
          <div className={`flex justify-between font-black border-t border-slate-800 pt-1 ${gainLoss >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
            <span>{gainLoss >= 0 ? 'Gain on Disposal (Cr 7115)' : 'Loss on Disposal (Dr 7115)'}</span>
            <span>{formatQAR(Math.abs(gainLoss))}</span>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'Posting...' : 'Post Disposal JV'}
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// 3. CWIP COST ADDITION MODAL
// ============================================================================

interface CwipCostModalProps {
  existing?: AccAssetCwip | null;
  existingCount: number;
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  costCentres: AccCostCentreRef[];
  settings: AccSettings;
  actor: AccActor;
  onClose: () => void;
  onPosted: (message: string) => Promise<void>;
}

export const CwipCostModal: React.FC<CwipCostModalProps> = ({
  existing,
  existingCount,
  accounts,
  fiscalYears,
  periods,
  costCentres,
  settings,
  actor,
  onClose,
  onPosted,
}) => {
  const openPeriods = useMemo(
    () => periods.filter(p => p.status === 'Open' && fiscalYears.some(f => f.id === p.fiscalYearId && f.status === 'Open')),
    [periods, fiscalYears]
  );
  const postingAccounts = useMemo(
    () => accounts.filter(a => a.level === 'Posting' && a.active).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [accounts]
  );
  const todayISO = getQatarTodayISO();
  const initialPeriod = openPeriods.find(p => todayISO >= p.startDate && todayISO <= p.endDate) || openPeriods[0];

  const [title, setTitle] = useState(existing?.title || '');
  const [category, setCategory] = useState(existing?.category || 'Office Assets');
  const [costCentre, setCostCentre] = useState(existing?.costCentre || '');
  const [project, setProject] = useState(existing?.project || '');
  const [periodId, setPeriodId] = useState(initialPeriod?.id || '');
  const [entryDate, setEntryDate] = useState(initialPeriod ? (todayISO >= initialPeriod.startDate && todayISO <= initialPeriod.endDate ? todayISO : initialPeriod.startDate) : todayISO);
  const [description, setDescription] = useState('');
  const [amountQAR, setAmountQAR] = useState(0);
  const [offsetAccountId, setOffsetAccountId] = useState(settings.defaultMappings.defaultBankAccountId || 'acc_1113');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const period = openPeriods.find(p => p.id === periodId);
    const fy = period ? fiscalYears.find(f => f.id === period.fiscalYearId) : null;
    if (!period || !fy) {
      setError('Select an Open accounting period.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const rec = await createOrAddCwipCost({
        existing,
        title,
        category,
        project,
        costCentre,
        entryDate,
        description,
        amountQAR,
        offsetAccountId,
        fiscalYear: fy,
        period,
        existingCount,
        settings,
        actor,
      });
      await onPosted(`Posted CWIP addition ${formatQAR(amountQAR)} to ${rec.code} — ${rec.title}.`);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to post CWIP addition.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <h3 className="text-base font-black text-white flex items-center gap-2">
            <HardHat className="w-4 h-4 text-amber-400" />
            <span>{existing ? `Add Cost to ${existing.code}` : 'New Capital Work in Progress (CWIP)'}</span>
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">{error}</div>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {!existing && (
            <>
              <div className="sm:col-span-2">
                <label className="block text-slate-300 font-semibold mb-1">CWIP Project / Asset Title *</label>
                <input type="text" required value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g., Office Fit-Out Phase 2" className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Target Category</label>
                <select value={category} onChange={e => setCategory(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                  {KNOWN_ASSET_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Cost Centre</label>
                <select value={costCentre} onChange={e => setCostCentre(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
                  <option value="">— Optional —</option>
                  {costCentres.map(cc => <option key={cc.id} value={cc.name}>{cc.code} — {cc.name}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-300 font-semibold mb-1">Project Reference</label>
                <input type="text" value={project} onChange={e => setProject(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
              </div>
            </>
          )}
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Open Period *</label>
            <select
              value={periodId}
              onChange={e => {
                setPeriodId(e.target.value);
                const p = openPeriods.find(x => x.id === e.target.value);
                if (p && (entryDate < p.startDate || entryDate > p.endDate)) setEntryDate(p.startDate);
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {openPeriods.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Entry Date *</label>
            <input type="date" required value={entryDate} onChange={e => setEntryDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-slate-300 font-semibold mb-1">Cost Description *</label>
            <input type="text" required value={description} onChange={e => setDescription(e.target.value)} placeholder="e.g., Milestone 1 electrical works" className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Amount (QAR) *</label>
            <input type="number" step="0.01" min="0.01" required value={amountQAR || ''} onChange={e => setAmountQAR(Number(e.target.value || 0))} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Credit Account (Bank / AP) *</label>
            <select value={offsetAccountId} onChange={e => setOffsetAccountId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
              {postingAccounts.map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy || amountQAR <= 0} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'Posting...' : 'Post CWIP Entry'}
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// 4. TRANSFER CWIP TO PPE MODAL
// ============================================================================

interface CwipTransferModalProps {
  cwip: AccAssetCwip;
  assets: CompanyAsset[];
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  rateSettings?: AccRateSettings | null;
  actor: AccActor;
  onClose: () => void;
  onTransferred: (message: string) => Promise<void>;
}

export const CwipTransferModal: React.FC<CwipTransferModalProps> = ({
  cwip,
  assets,
  accounts,
  fiscalYears,
  periods,
  rateSettings,
  actor,
  onClose,
  onTransferred,
}) => {
  const openOrSoftPeriods = useMemo(
    () => periods.filter(p => p.status !== 'Hard-close' && fiscalYears.some(f => f.id === p.fiscalYearId && f.status === 'Open')),
    [periods, fiscalYears]
  );
  const ppeAccounts = useMemo(
    () => accounts.filter(a => a.level === 'Posting' && a.active && a.type === 'Asset' && a.id !== cwip.cwipAccountId).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [accounts, cwip.cwipAccountId]
  );
  const todayISO = getQatarTodayISO();
  const initialPeriod = openOrSoftPeriods.find(p => todayISO >= p.startDate && todayISO <= p.endDate) || openOrSoftPeriods[0];

  const defaultTarget = buildDefaultCategoryMapping(cwip.category, 'System Default', rateSettings).costAccountId;
  const [targetCostAccountId, setTargetCostAccountId] = useState(
    ppeAccounts.some(a => a.id === defaultTarget) ? defaultTarget : ppeAccounts[0]?.id || ''
  );
  const [linkedAssetId, setLinkedAssetId] = useState('');
  const [periodId, setPeriodId] = useState(initialPeriod?.id || '');
  const [transferDate, setTransferDate] = useState(initialPeriod?.endDate || todayISO);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCostAccount = ppeAccounts.find(a => a.id === targetCostAccountId);
    const period = openOrSoftPeriods.find(p => p.id === periodId);
    const fy = period ? fiscalYears.find(f => f.id === period.fiscalYearId) : null;
    if (!targetCostAccount || !period || !fy) {
      setError('Select target PPE account and accounting period.');
      return;
    }
    const linkedAsset = linkedAssetId ? assets.find(a => a.id === linkedAssetId) || null : null;
    setBusy(true);
    setError(null);
    try {
      const res = await transferCwipToPpe({
        cwip,
        targetCostAccount,
        linkedAsset,
        transferDate,
        fiscalYear: fy,
        period,
        notes,
        actor,
      });
      await onTransferred(`Capitalised CWIP ${cwip.code} (${formatQAR(cwip.accumulatedCostQAR)}) to ${targetCostAccount.code} (${res.journalDocNo}).`);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to transfer CWIP to PPE.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-emerald-400" />
              <span>Capitalise CWIP {cwip.code} to PPE</span>
            </h3>
            <p className="text-xs text-slate-400">
              {cwip.title} • Balance: <strong className="text-emerald-300 font-mono">{formatQAR(cwip.accumulatedCostQAR)}</strong>
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">{error}</div>}

        <div className="space-y-3 text-xs">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Target PPE Cost GL Account (Debit) *</label>
            <select value={targetCostAccountId} onChange={e => setTargetCostAccountId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
              {ppeAccounts.map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Link Existing Read-Only Asset (Optional)</label>
            <select value={linkedAssetId} onChange={e => setLinkedAssetId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
              <option value="">— None —</option>
              {assets.filter(a => a.status !== 'Disposed').map(a => (
                <option key={a.id} value={a.id}>{a.assetCode} — {a.name} ({a.category})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Period *</label>
              <select
                value={periodId}
                onChange={e => {
                  setPeriodId(e.target.value);
                  const p = openOrSoftPeriods.find(x => x.id === e.target.value);
                  if (p) setTransferDate(p.endDate);
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                {openOrSoftPeriods.map(p => <option key={p.id} value={p.id}>{p.label} ({p.status})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Capitalisation Date *</label>
              <input type="date" required value={transferDate} onChange={e => setTransferDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            </div>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Notes</label>
            <input type="text" value={notes} onChange={e => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'Transferring...' : 'Transfer CWIP → PPE'}
          </button>
        </div>
      </form>
    </div>
  );
};
