import React, { useState, useMemo, useEffect } from 'react';
import { 
  ShieldCheck, 
  Users, 
  UserCheck, 
  Lock, 
  Unlock, 
  Eye, 
  Edit3, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  Search, 
  Filter, 
  RotateCcw, 
  Save, 
  Sliders, 
  FileText, 
  Layers, 
  ChevronDown, 
  ChevronRight, 
  Briefcase, 
  Building2, 
  Key, 
  Sparkles,
  Info,
  Check,
  X,
  AlertCircle,
  HelpCircle,
  Clock,
  UserCog,
  Gauge,
  Zap,
  Infinity as InfinityIcon,
  TrendingUp,
  UserMinus,
  UserPlus,
  PlayCircle,
  ServerCog,
  RefreshCw,
  ShieldAlert
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { 
  UserRole, 
  ModuleAccessLevel, 
  UserCustomPrivileges, 
  RoleSalaryUnlocks,
  SYSTEM_MODULES, 
  DEFAULT_ROLE_MODULES, 
  DEFAULT_ROLE_ACCESS_LEVELS,
  SALARY_CONFIDENTIAL_MODULE_IDS,
  canViewSalary as isNativeSalaryRole,
  Employee 
} from '../types';
import {
  isEmployeeActiveStatus,
  countActiveEmployeesClient,
  saveTenantLicense,
  testValidateLimitAPI,
  EXCEEDED_EMPLOYEES_ERROR_MESSAGE,
  DEFAULT_TENANT_ID
} from '../utils/licensingUtils';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

interface RoleSettingsViewProps {
  initialTab?: 'roles' | 'overrides' | 'audit' | 'license';
}

const ALL_ROLES: { role: UserRole; title: string; category: string; description: string; badgeColor: string }[] = [
  { 
    role: 'Super Admin', 
    title: 'Super Administrator', 
    category: 'System Administration',
    description: 'Master platform owner with complete root access to all modules, database operations, and security overrides.',
    badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-500/40'
  },
  { 
    role: 'Admin', 
    title: 'Admin', 
    category: 'System Administration',
    description: 'Operational administrator with edit rights across HR, Settings, External Users, Fleet & Procurement—restricted from Salary/Payroll, Data Studio DB, SMTP & RBAC licensing.',
    badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
  },
  { 
    role: 'General Manager', 
    title: 'General Management (GM)', 
    category: 'Executive Management',
    description: 'Executive oversight, final approvals for budgets, leave requests, LPOs, petty cash replenishment, and master performance scorecards.',
    badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/40'
  },
  { 
    role: 'HR Admin', 
    title: 'HR & Administration Manager', 
    category: 'HR Management',
    description: 'Comprehensive workforce management, onboarding, attendance, leave entitlements, letters, QID vault, and HR policy workflows.',
    badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/40'
  },
  { 
    role: 'Finance/Payroll Officer', 
    title: 'Finance & Payroll Officer', 
    category: 'Finance & Accounts',
    description: 'Qatar WPS SIF salary generation, payroll adjustments, monthly overtime calculation, loan recoveries, and EOSB settlements.',
    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
  },
  { 
    role: 'Accounts', 
    title: 'Accounts Department', 
    category: 'Finance & Accounts',
    description: 'Petty cash statement audits, visa renewal requisitions, ledger closures, and financial voucher releasing for approved performance appraisals.',
    badgeColor: 'bg-teal-500/20 text-teal-300 border-teal-500/40'
  },
  { 
    role: 'Project Manager', 
    title: 'Project Manager (PM)', 
    category: 'Operations & Sites',
    description: 'Project site operations, workforce attendance monitoring, stage-2 performance appraisal endorsements, DPR logs, and procurement requests.',
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/40'
  },
  { 
    role: 'Project Engineer', 
    title: 'Project Engineer (PE)', 
    category: 'Operations & Sites',
    description: 'On-site execution, worker timesheet verification, equipment handling, daily progress reporting, and material issuance tracking.',
    badgeColor: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40'
  },
  { 
    role: 'Site In-Charge', 
    title: 'Site In-Charge / Supervisor', 
    category: 'Operations & Sites',
    description: 'Ground-level supervision, daily biometric punch attendance check, initiating 5-stage performance appraisal requests, and field logistics.',
    badgeColor: 'bg-orange-500/20 text-orange-300 border-orange-500/40'
  },
  { 
    role: 'Site Coordinator / Site Engineer', 
    title: 'Site Coordinator', 
    category: 'Operations & Sites',
    description: 'Site attendance coordination, equipment check-in/out, and incident communication between job locations and head office.',
    badgeColor: 'bg-lime-500/20 text-lime-300 border-lime-500/40'
  },
  { 
    role: 'Department Manager', 
    title: 'Department Manager', 
    category: 'Department Operations',
    description: 'Direct department staff evaluations, department leave approvals, and operational metrics review.',
    badgeColor: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
  },
  { 
    role: 'HOD', 
    title: 'Head of Department (HOD)', 
    category: 'Department Operations',
    description: 'Department head responsible for approving, returning, or rejecting manpower requisitions, leave escalations, and department staffing requests.',
    badgeColor: 'bg-violet-500/20 text-violet-300 border-violet-500/40'
  },
  { 
    role: 'Department User', 
    title: 'Department User (Requester)', 
    category: 'Department Operations',
    description: 'Department coordinator authorized to create drafts, attach job descriptions, submit manpower requisitions, and track departmental requests.',
    badgeColor: 'bg-sky-500/20 text-sky-300 border-sky-500/40'
  },
  { 
    role: 'Employee', 
    title: 'Employee (Self-Service Portal)', 
    category: 'Workforce Self-Service',
    description: 'Personal self-service access to duty calendar, biometric attendance punches, leave balance, payslip download, and salary advance requests.',
    badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
  }
];

const MODULE_CATEGORIES = [
  'All Categories',
  'Overview',
  'Human Resources & Workforce',
  'Payroll & Benefits',
  'Assets and Inventory',
  'Procurement & Supply Chain',
  'Finance & Accounts',
  'Vehicle Management',
  'Compliance & Legal',
  'Reports & Admin'
];

export const RoleSettingsView: React.FC<RoleSettingsViewProps> = ({ initialTab = 'roles' }) => {
  const { 
    currentRole, 
    currentUser, 
    employees, 
    roleModuleAccessLevels, 
    roleSubModuleAccessLevels,
    updateRoleModuleAccessLevels,
    roleSalaryUnlocks,
    updateEmployeeCustomPrivileges,
    resetEmployeePrivilegesToRole,
    getUserModuleAccess,
    getUserSubModuleAccess,
    canViewSalary,
    company,
    updateCompanyProfile,
    updateEmployee
  } = useHR();

  const isOperatorSuperAdmin = currentRole === 'Super Admin';
  const [activeTab, setActiveTab] = useState<'roles' | 'overrides' | 'audit' | 'license'>(initialTab);
  
  // Tab 1: System Roles State
  const [selectedRole, setSelectedRole] = useState<UserRole>('Project Manager');
  const [roleCategoryFilter, setRoleCategoryFilter] = useState('All Categories');
  const [roleSearchTerm, setRoleSearchTerm] = useState('');
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  
  // Local scratchpad for Role Permissions before saving
  const [roleDrafts, setRoleDrafts] = useState<Record<UserRole, Record<string, ModuleAccessLevel>>>(() => {
    return { ...roleModuleAccessLevels };
  });
  const [roleSubDrafts, setRoleSubDrafts] = useState<Partial<Record<UserRole, Record<string, ModuleAccessLevel>>>>(() => {
    return { ...roleSubModuleAccessLevels };
  });
  const [roleUnlockDrafts, setRoleUnlockDrafts] = useState<RoleSalaryUnlocks>(() => ({ ...roleSalaryUnlocks }));
  const [roleDraftChanged, setRoleDraftChanged] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Tab 2: Specified Employee Overrides State
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [empSearchQuery, setEmpSearchQuery] = useState('');
  const [overrideCategoryFilter, setOverrideCategoryFilter] = useState('All Categories');
  const [empExpandedModules, setEmpExpandedModules] = useState<Record<string, boolean>>({});
  const [empDraftOverrides, setEmpDraftOverrides] = useState<Record<string, ModuleAccessLevel>>({});
  const [empDraftSubOverrides, setEmpDraftSubOverrides] = useState<Record<string, ModuleAccessLevel>>({});
  const [empDraftUnlockedSalaryMods, setEmpDraftUnlockedSalaryMods] = useState<string[]>([]);
  const [empOverrideNotes, setEmpOverrideNotes] = useState('');
  const [empDraftChanged, setEmpDraftChanged] = useState(false);

  // Tab 3: Audit Search
  const [auditSearchQuery, setAuditSearchQuery] = useState('');

  // Tab 4: Licensing & Tier Controls State
  const [licenseTenantId, setLicenseTenantId] = useState(company?.tenantId || DEFAULT_TENANT_ID);
  const [licenseTierName, setLicenseTierName] = useState(company?.tierName || 'Enterprise Unlimited Tier');
  const [isUnlimitedTier, setIsUnlimitedTier] = useState<boolean>(company?.is_unlimited ?? true);
  const [maxEmployeeLimitInput, setMaxEmployeeLimitInput] = useState<number>(
    typeof company?.max_employee_limit === 'number' && company.max_employee_limit > 0 ? company.max_employee_limit : 50
  );
  const [isSavingLicense, setIsSavingLicense] = useState(false);
  const [simCandidateStatus, setSimCandidateStatus] = useState<'Active' | 'Inactive'>('Active');
  const [simTestLoading, setSimTestLoading] = useState(false);
  const [simTestResult, setSimTestResult] = useState<any | null>(null);
  const [simExceedLoading, setSimExceedLoading] = useState(false);
  const [simExceedResult, setSimExceedResult] = useState<any | null>(null);
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterFilter, setRosterFilter] = useState<'All' | 'Active' | 'Inactive'>('All');

  // Synchronize state when company profile loads or updates
  useEffect(() => {
    if (company) {
      if (company.tenantId) setLicenseTenantId(company.tenantId);
      if (company.tierName) setLicenseTierName(company.tierName);
      if (company.is_unlimited !== undefined) setIsUnlimitedTier(company.is_unlimited);
      if (typeof company.max_employee_limit === 'number' && company.max_employee_limit > 0) {
        setMaxEmployeeLimitInput(company.max_employee_limit);
      }
    }
  }, [company]);

  // Keep drafts synchronized with cloud-hydrated role permissions when no unsaved changes exist
  useEffect(() => {
    if (!roleDraftChanged) {
      setRoleUnlockDrafts({ ...roleSalaryUnlocks });
      setRoleDrafts({ ...roleModuleAccessLevels });
      setRoleSubDrafts({ ...roleSubModuleAccessLevels });
    }
  }, [roleSalaryUnlocks, roleModuleAccessLevels, roleSubModuleAccessLevels, roleDraftChanged]);

  // Compute live active metrics for tenant
  const tenantActiveMetrics = useMemo(() => {
    return countActiveEmployeesClient(employees, licenseTenantId);
  }, [employees, licenseTenantId]);

  // Show Toast Helper
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Sync draft when external roleModuleAccessLevels changes
  const activeRoleLevels = useMemo(() => {
    return roleDrafts[selectedRole] || roleModuleAccessLevels[selectedRole] || DEFAULT_ROLE_ACCESS_LEVELS[selectedRole] || {};
  }, [roleDrafts, roleModuleAccessLevels, selectedRole]);

  const activeRoleSubLevels = useMemo(() => {
    return roleSubDrafts[selectedRole] ?? roleSubModuleAccessLevels[selectedRole] ?? {};
  }, [roleSubDrafts, roleSubModuleAccessLevels, selectedRole]);

  const activeRoleUnlockedSalaryIds = useMemo(() => {
    return roleUnlockDrafts[selectedRole] ?? roleSalaryUnlocks[selectedRole] ?? [];
  }, [roleUnlockDrafts, roleSalaryUnlocks, selectedRole]);

  const isSelectedRoleNativeSalary = isNativeSalaryRole(selectedRole);

  // Super Admin Unlock / Re-Lock confidential module for selected role
  const handleUnlockSalaryModuleForRole = (moduleId: string, moduleLabel?: string) => {
    if (!isOperatorSuperAdmin || selectedRole === 'Super Admin') {
      showToast('Only Super Admin can unlock Qatar Labour Law salary confidentiality.');
      return;
    }
    const modDef = SYSTEM_MODULES.find(m => m.id === moduleId);
    const subIds = modDef?.subModules?.filter(s => s.isSalaryConfidential).map(s => s.id) || [];
    setRoleUnlockDrafts(prev => {
      const existing = prev[selectedRole] ?? roleSalaryUnlocks[selectedRole] ?? [];
      const nextList = Array.from(new Set([...existing, moduleId, ...subIds]));
      return { ...prev, [selectedRole]: nextList };
    });
    setRoleDrafts(prev => {
      const roleMap = { ...(prev[selectedRole] || roleModuleAccessLevels[selectedRole] || DEFAULT_ROLE_ACCESS_LEVELS[selectedRole] || {}) };
      if (!roleMap[moduleId] || roleMap[moduleId] === 'none') {
        roleMap[moduleId] = 'view';
      }
      return { ...prev, [selectedRole]: roleMap };
    });
    setRoleDraftChanged(true);
    showToast(`Unlocked "${moduleLabel || modDef?.label || moduleId}" for ${selectedRole}. Select View or Edit & Modify, then click Save.`);
  };

  const handleLockSalaryModuleForRole = (moduleId: string, moduleLabel?: string) => {
    if (!isOperatorSuperAdmin || selectedRole === 'Super Admin') {
      showToast('Only Super Admin can lock or unlock salary confidentiality.');
      return;
    }
    const modDef = SYSTEM_MODULES.find(m => m.id === moduleId);
    const idsToRemove = new Set<string>([moduleId, ...(modDef?.subModules?.map(s => s.id) || [])]);
    setRoleUnlockDrafts(prev => {
      const existing = prev[selectedRole] ?? roleSalaryUnlocks[selectedRole] ?? [];
      return { ...prev, [selectedRole]: existing.filter(id => !idsToRemove.has(id)) };
    });
    setRoleDrafts(prev => {
      const roleMap = { ...(prev[selectedRole] || roleModuleAccessLevels[selectedRole] || DEFAULT_ROLE_ACCESS_LEVELS[selectedRole] || {}) };
      if (SYSTEM_MODULES.some(m => m.id === moduleId)) {
        roleMap[moduleId] = 'none';
      }
      return { ...prev, [selectedRole]: roleMap };
    });
    setRoleDraftChanged(true);
    showToast(`Re-locked "${moduleLabel || modDef?.label || moduleId}" under Salary Confidentiality for ${selectedRole}. Click Save to apply.`);
  };

  const handleToggleAllConfidentialForRole = (unlock: boolean) => {
    if (!isOperatorSuperAdmin || selectedRole === 'Super Admin') {
      showToast('Only Super Admin can unlock or lock salary confidentiality.');
      return;
    }
    const allConfidentialIds: string[] = [];
    const confidentialTopModIds: string[] = [];
    SYSTEM_MODULES.forEach(mod => {
      if (mod.isSalaryConfidential) {
        allConfidentialIds.push(mod.id);
        confidentialTopModIds.push(mod.id);
      }
      mod.subModules?.forEach(sub => {
        if (sub.isSalaryConfidential) allConfidentialIds.push(sub.id);
      });
    });

    setRoleUnlockDrafts(prev => ({
      ...prev,
      [selectedRole]: unlock ? Array.from(new Set(allConfidentialIds)) : []
    }));

    setRoleDrafts(prev => {
      const roleMap = { ...(prev[selectedRole] || roleModuleAccessLevels[selectedRole] || DEFAULT_ROLE_ACCESS_LEVELS[selectedRole] || {}) };
      confidentialTopModIds.forEach(mId => {
        if (unlock) {
          if (!roleMap[mId] || roleMap[mId] === 'none') roleMap[mId] = 'view';
        } else {
          roleMap[mId] = 'none';
        }
      });
      return { ...prev, [selectedRole]: roleMap };
    });
    setRoleDraftChanged(true);
    showToast(
      unlock
        ? `Unlocked all confidential salary & payroll modules for ${selectedRole}. Choose View/Edit levels and click Save.`
        : `Re-locked all confidential salary & payroll modules for ${selectedRole}. Click Save to apply.`
    );
  };

  // Handle Main Module Level Change for Selected Role (cascades cleanly to unlocked sub-modules)
  const handleRoleModuleLevelChange = (moduleId: string, level: ModuleAccessLevel) => {
    if (selectedRole === 'Super Admin') {
      showToast('Super Admin role must always maintain full Edit & Modify privileges.');
      return;
    }
    const modDef = SYSTEM_MODULES.find(m => m.id === moduleId);
    setRoleDrafts(prev => ({
      ...prev,
      [selectedRole]: {
        ...(prev[selectedRole] || DEFAULT_ROLE_ACCESS_LEVELS[selectedRole] || {}),
        [moduleId]: level
      }
    }));
    if (modDef?.subModules?.length) {
      setRoleSubDrafts(prev => {
        const currentRoleSubs = { ...(prev[selectedRole] ?? roleSubModuleAccessLevels[selectedRole] ?? {}) };
        modDef.subModules!.forEach(sub => {
          const subUnlocked = !sub.isSalaryConfidential
            || isSelectedRoleNativeSalary
            || activeRoleUnlockedSalaryIds.includes(sub.id)
            || activeRoleUnlockedSalaryIds.includes(moduleId);
          currentRoleSubs[sub.id] = subUnlocked ? level : 'none';
        });
        return { ...prev, [selectedRole]: currentRoleSubs };
      });
    }
    setRoleDraftChanged(true);
  };

  // Handle individual Sub-Module Level Change for Selected Role
  const handleRoleSubModuleLevelChange = (parentModuleId: string, subModuleId: string, level: ModuleAccessLevel) => {
    if (selectedRole === 'Super Admin') {
      showToast('Super Admin role must always maintain full Edit & Modify privileges.');
      return;
    }
    setRoleSubDrafts(prev => {
      const currentRoleSubs = { ...(prev[selectedRole] ?? roleSubModuleAccessLevels[selectedRole] ?? {}) };
      currentRoleSubs[subModuleId] = level;
      return { ...prev, [selectedRole]: currentRoleSubs };
    });
    // Ensure parent module is at least 'view' when enabling a sub-module so it is reachable
    if (level !== 'none') {
      const currentParent = activeRoleLevels[parentModuleId] || 'none';
      if (currentParent === 'none') {
        setRoleDrafts(prev => ({
          ...prev,
          [selectedRole]: {
            ...(prev[selectedRole] || DEFAULT_ROLE_ACCESS_LEVELS[selectedRole] || {}),
            [parentModuleId]: 'view'
          }
        }));
      }
    }
    setRoleDraftChanged(true);
  };

  // Bulk role operations
  const handleBulkRoleAction = (action: 'all-edit' | 'all-view' | 'all-none' | 'reset-default') => {
    if (selectedRole === 'Super Admin') {
      showToast('Super Admin role cannot be restricted.');
      return;
    }

    if (action === 'reset-default') {
      const def = DEFAULT_ROLE_ACCESS_LEVELS[selectedRole] || {};
      setRoleDrafts(prev => ({ ...prev, [selectedRole]: { ...def } }));
      setRoleSubDrafts(prev => {
        const next = { ...prev };
        delete next[selectedRole];
        return next;
      });
      setRoleUnlockDrafts(prev => ({ ...prev, [selectedRole]: [] }));
      setRoleDraftChanged(true);
      showToast(`Reset permissions & salary locks for ${selectedRole} to system defaults.`);
      return;
    }

    const targetLevel: ModuleAccessLevel = action === 'all-edit' ? 'edit' : (action === 'all-view' ? 'view' : 'none');
    const updated: Record<string, ModuleAccessLevel> = {};
    const updatedSubs: Record<string, ModuleAccessLevel> = {};
    SYSTEM_MODULES.forEach(mod => {
      const isRestricted = (mod.isSalaryConfidential || SALARY_CONFIDENTIAL_MODULE_IDS.has(mod.id))
        && !isSelectedRoleNativeSalary
        && !activeRoleUnlockedSalaryIds.includes(mod.id);
      const effectiveModLevel: ModuleAccessLevel = isRestricted && targetLevel !== 'none' ? 'none' : targetLevel;
      updated[mod.id] = effectiveModLevel;
      mod.subModules?.forEach(sub => {
        const subRestricted = Boolean(sub.isSalaryConfidential)
          && !isSelectedRoleNativeSalary
          && !activeRoleUnlockedSalaryIds.includes(sub.id)
          && !activeRoleUnlockedSalaryIds.includes(mod.id);
        updatedSubs[sub.id] = subRestricted && targetLevel !== 'none' ? 'none' : effectiveModLevel;
      });
    });

    setRoleDrafts(prev => ({ ...prev, [selectedRole]: updated }));
    setRoleSubDrafts(prev => ({ ...prev, [selectedRole]: updatedSubs }));
    setRoleDraftChanged(true);
    showToast(`Updated all modules & sub-modules for ${selectedRole} to "${targetLevel.toUpperCase()}". Remember to click Save.`);
  };

  // Save Role Permissions (Main + Sub-Modules)
  const handleSaveRolePermissions = () => {
    const draft = roleDrafts[selectedRole] || roleModuleAccessLevels[selectedRole] || {};
    const subDraft = roleSubDrafts[selectedRole] ?? roleSubModuleAccessLevels[selectedRole] ?? {};
    const unlocks = isOperatorSuperAdmin ? activeRoleUnlockedSalaryIds : undefined;
    updateRoleModuleAccessLevels(selectedRole, draft, subDraft, unlocks);
    setRoleDraftChanged(false);
    showToast(`Successfully saved and synced module & sub-module permissions for ${selectedRole}!`);
  };

  // Selected Employee for Overrides
  const selectedEmployee = useMemo(() => {
    return employees.find(e => e.id === selectedEmpId || e.empNo === selectedEmpId);
  }, [employees, selectedEmpId]);

  // Load employee custom privileges into draft when employee selection changes
  const handleSelectEmployee = (empId: string) => {
    setSelectedEmpId(empId);
    const emp = employees.find(e => e.id === empId || e.empNo === empId);
    if (emp) {
      setEmpDraftOverrides(emp.customPrivileges?.moduleAccess ? { ...emp.customPrivileges.moduleAccess } : {});
      setEmpDraftSubOverrides(emp.customPrivileges?.subModuleAccess ? { ...emp.customPrivileges.subModuleAccess } : {});
      setEmpDraftUnlockedSalaryMods(emp.customPrivileges?.unlockedSalaryModules ? [...emp.customPrivileges.unlockedSalaryModules] : []);
      setEmpOverrideNotes(emp.customPrivileges?.notes || '');
      setEmpDraftChanged(false);
    }
  };

  // Handle Employee Module Override
  const handleEmpModuleOverride = (moduleId: string, level: ModuleAccessLevel | 'inherit') => {
    setEmpDraftOverrides(prev => {
      const next = { ...prev };
      if (level === 'inherit') {
        delete next[moduleId];
      } else {
        next[moduleId] = level;
      }
      return next;
    });
    setEmpDraftChanged(true);
  };

  const handleEmpUnlockSalaryModule = (moduleId: string, moduleLabel?: string) => {
    if (!isOperatorSuperAdmin || !selectedEmployee) {
      showToast('Only Super Admin can unlock salary confidentiality for a user.');
      return;
    }
    setEmpDraftUnlockedSalaryMods(prev => Array.from(new Set([...prev, moduleId])));
    setEmpDraftOverrides(prev => {
      if (!prev[moduleId] || prev[moduleId] === 'none') {
        return { ...prev, [moduleId]: 'view' };
      }
      return prev;
    });
    setEmpDraftChanged(true);
    showToast(`Unlocked "${moduleLabel || moduleId}" for ${selectedEmployee.name}. Click Save Employee Privileges to apply.`);
  };

  const handleEmpLockSalaryModule = (moduleId: string, moduleLabel?: string) => {
    if (!isOperatorSuperAdmin || !selectedEmployee) return;
    setEmpDraftUnlockedSalaryMods(prev => prev.filter(id => id !== moduleId));
    setEmpDraftOverrides(prev => {
      const next = { ...prev };
      delete next[moduleId];
      return next;
    });
    setEmpDraftChanged(true);
    showToast(`Re-locked "${moduleLabel || moduleId}" for ${selectedEmployee.name}.`);
  };

  // Handle Employee Sub-Module Override
  const handleEmpSubModuleOverride = (subModuleId: string, level: ModuleAccessLevel | 'inherit') => {
    setEmpDraftSubOverrides(prev => {
      const next = { ...prev };
      if (level === 'inherit') {
        delete next[subModuleId];
      } else {
        next[subModuleId] = level;
      }
      return next;
    });
    setEmpDraftChanged(true);
  };

  // Save Employee Custom Privileges
  const handleSaveEmployeeOverrides = () => {
    if (!selectedEmployee) return;

    const payload: UserCustomPrivileges = {
      moduleAccess: empDraftOverrides,
      subModuleAccess: empDraftSubOverrides,
      unlockedSalaryModules: empDraftUnlockedSalaryMods,
      salaryConfidentialUnlocked: empDraftUnlockedSalaryMods.length > 0,
      notes: empOverrideNotes.trim(),
      updatedBy: currentUser?.name || 'Super Admin',
      updatedAt: new Date().toISOString()
    };

    updateEmployeeCustomPrivileges(selectedEmployee.id, payload);
    setEmpDraftChanged(false);
    showToast(`Custom privileges updated for ${selectedEmployee.name} (${selectedEmployee.empNo})!`);
  };

  // Reset Employee to Role Baseline
  const handleResetEmployeeToRole = () => {
    if (!selectedEmployee) return;
    if (confirm(`Are you sure you want to revoke all custom privilege overrides for ${selectedEmployee.name} and restore baseline permissions for ${selectedEmployee.role}?`)) {
      resetEmployeePrivilegesToRole(selectedEmployee.id);
      setEmpDraftOverrides({});
      setEmpDraftSubOverrides({});
      setEmpDraftUnlockedSalaryMods([]);
      setEmpOverrideNotes('');
      setEmpDraftChanged(false);
      showToast(`Privileges for ${selectedEmployee.name} reset to ${selectedEmployee.role} baseline.`);
    }
  };

  // Toggle Module Expanded state for sub-modules
  const toggleModuleExpand = (modId: string) => {
    setExpandedModules(prev => ({ ...prev, [modId]: !prev[modId] }));
  };

  // Filtered Modules for Tab 1
  const filteredSystemModules = useMemo(() => {
    return SYSTEM_MODULES.filter(mod => {
      const matchCat = roleCategoryFilter === 'All Categories' || mod.category === roleCategoryFilter;
      const matchSearch = roleSearchTerm === '' || 
        mod.label.toLowerCase().includes(roleSearchTerm.toLowerCase()) || 
        mod.description.toLowerCase().includes(roleSearchTerm.toLowerCase()) ||
        mod.id.toLowerCase().includes(roleSearchTerm.toLowerCase()) ||
        (mod.subModules && mod.subModules.some(s => s.label.toLowerCase().includes(roleSearchTerm.toLowerCase())));
      return matchCat && matchSearch;
    });
  }, [roleCategoryFilter, roleSearchTerm]);

  // Employees with Active Overrides (for Tab 3 Audit)
  const employeesWithOverrides = useMemo(() => {
    return employees.filter(e => {
      const hasMods = e.customPrivileges?.moduleAccess && Object.keys(e.customPrivileges.moduleAccess).length > 0;
      const hasSubs = e.customPrivileges?.subModuleAccess && Object.keys(e.customPrivileges.subModuleAccess).length > 0;
      return hasMods || hasSubs;
    });
  }, [employees]);

  // Filtered Audit Employees
  const filteredAuditEmployees = useMemo(() => {
    if (!auditSearchQuery) return employeesWithOverrides;
    const q = auditSearchQuery.toLowerCase();
    return employeesWithOverrides.filter(e => 
      e.name.toLowerCase().includes(q) || 
      e.empNo.toLowerCase().includes(q) || 
      e.department.toLowerCase().includes(q) || 
      e.role.toLowerCase().includes(q) ||
      (e.customPrivileges?.notes && e.customPrivileges.notes.toLowerCase().includes(q))
    );
  }, [employeesWithOverrides, auditSearchQuery]);

  // Filtered Employee list for Tab 2 selector
  const filteredEmployeePickerList = useMemo(() => {
    if (!empSearchQuery) return employees;
    const q = empSearchQuery.toLowerCase();
    return employees.filter(e => 
      e.name.toLowerCase().includes(q) || 
      e.empNo.toLowerCase().includes(q) || 
      e.department.toLowerCase().includes(q) || 
      e.designation.toLowerCase().includes(q) ||
      e.role.toLowerCase().includes(q)
    );
  }, [employees, empSearchQuery]);

  const selectedRoleMeta = ALL_ROLES.find(r => r.role === selectedRole) || ALL_ROLES[0];

  return (
    <div className="space-y-6 pb-20 animate-fade-in text-slate-100">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-6 right-6 z-50 flex items-center gap-3 bg-emerald-500/90 text-white px-5 py-3 rounded-xl shadow-2xl backdrop-blur-md border border-emerald-400 animate-slide-in">
          <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
          <span className="text-sm font-semibold">{toastMessage}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="relative overflow-hidden bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 shadow-2xl">
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-80 h-80 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 -mb-16 w-72 h-72 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-cyan-500/10 border border-cyan-500/30 rounded-full text-cyan-400 text-xs font-bold uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5" />
              Enterprise Role-Based Access Control (RBAC)
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight flex items-center gap-3">
              Backend User Roles & Privileges Settings
            </h1>
            <p className="text-slate-400 text-sm max-w-3xl leading-relaxed">
              Super Admin backend console to configure user role baseline visibility, granular read & write permissions (None, View Only, Edit & Modify), and grant custom module/sub-module privilege overrides to specified users or individual employees.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="px-4 py-2.5 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center font-bold">
                <Key className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[11px] text-slate-400 uppercase font-semibold">Active Operator</div>
                <div className="text-sm font-bold text-white flex items-center gap-1.5">
                  {currentUser?.name || 'Administrator'}
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/30 text-purple-300 font-semibold border border-purple-500/40">
                    {currentRole}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Tab Navigation Navigation Bar */}
        <div className="mt-8 pt-4 border-t border-slate-800 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveTab('roles')}
            className={`px-5 py-2.5 rounded-xl font-bold text-xs md:text-sm flex items-center gap-2.5 transition shadow-sm ${
              activeTab === 'roles'
                ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-cyan-500/25'
                : 'bg-slate-800/60 text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-700/60'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>1. System Role Default Permissions</span>
          </button>

          <button
            onClick={() => setActiveTab('overrides')}
            className={`px-5 py-2.5 rounded-xl font-bold text-xs md:text-sm flex items-center gap-2.5 transition shadow-sm ${
              activeTab === 'overrides'
                ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-cyan-500/25'
                : 'bg-slate-800/60 text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-700/60'
            }`}
          >
            <UserCog className="w-4 h-4" />
            <span>2. Specified User & Employee Overrides</span>
            {employeesWithOverrides.length > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-amber-500/30 text-amber-300 font-extrabold border border-amber-500/40">
                {employeesWithOverrides.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('audit')}
            className={`px-5 py-2.5 rounded-xl font-bold text-xs md:text-sm flex items-center gap-2.5 transition shadow-sm ${
              activeTab === 'audit'
                ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-cyan-500/25'
                : 'bg-slate-800/60 text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-700/60'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>3. RBAC Security Audit Matrix</span>
          </button>

          {currentRole === 'Super Admin' && (
            <button
              onClick={() => setActiveTab('license')}
              className={`px-5 py-2.5 rounded-xl font-bold text-xs md:text-sm flex items-center gap-2.5 transition shadow-sm ${
                activeTab === 'license'
                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-cyan-500/25'
                  : 'bg-slate-800/60 text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-700/60'
              }`}
            >
              <Gauge className="w-4 h-4" />
              <span>4. Super Admin Licensing & Tier Control</span>
              <span className={`px-2 py-0.5 text-[10px] rounded-full font-mono font-extrabold border ${
                isUnlimitedTier 
                  ? 'bg-purple-500/30 text-purple-300 border-purple-500/40' 
                  : 'bg-emerald-500/30 text-emerald-300 border-emerald-500/40'
              }`}>
                {isUnlimitedTier ? 'Unlimited' : `${tenantActiveMetrics.activeCount}/${maxEmployeeLimitInput}`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: SYSTEM ROLE DEFAULT PERMISSIONS                                    */}
      {/* ========================================================================= */}
      {activeTab === 'roles' && (
        <div className="space-y-6">
          {/* Role Picker Strip */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold uppercase text-slate-400 tracking-wider flex items-center gap-1.5">
                <Users className="w-4 h-4 text-cyan-400" />
                Select System Role to Configure Permissions
              </label>
              <span className="text-xs text-slate-400">
                Choose a role below to configure which modules are visible and their baseline access rights.
              </span>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {ALL_ROLES.map(({ role, title, badgeColor }) => {
                const isSelected = selectedRole === role;
                return (
                  <button
                    key={role}
                    onClick={() => {
                      if (roleDraftChanged) {
                        if (!confirm(`You have unsaved changes for ${selectedRole}. Switch without saving?`)) return;
                      }
                      setSelectedRole(role);
                      setRoleDraftChanged(false);
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 border ${
                      isSelected
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow-md font-extrabold ring-2 ring-cyan-500/30'
                        : 'bg-slate-800/80 text-slate-300 border-slate-700/80 hover:bg-slate-750 hover:text-white'
                    }`}
                  >
                    <span>{title}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Role Card & Meta */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
                  <span>{selectedRoleMeta.title}</span>
                </h2>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${selectedRoleMeta.badgeColor}`}>
                  {selectedRoleMeta.category}
                </span>
                {selectedRole === 'Super Admin' && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    Full Unrestricted Root
                  </span>
                )}
              </div>
              <p className="text-slate-400 text-xs md:text-sm leading-relaxed max-w-3xl">
                {selectedRoleMeta.description}
              </p>
            </div>

            {/* Quick Bulk Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {isOperatorSuperAdmin && selectedRole !== 'Super Admin' && !isSelectedRoleNativeSalary && (
                <>
                  <button
                    type="button"
                    onClick={() => handleToggleAllConfidentialForRole(true)}
                    className="px-3 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                    title="Unlock Qatar Labour Law Salary Confidentiality modules so you can assign them to this role"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Unlock Confidential Modules</span>
                  </button>
                  {activeRoleUnlockedSalaryIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleToggleAllConfidentialForRole(false)}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-rose-950/40 text-amber-300 border border-slate-700 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                      title="Re-lock all salary confidential modules for this role"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Re-Lock Confidential</span>
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => handleBulkRoleAction('all-edit')}
                disabled={selectedRole === 'Super Admin'}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition disabled:opacity-50"
              >
                Set All Edit
              </button>
              <button
                type="button"
                onClick={() => handleBulkRoleAction('all-view')}
                disabled={selectedRole === 'Super Admin'}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition disabled:opacity-50"
              >
                Set All View
              </button>
              <button
                type="button"
                onClick={() => handleBulkRoleAction('all-none')}
                disabled={selectedRole === 'Super Admin'}
                className="px-3 py-1.5 bg-slate-800 hover:bg-rose-950/40 text-rose-300 border border-rose-900/40 rounded-xl text-xs font-semibold transition disabled:opacity-50"
              >
                Hide All
              </button>
              <button
                type="button"
                onClick={() => handleBulkRoleAction('reset-default')}
                disabled={selectedRole === 'Super Admin'}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Defaults
              </button>
              <button
                type="button"
                onClick={() => {
                  const modsWithSubs = SYSTEM_MODULES.filter(m => m.subModules && m.subModules.length > 0);
                  const allOpen = modsWithSubs.every(m => !!expandedModules[m.id]);
                  if (allOpen) {
                    setExpandedModules({});
                  } else {
                    const next: Record<string, boolean> = {};
                    modsWithSubs.forEach(m => { next[m.id] = true; });
                    setExpandedModules(next);
                  }
                }}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                {SYSTEM_MODULES.filter(m => m.subModules && m.subModules.length > 0).every(m => !!expandedModules[m.id])
                  ? 'Collapse All Sub-Modules'
                  : 'Expand All Sub-Modules'}
              </button>
            </div>
          </div>

          {/* Filter and Search Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search modules or sub-modules (e.g., 'leaves', 'payroll', 'petty cash', 'dcf')..."
                value={roleSearchTerm}
                onChange={e => setRoleSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs md:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500"
              />
              {roleSearchTerm && (
                <button
                  onClick={() => setRoleSearchTerm('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <Filter className="w-4 h-4 text-slate-500 flex-shrink-0" />
              {MODULE_CATEGORIES.map(cat => (
                <button
                  key={cat}
                  onClick={() => setRoleCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                    roleCategoryFilter === cat
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Modules Permission Table / Cards */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-950/80 border-b border-slate-800 text-[11px] font-bold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4 w-12 text-center">Status</th>
                    <th className="py-3.5 px-4 min-w-[240px]">Module Name & Description</th>
                    <th className="py-3.5 px-4 min-w-[160px]">Category</th>
                    <th className="py-3.5 px-4 min-w-[320px] text-center">Access Level (Visibility & Rights)</th>
                    <th className="py-3.5 px-4 w-32 text-right">Sub-Modules</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs">
                  {filteredSystemModules.map(mod => {
                    const isExplicitlyUnlocked = activeRoleUnlockedSalaryIds.includes(mod.id);
                    const isSalaryRestricted = Boolean(mod.isSalaryConfidential && !isSelectedRoleNativeSalary && !isExplicitlyUnlocked);
                    const currentLevel: ModuleAccessLevel = isSalaryRestricted ? 'none' : (activeRoleLevels[mod.id] || 'none');
                    const isVisible = currentLevel !== 'none';
                    const isExpanded = !!expandedModules[mod.id];

                    return (
                      <React.Fragment key={mod.id}>
                        <tr className={`transition hover:bg-slate-800/40 ${!isVisible ? 'opacity-65 bg-slate-950/30' : ''}`}>
                          {/* Visibility Status Icon */}
                          <td className="py-3.5 px-4 text-center">
                            {isVisible ? (
                              <div className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" title="Module is Visible in Sidebar">
                                <Eye className="w-4 h-4" />
                              </div>
                            ) : (
                              <div className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/20" title="Module is Hidden from Sidebar">
                                <Lock className="w-4 h-4" />
                              </div>
                            )}
                          </td>

                          {/* Module Label */}
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-white text-sm flex items-center gap-2 flex-wrap">
                              {mod.label}
                              {mod.isSalaryConfidential && (
                                isExplicitlyUnlocked && !isSelectedRoleNativeSalary ? (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30" title="Unlocked by Super Admin override">
                                    <Unlock className="w-2.5 h-2.5" />
                                    Unlocked for {selectedRole}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30" title="Confidential Salary & Payroll Module">
                                    <Lock className="w-2.5 h-2.5" />
                                    Confidential
                                  </span>
                                )
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {mod.description}
                            </div>
                          </td>

                          {/* Category Badge */}
                          <td className="py-3.5 px-4">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                              {mod.category}
                            </span>
                          </td>

                          {/* Access Level Selector */}
                          <td className="py-3.5 px-4">
                            {selectedRole === 'Super Admin' ? (
                              <div className="flex items-center justify-center gap-2 py-1 text-xs font-bold text-purple-400 bg-purple-500/10 border border-purple-500/20 rounded-xl">
                                <Unlock className="w-3.5 h-3.5" />
                                Full Unrestricted Access (System Core)
                              </div>
                            ) : isSalaryRestricted ? (
                              isOperatorSuperAdmin ? (
                                <div className="flex items-center justify-between gap-2 py-1 px-2.5 text-[11px] font-bold text-amber-400/90 bg-amber-500/10 border border-amber-500/25 rounded-xl">
                                  <span className="flex items-center gap-1.5 min-w-0" title="Salary confidentiality governs payroll & ctc records">
                                    <Lock className="w-3 h-3 text-amber-400 shrink-0" />
                                    <span className="truncate">Locked by Qatar Labour Law Salary Confidentiality</span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleUnlockSalaryModuleForRole(mod.id, mod.label)}
                                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-[10px] transition shadow-sm cursor-pointer"
                                    title={`Unlock ${mod.label} and assign access to ${selectedRole}`}
                                  >
                                    <Unlock className="w-3 h-3" />
                                    <span>Unlock</span>
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-center gap-1.5 py-1 text-[11px] font-bold text-amber-400/90 bg-amber-500/10 border border-amber-500/20 rounded-xl" title="Salary confidentiality governs payroll & ctc records">
                                  <Lock className="w-3 h-3 text-amber-400" />
                                  Locked by Qatar Labour Law Salary Confidentiality
                                </div>
                              )
                            ) : (
                              <div className="space-y-1.5">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1 bg-slate-950 rounded-xl border border-slate-800">
                                  <button
                                    type="button"
                                    onClick={() => handleRoleModuleLevelChange(mod.id, 'none')}
                                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1.5 ${
                                      currentLevel === 'none'
                                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-sm'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                                    }`}
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span>Hidden (None)</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleRoleModuleLevelChange(mod.id, 'view')}
                                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1.5 ${
                                      currentLevel === 'view'
                                        ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40 shadow-sm'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                                    }`}
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>View Only</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleRoleModuleLevelChange(mod.id, 'edit')}
                                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1.5 ${
                                      currentLevel === 'edit'
                                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                                    }`}
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>Edit & Modify</span>
                                  </button>
                                </div>
                                {mod.isSalaryConfidential && !isSelectedRoleNativeSalary && isExplicitlyUnlocked && isOperatorSuperAdmin && (
                                  <div className="flex items-center justify-between px-2 py-0.5 text-[10px] text-emerald-300/90">
                                    <span className="flex items-center gap-1 font-semibold">
                                      <Unlock className="w-2.5 h-2.5" />
                                      Super Admin Salary Unlock Active
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleLockSalaryModuleForRole(mod.id, mod.label)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-950/60 text-amber-300 hover:text-rose-200 border border-slate-700 font-bold cursor-pointer"
                                    >
                                      <Lock className="w-2.5 h-2.5" />
                                      <span>Re-Lock</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </td>

                          {/* Sub-modules count & expand button */}
                          <td className="py-3.5 px-4 text-right">
                            {mod.subModules && mod.subModules.length > 0 ? (() => {
                              const activeSubCount = mod.subModules.filter(sub => {
                                const subUnlocked = !sub.isSalaryConfidential
                                  || isSelectedRoleNativeSalary
                                  || activeRoleUnlockedSalaryIds.includes(sub.id)
                                  || activeRoleUnlockedSalaryIds.includes(mod.id);
                                if (!subUnlocked || currentLevel === 'none') return false;
                                const subLevel = activeRoleSubLevels[sub.id] !== undefined
                                  ? activeRoleSubLevels[sub.id]
                                  : currentLevel;
                                return subLevel !== 'none';
                              }).length;
                              return (
                                <button
                                  type="button"
                                  onClick={() => toggleModuleExpand(mod.id)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 text-[11px] font-semibold transition cursor-pointer"
                                >
                                  <span>{activeSubCount}/{mod.subModules.length} Sub</span>
                                  {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                </button>
                              );
                            })() : (
                              <span className="text-slate-600 text-[11px]">—</span>
                            )}
                          </td>
                        </tr>

                        {/* Expandable Sub-Modules List — Individually Assignable */}
                        {isExpanded && mod.subModules && mod.subModules.length > 0 && (
                          <tr className="bg-slate-950/60 border-b border-slate-800/80">
                            <td colSpan={5} className="p-4 pl-12">
                              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                                    <Layers className="w-3.5 h-3.5 text-cyan-400" />
                                    Sub-Modules of {mod.label} ({mod.subModules.length})
                                  </div>
                                  {selectedRole !== 'Super Admin' && !isSalaryRestricted && (
                                    <div className="flex items-center gap-1.5 text-[10px]">
                                      <span className="text-slate-500 font-semibold">Assign All:</span>
                                      <button
                                        type="button"
                                        onClick={() => handleRoleModuleLevelChange(mod.id, 'none')}
                                        className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 font-bold cursor-pointer"
                                      >
                                        Hide All
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRoleModuleLevelChange(mod.id, 'view')}
                                        className="px-2 py-0.5 rounded bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/30 font-bold cursor-pointer"
                                      >
                                        View All
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRoleModuleLevelChange(mod.id, 'edit')}
                                        className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-bold cursor-pointer"
                                      >
                                        Edit All
                                      </button>
                                    </div>
                                  )}
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                  {mod.subModules.map(sub => {
                                    const subUnlocked = !sub.isSalaryConfidential
                                      || isSelectedRoleNativeSalary
                                      || activeRoleUnlockedSalaryIds.includes(sub.id)
                                      || activeRoleUnlockedSalaryIds.includes(mod.id);
                                    const explicitSubLevel = activeRoleSubLevels[sub.id];
                                    const effectiveSubLevel: ModuleAccessLevel = !subUnlocked
                                      ? 'none'
                                      : currentLevel === 'none'
                                      ? 'none'
                                      : explicitSubLevel !== undefined
                                      ? explicitSubLevel
                                      : currentLevel;
                                    const hasCustomSub = explicitSubLevel !== undefined && explicitSubLevel !== currentLevel;
                                    return (
                                      <div 
                                        key={sub.id} 
                                        className={`p-3 rounded-lg bg-slate-950/80 border space-y-2 ${
                                          hasCustomSub ? 'border-cyan-500/40' : 'border-slate-800/80'
                                        }`}
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="min-w-0">
                                            <div className="font-bold text-slate-200 text-xs flex items-center gap-1.5 flex-wrap">
                                              <span>{sub.label}</span>
                                              {hasCustomSub && (
                                                <span className="text-[9px] px-1 py-0.2 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-bold">
                                                  Custom
                                                </span>
                                              )}
                                            </div>
                                            <div className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">
                                              {sub.description}
                                            </div>
                                          </div>
                                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                            effectiveSubLevel === 'edit'
                                              ? 'bg-emerald-500/20 text-emerald-300'
                                              : effectiveSubLevel === 'view'
                                              ? 'bg-blue-500/20 text-blue-300'
                                              : 'bg-rose-500/20 text-rose-300'
                                          }`}>
                                            {!subUnlocked ? 'Locked' : effectiveSubLevel === 'edit' ? 'Edit' : effectiveSubLevel === 'view' ? 'View' : 'Hidden'}
                                          </span>
                                        </div>

                                        {/* Sub-module independent assignment controls */}
                                        {selectedRole === 'Super Admin' ? (
                                          <div className="text-[10px] text-purple-300/90 font-semibold bg-purple-500/10 border border-purple-500/20 rounded-md px-2 py-1 text-center">
                                            Full Access (System Core)
                                          </div>
                                        ) : subUnlocked ? (
                                          <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-900 rounded-lg border border-slate-800">
                                            {(['none', 'view', 'edit'] as ModuleAccessLevel[]).map(lvl => (
                                              <button
                                                key={lvl}
                                                type="button"
                                                onClick={() => handleRoleSubModuleLevelChange(mod.id, sub.id, lvl)}
                                                className={`py-1 px-1.5 rounded text-[10px] font-bold transition cursor-pointer ${
                                                  effectiveSubLevel === lvl
                                                    ? lvl === 'edit'
                                                      ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-500/40'
                                                      : lvl === 'view'
                                                      ? 'bg-blue-500/25 text-blue-200 border border-blue-500/40'
                                                      : 'bg-rose-500/25 text-rose-200 border border-rose-500/40'
                                                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                                                }`}
                                              >
                                                {lvl === 'none' ? 'Hidden' : lvl === 'view' ? 'View' : 'Edit'}
                                              </button>
                                            ))}
                                          </div>
                                        ) : (
                                          <div className="text-[10px] text-amber-400/90 font-semibold bg-amber-500/10 border border-amber-500/20 rounded-md px-2 py-1 flex items-center justify-center gap-1">
                                            <Lock className="w-2.5 h-2.5" />
                                            Confidential Locked
                                          </div>
                                        )}

                                        {sub.isSalaryConfidential && !isSelectedRoleNativeSalary && isOperatorSuperAdmin && selectedRole !== 'Super Admin' && (
                                          <div className="pt-0.5 flex items-center justify-end">
                                            {subUnlocked ? (
                                              <button
                                                type="button"
                                                onClick={() => handleLockSalaryModuleForRole(sub.id, sub.label)}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-950/60 text-amber-300 text-[10px] font-bold border border-slate-700 cursor-pointer"
                                              >
                                                <Lock className="w-2.5 h-2.5" />
                                                <span>Re-Lock</span>
                                              </button>
                                            ) : (
                                              <button
                                                type="button"
                                                onClick={() => handleUnlockSalaryModuleForRole(sub.id, sub.label)}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-extrabold cursor-pointer"
                                              >
                                                <Unlock className="w-2.5 h-2.5" />
                                                <span>Unlock</span>
                                              </button>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Sticky Save Bar */}
          {roleDraftChanged && (
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900/95 border border-cyan-500/50 rounded-2xl px-6 py-4 shadow-2xl backdrop-blur-xl flex items-center gap-4 animate-bounce-subtle">
              <div className="flex items-center gap-2 text-sm text-cyan-300 font-semibold">
                <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0" />
                <span>You have unsaved permission changes for <strong>{selectedRole}</strong>.</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRoleDrafts(prev => ({ ...prev, [selectedRole]: { ...(roleModuleAccessLevels[selectedRole] || {}) } }));
                    setRoleUnlockDrafts(prev => ({ ...prev, [selectedRole]: [...(roleSalaryUnlocks[selectedRole] || [])] }));
                    setRoleDraftChanged(false);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-bold transition"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={handleSaveRolePermissions}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-extrabold text-xs flex items-center gap-2 shadow-lg shadow-cyan-500/25 transition"
                >
                  <Save className="w-4 h-4" />
                  Save Role Permissions
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: SPECIFIED USER & EMPLOYEE PRIVILEGE OVERRIDES                     */}
      {/* ========================================================================= */}
      {activeTab === 'overrides' && (
        <div className="space-y-6">
          {/* Employee Picker Header */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-1">
                <h3 className="text-sm font-bold uppercase text-slate-300 tracking-wider flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-cyan-400" />
                  Select User / Employee for Custom Privilege Overrides
                </h3>
                <p className="text-xs text-slate-400">
                  Grant individual staff extra view, edit & modify rights to specific modules without altering their system role for the entire department.
                </p>
              </div>

              {selectedEmployee && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetEmployeeToRole}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-semibold transition flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset to Role Baseline
                  </button>
                </div>
              )}
            </div>

            {/* Search Bar for Employees */}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search staff by Name, Employee # (e.g. 1000, 3641), Department or Designation..."
                value={empSearchQuery}
                onChange={e => setEmpSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs md:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            {/* Quick Picker Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 max-h-40 flex-wrap">
              {filteredEmployeePickerList.slice(0, 15).map(emp => {
                const isSelected = selectedEmpId === emp.id || selectedEmpId === emp.empNo;
                const hasOverrides = emp.customPrivileges?.moduleAccess && Object.keys(emp.customPrivileges.moduleAccess).length > 0;
                return (
                  <button
                    key={emp.id}
                    onClick={() => handleSelectEmployee(emp.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-2 border ${
                      isSelected
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-extrabold shadow'
                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800'
                    }`}
                  >
                    <span>{emp.name}</span>
                    <span className="text-[10px] opacity-75">#{emp.empNo}</span>
                    {hasOverrides && (
                      <span className="w-2 h-2 rounded-full bg-amber-400" title="Custom privileges active" />
                    )}
                  </button>
                );
              })}
              {filteredEmployeePickerList.length > 15 && (
                <span className="text-xs text-slate-500 px-2 py-1">
                  +{filteredEmployeePickerList.length - 15} more (use search to narrow)
                </span>
              )}
            </div>
          </div>

          {/* If No Employee Selected */}
          {!selectedEmployee ? (
            <div className="bg-slate-900/50 border border-dashed border-slate-800 rounded-2xl p-12 text-center space-y-3">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 flex items-center justify-center">
                <UserCheck className="w-8 h-8" />
              </div>
              <h4 className="text-base font-bold text-white">No Employee Selected</h4>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Please search and click on any employee above to inspect their inherited role permissions and grant custom additional view, edit, or modify privileges.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Selected Employee Card */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-cyan-600 to-blue-500 text-white font-extrabold text-xl flex items-center justify-center shadow-md">
                    {selectedEmployee.name.charAt(0)}
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-bold text-white">{selectedEmployee.name}</h3>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-xs font-mono border border-slate-700">
                        #{selectedEmployee.empNo}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                      <span className="flex items-center gap-1">
                        <Briefcase className="w-3.5 h-3.5 text-slate-500" />
                        {selectedEmployee.designation}
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-slate-500" />
                        {selectedEmployee.department}
                      </span>
                      <span>•</span>
                      <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30">
                        Primary Role: {selectedEmployee.role}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[11px] font-bold uppercase text-slate-400 tracking-wider">
                    Administrative Reason / Override Justification
                  </label>
                  <input
                    type="text"
                    value={empOverrideNotes}
                    onChange={e => {
                      setEmpOverrideNotes(e.target.value);
                      setEmpDraftChanged(true);
                    }}
                    placeholder="e.g. Authorized by GM to endorse site requisitions and review petty cash"
                    className="w-full md:w-80 px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              {/* Module Overrides Table */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
                <div className="px-6 py-4 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-cyan-400" />
                      Module Permissions & Specific Overrides
                    </h4>
                    <p className="text-xs text-slate-400">
                      Baseline comes from primary role <strong>({selectedEmployee.role})</strong>. Set an override to grant additional privileges or restrict access.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveEmployeeOverrides}
                      disabled={!empDraftChanged}
                      className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-md shadow-cyan-500/20 transition disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save Employee Privileges
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-950/50 border-b border-slate-800 text-[11px] font-bold uppercase text-slate-400 tracking-wider">
                        <th className="py-3 px-4 min-w-[220px]">Module</th>
                        <th className="py-3 px-4 min-w-[140px]">Category</th>
                        <th className="py-3 px-4 min-w-[140px]">Role Baseline</th>
                        <th className="py-3 px-4 min-w-[320px] text-center">Specific Override for {selectedEmployee.name}</th>
                        <th className="py-3 px-4 w-28 text-center">Effective Right</th>
                        <th className="py-3 px-4 w-28 text-right">Sub-Modules</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-xs">
                      {SYSTEM_MODULES.map(mod => {
                        const empRoleNativeSalary = isNativeSalaryRole(selectedEmployee.role, selectedEmployee);
                        const roleUnlockedThisMod = (roleSalaryUnlocks[selectedEmployee.role] || []).includes(mod.id);
                        const userUnlockedThisMod = empDraftUnlockedSalaryMods.includes(mod.id);
                        const isUserSalaryLocked = Boolean(
                          mod.isSalaryConfidential &&
                          !empRoleNativeSalary &&
                          !roleUnlockedThisMod &&
                          !userUnlockedThisMod
                        );

                        const rawBaselineLevel: ModuleAccessLevel = roleModuleAccessLevels[selectedEmployee.role]?.[mod.id] || DEFAULT_ROLE_ACCESS_LEVELS[selectedEmployee.role]?.[mod.id] || 'none';
                        const baselineLevel: ModuleAccessLevel =
                          (mod.isSalaryConfidential && !empRoleNativeSalary && !roleUnlockedThisMod) ? 'none' : rawBaselineLevel;
                        const overrideLevel = empDraftOverrides[mod.id];
                        const effectiveLevel: ModuleAccessLevel = isUserSalaryLocked
                          ? 'none'
                          : (overrideLevel !== undefined ? overrideLevel : baselineLevel);
                        const isOverridden = overrideLevel !== undefined;

                        const isEmpModExpanded = !!empExpandedModules[mod.id];
                        return (
                          <React.Fragment key={mod.id}>
                          <tr className={`transition hover:bg-slate-800/40 ${isOverridden ? 'bg-cyan-950/15' : ''}`}>
                            <td className="py-3 px-4">
                              <div className="font-bold text-white text-sm flex items-center gap-1.5 flex-wrap">
                                {mod.label}
                                {mod.isSalaryConfidential && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold">
                                    Confidential
                                  </span>
                                )}
                                {isOverridden && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-bold">
                                    Override
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {mod.description}
                              </div>
                            </td>

                            <td className="py-3 px-4">
                              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                                {mod.category}
                              </span>
                            </td>

                            <td className="py-3 px-4">
                              <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 ${
                                baselineLevel === 'edit'
                                  ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                                  : baselineLevel === 'view'
                                  ? 'bg-blue-500/10 text-blue-300 border border-blue-500/20'
                                  : 'bg-slate-800 text-slate-400'
                              }`}>
                                {baselineLevel === 'edit' ? <Edit3 className="w-3 h-3" /> : baselineLevel === 'view' ? <Eye className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                                {baselineLevel === 'edit' ? 'Edit & Modify' : baselineLevel === 'view' ? 'View Only' : 'None (Hidden)'}
                              </span>
                            </td>

                            {/* Override Controls */}
                            <td className="py-3 px-4">
                              {isUserSalaryLocked ? (
                                isOperatorSuperAdmin ? (
                                  <div className="flex items-center justify-between gap-2 py-1 px-2.5 text-[11px] font-bold text-amber-400/90 bg-amber-500/10 border border-amber-500/25 rounded-xl">
                                    <span className="flex items-center gap-1.5 truncate">
                                      <Lock className="w-3 h-3 text-amber-400 shrink-0" />
                                      <span className="truncate">Locked by Qatar Labour Law Salary Confidentiality</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleEmpUnlockSalaryModule(mod.id, mod.label)}
                                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-[10px] transition cursor-pointer"
                                    >
                                      <Unlock className="w-3 h-3" />
                                      <span>Unlock for User</span>
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-center gap-1.5 py-1 text-[11px] font-bold text-amber-400/90 bg-amber-500/10 border border-amber-500/20 rounded-xl">
                                    <Lock className="w-3 h-3 text-amber-400" />
                                    Locked by Qatar Labour Law Salary Confidentiality
                                  </div>
                                )
                              ) : (
                                <div className="space-y-1">
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800">
                                    <button
                                      type="button"
                                      onClick={() => handleEmpModuleOverride(mod.id, 'inherit')}
                                      className={`py-1 px-2 rounded-lg text-[10px] font-bold transition ${
                                        !isOverridden
                                          ? 'bg-slate-800 text-white shadow'
                                          : 'text-slate-500 hover:text-slate-300'
                                      }`}
                                      title="Inherit directly from Role Baseline"
                                    >
                                      Role Default
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleEmpModuleOverride(mod.id, 'none')}
                                      className={`py-1 px-2 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 ${
                                        overrideLevel === 'none'
                                          ? 'bg-rose-500/30 text-rose-200 border border-rose-500/50 shadow'
                                          : 'text-slate-500 hover:text-rose-300'
                                      }`}
                                      title="Block access completely for this user"
                                    >
                                      <Lock className="w-2.5 h-2.5" />
                                      Block
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleEmpModuleOverride(mod.id, 'view')}
                                      className={`py-1 px-2 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 ${
                                        overrideLevel === 'view'
                                          ? 'bg-blue-500/30 text-blue-200 border border-blue-500/50 shadow'
                                          : 'text-slate-500 hover:text-blue-300'
                                      }`}
                                      title="Grant View Only access"
                                    >
                                      <Eye className="w-2.5 h-2.5" />
                                      View
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleEmpModuleOverride(mod.id, 'edit')}
                                      className={`py-1 px-2 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 ${
                                        overrideLevel === 'edit'
                                          ? 'bg-emerald-500/30 text-emerald-200 border border-emerald-500/50 shadow'
                                          : 'text-slate-500 hover:text-emerald-300'
                                      }`}
                                      title="Grant Edit & Modify permissions"
                                    >
                                      <Edit3 className="w-2.5 h-2.5" />
                                      Edit & Mod
                                    </button>
                                  </div>
                                  {userUnlockedThisMod && !empRoleNativeSalary && !roleUnlockedThisMod && isOperatorSuperAdmin && (
                                    <div className="flex items-center justify-between px-2 text-[10px] text-emerald-300/90">
                                      <span className="flex items-center gap-1 font-semibold">
                                        <Unlock className="w-2.5 h-2.5" />
                                        Unlocked for User by Super Admin
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleEmpLockSalaryModule(mod.id, mod.label)}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-950/60 text-amber-300 text-[10px] font-bold border border-slate-700 cursor-pointer"
                                      >
                                        <Lock className="w-2.5 h-2.5" />
                                        <span>Re-Lock</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>

                            {/* Effective Right */}
                            <td className="py-3 px-4 text-center">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                effectiveLevel === 'edit'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                  : effectiveLevel === 'view'
                                  ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                              }`}>
                                {effectiveLevel.toUpperCase()}
                              </span>
                            </td>

                            {/* Sub-Modules Expand */}
                            <td className="py-3 px-4 text-right">
                              {mod.subModules && mod.subModules.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => setEmpExpandedModules(prev => ({ ...prev, [mod.id]: !prev[mod.id] }))}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[10px] font-bold transition cursor-pointer"
                                >
                                  <span>{mod.subModules.length} Sub</span>
                                  {isEmpModExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                </button>
                              ) : (
                                <span className="text-slate-600 text-[10px]">—</span>
                              )}
                            </td>
                          </tr>

                          {/* Expandable Employee Sub-Module Overrides */}
                          {isEmpModExpanded && mod.subModules && mod.subModules.length > 0 && (
                            <tr className="bg-slate-950/60 border-b border-slate-800/80">
                              <td colSpan={6} className="p-4 pl-10">
                                <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
                                  <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                                    <Layers className="w-3.5 h-3.5 text-cyan-400" />
                                    Sub-Module Overrides for {mod.label} ({mod.subModules.length})
                                  </div>
                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                    {mod.subModules.map(sub => {
                                      const subOverride = empDraftSubOverrides[sub.id];
                                      const hasSubOverride = subOverride !== undefined;
                                      const roleSubBase = roleSubModuleAccessLevels[selectedEmployee.role]?.[sub.id];
                                      const inheritedSub: ModuleAccessLevel = roleSubBase !== undefined ? roleSubBase : effectiveLevel;
                                      const effSub: ModuleAccessLevel = hasSubOverride ? subOverride : inheritedSub;
                                      return (
                                        <div
                                          key={sub.id}
                                          className={`p-3 rounded-lg bg-slate-950/80 border space-y-2 ${
                                            hasSubOverride ? 'border-cyan-500/40' : 'border-slate-800/80'
                                          }`}
                                        >
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                              <div className="font-bold text-slate-200 text-xs">{sub.label}</div>
                                              <div className="text-[10px] text-slate-400 line-clamp-2 mt-0.5">{sub.description}</div>
                                            </div>
                                            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                              effSub === 'edit'
                                                ? 'bg-emerald-500/20 text-emerald-300'
                                                : effSub === 'view'
                                                ? 'bg-blue-500/20 text-blue-300'
                                                : 'bg-rose-500/20 text-rose-300'
                                            }`}>
                                              {effSub.toUpperCase()}
                                            </span>
                                          </div>
                                          <div className="grid grid-cols-4 gap-1 p-0.5 bg-slate-900 rounded-lg border border-slate-800">
                                            <button
                                              type="button"
                                              onClick={() => handleEmpSubModuleOverride(sub.id, 'inherit')}
                                              className={`py-1 px-1 rounded text-[9px] font-bold transition cursor-pointer ${
                                                !hasSubOverride ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
                                              }`}
                                            >
                                              Role
                                            </button>
                                            {(['none', 'view', 'edit'] as ModuleAccessLevel[]).map(lvl => (
                                              <button
                                                key={lvl}
                                                type="button"
                                                onClick={() => handleEmpSubModuleOverride(sub.id, lvl)}
                                                className={`py-1 px-1 rounded text-[9px] font-bold transition cursor-pointer ${
                                                  subOverride === lvl
                                                    ? lvl === 'edit'
                                                      ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-500/40'
                                                      : lvl === 'view'
                                                      ? 'bg-blue-500/25 text-blue-200 border border-blue-500/40'
                                                      : 'bg-rose-500/25 text-rose-200 border border-rose-500/40'
                                                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                                                }`}
                                              >
                                                {lvl === 'none' ? 'Block' : lvl === 'view' ? 'View' : 'Edit'}
                                              </button>
                                            ))}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: RBAC SECURITY AUDIT MATRIX                                         */}
      {/* ========================================================================= */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          {/* Summary Stats Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-1">
              <div className="text-xs font-bold uppercase text-slate-400">Total System Roles</div>
              <div className="text-2xl font-black text-white">{ALL_ROLES.length} Roles</div>
              <div className="text-[11px] text-cyan-400 font-semibold">Active role hierarchy</div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-1">
              <div className="text-xs font-bold uppercase text-slate-400">Total Company Staff</div>
              <div className="text-2xl font-black text-white">{employees.length} Users</div>
              <div className="text-[11px] text-emerald-400 font-semibold">In central employee directory</div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-1">
              <div className="text-xs font-bold uppercase text-slate-400">Active Custom Overrides</div>
              <div className="text-2xl font-black text-amber-400">{employeesWithOverrides.length} Users</div>
              <div className="text-[11px] text-amber-300/80 font-semibold">Special permission exceptions</div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-1">
              <div className="text-xs font-bold uppercase text-slate-400">Configured ERP Modules</div>
              <div className="text-2xl font-black text-cyan-400">{SYSTEM_MODULES.length} Modules</div>
              <div className="text-[11px] text-slate-400 font-semibold">Across 7 business divisions</div>
            </div>
          </div>

          {/* Audit Search Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold uppercase text-slate-200 tracking-wider flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-cyan-400" />
                  Custom Privilege Overrides Audit Log
                </h3>
                <p className="text-xs text-slate-400">
                  Comprehensive audit trail of all staff members who have individual custom module permissions granted above or below their role baseline.
                </p>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filter audit records..."
                  value={auditSearchQuery}
                  onChange={e => setAuditSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            {filteredAuditEmployees.length === 0 ? (
              <div className="text-center py-10 text-slate-500 space-y-2">
                <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500/40" />
                <div className="text-sm font-bold text-slate-300">No Custom Privilege Exceptions Active</div>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  All users currently operate strictly under standard system role baselines. To grant an employee custom additional permissions, switch to Tab 2.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-950/80 border-b border-slate-800 text-[11px] font-bold uppercase text-slate-400 tracking-wider">
                      <th className="py-3 px-4">Employee</th>
                      <th className="py-3 px-4">Baseline Role</th>
                      <th className="py-3 px-4">Overridden Modules & Access</th>
                      <th className="py-3 px-4">Reason / Audit Trail</th>
                      <th className="py-3 px-4">Last Updated</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {filteredAuditEmployees.map(emp => {
                      const modOverrides = emp.customPrivileges?.moduleAccess || {};
                      const subOverrides = emp.customPrivileges?.subModuleAccess || {};
                      const overrideCount = Object.keys(modOverrides).length + Object.keys(subOverrides).length;

                      return (
                        <tr key={emp.id} className="hover:bg-slate-800/40 transition">
                          <td className="py-3 px-4">
                            <div className="font-bold text-white flex items-center gap-2">
                              {emp.name}
                              <span className="font-mono text-[10px] text-cyan-400">#{emp.empNo}</span>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {emp.designation} • {emp.department}
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
                              {emp.role}
                            </span>
                          </td>

                          <td className="py-3 px-4">
                            <div className="flex flex-wrap gap-1.5 max-w-md">
                              {Object.entries(modOverrides).map(([modId, level]) => {
                                const modMeta = SYSTEM_MODULES.find(m => m.id === modId);
                                return (
                                  <span
                                    key={modId}
                                    className={`px-2 py-0.5 rounded text-[10px] font-semibold border flex items-center gap-1 ${
                                      level === 'edit'
                                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                        : level === 'view'
                                        ? 'bg-blue-500/20 text-blue-300 border-blue-500/30'
                                        : 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                                    }`}
                                  >
                                    <strong>{modMeta?.label || modId}</strong>: {level}
                                  </span>
                                );
                              })}
                            </div>
                          </td>

                          <td className="py-3 px-4 max-w-xs">
                            <div className="text-[11px] text-slate-300 italic truncate" title={emp.customPrivileges?.notes || 'No notes'}>
                              {emp.customPrivileges?.notes || 'Direct Super Admin exception'}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              By: {emp.customPrivileges?.updatedBy || 'Super Admin'}
                            </div>
                          </td>

                          <td className="py-3 px-4 text-slate-400 text-[11px]">
                            {emp.customPrivileges?.updatedAt ? new Date(emp.customPrivileges.updatedAt).toLocaleDateString() : '—'}
                          </td>

                          <td className="py-3 px-4 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() => {
                                handleSelectEmployee(emp.id);
                                setActiveTab('overrides');
                              }}
                              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-cyan-300 rounded-lg text-[11px] font-semibold transition"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (confirm(`Revoke all overrides for ${emp.name}?`)) {
                                  resetEmployeePrivilegesToRole(emp.id);
                                  showToast(`Overrides revoked for ${emp.name}.`);
                                }
                              }}
                              className="px-2.5 py-1 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 rounded-lg text-[11px] font-semibold transition border border-rose-900/50"
                            >
                              Revoke
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: SUPER ADMIN LICENSING & TIER CONTROL                               */}
      {/* ========================================================================= */}
      {activeTab === 'license' && (
        currentRole !== 'Super Admin' ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
              <Lock className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-white">Super Admin Access Restricted</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
              Super Admin licensing and organization tier control policies are strictly restricted to Super Admin users. Your current role is <strong className="text-amber-300 font-semibold">{currentRole}</strong>.
            </p>
          </div>
        ) : (
        <div className="space-y-6">
          {/* Architecture & Enforcement Protocol Banner */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 -mr-16 -mt-16 w-80 h-80 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />
            
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-slate-800">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 bg-gradient-to-r from-cyan-500/20 to-blue-500/20 border border-cyan-500/40 rounded-full text-cyan-300 text-xs font-bold uppercase tracking-wider">
                  <Gauge className="w-3.5 h-3.5" />
                  Dynamic Tenant Licensing & Active Count Enforcement
                </div>
                <h2 className="text-xl md:text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
                  Super Admin Licensing & Active Employee Slot Control
                </h2>
                <p className="text-slate-400 text-xs max-w-4xl leading-relaxed">
                  Enforces dynamic license quotas strictly on <strong>Active</strong> employees per organization/tenant, with full support for an <strong>Unlimited</strong> tier. Inactive, terminated, or separated employees automatically free up slots for reuse.
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    const res = await testValidateLimitAPI(licenseTenantId, { status: 'Active', is_active: true });
                    setSimTestResult(res);
                    showToast('Backend validation endpoint queried!');
                  }}
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold border border-slate-700 transition flex items-center gap-2"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Verify Status</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    setIsSavingLicense(true);
                    try {
                      const res = await saveTenantLicense(licenseTenantId, {
                        tenantId: licenseTenantId,
                        tenantName: company?.name || DEFAULT_COMPANY_NAME_EN,
                        tierName: licenseTierName,
                        is_unlimited: isUnlimitedTier,
                        max_employee_limit: isUnlimitedTier ? -1 : maxEmployeeLimitInput
                      });
                      if (res.success) {
                        await updateCompanyProfile({
                          tenantId: licenseTenantId,
                          tierName: licenseTierName,
                          is_unlimited: isUnlimitedTier,
                          max_employee_limit: isUnlimitedTier ? -1 : maxEmployeeLimitInput
                        });
                        showToast('✓ License configuration successfully persisted to backend!');
                      } else {
                        showToast(`Failed: ${res.message || 'Error saving'}`);
                      }
                    } catch (err: any) {
                      showToast(`Error: ${err?.message || 'Server error'}`);
                    } finally {
                      setIsSavingLicense(false);
                    }
                  }}
                  disabled={isSavingLicense}
                  className="px-5 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-cyan-500/25 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingLicense ? 'Saving...' : 'Save License Policy'}</span>
                </button>
              </div>
            </div>

            {/* 4-Step Enforcement Architecture Visual */}
            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-950/60 border border-slate-800 p-4 rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-cyan-400 text-xs font-bold uppercase">
                  <span className="w-5 h-5 rounded-full bg-cyan-500/20 flex items-center justify-center text-[10px]">1</span>
                  <span>Schema & Config</span>
                </div>
                <div className="text-xs text-slate-300 font-medium">Tenant & Employee Models</div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Tenant has <code className="text-cyan-300 font-mono">max_employee_limit</code> and <code className="text-cyan-300 font-mono">is_unlimited</code>. Employees track <code className="text-cyan-300 font-mono">status</code> & <code className="text-cyan-300 font-mono">is_active</code>.
                </p>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 p-4 rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-purple-400 text-xs font-bold uppercase">
                  <span className="w-5 h-5 rounded-full bg-purple-500/20 flex items-center justify-center text-[10px]">2</span>
                  <span>Step A: Unlimited Check</span>
                </div>
                <div className="text-xs text-slate-300 font-medium">Zero Quota Overhead</div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  If <code className="text-purple-300 font-mono">is_unlimited == true</code> or limit is <code className="text-purple-300 font-mono">-1 / NULL</code>, creation bypasses count query completely.
                </p>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 p-4 rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold uppercase">
                  <span className="w-5 h-5 rounded-full bg-emerald-500/20 flex items-center justify-center text-[10px]">3</span>
                  <span>Step B: Active Filter</span>
                </div>
                <div className="text-xs text-slate-300 font-medium">Slots Auto-Freed for Reuse</div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Queries <code className="text-emerald-300 font-mono">WHERE status = &apos;active&apos;</code>. Inactive/terminated employees do not consume slots and immediately free quotas.
                </p>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 p-4 rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-rose-400 text-xs font-bold uppercase">
                  <span className="w-5 h-5 rounded-full bg-rose-500/20 flex items-center justify-center text-[10px]">4</span>
                  <span>403 Forbidden Payload</span>
                </div>
                <div className="text-xs text-slate-300 font-medium">Exact Error Message</div>
                <p className="text-[11px] text-rose-300/90 font-mono leading-relaxed">
                  &ldquo;You Have exceeded the maximum Number of employees!!!&rdquo;
                </p>
              </div>
            </div>
          </div>

          {/* Live Metrics & Slot Utilization Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {/* Metric 1: Tenant & Tier */}
            <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl shadow-lg relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Tenant Tier</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  isUnlimitedTier
                    ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                    : 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                }`}>
                  {isUnlimitedTier ? 'UNLIMITED TIER' : 'ENFORCED TIER'}
                </span>
              </div>
              <div className="mt-3">
                <h3 className="text-lg font-bold text-white truncate">{licenseTierName}</h3>
                <div className="text-xs text-slate-400 font-mono mt-1">Tenant ID: {licenseTenantId}</div>
              </div>
            </div>

            {/* Metric 2: Active Employee Count (Consuming Slots) */}
            <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl shadow-lg relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Active Employees</span>
                <span className="w-7 h-7 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                  <UserCheck className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-black text-emerald-400">{tenantActiveMetrics.activeCount}</span>
                <span className="text-xs text-slate-400">
                  {isUnlimitedTier ? 'active (unlimited limit)' : `of max ${maxEmployeeLimitInput} slots`}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Active status: &apos;Active&apos;, &apos;Probation&apos;, &apos;On Leave&apos;
              </div>
            </div>

            {/* Metric 3: Inactive Slots (Freed for reuse) */}
            <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl shadow-lg relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Inactive / Freed</span>
                <span className="w-7 h-7 rounded-xl bg-slate-800 text-slate-400 flex items-center justify-center">
                  <UserMinus className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-black text-slate-300">{tenantActiveMetrics.inactiveCount}</span>
                <span className="text-xs text-slate-400">employees released</span>
              </div>
              <div className="text-[11px] text-emerald-400/90 mt-1 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                <span>Zero quota consumed &amp; available for reuse</span>
              </div>
            </div>

            {/* Metric 4: Available Slots Remaining */}
            <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl shadow-lg relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Available Slots</span>
                <span className={`w-7 h-7 rounded-xl flex items-center justify-center ${
                  isUnlimitedTier ? 'bg-purple-500/20 text-purple-400' : 'bg-cyan-500/20 text-cyan-400'
                }`}>
                  {isUnlimitedTier ? <InfinityIcon className="w-4 h-4" /> : <Zap className="w-4 h-4" />}
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                {isUnlimitedTier ? (
                  <span className="text-3xl font-black text-purple-400 flex items-center gap-1">
                    <InfinityIcon className="w-7 h-7 inline" />
                  </span>
                ) : (
                  <span className={`text-3xl font-black ${
                    maxEmployeeLimitInput - tenantActiveMetrics.activeCount <= 0 
                      ? 'text-rose-400' 
                      : (maxEmployeeLimitInput - tenantActiveMetrics.activeCount <= 5 ? 'text-amber-400' : 'text-cyan-400')
                  }`}>
                    {Math.max(0, maxEmployeeLimitInput - tenantActiveMetrics.activeCount)}
                  </span>
                )}
                <span className="text-xs text-slate-400">
                  {isUnlimitedTier ? 'Unlimited slots' : 'open active slots'}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {isUnlimitedTier 
                  ? 'No numerical limit enforced' 
                  : (maxEmployeeLimitInput - tenantActiveMetrics.activeCount <= 0 ? '⚠️ Quota exhausted (403 on add)' : 'Slots ready for new hires')}
              </div>
            </div>
          </div>

          {/* Utilization Progress Bar (Only when limited) */}
          {!isUnlimitedTier && (
            <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl shadow-lg space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-300 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-cyan-400" />
                  Active Employee Slot Utilization
                </span>
                <span className="font-mono text-slate-300">
                  {tenantActiveMetrics.activeCount} / {maxEmployeeLimitInput} Active ({Math.min(100, Math.round((tenantActiveMetrics.activeCount / Math.max(1, maxEmployeeLimitInput)) * 100))}%)
                </span>
              </div>
              <div className="w-full bg-slate-800 h-3 rounded-full overflow-hidden p-0.5">
                <div 
                  className={`h-full rounded-full transition-all duration-500 ${
                    tenantActiveMetrics.activeCount >= maxEmployeeLimitInput
                      ? 'bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.5)]'
                      : tenantActiveMetrics.activeCount >= maxEmployeeLimitInput * 0.8
                      ? 'bg-amber-500'
                      : 'bg-gradient-to-r from-cyan-500 to-blue-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.round((tenantActiveMetrics.activeCount / Math.max(1, maxEmployeeLimitInput)) * 100))}%` }}
                />
              </div>
              {tenantActiveMetrics.activeCount >= maxEmployeeLimitInput && (
                <div className="p-3 bg-rose-950/50 border border-rose-500/40 rounded-xl text-rose-200 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>
                    <strong>Slot Limit Reached:</strong> Any attempt to enroll or create an active employee will be rejected with HTTP 403 Forbidden: &ldquo;You Have exceeded the maximum Number of employees!!!&rdquo;.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Policy Configuration Controls */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-cyan-400" />
                  Tenant Licensing & Tier Policy Configuration
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Configure whether this organization operates on an unrestricted Unlimited tier or an enforced maximum active quota.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Column: Unlimited vs Numerical Mode */}
              <div className="space-y-4">
                <label className="text-xs font-bold uppercase text-slate-400 tracking-wider block">
                  Select License Tier Mode
                </label>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setIsUnlimitedTier(true)}
                    className={`p-4 rounded-xl border text-left transition flex flex-col justify-between ${
                      isUnlimitedTier
                        ? 'bg-purple-950/40 border-purple-500 text-white shadow-lg shadow-purple-500/10'
                        : 'bg-slate-800/40 border-slate-700/80 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <InfinityIcon className={`w-6 h-6 ${isUnlimitedTier ? 'text-purple-400' : 'text-slate-500'}`} />
                      {isUnlimitedTier && <CheckCircle2 className="w-4 h-4 text-purple-400" />}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">Unlimited Tier</div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        Bypasses active count validation completely. Recommended for enterprise groups.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsUnlimitedTier(false)}
                    className={`p-4 rounded-xl border text-left transition flex flex-col justify-between ${
                      !isUnlimitedTier
                        ? 'bg-cyan-950/40 border-cyan-500 text-white shadow-lg shadow-cyan-500/10'
                        : 'bg-slate-800/40 border-slate-700/80 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <Gauge className={`w-6 h-6 ${!isUnlimitedTier ? 'text-cyan-400' : 'text-slate-500'}`} />
                      {!isUnlimitedTier && <CheckCircle2 className="w-4 h-4 text-cyan-400" />}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">Enforced Limit</div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        Strictly restricts Active employees. Inactive employees free up slots automatically.
                      </div>
                    </div>
                  </button>
                </div>

                {/* Numerical Limit Setting (Only shown when not unlimited) */}
                {!isUnlimitedTier && (
                  <div className="space-y-3 pt-2">
                    <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                      <span>Maximum Active Employee Limit</span>
                      <span className="text-cyan-400 font-mono font-bold">{maxEmployeeLimitInput} Active Slots</span>
                    </label>

                    {/* Quick Presets */}
                    <div className="flex flex-wrap gap-2">
                      {[10, 25, 50, 75, 100, 250, 500].map(val => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setMaxEmployeeLimitInput(val)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition font-mono ${
                            maxEmployeeLimitInput === val
                              ? 'bg-cyan-500 text-white shadow-sm'
                              : 'bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700'
                          }`}
                        >
                          {val}
                        </button>
                      ))}
                    </div>

                    <input
                      type="number"
                      min="1"
                      max="10000"
                      value={maxEmployeeLimitInput}
                      onChange={e => setMaxEmployeeLimitInput(Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                      placeholder="Enter custom max limit"
                    />
                  </div>
                )}
              </div>

              {/* Right Column: Metadata & Organization Details */}
              <div className="space-y-4">
                <div>
                  <label className="text-xs font-bold uppercase text-slate-400 tracking-wider block mb-1.5">
                    Tenant Organization Identifier
                  </label>
                  <input
                    type="text"
                    value={licenseTenantId}
                    onChange={e => setLicenseTenantId(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                  />
                  <div className="text-[11px] text-slate-500 mt-1">
                    Multi-tenant organization partition key in database.
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold uppercase text-slate-400 tracking-wider block mb-1.5">
                    Tier Display Name
                  </label>
                  <input
                    type="text"
                    value={licenseTierName}
                    onChange={e => setLicenseTierName(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                    placeholder="e.g. Anupom Enterprise Unlimited Tier"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setIsSavingLicense(true);
                      try {
                        const res = await saveTenantLicense(licenseTenantId, {
                          tenantId: licenseTenantId,
                          tenantName: company?.name || DEFAULT_COMPANY_NAME_EN,
                          tierName: licenseTierName,
                          is_unlimited: isUnlimitedTier,
                          max_employee_limit: isUnlimitedTier ? -1 : maxEmployeeLimitInput
                        });
                        if (res.success) {
                          await updateCompanyProfile({
                            tenantId: licenseTenantId,
                            tierName: licenseTierName,
                            is_unlimited: isUnlimitedTier,
                            max_employee_limit: isUnlimitedTier ? -1 : maxEmployeeLimitInput
                          });
                          showToast('✓ License configuration successfully saved to backend!');
                        } else {
                          showToast(`Failed: ${res.message || 'Error saving'}`);
                        }
                      } catch (err: any) {
                        showToast(`Error: ${err?.message || 'Server error'}`);
                      } finally {
                        setIsSavingLicense(false);
                      }
                    }}
                    disabled={isSavingLicense}
                    className="w-full py-3 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white rounded-xl text-sm font-bold shadow-lg shadow-cyan-500/25 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    <span>{isSavingLicense ? 'Saving Policy...' : 'Save & Enforce License Policy'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Live Validation & HTTP 403 Enforcement Simulator */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <PlayCircle className="w-4 h-4 text-purple-400" />
                  Live Validation & 403 Forbidden Enforcement Tester
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Test the backend middleware <code className="text-cyan-300 font-mono">checkActiveEmployeeLimit(tenantId)</code> live against the Express server.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Test 1: Real Validation Check */}
              <div className="bg-slate-950/70 border border-slate-800 p-5 rounded-xl space-y-4">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-bold text-white flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-cyan-400" />
                    <span>Candidate Enrollment Limit Test</span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">/api/employees/validate-limit</span>
                </div>

                <div className="flex items-center gap-3">
                  <label className="text-xs text-slate-400 font-medium">Candidate Status:</label>
                  <div className="flex rounded-lg overflow-hidden border border-slate-700 bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setSimCandidateStatus('Active')}
                      className={`px-3 py-1 text-xs font-semibold ${
                        simCandidateStatus === 'Active' ? 'bg-cyan-500 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Active
                    </button>
                    <button
                      type="button"
                      onClick={() => setSimCandidateStatus('Inactive')}
                      className={`px-3 py-1 text-xs font-semibold ${
                        simCandidateStatus === 'Inactive' ? 'bg-cyan-500 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Inactive
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      setSimTestLoading(true);
                      setSimTestResult(null);
                      const res = await testValidateLimitAPI(licenseTenantId, { 
                        status: simCandidateStatus, 
                        is_active: simCandidateStatus === 'Active' 
                      });
                      setSimTestResult(res);
                      setSimTestLoading(false);
                    }}
                    disabled={simTestLoading}
                    className="ml-auto px-3.5 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5"
                  >
                    {simTestLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <PlayCircle className="w-3.5 h-3.5" />}
                    <span>Test Endpoint</span>
                  </button>
                </div>

                {simTestResult && (
                  <div className="mt-3 p-3.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono space-y-2">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                      <span className="text-slate-400">HTTP Status:</span>
                      <span className={`px-2 py-0.5 rounded font-bold ${
                        simTestResult.status === 200 ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                      }`}>
                        {simTestResult.status} {simTestResult.status === 200 ? 'OK (Allowed)' : (simTestResult.status === 403 ? 'Forbidden' : 'Response')}
                      </span>
                    </div>
                    <pre className="text-[11px] text-slate-300 overflow-x-auto p-2 bg-slate-950 rounded">
                      {JSON.stringify(simTestResult.data, null, 2)}
                    </pre>
                  </div>
                )}
              </div>

              {/* Test 2: Over-Limit 403 Simulation */}
              <div className="bg-slate-950/70 border border-slate-800 p-5 rounded-xl space-y-4">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-bold text-white flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-rose-400" />
                    <span>Simulate 403 Forbidden Rejection</span>
                  </div>
                  <span className="text-[11px] font-mono text-rose-400 font-semibold">Strict 403 Payload</span>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">
                  Tests the backend response when an organization hits its maximum active capacity and attempts to add another active employee.
                </p>

                <button
                  type="button"
                  onClick={async () => {
                    setSimExceedLoading(true);
                    setSimExceedResult(null);
                    try {
                      // Call validate-limit simulating active count >= limit
                      const res = await fetch('/api/employees/validate-limit', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          tenantId: licenseTenantId,
                          candidate: { status: 'Active', is_active: true },
                          simulateOverLimit: true
                        })
                      });
                      const data = await res.json();
                      setSimExceedResult({
                        status: res.status,
                        statusText: res.status === 403 ? '403 Forbidden' : (res.status === 200 ? '200 OK' : `${res.status}`),
                        data
                      });
                    } catch (err: any) {
                      setSimExceedResult({
                        status: 500,
                        statusText: '500 Server Error',
                        data: { error: err.message }
                      });
                    } finally {
                      setSimExceedLoading(false);
                    }
                  }}
                  disabled={simExceedLoading}
                  className="px-4 py-2 bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/40 rounded-xl text-xs font-bold transition flex items-center gap-2"
                >
                  {simExceedLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />}
                  <span>Simulate Over-Capacity (Trigger 403 Payload)</span>
                </button>

                {simExceedResult && (
                  <div className="mt-3 p-3.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono space-y-2">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                      <span className="text-slate-400">Response Code:</span>
                      <span className="px-2 py-0.5 rounded font-bold bg-rose-500/20 text-rose-400">
                        {simExceedResult.status} {simExceedResult.statusText}
                      </span>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 mb-1">Expected exact error payload:</div>
                      <div className="p-2.5 bg-rose-950/40 border border-rose-500/30 rounded-lg text-rose-200 font-bold text-xs">
                        &quot;{simExceedResult.data?.error || EXCEEDED_EMPLOYEES_ERROR_MESSAGE}&quot;
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Slot Reusability Roster: Live Demonstrator */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-cyan-400" />
                  Slot Reusability Demonstrator (Active vs Inactive Workforce)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Toggle any employee status between <strong>Active</strong> and <strong>Inactive</strong> to observe real-time quota reallocation and slot freeing.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={rosterSearch}
                    onChange={e => setRosterSearch(e.target.value)}
                    placeholder="Search employee..."
                    className="pl-8 pr-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                  />
                </div>

                <div className="flex rounded-xl overflow-hidden border border-slate-700 bg-slate-800 text-xs">
                  {(['All', 'Active', 'Inactive'] as const).map(tab => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setRosterFilter(tab)}
                      className={`px-3 py-1.5 font-semibold ${
                        rosterFilter === tab ? 'bg-cyan-500 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Roster Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-950/80 text-slate-400 font-semibold border-b border-slate-800">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Department &amp; Role</th>
                    <th className="py-3 px-4">Current Status</th>
                    <th className="py-3 px-4">Slot Impact</th>
                    <th className="py-3 px-4 text-right">Slot Reusability Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {employees
                    .filter(emp => {
                      const isActive = isEmployeeActiveStatus(emp);
                      if (rosterFilter === 'Active' && !isActive) return false;
                      if (rosterFilter === 'Inactive' && isActive) return false;
                      if (rosterSearch) {
                        const q = rosterSearch.toLowerCase();
                        return (
                          emp.name.toLowerCase().includes(q) ||
                          emp.empNo.toLowerCase().includes(q) ||
                          emp.department.toLowerCase().includes(q) ||
                          emp.role.toLowerCase().includes(q)
                        );
                      }
                      return true;
                    })
                    .slice(0, 15)
                    .map(emp => {
                      const isActive = isEmployeeActiveStatus(emp);
                      return (
                        <tr key={emp.id} className="hover:bg-slate-800/40 transition">
                          <td className="py-3 px-4">
                            <div className="font-bold text-white">{emp.name}</div>
                            <div className="text-[11px] text-slate-400 font-mono">{emp.empNo}</div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="text-slate-300">{emp.department}</div>
                            <div className="text-[11px] text-slate-400">{emp.role}</div>
                          </td>

                          <td className="py-3 px-4">
                            <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border inline-flex items-center gap-1.5 ${
                              isActive
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : 'bg-slate-700/40 text-slate-400 border-slate-600/40'
                            }`}>
                              {isActive ? <CheckCircle2 className="w-3 h-3 text-emerald-400" /> : <XCircle className="w-3 h-3 text-slate-400" />}
                              <span>{emp.status || (isActive ? 'Active' : 'Inactive')}</span>
                            </span>
                          </td>

                          <td className="py-3 px-4">
                            {isActive ? (
                              <span className="text-emerald-400 font-semibold flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                                Consumes 1 Active Slot
                              </span>
                            ) : (
                              <span className="text-slate-400 font-medium flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-slate-500" />
                                Slot Freed (0 Quota)
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                const newStatus = isActive ? 'Inactive' : 'Active';
                                updateEmployee(emp.id, {
                                  status: newStatus,
                                  is_active: !isActive
                                });
                                showToast(
                                  isActive 
                                    ? `Status for ${emp.name} updated to "Inactive". Slot immediately freed (+1 available slot)!`
                                    : `Status for ${emp.name} updated to "Active". Active slot consumed.`
                                );
                              }}
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition border ${
                                isActive
                                  ? 'bg-amber-950/40 hover:bg-amber-900/60 text-amber-300 border-amber-800/50'
                                  : 'bg-emerald-950/40 hover:bg-emerald-900/60 text-emerald-300 border-emerald-800/50'
                              }`}
                            >
                              {isActive ? 'Mark Inactive (Free Slot)' : 'Reactivate (Consume Slot)'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        )
      )}
    </div>
  );
};
