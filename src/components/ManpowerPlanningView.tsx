import React, { useEffect, useMemo, useRef, useState } from 'react';
import ExcelJS from 'exceljs';
import {
  AlertCircle,
  Briefcase,
  Calendar,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  Filter,
  Lock,
  Plus,
  Save,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { CompanyProject, ManpowerPlanStatus } from '../types';
import { formatQAR, getQatarTodayISO, sanitizeCsvCell } from '../utils/qatarDateMoney';
import {
  computeLiveProjectDesignationMap,
  doesEmployeeMatchProject,
  extractDesignationTitle,
  formatMonthKeyLabel,
  getMonthKeyNow,
  getPreviousMonthKey,
  isEmployeeActiveInMonth,
  isValidMonthKey,
  resolveEffectiveProjectForPlanningMonth,
} from '../services/reports/manpowerVarianceService';

interface ValidatedImportRow {
  rowNumber: number;
  projectCodeRaw: string;
  matchedProject?: CompanyProject;
  monthKey: string;
  roleOrDesignation: string;
  category: string;
  requiredHeadcount: number;
  monthlyCostPerHeadQAR: number;
  notes: string;
  errors: string[];
  isValid: boolean;
}

interface EditableTableRow {
  rowKey: string;
  isLiveBaseline: boolean;
  savedId?: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  division: string;
  monthKey: string;
  roleOrDesignation: string;
  category: string;
  currentHeadcount: number;
  requiredHeadcount: number;
  monthlyCostPerHeadQAR: number;
  totalBudgetedCostQAR: number;
  notes: string;
  status: ManpowerPlanStatus | 'Live Baseline';
  locked: boolean;
}

interface ProjectTableGroup {
  project: CompanyProject;
  locked: boolean;
  lockRecord: { lockedBy: string; lockedAt: string } | null;
  rows: EditableTableRow[];
  totalRequired: number;
  totalCurrent: number;
  totalVariance: number;
  totalBudgetQAR: number;
  liveBaselineCount: number;
}

interface ProjectModalRoleRow {
  localId: string;
  savedPlanId?: string;
  designation: string;
  category: string;
  requiredHeadcount: string;
  monthlyCostPerHeadQAR: string;
}

interface InlineDraftAddState {
  designation: string;
  category: string;
  requiredHeadcount: string;
  monthlyCostPerHeadQAR: string;
}

const DEFAULT_CATEGORIES = [
  'Site Operations',
  'Engineering & Technical',
  'Supervisory',
  'Administration',
  'HSE & Quality',
  'Logistics & Fleet',
];

function formatVarianceBadge(variance: number) {
  if (variance < 0) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-bold tabular-nums bg-rose-500/15 text-rose-300 border border-rose-500/30">
        {variance} (Short)
      </span>
    );
  }
  if (variance > 0) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-bold tabular-nums bg-sky-500/15 text-sky-300 border border-sky-500/30">
        +{variance} (Surplus)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-bold tabular-nums bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
      0 (Balanced)
    </span>
  );
}

interface InlineNumericCellProps {
  value: number;
  disabled?: boolean;
  step?: string;
  ariaLabel: string;
  accentClass?: string;
  onCommit: (nextVal: number) => void;
}

const InlineNumericCell: React.FC<InlineNumericCellProps> = ({
  value,
  disabled,
  step = '1',
  ariaLabel,
  accentClass = 'text-white',
  onCommit,
}) => {
  const [draft, setDraft] = useState<string>(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commit = () => {
    const parsed = Number(draft);
    const clean =
      Number.isFinite(parsed) && parsed >= 0
        ? step === '1'
          ? Math.round(parsed)
          : Math.round(parsed * 100) / 100
        : value;
    setDraft(String(clean));
    if (clean !== value) {
      onCommit(clean);
    }
  };

  return (
    <input
      type="number"
      min="0"
      step={step}
      disabled={disabled}
      aria-label={ariaLabel}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={e => setDraft(e.target.value)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(String(value));
          setFocused(false);
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={`w-24 bg-slate-950/90 border border-slate-700 hover:border-cyan-500/50 focus:border-cyan-400 rounded-lg px-2.5 py-1 text-right font-mono font-bold tabular-nums text-xs focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${accentClass}`}
    />
  );
};

interface InlineTextCellProps {
  value: string;
  disabled?: boolean;
  listId?: string;
  placeholder?: string;
  ariaLabel: string;
  onCommit: (nextVal: string) => void;
}

const InlineTextCell: React.FC<InlineTextCellProps> = ({
  value,
  disabled,
  listId,
  placeholder,
  ariaLabel,
  onCommit,
}) => {
  const [draft, setDraft] = useState<string>(value);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(value);
    }
  }, [value, focused]);

  const commit = () => {
    const clean = draft.trim();
    if (!clean) {
      setDraft(value);
      return;
    }
    setDraft(clean);
    if (clean !== value) {
      onCommit(clean);
    }
  };

  return (
    <input
      type="text"
      list={listId}
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={e => setDraft(e.target.value)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(value);
          setFocused(false);
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className="w-full min-w-[180px] bg-slate-950/90 border border-slate-700/80 hover:border-cyan-500/50 focus:border-cyan-400 rounded-lg px-2.5 py-1 font-semibold text-slate-100 text-xs focus:outline-none disabled:opacity-70 disabled:border-transparent disabled:bg-transparent disabled:px-0"
    />
  );
};

export const ManpowerPlanningView: React.FC = () => {
  const {
    projects = [],
    addProject,
    updateProject,
    employees = [],
    employeeHistory = [],
    employeeChangeLogs = [],
    payrollAdjustments = {},
    designations = [],
    addDesignation,
    employeeCategories = [],
    manpowerPlans = [],
    manpowerPeriodLocks = [],
    isManpowerPeriodLocked,
    addManpowerPlan,
    updateManpowerPlan,
    deleteManpowerPlan,
    bulkImportManpowerPlans,
    copyPreviousMonthManpowerPlans,
    submitManpowerPlans,
    approveManpowerPlans,
    toggleManpowerPeriodLock,
    currentRole,
    currentUser,
    canViewSalary,
    canUserEditModule,
  } = useHR();

  const canEdit = canUserEditModule('manpower-planning', currentUser, currentRole);
  const canApproveAndLock =
    currentRole === 'Super Admin' ||
    currentRole === 'Admin' ||
    currentRole === 'General Manager' ||
    currentRole === 'HR Admin';
  const canUnlockPeriod =
    currentRole === 'Super Admin' ||
    currentRole === 'Admin' ||
    currentRole === 'HR Admin';
  const canSeeFinancials = canViewSalary(currentRole, currentUser);

  // Filters
  const [selectedProjectId, setSelectedProjectId] = useState<string>('ALL');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getMonthKeyNow());
  const [statusFilter, setStatusFilter] = useState<'All' | 'Live Baseline' | ManpowerPlanStatus>('All');
  const [searchTerm, setSearchTerm] = useState('');

  // Selection for batch approval / submission
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);

  // Per-project inline "+ Add Designation (Custom)" composer state
  const [inlineAddByProject, setInlineAddByProject] = useState<Record<string, InlineDraftAddState>>({});

  // Feedback banner
  const [banner, setBanner] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Project Create / Edit Modal + Embedded Custom Designation Table
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<CompanyProject | null>(null);
  const [projCode, setProjCode] = useState('');
  const [projName, setProjName] = useState('');
  const [projDivision, setProjDivision] = useState('Civil & Infrastructure');
  const [projClient, setProjClient] = useState('');
  const [projLocation, setProjLocation] = useState('Doha, Qatar');
  const [projStartDate, setProjStartDate] = useState(() => getQatarTodayISO());
  const [projEndDate, setProjEndDate] = useState('');
  const [projStatus, setProjStatus] = useState<CompanyProject['status']>('Active');
  const [projBudgetQAR, setProjBudgetQAR] = useState('');
  const [projPlanMonth, setProjPlanMonth] = useState(() => getMonthKeyNow());
  const [projPlanSaveStatus, setProjPlanSaveStatus] = useState<ManpowerPlanStatus>('Draft');
  const [projRoleRows, setProjRoleRows] = useState<ProjectModalRoleRow[]>([]);

  // Import Preview Modal
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importPreviewRows, setImportPreviewRows] = useState<ValidatedImportRow[]>([]);
  const [isParsingImport, setIsParsingImport] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedProjectObj = useMemo(
    () => (selectedProjectId === 'ALL' ? null : projects.find(p => p.id === selectedProjectId) || null),
    [projects, selectedProjectId]
  );

  const selectedPeriodLockRecord = useMemo(() => {
    if (!selectedProjectObj || !isValidMonthKey(selectedMonth)) return null;
    return (
      manpowerPeriodLocks.find(
        lk => lk.projectId === selectedProjectObj.id && lk.monthKey === selectedMonth && lk.locked
      ) || null
    );
  }, [manpowerPeriodLocks, selectedProjectObj, selectedMonth]);

  const roleSuggestions = useMemo(() => {
    const set = new Set<string>();
    designations.forEach(d => {
      if (d?.title) set.add(d.title);
    });
    employees.forEach(emp => {
      const desig =
        typeof emp.designation === 'object' && emp.designation !== null
          ? (emp.designation as any).title || (emp.designation as any).name
          : emp.designation;
      if (desig) set.add(String(desig).trim());
    });
    manpowerPlans.forEach(pl => {
      if (pl?.roleOrDesignation) set.add(pl.roleOrDesignation);
    });
    [
      'Project Manager',
      'Project Engineer',
      'Site Supervisor',
      'Safety Officer',
      'Foreman',
      'Mason',
      'Steel Fixer',
      'Electrician',
      'Plumber',
      'Helper / Labour',
    ].forEach(r => set.add(r));
    return Array.from(set).filter(Boolean).sort();
  }, [designations, employees, manpowerPlans]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>([...DEFAULT_CATEGORIES, ...employeeCategories]);
    return Array.from(set).filter(Boolean);
  }, [employeeCategories]);

  // Live current designation-wise headcount per existing project for selectedMonth
  const liveDesignationMap = useMemo(
    () =>
      computeLiveProjectDesignationMap({
        monthKey: selectedMonth,
        projects,
        employees,
        employeeHistory,
        employeeChangeLogs,
        payrollAdjustments,
      }),
    [selectedMonth, projects, employees, employeeHistory, employeeChangeLogs, payrollAdjustments]
  );

  // Build one table group per project
  const projectGroups = useMemo<ProjectTableGroup[]>(() => {
    const q = searchTerm.trim().toLowerCase();
    const targetProjects =
      selectedProjectId === 'ALL'
        ? projects
        : projects.filter(p => p.id === selectedProjectId);

    const groups: ProjectTableGroup[] = [];

    for (const proj of targetProjects) {
      const liveBuckets = liveDesignationMap.get(proj.id) || [];
      const liveByRole = new Map<string, { currentCount: number; avgMonthlyCostQAR: number; category: string }>();
      liveBuckets.forEach(b => {
        const rk = b.roleOrDesignation.trim().replace(/\s+/g, ' ').toLowerCase();
        liveByRole.set(rk, {
          currentCount: b.currentCount,
          avgMonthlyCostQAR: b.avgMonthlyCostQAR,
          category: b.category,
        });
      });

      const savedForProjMonth = manpowerPlans.filter(
        pl =>
          pl.monthKey === selectedMonth &&
          (pl.projectId === proj.id ||
            (pl.projectCode && pl.projectCode.trim().toLowerCase() === proj.code.trim().toLowerCase()))
      );

      const locked = isManpowerPeriodLocked(proj.id, selectedMonth);
      const lockRec =
        manpowerPeriodLocks.find(
          lk => lk.projectId === proj.id && lk.monthKey === selectedMonth && lk.locked
        ) || null;

      const allProjRows: EditableTableRow[] = [];
      const seenRoleKeys = new Set<string>();

      for (const pl of savedForProjMonth) {
        const rk = pl.roleOrDesignation.trim().replace(/\s+/g, ' ').toLowerCase();
        seenRoleKeys.add(rk);
        const liveMatch = liveByRole.get(rk);
        allProjRows.push({
          rowKey: pl.id,
          isLiveBaseline: false,
          savedId: pl.id,
          projectId: proj.id,
          projectCode: proj.code,
          projectName: proj.name,
          division: proj.division || pl.division || 'General Operations',
          monthKey: pl.monthKey,
          roleOrDesignation: pl.roleOrDesignation,
          category: pl.category || liveMatch?.category || 'Site Operations',
          currentHeadcount: liveMatch?.currentCount || 0,
          requiredHeadcount: pl.requiredHeadcount,
          monthlyCostPerHeadQAR: pl.monthlyCostPerHeadQAR || 0,
          totalBudgetedCostQAR:
            Number(pl.totalBudgetedCostQAR || 0) > 0
              ? Number(pl.totalBudgetedCostQAR)
              : Math.round(pl.requiredHeadcount * (pl.monthlyCostPerHeadQAR || 0) * 100) / 100,
          notes: pl.notes || '',
          status: pl.status,
          locked,
        });
      }

      // Auto-populate live existing project crew counts by designation
      for (const bucket of liveBuckets) {
        const rk = bucket.roleOrDesignation.trim().replace(/\s+/g, ' ').toLowerCase();
        if (seenRoleKeys.has(rk)) continue;
        allProjRows.push({
          rowKey: `baseline__${proj.id}__${rk}`,
          isLiveBaseline: true,
          projectId: proj.id,
          projectCode: proj.code,
          projectName: proj.name,
          division: proj.division || 'General Operations',
          monthKey: selectedMonth,
          roleOrDesignation: bucket.roleOrDesignation,
          category: bucket.category || 'Site Operations',
          currentHeadcount: bucket.currentCount,
          requiredHeadcount: bucket.currentCount,
          monthlyCostPerHeadQAR: canSeeFinancials ? bucket.avgMonthlyCostQAR : 0,
          totalBudgetedCostQAR: canSeeFinancials
            ? Math.round(bucket.currentCount * bucket.avgMonthlyCostQAR * 100) / 100
            : 0,
          notes: 'Auto-populated from current project manpower',
          status: 'Live Baseline',
          locked,
        });
      }

      allProjRows.sort((a, b) => a.roleOrDesignation.localeCompare(b.roleOrDesignation));

      const projectMatchesSearch =
        !q ||
        `${proj.code} ${proj.name} ${proj.division || ''}`.toLowerCase().includes(q);

      const visibleRows = allProjRows.filter(r => {
        if (statusFilter !== 'All' && r.status !== statusFilter) return false;
        if (q && !projectMatchesSearch) {
          const hay = `${r.roleOrDesignation} ${r.category} ${r.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      // Keep project card visible when All statuses is selected (even for newly added empty projects),
      // unless search term excluded both the project header and all rows, or a status filter produced 0 rows.
      if (statusFilter !== 'All' && visibleRows.length === 0) continue;
      if (q && !projectMatchesSearch && visibleRows.length === 0) continue;

      const totalRequired = visibleRows.reduce((s, r) => s + r.requiredHeadcount, 0);
      const totalCurrent = visibleRows.reduce((s, r) => s + r.currentHeadcount, 0);
      const totalBudgetQAR = visibleRows.reduce((s, r) => s + r.totalBudgetedCostQAR, 0);
      const liveBaselineCount = visibleRows.filter(r => r.isLiveBaseline && !r.locked).length;

      groups.push({
        project: proj,
        locked,
        lockRecord: lockRec ? { lockedBy: lockRec.lockedBy, lockedAt: lockRec.lockedAt } : null,
        rows: visibleRows,
        totalRequired,
        totalCurrent,
        totalVariance: totalCurrent - totalRequired,
        totalBudgetQAR,
        liveBaselineCount,
      });
    }

    return groups;
  }, [
    selectedProjectId,
    projects,
    liveDesignationMap,
    manpowerPlans,
    selectedMonth,
    manpowerPeriodLocks,
    isManpowerPeriodLocked,
    canSeeFinancials,
    statusFilter,
    searchTerm,
  ]);

  const allVisibleRows = useMemo(
    () => projectGroups.flatMap(g => g.rows),
    [projectGroups]
  );

  // Period KPI totals
  const periodStats = useMemo(() => {
    const savedRows = allVisibleRows.filter(r => !r.isLiveBaseline);
    const approvedHC = savedRows
      .filter(r => r.status === 'Approved')
      .reduce((s, r) => s + r.requiredHeadcount, 0);
    const submittedHC = savedRows
      .filter(r => r.status === 'Submitted')
      .reduce((s, r) => s + r.requiredHeadcount, 0);
    const draftHC = savedRows
      .filter(r => r.status === 'Draft')
      .reduce((s, r) => s + r.requiredHeadcount, 0);
    const currentDeployedHC = allVisibleRows.reduce((s, r) => s + r.currentHeadcount, 0);
    const approvedBudgetQAR = savedRows
      .filter(r => r.status === 'Approved')
      .reduce((s, r) => s + Number(r.totalBudgetedCostQAR || 0), 0);

    return {
      activeProjects: projects.filter(p => p.status === 'Active').length,
      totalProjects: projects.length,
      currentDeployedHC,
      approvedHC,
      submittedHC,
      draftHC,
      approvedBudgetQAR,
    };
  }, [allVisibleRows, projects]);

  const liveBaselineRowsCount = useMemo(
    () => allVisibleRows.filter(r => r.isLiveBaseline && !r.locked).length,
    [allVisibleRows]
  );

  const showNotice = (type: 'success' | 'error' | 'info', message: string) => {
    setBanner({ type, message });
  };

  // --- Compute live Current Count for any (project, designation) ---
  const resolveProjectDesignationCurrentCount = (
    proj: CompanyProject,
    designationRaw: string,
    monthKey: string
  ): number => {
    const dKey = designationRaw.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!dKey || (!proj.code && !proj.name)) return 0;

    let count = 0;
    for (const emp of employees) {
      if (!isEmployeeActiveInMonth(emp, monthKey)) continue;
      const effProj = resolveEffectiveProjectForPlanningMonth(
        emp,
        monthKey,
        projects,
        employeeHistory,
        employeeChangeLogs
      );
      if (!doesEmployeeMatchProject(effProj, proj)) continue;
      const empDesig = extractDesignationTitle(emp.designation).replace(/\s+/g, ' ').toLowerCase();
      if (empDesig === dKey) {
        count += 1;
      }
    }
    return count;
  };

  // --- Inline Table Edit Handler ---
  const handleInlineUpdateRow = (
    row: EditableTableRow,
    patch: {
      roleOrDesignation?: string;
      category?: string;
      requiredHeadcount?: number;
      monthlyCostPerHeadQAR?: number;
    }
  ) => {
    if (!canEdit) return;
    if (row.locked) {
      showNotice('error', `Period ${row.monthKey} for ${row.projectCode} is locked.`);
      return;
    }

    const nextRole =
      patch.roleOrDesignation !== undefined ? patch.roleOrDesignation.trim() : row.roleOrDesignation;
    if (!nextRole) {
      showNotice('error', 'Designation cannot be empty.');
      return;
    }
    const nextCategory = patch.category !== undefined ? patch.category : row.category;
    const nextReq =
      patch.requiredHeadcount !== undefined ? patch.requiredHeadcount : row.requiredHeadcount;
    const nextRate =
      patch.monthlyCostPerHeadQAR !== undefined
        ? patch.monthlyCostPerHeadQAR
        : row.monthlyCostPerHeadQAR;

    if (row.isLiveBaseline || !row.savedId) {
      const res = addManpowerPlan({
        projectId: row.projectId,
        monthKey: row.monthKey,
        roleOrDesignation: nextRole,
        category: nextCategory,
        requiredHeadcount: nextReq,
        monthlyCostPerHeadQAR: canSeeFinancials ? nextRate : 0,
        notes: 'Initialized from existing project designation table',
        status: 'Draft',
      });
      if (!res.success) {
        showNotice('error', res.message);
      } else {
        addDesignation(nextRole, row.division || 'General Operations');
        showNotice(
          'success',
          `Saved "${nextRole}" (${row.projectCode}) as Draft (Required: ${nextReq}).`
        );
      }
      return;
    }

    const res = updateManpowerPlan(row.savedId, {
      roleOrDesignation: nextRole,
      category: nextCategory,
      requiredHeadcount: nextReq,
      monthlyCostPerHeadQAR: canSeeFinancials ? nextRate : row.monthlyCostPerHeadQAR,
    });
    if (!res.success) {
      showNotice('error', res.message);
    } else if (patch.roleOrDesignation !== undefined) {
      addDesignation(nextRole, row.division || 'General Operations');
    }
  };

  // --- Per-Project Inline "+ Add Designation (Custom)" Row Handlers ---
  const openInlineAddRowForProject = (projectId: string) => {
    setInlineAddByProject(prev => ({
      ...prev,
      [projectId]: prev[projectId] || {
        designation: '',
        category: 'Site Operations',
        requiredHeadcount: '1',
        monthlyCostPerHeadQAR: '0',
      },
    }));
  };

  const closeInlineAddRowForProject = (projectId: string) => {
    setInlineAddByProject(prev => {
      const next = { ...prev };
      delete next[projectId];
      return next;
    });
  };

  const handleSaveInlineAddRow = (proj: CompanyProject) => {
    const draft = inlineAddByProject[proj.id];
    if (!draft) return;
    const desig = draft.designation.trim();
    if (!desig) {
      showNotice('error', `Enter a custom designation for ${proj.code}.`);
      return;
    }
    const reqHc = Math.max(0, Math.round(Number(draft.requiredHeadcount || 0)));
    const rate = canSeeFinancials ? Math.max(0, Number(draft.monthlyCostPerHeadQAR || 0)) : 0;

    // Prevent duplicate row for same designation & project & month
    const existsSaved = manpowerPlans.find(
      pl =>
        pl.projectId === proj.id &&
        pl.monthKey === selectedMonth &&
        pl.roleOrDesignation.trim().toLowerCase() === desig.toLowerCase()
    );
    if (existsSaved) {
      const upd = updateManpowerPlan(existsSaved.id, {
        requiredHeadcount: reqHc,
        category: draft.category,
        monthlyCostPerHeadQAR: rate,
      });
      showNotice(
        upd.success ? 'success' : 'error',
        upd.success ? `Updated "${desig}" on ${proj.code}.` : upd.message
      );
      if (upd.success) closeInlineAddRowForProject(proj.id);
      return;
    }

    const res = addManpowerPlan({
      projectId: proj.id,
      monthKey: selectedMonth,
      roleOrDesignation: desig,
      category: draft.category || 'Site Operations',
      requiredHeadcount: reqHc,
      monthlyCostPerHeadQAR: rate,
      notes: 'Added via project manpower table',
      status: 'Draft',
    });
    showNotice(
      res.success ? 'success' : 'error',
      res.success ? `Added "${desig}" to ${proj.code} as Draft.` : res.message
    );
    if (res.success) {
      addDesignation(desig, proj.division || 'General Operations');
      closeInlineAddRowForProject(proj.id);
    }
  };

  const handleSaveSingleBaseline = (row: EditableTableRow) => {
    if (!canEdit || row.locked || !row.isLiveBaseline) return;
    const res = addManpowerPlan({
      projectId: row.projectId,
      monthKey: row.monthKey,
      roleOrDesignation: row.roleOrDesignation,
      category: row.category,
      requiredHeadcount: row.requiredHeadcount,
      monthlyCostPerHeadQAR: canSeeFinancials ? row.monthlyCostPerHeadQAR : 0,
      notes: 'Synced from existing project designation manpower',
      status: 'Draft',
    });
    showNotice(
      res.success ? 'success' : 'error',
      res.success
        ? `Saved ${row.projectCode} — ${row.roleOrDesignation} (Required: ${row.requiredHeadcount}) as Draft.`
        : res.message
    );
  };

  const handleSaveProjectBaselinesAsDraft = (group: ProjectTableGroup) => {
    if (!canEdit) return;
    const baselines = group.rows.filter(r => r.isLiveBaseline && !r.locked);
    if (baselines.length === 0) {
      showNotice('info', `${group.project.code} already has all designations saved.`);
      return;
    }
    const res = bulkImportManpowerPlans(
      baselines.map(b => ({
        projectId: b.projectId,
        monthKey: b.monthKey,
        roleOrDesignation: b.roleOrDesignation,
        category: b.category,
        requiredHeadcount: b.requiredHeadcount,
        monthlyCostPerHeadQAR: canSeeFinancials ? b.monthlyCostPerHeadQAR : 0,
        notes: 'Initialized from current designation manpower count',
        status: 'Draft',
      }))
    );
    showNotice(res.success ? 'success' : 'info', res.message);
  };

  const handleSaveAllBaselinesAsDraft = () => {
    if (!canEdit) return;
    const baselines = allVisibleRows.filter(r => r.isLiveBaseline && !r.locked);
    if (baselines.length === 0) {
      showNotice('info', 'All live project designations already have saved requirement rows for this month.');
      return;
    }
    const res = bulkImportManpowerPlans(
      baselines.map(b => ({
        projectId: b.projectId,
        monthKey: b.monthKey,
        roleOrDesignation: b.roleOrDesignation,
        category: b.category,
        requiredHeadcount: b.requiredHeadcount,
        monthlyCostPerHeadQAR: canSeeFinancials ? b.monthlyCostPerHeadQAR : 0,
        notes: 'Initialized from current designation manpower count',
        status: 'Draft',
      }))
    );
    showNotice(res.success ? 'success' : 'info', res.message);
  };

  // --- Project Modal Handlers ---
  const resolveModalRowCurrentCount = (designationRaw: string): number => {
    const candidateProj: CompanyProject = editingProject
      ? {
          ...editingProject,
          code: projCode.trim() || editingProject.code,
          name: projName.trim() || editingProject.name,
        }
      : {
          id: '__draft__',
          code: projCode.trim(),
          name: projName.trim(),
          status: projStatus,
        };
    return resolveProjectDesignationCurrentCount(candidateProj, designationRaw, projPlanMonth);
  };

  const openCreateProjectModal = () => {
    setEditingProject(null);
    setProjCode('');
    setProjName('');
    setProjDivision('Civil & Infrastructure');
    setProjClient('');
    setProjLocation('Doha, Qatar');
    setProjStartDate(getQatarTodayISO());
    setProjEndDate('');
    setProjStatus('Active');
    setProjBudgetQAR('');
    setProjPlanMonth(selectedMonth || getMonthKeyNow());
    setProjPlanSaveStatus('Draft');
    setProjRoleRows([
      {
        localId: `new-role-${Date.now()}`,
        designation: '',
        category: 'Site Operations',
        requiredHeadcount: '1',
        monthlyCostPerHeadQAR: '0',
      },
    ]);
    setProjectModalOpen(true);
  };

  const openEditProjectModal = (proj: CompanyProject) => {
    setEditingProject(proj);
    setProjCode(proj.code || '');
    setProjName(proj.name || '');
    setProjDivision(proj.division || 'Civil & Infrastructure');
    setProjClient(proj.client || '');
    setProjLocation(proj.location || '');
    setProjStartDate(proj.startDate || getQatarTodayISO());
    setProjEndDate(proj.endDate || '');
    setProjStatus(proj.status || 'Active');
    setProjBudgetQAR(proj.budgetQAR ? String(proj.budgetQAR) : '');
    const mKey = selectedMonth || getMonthKeyNow();
    setProjPlanMonth(mKey);
    setProjPlanSaveStatus('Draft');

    const savedRows = manpowerPlans.filter(
      pl =>
        pl.monthKey === mKey &&
        (pl.projectId === proj.id ||
          (pl.projectCode && pl.projectCode.trim().toLowerCase() === proj.code.trim().toLowerCase()))
    );
    const liveBuckets = liveDesignationMap.get(proj.id) || [];
    const merged: ProjectModalRoleRow[] = [];
    const seen = new Set<string>();

    savedRows.forEach(pl => {
      seen.add(pl.roleOrDesignation.trim().toLowerCase());
      merged.push({
        localId: pl.id,
        savedPlanId: pl.id,
        designation: pl.roleOrDesignation,
        category: pl.category || 'Site Operations',
        requiredHeadcount: String(pl.requiredHeadcount),
        monthlyCostPerHeadQAR: String(pl.monthlyCostPerHeadQAR || 0),
      });
    });

    liveBuckets.forEach((b, idx) => {
      const k = b.roleOrDesignation.trim().toLowerCase();
      if (seen.has(k)) return;
      merged.push({
        localId: `live-${proj.id}-${idx}`,
        designation: b.roleOrDesignation,
        category: b.category || 'Site Operations',
        requiredHeadcount: String(b.currentCount),
        monthlyCostPerHeadQAR: String(canSeeFinancials ? b.avgMonthlyCostQAR : 0),
      });
    });

    if (merged.length === 0) {
      merged.push({
        localId: `edit-role-${Date.now()}`,
        designation: '',
        category: 'Site Operations',
        requiredHeadcount: '1',
        monthlyCostPerHeadQAR: '0',
      });
    }

    setProjRoleRows(merged);
    setProjectModalOpen(true);
  };

  const addModalDesignationRow = () => {
    setProjRoleRows(prev => [
      ...prev,
      {
        localId: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        designation: '',
        category: 'Site Operations',
        requiredHeadcount: '1',
        monthlyCostPerHeadQAR: '0',
      },
    ]);
  };

  const updateModalDesignationRow = (
    localId: string,
    patch: Partial<ProjectModalRoleRow>
  ) => {
    setProjRoleRows(prev =>
      prev.map(r => (r.localId === localId ? { ...r, ...patch } : r))
    );
  };

  const removeModalDesignationRow = (localId: string) => {
    setProjRoleRows(prev => prev.filter(r => r.localId !== localId));
  };

  const modalTotals = useMemo(() => {
    let required = 0;
    let current = 0;
    for (const r of projRoleRows) {
      if (!r.designation.trim()) continue;
      required += Math.max(0, Math.round(Number(r.requiredHeadcount || 0)));
      current += resolveModalRowCurrentCount(r.designation);
    }
    return {
      required,
      current,
      variance: current - required,
    };
  }, [projRoleRows, projCode, projName, projPlanMonth, employees, editingProject]);

  const handleSaveProject = (e: React.FormEvent) => {
    e.preventDefault();
    const codeClean = projCode.trim().toUpperCase();
    const nameClean = projName.trim();
    if (!codeClean || !nameClean) {
      showNotice('error', 'Project Code and Project Name are required.');
      return;
    }

    const duplicate = projects.find(
      p => p.code.trim().toUpperCase() === codeClean && p.id !== editingProject?.id
    );
    if (duplicate) {
      showNotice('error', `A project with code "${codeClean}" already exists.`);
      return;
    }

    const parsedBudget = projBudgetQAR.trim() ? Number(projBudgetQAR) : undefined;
    const todayIso = getQatarTodayISO();

    const validRoleRows = projRoleRows.filter(r => r.designation.trim() !== '');
    const seenDesig = new Set<string>();
    for (const r of validRoleRows) {
      const k = r.designation.trim().toLowerCase();
      if (seenDesig.has(k)) {
        showNotice('error', `Duplicate designation "${r.designation.trim()}" in the table. Combine into one row.`);
        return;
      }
      seenDesig.add(k);
    }

    let targetProjectId = editingProject?.id || '';
    if (editingProject) {
      updateProject(editingProject.id, {
        code: codeClean,
        name: nameClean,
        division: projDivision.trim() || 'General Operations',
        client: projClient.trim() || undefined,
        location: projLocation.trim() || undefined,
        startDate: projStartDate || editingProject.startDate,
        endDate: projEndDate || undefined,
        status: projStatus,
        budgetQAR: parsedBudget && !isNaN(parsedBudget) ? parsedBudget : editingProject.budgetQAR,
        updatedAt: todayIso,
      });
    } else {
      const created = addProject({
        code: codeClean,
        name: nameClean,
        division: projDivision.trim() || 'General Operations',
        client: projClient.trim() || 'Internal Client',
        location: projLocation.trim() || 'Doha, Qatar',
        startDate: projStartDate || todayIso,
        endDate: projEndDate || undefined,
        status: projStatus,
        budgetQAR: parsedBudget && !isNaN(parsedBudget) ? parsedBudget : undefined,
        createdAt: todayIso,
        updatedAt: todayIso,
      });
      targetProjectId = created.id;
    }

    let savedRowsCount = 0;
    const newRowsToInsert: Array<{
      projectId: string;
      monthKey: string;
      roleOrDesignation: string;
      category?: string;
      requiredHeadcount: number;
      monthlyCostPerHeadQAR: number;
      notes?: string;
      status?: ManpowerPlanStatus;
    }> = [];

    if (targetProjectId && isValidMonthKey(projPlanMonth) && !isManpowerPeriodLocked(targetProjectId, projPlanMonth)) {
      const finalStatus: ManpowerPlanStatus =
        projPlanSaveStatus === 'Approved' && !canApproveAndLock ? 'Submitted' : projPlanSaveStatus;

      for (const r of validRoleRows) {
        const reqHC = Math.max(0, Math.round(Number(r.requiredHeadcount || 0)));
        const costRate = canSeeFinancials ? Math.max(0, Number(r.monthlyCostPerHeadQAR || 0)) : 0;

        if (r.savedPlanId) {
          updateManpowerPlan(r.savedPlanId, {
            projectId: targetProjectId,
            monthKey: projPlanMonth,
            roleOrDesignation: r.designation.trim(),
            category: r.category || 'Site Operations',
            requiredHeadcount: reqHC,
            monthlyCostPerHeadQAR: costRate,
          });
          savedRowsCount += 1;
        } else {
          newRowsToInsert.push({
            projectId: targetProjectId,
            monthKey: projPlanMonth,
            roleOrDesignation: r.designation.trim(),
            category: r.category || 'Site Operations',
            requiredHeadcount: reqHC,
            monthlyCostPerHeadQAR: costRate,
            notes: editingProject ? 'Updated via Project Manpower table' : 'Added with new project',
            status: finalStatus,
          });
        }
      }

      if (newRowsToInsert.length > 0) {
        const impRes = bulkImportManpowerPlans(newRowsToInsert);
        savedRowsCount += impRes.importedCount;
      }

      const targetDiv = projDivision.trim() || 'General Operations';
      validRoleRows.forEach(r => {
        if (r.designation.trim()) {
          addDesignation(r.designation.trim(), targetDiv);
        }
      });
    }

    setSelectedMonth(projPlanMonth);
    setProjectModalOpen(false);
    showNotice(
      'success',
      `${editingProject ? 'Updated' : 'Created'} project ${codeClean} — ${nameClean}${
        savedRowsCount > 0 ? ` with ${savedRowsCount} designation requirement row(s) for ${projPlanMonth}.` : '.'
      }`
    );
  };

  // --- Copy Previous Month ---
  const handleCopyPreviousMonth = () => {
    const res = copyPreviousMonthManpowerPlans(selectedProjectId, selectedMonth);
    showNotice(res.success ? 'success' : 'error', res.message);
  };

  // --- Batch / Filtered Approval & Lock ---
  const targetRowIdsForSubmit = useMemo(() => {
    if (selectedRowIds.length > 0) return selectedRowIds;
    return allVisibleRows.filter(r => !r.isLiveBaseline && r.savedId && r.status === 'Draft').map(r => r.savedId!);
  }, [selectedRowIds, allVisibleRows]);

  const targetRowIdsForApprove = useMemo(() => {
    if (selectedRowIds.length > 0) return selectedRowIds;
    return allVisibleRows
      .filter(r => !r.isLiveBaseline && r.savedId && r.status !== 'Approved')
      .map(r => r.savedId!);
  }, [selectedRowIds, allVisibleRows]);

  const handleBatchSubmit = () => {
    const res = submitManpowerPlans(targetRowIdsForSubmit);
    if (res.success) setSelectedRowIds([]);
    showNotice(res.success ? 'success' : 'info', res.message);
  };

  const handleBatchApprove = () => {
    if (!canApproveAndLock) {
      showNotice('error', 'Approval requires Admin, HR Admin, or General Manager role.');
      return;
    }
    const res = approveManpowerPlans(targetRowIdsForApprove);
    if (res.success) setSelectedRowIds([]);
    showNotice(res.success ? 'success' : 'info', res.message);
  };

  const handleToggleLock = (projOverride?: CompanyProject) => {
    const targetProj = projOverride || selectedProjectObj;
    if (!targetProj) {
      showNotice('info', 'Select a specific Project first or click Lock on a project table.');
      return;
    }
    const isCurrentlyLocked = isManpowerPeriodLocked(targetProj.id, selectedMonth);
    if (isCurrentlyLocked && !canUnlockPeriod) {
      showNotice('error', 'Only Admin, Super Admin, or HR Admin can unlock a locked period.');
      return;
    }
    if (!isCurrentlyLocked && !canApproveAndLock) {
      showNotice('error', 'Locking a period requires Admin, HR Admin, or General Manager authorization.');
      return;
    }
    const res = toggleManpowerPeriodLock(targetProj.id, selectedMonth, !isCurrentlyLocked);
    showNotice(res.success ? 'success' : 'error', res.message);
  };

  // --- CSV & Excel Template Download ---
  const handleDownloadTemplate = async (format: 'xlsx' | 'csv') => {
    const sampleCode = selectedProjectObj?.code || projects[0]?.code || 'PRJ-001';
    const sampleMonth = selectedMonth || getMonthKeyNow();
    const headers = [
      'Project Code',
      'Month (YYYY-MM)',
      'Role / Designation',
      'Category',
      'Required Headcount',
      'Monthly Cost / Head (QAR)',
      'Notes',
    ];
    const sampleRows = [
      [sampleCode, sampleMonth, 'Site Supervisor', 'Supervisory', 2, 6500, 'Day & night shift supervision'],
      [sampleCode, sampleMonth, 'Steel Fixer', 'Site Operations', 12, 2400, 'Structural works crew'],
    ];

    if (format === 'csv') {
      const lines = [
        headers.map(h => sanitizeCsvCell(h)).join(','),
        ...sampleRows.map(r => r.map(c => sanitizeCsvCell(c)).join(',')),
      ];
      const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `manpower_planning_template_${sampleMonth}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showNotice('success', 'Downloaded CSV Manpower Planning template.');
      return;
    }

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Manpower_Template');
    ws.addRow(headers);
    ws.getRow(1).font = { bold: true };
    sampleRows.forEach(r => ws.addRow(r));
    ws.columns = [
      { width: 18 },
      { width: 18 },
      { width: 28 },
      { width: 22 },
      { width: 20 },
      { width: 24 },
      { width: 32 },
    ];

    const refSheet = wb.addWorksheet('Valid_Projects');
    refSheet.addRow(['Project Code', 'Project Name', 'Division', 'Status']);
    refSheet.getRow(1).font = { bold: true };
    projects.forEach(p => refSheet.addRow([p.code, p.name, p.division || '', p.status]));

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `manpower_planning_template_${sampleMonth}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('success', 'Downloaded Excel (.xlsx) Manpower Planning template with Project Reference sheet.');
  };

  // --- CSV / Excel Upload & Validation Preview ---
  const parseCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === ',') {
          out.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
    }
    out.push(cur.trim());
    return out;
  };

  const validateUploadedMatrix = (rawRows: string[][]) => {
    const dataRows = rawRows.filter(r => r.some(c => String(c || '').trim() !== ''));
    if (dataRows.length === 0) {
      setImportPreviewRows([]);
      return;
    }

    const firstLower = dataRows[0].map(c => c.toLowerCase());
    const hasHeader =
      firstLower.some(h => h.includes('project')) ||
      firstLower.some(h => h.includes('role') || h.includes('designation')) ||
      firstLower.some(h => h.includes('headcount'));

    const bodyRows = hasHeader ? dataRows.slice(1) : dataRows;

    const validated: ValidatedImportRow[] = bodyRows.map((cols, idx) => {
      const rowNumber = hasHeader ? idx + 2 : idx + 1;
      const projectCodeRaw = String(cols[0] || '').trim();
      const monthRaw = String(cols[1] || '').trim();
      const roleRaw = String(cols[2] || '').trim();
      const categoryRaw = String(cols[3] || 'Site Operations').trim() || 'Site Operations';
      const hcRaw = String(cols[4] || '').trim();
      const costRaw = String(cols[5] || '0').trim();
      const notesRaw = String(cols[6] || '').trim();

      const errors: string[] = [];
      const matchedProject = projects.find(
        p =>
          p.code.trim().toLowerCase() === projectCodeRaw.toLowerCase() ||
          p.name.trim().toLowerCase() === projectCodeRaw.toLowerCase()
      );
      if (!projectCodeRaw) {
        errors.push('Missing Project Code');
      } else if (!matchedProject) {
        errors.push(`Unknown project "${projectCodeRaw}"`);
      }

      const normalizedMonth = monthRaw.replace('/', '-').slice(0, 7);
      if (!isValidMonthKey(normalizedMonth)) {
        errors.push(`Invalid Month "${monthRaw}" (use YYYY-MM)`);
      }

      if (!roleRaw) {
        errors.push('Missing Role / Designation');
      }

      const hcNum = Number(hcRaw);
      if (hcRaw === '' || !Number.isFinite(hcNum) || hcNum < 0 || !Number.isInteger(hcNum)) {
        errors.push(`Invalid Headcount "${hcRaw}" (integer >= 0)`);
      }

      const costNum = costRaw === '' ? 0 : Number(costRaw.replace(/,/g, ''));
      if (!Number.isFinite(costNum) || costNum < 0) {
        errors.push(`Invalid QAR Cost "${costRaw}"`);
      }

      if (matchedProject && isValidMonthKey(normalizedMonth) && isManpowerPeriodLocked(matchedProject.id, normalizedMonth)) {
        errors.push(`Period ${normalizedMonth} is locked for ${matchedProject.code}`);
      }

      return {
        rowNumber,
        projectCodeRaw,
        matchedProject,
        monthKey: normalizedMonth,
        roleOrDesignation: roleRaw,
        category: categoryRaw,
        requiredHeadcount: Number.isFinite(hcNum) ? Math.max(0, Math.round(hcNum)) : 0,
        monthlyCostPerHeadQAR: Number.isFinite(costNum) ? Math.max(0, costNum) : 0,
        notes: notesRaw,
        errors,
        isValid: errors.length === 0,
      };
    });

    setImportPreviewRows(validated);
  };

  const handleFileUploadChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsParsingImport(true);
    setImportFileName(file.name);
    setImportModalOpen(true);

    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      if (ext === 'csv' || file.type.includes('csv') || ext === 'txt') {
        const text = await file.text();
        const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
        const matrix = lines.map(parseCsvLine);
        validateUploadedMatrix(matrix);
      } else if (ext === 'xlsx' || ext === 'xls') {
        const wb = new ExcelJS.Workbook();
        const buf = await file.arrayBuffer();
        await wb.xlsx.load(buf);
        const ws = wb.worksheets[0];
        if (!ws) {
          setImportPreviewRows([]);
          return;
        }
        const matrix: string[][] = [];
        ws.eachRow(row => {
          const vals: string[] = [];
          for (let c = 1; c <= 7; c++) {
            const cell = row.getCell(c).value;
            if (cell instanceof Date) {
              vals.push(`${cell.getUTCFullYear()}-${String(cell.getUTCMonth() + 1).padStart(2, '0')}`);
            } else if (cell && typeof cell === 'object' && 'result' in cell) {
              vals.push(String((cell as any).result ?? ''));
            } else if (cell && typeof cell === 'object' && 'text' in cell) {
              vals.push(String((cell as any).text ?? ''));
            } else {
              vals.push(cell !== null && cell !== undefined ? String(cell) : '');
            }
          }
          matrix.push(vals);
        });
        validateUploadedMatrix(matrix);
      } else {
        setImportPreviewRows([]);
        showNotice('error', 'Unsupported file type. Upload a .csv or .xlsx template file.');
        setImportModalOpen(false);
      }
    } catch (err: any) {
      showNotice('error', `Failed to read uploaded file: ${err?.message || 'Invalid format'}`);
      setImportModalOpen(false);
    } finally {
      setIsParsingImport(false);
    }
  };

  const validImportRows = useMemo(() => importPreviewRows.filter(r => r.isValid), [importPreviewRows]);
  const invalidImportRows = useMemo(() => importPreviewRows.filter(r => !r.isValid), [importPreviewRows]);

  const handleConfirmImport = () => {
    if (validImportRows.length === 0) return;
    const payload = validImportRows.map(r => ({
      projectId: r.matchedProject!.id,
      monthKey: r.monthKey,
      roleOrDesignation: r.roleOrDesignation,
      category: r.category,
      requiredHeadcount: r.requiredHeadcount,
      monthlyCostPerHeadQAR: canSeeFinancials ? r.monthlyCostPerHeadQAR : 0,
      notes: r.notes,
      status: 'Draft' as ManpowerPlanStatus,
    }));
    const res = bulkImportManpowerPlans(payload);
    setImportModalOpen(false);
    setImportPreviewRows([]);
    showNotice(res.success ? 'success' : 'error', res.message);
  };

  const statusBadge = (status: ManpowerPlanStatus | 'Live Baseline') => {
    if (status === 'Approved') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          <CheckCircle2 className="w-3 h-3" />
          Approved
        </span>
      );
    }
    if (status === 'Submitted') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
          <Send className="w-3 h-3" />
          Submitted
        </span>
      );
    }
    if (status === 'Live Baseline') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
          Live Crew
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-700/60 text-slate-300 border border-slate-600/60">
        Draft
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <datalist id="mp-global-role-suggestions">
        {roleSuggestions.map(r => (
          <option key={r} value={r} />
        ))}
      </datalist>

      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
              <span>Human Resources • Workforce Demand Governance</span>
            </div>
            <h1 className="text-xl font-bold text-white tracking-tight mt-0.5">
              Manpower Planning &amp; Project Requirements
            </h1>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Each project maintains its own editable table of <strong className="text-cyan-300">Designation (Custom)</strong>,{' '}
              <strong className="text-white">Required</strong>, <strong className="text-cyan-300">Current</strong>, and{' '}
              <strong className="text-emerald-300">Auto Variance</strong>. Only <strong className="text-emerald-300">Approved</strong> rows feed the HRMIS Executive Management Report.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={openCreateProjectModal}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 shadow cursor-pointer"
            >
              <Briefcase className="w-4 h-4" />
              <span>+ New Project</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => handleDownloadTemplate('xlsx')}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            title="Download Excel (.xlsx) upload template"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            <span>Excel Template</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadTemplate('csv')}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            title="Download CSV upload template"
          >
            <Download className="w-4 h-4 text-cyan-400" />
            <span>CSV Template</span>
          </button>
          {canEdit && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={handleFileUploadChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>Upload CSV / Excel</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : banner.type === 'error'
                ? 'bg-rose-950/60 border-rose-500/40 text-rose-200'
                : 'bg-cyan-950/60 border-cyan-500/40 text-cyan-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded hover:bg-slate-800/70 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Projects Portfolio</span>
            <Briefcase className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-white tabular-nums mt-2">
            {periodStats.activeProjects} <span className="text-xs font-normal text-slate-400">/ {periodStats.totalProjects} total</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Live Current Crew: <strong className="text-cyan-300">{periodStats.currentDeployedHC} HC</strong>
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Approved Required ({formatMonthKeyLabel(selectedMonth)})</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-300 tabular-nums mt-2">
            {periodStats.approvedHC}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Automatically feeds HRMIS variance report
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Pending Approval Queue</span>
            <Send className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-amber-300 tabular-nums mt-2">
            {periodStats.submittedHC + periodStats.draftHC}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {periodStats.submittedHC} Submitted • {periodStats.draftHC} Draft (excluded until approved)
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Approved Monthly Cost Budget</span>
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-white tabular-nums mt-2">
            {canSeeFinancials ? formatQAR(periodStats.approvedBudgetQAR) : 'Confidential'}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {canSeeFinancials ? 'Basis for QAR Cost Impact tracking' : 'Salary authorization required'}
          </p>
        </div>
      </div>

      {/* Filter & Workflow Action Toolbar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3 items-end">
          {/* Project Select */}
          <div className="xl:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Project Scope
            </label>
            <div className="flex items-center gap-2">
              <select
                value={selectedProjectId}
                onChange={e => {
                  setSelectedProjectId(e.target.value);
                  setSelectedRowIds([]);
                }}
                className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
              >
                <option value="ALL">All Projects ({projects.length})</option>
                {projects.map(p => (
                  <option key={p.id} value={p.id}>
                    [{p.code}] {p.name} ({p.status})
                  </option>
                ))}
              </select>
              {canEdit && selectedProjectObj && (
                <button
                  type="button"
                  onClick={() => openEditProjectModal(selectedProjectObj)}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-amber-300 flex items-center gap-1.5 shrink-0 cursor-pointer"
                  title="Edit project details & designation breakdown"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Project</span>
                </button>
              )}
            </div>
          </div>

          {/* Month Filter */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Planning Month
            </label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="month"
                value={selectedMonth}
                onChange={e => {
                  setSelectedMonth(e.target.value || getMonthKeyNow());
                  setSelectedRowIds([]);
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
              />
            </div>
          </div>

          {/* Status Filter */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Status
            </label>
            <div className="relative">
              <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as any)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
              >
                <option value="All">All Statuses</option>
                <option value="Live Baseline">Live Crew (Unsaved)</option>
                <option value="Draft">Draft</option>
                <option value="Submitted">Submitted</option>
                <option value="Approved">Approved</option>
              </select>
            </div>
          </div>

          {/* Search */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Search Project / Designation
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Filter project, designation..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
              />
            </div>
          </div>
        </div>

        {/* Period Lock Banner if single project selected & locked */}
        {selectedPeriodLockRecord && (
          <div className="bg-amber-950/40 border border-amber-500/40 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Period <strong>{selectedPeriodLockRecord.monthKey}</strong> for <strong>{selectedPeriodLockRecord.projectCode}</strong> is locked by{' '}
                <strong>{selectedPeriodLockRecord.lockedBy}</strong> ({selectedPeriodLockRecord.lockedAt.slice(0, 10)}). Edits and imports are blocked.
              </span>
            </div>
            {canUnlockPeriod && (
              <button
                type="button"
                onClick={() => handleToggleLock()}
                className="px-3 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Unlock Period</span>
              </button>
            )}
          </div>
        )}

        {/* Governance Action Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && liveBaselineRowsCount > 0 && (
              <button
                type="button"
                onClick={handleSaveAllBaselinesAsDraft}
                className="px-3.5 py-2 rounded-xl bg-cyan-950/70 hover:bg-cyan-900/70 border border-cyan-500/40 text-cyan-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                title="Save all live current project designations as editable Draft manpower plan rows"
              >
                <Save className="w-3.5 h-3.5 text-cyan-400" />
                <span>Save All Live Crew as Draft ({liveBaselineRowsCount})</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={handleCopyPreviousMonth}
                disabled={Boolean(selectedPeriodLockRecord)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                title={`Copy requirements from ${getPreviousMonthKey(selectedMonth)} to ${selectedMonth}`}
              >
                <Copy className="w-3.5 h-3.5 text-cyan-400" />
                <span>Copy Previous Month ({getPreviousMonthKey(selectedMonth)})</span>
              </button>
            )}
            {selectedRowIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedRowIds([])}
                className="px-2.5 py-1.5 text-xs text-cyan-400 hover:underline cursor-pointer"
              >
                Clear selected ({selectedRowIds.length})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={handleBatchSubmit}
                disabled={targetRowIdsForSubmit.length === 0}
                className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Submit for Approval ({targetRowIdsForSubmit.length})</span>
              </button>
            )}
            {canApproveAndLock && (
              <button
                type="button"
                onClick={handleBatchApprove}
                disabled={targetRowIdsForApprove.length === 0}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Approve ({targetRowIdsForApprove.length})</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ONE TABLE PER PROJECT */}
      {projectGroups.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-200">
            No project manpower tables match the current filter for {formatMonthKeyLabel(selectedMonth)}.
          </p>
          <p className="text-xs text-slate-400">
            Create a new project using <strong>+ New Project</strong> or clear the Status / Search filter.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {projectGroups.map(group => {
            const { project, locked, lockRecord, rows } = group;
            const inlineDraft = inlineAddByProject[project.id];
            const savedProjRows = rows.filter(r => !r.isLiveBaseline && r.savedId);
            const draftProjIds = savedProjRows.filter(r => r.status === 'Draft').map(r => r.savedId!);
            const approvableProjIds = savedProjRows.filter(r => r.status !== 'Approved').map(r => r.savedId!);

            return (
              <div
                key={project.id}
                className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg"
              >
                {/* Project Card Header */}
                <div className="px-5 py-4 bg-slate-950/70 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono text-[11px] font-bold">
                        {project.code}
                      </span>
                      <h2 className="text-sm font-bold text-white">{project.name}</h2>
                      <span className="text-[11px] text-slate-400">
                        • {project.division || 'General Operations'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          project.status === 'Active'
                            ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                            : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        {project.status}
                      </span>
                      {locked && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          <Lock className="w-3 h-3" />
                          Locked {lockRecord ? `(${lockRecord.lockedBy})` : ''}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
                      <span>
                        Month: <strong className="text-slate-200 font-mono">{selectedMonth}</strong>
                      </span>
                      <span>
                        Required: <strong className="text-white font-mono tabular-nums">{group.totalRequired}</strong>
                      </span>
                      <span>
                        Current: <strong className="text-cyan-300 font-mono tabular-nums">{group.totalCurrent}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        Auto Variance: {formatVarianceBadge(group.totalVariance)}
                      </span>
                    </div>
                  </div>

                  {/* Per-Project Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    {canEdit && !locked && (
                      <button
                        type="button"
                        onClick={() => openInlineAddRowForProject(project.id)}
                        className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>+ Add Designation (Custom)</span>
                      </button>
                    )}
                    {canEdit && group.liveBaselineCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleSaveProjectBaselinesAsDraft(group)}
                        className="px-3 py-1.5 rounded-xl bg-cyan-950/70 hover:bg-cyan-900/70 border border-cyan-500/40 text-cyan-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Save Live Crew ({group.liveBaselineCount})</span>
                      </button>
                    )}
                    {canEdit && draftProjIds.length > 0 && !locked && (
                      <button
                        type="button"
                        onClick={() => {
                          const res = submitManpowerPlans(draftProjIds);
                          showNotice(res.success ? 'success' : 'info', res.message);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Send className="w-3 h-3" />
                        <span>Submit ({draftProjIds.length})</span>
                      </button>
                    )}
                    {canApproveAndLock && approvableProjIds.length > 0 && !locked && (
                      <button
                        type="button"
                        onClick={() => {
                          const res = approveManpowerPlans(approvableProjIds);
                          showNotice(res.success ? 'success' : 'info', res.message);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Approve ({approvableProjIds.length})</span>
                      </button>
                    )}
                    {(canApproveAndLock || canUnlockPeriod) && (
                      <button
                        type="button"
                        onClick={() => handleToggleLock(project)}
                        className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                          locked
                            ? 'bg-slate-800 hover:bg-slate-700 border-amber-500/40 text-amber-300'
                            : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300'
                        }`}
                      >
                        {locked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3 text-amber-400" />}
                        <span>{locked ? 'Unlock' : 'Lock'}</span>
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditProjectModal(project)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-amber-300 flex items-center gap-1 cursor-pointer"
                        title="Open Project & Designation Table Editor"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Project Manpower Table: Designation (Custom) | Required | Current | Auto Variance */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                      <tr>
                        <th className="py-3 px-4 w-10">
                          <input
                            type="checkbox"
                            aria-label={`Select all saved rows in ${project.code}`}
                            checked={
                              savedProjRows.length > 0 &&
                              savedProjRows.every(r => r.savedId && selectedRowIds.includes(r.savedId))
                            }
                            onChange={e => {
                              const ids = savedProjRows.map(r => r.savedId!);
                              if (e.target.checked) {
                                setSelectedRowIds(prev => Array.from(new Set([...prev, ...ids])));
                              } else {
                                setSelectedRowIds(prev => prev.filter(id => !ids.includes(id)));
                              }
                            }}
                            className="rounded border-slate-600 bg-slate-900"
                          />
                        </th>
                        <th className="py-3 px-3">Designation (Custom)</th>
                        <th className="py-3 px-3">Category</th>
                        <th className="py-3 px-3 text-right">Required</th>
                        <th className="py-3 px-3 text-right">Current</th>
                        <th className="py-3 px-3 text-center">Auto Variance</th>
                        {canSeeFinancials && <th className="py-3 px-3 text-right">Rate / Head (QAR)</th>}
                        {canSeeFinancials && <th className="py-3 px-3 text-right">Budget Total (QAR)</th>}
                        <th className="py-3 px-3 text-center">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-800/80">
                      {/* Inline Add Custom Designation Composer Row */}
                      {inlineDraft && !locked && (
                        <tr className="bg-cyan-950/30 border-b border-cyan-500/30">
                          <td className="py-2.5 px-4 text-cyan-400 font-bold">+</td>
                          <td className="py-2.5 px-3">
                            <input
                              type="text"
                              autoFocus
                              list="mp-global-role-suggestions"
                              value={inlineDraft.designation}
                              onChange={e =>
                                setInlineAddByProject(prev => ({
                                  ...prev,
                                  [project.id]: { ...inlineDraft, designation: e.target.value },
                                }))
                              }
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveInlineAddRow(project);
                                } else if (e.key === 'Escape') {
                                  closeInlineAddRowForProject(project.id);
                                }
                              }}
                              placeholder="Type custom designation..."
                              className="w-full min-w-[180px] bg-slate-950 border border-cyan-500/60 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <select
                              value={inlineDraft.category}
                              onChange={e =>
                                setInlineAddByProject(prev => ({
                                  ...prev,
                                  [project.id]: { ...inlineDraft, category: e.target.value },
                                }))
                              }
                              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-200 focus:outline-none"
                            >
                              {categoryOptions.map(c => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={inlineDraft.requiredHeadcount}
                              onChange={e =>
                                setInlineAddByProject(prev => ({
                                  ...prev,
                                  [project.id]: { ...inlineDraft, requiredHeadcount: e.target.value },
                                }))
                              }
                              className="w-24 bg-slate-950 border border-cyan-500/60 rounded-lg px-2.5 py-1 text-right font-mono font-bold text-white text-xs focus:outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-cyan-300 tabular-nums">
                            {resolveProjectDesignationCurrentCount(
                              project,
                              inlineDraft.designation,
                              selectedMonth
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {formatVarianceBadge(
                              resolveProjectDesignationCurrentCount(
                                project,
                                inlineDraft.designation,
                                selectedMonth
                              ) - Math.max(0, Math.round(Number(inlineDraft.requiredHeadcount || 0)))
                            )}
                          </td>
                          {canSeeFinancials && (
                            <td className="py-2.5 px-3 text-right">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={inlineDraft.monthlyCostPerHeadQAR}
                                onChange={e =>
                                  setInlineAddByProject(prev => ({
                                    ...prev,
                                    [project.id]: { ...inlineDraft, monthlyCostPerHeadQAR: e.target.value },
                                  }))
                                }
                                className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-right font-mono text-slate-200 text-xs focus:outline-none"
                              />
                            </td>
                          )}
                          {canSeeFinancials && (
                            <td className="py-2.5 px-3 text-right font-mono text-cyan-300 tabular-nums">
                              {(
                                Math.max(0, Math.round(Number(inlineDraft.requiredHeadcount || 0))) *
                                Math.max(0, Number(inlineDraft.monthlyCostPerHeadQAR || 0))
                              ).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                          )}
                          <td className="py-2.5 px-3 text-center">
                            <span className="text-[11px] font-semibold text-cyan-300">New Row</span>
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleSaveInlineAddRow(project)}
                                className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[11px] font-bold cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => closeInlineAddRowForProject(project.id)}
                                className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 cursor-pointer"
                                title="Cancel"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}

                      {rows.length === 0 && !inlineDraft ? (
                        <tr>
                          <td colSpan={canSeeFinancials ? 10 : 8} className="py-8 px-6 text-center text-slate-400">
                            No designations recorded for <strong className="text-slate-200">{project.code}</strong> in{' '}
                            {formatMonthKeyLabel(selectedMonth)}. Click{' '}
                            <button
                              type="button"
                              onClick={() => openInlineAddRowForProject(project.id)}
                              className="text-cyan-400 font-semibold hover:underline cursor-pointer"
                            >
                              + Add Designation (Custom)
                            </button>{' '}
                            to add roles directly into this project table.
                          </td>
                        </tr>
                      ) : (
                        rows.map(row => {
                          const variance = row.currentHeadcount - row.requiredHeadcount;
                          const checked = Boolean(row.savedId && selectedRowIds.includes(row.savedId));
                          const canEditInlineText = canEdit && !row.locked && (row.status === 'Draft' || row.isLiveBaseline);

                          return (
                            <tr
                              key={row.rowKey}
                              className={`transition ${
                                row.isLiveBaseline ? 'bg-cyan-950/10 hover:bg-cyan-950/20' : 'hover:bg-slate-800/40'
                              }`}
                            >
                              <td className="py-2.5 px-4">
                                {row.savedId ? (
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={e => {
                                      if (e.target.checked) setSelectedRowIds(prev => [...prev, row.savedId!]);
                                      else setSelectedRowIds(prev => prev.filter(id => id !== row.savedId));
                                    }}
                                    className="rounded border-slate-600 bg-slate-900"
                                  />
                                ) : (
                                  <span
                                    className="inline-block w-3.5 h-3.5 rounded border border-slate-700/60 bg-slate-900/60"
                                    title="Edit Required or click Save Draft to enable batch workflow selection"
                                  />
                                )}
                              </td>
                              <td className="py-2.5 px-3">
                                <InlineTextCell
                                  value={row.roleOrDesignation}
                                  disabled={!canEditInlineText}
                                  listId="mp-global-role-suggestions"
                                  placeholder="Type custom designation..."
                                  ariaLabel={`Designation for ${row.projectCode}`}
                                  onCommit={nextDesig =>
                                    handleInlineUpdateRow(row, { roleOrDesignation: nextDesig })
                                  }
                                />
                              </td>
                              <td className="py-2.5 px-3">
                                {canEditInlineText ? (
                                  <select
                                    value={row.category}
                                    onChange={e => handleInlineUpdateRow(row, { category: e.target.value })}
                                    className="bg-slate-950/90 border border-slate-700/80 rounded-lg px-2 py-1 text-xs text-slate-200 focus:outline-none"
                                  >
                                    {categoryOptions.map(c => (
                                      <option key={c} value={c}>
                                        {c}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="text-slate-300">{row.category}</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <div className="flex justify-end">
                                  <InlineNumericCell
                                    value={row.requiredHeadcount}
                                    disabled={!canEdit || row.locked}
                                    ariaLabel={`Required headcount for ${row.projectCode} ${row.roleOrDesignation}`}
                                    onCommit={nextVal =>
                                      handleInlineUpdateRow(row, { requiredHeadcount: nextVal })
                                    }
                                  />
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-cyan-300 tabular-nums">
                                {row.currentHeadcount}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                {formatVarianceBadge(variance)}
                              </td>
                              {canSeeFinancials && (
                                <td className="py-2.5 px-3 text-right">
                                  <div className="flex justify-end">
                                    <InlineNumericCell
                                      value={row.monthlyCostPerHeadQAR}
                                      step="0.01"
                                      disabled={!canEdit || row.locked}
                                      accentClass="text-slate-200 font-semibold"
                                      ariaLabel={`Rate per head for ${row.projectCode} ${row.roleOrDesignation}`}
                                      onCommit={nextVal =>
                                        handleInlineUpdateRow(row, { monthlyCostPerHeadQAR: nextVal })
                                      }
                                    />
                                  </div>
                                </td>
                              )}
                              {canSeeFinancials && (
                                <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-cyan-300">
                                  {Number(row.totalBudgetedCostQAR || 0).toLocaleString('en-US', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </td>
                              )}
                              <td className="py-2.5 px-3 text-center">
                                {statusBadge(row.status)}
                              </td>
                              <td className="py-2.5 px-4 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {row.isLiveBaseline ? (
                                    canEdit &&
                                    !row.locked && (
                                      <button
                                        type="button"
                                        onClick={() => handleSaveSingleBaseline(row)}
                                        className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/30 text-cyan-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                                        title="Save current count as Draft plan row"
                                      >
                                        <Save className="w-3 h-3" />
                                        <span>Save Draft</span>
                                      </button>
                                    )
                                  ) : (
                                    <>
                                      {canEdit && !row.locked && row.status === 'Draft' && row.savedId && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const res = submitManpowerPlans([row.savedId!]);
                                            showNotice(res.success ? 'success' : 'error', res.message);
                                          }}
                                          className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 cursor-pointer"
                                          title="Submit row for approval"
                                        >
                                          <Send className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {canApproveAndLock && !row.locked && row.status !== 'Approved' && row.savedId && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const res = approveManpowerPlans([row.savedId!]);
                                            showNotice(res.success ? 'success' : 'error', res.message);
                                          }}
                                          className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-300 cursor-pointer"
                                          title="Approve row"
                                        >
                                          <CheckCircle2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {canEdit && !row.locked && row.savedId && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const res = deleteManpowerPlan(row.savedId!);
                                            showNotice(res.success ? 'success' : 'error', res.message);
                                          }}
                                          className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                                          title="Delete designation row"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>

                    {rows.length > 0 && (
                      <tfoot className="bg-slate-950/90 border-t border-slate-800 text-xs font-bold">
                        <tr>
                          <td colSpan={3} className="py-2.5 px-4 text-slate-300 uppercase tracking-wider text-[10px]">
                            {project.code} Totals ({rows.length} Designation{rows.length === 1 ? '' : 's'})
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-white tabular-nums">
                            {group.totalRequired}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-cyan-300 tabular-nums">
                            {group.totalCurrent}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {formatVarianceBadge(group.totalVariance)}
                          </td>
                          {canSeeFinancials && <td className="py-2.5 px-3" />}
                          {canSeeFinancials && (
                            <td className="py-2.5 px-3 text-right font-mono text-cyan-300 tabular-nums">
                              {formatQAR(group.totalBudgetQAR)}
                            </td>
                          )}
                          <td colSpan={2} />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Project Modal with Designation (Custom) | Required | Current | Auto Variance Table */}
      {projectModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl my-4">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold text-white">
                  {editingProject ? `Edit Project (${editingProject.code})` : 'New Project Addition & Manpower Table'}
                </h3>
                <p className="text-xs text-slate-400">
                  Add project details and custom designations with Required, Current, and Auto Variance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProjectModalOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProject} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {/* Project Details */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Project Code *</label>
                  <input
                    type="text"
                    required
                    value={projCode}
                    onChange={e => setProjCode(e.target.value)}
                    placeholder="e.g. LUS-02"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-amber-300 font-mono font-bold focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-400 mb-1 font-medium">Project Name *</label>
                  <input
                    type="text"
                    required
                    value={projName}
                    onChange={e => setProjName(e.target.value)}
                    placeholder="e.g. Lusail Marina Infrastructure Phase 2"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-slate-400 mb-1 font-medium">Division *</label>
                  <input
                    type="text"
                    required
                    value={projDivision}
                    onChange={e => setProjDivision(e.target.value)}
                    placeholder="e.g. Civil & Infrastructure"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Status *</label>
                  <select
                    value={projStatus}
                    onChange={e => setProjStatus(e.target.value as CompanyProject['status'])}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                  >
                    <option value="Active">Active</option>
                    <option value="Upcoming">Upcoming</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Planning Month</label>
                  <input
                    type="month"
                    value={projPlanMonth}
                    onChange={e => setProjPlanMonth(e.target.value || getMonthKeyNow())}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={projStartDate}
                    onChange={e => setProjStartDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">End Date</label>
                  <input
                    type="date"
                    value={projEndDate}
                    onChange={e => setProjEndDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Client</label>
                  <input
                    type="text"
                    value={projClient}
                    onChange={e => setProjClient(e.target.value)}
                    placeholder="e.g. Ashghal"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Location</label>
                  <input
                    type="text"
                    value={projLocation}
                    onChange={e => setProjLocation(e.target.value)}
                    placeholder="e.g. Lusail City"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                  />
                </div>
              </div>

              {canSeeFinancials && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Total Project Budget (QAR, optional)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={projBudgetQAR}
                      onChange={e => setProjBudgetQAR(e.target.value)}
                      placeholder="e.g. 1500000"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">New Designation Rows Workflow Status</label>
                    <select
                      value={projPlanSaveStatus}
                      onChange={e => setProjPlanSaveStatus(e.target.value as ManpowerPlanStatus)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                    >
                      <option value="Draft">Save as Draft</option>
                      <option value="Submitted">Save &amp; Submit for Approval</option>
                      {canApproveAndLock && (
                        <option value="Approved">Save &amp; Approve Immediately (Feeds HRMIS)</option>
                      )}
                    </select>
                  </div>
                </div>
              )}

              {/* Embedded Addable Custom Designation Manpower Table */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                      Designation (Custom) • Required • Current • Auto Variance ({formatMonthKeyLabel(projPlanMonth)})
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      Add custom designations or select existing roles. Auto Variance updates dynamically.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addModalDesignationRow}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Add Designation (Custom)</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="bg-slate-900/90 text-slate-400 uppercase text-[10px] font-bold">
                      <tr>
                        <th className="py-2.5 px-3">Designation (Custom)</th>
                        <th className="py-2.5 px-3">Category</th>
                        <th className="py-2.5 px-3 text-right">Required</th>
                        <th className="py-2.5 px-3 text-right">Current</th>
                        <th className="py-2.5 px-3 text-center">Auto Variance</th>
                        {canSeeFinancials && <th className="py-2.5 px-3 text-right">Rate / Head (QAR)</th>}
                        <th className="py-2.5 px-3 text-right w-12"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {projRoleRows.length === 0 ? (
                        <tr>
                          <td colSpan={canSeeFinancials ? 7 : 6} className="py-6 text-center text-slate-500">
                            Click "+ Add Designation (Custom)" to specify project manpower requirements.
                          </td>
                        </tr>
                      ) : (
                        projRoleRows.map(r => {
                          const reqVal = Math.max(0, Math.round(Number(r.requiredHeadcount || 0)));
                          const curVal = resolveModalRowCurrentCount(r.designation);
                          const variance = curVal - reqVal;
                          return (
                            <tr key={r.localId} className="hover:bg-slate-900/40">
                              <td className="py-2 px-3 min-w-[200px]">
                                <input
                                  type="text"
                                  list="mp-global-role-suggestions"
                                  value={r.designation}
                                  onChange={e =>
                                    updateModalDesignationRow(r.localId, { designation: e.target.value })
                                  }
                                  placeholder="Type custom designation..."
                                  className="w-full bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none"
                                />
                              </td>
                              <td className="py-2 px-3">
                                <select
                                  value={r.category}
                                  onChange={e =>
                                    updateModalDesignationRow(r.localId, { category: e.target.value })
                                  }
                                  className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-200 focus:outline-none"
                                >
                                  {categoryOptions.map(c => (
                                    <option key={c} value={c}>
                                      {c}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-2 px-3 text-right">
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  value={r.requiredHeadcount}
                                  onChange={e =>
                                    updateModalDesignationRow(r.localId, {
                                      requiredHeadcount: e.target.value,
                                    })
                                  }
                                  className="w-20 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded-lg px-2.5 py-1.5 text-right font-mono font-bold text-white tabular-nums focus:outline-none"
                                />
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-cyan-300 tabular-nums">
                                {curVal}
                              </td>
                              <td className="py-2 px-3 text-center">
                                {formatVarianceBadge(variance)}
                              </td>
                              {canSeeFinancials && (
                                <td className="py-2 px-3 text-right">
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={r.monthlyCostPerHeadQAR}
                                    onChange={e =>
                                      updateModalDesignationRow(r.localId, {
                                        monthlyCostPerHeadQAR: e.target.value,
                                      })
                                    }
                                    className="w-24 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded-lg px-2 py-1.5 text-right font-mono text-slate-200 tabular-nums focus:outline-none"
                                  />
                                </td>
                              )}
                              <td className="py-2 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => removeModalDesignationRow(r.localId)}
                                  className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                                  title="Remove designation row"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot className="bg-slate-900/90 border-t border-slate-800 text-xs font-bold">
                      <tr>
                        <td colSpan={2} className="py-2.5 px-3 text-slate-300 uppercase text-[10px] tracking-wider">
                          Totals (Named Designations)
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-white tabular-nums">
                          {modalTotals.required}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-cyan-300 tabular-nums">
                          {modalTotals.current}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {formatVarianceBadge(modalTotals.variance)}
                        </td>
                        {canSeeFinancials && <td />}
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setProjectModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer"
                >
                  {editingProject ? 'Update Project & Manpower' : 'Create Project & Manpower'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV / Excel Validation Preview Modal */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  Bulk Upload Validation Preview — {importFileName}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  <span className="text-emerald-300 font-semibold">{validImportRows.length} valid</span> •{' '}
                  <span className="text-rose-300 font-semibold">{invalidImportRows.length} invalid</span> out of {importPreviewRows.length} row(s). Valid rows import as Draft.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-5">
              {isParsingImport ? (
                <div className="py-12 text-center text-xs text-slate-400">Parsing template rows...</div>
              ) : importPreviewRows.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">No data rows detected in the uploaded file.</div>
              ) : (
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3">Row</th>
                      <th className="py-2.5 px-3">Project Code</th>
                      <th className="py-2.5 px-3">Month</th>
                      <th className="py-2.5 px-3">Designation (Custom)</th>
                      <th className="py-2.5 px-3 text-right">Required</th>
                      {canSeeFinancials && <th className="py-2.5 px-3 text-right">Rate (QAR)</th>}
                      <th className="py-2.5 px-3">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {importPreviewRows.map(r => (
                      <tr key={r.rowNumber} className={r.isValid ? 'hover:bg-slate-800/30' : 'bg-rose-950/25'}>
                        <td className="py-2 px-3 font-mono text-slate-400">#{r.rowNumber}</td>
                        <td className="py-2 px-3 font-mono font-semibold text-white">
                          {r.projectCodeRaw}
                          {r.matchedProject && (
                            <span className="block text-[10px] font-sans text-slate-400">{r.matchedProject.name}</span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono">{r.monthKey || '—'}</td>
                        <td className="py-2 px-3">{r.roleOrDesignation || '—'}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{r.requiredHeadcount}</td>
                        {canSeeFinancials && (
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {r.monthlyCostPerHeadQAR.toLocaleString('en-US')}
                          </td>
                        )}
                        <td className="py-2 px-3">
                          {r.isValid ? (
                            <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Ready
                            </span>
                          ) : (
                            <span className="text-rose-300 font-medium">{r.errors.join(' • ')}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-800 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-400">
                {invalidImportRows.length > 0
                  ? 'Rows with errors will be skipped automatically.'
                  : 'All rows passed validation checks.'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={validImportRows.length === 0}
                  onClick={handleConfirmImport}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                >
                  Import {validImportRows.length} Valid Row(s)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
