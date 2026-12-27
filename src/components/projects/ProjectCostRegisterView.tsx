import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FolderPlus,
  Layers,
  Plus,
  RefreshCw,
  Search,
  SplitSquareVertical,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import type { AccApBill } from '../../services/accounting/accountingTypes';
import type { TimesheetRecord } from '../../types/operationsTypes';
import type {
  ProjectCostCategoryRecord,
  ProjectCostPaidStatus,
  ProjectCostRecord,
  ProjectCostSourceType,
} from '../../types/projectFinanceTypes';
import {
  deleteProjectCost,
  deleteProjectCostCategory,
  saveProjectCost,
  saveProjectCostCategory,
  saveProjectCostsBatch,
  subscribeApBillsLive,
  subscribeProjectCostCategories,
  subscribeProjectCosts,
} from '../../services/projectFinanceService';
import { subscribeTimesheetsByPeriod } from '../../services/operationsLiveSync';
import {
  buildAutoSyncedProjectCosts,
  buildDefaultProjectCostCategories,
  buildSharedCostAllocations,
  isTimesheetLineClientApproved,
} from '../../utils/projectCostEngine';
import { formatQAR, getQatarTodayISO, getQatarYearMonth, roundQAR } from '../../utils/qatarDateMoney';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const SOURCE_LABELS: Record<ProjectCostSourceType, string> = {
  manual: 'Manual',
  payroll: 'Payroll',
  po: 'PO (Unbilled)',
  ap_bill: 'AP Bill',
  petty_cash: 'Petty Cash',
  fleet: 'Fleet',
  asset: 'Asset Charge',
  allocation: 'Allocated',
};

const PAID_STYLES: Record<ProjectCostPaidStatus, string> = {
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Partially Paid': 'bg-amber-50 text-amber-700 border-amber-200',
  Unpaid: 'bg-rose-50 text-rose-700 border-rose-200',
};

export const ProjectCostRegisterView: React.FC = () => {
  const {
    projects,
    vendors,
    employees,
    purchaseOrders,
    pettyCashStatements,
    fleetFuelEntries,
    fleetServiceRecords,
    fleetMaintenanceRecords,
    assets,
    payrollApprovals,
    currentUser,
  } = useHR();

  const actorName = currentUser?.name || currentUser?.email || 'User';

  const [month, setMonth] = useState<string>(getQatarYearMonth());
  const [projectFilter, setProjectFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [paidFilter, setPaidFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const [categories, setCategories] = useState<ProjectCostCategoryRecord[]>(() => buildDefaultProjectCostCategories());
  const [costs, setCosts] = useState<ProjectCostRecord[]>([]);
  const [apBills, setApBills] = useState<AccApBill[]>([]);
  const [timesheets, setTimesheets] = useState<TimesheetRecord[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Modals
  const [showManualModal, setShowManualModal] = useState(false);
  const [editingCost, setEditingCost] = useState<ProjectCostRecord | null>(null);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [showAllocModal, setShowAllocModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);

  // Manual form state
  const [mDate, setMDate] = useState<string>(getQatarTodayISO());
  const [mProjectId, setMProjectId] = useState<string>('');
  const [mSiteName, setMSiteName] = useState<string>('');
  const [mCategoryId, setMCategoryId] = useState<string>('cat-site-expenses');
  const [mDescription, setMDescription] = useState<string>('');
  const [mSupplierId, setMSupplierId] = useState<string>('');
  const [mSupplierName, setMSupplierName] = useState<string>('');
  const [mAmount, setMAmount] = useState<string>('');
  const [mReference, setMReference] = useState<string>('');
  const [mPaidStatus, setMPaidStatus] = useState<ProjectCostPaidStatus>('Unpaid');
  const [mNotes, setMNotes] = useState<string>('');
  const [mAttachmentName, setMAttachmentName] = useState<string>('');
  const [mAttachmentUrl, setMAttachmentUrl] = useState<string>('');

  // Allocation form state
  const [aDate, setADate] = useState<string>(getQatarTodayISO());
  const [aCategoryId, setACategoryId] = useState<string>('cat-overhead');
  const [aDescription, setADescription] = useState<string>('');
  const [aSupplierName, setASupplierName] = useState<string>('');
  const [aReference, setAReference] = useState<string>('');
  const [aTotalAmount, setATotalAmount] = useState<string>('');
  const [aPaidStatus, setAPaidStatus] = useState<ProjectCostPaidStatus>('Paid');
  const [aMethod, setAMethod] = useState<'percentage' | 'hours'>('percentage');
  const [aWeights, setAWeights] = useState<Record<string, string>>({});

  // Category form state
  const [cEditId, setCEditId] = useState<string | null>(null);
  const [cCode, setCCode] = useState<string>('');
  const [cName, setCName] = useState<string>('');
  const [cIsOverhead, setCIsOverhead] = useState<boolean>(false);
  const [cIsActive, setCIsActive] = useState<boolean>(true);

  useEffect(() => {
    const onErr = (err: Error) => setSyncError(err.message);
    const u1 = subscribeProjectCostCategories(setCategories, onErr);
    const u2 = subscribeProjectCosts(rows => {
      setCosts(rows);
      setSyncError(null);
    }, onErr);
    const u3 = subscribeApBillsLive(setApBills, onErr);
    return () => {
      u1();
      u2();
      u3();
    };
  }, []);

  useEffect(() => {
    const handle = subscribeTimesheetsByPeriod({
      periodKey: month,
      pageSize: 200,
      onData: rows => setTimesheets(rows),
      onError: err => setSyncError(err.message),
    });
    return () => handle.unsubscribe();
  }, [month]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const monthCosts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return costs.filter(c => {
      if (month && c.month !== month) return false;
      if (projectFilter !== 'ALL' && c.projectId !== projectFilter) return false;
      if (categoryFilter !== 'ALL' && c.categoryId !== categoryFilter) return false;
      if (sourceFilter !== 'ALL' && c.sourceType !== sourceFilter) return false;
      if (paidFilter !== 'ALL' && c.paidStatus !== paidFilter) return false;
      if (term) {
        const hay = `${c.projectName} ${c.siteName || ''} ${c.categoryName} ${c.description} ${c.supplierName || ''} ${c.reference}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [costs, month, projectFilter, categoryFilter, sourceFilter, paidFilter, searchTerm]);

  const kpis = useMemo(() => {
    const total = roundQAR(monthCosts.reduce((s, c) => s + Number(c.amountQAR || 0), 0));
    const direct = roundQAR(monthCosts.filter(c => !c.isOverhead).reduce((s, c) => s + Number(c.amountQAR || 0), 0));
    const overhead = roundQAR(monthCosts.filter(c => c.isOverhead).reduce((s, c) => s + Number(c.amountQAR || 0), 0));
    const paid = roundQAR(monthCosts.filter(c => c.paidStatus === 'Paid').reduce((s, c) => s + Number(c.amountQAR || 0), 0));
    const unpaid = roundQAR(total - paid);
    return { total, direct, overhead, paid, unpaid };
  }, [monthCosts]);

  // Extract locked payroll entries for selected YYYY-MM
  const payrollEntriesForMonth = useMemo(() => {
    const [yrStr, moStr] = month.split('-');
    const yr = Number(yrStr);
    const moIdx = Number(moStr) - 1;
    const monthName = MONTH_NAMES[moIdx];
    const approval =
      payrollApprovals[`${monthName}_${yr}`] ||
      Object.values(payrollApprovals).find(a => a.year === yr && a.month.toLowerCase() === String(monthName || '').toLowerCase());
    const snap = approval?.lockedSnapshot;
    if (!snap || !snap.rows) return [];
    const empMap = new Map(employees.map(e => [e.id, e]));
    return Object.entries(snap.rows).map(([empId, row]) => {
      const emp = empMap.get(empId);
      const meta = snap.employeeMeta?.[empId];
      const gross = roundQAR(
        Number((row as any).grossSalary ?? (row as any).totalEarnings ?? (row as any).basicSalary ?? 0) +
          Number((row as any).overtimeAmount ?? 0) +
          Number((row as any).bonus ?? 0)
      );
      return {
        employeeId: empId,
        empNo: meta?.empNo || emp?.empNo || empId,
        employeeName: meta?.name || emp?.name || empId,
        grossPayQAR: gross,
      };
    });
  }, [month, payrollApprovals, employees]);

  const syncPreview = useMemo(() => {
    if (!showSyncModal) return null;
    return buildAutoSyncedProjectCosts({
      month,
      projects,
      categories,
      existingCosts: costs,
      payrollEntries: payrollEntriesForMonth,
      timesheets,
      purchaseOrders,
      apBills,
      pettyCashStatements,
      fleetFuelEntries,
      fleetServiceRecords,
      fleetMaintenanceRecords,
      assets,
      actorName,
    });
  }, [
    showSyncModal,
    month,
    projects,
    categories,
    costs,
    payrollEntriesForMonth,
    timesheets,
    purchaseOrders,
    apBills,
    pettyCashStatements,
    fleetFuelEntries,
    fleetServiceRecords,
    fleetMaintenanceRecords,
    assets,
    actorName,
  ]);

  // Approved hours per project for allocation helper
  const approvedHoursByProject = useMemo(() => {
    const map: Record<string, number> = {};
    for (const ts of timesheets) {
      for (const ln of ts.lines || []) {
        if (!isTimesheetLineClientApproved(ts, ln)) continue;
        const hrs =
          Number(ln.normalHours || 0) +
          Number(ln.normalOtHours || 0) +
          Number(ln.nightOtHours || 0) +
          Number(ln.fridayOtHours || 0) +
          Number(ln.holidayOtHours || 0);
        if (hrs <= 0) continue;
        const match = projects.find(
          p =>
            p.name.toLowerCase() === (ln.siteName || '').toLowerCase() ||
            p.code.toLowerCase() === (ln.siteName || '').toLowerCase() ||
            (ln.siteName || '').toLowerCase().includes(p.name.toLowerCase())
        );
        if (match) {
          map[match.id] = roundQAR((map[match.id] || 0) + hrs);
        }
      }
    }
    return map;
  }, [timesheets, projects]);

  const openNewManual = () => {
    setEditingCost(null);
    setMDate(month === getQatarYearMonth() ? getQatarTodayISO() : `${month}-15`);
    setMProjectId(projects[0]?.id || '');
    setMSiteName('');
    setMCategoryId(categories.find(c => c.isActive)?.id || 'cat-site-expenses');
    setMDescription('');
    setMSupplierId('');
    setMSupplierName('');
    setMAmount('');
    setMReference('');
    setMPaidStatus('Unpaid');
    setMNotes('');
    setMAttachmentName('');
    setMAttachmentUrl('');
    setShowManualModal(true);
  };

  const openEditCost = (rec: ProjectCostRecord) => {
    setEditingCost(rec);
    setMDate(rec.date);
    setMProjectId(rec.projectId);
    setMSiteName(rec.siteName || '');
    setMCategoryId(rec.categoryId);
    setMDescription(rec.description);
    setMSupplierId(rec.supplierId || '');
    setMSupplierName(rec.supplierName || '');
    setMAmount(String(rec.amountQAR));
    setMReference(rec.reference);
    setMPaidStatus(rec.paidStatus);
    setMNotes(rec.notes || '');
    setMAttachmentName(rec.attachmentName || '');
    setMAttachmentUrl(rec.attachmentUrl || '');
    setShowManualModal(true);
  };

  const handleAttachmentUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      showToast('error', 'Attachment must be smaller than 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setMAttachmentName(file.name);
      setMAttachmentUrl(String(reader.result || ''));
    };
    reader.readAsDataURL(file);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = roundQAR(Number(mAmount));
    if (!amount || amount <= 0) {
      showToast('error', 'Amount must be greater than 0.00 QAR.');
      return;
    }
    const proj = projects.find(p => p.id === mProjectId);
    const cat = categories.find(c => c.id === mCategoryId) || categories[0];
    if (!proj || !cat) {
      showToast('error', 'Select a valid project and category.');
      return;
    }
    const now = new Date().toISOString();
    const vendor = vendors.find(v => v.id === mSupplierId);
    const id = editingCost?.id || `pc_man_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const record: ProjectCostRecord = {
      id,
      date: mDate,
      month: mDate.slice(0, 7),
      projectId: proj.id,
      projectName: proj.name,
      siteName: mSiteName.trim() || undefined,
      categoryId: cat.id,
      categoryName: cat.name,
      isOverhead: cat.isOverhead,
      description: mDescription.trim() || `${cat.name} entry`,
      supplierId: mSupplierId || undefined,
      supplierName: vendor?.name || mSupplierName.trim() || undefined,
      amountQAR: amount,
      reference: mReference.trim() || `MAN-${mDate.replace(/-/g, '')}`,
      attachmentName: mAttachmentName || undefined,
      attachmentUrl: mAttachmentUrl || undefined,
      paidStatus: mPaidStatus,
      sourceType: editingCost?.sourceType || 'manual',
      sourceKey: editingCost?.sourceKey || `manual::${id}`,
      sourceDocId: editingCost?.sourceDocId,
      linkedPoId: editingCost?.linkedPoId,
      linkedApBillId: editingCost?.linkedApBillId,
      allocationGroupId: editingCost?.allocationGroupId,
      allocationMethod: editingCost?.allocationMethod,
      allocationPct: editingCost?.allocationPct,
      allocationHours: editingCost?.allocationHours,
      notes: mNotes.trim() || undefined,
      createdAt: editingCost?.createdAt || now,
      createdBy: editingCost?.createdBy || actorName,
      updatedAt: now,
      updatedBy: actorName,
    };
    setBusy(true);
    try {
      await saveProjectCost(record);
      showToast('success', editingCost ? 'Project cost updated in cloud.' : 'Project cost saved to cloud.');
      setShowManualModal(false);
    } catch (err: any) {
      showToast('error', err?.message || 'Not synced — failed to save cost.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCost = async (rec: ProjectCostRecord) => {
    setBusy(true);
    try {
      await deleteProjectCost(rec.id);
      showToast('success', 'Project cost removed from cloud.');
    } catch (err: any) {
      showToast('error', err?.message || 'Not synced — delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCommitAutoSync = async () => {
    if (!syncPreview || syncPreview.candidates.length === 0) return;
    setBusy(true);
    try {
      await saveProjectCostsBatch(syncPreview.candidates);
      showToast('success', `Synced ${syncPreview.candidates.length} new project cost entries to cloud.`);
      setShowSyncModal(false);
    } catch (err: any) {
      showToast('error', err?.message || 'Not synced — batch save failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenAlloc = () => {
    setADate(month === getQatarYearMonth() ? getQatarTodayISO() : `${month}-15`);
    setACategoryId(categories.find(c => c.isOverhead)?.id || categories[0]?.id || 'cat-overhead');
    setADescription('');
    setASupplierName('');
    setAReference('');
    setATotalAmount('');
    setAPaidStatus('Paid');
    setAMethod('percentage');
    const initWeights: Record<string, string> = {};
    projects.forEach(p => {
      initWeights[p.id] = '';
    });
    setAWeights(initWeights);
    setShowAllocModal(true);
  };

  const handleApplyHoursToWeights = () => {
    const next: Record<string, string> = {};
    projects.forEach(p => {
      next[p.id] = approvedHoursByProject[p.id] ? String(approvedHoursByProject[p.id]) : '';
    });
    setAMethod('hours');
    setAWeights(next);
  };

  const handleSaveAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const cat = categories.find(c => c.id === aCategoryId);
    if (!cat) {
      showToast('error', 'Select a valid category.');
      return;
    }
    const targets = projects.map(p => ({
      projectId: p.id,
      projectName: p.name,
      percentage: aMethod === 'percentage' ? Number(aWeights[p.id] || 0) : undefined,
      hours: aMethod === 'hours' ? Number(aWeights[p.id] || 0) : undefined,
    }));
    const res = buildSharedCostAllocations({
      date: aDate,
      description: aDescription.trim() || `${cat.name} shared allocation`,
      category: cat,
      supplierName: aSupplierName.trim() || undefined,
      reference: aReference.trim() || `ALLOC-${aDate}`,
      totalAmountQAR: Number(aTotalAmount),
      method: aMethod,
      targets,
      paidStatus: aPaidStatus,
      actorName,
    });
    if (res.error) {
      showToast('error', res.error);
      return;
    }
    setBusy(true);
    try {
      await saveProjectCostsBatch(res.records);
      showToast('success', `Allocated shared cost across ${res.records.length} projects.`);
      setShowAllocModal(false);
    } catch (err: any) {
      showToast('error', err?.message || 'Not synced — allocation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    const id = cEditId || `cat_${cName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString(36).slice(-3)}`;
    const existing = categories.find(c => c.id === cEditId);
    const rec: ProjectCostCategoryRecord = {
      id,
      code: (cCode.trim() || cName.slice(0, 3)).toUpperCase(),
      name: cName.trim(),
      isOverhead: cIsOverhead,
      isDefault: existing?.isDefault ?? false,
      isActive: cIsActive,
      sortOrder: existing?.sortOrder ?? categories.length + 1,
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
    };
    setBusy(true);
    try {
      await saveProjectCostCategory(rec);
      showToast('success', 'Cost category saved to cloud.');
      setCEditId(null);
      setCCode('');
      setCName('');
      setCIsOverhead(false);
      setCIsActive(true);
    } catch (err: any) {
      showToast('error', err?.message || 'Not synced — category save failed.');
    } finally {
      setBusy(false);
    }
  };

  const allocWeightSum = useMemo(
    () =>
      roundQAR(
        projects.reduce((s, p) => s + Number(aWeights[p.id] || 0), 0)
      ),
    [projects, aWeights]
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Project Cost Register</h1>
          <p className="text-sm text-slate-600 mt-1">
            Track direct and overhead costs per project and site (QAR, Asia/Qatar). PO, AP bill, and payment are counted once.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setShowSyncModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
          >
            <RefreshCw className="w-4 h-4" /> Auto-Sync Sources
          </button>
          <button
            onClick={handleOpenAlloc}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 text-white text-sm font-medium hover:bg-slate-900"
          >
            <SplitSquareVertical className="w-4 h-4" /> Allocate Shared Cost
          </button>
          <button
            onClick={() => setShowCategoryModal(true)}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
          >
            <Layers className="w-4 h-4" /> Categories
          </button>
          <button
            onClick={openNewManual}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
          >
            <Plus className="w-4 h-4" /> Manual Cost
          </button>
        </div>
      </div>

      {/* Sync/Toast Banners */}
      {syncError && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{syncError}</span>
        </div>
      )}
      {notice && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm border ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Total Project Costs</div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">{formatQAR(kpis.total)}</div>
          <div className="text-xs text-slate-500 mt-0.5">{monthCosts.length} entries</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Direct Costs</div>
          <div className="text-xl font-bold text-blue-700 mt-1 tabular-nums">{formatQAR(kpis.direct)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Allocated Overhead</div>
          <div className="text-xl font-bold text-violet-700 mt-1 tabular-nums">{formatQAR(kpis.overhead)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Paid</div>
          <div className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">{formatQAR(kpis.paid)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Unpaid / Partial</div>
          <div className="text-xl font-bold text-rose-700 mt-1 tabular-nums">{formatQAR(kpis.unpaid)}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-6 gap-3">
        <input
          type="month"
          value={month}
          onChange={e => setMonth(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
        />
        <select
          value={projectFilter}
          onChange={e => setProjectFilter(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
        >
          <option value="ALL">All Projects</option>
          {projects.map(p => (
            <option key={p.id} value={p.id}>
              {p.code} — {p.name}
            </option>
          ))}
          <option value="unassigned">Unassigned / Overhead</option>
        </select>
        <select
          value={categoryFilter}
          onChange={e => setCategoryFilter(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
        >
          <option value="ALL">All Categories</option>
          {categories.map(c => (
            <option key={c.id} value={c.id}>
              {c.name} {c.isOverhead ? '(Overhead)' : ''}
            </option>
          ))}
        </select>
        <select
          value={sourceFilter}
          onChange={e => setSourceFilter(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
        >
          <option value="ALL">All Sources</option>
          {(Object.keys(SOURCE_LABELS) as ProjectCostSourceType[]).map(k => (
            <option key={k} value={k}>{SOURCE_LABELS[k]}</option>
          ))}
        </select>
        <select
          value={paidFilter}
          onChange={e => setPaidFilter(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
        >
          <option value="ALL">All Paid Status</option>
          <option value="Paid">Paid</option>
          <option value="Partially Paid">Partially Paid</option>
          <option value="Unpaid">Unpaid</option>
        </select>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search description, ref..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-900 text-white text-xs uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Project / Site</th>
                <th className="px-4 py-3 text-left">Category</th>
                <th className="px-4 py-3 text-left">Description</th>
                <th className="px-4 py-3 text-left">Supplier</th>
                <th className="px-4 py-3 text-left">Source / Ref</th>
                <th className="px-4 py-3 text-right">Amount (QAR)</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {monthCosts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-slate-500">
                    No project costs recorded for {month}. Click <strong>Auto-Sync Sources</strong> or <strong>Manual Cost</strong> to add entries.
                  </td>
                </tr>
              ) : (
                monthCosts.map(rec => (
                  <tr key={rec.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">{rec.date}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{rec.projectName}</div>
                      {rec.siteName && <div className="text-xs text-slate-500">{rec.siteName}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-800">{rec.categoryName}</div>
                      <div className="text-[11px] text-slate-500">{rec.isOverhead ? 'Overhead' : 'Direct'}</div>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <div className="text-slate-800 break-words">{rec.description}</div>
                      {rec.attachmentName && (
                        <div className="text-xs text-indigo-600 mt-0.5">Attachment: {rec.attachmentName}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{rec.supplierName || '—'}</td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-medium text-slate-700">{SOURCE_LABELS[rec.sourceType]}</div>
                      <div className="text-xs text-slate-500 font-mono">{rec.reference}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatQAR(rec.amountQAR)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${PAID_STYLES[rec.paidStatus]}`}>
                        {rec.paidStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => openEditCost(rec)}
                        className="text-xs font-medium text-indigo-600 hover:underline mr-3"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDeleteCost(rec)}
                        disabled={busy}
                        className="text-rose-600 hover:text-rose-800"
                        title="Delete cost entry"
                      >
                        <Trash2 className="w-4 h-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Auto-Sync Preview Modal */}
      {showSyncModal && syncPreview && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Auto-Sync Project Costs — {month}</h2>
                <p className="text-xs text-slate-600">
                  Pulls Payroll (split by approved hours), AP Bills / unbilled POs (counted once), Petty Cash, Fleet, and Asset charges.
                </p>
              </div>
              <button onClick={() => setShowSyncModal(false)} className="p-1 text-slate-500 hover:text-slate-900">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-2">
                  New Cost Entries to Sync ({syncPreview.candidates.length}) —{' '}
                  {formatQAR(syncPreview.candidates.reduce((s, c) => s + c.amountQAR, 0))}
                </h3>
                {syncPreview.candidates.length === 0 ? (
                  <div className="text-sm text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-4">
                    All eligible source documents for {month} are already synced.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700">
                        <tr>
                          <th className="px-3 py-2 text-left">Source</th>
                          <th className="px-3 py-2 text-left">Project</th>
                          <th className="px-3 py-2 text-left">Category</th>
                          <th className="px-3 py-2 text-left">Description</th>
                          <th className="px-3 py-2 text-left">Ref</th>
                          <th className="px-3 py-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {syncPreview.candidates.map(c => (
                          <tr key={c.id}>
                            <td className="px-3 py-2 font-medium">{SOURCE_LABELS[c.sourceType]}</td>
                            <td className="px-3 py-2">{c.projectName}</td>
                            <td className="px-3 py-2">{c.categoryName}</td>
                            <td className="px-3 py-2 max-w-xs break-words">{c.description}</td>
                            <td className="px-3 py-2 font-mono">{c.reference}</td>
                            <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatQAR(c.amountQAR)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {syncPreview.skippedDuplicates.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-amber-800 mb-2">
                    Skipped / Single-Counting Protection ({syncPreview.skippedDuplicates.length})
                  </h3>
                  <div className="border border-amber-200 bg-amber-50/40 rounded-lg overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-amber-100/70 text-amber-900">
                        <tr>
                          <th className="px-3 py-2 text-left">Source</th>
                          <th className="px-3 py-2 text-left">Reference</th>
                          <th className="px-3 py-2 text-left">Reason</th>
                          <th className="px-3 py-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-100">
                        {syncPreview.skippedDuplicates.map((s, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2 uppercase">{s.sourceType}</td>
                            <td className="px-3 py-2 font-mono">{s.reference}</td>
                            <td className="px-3 py-2">{s.reason}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{formatQAR(s.amountQAR)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2">
              <button onClick={() => setShowSyncModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">
                Cancel
              </button>
              <button
                disabled={busy || syncPreview.candidates.length === 0}
                onClick={handleCommitAutoSync}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
              >
                {busy ? 'Syncing...' : `Sync ${syncPreview.candidates.length} Entries to Cloud`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual / Edit Cost Modal */}
      {showManualModal && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveManual} className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">{editingCost ? 'Edit Project Cost' : 'Add Manual Project Cost'}</h2>
              <button type="button" onClick={() => setShowManualModal(false)} className="p-1 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                  <input type="date" required value={mDate} onChange={e => setMDate(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Paid Status</label>
                  <select value={mPaidStatus} onChange={e => setMPaidStatus(e.target.value as ProjectCostPaidStatus)} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    <option value="Unpaid">Unpaid</option>
                    <option value="Partially Paid">Partially Paid</option>
                    <option value="Paid">Paid</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Project</label>
                  <select required value={mProjectId} onChange={e => setMProjectId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    <option value="">Select project...</option>
                    {projects.map(p => (
                      <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Site (optional)</label>
                  <input type="text" value={mSiteName} onChange={e => setMSiteName(e.target.value)} placeholder="e.g. Ras Laffan Gate 3" className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select required value={mCategoryId} onChange={e => setMCategoryId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    {categories.filter(c => c.isActive || c.id === mCategoryId).map(c => (
                      <option key={c.id} value={c.id}>{c.name} {c.isOverhead ? '(Overhead)' : '(Direct)'}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Amount (QAR)</label>
                  <input type="number" step="0.01" min="0.01" required value={mAmount} onChange={e => setMAmount(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg tabular-nums" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <input type="text" required value={mDescription} onChange={e => setMDescription(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Supplier (Vendor Directory)</label>
                  <select value={mSupplierId} onChange={e => setMSupplierId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    <option value="">None / Free text</option>
                    {vendors.map(v => (
                      <option key={v.id} value={v.id}>{v.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Reference / Invoice No</label>
                  <input type="text" value={mReference} onChange={e => setMReference(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              {!mSupplierId && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Supplier Name (if not in Vendor Directory)</label>
                  <input type="text" value={mSupplierName} onChange={e => setMSupplierName(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Attachment (receipt / invoice, max 1.5 MB)</label>
                <label className="inline-flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50 text-xs">
                  <Upload className="w-4 h-4" />
                  <span>{mAttachmentName || 'Upload attachment'}</span>
                  <input type="file" accept="application/pdf,image/*" onChange={handleAttachmentUpload} className="hidden" />
                </label>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <textarea rows={2} value={mNotes} onChange={e => setMNotes(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setShowManualModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">Cancel</button>
              <button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-50">
                {busy ? 'Saving...' : 'Save to Cloud'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Shared Cost Allocation Modal */}
      {showAllocModal && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveAllocation} className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Allocate Shared Cost Across Projects</h2>
                <p className="text-xs text-slate-600">Split by percentage (must equal 100.00%) or by approved timesheet hours.</p>
              </div>
              <button type="button" onClick={() => setShowAllocModal(false)} className="p-1 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                  <input type="date" required value={aDate} onChange={e => setADate(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Total Shared Amount (QAR)</label>
                  <input type="number" step="0.01" min="0.01" required value={aTotalAmount} onChange={e => setATotalAmount(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg tabular-nums" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select value={aCategoryId} onChange={e => setACategoryId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    {categories.filter(c => c.isActive).map(c => (
                      <option key={c.id} value={c.id}>{c.name} {c.isOverhead ? '(Overhead)' : '(Direct)'}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Paid Status</label>
                  <select value={aPaidStatus} onChange={e => setAPaidStatus(e.target.value as ProjectCostPaidStatus)} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    <option value="Paid">Paid</option>
                    <option value="Unpaid">Unpaid</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <input type="text" required value={aDescription} onChange={e => setADescription(e.target.value)} placeholder="e.g. Camp accommodation rent, HQ admin overhead" className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Supplier</label>
                  <input type="text" value={aSupplierName} onChange={e => setASupplierName(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Reference</label>
                  <input type="text" value={aReference} onChange={e => setAReference(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="flex items-center justify-between pt-2">
                <div className="flex gap-2">
                  <button type="button" onClick={() => setAMethod('percentage')} className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${aMethod === 'percentage' ? 'bg-slate-900 text-white border-slate-900' : 'border-slate-300 text-slate-700'}`}>
                    By Percentage (%)
                  </button>
                  <button type="button" onClick={() => setAMethod('hours')} className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${aMethod === 'hours' ? 'bg-slate-900 text-white border-slate-900' : 'border-slate-300 text-slate-700'}`}>
                    By Approved Hours
                  </button>
                </div>
                <button type="button" onClick={handleApplyHoursToWeights} className="text-xs font-medium text-indigo-600 hover:underline">
                  Auto-fill {month} Approved Hours
                </button>
              </div>
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {projects.map(p => (
                  <div key={p.id} className="flex items-center justify-between px-3 py-2 gap-3">
                    <div>
                      <div className="text-sm font-medium text-slate-900">{p.code} — {p.name}</div>
                      <div className="text-xs text-slate-500">Approved hrs ({month}): {(approvedHoursByProject[p.id] || 0).toFixed(2)}</div>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={aWeights[p.id] || ''}
                      onChange={e => setAWeights(prev => ({ ...prev, [p.id]: e.target.value }))}
                      placeholder={aMethod === 'percentage' ? '0.00 %' : '0.00 hrs'}
                      className="w-28 px-2 py-1.5 border border-slate-300 rounded-lg text-right tabular-nums"
                    />
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-xs font-semibold text-slate-700">
                <span>Total {aMethod === 'percentage' ? 'Percentage' : 'Hours'} Entered:</span>
                <span className={aMethod === 'percentage' && Math.abs(allocWeightSum - 100) > 0.01 ? 'text-rose-600' : 'text-emerald-700'}>
                  {allocWeightSum.toFixed(2)} {aMethod === 'percentage' ? '%' : 'hrs'}
                </span>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAllocModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">Cancel</button>
              <button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50">
                {busy ? 'Allocating...' : 'Create Allocated Entries'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manage Categories Modal */}
      {showCategoryModal && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">Editable Cost Categories</h2>
              <button onClick={() => setShowCategoryModal(false)} className="p-1 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4">
              <form onSubmit={handleSaveCategory} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div className="md:col-span-2">
                  <label className="block text-xs text-slate-600 mb-1">Code</label>
                  <input type="text" maxLength={6} value={cCode} onChange={e => setCCode(e.target.value)} placeholder="CAT" className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-sm uppercase" />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-xs text-slate-600 mb-1">Name</label>
                  <input type="text" required value={cName} onChange={e => setCName(e.target.value)} placeholder="Category name" className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-sm" />
                </div>
                <div className="md:col-span-3 flex items-center gap-3 pb-2 text-xs">
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={cIsOverhead} onChange={e => setCIsOverhead(e.target.checked)} /> Overhead
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={cIsActive} onChange={e => setCIsActive(e.target.checked)} /> Active
                  </label>
                </div>
                <div className="md:col-span-3 flex gap-1">
                  <button disabled={busy} type="submit" className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium">
                    <FolderPlus className="w-3.5 h-3.5" /> {cEditId ? 'Update' : 'Add'}
                  </button>
                  {cEditId && (
                    <button type="button" onClick={() => { setCEditId(null); setCCode(''); setCName(''); setCIsOverhead(false); setCIsActive(true); }} className="px-2 py-1.5 rounded-lg border text-xs">
                      Clear
                    </button>
                  )}
                </div>
              </form>
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                {categories.map(cat => (
                  <div key={cat.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                    <div>
                      <span className="font-mono text-xs text-slate-500 mr-2">{cat.code}</span>
                      <span className={`font-medium ${cat.isActive ? 'text-slate-900' : 'text-slate-400 line-through'}`}>{cat.name}</span>
                      <span className="ml-2 text-xs text-slate-500">({cat.isOverhead ? 'Overhead' : 'Direct'})</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => {
                          setCEditId(cat.id);
                          setCCode(cat.code);
                          setCName(cat.name);
                          setCIsOverhead(cat.isOverhead);
                          setCIsActive(cat.isActive);
                        }}
                        className="text-xs font-medium text-indigo-600 hover:underline"
                      >
                        Edit
                      </button>
                      {!cat.isDefault && (
                        <button
                          onClick={async () => {
                            try {
                              await deleteProjectCostCategory(cat.id);
                              showToast('success', 'Category deleted.');
                            } catch (err: any) {
                              showToast('error', err?.message || 'Not synced — delete failed.');
                            }
                          }}
                          className="text-rose-600 hover:text-rose-800"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
