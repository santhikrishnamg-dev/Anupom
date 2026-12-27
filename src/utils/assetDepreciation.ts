import { AssetDocumentReminder, CompanyAsset } from '../types';
import {
  addMonthsISO,
  diffDaysISO,
  getQatarTodayISO,
  parseISODateParts,
} from './qatarDateMoney';

export const DEFAULT_VEHICLE_DEPRECIATION_PCT = 20;
export const DEFAULT_ASSET_DEPRECIATION_PCT = 15;

export function isVehicleAsset(asset: Pick<CompanyAsset, 'category' | 'assetCode' | 'plateNumber'>): boolean {
  const cat = (asset.category || '').toLowerCase();
  const code = (asset.assetCode || '').toUpperCase();
  if (cat === 'vehicles' || cat === 'equipment & vehicles') return true;
  if (code.startsWith('VEH-') || Boolean(asset.plateNumber && asset.plateNumber.trim())) return true;
  return false;
}

function normalizeToISODate(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  const direct = parseISODateParts(raw);
  if (direct) return `${String(direct.year).padStart(4, '0')}-${String(direct.month).padStart(2, '0')}-${String(direct.day).padStart(2, '0')}`;
  const parsed = new Date(raw);
  if (isNaN(parsed.getTime())) return null;
  return getQatarTodayISO(parsed);
}

export function diffUtcDays(fromDateStr?: string | null, toDate: Date = new Date()): number {
  const fromIso = normalizeToISODate(fromDateStr);
  if (!fromIso) return 0;
  const toIso = getQatarTodayISO(toDate);
  const diff = diffDaysISO(fromIso, toIso);
  return diff !== null ? Math.max(0, diff) : 0;
}

export function diffCalendarDaysUntil(targetDateStr?: string | null, referenceDate: Date = new Date()): number | null {
  const targetIso = normalizeToISODate(targetDateStr);
  if (!targetIso) return null;
  const refIso = getQatarTodayISO(referenceDate);
  return diffDaysISO(refIso, targetIso);
}

export interface AssetDepreciationResult {
  purchaseValue: number;
  annualDepreciationPct: number;
  salvageValue: number;
  daysOwned: number;
  annualDepreciation: number;
  dailyDepreciation: number;
  accumulatedDepreciation: number;
  currentValue: number;
  depreciatedPct: number;
}

/**
 * Computes day-by-day asset depreciation matching the configured yearly percentage.
 * After 365 days, accumulated depreciation equals exact `purchaseValue * (annualPct / 100)`.
 * Current value reduces day by day and never drops below `salvageValue`.
 */
export function calculateAssetDepreciation(
  asset: Pick<CompanyAsset, 'valueQAR' | 'value' | 'purchaseDate' | 'annualDepreciationPct' | 'salvageValueQAR' | 'category' | 'assetCode' | 'plateNumber'>,
  referenceDate: Date = new Date()
): AssetDepreciationResult {
  const purchaseValue = Math.max(0, Number(asset.valueQAR ?? asset.value ?? 0) || 0);
  const defaultRate = isVehicleAsset(asset) ? DEFAULT_VEHICLE_DEPRECIATION_PCT : DEFAULT_ASSET_DEPRECIATION_PCT;
  const annualDepreciationPct =
    asset.annualDepreciationPct !== undefined && asset.annualDepreciationPct !== null
      ? Math.max(0, Math.min(100, Number(asset.annualDepreciationPct) || 0))
      : defaultRate;

  const salvageValue = Math.max(0, Math.min(purchaseValue, Number(asset.salvageValueQAR ?? 0) || 0));
  const depreciableAmount = Math.max(0, purchaseValue - salvageValue);
  const daysOwned = diffUtcDays(asset.purchaseDate, referenceDate);

  const annualDepreciation = (purchaseValue * annualDepreciationPct) / 100;
  const dailyDepreciation = annualDepreciation / 365;
  const rawAccumulated = dailyDepreciation * daysOwned;
  const accumulatedDepreciation = Math.min(depreciableAmount, Math.max(0, rawAccumulated));
  const currentValue = Math.max(salvageValue, Math.round((purchaseValue - accumulatedDepreciation) * 100) / 100);
  const roundedAccumulated = Math.round(accumulatedDepreciation * 100) / 100;
  const depreciatedPct =
    purchaseValue > 0 ? Math.min(100, Math.round((roundedAccumulated / purchaseValue) * 1000) / 10) : 0;

  return {
    purchaseValue,
    annualDepreciationPct,
    salvageValue,
    daysOwned,
    annualDepreciation: Math.round(annualDepreciation * 100) / 100,
    dailyDepreciation: Math.round(dailyDepreciation * 100) / 100,
    accumulatedDepreciation: roundedAccumulated,
    currentValue,
    depreciatedPct
  };
}

export interface EvaluatedVehicleDocument {
  doc: AssetDocumentReminder;
  daysLeft: number | null;
  leadDays: number;
  status: 'expired' | 'due-soon' | 'valid' | 'unknown';
}

export function evaluateVehicleDocument(
  doc: AssetDocumentReminder,
  referenceDate: Date = new Date()
): EvaluatedVehicleDocument {
  const leadDays = Math.max(1, Number(doc.reminderDaysBefore ?? 30) || 30);
  const daysLeft = diffCalendarDaysUntil(doc.expiryDate, referenceDate);
  if (daysLeft === null) {
    return { doc, daysLeft: null, leadDays, status: 'unknown' };
  }
  if (daysLeft < 0) {
    return { doc, daysLeft, leadDays, status: 'expired' };
  }
  if (daysLeft <= leadDays) {
    return { doc, daysLeft, leadDays, status: 'due-soon' };
  }
  return { doc, daysLeft, leadDays, status: 'valid' };
}

export function getAssetDocumentSummary(
  asset: Pick<CompanyAsset, 'documentReminders'>,
  referenceDate: Date = new Date()
) {
  const evaluated = (asset.documentReminders || []).map(doc => evaluateVehicleDocument(doc, referenceDate));
  const expiredDocs = evaluated.filter(e => e.status === 'expired');
  const dueSoonDocs = evaluated.filter(e => e.status === 'due-soon');
  const validDocs = evaluated.filter(e => e.status === 'valid');

  const sortedByUrgency = [...evaluated].sort((a, b) => {
    const da = a.daysLeft ?? 99999;
    const db = b.daysLeft ?? 99999;
    return da - db;
  });

  return {
    evaluated,
    totalDocs: evaluated.length,
    expiredCount: expiredDocs.length,
    dueSoonCount: dueSoonDocs.length,
    validCount: validDocs.length,
    alertCount: expiredDocs.length + dueSoonDocs.length,
    nextExpiring: sortedByUrgency[0] || null
  };
}

export function addOneYearToDateStr(baseDateStr?: string, referenceDate: Date = new Date()): string {
  const refIso = getQatarTodayISO(referenceDate);
  const baseIso = normalizeToISODate(baseDateStr);
  const startIso = baseIso && baseIso > refIso ? baseIso : refIso;
  return addMonthsISO(startIso, 12);
}
