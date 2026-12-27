/**
 * Shared pure helpers for Consolidated Monthly Invoice rendering across:
 * - A4 Print HTML (monthlyInvoicePrintUtils.ts)
 * - Real jsPDF + JSZip Downloader (monthlyInvoicePdfExporter.ts)
 * - Formula-Driven ExcelJS Workbook (monthlyInvoiceExcelUtils.ts)
 *
 * Strictly uses real invoice & CompanyProfile data — NO sample company text or VAT.
 */
import type { CompanyProfile } from '../types';
import type {
  MonthlyInvoiceRecord,
  OtherChargeRateRecord,
} from '../types/operationsTypes';
import { roundMoney2 } from './clientRegisterUtils';

export interface ConsolidatedInvoiceItem {
  code: string;
  description: string;
  unit: string;
  qty: number;
  unitRate: number;
  amount: number;
  kind: 'manpower' | 'other_charge' | 'adjustment';
  isDeduction?: boolean;
}

export interface InvoiceSealVisibility {
  showSignature: boolean;
  showStamp: boolean;
  signatureDataUrl?: string;
  stampDataUrl?: string;
}

export interface AnnexureReconciliation {
  manpowerItemTotalQAR: number;
  annexureLineTotalQAR: number;
  manpowerHoursTotal: number;
  annexureHoursTotal: number;
  diffQAR: number;
  diffHours: number;
  isReconciled: boolean;
}

const APPROVED_SEAL_STATUSES = new Set([
  'Approved',
  'Issued',
  'Partially Paid',
  'Paid',
]);

/**
 * Company signature & stamp print ONLY on approved/issued/paid invoices
 * AND ONLY when switched on in Company Settings AND the image exists.
 */
export function canPrintCompanySeal(
  invoice: Pick<MonthlyInvoiceRecord, 'status'>,
  company: CompanyProfile | null | undefined
): InvoiceSealVisibility {
  const isApproved = APPROVED_SEAL_STATUSES.has(String(invoice?.status || ''));
  const sigUrl = String(company?.companySignatureDataUrl || '').trim();
  const stampUrl = String(company?.companyStampDataUrl || '').trim();
  const sigEnabled = Boolean(company?.printSignatureOnApprovedInvoices);
  const stampEnabled = Boolean(company?.printStampOnApprovedInvoices);

  return {
    showSignature: isApproved && sigEnabled && Boolean(sigUrl),
    showStamp: isApproved && stampEnabled && Boolean(stampUrl),
    signatureDataUrl: sigUrl || undefined,
    stampDataUrl: stampUrl || undefined,
  };
}

/**
 * Computes percentage multiplier label comparing an OT rate against the normal hourly rate.
 * Falls back cleanly to standard Qatar Labor Law % when normalRate <= 0.
 */
export function formatOtPercentLabel(
  otRate: number,
  normalRate: number,
  fallbackPct: number
): string {
  const n = Number(normalRate) || 0;
  const o = Number(otRate) || 0;
  if (n <= 0 || o <= 0) return `${fallbackPct}%`;
  const pct = (o / n) * 100;
  const rounded = Math.round(pct * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

/**
 * Formats designation + optional With FAT / Without FAT suffix for invoice descriptions.
 */
export function formatDesignationWithFat(
  designation: string,
  fatOption?: string
): string {
  const d = String(designation || 'Manpower').trim() || 'Manpower';
  const f = String(fatOption || '').trim();
  if (!f) return d;
  const lowerD = d.toLowerCase();
  if (lowerD.includes('with fat') || lowerD.includes('without fat')) return d;
  return `${d} ${f}`;
}

/**
 * Checks if an Other Charge item has already been billed on any non-cancelled invoice for the same period.
 */
export function isOtherChargeAlreadyBilled(
  charge: OtherChargeRateRecord,
  periodKey: string,
  existingInvoices: MonthlyInvoiceRecord[],
  excludeInvoiceId?: string
): { billed: boolean; invoiceNo?: string } {
  if (
    charge.billedInvoiceId &&
    charge.billedInvoiceId !== excludeInvoiceId &&
    charge.billedPeriodKey === periodKey
  ) {
    return { billed: true, invoiceNo: charge.billedInvoiceNo || charge.billedInvoiceId };
  }
  for (const inv of existingInvoices || []) {
    if (inv.status === 'Cancelled') continue;
    if (excludeInvoiceId && inv.id === excludeInvoiceId) continue;
    if (inv.periodKey !== periodKey) continue;
    const hit = (inv.otherChargeLines || []).find(l => l.otherChargeId === charge.id);
    if (hit) {
      return { billed: true, invoiceNo: inv.invoiceNo };
    }
  }
  return { billed: false };
}

/**
 * Builds consolidated commercial invoice items:
 * 1) Manpower lines grouped by (designation, fatOption, hourType, exact unitRate)
 *    with Normal / Normal OT / Night OT / Friday OT / Holiday OT descriptions & % labels.
 * 2) Other Charges (equipment/tool rentals & recharges, decimal qty allowed).
 * 3) Manual Adjustments (ADJ-01...).
 */
export function buildConsolidatedInvoiceItems(
  invoice: MonthlyInvoiceRecord
): ConsolidatedInvoiceItem[] {
  const bucketMap = new Map<
    string,
    {
      order: number;
      designation: string;
      fatOption: string;
      label: string;
      rate: number;
      qty: number;
      amount: number;
    }
  >();

  const pushBucket = (
    order: number,
    designation: string,
    fatOption: string,
    label: string,
    qty: number,
    rate: number,
    amount: number
  ) => {
    const cleanQty = roundMoney2(qty);
    if (cleanQty <= 0) return;
    const cleanRate = roundMoney2(rate);
    const key = `${designation.toLowerCase()}__${fatOption.toLowerCase()}__${order}__${cleanRate.toFixed(2)}`;
    const prev = bucketMap.get(key);
    if (prev) {
      prev.qty = roundMoney2(prev.qty + cleanQty);
      prev.amount = roundMoney2(prev.amount + amount);
    } else {
      bucketMap.set(key, {
        order,
        designation,
        fatOption,
        label,
        rate: cleanRate,
        qty: cleanQty,
        amount: roundMoney2(amount),
      });
    }
  };

  for (const l of invoice.lines || []) {
    const rawDesig = String(l.billingDesignation || 'Manpower').trim();
    const fat = String(l.fatOption || '').trim();
    const desigLabel = formatDesignationWithFat(rawDesig, fat);
    const nRate = Number(l.normalRateQAR) || 0;

    pushBucket(
      1,
      rawDesig,
      fat,
      `Supply of ${desigLabel} — Normal Hours`,
      l.normalHours,
      l.normalRateQAR,
      l.normalAmountQAR
    );
    pushBucket(
      2,
      rawDesig,
      fat,
      `Normal Overtime charges for ${desigLabel} @ ${formatOtPercentLabel(l.normalOtRateQAR, nRate, 125)}`,
      l.normalOtHours,
      l.normalOtRateQAR,
      l.normalOtAmountQAR
    );
    pushBucket(
      3,
      rawDesig,
      fat,
      `Night Overtime charges for ${desigLabel} @ ${formatOtPercentLabel(l.nightOtRateQAR, nRate, 150)}`,
      l.nightOtHours,
      l.nightOtRateQAR,
      l.nightOtAmountQAR
    );
    pushBucket(
      4,
      rawDesig,
      fat,
      `Friday Overtime charges for ${desigLabel} @ ${formatOtPercentLabel(l.fridayOtRateQAR, nRate, 150)}`,
      l.fridayOtHours,
      l.fridayOtRateQAR,
      l.fridayOtAmountQAR
    );
    pushBucket(
      5,
      rawDesig,
      fat,
      `Holiday Overtime charges for ${desigLabel} @ ${formatOtPercentLabel(l.holidayOtRateQAR, nRate, 150)}`,
      l.holidayOtHours,
      l.holidayOtRateQAR,
      l.holidayOtAmountQAR
    );
  }

  const sortedManpower = Array.from(bucketMap.values()).sort((a, b) => {
    const dCmp = a.designation.localeCompare(b.designation);
    if (dCmp !== 0) return dCmp;
    const fCmp = a.fatOption.localeCompare(b.fatOption);
    if (fCmp !== 0) return fCmp;
    if (a.order !== b.order) return a.order - b.order;
    return a.rate - b.rate;
  });

  const items: ConsolidatedInvoiceItem[] = sortedManpower.map((b, idx) => ({
    code: `ITEM-${String(idx + 1).padStart(2, '0')}`,
    description: b.label,
    unit: 'HR',
    qty: b.qty,
    unitRate: b.rate,
    amount: b.amount,
    kind: 'manpower',
  }));

  let nextItemNum = items.length + 1;
  for (const oc of invoice.otherChargeLines || []) {
    items.push({
      code: `ITEM-${String(nextItemNum++).padStart(2, '0')}`,
      description: oc.description,
      unit: oc.unit,
      qty: roundMoney2(oc.quantity),
      unitRate: roundMoney2(oc.unitRateQAR),
      amount: roundMoney2(oc.amountQAR),
      kind: 'other_charge',
    });
  }

  (invoice.manualAdjustments || []).forEach((adj, idx) => {
    const isDed = adj.type === 'Deduction';
    const amt = roundMoney2(adj.amountQAR);
    items.push({
      code: `ADJ-${String(idx + 1).padStart(2, '0')}`,
      description: `${adj.type}: ${adj.description}${adj.reason ? ` (${adj.reason})` : ''}`,
      unit: 'Lump Sum',
      qty: 1,
      unitRate: isDed ? -amt : amt,
      amount: isDed ? -amt : amt,
      kind: 'adjustment',
      isDeduction: isDed,
    });
  });

  return items;
}

/**
 * Verifies that the Employee-Wise Annexure reconciles 100% to the consolidated manpower invoice items.
 */
export function verifyAnnexureReconciliation(
  invoice: MonthlyInvoiceRecord
): AnnexureReconciliation {
  const items = buildConsolidatedInvoiceItems(invoice).filter(i => i.kind === 'manpower');
  const manpowerItemTotalQAR = roundMoney2(items.reduce((s, i) => s + i.amount, 0));
  const manpowerHoursTotal = roundMoney2(items.reduce((s, i) => s + i.qty, 0));

  const annexureLineTotalQAR = roundMoney2(
    (invoice.lines || []).reduce((s, l) => s + (Number(l.lineTotalQAR) || 0), 0)
  );
  const annexureHoursTotal = roundMoney2(
    (invoice.lines || []).reduce(
      (s, l) =>
        s +
        (Number(l.normalHours) || 0) +
        (Number(l.normalOtHours) || 0) +
        (Number(l.nightOtHours) || 0) +
        (Number(l.fridayOtHours) || 0) +
        (Number(l.holidayOtHours) || 0),
      0
    )
  );

  const diffQAR = roundMoney2(manpowerItemTotalQAR - annexureLineTotalQAR);
  const diffHours = roundMoney2(manpowerHoursTotal - annexureHoursTotal);

  return {
    manpowerItemTotalQAR,
    annexureLineTotalQAR,
    manpowerHoursTotal,
    annexureHoursTotal,
    diffQAR,
    diffHours,
    isReconciled: Math.abs(diffQAR) < 0.01 && Math.abs(diffHours) < 0.01,
  };
}

function sanitizePart(raw?: string | null, fallback = 'All'): string {
  const s = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return s || fallback;
}

export function buildInvoiceExportFilename(
  invoice: Pick<MonthlyInvoiceRecord, 'clientName' | 'projectName' | 'siteFilterName' | 'periodKey' | 'invoiceNo'>,
  ext: string
): string {
  const c = sanitizePart(invoice.clientName, 'Client');
  const p = sanitizePart(invoice.projectName || invoice.siteFilterName, 'AllProjects');
  const per = sanitizePart(invoice.periodKey, 'Period');
  const no = sanitizePart(invoice.invoiceNo, 'INV');
  const cleanExt = String(ext || 'pdf').replace(/^\./, '').toLowerCase();
  return `${c}_${p}_${per}_${no}.${cleanExt}`;
}

export function formatInvoiceQty(n: number | undefined): string {
  const num = Number(n) || 0;
  if (Number.isInteger(num)) return num.toLocaleString('en-US');
  return num.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}
