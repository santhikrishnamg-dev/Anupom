import {
  AssetAuditLine,
  AssetAuditSession,
  AssetDisposalRequest,
  AssetProtocolSettings,
  AssetRegisterSection,
  AssetTransferRequest,
  CompanyAsset,
  CompanyProfile,
  ItemIssuanceRecord
} from '../types';
import {
  addDaysISO,
  diffDaysISO,
  escapeHtml,
  formatQAR,
  getQatarTodayISO,
  parseISODateParts,
  roundQAR,
  sanitizeCsvCell
} from './qatarDateMoney';
import {
  calculateAssetDepreciation,
  evaluateVehicleDocument,
  isVehicleAsset
} from './assetDepreciation';
import { compressFleetFileAttachment } from './fleetUtils';
import { DEFAULT_COMPANY_NAME_EN } from './companyBrandSync';

export interface AssetSectionMeta {
  id: AssetRegisterSection;
  label: string;
  shortLabel: string;
  description: string;
  defaultPrefix: string;
  defaultCategory: CompanyAsset['category'];
}

export const ASSET_REGISTER_SECTIONS: AssetSectionMeta[] = [
  {
    id: 'vehicles',
    label: 'Vehicles',
    shortLabel: 'Vehicles',
    description: 'Company vehicles, fleet units, Istimara/Insurance/Fahes reminders, odometer & depreciation',
    defaultPrefix: 'ATC-VEH',
    defaultCategory: 'Vehicles'
  },
  {
    id: 'office',
    label: 'Office Assets',
    shortLabel: 'Office Assets',
    description: 'Office furniture, office equipment, appliances, AC units, fixtures & HQ items',
    defaultPrefix: 'ATC-OFF',
    defaultCategory: 'Office Assets'
  },
  {
    id: 'it',
    label: 'IT Equipment',
    shortLabel: 'IT Equipment',
    description: 'Laptops, desktops, servers, printers, network gear, phones, SIM/data lines & peripherals',
    defaultPrefix: 'ATC-IT',
    defaultCategory: 'IT Equipment'
  },
  {
    id: 'tools',
    label: 'Tools & Other Equipment',
    shortLabel: 'Tools & Other',
    description: 'Machinery, power tools, surveying instruments, safety equipment & site gear',
    defaultPrefix: 'ATC-TLS',
    defaultCategory: 'Tools & Machinery'
  }
];

export const DEFAULT_ASSET_LOCATIONS: string[] = [
  'West Bay HQ — Head Office',
  'Central Warehouse — Industrial Area St 38',
  'Lusail Site Office & Store',
  'Mesaieed Yard Depot',
  'Al Khor Camp & Store',
  'Dukhan Project Site',
  'Ras Laffan Operations Yard'
];

export const DEFAULT_ASSET_SUBCATEGORIES: Record<AssetRegisterSection, string[]> = {
  vehicles: ['Pickup Truck', 'SUV / 4x4', 'Sedan / Saloon', 'Bus / Van', 'Flatbed / Heavy Truck', 'Water / Fuel Tanker', 'Forklift / Loader'],
  office: ['Executive Desk / Table', 'Ergonomic Chair', 'Filing Cabinet / Safe', 'Air Conditioner (Split/Window)', 'Refrigerator / Pantry Appliance', 'Conference / Display Fixture', 'Water Dispenser', 'Other Office Item'],
  it: ['Laptop', 'Desktop Workstation', 'Monitor / Display', 'Server / NAS', 'Printer / Copier / Scanner', 'Router / Switch / Access Point', 'Smartphone / Tablet', 'SIM / Data Line', 'UPS / Accessory'],
  tools: ['Power Tool / Drill / Grinder', 'Generator / Compressor', 'Surveying / Total Station', 'Welding Machine', 'Scaffolding / Lifting Gear', 'Safety & Testing Meter', 'Site Container / Cabin', 'Other Equipment']
};

export const DEFAULT_ASSET_TAG_PREFIXES: Record<AssetRegisterSection, string> = {
  vehicles: 'ATC-VEH',
  office: 'ATC-OFF',
  it: 'ATC-IT',
  tools: 'ATC-TLS'
};

export const DEFAULT_ASSET_PROTOCOL_SETTINGS: AssetProtocolSettings = {
  id: 'default',
  savedLocations: DEFAULT_ASSET_LOCATIONS,
  subCategoriesBySection: DEFAULT_ASSET_SUBCATEGORIES,
  tagPrefixes: DEFAULT_ASSET_TAG_PREFIXES,
  auditCycleDays: 180,
  requireTransferApproval: true,
  sopSections: {
    purpose:
      `Establish standardized governance for acquisition, tagging, custody assignment, transfers, physical verification audits, depreciation tracking, and authorized disposal of all ${DEFAULT_COMPANY_NAME_EN} company assets.`,
    scope:
      'Applies to all company-owned fixed assets and equipment across Head Office, Industrial Area Warehouse, Yards, and Project Sites, covering Vehicles, Office Assets, IT Equipment, and Tools & Other Equipment.',
    responsibilities:
      '• Store & Asset Officer: Maintains the Master Asset Register, affixes QR Asset Tags, enforces location & custodian data before release, and coordinates periodic physical audits.\n• Accountable Custodian (Manager/Engineer/Staff): Safeguards assigned assets, logs condition changes, initiates transfer requests before reassignment, and verifies custody during audits and employee separation (DCF).\n• Current User: Uses the equipment safely per operational guidelines and reports damage or loss immediately.\n• Department / Project Head: Endorses inter-site or departmental custody transfers.\n• General Manager & Accounts: Approves asset write-offs/disposals and reconciles Net Book Value (NBV) & sale proceeds.',
    lifecycleProcedure:
      '1. Acquisition & Registration: Every purchased asset is logged with Purchase Date, Supplier, Invoice/PO reference, Serial/Chassis Number, Purchase Value (QAR), and Annual Depreciation % before leaving Store.\n2. Tagging & QR Labelling: System auto-assigns a unique tag (e.g. ATC-IT-YYYY-0001) and generates a printable QR Asset Tag sticker affixed visibly to the unit.\n3. Issuance & Custody: No asset may move to "Issued" status without a valid Physical Location AND an Accountable Custodian (plus Current User if shared). Signed Handover Voucher is printed and archived.\n4. Custody Transfer: Reassigning an asset across employees, departments, or sites requires a Transfer Request endorsed by Current Custodian, Department Head, and GM.\n5. Maintenance & Verification: Service/repairs and vehicle compliance (Istimara/Insurance/Fahes) are tracked in-register. Semi-annual Physical Verification Audits check every asset as Found, Missing, Damaged, or Wrong Location.\n6. Separation Gate (DCF): Resigning/terminating employees cannot receive Store/Assets DCF clearance until all held vehicles, IT gear, and tools are returned or formally transferred.\n7. Disposal & Write-Off: Obsolete, damaged beyond repair, sold, lost, or stolen assets require a Disposal Request with GM & Accounts sign-off before moving to "Disposed" status.',
    referenceForms:
      '• Form ATC-AST-01: Asset Handover & Custody Voucher (with Condition & Accessories Checklist)\n• Form ATC-AST-02: Asset Custody Transfer Request & Approval Record\n• Form ATC-AST-03: Physical Verification Audit & Discrepancy Sheet\n• Form ATC-AST-04: Asset Disposal / Write-Off Authorization Voucher\n• Form ATC-AST-05: Printable QR Asset Identification Sticker'
  }
};

export function classifyAssetSection(asset: Pick<CompanyAsset, 'category' | 'assetCode' | 'plateNumber' | 'name' | 'chassisNumber'>): AssetRegisterSection {
  if (isVehicleAsset(asset)) return 'vehicles';
  const cat = String(asset.category || '').toLowerCase();
  if (cat === 'it equipment' || cat === 'mobile & connectivity' || cat.includes('it') || cat.includes('mobile') || cat.includes('computer')) {
    return 'it';
  }
  if (
    cat === 'office furniture' ||
    cat === 'office equipment' ||
    cat === 'office assets' ||
    cat === 'appliances' ||
    cat === 'fixtures' ||
    cat.includes('office') ||
    cat.includes('furniture') ||
    cat.includes('appliance') ||
    cat.includes('fixture')
  ) {
    return 'office';
  }
  return 'tools';
}

export function getAssetPurchaseValueQAR(asset: Pick<CompanyAsset, 'valueQAR' | 'value'>): number {
  const v = asset.valueQAR ?? asset.value ?? 0;
  return Number.isFinite(Number(v)) ? Number(v) : 0;
}

export function getAssetCustodian(asset: CompanyAsset): { id?: string; name?: string; empNo?: string } {
  return {
    id: asset.custodianId || asset.assignedEmployeeId,
    name: asset.custodianName || asset.assignedEmployeeName,
    empNo: asset.custodianEmpNo || asset.assignedEmpNo
  };
}

export function getAssetCurrentUser(asset: CompanyAsset): { id?: string; name?: string; empNo?: string } {
  return {
    id: asset.currentUserId || asset.custodianId || asset.assignedEmployeeId,
    name: asset.currentUserName || asset.custodianName || asset.assignedEmployeeName,
    empNo: asset.currentUserEmpNo || asset.custodianEmpNo || asset.assignedEmpNo
  };
}

export function generateNextAssetTag(
  section: AssetRegisterSection,
  existingAssets: CompanyAsset[],
  purchaseDate?: string,
  customPrefixes?: Partial<Record<AssetRegisterSection, string>>
): string {
  const prefix = (customPrefixes?.[section] || DEFAULT_ASSET_TAG_PREFIXES[section]).trim().toUpperCase();
  const parsed = purchaseDate ? parseISODateParts(purchaseDate) : null;
  const year = parsed?.year || parseISODateParts(getQatarTodayISO())?.year || 2026;
  const base = `${prefix}-${year}-`;

  let maxSeq = 0;
  const existingCodes = new Set<string>();
  (existingAssets || []).forEach(a => {
    const code = String(a.assetCode || '').trim().toUpperCase();
    existingCodes.add(code);
    if (code.startsWith(base)) {
      const num = parseInt(code.slice(base.length), 10);
      if (!isNaN(num) && num > maxSeq) maxSeq = num;
    }
  });

  let next = maxSeq + 1;
  let candidate = `${base}${String(next).padStart(4, '0')}`;
  while (existingCodes.has(candidate)) {
    next += 1;
    candidate = `${base}${String(next).padStart(4, '0')}`;
  }
  return candidate;
}

export function findDuplicateSerial(
  serialNumber: string,
  assets: CompanyAsset[],
  excludeAssetId?: string
): CompanyAsset | undefined {
  const normalized = (serialNumber || '').trim().toUpperCase();
  if (!normalized || normalized === 'N/A' || normalized === 'NA' || normalized === '-' || normalized === 'NONE') {
    return undefined;
  }
  return assets.find(a => {
    if (excludeAssetId && a.id === excludeAssetId) return false;
    return String(a.serialNumber || '').trim().toUpperCase() === normalized;
  });
}

export interface FiscalYearBounds {
  fiscalYear: number;
  startMonth: number;
  startISO: string;
  endISO: string;
  label: string;
  months: Array<{ year: number; month: number; key: string; label: string }>;
}

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getFiscalYearBounds(fiscalYear: number, startMonth = 1): FiscalYearBounds {
  const sm = Math.min(12, Math.max(1, Math.round(startMonth || 1)));
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const startISO = `${fiscalYear}-${pad2(sm)}-01`;

  // End month is 11 months after startMonth
  const endMonthZero = (sm - 1 + 11) % 12;
  const endYear = sm === 1 ? fiscalYear : fiscalYear + 1;
  const endMonth = endMonthZero + 1;
  const lastDay = new Date(endYear, endMonth, 0).getDate();
  const endISO = `${endYear}-${pad2(endMonth)}-${pad2(lastDay)}`;

  const months: FiscalYearBounds['months'] = [];
  for (let i = 0; i < 12; i++) {
    const mZero = sm - 1 + i;
    const y = fiscalYear + Math.floor(mZero / 12);
    const m = (mZero % 12) + 1;
    months.push({
      year: y,
      month: m,
      key: `${y}-${pad2(m)}`,
      label: `${MONTH_ABBR[m - 1]} ${String(y).slice(-2)}`
    });
  }

  const label =
    sm === 1
      ? `FY ${fiscalYear} (Jan – Dec)`
      : `FY ${fiscalYear}/${String(fiscalYear + 1).slice(-2)} (${MONTH_ABBR[sm - 1]} ${fiscalYear} – ${MONTH_ABBR[endMonth - 1]} ${endYear})`;

  return { fiscalYear, startMonth: sm, startISO, endISO, label, months };
}

export interface AssetDashboardStats {
  activeAssetsCount: number;
  retiredOrDisposedCount: number;
  retiredCount: number;
  disposedCount: number;
  totalPurchaseValueQAR: number;
  totalCurrentBookValueQAR: number;
  totalDepreciationQAR: number;
  fyPurchasesCount: number;
  fyPurchasesValueQAR: number;
  byCategory: Array<{ section: AssetRegisterSection; name: string; count: number; purchaseValue: number; currentValue: number }>;
  byStatus: Array<{ status: string; count: number; value: number }>;
  monthlyPurchases: Array<{ key: string; label: string; count: number; valueQAR: number }>;
  byLocationTop8: Array<{ name: string; count: number; valueQAR: number }>;
  byProjectDeptTop8: Array<{ name: string; count: number; valueQAR: number }>;
  alerts: {
    warrantyExpiring60: Array<{ asset: CompanyAsset; expiryDate: string; daysRemaining: number }>;
    vehicleDocsExpiring: Array<{ asset: CompanyAsset; docType: string; expiryDate: string; daysRemaining: number }>;
    overdueReturns: Array<{ asset: CompanyAsset; expectedReturnDate: string; daysOverdue: number }>;
    missingCustodianOrLocation: Array<{ asset: CompanyAsset; missingCustodian: boolean; missingLocation: boolean }>;
    unverifiedAuditAssets: CompanyAsset[];
    fullyDepreciatedAssets: CompanyAsset[];
  };
  totalAlertCount: number;
}

export function computeAssetDashboardStats(params: {
  assets: CompanyAsset[];
  fiscalYear: number;
  fiscalYearStartMonth?: number;
  auditCycleDays?: number;
  filters?: {
    section?: AssetRegisterSection | 'All';
    location?: string;
    departmentOrProject?: string;
    status?: string;
  };
}): AssetDashboardStats {
  const { assets, fiscalYear, fiscalYearStartMonth = 1, auditCycleDays = 180, filters } = params;
  const todayISO = getQatarTodayISO();
  const fyBounds = getFiscalYearBounds(fiscalYear, fiscalYearStartMonth);

  const filtered = (assets || []).filter(a => {
    if (filters?.section && filters.section !== 'All') {
      if (classifyAssetSection(a) !== filters.section) return false;
    }
    if (filters?.location && filters.location !== 'All') {
      if ((a.storageLocation || '').trim() !== filters.location) return false;
    }
    if (filters?.departmentOrProject && filters.departmentOrProject !== 'All') {
      const deptProj = `${a.department || ''}|||${a.project || ''}`;
      if (a.department !== filters.departmentOrProject && a.project !== filters.departmentOrProject && !deptProj.includes(filters.departmentOrProject)) {
        return false;
      }
    }
    if (filters?.status && filters.status !== 'All') {
      if (a.status !== filters.status) return false;
    }
    return true;
  });

  const retiredCount = filtered.filter(a => a.status === 'Retired').length;
  const disposedCount = filtered.filter(a => a.status === 'Disposed').length;
  const retiredOrDisposedCount = retiredCount + disposedCount;

  const activeAssets = filtered.filter(a => a.status !== 'Retired' && a.status !== 'Disposed');

  let totalPurchaseValueQAR = 0;
  let totalCurrentBookValueQAR = 0;

  const sectionBuckets: Record<AssetRegisterSection, { count: number; purchaseValue: number; currentValue: number }> = {
    vehicles: { count: 0, purchaseValue: 0, currentValue: 0 },
    office: { count: 0, purchaseValue: 0, currentValue: 0 },
    it: { count: 0, purchaseValue: 0, currentValue: 0 },
    tools: { count: 0, purchaseValue: 0, currentValue: 0 }
  };

  const statusMap = new Map<string, { count: number; value: number }>();
  const locationMap = new Map<string, { count: number; valueQAR: number }>();
  const projDeptMap = new Map<string, { count: number; valueQAR: number }>();
  const monthPurchaseMap = new Map<string, { count: number; valueQAR: number }>();
  fyBounds.months.forEach(m => monthPurchaseMap.set(m.key, { count: 0, valueQAR: 0 }));

  let fyPurchasesCount = 0;
  let fyPurchasesValueQAR = 0;

  const warrantyExpiring60: AssetDashboardStats['alerts']['warrantyExpiring60'] = [];
  const vehicleDocsExpiring: AssetDashboardStats['alerts']['vehicleDocsExpiring'] = [];
  const overdueReturns: AssetDashboardStats['alerts']['overdueReturns'] = [];
  const missingCustodianOrLocation: AssetDashboardStats['alerts']['missingCustodianOrLocation'] = [];
  const unverifiedAuditAssets: CompanyAsset[] = [];
  const fullyDepreciatedAssets: CompanyAsset[] = [];

  filtered.forEach(asset => {
    const dep = calculateAssetDepreciation(asset);
    const pv = dep.purchaseValue;
    const cv = dep.currentValue;
    const isActiveAsset = asset.status !== 'Retired' && asset.status !== 'Disposed';

    const stEntry = statusMap.get(asset.status) || { count: 0, value: 0 };
    stEntry.count += 1;
    stEntry.value = roundQAR(stEntry.value + cv);
    statusMap.set(asset.status, stEntry);

    if (asset.purchaseDate && asset.purchaseDate >= fyBounds.startISO && asset.purchaseDate <= fyBounds.endISO) {
      fyPurchasesCount += 1;
      fyPurchasesValueQAR = roundQAR(fyPurchasesValueQAR + pv);
      const ym = asset.purchaseDate.slice(0, 7);
      const mBucket = monthPurchaseMap.get(ym);
      if (mBucket) {
        mBucket.count += 1;
        mBucket.valueQAR = roundQAR(mBucket.valueQAR + pv);
      }
    }

    if (!isActiveAsset) return;

    totalPurchaseValueQAR = roundQAR(totalPurchaseValueQAR + pv);
    totalCurrentBookValueQAR = roundQAR(totalCurrentBookValueQAR + cv);

    const sec = classifyAssetSection(asset);
    sectionBuckets[sec].count += 1;
    sectionBuckets[sec].purchaseValue = roundQAR(sectionBuckets[sec].purchaseValue + pv);
    sectionBuckets[sec].currentValue = roundQAR(sectionBuckets[sec].currentValue + cv);

    const locName = (asset.storageLocation || '').trim() || 'Unassigned Location';
    const locEntry = locationMap.get(locName) || { count: 0, valueQAR: 0 };
    locEntry.count += 1;
    locEntry.valueQAR = roundQAR(locEntry.valueQAR + cv);
    locationMap.set(locName, locEntry);

    const pdName = (asset.project || asset.department || '').trim() || 'Unassigned Dept/Project';
    const pdEntry = projDeptMap.get(pdName) || { count: 0, valueQAR: 0 };
    pdEntry.count += 1;
    pdEntry.valueQAR = roundQAR(pdEntry.valueQAR + cv);
    projDeptMap.set(pdName, pdEntry);

    // Alerts
    if (asset.warrantyEndDate) {
      const daysRem = diffDaysISO(todayISO, asset.warrantyEndDate);
      if (daysRem !== null && daysRem <= 60) {
        warrantyExpiring60.push({ asset, expiryDate: asset.warrantyEndDate, daysRemaining: daysRem });
      }
    }

    if (isVehicleAsset(asset) && Array.isArray(asset.documentReminders)) {
      asset.documentReminders.forEach(doc => {
        const evalDoc = evaluateVehicleDocument(doc);
        if (evalDoc.status === 'expired' || evalDoc.status === 'due-soon') {
          vehicleDocsExpiring.push({
            asset,
            docType: doc.docType,
            expiryDate: doc.expiryDate,
            daysRemaining: evalDoc.daysLeft ?? 0
          });
        }
      });
    }

    if (asset.status === 'Issued' && asset.expectedReturnDate) {
      const daysUntil = diffDaysISO(todayISO, asset.expectedReturnDate);
      if (daysUntil !== null && daysUntil < 0) {
        overdueReturns.push({ asset, expectedReturnDate: asset.expectedReturnDate, daysOverdue: Math.abs(daysUntil) });
      }
    }

    const cust = getAssetCustodian(asset);
    const missingLocation = !(asset.storageLocation || '').trim();
    const missingCustodian = asset.status === 'Issued' && !cust.id && !(cust.name || '').trim();
    if (missingLocation || missingCustodian) {
      missingCustodianOrLocation.push({ asset, missingCustodian, missingLocation });
    }

    if (!asset.lastVerifiedDate) {
      unverifiedAuditAssets.push(asset);
    } else {
      const daysSinceAudit = diffDaysISO(asset.lastVerifiedDate, todayISO);
      if (daysSinceAudit !== null && daysSinceAudit > auditCycleDays) {
        unverifiedAuditAssets.push(asset);
      }
    }

    if (pv > 0 && (dep.depreciatedPct >= 100 || dep.currentValue <= dep.salvageValue + 0.01)) {
      fullyDepreciatedAssets.push(asset);
    }
  });

  const byCategory = ASSET_REGISTER_SECTIONS.map(sec => ({
    section: sec.id,
    name: sec.label,
    count: sectionBuckets[sec.id].count,
    purchaseValue: sectionBuckets[sec.id].purchaseValue,
    currentValue: sectionBuckets[sec.id].currentValue
  }));

  const byStatus = Array.from(statusMap.entries()).map(([status, v]) => ({
    status,
    count: v.count,
    value: v.value
  }));

  const monthlyPurchases = fyBounds.months.map(m => {
    const b = monthPurchaseMap.get(m.key) || { count: 0, valueQAR: 0 };
    return { key: m.key, label: m.label, count: b.count, valueQAR: b.valueQAR };
  });

  const byLocationTop8 = Array.from(locationMap.entries())
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) => b.count - a.count || b.valueQAR - a.valueQAR)
    .slice(0, 8);

  const byProjectDeptTop8 = Array.from(projDeptMap.entries())
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) => b.count - a.count || b.valueQAR - a.valueQAR)
    .slice(0, 8);

  const totalAlertCount =
    warrantyExpiring60.length +
    vehicleDocsExpiring.length +
    overdueReturns.length +
    missingCustodianOrLocation.length +
    unverifiedAuditAssets.length +
    fullyDepreciatedAssets.length;

  return {
    activeAssetsCount: activeAssets.length,
    retiredOrDisposedCount,
    retiredCount,
    disposedCount,
    totalPurchaseValueQAR,
    totalCurrentBookValueQAR,
    totalDepreciationQAR: roundQAR(Math.max(0, totalPurchaseValueQAR - totalCurrentBookValueQAR)),
    fyPurchasesCount,
    fyPurchasesValueQAR,
    byCategory,
    byStatus,
    monthlyPurchases,
    byLocationTop8,
    byProjectDeptTop8,
    alerts: {
      warrantyExpiring60: warrantyExpiring60.sort((a, b) => a.daysRemaining - b.daysRemaining),
      vehicleDocsExpiring: vehicleDocsExpiring.sort((a, b) => a.daysRemaining - b.daysRemaining),
      overdueReturns: overdueReturns.sort((a, b) => b.daysOverdue - a.daysOverdue),
      missingCustodianOrLocation,
      unverifiedAuditAssets,
      fullyDepreciatedAssets
    },
    totalAlertCount
  };
}

export async function compressAssetImage(file: File, uploadedBy?: string) {
  const att = await compressFleetFileAttachment(file);
  return {
    ...att,
    uploadedAt: att.uploadedAt || new Date().toISOString(),
    uploadedBy
  };
}

export function printHtmlSafely(html: string) {
  const existing = document.getElementById('tcm-asset-print-iframe');
  if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

  const iframe = document.createElement('iframe');
  iframe.id = 'tcm-asset-print-iframe';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document || iframe.contentDocument;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (e) {
      console.warn('Iframe print warning:', e);
    }
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 3000);
  }, 250);
}

export function exportRowsToCsv(filename: string, headers: string[], rows: Array<Array<unknown>>) {
  const headerLine = headers.map(h => sanitizeCsvCell(h)).join(',');
  const dataLines = rows.map(row => row.map(cell => sanitizeCsvCell(cell)).join(','));
  const csvContent = '\uFEFF' + [headerLine, ...dataLines].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseAssetsCsvImport(
  csvText: string,
  existingAssets: CompanyAsset[],
  defaultSection: AssetRegisterSection,
  tagPrefixes?: Partial<Record<AssetRegisterSection, string>>
): { valid: Array<Omit<CompanyAsset, 'id'>>; errors: string[] } {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter(l => l.trim().length > 0);
  if (lines.length < 2) {
    return { valid: [], errors: ['CSV file must contain a header row and at least one data row.'] };
  }

  const splitCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitCsvLine(lines[0]).map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const idx = (keys: string[]) => headers.findIndex(h => keys.includes(h));

  const nameIdx = idx(['name', 'assetname', 'description']);
  if (nameIdx < 0) {
    return { valid: [], errors: ['CSV missing required "name" or "assetName" column.'] };
  }

  const tagIdx = idx(['assetcode', 'assettag', 'tag', 'code']);
  const catIdx = idx(['category']);
  const subCatIdx = idx(['subcategory', 'type']);
  const makeIdx = idx(['make', 'brand']);
  const modelIdx = idx(['model', 'makemodel']);
  const serialIdx = idx(['serialnumber', 'serial', 'sn']);
  const plateIdx = idx(['platenumber', 'plate']);
  const locIdx = idx(['storagelocation', 'location', 'site']);
  const deptIdx = idx(['department', 'dept']);
  const projIdx = idx(['project']);
  const dateIdx = idx(['purchasedate', 'date']);
  const valIdx = idx(['valueqar', 'purchasevalue', 'value', 'cost']);
  const depIdx = idx(['annualdepreciationpct', 'depreciationpct', 'depreciation']);
  const condIdx = idx(['condition']);
  const supIdx = idx(['supplier', 'vendor']);
  const invIdx = idx(['invoiceno', 'invoice']);
  const poIdx = idx(['ponumber', 'po']);
  const warIdx = idx(['warrantyenddate', 'warrantyend', 'warranty']);
  const notesIdx = idx(['notes', 'remarks']);

  const todayISO = getQatarTodayISO();
  const tempPool = [...existingAssets];
  const valid: Array<Omit<CompanyAsset, 'id'>> = [];
  const errors: string[] = [];

  const sectionMeta = ASSET_REGISTER_SECTIONS.find(s => s.id === defaultSection) || ASSET_REGISTER_SECTIONS[1];

  for (let r = 1; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r]);
    const name = (cols[nameIdx] || '').trim();
    if (!name) {
      errors.push(`Row ${r + 1}: Asset name is required.`);
      continue;
    }
    const pDate = dateIdx >= 0 ? (cols[dateIdx] || '').trim() : '';
    if (pDate && pDate > todayISO) {
      errors.push(`Row ${r + 1} (${name}): Purchase date "${pDate}" cannot be in the future.`);
      continue;
    }
    const rawVal = valIdx >= 0 ? Number(String(cols[valIdx] || '0').replace(/[^0-9.-]/g, '')) : 0;
    if (isNaN(rawVal) || rawVal < 0) {
      errors.push(`Row ${r + 1} (${name}): Purchase value must be >= 0.`);
      continue;
    }

    const serial = serialIdx >= 0 && cols[serialIdx] ? cols[serialIdx].trim() : 'N/A';
    const dupSerial = findDuplicateSerial(serial, tempPool);
    if (dupSerial) {
      errors.push(`Row ${r + 1} (${name}): Duplicate serial number "${serial}" already used on ${dupSerial.assetCode}.`);
      continue;
    }

    const rawTag = tagIdx >= 0 ? (cols[tagIdx] || '').trim().toUpperCase() : '';
    const duplicateTag = rawTag && tempPool.some(a => (a.assetCode || '').toUpperCase() === rawTag);
    const category = (catIdx >= 0 && cols[catIdx] ? cols[catIdx].trim() : sectionMeta.defaultCategory) as CompanyAsset['category'];
    const plateNumber = plateIdx >= 0 ? cols[plateIdx]?.trim() : undefined;
    const sec = classifyAssetSection({ category, name, assetCode: rawTag, plateNumber });
    const assetCode = rawTag && !duplicateTag ? rawTag : generateNextAssetTag(sec, tempPool, pDate || todayISO, tagPrefixes);

    const condRaw = condIdx >= 0 ? (cols[condIdx] || '').trim() : 'Good';
    const condition: CompanyAsset['condition'] =
      condRaw === 'New' || condRaw === 'Good' || condRaw === 'Fair' || condRaw === 'Damaged' ? condRaw : 'Good';

    const make = makeIdx >= 0 ? cols[makeIdx]?.trim() : undefined;
    const model = modelIdx >= 0 ? cols[modelIdx]?.trim() : undefined;

    const draft: Omit<CompanyAsset, 'id'> = {
      assetCode,
      name,
      category,
      subCategory: subCatIdx >= 0 ? cols[subCatIdx]?.trim() : undefined,
      make,
      model,
      makeModel: [make, model].filter(Boolean).join(' ') || undefined,
      serialNumber: serial,
      plateNumber: plateIdx >= 0 ? cols[plateIdx]?.trim() : undefined,
      storageLocation: locIdx >= 0 && cols[locIdx] ? cols[locIdx].trim() : DEFAULT_ASSET_LOCATIONS[0],
      department: deptIdx >= 0 ? cols[deptIdx]?.trim() : undefined,
      project: projIdx >= 0 ? cols[projIdx]?.trim() : undefined,
      purchaseDate: pDate || todayISO,
      valueQAR: roundQAR(rawVal),
      annualDepreciationPct: depIdx >= 0 && cols[depIdx] ? Math.max(0, Math.min(100, Number(cols[depIdx]) || 0)) : 20,
      supplier: supIdx >= 0 ? cols[supIdx]?.trim() : undefined,
      invoiceNo: invIdx >= 0 ? cols[invIdx]?.trim() : undefined,
      poNumber: poIdx >= 0 ? cols[poIdx]?.trim() : undefined,
      warrantyEndDate: warIdx >= 0 ? cols[warIdx]?.trim() : undefined,
      status: 'Available',
      condition,
      notes: notesIdx >= 0 ? cols[notesIdx]?.trim() : undefined
    };

    valid.push(draft);
    tempPool.push({ ...draft, id: `tmp-${r}` });
  }

  return { valid, errors };
}

export function buildCompanyLetterheadHtml(params: {
  company: CompanyProfile;
  title: string;
  subtitle?: string;
  bodyHtml: string;
  landscape?: boolean;
}): string {
  const { company, title, subtitle, bodyHtml, landscape } = params;
  const today = getQatarTodayISO();
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 11px; line-height: 1.45; }
  .lh { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
  .lh-title { font-size: 16px; font-weight: 800; color: #0f172a; text-transform: uppercase; letter-spacing: 0.4px; }
  .lh-sub { font-size: 10px; color: #475569; margin-top: 2px; }
  .doc-title { text-align: right; }
  .doc-title h2 { margin: 0; font-size: 14px; color: #b45309; text-transform: uppercase; }
  .doc-title div { font-size: 10px; color: #475569; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 700; font-size: 10px; text-transform: uppercase; color: #1e293b; }
  .num { text-align: right; font-family: monospace; white-space: nowrap; }
  .badge { display: inline-block; padding: 1px 6px; border-radius: 4px; font-size: 9px; font-weight: 700; border: 1px solid #cbd5e1; background: #f8fafc; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
  .box { border: 1px solid #cbd5e1; border-radius: 4px; padding: 8px 10px; background: #f8fafc; }
  .box h4 { margin: 0 0 4px 0; font-size: 10px; text-transform: uppercase; color: #475569; }
  .sign-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-top: 28px; }
  .sign-box { border-top: 1px solid #334155; padding-top: 6px; font-size: 10px; }
  .footer { margin-top: 18px; border-top: 1px solid #cbd5e1; padding-top: 6px; font-size: 9px; color: #64748b; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <div class="lh">
    <div>
      <div class="lh-title">${escapeHtml(company.name || DEFAULT_COMPANY_NAME_EN)}</div>
      <div class="lh-sub">CR No: ${escapeHtml(company.crNumber || '')} • ${escapeHtml(company.address || '')} • ${escapeHtml(company.phone || '')}</div>
    </div>
    <div class="doc-title">
      <h2>${escapeHtml(title)}</h2>
      <div>${subtitle ? escapeHtml(subtitle) + ' • ' : ''}Printed: ${escapeHtml(today)}</div>
    </div>
  </div>
  ${bodyHtml}
  <div class="footer">
    <span>${escapeHtml(company.name || DEFAULT_COMPANY_NAME_EN)} — Assets & Inventory Governance</span>
    <span>All amounts in QAR • Confidential Internal Record</span>
  </div>
</body>
</html>`;
}

export function buildAssetHandoverVoucherHtml(params: {
  company: CompanyProfile;
  asset: CompanyAsset;
  voucherType: 'ISSUE / HANDOVER VOUCHER' | 'CUSTODY TRANSFER VOUCHER' | 'ASSET RETURN RECEIPT';
  voucherNo: string;
  actionDate: string;
  custodianName: string;
  custodianEmpNo?: string;
  currentUserName?: string;
  currentUserEmpNo?: string;
  location: string;
  project?: string;
  department?: string;
  condition: string;
  accessories?: string;
  expectedReturnDate?: string;
  issuedBy: string;
  notes?: string;
}): string {
  const {
    company,
    asset,
    voucherType,
    voucherNo,
    actionDate,
    custodianName,
    custodianEmpNo,
    currentUserName,
    currentUserEmpNo,
    location,
    project,
    department,
    condition,
    accessories,
    expectedReturnDate,
    issuedBy,
    notes
  } = params;

  const bodyHtml = `
    <div class="grid2">
      <div class="box">
        <h4>Asset Identification</h4>
        <div><strong>Asset Tag:</strong> ${escapeHtml(asset.assetCode)}</div>
        <div><strong>Asset Name:</strong> ${escapeHtml(asset.name)}</div>
        <div><strong>Category / Sub-type:</strong> ${escapeHtml(asset.category)}${asset.subCategory ? ' / ' + escapeHtml(asset.subCategory) : ''}</div>
        <div><strong>Make / Model:</strong> ${escapeHtml([asset.make, asset.model].filter(Boolean).join(' ') || asset.makeModel || 'N/A')}</div>
        <div><strong>Serial / Plate:</strong> ${escapeHtml(asset.serialNumber || 'N/A')}${asset.plateNumber ? ' • Plate: ' + escapeHtml(asset.plateNumber) : ''}</div>
      </div>
      <div class="box">
        <h4>Custody & Location Details</h4>
        <div><strong>Voucher No:</strong> ${escapeHtml(voucherNo)}</div>
        <div><strong>Date:</strong> ${escapeHtml(actionDate)}</div>
        <div><strong>Accountable Custodian:</strong> ${escapeHtml(custodianName)}${custodianEmpNo ? ` (#${escapeHtml(custodianEmpNo)})` : ''}</div>
        <div><strong>Current User:</strong> ${escapeHtml(currentUserName || custodianName)}${currentUserEmpNo ? ` (#${escapeHtml(currentUserEmpNo)})` : ''}</div>
        <div><strong>Physical Location:</strong> ${escapeHtml(location)}</div>
        <div><strong>Dept / Project:</strong> ${escapeHtml([department, project].filter(Boolean).join(' / ') || 'General Operations')}</div>
      </div>
    </div>
    <table>
      <tr>
        <th>Condition</th>
        <th>Expected Return</th>
        <th>Included Accessories / Kit</th>
        <th>Notes / Remarks</th>
      </tr>
      <tr>
        <td><strong>${escapeHtml(condition)}</strong></td>
        <td>${escapeHtml(expectedReturnDate || 'Permanent / Ongoing Custody')}</td>
        <td>${escapeHtml(accessories || 'Standard Unit & Charger/Keys')}</td>
        <td>${escapeHtml(notes || 'Handed over in working condition.')}</td>
      </tr>
    </table>
    <p style="margin-top: 12px; font-size: 10px; color: #334155;">
      <strong>Custody Declaration:</strong> I acknowledge receipt of the above company asset in the stated condition and accept responsibility for its safekeeping, proper operational use, and return upon project completion, transfer, or separation clearance (DCF).
    </p>
    <div class="sign-row">
      <div class="sign-box"><strong>Accountable Custodian</strong><br/>${escapeHtml(custodianName)}<br/>Date & Signature: ___________________</div>
      <div class="sign-box"><strong>Current User (if different)</strong><br/>${escapeHtml(currentUserName || 'Same as Custodian')}<br/>Date & Signature: ___________________</div>
      <div class="sign-box"><strong>Issued / Verified By (Store / Admin)</strong><br/>${escapeHtml(issuedBy)}<br/>Date & Signature: ___________________</div>
    </div>
  `;

  return buildCompanyLetterheadHtml({
    company,
    title: voucherType,
    subtitle: `Ref: ${voucherNo}`,
    bodyHtml
  });
}

export function buildAssetTagStickerHtml(params: {
  company: CompanyProfile;
  asset: CompanyAsset;
  qrDataUrl: string;
}): string {
  const { company, asset, qrDataUrl } = params;
  const cust = getAssetCustodian(asset);
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Asset Tag - ${escapeHtml(asset.assetCode)}</title>
<style>
  @page { size: 80mm 45mm; margin: 2mm; }
  body { font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 4px; color: #0f172a; }
  .sticker { border: 1.5px solid #0f172a; border-radius: 6px; padding: 6px 8px; display: flex; align-items: center; gap: 8px; width: 74mm; height: 39mm; box-sizing: border-box; }
  .qr { width: 26mm; height: 26mm; shrink: 0; }
  .meta { flex: 1; font-size: 8px; line-height: 1.3; overflow: hidden; }
  .org { font-size: 7px; font-weight: 800; text-transform: uppercase; color: #b45309; letter-spacing: 0.3px; }
  .code { font-size: 11px; font-weight: 800; font-family: monospace; margin: 1px 0 2px 0; }
  .name { font-size: 9px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
</head>
<body>
  <div class="sticker">
    ${qrDataUrl ? `<img class="qr" src="${qrDataUrl}" alt="QR" />` : ''}
    <div class="meta">
      <div class="org">${escapeHtml((company.name || DEFAULT_COMPANY_NAME_EN).toUpperCase())}</div>
      <div class="code">${escapeHtml(asset.assetCode)}</div>
      <div class="name">${escapeHtml(asset.name)}</div>
      <div>S/N: ${escapeHtml(asset.serialNumber || 'N/A')}</div>
      <div>Loc: ${escapeHtml(asset.storageLocation || 'Unassigned')}</div>
      <div>Cust: ${escapeHtml(cust.name || 'Store / Pool')}</div>
    </div>
  </div>
</body>
</html>`;
}

export function buildSopPrintHtml(company: CompanyProfile, settings: AssetProtocolSettings): string {
  const s = settings.sopSections;
  const block = (heading: string, content: string) => `
    <div style="margin-bottom: 12px;">
      <h3 style="margin: 0 0 4px 0; font-size: 12px; text-transform: uppercase; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-bottom: 2px;">${escapeHtml(heading)}</h3>
      <div style="white-space: pre-line; font-size: 11px; color: #1e293b;">${escapeHtml(content)}</div>
    </div>
  `;
  const bodyHtml = `
    <div class="box" style="margin-bottom: 12px;">
      <strong>Standard Operating Procedure (SOP-ATC-AST-01)</strong> • Audit Cycle: Every ${settings.auditCycleDays} days • Transfer Approval Enforced: ${settings.requireTransferApproval ? 'Yes' : 'No'}
    </div>
    ${block('1. Purpose', s.purpose)}
    ${block('2. Scope', s.scope)}
    ${block('3. Roles & Responsibilities', s.responsibilities)}
    ${block('4. Asset Lifecycle Procedure', s.lifecycleProcedure)}
    ${block('5. Reference Forms & Vouchers', s.referenceForms)}
  `;
  return buildCompanyLetterheadHtml({
    company,
    title: 'Asset Management Protocol & SOP',
    subtitle: 'Document SOP-ATC-AST-01',
    bodyHtml
  });
}

export function getRecentAssetActivity(params: {
  assets: CompanyAsset[];
  transfers: AssetTransferRequest[];
  disposals: AssetDisposalRequest[];
  issuances: ItemIssuanceRecord[];
}): Array<{ id: string; date: string; type: string; assetCode: string; assetName: string; summary: string; actor: string }> {
  const items: Array<{ id: string; date: string; type: string; assetCode: string; assetName: string; summary: string; actor: string }> = [];

  (params.transfers || []).forEach(t => {
    items.push({
      id: `tr-${t.id}`,
      date: t.updatedAt || t.transferDate || t.createdAt,
      type: `Transfer (${t.status})`,
      assetCode: t.assetCode,
      assetName: t.assetName,
      summary: `${t.fromCustodianName || 'Store'} → ${t.toCustodianName} (${t.toLocation})`,
      actor: t.requestedByName
    });
  });

  (params.disposals || []).forEach(d => {
    items.push({
      id: `dp-${d.id}`,
      date: d.updatedAt || d.disposalDate || d.createdAt,
      type: `Disposal (${d.status})`,
      assetCode: d.assetCode,
      assetName: d.assetName,
      summary: `${d.reason} • Book: ${formatQAR(d.bookValueQAR, 2)}`,
      actor: d.requestedByName
    });
  });

  (params.issuances || [])
    .filter(i => i.itemType === 'Fixed Asset / Tool' || Boolean(i.assetId))
    .slice(0, 20)
    .forEach(i => {
      items.push({
        id: `iss-${i.id}`,
        date: i.actualReturnDate || i.issueDate,
        type: i.status === 'Returned' ? 'Returned' : 'Issued',
        assetCode: i.itemCode,
        assetName: i.itemName,
        summary: i.status === 'Returned' ? `Returned by ${i.employeeName}` : `Issued to ${i.employeeName}`,
        actor: i.status === 'Returned' ? i.returnedBy || i.issuedBy : i.issuedBy
      });
    });

  (params.assets || []).forEach(a => {
    (a.auditTrail || []).slice(0, 5).forEach(entry => {
      items.push({
        id: `at-${a.id}-${entry.id}`,
        date: entry.timestamp,
        type: entry.action,
        assetCode: a.assetCode,
        assetName: a.name,
        summary: entry.notes || (entry.field ? `${entry.field}: ${entry.oldValue || '—'} → ${entry.newValue || '—'}` : entry.action),
        actor: entry.actor
      });
    });
  });

  return items
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    .slice(0, 18);
}

// Re-export helpers for convenience
export { addDaysISO, diffDaysISO, formatQAR, getQatarTodayISO, roundQAR };
export type { AssetAuditLine, AssetAuditSession };
