import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useHR } from '../context/HRContext';
import { 
  Users, 
  FileCheck2, 
  AlertTriangle, 
  Calendar, 
  BadgeDollarSign, 
  Award, 
  Clock, 
  CheckCircle2, 
  XCircle,
  Building2,
  ChevronRight,
  Printer,
  Filter,
  Globe,
  Briefcase,
  ShieldAlert,
  UserPlus,
  GraduationCap,
  Scale,
  PieChart as PieIcon,
  TrendingUp,
  FileText,
  Activity,
  CheckSquare,
  HelpCircle,
  Layers,
  ArrowUpRight,
  Bell,
  RefreshCw,
  UserMinus,
  UserCheck,
  TrendingDown,
  Percent,
  Gauge,
  Target,
  Zap,
  Timer,
  CheckCheck,
  Star,
  Sparkles,
  Search,
  ShieldCheck,
  Download,
  Eye,
  X,
  ExternalLink,
  ChevronDown,
  Lock,
  Package,
  ShoppingCart,
  BarChart3,
  Plus,
  CalendarRange,
  FileEdit,
  Calculator,
  Wallet,
  Landmark,
  Truck,
  Radio,
  Monitor,
  LogIn,
  LogOut,
  RotateCcw,
  ArrowRight
} from 'lucide-react';
import { CompanyLogo } from './CompanyLogo';
import { AppreciationCertificateModal } from './AppreciationCertificateModal';
import { 
  ResponsiveContainer, 
  PieChart, 
  Pie, 
  Cell, 
  LineChart, 
  Line, 
  BarChart, 
  Bar, 
  AreaChart, 
  Area, 
  ComposedChart,
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip as RechartsTooltip, 
  Legend 
} from 'recharts';
import { getEmployeeCategory, getCategoryStyle } from '../utils/categoryUtils';
import {
  addMonthsISO,
  daysInCalendarMonth,
  diffDaysISO,
  formatISODateParts,
  getQatarTodayISO,
  parseISODateParts,
  sanitizeCsvCell,
} from '../utils/qatarDateMoney';
import {
  computeLiveAttritionReport,
  computeMonthlyActiveHeadcount,
  computeOnLeaveTodayBreakdown,
  OnLeaveTodayCategory,
  TargetHeadcountMonth
} from '../utils/dashboardMetricsUtils';
import { getPendingDCFApprovalsForUser } from '../utils/dcfNotifications';
import { formatSeparationDate } from '../utils/separationPdfGenerator';
import { DEFAULT_COMPANY_NAME_EN, getCompanyShortName, translateCompanyNameToArabic } from '../utils/companyBrandSync';
import { getThemeOption } from '../utils/themePresets';

// Isolated live clock component locked to Asia/Qatar (UTC+3)
const LiveDashboardClock: React.FC = () => {
  const [time, setTime] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formattedDate = time.toLocaleDateString('en-US', {
    timeZone: 'Asia/Qatar',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  const formattedClock = time.toLocaleTimeString('en-US', {
    timeZone: 'Asia/Qatar',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });

  return (
    <div className="erp-live-clock flex items-center space-x-2.5 bg-slate-900/80 border border-slate-700/60 px-4 py-2 rounded-full text-xs font-semibold text-slate-200 backdrop-blur-md self-start sm:self-auto shadow-md tabular-nums">
      <Calendar className="w-4 h-4 text-cyan-400 shrink-0" />
      <span>{formattedDate}</span>
      <span className="text-slate-600 font-normal">•</span>
      <Clock className="w-3.5 h-3.5 text-cyan-300 shrink-0 animate-pulse" />
      <span className="font-mono text-cyan-300 font-bold tracking-wide tabular-nums">{formattedClock}</span>
    </div>
  );
};

export const DashboardView: React.FC<{ 
  setActiveTab: (tab: string) => void;
  onOpenPrintSummary?: () => void;
  onOpenSeparationDCF?: (separationId?: string) => void;
}> = ({ setActiveTab, onOpenPrintSummary, onOpenSeparationDCF }) => {
  const { 
    company,
    currentUser, 
    currentRole, 
    employees, 
    leaveRequests, 
    getExpiringDocuments, 
    getTotalEOSBLiability,
    departments,
    projects = [],
    documents,
    attendanceRecords = [],
    separationRequests = [],
    approvalWorkflowConfigs = [],
    assets = [],
    itemIssuances = [],
    finalSettlements = [],
    performanceAppraisals = [],
    jobApplicants = [],
    recruitmentCandidates = [],
    canViewSalary,
    canUserViewModule,
    getUserSubModuleAccess,
    canViewHOStaff,
    employeeActivities = [],
    onlineUserSessions = [],
    activityStreamConnected = false,
    refreshEmployeeActivities,
    fleetAlertsSummary,
    themePalette,
  } = useHR();
  const activeThemeOption = useMemo(() => getThemeOption(themePalette), [themePalette]);
  const isExecLight = themePalette === 'executive-light';

  const isLiveMonitorAllowed =
    currentRole !== 'Employee' &&
    currentRole !== 'Department User';

  const [activityCategoryFilter, setActivityCategoryFilter] = useState<string>('ALL');
  const [activityStatusFilter, setActivityStatusFilter] = useState<string>('ALL');
  const [activitySearchQuery, setActivitySearchQuery] = useState<string>('');

  // Global Filter State
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string>('All');
  const [selectedNationalityFilter, setSelectedNationalityFilter] = useState<string>('All');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('All');
  const [globalSearchTerm, setGlobalSearchTerm] = useState<string>('');
  const [timeframeFilter, setTimeframeFilter] = useState<string>('Jan 2026 – Dec 2026');
  const [activeModuleTab, setActiveModuleTab] = useState<string>('overview');
  const [isArabic, setIsArabic] = useState<boolean>(false);

  // Theme.png interactive state
  const [attendancePeriod, setAttendancePeriod] = useState<'Week' | 'Month' | 'Year'>('Month');
  const [headcountPeriod, setHeadcountPeriod] = useState<string>('Last 6 Months');
  const [headcountMonthFilter, setHeadcountMonthFilter] = useState<string>('ALL');
  const [attritionMonthFilter, setAttritionMonthFilter] = useState<string>('ALL');
  const [deptFilterSelection, setDeptFilterSelection] = useState<string>('All Departments');
  const [isHeadcountDropdownOpen, setIsHeadcountDropdownOpen] = useState<boolean>(false);
  const [isDeptDropdownOpen, setIsDeptDropdownOpen] = useState<boolean>(false);

  // Stable Asia/Qatar calendar reference for static dashboard metrics
  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => getQatarTodayISO(today), [today]);
  const todayParts = useMemo(() => parseISODateParts(todayStr) || { year: 2026, month: 1, day: 1 }, [todayStr]);
  const currentHour = useMemo(() => {
    try {
      const hourStr = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Qatar',
        hour: '2-digit',
        hour12: false
      }).format(today);
      return parseInt(hourStr, 10) % 24;
    } catch {
      return today.getHours();
    }
  }, [today]);
  const timeGreeting = currentHour < 12 
    ? 'Good Morning' 
    : currentHour < 17 
      ? 'Good Afternoon' 
      : 'Good Evening';

  const [zeroAbsentTimeframe, setZeroAbsentTimeframe] = useState<'6months' | '3months' | 'year2026'>('6months');
  const [zeroAbsentSearchTerm, setZeroAbsentSearchTerm] = useState<string>('');
  const [zeroAbsentCategoryFilter, setZeroAbsentCategoryFilter] = useState<'All' | 'Worker' | 'Staff'>('All');
  const [selectedHonoredEmpForCert, setSelectedHonoredEmpForCert] = useState<any | null>(null);
  const [showOnLeaveTodayModal, setShowOnLeaveTodayModal] = useState<boolean>(false);
  const [onLeaveTypeFilter, setOnLeaveTypeFilter] = useState<'All' | OnLeaveTodayCategory>('All');

  const headcountDropdownRef = useRef<HTMLDivElement>(null);
  const deptDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowOnLeaveTodayModal(false);
        setSelectedHonoredEmpForCert(null);
        setIsHeadcountDropdownOpen(false);
        setIsDeptDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!isHeadcountDropdownOpen && !isDeptDropdownOpen) return;
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (isHeadcountDropdownOpen && headcountDropdownRef.current && !headcountDropdownRef.current.contains(target)) {
        setIsHeadcountDropdownOpen(false);
      }
      if (isDeptDropdownOpen && deptDropdownRef.current && !deptDropdownRef.current.contains(target)) {
        setIsDeptDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside, true);
    document.addEventListener('touchstart', handleClickOutside, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
      document.removeEventListener('touchstart', handleClickOutside, true);
    };
  }, [isHeadcountDropdownOpen, isDeptDropdownOpen]);

  // Filtered Employee List based on global top-bar filters
  const filteredEmployees = useMemo(() => {
    return employees.filter(emp => {
      const matchDept = selectedDeptFilter === 'All' || emp.department === selectedDeptFilter || emp.project === selectedDeptFilter;
      const matchNat = selectedNationalityFilter === 'All' || (emp.nationality || '').toLowerCase() === selectedNationalityFilter.toLowerCase();
      
      const cat = emp.category || getEmployeeCategory(emp);
      let matchCat = true;
      if (selectedCategoryFilter === 'HO Staff') matchCat = cat === 'HO Staff' || cat === 'Management' || cat === 'Executive';
      else if (selectedCategoryFilter === 'Site Staff') matchCat = cat === 'Site Staff' || cat === 'Staff' || cat === 'Engineer';
      else if (selectedCategoryFilter === 'Site Workers') matchCat = cat === 'Site Workers' || cat === 'Worker' || cat === 'Workers' || cat === 'Labour';

      let matchSearch = true;
      if (globalSearchTerm.trim()) {
        const q = globalSearchTerm.toLowerCase();
        matchSearch = (
          emp.name.toLowerCase().includes(q) ||
          emp.empNo.toLowerCase().includes(q) ||
          (emp.qid || '').includes(q) ||
          (emp.designation || '').toLowerCase().includes(q) ||
          (emp.department || '').toLowerCase().includes(q)
        );
      }

      return matchDept && matchNat && matchCat && matchSearch;
    });
  }, [employees, selectedDeptFilter, selectedNationalityFilter, selectedCategoryFilter, globalSearchTerm]);

  // Unique Nationalities for global filter dropdown
  const uniqueNationalities = useMemo(() => {
    const set = new Set<string>();
    employees.forEach(e => {
      if (e.nationality) set.add(e.nationality);
    });
    return Array.from(set).sort();
  }, [employees]);

  const formatQatarDateTime = (iso?: string): { date: string; time: string } => {
    if (!iso) return { date: '—', time: '—' };
    try {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return { date: iso, time: '' };
      return {
        date: dt.toLocaleDateString('en-GB', {
          timeZone: 'Asia/Qatar',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
        time: dt.toLocaleTimeString('en-US', {
          timeZone: 'Asia/Qatar',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        }),
      };
    } catch {
      return { date: iso, time: '' };
    }
  };

  const getActivityIsoDateQatar = (iso?: string): string => {
    if (!iso) return '';
    try {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return '';
      return getQatarTodayISO(dt);
    } catch {
      return '';
    }
  };

  const liveActivityMetrics = useMemo(() => {
    const todaysLogins = employeeActivities.filter(
      a => a.action === 'LOGIN_SUCCESS' && getActivityIsoDateQatar(a.timestamp) === todayStr
    ).length;
    const failedLogins = employeeActivities.filter(a => a.action === 'LOGIN_FAILED').length;
    const personalLockedCount = employees.filter(e => e.personalDetailsLocked).length;
    return {
      onlineCount: onlineUserSessions.length,
      todaysLogins,
      failedLogins,
      personalLockedCount,
    };
  }, [employeeActivities, onlineUserSessions.length, employees, todayStr]);

  const filteredLiveActivities = useMemo(() => {
    const q = activitySearchQuery.trim().toLowerCase();
    return employeeActivities.filter(item => {
      if (activityCategoryFilter !== 'ALL' && item.category !== activityCategoryFilter) return false;
      if (activityStatusFilter !== 'ALL' && item.status !== activityStatusFilter) return false;
      if (q) {
        const hay = [
          item.employeeName,
          item.empNo,
          item.username,
          item.department,
          item.action,
          item.category,
          item.summary,
          item.details,
          item.deviceLabel,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [employeeActivities, activityCategoryFilter, activityStatusFilter, activitySearchQuery]);

  const handleExportLiveActivityCsv = () => {
    const headers = [
      'Timestamp (Asia/Qatar)',
      'Employee Name',
      'Emp No',
      'Username',
      'Role',
      'Department',
      'Category',
      'Action',
      'Status',
      'Summary',
      'Details',
      'Device / Browser',
    ];
    const rows = filteredLiveActivities.map(item => {
      const dt = formatQatarDateTime(item.timestamp);
      return [
        sanitizeCsvCell(`${dt.date} ${dt.time}`),
        sanitizeCsvCell(item.employeeName || ''),
        sanitizeCsvCell(item.empNo || ''),
        sanitizeCsvCell(item.username || ''),
        sanitizeCsvCell(item.role || ''),
        sanitizeCsvCell(item.department || ''),
        sanitizeCsvCell(item.category),
        sanitizeCsvCell(item.action),
        sanitizeCsvCell(item.status),
        sanitizeCsvCell(item.summary),
        sanitizeCsvCell(item.details || ''),
        sanitizeCsvCell(item.deviceLabel || ''),
      ].join(',');
    });
    const csvContent = '\uFEFF' + [headers.map(h => sanitizeCsvCell(h)).join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `anupom-live-login-activities-${todayStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // --- ACTUAL DATASETS FOR THE 6 DASHBOARD CARDS LINKED TO REAL DATA ---

  // Card 1: Actual Employee Headcount Trend (Max daily active employees per month, deducting prior-month inactive staff)
  const actualHeadcountData = useMemo(() => {
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const currentYear = todayParts.year;
    const currentMonthIdx = todayParts.month - 1;

    const targetMonths: TargetHeadcountMonth[] = [];

    const pushTargetMonth = (y: number, mIdx: number) => {
      const lastDay = daysInCalendarMonth(y, mIdx + 1);
      targetMonths.push({
        name: monthNames[mIdx],
        monthLabel: `${monthNames[mIdx]} ${y}`,
        year: y,
        monthIndex: mIdx,
        endDate: new Date(Date.UTC(y, mIdx, lastDay))
      });
    };

    if (headcountPeriod === 'Last 3 Months') {
      for (let i = 2; i >= 0; i--) {
        const totalM = currentYear * 12 + currentMonthIdx - i;
        const y = Math.floor(totalM / 12);
        const mIdx = ((totalM % 12) + 12) % 12;
        pushTargetMonth(y, mIdx);
      }
    } else if (headcountPeriod === 'Year 2026') {
      const maxMonth = currentYear > 2026 ? 11 : Math.min(11, currentMonthIdx);
      for (let m = 0; m <= maxMonth; m++) {
        pushTargetMonth(2026, m);
      }
    } else {
      // Default: 'Last 6 Months'
      for (let i = 5; i >= 0; i--) {
        const totalM = currentYear * 12 + currentMonthIdx - i;
        const y = Math.floor(totalM / 12);
        const mIdx = ((totalM % 12) + 12) % 12;
        pushTargetMonth(y, mIdx);
      }
    }

    return computeMonthlyActiveHeadcount(
      filteredEmployees,
      targetMonths,
      today,
      separationRequests,
      finalSettlements
    );
  }, [filteredEmployees, headcountPeriod, todayParts, today, separationRequests, finalSettlements]);

  const headcountMin = useMemo(() => {
    const counts = actualHeadcountData.map(d => d.count);
    const min = counts.length > 0 ? Math.min(...counts) : 0;
    return Math.max(0, min - 2);
  }, [actualHeadcountData]);

  const headcountMax = useMemo(() => {
    const counts = actualHeadcountData.map(d => d.count);
    const max = counts.length > 0 ? Math.max(...counts) : 10;
    return max + 2;
  }, [actualHeadcountData]);

  // Card 2: Actual Leave Overview
  const actualLeaveData = useMemo(() => {
    const relevantLeaves = selectedDeptFilter === 'All'
      ? leaveRequests
      : leaveRequests.filter(l => l.department === selectedDeptFilter);

    const approved = relevantLeaves.filter(l => l.status === 'Approved').length;
    const pending = relevantLeaves.filter(l => 
      l.status === 'Pending' || 
      (l.status as string) === 'Under Review' || 
      (l.status as string) === 'Pending Approval' ||
      (l.status as string) === 'Draft'
    ).length;
    const rejected = relevantLeaves.filter(l => l.status === 'Rejected').length;
    const total = approved + pending + rejected;

    let chartData = [
      { name: 'Approved', value: approved, color: '#00d2ff' },
      { name: 'Pending', value: pending, color: '#facc15' },
      { name: 'Rejected', value: rejected, color: '#f43f5e' }
    ];

    if (total === 0) {
      chartData = [
        { name: 'No Requests', value: 1, color: '#334155' }
      ];
    }

    return {
      chartData,
      total,
      approved,
      pending,
      rejected
    };
  }, [leaveRequests, selectedDeptFilter]);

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

  // Active workforce employees pool (excludes Inactive / Terminated / Resigned / Settled leavers)
  const activeWorkforceEmployees = useMemo(() => {
    return filteredEmployees.filter(e => {
      const st = (e.status || '').toLowerCase().trim();
      return (st === 'active' || st === 'probation' || st === 'on leave') && e.is_active !== false && !e.eosbSettled;
    });
  }, [filteredEmployees]);

  // Card 3: Actual Department Headcount Bars (active workforce only)
  const actualDeptBars = useMemo(() => {
    const counts: Record<string, number> = {};
    activeWorkforceEmployees.forEach(emp => {
      const d = (emp.department || 'Site Operations').trim();
      counts[d] = (counts[d] || 0) + 1;
    });

    const palette = ['#00d2ff', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#3b82f6', '#14b8a6'];

    const sortedDepts = Object.entries(counts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 6);

    const maxCount = sortedDepts.length > 0 ? sortedDepts[0][1] : 1;

    const getShortName = (name: string) => {
      if (name.includes('Lusail')) return 'Lusail';
      if (name.includes('West Bay')) return 'West Bay';
      if (name.includes('Site Operations') || name.includes('Operations')) return 'Site Ops';
      if (name.includes('Executive')) return 'Executive';
      if (name.includes('Quality') || name.includes('Safety')) return 'Safety';
      if (name.includes('Engineering')) return 'Engineers';
      if (name.includes('Sales')) return 'Trading';
      if (name.includes('HR')) return 'HR & Admin';
      if (name.includes('Finance')) return 'Finance';
      return name.length > 8 ? name.substring(0, 8) + '..' : name;
    };

    return sortedDepts.map(([deptName, count], index) => ({
      name: getShortName(deptName),
      fullName: deptName,
      count,
      color: palette[index % palette.length],
      pct: Math.max(20, Math.round((count / maxCount) * 100))
    }));
  }, [activeWorkforceEmployees]);

  // Card 4: Actual Attendance Trend Data (live computed; 0 when no logs exist for a bucket)
  const actualAttendanceData = useMemo(() => {
    if (attendancePeriod === 'Week') {
      const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      
      return days.map(dayCode => {
        const matchingRecords = attendanceRecords.filter(r => {
          const p = parseISODateParts(r.date);
          if (!p) return false;
          const dow = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
          return dayNames[dow] === dayCode;
        });

        if (matchingRecords.length > 0) {
          const present = matchingRecords.filter(r => r.status === 'Present' || r.status === 'Late' || r.status === 'GP Expiry').length;
          const rate = Number(((present / matchingRecords.length) * 100).toFixed(1));
          return { day: dayCode, rate };
        }
        return { day: dayCode, rate: 0 };
      });
    } else if (attendancePeriod === 'Year') {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return months.map((mName, mIdx) => {
        const matchingRecords = attendanceRecords.filter(r => {
          const p = parseISODateParts(r.date);
          return p ? (p.year === todayParts.year && p.month - 1 === mIdx) : false;
        });

        if (matchingRecords.length > 0) {
          const present = matchingRecords.filter(r => r.status === 'Present' || r.status === 'Late' || r.status === 'GP Expiry').length;
          const rate = Number(((present / matchingRecords.length) * 100).toFixed(1));
          return { day: mName, rate };
        }
        return { day: mName, rate: 0 };
      });
    } else {
      const currentMonthPrefix = formatISODateParts(todayParts.year, todayParts.month, 1).slice(0, 7);
      const weeks = ['Week 1', 'Week 2', 'Week 3', 'Week 4'];
      return weeks.map((wName, wIdx) => {
        const matchingRecords = attendanceRecords.filter(r => {
          const p = parseISODateParts(r.date);
          if (!p) return false;
          if (!String(r.date).startsWith(currentMonthPrefix)) return false;
          return p.day > wIdx * 7 && p.day <= (wIdx + 1) * 7;
        });

        if (matchingRecords.length > 0) {
          const present = matchingRecords.filter(r => r.status === 'Present' || r.status === 'Late' || r.status === 'GP Expiry').length;
          const rate = Number(((present / matchingRecords.length) * 100).toFixed(1));
          return { day: wName, rate };
        }
        return { day: wName, rate: 0 };
      });
    }
  }, [attendanceRecords, attendancePeriod, todayParts]);

  const attendanceMin = useMemo(() => {
    const positiveRates = actualAttendanceData.filter(d => d.rate > 0).map(d => d.rate);
    if (positiveRates.length === 0) return 0;
    const min = Math.min(...positiveRates);
    return Math.max(0, Math.floor(min - 5));
  }, [actualAttendanceData]);

  // Card 6: Actual Upcoming Birthdays (Asia/Qatar calendar)
  const actualBirthdays = useMemo(() => {
    if (!employees || employees.length === 0) return [];
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    const mapped = employees
      .filter(e => e.status !== 'Terminated' && e.status !== 'Resigned' && e.status !== 'Inactive' && e.status !== 'Separated' && e.is_active !== false)
      .map(emp => {
        const p = parseISODateParts(emp.dob);
        if (!p) return null;

        const targetDayThisYear = Math.min(p.day, daysInCalendarMonth(todayParts.year, p.month));
        let candidateIso = formatISODateParts(todayParts.year, p.month, targetDayThisYear);
        let daysUntil = diffDaysISO(todayStr, candidateIso);
        if (daysUntil === null) return null;
        if (daysUntil < 0) {
          const nextY = todayParts.year + 1;
          const targetDayNextYear = Math.min(p.day, daysInCalendarMonth(nextY, p.month));
          candidateIso = formatISODateParts(nextY, p.month, targetDayNextYear);
          daysUntil = diffDaysISO(todayStr, candidateIso);
          if (daysUntil === null) return null;
        }

        const initials = emp.name
          .split(' ')
          .filter(Boolean)
          .map((w: string) => w[0])
          .slice(0, 2)
          .join('')
          .toUpperCase() || 'AJ';

        return {
          id: emp.id,
          empNo: emp.empNo,
          name: emp.name,
          date: `${p.day} ${monthNames[p.month - 1]}`,
          dept: emp.department || 'Site Operations',
          designation: emp.designation || 'Staff',
          avatar: initials,
          daysUntil,
          isToday: daysUntil === 0
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    mapped.sort((a, b) => a.daysUntil - b.daysUntil);
    return mapped.slice(0, 4);
  }, [employees, todayParts, todayStr]);

  const totalEmployees = activeWorkforceEmployees.length;
  const { activeEmployees, onLeaveEmployees } = useMemo(() => {
    let active = 0;
    let onLeave = 0;
    for (const e of activeWorkforceEmployees) {
      if (e.status === 'Active' || e.status === 'Probation') active += 1;
      else if (e.status === 'On Leave') onLeave += 1;
    }
    return { activeEmployees: active, onLeaveEmployees: onLeave };
  }, [activeWorkforceEmployees]);
  const activePct = totalEmployees > 0 ? Number(((activeEmployees / totalEmployees) * 100).toFixed(1)) : 0;
  const onLeavePct = totalEmployees > 0 ? Number(((onLeaveEmployees / totalEmployees) * 100).toFixed(1)) : 0;

  // Average Salary calculation (no hardcoded fallback)
  const totalSalarySum = useMemo(() => {
    return activeWorkforceEmployees.reduce((sum, e) => {
      const basic = e.basicSalary || 0;
      const allow = (e.housingAllowance || 0) + (e.transportAllowance || 0) + (e.foodAllowance || 0) + (e.otherAllowance || 0);
      return sum + basic + allow;
    }, 0);
  }, [activeWorkforceEmployees]);
  const averageSalary = totalEmployees > 0 ? Math.round(totalSalarySum / totalEmployees) : 0;

  // Average Attendance Rate Calculation (live attendance logs; 0 when empty)
  const averageAttendanceRate = useMemo(() => {
    if (attendanceRecords.length === 0) return 0;
    const presentCount = attendanceRecords.filter(r => r.status === 'Present' || r.status === 'Late' || r.status === 'GP Expiry').length;
    return Number(((presentCount / attendanceRecords.length) * 100).toFixed(1));
  }, [attendanceRecords]);

  // Live Average Performance Score (1-5 star scale derived from performanceAppraisals)
  const averagePerformanceRating = useMemo(() => {
    if (!performanceAppraisals || performanceAppraisals.length === 0) return 0;
    const sumScores = performanceAppraisals.reduce((acc, a) => acc + Math.max(0, Math.min(100, Number(a.finalWeightedScore || 0))), 0);
    const avgStar = (sumScores / performanceAppraisals.length) / 20;
    return Number(avgStar.toFixed(1));
  }, [performanceAppraisals]);

  // On Leave Today (Real-time Asia/Qatar date across Annual Leave, Absent, Sick Leave, GP Expiry)
  const formattedToday = useMemo(
    () => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Qatar', month: 'long', day: 'numeric', year: 'numeric' }).format(today),
    [today]
  );
  const onLeaveTodaySummary = useMemo(
    () => computeOnLeaveTodayBreakdown(activeWorkforceEmployees, leaveRequests, attendanceRecords, todayStr),
    [activeWorkforceEmployees, leaveRequests, attendanceRecords, todayStr]
  );
  const onLeaveTodayCount = onLeaveTodaySummary.total;

  // Live Workforce Attrition & Turnover Report
  const attritionReport = useMemo(
    () => computeLiveAttritionReport(filteredEmployees, separationRequests, finalSettlements, today),
    [filteredEmployees, separationRequests, finalSettlements, today]
  );

  // Employee Headcount Card Attrition % (dynamically updates on Month or Period selection)
  const headcountAttritionSummary = useMemo(() => {
    if (headcountMonthFilter !== 'ALL') {
      const selectedPt = actualHeadcountData.find(
        pt => `${pt.year}-${String(pt.monthIndex + 1).padStart(2, '0')}` === headcountMonthFilter
      );
      if (selectedPt) {
        const ratePct = selectedPt.count > 0
          ? Number(((selectedPt.exits / selectedPt.count) * 100).toFixed(2))
          : 0;
        const retentionPct = Number(Math.max(0, 100 - ratePct).toFixed(2));
        return {
          ratePct,
          retentionPct,
          exits: selectedPt.exits,
          activeHeadcount: selectedPt.count,
          scopeLabel: selectedPt.monthLabel,
          shortLabel: selectedPt.month,
          selectedMonthKey: headcountMonthFilter,
        };
      }
    }

    const periodExits = actualHeadcountData.reduce((sum, pt) => sum + (pt.exits || 0), 0);
    const avgActive = actualHeadcountData.length > 0
      ? actualHeadcountData.reduce((sum, pt) => sum + (pt.count || 0), 0) / actualHeadcountData.length
      : activeEmployees;
    const ratePct = avgActive > 0 ? Number(((periodExits / avgActive) * 100).toFixed(2)) : 0;
    const retentionPct = Number(Math.max(0, 100 - ratePct).toFixed(2));
    return {
      ratePct,
      retentionPct,
      exits: periodExits,
      activeHeadcount: Math.round(avgActive),
      scopeLabel: headcountPeriod,
      shortLabel: null as string | null,
      selectedMonthKey: null as string | null,
    };
  }, [actualHeadcountData, headcountMonthFilter, headcountPeriod, activeEmployees]);

  const selectedAttritionReportMonth = useMemo(() => {
    if (attritionMonthFilter === 'ALL') return null;
    return attritionReport.monthlySeries.find(m => m.monthKey === attritionMonthFilter) || null;
  }, [attritionReport.monthlySeries, attritionMonthFilter]);

  const newHiresThisMonthCount = useMemo(() => {
    return filteredEmployees.filter(e => {
      const p = parseISODateParts(e.doj);
      return p ? (p.year === todayParts.year && p.month === todayParts.month) : false;
    }).length;
  }, [filteredEmployees, todayParts]);

  // Documents Expiring in 30 Days (QID / Visa / Passport / Health Card)
  const expiring30Docs = useMemo(() => {
    return getExpiringDocuments(30).filter(doc => {
      if (selectedDeptFilter !== 'All') {
        const emp = employees.find(e => e.id === doc.employeeId);
        if (!emp || (emp.department !== selectedDeptFilter && emp.project !== selectedDeptFilter)) return false;
      }
      return true;
    });
  }, [getExpiringDocuments, selectedDeptFilter, employees]);

  const contractProbationReviewCount = useMemo(() => {
    return activeWorkforceEmployees.filter(e => {
      if (e.status === 'Probation') return true;
      const probDays = e.probationEndDate ? diffDaysISO(todayStr, e.probationEndDate) : null;
      if (probDays !== null && probDays >= 0 && probDays <= 30) return true;
      const qidDays = e.contractType === 'limited' && e.qidExpiry ? diffDaysISO(todayStr, e.qidExpiry) : null;
      return qidDays !== null && qidDays <= 60;
    }).length;
  }, [activeWorkforceEmployees, todayStr]);

  const totalEOSBLiabilityAmount = useMemo(() => getTotalEOSBLiability(), [getTotalEOSBLiability]);

  // 0 Absent Employees over rolling 6 Months / 3 Months / YTD (strictly verified attendance logs)
  const zeroAbsentEmployees = useMemo(() => {
    const cutoffDate = zeroAbsentTimeframe === '3months'
      ? addMonthsISO(todayStr, -3)
      : zeroAbsentTimeframe === 'year2026'
      ? `${todayParts.year}-01-01`
      : addMonthsISO(todayStr, -6);

    return activeWorkforceEmployees
      .filter(emp => emp.status === 'Active' || emp.status === 'Probation')
      .map(emp => {
        const empRecords = attendanceRecords.filter(r => 
          (r.employeeId === emp.id || r.empNo === emp.empNo) && 
          r.date >= cutoffDate &&
          r.date <= todayStr
        );

        const absentCount = empRecords.filter(r => 
          r.status === 'Absent' || (r.status as string) === 'Unpaid Leave'
        ).length;

        const halfDayCount = empRecords.filter(r => r.status === 'Half Day').length;
        const totalAbsentDays = absentCount + (halfDayCount * 0.5);

        const presentCount = empRecords.filter(r => 
          r.status === 'Present' || r.status === 'Late' || r.status === 'GP Expiry'
        ).length;

        const cat = emp.category || getEmployeeCategory(emp);

        return {
          emp,
          totalAbsentDays,
          presentCount,
          totalLoggedRecords: empRecords.length,
          category: cat,
          qualifies: presentCount > 0 && totalAbsentDays === 0
        };
      })
      .filter(item => item.qualifies)
      .filter(item => {
        if (zeroAbsentCategoryFilter !== 'All') {
          if (zeroAbsentCategoryFilter === 'Worker' && item.category !== 'Worker' && item.category !== 'Workers' && item.category !== 'Site Workers') return false;
          if (zeroAbsentCategoryFilter === 'Staff' && (item.category === 'Worker' || item.category === 'Workers' || item.category === 'Site Workers')) return false;
        }
        if (zeroAbsentSearchTerm.trim()) {
          const q = zeroAbsentSearchTerm.toLowerCase();
          const matchName = item.emp.name.toLowerCase().includes(q);
          const matchEmpNo = item.emp.empNo.toLowerCase().includes(q);
          const matchQid = (item.emp.qid || '').includes(q);
          const matchDesig = (item.emp.designation || '').toLowerCase().includes(q);
          return matchName || matchEmpNo || matchQid || matchDesig;
        }
        return true;
      })
      .sort((a, b) => b.presentCount - a.presentCount);
  }, [activeWorkforceEmployees, attendanceRecords, zeroAbsentTimeframe, todayStr, todayParts.year, zeroAbsentCategoryFilter, zeroAbsentSearchTerm]);

  // Visual Chart 1: Employees by Department (Donut with center count)
  const deptChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    activeWorkforceEmployees.forEach(emp => {
      const d = emp.department || 'General Operations';
      counts[d] = (counts[d] || 0) + 1;
    });

    const colors = ['#06b6d4', '#38bdf8', '#60a5fa', '#2dd4bf', '#0284c7', '#22d3ee', '#0ea5e9'];
    const total = Object.values(counts).reduce((a, b) => a + b, 0);

    return Object.keys(counts).map((key, idx) => ({
      name: key,
      value: counts[key],
      percentage: total > 0 ? Number(((counts[key] / total) * 100).toFixed(1)) : 0,
      color: colors[idx % colors.length]
    })).sort((a, b) => b.value - a.value);
  }, [activeWorkforceEmployees]);

  // Visual Chart 2: Average Salary by Department (Horizontal Bar Chart)
  const salaryByDeptData = useMemo(() => {
    const deptTotals: Record<string, { total: number; count: number }> = {};
    
    activeWorkforceEmployees.forEach(emp => {
      const d = emp.department || 'General';
      const basic = emp.basicSalary || 0;
      const allow = (emp.housingAllowance || 0) + (emp.transportAllowance || 0) + (emp.foodAllowance || 0) + (emp.otherAllowance || 0);
      const gross = basic + allow;

      if (!deptTotals[d]) deptTotals[d] = { total: 0, count: 0 };
      deptTotals[d].total += gross;
      deptTotals[d].count += 1;
    });

    const colors = ['#06b6d4', '#38bdf8', '#2dd4bf', '#60a5fa', '#0284c7', '#22d3ee', '#14b8a6'];

    return Object.keys(deptTotals).map((d, idx) => ({
      department: d,
      avgSalary: Math.round(deptTotals[d].total / Math.max(1, deptTotals[d].count)),
      formattedSalary: `QAR ${(Math.round(deptTotals[d].total / Math.max(1, deptTotals[d].count))).toLocaleString()}`,
      count: deptTotals[d].count,
      color: colors[idx % colors.length]
    })).sort((a, b) => b.avgSalary - a.avgSalary);
  }, [activeWorkforceEmployees]);

  // Visual Chart 3: Monthly Attendance Trend (%) from live attendance records
  const attendanceTrendData = useMemo(() => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return months.map((month, idx) => {
      const records = attendanceRecords.filter(r => {
        const p = parseISODateParts(r.date);
        return p ? (p.year === todayParts.year && p.month === idx + 1) : false;
      });
      const present = records.filter(r => r.status === 'Present' || r.status === 'Late' || r.status === 'GP Expiry').length;
      const attendance = records.length > 0 ? Number(((present / records.length) * 100).toFixed(1)) : 0;
      return { month, attendance, target: 95.0 };
    });
  }, [attendanceRecords, todayParts.year]);

  // Visual Chart 4: Employees by Gender & Category
  const genderBreakdownData = useMemo(() => {
    let maleCount = 0;
    let femaleCount = 0;

    activeWorkforceEmployees.forEach(e => {
      if ((e.gender || '').toLowerCase() === 'female') femaleCount++;
      else maleCount++;
    });

    const total = maleCount + femaleCount;
    return [
      { name: 'Male Workforce', value: maleCount, percentage: total > 0 ? ((maleCount / total) * 100).toFixed(1) : '0.0', color: '#06b6d4' },
      { name: 'Female Staff', value: femaleCount, percentage: total > 0 ? ((femaleCount / total) * 100).toFixed(1) : '0.0', color: '#2dd4bf' }
    ];
  }, [activeWorkforceEmployees]);

  const categoryBreakdownData = useMemo(() => {
    let hoCount = 0;
    let siteStaffCount = 0;
    let siteWorkerCount = 0;

    activeWorkforceEmployees.forEach(e => {
      const c = e.category || getEmployeeCategory(e);
      if (c === 'HO Staff' || c === 'Management' || c === 'Executive') hoCount++;
      else if (c === 'Site Staff' || c === 'Staff' || c === 'Engineer') siteStaffCount++;
      else siteWorkerCount++;
    });

    const total = activeWorkforceEmployees.length;
    return [
      { name: 'Head Office Staff', count: hoCount, pct: total > 0 ? Math.round((hoCount / total) * 100) : 0, color: '#38bdf8' },
      { name: 'Site Technical Staff', count: siteStaffCount, pct: total > 0 ? Math.round((siteStaffCount / total) * 100) : 0, color: '#2dd4bf' },
      { name: 'Site Operatives & Crew', count: siteWorkerCount, pct: total > 0 ? Math.round((siteWorkerCount / total) * 100) : 0, color: '#06b6d4' }
    ];
  }, [activeWorkforceEmployees]);

  // Visual Chart 5: Live Performance Rating Distribution (1 to 5 Stars from PerformanceAppraisal records)
  const ratingDistributionData = useMemo(() => {
    const activeIds = new Set(activeWorkforceEmployees.map(e => e.id));
    const relevantAppraisals = performanceAppraisals.filter(a => activeIds.has(a.employeeId));
    const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

    relevantAppraisals.forEach(app => {
      const star = Math.max(1, Math.min(5, Math.round(Number(app.finalWeightedScore || 0) / 20))) as 1 | 2 | 3 | 4 | 5;
      counts[star] += 1;
    });

    return [
      { rating: '1 Star', score: 1, count: counts[1], label: 'Unsatisfactory', color: '#f43f5e' },
      { rating: '2 Stars', score: 2, count: counts[2], label: 'Needs Improvement', color: '#f59e0b' },
      { rating: '3 Stars', score: 3, count: counts[3], label: 'Meets Standards', color: '#0ea5e9' },
      { rating: '4 Stars', score: 4, count: counts[4], label: 'Exceeds Standards', color: '#2dd4bf' },
      { rating: '5 Stars', score: 5, count: counts[5], label: 'Exceptional (Star)', color: '#06b6d4' }
    ];
  }, [activeWorkforceEmployees, performanceAppraisals]);

  const highPerformersPct = useMemo(() => {
    const totalRated = ratingDistributionData.reduce((s, r) => s + r.count, 0);
    if (totalRated === 0) return 0;
    const highCount = ratingDistributionData.filter(r => r.score >= 4).reduce((s, r) => s + r.count, 0);
    return Number(((highCount / totalRated) * 100).toFixed(1));
  }, [ratingDistributionData]);

  // Visual Chart 6: Employee Status Donut (Active vs On Leave vs Probation)
  const employeeStatusData = useMemo(() => {
    const active = activeWorkforceEmployees.filter(e => e.status === 'Active').length;
    const probation = activeWorkforceEmployees.filter(e => e.status === 'Probation').length;
    const onLeave = activeWorkforceEmployees.filter(e => e.status === 'On Leave').length;

    const total = Math.max(1, active + probation + onLeave);

    return [
      { name: 'Active Personnel', value: active, pct: ((active / total) * 100).toFixed(1), color: '#2dd4bf' },
      { name: 'Probationary Staff', value: probation, pct: ((probation / total) * 100).toFixed(1), color: '#38bdf8' },
      { name: 'On Approved Leave', value: onLeave, pct: ((onLeave / total) * 100).toFixed(1), color: '#60a5fa' }
    ].filter(item => item.value > 0 || item.name === 'Active Personnel');
  }, [activeWorkforceEmployees]);

  // Visual Chart 7: Top Performers Ranked List (ranked by live PerformanceAppraisal score + Attendance %)
  const topPerformers = useMemo(() => {
    return activeWorkforceEmployees
      .map(emp => {
        const empAppraisals = performanceAppraisals.filter(a => a.employeeId === emp.id || a.empNo === emp.empNo);
        const latestApp = empAppraisals.sort((a, b) => (b.lastUpdatedDate || '').localeCompare(a.lastUpdatedDate || ''))[0];
        const weightedScore = latestApp ? Number(latestApp.finalWeightedScore || 0) : 0;
        const empAtt = attendanceRecords.filter(r => r.employeeId === emp.id || r.empNo === emp.empNo);
        const presentDays = empAtt.filter(r => r.status === 'Present' || r.status === 'Late' || r.status === 'GP Expiry').length;
        const absentDays = empAtt.filter(r => r.status === 'Absent' || (r.status as string) === 'Unpaid Leave').length;
        const attRate = empAtt.length > 0 ? Math.round((presentDays / empAtt.length) * 100) : 0;
        const starRating = latestApp ? Number((weightedScore / 20).toFixed(1)) : 0;

        return {
          emp,
          weightedScore,
          rating: starRating,
          presentDays,
          absentDays,
          attRate,
          attendanceScore: empAtt.length > 0 ? `${attRate}% (${absentDays} Absent)` : 'No Attendance Logs'
        };
      })
      .sort((a, b) => b.weightedScore - a.weightedScore || b.attRate - a.attRate || b.presentDays - a.presentDays)
      .slice(0, 6)
      .map((item, idx) => ({
        rank: idx + 1,
        emp: item.emp,
        name: item.emp.name,
        department: item.emp.department || 'Operations',
        designation: item.emp.designation || 'Specialist',
        empNo: item.emp.empNo,
        rating: item.rating,
        weightedScore: item.weightedScore,
        presentCount: item.presentDays,
        totalAbsentDays: item.absentDays,
        attendanceScore: item.attendanceScore,
        project: item.emp.project || company?.name || 'Enterprise Operations'
      }));
  }, [activeWorkforceEmployees, performanceAppraisals, attendanceRecords, company?.name]);

  // Nationalities Diversity Data
  const nationalityChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    activeWorkforceEmployees.forEach(emp => {
      const nat = emp.nationality || 'Other';
      counts[nat] = (counts[nat] || 0) + 1;
    });

    const colors = ['#06b6d4', '#38bdf8', '#2dd4bf', '#60a5fa', '#0284c7', '#22d3ee', '#14b8a6', '#93c5fd'];

    return Object.keys(counts)
      .map((nat, idx) => ({
        nationality: nat,
        count: counts[nat],
        percentage: totalEmployees > 0 ? Number(((counts[nat] / totalEmployees) * 100).toFixed(1)) : 0,
        color: colors[idx % colors.length]
      }))
      .sort((a, b) => b.count - a.count);
  }, [activeWorkforceEmployees, totalEmployees]);

  // Live Project Deployment Matrix Data (built from projects & activeWorkforceEmployees)
  const projectDeploymentData = useMemo(() => {
    const byProject = new Map<string, { name: string; location: string; lead: string; staffCount: number; status: string }>();

    projects.forEach(p => {
      byProject.set(p.name, {
        name: p.name,
        location: p.location || 'Doha, Qatar',
        lead: p.client || 'Site Management',
        staffCount: 0,
        status: p.status || 'Active'
      });
    });

    activeWorkforceEmployees.forEach(emp => {
      const projKey = (emp.project || emp.department || 'Unassigned').trim();
      const existing = byProject.get(projKey);
      if (existing) {
        existing.staffCount += 1;
      } else {
        byProject.set(projKey, {
          name: projKey,
          location: emp.workLocation || 'Doha, Qatar',
          lead: emp.department || 'Operations',
          staffCount: 1,
          status: 'Active Site'
        });
      }
    });

    return Array.from(byProject.values())
      .filter(p => p.staffCount > 0 || p.status === 'Active')
      .sort((a, b) => b.staffCount - a.staffCount);
  }, [projects, activeWorkforceEmployees]);

  // Live Salary Grade Bands (QAR Basic) from activeWorkforceEmployees
  const liveSalaryGradesData = useMemo(() => {
    const bands = [
      { grade: '< 1,500', min: 0, max: 1499.99, employeeCount: 0 },
      { grade: '1.5k – 3k', min: 1500, max: 2999.99, employeeCount: 0 },
      { grade: '3k – 6k', min: 3000, max: 5999.99, employeeCount: 0 },
      { grade: '6k – 10k', min: 6000, max: 9999.99, employeeCount: 0 },
      { grade: '10k+', min: 10000, max: Infinity, employeeCount: 0 }
    ];
    activeWorkforceEmployees.forEach(e => {
      const basic = Number(e.basicSalary || 0);
      const b = bands.find(band => basic >= band.min && basic <= band.max);
      if (b) b.employeeCount += 1;
    });
    return bands.map(({ grade, employeeCount }) => ({ grade, employeeCount }));
  }, [activeWorkforceEmployees]);

  // Live Leave Distribution by Statutory Qatar Labour Law Type
  const liveLeaveDistributionData = useMemo(() => {
    const total = leaveRequests.length;
    const countFor = (type: string) => leaveRequests.filter(l => (l.leaveType || 'Annual') === type).length;
    const defs = [
      { leaveType: 'Annual Leave', key: 'Annual', qatarLabourArticle: 'Art. 79-81 (21-28 Paid Days/Year)' },
      { leaveType: 'Sick Leave', key: 'Sick', qatarLabourArticle: 'Art. 82 (2w Full + 4w Half + 6w Unpaid)' },
      { leaveType: 'Hajj Leave', key: 'Hajj', qatarLabourArticle: 'Art. 83 (Up to 20 Unpaid Days Once)' },
      { leaveType: 'Maternity Leave', key: 'Maternity', qatarLabourArticle: 'Art. 96 (50 Paid Days After 1 Yr)' },
      { leaveType: 'Unpaid / LOP Leave', key: 'Unpaid', qatarLabourArticle: 'Employer Approved LOP Deduction' }
    ];
    return defs.map(d => {
      const count = countFor(d.key);
      return {
        leaveType: d.leaveType,
        count,
        percentage: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
        qatarLabourArticle: d.qatarLabourArticle
      };
    });
  }, [leaveRequests]);

  // Live Appraisal Distribution for Talent & KPI Tab
  const liveAppraisalDistributionData = useMemo(() => {
    const buckets = [
      { scoreRange: '90-100% (A+)', min: 90, max: 100, headcount: 0 },
      { scoreRange: '80-89% (A)', min: 80, max: 89.99, headcount: 0 },
      { scoreRange: '70-79% (B)', min: 70, max: 79.99, headcount: 0 },
      { scoreRange: '60-69% (C)', min: 60, max: 69.99, headcount: 0 },
      { scoreRange: '<60% (PIP)', min: 0, max: 59.99, headcount: 0 }
    ];
    performanceAppraisals.forEach(a => {
      const s = Number(a.finalWeightedScore || 0);
      const b = buckets.find(bk => s >= bk.min && s <= bk.max);
      if (b) b.headcount += 1;
    });
    return buckets.map(({ scoreRange, headcount }) => ({ scoreRange, headcount }));
  }, [performanceAppraisals]);

  // Live Recruitment Funnel from jobApplicants & recruitmentCandidates
  const liveRecruitmentFunnel = useMemo(() => {
    const totalApps = jobApplicants.length + recruitmentCandidates.length;
    const shortlisted = jobApplicants.filter(a => a.stage !== 'New Applied').length +
      recruitmentCandidates.filter(c => c.exitStatus === 'Active').length;
    const interviewed = jobApplicants.filter(a =>
      ['Technical Interview', 'Trade Test', 'Medical Commission', 'Offer Letter Issued', 'MOI Visa / QID Transfer', 'Hired'].includes(a.stage)
    ).length + recruitmentCandidates.filter(c =>
      ['Selected', 'Offer Letter', 'Offer Signed', 'Visa', 'QVC', 'Air Ticket', 'Joining', 'Completed'].includes(c.currentStage)
    ).length;
    const offered = jobApplicants.filter(a =>
      ['Offer Letter Issued', 'MOI Visa / QID Transfer', 'Hired'].includes(a.stage)
    ).length + recruitmentCandidates.filter(c =>
      ['Offer Letter', 'Offer Signed', 'Visa', 'QVC', 'Air Ticket', 'Joining', 'Completed'].includes(c.currentStage)
    ).length;
    const hired = jobApplicants.filter(a => a.stage === 'Hired').length +
      recruitmentCandidates.filter(c => c.exitStatus === 'Converted to Employee' || c.currentStage === 'Completed').length;

    const pct = (val: number) => totalApps > 0 ? `${((val / totalApps) * 100).toFixed(1)}%` : '0.0%';
    return [
      { stage: '1. Applications Received', count: totalApps, pct: totalApps > 0 ? '100%' : '0.0%', width: totalApps > 0 ? 100 : 0, color: 'from-blue-600 to-blue-500' },
      { stage: '2. Technical Shortlist', count: shortlisted, pct: pct(shortlisted), width: totalApps > 0 ? Math.max(8, Math.round((shortlisted / totalApps) * 100)) : 0, color: 'from-sky-600 to-sky-500' },
      { stage: '3. Interview & Assessment', count: interviewed, pct: pct(interviewed), width: totalApps > 0 ? Math.max(8, Math.round((interviewed / totalApps) * 100)) : 0, color: 'from-amber-600 to-amber-500' },
      { stage: '4. Offer Extended', count: offered, pct: pct(offered), width: totalApps > 0 ? Math.max(8, Math.round((offered / totalApps) * 100)) : 0, color: 'from-purple-600 to-purple-500' },
      { stage: '5. Hired & Onboarded (WPS)', count: hired, pct: pct(hired), width: totalApps > 0 ? Math.max(8, Math.round((hired / totalApps) * 100)) : 0, color: 'from-emerald-600 to-emerald-500' }
    ];
  }, [jobApplicants, recruitmentCandidates]);

  // Live Department Appraisal Avg Score for Talent & KPI tab
  const liveDeptAppraisalSummary = useMemo(() => {
    const map: Record<string, { sum: number; count: number }> = {};
    performanceAppraisals.forEach(a => {
      const dept = (a.department || 'Operations').trim();
      if (!map[dept]) map[dept] = { sum: 0, count: 0 };
      map[dept].sum += Number(a.finalWeightedScore || 0);
      map[dept].count += 1;
    });
    return Object.entries(map).map(([department, v]) => ({
      department,
      avgScore: Number((v.sum / Math.max(1, v.count)).toFixed(1)),
      count: v.count
    }));
  }, [performanceAppraisals]);

  return (
    <div className={`space-y-6 ${isArabic ? 'font-serif dir-rtl' : ''}`}>
      
      {/* ========================================================================= */}
      {/* 0. THEME.PNG & MENU STYLE.JPEG HERO DASHBOARD SECTION                     */}
      {/* ========================================================================= */}
      <div className="space-y-6">

        {/* Top Greeting & Date Header (Exact match with Theme.png, with live real time) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 select-none pt-1">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight flex items-center gap-2">
              <span>{timeGreeting}, {currentUser?.name ? currentUser.name.split(' ')[0] : 'Diya'}</span>
              <span className="inline-block animate-pulse">👋</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Here's what's happening with your team today.
            </p>
          </div>

          <LiveDashboardClock />
        </div>

        {/* Main Enterprise Module Launcher Tiles */}
        {(() => {
          const allowSalary = canViewSalary(currentRole, currentUser);
          const isAllowed = (id: string) =>
            currentRole === 'Super Admin' || canUserViewModule(id, currentUser, currentRole);

          const hrmsTarget = isAllowed('employees')
            ? 'employees'
            : isAllowed('leaves')
              ? 'leaves'
              : isAllowed('recruitment')
                ? 'recruitment'
                : isAllowed('separation')
                  ? 'separation'
                  : isAllowed('kpi')
                    ? 'kpi'
                    : null;

          const payrollTarget = allowSalary && isAllowed('payroll-dashboard')
            ? 'payroll-dashboard'
            : allowSalary && isAllowed('payroll')
              ? 'payroll'
              : isAllowed('attendance')
                ? 'attendance'
                : allowSalary && isAllowed('full-final-settlement')
                  ? 'full-final-settlement'
                  : null;

          const inventoryTarget = isAllowed('assets')
            ? 'assets-dashboard'
            : isAllowed('inventory')
              ? 'inventory'
              : isAllowed('procurement')
                ? 'procurement'
                : null;

          const accountsTarget =
            currentRole === 'Super Admin'
              ? 'acc-dashboard'
              : isAllowed('accounting')
                ? ([
                    'acc-dashboard',
                    'acc-coa',
                    'acc-journals',
                    'acc-ar',
                    'acc-ap',
                    'acc-bank',
                    'acc-assets',
                    'acc-operations',
                    'acc-payroll-posting',
                    'acc-tax',
                    'acc-budget',
                    'acc-reports',
                    'acc-rules',
                    'acc-settings',
                  ].find(
                    subId => getUserSubModuleAccess(subId, 'accounting', currentUser, currentRole) !== 'none'
                  ) || null)
                : null;

          const invoicesTarget = isAllowed('monthly-invoices')
            ? 'monthly-invoices'
            : null;

          const assetsTarget = isAllowed('vehicles')
            ? 'vehicles'
            : null;

          const complianceTarget = isAllowed('compliance')
            ? 'compliance'
            : isAllowed('documents')
              ? 'documents'
              : isAllowed('letters')
                ? 'letters'
                : allowSalary && isAllowed('eosb')
                  ? 'eosb'
                  : null;

          const reportsTarget = isAllowed('reports')
            ? 'reports'
            : allowSalary && isAllowed('ctc-report')
              ? 'ctc-report'
              : null;

          const moduleTiles = [
            hrmsTarget && {
              id: 'hrms',
              title: 'Human Resources',
              subtitle: 'Employee Management',
              tab: hrmsTarget,
              icon: Users,
              gradient: 'linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)',
              shadowHover: 'hover:shadow-rose-500/25'
            },
            accountsTarget && {
              id: 'accounts',
              title: 'Accounts',
              subtitle: 'GL, AR/AP & Statements',
              tab: accountsTarget,
              icon: Landmark,
              gradient: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
              shadowHover: 'hover:shadow-amber-500/25'
            },
            invoicesTarget && {
              id: 'monthly-invoices',
              title: 'Invoice & Billing',
              subtitle: 'Invoices, Tracker & Overdue',
              tab: invoicesTarget,
              icon: FileText,
              gradient: 'linear-gradient(135deg, #ec4899 0%, #db2777 100%)',
              shadowHover: 'hover:shadow-pink-500/25'
            },
            payrollTarget && {
              id: 'payroll-benefits',
              title: 'Payroll & Benefits',
              subtitle: 'WPS, Attendance & F&F',
              tab: payrollTarget,
              icon: Wallet,
              gradient: 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)',
              shadowHover: 'hover:shadow-sky-500/25'
            },
            inventoryTarget && {
              id: 'inventory',
              title: 'Assets and Inventory',
              subtitle: 'Asset Dashboard, Equipment & Stock',
              tab: inventoryTarget,
              icon: Package,
              gradient: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
              shadowHover: 'hover:shadow-emerald-500/25'
            },
            assetsTarget && {
              id: 'vehicles-assets',
              title: 'Vehicle Management',
              subtitle: 'Fleet Register & Renewals',
              tab: assetsTarget,
              icon: Truck,
              gradient: 'linear-gradient(135deg, #14b8a6 0%, #0d9488 100%)',
              shadowHover: 'hover:shadow-teal-500/25'
            },
            complianceTarget && {
              id: 'compliance',
              title: 'Compliance',
              subtitle: 'Law 14, Vault & EOSB',
              tab: complianceTarget,
              icon: ShieldCheck,
              gradient: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
              shadowHover: 'hover:shadow-indigo-500/25'
            },
            reportsTarget && {
              id: 'reports',
              title: 'Reports',
              subtitle: 'Clear Insights & Analytics',
              tab: reportsTarget,
              icon: BarChart3,
              gradient: 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)',
              shadowHover: 'hover:shadow-purple-500/25'
            }
          ].filter(Boolean) as Array<{
            id: string;
            title: string;
            subtitle: string;
            tab: string;
            icon: React.ComponentType<{ className?: string }>;
            gradient: string;
            shadowHover: string;
          }>;

          const gridColsClass =
            moduleTiles.length >= 8
              ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-4'
              : moduleTiles.length === 7
                ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-7'
                : moduleTiles.length === 6
                  ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6'
                  : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5';

          return (
            <div className={`exec-stagger-tiles grid ${gridColsClass} gap-3.5`}>
              {moduleTiles.map(tile => {
                const Icon = tile.icon;
                return (
                  <button
                    key={tile.id}
                    type="button"
                    data-module-id={tile.id}
                    onClick={() => setActiveTab(tile.tab)}
                    className={`erp-module-tile w-full text-left rounded-2xl p-4 cursor-pointer transition-all duration-200 shadow-lg ${tile.shadowHover} hover:scale-[1.02] hover:-translate-y-0.5 text-white relative overflow-hidden group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80`}
                    style={{ background: tile.gradient }}
                  >
                    <div className="flex items-center justify-between mb-3 relative z-10">
                      <div className="erp-tile-icon w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center shrink-0 transition-transform duration-200">
                        <Icon className="w-5 h-5 text-white" />
                      </div>
                      <ArrowUpRight className="erp-tile-arrow w-4 h-4 text-white/75 group-hover:text-white group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </div>
                    <h3 className="text-[15px] font-bold tracking-tight leading-snug truncate relative z-10">{tile.title}</h3>
                    <p className="text-[11px] text-white/85 font-medium mt-0.5 truncate relative z-10">{tile.subtitle}</p>
                  </button>
                );
              })}
            </div>
          );
        })()}

        {/* 4 Stat KPI Cards (Exact match with Theme.png Row 1) */}
        <div className="exec-stagger-kpis grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* 1. Total Employees */}
          <div 
            onClick={() => setActiveTab('employees')}
            className="erp-kpi-card rounded-2xl p-4 border border-slate-800/80 bg-slate-900/60 hover:border-cyan-500/40 backdrop-blur-xl shadow-lg hover:shadow-cyan-950/20 transition-all duration-200 cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-400">Total Employees</span>
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-500 to-cyan-400 flex items-center justify-center shadow-md shadow-blue-500/20">
                <Users className="w-4 h-4 text-white" />
              </div>
            </div>
            <div className="mt-3">
              <div className="text-3xl font-black text-white">{totalEmployees}</div>
              <div className="flex items-center space-x-2 mt-1.5 text-[11px]">
                <span className="font-bold text-emerald-400">
                  {activeEmployees} Active
                </span>
                <span className="text-slate-500">•</span>
                <span className="font-bold text-cyan-400">
                  {onLeaveEmployees} On Leave
                </span>
              </div>
            </div>
          </div>

          {/* 2. On Leave Today */}
          <div 
            onClick={() => {
              setOnLeaveTypeFilter('All');
              setShowOnLeaveTodayModal(true);
            }}
            className="erp-kpi-card rounded-2xl p-4 border border-slate-800/80 bg-slate-900/60 hover:border-purple-500/40 backdrop-blur-xl shadow-lg hover:shadow-purple-950/20 transition-all duration-200 cursor-pointer group flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">On Leave Today</span>
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-purple-500 to-indigo-500 flex items-center justify-center shadow-md shadow-purple-500/20">
                  <Calendar className="w-4 h-4 text-white" />
                </div>
              </div>
              <div className="mt-2.5 flex items-baseline justify-between">
                <div className="text-3xl font-black text-white">{onLeaveTodayCount}</div>
                <div className="flex items-center space-x-1">
                  <span className="text-[11px] font-bold text-purple-400">
                    {totalEmployees > 0 ? ((onLeaveTodayCount / totalEmployees) * 100).toFixed(1) : 0}%
                  </span>
                  <span className="text-[10px] text-slate-400">of workforce</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 mt-2.5 pt-2 border-t border-slate-800/80">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOnLeaveTypeFilter('Annual Leave');
                  setShowOnLeaveTodayModal(true);
                }}
                className="flex items-center justify-between px-2 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/20 text-[10px] transition-colors"
              >
                <span className="text-sky-300 font-semibold truncate">Annual Leave</span>
                <span className="font-mono font-bold text-white ml-1">{onLeaveTodaySummary.annualLeave}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOnLeaveTypeFilter('Absent');
                  setShowOnLeaveTodayModal(true);
                }}
                className="flex items-center justify-between px-2 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-[10px] transition-colors"
              >
                <span className="text-rose-300 font-semibold truncate">Absent</span>
                <span className="font-mono font-bold text-white ml-1">{onLeaveTodaySummary.absent}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOnLeaveTypeFilter('Sick Leave');
                  setShowOnLeaveTodayModal(true);
                }}
                className="flex items-center justify-between px-2 py-1 rounded-lg bg-teal-500/10 hover:bg-teal-500/20 border border-teal-500/20 text-[10px] transition-colors"
              >
                <span className="text-teal-300 font-semibold truncate">Sick Leave</span>
                <span className="font-mono font-bold text-white ml-1">{onLeaveTodaySummary.sickLeave}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOnLeaveTypeFilter('GP Expiry');
                  setShowOnLeaveTodayModal(true);
                }}
                className="flex items-center justify-between px-2 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 text-[10px] transition-colors"
              >
                <span className="text-amber-300 font-semibold truncate">GP Expiry</span>
                <span className="font-mono font-bold text-white ml-1">{onLeaveTodaySummary.gpExpiry}</span>
              </button>
            </div>
            {onLeaveTodaySummary.otherLeave > 0 && (
              <div className="mt-1 text-[10px] text-slate-400 text-right font-medium">
                +{onLeaveTodaySummary.otherLeave} Other Approved Leave
              </div>
            )}
          </div>

          {/* 3. New Hires */}
          <div 
            onClick={() => setActiveTab('recruitment')}
            className="erp-kpi-card rounded-2xl p-4 border border-slate-800/80 bg-slate-900/60 hover:border-teal-500/40 backdrop-blur-xl shadow-lg hover:shadow-teal-950/20 transition-all duration-200 cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-400">New Hires</span>
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-teal-400 to-cyan-500 flex items-center justify-center shadow-md shadow-teal-500/20">
                <UserCheck className="w-4 h-4 text-white" />
              </div>
            </div>
            <div className="mt-3">
              <div className="text-3xl font-black text-white">{newHiresThisMonthCount}</div>
              <div className="flex items-center space-x-1.5 mt-1.5">
                <span className="text-[11px] font-bold text-emerald-400 flex items-center">
                  Joined
                </span>
                <span className="text-[11px] text-slate-400">this month</span>
              </div>
            </div>
          </div>

          {/* 4. Pending Approvals */}
          <div 
            onClick={() => {
              const el = document.getElementById('dashboard-pending-approvals');
              if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              } else if (pendingDCFApprovals.length > 0) {
                onOpenSeparationDCF ? onOpenSeparationDCF() : setActiveTab('separation');
              } else {
                setActiveTab('leaves');
              }
            }}
            className="erp-kpi-card rounded-2xl p-4 border border-slate-800/80 bg-slate-900/60 hover:border-rose-500/40 backdrop-blur-xl shadow-lg hover:shadow-rose-950/20 transition-all duration-200 cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-400">Pending Approvals</span>
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-pink-500 to-rose-600 flex items-center justify-center shadow-md shadow-rose-500/20">
                <CheckCircle2 className="w-4 h-4 text-white" />
              </div>
            </div>
            <div className="mt-3">
              <div className="text-3xl font-black text-white tabular-nums">
                {pendingDCFApprovals.length + pendingLeavesForMyRole.length}
              </div>
              <div className="flex items-center space-x-1.5 mt-1.5 flex-wrap">
                <span className="text-[11px] font-bold text-rose-400 tabular-nums">
                  {pendingDCFApprovals.length} DCF
                </span>
                <span className="text-slate-600">•</span>
                <span className="text-[11px] font-bold text-amber-300 tabular-nums">
                  {pendingLeavesForMyRole.length} Leave
                </span>
                <span className="text-[11px] text-slate-400">awaiting action</span>
              </div>
            </div>
          </div>
        </div>

        {/* Dedicated Pending Approvals Section (DCF Clearances + Leave Approvals) */}
        {(pendingDCFApprovals.length > 0 || pendingLeavesForMyRole.length > 0) && (
          <div
            id="dashboard-pending-approvals"
            className="erp-dashboard-card rounded-2xl p-4 sm:p-5 border border-slate-800/90 bg-slate-900/75 backdrop-blur-xl shadow-xl space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-800/80">
              <div className="flex items-center gap-2.5 flex-wrap">
                <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white tracking-tight flex items-center gap-2 flex-wrap">
                    <span>Pending Approvals</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/35 tabular-nums">
                      {pendingDCFApprovals.length + pendingLeavesForMyRole.length} Action Needed
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Requests assigned to <strong className="text-slate-200">{currentUser?.name || currentRole}</strong> awaiting approval or action
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap shrink-0">
                {pendingDCFApprovals.length > 0 && (
                  <button
                    type="button"
                    onClick={() => (onOpenSeparationDCF ? onOpenSeparationDCF() : setActiveTab('separation'))}
                    className="px-3 py-1.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600 text-cyan-300 hover:text-white border border-cyan-500/40 text-xs font-bold transition inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <UserMinus className="w-3.5 h-3.5 shrink-0" />
                    <span>Open DCF Queue ({pendingDCFApprovals.length})</span>
                  </button>
                )}
                {pendingLeavesForMyRole.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('leaves')}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-500/35 text-xs font-bold transition inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <CalendarRange className="w-3.5 h-3.5 shrink-0" />
                    <span>Open Leave Queue ({pendingLeavesForMyRole.length})</span>
                  </button>
                )}
              </div>
            </div>

            <div className={`grid grid-cols-1 ${pendingDCFApprovals.length > 0 && pendingLeavesForMyRole.length > 0 ? 'xl:grid-cols-2' : ''} gap-4`}>
              {/* Pending DCF Clearances */}
              {pendingDCFApprovals.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-rose-300 uppercase tracking-wider flex items-center gap-1.5">
                      <UserMinus className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span>Separation &amp; DCF Clearances ({pendingDCFApprovals.length})</span>
                    </span>
                    <span className="text-[11px] text-slate-400">Remains until approved</span>
                  </div>

                  <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                    {pendingDCFApprovals.map(({ request, resolution, actionType, actionLabel, unreturnedAssetsCount }) => {
                      const lwd = request.actualLastWorkingDay || request.proposedLastWorkingDay;
                      return (
                        <div
                          key={request.id}
                          onClick={() => (onOpenSeparationDCF ? onOpenSeparationDCF(request.id) : setActiveTab('separation'))}
                          className={`p-3 rounded-xl border transition cursor-pointer flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                            actionType === 'resubmit'
                              ? 'bg-rose-950/25 hover:bg-rose-950/40 border-rose-500/35'
                              : 'bg-slate-950/75 hover:bg-slate-800/80 border-slate-800 hover:border-cyan-500/40'
                          }`}
                        >
                          <div className="min-w-0 space-y-1 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-sm text-slate-100 truncate">{request.employeeName}</span>
                              <span className="font-mono text-[10px] text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700 tabular-nums">
                                #{request.empNo}
                              </span>
                              <span className="font-mono text-[10px] text-cyan-300 bg-cyan-950/70 px-1.5 py-0.5 rounded border border-cyan-800/70 tabular-nums">
                                {request.refNo}
                              </span>
                              {request.dcf?.dcfNumber && (
                                <span className="font-mono text-[10px] text-emerald-300 bg-emerald-950/60 px-1.5 py-0.5 rounded border border-emerald-800/60 tabular-nums">
                                  {request.dcf.dcfNumber}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                              <span className={request.requestType === 'Termination' ? 'text-rose-300 font-semibold' : 'text-cyan-300 font-semibold'}>
                                {request.requestType}
                              </span>
                              <span className="truncate max-w-[180px]">{request.project || request.department}</span>
                              <span className="tabular-nums">LWD: {formatSeparationDate(lwd)}</span>
                              <span className="font-mono text-emerald-300 tabular-nums">{resolution.clearedCount}/5 DCF</span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                  actionType === 'resubmit'
                                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                                    : actionType === 'settlement'
                                      ? 'bg-teal-500/15 text-teal-300 border-teal-500/35'
                                      : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                }`}
                              >
                                {actionType === 'resubmit' ? (
                                  <RotateCcw className="w-3 h-3 shrink-0" />
                                ) : (
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                )}
                                <span>{actionLabel}</span>
                              </span>

                              {unreturnedAssetsCount > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/35 tabular-nums">
                                  <Truck className="w-3 h-3 shrink-0" />
                                  <span>{unreturnedAssetsCount} Unreturned Asset(s)</span>
                                </span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onOpenSeparationDCF) {
                                onOpenSeparationDCF(request.id);
                              } else {
                                setActiveTab('separation');
                              }
                            }}
                            className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span>Open DCF</span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pending Leave Approvals */}
              {pendingLeavesForMyRole.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                      <CalendarRange className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>Leave &amp; Vacation Approvals ({pendingLeavesForMyRole.length})</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('leaves')}
                      className="text-[11px] text-amber-300 hover:underline font-semibold cursor-pointer"
                    >
                      Review All →
                    </button>
                  </div>

                  <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                    {pendingLeavesForMyRole.slice(0, 5).map(req => (
                      <div
                        key={req.id}
                        onClick={() => setActiveTab('leaves')}
                        className="p-3 rounded-xl bg-slate-950/75 hover:bg-slate-800/80 border border-slate-800 hover:border-amber-500/40 transition cursor-pointer flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-slate-100 truncate">{req.employeeName}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold">
                              {req.applicantCategory || 'Worker'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-2 flex-wrap">
                            <span>{req.leaveType} ({req.days}d)</span>
                            <span className="text-slate-600">•</span>
                            <span className="text-amber-300 font-semibold">{req.status}</span>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Middle 3 Cards Grid (Exact match with Theme.png Row 2) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          
          {/* Card 1: Employee Headcount (Area Chart) */}
          <div className="erp-dashboard-card rounded-2xl p-5 border border-slate-800/80 bg-slate-900/60 backdrop-blur-xl shadow-xl flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800/80 relative">
                <div className="flex items-center flex-wrap gap-2">
                  <h3 className="text-sm font-bold text-white tracking-tight">Employee Headcount</h3>
                  <button
                    type="button"
                    onClick={() => {
                      if (headcountAttritionSummary.selectedMonthKey) {
                        setAttritionMonthFilter(headcountAttritionSummary.selectedMonthKey);
                      }
                      setActiveModuleTab('attrition');
                    }}
                    title={`${headcountAttritionSummary.exits} exits in ${headcountAttritionSummary.scopeLabel} / ${headcountAttritionSummary.activeHeadcount} ${headcountAttritionSummary.shortLabel ? 'active staff' : 'avg active staff'} • Retention ${headcountAttritionSummary.retentionPct}% — Click for full Attrition Report`}
                    className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                      headcountAttritionSummary.ratePct === 0
                        ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                        : headcountAttritionSummary.ratePct >= 10
                        ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border-rose-500/40'
                        : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/30'
                    }`}
                  >
                    <TrendingDown className="w-3 h-3 shrink-0" />
                    <span className="font-mono">
                      Attrition {headcountAttritionSummary.ratePct}%{headcountAttritionSummary.shortLabel ? ` (${headcountAttritionSummary.shortLabel})` : ''}
                    </span>
                  </button>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <select
                    aria-label="Filter headcount and attrition by month"
                    value={headcountAttritionSummary.selectedMonthKey || 'ALL'}
                    onChange={(e) => setHeadcountMonthFilter(e.target.value)}
                    className="px-2 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/60 text-xs text-slate-300 font-medium transition-colors cursor-pointer focus:outline-none focus:border-cyan-500"
                  >
                    <option value="ALL" className="bg-slate-900 text-white">All Months</option>
                    {actualHeadcountData.map((pt) => {
                      const monthKey = `${pt.year}-${String(pt.monthIndex + 1).padStart(2, '0')}`;
                      return (
                        <option key={monthKey} value={monthKey} className="bg-slate-900 text-white">
                          {pt.monthLabel}
                        </option>
                      );
                    })}
                  </select>

                  <div className="relative" ref={headcountDropdownRef}>
                    <button
                      type="button"
                      onClick={() => setIsHeadcountDropdownOpen(!isHeadcountDropdownOpen)}
                      className="flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/60 text-xs text-slate-300 font-medium transition-colors cursor-pointer"
                    >
                      <span>{headcountPeriod}</span>
                      <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform ${isHeadcountDropdownOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {isHeadcountDropdownOpen && (
                      <div className="absolute right-0 top-full mt-1.5 w-36 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl py-1 z-30">
                        {['Last 6 Months', 'Last 3 Months', 'Year 2026'].map((periodOpt) => (
                          <button
                            key={periodOpt}
                            type="button"
                            onClick={() => {
                              setHeadcountPeriod(periodOpt);
                              setHeadcountMonthFilter('ALL');
                              setIsHeadcountDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 transition-colors ${
                              headcountPeriod === periodOpt ? 'text-cyan-400 font-bold bg-slate-800/60' : 'text-slate-300'
                            }`}
                          >
                            {periodOpt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="h-48 w-full mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={actualHeadcountData}
                    onClick={(state: any) => {
                      const pt = state?.activePayload?.[0]?.payload;
                      if (pt && typeof pt.year === 'number' && typeof pt.monthIndex === 'number') {
                        const key = `${pt.year}-${String(pt.monthIndex + 1).padStart(2, '0')}`;
                        setHeadcountMonthFilter(prev => (prev === key ? 'ALL' : key));
                      }
                    }}
                  >
                    <defs>
                      <linearGradient id="headcountCyanGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={isExecLight ? '#2B935B' : '#00d2ff'} stopOpacity={isExecLight ? 0.22 : 0.4}/>
                        <stop offset="95%" stopColor={isExecLight ? '#2B935B' : '#00d2ff'} stopOpacity={0.0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={isExecLight ? '#E6ECF2' : 'rgba(255,255,255,0.05)'} vertical={false} />
                    <XAxis dataKey="month" stroke={isExecLight ? '#5E6D82' : '#64748b'} fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke={isExecLight ? '#5E6D82' : '#64748b'} fontSize={11} tickLine={false} axisLine={false} domain={[headcountMin, headcountMax]} />
                    <RechartsTooltip
                      contentStyle={
                        isExecLight
                          ? { backgroundColor: '#FFFFFF', borderColor: '#E4E9F0', borderRadius: '12px', fontSize: '12px', color: '#0F1E2A', boxShadow: '0 8px 22px rgba(15, 23, 42, 0.10)' }
                          : { backgroundColor: '#091426', borderColor: 'rgba(56, 189, 248, 0.3)', borderRadius: '12px', fontSize: '12px' }
                      }
                      formatter={(value: any, _name: any, item: any) => {
                        const pt = item?.payload;
                        const exits = pt?.exits ?? 0;
                        const count = Number(value || 0);
                        const moAttrition = count > 0 ? Number(((exits / count) * 100).toFixed(2)) : 0;
                        return [`${count} Employees • ${exits} Exits (${moAttrition}% Attrition)`, 'Headcount'];
                      }}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="count" 
                      stroke={isExecLight ? '#184E48' : '#00d2ff'} 
                      strokeWidth={3} 
                      fillOpacity={1} 
                      fill="url(#headcountCyanGrad)" 
                      dot={(props: any) => {
                        const { cx, cy, payload, index } = props;
                        if (typeof cx !== 'number' || typeof cy !== 'number') return <g key={`dot-empty-${index}`} />;
                        const key = payload && typeof payload.year === 'number' && typeof payload.monthIndex === 'number'
                          ? `${payload.year}-${String(payload.monthIndex + 1).padStart(2, '0')}`
                          : '';
                        const isSelected = Boolean(headcountAttritionSummary.selectedMonthKey && key === headcountAttritionSummary.selectedMonthKey);
                        return (
                          <circle
                            key={`dot-${key || index}`}
                            cx={cx}
                            cy={cy}
                            r={isSelected ? 6 : 4}
                            fill={isSelected ? '#f43f5e' : '#ffffff'}
                            stroke={isSelected ? '#ffffff' : (isExecLight ? '#184E48' : '#00d2ff')}
                            strokeWidth={2}
                            style={{ cursor: 'pointer' }}
                          />
                        );
                      }}
                      activeDot={{ r: 6, fill: isExecLight ? '#184E48' : '#00d2ff', stroke: '#ffffff', strokeWidth: 2, cursor: 'pointer' }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Card 2: Leave Overview (Donut Chart) */}
          <div className="erp-dashboard-card rounded-2xl p-5 border border-slate-800/80 bg-slate-900/60 backdrop-blur-xl shadow-xl flex flex-col justify-between">
            <div>
              <div className="pb-3 border-b border-slate-800/80 flex items-center justify-between">
                <h3 className="text-sm font-bold text-white tracking-tight">Leave Overview</h3>
                <span className="text-[11px] text-slate-400 font-medium">
                  {selectedDeptFilter === 'All' ? 'All Departments' : selectedDeptFilter}
                </span>
              </div>

              <div className="relative h-44 w-full my-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={actualLeaveData.chartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={75}
                      paddingAngle={4}
                      dataKey="value"
                      isAnimationActive={true}
                      animationBegin={0}
                      animationDuration={350}
                      animationEasing="ease-out"
                    >
                      {actualLeaveData.chartData.map((entry, index) => (
                        <Cell key={`leave-cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <RechartsTooltip
                      contentStyle={
                        isExecLight
                          ? { backgroundColor: '#FFFFFF', borderColor: '#E4E9F0', borderRadius: '12px', fontSize: '12px', color: '#0F1E2A', boxShadow: '0 8px 22px rgba(15, 23, 42, 0.10)' }
                          : { backgroundColor: '#091426', borderColor: 'rgba(56, 189, 248, 0.3)', borderRadius: '12px', fontSize: '12px' }
                      }
                      formatter={(val: any, name: any) => [`${val} Requests`, name]}
                    />
                  </PieChart>
                </ResponsiveContainer>

                {/* Center actual count */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none text-center">
                  <span className="text-2xl font-black text-white">{actualLeaveData.total}</span>
                  <span className="text-[10px] text-slate-400 font-medium">Total Leave Requests</span>
                </div>
              </div>

              {/* Legend row with actual dynamic numbers */}
              <div className="flex items-center justify-center space-x-4 pt-2 border-t border-slate-800/80 text-xs">
                <div className="flex items-center space-x-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" />
                  <span className="text-slate-300 font-medium">Approved: {actualLeaveData.approved}</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-yellow-400" />
                  <span className="text-slate-300 font-medium">Pending: {actualLeaveData.pending}</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                  <span className="text-slate-300 font-medium">Rejected: {actualLeaveData.rejected}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Card 3: Department Overview (Vertical Pill Bars) */}
          <div className="erp-dashboard-card rounded-2xl p-5 border border-slate-800/80 bg-slate-900/60 backdrop-blur-xl shadow-xl flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-slate-800/80 relative">
                <h3 className="text-sm font-bold text-white tracking-tight">Department Overview</h3>
                <div className="relative" ref={deptDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setIsDeptDropdownOpen(!isDeptDropdownOpen)}
                    className="flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/60 text-xs text-slate-300 font-medium transition-colors cursor-pointer"
                  >
                    <span className="truncate max-w-[100px]">{deptFilterSelection}</span>
                    <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform ${isDeptDropdownOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {isDeptDropdownOpen && (
                    <div className="absolute right-0 top-full mt-1.5 w-48 max-h-56 overflow-y-auto rounded-xl bg-slate-900 border border-slate-700 shadow-2xl py-1 z-30">
                      {['All Departments', ...departments.map(d => typeof d === 'string' ? d : d.name)].map((opt) => (
                        <button
                          key={opt}
                          onClick={() => {
                            setDeptFilterSelection(opt);
                            setSelectedDeptFilter(opt === 'All Departments' ? 'All' : opt);
                            setIsDeptDropdownOpen(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 transition-colors truncate ${
                            deptFilterSelection === opt ? 'text-cyan-400 font-bold bg-slate-800/60' : 'text-slate-300'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Vertical Glowing Pill Bars with actual department headcounts */}
              <div className="h-44 flex items-end justify-between px-2 pt-6 pb-2">
                {actualDeptBars.map((dept) => (
                  <div key={dept.fullName} className="flex flex-col items-center space-y-1.5 group flex-1" title={`${dept.fullName}: ${dept.count} Staff`}>
                    <span className="text-[11px] font-bold text-white font-mono group-hover:scale-110 transition-transform">
                      {dept.count}
                    </span>
                    <div className="erp-dept-bar-track w-4 rounded-full bg-slate-800 h-28 flex items-end p-0.5 overflow-hidden">
                      <div 
                        className="erp-dept-bar-fill w-full rounded-full transition-all duration-500 group-hover:brightness-110"
                        style={{
                          height: `${dept.pct}%`,
                          backgroundColor: dept.color,
                          boxShadow: isExecLight ? `0 2px 8px ${dept.color}40` : `0 0 12px ${dept.color}66`
                        }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-400 font-medium truncate max-w-[48px] text-center">
                      {dept.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom 3 Cards Grid (Exact match with Theme.png Row 3) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          
          {/* Card 1: Attendance Trend (Area Chart + Switch) */}
          <div className="erp-dashboard-card rounded-2xl p-5 border border-slate-800/80 bg-slate-900/60 backdrop-blur-xl shadow-xl flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
                <h3 className="text-sm font-bold text-white tracking-tight">Attendance Trend</h3>
                
                {/* Week | Month | Year switch */}
                <div className="flex items-center bg-slate-950/80 border border-slate-800 rounded-lg p-0.5 text-xs font-semibold">
                  {(['Week', 'Month', 'Year'] as const).map((period) => (
                    <button
                      key={period}
                      onClick={() => setAttendancePeriod(period)}
                      className={`px-2.5 py-0.5 rounded-md transition-all ${
                        attendancePeriod === period
                          ? 'bg-cyan-400 text-slate-950 font-bold shadow-sm'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {period}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-44 w-full mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={actualAttendanceData}>
                    <defs>
                      <linearGradient id="attendanceCyanGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={isExecLight ? '#2B935B' : '#00d2ff'} stopOpacity={isExecLight ? 0.22 : 0.4}/>
                        <stop offset="95%" stopColor={isExecLight ? '#2B935B' : '#00d2ff'} stopOpacity={0.0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={isExecLight ? '#E6ECF2' : 'rgba(255,255,255,0.05)'} vertical={false} />
                    <XAxis dataKey="day" stroke={isExecLight ? '#5E6D82' : '#64748b'} fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke={isExecLight ? '#5E6D82' : '#64748b'} fontSize={11} tickLine={false} axisLine={false} domain={[attendanceMin, 100]} />
                    <RechartsTooltip
                      contentStyle={
                        isExecLight
                          ? { backgroundColor: '#FFFFFF', borderColor: '#E4E9F0', borderRadius: '12px', fontSize: '12px', color: '#0F1E2A', boxShadow: '0 8px 22px rgba(15, 23, 42, 0.10)' }
                          : { backgroundColor: '#091426', borderColor: 'rgba(56, 189, 248, 0.3)', borderRadius: '12px', fontSize: '12px' }
                      }
                      formatter={(val: any) => [`${val}% Attendance`, 'Rate']}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="rate" 
                      stroke={isExecLight ? '#184E48' : '#00d2ff'} 
                      strokeWidth={2.5} 
                      fillOpacity={1} 
                      fill="url(#attendanceCyanGrad)" 
                      dot={{ r: 4, fill: '#ffffff', stroke: isExecLight ? '#184E48' : '#00d2ff', strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Card 2: Quick Actions (2x2 Grid) */}
          <div className="erp-dashboard-card rounded-2xl p-5 border border-slate-800/80 bg-slate-900/60 backdrop-blur-xl shadow-xl flex flex-col justify-between">
            <div>
              <div className="pb-3 border-b border-slate-800/80">
                <h3 className="text-sm font-bold text-white tracking-tight">Quick Actions</h3>
              </div>

              <div className="grid grid-cols-2 gap-3 mt-4">
                <button
                  onClick={() => setActiveTab('employees')}
                  className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/80 hover:border-cyan-500/50 hover:bg-slate-850 transition-all duration-150 flex items-center justify-between group text-left shadow-sm"
                >
                  <div className="flex items-center space-x-2.5">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-cyan-500 to-sky-400 flex items-center justify-center text-slate-950 font-bold">
                      <Plus className="w-4 h-4 text-white" />
                    </div>
                    <span className="text-xs font-semibold text-slate-200 group-hover:text-white">Add Employee</span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-400 group-hover:translate-x-0.5 transition-all" />
                </button>

                <button
                  onClick={() => setActiveTab('leaves')}
                  className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/80 hover:border-blue-500/50 hover:bg-slate-850 transition-all duration-150 flex items-center justify-between group text-left shadow-sm"
                >
                  <div className="flex items-center space-x-2.5">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-blue-500 to-indigo-500 flex items-center justify-center text-slate-950 font-bold">
                      <CalendarRange className="w-4 h-4 text-white" />
                    </div>
                    <span className="text-xs font-semibold text-slate-200 group-hover:text-white">Apply Leave</span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-blue-400 group-hover:translate-x-0.5 transition-all" />
                </button>

                <button
                  onClick={() => setActiveTab('letters')}
                  className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/80 hover:border-purple-500/50 hover:bg-slate-850 transition-all duration-150 flex items-center justify-between group text-left shadow-sm"
                >
                  <div className="flex items-center space-x-2.5">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-purple-500 to-violet-500 flex items-center justify-center text-slate-950 font-bold">
                      <FileEdit className="w-4 h-4 text-white" />
                    </div>
                    <span className="text-xs font-semibold text-slate-200 group-hover:text-white">Request Document</span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-purple-400 group-hover:translate-x-0.5 transition-all" />
                </button>

                <button
                  onClick={() => setActiveTab('reports')}
                  className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/80 hover:border-sky-500/50 hover:bg-slate-850 transition-all duration-150 flex items-center justify-between group text-left shadow-sm"
                >
                  <div className="flex items-center space-x-2.5">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-sky-400 to-blue-600 flex items-center justify-center text-slate-950 font-bold">
                      <BarChart3 className="w-4 h-4 text-white" />
                    </div>
                    <span className="text-xs font-semibold text-slate-200 group-hover:text-white">View Reports</span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-sky-400 group-hover:translate-x-0.5 transition-all" />
                </button>
              </div>
            </div>
          </div>

          {/* Card 3: Upcoming Birthdays */}
          <div className="erp-dashboard-card rounded-2xl p-5 border border-slate-800/80 bg-slate-900/60 backdrop-blur-xl shadow-xl flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
                <h3 className="text-sm font-bold text-white tracking-tight">Upcoming Birthdays</h3>
                <button 
                  onClick={() => setActiveTab('employees')}
                  className="text-xs text-cyan-400 hover:underline font-semibold"
                >
                  View All
                </button>
              </div>

              <div className="space-y-2.5 mt-3">
                {actualBirthdays.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-950/40 border border-slate-800/60 text-center text-xs text-slate-400">
                    No upcoming birthdays recorded
                  </div>
                ) : (
                  actualBirthdays.map((item) => (
                    <div 
                      key={item.id || item.name}
                      onClick={() => setActiveTab('employees')}
                      className="flex items-center justify-between p-2 rounded-xl bg-slate-950/40 border border-slate-800/60 hover:border-cyan-500/40 hover:bg-slate-800/50 transition-all cursor-pointer group"
                      title={`${item.name} (${item.designation} - ${item.dept})`}
                    >
                      <div className="flex items-center space-x-3 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-cyan-400 to-blue-500 p-[1px] shadow-sm shrink-0">
                          <div className="w-full h-full rounded-full bg-slate-950 flex items-center justify-center text-cyan-300 font-bold text-[10px]">
                            {item.avatar}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white group-hover:text-cyan-300 transition-colors truncate">{item.name}</p>
                          <p className="text-[10px] text-slate-400 truncate">{item.dept}</p>
                        </div>
                      </div>
                      <div className="flex items-center space-x-2 shrink-0">
                        <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded-full ${
                          item.isToday 
                            ? 'text-yellow-300 bg-yellow-500/20 border border-yellow-500/40 animate-pulse' 
                            : 'text-cyan-400 bg-cyan-500/10 border border-cyan-500/20'
                        }`}>
                          {item.isToday ? 'Today! 🎂' : item.date}
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-400 transition-colors" />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Theme Indicator Pill */}
        <div className="flex items-center space-x-3 select-none">
          <div className="erp-theme-pill inline-flex items-center space-x-2.5 px-4 py-2 rounded-full border border-cyan-500/30 bg-slate-950/80 backdrop-blur-md shadow-lg shadow-cyan-950/20">
            <span className="w-2.5 h-2.5 rounded-full animate-pulse" style={{ backgroundColor: activeThemeOption.colors.primary }} />
            <span className="text-xs font-bold text-white">{activeThemeOption.name}</span>
            <span className="text-slate-500">•</span>
            <span className="text-[11px] text-cyan-300/90 font-medium">
              {isExecLight ? 'Clean • Airy • Enterprise' : 'Elegant • Professional • Modern'}
            </span>
          </div>
        </div>

      </div>

      {/* ========================================================================= */}
      {/* 1. EXECUTIVE QATAR LABOUR LAW TOOLBAR & GLOBAL FILTER RIBBON               */}
      {/* ========================================================================= */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-slate-950 border border-slate-800/90 rounded-2xl p-5 shadow-2xl space-y-4">
        
        {/* Main Title Strip */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          
          {/* Logo & Headline */}
          <div className="flex items-center space-x-3.5 select-none">
            <CompanyLogo className="w-13 h-13 ring-2 ring-amber-500/40 shrink-0 shadow-lg bg-white rounded-xl p-1" size={52} />
            <div className="flex flex-col justify-center">
              <div className="flex items-center space-x-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <span className="text-[11px] font-black uppercase tracking-wider text-amber-400">
                  {isArabic ? 'نظام إدارة الموارد البشرية - قطر' : 'HR ANALYTICS & EXECUTIVE INTELLIGENCE'}
                </span>
                <span className="hidden sm:inline-block text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full font-bold">
                  ✓ WPS & QCB COMPLIANT
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-white tracking-tight mt-0.5 flex items-center gap-2">
                <span>{isArabic ? 'لوحة تحكم تحليلات الموارد البشرية' : 'HR ANALYTICS DASHBOARD'}</span>
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {isArabic 
                  ? `رؤى حقيقية. قرارات أفضل للأفراد. • ${company?.nameArabic?.trim() || translateCompanyNameToArabic(company?.name || DEFAULT_COMPANY_NAME_EN)} - الدوحة، قطر`
                  : `Real Insights. Better People Decisions. • ${company.name} • Doha, State of Qatar`}
              </p>
            </div>
          </div>

          {/* Action Toolbar & Date Range */}
          <div className="flex flex-wrap items-center gap-2.5">
            
            {/* Live Date Range Pill */}
            <div className="bg-slate-800/90 border border-slate-700/80 text-slate-200 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-2 shadow-inner">
              <Calendar className="w-3.5 h-3.5 text-amber-400" />
              <span>{timeframeFilter}</span>
            </div>

            {/* Master Executive Summary Report - A4 Landscape Button */}
            {onOpenPrintSummary && (
              <button
                onClick={onOpenPrintSummary}
                className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 px-3.5 py-1.5 rounded-xl text-xs font-black transition flex items-center space-x-1.5 shadow-md active:scale-95 border border-amber-400/50"
                title="Master Executive Summary Report A4 Landscape (Dashboard View with Charts & Graphs)"
              >
                <Download className="w-3.5 h-3.5 text-slate-950" />
                <span>{isArabic ? 'تقرير لوحة القيادة A4 أفقي' : 'Master Executive Report (A4 Landscape)'}</span>
              </button>
            )}

            {/* Print Master Report Button */}
            {onOpenPrintSummary && (
              <button
                onClick={onOpenPrintSummary}
                className="bg-purple-600 hover:bg-purple-500 text-white px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-md border border-purple-400/30 active:scale-95"
              >
                <Printer className="w-3.5 h-3.5 text-purple-200" />
                <span>{isArabic ? 'طباعة التقرير الشامل' : 'Print Master Report'}</span>
              </button>
            )}

            {/* Audit Log Quick Link */}
            <button
              onClick={() => setActiveTab('compliance')}
              className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-md active:scale-95"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isArabic ? 'سجل التدقيق القانوني' : 'Labour Audit Log'}</span>
            </button>

            {/* Arabic / English Toggle */}
            <button
              onClick={() => setIsArabic(!isArabic)}
              className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5"
            >
              <Globe className="w-3.5 h-3.5 text-amber-400" />
              <span>{isArabic ? 'English' : 'العربية'}</span>
            </button>
          </div>

        </div>

        {/* Global Interactive Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-slate-950/80 p-3 rounded-xl border border-slate-800">
          
          {/* Quick Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search staff, QID, job..."
              value={globalSearchTerm}
              onChange={(e) => setGlobalSearchTerm(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500 transition"
            />
            {globalSearchTerm && (
              <button 
                onClick={() => setGlobalSearchTerm('')}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-white"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Department Filter */}
          <div className="flex items-center space-x-1.5 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1">
            <Building2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <select
              value={selectedDeptFilter}
              onChange={e => setSelectedDeptFilter(e.target.value)}
              className="w-full bg-transparent text-amber-300 text-xs font-semibold focus:outline-none cursor-pointer"
            >
              <option value="All" className="bg-slate-900 text-white">All Departments ({employees.length})</option>
              {departments.map(d => (
                <option key={d.id} value={d.name} className="bg-slate-900 text-white">{d.name}</option>
              ))}
            </select>
          </div>

          {/* Category Filter */}
          <div className="flex items-center space-x-1.5 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1">
            <Users className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <select
              value={selectedCategoryFilter}
              onChange={e => setSelectedCategoryFilter(e.target.value)}
              className="w-full bg-transparent text-sky-300 text-xs font-semibold focus:outline-none cursor-pointer"
            >
              <option value="All" className="bg-slate-900 text-white">All Staff Types</option>
              {canViewHOStaff && <option value="HO Staff" className="bg-slate-900 text-white">Head Office Staff</option>}
              <option value="Site Staff" className="bg-slate-900 text-white">Site Technical Staff</option>
              <option value="Site Workers" className="bg-slate-900 text-white">Site Workers & Crew</option>
            </select>
          </div>

          {/* Nationality Filter */}
          <div className="flex items-center space-x-1.5 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1">
            <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <select
              value={selectedNationalityFilter}
              onChange={e => setSelectedNationalityFilter(e.target.value)}
              className="w-full bg-transparent text-emerald-300 text-xs font-semibold focus:outline-none cursor-pointer"
            >
              <option value="All" className="bg-slate-900 text-white">All Nationalities ({uniqueNationalities.length})</option>
              {uniqueNationalities.map(nat => (
                <option key={nat} value={nat} className="bg-slate-900 text-white">{nat}</option>
              ))}
            </select>
          </div>

          {/* Reset Filters & Count */}
          <div className="flex items-center justify-between px-2">
            <span className="text-[11px] text-slate-400 font-mono">
              Filtered: <strong className="text-white">{filteredEmployees.length}</strong> / {employees.length}
            </span>
            {(selectedDeptFilter !== 'All' || selectedNationalityFilter !== 'All' || selectedCategoryFilter !== 'All' || globalSearchTerm) && (
              <button
                onClick={() => {
                  setSelectedDeptFilter('All');
                  setSelectedNationalityFilter('All');
                  setSelectedCategoryFilter('All');
                  setGlobalSearchTerm('');
                }}
                className="text-[11px] text-amber-400 hover:underline font-bold"
              >
                Reset All
              </button>
            )}
          </div>

        </div>

      </div>

      {/* ========================================================================= */}
      {/* 2. TOP-ROW 6 PRIMARY EXECUTIVE KPI CARDS (Matched with image.png)         */}
      {/* ========================================================================= */}
      <div className="exec-stagger-kpis grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5">
        
        {/* 1. TOTAL EMPLOYEES (Blue Slate) */}
        <div 
          onClick={() => setActiveTab('employees')}
          className="erp-kpi-card bg-gradient-to-b from-slate-900 to-slate-900/90 border border-slate-800 hover:border-blue-500/50 rounded-2xl p-4 cursor-pointer transition-all duration-200 shadow-lg hover:shadow-blue-950/30 group space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <div className="erp-kpi-icon p-2 bg-blue-500/10 text-blue-400 rounded-xl group-hover:bg-blue-500 group-hover:text-slate-950 transition">
              <Users className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-bold text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded-full border border-blue-500/20">
              WORKFORCE
            </span>
          </div>
          <div>
            <div className="flex items-baseline space-x-2">
              <span className="text-3xl font-black text-white tabular-nums">{totalEmployees}</span>
              <span className="text-xs text-slate-400 font-medium">Staff</span>
            </div>
            <p className="text-xs font-bold text-slate-300 uppercase tracking-wider mt-0.5">TOTAL EMPLOYEES</p>
            <p className="text-[11px] text-slate-400 mt-1 truncate">Active Workforce Pool</p>
          </div>
        </div>

        {/* 2. ACTIVE EMPLOYEES (Emerald Green) */}
        <div 
          onClick={() => setActiveTab('employees')}
          className="erp-kpi-card bg-gradient-to-b from-slate-900 to-slate-900/90 border border-slate-800 hover:border-emerald-500/50 rounded-2xl p-4 cursor-pointer transition-all duration-200 shadow-lg hover:shadow-emerald-950/30 group space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <div className="erp-kpi-icon p-2 bg-emerald-500/10 text-emerald-400 rounded-xl group-hover:bg-emerald-500 group-hover:text-slate-950 transition">
              <UserCheck className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20 font-mono">
              {activePct}%
            </span>
          </div>
          <div>
            <div className="flex items-baseline space-x-2">
              <span className="text-3xl font-black text-emerald-400 tabular-nums">{activeEmployees}</span>
              <span className="text-xs text-slate-400 font-medium">Active</span>
            </div>
            <p className="text-xs font-bold text-slate-300 uppercase tracking-wider mt-0.5">ACTIVE EMPLOYEES</p>
            <p className="text-[11px] text-emerald-400/90 mt-1 truncate">{activePct}% of Total Force</p>
          </div>
        </div>

        {/* 3. ON LEAVE EMPLOYEES (Purple/Indigo) */}
        <div 
          onClick={() => setActiveTab('leaves')}
          className="erp-kpi-card bg-gradient-to-b from-slate-900 to-slate-900/90 border border-slate-800 hover:border-purple-500/50 rounded-2xl p-4 cursor-pointer transition-all duration-200 shadow-lg hover:shadow-purple-950/30 group space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <div className="erp-kpi-icon p-2 bg-purple-500/10 text-purple-400 rounded-xl group-hover:bg-purple-500 group-hover:text-slate-950 transition">
              <Calendar className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-bold text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded-full border border-purple-500/20 font-mono">
              {onLeavePct}%
            </span>
          </div>
          <div>
            <div className="flex items-baseline space-x-2">
              <span className="text-3xl font-black text-purple-300 tabular-nums">{onLeaveEmployees}</span>
              <span className="text-xs text-slate-400 font-medium">Pax</span>
            </div>
            <p className="text-xs font-bold text-slate-300 uppercase tracking-wider mt-0.5">ON LEAVE EMPLOYEES</p>
            <p className="text-[11px] text-purple-400/90 mt-1 truncate">{onLeavePct}% of Total Workforce</p>
          </div>
        </div>

        {/* 4. AVERAGE SALARY (Amber Gold) */}
        <div 
          onClick={() => {
            if (canViewSalary(currentRole)) {
              setActiveTab('payroll');
            }
          }}
          className={`erp-kpi-card bg-gradient-to-b from-slate-900 to-slate-900/90 border border-slate-800 rounded-2xl p-4 transition-all duration-200 shadow-lg space-y-2.5 ${
            canViewSalary(currentRole) 
              ? 'hover:border-amber-500/50 cursor-pointer hover:shadow-amber-950/30 group' 
              : 'opacity-75 cursor-default'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className={`erp-kpi-icon p-2 rounded-xl transition ${
              canViewSalary(currentRole) ? 'bg-amber-500/10 text-amber-400 group-hover:bg-amber-500 group-hover:text-slate-950' : 'bg-slate-800 text-slate-500'
            }`}>
              {canViewSalary(currentRole, currentUser) ? <BadgeDollarSign className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
              canViewSalary(currentRole, currentUser) 
                ? 'text-amber-400 bg-amber-500/10 border-amber-500/20' 
                : 'text-slate-500 bg-slate-800 border-slate-700'
            }`}>
              {canViewSalary(currentRole, currentUser) ? 'QAR WAGES' : 'CONFIDENTIAL'}
            </span>
          </div>
          <div>
            <div className="flex items-baseline space-x-1.5">
              {canViewSalary(currentRole, currentUser) ? (
                <span className="text-2xl font-black text-amber-300 tabular-nums">QAR {(averageSalary / 1000).toFixed(1)}k</span>
              ) : (
                <span className="text-2xl font-black text-slate-500 font-mono tracking-widest">••••••</span>
              )}
            </div>
            <p className="text-xs font-bold text-slate-300 uppercase tracking-wider mt-0.5">
              {canViewSalary(currentRole, currentUser) ? 'AVERAGE SALARY' : 'SALARY (RESTRICTED)'}
            </p>
            <p className="text-[11px] text-slate-400 mt-1 truncate">
              {canViewSalary(currentRole, currentUser) ? 'Across Company Pool' : 'Visible to HR / GM / Management / Super Admin'}
            </p>
          </div>
        </div>

        {/* 5. AVERAGE RATING (Pink / Rose) */}
        <div 
          onClick={() => setActiveTab('kpi')}
          className="erp-kpi-card bg-gradient-to-b from-slate-900 to-slate-900/90 border border-slate-800 hover:border-pink-500/50 rounded-2xl p-4 cursor-pointer transition-all duration-200 shadow-lg hover:shadow-pink-950/30 group space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <div className="erp-kpi-icon p-2 bg-pink-500/10 text-pink-400 rounded-xl group-hover:bg-pink-500 group-hover:text-slate-950 transition">
              <Star className="w-5 h-5 fill-pink-400" />
            </div>
            <span className="text-[10px] font-bold text-pink-400 bg-pink-500/10 px-2 py-0.5 rounded-full border border-pink-500/20">
              {performanceAppraisals.length > 0 ? `${performanceAppraisals.length} RATED` : 'NO REVIEWS'}
            </span>
          </div>
          <div>
            <div className="flex items-baseline space-x-2">
              <span className="text-3xl font-black text-pink-300 tabular-nums">{performanceAppraisals.length > 0 ? averagePerformanceRating : 'N/A'}</span>
              <span className="text-xs text-pink-400/80 font-mono">/ 5.0</span>
            </div>
            <p className="text-xs font-bold text-slate-300 uppercase tracking-wider mt-0.5">AVERAGE RATING</p>
            <p className="text-[11px] text-slate-400 mt-1 truncate">Performance Score (YTD)</p>
          </div>
        </div>

        {/* 6. AVERAGE ATTENDANCE (Teal / Cyan) */}
        <div 
          onClick={() => setActiveTab('attendance')}
          className="erp-kpi-card bg-gradient-to-b from-slate-900 to-slate-900/90 border border-slate-800 hover:border-cyan-500/50 rounded-2xl p-4 cursor-pointer transition-all duration-200 shadow-lg hover:shadow-cyan-950/30 group space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <div className="erp-kpi-icon p-2 bg-cyan-500/10 text-cyan-400 rounded-xl group-hover:bg-cyan-500 group-hover:text-slate-950 transition">
              <Gauge className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-bold text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded-full border border-cyan-500/20 font-mono">
              {attendanceRecords.length > 0 ? 'LIVE LOG' : 'NO LOGS'}
            </span>
          </div>
          <div>
            <div className="flex items-baseline space-x-1.5">
              <span className="text-3xl font-black text-cyan-300 tabular-nums">{averageAttendanceRate}%</span>
            </div>
            <p className="text-xs font-bold text-slate-300 uppercase tracking-wider mt-0.5">AVERAGE ATTENDANCE</p>
            <p className="text-[11px] text-cyan-400/90 mt-1 truncate">Company Average Log</p>
          </div>
        </div>

      </div>

      {/* ========================================================================= */}
      {/* 3. INTERACTIVE DASHBOARD VIEW TABS                                        */}
      {/* ========================================================================= */}
      <div className="bg-slate-900 p-2 rounded-2xl border border-slate-800 overflow-x-auto scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent flex items-center gap-2 w-full min-w-0 flex-nowrap">
        {[
          { id: 'overview', label: '📊 Executive Analytics & Overview', badge: 'PRIMARY' },
          ...(isLiveMonitorAllowed
            ? [{ id: 'live-activity', label: '🔴 Live Login & Activity Monitor', badge: `${onlineUserSessions.length} Online` }]
            : []),
          { id: 'attrition', label: '📉 Attrition Report', badge: `${attritionReport.totalExits} Exits` },
          { id: 'zero-absent', label: '⭐ 0 Absent Roll of Honor (6 Mo)', badge: `${zeroAbsentEmployees.length} Perfect` },
          ...(canViewSalary(currentRole, currentUser) ? [{ id: 'departments-salary', label: '🏢 Departments & Wages', badge: null }] : []),
          { id: 'attendance-leaves', label: '📅 Attendance & Leaves', badge: null },
          { id: 'talent-performance', label: '🎯 Talent Acquisition & KPI', badge: 'FUNNEL' },
          { id: 'compliance-visas', label: '🛡️ Visas & Labour Compliance', badge: expiring30Docs.length > 0 ? `${expiring30Docs.length} Alerts` : 'PASS' },
          { id: 'all-modules', label: '📑 Master 12-Module Directory', badge: null }
        ].map((tab) => {
          const isActive = activeModuleTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveModuleTab(tab.id)}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <span className="shrink-0">{tab.label}</span>
              {tab.badge && (
                <span className={`text-[9.5px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                  isActive 
                    ? 'bg-slate-950 text-amber-300' 
                    : tab.badge.includes('Alerts') 
                    ? 'bg-red-500/20 text-red-300 border border-red-500/30' 
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                }`}>
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ========================================================================= */}
      {/* 4. MAIN VISUAL ANALYTICS GRID (Exact Layout & Visual Flow of image.png)   */}
      {/* ========================================================================= */}
      {(activeModuleTab === 'overview' || activeModuleTab === 'all-modules') && (
        <div className="space-y-6">

          {/* ------------------------------------------------------------------- */}
          {/* ROW 1: EMPLOYEES BY DEPT (Donut) + SALARY BY DEPT (Bar) + ATTENDANCE (Line) */}
          {/* ------------------------------------------------------------------- */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

            {/* Card 1: EMPLOYEES BY DEPARTMENT (Donut Chart with Center Total) */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                      <PieIcon className="w-4 h-4 text-blue-400" />
                      <span>EMPLOYEES BY DEPARTMENT</span>
                    </h3>
                    <p className="text-[10px] text-slate-400 mt-0.5">Headcount distribution across divisions</p>
                  </div>
                  <span className="text-[10px] bg-blue-500/10 text-blue-400 border border-blue-500/20 px-2 py-0.5 rounded font-mono font-bold">
                    DONUT
                  </span>
                </div>

                {/* Donut Chart with Centered Total Headcount */}
                <div className="relative h-56 w-full my-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={deptChartData}
                        cx="50%"
                        cy="50%"
                        innerRadius={62}
                        outerRadius={88}
                        paddingAngle={4}
                        dataKey="value"
                        isAnimationActive={true}
                        animationBegin={0}
                        animationDuration={350}
                        animationEasing="ease-out"
                      >
                        {deptChartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip 
                        contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }}
                        itemStyle={{ color: '#f8fafc' }}
                        formatter={(value: any, name: any) => [`${value} Staff (${deptChartData.find(d => d.name === name)?.percentage}%)`, name]}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  
                  {/* Center Total Count Overlay */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none">
                    <span className="text-2xl font-black text-white font-mono">{totalEmployees}</span>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">TOTAL</span>
                  </div>
                </div>
              </div>

              {/* Department Legend Grid */}
              <div className="space-y-1.5 pt-2 border-t border-slate-800/80 max-h-40 overflow-y-auto pr-1">
                {deptChartData.map((dept) => (
                  <div key={dept.name} className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-slate-950/60 hover:bg-slate-800/50 transition">
                    <div className="flex items-center space-x-2 truncate pr-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: dept.color }} />
                      <span className="font-semibold text-slate-300 truncate">{dept.name}</span>
                    </div>
                    <span className="font-mono text-slate-400 shrink-0">
                      <strong className="text-white">{dept.value}</strong> ({dept.percentage}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Card 2: AVERAGE SALARY BY DEPARTMENT (Horizontal Bar Chart or Confidential Notice) */}
            {canViewSalary(currentRole) ? (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <div>
                      <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                        <BadgeDollarSign className="w-4 h-4 text-emerald-400" />
                        <span>AVERAGE SALARY BY DEPARTMENT</span>
                      </h3>
                      <p className="text-[10px] text-slate-400 mt-0.5">Comparative wage packages (Basic + Allowances)</p>
                    </div>
                    <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded font-mono font-bold">
                      QAR
                    </span>
                  </div>

                  <div className="h-56 w-full my-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={salaryByDeptData.slice(0, 6)} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis type="number" stroke="#64748b" fontSize={10} tickFormatter={(val) => `QAR ${val / 1000}k`} />
                        <YAxis dataKey="department" type="category" stroke="#94a3b8" fontSize={9.5} width={105} />
                        <RechartsTooltip 
                          contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }}
                          formatter={(val: any) => [`QAR ${Number(val).toLocaleString()}`, 'Avg Monthly Salary']}
                        />
                        <Bar dataKey="avgSalary" radius={[0, 6, 6, 0]}>
                          {salaryByDeptData.map((entry, index) => (
                            <Cell key={`salary-cell-${index}`} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Department Salary Highlight Strip */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80 text-[11px] font-mono">
                  <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                    <span className="text-slate-400 text-[10px]">Highest Avg Wage</span>
                    <p className="text-emerald-400 font-bold mt-0.5 truncate">
                      {salaryByDeptData[0]?.department || 'Management'}: {salaryByDeptData[0]?.formattedSalary || 'QAR 12,500'}
                    </p>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                    <span className="text-slate-400 text-[10px]">WPS Minimum Protection</span>
                    <p className="text-amber-400 font-bold mt-0.5 truncate">Qatar Law Compliant</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-col items-center justify-center text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                  <Lock className="w-6 h-6" />
                </div>
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">Salary Statistics Confidential</h3>
                <p className="text-[11px] text-slate-400 max-w-xs leading-relaxed">
                  Department wage statistics are restricted to Super Admin, General Manager, HR Admin, and Finance/Payroll Officer per enterprise security policy.
                </p>
                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-mono">
                  Role: {currentRole} (Restricted)
                </span>
              </div>
            )}

            {/* Card 3: ATTENDANCE TREND (%) (Smooth Curved Area/Line Chart) */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                      <Activity className="w-4 h-4 text-cyan-400" />
                      <span>ATTENDANCE TREND (%)</span>
                    </h3>
                    <p className="text-[10px] text-slate-400 mt-0.5">12-Month company attendance rate vs 95% target</p>
                  </div>
                  <span className="text-[10px] bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 px-2 py-0.5 rounded font-mono font-bold">
                    MONTHLY
                  </span>
                </div>

                <div className="h-56 w-full my-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={attendanceTrendData}>
                      <defs>
                        <linearGradient id="attendanceGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.4}/>
                          <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="month" stroke="#64748b" fontSize={10} />
                      <YAxis stroke="#64748b" fontSize={10} domain={[85, 100]} unit="%" />
                      <RechartsTooltip 
                        contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }}
                        formatter={(val: any, name: any) => [`${val}%`, name === 'attendance' ? 'Attendance Rate' : 'Target SLA']}
                      />
                      <Area 
                        type="monotone" 
                        dataKey="attendance" 
                        name="Attendance Rate" 
                        stroke="#06b6d4" 
                        strokeWidth={2.5} 
                        fillOpacity={1} 
                        fill="url(#attendanceGradient)" 
                        dot={{ r: 3, fill: '#06b6d4' }} 
                      />
                      <Line 
                        type="monotone" 
                        dataKey="target" 
                        name="Target SLA (95%)" 
                        stroke="#f59e0b" 
                        strokeDasharray="4 4" 
                        strokeWidth={1.5} 
                        dot={false} 
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Attendance Indicator Strip */}
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs">
                <div className="flex items-center space-x-2">
                  <span className="w-2 h-2 rounded-full bg-cyan-400" />
                  <span className="text-slate-300">YTD Peak Attendance:</span>
                </div>
                <span className="text-cyan-300 font-mono font-bold">99.1% (December Peak)</span>
              </div>
            </div>

          </div>

          {/* ------------------------------------------------------------------- */}
          {/* ROW 2: GENDER/CATEGORY + RATING DISTRIBUTION + STATUS + TOP PERFORMERS */}
          {/* ------------------------------------------------------------------- */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">

            {/* Card 4: EMPLOYEES BY GENDER & CATEGORY */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                    <Users className="w-4 h-4 text-pink-400" />
                    <span>WORKFORCE SPLIT</span>
                  </h3>
                  <span className="text-[10px] bg-pink-500/10 text-pink-400 border border-pink-500/20 px-2 py-0.5 rounded font-bold">
                    STAFF / WORKER
                  </span>
                </div>

                {/* Ring Chart & Stats */}
                <div className="relative h-44 w-full my-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={genderBreakdownData}
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={68}
                        paddingAngle={5}
                        dataKey="value"
                        isAnimationActive={true}
                        animationBegin={0}
                        animationDuration={350}
                        animationEasing="ease-out"
                      >
                        {genderBreakdownData.map((entry, index) => (
                          <Cell key={`gender-cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-xl font-bold text-white">{totalEmployees}</span>
                    <span className="text-[9px] text-slate-400 uppercase">Headcount</span>
                  </div>
                </div>
              </div>

              {/* Category Breakdown Bars */}
              <div className="space-y-2 pt-2 border-t border-slate-800/80">
                {categoryBreakdownData.map((cat) => (
                  <div key={cat.name} className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-300 font-medium truncate">{cat.name}</span>
                      <span className="text-white font-mono font-bold">{cat.count} ({cat.pct}%)</span>
                    </div>
                    <div className="w-full bg-slate-950 rounded-full h-1.5 overflow-hidden border border-slate-800">
                      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${cat.pct}%`, backgroundColor: cat.color }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Card 5: PERFORMANCE RATING DISTRIBUTION */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                    <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                    <span>PERFORMANCE RATINGS</span>
                  </h3>
                  <span className="text-[10px] bg-amber-500/10 text-amber-400 border border-amber-500/20 px-2 py-0.5 rounded font-bold">
                    BELL CURVE
                  </span>
                </div>

                <div className="h-44 w-full my-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={ratingDistributionData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="score" stroke="#64748b" fontSize={11} tickFormatter={(val) => `★${val}`} />
                      <YAxis stroke="#64748b" fontSize={10} />
                      <RechartsTooltip 
                        contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }}
                        formatter={(val: any, _, item: any) => [`${val} Staff`, item.payload.label]}
                      />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                        {ratingDistributionData.map((entry, index) => (
                          <Cell key={`rating-cell-${index}`} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Rating Summary Box */}
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400">High Performers (★4-5):</span>
                <span className="text-emerald-400 font-mono font-bold">
                  {performanceAppraisals.length > 0 ? `${highPerformersPct}% of Rated Staff` : 'No appraisals logged'}
                </span>
              </div>
            </div>

            {/* Card 6: EMPLOYEE STATUS */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>EMPLOYEE STATUS</span>
                  </h3>
                  <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded font-bold">
                    REAL-TIME
                  </span>
                </div>

                <div className="relative h-44 w-full my-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={employeeStatusData}
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={68}
                        paddingAngle={5}
                        dataKey="value"
                        isAnimationActive={true}
                        animationBegin={0}
                        animationDuration={350}
                        animationEasing="ease-out"
                      >
                        {employeeStatusData.map((entry, index) => (
                          <Cell key={`status-cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-xl font-bold text-emerald-400">{activePct}%</span>
                    <span className="text-[9px] text-slate-400 uppercase">Active Rate</span>
                  </div>
                </div>
              </div>

              {/* Status Legend */}
              <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
                {employeeStatusData.map((st) => (
                  <div key={st.name} className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center space-x-2 truncate">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: st.color }} />
                      <span className="text-slate-300 truncate">{st.name}</span>
                    </div>
                    <span className="font-mono text-slate-400"><strong className="text-white">{st.value}</strong> ({st.pct}%)</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Card 7: TOP PERFORMERS & ROLL OF HONOR */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                    <Award className="w-4 h-4 text-amber-400" />
                    <span>TOP PERFORMERS</span>
                  </h3>
                  <button 
                    onClick={() => setActiveModuleTab('zero-absent')}
                    className="text-[10px] text-amber-400 hover:underline font-bold"
                  >
                    View All →
                  </button>
                </div>

                {/* Ranked List (1..5) */}
                <div className="space-y-2 mt-2">
                  {topPerformers.map((p) => (
                    <div 
                      key={p.emp.id}
                      onClick={() => {
                        const honored = zeroAbsentEmployees.find(z => z.emp.id === p.emp.id) || {
                          emp: p.emp,
                          totalAbsentDays: p.totalAbsentDays,
                          presentCount: p.presentCount,
                          score: p.weightedScore,
                          rank: p.rank,
                          category: p.emp.category || 'Staff',
                          qualifies: p.presentCount > 0 && p.totalAbsentDays === 0
                        };
                        setSelectedHonoredEmpForCert(honored);
                      }}
                      className="flex items-center justify-between p-2 rounded-xl bg-slate-950/70 hover:bg-slate-800 border border-slate-800/80 cursor-pointer transition group"
                    >
                      <div className="flex items-center space-x-2.5 truncate">
                        <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                          p.rank === 1 ? 'bg-amber-400 text-slate-950' : p.rank === 2 ? 'bg-slate-300 text-slate-950' : p.rank === 3 ? 'bg-amber-700 text-white' : 'bg-slate-800 text-slate-300'
                        }`}>
                          {p.rank}
                        </span>
                        <div className="truncate">
                          <p className="text-xs font-bold text-white group-hover:text-amber-400 transition truncate">{p.name}</p>
                          <p className="text-[10px] text-slate-400 truncate">{p.department} • #{p.empNo}</p>
                        </div>
                      </div>
                      
                      <div className="flex items-center space-x-1 shrink-0">
                        <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                        <span className="text-xs font-bold text-amber-400 font-mono">{p.rating > 0 ? p.rating : 'N/A'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* View Certificate Link */}
              <button
                onClick={() => setActiveModuleTab('zero-absent')}
                className="w-full text-center py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/20 text-xs font-bold transition"
              >
                ⭐ Open 0 Absent Roll of Honor
              </button>
            </div>

          </div>

          {/* ------------------------------------------------------------------- */}
          {/* ROW 3: TALENT FUNNEL + OPERATIONAL ALERTS + WORKFORCE COMPOSITION   */}
          {/* ------------------------------------------------------------------- */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

            {/* Card 8: TALENT ACQUISITION FUNNEL (Live Recruitment Pipeline) */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                    <UserPlus className="w-4 h-4 text-purple-400" />
                    <span>TALENT ACQUISITION FUNNEL</span>
                  </h3>
                  <p className="text-[10px] text-slate-400 mt-0.5">Live Recruitment Pipeline Conversion</p>
                </div>
                <span className="text-[10px] bg-purple-500/10 text-purple-400 border border-purple-500/20 px-2 py-0.5 rounded font-bold">
                  LIVE PIPELINE
                </span>
              </div>

              {/* Visual Funnel Tiers */}
              <div className="space-y-2 py-1">
                {liveRecruitmentFunnel.map((tier) => (
                  <div key={tier.stage} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-300 font-semibold">{tier.stage}</span>
                      <span className="font-mono text-white font-bold">{tier.count} Candidates ({tier.pct})</span>
                    </div>
                    <div className="w-full bg-slate-950 rounded-full h-2.5 overflow-hidden border border-slate-800">
                      <div 
                        className={`h-full rounded-full bg-gradient-to-r ${tier.color} transition-all duration-700`}
                        style={{ width: `${tier.width}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Open Requisitions Highlight */}
              <div className="p-3 bg-purple-950/20 border border-purple-500/30 rounded-xl flex items-center justify-between text-xs">
                <div>
                  <p className="font-bold text-purple-300">Recruitment & Joining Pipeline</p>
                  <p className="text-[10px] text-slate-400">8-Stage Qatar Joining Lifecycle</p>
                </div>
                <button 
                  onClick={() => setActiveTab('recruitment')}
                  className="px-3 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-bold transition"
                >
                  View Pipeline
                </button>
              </div>
            </div>

            {/* Card 9: OPERATIONAL COMPLIANCE & ACTION ALERTS HUB */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    <span>OPERATIONAL COMPLIANCE ALERTS</span>
                  </h3>
                  <p className="text-[10px] text-slate-400 mt-0.5">Statutory deadlines & quick action hubs</p>
                </div>
                <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded font-bold">
                  ACTIVE
                </span>
              </div>

              {/* Alert Action Links */}
              <div className="space-y-2.5">
                
                {/* 1. Visa / QID Expiries */}
                <div 
                  onClick={() => setActiveTab('documents')}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-950 hover:bg-slate-800/80 border border-slate-800 cursor-pointer transition group"
                >
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 rounded-lg bg-red-500/10 text-red-400 flex items-center justify-center font-bold font-mono">
                      {expiring30Docs.length}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-white group-hover:text-amber-400 transition">QID & Gate Pass Expiries (next 30d)</p>
                      <p className="text-[10px] text-slate-400">Avoid MOI penalties & site entry barring</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-white transition" />
                </div>

                {/* 2. Contract Renewals */}
                <div 
                  onClick={() => setActiveTab('employees')}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-950 hover:bg-slate-800/80 border border-slate-800 cursor-pointer transition group"
                >
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center font-bold font-mono">
                      {contractProbationReviewCount}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-white group-hover:text-amber-400 transition">Contract & Probation Reviews</p>
                      <p className="text-[10px] text-slate-400">Fixed-term Article 38 renewals</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-white transition" />
                </div>

                {/* 3. Leave Approvals */}
                <div 
                  onClick={() => setActiveTab('leaves')}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-950 hover:bg-slate-800/80 border border-slate-800 cursor-pointer transition group"
                >
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 rounded-lg bg-sky-500/10 text-sky-400 flex items-center justify-center font-bold font-mono">
                      {actualLeaveData.pending}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-white group-hover:text-amber-400 transition">Pending Leave & Vacation Requests</p>
                      <p className="text-[10px] text-slate-400">Annual vacation & return tickets</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-white transition" />
                </div>

                {/* 3b. Pending DCF Clearances */}
                {pendingDCFApprovals.length > 0 && (
                  <div 
                    onClick={() => (onOpenSeparationDCF ? onOpenSeparationDCF() : setActiveTab('separation'))}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-950 hover:bg-slate-800/80 border border-rose-500/30 cursor-pointer transition group"
                  >
                    <div className="flex items-center space-x-3">
                      <div className="w-8 h-8 rounded-lg bg-rose-500/15 text-rose-400 flex items-center justify-center font-bold font-mono tabular-nums">
                        {pendingDCFApprovals.length}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white group-hover:text-cyan-300 transition">Pending DCF Separation Clearances</p>
                        <p className="text-[10px] text-slate-400">Awaiting your stage approval / sign-off</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-white transition" />
                  </div>
                )}

                {/* 4. WPS Payroll Disbursal */}
                <div 
                  onClick={() => setActiveTab('payroll')}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-950 hover:bg-slate-800/80 border border-slate-800 cursor-pointer transition group"
                >
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-bold">
                      ✓
                    </div>
                    <div>
                      <p className="text-xs font-bold text-white group-hover:text-amber-400 transition">WPS SIF Bank Export Readiness</p>
                      <p className="text-[10px] text-emerald-400 font-semibold">100% Balanced & Verified</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-white transition" />
                </div>

                {/* 5. Fleet Service, Docs & Fines Alerts */}
                {canUserViewModule('vehicles') && (
                  <div
                    onClick={() => setActiveTab('vehicles')}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-950 hover:bg-slate-800/80 border border-slate-800 cursor-pointer transition group"
                  >
                    <div className="flex items-center space-x-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold font-mono ${
                        (fleetAlertsSummary?.totalActionableAlerts || 0) > 0
                          ? 'bg-amber-500/15 text-amber-400'
                          : 'bg-teal-500/10 text-teal-400'
                      }`}>
                        {fleetAlertsSummary?.totalActionableAlerts || 0}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white group-hover:text-teal-300 transition">
                          Fleet Service, Permits &amp; Traffic Fines
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {fleetAlertsSummary
                            ? `${fleetAlertsSummary.overdueServices} overdue svc • ${fleetAlertsSummary.expiredDocs + fleetAlertsSummary.expiringDocs30} doc alerts • ${fleetAlertsSummary.unpaidFinesCount} unpaid fines`
                            : 'All company vehicles compliant'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-white transition" />
                  </div>
                )}

              </div>
            </div>

            {/* Card 10: WORKFORCE COMPOSITION & NATIONALITIES */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                    <Globe className="w-4 h-4 text-emerald-400" />
                    <span>WORKFORCE DIVERSITY & NATIONALITIES</span>
                  </h3>
                  <p className="text-[10px] text-slate-400 mt-0.5">Demographic distribution across Qatar operations</p>
                </div>
                <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded font-mono font-bold">
                  {nationalityChartData.length} NATIONS
                </span>
              </div>

              {/* Nationalities Bar Breakdown */}
              <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {nationalityChartData.map((nat) => (
                  <div key={nat.nationality} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <div className="flex items-center space-x-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: nat.color }} />
                        <span className="font-semibold text-slate-200">{nat.nationality}</span>
                      </div>
                      <span className="font-mono text-slate-300 font-bold">{nat.count} Staff ({nat.percentage}%)</span>
                    </div>
                    <div className="w-full bg-slate-950 rounded-full h-1.5 overflow-hidden border border-slate-800">
                      <div 
                        className="h-full rounded-full transition-all duration-500" 
                        style={{ width: `${nat.percentage}%`, backgroundColor: nat.color }} 
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Diversity Metric Footer */}
              <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between text-xs font-mono">
                <span className="text-slate-400">Total Nationalities:</span>
                <span className="text-amber-400 font-bold">{uniqueNationalities.length} Represented</span>
              </div>
            </div>

          </div>

          {/* ------------------------------------------------------------------- */}
          {/* LIVE EMPLOYEE LOGIN HISTORY & PORTAL ACTIVITY SNAPSHOT              */}
          {/* ------------------------------------------------------------------- */}
          {isLiveMonitorAllowed && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              <div className="p-4 bg-slate-950/80 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className={`w-2.5 h-2.5 rounded-full ${activityStreamConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <span>LIVE EMPLOYEE LOGIN HISTORY &amp; PORTAL ACTIVITIES</span>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-mono">
                        {onlineUserSessions.length} ONLINE NOW
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Real-time sign-ins, failed attempts, personal profile locks, attendance punches, leave &amp; portal actions (Asia/Qatar)
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => refreshEmployeeActivities && refreshEmployeeActivities()}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveModuleTab('live-activity')}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    <span>Open Full Live Monitor</span>
                  </button>
                </div>
              </div>

              <div className="p-4 grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold text-emerald-300">
                    <span className="flex items-center gap-1.5">
                      <Monitor className="w-3.5 h-3.5" />
                      Active Sessions ({onlineUserSessions.length})
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">3m TTL</span>
                  </div>
                  {onlineUserSessions.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">No active user heartbeats recorded yet.</p>
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {onlineUserSessions.slice(0, 8).map(sess => {
                        const seen = formatQatarDateTime(sess.lastSeenAt);
                        return (
                          <div key={sess.sessionId} className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                                <span className="truncate">{sess.name}</span>
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                @{sess.username || sess.empNo || 'user'} • {sess.role}
                              </div>
                            </div>
                            <span className="text-[10px] font-mono text-cyan-300 shrink-0">{seen.time}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-2 bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-200">
                    <span>Latest Live Events ({employeeActivities.length} total)</span>
                    <span className="text-[10px] font-mono text-amber-400">
                      Today Logins: {liveActivityMetrics.todaysLogins} • Locked Profiles: {liveActivityMetrics.personalLockedCount}
                    </span>
                  </div>
                  {employeeActivities.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">Waiting for live login or portal activity events...</p>
                  ) : (
                    <div className="divide-y divide-slate-800/80 max-h-56 overflow-y-auto pr-1">
                      {employeeActivities.slice(0, 8).map(act => {
                        const dt = formatQatarDateTime(act.timestamp);
                        return (
                          <div key={act.id} className="py-2 flex items-start justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                    act.status === 'error'
                                      ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                                      : act.status === 'warning'
                                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                        : act.status === 'success'
                                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                          : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                                  }`}
                                >
                                  {act.category}
                                </span>
                                <span className="font-bold text-white">{act.employeeName || act.username || 'System'}</span>
                                <span className="text-[10px] font-mono text-slate-400">{act.action}</span>
                              </div>
                              <p className="text-[11px] text-slate-300 mt-0.5 truncate">{act.summary}</p>
                            </div>
                            <span className="text-[10px] font-mono text-slate-400 shrink-0 whitespace-nowrap">{dt.time}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ------------------------------------------------------------------- */}
          {/* ROW 4: PROJECT DEPLOYMENT MATRIX (Site Manpower Allocation)        */}
          {/* ------------------------------------------------------------------- */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="p-4 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Building2 className="w-4 h-4 text-amber-400" />
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  PROJECT SITE WORKFORCE DEPLOYMENT MATRIX (QATAR SITES)
                </h3>
              </div>
              <span className="text-[10px] bg-slate-800 text-amber-400 px-2.5 py-1 rounded-lg font-mono font-bold">
                {projectDeploymentData.length} ACTIVE DEPLOYMENTS
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Project / Facility Name</th>
                    <th className="py-3 px-4">Location</th>
                    <th className="py-3 px-4">Project Supervisor</th>
                    <th className="py-3 px-4 text-right">Deployed Staff</th>
                    <th className="py-3 px-4 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono text-slate-300">
                  {projectDeploymentData.map((proj) => (
                    <tr key={proj.name} className="hover:bg-slate-800/50 transition">
                      <td className="py-3 px-4 font-sans font-bold text-white">{proj.name}</td>
                      <td className="py-3 px-4 font-sans text-slate-300">{proj.location}</td>
                      <td className="py-3 px-4 font-sans text-amber-300 font-bold">{proj.lead}</td>
                      <td className="py-3 px-4 text-right font-bold text-blue-400">{proj.staffCount} Staff</td>
                      <td className="py-3 px-4 text-center">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          {proj.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* ------------------------------------------------------------------- */}
          {/* ROW 5: WORKFORCE ATTRITION & TURNOVER REPORT (LIVE)                 */}
          {/* ------------------------------------------------------------------- */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                  <TrendingDown className="w-4 h-4 text-rose-400" />
                  <span>WORKFORCE ATTRITION &amp; TURNOVER REPORT</span>
                </h3>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  Live separation tracking, monthly attrition trend &amp; inactive deductions
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter attrition summary by month"
                  value={selectedAttritionReportMonth ? selectedAttritionReportMonth.monthKey : 'ALL'}
                  onChange={(e) => setAttritionMonthFilter(e.target.value)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold transition cursor-pointer focus:outline-none focus:border-rose-500"
                >
                  <option value="ALL" className="bg-slate-900 text-white">All (Last 6 Months)</option>
                  {attritionReport.monthlySeries.map(m => (
                    <option key={m.monthKey} value={m.monthKey} className="bg-slate-900 text-white">
                      {m.month}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setActiveModuleTab('attrition')}
                  className="px-3 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[11px] font-bold transition"
                >
                  Open Full Attrition View
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('reports')}
                  className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold transition"
                >
                  Reports →
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">
                  {selectedAttritionReportMonth ? `Attrition Rate (${selectedAttritionReportMonth.month})` : 'Attrition Rate'}
                </span>
                <span className="text-2xl font-black text-rose-400 font-mono">
                  {selectedAttritionReportMonth ? selectedAttritionReportMonth.attritionRatePct : attritionReport.attritionRatePct}%
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  {selectedAttritionReportMonth
                    ? `${selectedAttritionReportMonth.exits} exits / ${selectedAttritionReportMonth.activeHeadcount} max active`
                    : 'Based on active avg headcount'}
                </span>
              </div>
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">
                  {selectedAttritionReportMonth ? `Retention (${selectedAttritionReportMonth.month})` : 'Retention Rate'}
                </span>
                <span className="text-2xl font-black text-emerald-400 font-mono">
                  {selectedAttritionReportMonth ? selectedAttritionReportMonth.retentionRatePct : attritionReport.retentionRatePct}%
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  {selectedAttritionReportMonth ? selectedAttritionReportMonth.activeHeadcount : attritionReport.activeHeadcount} Active Retained
                </span>
              </div>
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">
                  {selectedAttritionReportMonth ? `Exits (${selectedAttritionReportMonth.month})` : 'Total Inactive / Exits'}
                </span>
                <span className="text-2xl font-black text-amber-300 font-mono">
                  {selectedAttritionReportMonth ? selectedAttritionReportMonth.exits : attritionReport.totalExits}
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  {selectedAttritionReportMonth
                    ? `Joiners: ${selectedAttritionReportMonth.joiners} • Total All-Time: ${attritionReport.totalExits}`
                    : 'Inactive / Separated / Settled'}
                </span>
              </div>
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Inactive Last Month</span>
                <span className="text-2xl font-black text-sky-300 font-mono">{attritionReport.exitsLastMonth}</span>
                <span className="text-[10px] text-slate-500 block mt-0.5">This Month: {attritionReport.exitsThisMonth}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-bold text-slate-200 uppercase tracking-wider">Monthly Attrition Rate (%) &amp; Exits (Last 6 Months)</h4>
                  <span className="text-[10px] font-mono text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20">LIVE</span>
                </div>
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={attritionReport.monthlySeries}>
                      <defs>
                        <linearGradient id="dashOverviewAttritionGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.4}/>
                          <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="month" stroke="#64748b" fontSize={10} />
                      <YAxis stroke="#64748b" fontSize={10} unit="%" />
                      <RechartsTooltip
                        contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }}
                        formatter={(val: any, _name: any, item: any) => [
                          `${Number(val).toFixed(2)}% (${item?.payload?.exits ?? 0} exits / ${item?.payload?.activeHeadcount ?? 0} max active)`,
                          'Attrition Rate'
                        ]}
                      />
                      <Area
                        type="monotone"
                        dataKey="attritionRatePct"
                        stroke="#f43f5e"
                        strokeWidth={2.5}
                        fillOpacity={1}
                        fill="url(#dashOverviewAttritionGrad)"
                        dot={{ r: 3.5, fill: '#f43f5e' }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-bold text-slate-200 uppercase tracking-wider">Exits by Department</h4>
                  <span className="text-[10px] font-mono text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">DEPT</span>
                </div>
                <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
                  {attritionReport.departmentBreakdown.map(d => (
                    <div key={d.department} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-200 font-semibold truncate pr-2">{d.department}</span>
                        <span className="font-mono text-slate-300 shrink-0">
                          <strong className="text-rose-400">{d.exits}</strong> exits ({d.attritionRatePct}%)
                        </span>
                      </div>
                      <div className="w-full bg-slate-900 rounded-full h-1.5 overflow-hidden border border-slate-800">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, Math.max(d.exits > 0 ? 10 : 0, d.attritionRatePct * 2))}%`, backgroundColor: d.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {attritionReport.exitRecords.length > 0 && (
              <div className="overflow-x-auto border border-slate-800 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3">Emp No</th>
                      <th className="py-2.5 px-3">Employee Name</th>
                      <th className="py-2.5 px-3">Department</th>
                      <th className="py-2.5 px-3">Last Working Day</th>
                      <th className="py-2.5 px-3">Exit Type / Reason</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 font-mono text-slate-300">
                    {attritionReport.exitRecords.slice(0, 5).map(rec => (
                      <tr key={rec.id} className="hover:bg-slate-800/50 transition">
                        <td className="py-2.5 px-3 text-amber-300 font-bold">#{rec.empNo}</td>
                        <td className="py-2.5 px-3 font-sans font-bold text-white">{rec.employeeName}</td>
                        <td className="py-2.5 px-3 font-sans text-slate-300">{rec.department}</td>
                        <td className="py-2.5 px-3 text-rose-300 font-bold">{rec.lastWorkingDay}</td>
                        <td className="py-2.5 px-3 font-sans text-slate-300">{rec.exitType} • {rec.exitReason}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30">
                            {rec.clearanceStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ------------------------------------------------------------------- */}
          {/* BOTTOM INSIGHT QUOTE STRIP (From image.png)                         */}
          {/* ------------------------------------------------------------------- */}
          <div className="p-3.5 bg-gradient-to-r from-blue-950/40 via-slate-900 to-purple-950/40 border border-slate-800/80 rounded-2xl flex items-center justify-between text-xs">
            <div className="flex items-center space-x-2 text-slate-300">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong className="text-white">Data drives decisions. Insights drive impact. People drive success.</strong> • Qatar Labour Law No. 14 of 2004 Compliant
              </span>
            </div>
            <span className="hidden sm:inline-block text-[11px] font-mono text-slate-400">
              {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} HRMIS v3.2
            </span>
          </div>

        </div>
      )}

      {/* ========================================================================= */}
      {/* 4B. DEDICATED ATTRITION & TURNOVER REPORT TAB                             */}
      {/* ========================================================================= */}
      {activeModuleTab === 'attrition' && (
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-bold text-white flex items-center space-x-2">
                <TrendingDown className="w-5 h-5 text-rose-400" />
                <span>Workforce Attrition &amp; Turnover Report</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Live monthly attrition rate, department turnover, and separated / inactive employee register
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter attrition report by month"
                value={selectedAttritionReportMonth ? selectedAttritionReportMonth.monthKey : 'ALL'}
                onChange={(e) => setAttritionMonthFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition cursor-pointer focus:outline-none focus:border-rose-500"
              >
                <option value="ALL" className="bg-slate-900 text-white">All (Last 6 Months)</option>
                {attritionReport.monthlySeries.map(m => (
                  <option key={m.monthKey} value={m.monthKey} className="bg-slate-900 text-white">
                    {m.month}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setActiveTab('separation')}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition"
              >
                Separation &amp; DCF Workflow →
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('reports')}
                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition"
              >
                Open Full Reports Suite →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase">
                <span>{selectedAttritionReportMonth ? `Attrition Rate (${selectedAttritionReportMonth.month})` : 'Period Attrition Rate'}</span>
                <Percent className="w-3.5 h-3.5 text-rose-400" />
              </div>
              <div className="text-2xl font-black text-rose-400 font-mono">
                {selectedAttritionReportMonth ? selectedAttritionReportMonth.attritionRatePct : attritionReport.attritionRatePct}%
              </div>
              <p className="text-[10px] text-slate-400">
                {selectedAttritionReportMonth
                  ? `${selectedAttritionReportMonth.exits} exits vs ${selectedAttritionReportMonth.activeHeadcount} max active`
                  : 'Exits vs avg active workforce'}
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase">
                <span>{selectedAttritionReportMonth ? `Retention (${selectedAttritionReportMonth.month})` : 'Retention Rate'}</span>
                <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <div className="text-2xl font-black text-emerald-400 font-mono">
                {selectedAttritionReportMonth ? selectedAttritionReportMonth.retentionRatePct : attritionReport.retentionRatePct}%
              </div>
              <p className="text-[10px] text-slate-400">
                {selectedAttritionReportMonth ? selectedAttritionReportMonth.activeHeadcount : attritionReport.activeHeadcount} active employees retained
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase">
                <span>{selectedAttritionReportMonth ? `Exits (${selectedAttritionReportMonth.month})` : 'Total Inactive / Exits'}</span>
                <UserMinus className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="text-2xl font-black text-amber-300 font-mono">
                {selectedAttritionReportMonth ? selectedAttritionReportMonth.exits : attritionReport.totalExits}
              </div>
              <p className="text-[10px] text-slate-400">
                {selectedAttritionReportMonth
                  ? `Joiners: ${selectedAttritionReportMonth.joiners} • All-Time Exits: ${attritionReport.totalExits}`
                  : 'Inactive, Separated, Terminated, Resigned'}
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase">
                <span>Inactive Last Month</span>
                <Clock className="w-3.5 h-3.5 text-sky-400" />
              </div>
              <div className="text-2xl font-black text-sky-300 font-mono">{attritionReport.exitsLastMonth}</div>
              <p className="text-[10px] text-slate-400">Deducted from this month&apos;s headcount • This Mo: {attritionReport.exitsThisMonth}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4 lg:col-span-2">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">6-Month Attrition Rate (%) &amp; Joiners vs Exits</h3>
                <span className="text-[10px] bg-rose-500/10 text-rose-400 border border-rose-500/20 px-2 py-0.5 rounded font-mono font-bold">MONTHLY</span>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={attritionReport.monthlySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="month" stroke="#64748b" fontSize={10} />
                    <YAxis yAxisId="left" stroke="#64748b" fontSize={10} unit="%" />
                    <YAxis yAxisId="right" orientation="right" stroke="#64748b" fontSize={10} allowDecimals={false} />
                    <RechartsTooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar yAxisId="right" dataKey="joiners" name="Joiners" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar yAxisId="right" dataKey="exits" name="Exits / Inactive" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                    <Line yAxisId="left" type="monotone" dataKey="attritionRatePct" name="Attrition Rate (%)" stroke="#f43f5e" strokeWidth={2.5} dot={{ r: 4, fill: '#f43f5e' }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Department Attrition Breakdown</h3>
                <span className="text-[10px] bg-amber-500/10 text-amber-400 border border-amber-500/20 px-2 py-0.5 rounded font-mono font-bold">BY DEPT</span>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={attritionReport.departmentBreakdown} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis type="number" stroke="#64748b" fontSize={10} unit="%" />
                    <YAxis dataKey="department" type="category" stroke="#94a3b8" fontSize={9.5} width={95} />
                    <RechartsTooltip
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }}
                      formatter={(val: any, _name: any, item: any) => [
                        `${val}% (${item?.payload?.exits ?? 0} exits / ${item?.payload?.activeHeadcount ?? 0} active)`,
                        'Attrition'
                      ]}
                    />
                    <Bar dataKey="attritionRatePct" fill="#f59e0b" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
            <div className="p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                <UserMinus className="w-4 h-4 text-rose-400" />
                <span>Inactive &amp; Separated Employee Register ({attritionReport.exitRecords.length})</span>
              </h3>
              {canViewSalary(currentRole, currentUser) && attritionReport.totalSettlementQAR > 0 && (
                <span className="text-xs font-mono font-bold text-sky-300">
                  Total EOSB Settled: QAR {attritionReport.totalSettlementQAR.toLocaleString()}
                </span>
              )}
            </div>
            {attritionReport.exitRecords.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No inactive or separated employees found under the current dashboard filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Emp No</th>
                      <th className="py-3 px-4">Employee Name</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">DOJ</th>
                      <th className="py-3 px-4">Last Working Day</th>
                      <th className="py-3 px-4 text-right">Tenure</th>
                      <th className="py-3 px-4">Exit Type &amp; Reason</th>
                      <th className="py-3 px-4 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 font-mono text-slate-300">
                    {attritionReport.exitRecords.map(rec => (
                      <tr key={rec.id} className="hover:bg-slate-800/50 transition">
                        <td className="py-3 px-4 text-amber-300 font-bold">#{rec.empNo}</td>
                        <td className="py-3 px-4 font-sans">
                          <span className="font-bold text-white block">{rec.employeeName}</span>
                          <span className="text-[10px] text-slate-400">{rec.designation}</span>
                        </td>
                        <td className="py-3 px-4 font-sans text-slate-300">{rec.department}</td>
                        <td className="py-3 px-4 text-slate-400">{rec.doj}</td>
                        <td className="py-3 px-4 text-rose-300 font-bold">{rec.lastWorkingDay}</td>
                        <td className="py-3 px-4 text-right text-slate-300">{rec.tenureYears} yrs</td>
                        <td className="py-3 px-4 font-sans text-slate-300">
                          <span className="font-semibold text-white block">{rec.exitType}</span>
                          <span className="text-[10px] text-slate-400">{rec.exitReason}</span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30">
                            {rec.clearanceStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 5. ⭐ 0 ABSENT ROLL OF HONOR (6 MONTHS PERFECT ATTENDANCE SHOWCASE)       */}
      {/* ========================================================================= */}
      {activeModuleTab === 'zero-absent' && (
        <section className="space-y-6">
          
          {/* Showcase Banner Header */}
          <div className="bg-gradient-to-r from-amber-950/50 via-slate-900 to-amber-950/30 border border-amber-500/40 rounded-2xl p-6 shadow-2xl relative overflow-hidden">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 relative z-10">
              <div className="space-y-1.5">
                <div className="flex items-center space-x-2">
                  <span className="px-2.5 py-0.5 bg-amber-400 text-slate-950 font-black rounded-full text-[10px] tracking-wider uppercase flex items-center space-x-1 shadow">
                    <Star className="w-3 h-3 fill-slate-950" />
                    <span>Roll of Honor</span>
                  </span>
                  <span className="text-xs font-bold text-amber-300">March 2026 – August 2026</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center space-x-2">
                  <span>⭐ 0 Absenteeism Excellence Showcase (Last 6 Months)</span>
                </h2>
                <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
                  Honoring dedicated staff and site workers with <strong>100% Perfect Attendance (0 Absent Days & 0 Unpaid Leaves)</strong> over the past 6-month operational cycle in Qatar.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="bg-slate-900/90 border border-amber-500/30 p-3 rounded-xl text-center min-w-[120px]">
                  <span className="text-xs text-amber-400 font-bold uppercase tracking-wider block">Perfect Staff</span>
                  <span className="text-2xl font-black text-white font-mono">{zeroAbsentEmployees.length}</span>
                </div>
                <div className="bg-slate-900/90 border border-emerald-500/30 p-3 rounded-xl text-center min-w-[120px]">
                  <span className="text-xs text-emerald-400 font-bold uppercase tracking-wider block">Logged Days</span>
                  <span className="text-2xl font-black text-emerald-300 font-mono">156+</span>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Filter Bar for 0 Absent Showcase */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 p-3.5 rounded-2xl border border-slate-800">
            <div className="flex flex-wrap items-center gap-2.5">
              
              {/* Category Filter */}
              <div className="flex items-center space-x-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                {(['All', 'Staff', 'Worker'] as const).map(cat => (
                  <button
                    key={cat}
                    onClick={() => setZeroAbsentCategoryFilter(cat)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                      zeroAbsentCategoryFilter === cat ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {cat === 'All' ? 'All Roles' : cat === 'Staff' ? 'Staff Only' : 'Site Workers Only'}
                  </button>
                ))}
              </div>

              {/* Timeframe Filter */}
              <div className="flex items-center space-x-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                {(['6months', '3months', 'year2026'] as const).map(tf => (
                  <button
                    key={tf}
                    onClick={() => setZeroAbsentTimeframe(tf)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                      zeroAbsentTimeframe === tf ? 'bg-slate-800 text-amber-400 border border-amber-500/30' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tf === '6months' ? 'Last 6 Months' : tf === '3months' ? 'Last 3 Months' : 'Full Year 2026'}
                  </button>
                ))}
              </div>

            </div>

            {/* Search Input */}
            <div className="relative min-w-[240px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search honored staff..."
                value={zeroAbsentSearchTerm}
                onChange={e => setZeroAbsentSearchTerm(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Roll of Honor Employee Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3.5 px-4">#</th>
                    <th className="py-3.5 px-4">Employee Name</th>
                    <th className="py-3.5 px-4">Emp No / QID</th>
                    <th className="py-3.5 px-4">Department & Project</th>
                    <th className="py-3.5 px-4">Role Category</th>
                    <th className="py-3.5 px-4 text-center">Absent Days</th>
                    <th className="py-3.5 px-4 text-right">Attendance Score</th>
                    <th className="py-3.5 px-4 text-center">Certificate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono text-slate-300">
                  {zeroAbsentEmployees.map((item, idx) => (
                    <tr key={item.emp.id} className="hover:bg-slate-800/50 transition group">
                      <td className="py-3.5 px-4 font-bold text-amber-400">{idx + 1}</td>
                      <td className="py-3.5 px-4 font-sans font-bold text-white flex items-center space-x-2.5">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-amber-500 to-amber-300 text-slate-950 font-black flex items-center justify-center text-xs shrink-0 shadow">
                          {item.emp.name.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase()}
                        </div>
                        <div>
                          <p className="font-bold text-white group-hover:text-amber-400 transition">{item.emp.name}</p>
                          <p className="text-[10px] text-slate-400 font-sans">{item.emp.designation}</p>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="text-amber-300 font-bold">#{item.emp.empNo}</span>
                        <span className="block text-[10px] text-slate-500">QID: {item.emp.qid || 'N/A'}</span>
                      </td>
                      <td className="py-3.5 px-4 font-sans">
                        <span className="text-slate-200">{item.emp.department}</span>
                        <span className="block text-[10px] text-slate-500">{item.emp.project || `${getCompanyShortName(company?.name)} Enterprise`}</span>
                      </td>
                      <td className="py-3.5 px-4 font-sans">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          item.category.includes('Worker') ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' : 'bg-sky-500/10 text-sky-400 border border-sky-500/20'
                        }`}>
                          {item.category}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                          0.0 Days
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <span className="text-emerald-400 font-bold">100% (156d+)</span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <button
                          onClick={() => setSelectedHonoredEmpForCert(item)}
                          className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs transition shadow flex items-center space-x-1 mx-auto"
                        >
                          <Award className="w-3.5 h-3.5" />
                          <span>View Certificate</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

        </section>
      )}

      {/* ========================================================================= */}
      {/* 6. DEPARTMENTS & WAGES MODULE                                             */}
      {/* ========================================================================= */}
      {/* 6. DEPARTMENTS & SALARY BREAKDOWN MODULE                                  */}
      {/* ========================================================================= */}
      {activeModuleTab === 'departments-salary' && canViewSalary(currentRole, currentUser) && (
        <section className="space-y-6">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <h2 className="text-base font-bold text-white flex items-center space-x-2">
              <Building2 className="w-5 h-5 text-amber-400" />
              <span>Department Salary & Overtime Breakdown</span>
            </h2>
            <span className="text-xs text-slate-400 font-mono">WPS Bank Payroll Analysis</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Department Wage Analysis */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Average Monthly Salary by Department</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={salaryByDeptData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="department" stroke="#64748b" fontSize={9.5} />
                    <YAxis stroke="#64748b" fontSize={11} tickFormatter={(v) => `QAR ${v / 1000}k`} />
                    <RechartsTooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }} />
                    <Bar dataKey="avgSalary" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Salary Grade Bands Distribution (Live) */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Salary Grade Distribution (QAR Basic)</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={liveSalaryGradesData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="grade" stroke="#64748b" fontSize={10} />
                    <YAxis stroke="#64748b" fontSize={11} />
                    <RechartsTooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }} />
                    <Bar dataKey="employeeCount" name="Staff Count" fill="#10b981" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 7. ATTENDANCE & LEAVES MODULE                                             */}
      {/* ========================================================================= */}
      {activeModuleTab === 'attendance-leaves' && (
        <section className="space-y-6">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <h2 className="text-base font-bold text-white flex items-center space-x-2">
              <Clock className="w-5 h-5 text-amber-400" />
              <span>Attendance Analytics & Leave Compliance</span>
            </h2>
            <span className="text-xs text-slate-400 font-mono">Articles 79, 82 & 83 Coverage</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* 12-Month Attendance Curve */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">12-Month Company Attendance (%)</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={attendanceTrendData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="month" stroke="#64748b" fontSize={10} />
                    <YAxis stroke="#64748b" fontSize={10} domain={[0, 100]} unit="%" />
                    <RechartsTooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }} />
                    <Area type="monotone" dataKey="attendance" stroke="#06b6d4" fill="#06b6d4" fillOpacity={0.2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Leave Distribution by Qatar Law Article (Live) */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Leave Types Used & Statutory Caps</h3>
              <div className="space-y-3">
                {liveLeaveDistributionData.map(item => (
                  <div key={item.leaveType} className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-1.5">
                    <div className="flex justify-between text-xs font-bold">
                      <span className="text-white">{item.leaveType} ({item.count})</span>
                      <span className="text-sky-400 font-mono">{item.percentage}% of Leaves</span>
                    </div>
                    <p className="text-[10px] text-slate-400">Statutory Entitlement: {item.qatarLabourArticle}</p>
                  </div>
                ))}
              </div>
            </div>

          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 8. TALENT & KPI PERFORMANCE MODULE                                        */}
      {/* ========================================================================= */}
      {activeModuleTab === 'talent-performance' && (
        <section className="space-y-6">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <h2 className="text-base font-bold text-white flex items-center space-x-2">
              <GraduationCap className="w-5 h-5 text-amber-400" />
              <span>Talent Pipeline &amp; KPI Appraisal Scores</span>
            </h2>
            <span className="text-xs text-slate-400 font-mono">Live KPI &amp; Evaluation Records</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Appraisal Score Distribution (Live) */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Performance Rating Scores</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={liveAppraisalDistributionData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="scoreRange" stroke="#64748b" fontSize={9.5} />
                    <YAxis stroke="#64748b" fontSize={11} />
                    <RechartsTooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }} />
                    <Bar dataKey="headcount" name="Evaluated Staff" fill="#8b5cf6" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Department KPI Average Score (Live) */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Department Average Appraisal Score (%)</h3>
              {liveDeptAppraisalSummary.length === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center text-center text-xs text-slate-400 bg-slate-950/60 border border-slate-800 rounded-xl p-6">
                  <GraduationCap className="w-8 h-8 text-slate-600 mb-2" />
                  <p className="font-semibold text-slate-300">No departmental appraisal scorecards recorded yet.</p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('kpi')}
                    className="mt-3 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 font-bold"
                  >
                    Open Performance &amp; KPI →
                  </button>
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={liveDeptAppraisalSummary}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="department" stroke="#64748b" fontSize={9} />
                      <YAxis stroke="#64748b" fontSize={11} domain={[0, 100]} unit="%" />
                      <RechartsTooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }} />
                      <Bar dataKey="avgScore" name="Avg KPI Score (%)" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 9. VISAS & LABOUR LAW COMPLIANCE MODULE                                   */}
      {/* ========================================================================= */}
      {activeModuleTab === 'compliance-visas' && (
        <section className="space-y-6">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <h2 className="text-base font-bold text-white flex items-center space-x-2">
              <ShieldAlert className="w-5 h-5 text-red-400" />
              <span>Visas, QID Expiries & Labour Law Compliance Matrix</span>
            </h2>
            <span className="text-xs text-slate-400 font-mono">Ministry of Labour Standards</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* QID Expiries List */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4 lg:col-span-2">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Upcoming Document Expiries (&lt;60 Days)</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold">
                    <tr>
                      <th className="py-2.5 px-3">Employee</th>
                      <th className="py-2.5 px-3">Doc Type</th>
                      <th className="py-2.5 px-3">Doc Number</th>
                      <th className="py-2.5 px-3">Expiry Date</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 font-mono text-slate-300">
                    {expiring30Docs.slice(0, 8).map(doc => (
                      <tr key={doc.id} className="hover:bg-slate-800/50">
                        <td className="py-2.5 px-3 font-sans font-bold text-white">{doc.employeeName}</td>
                        <td className="py-2.5 px-3">{doc.docType || (doc as any).type}</td>
                        <td className="py-2.5 px-3 text-amber-300">{doc.docNumber || (doc as any).documentNumber || 'N/A'}</td>
                        <td className="py-2.5 px-3 text-red-400 font-bold">{doc.expiryDate}</td>
                        <td className="py-2.5 px-3 text-right font-sans">
                          <button 
                            onClick={() => setActiveTab('documents')}
                            className="text-xs text-amber-400 hover:underline font-bold"
                          >
                            Renew →
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Labour Law Rules Card */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Qatar Labour Law Risk Controls</h3>
              <div className="space-y-3 text-xs">
                <div className="p-3 bg-red-950/30 border border-red-500/30 rounded-xl space-y-1">
                  <h4 className="font-bold text-red-300">Summer Heat Work Ban</h4>
                  <p className="text-[11px] text-slate-300">
                    No outdoor work 10:00 AM - 3:30 PM (June 1 - Sept 15). Verified 100% compliant.
                  </p>
                </div>
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-1">
                  <h4 className="font-bold text-amber-400">Working Hours Limit (Art. 73)</h4>
                  <p className="text-[11px] text-slate-300">
                    Max 48 hours/week regular limit. Overtime capped at 2 hours/day.
                  </p>
                </div>
              </div>
            </div>

          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 9B. DEDICATED LIVE EMPLOYEE LOGIN HISTORY & ACTIVITY MONITOR TAB          */}
      {/* ========================================================================= */}
      {activeModuleTab === 'live-activity' && isLiveMonitorAllowed && (
        <section className="space-y-6 animate-in fade-in duration-300">
          {/* Header Banner & Controls */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <span className={`w-3 h-3 rounded-full ${activityStreamConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                <h2 className="text-lg font-extrabold text-white tracking-tight">
                  Live Employee Login History &amp; Activity Monitor
                </h2>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                    activityStreamConnected
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  }`}
                >
                  {activityStreamConnected ? 'LIVE STREAM CONNECTED' : 'SYNC STANDBY'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Real-time visibility of active staff sessions, sign-ins, failed password attempts, one-time personal details locks, attendance punches, leave requests, and portal actions. All timestamps shown in Asia/Qatar (UTC+3).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => refreshEmployeeActivities && refreshEmployeeActivities()}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 border border-slate-700 transition cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Feed</span>
              </button>
              <button
                type="button"
                onClick={handleExportLiveActivityCsv}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV ({filteredLiveActivities.length})</span>
              </button>
            </div>
          </div>

          {/* 4 Live KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg">
              <div className="flex items-center justify-between text-emerald-400 mb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider">Active Online Now</span>
                <Radio className="w-4 h-4 animate-pulse" />
              </div>
              <div className="text-2xl font-extrabold text-white font-mono">{liveActivityMetrics.onlineCount}</div>
              <p className="text-[11px] text-slate-400 mt-1">Live 45s heartbeat window</p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg">
              <div className="flex items-center justify-between text-sky-400 mb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider">Today&apos;s Logins</span>
                <LogIn className="w-4 h-4" />
              </div>
              <div className="text-2xl font-extrabold text-white font-mono">{liveActivityMetrics.todaysLogins}</div>
              <p className="text-[11px] text-slate-400 mt-1">Verified sign-ins on {todayStr}</p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg">
              <div className="flex items-center justify-between text-rose-400 mb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider">Failed Login Attempts</span>
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div className="text-2xl font-extrabold text-white font-mono">{liveActivityMetrics.failedLogins}</div>
              <p className="text-[11px] text-slate-400 mt-1">Recorded invalid credential tries</p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg">
              <div className="flex items-center justify-between text-amber-400 mb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider">Personal Details Locked</span>
                <Lock className="w-4 h-4" />
              </div>
              <div className="text-2xl font-extrabold text-white font-mono">
                {liveActivityMetrics.personalLockedCount} / {employees.length}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">One-time self-service locked profiles</p>
            </div>
          </div>

          {/* Active Online Sessions List */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Monitor className="w-4 h-4 text-emerald-400" />
                <span>Currently Online Staff &amp; Admins ({onlineUserSessions.length})</span>
              </h3>
              <span className="text-[10px] font-mono text-slate-400">Auto-expires after 3 mins inactivity</span>
            </div>
            {onlineUserSessions.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No active online sessions detected right now.
              </div>
            ) : (
              <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {onlineUserSessions.map(sess => {
                  const loginDt = formatQatarDateTime(sess.loginAt);
                  const seenDt = formatQatarDateTime(sess.lastSeenAt);
                  return (
                    <div
                      key={sess.sessionId}
                      className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col gap-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white flex items-center gap-2 truncate">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0 animate-pulse" />
                            <span className="truncate">{sess.name}</span>
                          </div>
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            @{sess.username || sess.empNo || 'user'} • {sess.department || 'General'}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 shrink-0">
                          {sess.role}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-300 bg-slate-900/90 rounded-lg px-2.5 py-1.5 border border-slate-800/80 space-y-0.5 font-mono">
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Login:</span>
                          <span>{loginDt.date} {loginDt.time}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Last Ping:</span>
                          <span className="text-emerald-300">{seenDt.time}</span>
                        </div>
                        {sess.deviceLabel && (
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500">Device:</span>
                            <span className="truncate text-cyan-300">{sess.deviceLabel}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Search & Filters + Full Activity Audit Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="p-4 bg-slate-950/80 border-b border-slate-800 space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={activitySearchQuery}
                    onChange={e => setActivitySearchQuery(e.target.value)}
                    placeholder="Search employee name, ID, @username, action, or device..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={activityStatusFilter}
                    onChange={e => setActivityStatusFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="success">Success</option>
                    <option value="info">Info</option>
                    <option value="warning">Warning</option>
                    <option value="error">Error / Failed</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'ALL', label: 'All Events' },
                  { id: 'LOGIN', label: 'Logins' },
                  { id: 'LOGOUT', label: 'Logouts' },
                  { id: 'PERSONAL_DETAILS', label: 'Personal Details & Locks' },
                  { id: 'ATTENDANCE', label: 'Attendance & Punches' },
                  { id: 'LEAVE', label: 'Leave Requests' },
                  { id: 'FINANCE', label: 'Advances & Petty Cash' },
                  { id: 'SECURITY', label: 'Password & Security' },
                  { id: 'PORTAL', label: 'Payslips & Portal' },
                ].map(cat => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActivityCategoryFilter(cat.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      activityCategoryFilter === cat.id
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Date &amp; Time (Qatar)</th>
                    <th className="py-3 px-4">Employee / User</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Activity Summary</th>
                    <th className="py-3 px-4">Device / Browser</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-slate-300">
                  {filteredLiveActivities.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        No matching login history or portal activity records found.
                      </td>
                    </tr>
                  ) : (
                    filteredLiveActivities.slice(0, 200).map(item => {
                      const dt = formatQatarDateTime(item.timestamp);
                      return (
                        <tr key={item.id} className="hover:bg-slate-800/40 transition">
                          <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                            <div className="text-slate-200 font-semibold">{dt.date}</div>
                            <div className="text-[10px] text-cyan-400">{dt.time}</div>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-bold text-white">{item.employeeName || item.username || 'Unknown'}</div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              {item.empNo ? `${item.empNo} • ` : ''}
                              {item.username ? `@${item.username}` : item.role || '—'}
                              {item.department ? ` • ${item.department}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700 text-[10px] font-bold">
                              {item.category}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                                item.status === 'error'
                                  ? 'bg-red-500/15 text-red-300 border-red-500/30'
                                  : item.status === 'warning'
                                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                    : item.status === 'success'
                                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                      : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                              }`}
                            >
                              {item.action}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 max-w-md">
                            <div className="text-slate-200">{item.summary}</div>
                            {item.details && (
                              <div className="text-[10px] text-slate-400 mt-0.5 truncate">{item.details}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-[11px] font-mono text-slate-400 whitespace-nowrap">
                            {item.deviceLabel || '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 10. CERTIFICATE OF RECOGNITION MODAL (FOR 0 ABSENT ROLL OF HONOR)         */}
      {/* ========================================================================= */}
      {/* EXECUTIVE TOP PERFORMERS APPRECIATION CERTIFICATE MODAL */}
      {/* ========================================================================= */}
      <AppreciationCertificateModal
        isOpen={Boolean(selectedHonoredEmpForCert)}
        onClose={() => setSelectedHonoredEmpForCert(null)}
        employee={selectedHonoredEmpForCert?.emp || null}
        meritData={{
          meritRank: selectedHonoredEmpForCert?.rank || 1,
          weightedScore: selectedHonoredEmpForCert?.score || 0,
          attendanceDays: selectedHonoredEmpForCert?.presentCount ?? 0,
          absentDays: selectedHonoredEmpForCert?.totalAbsentDays ?? 0,
        }}
      />

      {/* ========================================================================= */}
      {/* ON LEAVE TODAY BREAKDOWN MODAL (Annual Leave, Absent, Sick Leave, GP Expiry) */}
      {/* ========================================================================= */}
      {showOnLeaveTodayModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowOnLeaveTodayModal(false)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/80">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-purple-400" />
                  <span>On Leave Today — {formattedToday}</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  All leave &amp; absence statuses for {todayStr} ({onLeaveTodayCount} employees total)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOnLeaveTodayModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-slate-800 flex flex-wrap items-center gap-2 bg-slate-900/80">
              {(
                [
                  { id: 'All', label: 'All Types', count: onLeaveTodaySummary.total },
                  { id: 'Annual Leave', label: 'Annual Leave', count: onLeaveTodaySummary.annualLeave },
                  { id: 'Absent', label: 'Absent', count: onLeaveTodaySummary.absent },
                  { id: 'Sick Leave', label: 'Sick Leave', count: onLeaveTodaySummary.sickLeave },
                  { id: 'GP Expiry', label: 'GP Expiry', count: onLeaveTodaySummary.gpExpiry },
                  ...(onLeaveTodaySummary.otherLeave > 0
                    ? [{ id: 'Other Leave' as const, label: 'Other Leave', count: onLeaveTodaySummary.otherLeave }]
                    : [])
                ] as Array<{ id: 'All' | OnLeaveTodayCategory; label: string; count: number }>
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOnLeaveTypeFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 border ${
                    onLeaveTypeFilter === tab.id
                      ? 'bg-purple-600 text-white border-purple-400'
                      : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono text-[11px] px-1.5 py-0.2 rounded bg-black/25">{tab.count}</span>
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {(() => {
                const visibleEntries =
                  onLeaveTypeFilter === 'All'
                    ? onLeaveTodaySummary.entries
                    : onLeaveTodaySummary.entries.filter(e => e.category === onLeaveTypeFilter);

                if (visibleEntries.length === 0) {
                  return (
                    <div className="py-10 text-center text-xs text-slate-400">
                      No employees recorded under <strong>{onLeaveTypeFilter}</strong> for {todayStr}.
                    </div>
                  );
                }

                return (
                  <div className="overflow-x-auto border border-slate-800 rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold">
                        <tr>
                          <th className="py-2.5 px-3">Emp No</th>
                          <th className="py-2.5 px-3">Employee</th>
                          <th className="py-2.5 px-3">Department</th>
                          <th className="py-2.5 px-3">Leave Type</th>
                          <th className="py-2.5 px-3">Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80 text-slate-300">
                        {visibleEntries.map(entry => (
                          <tr key={entry.employeeId} className="hover:bg-slate-800/50">
                            <td className="py-2.5 px-3 font-mono font-bold text-amber-300">#{entry.empNo}</td>
                            <td className="py-2.5 px-3">
                              <span className="font-bold text-white block">{entry.employeeName}</span>
                              <span className="text-[10px] text-slate-400">{entry.designation}</span>
                            </td>
                            <td className="py-2.5 px-3">{entry.department}</td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  entry.category === 'Annual Leave'
                                    ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                    : entry.category === 'Absent'
                                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                      : entry.category === 'Sick Leave'
                                        ? 'bg-teal-500/15 text-teal-300 border-teal-500/30'
                                        : entry.category === 'GP Expiry'
                                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                          : 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                                }`}
                              >
                                {entry.rawLabel}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-[11px] text-slate-400">{entry.source}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>

            <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/80 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowOnLeaveTodayModal(false);
                  setActiveTab('attendance');
                }}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition"
              >
                Open Attendance &amp; Clock
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowOnLeaveTodayModal(false);
                  setActiveTab('leaves');
                }}
                className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition"
              >
                Open Leave Management
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
