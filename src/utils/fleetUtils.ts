import {
  CompanyAsset,
  Employee,
  FleetAccidentCase,
  FleetAlertsSummary,
  FleetAttachment,
  FleetFine,
  FleetFuelEntry,
  FleetMaintenanceRecord,
  FleetPartReplacement,
  FleetServiceRecord,
  FleetServiceRule,
  ItemIssuanceRecord
} from '../types';
import {
  addDaysISO,
  addMonthsISO,
  diffDaysISO,
  getQatarTodayISO,
  roundQAR,
  sanitizeCsvCell
} from './qatarDateMoney';
import { calculateAssetDepreciation, evaluateVehicleDocument, isVehicleAsset } from './assetDepreciation';
import { getAssetCustodyHistory } from './assetCustodyUtils';

export type ServiceRuleStatus = 'OK' | 'Due Soon' | 'Overdue';

export interface EvaluatedServiceRule {
  rule: FleetServiceRule;
  status: ServiceRuleStatus;
  daysUntilDue: number | null;
  kmUntilDue: number | null;
  reason: string;
}

/**
 * Compresses an uploaded image file client-side (max ~1280px, JPEG ~0.7) to stay well
 * below Firestore's 1 MB document limit. Non-image files (e.g. PDF) are kept under 450 KB.
 */
export async function compressFleetFileAttachment(file: File): Promise<FleetAttachment> {
  const nowIso = new Date().toISOString();
  const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  if (file.type.startsWith('image/')) {
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Invalid image format.'));
        image.src = dataUrl;
      });

      const MAX_DIM = 1280;
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > MAX_DIM || height > MAX_DIM) {
        if (width >= height) {
          height = Math.round((height * MAX_DIM) / width);
          width = MAX_DIM;
        } else {
          width = Math.round((width * MAX_DIM) / height);
          height = MAX_DIM;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, width);
      canvas.height = Math.max(1, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      let compressed = canvas.toDataURL('image/jpeg', 0.72);
      if (compressed.length > 360_000) {
        compressed = canvas.toDataURL('image/jpeg', 0.55);
      }

      return {
        id,
        name: file.name.replace(/\.[^.]+$/, '') + '.jpg',
        dataUrl: compressed,
        type: 'image/jpeg',
        sizeBytes: Math.round((compressed.length * 3) / 4),
        uploadedAt: nowIso
      };
    } catch {
      // Fallback below if browser image decode fails
    }
  }

  if (file.size > 450 * 1024) {
    throw new Error(`"${file.name}" exceeds 450 KB limit for non-image files. Please upload a smaller PDF or image.`);
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });

  return {
    id,
    name: file.name,
    dataUrl,
    type: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    uploadedAt: nowIso
  };
}

/**
 * Evaluates a per-vehicle preventive service rule against current date & odometer.
 */
export function evaluateServiceRule(
  rule: FleetServiceRule,
  vehicle: CompanyAsset | undefined,
  todayISO: string = getQatarTodayISO()
): EvaluatedServiceRule {
  if (!rule.isActive) {
    return { rule, status: 'OK', daysUntilDue: null, kmUntilDue: null, reason: 'Rule paused' };
  }

  const dueSoonDays = Number(rule.dueSoonDaysThreshold) > 0 ? Number(rule.dueSoonDaysThreshold) : 14;
  const dueSoonKm = Number(rule.dueSoonKmThreshold) > 0 ? Number(rule.dueSoonKmThreshold) : 500;
  const currentOdo = vehicle?.currentOdometerKm;

  let nextDate = rule.nextDueDate;
  if (!nextDate && rule.lastServiceDate && rule.intervalMonths && rule.intervalMonths > 0) {
    nextDate = addMonthsISO(rule.lastServiceDate, rule.intervalMonths);
  }

  let nextOdo = rule.nextDueOdometerKm;
  if (
    (nextOdo === undefined || nextOdo === null) &&
    rule.lastServiceOdometerKm !== undefined &&
    rule.intervalKm &&
    rule.intervalKm > 0
  ) {
    nextOdo = rule.lastServiceOdometerKm + rule.intervalKm;
  }

  const daysUntilDue = nextDate ? diffDaysISO(todayISO, nextDate) : null;
  const kmUntilDue =
    nextOdo !== undefined && nextOdo !== null && currentOdo !== undefined && currentOdo !== null
      ? Math.round(nextOdo - currentOdo)
      : null;

  const isDateOverdue = daysUntilDue !== null && daysUntilDue < 0;
  const isKmOverdue = kmUntilDue !== null && kmUntilDue <= 0;

  if (isDateOverdue || isKmOverdue) {
    const parts: string[] = [];
    if (isDateOverdue && daysUntilDue !== null) parts.push(`${Math.abs(daysUntilDue)}d overdue`);
    if (isKmOverdue && kmUntilDue !== null) parts.push(`${Math.abs(kmUntilDue).toLocaleString()} km overdue`);
    return { rule, status: 'Overdue', daysUntilDue, kmUntilDue, reason: parts.join(' • ') };
  }

  const isDateDueSoon = daysUntilDue !== null && daysUntilDue <= dueSoonDays;
  const isKmDueSoon = kmUntilDue !== null && kmUntilDue <= dueSoonKm;

  if (isDateDueSoon || isKmDueSoon) {
    const parts: string[] = [];
    if (isDateDueSoon && daysUntilDue !== null) parts.push(`Due in ${daysUntilDue}d`);
    if (isKmDueSoon && kmUntilDue !== null) parts.push(`${kmUntilDue.toLocaleString()} km remaining`);
    return { rule, status: 'Due Soon', daysUntilDue, kmUntilDue, reason: parts.join(' • ') };
  }

  const okParts: string[] = [];
  if (daysUntilDue !== null) okParts.push(`${daysUntilDue}d left`);
  if (kmUntilDue !== null) okParts.push(`${kmUntilDue.toLocaleString()} km left`);
  return {
    rule,
    status: 'OK',
    daysUntilDue,
    kmUntilDue,
    reason: okParts.length > 0 ? okParts.join(' • ') : 'Scheduled'
  };
}

/**
 * Resolves the responsible driver on a given YYYY-MM-DD date from vehicle custody history & issuance logs.
 */
export function resolveDriverOnDate(
  vehicle: CompanyAsset | undefined,
  dateISO: string,
  itemIssuances: ItemIssuanceRecord[]
): { employeeId?: string; empNo?: string; name: string; source: 'custody-history' | 'current-assignee' | 'none' } {
  if (!vehicle) return { name: 'Unassigned / Yard', source: 'none' };
  const target = (dateISO || '').slice(0, 10);
  const history = getAssetCustodyHistory(vehicle, itemIssuances);

  if (target) {
    const matched = history.find(h => {
      const start = (h.issueDate || '').slice(0, 10);
      const end = (h.returnDate || '9999-12-31').slice(0, 10);
      if (!start) return false;
      return target >= start && target <= end;
    });
    if (matched) {
      return {
        employeeId: matched.recipientId || undefined,
        empNo: matched.recipientEmpNo || undefined,
        name: matched.recipientName || 'Assigned Driver',
        source: 'custody-history'
      };
    }
  }

  if (vehicle.assignedEmployeeName) {
    return {
      employeeId: vehicle.assignedEmployeeId,
      empNo: vehicle.assignedEmpNo,
      name: vehicle.assignedEmployeeName,
      source: 'current-assignee'
    };
  }

  return { name: 'Unassigned / Yard', source: 'none' };
}

/**
 * Generates next Accident Case Number ACC-YYYY-####.
 */
export function generateNextAccidentCaseNumber(
  existingCases: FleetAccidentCase[],
  dateStr?: string
): string {
  const year = (dateStr && /^\d{4}/.test(dateStr) ? dateStr.slice(0, 4) : getQatarTodayISO().slice(0, 4));
  const prefix = `ACC-${year}-`;
  let maxSeq = 0;
  existingCases.forEach(c => {
    if (c.caseNumber && c.caseNumber.startsWith(prefix)) {
      const num = parseInt(c.caseNumber.slice(prefix.length), 10);
      if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
    }
  });
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

/**
 * Generates next Service Record Number SRV-YYYY-####.
 */
export function generateNextServiceNumber(
  existingServices: FleetServiceRecord[],
  dateStr?: string
): string {
  const year = (dateStr && /^\d{4}/.test(dateStr) ? dateStr.slice(0, 4) : getQatarTodayISO().slice(0, 4));
  const prefix = `SRV-${year}-`;
  let maxSeq = 0;
  existingServices.forEach(s => {
    if (s.serviceNumber && s.serviceNumber.startsWith(prefix)) {
      const num = parseInt(s.serviceNumber.slice(prefix.length), 10);
      if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
    }
  });
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

/**
 * Computes fuel efficiency (km/L), cost/km, backward-odometer flag & abnormal consumption flag
 * relative to the immediately preceding chronological fuel log for that vehicle.
 */
export function evaluateFuelEntryMetrics(
  candidate: { vehicleId: string; date: string; litres: number; totalQAR: number; odometerKm: number; id?: string },
  allFuelEntries: FleetFuelEntry[]
): {
  previousOdometerKm?: number;
  kmPerLitre?: number;
  costPerKmQAR?: number;
  odometerAnomaly: boolean;
  abnormalConsumptionFlag: boolean;
  anomalyNote?: string;
} {
  const sameVehiclePrior = allFuelEntries
    .filter(e => e.vehicleId === candidate.vehicleId && e.id !== candidate.id)
    .filter(e => e.date <= candidate.date)
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.odometerKm - a.odometerKm;
    });

  const prev = sameVehiclePrior[0];
  if (!prev) {
    return {
      odometerAnomaly: false,
      abnormalConsumptionFlag: false
    };
  }

  const prevOdo = Number(prev.odometerKm) || 0;
  const curOdo = Number(candidate.odometerKm) || 0;
  const distanceKm = curOdo - prevOdo;

  if (distanceKm < 0) {
    return {
      previousOdometerKm: prevOdo,
      odometerAnomaly: true,
      abnormalConsumptionFlag: false,
      anomalyNote: `Odometer (${curOdo.toLocaleString()} km) is lower than previous reading (${prevOdo.toLocaleString()} km on ${prev.date}).`
    };
  }

  if (distanceKm === 0 || candidate.litres <= 0) {
    return {
      previousOdometerKm: prevOdo,
      odometerAnomaly: false,
      abnormalConsumptionFlag: false
    };
  }

  const kmPerLitre = Math.round((distanceKm / candidate.litres) * 100) / 100;
  const costPerKmQAR = roundQAR(candidate.totalQAR / distanceKm);

  // Flag suspicious efficiency outliers (< 2.0 km/L or > 28 km/L for commercial/SUV fleet)
  let abnormalConsumptionFlag = false;
  let anomalyNote: string | undefined;
  if (kmPerLitre < 2.0) {
    abnormalConsumptionFlag = true;
    anomalyNote = `Very low fuel economy (${kmPerLitre.toFixed(2)} km/L over ${distanceKm.toLocaleString()} km). Check for fuel leakage/unlogged trips.`;
  } else if (kmPerLitre > 28) {
    abnormalConsumptionFlag = true;
    anomalyNote = `Unusually high efficiency (${kmPerLitre.toFixed(2)} km/L over ${distanceKm.toLocaleString()} km). Verify odometer or partial fill.`;
  }

  return {
    previousOdometerKm: prevOdo,
    kmPerLitre,
    costPerKmQAR,
    odometerAnomaly: false,
    abnormalConsumptionFlag,
    anomalyNote
  };
}

export interface PartTrackerStatus {
  warrantyStatus: 'No Warranty' | 'Active' | 'Expiring Soon' | 'Expired';
  warrantyDaysLeft: number | null;
  lifeStatus: 'OK' | 'Due Soon' | 'Overdue' | 'Unknown';
  lifePctUsed: number | null;
}

export function evaluatePartTracker(
  part: FleetPartReplacement,
  vehicle: CompanyAsset | undefined,
  todayISO: string = getQatarTodayISO()
): PartTrackerStatus {
  let warrantyStatus: PartTrackerStatus['warrantyStatus'] = 'No Warranty';
  let warrantyDaysLeft: number | null = null;

  const expiryDate =
    part.warrantyExpiryDate ||
    (part.warrantyMonths && part.warrantyMonths > 0
      ? addMonthsISO(part.replacementDate, part.warrantyMonths)
      : undefined);

  if (expiryDate) {
    warrantyDaysLeft = diffDaysISO(todayISO, expiryDate);
    if (warrantyDaysLeft !== null) {
      if (warrantyDaysLeft < 0) warrantyStatus = 'Expired';
      else if (warrantyDaysLeft <= 30) warrantyStatus = 'Expiring Soon';
      else warrantyStatus = 'Active';
    }
  }

  let lifeStatus: PartTrackerStatus['lifeStatus'] = 'Unknown';
  let lifePctUsed: number | null = null;

  const curOdo = vehicle?.currentOdometerKm;
  if (part.expectedLifeKm && part.expectedLifeKm > 0 && curOdo !== undefined) {
    const usedKm = Math.max(0, curOdo - part.odometerKm);
    lifePctUsed = Math.round((usedKm / part.expectedLifeKm) * 100);
    if (lifePctUsed >= 100) lifeStatus = 'Overdue';
    else if (lifePctUsed >= 85) lifeStatus = 'Due Soon';
    else lifeStatus = 'OK';
  } else if (part.expectedLifeMonths && part.expectedLifeMonths > 0 && part.replacementDate) {
    const expectedDate = addMonthsISO(part.replacementDate, part.expectedLifeMonths);
    const daysLeft = diffDaysISO(todayISO, expectedDate);
    const totalDays = Math.max(1, diffDaysISO(part.replacementDate, expectedDate) || 1);
    if (daysLeft !== null) {
      const elapsed = totalDays - daysLeft;
      lifePctUsed = Math.max(0, Math.round((elapsed / totalDays) * 100));
      if (daysLeft < 0) lifeStatus = 'Overdue';
      else if (daysLeft <= 30) lifeStatus = 'Due Soon';
      else lifeStatus = 'OK';
    }
  }

  return { warrantyStatus, warrantyDaysLeft, lifeStatus, lifePctUsed };
}

export interface VehicleTCOBreakdown {
  vehicle: CompanyAsset;
  purchaseValueQAR: number;
  currentBookValueQAR: number;
  accumulatedDepreciationQAR: number;
  serviceCostQAR: number;
  maintenanceCostQAR: number; // standalone maintenance not duplicated with service
  partsCostQAR: number;
  fuelCostQAR: number;
  insurancePremiumQAR: number;
  finesCostQAR: number;
  netAccidentCostQAR: number; // actualRepair + deductible - insuranceRecovery - driverRecovery
  totalRunningCostQAR: number;
  totalOwnershipCostQAR: number; // accumulatedDep + totalRunningCost
  totalKmTracked: number;
  costPerKmQAR: number;
  costPerYearQAR: number;
  operatingCostPerYearQAR: number;
  yearsOwned: number;
}

export function calculateVehicleTCO(
  vehicle: CompanyAsset,
  serviceRecords: FleetServiceRecord[],
  maintenanceRecords: FleetMaintenanceRecord[],
  partReplacements: FleetPartReplacement[],
  fuelEntries: FleetFuelEntry[],
  accidentCases: FleetAccidentCase[],
  fines: FleetFine[],
  dateRange?: { start?: string; end?: string }
): VehicleTCOBreakdown {
  const inRange = (d?: string) => {
    if (!d) return true;
    const iso = d.slice(0, 10);
    if (dateRange?.start && iso < dateRange.start) return false;
    if (dateRange?.end && iso > dateRange.end) return false;
    return true;
  };

  const dep = calculateAssetDepreciation(vehicle);
  const yearsOwned = Math.max(1 / 12, dep.daysOwned / 365);

  const vServices = serviceRecords.filter(
    s => s.vehicleId === vehicle.id && s.status !== 'Cancelled' && inRange(s.outDate || s.scheduledDate)
  );
  const serviceCostQAR = roundQAR(vServices.reduce((sum, s) => sum + (Number(s.totalCostQAR) || 0), 0));

  const vMaint = maintenanceRecords.filter(
    m => m.vehicleId === vehicle.id && !m.serviceRecordId && inRange(m.date)
  );
  const maintenanceCostQAR = roundQAR(vMaint.reduce((sum, m) => sum + (Number(m.costQAR) || 0), 0));

  const vParts = partReplacements.filter(
    p => p.vehicleId === vehicle.id && !p.linkedServiceId && inRange(p.replacementDate)
  );
  const partsCostQAR = roundQAR(vParts.reduce((sum, p) => sum + (Number(p.totalCostQAR) || 0), 0));

  const vFuel = fuelEntries.filter(f => f.vehicleId === vehicle.id && inRange(f.date));
  const fuelCostQAR = roundQAR(vFuel.reduce((sum, f) => sum + (Number(f.totalQAR) || 0), 0));

  const insurancePremiumQAR = roundQAR(
    (vehicle.documentReminders || []).reduce((sum, d) => {
      const base = Number(d.premiumQAR) || 0;
      return sum + base;
    }, 0)
  );

  const vFines = fines.filter(f => f.vehicleId === vehicle.id && inRange(f.date));
  const finesCostQAR = roundQAR(vFines.reduce((sum, f) => sum + (Number(f.amountQAR) || 0), 0));

  const vAcc = accidentCases.filter(a => a.vehicleId === vehicle.id && inRange(a.dateTime));
  const netAccidentCostQAR = roundQAR(
    vAcc.reduce((sum, a) => {
      const repair = Number(a.actualRepairCostQAR) || Number(a.estimatedDamageQAR) || 0;
      const recovered = (Number(a.insuranceRecoveryQAR) || 0) + (Number(a.recoverableFromDriverQAR) || 0);
      return sum + Math.max(0, repair - recovered);
    }, 0)
  );

  const totalRunningCostQAR = roundQAR(
    serviceCostQAR +
      maintenanceCostQAR +
      partsCostQAR +
      fuelCostQAR +
      insurancePremiumQAR +
      finesCostQAR +
      netAccidentCostQAR
  );

  const totalOwnershipCostQAR = roundQAR(dep.accumulatedDepreciation + totalRunningCostQAR);

  const odoReadings = [
    ...(vehicle.currentOdometerKm ? [vehicle.currentOdometerKm] : []),
    ...vFuel.map(f => Number(f.odometerKm) || 0).filter(n => n > 0),
    ...vServices.map(s => Number(s.odometerOutKm || s.odometerInKm) || 0).filter(n => n > 0)
  ];
  const minOdo = odoReadings.length > 1 ? Math.min(...odoReadings) : 0;
  const maxOdo = odoReadings.length > 0 ? Math.max(...odoReadings) : 0;
  const totalKmTracked = maxOdo > minOdo && minOdo > 0 ? maxOdo - minOdo : maxOdo;

  const costPerKmQAR = totalKmTracked > 0 ? roundQAR(totalRunningCostQAR / totalKmTracked) : 0;
  const costPerYearQAR = roundQAR(totalOwnershipCostQAR / Math.max(1, yearsOwned));
  const operatingCostPerYearQAR = roundQAR(totalRunningCostQAR / Math.max(1, yearsOwned));

  return {
    vehicle,
    purchaseValueQAR: dep.purchaseValue,
    currentBookValueQAR: dep.currentValue,
    accumulatedDepreciationQAR: dep.accumulatedDepreciation,
    serviceCostQAR,
    maintenanceCostQAR,
    partsCostQAR,
    fuelCostQAR,
    insurancePremiumQAR,
    finesCostQAR,
    netAccidentCostQAR,
    totalRunningCostQAR,
    totalOwnershipCostQAR,
    totalKmTracked,
    costPerKmQAR,
    costPerYearQAR,
    operatingCostPerYearQAR,
    yearsOwned: Math.round(yearsOwned * 10) / 10
  };
}

export function computeFleetAlertsSummary(
  assets: CompanyAsset[],
  serviceRules: FleetServiceRule[],
  partReplacements: FleetPartReplacement[],
  accidentCases: FleetAccidentCase[],
  fines: FleetFine[],
  fuelEntries: FleetFuelEntry[],
  todayISO: string = getQatarTodayISO()
): FleetAlertsSummary {
  const vehicles = (assets || []).filter(isVehicleAsset);
  const vehicleMap = new Map(vehicles.map(v => [v.id, v]));

  let overdueServices = 0;
  let dueSoonServices = 0;
  serviceRules.forEach(rule => {
    const v = vehicleMap.get(rule.vehicleId);
    if (!v || v.status === 'Retired') return;
    const ev = evaluateServiceRule(rule, v, todayISO);
    if (ev.status === 'Overdue') overdueServices++;
    else if (ev.status === 'Due Soon') dueSoonServices++;
  });

  let expiredDocs = 0;
  let expiringDocs30 = 0;
  let expiringDocs60 = 0;
  vehicles.forEach(v => {
    (v.documentReminders || []).forEach(doc => {
      const ev = evaluateVehicleDocument(doc, new Date(todayISO));
      if (ev.status === 'expired') expiredDocs++;
      else if (ev.daysLeft !== null && ev.daysLeft <= 30) expiringDocs30++;
      else if (ev.daysLeft !== null && ev.daysLeft <= 60) expiringDocs60++;
    });
  });

  let warrantyExpiring = 0;
  let tyreBatteryDue = 0;
  partReplacements.forEach(p => {
    const v = vehicleMap.get(p.vehicleId);
    const t = evaluatePartTracker(p, v, todayISO);
    if (t.warrantyStatus === 'Expiring Soon') warrantyExpiring++;
    if ((p.category === 'Tyres' || p.category === 'Battery') && (t.lifeStatus === 'Due Soon' || t.lifeStatus === 'Overdue')) {
      tyreBatteryDue++;
    }
  });

  const unpaidFines = fines.filter(f => !f.paid);
  const unpaidFinesCount = unpaidFines.length;
  const unpaidFinesQAR = roundQAR(unpaidFines.reduce((s, f) => s + (Number(f.amountQAR) || 0), 0));
  const openAccidentsCount = accidentCases.filter(a => a.status !== 'Closed').length;
  const fuelAnomaliesCount = fuelEntries.filter(f => f.odometerAnomaly || f.abnormalConsumptionFlag).length;

  const totalActionableAlerts =
    overdueServices +
    dueSoonServices +
    expiredDocs +
    expiringDocs30 +
    warrantyExpiring +
    tyreBatteryDue +
    unpaidFinesCount +
    openAccidentsCount;

  return {
    overdueServices,
    dueSoonServices,
    expiredDocs,
    expiringDocs30,
    expiringDocs60,
    warrantyExpiring,
    tyreBatteryDue,
    unpaidFinesCount,
    unpaidFinesQAR,
    openAccidentsCount,
    fuelAnomaliesCount,
    totalActionableAlerts
  };
}

/**
 * Exports rows safely with CSV formula neutralization.
 */
export function downloadFleetCSV(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const csvLines = [
    headers.map(h => sanitizeCsvCell(h, true)).join(','),
    ...rows.map(r => r.map(cell => sanitizeCsvCell(cell, false)).join(','))
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Builds clearable realistic sample records mapped onto the existing registered vehicles.
 */
export function buildSampleFleetDataset(
  assets: CompanyAsset[],
  employees: Employee[],
  actorName: string
): {
  serviceRules: FleetServiceRule[];
  serviceRecords: FleetServiceRecord[];
  maintenanceRecords: FleetMaintenanceRecord[];
  partReplacements: FleetPartReplacement[];
  accidentCases: FleetAccidentCase[];
  fines: FleetFine[];
  fuelEntries: FleetFuelEntry[];
} {
  const vehicles = assets.filter(isVehicleAsset);
  if (vehicles.length === 0) {
    return {
      serviceRules: [],
      serviceRecords: [],
      maintenanceRecords: [],
      partReplacements: [],
      accidentCases: [],
      fines: [],
      fuelEntries: []
    };
  }

  const today = getQatarTodayISO();
  const nowIso = new Date().toISOString();
  const yr = today.slice(0, 4);
  const v1 = vehicles[0];
  const v2 = vehicles[1] || vehicles[0];
  const v3 = vehicles[2] || vehicles[0];
  const emp1 = employees.find(e => e.id === v1.assignedEmployeeId) || employees[0];
  const emp2 = employees.find(e => e.id === v2.assignedEmployeeId) || employees[1] || emp1;

  const baseAudit = {
    isSample: true,
    createdAt: nowIso,
    createdBy: actorName,
    updatedAt: nowIso,
    updatedBy: actorName
  };

  const odo1 = v1.currentOdometerKm || 48500;
  const odo2 = v2.currentOdometerKm || 72400;
  const odo3 = v3.currentOdometerKm || 31200;

  const serviceRules: FleetServiceRule[] = [
    {
      ...baseAudit,
      id: 'sample-rule-1',
      vehicleId: v1.id,
      ruleName: 'Engine Oil + Oil Filter Service [Sample]',
      category: 'Engine Oil',
      intervalKm: 5000,
      intervalMonths: 3,
      dueSoonKmThreshold: 500,
      dueSoonDaysThreshold: 14,
      lastServiceDate: addMonthsISO(today, -3),
      lastServiceOdometerKm: Math.max(0, odo1 - 4700),
      nextDueDate: addDaysISO(today, 5),
      nextDueOdometerKm: odo1 + 300,
      isActive: true,
      notes: 'Sample preventive rule — synthetic 5W-30 oil & genuine filter'
    },
    {
      ...baseAudit,
      id: 'sample-rule-2',
      vehicleId: v2.id,
      ruleName: 'Brake Pads & Fluid Inspection [Sample]',
      category: 'Brake Check',
      intervalKm: 15000,
      intervalMonths: 6,
      dueSoonKmThreshold: 750,
      dueSoonDaysThreshold: 14,
      lastServiceDate: addMonthsISO(today, -7),
      lastServiceOdometerKm: Math.max(0, odo2 - 15800),
      nextDueDate: addDaysISO(today, -12),
      nextDueOdometerKm: odo2 - 800,
      isActive: true,
      notes: 'Sample overdue rule for dashboard testing'
    },
    {
      ...baseAudit,
      id: 'sample-rule-3',
      vehicleId: v3.id,
      ruleName: 'AC Cooling & Cabin Filter Check [Sample]',
      category: 'AC Service',
      intervalKm: 10000,
      intervalMonths: 6,
      dueSoonKmThreshold: 500,
      dueSoonDaysThreshold: 21,
      lastServiceDate: addMonthsISO(today, -2),
      lastServiceOdometerKm: Math.max(0, odo3 - 2400),
      nextDueDate: addMonthsISO(today, 4),
      nextDueOdometerKm: odo3 + 7600,
      isActive: true
    }
  ];

  const serviceRecords: FleetServiceRecord[] = [
    {
      ...baseAudit,
      id: 'sample-srv-1',
      vehicleId: v1.id,
      ruleId: 'sample-rule-1',
      serviceNumber: `SRV-${yr}-9001`,
      serviceType: 'Preventive',
      status: 'Completed',
      requestedBy: actorName,
      workshopVendor: 'Al Futtaim Motors Service Center - Industrial Area',
      scheduledDate: addMonthsISO(today, -3),
      inDate: addMonthsISO(today, -3),
      outDate: addMonthsISO(today, -3),
      odometerInKm: Math.max(0, odo1 - 4700),
      odometerOutKm: Math.max(0, odo1 - 4695),
      downtimeDays: 1,
      workDescription: '[Sample] 45,000 km scheduled oil, filter & multi-point inspection',
      labourCostQAR: 280,
      partsCostQAR: 420,
      vatQAR: 0,
      totalCostQAR: 700,
      invoiceNumber: 'INV-AFM-8812',
      approvedBy: 'Fleet Coordinator'
    },
    {
      ...baseAudit,
      id: 'sample-srv-2',
      vehicleId: v2.id,
      ruleId: 'sample-rule-2',
      serviceNumber: `SRV-${yr}-9002`,
      serviceType: 'Corrective',
      status: 'Scheduled',
      requestedBy: actorName,
      workshopVendor: 'Salwa Heavy & Light Auto Workshop',
      scheduledDate: addDaysISO(today, 3),
      odometerInKm: odo2,
      workDescription: '[Sample] Front brake pad replacement & rotor skimming',
      labourCostQAR: 350,
      partsCostQAR: 650,
      vatQAR: 0,
      totalCostQAR: 1000
    }
  ];

  const maintenanceRecords: FleetMaintenanceRecord[] = [
    {
      ...baseAudit,
      id: 'sample-mnt-1',
      vehicleId: v1.id,
      serviceRecordId: 'sample-srv-1',
      date: addMonthsISO(today, -3),
      maintenanceType: 'Preventive',
      description: '[Sample] Periodic engine oil, air filter, and safety check',
      odometerKm: Math.max(0, odo1 - 4700),
      vendor: 'Al Futtaim Motors Service Center',
      costQAR: 700,
      warrantyCovered: false,
      invoiceNumber: 'INV-AFM-8812'
    },
    {
      ...baseAudit,
      id: 'sample-mnt-2',
      vehicleId: v2.id,
      date: addDaysISO(today, -25),
      maintenanceType: 'AC / Cooling',
      description: '[Sample] AC compressor clutch repair & refrigerant top-up',
      odometerKm: Math.max(0, odo2 - 1400),
      vendor: 'Doha Auto Cooling Co.',
      costQAR: 920,
      warrantyCovered: true,
      warrantyNotes: 'Covered under 6-month workshop compressor warranty',
      invoiceNumber: 'DAC-2026-412'
    }
  ];

  const partReplacements: FleetPartReplacement[] = [
    {
      ...baseAudit,
      id: 'sample-prt-1',
      vehicleId: v1.id,
      partName: 'Bridgestone Dueler A/T Tyre 265/65R17 [Sample]',
      category: 'Tyres',
      partNumber: 'BS-265-65R17',
      brand: 'Bridgestone',
      supplier: 'Q-Tire Industrial Area',
      quantity: 2,
      unitCostQAR: 620,
      totalCostQAR: 1240,
      replacementDate: addMonthsISO(today, -4),
      odometerKm: Math.max(0, odo1 - 6200),
      warrantyMonths: 12,
      warrantyKm: 40000,
      warrantyExpiryDate: addMonthsISO(today, 8),
      reason: 'wear',
      position: 'FL',
      expectedLifeKm: 50000,
      expectedLifeMonths: 24,
      oldPartDisposalNote: 'Scrapped at Industrial Area tyre yard'
    },
    {
      ...baseAudit,
      id: 'sample-prt-2',
      vehicleId: v2.id,
      partName: 'ACDelco 80Ah SMF Battery [Sample]',
      category: 'Battery',
      partNumber: 'ACD-DIN80',
      brand: 'ACDelco',
      supplier: 'Al Muftah Trading',
      quantity: 1,
      unitCostQAR: 480,
      totalCostQAR: 480,
      replacementDate: addMonthsISO(today, -11),
      odometerKm: Math.max(0, odo2 - 21000),
      warrantyMonths: 12,
      warrantyExpiryDate: addDaysISO(today, 18),
      reason: 'failure',
      position: 'Engine Bay',
      expectedLifeMonths: 18,
      oldPartDisposalNote: 'Core returned to supplier'
    }
  ];

  const accidentCases: FleetAccidentCase[] = [
    {
      ...baseAudit,
      id: 'sample-acc-1',
      caseNumber: `ACC-${yr}-9001`,
      vehicleId: v3.id,
      driverEmployeeId: emp2?.id,
      driverEmpNo: emp2?.empNo,
      driverName: emp2?.name || 'Sample Site Driver',
      dateTime: `${addDaysISO(today, -18)}T10:15`,
      location: 'Salwa Road Exit 14, Doha',
      project: v3.project || 'General Operations',
      description: '[Sample] Minor rear bumper scuff while reversing at site staging gate',
      severity: 'Minor',
      injuries: false,
      thirdPartyInvolved: false,
      policeReportNo: `MOI-TRF-${yr}-44102`,
      atFault: 'Under investigation',
      insuranceClaimNo: `QIC-CLM-${yr}-108`,
      claimStatus: 'Filed',
      estimatedDamageQAR: 1800,
      actualRepairCostQAR: 1650,
      insuranceRecoveryQAR: 1150,
      deductibleQAR: 500,
      recoverableFromDriverQAR: 0,
      status: 'Under Investigation',
      notes: 'Sample accident case for Fleet testing'
    }
  ];

  const fines: FleetFine[] = [
    {
      ...baseAudit,
      id: 'sample-fine-1',
      vehicleId: v1.id,
      driverEmployeeId: emp1?.id,
      driverEmpNo: emp1?.empNo,
      driverName: emp1?.name || 'Sample Driver',
      date: addDaysISO(today, -9),
      violation: '[Sample] Exceeding speed limit on Sabah Al Ahmad Corridor (Metrash2)',
      fineNumber: `TRF-${yr}-884910`,
      authority: 'Qatar MOI Traffic Dept',
      fineType: 'Traffic Fine',
      amountQAR: 500,
      paid: false,
      deductFromSalaryFlag: true,
      notes: 'Log only — pending driver acknowledgment'
    },
    {
      ...baseAudit,
      id: 'sample-fine-2',
      vehicleId: v2.id,
      driverEmployeeId: emp2?.id,
      driverEmpNo: emp2?.empNo,
      driverName: emp2?.name || 'Sample Site Driver',
      date: addDaysISO(today, -40),
      violation: '[Sample] Commercial parking permit zone overstay',
      fineNumber: `TRF-${yr}-772310`,
      authority: 'Qatar MOI Traffic Dept',
      fineType: 'Parking',
      amountQAR: 300,
      paid: true,
      paymentDate: addDaysISO(today, -35),
      paidBy: 'Company Petty Cash',
      deductFromSalaryFlag: false
    }
  ];

  const fuelEntries: FleetFuelEntry[] = [
    {
      ...baseAudit,
      id: 'sample-fuel-1',
      vehicleId: v1.id,
      driverEmployeeId: emp1?.id,
      driverEmpNo: emp1?.empNo,
      driverName: emp1?.name || 'Sample Driver',
      date: addDaysISO(today, -20),
      litres: 58,
      pricePerLitreQAR: 2.1,
      totalQAR: 121.8,
      odometerKm: Math.max(0, odo1 - 980),
      station: 'WOQOD Industrial Area St 33',
      fuelCardNo: 'WQD-ATC-104'
    },
    {
      ...baseAudit,
      id: 'sample-fuel-2',
      vehicleId: v1.id,
      driverEmployeeId: emp1?.id,
      driverEmpNo: emp1?.empNo,
      driverName: emp1?.name || 'Sample Driver',
      date: addDaysISO(today, -10),
      litres: 54,
      pricePerLitreQAR: 2.1,
      totalQAR: 113.4,
      odometerKm: Math.max(0, odo1 - 440),
      previousOdometerKm: Math.max(0, odo1 - 980),
      kmPerLitre: 10.0,
      costPerKmQAR: 0.21,
      station: 'WOQOD Al Khor Highway',
      fuelCardNo: 'WQD-ATC-104'
    },
    {
      ...baseAudit,
      id: 'sample-fuel-3',
      vehicleId: v1.id,
      driverEmployeeId: emp1?.id,
      driverEmpNo: emp1?.empNo,
      driverName: emp1?.name || 'Sample Driver',
      date: addDaysISO(today, -2),
      litres: 45,
      pricePerLitreQAR: 2.1,
      totalQAR: 94.5,
      odometerKm: odo1,
      previousOdometerKm: Math.max(0, odo1 - 440),
      kmPerLitre: 9.78,
      costPerKmQAR: 0.21,
      station: 'WOQOD Lusail',
      fuelCardNo: 'WQD-ATC-104'
    }
  ];

  return {
    serviceRules,
    serviceRecords,
    maintenanceRecords,
    partReplacements,
    accidentCases,
    fines,
    fuelEntries
  };
}
