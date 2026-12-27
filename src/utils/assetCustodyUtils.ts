import { AssetCustodyHistoryEntry, CompanyAsset, Employee, ItemIssuanceRecord } from '../types';
import { isVehicleAsset } from './assetDepreciation';

export interface CustodyRecipientOption {
  id: string;
  empNo: string;
  name: string;
  department: string;
  designation: string;
  role: string;
  username?: string;
  email?: string;
  status: string;
  recipientType: 'Employee' | 'User';
  isSystemUser: boolean;
  searchText: string;
}

export interface HeldCustodyItem {
  key: string;
  assetId?: string;
  issuanceId?: string;
  voucherNumber?: string;
  itemCode: string;
  itemName: string;
  plateNumber?: string;
  serialNumber?: string;
  category: string;
  isVehicle: boolean;
  recipientId: string;
  recipientEmpNo: string;
  recipientName: string;
  issueDate: string;
  expectedReturnDate?: string;
  project?: string;
  storageLocation?: string;
  condition?: string;
  odometerOnIssue?: number;
  accessoriesIncluded?: string;
  notes?: string;
  source: 'asset' | 'issuance' | 'both';
}

export interface DCFAssetClearanceResult {
  canClear: boolean;
  unreturnedCount: number;
  unreturnedItems: HeldCustodyItem[];
  unreturnedVehicles: HeldCustodyItem[];
  unreturnedAssets: HeldCustodyItem[];
  blockingMessage: string;
}

/**
 * Matches whether a custody record belongs to a target employee/user by id OR empNo.
 */
export const matchesCustodian = (
  recordEmpId?: string,
  recordEmpNo?: string,
  targetEmployeeId?: string,
  targetEmpNo?: string
): boolean => {
  const idA = (recordEmpId || '').trim().toLowerCase();
  const idB = (targetEmployeeId || '').trim().toLowerCase();
  if (idA && idB && idA === idB) return true;

  const noA = (recordEmpNo || '').trim().toLowerCase();
  const noB = (targetEmpNo || '').trim().toLowerCase();
  if (noA && noB && noA === noB) return true;

  return false;
};

/**
 * Builds the full selectable directory of Employees + System Users for asset/vehicle custody issuance.
 */
export const buildCustodyRecipientOptions = (
  employees: Employee[],
  currentUser?: Employee | null
): CustodyRecipientOption[] => {
  const seenIds = new Set<string>();
  const list: CustodyRecipientOption[] = [];

  const pushEntry = (emp: Employee) => {
    const key = (emp.id || emp.empNo || '').trim();
    if (!key || seenIds.has(key)) return;
    seenIds.add(key);

    const roleStr = emp.role || 'Employee';
    const isSystemUser = Boolean(
      emp.loginEnabled !== false &&
        (emp.username || (roleStr && roleStr !== 'Employee'))
    );
    const recipientType: 'Employee' | 'User' =
      roleStr && roleStr !== 'Employee' ? 'User' : 'Employee';

    list.push({
      id: emp.id,
      empNo: emp.empNo || '',
      name: emp.name || 'Unnamed User',
      department: emp.department || 'General',
      designation: emp.designation || roleStr,
      role: roleStr,
      username: emp.username,
      email: emp.email,
      status: emp.status || 'Active',
      recipientType,
      isSystemUser,
      searchText: [
        emp.empNo,
        emp.name,
        emp.department,
        emp.designation,
        roleStr,
        emp.username,
        emp.email,
        emp.qid
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
    });
  };

  if (currentUser) {
    pushEntry(currentUser);
  }
  (employees || []).forEach(pushEntry);

  return list.sort((a, b) => {
    const aActive = a.status === 'Active' || a.status === 'Probation' || a.status === 'On Leave' ? 0 : 1;
    const bActive = b.status === 'Active' || b.status === 'Probation' || b.status === 'On Leave' ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    return a.name.localeCompare(b.name);
  });
};

/**
 * Merges CompanyAsset.custodyHistory, matching ItemIssuanceRecord rows, and active seeded/direct custody
 * into a deduplicated newest-first chronological history for a given asset/vehicle.
 */
export const getAssetCustodyHistory = (
  asset: CompanyAsset,
  itemIssuances: ItemIssuanceRecord[]
): AssetCustodyHistoryEntry[] => {
  const entries: AssetCustodyHistoryEntry[] = [];
  const seenKeys = new Set<string>();

  const makeKey = (e: { issuanceId?: string; issueDate?: string; recipientId?: string; recipientEmpNo?: string; status?: string }) => {
    if (e.issuanceId) return `iss:${e.issuanceId}`;
    return `dt:${e.issueDate || ''}|rec:${e.recipientId || e.recipientEmpNo || ''}|st:${e.status || ''}`;
  };

  // 1. Stored custodyHistory on the asset itself
  (asset.custodyHistory || []).forEach(h => {
    const k = makeKey(h);
    if (!seenKeys.has(k)) {
      seenKeys.add(k);
      entries.push({ ...h });
    }
  });

  // 2. Linked ItemIssuanceRecord entries
  (itemIssuances || [])
    .filter(iss => iss.assetId === asset.id || (iss.itemCode && iss.itemCode === asset.assetCode))
    .forEach(iss => {
      const status: 'Issued' | 'Returned' = iss.status === 'Returned' ? 'Returned' : 'Issued';
      const entry: AssetCustodyHistoryEntry = {
        id: iss.id,
        assetId: asset.id,
        assetCode: asset.assetCode,
        assetName: asset.name,
        plateNumber: iss.plateNumber || asset.plateNumber,
        issuanceId: iss.id,
        voucherNumber: iss.voucherNumber || iss.voucherNo,
        recipientType: iss.recipientType || 'Employee',
        recipientId: iss.employeeId,
        recipientEmpNo: iss.empNo,
        recipientName: iss.employeeName,
        recipientRoleOrDesignation: iss.recipientRoleOrDesignation,
        project: iss.project,
        workLocation: iss.workLocation,
        issueDate: iss.issueDate,
        expectedReturnDate: iss.expectedReturnDate,
        returnDate: iss.actualReturnDate,
        issuedBy: iss.issuedBy,
        returnedBy: iss.returnedBy,
        conditionOnIssue: iss.conditionOnIssue || undefined,
        conditionOnReturn: iss.conditionOnReturn,
        odometerOnIssue: iss.odometerOnIssue,
        odometerOnReturn: iss.odometerOnReturn,
        accessoriesIncluded: iss.accessoriesIncluded,
        issueNotes: iss.acknowledgmentNotes || iss.notes,
        returnNotes: iss.returnInspectionNotes,
        status
      };

      const kIss = makeKey(entry);
      const existingIdx = entries.findIndex(
        x =>
          (x.issuanceId && x.issuanceId === entry.issuanceId) ||
          (x.issueDate === entry.issueDate &&
            matchesCustodian(x.recipientId, x.recipientEmpNo, entry.recipientId, entry.recipientEmpNo))
      );

      if (existingIdx >= 0) {
        // Merge richer fields (prefer Returned status if either says Returned)
        const existing = entries[existingIdx];
        entries[existingIdx] = {
          ...entry,
          ...existing,
          status: existing.status === 'Returned' || entry.status === 'Returned' ? 'Returned' : 'Issued',
          returnDate: existing.returnDate || entry.returnDate,
          conditionOnReturn: existing.conditionOnReturn || entry.conditionOnReturn,
          odometerOnReturn: existing.odometerOnReturn ?? entry.odometerOnReturn,
          returnedBy: existing.returnedBy || entry.returnedBy,
          returnNotes: existing.returnNotes || entry.returnNotes,
          voucherNumber: existing.voucherNumber || entry.voucherNumber
        };
      } else if (!seenKeys.has(kIss)) {
        seenKeys.add(kIss);
        entries.push(entry);
      }
    });

  // 3. Ensure active custody (including pre-seeded issued vehicles like ast-102) always has an open record
  if (asset.status === 'Issued' && (asset.assignedEmployeeId || asset.assignedEmployeeName)) {
    const hasOpenEntry = entries.some(
      e =>
        e.status === 'Issued' &&
        (!asset.assignedEmployeeId ||
          matchesCustodian(e.recipientId, e.recipientEmpNo, asset.assignedEmployeeId, asset.assignedEmpNo))
    );
    if (!hasOpenEntry) {
      entries.unshift({
        id: `active-${asset.id}-${asset.issueDate || 'seed'}`,
        assetId: asset.id,
        assetCode: asset.assetCode,
        assetName: asset.name,
        plateNumber: asset.plateNumber,
        issuanceId: asset.lastIssuanceId,
        recipientType: asset.assignedRecipientType || 'Employee',
        recipientId: asset.assignedEmployeeId || '',
        recipientEmpNo: asset.assignedEmpNo || '',
        recipientName: asset.assignedEmployeeName || 'Assigned Custodian',
        recipientRoleOrDesignation: asset.assignedUserRole,
        project: asset.project,
        workLocation: asset.storageLocation,
        issueDate: asset.issueDate || asset.purchaseDate || '',
        expectedReturnDate: asset.expectedReturnDate,
        issuedBy: 'Fleet & Asset Register',
        conditionOnIssue: asset.condition,
        odometerOnIssue: asset.currentOdometerKm,
        issueNotes: asset.notes,
        status: 'Issued'
      });
    }
  }

  return entries.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'Issued' ? -1 : 1;
    const dA = a.returnDate || a.issueDate || '';
    const dB = b.returnDate || b.issueDate || '';
    return dB.localeCompare(dA);
  });
};

/**
 * Returns all currently unreturned Vehicles and Company Assets held by an Employee or User.
 */
export const getEmployeeHeldAssets = (
  employeeId: string,
  empNo: string | undefined,
  assets: CompanyAsset[],
  itemIssuances: ItemIssuanceRecord[]
): HeldCustodyItem[] => {
  const result: HeldCustodyItem[] = [];
  const handledAssetIds = new Set<string>();
  const handledIssuanceIds = new Set<string>();

  // 1. Check registered CompanyAssets (Vehicles & Equipment) currently marked Issued to this employee
  (assets || []).forEach(asset => {
    if (asset.status !== 'Issued') return;
    if (!matchesCustodian(asset.assignedEmployeeId, asset.assignedEmpNo, employeeId, empNo)) return;

    const matchingIssuance = (itemIssuances || []).find(
      iss =>
        iss.status === 'Issued / In Use' &&
        (iss.assetId === asset.id || (iss.itemCode && iss.itemCode === asset.assetCode))
    );

    handledAssetIds.add(asset.id);
    if (matchingIssuance) handledIssuanceIds.add(matchingIssuance.id);

    result.push({
      key: `asset:${asset.id}`,
      assetId: asset.id,
      issuanceId: matchingIssuance?.id || asset.lastIssuanceId,
      voucherNumber: matchingIssuance?.voucherNumber || matchingIssuance?.voucherNo,
      itemCode: asset.assetCode,
      itemName: asset.name,
      plateNumber: asset.plateNumber,
      serialNumber: asset.serialNumber,
      category: asset.category,
      isVehicle: isVehicleAsset(asset),
      recipientId: asset.assignedEmployeeId || employeeId,
      recipientEmpNo: asset.assignedEmpNo || empNo || '',
      recipientName: asset.assignedEmployeeName || matchingIssuance?.employeeName || '',
      issueDate: asset.issueDate || matchingIssuance?.issueDate || '',
      expectedReturnDate: asset.expectedReturnDate || matchingIssuance?.expectedReturnDate,
      project: matchingIssuance?.project || asset.project,
      storageLocation: asset.storageLocation,
      condition: asset.condition,
      odometerOnIssue: matchingIssuance?.odometerOnIssue ?? asset.currentOdometerKm,
      accessoriesIncluded: matchingIssuance?.accessoriesIncluded,
      notes: matchingIssuance?.acknowledgmentNotes || asset.notes,
      source: matchingIssuance ? 'both' : 'asset'
    });
  });

  // 2. Check open returnable ItemIssuances (fixed assets / tools / returnable custody not yet covered above)
  (itemIssuances || []).forEach(iss => {
    if (iss.status !== 'Issued / In Use') return;
    if (handledIssuanceIds.has(iss.id)) return;
    if (iss.assetId && handledAssetIds.has(iss.assetId)) return;

    const isReturnableAssetOrTool =
      Boolean(iss.assetId) ||
      iss.itemType === 'Fixed Asset / Tool' ||
      iss.issueType.toLowerCase().includes('custody') ||
      iss.issueType.toLowerCase().includes('returnable') ||
      iss.issueType.toLowerCase().includes('vehicle') ||
      iss.issueType.toLowerCase().includes('fleet');

    if (!isReturnableAssetOrTool) return;
    if (!matchesCustodian(iss.employeeId, iss.empNo, employeeId, empNo)) return;

    const linkedAsset = iss.assetId
      ? assets.find(a => a.id === iss.assetId)
      : assets.find(a => a.assetCode && a.assetCode === iss.itemCode);

    // If linkedAsset exists and is already explicitly Returned/Available, skip orphaned stale issuance unless still issued
    if (linkedAsset && linkedAsset.status === 'Available') return;

    const vehFlag =
      (linkedAsset ? isVehicleAsset(linkedAsset) : false) ||
      iss.itemCategory === 'Vehicles' ||
      Boolean(iss.plateNumber) ||
      iss.issueType.toLowerCase().includes('vehicle');

    result.push({
      key: `iss:${iss.id}`,
      assetId: linkedAsset?.id || iss.assetId,
      issuanceId: iss.id,
      voucherNumber: iss.voucherNumber || iss.voucherNo,
      itemCode: iss.itemCode,
      itemName: iss.itemName,
      plateNumber: iss.plateNumber || linkedAsset?.plateNumber,
      serialNumber: linkedAsset?.serialNumber,
      category: iss.itemCategory,
      isVehicle: vehFlag,
      recipientId: iss.employeeId,
      recipientEmpNo: iss.empNo,
      recipientName: iss.employeeName,
      issueDate: iss.issueDate,
      expectedReturnDate: iss.expectedReturnDate,
      project: iss.project,
      storageLocation: iss.storageLocation,
      condition: iss.conditionOnIssue,
      odometerOnIssue: iss.odometerOnIssue,
      accessoriesIncluded: iss.accessoriesIncluded,
      notes: iss.acknowledgmentNotes || iss.notes,
      source: 'issuance'
    });
  });

  return result;
};

/**
 * Returns complete current + historical Vehicle & Asset custody entries for an Employee or User.
 */
export const getEmployeeCustodyHistory = (
  employeeId: string,
  empNo: string | undefined,
  assets: CompanyAsset[],
  itemIssuances: ItemIssuanceRecord[]
): AssetCustodyHistoryEntry[] => {
  const entries: AssetCustodyHistoryEntry[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (entry: AssetCustodyHistoryEntry) => {
    const k = entry.issuanceId
      ? `iss:${entry.issuanceId}`
      : `ast:${entry.assetId}|dt:${entry.issueDate}|st:${entry.status}|ret:${entry.returnDate || ''}`;
    if (!seenKeys.has(k)) {
      seenKeys.add(k);
      entries.push(entry);
    }
  };

  (assets || []).forEach(asset => {
    const assetHist = getAssetCustodyHistory(asset, itemIssuances);
    assetHist.forEach(h => {
      if (matchesCustodian(h.recipientId, h.recipientEmpNo, employeeId, empNo)) {
        pushUnique(h);
      }
    });
  });

  // Also include returnable item issuances that aren't tied to an asset record in `assets`
  (itemIssuances || []).forEach(iss => {
    if (!matchesCustodian(iss.employeeId, iss.empNo, employeeId, empNo)) return;
    if (iss.itemType !== 'Fixed Asset / Tool' && !iss.assetId) return;
    if (iss.assetId && assets.some(a => a.id === iss.assetId)) return;

    pushUnique({
      id: iss.id,
      assetId: iss.assetId || iss.id,
      assetCode: iss.itemCode,
      assetName: iss.itemName,
      plateNumber: iss.plateNumber,
      issuanceId: iss.id,
      voucherNumber: iss.voucherNumber || iss.voucherNo,
      recipientType: iss.recipientType || 'Employee',
      recipientId: iss.employeeId,
      recipientEmpNo: iss.empNo,
      recipientName: iss.employeeName,
      recipientRoleOrDesignation: iss.recipientRoleOrDesignation,
      project: iss.project,
      workLocation: iss.workLocation,
      issueDate: iss.issueDate,
      expectedReturnDate: iss.expectedReturnDate,
      returnDate: iss.actualReturnDate,
      issuedBy: iss.issuedBy,
      returnedBy: iss.returnedBy,
      conditionOnIssue: iss.conditionOnIssue || undefined,
      conditionOnReturn: iss.conditionOnReturn,
      odometerOnIssue: iss.odometerOnIssue,
      odometerOnReturn: iss.odometerOnReturn,
      accessoriesIncluded: iss.accessoriesIncluded,
      issueNotes: iss.acknowledgmentNotes || iss.notes,
      returnNotes: iss.returnInspectionNotes,
      status: iss.status === 'Returned' ? 'Returned' : 'Issued'
    });
  });

  return entries.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'Issued' ? -1 : 1;
    const dA = a.returnDate || a.issueDate || '';
    const dB = b.returnDate || b.issueDate || '';
    return dB.localeCompare(dA);
  });
};

/**
 * Validates whether a separating employee has returned ALL issued vehicles and company assets.
 * Return is mandatory before DCF Store/Assets clearance, PM/HR/GM sign-off, and separation closure.
 */
export const validateDCFAssetClearance = (
  employeeId: string,
  empNo: string | undefined,
  assets: CompanyAsset[],
  itemIssuances: ItemIssuanceRecord[]
): DCFAssetClearanceResult => {
  const unreturnedItems = getEmployeeHeldAssets(employeeId, empNo, assets, itemIssuances);
  const unreturnedVehicles = unreturnedItems.filter(i => i.isVehicle);
  const unreturnedAssets = unreturnedItems.filter(i => !i.isVehicle);
  const unreturnedCount = unreturnedItems.length;
  const canClear = unreturnedCount === 0;

  let blockingMessage = '';
  if (!canClear) {
    const labels = unreturnedItems
      .map(i =>
        i.plateNumber
          ? `${i.itemCode} (Plate ${i.plateNumber} - ${i.itemName})`
          : `${i.itemCode} (${i.itemName})`
      )
      .join(', ');
    blockingMessage = `Mandatory Return Required for DCF: ${unreturnedCount} unreturned ${
      unreturnedVehicles.length > 0 && unreturnedAssets.length > 0
        ? 'vehicle/asset item(s)'
        : unreturnedVehicles.length > 0
          ? 'vehicle(s)'
          : 'company asset(s)'
    } still in custody — ${labels}. Please return to Yard/Store before clearing or approving DCF.`;
  }

  return {
    canClear,
    unreturnedCount,
    unreturnedItems,
    unreturnedVehicles,
    unreturnedAssets,
    blockingMessage
  };
};
