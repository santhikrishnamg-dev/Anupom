import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useHR } from '../context/HRContext';
import { UserRole } from '../types';
import { CompanyLogo } from './CompanyLogo';
import { AddProjectDepartmentModal } from './AddProjectDepartmentModal';
import { QuickValidatorModal } from './QuickValidatorModal';
import { EmployeeLoginModal } from './EmployeeLoginModal';
import { CloudSyncModal } from './CloudSyncModal';
import { 
  Building2, 
  UserCheck, 
  Bell, 
  ShieldAlert, 
  Search, 
  ChevronDown, 
  Sparkles, 
  Sun, 
  Moon, 
  Printer, 
  ShieldCheck, 
  Clock, 
  LogIn, 
  LogOut, 
  User, 
  Key,
  Palette,
  Check,
  Users,
  ArrowLeftRight,
  ArrowRight,
  Menu,
  X,
  Database,
  MoreVertical,
  Package,
  ShoppingBag,
  Truck,
  UserMinus,
  RotateCcw,
  CheckCircle2,
  Landmark,
  BarChart3
} from 'lucide-react';
import { THEME_OPTIONS, getThemeOption } from '../utils/themePresets';
import { isBirthdayToday, getBirthdayEmployeesToday } from '../utils/birthdayUtils';
import { prefetchModuleForTab } from '../utils/moduleLoaders';
import { useCssVarElementHeight } from '../hooks/useViewport';
import { getPendingDCFApprovalsForUser } from '../utils/dcfNotifications';
import { formatSeparationDate } from '../utils/separationPdfGenerator';
import { PWAInstallButton } from './PWAInstallButton';
import {
  enableUserPushNotifications,
  getNotificationPermission,
  isNotificationSupported,
  showServiceWorkerAlert,
  unsubscribeWebPush,
} from '../utils/pwaPhase7';
import { DEFAULT_COMPANY_NAME_EN, getCompanyShortName } from '../utils/companyBrandSync';
import { AuroraTopBarModeToggle, AuroraThemeMenuSection } from './AuroraModeControls';

const LiveNavbarDesktopClock: React.FC = React.memo(() => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div 
      className="erp-navbar-clock flex items-center gap-1.5 text-[11px] font-mono text-cyan-300"
      title={now.toLocaleString()}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
      <span className="text-slate-200 font-bold hidden min-[1680px]:inline">
        {now.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })}
      </span>
      <span className="text-slate-600 hidden min-[1680px]:inline">|</span>
      <Clock className="w-3 h-3 text-cyan-400 shrink-0 hidden lg:inline" />
      <span className="text-cyan-400 font-bold">
        {now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })}
      </span>
    </div>
  );
});

const LiveNavbarMobileClock: React.FC = React.memo(() => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="min-w-0">
      <p className="text-[10px] text-slate-400 truncate">
        {now.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })}
      </p>
      <p className="font-mono font-bold text-cyan-300 text-xs truncate">
        {now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })}
      </p>
    </div>
  );
});

export const Navbar: React.FC<{ 
  activeTab: string; 
  setActiveTab: (tab: string, employeeId?: string) => void;
  onOpenPrintSummary?: () => void;
  onOpenBirthdayCelebration?: () => void;
  onOpenSeparationDCF?: (separationId?: string) => void;
  isMobileNavOpen?: boolean;
  setIsMobileNavOpen?: React.Dispatch<React.SetStateAction<boolean>>;
}> = ({ 
  activeTab, 
  setActiveTab, 
  onOpenPrintSummary,
  onOpenBirthdayCelebration,
  onOpenSeparationDCF,
  isMobileNavOpen = false,
  setIsMobileNavOpen
}) => {
  const { 
    company, 
    currentRole, 
    currentUser, 
    isSuperAdminClaim,
    getExpiringDocuments, 
    leaveRequests, 
    separationRequests,
    approvalWorkflowConfigs,
    assets,
    itemIssuances,
    theme, 
    themePalette,
    setThemePalette,
    toggleTheme,
    logout,
    employees,
    loginAsEmployee,
    firebaseConnected,
    firebaseSyncing,
    lastFirebaseSyncAt,
    canViewSalary,
    canUserViewModule,
    getUserSubModuleAccess,
    fleetAlertsSummary
  } = useHR();

  const [showNotifications, setShowNotifications] = useState(false);
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showMobileOverflow, setShowMobileOverflow] = useState(false);
  const [showAddProjDeptModal, setShowAddProjDeptModal] = useState(false);
  const [showQRValidatorModal, setShowQRValidatorModal] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [loginModalInitialTab, setLoginModalInitialTab] = useState<'signin' | 'quickRoles' | 'guide' | 'allUsers'>('allUsers');
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [showCloudSyncModal, setShowCloudSyncModal] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );
  const [pushStatusNote, setPushStatusNote] = useState<string | null>(null);

  const handleEnablePushAlerts = async () => {
    const result = await enableUserPushNotifications();
    setPushPermission(result.permission);
    setPushStatusNote(result.message);
    if (result.permission === 'granted') {
      await showServiceWorkerAlert({
        title: `${getCompanyShortName(company?.name)} HR Alerts Enabled`,
        body: 'You will receive alerts for pending DCF clearances and leave approvals.',
        url: '/?tab=dashboard',
        tag: 'anupom-alerts-ready',
      });
    }
  };

  const handleDisablePushAlerts = async () => {
    await unsubscribeWebPush();
    setPushStatusNote('Device push subscription removed.');
  };

  const headerRef = useRef<HTMLElement>(null);
  const moduleStripRef = useRef<HTMLDivElement>(null);
  const activeModuleBtnRef = useRef<HTMLButtonElement>(null);

  useCssVarElementHeight(headerRef, '--app-navbar-height', currentRole !== 'Employee' ? 92 : 64);

  const isSuperAdminSession = currentRole === 'Super Admin' || isSuperAdminClaim || currentUser.role === 'Super Admin';

  // Global Escape listener to close open header menus
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowNotifications(false);
        setShowThemeMenu(false);
        setShowUserMenu(false);
        setShowMobileOverflow(false);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  // Auto-scroll active module tab into view on change
  useEffect(() => {
    if (activeModuleBtnRef.current) {
      try {
        activeModuleBtnRef.current.scrollIntoView({
          behavior: 'smooth',
          inline: 'center',
          block: 'nearest'
        });
      } catch (_) {}
    }
  }, [activeTab]);

  const expiringDocs = useMemo(() => {
    return getExpiringDocuments(60).filter(doc => {
      const emp = employees.find(e => e.id === doc.employeeId || (e.empNo && e.empNo === doc.empNo));
      if (!emp) return true;
      const status = (emp.status || '').toLowerCase().trim();
      return status !== 'inactive' && status !== 'terminated' && status !== 'resigned' && status !== 'separated' && status !== 'left' && emp.is_active !== false;
    });
  }, [getExpiringDocuments, employees]);

  // Pending leave requests requiring current role's action
  const pendingLeavesForMyRole = useMemo(() => {
    return leaveRequests.filter(r => {
      if (currentRole === 'Super Admin') return r.status.startsWith('Pending');
      if (currentRole === 'General Manager') return r.status === 'Pending GM';
      if (currentRole === 'HR Admin') return r.status === 'Pending HR';
      if (currentRole === 'Project Manager' || currentRole === 'Department Manager') {
        return r.status === 'Pending Project Manager' || r.status === 'Pending Manager';
      }
      if (currentRole === 'Project Engineer') return r.status === 'Pending Project Engineer';
      return false;
    });
  }, [leaveRequests, currentRole]);

  // Pending DCF & Separation requests requiring current user's / role's action
  const pendingDCFApprovals = useMemo(() => {
    return getPendingDCFApprovalsForUser(separationRequests, {
      currentUser,
      currentRole,
      configs: approvalWorkflowConfigs,
      tenantId: company?.tenantId,
      assets,
      itemIssuances
    });
  }, [separationRequests, currentUser, currentRole, approvalWorkflowConfigs, company?.tenantId, assets, itemIssuances]);

  const showFleetAlerts = canUserViewModule('vehicles');
  const fleetAlertsCount = showFleetAlerts ? (fleetAlertsSummary?.totalActionableAlerts || 0) : 0;
  const totalAlertsCount =
    expiringDocs.length + pendingLeavesForMyRole.length + pendingDCFApprovals.length + fleetAlertsCount;

  const todayCelebrants = useMemo(() => {
    return getBirthdayEmployeesToday(employees);
  }, [employees]);

  const isSelfBirthday = useMemo(() => {
    return isBirthdayToday(currentUser?.dob);
  }, [currentUser?.dob]);

  const notificationsMenuRef = useRef<HTMLDivElement>(null);
  const themeMenuRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const mobileOverflowRef = useRef<HTMLDivElement>(null);

  const closeAllMenus = () => {
    setShowNotifications(false);
    setShowThemeMenu(false);
    setShowUserMenu(false);
    setShowMobileOverflow(false);
  };

  // Close any open dropdown menu when clicking anywhere outside or pressing Escape
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (showUserMenu && userMenuRef.current && !userMenuRef.current.contains(target)) {
        setShowUserMenu(false);
      }
      if (showNotifications && notificationsMenuRef.current && !notificationsMenuRef.current.contains(target)) {
        setShowNotifications(false);
      }
      if (showThemeMenu && themeMenuRef.current && !themeMenuRef.current.contains(target)) {
        setShowThemeMenu(false);
      }
      if (showMobileOverflow && mobileOverflowRef.current && !mobileOverflowRef.current.contains(target)) {
        setShowMobileOverflow(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeAllMenus();
      }
    };

    if (showUserMenu || showNotifications || showThemeMenu || showMobileOverflow) {
      document.addEventListener('mousedown', handleClickOutside, true);
      document.addEventListener('touchstart', handleClickOutside, true);
      document.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
      document.removeEventListener('touchstart', handleClickOutside, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showUserMenu, showNotifications, showThemeMenu, showMobileOverflow]);

  return (
    <header ref={headerRef} className="erp-navbar-header liquid-glass text-white border-b sticky top-0 z-40 w-full max-w-full transition-colors duration-200 safe-area-top">
      {/* Invisible backdrop to dismiss open dropdowns when clicking anywhere outside */}
      {(showUserMenu || showNotifications || showThemeMenu || showMobileOverflow) && (
        <div 
          className="fixed inset-0 z-30 bg-transparent"
          onClick={closeAllMenus}
          aria-hidden="true"
        />
      )}
      <div className="erp-header-primary-bar w-full max-w-[1920px] mx-auto px-2 sm:px-4 lg:px-6">
        {/* ROW 1: Primary Header Bar */}
        <div className="flex items-center justify-between h-14 sm:h-16 gap-1.5 sm:gap-3 min-w-0 w-full">
          
          {/* Left: Hamburger + Brand Logo & Company Name */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink flex-initial">
            {/* Mobile & Tablet Off-Canvas Navigation Toggle */}
            <button
              type="button"
              onClick={() => {
                closeAllMenus();
                setIsMobileNavOpen?.(prev => !prev);
              }}
              className="md:hidden p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800/80 active:bg-slate-800 transition min-w-[44px] min-h-[44px] flex items-center justify-center focus-visible:ring-2 focus-visible:ring-cyan-400 shrink-0"
              aria-label={isMobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
              title="Toggle navigation menu"
            >
              {isMobileNavOpen ? (
                <X className="w-5 h-5 text-cyan-300" />
              ) : (
                <Menu className="w-5 h-5 text-cyan-300" />
              )}
            </button>

            <div 
              className="erp-header-brand flex items-center gap-2.5 sm:gap-3.5 cursor-pointer min-w-0 group select-none" 
              onClick={() => setActiveTab('dashboard')}
              title={`${company.name} — ${company.nameArabic || 'Doha, Qatar'}`}
            >
              <CompanyLogo className="erp-header-logo w-9 h-9 sm:w-11 sm:h-11 !p-0.5 ring-2 ring-amber-500/30 group-hover:ring-amber-400/70 transition-all duration-200 shrink-0" size={42} />
              <div className="flex flex-col justify-center min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span 
                    className="erp-header-company-name font-bold text-xs sm:text-sm md:text-base lg:text-lg text-slate-100 tracking-tight group-hover:text-amber-300 transition-colors truncate max-w-[140px] min-[380px]:max-w-[180px] sm:max-w-[260px] md:max-w-none"
                    title={company.name}
                  >
                    {company.name}
                  </span>
                  <span className="erp-compliance-pill text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full font-semibold hidden min-[1680px]:inline-flex items-center gap-1 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block animate-pulse"></span>
                    <span>Qatar Labour Law Compliant</span>
                  </span>
                </div>
                <p 
                  className="erp-header-company-sub text-[10px] sm:text-xs text-slate-400 leading-tight truncate max-w-[140px] min-[380px]:max-w-[180px] sm:max-w-[260px] md:max-w-none"
                  dir="auto"
                  title={`${company.nameArabic || ''} • Doha, Qatar`}
                >
                  {company.nameArabic} <span className="text-slate-600">•</span> Doha, Qatar
                </p>
              </div>
            </div>
          </div>

          {/* Right Action Tools: Responsive across Mobile, Tablet/Laptop, and Desktop */}
          <div className="erp-header-actions flex items-center gap-1 sm:gap-1.5 lg:gap-2 shrink-0">

            {/* Festive Birthday Celebration Pill / Button */}
            {(todayCelebrants.length > 0 || isSelfBirthday) && (
              <button
                type="button"
                onClick={() => {
                  closeAllMenus();
                  onOpenBirthdayCelebration?.();
                }}
                className="px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-black bg-gradient-to-r from-amber-500/25 via-pink-500/25 to-purple-500/25 hover:from-amber-500/35 hover:to-purple-500/35 border border-amber-400/50 text-amber-300 flex items-center gap-1.5 shadow-md shadow-amber-950/40 animate-pulse transition shrink-0 cursor-pointer"
                title={isSelfBirthday ? "Happy Birthday! Click to view your celebration" : `Today's Birthday: ${todayCelebrants.map(c => c.name).join(', ')} - Click to celebrate!`}
              >
                <span className="text-sm">🎂</span>
                <span className="hidden md:inline font-bold">
                  {isSelfBirthday 
                    ? "My Birthday! 🎈" 
                    : `Birthday: ${todayCelebrants[0]?.name?.split(' ')[0] || 'Today'} 🎈`}
                </span>
              </button>
            )}

            {/* Notification Bell with Document Expiry & Leave Approvals Badge */}
            <div ref={notificationsMenuRef} className="relative z-50 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !showNotifications;
                  closeAllMenus();
                  setShowNotifications(next);
                }}
                className="erp-header-glass-btn p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800/80 relative transition min-w-[44px] min-h-[44px] flex items-center justify-center shrink-0"
                title="Alerts: Pending DCF Approvals, Expiring Documents & Leave Approvals"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4 sm:w-5 sm:h-5" />
                {totalAlertsCount > 0 && (
                  <span className="erp-notif-badge absolute top-1 right-1 min-w-[16px] h-4 px-1 bg-amber-500 text-slate-950 text-[10px] font-bold rounded-full flex items-center justify-center animate-pulse">
                    {totalAlertsCount}
                  </span>
                )}
              </button>

              {/* Notification Dropdown */}
              {showNotifications && (
                <div className="fixed sm:absolute inset-x-2 sm:inset-x-auto sm:right-0 top-[calc(var(--app-navbar-height,4rem)+0.25rem)] sm:top-full sm:mt-2 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl z-50 p-3 w-auto sm:w-96 max-w-[calc(100vw-1rem)] max-h-[80dvh] overflow-y-auto">
                  {isNotificationSupported() && (
                    <div className="mb-3 pb-3 border-b border-slate-700/80">
                      <div className="flex items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-2.5 py-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-slate-200 truncate">
                            Device Alert Notifications
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">
                            {pushPermission === 'granted'
                              ? 'Enabled for approval & HR alerts'
                              : pushPermission === 'denied'
                                ? 'Blocked in browser site settings'
                                : 'Tap to enable approval alerts'}
                          </p>
                        </div>
                        {pushPermission === 'granted' ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                showServiceWorkerAlert({
                                  title: `${getCompanyShortName(company?.name)} HR`,
                                  body: `${totalAlertsCount} active HR alert(s) currently pending review.`,
                                  url: '/?tab=dashboard',
                                  tag: 'anupom-test-alert',
                                })
                              }
                              className="min-h-[44px] px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold cursor-pointer"
                            >
                              Test
                            </button>
                            <button
                              type="button"
                              onClick={handleDisablePushAlerts}
                              className="min-h-[44px] px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-semibold cursor-pointer"
                            >
                              Mute
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={pushPermission === 'denied'}
                            onClick={handleEnablePushAlerts}
                            className="min-h-[44px] px-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-[11px] font-bold shrink-0 cursor-pointer"
                          >
                            Enable Alerts
                          </button>
                        )}
                      </div>
                      {pushStatusNote && (
                        <p className="text-[10px] text-cyan-300 mt-1 px-1">{pushStatusNote}</p>
                      )}
                    </div>
                  )}
                  {/* Birthday Announcement Card in Notifications */}
                  {(todayCelebrants.length > 0 || isSelfBirthday) && (
                    <div className="mb-3 pb-3 border-b border-slate-700">
                      <div 
                        onClick={() => {
                          setShowNotifications(false);
                          onOpenBirthdayCelebration?.();
                        }}
                        className="p-2.5 bg-gradient-to-r from-amber-950/60 via-pink-950/40 to-purple-950/60 hover:bg-slate-800/80 cursor-pointer rounded-xl border border-amber-400/50 text-xs transition space-y-1.5 shadow-sm"
                      >
                        <div className="flex items-center justify-between font-bold text-amber-300">
                          <span className="flex items-center gap-1.5">
                            <span className="text-base">🎂</span>
                            <span>{isSelfBirthday ? "Happy Birthday to You!" : "Today's Birthday Celebration!"}</span>
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 bg-amber-500/20 text-amber-300 rounded-full font-bold">
                            {isSelfBirthday ? "VIP 🎈" : `${todayCelebrants.length} Celebrant${todayCelebrants.length > 1 ? 's' : ''}`}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-200">
                          {isSelfBirthday 
                            ? `${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} wishes you a joyful and prosperous Birthday!` 
                            : `Wish a Happy Birthday to ${todayCelebrants.map(c => c.name).join(', ')}!`}
                        </p>
                        <div className="text-[10px] text-cyan-300 font-semibold flex items-center gap-1">
                          <span>Click to open celebration &amp; fireworks →</span>
                        </div>
                      </div>
                    </div>
                  )}
                  {pendingDCFApprovals.length > 0 && (
                    <div className="mb-3 pb-3 border-b border-slate-700">
                      <div className="flex items-center justify-between pb-1.5 mb-1.5 gap-2">
                        <span className="text-xs font-semibold text-rose-300 flex items-center gap-1.5 truncate">
                          <UserMinus className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          <span className="truncate">Pending DCF Approvals ({pendingDCFApprovals.length})</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenSeparationDCF) {
                              onOpenSeparationDCF();
                            } else {
                              setActiveTab('separation');
                            }
                            setShowNotifications(false);
                          }}
                          className="text-[11px] text-cyan-400 hover:underline font-bold shrink-0 cursor-pointer"
                        >
                          Open DCF Queue →
                        </button>
                      </div>
                      <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                        {pendingDCFApprovals.map(item => {
                          const lwd = item.request.actualLastWorkingDay || item.request.proposedLastWorkingDay;
                          return (
                            <div
                              key={item.request.id}
                              onClick={() => {
                                if (onOpenSeparationDCF) {
                                  onOpenSeparationDCF(item.request.id);
                                } else {
                                  setActiveTab('separation');
                                }
                                setShowNotifications(false);
                              }}
                              className={`p-2 cursor-pointer rounded-lg border text-xs transition ${
                                item.actionType === 'resubmit'
                                  ? 'bg-rose-950/35 hover:bg-rose-950/55 border-rose-500/35'
                                  : 'bg-cyan-950/25 hover:bg-cyan-950/45 border-cyan-500/30'
                              }`}
                            >
                              <div className="flex justify-between items-center gap-2 font-bold text-slate-100">
                                <span className="truncate">{item.request.employeeName}</span>
                                <span className="text-[10px] font-mono px-1.5 py-0.5 bg-slate-800 text-cyan-300 rounded border border-slate-700 shrink-0 tabular-nums">
                                  {item.request.refNo}
                                </span>
                              </div>
                              <div className="flex justify-between items-center text-[11px] text-slate-300 mt-1 gap-2">
                                <span className="truncate">
                                  {item.request.requestType} • {item.request.project || item.request.department}
                                </span>
                                <span className="text-[10px] font-mono text-emerald-300 shrink-0 tabular-nums">
                                  {item.resolution.clearedCount}/5 DCF
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 mt-1">
                                <span className={`inline-flex items-center gap-1 text-[10px] font-bold ${
                                  item.actionType === 'resubmit'
                                    ? 'text-rose-300'
                                    : item.actionType === 'settlement'
                                      ? 'text-teal-300'
                                      : 'text-amber-300'
                                }`}>
                                  {item.actionType === 'resubmit' ? (
                                    <RotateCcw className="w-3 h-3 shrink-0" />
                                  ) : (
                                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  )}
                                  <span className="truncate">{item.actionLabel}</span>
                                </span>
                                <span className="text-[10px] text-slate-400 shrink-0 tabular-nums">
                                  LWD {formatSeparationDate(lwd)}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {pendingLeavesForMyRole.length > 0 && (
                    <div className="mb-3 pb-3 border-b border-slate-700">
                      <div className="flex items-center justify-between pb-1.5 mb-1.5 gap-2">
                        <span className="text-xs font-semibold text-amber-300 flex items-center gap-1 truncate">
                          <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span className="truncate">Pending Leave Approvals ({pendingLeavesForMyRole.length})</span>
                        </span>
                        <button 
                          onClick={() => { setActiveTab('leaves'); setShowNotifications(false); }} 
                          className="text-[11px] text-amber-400 hover:underline font-bold shrink-0"
                        >
                          Review Queue →
                        </button>
                      </div>
                      <div className="space-y-1.5 max-h-36 overflow-y-auto">
                        {pendingLeavesForMyRole.slice(0, 3).map(req => (
                          <div 
                            key={req.id} 
                            onClick={() => { setActiveTab('leaves'); setShowNotifications(false); }}
                            className="p-2 bg-amber-950/30 hover:bg-amber-950/50 cursor-pointer rounded-lg border border-amber-500/30 text-xs transition"
                          >
                            <div className="flex justify-between items-center gap-2 font-bold text-slate-100">
                              <span className="truncate">{req.employeeName}</span>
                              <span className="text-[10px] px-1.5 py-0.5 bg-amber-500/20 text-amber-300 rounded shrink-0">
                                {req.applicantCategory || 'Worker'}
                              </span>
                            </div>
                            <div className="flex justify-between text-[11px] text-slate-300 mt-0.5 gap-2">
                              <span className="truncate">{req.leaveType} ({req.days}d)</span>
                              <span className="text-amber-400 font-semibold shrink-0">{req.status}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-700 gap-2">
                    <span className="text-xs font-semibold text-slate-200 flex items-center gap-1 truncate">
                      <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="truncate">Document Expiry Alerts (60 Days)</span>
                    </span>
                    <button 
                      onClick={() => { setActiveTab('documents'); setShowNotifications(false); }} 
                      className="text-[11px] text-amber-400 hover:underline font-medium shrink-0"
                    >
                      View Vault
                    </button>
                  </div>
                  {expiringDocs.length === 0 ? (
                    <p className="text-xs text-slate-400 py-2 text-center">All employee documents are up to date.</p>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                      {expiringDocs.map(doc => (
                        <div key={doc.id} className="p-2 bg-slate-950/60 rounded-lg border border-slate-700/50 text-xs">
                          <div className="flex justify-between font-medium text-slate-200 gap-2">
                            <span className="truncate">{doc.employeeName}</span>
                            <span className="text-amber-400 font-mono text-[10px] shrink-0">{doc.docType}</span>
                          </div>
                          <div className="flex justify-between text-[11px] text-slate-400 mt-1 gap-2">
                            <span className="truncate">No: {doc.docNumber}</span>
                            <span className="text-red-400 shrink-0">Exp: {doc.expiryDate}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {showFleetAlerts && fleetAlertsCount > 0 && fleetAlertsSummary && (
                    <div className="mt-3 pt-3 border-t border-slate-700">
                      <div className="flex items-center justify-between pb-1.5 mb-1.5 gap-2">
                        <span className="text-xs font-semibold text-teal-300 flex items-center gap-1 truncate">
                          <Truck className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                          <span className="truncate">Fleet &amp; Vehicle Alerts ({fleetAlertsCount})</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => { setActiveTab('vehicles'); setShowNotifications(false); }}
                          className="text-[11px] text-teal-400 hover:underline font-bold shrink-0 cursor-pointer"
                        >
                          Open Fleet →
                        </button>
                      </div>
                      <div
                        onClick={() => { setActiveTab('vehicles'); setShowNotifications(false); }}
                        className="p-2.5 bg-teal-950/30 hover:bg-teal-950/50 cursor-pointer rounded-xl border border-teal-500/30 text-[11px] text-slate-200 space-y-1 transition"
                      >
                        {(fleetAlertsSummary.overdueServices > 0 || fleetAlertsSummary.dueSoonServices > 0) && (
                          <div className="flex justify-between">
                            <span className="text-slate-300">Preventive Service:</span>
                            <span className="font-mono font-bold text-amber-300">
                              {fleetAlertsSummary.overdueServices} overdue • {fleetAlertsSummary.dueSoonServices} due soon
                            </span>
                          </div>
                        )}
                        {(fleetAlertsSummary.expiredDocs > 0 || fleetAlertsSummary.expiringDocs30 > 0) && (
                          <div className="flex justify-between">
                            <span className="text-slate-300">Istimara / Insurance / Fahes:</span>
                            <span className="font-mono font-bold text-rose-300">
                              {fleetAlertsSummary.expiredDocs} expired • {fleetAlertsSummary.expiringDocs30} in 30d
                            </span>
                          </div>
                        )}
                        {fleetAlertsSummary.unpaidFinesCount > 0 && (
                          <div className="flex justify-between">
                            <span className="text-slate-300">Unpaid Traffic Fines:</span>
                            <span className="font-mono font-bold text-rose-300">
                              {fleetAlertsSummary.unpaidFinesCount} (QAR {fleetAlertsSummary.unpaidFinesQAR.toLocaleString()})
                            </span>
                          </div>
                        )}
                        {fleetAlertsSummary.openAccidentsCount > 0 && (
                          <div className="flex justify-between">
                            <span className="text-slate-300">Open Accident Cases:</span>
                            <span className="font-mono font-bold text-amber-300">{fleetAlertsSummary.openAccidentsCount} active</span>
                          </div>
                        )}
                        {(fleetAlertsSummary.warrantyExpiring > 0 || fleetAlertsSummary.tyreBatteryDue > 0) && (
                          <div className="flex justify-between">
                            <span className="text-slate-300">Parts Warranty / Tyre &amp; Battery:</span>
                            <span className="font-mono font-bold text-cyan-300">
                              {fleetAlertsSummary.warrantyExpiring + fleetAlertsSummary.tyreBatteryDue} alert(s)
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Print Master Summary Report Button - Icon on Tablet/Laptop, Full on Desktop (2xl+) */}
            {currentRole === 'Super Admin' && onOpenPrintSummary && (
              <button
                type="button"
                onClick={onOpenPrintSummary}
                className="hidden md:flex bg-amber-500 hover:bg-amber-400 text-slate-950 px-2.5 2xl:px-3 py-1.5 rounded-xl text-xs font-bold transition items-center gap-1.5 shadow-md border border-amber-400/50 shrink-0 min-h-[36px]"
                title="Print Master Summary Report for All Modules"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden 2xl:inline">Print Summary</span>
              </button>
            )}

            <span className="erp-header-divider hidden" aria-hidden="true" />

            {/* Theme Palette Selector - Icon on Tablet/Laptop, Full on Wide Desktop */}
            <div ref={themeMenuRef} className="relative hidden md:block z-50 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !showThemeMenu;
                  closeAllMenus();
                  setShowThemeMenu(next);
                }}
                className="erp-header-glass-btn p-2 2xl:px-2.5 2xl:py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-amber-400 hover:text-amber-300 border border-slate-700/60 transition flex items-center gap-1.5 text-xs font-semibold shadow-sm min-h-[36px] shrink-0"
                title="Switch Professional Theme Palette"
              >
                <Palette className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="hidden min-[1680px]:inline text-[11px] font-medium text-slate-200 max-w-[80px] truncate">
                  {getThemeOption(themePalette).name.split(' ')[0]}
                </span>
                <ChevronDown className="w-3 h-3 text-slate-400 hidden min-[1680px]:inline shrink-0" />
              </button>

              {showThemeMenu && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-1rem)] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl z-50 p-2 text-xs">
                  <div className="px-3 py-2 border-b border-slate-800 mb-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                        <Palette className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="truncate">Corporate Theme Palette</span>
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">Select enterprise color scheme</p>
                    </div>
                    <button
                      onClick={toggleTheme}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[10px] flex items-center gap-1 shrink-0"
                      title={theme === 'dark' ? "Switch to Daylight Mode" : "Switch to Dark Mode"}
                    >
                      {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-amber-400" />}
                    </button>
                  </div>

                  <div className="space-y-1 max-h-72 overflow-y-auto pr-0.5">
                    <div className="px-2 pt-1 pb-0.5 text-[10px] font-semibold text-cyan-400 uppercase tracking-wider flex items-center justify-between">
                      <span>Liquid &amp; Executive Themes</span>
                      <span className="text-[9px] bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 px-1 rounded font-mono">NEW</span>
                    </div>
                    <AuroraThemeMenuSection onSelectClose={() => setShowThemeMenu(false)} />
                    {THEME_OPTIONS.filter(opt => opt.id !== 'aurora-glass').slice(0, 7).map(opt => {
                      const isSelected = themePalette === opt.id;
                      return (
                        <button
                          key={opt.id}
                          onClick={() => {
                            setThemePalette(opt.id);
                            setShowThemeMenu(false);
                          }}
                          className={`w-full text-start px-2.5 py-2 rounded-lg text-xs flex items-center justify-between transition group ${
                            isSelected 
                              ? 'bg-cyan-500/15 border border-cyan-500/40 text-white font-semibold' 
                              : 'hover:bg-slate-800/80 text-slate-300 border border-transparent'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="flex -space-x-1 shrink-0 p-0.5 bg-slate-950/80 rounded-md border border-slate-800">
                              <span className="w-3 h-3 rounded-full border border-slate-900" style={{ backgroundColor: opt.colors.bg }} />
                              <span className="w-3 h-3 rounded-full border border-slate-900" style={{ backgroundColor: opt.colors.primary }} />
                              <span className="w-3 h-3 rounded-full border border-slate-900" style={{ backgroundColor: opt.colors.accent }} />
                            </div>
                            <div className="truncate min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs truncate">{opt.name}</span>
                                {opt.mode === 'light' && (
                                  <span className="text-[9px] bg-sky-500/20 text-sky-300 border border-sky-500/40 px-1 rounded font-mono shrink-0">
                                    Light
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-slate-400 truncate" dir="auto">{opt.nameArabic || opt.description}</p>
                            </div>
                          </div>
                          {isSelected && <Check className="w-4 h-4 text-cyan-400 shrink-0 ms-1.5" />}
                        </button>
                      );
                    })}

                    <div className="px-2 pt-2 pb-0.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider border-t border-slate-800/60 mt-1.5">
                      <span>Classic Palettes</span>
                    </div>
                    {THEME_OPTIONS.filter(opt => opt.id !== 'aurora-glass').slice(7).map(opt => {
                      const isSelected = themePalette === opt.id;
                      return (
                        <button
                          key={opt.id}
                          onClick={() => {
                            setThemePalette(opt.id);
                            setShowThemeMenu(false);
                          }}
                          className={`w-full text-start px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition group ${
                            isSelected 
                              ? 'bg-amber-500/15 border border-amber-500/40 text-white font-semibold' 
                              : 'hover:bg-slate-800/80 text-slate-300 border border-transparent'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="flex -space-x-1 shrink-0 p-0.5 bg-slate-950/80 rounded-md border border-slate-800">
                              <span className="w-3 h-3 rounded-full border border-slate-900" style={{ backgroundColor: opt.colors.bg }} />
                              <span className="w-3 h-3 rounded-full border border-slate-900" style={{ backgroundColor: opt.colors.primary }} />
                              <span className="w-3 h-3 rounded-full border border-slate-900" style={{ backgroundColor: opt.colors.accent }} />
                            </div>
                            <div className="truncate min-w-0">
                              <span className="text-xs truncate block">{opt.name}</span>
                              <p className="text-[10px] text-slate-400 truncate" dir="auto">{opt.nameArabic || opt.description}</p>
                            </div>
                          </div>
                          {isSelected && <Check className="w-4 h-4 text-amber-400 shrink-0 ms-1.5" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Aurora Glass Light / Dark / Auto Top-Bar Quick Toggle */}
            <AuroraTopBarModeToggle className="hidden md:flex" />

            {/* Quick Dark / Light Toggle - Hidden on Mobile (<768px) */}
            <button
              type="button"
              onClick={toggleTheme}
              className="erp-header-glass-btn hidden md:flex p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-amber-400 hover:text-amber-300 border border-slate-700/60 transition items-center justify-center text-xs font-semibold shadow-sm min-h-[36px]"
              title={theme === 'dark' ? "Switch to Office Light Mode" : "Switch to Dark Mode"}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400 fill-amber-400/20" />
              ) : (
                <Moon className="w-4 h-4 text-amber-500 fill-amber-500/20" />
              )}
            </button>

            {/* Compact Date/Clock + Cloud Sync Group (Desktop & Laptop/Tablet >=768px) */}
            <div className="erp-clock-sync-capsule hidden md:flex items-center bg-slate-950/85 border border-slate-700/70 rounded-full p-0.5 pl-2.5 pr-1 gap-1.5 2xl:gap-2 shadow-sm shrink-0">
              {/* Date & Clock */}
              <LiveNavbarDesktopClock />

              {/* Cloud Database Status Trigger */}
              <button
                type="button"
                onClick={() => setShowCloudSyncModal(true)}
                className={`erp-cloud-sync-btn px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[11px] font-semibold flex items-center gap-1.5 transition border cursor-pointer shrink-0 ${
                  firebaseSyncing
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 animate-pulse'
                    : firebaseConnected
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                }`}
                title={
                  firebaseConnected
                    ? `Centralized Cloud Database Active (${employees.length} Employees Linked) • Last Sync: ${lastFirebaseSyncAt ? new Date(lastFirebaseSyncAt).toLocaleTimeString() : 'Live'}`
                    : 'Centralized Cloud Database • Click to Open Cloud Sync Manager'
                }
              >
                <Database className={`w-3 h-3 shrink-0 ${firebaseSyncing ? 'text-amber-400' : firebaseConnected ? 'text-emerald-400' : 'text-slate-400'}`} />
                <span className="font-mono font-bold hidden sm:inline">
                  {firebaseSyncing ? 'Syncing...' : firebaseConnected ? 'Synced' : 'Offline'}
                </span>
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  firebaseSyncing ? 'bg-amber-400 animate-ping' : firebaseConnected ? 'bg-emerald-400' : 'bg-slate-400'
                }`} />
              </button>
            </div>

            {/* In-App PWA Install Button (hidden automatically once installed) */}
            <div className="hidden md:flex items-center shrink-0">
              <PWAInstallButton variant="navbar" />
            </div>

            <span className="erp-header-divider hidden" aria-hidden="true" />

            {/* Current User Badge & Dropdown — Never Clipped at Right Edge */}
            <div ref={userMenuRef} className="relative shrink-0 z-50">
              <button
                type="button"
                onClick={() => {
                  const next = !showUserMenu;
                  closeAllMenus();
                  setShowUserMenu(next);
                }}
                className="erp-user-capsule flex items-center gap-1.5 sm:gap-2 pl-1.5 sm:pl-2 pr-1 py-1 rounded-xl border border-transparent hover:border-slate-700/80 hover:bg-slate-800/50 transition group cursor-pointer min-h-[44px] shrink-0"
                title={`${currentUser.name} (ID: ${currentUser.empNo}) — ${currentRole}`}
              >
                {currentUser.photoUrl ? (
                  <img
                    src={currentUser.photoUrl}
                    alt={currentUser.name}
                    className="w-8 h-8 rounded-full object-cover border border-amber-500/50 group-hover:border-purple-400 transition shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-slate-700 text-amber-300 font-semibold text-xs flex items-center justify-center border border-slate-600 group-hover:border-purple-400 transition shrink-0">
                    {currentUser.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                  </div>
                )}
                <div className="text-start leading-tight hidden lg:block min-w-0 max-w-[100px] xl:max-w-[130px]">
                  <div className="flex items-center gap-1 min-w-0">
                    <p className="text-xs font-semibold text-slate-200 truncate" title={currentUser.name}>
                      {currentUser.name.split(' ')[0]}
                    </p>
                    {isSuperAdminSession && (
                      <span 
                        onClick={(e) => {
                          e.stopPropagation();
                          closeAllMenus();
                          setLoginModalInitialTab('allUsers');
                          setShowLoginModal(true);
                        }}
                        className="erp-header-switch-chip text-[9px] bg-purple-500/25 hover:bg-purple-500/40 text-purple-300 border border-purple-500/40 px-1.5 py-0.5 rounded font-bold inline-flex items-center gap-0.5 transition shrink-0"
                        title="Switch Active Employee Session"
                      >
                        <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                        <span className="hidden xl:inline">Switch</span>
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-400 font-mono truncate">ID: {currentUser.empNo}</p>
                </div>
                <ChevronDown className="w-3 h-3 text-slate-400 hidden sm:block group-hover:text-slate-200 transition shrink-0" />
              </button>

              {/* User Menu Dropdown */}
              {showUserMenu && (
                <div
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  className="fixed sm:absolute inset-x-2 sm:inset-x-auto sm:right-0 top-[calc(var(--app-navbar-height,4rem)+0.25rem)] sm:top-full sm:mt-2 w-auto sm:w-80 max-w-[calc(100vw-1rem)] max-h-[82dvh] overflow-y-auto bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl z-50 p-2.5 text-xs"
                >
                  {/* Current Active Identity Card */}
                  <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800 mb-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-white text-sm truncate" title={currentUser.name}>{currentUser.name}</p>
                      <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded font-bold shrink-0">
                        {currentRole}
                      </span>
                    </div>
                    <p className="text-amber-400 font-mono text-[11px] mt-0.5 truncate">
                      {currentUser.isExternalUser
                        ? `${currentUser.empNo || 'EXT'} • External Non-Employee Account`
                        : `Emp ID: ${currentUser.empNo} • QID: ${currentUser.qid || 'N/A'}`}
                    </p>
                    <p className="text-slate-400 text-[11px] mt-0.5 truncate">
                      {currentUser.designation} • {currentUser.department}
                    </p>
                  </div>

                  {/* Super Admin Quick Switch User Section */}
                  {isSuperAdminSession && (
                    <div className="p-2.5 bg-purple-950/30 border border-purple-500/30 rounded-xl mb-2 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-purple-200 flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                          <span>Switch User Login</span>
                        </span>
                        <button
                          onClick={() => {
                            setShowUserMenu(false);
                            setLoginModalInitialTab('allUsers');
                            setShowLoginModal(true);
                          }}
                          className="text-[10px] text-purple-300 hover:text-white hover:underline flex items-center gap-0.5 font-semibold shrink-0"
                        >
                          <span>Full Directory</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="relative">
                        <Search className="w-3 h-3 absolute left-2.5 top-2.5 text-slate-400" />
                        <input
                          type="text"
                          value={userSearchQuery}
                          onChange={(e) => setUserSearchQuery(e.target.value)}
                          placeholder={`Search ${employees.length} employees...`}
                          className="w-full bg-slate-950 border border-slate-700/80 rounded-lg pl-7 pr-2 py-1.5 text-[11px] text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
                          onClick={(e) => e.stopPropagation()}
                        />
                      </div>

                      <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                        {employees
                          .filter(emp => {
                            if (!userSearchQuery) return true;
                            const q = userSearchQuery.toLowerCase();
                            return emp.name.toLowerCase().includes(q) ||
                              emp.empNo.toLowerCase().includes(q) ||
                              emp.role.toLowerCase().includes(q) ||
                              (emp.designation && emp.designation.toLowerCase().includes(q));
                          })
                          .slice(0, 20)
                          .map(emp => {
                            const isCurrent = currentUser.id === emp.id;
                            return (
                              <button
                                key={emp.id}
                                onClick={() => {
                                  loginAsEmployee(emp.id);
                                  setShowUserMenu(false);
                                }}
                                disabled={isCurrent}
                                className={`w-full text-start px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 transition ${
                                  isCurrent
                                    ? 'bg-purple-950/60 border border-purple-500/40 text-white cursor-default'
                                    : 'hover:bg-slate-800 text-slate-300'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {emp.photoUrl ? (
                                    <img src={emp.photoUrl} alt={emp.name} className="w-5 h-5 rounded-full object-cover shrink-0" />
                                  ) : (
                                    <div className="w-5 h-5 rounded-full bg-slate-800 text-purple-300 text-[9px] font-bold flex items-center justify-center shrink-0 border border-slate-700">
                                      {emp.name.slice(0, 2).toUpperCase()}
                                    </div>
                                  )}
                                  <div className="truncate min-w-0">
                                    <p className="text-[11px] font-semibold text-slate-200 truncate">{emp.name}</p>
                                    <p className="text-[9px] text-slate-400 truncate">{emp.empNo} • {emp.designation || emp.role}</p>
                                  </div>
                                </div>
                                <span className="text-[9px] bg-slate-800 text-purple-300 border border-purple-500/20 px-1.5 py-0.5 rounded shrink-0">
                                  {isCurrent ? 'Active' : 'Switch'}
                                </span>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Standard Navigation Options */}
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowUserMenu(false);
                        setLoginModalInitialTab('signin');
                        setShowLoginModal(true);
                      }}
                      className="w-full text-start px-3 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30 flex items-center gap-2 transition cursor-pointer"
                    >
                      <LogIn className="w-4 h-4 shrink-0" />
                      <span className="truncate">Employee Login (Username & Password)</span>
                    </button>

                    {(currentRole === 'Super Admin' || currentRole === 'Admin' || currentRole === 'HR Admin') && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowUserMenu(false);
                          setLoginModalInitialTab('guide');
                          setShowLoginModal(true);
                        }}
                        className="w-full text-start px-3 py-2 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 font-bold border border-purple-500/30 flex items-center gap-2 transition cursor-pointer"
                      >
                        <Key className="w-4 h-4 text-purple-400 shrink-0" />
                        <span className="truncate">Assign User Login & Password</span>
                      </button>
                    )}

                    {(currentRole === 'Super Admin' || currentRole === 'Admin') && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowUserMenu(false);
                          setActiveTab('external-users');
                        }}
                        className="w-full text-start px-3 py-2 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30 flex items-center gap-2 transition cursor-pointer"
                      >
                        <Users className="w-4 h-4 text-cyan-400 shrink-0" />
                        <span className="truncate">External User Logins (Settings)</span>
                      </button>
                    )}

                    {currentRole === 'Super Admin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowUserMenu(false);
                          setActiveTab('role-settings');
                        }}
                        className="w-full text-start px-3 py-2 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30 flex items-center gap-2 transition cursor-pointer"
                      >
                        <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0" />
                        <span className="truncate">User Roles & Privileges (RBAC)</span>
                      </button>
                    )}

                    {!currentUser.isExternalUser && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowUserMenu(false);
                          setActiveTab('employees', currentUser.id);
                        }}
                        className="w-full text-start px-3 py-2 rounded-lg hover:bg-slate-800 text-slate-300 flex items-center gap-2 transition cursor-pointer"
                      >
                        <User className="w-4 h-4 text-slate-400 shrink-0" />
                        <span className="truncate">My Employee Profile Record</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setShowUserMenu(false);
                        logout();
                      }}
                      className="w-full text-start px-3 py-2 rounded-lg hover:bg-red-950/40 text-red-400 hover:text-red-300 flex items-center gap-2 transition font-medium cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 shrink-0" />
                      <span className="truncate">Sign Out (Lock Application)</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Overflow Menu Button ("⋮") for <768px — Houses Branch, Theme, Print Summary, Clock & Cloud Sync */}
            <div ref={mobileOverflowRef} className="relative md:hidden shrink-0 z-50">
              <button
                type="button"
                onClick={() => {
                  const next = !showMobileOverflow;
                  closeAllMenus();
                  setShowMobileOverflow(next);
                }}
                className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800/80 transition min-w-[44px] min-h-[44px] flex items-center justify-center"
                aria-label="More options"
                title="More Tools (Theme, Cloud Sync, Branch, Print)"
              >
                <MoreVertical className="w-5 h-5 text-slate-300" />
              </button>

              {showMobileOverflow && (
                <div className="fixed inset-x-2 top-[calc(var(--app-navbar-height,4rem)+0.25rem)] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl z-50 p-3 space-y-3 text-xs max-h-[82dvh] overflow-y-auto">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <span className="font-bold text-slate-200 uppercase tracking-wider text-[11px]">System Controls & Status</span>
                    <button
                      onClick={() => setShowMobileOverflow(false)}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Date, Clock & Branch Row */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 flex items-center gap-2">
                      <Clock className="w-4 h-4 text-cyan-400 shrink-0" />
                      <LiveNavbarMobileClock />
                    </div>

                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-cyan-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[10px] text-slate-400 truncate">Active Branch</p>
                        <p className="font-bold text-slate-200 text-xs truncate">Main Branch</p>
                      </div>
                    </div>
                  </div>

                  {/* PWA Install Action (Hidden once installed) */}
                  <PWAInstallButton variant="menu-item" onAction={() => setShowMobileOverflow(false)} />

                  {/* Cloud Sync Status Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileOverflow(false);
                      setShowCloudSyncModal(true);
                    }}
                    className="w-full min-h-[44px] p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 flex items-center justify-between font-semibold"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Database className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="truncate">
                        {firebaseSyncing ? 'Syncing Cloud DB...' : `Cloud Database Linked (${employees.length} Staff)`}
                      </span>
                    </div>
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  </button>

                  {/* Print Master Summary (Super Admin) */}
                  {currentRole === 'Super Admin' && onOpenPrintSummary && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMobileOverflow(false);
                        onOpenPrintSummary();
                      }}
                      className="w-full p-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold flex items-center justify-center gap-2 shadow"
                    >
                      <Printer className="w-4 h-4 shrink-0" />
                      <span>Print Master Summary Report</span>
                    </button>
                  )}

                  {/* Theme & Appearance Controls */}
                  <div className="space-y-2 pt-1 border-t border-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5 min-w-0 truncate">
                        <Palette className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="truncate">Theme ({getThemeOption(themePalette).name})</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <AuroraTopBarModeToggle />
                        <button
                          type="button"
                          onClick={toggleTheme}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 text-amber-300 border border-slate-700 text-[11px] font-semibold flex items-center gap-1"
                        >
                          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                          <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                      {THEME_OPTIONS.map(opt => {
                        const isSelected = themePalette === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setThemePalette(opt.id);
                              setShowMobileOverflow(false);
                            }}
                            className={`p-2 rounded-lg text-start flex items-center gap-2 border transition ${
                              isSelected
                                ? 'bg-cyan-500/15 border-cyan-500/50 text-white font-bold'
                                : 'bg-slate-950/60 border-slate-800 text-slate-300'
                            }`}
                          >
                            <span className="w-3 h-3 rounded-full shrink-0 border border-slate-700" style={{ backgroundColor: opt.colors.primary }} />
                            <span className="truncate text-[11px]">{opt.name.split(' ')[0]}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

          </div>

        </div>
      </div>

      {/* SECTION B: Horizontally Scrollable Module Navigation Strip */}
      {currentRole !== 'Employee' && (
        <div className="erp-module-strip bg-slate-950/85 border-t border-slate-800/80 w-full">
          <div 
            ref={moduleStripRef}
            className="erp-module-dock-inner max-w-[1920px] mx-auto px-2.5 sm:px-4 lg:px-6 py-1.5 flex items-center overflow-x-auto scrollbar-none responsive-tab-strip gap-1.5 sm:gap-2 w-full min-w-0"
          >
            {[
              { id: 'hr', label: 'Human Resources', icon: UserCheck, defaultTab: 'employees', subTabs: ['employees', 'manpower-planning', 'leaves', 'documents', 'recruitment', 'letters', 'eosb', 'separation', 'kpi', 'appraisal-requests'] },
              {
                id: 'accounts',
                label: 'Accounts',
                icon: Landmark,
                defaultTab: (
                  ['acc-dashboard', 'acc-coa', 'acc-journals', 'acc-ar', 'acc-ap', 'acc-bank', 'acc-assets', 'acc-operations', 'acc-payroll-posting', 'acc-tax', 'acc-budget', 'acc-reports', 'acc-rules', 'acc-settings'].find(
                    t => currentRole === 'Super Admin' || (canUserViewModule('accounting', currentUser, currentRole) && getUserSubModuleAccess(t, 'accounting', currentUser, currentRole) !== 'none')
                  ) || 'acc-dashboard'
                ),
                subTabs: ['accounting', 'acc-dashboard', 'acc-coa', 'acc-journals', 'acc-ar', 'acc-ap', 'acc-bank', 'acc-assets', 'acc-operations', 'acc-payroll-posting', 'acc-tax', 'acc-budget', 'acc-reports', 'acc-rules', 'acc-settings']
              },
              {
                id: 'payroll',
                label: 'Payroll & Benefits',
                icon: Clock,
                defaultTab: (['payroll-dashboard', 'payroll', 'full-final-settlement'].find(t =>
                  canUserViewModule(t, currentUser, currentRole)
                ) || (canViewSalary(currentRole, currentUser) ? 'payroll-dashboard' : 'attendance')),
                subTabs: ['payroll-dashboard', 'payroll', 'attendance', 'full-final-settlement']
              },
              { id: 'vehicles', label: 'Vehicle Management', icon: Truck, defaultTab: 'vehicles', subTabs: ['vehicles'] },
              {
                id: 'inventory',
                label: 'Assets and Inventory',
                icon: Package,
                defaultTab: canUserViewModule('assets', currentUser, currentRole) ? 'assets-dashboard' : 'inventory',
                subTabs: ['assets-dashboard', 'inventory', 'assets', 'inventory-vehicles', 'asset-protocol', 'asset-reports']
              },
              { id: 'procurement', label: 'Procurement (PR & PO)', icon: ShoppingBag, defaultTab: 'procurement-pr', subTabs: ['procurement-pr', 'procurement', 'procurement-vendors'] },
              { id: 'reports', label: 'Reports', icon: BarChart3, defaultTab: 'reports', subTabs: ['reports', 'hrmis-executive', 'mis-report', 'custom-reports', 'module-reports', 'ctc-report'] },
              { id: 'admin', label: 'Administration', icon: ShieldCheck, defaultTab: 'dashboard', subTabs: ['dashboard', 'compliance', 'settings', 'smtp-settings', 'datacenter'] },
            ].map(mod => {
              const isCurrentModule = mod.subTabs.includes(activeTab);
              const Icon = mod.icon;
              return (
                <button
                  key={mod.id}
                  ref={isCurrentModule ? activeModuleBtnRef : null}
                  type="button"
                  onMouseEnter={() => prefetchModuleForTab(mod.defaultTab)}
                  onFocus={() => prefetchModuleForTab(mod.defaultTab)}
                  onClick={() => {
                    if (activeTab === mod.defaultTab) return;
                    setActiveTab(mod.defaultTab);
                  }}
                  className={`erp-module-tab px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
                    isCurrentModule
                      ? 'erp-module-tab-active bg-amber-500 text-slate-950 shadow-sm shadow-amber-500/20 ring-1 ring-amber-400'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 font-medium'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${isCurrentModule ? 'text-slate-950' : 'text-slate-400'}`} />
                  <span className="whitespace-nowrap">{mod.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Portal Navbar Modals to document.body to escape sticky <header> z-40 stacking context */}
      {typeof document !== 'undefined' && createPortal(
        <>
          {/* DEDICATED EMPLOYEE LOGIN & AUTHENTICATION PORTAL */}
          {showLoginModal && (
            <EmployeeLoginModal
              isOpen={showLoginModal}
              onClose={() => setShowLoginModal(false)}
              initialTab={loginModalInitialTab}
            />
          )}

          {/* QUICK ADD PROJECT / DEPARTMENT MODAL */}
          {showAddProjDeptModal && (
            <AddProjectDepartmentModal
              isOpen={showAddProjDeptModal}
              onClose={() => setShowAddProjDeptModal(false)}
              defaultTab="project"
            />
          )}

          {/* QUICK QR & DATABASE VALIDATOR MODAL */}
          {showQRValidatorModal && (
            <QuickValidatorModal
              isOpen={showQRValidatorModal}
              onClose={() => setShowQRValidatorModal(false)}
            />
          )}

          {/* UNIVERSAL CLOUD DATABASE SYNCHRONIZATION MODAL */}
          {showCloudSyncModal && (
            <CloudSyncModal
              isOpen={showCloudSyncModal}
              onClose={() => setShowCloudSyncModal(false)}
            />
          )}
        </>,
        document.body
      )}
    </header>
  );
};
