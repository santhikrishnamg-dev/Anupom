import React, { useMemo, useState, useEffect, useRef } from 'react';
import { 
  Home, 
  Users, 
  User,
  Wallet,
  CalendarCheck,
  FileText, 
  Receipt,
  CalendarRange, 
  Settings,  
  Award,
  ShieldCheck,
  Building,
  Sun,
  Moon,
  BarChart3,
  Fingerprint,
  FileEdit,
  Database,
  Briefcase,
  Layers,
  ChevronRight,
  ChevronDown,
  Sparkles,
  Target,
  Landmark,
  Package,
  ShoppingCart,
  Truck,
  Building2,
  CheckCircle2,
  Clock,
  LogOut,
  X,
  PanelLeftClose,
  PanelLeftOpen
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { DEFAULT_ROLE_MODULES } from '../types';
import { getAssetDocumentSummary, isVehicleAsset } from '../utils/assetDepreciation';
import { prefetchModuleForTab } from '../utils/moduleLoaders';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
}

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'anupom_sidebar_collapsed_v1';

export const Sidebar: React.FC<SidebarProps> = ({ 
  activeTab, 
  setActiveTab,
  isOpenMobile = false,
  onCloseMobile
}) => {
  const { 
    currentRole, 
    currentUser,
    isSuperAdminClaim,
    setCurrentRole,
    getExpiringDocuments, 
    leaveRequests, 
    purchaseOrders, 
    purchaseRequests = [],
    vendors = [],
    assets, 
    inventoryItems, 
    theme, 
    toggleTheme, 
    biometricSettings, 
    jobPostings,
    performanceAppraisals,
    employees = [],
    company,
    recruitmentCandidates = [],
    separationRequests = [],
    appraisalRequests = [],
    regularizationHistory = [],
    finalSettlements = [],
    roleModulePermissions,
    roleModuleAccessLevels,
    roleSalaryUnlocks,
    canUserViewModule,
    getUserSubModuleAccess,
    canViewSalary,
    externalUsers = [],
    assetTransfers = [],
    assetDisposals = [],
    assetAudits = [],
    logout
  } = useHR();

  const [showRoleSelector, setShowRoleSelector] = useState(false);

  // Desktop (>=1280px) collapsible state persisted in localStorage
  const [isDesktopCollapsed, setIsDesktopCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  // Tablet (768-1279px) expand-as-overlay state (defaults to false = 72px icon rail)
  const [isTabletOverlayOpen, setIsTabletOverlayOpen] = useState(false);

  const toggleDesktopCollapse = () => {
    setIsDesktopCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(next));
      } catch {}
      return next;
    });
  };

  const [activeParentGroupId, setActiveParentGroupId] = useState<string>(() => {
    try {
      return localStorage.getItem('anupom_sidebar_active_parent_v1') || 'reports-module';
    } catch {
      return 'reports-module';
    }
  });

  const roleSelectorRef = useRef<HTMLDivElement>(null);

  // Lock body scroll when mobile off-canvas drawer or tablet overlay is open, and close on Escape
  useEffect(() => {
    const isOverlayActive = isOpenMobile || isTabletOverlayOpen;
    if (isOverlayActive) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          onCloseMobile?.();
          setIsTabletOverlayOpen(false);
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.body.style.overflow = prevOverflow;
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isOpenMobile, isTabletOverlayOpen, onCloseMobile]);

  useEffect(() => {
    if (!showRoleSelector) return;
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (roleSelectorRef.current && !roleSelectorRef.current.contains(event.target as Node)) {
        setShowRoleSelector(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowRoleSelector(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside, true);
    document.addEventListener('touchstart', handleClickOutside, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
      document.removeEventListener('touchstart', handleClickOutside, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showRoleSelector]);

  const expiringCount = getExpiringDocuments(60).length;
  const pendingLeaves = leaveRequests.filter(r => r.status.startsWith('Pending')).length;
  const pendingPRs = purchaseRequests.filter(pr => pr.status === 'Draft' || pr.status === 'Pending Review' || pr.status === 'Pending Approval' || pr.status === 'Approved for PO Issuance').length;
  const pendingPOs = purchaseOrders.filter(p => p.status === 'Draft' || p.status === 'Pending GM Approval' || (p.status as string) === 'Pending Approval').length;
  const fleetVehiclesList = useMemo(() => assets.filter(isVehicleAsset), [assets]);
  const companyAssetsList = useMemo(() => assets.filter(a => !isVehicleAsset(a)), [assets]);
  const vehicleAlertCount = useMemo(
    () => fleetVehiclesList.reduce((acc, v) => acc + getAssetDocumentSummary(v).alertCount, 0),
    [fleetVehiclesList]
  );
  const activeCandidatesCount = recruitmentCandidates.filter(c => c.exitStatus === 'Active').length;
  const lowStockCount = (inventoryItems || []).filter(i => i.balanceStock <= i.minReorderLevel).length;
  const pendingAssetProtocolCount = useMemo(() => {
    const t = (assetTransfers || []).filter(x => x.status.startsWith('Pending')).length;
    const d = (assetDisposals || []).filter(x => x.status.startsWith('Pending')).length;
    const a = (assetAudits || []).filter(x => x.status === 'In Progress').length;
    return t + d + a;
  }, [assetTransfers, assetDisposals, assetAudits]);

  // Separation requests in progress
  const activeSeparationsCount = useMemo(() => {
    return (separationRequests || []).filter(r => r.status !== 'Completed/Closed' && r.status !== 'Completed' && r.status !== 'Rejected').length;
  }, [separationRequests]);

  // Pending Performance Appraisal requests across the 5-stage pipeline
  const pendingAppraisalsCount = useMemo(() => {
    return (appraisalRequests || []).filter(r => r.currentStage !== 'Completed & Released' && r.status !== 'Rejected').length;
  }, [appraisalRequests]);

  const pendingRegRequestsCount = useMemo(() => {
    return (regularizationHistory || []).filter(r => r.status === 'Pending').length;
  }, [regularizationHistory]);

  // Real-time actual active headcount (excludes Inactive, Terminated, Resigned, Separated, and settled leavers)
  const actualHeadcount = useMemo(() => {
    return (employees || []).filter(emp => {
      const st = (emp.status || '').toLowerCase().trim();
      const isActiveStatus = st === 'active' || st === 'probation' || st === 'on leave';
      return isActiveStatus && emp.is_active !== false && !emp.eosbSettled;
    }).length;
  }, [employees]);

  const pendingSettlementCount = useMemo(() => {
    const settledEmpIds = new Set((finalSettlements || []).map(fs => fs.employeeId));
    return (employees || []).filter(emp => {
      if (emp.eosbSettled || settledEmpIds.has(emp.id)) return false;
      const stLower = (emp.status || 'active').toLowerCase().trim();
      const hasSep = (separationRequests || []).some(s => s.employeeId === emp.id && s.status !== 'Rejected');
      const isInactive = ['inactive', 'terminated', 'resigned', 'separated', 'left'].includes(stLower);
      const hasLwd = isInactive && Boolean(emp.lastWorkingDay && emp.lastWorkingDay.trim() !== '');
      return hasSep || hasLwd || isInactive;
    }).length;
  }, [employees, finalSettlements, separationRequests]);

  const allRoles = [
    'Super Admin',
    'Admin',
    'General Manager', 
    'HR Admin', 
    'Finance/Payroll Officer', 
    'HOD',
    'Department User',
    'Project Manager', 
    'Project Engineer', 
    'Department Manager', 
    'Employee'
  ];

  // ERP Modules with Sub-Categories matching Menu Style.jpeg & Theme.png
  const navModules = useMemo(() => {
    if (currentRole === 'Employee') {
      return [
        {
          id: 'employee-portal-group',
          label: 'Self-Service Portal',
          icon: User,
          badge: 'My Data',
          subCategories: [
            { id: 'dashboard', label: 'My Overview & Profile', badge: null },
            { id: 'attendance', label: 'Attendance & Punches', badge: 'Live' },
            { id: 'leaves', label: 'Leave & Eligibility (Art. 79)', badge: null },
            { id: 'calendar', label: 'Absent & Duty Calendar', badge: 'Roster' },
            { id: 'advance', label: 'Request Salary Advance', badge: 'QAR' },
            { id: 'salary', label: 'My Wages & Payslips', badge: 'WPS' },
            { id: 'disciplinary', label: 'Disciplinary & Notices', badge: null },
            { id: 'petty-cash', label: 'Petty Cash Statements', badge: 'Dept' }
          ]
        }
      ];
    }

    return [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: Home,
      badge: null,
      subCategories: []
    },
    {
      id: 'hrms',
      label: 'Human Resources',
      icon: Users,
      badge: `${actualHeadcount}`,
      subCategories: [
        { id: 'employees', label: 'Employee Directory', badge: `${actualHeadcount}` },
        { id: 'manpower-planning', label: 'Manpower Planning', badge: 'Plan' },
        { id: 'separation', label: 'Separation & DCF', badge: activeSeparationsCount > 0 ? `${activeSeparationsCount}` : null },
        { id: 'leaves', label: 'Leave Management', badge: pendingLeaves > 0 ? `${pendingLeaves}` : null },
        { id: 'kpi', label: 'Performance & KPI', badge: null },
        { id: 'appraisal-requests', label: 'Appraisal Requests', badge: pendingAppraisalsCount > 0 ? `${pendingAppraisalsCount} Due` : '5-Stage' },
        { id: 'recruitment', label: 'Recruitment & Joining', badge: activeCandidatesCount > 0 ? `${activeCandidatesCount}` : null },
        { id: 'ctc-report', label: 'CTC Report', badge: 'Matrix' }
      ]
    },
    {
      id: 'clients-module',
      label: 'Clients & Contracts',
      icon: Building2,
      badge: null,
      subCategories: [
        { id: 'clients', label: 'Client / Contractor Register', badge: null }
      ]
    },
    {
      id: 'monthly-invoice-module',
      label: 'Monthly Invoice',
      icon: Receipt,
      badge: 'QAR',
      subCategories: [
        { id: 'monthly-invoices', label: 'Monthly Invoice', badge: null }
      ]
    },
    {
      id: 'project-finance-module',
      label: 'Projects & Recovery',
      icon: BarChart3,
      badge: 'QAR',
      subCategories: [
        { id: 'management-dashboard', label: 'Management Dashboard', badge: 'Exec' },
        { id: 'project-costs', label: 'Project Cost Register', badge: null },
        { id: 'project-pnl', label: 'Project Profit & Loss', badge: 'P&L' },
        { id: 'project-reports', label: 'Project Reports', badge: 'Matrix' },
        { id: 'legal-recovery', label: 'Legal Recovery', badge: null }
      ]
    },
    {
      id: 'accounting-module',
      label: 'Accounts',
      icon: Landmark,
      badge: 'QAR',
      subCategories: [
        { id: 'acc-dashboard', label: 'Accounts Dashboard', badge: null },
        { id: 'acc-coa', label: 'Chart of Accounts', badge: 'IFRS' },
        { id: 'acc-journals', label: 'GL & Journals', badge: null },
        { id: 'acc-ar', label: 'Accounts Receivable (AR)', badge: null },
        { id: 'acc-ap', label: 'Accounts Payable (AP)', badge: null },
        { id: 'acc-bank', label: 'Bank & Cash Reconciliation', badge: null },
        { id: 'acc-assets', label: 'Fixed Assets GL', badge: null },
        { id: 'acc-operations', label: 'Inventory & Fleet GL', badge: null },
        { id: 'acc-payroll-posting', label: 'Payroll & EOSB Posting', badge: null },
        { id: 'acc-tax', label: 'Tax, WHT & VAT', badge: null },
        { id: 'acc-budget', label: 'Budgets & Cost Centres', badge: null },
        { id: 'acc-reports', label: 'Financial Statements', badge: null },
        { id: 'acc-rules', label: 'Rules & Rates', badge: null },
        { id: 'acc-settings', label: 'Accounts Settings', badge: null }
      ]
    },
    {
      id: 'payroll-benefits-module',
      label: 'Payroll & Benefits',
      icon: Wallet,
      badge: canViewSalary(currentRole, currentUser) ? 'WPS' : null,
      subCategories: [
        { id: 'payroll-dashboard', label: 'Payroll Dashboard', badge: 'Overview' },
        { id: 'payroll', label: 'Payroll & WPS', badge: 'WPS' },
        { id: 'timesheets', label: 'Timesheets', badge: 'Monthly' },
        { id: 'attendance', label: 'Attendance & Clock', badge: pendingRegRequestsCount > 0 ? `${pendingRegRequestsCount} Req` : (biometricSettings.enabled ? 'LIVE' : null) },
        { id: 'full-final-settlement', label: 'Full & Final Settlement', badge: pendingSettlementCount > 0 ? `${pendingSettlementCount} Due` : 'EOSB' }
      ]
    },
    {
      id: 'inventory-module',
      label: 'Assets and Inventory',
      icon: Package,
      badge: lowStockCount > 0 ? `${lowStockCount} LOW` : `${inventoryItems.length + companyAssetsList.length + fleetVehiclesList.length}`,
      subCategories: [
        { id: 'assets-dashboard', label: 'Asset Dashboard', badge: null },
        { id: 'assets', label: 'Company Assets & Equipment', badge: `${companyAssetsList.length + fleetVehiclesList.length}` },
        { id: 'inventory', label: 'Stock & Inventory', badge: lowStockCount > 0 ? `${lowStockCount} LOW` : `${inventoryItems.length}` },
        { id: 'asset-protocol', label: 'Asset Protocol & Workflows', badge: pendingAssetProtocolCount > 0 ? `${pendingAssetProtocolCount} Due` : null },
        { id: 'asset-reports', label: 'Asset Reports', badge: null }
      ]
    },
    {
      id: 'procurement-module',
      label: 'Procurement',
      icon: ShoppingCart,
      badge: (pendingPRs + pendingPOs) > 0 ? `${pendingPRs + pendingPOs}` : null,
      subCategories: [
        { id: 'procurement-pr', label: 'Purchase Requisitions (PR)', badge: pendingPRs > 0 ? `${pendingPRs}` : null },
        { id: 'procurement', label: 'Purchase Orders (LPO)', badge: pendingPOs > 0 ? `${pendingPOs}` : null },
        { id: 'procurement-vendors', label: 'Vendor Directory', badge: `${vendors.length}` }
      ]
    },
    {
      id: 'fleet-module',
      label: 'Vehicle Management',
      icon: Truck,
      badge: vehicleAlertCount > 0 ? `${vehicleAlertCount} Due` : `${fleetVehiclesList.length}`,
      subCategories: [
        {
          id: 'vehicles',
          label: 'Vehicles & Fleet Register',
          badge: vehicleAlertCount > 0 ? `${vehicleAlertCount} Due` : `${fleetVehiclesList.length}`,
          alert: vehicleAlertCount > 0
        }
      ]
    },
    {
      id: 'compliance-module',
      label: 'Compliance',
      icon: ShieldCheck,
      badge: 'Law 14',
      subCategories: [
        { id: 'compliance', label: 'Labour Law No. 14', badge: 'Law 14' },
        { id: 'documents', label: 'Expiring Documents', badge: expiringCount > 0 ? `${expiringCount}` : null, alert: expiringCount > 0 },
        { id: 'letters', label: 'Issue HR Letters', badge: 'AI' },
        { id: 'eosb', label: 'EOSB Gratuity Engine', badge: null }
      ]
    },
    {
      id: 'reports-module',
      label: 'Reports',
      icon: BarChart3,
      badge: 'MIS',
      subCategories: [
        { id: 'reports', label: 'All-Module Reports Hub', badge: 'Live' },
        { id: 'hrmis-executive', label: 'HRMIS Executive Report', badge: 'HRMIS' },
        { id: 'mis-report', label: 'Monthly MIS Report', badge: 'MIS' },
        { id: 'custom-reports', label: 'Custom Report Builder', badge: 'HR / Acc' },
        { id: 'module-reports', label: 'IFRS & Module Statements', badge: '20+' },
        { id: 'ctc-report', label: 'Cost To Company (CTC)', badge: 'QAR' }
      ]
    },
    {
      id: 'self-service-module',
      label: 'Self-Service Portal',
      icon: User,
      badge: 'My Data',
      subCategories: [
        { id: 'self-overview', label: 'My Overview & Profile', badge: null },
        { id: 'self-attendance', label: 'Attendance & Punches', badge: 'Live' },
        { id: 'self-leaves', label: 'Leave & Eligibility', badge: null },
        { id: 'self-calendar', label: 'Absent & Duty Calendar', badge: 'Roster' },
        { id: 'self-advance', label: 'Request Salary Advance', badge: 'QAR' },
        { id: 'self-salary', label: 'My Wages & Payslips', badge: 'WPS' },
        { id: 'self-disciplinary', label: 'Disciplinary & Notices', badge: null },
        { id: 'self-petty-cash', label: 'Petty Cash Statements', badge: 'Dept' }
      ]
    },
    {
      id: 'settings-module',
      label: 'Settings',
      icon: Settings,
      badge: null,
      subCategories: [
        { id: 'settings', label: 'Company Settings', badge: null },
        { id: 'external-users', label: 'External User Logins', badge: externalUsers.length > 0 ? `${externalUsers.length}` : 'Users' },
        { id: 'role-settings', label: 'User Roles & Privileges', badge: 'RBAC' },
        { id: 'smtp-settings', label: 'Email / SMTP Settings', badge: 'Office 365' },
        { id: 'datacenter', label: 'Data Studio & DB', badge: null }
      ]
    }
  ];
  }, [currentRole, currentUser, actualHeadcount, pendingLeaves, pendingRegRequestsCount, pendingSettlementCount, pendingAppraisalsCount, activeCandidatesCount, lowStockCount, pendingAssetProtocolCount, pendingPRs, pendingPOs, vendors.length, fleetVehiclesList.length, companyAssetsList.length, vehicleAlertCount, expiringCount, activeSeparationsCount, biometricSettings.enabled, externalUsers.length]);

  // Determine if a module is allowed for the active user/role
  const isModuleAllowed = (moduleId: string): boolean => {
    // For employee self-service role, allow personal particulars
    if (currentRole === 'Employee') {
      return ['dashboard', 'attendance', 'leaves', 'calendar', 'advance', 'salary', 'disciplinary', 'petty-cash', 'self-petty-cash'].includes(moduleId);
    }
    // Allow self-service module and all self-* tabs for all roles
    if (moduleId.startsWith('self-') || moduleId === 'self-service-module') {
      return true;
    }
    // Super Admin has unrestricted access to all modules
    if (currentRole === 'Super Admin') return true;

    // External User Logins creation/management in Settings is for Super Admin & Admin only
    if (moduleId === 'external-users') {
      return currentRole === 'Admin';
    }

    // role-settings is accessible if explicitly granted via RBAC
    if (moduleId === 'role-settings') {
      return canUserViewModule('role-settings', currentUser, currentRole);
    }

    // smtp-settings uses its own RBAC entry (Admin has 'none')
    if (moduleId === 'smtp-settings') {
      return canUserViewModule('smtp-settings', currentUser, currentRole);
    }
    // appraisal-requests mirrors kpi permission
    if (moduleId === 'appraisal-requests') {
      return isModuleAllowed('kpi');
    }
    // vehicles falls back to assets permission for backward compatibility with stored role permissions
    if (moduleId === 'vehicles') {
      return canUserViewModule('vehicles', currentUser, currentRole) || canUserViewModule('assets', currentUser, currentRole);
    }
    if (moduleId === 'inventory-vehicles' || moduleId === 'assets-dashboard' || moduleId === 'asset-protocol' || moduleId === 'asset-reports') {
      return canUserViewModule('assets', currentUser, currentRole);
    }
    // PR and Vendor subtabs mirror procurement permission
    if (moduleId === 'procurement-pr' || moduleId === 'procurement-vendors') {
      return canUserViewModule('procurement', currentUser, currentRole);
    }
    // Report sub-routes inherit 'reports' permission
    if (moduleId === 'mis-report' || moduleId === 'custom-reports' || moduleId === 'module-reports' || moduleId === 'hrmis-executive') {
      return canUserViewModule('reports', currentUser, currentRole);
    }
    if (moduleId === 'accounting' || moduleId.startsWith('acc-')) {
      if (moduleId === 'accounting') {
        return canUserViewModule('accounting', currentUser, currentRole);
      }
      return getUserSubModuleAccess(moduleId, 'accounting', currentUser, currentRole) !== 'none';
    }

    // Comprehensive RBAC check (Checks employee custom overrides -> user allowedModules -> roleModuleAccessLevels -> roleModulePermissions + Super Admin salary unlocks)
    return canUserViewModule(moduleId, currentUser, currentRole);
  };

  // Filter modules and subcategories according to ticked permissions
  const visibleNavModules = useMemo(() => {
    return navModules
      .map(module => {
        if (module.subCategories.length > 0) {
          const filteredSubs = module.subCategories.filter(sub => isModuleAllowed(sub.id));
          return {
            ...module,
            subCategories: filteredSubs
          };
        }
        return module;
      })
      .filter(module => {
        if (module.id === 'dashboard') {
          return isModuleAllowed('dashboard');
        }
        return module.subCategories.length > 0;
      });
  }, [navModules, roleModulePermissions, roleModuleAccessLevels, roleSalaryUnlocks, canUserViewModule, canViewSalary, currentRole, currentUser]);

  const doesModuleContainActiveTab = React.useCallback((modId: string, subIds: string[]): boolean => {
    if (activeTab === 'ctc-report') {
      const targetGroup = activeParentGroupId === 'hrms' || activeParentGroupId === 'reports-module'
        ? activeParentGroupId
        : 'reports-module';
      return modId === targetGroup && subIds.includes('ctc-report');
    }
    if (modId === activeTab) return true;
    return subIds.some(
      subId =>
        subId === activeTab ||
        ((activeTab === 'overview' || activeTab === 'dashboard') && (subId === 'dashboard' || subId === 'self-overview')) ||
        (activeTab.startsWith('self-') && subId === activeTab)
    );
  }, [activeTab, activeParentGroupId]);

  const isSubTabActive = React.useCallback((modId: string, subId: string): boolean => {
    if (subId === 'ctc-report' && activeTab === 'ctc-report') {
      const targetGroup = activeParentGroupId === 'hrms' || activeParentGroupId === 'reports-module'
        ? activeParentGroupId
        : 'reports-module';
      return modId === targetGroup;
    }
    return (
      activeTab === subId ||
      ((activeTab === 'overview' || activeTab === 'dashboard') && (subId === 'dashboard' || subId === 'self-overview'))
    );
  }, [activeTab, activeParentGroupId]);

  // Track expanded modules - persist in localStorage and auto-expand active module
  const [openModules, setOpenModules] = useState<Record<string, boolean>>(() => {
    let saved: Record<string, boolean> = {};
    try {
      const raw = localStorage.getItem('anupom_sidebar_open_modules_v1');
      if (raw) saved = JSON.parse(raw);
    } catch {
      saved = {};
    }
    const initial: Record<string, boolean> = {
      'employee-portal-group': true,
      'self-service-module': true,
      ...saved
    };
    visibleNavModules.forEach(mod => {
      if (doesModuleContainActiveTab(mod.id, mod.subCategories.map(s => s.id))) {
        initial[mod.id] = true;
      }
    });
    return initial;
  });

  useEffect(() => {
    try {
      localStorage.setItem('anupom_sidebar_open_modules_v1', JSON.stringify(openModules));
    } catch {
      // Ignore storage quota errors
    }
  }, [openModules]);

  // Auto-expand module when activeTab changes
  React.useEffect(() => {
    visibleNavModules.forEach(mod => {
      if (doesModuleContainActiveTab(mod.id, mod.subCategories.map(s => s.id))) {
        setOpenModules(prev => (prev[mod.id] ? prev : { ...prev, [mod.id]: true }));
      }
    });
    if (currentRole === 'Employee') {
      setOpenModules(prev => ({ ...prev, 'employee-portal-group': true }));
    }
  }, [activeTab, visibleNavModules, currentRole, doesModuleContainActiveTab]);

  const handleTabSelect = (tabId: string, parentModuleId?: string) => {
    if (parentModuleId) {
      setActiveParentGroupId(parentModuleId);
      try {
        localStorage.setItem('anupom_sidebar_active_parent_v1', parentModuleId);
      } catch {
        // Ignore storage quota errors
      }
    }
    setActiveTab(tabId);
    setIsTabletOverlayOpen(false);
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  return (
    <>
      {/* Mobile Off-Canvas Backdrop (<768px) */}
      {isOpenMobile && (
        <div 
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-40 md:hidden transition-opacity duration-300"
          onClick={onCloseMobile}
          aria-label="Close navigation overlay"
        />
      )}

      {/* Tablet Overlay Backdrop (768px - 1279px when expanded) */}
      {isTabletOverlayOpen && (
        <div 
          className="hidden md:block xl:hidden fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-40 transition-opacity duration-200"
          onClick={() => setIsTabletOverlayOpen(false)}
          aria-label="Close tablet navigation overlay"
        />
      )}

      {/* Tablet Layout Spacer so main content doesn't shift when tablet rail expands as fixed overlay */}
      {isTabletOverlayOpen && (
        <div className="hidden md:block xl:hidden w-[72px] shrink-0" aria-hidden="true" />
      )}

      <aside 
        className={[
          'erp-sidebar border-r shrink-0 flex flex-col justify-between overflow-y-auto transition-all duration-300 shadow-2xl select-none',
          // Mobile (<768px): off-canvas drawer width min(85vw, 310px), full dynamic viewport height
          'fixed inset-y-0 left-0 z-50 w-[min(85vw,310px)] h-[100dvh]',
          isOpenMobile ? 'translate-x-0' : '-translate-x-full md:translate-x-0',
          // Tablet (768-1279px): 72px icon rail by default, or 300px fixed overlay when clicked
          isTabletOverlayOpen
            ? 'md:fixed md:inset-y-0 md:left-0 md:z-50 md:w-[300px] md:h-[100dvh]'
            : 'md:sticky md:top-[var(--app-navbar-height,5.75rem)] md:h-[calc(100dvh-var(--app-navbar-height,5.75rem))] md:w-[72px] md:z-30',
          // Desktop (>=1280px): sticky sidebar, fluid 260px-308px expanded or 72px collapsed
          'xl:sticky xl:top-[var(--app-navbar-height,5.75rem)] xl:h-[calc(100dvh-var(--app-navbar-height,5.75rem))] xl:z-30',
          isDesktopCollapsed ? 'xl:w-[72px]' : 'xl:w-[clamp(16.25rem,18vw,19.25rem)]'
        ].join(' ')}
        style={{
          background: 'var(--sidebar-bg, linear-gradient(180deg, rgba(8, 18, 35, 0.96) 0%, rgba(5, 12, 24, 0.98) 100%))',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          borderColor: 'var(--sidebar-border, rgba(56, 189, 248, 0.16))'
        }}
      >
        <div className="p-3 space-y-4">

          {/* Mobile Drawer Close Header (<768px) */}
          <div className="flex items-center justify-between md:hidden pb-3 mb-1 border-b border-slate-800/80">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-white tracking-wide truncate">Enterprise Navigation</span>
              <span className="text-[10px] bg-cyan-500/20 text-cyan-300 px-2 py-0.5 rounded-full font-mono font-semibold shrink-0">Menu</span>
            </div>
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
              aria-label="Close menu"
            >
              <X className="w-5 h-5 text-slate-300" />
            </button>
          </div>

          {/* 1. BRAND HEADER + COLLAPSE / EXPAND TOGGLE */}
          <div className="flex items-center justify-between gap-2 px-1 pt-1">
            <div 
              className={`flex items-center gap-3 min-w-0 ${
                !isTabletOverlayOpen ? 'md:justify-center md:w-full' : ''
              } ${isDesktopCollapsed ? 'xl:justify-center xl:w-full' : 'xl:justify-start xl:w-auto'}`}
              title={`${company?.name?.trim() || 'Anupom'} — ERP Cloud Enterprise`}
            >
              <div 
                onClick={() => {
                  // On tablet rail or collapsed desktop, clicking brand icon expands sidebar
                  if (window.innerWidth >= 768 && window.innerWidth < 1280 && !isTabletOverlayOpen) {
                    setIsTabletOverlayOpen(true);
                  } else if (window.innerWidth >= 1280 && isDesktopCollapsed) {
                    toggleDesktopCollapse();
                  }
                }}
                className="relative shrink-0 cursor-pointer"
              >
                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-cyan-400 via-sky-500 to-blue-600 p-[2px] shadow-[0_0_16px_rgba(6,182,212,0.45)]">
                  <div className="w-full h-full rounded-full bg-slate-950 flex items-center justify-center">
                    <Sparkles className="w-4 h-4 text-cyan-300 animate-pulse" />
                  </div>
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-slate-950" />
              </div>
              
              <div className={`min-w-0 flex-1 ${
                isTabletOverlayOpen ? 'md:block' : 'md:hidden'
              } ${isDesktopCollapsed ? 'xl:hidden' : 'xl:block'}`}>
                <div className="flex items-center gap-1.5">
                  <span className="text-base font-black text-white tracking-tight truncate">Anupom</span>
                </div>
                <p
                  className="text-[10px] text-cyan-400/90 font-medium tracking-wide truncate"
                  title={company?.name?.trim() || 'ERP Cloud Enterprise'}
                >
                  {company?.name?.trim() || 'ERP Cloud Enterprise'}
                </p>
              </div>
            </div>

            {/* Tablet Expand/Collapse Overlay Toggle (768-1279px) */}
            <button
              type="button"
              onClick={() => setIsTabletOverlayOpen(prev => !prev)}
              className={`hidden md:flex xl:hidden p-1.5 rounded-xl text-slate-400 hover:text-cyan-300 hover:bg-slate-800/70 transition shrink-0 ${
                !isTabletOverlayOpen ? 'mx-auto mt-1' : ''
              }`}
              title={isTabletOverlayOpen ? 'Collapse to Icon Rail' : 'Expand Navigation Menu'}
              aria-label={isTabletOverlayOpen ? 'Collapse navigation' : 'Expand navigation'}
            >
              {isTabletOverlayOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>

            {/* Desktop Collapse/Expand Toggle (>=1280px) */}
            <button
              type="button"
              onClick={toggleDesktopCollapse}
              className={`hidden xl:flex p-1.5 rounded-xl text-slate-400 hover:text-cyan-300 hover:bg-slate-800/70 transition shrink-0 ${
                isDesktopCollapsed ? 'mx-auto mt-1' : ''
              }`}
              title={isDesktopCollapsed ? 'Expand Sidebar (264px)' : 'Collapse Sidebar to Icons (72px)'}
              aria-label={isDesktopCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {isDesktopCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* 2. ERP NAVIGATION MODULES & SUB-CATEGORIES */}
          <nav className="space-y-1.5" aria-label="Primary Sidebar Navigation">
            {visibleNavModules.map(module => {
              const Icon = module.icon;
              const hasSubCategories = module.subCategories.length > 0;
              const isModuleActive = doesModuleContainActiveTab(module.id, module.subCategories.map(s => s.id));
              const isOpen = openModules[module.id] ?? false;

              // Determine classes for labels/badges based on rail vs expanded state
              const labelVisibilityClass = `${
                isTabletOverlayOpen ? 'md:flex' : 'md:hidden'
              } ${isDesktopCollapsed ? 'xl:hidden' : 'xl:flex'}`;

              return (
                <div key={module.id} className="space-y-1">
                  {/* Parent Module Item */}
                  <button
                    type="button"
                    title={module.badge ? `${module.label} (${module.badge})` : module.label}
                    onMouseEnter={() => {
                      const targetTab = module.subCategories[0]?.id || module.id;
                      prefetchModuleForTab(targetTab);
                    }}
                    onFocus={() => {
                      const targetTab = module.subCategories[0]?.id || module.id;
                      prefetchModuleForTab(targetTab);
                    }}
                    onClick={() => {
                      // If user clicks an icon on Tablet rail (768-1279px) and module has subcategories, expand overlay
                      if (window.innerWidth >= 768 && window.innerWidth < 1280 && !isTabletOverlayOpen && hasSubCategories) {
                        setIsTabletOverlayOpen(true);
                        setOpenModules(prev => ({ ...prev, [module.id]: true }));
                        return;
                      }
                      // If user clicks an icon on Desktop collapsed rail (>=1280px) and module has subcategories, expand or navigate
                      if (window.innerWidth >= 1280 && isDesktopCollapsed && hasSubCategories) {
                        const firstTab = module.subCategories[0]?.id;
                        if (firstTab) handleTabSelect(firstTab, module.id);
                        return;
                      }

                      if (hasSubCategories) {
                        const firstTab = module.subCategories[0]?.id;
                        if (!openModules[module.id]) {
                          setOpenModules(prev => ({ ...prev, [module.id]: true }));
                          if (firstTab && activeTab !== firstTab) {
                            handleTabSelect(firstTab, module.id);
                          }
                        } else {
                          const isAnySubActive = doesModuleContainActiveTab(module.id, module.subCategories.map(s => s.id));
                          if (!isAnySubActive && firstTab) {
                            handleTabSelect(firstTab, module.id);
                          } else {
                            setOpenModules(prev => ({ ...prev, [module.id]: false }));
                          }
                        }
                      } else {
                        handleTabSelect(module.id, module.id);
                      }
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs transition-all duration-200 group min-h-[42px] relative ${
                      !isTabletOverlayOpen ? 'md:justify-center md:px-0' : ''
                    } ${isDesktopCollapsed ? 'xl:justify-center xl:px-0' : 'xl:justify-between xl:px-3.5'} ${
                      isModuleActive
                        ? 'erp-sidebar-active-item bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
                    }`}
                  >
                    <div className={`flex items-center gap-2.5 min-w-0 flex-1 ${
                      !isTabletOverlayOpen ? 'md:justify-center' : ''
                    } ${isDesktopCollapsed ? 'xl:justify-center' : ''}`}>
                      <Icon className={`w-4 h-4 shrink-0 transition-colors ${
                        isModuleActive ? 'text-cyan-300' : 'text-slate-400 group-hover:text-cyan-400'
                      }`} />
                      <span 
                        className={`leading-snug line-clamp-2 text-start tracking-wide ${
                          isTabletOverlayOpen ? 'md:inline' : 'md:hidden'
                        } ${isDesktopCollapsed ? 'xl:hidden' : 'xl:inline'}`}
                        title={module.label}
                      >
                        {module.label}
                      </span>
                    </div>

                    {/* Right-aligned badge & chevron when expanded */}
                    <div className={`flex items-center gap-1.5 shrink-0 ms-auto pl-1 ${labelVisibilityClass}`}>
                      {module.badge && (
                        <span className={`px-2 py-0.5 text-[9px] rounded-full font-mono font-bold whitespace-nowrap shrink-0 ${
                          isModuleActive 
                            ? 'bg-cyan-400 text-slate-950 shadow-sm' 
                            : 'bg-slate-800/80 text-cyan-300 border border-slate-700/60'
                        }`}>
                          {module.badge}
                        </span>
                      )}

                      {hasSubCategories && (
                        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 group-hover:text-cyan-300 transition-transform duration-200 shrink-0 ${
                          isOpen ? 'rotate-180 text-cyan-300' : ''
                        }`} />
                      )}
                    </div>

                    {/* Compact dot indicator when collapsed to icon-only rail */}
                    {module.badge && (
                      <span 
                        className={`hidden ${
                          !isTabletOverlayOpen ? 'md:block' : 'md:hidden'
                        } ${isDesktopCollapsed ? 'xl:block' : 'xl:hidden'} absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-cyan-400 ring-2 ring-slate-950`}
                      />
                    )}
                  </button>

                  {/* Sub-Category Items (Shown when sidebar is expanded on Mobile/Tablet-Overlay/Desktop) */}
                  {hasSubCategories && isOpen && (
                    <div className={`border-l-2 border-cyan-500/20 ms-4 ps-2.5 space-y-1 py-0.5 animate-in fade-in duration-150 ${
                      isTabletOverlayOpen ? 'md:block' : 'md:hidden'
                    } ${isDesktopCollapsed ? 'xl:hidden' : 'xl:block'}`}>
                      {module.subCategories.map(sub => {
                        const isSubActive = isSubTabActive(module.id, sub.id);
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onMouseEnter={() => prefetchModuleForTab(sub.id)}
                            onFocus={() => prefetchModuleForTab(sub.id)}
                            onClick={() => handleTabSelect(sub.id, module.id)}
                            title={sub.badge ? `${sub.label} (${sub.badge})` : sub.label}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs transition-all duration-150 group min-h-[38px] ${
                              isSubActive
                                ? 'erp-sidebar-active-sub bg-gradient-to-r from-cyan-500/20 via-sky-500/10 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_15px_rgba(6,182,212,0.18)]'
                                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 font-medium border border-transparent'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 transition-all ${
                                isSubActive 
                                  ? 'bg-cyan-400 shadow-[0_0_8px_#00d2ff] scale-125' 
                                  : 'bg-slate-600 group-hover:bg-cyan-400/60'
                              }`} />
                              <span className="leading-snug line-clamp-2 text-start" title={sub.label}>{sub.label}</span>
                            </div>

                            {sub.badge && (
                              <span className={`px-1.5 py-0.5 text-[9px] rounded-full font-mono font-bold whitespace-nowrap shrink-0 ms-auto ${
                                sub.alert
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                  : isSubActive
                                    ? 'bg-cyan-400 text-slate-950 shadow-sm'
                                    : 'bg-slate-800/80 text-cyan-300/80 border border-slate-700/60'
                              }`}>
                                {sub.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

        </div>

        {/* 4. USER PROFILE CARD AT BOTTOM */}
        <div className="erp-sidebar-footer p-2.5 border-t border-slate-800/80 bg-slate-950/40 relative" ref={roleSelectorRef}>
          <button
            type="button"
            onClick={() => setShowRoleSelector(!showRoleSelector)}
            className={`erp-sidebar-role-card w-full p-2 rounded-xl bg-slate-900/70 border border-slate-800/80 hover:border-cyan-500/40 backdrop-blur-md transition-all duration-200 flex items-center justify-between group shadow-sm text-start ${
              !isTabletOverlayOpen ? 'md:justify-center' : ''
            } ${isDesktopCollapsed ? 'xl:justify-center' : 'xl:justify-between'}`}
            title={`${currentUser?.name || 'Diya'} — ${currentRole} (Click to Switch Role)`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative shrink-0">
                {currentUser?.photoUrl ? (
                  <img 
                    src={currentUser.photoUrl} 
                    alt={currentUser.name} 
                    className="w-8 h-8 rounded-full object-cover border border-cyan-400/40"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-cyan-500 to-sky-400 p-[1px] shadow-sm">
                    <div className="w-full h-full rounded-full bg-slate-950 flex items-center justify-center text-cyan-300 font-bold text-xs select-none">
                      {currentUser?.name ? currentUser.name.split(' ').map(n => n[0]).slice(0, 2).join('') : 'DI'}
                    </div>
                  </div>
                )}
                <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-slate-950" />
              </div>

              <div className={`min-w-0 flex-1 ${
                isTabletOverlayOpen ? 'md:block' : 'md:hidden'
              } ${isDesktopCollapsed ? 'xl:hidden' : 'xl:block'}`}>
                <p className="text-xs font-bold text-white truncate group-hover:text-cyan-200 transition-colors" title={currentUser?.name}>
                  {currentUser?.name ? currentUser.name.split(' ')[0] : 'Diya'}
                </p>
                <p className="text-[10px] text-cyan-400/90 truncate font-medium" title={currentRole}>
                  {currentRole === 'Super Admin' ? 'HR Manager' : currentRole}
                </p>
              </div>
            </div>

            <ChevronRight className={`w-4 h-4 text-slate-500 group-hover:text-cyan-400 group-hover:translate-x-0.5 transition-all shrink-0 ms-1 ${
              isTabletOverlayOpen ? 'md:block' : 'md:hidden'
            } ${isDesktopCollapsed ? 'xl:hidden' : 'xl:block'}`} />
          </button>

          {/* Role Selector Popup */}
          {showRoleSelector && (
            <div 
              className="erp-sidebar-role-popover fixed md:absolute bottom-16 left-2 sm:left-3 w-64 max-w-[calc(100vw-1rem)] p-2.5 rounded-xl border border-cyan-500/30 bg-slate-900/95 backdrop-blur-xl shadow-2xl z-50 space-y-1 animate-in fade-in zoom-in-95 duration-150"
            >
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-800 px-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    {(currentUser?.role === 'Super Admin' || isSuperAdminClaim || currentUser?.empNo === '1002' || currentUser?.empNo === '1000' || currentUser?.id === 'emp-1002' || currentUser?.id === 'emp-1000')
                      ? 'Switch Active Role'
                      : 'Assigned Access Role'}
                  </span>
                  <span className="text-[9px] text-cyan-400 font-mono">RBAC</span>
                </div>
                {(currentUser?.role === 'Super Admin' || isSuperAdminClaim || currentUser?.empNo === '1002' || currentUser?.empNo === '1000' || currentUser?.id === 'emp-1002' || currentUser?.id === 'emp-1000') ? (
                  <div className="max-h-64 overflow-y-auto space-y-0.5 pr-0.5">
                    {allRoles.map(role => (
                      <button
                        key={role}
                        type="button"
                        onClick={() => {
                          setCurrentRole(role as any);
                          setShowRoleSelector(false);
                        }}
                        className={`w-full text-start px-2 py-1.5 rounded-lg text-xs flex items-center justify-between ${
                          currentRole === role 
                            ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30' 
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <span className="truncate">{role}</span>
                        {currentRole === role && <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="px-2 py-1.5 rounded-lg text-xs bg-slate-800/70 text-cyan-300 border border-slate-700/80 flex items-center justify-between">
                    <span className="truncate font-semibold">{currentRole}</span>
                    <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  </div>
                )}
                <div className="pt-1.5 border-t border-slate-800 mt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowRoleSelector(false);
                      logout();
                    }}
                    className="w-full text-start px-2 py-1.5 rounded-lg text-xs flex items-center gap-2 text-rose-400 hover:bg-rose-950/40 transition font-medium"
                  >
                    <LogOut className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span className="truncate">Sign Out (Lock Portal)</span>
                  </button>
                </div>
              </div>
          )}
        </div>
      </aside>
    </>
  );
};

