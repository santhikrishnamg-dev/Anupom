import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  writeBatch,
} from 'firebase/firestore';
import {
  cleanForFirestore,
  db,
  handleFirestoreError,
  isFirestoreQuotaExhausted,
  OperationType,
} from '../../firebase';
import { CompanyAsset } from '../../types';
import {
  calculateAssetDepreciation,
  DEFAULT_ASSET_DEPRECIATION_PCT,
  DEFAULT_VEHICLE_DEPRECIATION_PCT,
  isVehicleAsset,
} from '../../utils/assetDepreciation';
import { diffDaysISO, roundQAR } from '../../utils/qatarDateMoney';
import { addAuditLogToBatch } from './accountingAuditService';
import {
  AccAccount,
  AccActor,
  AccAssetAccounting,
  AccAssetCategoryMapping,
  AccAssetCwip,
  AccAssetDepreciationLine,
  AccAssetDepreciationRun,
  AccAssetDisposalPosting,
  AccDepreciationMethod,
  AccFiscalYear,
  AccPeriod,
  AccRateSettings,
  AccSettings,
} from './accountingTypes';
import { normalizeToIsoDate } from './arService';
import { assertModuleMappingsValid } from './mappingHealthService';
import { JournalLineInput, postToLedger } from './postingEngine';
import { getEffectiveBookDeprRule, getEffectiveTaxDeprRate } from './rateRulesService';

const ASSETS_READONLY_COL = 'assets';
const ASSET_OVERLAYS_COL = 'acc_asset_accounting';
const ASSET_CAT_MAPS_COL = 'acc_asset_category_mappings';
const DEPR_RUNS_COL = 'acc_asset_depreciation_runs';
const DISPOSALS_COL = 'acc_asset_disposal_postings';
const CWIP_COL = 'acc_asset_cwip';

function makeSafeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function sanitizeCategoryId(category: string): string {
  return `cat_${category.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 56) || 'other'}`;
}

export const KNOWN_ASSET_CATEGORIES: string[] = [
  'IT Equipment',
  'Vehicles',
  'Tools & Machinery',
  'Safety & PPE',
  'Mobile & Connectivity',
  'Office Furniture',
  'Office Equipment',
  'Office Assets',
  'Appliances',
  'Fixtures',
  'Equipment & Vehicles',
  'Tools & Other Equipment',
  'Other',
];

export function buildDefaultCategoryMapping(
  category: string,
  actorName: string = 'System Default',
  rateSettings?: AccRateSettings | null
): AccAssetCategoryMapping {
  const low = category.toLowerCase();
  let costAccountId = 'acc_1217';
  let accumDeprAccountId = 'acc_1218';
  let ratePct = DEFAULT_ASSET_DEPRECIATION_PCT;
  let taxRatePct = 15; // Typical Qatar GTA executive regulations pool rate
  let method: AccDepreciationMethod = 'StraightLine';
  let lifeMonths = Math.max(12, Math.round((100 / ratePct) * 12));

  if (low.includes('vehicle')) {
    costAccountId = 'acc_1221';
    accumDeprAccountId = 'acc_1222';
    ratePct = DEFAULT_VEHICLE_DEPRECIATION_PCT;
    taxRatePct = 20;
  } else if (low.includes('it ') || low === 'it equipment' || low.includes('mobile')) {
    costAccountId = 'acc_1219';
    accumDeprAccountId = 'acc_1220';
    ratePct = 33.33;
    taxRatePct = 33.33;
  } else if (low.includes('furniture') || low.includes('fixture')) {
    costAccountId = 'acc_1215';
    accumDeprAccountId = 'acc_1216';
    ratePct = 15;
    taxRatePct = 15;
  } else if (low.includes('tool') || low.includes('machinery') || low.includes('safety')) {
    costAccountId = 'acc_1223';
    accumDeprAccountId = 'acc_1224';
    ratePct = 15;
    taxRatePct = 15;
  }

  if (rateSettings) {
    const effBook = getEffectiveBookDeprRule(rateSettings, undefined, category);
    const effTax = getEffectiveTaxDeprRate(rateSettings, undefined, category);
    method = effBook.value.method;
    lifeMonths = effBook.value.usefulLifeMonths;
    ratePct = effBook.value.annualDeprRatePct;
    taxRatePct = effTax.taxDeprRatePct;
  } else {
    lifeMonths = Math.max(12, Math.round((100 / ratePct) * 12));
  }

  return {
    id: sanitizeCategoryId(category),
    category,
    costAccountId,
    accumDeprAccountId,
    deprExpenseAccountId: 'acc_6120',
    defaultMethod: method,
    defaultUsefulLifeMonths: lifeMonths,
    defaultAnnualRatePct: ratePct,
    defaultTaxDeprRatePct: taxRatePct,
    updatedAt: new Date().toISOString(),
    updatedBy: actorName,
  };
}

// ============================================================================
// READ FETCHERS (existing `assets` collection is STRICTLY READ-ONLY)
// ============================================================================

export async function fetchReadOnlyAssets(hrFallback: CompanyAsset[] = []): Promise<CompanyAsset[]> {
  const map = new Map<string, CompanyAsset>();
  (hrFallback || []).forEach(a => {
    if (a?.id) map.set(a.id, a);
  });
  if (!isFirestoreQuotaExhausted()) {
    try {
      const snap = await getDocs(collection(db, ASSETS_READONLY_COL));
      snap.docs.forEach(d => {
        const data = d.data() as CompanyAsset & { _deleted?: boolean };
        if (data && !data._deleted) {
          map.set(data.id || d.id, { ...data, id: data.id || d.id });
        }
      });
    } catch {
      // Fallback to HRContext snapshot
    }
  }
  return Array.from(map.values()).sort((a, b) => (a.assetCode || '').localeCompare(b.assetCode || ''));
}

export async function fetchAssetAccountingOverlays(): Promise<AccAssetAccounting[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(collection(db, ASSET_OVERLAYS_COL));
    return snap.docs.map(d => d.data() as AccAssetAccounting);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, ASSET_OVERLAYS_COL);
    throw err;
  }
}

export async function fetchAssetCategoryMappings(): Promise<AccAssetCategoryMapping[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(collection(db, ASSET_CAT_MAPS_COL));
    return snap.docs.map(d => d.data() as AccAssetCategoryMapping);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, ASSET_CAT_MAPS_COL);
    throw err;
  }
}

export async function fetchDepreciationRuns(): Promise<AccAssetDepreciationRun[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, DEPR_RUNS_COL), orderBy('postedAt', 'desc')));
    return snap.docs.map(d => d.data() as AccAssetDepreciationRun);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, DEPR_RUNS_COL);
    throw err;
  }
}

export async function fetchDisposalPostings(): Promise<AccAssetDisposalPosting[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, DISPOSALS_COL), orderBy('postedAt', 'desc')));
    return snap.docs.map(d => d.data() as AccAssetDisposalPosting);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, DISPOSALS_COL);
    throw err;
  }
}

export async function fetchCwipItems(): Promise<AccAssetCwip[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const snap = await getDocs(query(collection(db, CWIP_COL), orderBy('createdAt', 'desc')));
    return snap.docs.map(d => d.data() as AccAssetCwip);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, CWIP_COL);
    throw err;
  }
}

// ============================================================================
// 1. CATEGORY-TO-GL MAPPINGS & PER-ASSET ACCOUNTING OVERLAY
// ============================================================================

export async function saveAssetCategoryMapping(
  mapping: Omit<AccAssetCategoryMapping, 'id' | 'updatedAt' | 'updatedBy'>,
  actor: AccActor
): Promise<AccAssetCategoryMapping> {
  const id = sanitizeCategoryId(mapping.category);
  const payload: AccAssetCategoryMapping = cleanForFirestore({
    ...mapping,
    id,
    defaultUsefulLifeMonths: Math.max(1, Math.trunc(Number(mapping.defaultUsefulLifeMonths || 60))),
    defaultAnnualRatePct: Math.max(0, Math.min(100, Number(mapping.defaultAnnualRatePct || 0))),
    defaultTaxDeprRatePct: Math.max(0, Math.min(100, Number(mapping.defaultTaxDeprRatePct || 0))),
    updatedAt: new Date().toISOString(),
    updatedBy: actor.userName,
  });
  const batch = writeBatch(db);
  batch.set(doc(db, ASSET_CAT_MAPS_COL, id), payload);
  addAuditLogToBatch(batch, {
    actor,
    action: 'SAVE_ASSET_CATEGORY_MAPPING',
    entityType: 'AccAssetCategoryMapping',
    entityId: id,
    summary: `Mapped asset category "${mapping.category}" (Rate ${payload.defaultAnnualRatePct}% book / ${payload.defaultTaxDeprRatePct}% tax)`,
    before: null,
    after: { costAccountId: payload.costAccountId, accumDeprAccountId: payload.accumDeprAccountId },
  });
  await batch.commit();
  return payload;
}

export async function seedDefaultAssetCategoryMappings(
  categories: string[],
  existing: AccAssetCategoryMapping[],
  actor: AccActor
): Promise<number> {
  const existingIds = new Set(existing.map(m => m.id));
  const unique = Array.from(new Set([...KNOWN_ASSET_CATEGORIES, ...categories.filter(Boolean)]));
  const toWrite = unique
    .map(c => buildDefaultCategoryMapping(c, actor.userName))
    .filter(m => !existingIds.has(m.id));
  if (toWrite.length === 0) return 0;

  const batch = writeBatch(db);
  toWrite.forEach(m => batch.set(doc(db, ASSET_CAT_MAPS_COL, m.id), m));
  addAuditLogToBatch(batch, {
    actor,
    action: 'SEED_ASSET_CATEGORY_MAPPINGS',
    entityType: 'AccAssetCategoryMapping',
    entityId: 'bulk_seed',
    summary: `Seeded ${toWrite.length} default fixed-asset category GL mappings`,
    before: null,
    after: { count: toWrite.length },
  });
  await batch.commit();
  return toWrite.length;
}

export async function saveAssetAccountingOverlay(params: {
  asset: CompanyAsset;
  existing?: AccAssetAccounting | null;
  costAccountId: string;
  accumDeprAccountId: string;
  deprExpenseAccountId: string;
  method: AccDepreciationMethod;
  usefulLifeMonths: number;
  annualDeprRatePct: number;
  taxDeprRatePct: number;
  capitalised: boolean;
  capitalisationDate?: string;
  openingAccumDeprQAR: number;
  costCentre?: string;
  notes?: string;
  postCapitalisationJv?: boolean;
  capitalisationOffsetAccountId?: string;
  fiscalYear?: AccFiscalYear | null;
  period?: AccPeriod | null;
  actor: AccActor;
}): Promise<AccAssetAccounting> {
  const { asset, existing, actor } = params;
  const safeId = asset.id.replace(/[^A-Za-z0-9_-]+/g, '_');
  let capJvId = existing?.capitalisationJournalId;
  let capJvDocNo = existing?.capitalisationJournalDocNo;

  const costQAR = roundQAR(Math.max(0, Number(asset.valueQAR ?? asset.value ?? 0)));
  if (params.postCapitalisationJv && !capJvId && costQAR > 0) {
    if (!params.fiscalYear || !params.period || params.period.status !== 'Open') {
      throw new Error('Select an Open period to post the asset capitalisation journal.');
    }
    if (!params.capitalisationOffsetAccountId) {
      throw new Error('Select an offset GL account (Bank / AP / CWIP / Opening Equity) for capitalisation.');
    }
    await assertModuleMappingsValid({
      modules: ['fixedAssets'],
      extraChecks: [
        { label: 'Asset Cost Account', module: 'fixedAssets', accountId: params.costAccountId, expectedTypes: ['Asset'] },
        { label: 'Capitalisation Offset Account', module: 'fixedAssets', accountId: params.capitalisationOffsetAccountId },
      ],
    });
    const postRes = await postToLedger({
      docType: 'FA',
      journalType: 'Manual',
      sourceType: 'FA_CAPITALISE',
      sourceId: asset.id,
      fiscalYearId: params.fiscalYear.id,
      periodId: params.period.id,
      journalDate: params.capitalisationDate || params.period.startDate,
      currency: 'QAR',
      exchangeRate: 1,
      narration: `Capitalise Fixed Asset ${asset.assetCode} — ${asset.name}`,
      referenceNo: asset.assetCode,
      lines: [
        {
          accountId: params.costAccountId,
          debitForeign: costQAR,
          creditForeign: 0,
          costCentre: (params.costCentre || asset.costCenter || '').trim() || undefined,
          description: `Capitalise ${asset.assetCode} — ${asset.name}`,
        },
        {
          accountId: params.capitalisationOffsetAccountId,
          debitForeign: 0,
          creditForeign: costQAR,
          description: `Funding/offset — ${asset.assetCode}`,
        },
      ],
      actor,
      allowRestrictedSystemAccounts: true,
      requireMakerChecker: false,
    });
    capJvId = postRes.journal.id;
    capJvDocNo = postRes.journal.docNo;
  }

  const payload: AccAssetAccounting = cleanForFirestore({
    assetId: asset.id,
    assetCode: asset.assetCode,
    assetName: asset.name,
    category: asset.category,
    costAccountId: params.costAccountId,
    accumDeprAccountId: params.accumDeprAccountId,
    deprExpenseAccountId: params.deprExpenseAccountId,
    method: params.method,
    usefulLifeMonths: Math.max(1, Math.trunc(Number(params.usefulLifeMonths || 60))),
    annualDeprRatePct: Math.max(0, Math.min(100, Number(params.annualDeprRatePct || 0))),
    taxDeprRatePct: Math.max(0, Math.min(100, Number(params.taxDeprRatePct || 0))),
    capitalised: Boolean(params.capitalised || capJvId),
    capitalisationDate:
      params.capitalisationDate || existing?.capitalisationDate || normalizeToIsoDate(asset.purchaseDate, ''),
    capitalisationJournalId: capJvId,
    capitalisationJournalDocNo: capJvDocNo,
    openingAccumDeprQAR: roundQAR(Math.max(0, Number(params.openingAccumDeprQAR || 0))),
    postedAccumDeprQAR: existing?.postedAccumDeprQAR || 0,
    postedTaxAccumDeprQAR: existing?.postedTaxAccumDeprQAR || 0,
    postedMonthKeys: existing?.postedMonthKeys || [],
    costCentre: (params.costCentre || asset.costCenter || '').trim() || undefined,
    disposalPosted: existing?.disposalPosted,
    disposalJournalId: existing?.disposalJournalId,
    disposalJournalDocNo: existing?.disposalJournalDocNo,
    notes: (params.notes || '').trim() || undefined,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, ASSET_OVERLAYS_COL, safeId), payload);
  addAuditLogToBatch(batch, {
    actor,
    action: existing ? 'UPDATE_ASSET_ACCOUNTING' : 'CREATE_ASSET_ACCOUNTING',
    entityType: 'AccAssetAccounting',
    entityId: safeId,
    summary: `Saved GL overlay for ${asset.assetCode} — ${asset.name} (${payload.method}, ${payload.annualDeprRatePct}% book / ${payload.taxDeprRatePct}% tax, Capitalised: ${payload.capitalised ? 'Yes' : 'No'})`,
    before: null,
    after: { capitalised: payload.capitalised, capitalisationJournalDocNo: capJvDocNo || null },
  });
  await batch.commit();
  return payload;
}

export async function bulkInitialiseAssetOverlays(params: {
  assets: CompanyAsset[];
  existingOverlays: AccAssetAccounting[];
  categoryMappings: AccAssetCategoryMapping[];
  rateSettings?: AccRateSettings | null;
  markCapitalised: boolean;
  actor: AccActor;
}): Promise<number> {
  const { assets, existingOverlays, categoryMappings, rateSettings, markCapitalised, actor } = params;
  const overlaySet = new Set(existingOverlays.map(o => o.assetId));
  const mapByCat = new Map(categoryMappings.map(m => [m.id, m]));
  const unmapped = assets.filter(a => !overlaySet.has(a.id) && a.status !== 'Disposed');
  if (unmapped.length === 0) return 0;

  const now = new Date().toISOString();
  for (let i = 0; i < unmapped.length; i += 350) {
    const batch = writeBatch(db);
    unmapped.slice(i, i + 350).forEach(asset => {
      const catMap =
        mapByCat.get(sanitizeCategoryId(asset.category)) ||
        buildDefaultCategoryMapping(asset.category, actor.userName, rateSettings);
      const effBook = getEffectiveBookDeprRule(rateSettings, categoryMappings, asset.category);
      const effTax = getEffectiveTaxDeprRate(rateSettings, categoryMappings, asset.category);
      const assetRate =
        asset.annualDepreciationPct !== undefined && asset.annualDepreciationPct !== null
          ? Number(asset.annualDepreciationPct)
          : effBook.value.annualDeprRatePct ??
            (isVehicleAsset(asset) ? DEFAULT_VEHICLE_DEPRECIATION_PCT : catMap.defaultAnnualRatePct);
      const safeId = asset.id.replace(/[^A-Za-z0-9_-]+/g, '_');
      const rec: AccAssetAccounting = cleanForFirestore({
        assetId: asset.id,
        assetCode: asset.assetCode,
        assetName: asset.name,
        category: asset.category,
        costAccountId: catMap.costAccountId,
        accumDeprAccountId: catMap.accumDeprAccountId,
        deprExpenseAccountId: catMap.deprExpenseAccountId,
        method: effBook.value.method || catMap.defaultMethod,
        usefulLifeMonths:
          assetRate > 0 ? Math.max(12, Math.round((100 / assetRate) * 12)) : effBook.value.usefulLifeMonths,
        annualDeprRatePct: assetRate,
        taxDeprRatePct: effTax.taxDeprRatePct ?? catMap.defaultTaxDeprRatePct,
        capitalised: markCapitalised,
        capitalisationDate: normalizeToIsoDate(asset.purchaseDate, now.slice(0, 10)),
        openingAccumDeprQAR: 0,
        postedAccumDeprQAR: 0,
        postedTaxAccumDeprQAR: 0,
        postedMonthKeys: [],
        costCentre: asset.costCenter || asset.department || undefined,
        updatedAt: now,
        updatedBy: actor.userName,
      });
      batch.set(doc(db, ASSET_OVERLAYS_COL, safeId), rec);
    });
    if (i === 0) {
      addAuditLogToBatch(batch, {
        actor,
        action: 'BULK_INIT_ASSET_OVERLAYS',
        entityType: 'AccAssetAccounting',
        entityId: 'bulk_init',
        summary: `Initialised accounting overlays for ${unmapped.length} existing read-only assets from category mappings`,
        before: null,
        after: { count: unmapped.length, markCapitalised },
      });
    }
    await batch.commit();
  }
  return unmapped.length;
}

// ============================================================================
// 2. MONTHLY DEPRECIATION RUN (consistent with calculateAssetDepreciation)
// ============================================================================

export function getTotalOverlayAccumDepr(overlay?: AccAssetAccounting | null): number {
  if (!overlay) return 0;
  return roundQAR((overlay.openingAccumDeprQAR || 0) + (overlay.postedAccumDeprQAR || 0));
}

export function previewMonthlyDepreciationRun(params: {
  assets: CompanyAsset[];
  overlays: AccAssetAccounting[];
  runs: AccAssetDepreciationRun[];
  period: AccPeriod;
  categoryMappings?: AccAssetCategoryMapping[];
  rateSettings?: AccRateSettings | null;
}): {
  lines: AccAssetDepreciationLine[];
  alreadyPostedCount: number;
  totalDepreciationQAR: number;
  totalTaxDepreciationQAR: number;
  ruleVersionId?: string;
} {
  const { assets, overlays, runs, period, categoryMappings, rateSettings } = params;
  const overlayMap = new Map(overlays.map(o => [o.assetId, o]));
  const postedInMonth = new Set<string>();
  runs
    .filter(r => r.monthKey === period.monthKey)
    .forEach(r => (r.assetIds || []).forEach(id => postedInMonth.add(id)));

  const periodEndDate = new Date(`${period.endDate}T12:00:00Z`);
  const periodDays = (diffDaysISO(period.startDate, period.endDate) ?? 29) + 1;
  let alreadyPostedCount = 0;
  let capturedVersionId: string | undefined;
  const lines: AccAssetDepreciationLine[] = [];

  for (const asset of assets) {
    const ov = overlayMap.get(asset.id);
    if (!ov || !ov.capitalised || ov.disposalPosted || asset.status === 'Disposed') continue;
    if (postedInMonth.has(asset.id) || (ov.postedMonthKeys || []).includes(period.monthKey)) {
      alreadyPostedCount++;
      continue;
    }

    const startIso = normalizeToIsoDate(ov.capitalisationDate || asset.purchaseDate, '');
    if (!startIso || startIso > period.endDate) continue;

    const effectiveStart = startIso > period.startDate ? startIso : period.startDate;
    const activeDays = Math.min(periodDays, Math.max(0, (diffDaysISO(effectiveStart, period.endDate) ?? -1) + 1));
    if (activeDays <= 0) continue;

    const effBook = rateSettings
      ? getEffectiveBookDeprRule(rateSettings, categoryMappings, asset.category, period.endDate)
      : null;
    const effTax = rateSettings
      ? getEffectiveTaxDeprRate(rateSettings, categoryMappings, asset.category, period.endDate)
      : null;

    const effectiveMethod = effBook ? effBook.value.method : ov.method;
    const effectiveBookRatePct = effBook ? effBook.value.annualDeprRatePct : ov.annualDeprRatePct;
    const effectiveTaxRatePct = effTax ? effTax.taxDeprRatePct : ov.taxDeprRatePct;
    if (!capturedVersionId) {
      capturedVersionId = effBook?.versionId || effTax?.versionId;
    }

    // Aligns directly with calculateAssetDepreciation() purchaseValue, salvageValue, and 365-day daily basis
    const baseCalc = calculateAssetDepreciation(
      {
        ...asset,
        annualDepreciationPct: effectiveBookRatePct,
      },
      periodEndDate
    );
    const costQAR = roundQAR(baseCalc.purchaseValue);
    const salvageQAR = roundQAR(baseCalc.salvageValue);
    const depreciable = Math.max(0, roundQAR(costQAR - salvageQAR));
    const priorAccum = getTotalOverlayAccumDepr(ov);
    const remaining = Math.max(0, roundQAR(depreciable - priorAccum));
    if (remaining <= 0.005 || effectiveBookRatePct <= 0) continue;

    const rawDepr =
      effectiveMethod === 'ReducingBalance'
        ? Math.max(0, costQAR - priorAccum) * (effectiveBookRatePct / 100) * (activeDays / 365)
        : (costQAR * (effectiveBookRatePct / 100) / 365) * activeDays;

    const depreciationQAR = roundQAR(Math.min(remaining, rawDepr));
    if (depreciationQAR <= 0) continue;

    const taxPrior = roundQAR(ov.postedTaxAccumDeprQAR || 0);
    const taxRem = Math.max(0, roundQAR(depreciable - taxPrior));
    const taxRaw =
      effectiveTaxRatePct > 0
        ? Math.max(0, costQAR - taxPrior) * (effectiveTaxRatePct / 100) * (activeDays / 365)
        : 0;
    const taxDepreciationQAR = roundQAR(Math.min(taxRem, taxRaw));

    const closingAccumDeprQAR = roundQAR(priorAccum + depreciationQAR);
    lines.push({
      assetId: asset.id,
      assetCode: asset.assetCode,
      assetName: asset.name,
      category: asset.category,
      method: effectiveMethod,
      costQAR,
      salvageValueQAR: salvageQAR,
      priorAccumDeprQAR: priorAccum,
      depreciationQAR,
      closingAccumDeprQAR,
      closingNbvQAR: Math.max(salvageQAR, roundQAR(costQAR - closingAccumDeprQAR)),
      taxDepreciationQAR,
      activeDays,
      accumDeprAccountId: ov.accumDeprAccountId,
      deprExpenseAccountId: ov.deprExpenseAccountId,
      costCentre: ov.costCentre,
    });
  }

  return {
    lines,
    alreadyPostedCount,
    totalDepreciationQAR: roundQAR(lines.reduce((s, l) => s + l.depreciationQAR, 0)),
    totalTaxDepreciationQAR: roundQAR(lines.reduce((s, l) => s + l.taxDepreciationQAR, 0)),
    ruleVersionId: capturedVersionId,
  };
}

export async function postMonthlyDepreciationRun(params: {
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  lines: AccAssetDepreciationLine[];
  overlays: AccAssetAccounting[];
  ruleVersionId?: string;
  ratePctApplied?: number;
  notes?: string;
  actor: AccActor;
}): Promise<AccAssetDepreciationRun> {
  const { fiscalYear, period, lines, overlays, actor } = params;
  if (fiscalYear.status !== 'Open' || period.status === 'Hard-close') {
    throw new Error(`Period ${period.label} is closed and cannot post depreciation.`);
  }
  if (lines.length === 0) {
    throw new Error('No eligible unposted depreciation lines selected for this period.');
  }

  const assetDeprChecks = lines.flatMap(l => [
    { label: `Depr Expense (${l.assetCode})`, module: 'fixedAssets' as const, accountId: l.deprExpenseAccountId, expectedTypes: ['OperatingExpense' as const, 'COGS' as const] },
    { label: `Accum Depr (${l.assetCode})`, module: 'fixedAssets' as const, accountId: l.accumDeprAccountId, expectedTypes: ['Asset' as const] },
  ]);
  await assertModuleMappingsValid({
    modules: ['fixedAssets'],
    extraChecks: assetDeprChecks,
  });

  // Group journal lines cleanly by (accountId, costCentre)
  const debits = new Map<string, { accountId: string; costCentre?: string; amount: number; count: number }>();
  const credits = new Map<string, { accountId: string; amount: number; count: number }>();

  lines.forEach(l => {
    const dk = `${l.deprExpenseAccountId}__${l.costCentre || ''}`;
    const dCur = debits.get(dk) || { accountId: l.deprExpenseAccountId, costCentre: l.costCentre, amount: 0, count: 0 };
    dCur.amount = roundQAR(dCur.amount + l.depreciationQAR);
    dCur.count++;
    debits.set(dk, dCur);

    const cCur = credits.get(l.accumDeprAccountId) || { accountId: l.accumDeprAccountId, amount: 0, count: 0 };
    cCur.amount = roundQAR(cCur.amount + l.depreciationQAR);
    cCur.count++;
    credits.set(l.accumDeprAccountId, cCur);
  });

  const jvLines: JournalLineInput[] = [];
  debits.forEach(d =>
    jvLines.push({
      accountId: d.accountId,
      debitForeign: d.amount,
      creditForeign: 0,
      costCentre: d.costCentre,
      description: `Monthly depreciation — ${period.label} (${d.count} asset${d.count === 1 ? '' : 's'})`,
    })
  );
  credits.forEach(c =>
    jvLines.push({
      accountId: c.accountId,
      debitForeign: 0,
      creditForeign: c.amount,
      description: `Accumulated depreciation — ${period.label} (${c.count} asset${c.count === 1 ? '' : 's'})`,
    })
  );

  // Deterministic sorted asset fingerprint guards accidental duplicate submissions per asset+month
  const sortedIds = [...lines.map(l => l.assetId)].sort();
  let hash = 0;
  for (const ch of sortedIds.join('|')) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const runId = `fad_${period.monthKey.replace('-', '')}_${hash.toString(36)}`;

  const postRes = await postToLedger({
    docType: 'FA',
    journalType: 'Adjusting',
    sourceType: 'FA_DEPR_RUN',
    sourceId: runId,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: period.endDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Fixed Asset Depreciation Run — ${period.label} (${lines.length} asset${lines.length === 1 ? '' : 's'})${params.notes ? `: ${params.notes.trim()}` : ''}`,
    referenceNo: `DEP-${period.monthKey}`,
    lines: jvLines,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const now = new Date().toISOString();
  const totalDepreciationQAR = roundQAR(lines.reduce((s, l) => s + l.depreciationQAR, 0));
  const totalTaxDepreciationQAR = roundQAR(lines.reduce((s, l) => s + l.taxDepreciationQAR, 0));
  const runRecord: AccAssetDepreciationRun = cleanForFirestore({
    id: runId,
    monthKey: period.monthKey,
    fiscalYearId: fiscalYear.id,
    fiscalYearCode: fiscalYear.code,
    periodId: period.id,
    periodLabel: period.label,
    runDate: period.endDate,
    assetCount: lines.length,
    assetIds: sortedIds,
    totalDepreciationQAR,
    totalTaxDepreciationQAR,
    lines,
    ratePctApplied: params.ratePctApplied,
    ruleVersionId: params.ruleVersionId,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    notes: (params.notes || '').trim() || undefined,
    postedBy: actor.userName,
    postedAt: now,
  });

  const overlayMap = new Map(overlays.map(o => [o.assetId, o]));
  const batch = writeBatch(db);
  batch.set(doc(db, DEPR_RUNS_COL, runId), runRecord);

  lines.forEach(line => {
    const ov = overlayMap.get(line.assetId);
    if (!ov) return;
    const safeId = line.assetId.replace(/[^A-Za-z0-9_-]+/g, '_');
    const nextMonths = Array.from(new Set([...(ov.postedMonthKeys || []), period.monthKey])).sort();
    batch.set(
      doc(db, ASSET_OVERLAYS_COL, safeId),
      cleanForFirestore({
        postedAccumDeprQAR: roundQAR((ov.postedAccumDeprQAR || 0) + line.depreciationQAR),
        postedTaxAccumDeprQAR: roundQAR((ov.postedTaxAccumDeprQAR || 0) + line.taxDepreciationQAR),
        postedMonthKeys: nextMonths,
        updatedAt: now,
        updatedBy: actor.userName,
      }),
      { merge: true }
    );
  });

  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_ASSET_DEPRECIATION_RUN',
    entityType: 'AccAssetDepreciationRun',
    entityId: runId,
    summary: `Posted depreciation run ${postRes.journal.docNo} for ${period.label}: ${lines.length} assets, Book QAR ${totalDepreciationQAR.toFixed(2)}, Tax QAR ${totalTaxDepreciationQAR.toFixed(2)}`,
    before: null,
    after: { journalDocNo: postRes.journal.docNo, assetCount: lines.length, totalDepreciationQAR },
  });

  await batch.commit();
  return runRecord;
}

// ============================================================================
// 3. DISPOSAL POSTING FROM READ-ONLY CompanyAsset.disposalInfo
// ============================================================================

export async function postAssetDisposal(params: {
  asset: CompanyAsset;
  overlay: AccAssetAccounting;
  proceedsAccountId?: string;
  overrideSaleProceedsQAR?: number;
  overrideAccumDeprQAR?: number;
  disposalDate: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  settings: AccSettings;
  actor: AccActor;
}): Promise<AccAssetDisposalPosting> {
  const { asset, overlay, disposalDate, fiscalYear, period, settings, actor } = params;
  if (overlay.disposalPosted) {
    throw new Error(`Disposal for ${asset.assetCode} has already been posted (${overlay.disposalJournalDocNo}).`);
  }
  if (fiscalYear.status !== 'Open' || period.status === 'Hard-close') {
    throw new Error(`Period ${period.label} is closed.`);
  }

  const costQAR = roundQAR(Math.max(0, Number(asset.valueQAR ?? asset.value ?? 0)));
  if (costQAR <= 0) throw new Error('Asset cost must be greater than zero.');
  const accumDeprQAR = Math.min(
    costQAR,
    roundQAR(
      params.overrideAccumDeprQAR !== undefined
        ? Math.max(0, params.overrideAccumDeprQAR)
        : getTotalOverlayAccumDepr(overlay)
    )
  );
  const nbvAtDisposalQAR = roundQAR(costQAR - accumDeprQAR);
  const saleProceedsQAR = roundQAR(
    Math.max(
      0,
      params.overrideSaleProceedsQAR !== undefined
        ? params.overrideSaleProceedsQAR
        : Number(asset.disposalInfo?.saleValueQAR || 0)
    )
  );
  const gainLossQAR = roundQAR(saleProceedsQAR - nbvAtDisposalQAR);
  const gainLossAccId = settings.defaultMappings.assetDisposalGainLossAccountId || 'acc_7115';

  if (saleProceedsQAR > 0 && !params.proceedsAccountId) {
    throw new Error('Select a Bank / Cash / Receivable account for the disposal sale proceeds.');
  }

  await assertModuleMappingsValid({
    modules: ['fixedAssets'],
    settings,
    extraChecks: [
      { label: 'Asset Cost Account', module: 'fixedAssets', accountId: overlay.costAccountId, expectedTypes: ['Asset'] },
      { label: 'Asset Accum Depr Account', module: 'fixedAssets', accountId: overlay.accumDeprAccountId, expectedTypes: ['Asset'] },
      ...(saleProceedsQAR > 0 && params.proceedsAccountId
        ? [{ label: 'Disposal Proceeds Account', module: 'fixedAssets' as const, accountId: params.proceedsAccountId, expectedTypes: ['Asset' as const] }]
        : []),
    ],
  });

  const jvLines: JournalLineInput[] = [];
  if (saleProceedsQAR > 0 && params.proceedsAccountId) {
    jvLines.push({
      accountId: params.proceedsAccountId,
      debitForeign: saleProceedsQAR,
      creditForeign: 0,
      description: `Disposal proceeds — ${asset.assetCode}`,
    });
  }
  if (accumDeprQAR > 0) {
    jvLines.push({
      accountId: overlay.accumDeprAccountId,
      debitForeign: accumDeprQAR,
      creditForeign: 0,
      description: `Reverse accumulated depreciation — ${asset.assetCode}`,
    });
  }
  if (gainLossQAR < -0.005) {
    jvLines.push({
      accountId: gainLossAccId,
      debitForeign: roundQAR(Math.abs(gainLossQAR)),
      creditForeign: 0,
      description: `Loss on disposal — ${asset.assetCode}`,
    });
  }
  jvLines.push({
    accountId: overlay.costAccountId,
    debitForeign: 0,
    creditForeign: costQAR,
    description: `Derecognise asset cost — ${asset.assetCode} (${asset.name})`,
  });
  if (gainLossQAR > 0.005) {
    jvLines.push({
      accountId: gainLossAccId,
      debitForeign: 0,
      creditForeign: gainLossQAR,
      description: `Gain on disposal — ${asset.assetCode}`,
    });
  }

  const postRes = await postToLedger({
    docType: 'FA',
    journalType: 'Adjusting',
    sourceType: 'FA_DISPOSAL',
    sourceId: asset.id,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: disposalDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Asset Disposal ${asset.assetCode} — ${asset.name} (${asset.disposalInfo?.reason || 'Disposed'}) | NBV QAR ${nbvAtDisposalQAR.toFixed(2)}, Proceeds QAR ${saleProceedsQAR.toFixed(2)}`,
    referenceNo: asset.disposalInfo?.disposalNumber || asset.assetCode,
    lines: jvLines,
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const dispId = `fdisp_${asset.id.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 60)}`;
  const now = new Date().toISOString();
  const record: AccAssetDisposalPosting = cleanForFirestore({
    id: dispId,
    assetId: asset.id,
    assetCode: asset.assetCode,
    assetName: asset.name,
    category: asset.category,
    disposalDate,
    reason: asset.disposalInfo?.reason || 'Disposed',
    buyerOrRecipient: asset.disposalInfo?.buyerOrRecipient,
    costQAR,
    accumDeprQAR,
    nbvAtDisposalQAR,
    saleProceedsQAR,
    gainLossQAR,
    proceedsAccountId: saleProceedsQAR > 0 ? params.proceedsAccountId : undefined,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    periodLabel: period.label,
    journalId: postRes.journal.id,
    journalDocNo: postRes.journal.docNo,
    postedBy: actor.userName,
    postedAt: now,
  });

  const safeOverlayId = asset.id.replace(/[^A-Za-z0-9_-]+/g, '_');
  const batch = writeBatch(db);
  batch.set(doc(db, DISPOSALS_COL, dispId), record);
  batch.set(
    doc(db, ASSET_OVERLAYS_COL, safeOverlayId),
    cleanForFirestore({
      disposalPosted: true,
      disposalJournalId: postRes.journal.id,
      disposalJournalDocNo: postRes.journal.docNo,
      updatedAt: now,
      updatedBy: actor.userName,
    }),
    { merge: true }
  );
  addAuditLogToBatch(batch, {
    actor,
    action: 'POST_ASSET_DISPOSAL',
    entityType: 'AccAssetDisposal',
    entityId: dispId,
    summary: `Posted disposal of ${asset.assetCode} (${postRes.journal.docNo}) — Gain/(Loss) QAR ${gainLossQAR.toFixed(2)}`,
    before: null,
    after: { journalDocNo: postRes.journal.docNo, gainLossQAR },
  });
  await batch.commit();
  return record;
}

// ============================================================================
// 4. CAPITAL WORK IN PROGRESS (CWIP) & TRANSFER TO PPE
// ============================================================================

export async function createOrAddCwipCost(params: {
  existing?: AccAssetCwip | null;
  title?: string;
  category?: string;
  project?: string;
  costCentre?: string;
  entryDate: string;
  description: string;
  amountQAR: number;
  offsetAccountId: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  existingCount: number;
  settings: AccSettings;
  actor: AccActor;
}): Promise<AccAssetCwip> {
  const { existing, entryDate, description, offsetAccountId, fiscalYear, period, settings, actor } = params;
  const amountQAR = roundQAR(Number(params.amountQAR || 0));
  if (amountQAR <= 0) throw new Error('CWIP cost amount must be greater than zero.');
  if (fiscalYear.status !== 'Open' || period.status !== 'Open') {
    throw new Error('CWIP additions must post into an Open period.');
  }
  const cwipAccId = existing?.cwipAccountId || settings.defaultMappings.cwipAccountId || 'acc_1225';
  const id = existing?.id || makeSafeId('cwip');
  const code = existing?.code || `CWIP-${String(params.existingCount + 1).padStart(3, '0')}`;
  const title = existing?.title || (params.title || '').trim();
  if (!title) throw new Error('CWIP project/item title is required.');

  await assertModuleMappingsValid({
    modules: ['fixedAssets'],
    settings,
    extraChecks: [
      { label: 'CWIP Asset Account', module: 'fixedAssets', accountId: cwipAccId, expectedTypes: ['Asset'] },
      { label: 'CWIP Offset GL Account', module: 'fixedAssets', accountId: offsetAccountId },
    ],
  });

  const postRes = await postToLedger({
    docType: 'FA',
    journalType: 'Manual',
    sourceType: 'FA_CWIP_ADD',
    sourceId: `${id}_${Date.now()}`,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: entryDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `CWIP Addition ${code} — ${title}: ${description.trim()}`,
    referenceNo: code,
    lines: [
      {
        accountId: cwipAccId,
        debitForeign: amountQAR,
        creditForeign: 0,
        costCentre: (existing?.costCentre || params.costCentre || '').trim() || undefined,
        project: (existing?.project || params.project || '').trim() || undefined,
        description: description.trim(),
      },
      {
        accountId: offsetAccountId,
        debitForeign: 0,
        creditForeign: amountQAR,
        description: `CWIP funding/payable — ${code}`,
      },
    ],
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const now = new Date().toISOString();
  const nextEntries = [
    ...(existing?.entries || []),
    {
      date: entryDate,
      description: description.trim(),
      amountQAR,
      offsetAccountId,
      journalId: postRes.journal.id,
      journalDocNo: postRes.journal.docNo,
    },
  ];
  const record: AccAssetCwip = cleanForFirestore({
    id,
    code,
    title,
    category: existing?.category || params.category || 'Other',
    project: existing?.project || (params.project || '').trim() || undefined,
    costCentre: existing?.costCentre || (params.costCentre || '').trim() || undefined,
    startDate: existing?.startDate || entryDate,
    cwipAccountId: cwipAccId,
    accumulatedCostQAR: roundQAR(nextEntries.reduce((s, e) => s + e.amountQAR, 0)),
    status: 'In Progress',
    entries: nextEntries,
    createdAt: existing?.createdAt || now,
    createdBy: existing?.createdBy || actor.userName,
    updatedAt: now,
    updatedBy: actor.userName,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, CWIP_COL, id), record);
  addAuditLogToBatch(batch, {
    actor,
    action: existing ? 'ADD_CWIP_COST' : 'CREATE_CWIP_ITEM',
    entityType: 'AccAssetCwip',
    entityId: id,
    summary: `Posted CWIP cost QAR ${amountQAR.toFixed(2)} to ${code} (${postRes.journal.docNo})`,
    before: null,
    after: { code, accumulatedCostQAR: record.accumulatedCostQAR, journalDocNo: postRes.journal.docNo },
  });
  await batch.commit();
  return record;
}

export async function transferCwipToPpe(params: {
  cwip: AccAssetCwip;
  targetCostAccount: AccAccount;
  linkedAsset?: CompanyAsset | null;
  transferDate: string;
  fiscalYear: AccFiscalYear;
  period: AccPeriod;
  notes?: string;
  actor: AccActor;
}): Promise<{ journalDocNo: string }> {
  const { cwip, targetCostAccount, linkedAsset, transferDate, fiscalYear, period, actor } = params;
  if (cwip.status !== 'In Progress') throw new Error(`${cwip.code} is already capitalised.`);
  if (cwip.accumulatedCostQAR <= 0) throw new Error('CWIP balance must be greater than zero.');
  if (fiscalYear.status !== 'Open' || period.status === 'Hard-close') {
    throw new Error(`Period ${period.label} is closed.`);
  }

  await assertModuleMappingsValid({
    modules: ['fixedAssets'],
    extraChecks: [
      { label: 'Target PPE Cost Account', module: 'fixedAssets', accountId: targetCostAccount.id, expectedTypes: ['Asset'] },
      { label: 'Source CWIP Account', module: 'fixedAssets', accountId: cwip.cwipAccountId, expectedTypes: ['Asset'] },
    ],
  });

  const postRes = await postToLedger({
    docType: 'FA',
    journalType: 'Adjusting',
    sourceType: 'FA_CWIP_TRANSFER',
    sourceId: cwip.id,
    fiscalYearId: fiscalYear.id,
    periodId: period.id,
    journalDate: transferDate,
    currency: 'QAR',
    exchangeRate: 1,
    narration: `Capitalise CWIP ${cwip.code} (${cwip.title}) -> ${targetCostAccount.code} ${targetCostAccount.nameEn}${linkedAsset ? ` [${linkedAsset.assetCode}]` : ''}`,
    referenceNo: linkedAsset?.assetCode || cwip.code,
    lines: [
      {
        accountId: targetCostAccount.id,
        debitForeign: cwip.accumulatedCostQAR,
        creditForeign: 0,
        costCentre: cwip.costCentre,
        description: `Transfer from ${cwip.code} — ${cwip.title}`,
      },
      {
        accountId: cwip.cwipAccountId,
        debitForeign: 0,
        creditForeign: cwip.accumulatedCostQAR,
        costCentre: cwip.costCentre,
        description: `Close CWIP ${cwip.code} upon capitalisation`,
      },
    ],
    actor,
    allowRestrictedSystemAccounts: true,
    requireMakerChecker: false,
  });

  const now = new Date().toISOString();
  const batch = writeBatch(db);
  batch.set(
    doc(db, CWIP_COL, cwip.id),
    cleanForFirestore({
      status: 'Capitalised',
      capitalisedDate: transferDate,
      targetCostAccountId: targetCostAccount.id,
      linkedAssetId: linkedAsset?.id,
      linkedAssetCode: linkedAsset?.assetCode,
      transferJournalId: postRes.journal.id,
      transferJournalDocNo: postRes.journal.docNo,
      notes: (params.notes || '').trim() || undefined,
      updatedAt: now,
      updatedBy: actor.userName,
    }),
    { merge: true }
  );

  if (linkedAsset) {
    const safeOverlayId = linkedAsset.id.replace(/[^A-Za-z0-9_-]+/g, '_');
    const overlayRef = doc(db, ASSET_OVERLAYS_COL, safeOverlayId);
    const existingSnap = await getDoc(overlayRef);
    const defaults = buildDefaultCategoryMapping(linkedAsset.category, actor.userName);
    const overlayPatch = existingSnap.exists()
      ? {
          capitalised: true,
          capitalisationDate: transferDate,
          capitalisationJournalId: postRes.journal.id,
          capitalisationJournalDocNo: postRes.journal.docNo,
          costAccountId: targetCostAccount.id,
          updatedAt: now,
          updatedBy: actor.userName,
        }
      : {
          assetId: linkedAsset.id,
          assetCode: linkedAsset.assetCode,
          assetName: linkedAsset.name,
          category: linkedAsset.category,
          costAccountId: targetCostAccount.id,
          accumDeprAccountId: defaults.accumDeprAccountId,
          deprExpenseAccountId: defaults.deprExpenseAccountId,
          method: defaults.defaultMethod,
          usefulLifeMonths: defaults.defaultUsefulLifeMonths,
          annualDeprRatePct: defaults.defaultAnnualRatePct,
          taxDeprRatePct: defaults.defaultTaxDeprRatePct,
          capitalised: true,
          capitalisationDate: transferDate,
          capitalisationJournalId: postRes.journal.id,
          capitalisationJournalDocNo: postRes.journal.docNo,
          openingAccumDeprQAR: 0,
          postedAccumDeprQAR: 0,
          postedTaxAccumDeprQAR: 0,
          postedMonthKeys: [],
          updatedAt: now,
          updatedBy: actor.userName,
        };
    batch.set(overlayRef, cleanForFirestore(overlayPatch), { merge: true });
  }

  addAuditLogToBatch(batch, {
    actor,
    action: 'TRANSFER_CWIP_TO_PPE',
    entityType: 'AccAssetCwip',
    entityId: cwip.id,
    summary: `Transferred CWIP ${cwip.code} (QAR ${cwip.accumulatedCostQAR.toFixed(2)}) to ${targetCostAccount.code} (${postRes.journal.docNo})`,
    before: { status: 'In Progress' },
    after: { status: 'Capitalised', targetCostAccountId: targetCostAccount.id, journalDocNo: postRes.journal.docNo },
  });
  await batch.commit();
  return { journalDocNo: postRes.journal.docNo };
}
