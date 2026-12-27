/**
 * Pure engine for Task B: Project Cost Register.
 *
 * Key Guarantees:
 * - Default editable 11 cost categories (direct & overhead).
 * - Single-counting deduplication across PO -> AP Bill -> Payment:
 *     * If an AP bill references a PO (`poId`), its sourceKey is `po::<poId>`.
 *       The PO itself is skipped when billed, and payments NEVER create cost rows.
 *     * Unbilled POs use `po::<poId>` as committed/incurred cost until replaced by AP bill.
 * - Automatic pulls from Payroll (split by approved hours per project),
 *   POs/AP Bills, Petty Cash expenses, Fleet expenses, and Asset charges.
 * - Shared cost allocation across projects by percentage (must sum to 100%)
 *   or approved hours (proportional, residual absorbed into last row).
 */
import type { CompanyAsset, CompanyProject, FleetFuelEntry, FleetMaintenanceRecord, FleetServiceRecord, PettyCashMonthlyStatement, PurchaseOrder } from '../types';
import type { AccApBill } from '../services/accounting/accountingTypes';
import type { TimesheetDailyLine, TimesheetRecord } from '../types/operationsTypes';
import type {
  ProjectCostCategoryRecord,
  ProjectCostRecord,
} from '../types/projectFinanceTypes';
import { getQatarTodayISO, roundQAR } from './qatarDateMoney';

export function isTimesheetLineClientApproved(ts: TimesheetRecord, line: TimesheetDailyLine): boolean {
  const approvalStatuses = new Set(['Approved for Invoicing', 'Contractor Approved']);
  const globalApproved = new Set(['Approved for Invoicing', 'Contractor Approved', 'Invoiced', 'Paid', 'Locked', 'Approved & Locked']);
  if (line.invoicedInvoiceId) return true;
  const cid = line.clientId || ts.primaryClientId || '';
  if (cid && ts.clientApprovals && ts.clientApprovals[cid]) {
    return approvalStatuses.has(ts.clientApprovals[cid].status);
  }
  return globalApproved.has(ts.status);
}

export function buildDefaultProjectCostCategories(updatedBy = 'System'): ProjectCostCategoryRecord[] {
  const now = new Date().toISOString();
  const defs: Array<{ id: string; code: string; name: string; isOverhead: boolean }> = [
    { id: 'cat-salaries-ot', code: 'SAL', name: 'Salaries and OT', isOverhead: false },
    { id: 'cat-accommodation', code: 'ACC', name: 'Accommodation', isOverhead: false },
    { id: 'cat-food', code: 'FOD', name: 'Food', isOverhead: false },
    { id: 'cat-transport-fuel', code: 'TRN', name: 'Transport / Fuel', isOverhead: false },
    { id: 'cat-visa-qid-medical', code: 'VSA', name: 'Visa / QID / Medical', isOverhead: false },
    { id: 'cat-ppe-tools', code: 'PPE', name: 'PPE and Tools', isOverhead: false },
    { id: 'cat-equipment-rental', code: 'EQP', name: 'Equipment Rental', isOverhead: false },
    { id: 'cat-subcontractor', code: 'SUB', name: 'Subcontractor', isOverhead: false },
    { id: 'cat-site-expenses', code: 'SIT', name: 'Site Expenses', isOverhead: false },
    { id: 'cat-penalties', code: 'PEN', name: 'Penalties', isOverhead: false },
    { id: 'cat-overhead', code: 'OVH', name: 'Overhead', isOverhead: true },
  ];
  return defs.map((d, idx) => ({
    id: d.id,
    code: d.code,
    name: d.name,
    isOverhead: d.isOverhead,
    isDefault: true,
    isActive: true,
    sortOrder: idx + 1,
    updatedAt: now,
    updatedBy,
  }));
}

function makeCostId(prefix: string, seed: string): string {
  const safe = `${prefix}_${seed}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 140);
  return safe || `${prefix}_${Date.now()}`;
}

function normalizeMonth(dateStr: string): string {
  const d = String(dateStr || '').trim();
  const isoMatch = /^(\d{4})-(\d{2})/.exec(d);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}`;
  const dmyMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d);
  if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}`;
  return getQatarTodayISO().slice(0, 7);
}

function normalizeIsoDate(dateStr: string): string {
  const d = String(dateStr || '').trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const dmyMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d);
  if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  return getQatarTodayISO();
}

export function resolveProjectRef(
  projects: CompanyProject[],
  hint?: string | null
): { projectId: string; projectName: string } {
  const clean = String(hint || '').trim();
  if (!clean) {
    return { projectId: 'unassigned', projectName: 'Unassigned / General Overhead' };
  }
  const lower = clean.toLowerCase();
  const match =
    projects.find(p => p.id.toLowerCase() === lower) ||
    projects.find(p => p.code.toLowerCase() === lower) ||
    projects.find(p => p.name.toLowerCase() === lower) ||
    projects.find(p => lower.includes(p.code.toLowerCase()) || p.name.toLowerCase().includes(lower));
  if (match) {
    return { projectId: match.id, projectName: match.name };
  }
  return { projectId: clean.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'unassigned', projectName: clean };
}

function inferCategoryForText(
  text: string,
  categories: ProjectCostCategoryRecord[],
  fallbackId: string
): ProjectCostCategoryRecord {
  const lower = (text || '').toLowerCase();
  const pick = (id: string) => categories.find(c => c.id === id);

  if (/salary|payroll|wage|overtime|\bot\b/.test(lower)) return pick('cat-salaries-ot') || categories[0];
  if (/accommodation|camp|housing|rent.*flat|room/.test(lower)) return pick('cat-accommodation') || categories[0];
  if (/food|catering|mess|meal|grocer/.test(lower)) return pick('cat-food') || categories[0];
  if (/fuel|diesel|petrol|transport|bus|vehicle|fleet|repair|tyre|service/.test(lower)) return pick('cat-transport-fuel') || categories[0];
  if (/visa|qid|medical|immigration|baladiya|fingerprint/.test(lower)) return pick('cat-visa-qid-medical') || categories[0];
  if (/ppe|helmet|boot|glove|safety|tool|drill|grinder/.test(lower)) return pick('cat-ppe-tools') || categories[0];
  if (/equipment|compressor|crane|forklift|generator|rental|hire/.test(lower)) return pick('cat-equipment-rental') || categories[0];
  if (/subcontract|sub-contract|back-to-back/.test(lower)) return pick('cat-subcontractor') || categories[0];
  if (/penalty|fine|liquidated|delay/.test(lower)) return pick('cat-penalties') || categories[0];
  if (/overhead|admin|office|audit|insurance/.test(lower)) return pick('cat-overhead') || categories[0];
  return pick(fallbackId) || categories[0];
}

export interface AutoSyncCandidateResult {
  candidates: ProjectCostRecord[];
  skippedDuplicates: Array<{ sourceType: string; reference: string; reason: string; amountQAR: number }>;
  existingCount: number;
}

export function buildAutoSyncedProjectCosts(params: {
  month: string; // YYYY-MM
  projects: CompanyProject[];
  categories: ProjectCostCategoryRecord[];
  existingCosts: ProjectCostRecord[];
  payrollEntries: Array<{
    employeeId: string;
    empNo: string;
    employeeName: string;
    grossPayQAR: number;
  }>;
  timesheets: TimesheetRecord[];
  purchaseOrders: PurchaseOrder[];
  apBills: AccApBill[];
  pettyCashStatements: PettyCashMonthlyStatement[];
  fleetFuelEntries: FleetFuelEntry[];
  fleetServiceRecords: FleetServiceRecord[];
  fleetMaintenanceRecords: FleetMaintenanceRecord[];
  assets: CompanyAsset[];
  actorName: string;
}): AutoSyncCandidateResult {
  const {
    month,
    projects,
    categories,
    existingCosts,
    payrollEntries,
    timesheets,
    purchaseOrders,
    apBills,
    pettyCashStatements,
    fleetFuelEntries,
    fleetServiceRecords,
    fleetMaintenanceRecords,
    assets,
    actorName,
  } = params;

  const activeCategories = categories.length > 0 ? categories : buildDefaultProjectCostCategories(actorName);
  const existingKeys = new Set(existingCosts.map(c => c.sourceKey));
  const now = new Date().toISOString();
  const candidates: ProjectCostRecord[] = [];
  const skippedDuplicates: AutoSyncCandidateResult['skippedDuplicates'] = [];

  const assetMap = new Map(assets.map(a => [a.id, a]));

  const pushIfUnique = (rec: ProjectCostRecord) => {
    if (rec.amountQAR <= 0) return;
    if (existingKeys.has(rec.sourceKey)) {
      skippedDuplicates.push({
        sourceType: rec.sourceType,
        reference: rec.reference,
        reason: 'Already synced into Project Cost Register',
        amountQAR: rec.amountQAR,
      });
      return;
    }
    existingKeys.add(rec.sourceKey);
    candidates.push(rec);
  };

  // 1. PAYROLL — split each employee's monthly gross pay by approved timesheet hours per project
  const salCat = activeCategories.find(c => c.id === 'cat-salaries-ot') || activeCategories[0];
  const monthTimesheets = timesheets.filter(t => t.periodKey === month);
  for (const entry of payrollEntries) {
    const gross = roundQAR(Number(entry.grossPayQAR || 0));
    if (gross <= 0) continue;

    const ts = monthTimesheets.find(t => t.employeeId === entry.employeeId || t.empNo === entry.empNo);
    const projectHours = new Map<string, { projectId: string; projectName: string; siteId?: string; siteName?: string; hours: number }>();

    if (ts) {
      for (const line of ts.lines || []) {
        if (!isTimesheetLineClientApproved(ts, line)) {
          continue;
        }
        const hrs =
          Number(line.normalHours || 0) +
          Number(line.normalOtHours || 0) +
          Number(line.nightOtHours || 0) +
          Number(line.fridayOtHours || 0) +
          Number(line.holidayOtHours || 0);
        if (hrs <= 0) continue;
        const proj = resolveProjectRef(projects, line.siteName || line.clientName);
        const key = `${proj.projectId}::${line.siteId || ''}`;
        const prev = projectHours.get(key);
        if (prev) prev.hours += hrs;
        else projectHours.set(key, { projectId: proj.projectId, projectName: proj.projectName, siteId: line.siteId, siteName: line.siteName, hours: hrs });
      }
    }

    const buckets = Array.from(projectHours.values());
    const totalHours = buckets.reduce((s, b) => s + b.hours, 0);

    if (buckets.length === 0 || totalHours <= 0) {
      // No approved project hours — skip or leave in overhead bucket only if explicitly unmatched
      skippedDuplicates.push({
        sourceType: 'payroll',
        reference: `${entry.empNo} (${month})`,
        reason: 'No approved project hours in this period — not allocated yet',
        amountQAR: gross,
      });
      continue;
    }

    let remaining = gross;
    buckets.forEach((b, idx) => {
      const share =
        idx === buckets.length - 1
          ? roundQAR(remaining)
          : roundQAR((gross * b.hours) / totalHours);
      remaining = roundQAR(remaining - share);
      pushIfUnique({
        id: makeCostId('pc_pay', `${month}_${entry.employeeId}_${b.projectId}_${b.siteId || 'all'}`),
        date: `${month}-28`,
        month,
        projectId: b.projectId,
        projectName: b.projectName,
        siteId: b.siteId,
        siteName: b.siteName,
        categoryId: salCat.id,
        categoryName: salCat.name,
        isOverhead: salCat.isOverhead,
        description: `Payroll (${entry.empNo} - ${entry.employeeName}) — ${b.hours.toFixed(2)} / ${totalHours.toFixed(2)} approved hrs`,
        amountQAR: share,
        reference: `PAY-${month}-${entry.empNo}`,
        paidStatus: 'Paid',
        sourceType: 'payroll',
        sourceKey: `payroll::${month}::${entry.employeeId}::${b.projectId}::${b.siteId || 'all'}`,
        sourceDocId: entry.employeeId,
        allocationMethod: 'hours',
        allocationHours: roundQAR(b.hours),
        createdAt: now,
        createdBy: actorName,
        updatedAt: now,
        updatedBy: actorName,
      });
    });
  }

  // 2. AP BILLS FIRST (takes precedence over linked PO so PO -> Bill -> Payment counts ONCE)
  const billedPoIds = new Set<string>();
  const activeBills = apBills.filter(b => b.status !== 'Reversed' && b.kind === 'Bill');

  for (const bill of activeBills) {
    if (bill.poId) billedPoIds.add(bill.poId);
    const billMonth = normalizeMonth(bill.billDate);
    if (billMonth !== month) continue;

    // Single deduplication key: if linked to a PO, share the PO key so PO never double-counts!
    const sourceKey = bill.poId ? `po::${bill.poId}` : `ap_bill::${bill.id}`;
    const lineProjectHint = bill.lines?.find(l => l.project)?.project || bill.lines?.find(l => l.costCentre)?.costCentre;
    const proj = resolveProjectRef(projects, lineProjectHint);
    const desc = bill.lines?.map(l => l.description).filter(Boolean).join('; ') || `AP Bill ${bill.docNo}`;
    const cat = inferCategoryForText(desc, activeCategories, 'cat-site-expenses');

    pushIfUnique({
      id: makeCostId('pc_ap', bill.id),
      date: normalizeIsoDate(bill.billDate),
      month: billMonth,
      projectId: proj.projectId,
      projectName: proj.projectName,
      categoryId: cat.id,
      categoryName: cat.name,
      isOverhead: cat.isOverhead,
      description: `${bill.poNumber ? `[LPO ${bill.poNumber}] ` : ''}${desc}`,
      supplierId: bill.vendorId,
      supplierName: bill.vendorName,
      amountQAR: roundQAR(bill.grossAmountQAR),
      reference: bill.supplierInvoiceNo || bill.docNo,
      paidStatus: bill.status === 'Paid' ? 'Paid' : bill.status === 'Partially Paid' ? 'Partially Paid' : 'Unpaid',
      sourceType: 'ap_bill',
      sourceKey,
      sourceDocId: bill.id,
      linkedPoId: bill.poId,
      linkedApBillId: bill.id,
      createdAt: now,
      createdBy: actorName,
      updatedAt: now,
      updatedBy: actorName,
    });
  }

  // 3. PURCHASE ORDERS (ONLY unbilled approved/issued/delivered POs; billed POs are skipped!)
  const eligiblePoStatuses = new Set(['Approved', 'Issued', 'Delivered']);
  for (const po of purchaseOrders) {
    if (!eligiblePoStatuses.has(po.status)) continue;
    const poMonth = normalizeMonth(po.date);
    if (poMonth !== month) continue;

    if (billedPoIds.has(po.id)) {
      skippedDuplicates.push({
        sourceType: 'po',
        reference: po.poNumber,
        reason: 'Already billed via AP Bill — counted ONCE (single-counting rule)',
        amountQAR: roundQAR(Number(po.totalAmount || 0)),
      });
      continue;
    }

    const proj = resolveProjectRef(projects, po.project);
    const cat = inferCategoryForText(`${po.categoryScope || ''} ${po.scopeOfWork || ''} ${(po.items || []).map(i => i.description).join(' ')}`, activeCategories, 'cat-site-expenses');
    pushIfUnique({
      id: makeCostId('pc_po', po.id),
      date: normalizeIsoDate(po.date),
      month: poMonth,
      projectId: proj.projectId,
      projectName: proj.projectName,
      categoryId: cat.id,
      categoryName: cat.name,
      isOverhead: cat.isOverhead,
      description: `PO ${po.poNumber} — ${po.scopeOfWork || po.categoryScope || 'Materials/Services'}`,
      supplierId: po.vendorId,
      supplierName: po.vendorName,
      amountQAR: roundQAR(Number(po.totalAmount || 0)),
      reference: po.poNumber,
      paidStatus: 'Unpaid',
      sourceType: 'po',
      sourceKey: `po::${po.id}`,
      sourceDocId: po.id,
      linkedPoId: po.id,
      createdAt: now,
      createdBy: actorName,
      updatedAt: now,
      updatedBy: actorName,
    });
  }

  // 4. PETTY CASH (only payment/expense rows, skipping receipts/openings)
  for (const stmt of pettyCashStatements) {
    const stmtMonth = `${stmt.year}-${String(stmt.month).padStart(2, '0')}`;
    if (stmtMonth !== month) continue;
    for (const tx of stmt.transactions || []) {
      const amt = roundQAR(Number(tx.paymentAmount || 0));
      if (amt <= 0) continue;
      const text = `${tx.hoa || ''} ${tx.particulars || ''} ${tx.notes || ''}`;
      const proj = resolveProjectRef(projects, stmt.department);
      const cat = inferCategoryForText(text, activeCategories, 'cat-site-expenses');
      pushIfUnique({
        id: makeCostId('pc_petty', `${stmt.id}_${tx.id}`),
        date: normalizeIsoDate(tx.date),
        month: stmtMonth,
        projectId: proj.projectId,
        projectName: proj.projectName,
        categoryId: cat.id,
        categoryName: cat.name,
        isOverhead: cat.isOverhead,
        description: tx.particulars || tx.hoa || 'Petty cash expense',
        amountQAR: amt,
        reference: tx.voucherNo || stmt.id,
        paidStatus: 'Paid',
        sourceType: 'petty_cash',
        sourceKey: `petty_cash::${stmt.id}::${tx.id}`,
        sourceDocId: tx.id,
        createdAt: now,
        createdBy: actorName,
        updatedAt: now,
        updatedBy: actorName,
      });
    }
  }

  // 5. FLEET FUEL, SERVICES & STANDALONE MAINTENANCE (skip service-linked maintenance)
  const fleetCat = activeCategories.find(c => c.id === 'cat-transport-fuel') || activeCategories[0];
  for (const fuel of fleetFuelEntries) {
    const fMonth = normalizeMonth(fuel.date);
    if (fMonth !== month) continue;
    const asset = assetMap.get(fuel.vehicleId);
    const proj = resolveProjectRef(projects, asset?.project || asset?.department);
    pushIfUnique({
      id: makeCostId('pc_fuel', fuel.id),
      date: normalizeIsoDate(fuel.date),
      month: fMonth,
      projectId: proj.projectId,
      projectName: proj.projectName,
      categoryId: fleetCat.id,
      categoryName: fleetCat.name,
      isOverhead: fleetCat.isOverhead,
      description: `Fuel — ${asset?.plateNumber || asset?.name || fuel.vehicleId} (${fuel.litres} L)`,
      amountQAR: roundQAR(Number(fuel.totalQAR || 0)),
      reference: `FUEL-${fuel.id.slice(-6)}`,
      paidStatus: 'Paid',
      sourceType: 'fleet',
      sourceKey: `fleet_fuel::${fuel.id}`,
      sourceDocId: fuel.id,
      createdAt: now,
      createdBy: actorName,
      updatedAt: now,
      updatedBy: actorName,
    });
  }

  const linkedServiceIds = new Set(fleetServiceRecords.map(s => s.id));
  for (const svc of fleetServiceRecords) {
    const sDate = svc.outDate || svc.scheduledDate;
    const sMonth = normalizeMonth(sDate);
    if (sMonth !== month) continue;
    const asset = assetMap.get(svc.vehicleId);
    const proj = resolveProjectRef(projects, asset?.project || asset?.department);
    pushIfUnique({
      id: makeCostId('pc_svc', svc.id),
      date: normalizeIsoDate(sDate),
      month: sMonth,
      projectId: proj.projectId,
      projectName: proj.projectName,
      categoryId: fleetCat.id,
      categoryName: fleetCat.name,
      isOverhead: fleetCat.isOverhead,
      description: `Vehicle Service (${svc.serviceType}) — ${asset?.plateNumber || asset?.name || svc.vehicleId}`,
      supplierName: svc.workshopVendor,
      amountQAR: roundQAR(Number(svc.totalCostQAR || 0)),
      reference: svc.serviceNumber || svc.id,
      paidStatus: svc.status === 'Completed' ? 'Paid' : 'Unpaid',
      sourceType: 'fleet',
      sourceKey: `fleet_service::${svc.id}`,
      sourceDocId: svc.id,
      createdAt: now,
      createdBy: actorName,
      updatedAt: now,
      updatedBy: actorName,
    });
  }

  for (const mnt of fleetMaintenanceRecords) {
    const mMonth = normalizeMonth(mnt.date);
    if (mMonth !== month) continue;
    if ((mnt as any).serviceRecordId && linkedServiceIds.has((mnt as any).serviceRecordId)) {
      skippedDuplicates.push({
        sourceType: 'fleet',
        reference: mnt.id,
        reason: 'Service-linked maintenance record skipped to prevent double-counting',
        amountQAR: roundQAR(Number(mnt.costQAR || 0)),
      });
      continue;
    }
    const asset = assetMap.get(mnt.vehicleId);
    const proj = resolveProjectRef(projects, asset?.project || asset?.department);
    pushIfUnique({
      id: makeCostId('pc_mnt', mnt.id),
      date: normalizeIsoDate(mnt.date),
      month: mMonth,
      projectId: proj.projectId,
      projectName: proj.projectName,
      categoryId: fleetCat.id,
      categoryName: fleetCat.name,
      isOverhead: fleetCat.isOverhead,
      description: `Maintenance (${mnt.maintenanceType}) — ${mnt.description}`,
      supplierName: mnt.vendor,
      amountQAR: roundQAR(Number(mnt.costQAR || 0)),
      reference: `MNT-${mnt.id.slice(-6)}`,
      paidStatus: 'Paid',
      sourceType: 'fleet',
      sourceKey: `fleet_maint::${mnt.id}`,
      sourceDocId: mnt.id,
      createdAt: now,
      createdBy: actorName,
      updatedAt: now,
      updatedBy: actorName,
    });
  }

  // 6. ASSET MONTHLY DEPRECIATION CHARGE
  const eqpCat = activeCategories.find(c => c.id === 'cat-equipment-rental') || activeCategories[0];
  for (const asset of assets) {
    if (asset.status === 'Retired' || (asset.status as string) === 'Disposed') continue;
    const cost = Number(asset.valueQAR || asset.value || 0);
    const pct = Number(asset.annualDepreciationPct || 0);
    const salvage = Number(asset.salvageValueQAR || 0);
    if (cost <= salvage || pct <= 0) continue;
    const monthlyDep = roundQAR(((cost - salvage) * (pct / 100)) / 12);
    if (monthlyDep <= 0) continue;
    const proj = resolveProjectRef(projects, asset.project || asset.department);
    pushIfUnique({
      id: makeCostId('pc_asset', `${month}_${asset.id}`),
      date: `${month}-28`,
      month,
      projectId: proj.projectId,
      projectName: proj.projectName,
      categoryId: eqpCat.id,
      categoryName: eqpCat.name,
      isOverhead: eqpCat.isOverhead,
      description: `Monthly asset charge (${asset.assetCode} - ${asset.name})`,
      amountQAR: monthlyDep,
      reference: `DEP-${month}-${asset.assetCode}`,
      paidStatus: 'Paid',
      sourceType: 'asset',
      sourceKey: `asset_dep::${month}::${asset.id}`,
      sourceDocId: asset.id,
      createdAt: now,
      createdBy: actorName,
      updatedAt: now,
      updatedBy: actorName,
    });
  }

  return { candidates, skippedDuplicates, existingCount: existingCosts.length };
}

export interface AllocationTarget {
  projectId: string;
  projectName: string;
  percentage?: number;
  hours?: number;
}

export function buildSharedCostAllocations(params: {
  date: string;
  description: string;
  category: ProjectCostCategoryRecord;
  supplierName?: string;
  reference: string;
  totalAmountQAR: number;
  method: 'percentage' | 'hours';
  targets: AllocationTarget[];
  paidStatus: ProjectCostRecord['paidStatus'];
  actorName: string;
}): { records: ProjectCostRecord[]; error?: string } {
  const { date, description, category, supplierName, reference, totalAmountQAR, method, targets, paidStatus, actorName } = params;
  const total = roundQAR(Number(totalAmountQAR || 0));
  if (total <= 0) return { records: [], error: 'Total amount must be greater than zero.' };
  const validTargets = targets.filter(t => t.projectId && ((method === 'percentage' ? Number(t.percentage || 0) : Number(t.hours || 0)) > 0));
  if (validTargets.length === 0) {
    return { records: [], error: `Provide at least one project with positive ${method === 'percentage' ? 'percentage' : 'hours'}.` };
  }

  const weightSum = validTargets.reduce(
    (s, t) => s + (method === 'percentage' ? Number(t.percentage || 0) : Number(t.hours || 0)),
    0
  );

  if (method === 'percentage' && Math.abs(weightSum - 100) > 0.01) {
    return { records: [], error: `Percentages must total 100.00% (currently ${weightSum.toFixed(2)}%).` };
  }

  const groupId = `alloc_${Date.now()}`;
  const now = new Date().toISOString();
  const month = normalizeMonth(date);
  let remaining = total;

  const records: ProjectCostRecord[] = validTargets.map((t, idx) => {
    const w = method === 'percentage' ? Number(t.percentage || 0) : Number(t.hours || 0);
    const amount = idx === validTargets.length - 1 ? roundQAR(remaining) : roundQAR((total * w) / weightSum);
    remaining = roundQAR(remaining - amount);
    return {
      id: makeCostId('pc_alloc', `${groupId}_${idx}_${t.projectId}`),
      date: normalizeIsoDate(date),
      month,
      projectId: t.projectId,
      projectName: t.projectName,
      categoryId: category.id,
      categoryName: category.name,
      isOverhead: category.isOverhead,
      description: `${description} [Allocated ${method === 'percentage' ? `${w.toFixed(2)}%` : `${w.toFixed(2)} hrs`}]`,
      supplierName: supplierName || undefined,
      amountQAR: amount,
      reference: reference || groupId,
      paidStatus,
      sourceType: 'allocation',
      sourceKey: `allocation::${groupId}::${t.projectId}`,
      allocationGroupId: groupId,
      allocationMethod: method,
      allocationPct: method === 'percentage' ? roundQAR(w) : roundQAR((w / weightSum) * 100),
      allocationHours: method === 'hours' ? roundQAR(w) : undefined,
      createdAt: now,
      createdBy: actorName,
      updatedAt: now,
      updatedBy: actorName,
    };
  });

  return { records };
}
