import React, { useState, useEffect, useTransition, useRef, Suspense } from 'react';
import { HRProvider, useHR } from './context/HRContext';
import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import type { DirectoryWarningFilter } from './components/PayrollDashboardView';
import { isBirthdayToday, getBirthdayEmployeesToday } from './utils/birthdayUtils';
import { LiquidBackground } from './components/LiquidBackground';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { Home, Users, Briefcase, CalendarRange, Layers, Lock, Clock, CalendarCheck, DollarSign, BellRing, ArrowRight, X, CheckCircle2, RotateCcw } from 'lucide-react';
import { LazyModules, prefetchCoreModules, prefetchModuleForTab, attemptGuardedChunkReload } from './utils/moduleLoaders';
import { DashboardView } from './components/DashboardView';
import { getQatarTodayISO } from './utils/qatarDateMoney';
import { getPendingDCFApprovalsForUser, canUserActOnSeparationRequest } from './utils/dcfNotifications';
import { useViewport, useCssVarElementHeight } from './hooks/useViewport';
import { PWAUpdatePrompt } from './components/PWAUpdatePrompt';
import { OfflineStatusIndicator } from './components/OfflineStatusIndicator';
import { PWAShareAndFileBridge } from './components/PWAShareAndFileBridge';

const {
  EmployeeDirectoryView,
  DocumentVaultView,
  LeaveManagementView,
  PayrollView,
  PayrollDashboardView,
  FullAndFinalSettlementView,
  EOSBLiabilityView,
  ExecutiveComplianceView,
  CompanySettingsView,
  ProcurementView,
  AssetManagementView,
  VehiclesAndAssetsView,
  ReportsView,
  CTCReportView,
  AttendanceView,
  AdminLettersView,
  BackendDataCenterView,
  RecruitmentIndeedView,
  KpiKraPerformanceView,
  FinanceView,
  AccountingShellView,
  SeparationView,
  RoleSettingsView,
  EmployeePortalView,
  PrintSummaryReportModal,
  BirthdayCelebrationModal,
  ManpowerPlanningView,
  ClientRegisterView,
  TimesheetsView,
  MonthlyInvoiceView,
  ProjectCostRegisterView,
  ProjectPnlView,
  ProjectReportsView,
  LegalRecoveryView,
  ManagementDashboardView,
} = LazyModules;

function ModuleLoadingFallback() {
  return (
    <div className="w-full min-h-[320px] flex items-center justify-center p-8">
      <div className="flex flex-col items-center gap-3 text-slate-300">
        <div className="w-8 h-8 rounded-full border-2 border-cyan-500/30 border-t-cyan-400 animate-spin" />
        <span className="text-xs font-medium tracking-wide text-slate-400">Loading module...</span>
      </div>
    </div>
  );
}

function SalaryRestrictedView({ onGoToDashboard }: { onGoToDashboard: () => void }) {
  const { company } = useHR();
  const orgName = company?.name?.trim() || 'Corporate Governance';
  return (
    <div className="max-w-2xl mx-2 sm:mx-auto my-6 sm:my-12 p-5 sm:p-8 bg-slate-900 border border-amber-500/30 rounded-2xl text-center space-y-4 shadow-2xl">
      <div className="w-14 h-14 sm:w-16 sm:h-16 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
        <Lock className="w-7 h-7 sm:w-8 sm:h-8" />
      </div>
      <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">Salary Confidentiality Access Control</h2>
      <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
        Under Qatar Labour Law No. 14 of 2004 and {orgName} Corporate Governance, salary figures, financial settlements, payroll processing, and Cost-To-Company (CTC) breakdowns are strictly confidential and visible exclusively to:
      </p>
      <div className="flex flex-wrap justify-center gap-2 pt-2">
        <span className="px-3 py-1 bg-purple-500/20 text-purple-300 border border-purple-500/40 rounded-full text-xs font-bold">Super Admin</span>
        <span className="px-3 py-1 bg-rose-500/20 text-rose-300 border border-rose-500/40 rounded-full text-xs font-bold">General Manager (GM)</span>
        <span className="px-3 py-1 bg-blue-500/20 text-blue-300 border border-blue-500/40 rounded-full text-xs font-bold">HR / HR Manager</span>
        <span className="px-3 py-1 bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded-full text-xs font-bold">Management</span>
      </div>
      <div className="pt-4">
        <button
          onClick={onGoToDashboard}
          className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition shadow"
        >
          Return to Dashboard
        </button>
      </div>
    </div>
  );
}

function ModuleRestrictedView({ moduleName, onGoToDashboard }: { moduleName: string; onGoToDashboard: () => void }) {
  return (
    <div className="max-w-xl mx-2 sm:mx-auto my-6 sm:my-12 p-5 sm:p-8 bg-slate-900 border border-amber-500/30 rounded-2xl text-center space-y-4 shadow-2xl">
      <div className="w-14 h-14 sm:w-16 sm:h-16 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
        <Lock className="w-7 h-7 sm:w-8 sm:h-8" />
      </div>
      <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">Privilege Access Control</h2>
      <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
        Access to <strong className="text-white">{moduleName}</strong> is restricted for your current role. Please contact a Super Administrator if additional privileges are required.
      </p>
      <div className="pt-2">
        <button
          onClick={onGoToDashboard}
          className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition shadow"
        >
          Return to Dashboard
        </button>
      </div>
    </div>
  );
}

function HRAppContent() {
  useViewport();
  const {
    isAuthenticated,
    canUserViewModule,
    getUserSubModuleAccess,
    canAccessConfidentialModule,
    currentRole,
    currentUser,
    employees,
    company,
    separationRequests,
    approvalWorkflowConfigs,
    assets,
    itemIssuances,
    latestDCFActivityEvent,
    dismissLatestDCFActivity,
    notifyActiveTab
  } = useHR();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isTabPending, startTabTransition] = useTransition();
  const [focusedDirectoryEmployeeId, setFocusedDirectoryEmployeeId] = useState<string | null>(null);
  const [directoryComplianceFilter, setDirectoryComplianceFilter] = useState<DirectoryWarningFilter | null>(null);
  const [focusedSeparationId, setFocusedSeparationId] = useState<string | null>(null);
  const [showPrintSummaryModal, setShowPrintSummaryModal] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const mobileDockRef = useRef<HTMLElement>(null);
  useCssVarElementHeight(mobileDockRef, '--app-bottom-nav-height', 64);

  // Keep document title & meta tags synchronized with active company name in real time
  useEffect(() => {
    const activeCompanyName = (company?.name || '').trim();
    if (!activeCompanyName) return;
    const fullTitle = `${activeCompanyName} - Qatar Labour Law Compliant HRMIS`;
    const fullDesc = `Qatar Labour Law compliant HR Management System for ${activeCompanyName}.`;
    document.title = fullTitle;
    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', content);
    };
    setMeta('meta[name="description"]', fullDesc);
    setMeta('meta[property="og:title"]', fullTitle);
    setMeta('meta[property="og:description"]', fullDesc);
    setMeta('meta[name="apple-mobile-web-app-title"]', activeCompanyName);
  }, [company?.name]);

  // Dismiss native-style standalone launch splash screen smoothly once React mounts
  useEffect(() => {
    const splash = document.getElementById('pwa-standalone-splash');
    if (splash) {
      splash.classList.add('pwa-splash-hidden');
      const timer = setTimeout(() => splash.remove(), 320);
      return () => clearTimeout(timer);
    }
  }, []);

  // Recover seamlessly if Vite chunk/module preloading hits a stale dev/deploy asset
  useEffect(() => {
    const handlePreloadError = (event: Event) => {
      event.preventDefault();
      attemptGuardedChunkReload();
    };
    window.addEventListener('vite:preloadError', handlePreloadError);
    return () => window.removeEventListener('vite:preloadError', handlePreloadError);
  }, []);

  // Support Web App Manifest shortcut deep-links (e.g. /?tab=attendance)
  useEffect(() => {
    if (!isAuthenticated) return;
    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get('tab');
    const allowedShortcutTabs = new Set(['dashboard', 'attendance', 'leaves', 'finance-petty-cash', 'employees', 'salary', 'documents']);
    if (requestedTab && allowedShortcutTabs.has(requestedTab)) {
      if (currentRole === 'Employee' && requestedTab === 'finance-petty-cash') {
        setActiveTab('petty-cash');
      } else {
        setActiveTab(requestedTab);
      }
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        // ignore
      }
    }
  }, [isAuthenticated, currentRole]);

  // Staggered idle background preloading of ERP modules right after authentication
  useEffect(() => {
    if (!isAuthenticated) return;
    return prefetchCoreModules(currentRole === 'Employee');
  }, [isAuthenticated, currentRole]);

  const switchTab = (tab: string) => {
    prefetchModuleForTab(tab);
    startTabTransition(() => {
      setActiveTab(tab);
    });
  };

  const navigateToTab = (
    tab: string,
    employeeId?: string,
    complianceFilter?: DirectoryWarningFilter
  ) => {
    prefetchModuleForTab(tab);
    startTabTransition(() => {
      setActiveTab(tab);
      if (tab === 'employees') {
        if (employeeId !== undefined) {
          setFocusedDirectoryEmployeeId(employeeId || null);
        }
        if (complianceFilter !== undefined) {
          setDirectoryComplianceFilter(complianceFilter);
        }
      }
    });
  };
  
  // Birthday Celebration & Notification Modal state
  const [showBirthdayModal, setShowBirthdayModal] = useState(false);
  const [birthdayPreviewCelebrant, setBirthdayPreviewCelebrant] = useState<any>(undefined);

  const todayCelebrants = React.useMemo(() => {
    return getBirthdayEmployeesToday(employees);
  }, [employees]);

  const isSelfBirthday = React.useMemo(() => {
    return isBirthdayToday(currentUser?.dob);
  }, [currentUser?.dob]);

  // When an employee logs in, wish them animated birthday wishes if it's their birthday,
  // or show the celebratory birthday notification popup if any colleague has a birthday today.
  useEffect(() => {
    if (!isAuthenticated || !currentUser) return;

    const todayDateStr = getQatarTodayISO();
    const sessionKey = `anupom_birthday_seen_${currentUser.id || currentUser.empNo}_${todayDateStr}`;
    const alreadySeen = sessionStorage.getItem(sessionKey);

    if (!alreadySeen && (isSelfBirthday || todayCelebrants.length > 0)) {
      setShowBirthdayModal(true);
      sessionStorage.setItem(sessionKey, 'true');
    }
  }, [isAuthenticated, currentUser?.id, currentUser?.empNo, isSelfBirthday, todayCelebrants.length]);

  const pendingDCFApprovals = React.useMemo(() => {
    if (!isAuthenticated || !currentUser) return [];
    return getPendingDCFApprovalsForUser(separationRequests, {
      currentUser,
      currentRole,
      configs: approvalWorkflowConfigs,
      tenantId: company?.tenantId,
      assets,
      itemIssuances
    });
  }, [isAuthenticated, currentUser, currentRole, separationRequests, approvalWorkflowConfigs, company?.tenantId, assets, itemIssuances]);

  const canAccessSeparationByAssignment = React.useMemo(() => {
    if (!isAuthenticated || !currentUser) return false;
    if (pendingDCFApprovals.length > 0) return true;
    return separationRequests.some(req =>
      canUserActOnSeparationRequest({
        req,
        currentUser,
        currentRole,
        configs: approvalWorkflowConfigs,
        tenantId: company?.tenantId
      })
    );
  }, [isAuthenticated, currentUser, currentRole, pendingDCFApprovals.length, separationRequests, approvalWorkflowConfigs, company?.tenantId]);

  useEffect(() => {
    if (!isAuthenticated) {
      setFocusedSeparationId(null);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!latestDCFActivityEvent) return;
    const timer = setTimeout(() => {
      dismissLatestDCFActivity();
    }, 9000);
    return () => clearTimeout(timer);
  }, [latestDCFActivityEvent?.eventId, dismissLatestDCFActivity]);

  const openSeparationDCF = (separationId?: string) => {
    setFocusedSeparationId(separationId || null);
    switchTab('separation');
  };

  const isFinanceActive = 
    activeTab === 'finance' || 
    activeTab === 'finance-petty-cash' || 
    activeTab === 'petty-cash' || 
    activeTab === 'finance-visa' || 
    activeTab === 'visa-renewal' || 
    activeTab === 'visa-requests' || 
    activeTab === 'finance-closures' || 
    activeTab === 'finance-analytics';

  const isVehiclesActive = activeTab === 'vehicles';
  const isInventoryActive =
    activeTab === 'assets-dashboard' ||
    activeTab === 'inventory' ||
    activeTab === 'assets' ||
    activeTab === 'inventory-vehicles' ||
    activeTab === 'asset-protocol' ||
    activeTab === 'asset-reports';

  const isSeparationActive = 
    activeTab === 'separation' || 
    activeTab === 'dcf' || 
    activeTab === 'resignation' || 
    activeTab === 'termination';

  const effectiveFinanceSubTab: 'petty-cash' | 'visa-requests' | 'closures' | 'analytics' = 
    (activeTab === 'finance-visa' || activeTab === 'visa-renewal' || activeTab === 'visa-requests')
      ? 'visa-requests'
      : activeTab === 'finance-closures'
        ? 'closures'
        : activeTab === 'finance-analytics'
          ? 'analytics'
          : 'petty-cash';

  // Auto-close mobile navigation drawer whenever active tab changes & notify context for on-demand cloud sync
  useEffect(() => {
    setIsMobileNavOpen(false);
    notifyActiveTab?.(activeTab);
  }, [activeTab, notifyActiveTab]);

  // Security gate: nobody can open the application without user id and password after publish
  if (!isAuthenticated) {
    return <LoginView />;
  }

  const renderActiveModule = () => {
    if (currentRole === 'Employee' && isSeparationActive && canAccessSeparationByAssignment) {
      return (
        <SeparationView
          focusedRequestId={focusedSeparationId}
          onClearFocusedRequest={() => setFocusedSeparationId(null)}
          onNavigateToEmployee={(empId) => navigateToTab('employees', empId)}
          onBackToPortal={() => switchTab('dashboard')}
        />
      );
    }

    if (currentRole === 'Employee' || activeTab.startsWith('self-')) {
      return (
        <EmployeePortalView
          initialSubTab={
            activeTab === 'attendance' || activeTab === 'self-attendance' ? 'attendance' :
            activeTab === 'leaves' || activeTab === 'self-leaves' ? 'leaves' :
            activeTab === 'calendar' || activeTab === 'self-calendar' ? 'calendar' :
            activeTab === 'advance' || activeTab === 'self-advance' ? 'advance' :
            activeTab === 'salary' || activeTab === 'self-salary' ? 'salary' :
            activeTab === 'disciplinary' || activeTab === 'self-disciplinary' ? 'disciplinary' :
            activeTab === 'petty-cash' || activeTab === 'self-petty-cash' ? 'petty-cash' :
            'overview'
          }
          onNavigateTab={(tab) => {
            if (currentRole === 'Employee') {
              switchTab(tab);
            } else {
              switchTab(tab.startsWith('self-') ? tab : `self-${tab === 'dashboard' ? 'overview' : tab}`);
            }
          }}
          onOpenSeparationDCF={openSeparationDCF}
        />
      );
    }

    const hasRouteAccess = (moduleId: string): boolean => {
      if (currentRole === 'Super Admin') return true;
      return canUserViewModule(moduleId, currentUser, currentRole);
    };

    if (activeTab === 'dashboard') {
      return hasRouteAccess('dashboard') ? (
        <DashboardView
          setActiveTab={switchTab}
          onOpenPrintSummary={() => setShowPrintSummaryModal(true)}
          onOpenSeparationDCF={openSeparationDCF}
        />
      ) : (
        <ModuleRestrictedView moduleName="Executive Dashboard" onGoToDashboard={() => switchTab('self-overview')} />
      );
    }
    if (activeTab === 'compliance') {
      return hasRouteAccess('compliance') ? (
        <ExecutiveComplianceView
          onOpenPrintSummary={() => setShowPrintSummaryModal(true)}
        />
      ) : (
        <ModuleRestrictedView moduleName="Labour Law No. 14 Compliance" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'recruitment') {
      return hasRouteAccess('recruitment') ? (
        <RecruitmentIndeedView
          onNavigateToEmployee={(empId) => navigateToTab('employees', empId)}
        />
      ) : (
        <ModuleRestrictedView moduleName="Recruitment & Joining" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'employees') {
      return hasRouteAccess('employees') ? (
        <EmployeeDirectoryView
          focusEmployeeId={focusedDirectoryEmployeeId}
          complianceFilter={directoryComplianceFilter}
          onClearNavigationFilter={() => {
            setFocusedDirectoryEmployeeId(null);
            setDirectoryComplianceFilter(null);
          }}
        />
      ) : (
        <ModuleRestrictedView moduleName="Employee Directory" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'manpower-planning') {
      return hasRouteAccess('manpower-planning') ? (
        <ManpowerPlanningView />
      ) : (
        <ModuleRestrictedView moduleName="Manpower Planning" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (isSeparationActive) {
      return (hasRouteAccess('separation') || canAccessSeparationByAssignment) ? (
        <SeparationView
          focusedRequestId={focusedSeparationId}
          onClearFocusedRequest={() => setFocusedSeparationId(null)}
          onNavigateToEmployee={(empId) => navigateToTab('employees', empId)}
        />
      ) : (
        <ModuleRestrictedView moduleName="Separation & DCF" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'letters') {
      return hasRouteAccess('letters') ? (
        <AdminLettersView />
      ) : (
        <ModuleRestrictedView moduleName="Issue HR Letters" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'kpi' || activeTab === 'appraisal-requests') {
      return hasRouteAccess('kpi') ? (
        <KpiKraPerformanceView initialTab={activeTab === 'appraisal-requests' ? 'requests' : undefined} />
      ) : (
        <ModuleRestrictedView moduleName={activeTab === 'appraisal-requests' ? 'Appraisal Requests' : 'Performance & KPI'} onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'documents') {
      return hasRouteAccess('documents') ? (
        <DocumentVaultView />
      ) : (
        <ModuleRestrictedView moduleName="Expiring Documents Vault" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'attendance') {
      return hasRouteAccess('attendance') ? (
        <AttendanceView setActiveTabProp={switchTab} />
      ) : (
        <ModuleRestrictedView moduleName="Attendance & Clock" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'leaves') {
      return hasRouteAccess('leaves') ? (
        <LeaveManagementView />
      ) : (
        <ModuleRestrictedView moduleName="Leave Management" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'procurement' || activeTab === 'procurement-pr' || activeTab === 'procurement-vendors') {
      return hasRouteAccess('procurement') ? (
        <ProcurementView
          initialTab={
            activeTab === 'procurement-pr'
              ? 'prs'
              : activeTab === 'procurement-vendors'
                ? 'vendors'
                : undefined
          }
        />
      ) : (
        <ModuleRestrictedView moduleName="Procurement & Purchasing" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (isVehiclesActive) {
      return hasRouteAccess('vehicles') ? (
        <VehiclesAndAssetsView
          activeSection="vehicles"
          onSelectSection={(section) => switchTab(section)}
        />
      ) : (
        <ModuleRestrictedView moduleName="Vehicle Management" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (isInventoryActive) {
      const invModuleId = activeTab === 'inventory' ? 'inventory' : 'assets';
      const invModuleLabel =
        activeTab === 'inventory-vehicles'
          ? 'Assets and Inventory — Vehicles Register'
          : activeTab === 'assets-dashboard'
            ? 'Assets and Inventory — Asset Dashboard'
            : activeTab === 'asset-protocol'
              ? 'Assets and Inventory — Asset Protocol & Workflows'
              : activeTab === 'asset-reports'
                ? 'Assets and Inventory — Reports'
                : activeTab === 'assets'
                  ? 'Assets and Inventory — Company Assets & Equipment'
                  : 'Assets and Inventory — Stock & Inventory';
      return hasRouteAccess(invModuleId) ? (
        <AssetManagementView
          initialTab={
            activeTab === 'assets'
              ? 'assets'
              : activeTab === 'inventory-vehicles'
                ? 'vehicles'
                : activeTab === 'asset-protocol'
                  ? 'protocol'
                  : activeTab === 'asset-reports'
                    ? 'reports'
                    : activeTab === 'inventory'
                      ? 'inventory'
                      : 'dashboard'
          }
          onSelectTab={(tab) => {
            if (tab === 'dashboard') switchTab('assets-dashboard');
            else if (tab === 'assets') switchTab('assets');
            else if (tab === 'vehicles') switchTab('inventory-vehicles');
            else if (tab === 'protocol') switchTab('asset-protocol');
            else if (tab === 'reports') switchTab('asset-reports');
            else if (tab === 'inventory' || tab === 'issuances') switchTab('inventory');
          }}
        />
      ) : (
        <ModuleRestrictedView moduleName={invModuleLabel} onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'reports' || activeTab === 'mis-report' || activeTab === 'custom-reports' || activeTab === 'module-reports' || activeTab === 'hrmis-executive') {
      const reportInitialTab =
        activeTab === 'hrmis-executive'
          ? 'hrmis-executive'
          : activeTab === 'mis-report'
            ? 'mis'
            : activeTab === 'custom-reports'
              ? 'custom'
              : 'all-modules';
      return hasRouteAccess('reports') ? (
        <ReportsView initialTab={reportInitialTab} />
      ) : (
        <ModuleRestrictedView moduleName="Reports & MIS Analytics" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'ctc-report') {
      return canAccessConfidentialModule('ctc-report', currentUser, currentRole) ? (
        <CTCReportView />
      ) : (
        <SalaryRestrictedView onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'payroll-dashboard') {
      return canAccessConfidentialModule('payroll-dashboard', currentUser, currentRole) ? (
        <PayrollDashboardView
          onNavigateTab={(tab, empId, filter) => navigateToTab(tab, empId, filter)}
        />
      ) : (
        <SalaryRestrictedView onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'clients') {
      return hasRouteAccess('clients') ? (
        <ClientRegisterView />
      ) : (
        <ModuleRestrictedView moduleName="Client / Contractor Register" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'timesheets') {
      return hasRouteAccess('timesheets') ? (
        <TimesheetsView />
      ) : (
        <ModuleRestrictedView moduleName="Monthly Timesheets" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'monthly-invoices') {
      return hasRouteAccess('monthly-invoices') ? (
        <MonthlyInvoiceView />
      ) : (
        <ModuleRestrictedView moduleName="Monthly Invoice" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'management-dashboard') {
      return canAccessConfidentialModule('management-dashboard', currentUser, currentRole) ? (
        <ManagementDashboardView />
      ) : (
        <SalaryRestrictedView onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'project-costs') {
      return hasRouteAccess('project-costs') ? (
        <ProjectCostRegisterView />
      ) : (
        <ModuleRestrictedView moduleName="Project Cost Register" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'project-pnl') {
      return canAccessConfidentialModule('project-pnl', currentUser, currentRole) ? (
        <ProjectPnlView />
      ) : (
        <SalaryRestrictedView onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'project-reports') {
      return canAccessConfidentialModule('project-reports', currentUser, currentRole) ? (
        <ProjectReportsView />
      ) : (
        <SalaryRestrictedView onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'legal-recovery') {
      return hasRouteAccess('legal-recovery') ? (
        <LegalRecoveryView />
      ) : (
        <ModuleRestrictedView moduleName="Legal Recovery & Contract Terms" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'payroll') {
      return canAccessConfidentialModule('payroll', currentUser, currentRole) ? (
        <PayrollView setActiveTab={switchTab} />
      ) : (
        <SalaryRestrictedView onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'full-final-settlement') {
      return canAccessConfidentialModule('full-final-settlement', currentUser, currentRole) ? (
        <FullAndFinalSettlementView
          onOpenEosbEngine={() => switchTab('eosb')}
          onOpenPayroll={() => switchTab('payroll')}
          onOpenSeparation={() => switchTab('separation')}
        />
      ) : (
        <SalaryRestrictedView onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (isFinanceActive) {
      if (effectiveFinanceSubTab === 'closures' || effectiveFinanceSubTab === 'analytics') {
        const finModId = effectiveFinanceSubTab === 'analytics' ? 'finance-analytics' : 'finance-closures';
        return canAccessConfidentialModule(finModId, currentUser, currentRole) ? (
          <FinanceView initialSubTab={effectiveFinanceSubTab} isActive={isFinanceActive} />
        ) : (
          <SalaryRestrictedView onGoToDashboard={() => switchTab('dashboard')} />
        );
      }
      const finStdModId = effectiveFinanceSubTab === 'visa-requests' ? 'finance-visa' : 'finance-petty-cash';
      return hasRouteAccess(finStdModId) ? (
        <FinanceView initialSubTab={effectiveFinanceSubTab} isActive={isFinanceActive} />
      ) : (
        <ModuleRestrictedView moduleName={effectiveFinanceSubTab === 'visa-requests' ? 'Visa Requisitions' : 'Petty Cash Statements'} onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'accounting' || activeTab.startsWith('acc-')) {
      const targetSub = activeTab === 'accounting' ? 'acc-dashboard' : activeTab;
      const canViewAccounting =
        hasRouteAccess('accounting') &&
        getUserSubModuleAccess(targetSub, 'accounting', currentUser, currentRole) !== 'none';
      return canViewAccounting ? (
        <AccountingShellView activeSubModule={targetSub} onSelectSubModule={switchTab} />
      ) : (
        <ModuleRestrictedView moduleName="Accounts & General Ledger" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'eosb') {
      return canAccessConfidentialModule('eosb', currentUser, currentRole) ? (
        <EOSBLiabilityView />
      ) : (
        <SalaryRestrictedView onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'datacenter') {
      return currentRole === 'Super Admin' || canUserViewModule('datacenter', currentUser, currentRole) ? (
        <BackendDataCenterView />
      ) : (
        <ModuleRestrictedView moduleName="Data Studio & Database Administration" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'external-users') {
      return (currentRole === 'Super Admin' || currentRole === 'Admin') ? (
        <CompanySettingsView initialTab="users" />
      ) : (
        <ModuleRestrictedView moduleName="External User Logins" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'smtp-settings') {
      return currentRole === 'Super Admin' || canUserViewModule('smtp-settings', currentUser, currentRole) ? (
        <CompanySettingsView initialTab="smtp" />
      ) : (
        <ModuleRestrictedView moduleName="Email / SMTP Settings" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'settings') {
      return hasRouteAccess('settings') ? (
        <CompanySettingsView initialTab="profile" />
      ) : (
        <ModuleRestrictedView moduleName="Company Settings" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }
    if (activeTab === 'role-settings') {
      return currentRole === 'Super Admin' || canUserViewModule('role-settings', currentUser, currentRole) ? (
        <RoleSettingsView />
      ) : (
        <ModuleRestrictedView moduleName="User Roles & Privileges (RBAC)" onGoToDashboard={() => switchTab('dashboard')} />
      );
    }

    return (
      <DashboardView
        setActiveTab={switchTab}
        onOpenPrintSummary={() => setShowPrintSummaryModal(true)}
        onOpenSeparationDCF={openSeparationDCF}
      />
    );
  };

  return (
    <div 
      className="min-h-[100dvh] w-full max-w-full bg-slate-950 text-slate-100 flex flex-col font-sans antialiased transition-colors duration-300 relative overflow-x-clip"
      style={{ background: 'var(--liquid-bg-gradient)' }}
    >
      {/* Liquid Glass Background Ambience */}
      <LiquidBackground />

      <div className="relative z-10 flex flex-col min-h-[100dvh] w-full max-w-full">
        {/* Navbar */}
        <Navbar 
          activeTab={activeTab} 
          setActiveTab={(tab, empId) => navigateToTab(tab, empId)} 
          onOpenPrintSummary={() => setShowPrintSummaryModal(true)}
          onOpenBirthdayCelebration={() => {
            setBirthdayPreviewCelebrant(undefined);
            setShowBirthdayModal(true);
          }}
          onOpenSeparationDCF={openSeparationDCF}
          isMobileNavOpen={isMobileNavOpen}
          setIsMobileNavOpen={setIsMobileNavOpen}
        />

        {/* Main Container */}
        <div className="flex flex-1 w-full min-w-0 max-w-full relative">
          {/* Sidebar */}
          <Sidebar 
            activeTab={activeTab} 
            setActiveTab={switchTab}
            isOpenMobile={isMobileNavOpen}
            onCloseMobile={() => setIsMobileNavOpen(false)}
          />

          {/* Content Body: Render ONLY active lazy-loaded module to prevent hidden DOM/chart/timer bloat */}
          <main className="flex-1 p-2.5 sm:p-4 md:p-5 lg:p-6 pb-[calc(var(--app-bottom-nav-height,4rem)+1rem)] md:pb-6 overflow-y-auto min-w-0 w-full max-w-full relative">
            {isTabPending && (
              <div className="fixed top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-cyan-400 via-sky-400 to-amber-400 z-50 animate-pulse" />
            )}
            <div className="erp-content-wrapper min-w-0">
              <Suspense fallback={<ModuleLoadingFallback />}>
                {renderActiveModule()}
              </Suspense>
            </div>
          </main>
        </div>

        {/* Master Print Summary Report Modal */}
        {showPrintSummaryModal && (
          <Suspense fallback={null}>
            <PrintSummaryReportModal 
              isOpen={showPrintSummaryModal} 
              onClose={() => setShowPrintSummaryModal(false)} 
            />
          </Suspense>
        )}

        {/* Employee & Workforce Birthday Celebration Overlay */}
        {showBirthdayModal && (
          <Suspense fallback={null}>
            <BirthdayCelebrationModal
              isOpen={showBirthdayModal}
              onClose={() => {
                setShowBirthdayModal(false);
                setBirthdayPreviewCelebrant(undefined);
              }}
              celebrantEmployee={birthdayPreviewCelebrant || (isSelfBirthday ? currentUser : todayCelebrants[0])}
              allCelebrants={todayCelebrants}
              isSelfCelebration={isSelfBirthday && !birthdayPreviewCelebrant}
            />
          </Suspense>
        )}

        {/* Real-Time Multi-User DCF Activity Toast */}
        {latestDCFActivityEvent && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-20 md:bottom-5 right-3 sm:right-5 z-50 w-[min(24rem,calc(100vw-1.5rem))] bg-slate-900/95 backdrop-blur-md border border-cyan-500/40 rounded-2xl shadow-2xl p-3.5 text-xs space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                  latestDCFActivityEvent.action === 'Returned' || latestDCFActivityEvent.action === 'Rejected'
                    ? 'bg-rose-500/15 border-rose-500/35 text-rose-400'
                    : latestDCFActivityEvent.requiresMyAction
                      ? 'bg-amber-500/15 border-amber-500/35 text-amber-400'
                      : 'bg-cyan-500/15 border-cyan-500/35 text-cyan-400'
                }`}>
                  {latestDCFActivityEvent.action === 'Returned' ? (
                    <RotateCcw className="w-4 h-4" />
                  ) : latestDCFActivityEvent.action === 'Approved' || latestDCFActivityEvent.action === 'Completed' ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <BellRing className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-slate-100">Live DCF Update</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono text-[10px] border border-slate-700 tabular-nums">
                      {latestDCFActivityEvent.refNo}
                    </span>
                    {latestDCFActivityEvent.requiresMyAction && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-500/40">
                        Action Needed
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-300 truncate mt-0.5">
                    <strong>{latestDCFActivityEvent.performedBy}</strong> ({latestDCFActivityEvent.action}) — {latestDCFActivityEvent.employeeName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={dismissLatestDCFActivity}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition shrink-0"
                aria-label="Dismiss live update"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800">
              <span className="text-[11px] text-slate-400 truncate">
                Status: <strong className="text-slate-200">{latestDCFActivityEvent.status}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  const targetId = latestDCFActivityEvent.requestId;
                  dismissLatestDCFActivity();
                  openSeparationDCF(targetId);
                }}
                className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-[11px] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Open DCF</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}

        {/* Persistent Law Footnote */}
        <footer className="bg-slate-900 border-t border-slate-800 py-2.5 px-3 sm:px-6 text-center text-[11px] text-slate-500 mb-[var(--app-bottom-nav-height,3.75rem)] md:mb-0">
          Calculations follow Qatar Labour Law No. 14 of 2004 statutory minimums. Verify against individual employment contracts and confirm with MOL/ADLSA for final compliance.
        </footer>

        {/* Mobile Bottom Navigation Dock (Visible on Mobile < 768px) */}
        <nav 
          ref={mobileDockRef}
          className="mobile-bottom-dock md:hidden fixed bottom-0 inset-x-0 z-30 bg-slate-950/95 backdrop-blur-xl border-t border-slate-800/90 px-1 sm:px-2 py-1 flex items-center justify-around gap-0.5 shadow-[0_-8px_25px_rgba(0,0,0,0.4)]"
          style={{ paddingBottom: 'max(0.4rem, env(safe-area-inset-bottom))' }}
          aria-label="Mobile Navigation"
        >
          {currentRole === 'Employee' ? (
            <>
              <button
                onClick={() => switchTab('dashboard')}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl text-[10px] font-semibold transition min-h-[44px] ${
                  activeTab === 'dashboard' ? 'text-cyan-400 font-bold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Home className={`w-4 h-4 mb-0.5 shrink-0 ${activeTab === 'dashboard' ? 'text-cyan-400' : 'text-slate-400'}`} />
                <span className="truncate max-w-full">Overview</span>
              </button>

              <button
                onClick={() => switchTab('attendance')}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl text-[10px] font-semibold transition min-h-[44px] ${
                  activeTab === 'attendance' ? 'text-cyan-400 font-bold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Clock className={`w-4 h-4 mb-0.5 shrink-0 ${activeTab === 'attendance' ? 'text-cyan-400' : 'text-slate-400'}`} />
                <span className="truncate max-w-full">Punches</span>
              </button>

              <button
                onClick={() => switchTab('leaves')}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl text-[10px] font-semibold transition min-h-[44px] ${
                  activeTab === 'leaves' ? 'text-cyan-400 font-bold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <CalendarRange className={`w-4 h-4 mb-0.5 shrink-0 ${activeTab === 'leaves' ? 'text-cyan-400' : 'text-slate-400'}`} />
                <span className="truncate max-w-full">Leaves</span>
              </button>

              <button
                onClick={() => switchTab('calendar')}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl text-[10px] font-semibold transition min-h-[44px] ${
                  activeTab === 'calendar' ? 'text-cyan-400 font-bold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <CalendarCheck className={`w-4 h-4 mb-0.5 shrink-0 ${activeTab === 'calendar' ? 'text-cyan-400' : 'text-slate-400'}`} />
                <span className="truncate max-w-full">Roster</span>
              </button>

              <button
                onClick={() => switchTab('salary')}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl text-[10px] font-semibold transition min-h-[44px] ${
                  activeTab === 'salary' ? 'text-cyan-400 font-bold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <DollarSign className={`w-4 h-4 mb-0.5 shrink-0 ${activeTab === 'salary' ? 'text-cyan-400' : 'text-slate-400'}`} />
                <span className="truncate max-w-full">Payslip</span>
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => switchTab('dashboard')}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl text-[10px] font-semibold transition min-h-[44px] ${
                  activeTab === 'dashboard'
                    ? 'text-cyan-400 font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Home className={`w-4 h-4 mb-0.5 shrink-0 ${activeTab === 'dashboard' ? 'text-cyan-400' : 'text-slate-400'}`} />
                <span className="truncate max-w-full">Home</span>
                {activeTab === 'dashboard' && <span className="w-1 h-1 rounded-full bg-cyan-400 mt-0.5" />}
              </button>

              <button
                onClick={() => switchTab('employees')}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl text-[10px] font-semibold transition min-h-[44px] ${
                  activeTab === 'employees'
                    ? 'text-cyan-400 font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Users className={`w-4 h-4 mb-0.5 shrink-0 ${activeTab === 'employees' ? 'text-cyan-400' : 'text-slate-400'}`} />
                <span className="truncate max-w-full">Directory</span>
                {activeTab === 'employees' && <span className="w-1 h-1 rounded-full bg-cyan-400 mt-0.5" />}
              </button>

              <button
                onClick={() => switchTab('recruitment')}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl text-[10px] font-semibold transition min-h-[44px] ${
                  activeTab === 'recruitment'
                    ? 'text-amber-400 font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Briefcase className={`w-4 h-4 mb-0.5 shrink-0 ${activeTab === 'recruitment' ? 'text-amber-400' : 'text-slate-400'}`} />
                <span className="truncate max-w-full">Recruit</span>
                {activeTab === 'recruitment' && <span className="w-1 h-1 rounded-full bg-amber-400 mt-0.5" />}
              </button>

              <button
                onClick={() => switchTab('leaves')}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl text-[10px] font-semibold transition min-h-[44px] ${
                  activeTab === 'leaves'
                    ? 'text-cyan-400 font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <CalendarRange className={`w-4 h-4 mb-0.5 shrink-0 ${activeTab === 'leaves' ? 'text-cyan-400' : 'text-slate-400'}`} />
                <span className="truncate max-w-full">Leaves</span>
                {activeTab === 'leaves' && <span className="w-1 h-1 rounded-full bg-cyan-400 mt-0.5" />}
              </button>

              <button
                onClick={() => setIsMobileNavOpen(prev => !prev)}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl text-[10px] font-semibold transition min-h-[44px] ${
                  isMobileNavOpen
                    ? 'text-cyan-300 font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Layers className="w-4 h-4 mb-0.5 shrink-0" />
                <span className="truncate max-w-full">Menu</span>
              </button>
            </>
          )}
        </nav>
      </div>
      <PWAShareAndFileBridge onNavigateTab={switchTab} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <HRProvider>
        <HRAppContent />
        <PWAUpdatePrompt />
        <OfflineStatusIndicator />
      </HRProvider>
    </ErrorBoundary>
  );
}
