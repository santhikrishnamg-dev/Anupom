import React, { useState, useMemo } from 'react';
import { LeaveRequest, Employee, CompanyDepartment, PublicHoliday } from '../types';
import { 
  Calendar as CalendarIcon, 
  ChevronLeft, 
  ChevronRight, 
  Building2, 
  HardHat, 
  Briefcase, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  Flame, 
  User, 
  Users, 
  Search, 
  Filter, 
  ArrowRight, 
  Phone, 
  Sparkles, 
  Layers, 
  Grid, 
  List, 
  Info, 
  ShieldCheck, 
  FileText,
  Eye,
  Plus,
  Plane,
  RotateCcw,
  Edit3,
  Printer
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { getCompanyShortName } from '../utils/companyBrandSync';

interface LeaveCalendarViewProps {
  leaveRequests: LeaveRequest[];
  employees: Employee[];
  departments: CompanyDepartment[];
  holidays?: PublicHoliday[];
  onOpenReviewModal?: (req: LeaveRequest, action?: 'Forward' | 'Approve' | 'Reject' | 'SuperAdminApprove') => void;
  onOpenAuditModal?: (req: LeaveRequest) => void;
  onModifyLeave?: (req: LeaveRequest) => void;
  onApplyNewLeave?: (empId?: string) => void;
  onPrintApprovedLeave?: (req: LeaveRequest) => void;
  canUserActOnRequest?: (req: LeaveRequest) => boolean;
  currentRole?: string;
}

export const LeaveCalendarView: React.FC<LeaveCalendarViewProps> = ({
  leaveRequests,
  employees,
  departments,
  holidays = [],
  onOpenReviewModal,
  onOpenAuditModal,
  onModifyLeave,
  onApplyNewLeave,
  onPrintApprovedLeave,
  canUserActOnRequest,
  currentRole
}) => {
  const { company } = useHR();
  // Calendar Navigation: default to August 2026 (current system date)
  const [currentDate, setCurrentDate] = useState(new Date(2026, 7, 1)); // August 2026 (0-indexed month: 7 = August)
  const [viewMode, setViewMode] = useState<'timeline' | 'grid' | 'overlaps'>('timeline');

  // Filters
  const [selectedDept, setSelectedDept] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState<'All' | 'Approved' | 'Pending' | 'Rejected'>('All');
  const [selectedCategory, setSelectedCategory] = useState<'All' | 'Worker' | 'Staff'>('All');
  const [onlyOverlaps, setOnlyOverlaps] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Selected Day for Day Inspector Drawer
  const [selectedDayDetail, setSelectedDayDetail] = useState<{
    dateStr: string;
    leaves: LeaveRequest[];
    holiday?: PublicHoliday;
    overlappingDepts: string[];
    hasOverlap?: boolean;
    activeLeaves?: LeaveRequest[];
  } | null>(null);

  // Selected Leave Request for quick modal preview
  const [inspectRequest, setInspectRequest] = useState<LeaveRequest | null>(null);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  // Helper date functions
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0 = Sunday

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const monthName = monthNames[month];

  const handlePrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const handleJumpToMonth = (targetYear: number, targetMonth: number) => {
    setCurrentDate(new Date(targetYear, targetMonth, 1));
  };

  const handleResetToCurrent = () => {
    setCurrentDate(new Date(2026, 7, 1)); // August 2026
  };

  // Helper to format ISO date string "YYYY-MM-DD"
  const formatDateKey = (dayNum: number) => {
    const mm = String(month + 1).padStart(2, '0');
    const dd = String(dayNum).padStart(2, '0');
    return `${year}-${mm}-${dd}`;
  };

  // Helper: check if a leave request spans over a given date "YYYY-MM-DD"
  const isLeaveOnDate = (req: LeaveRequest, dateStr: string) => {
    return dateStr >= req.startDate && dateStr <= req.endDate;
  };

  // Filter all leave requests by search, category, status, dept
  const filteredRequests = useMemo(() => {
    return leaveRequests.filter(req => {
      // Dept filter
      if (selectedDept !== 'All' && req.department !== selectedDept && req.project !== selectedDept) {
        return false;
      }

      // Status filter
      if (selectedStatus === 'Approved' && req.status !== 'Approved') return false;
      if (selectedStatus === 'Pending' && !req.status.startsWith('Pending')) return false;
      if (selectedStatus === 'Rejected' && req.status !== 'Rejected') return false;

      // Category filter
      if (selectedCategory === 'Worker' && req.applicantCategory !== 'Worker') return false;
      if (selectedCategory === 'Staff' && req.applicantCategory === 'Worker') return false;

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = (req.employeeName || '').toLowerCase().includes(q);
        const matchEmpNo = (req.empNo || '').toLowerCase().includes(q);
        const matchDept = (req.department || '').toLowerCase().includes(q);
        const matchDesig = (req.designation || '').toLowerCase().includes(q);
        const matchReason = (req.reason || '').toLowerCase().includes(q);
        if (!matchName && !matchEmpNo && !matchDept && !matchDesig && !matchReason) return false;
      }

      return true;
    });
  }, [leaveRequests, selectedDept, selectedStatus, selectedCategory, searchQuery]);

  // Map each day of the month to its active leaves and calculate department overlap
  const monthDayData = useMemo(() => {
    const daysArray = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = formatDateKey(day);
      const activeLeaves = filteredRequests.filter(req => isLeaveOnDate(req, dateStr));
      
      // Calculate department frequency for overlaps
      const deptCountMap: Record<string, LeaveRequest[]> = {};
      activeLeaves.forEach(req => {
        const deptKey = req.department || 'Other';
        if (!deptCountMap[deptKey]) deptCountMap[deptKey] = [];
        deptCountMap[deptKey].push(req);
      });

      const overlappingDepts = Object.keys(deptCountMap).filter(dept => deptCountMap[dept].length >= 2);
      
      // Public holiday on this date
      const holiday = holidays.find(h => dateStr >= h.startDate && dateStr <= h.endDate);

      // Is Qatar Weekend (Friday or Saturday)
      const dayOfWeek = new Date(year, month, day).getDay();
      const isWeekend = dayOfWeek === 5 || dayOfWeek === 6; // Fri (5) or Sat (6)

      daysArray.push({
        day,
        dateStr,
        dayOfWeek,
        isWeekend,
        activeLeaves,
        deptCountMap,
        overlappingDepts,
        holiday,
        hasOverlap: overlappingDepts.length > 0,
        totalOnLeave: activeLeaves.length
      });
    }

    return daysArray;
  }, [year, month, daysInMonth, filteredRequests, holidays]);

  // Overlap Conflicts Analysis across the Month
  const overlapAnalysis = useMemo(() => {
    // Collect all departments represented in active leaves
    const deptsSet = new Set<string>(filteredRequests.map(r => r.department || 'General'));
    const conflictGroups: {
      department: string;
      employees: { name: string; designation?: string; dates: string; status: string; id: string }[];
      overlapRange: string;
      overlapDaysCount: number;
      severity: 'high' | 'medium' | 'low';
      peakCount: number;
    }[] = [];

    deptsSet.forEach((dept: string) => {
      const deptReqs = filteredRequests.filter(r => (r.department || 'General') === dept);
      if (deptReqs.length < 2) return;

      // Check which days have overlaps in this dept
      const overlappingDaysInMonth = monthDayData.filter(d => (d.deptCountMap[dept]?.length || 0) >= 2);
      
      if (overlappingDaysInMonth.length > 0) {
        const peakCount = Math.max(...overlappingDaysInMonth.map(d => d.deptCountMap[dept]?.length || 0));
        const firstDay = overlappingDaysInMonth[0].day;
        const lastDay = overlappingDaysInMonth[overlappingDaysInMonth.length - 1].day;

        // Unique employees involved
        const empMap = new Map<string, { name: string; designation?: string; dates: string; status: string; id: string }>();
        overlappingDaysInMonth.forEach(d => {
          (d.deptCountMap[dept] || []).forEach(r => {
            if (!empMap.has(r.employeeId)) {
              empMap.set(r.employeeId, {
                name: r.employeeName,
                designation: r.designation,
                dates: `${r.startDate} to ${r.endDate}`,
                status: r.status,
                id: r.id
              });
            }
          });
        });

        const empList = Array.from(empMap.values());
        const severity = peakCount >= 4 ? 'high' : peakCount >= 3 ? 'medium' : 'low';

        conflictGroups.push({
          department: dept,
          employees: empList,
          overlapRange: `${monthName} ${firstDay} – ${lastDay}, ${year}`,
          overlapDaysCount: overlappingDaysInMonth.length,
          severity,
          peakCount
        });
      }
    });

    return conflictGroups;
  }, [filteredRequests, monthDayData, monthName, year]);

  // Summary Metrics
  const totalLeavesThisMonth = useMemo(() => {
    const setOfRequests = new Set<string>();
    monthDayData.forEach(d => d.activeLeaves.forEach(l => setOfRequests.add(l.id)));
    return setOfRequests.size;
  }, [monthDayData]);

  const peakDay = useMemo(() => {
    if (monthDayData.length === 0) return null;
    return monthDayData.reduce((prev, curr) => (curr.totalOnLeave > prev.totalOnLeave ? curr : prev), monthDayData[0]);
  }, [monthDayData]);

  // Group filtered leaves by department for the Timeline/Gantt view
  const departmentTimelineData = useMemo(() => {
    // Unique departments
    const allDepts: string[] = Array.from(
      new Set<string>(
        departments.length > 0 
          ? departments.map(d => d.name) 
          : ['Lusail Site Operations', 'West Bay Site Operations', 'Finance & Payroll', 'HQ Admin & Central Services', 'Sales & Trading Operations']
      )
    );

    return allDepts
      .map((deptName: string) => {
        const deptReqs = filteredRequests.filter(r => (r.department || '') === deptName);
        const deptEmpsCount = employees.filter(e => e.department === deptName).length;
        
        // Days with overlap in this department
        const overlapDays = monthDayData.filter(d => (d.deptCountMap[deptName]?.length || 0) >= 2).map(d => d.day);

        return {
          deptName,
          totalEmployees: deptEmpsCount,
          requests: deptReqs,
          overlapDays,
          hasOverlap: overlapDays.length > 0
        };
      })
      .filter(d => {
        if (selectedDept !== 'All' && d.deptName !== selectedDept) return false;
        if (onlyOverlaps) return d.hasOverlap;
        return d.requests.length > 0 || selectedDept === d.deptName;
      });
  }, [departments, filteredRequests, employees, monthDayData, selectedDept, onlyOverlaps]);

  // Distinct department colors for visual clarity
  const getDeptColor = (deptName: string) => {
    if (deptName.includes('Lusail')) return { bg: 'bg-cyan-500/20', text: 'text-cyan-300', border: 'border-cyan-500/40', bar: 'bg-cyan-500', pill: 'bg-cyan-950/80 text-cyan-200 border-cyan-800' };
    if (deptName.includes('West Bay')) return { bg: 'bg-indigo-500/20', text: 'text-indigo-300', border: 'border-indigo-500/40', bar: 'bg-indigo-500', pill: 'bg-indigo-950/80 text-indigo-200 border-indigo-800' };
    if (deptName.includes('Finance') || deptName.includes('Payroll')) return { bg: 'bg-emerald-500/20', text: 'text-emerald-300', border: 'border-emerald-500/40', bar: 'bg-emerald-500', pill: 'bg-emerald-950/80 text-emerald-200 border-emerald-800' };
    if (deptName.includes('HQ') || deptName.includes('Admin') || deptName.includes('Executive')) return { bg: 'bg-purple-500/20', text: 'text-purple-300', border: 'border-purple-500/40', bar: 'bg-purple-500', pill: 'bg-purple-950/80 text-purple-200 border-purple-800' };
    if (deptName.includes('Sales') || deptName.includes('Trading') || deptName.includes('Procurement')) return { bg: 'bg-amber-500/20', text: 'text-amber-300', border: 'border-amber-500/40', bar: 'bg-amber-500', pill: 'bg-amber-950/80 text-amber-200 border-amber-800' };
    return { bg: 'bg-blue-500/20', text: 'text-blue-300', border: 'border-blue-500/40', bar: 'bg-blue-500', pill: 'bg-blue-950/80 text-blue-200 border-blue-800' };
  };

  const getStatusBadge = (status: LeaveRequest['status']) => {
    if (status === 'Approved') {
      return { label: 'Approved', color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', icon: CheckCircle2 };
    }
    if (status === 'Rejected') {
      return { label: 'Rejected', color: 'bg-red-500/20 text-red-300 border-red-500/40', icon: XCircle };
    }
    return { label: status, color: 'bg-amber-500/20 text-amber-300 border-amber-500/40', icon: Clock };
  };

  return (
    <div className="space-y-5">
      
      {/* 1. TOP HEADER & MONTH NAVIGATOR */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 text-amber-400 text-xs font-semibold uppercase tracking-wider mb-1">
              <CalendarIcon className="w-4 h-4 text-amber-400" />
              <span>HR Visual Leave Roster & Department Overlap Matrix</span>
            </div>
            <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
              <span>{monthName} {year}</span>
              <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                {totalLeavesThisMonth} Leave Records Active
              </span>
              {overlapAnalysis.length > 0 && (
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {overlapAnalysis.length} Dept Overlap{overlapAnalysis.length > 1 ? 's' : ''} Detected
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Identify concurrent site and office leave schedules to prevent operational under-staffing and ensure seamless handover coverage.
            </p>
          </div>

          {/* Month Navigation Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-1 shadow-inner">
              <button
                onClick={handlePrevMonth}
                className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-300 hover:text-white transition"
                title="Previous Month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              
              <button
                onClick={handleResetToCurrent}
                className="px-3 py-1 text-xs font-bold text-amber-400 hover:bg-slate-800 rounded-lg transition"
              >
                Aug 2026 (Today)
              </button>

              <button
                onClick={handleNextMonth}
                className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-300 hover:text-white transition"
                title="Next Month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Jumps */}
            <div className="hidden sm:flex items-center space-x-1">
              <button
                onClick={() => handleJumpToMonth(2026, 7)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition ${
                  month === 7 ? 'bg-amber-500 text-slate-950 font-bold' : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                Aug
              </button>
              <button
                onClick={() => handleJumpToMonth(2026, 8)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition ${
                  month === 8 ? 'bg-amber-500 text-slate-950 font-bold' : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                Sep
              </button>
              <button
                onClick={() => handleJumpToMonth(2026, 9)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition ${
                  month === 9 ? 'bg-amber-500 text-slate-950 font-bold' : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                Oct
              </button>
            </div>

            {/* View Mode Toggle (Home Menu Style) */}
            <div className="flex items-center bg-slate-900/80 border border-slate-800/90 rounded-2xl p-1 shadow-lg backdrop-blur-xl gap-1 ml-1">
              <button
                onClick={() => setViewMode('timeline')}
                className={`px-3 py-1.5 rounded-xl text-xs transition-all duration-200 flex items-center space-x-1.5 ${
                  viewMode === 'timeline'
                    ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
                }`}
                title="Department Swimlane / Gantt Matrix"
              >
                <Layers className={`w-3.5 h-3.5 transition-colors ${viewMode === 'timeline' ? 'text-cyan-300' : 'text-slate-400'}`} />
                <span>Swimlane</span>
              </button>

              <button
                onClick={() => setViewMode('grid')}
                className={`px-3 py-1.5 rounded-xl text-xs transition-all duration-200 flex items-center space-x-1.5 ${
                  viewMode === 'grid'
                    ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
                }`}
                title="Monthly Calendar Grid"
              >
                <Grid className={`w-3.5 h-3.5 transition-colors ${viewMode === 'grid' ? 'text-cyan-300' : 'text-slate-400'}`} />
                <span>Month Grid</span>
              </button>

              <button
                onClick={() => setViewMode('overlaps')}
                className={`px-3 py-1.5 rounded-xl text-xs transition-all duration-200 flex items-center space-x-1.5 ${
                  viewMode === 'overlaps'
                    ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
                }`}
                title="Overlap & Bottlenecks Intelligence"
              >
                <Flame className={`w-3.5 h-3.5 transition-colors ${viewMode === 'overlaps' ? 'text-cyan-300' : 'text-slate-400'}`} />
                <span>Conflicts ({overlapAnalysis.length})</span>
              </button>
            </div>
          </div>
        </div>

        {/* 2. OVERLAP INTELLIGENCE BANNER (WHEN CONFLICTS EXIST) */}
        {overlapAnalysis.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-800">
            <div className="bg-amber-950/30 border border-amber-500/30 rounded-xl p-3.5">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                <div className="flex items-start space-x-3">
                  <div className="p-2 bg-amber-500/20 text-amber-400 rounded-lg shrink-0 mt-0.5">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-amber-200 uppercase tracking-wide flex items-center gap-2">
                      <span>Operational Overlap Alert: {overlapAnalysis.length} Department{overlapAnalysis.length > 1 ? 's' : ''} have concurrent leaves</span>
                    </h4>
                    <p className="text-[11px] text-amber-300/80 mt-0.5">
                      {overlapAnalysis.map(c => `${c.department} (${c.peakCount} concurrent staff between ${c.overlapRange})`).join(' • ')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center space-x-2 shrink-0">
                  <button
                    onClick={() => {
                      setOnlyOverlaps(!onlyOverlaps);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 ${
                      onlyOverlaps 
                        ? 'bg-amber-500 text-slate-950' 
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30'
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" />
                    <span>{onlyOverlaps ? 'Showing Overlaps Only' : 'Filter to Overlaps'}</span>
                  </button>

                  <button
                    onClick={() => setViewMode('overlaps')}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium transition"
                  >
                    View Breakdown
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 3. FILTER TOOLBAR */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Department Filter */}
          <div className="flex items-center space-x-1.5 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-lg text-xs">
            <Building2 className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-500 font-medium">Dept:</span>
            <select
              value={selectedDept}
              onChange={e => setSelectedDept(e.target.value)}
              className="bg-transparent text-slate-200 font-semibold focus:outline-none cursor-pointer"
            >
              <option value="All" className="bg-slate-900 text-slate-200">All Departments ({departments.length})</option>
              {departments.map(d => (
                <option key={d.id} value={d.name} className="bg-slate-900 text-slate-200">{d.name}</option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div className="flex items-center space-x-1 bg-slate-950 border border-slate-800 p-1 rounded-lg text-xs">
            {(['All', 'Approved', 'Pending', 'Rejected'] as const).map(st => (
              <button
                key={st}
                onClick={() => setSelectedStatus(st)}
                className={`px-2.5 py-1 rounded-md font-semibold transition ${
                  selectedStatus === st 
                    ? 'bg-amber-500 text-slate-950 font-bold' 
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {/* Category Filter */}
          <div className="flex items-center space-x-1 bg-slate-950 border border-slate-800 p-1 rounded-lg text-xs">
            <button
              onClick={() => setSelectedCategory('All')}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                selectedCategory === 'All' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All Types
            </button>
            <button
              onClick={() => setSelectedCategory('Worker')}
              className={`px-2.5 py-1 rounded-md font-semibold transition flex items-center space-x-1 ${
                selectedCategory === 'Worker' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-cyan-300'
              }`}
            >
              <HardHat className="w-3 h-3" />
              <span>Workers</span>
            </button>
            <button
              onClick={() => setSelectedCategory('Staff')}
              className={`px-2.5 py-1 rounded-md font-semibold transition flex items-center space-x-1 ${
                selectedCategory === 'Staff' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-purple-300'
              }`}
            >
              <Briefcase className="w-3 h-3" />
              <span>Staff</span>
            </button>
          </div>

          {/* Overlap Toggle */}
          <button
            onClick={() => setOnlyOverlaps(!onlyOverlaps)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 border ${
              onlyOverlaps 
                ? 'bg-amber-500 text-slate-950 border-amber-400' 
                : 'bg-slate-950 text-slate-400 hover:text-slate-200 border-slate-800'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            <span>Only Overlapping Leaves</span>
          </button>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search employee, QID, role..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
          />
        </div>
      </div>

      {/* 4. MAIN CONTENT VIEW: BASED ON VIEW MODE */}

      {/* VIEW A: DEPARTMENT SWIMLANE / TIMELINE GANTT */}
      {viewMode === 'timeline' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm overflow-hidden space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-400" />
                <span>Department Staffing Swimlane — {monthName} {year}</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Horizontal timeline mapping active leaves. Vertical gold highlights indicate 2+ concurrent leaves within the same department.
              </p>
            </div>
            
            <div className="flex items-center space-x-3 text-xs">
              <div className="flex items-center space-x-1.5">
                <span className="w-3 h-3 rounded bg-emerald-500"></span>
                <span className="text-slate-400">Approved</span>
              </div>
              <div className="flex items-center space-x-1.5">
                <span className="w-3 h-3 rounded bg-amber-500"></span>
                <span className="text-slate-400">Pending</span>
              </div>
              <div className="flex items-center space-x-1.5">
                <span className="w-3 h-3 rounded bg-amber-950 border border-amber-500/50"></span>
                <span className="text-amber-300 font-semibold">Overlap Conflict</span>
              </div>
            </div>
          </div>

          {departmentTimelineData.length === 0 ? (
            <div className="py-12 text-center text-slate-500">
              <CalendarIcon className="w-10 h-10 mx-auto mb-2 text-slate-600" />
              <p className="text-sm font-medium">No leave records match the selected filters for {monthName} {year}.</p>
              <button
                onClick={() => { setSelectedDept('All'); setSelectedStatus('All'); setSelectedCategory('All'); setOnlyOverlaps(false); setSearchQuery(''); }}
                className="mt-3 text-xs text-amber-400 hover:underline inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset all filters
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto pb-4">
              <div className="min-w-[900px] space-y-6">
                
                {/* TIMELINE HEADER WITH DAYS OF MONTH */}
                <div className="grid grid-cols-[220px_1fr] gap-2 items-center bg-slate-950 p-2 rounded-xl border border-slate-800 text-[11px] font-bold text-slate-300 sticky top-0 z-10">
                  <div>Department & Staff</div>
                  <div className="grid" style={{ gridTemplateColumns: `repeat(${daysInMonth}, minmax(0, 1fr))` }}>
                    {Array.from({ length: daysInMonth }).map((_, i) => {
                      const dayNum = i + 1;
                      const dateKey = formatDateKey(dayNum);
                      const dayOfWeek = new Date(year, month, dayNum).getDay();
                      const isWeekend = dayOfWeek === 5 || dayOfWeek === 6; // Fri or Sat in Qatar
                      const isToday = year === 2026 && month === 7 && dayNum === 21;

                      return (
                        <div 
                          key={dayNum} 
                          className={`text-center py-1 rounded cursor-pointer transition ${
                            isToday 
                              ? 'bg-amber-500 text-slate-950 font-black' 
                              : isWeekend 
                              ? 'text-slate-500 bg-slate-900/60' 
                              : 'text-slate-300 hover:bg-slate-800'
                          }`}
                          onClick={() => {
                            const dayData = monthDayData.find(d => d.day === dayNum);
                            if (dayData) setSelectedDayDetail(dayData);
                          }}
                          title={`Click to inspect ${monthName} ${dayNum}`}
                        >
                          <div className="text-[9px] uppercase tracking-tighter opacity-70">
                            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][dayOfWeek]}
                          </div>
                          <div>{dayNum}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* DEPARTMENT ROWS */}
                {departmentTimelineData.map(deptItem => {
                  const deptColors = getDeptColor(deptItem.deptName);

                  return (
                    <div 
                      key={deptItem.deptName} 
                      className={`border rounded-xl p-3.5 space-y-3 ${
                        deptItem.hasOverlap 
                          ? 'border-amber-500/40 bg-slate-950/90' 
                          : 'border-slate-800 bg-slate-950/40'
                      }`}
                    >
                      {/* Department Heading */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2.5">
                          <span className={`p-1.5 rounded-lg ${deptColors.bg} ${deptColors.text} border ${deptColors.border}`}>
                            <Building2 className="w-4 h-4" />
                          </span>
                          <div>
                            <span className="font-bold text-sm text-slate-100">{deptItem.deptName}</span>
                            <span className="text-xs text-slate-400 ml-2">
                              ({deptItem.requests.length} leaves active • {deptItem.totalEmployees} total staff)
                            </span>
                          </div>
                        </div>

                        {deptItem.hasOverlap && (
                          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1.5">
                            <Flame className="w-3.5 h-3.5" />
                            <span>{deptItem.overlapDays.length} Overlapping Days</span>
                          </span>
                        )}
                      </div>

                      {/* Department Swimlane Grid Container */}
                      <div className="relative pt-1">
                        
                        {/* Overlap Column Highlights Background */}
                        {deptItem.hasOverlap && (
                          <div className="absolute inset-0 grid pointer-events-none" style={{ gridTemplateColumns: `220px repeat(${daysInMonth}, minmax(0, 1fr))` }}>
                            <div /> {/* Skip label column */}
                            {Array.from({ length: daysInMonth }).map((_, i) => {
                              const dayNum = i + 1;
                              const isOverlappingDay = deptItem.overlapDays.includes(dayNum);
                              return (
                                <div 
                                  key={dayNum} 
                                  className={`h-full border-r border-slate-800/40 ${
                                    isOverlappingDay ? 'bg-amber-500/10 border-amber-500/30' : ''
                                  }`} 
                                />
                              );
                            })}
                          </div>
                        )}

                        {/* Employee Rows */}
                        <div className="space-y-2 relative z-0">
                          {deptItem.requests.map(req => {
                            const isWorker = req.applicantCategory === 'Worker';
                            const statusMeta = getStatusBadge(req.status);

                            // Calculate start and end column in this month
                            const startDay = Math.max(1, new Date(req.startDate).getMonth() === month ? new Date(req.startDate).getDate() : 1);
                            const endDay = Math.min(daysInMonth, new Date(req.endDate).getMonth() === month ? new Date(req.endDate).getDate() : daysInMonth);
                            
                            // Check if this request is even active in this month
                            const reqMonthStart = new Date(req.startDate);
                            const reqMonthEnd = new Date(req.endDate);
                            const isMonthActive = (req.startDate <= formatDateKey(daysInMonth) && req.endDate >= formatDateKey(1));

                            if (!isMonthActive) return null;

                            const spanDays = Math.max(1, endDay - startDay + 1);

                            return (
                              <div key={req.id} className="grid grid-cols-[220px_1fr] gap-2 items-center text-xs group">
                                {/* Employee Label */}
                                <div 
                                  className="flex items-center space-x-2 truncate cursor-pointer hover:text-amber-400 transition"
                                  onClick={() => setInspectRequest(req)}
                                >
                                  <span className={`p-1 rounded ${isWorker ? 'bg-cyan-500/20 text-cyan-400' : 'bg-purple-500/20 text-purple-400'}`}>
                                    {isWorker ? <HardHat className="w-3 h-3" /> : <Briefcase className="w-3 h-3" />}
                                  </span>
                                  <div className="truncate">
                                    <div className="font-semibold text-slate-200 truncate">{req.employeeName}</div>
                                    <div className="text-[10px] text-slate-400 truncate">{req.designation || 'Staff'} • #{req.empNo || 'N/A'}</div>
                                  </div>
                                </div>

                                {/* Horizontal Gantt Bar */}
                                <div className="relative h-8 bg-slate-900/90 rounded-lg border border-slate-800 p-0.5 flex items-center">
                                  <div 
                                    className="grid w-full h-full" 
                                    style={{ gridTemplateColumns: `repeat(${daysInMonth}, minmax(0, 1fr))` }}
                                  >
                                    <div 
                                      className={`h-full rounded flex items-center px-2 text-[10px] font-bold text-white shadow transition cursor-pointer hover:opacity-90 ${
                                        req.status === 'Approved'
                                          ? 'bg-emerald-600 border border-emerald-400/50'
                                          : req.status === 'Rejected'
                                          ? 'bg-red-600 border border-red-400/50'
                                          : 'bg-amber-600 border border-amber-400/50 ring-1 ring-amber-400/30'
                                      }`}
                                      style={{
                                        gridColumnStart: startDay,
                                        gridColumnEnd: `span ${spanDays}`
                                      }}
                                      onClick={() => setInspectRequest(req)}
                                      title={`${req.employeeName} (${req.leaveType} Leave): ${req.startDate} to ${req.endDate} (${req.days} days)`}
                                    >
                                      <span className="truncate flex items-center gap-1">
                                        <Plane className="w-2.5 h-2.5 shrink-0" />
                                        <span>{req.leaveType} ({req.days}d)</span>
                                        <span className="opacity-75 text-[9px] font-normal hidden sm:inline">
                                          [{req.startDate.slice(5)} to {req.endDate.slice(5)}]
                                        </span>
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW B: MONTHLY CALENDAR GRID */}
      {viewMode === 'grid' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Grid className="w-4 h-4 text-amber-400" />
                <span>Monthly Calendar Roster — {monthName} {year}</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Click on any date to inspect the daily staffing roll, view Qatar public holidays, and review scheduled leave applications.
              </p>
            </div>
            
            <div className="text-xs text-slate-400">
              <span className="text-amber-400 font-bold">{peakDay ? `Peak Leave Day: ${monthName} ${peakDay.day} (${peakDay.totalOnLeave} absent)` : ''}</span>
            </div>
          </div>

          {/* 7-DAY CALENDAR GRID */}
          <div className="grid grid-cols-7 gap-2">
            {/* Day of Week Headers */}
            {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((dayName, idx) => {
              const isQatarWeekend = idx === 5 || idx === 6; // Friday & Saturday
              return (
                <div 
                  key={dayName} 
                  className={`text-center py-2 rounded-lg text-xs font-bold ${
                    isQatarWeekend ? 'bg-slate-950 text-slate-400 border border-slate-800' : 'bg-slate-800 text-slate-200'
                  }`}
                >
                  <span className="hidden sm:inline">{dayName}</span>
                  <span className="sm:hidden">{dayName.slice(0, 3)}</span>
                  {isQatarWeekend && <span className="text-[9px] block text-slate-500 font-normal">Weekend</span>}
                </div>
              );
            })}

            {/* Empty Offset cells before 1st of Month */}
            {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
              <div key={`empty-${idx}`} className="bg-slate-950/40 border border-slate-800/40 rounded-xl min-h-[110px] opacity-40 p-2" />
            ))}

            {/* Day Cells */}
            {monthDayData.map(dayItem => {
              const isToday = year === 2026 && month === 7 && dayItem.day === 21;
              const hasOverlap = dayItem.hasOverlap;

              return (
                <div
                  key={dayItem.day}
                  onClick={() => setSelectedDayDetail(dayItem)}
                  className={`border rounded-xl min-h-[110px] p-2 flex flex-col justify-between transition cursor-pointer group ${
                    isToday
                      ? 'border-amber-500 bg-amber-500/5 ring-1 ring-amber-500/30'
                      : hasOverlap
                      ? 'border-amber-500/50 bg-slate-950 hover:border-amber-400'
                      : dayItem.isWeekend
                      ? 'border-slate-800/70 bg-slate-950/60 hover:border-slate-700'
                      : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                  }`}
                >
                  {/* Date Header Row */}
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${
                      isToday ? 'bg-amber-500 text-slate-950 font-black' : 'text-slate-300 group-hover:text-amber-400'
                    }`}>
                      {dayItem.day}
                    </span>

                    {/* Overlap Flame Chip */}
                    {hasOverlap && (
                      <span 
                        className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-0.5 animate-pulse"
                        title={`Overlap conflict: ${dayItem.overlappingDepts.join(', ')}`}
                      >
                        <Flame className="w-2.5 h-2.5" />
                        <span>{dayItem.activeLeaves.length} Out</span>
                      </span>
                    )}

                    {/* Holiday Pill */}
                    {dayItem.holiday && (
                      <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        Holiday
                      </span>
                    )}
                  </div>

                  {/* Public Holiday Title if any */}
                  {dayItem.holiday && (
                    <div className="text-[10px] text-emerald-400 font-semibold truncate my-1 bg-emerald-950/40 px-1.5 py-0.5 rounded border border-emerald-800/40">
                      {dayItem.holiday.title}
                    </div>
                  )}

                  {/* Leaves List (Max 3 visible pills) */}
                  <div className="space-y-1 my-1 flex-1">
                    {dayItem.activeLeaves.slice(0, 3).map(req => {
                      const deptColor = getDeptColor(req.department || '');
                      return (
                        <div
                          key={req.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectRequest(req);
                          }}
                          className={`text-[10px] px-1.5 py-0.5 rounded border truncate flex items-center justify-between font-medium cursor-pointer hover:brightness-125 transition ${deptColor.pill}`}
                          title={`${req.employeeName} (${req.department}) - ${req.status}`}
                        >
                          <span className="truncate">{req.employeeName.split(' ')[0]}</span>
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            req.status === 'Approved' ? 'bg-emerald-400' : 'bg-amber-400'
                          }`} />
                        </div>
                      );
                    })}

                    {dayItem.activeLeaves.length > 3 && (
                      <div className="text-[9px] text-slate-400 font-bold text-center bg-slate-900 rounded py-0.5">
                        +{dayItem.activeLeaves.length - 3} more on leave
                      </div>
                    )}
                  </div>

                  {/* Footer Stats */}
                  <div className="text-[9px] text-slate-500 flex items-center justify-between border-t border-slate-800/50 pt-1">
                    <span>{dayItem.activeLeaves.length > 0 ? `${dayItem.activeLeaves.length} on leave` : 'Full crew'}</span>
                    {dayItem.hasOverlap && <span className="text-amber-400 font-bold">⚠️ Overlap</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW C: OVERLAP & BOTTLENECK INTELLIGENCE CENTER */}
      {viewMode === 'overlaps' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Flame className="w-4 h-4 text-amber-400" />
                <span>Department Overlap & Bottleneck Risk Center</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Detailed audit of concurrent employee absences within identical operational units for {monthName} {year}.
              </p>
            </div>

            <span className="text-xs bg-amber-500/20 text-amber-300 border border-amber-500/40 px-3 py-1 rounded-xl font-bold">
              {overlapAnalysis.length} Potential Staffing Conflict{overlapAnalysis.length !== 1 ? 's' : ''}
            </span>
          </div>

          {overlapAnalysis.length === 0 ? (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-10 text-center text-slate-400">
              <ShieldCheck className="w-12 h-12 text-emerald-400 mx-auto mb-3" />
              <h4 className="text-sm font-bold text-slate-200">No Department Overlaps Found</h4>
              <p className="text-xs text-slate-500 mt-1">
                There are no concurrent leave overlaps exceeding 1 employee per department for {monthName} {year}.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {overlapAnalysis.map((conflict, idx) => (
                <div 
                  key={idx}
                  className="bg-slate-950 border border-amber-500/40 rounded-xl p-5 relative overflow-hidden"
                >
                  <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="p-1.5 bg-amber-500/20 text-amber-400 rounded-lg">
                          <Building2 className="w-4 h-4" />
                        </span>
                        <h4 className="text-sm font-bold text-white">{conflict.department}</h4>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          conflict.severity === 'high' 
                            ? 'bg-red-500/20 text-red-300 border-red-500/40' 
                            : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        }`}>
                          {conflict.severity.toUpperCase()} RISK • {conflict.peakCount} CONCURRENT STAFF
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        Overlapping period: <span className="text-amber-300 font-semibold">{conflict.overlapRange}</span> ({conflict.overlapDaysCount} consecutive overlapping days)
                      </p>
                    </div>

                    <button
                      onClick={() => {
                        setSelectedDept(conflict.department);
                        setViewMode('timeline');
                      }}
                      className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-xl transition flex items-center space-x-1.5 shadow"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Inspect on Swimlane</span>
                    </button>
                  </div>

                  {/* Employees in Conflict */}
                  <div className="mt-4 space-y-2">
                    <h5 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                      Simultaneously Absent Team Members ({conflict.employees.length})
                    </h5>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                      {conflict.employees.map(emp => {
                        const fullReq = leaveRequests.find(r => r.id === emp.id);
                        return (
                          <div 
                            key={emp.id} 
                            className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-col justify-between hover:border-slate-700 transition"
                          >
                            <div>
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-xs text-slate-200">{emp.name}</span>
                                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                                  emp.status === 'Approved' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                                }`}>
                                  {emp.status}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-400 mt-0.5">{emp.designation || 'Staff'}</p>
                              <p className="text-[11px] text-amber-400/90 font-mono mt-1">
                                {emp.dates}
                              </p>
                              {fullReq?.handoverTo && (
                                <p className="text-[10px] text-slate-400 mt-1.5 bg-slate-950 p-1.5 rounded border border-slate-800">
                                  <span className="text-slate-500">Handover:</span> {fullReq.handoverTo}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center justify-between pt-2 mt-2 border-t border-slate-800">
                              <button
                                onClick={() => fullReq && setInspectRequest(fullReq)}
                                className="text-[11px] text-slate-300 hover:text-white flex items-center gap-1"
                              >
                                <Eye className="w-3 h-3" />
                                <span>Details</span>
                              </button>

                              {fullReq && canUserActOnRequest && canUserActOnRequest(fullReq) && onOpenReviewModal && (
                                <button
                                  onClick={() => onOpenReviewModal(fullReq, 'Forward')}
                                  className="text-[11px] text-amber-400 hover:underline font-bold"
                                >
                                  Action
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. DAY INSPECTOR DRAWER / MODAL */}
      {selectedDayDetail && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95">
            
            {/* Header */}
            <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div>
                <div className="flex items-center space-x-2 text-amber-400 text-xs font-semibold uppercase tracking-wider mb-0.5">
                  <CalendarIcon className="w-3.5 h-3.5" />
                  <span>Day Staffing & Leave Inspector</span>
                </div>
                <h3 className="text-lg font-bold text-white">
                  {new Date(selectedDayDetail.dateStr).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                </h3>
              </div>

              <button
                onClick={() => setSelectedDayDetail(null)}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-lg transition"
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              {/* Public Holiday Banner if present */}
              {selectedDayDetail.holiday && (
                <div className="bg-emerald-950/40 border border-emerald-500/30 rounded-xl p-3 flex items-center space-x-3 text-emerald-300 text-xs">
                  <Sparkles className="w-5 h-5 text-emerald-400 shrink-0" />
                  <div>
                    <span className="font-bold">{selectedDayDetail.holiday.title}</span>
                    <span className="text-emerald-400/80 ml-2">({selectedDayDetail.holiday.titleArabic})</span>
                    <p className="text-[11px] text-emerald-400/70 mt-0.5">{selectedDayDetail.holiday.notes}</p>
                  </div>
                </div>
              )}

              {/* Overlap Summary */}
              {(selectedDayDetail.hasOverlap ?? (selectedDayDetail.overlappingDepts.length > 0)) && (
                <div className="bg-amber-950/40 border border-amber-500/30 rounded-xl p-3 text-xs text-amber-300 flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Flame className="w-4 h-4 text-amber-400" />
                    <span>
                      <strong>Department Overlap Alert:</strong> Multiple leaves in {selectedDayDetail.overlappingDepts.join(', ')}
                    </span>
                  </div>
                </div>
              )}

              {/* List of active leaves on this date */}
              <div>
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wide mb-2 flex items-center justify-between">
                  <span>Employees On Leave ({(selectedDayDetail.activeLeaves || selectedDayDetail.leaves).length})</span>
                  <span className="text-slate-500 font-normal">Active Qatar Roster</span>
                </h4>

                {(selectedDayDetail.activeLeaves || selectedDayDetail.leaves).length === 0 ? (
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-8 text-center text-slate-500">
                    <User className="w-8 h-8 mx-auto mb-2 text-slate-600" />
                    <p className="text-xs">No employees are scheduled on leave on this date.</p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {(selectedDayDetail.activeLeaves || selectedDayDetail.leaves).map(req => {
                      const isWorker = req.applicantCategory === 'Worker';
                      const statusMeta = getStatusBadge(req.status);
                      const deptColor = getDeptColor(req.department || '');

                      return (
                        <div 
                          key={req.id} 
                          className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 hover:border-slate-700 transition"
                        >
                          <div className="flex items-start space-x-3">
                            <span className={`p-2 rounded-xl mt-0.5 ${isWorker ? 'bg-cyan-500/20 text-cyan-400' : 'bg-purple-500/20 text-purple-400'}`}>
                              {isWorker ? <HardHat className="w-4 h-4" /> : <Briefcase className="w-4 h-4" />}
                            </span>
                            <div>
                              <div className="flex items-center space-x-2">
                                <span className="font-bold text-sm text-slate-100">{req.employeeName}</span>
                                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-900 text-slate-400">
                                  #{req.empNo}
                                </span>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${deptColor.bg} ${deptColor.text} ${deptColor.border}`}>
                                  {req.department}
                                </span>
                              </div>
                              <p className="text-xs text-slate-400 mt-0.5">
                                {req.designation} • <span className="text-amber-300 font-medium">{req.leaveType} Leave</span> ({req.startDate} to {req.endDate} - {req.days} days)
                              </p>
                              {req.handoverTo && (
                                <p className="text-[11px] text-slate-400 mt-1">
                                  <span className="text-slate-500">Handover Substitute:</span> {req.handoverTo}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center space-x-2 shrink-0 self-end sm:self-center">
                            <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${statusMeta.color}`}>
                              {req.status}
                            </span>
                            {onModifyLeave && (
                              <button
                                onClick={() => {
                                  setSelectedDayDetail(null);
                                  onModifyLeave(req);
                                }}
                                className="px-2.5 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-semibold rounded-lg transition flex items-center space-x-1"
                                title="Manage / Modify Leave"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Modify</span>
                              </button>
                            )}
                            <button
                              onClick={() => {
                                setSelectedDayDetail(null);
                                setInspectRequest(req);
                              }}
                              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg transition"
                            >
                              Details
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-800 bg-slate-950 flex justify-between items-center">
              <span className="text-xs text-slate-500">
                {getCompanyShortName(company?.name)} HR &amp; Operations Portal
              </span>
              <button
                onClick={() => setSelectedDayDetail(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-medium"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. LEAVE REQUEST DETAIL MODAL */}
      {inspectRequest && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95">
            
            <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div className="flex items-center space-x-2.5">
                <span className={`p-2 rounded-xl ${inspectRequest.applicantCategory === 'Worker' ? 'bg-cyan-500/20 text-cyan-400' : 'bg-purple-500/20 text-purple-400'}`}>
                  {inspectRequest.applicantCategory === 'Worker' ? <HardHat className="w-5 h-5" /> : <Briefcase className="w-5 h-5" />}
                </span>
                <div>
                  <h3 className="text-base font-bold text-white">{inspectRequest.employeeName}</h3>
                  <p className="text-xs text-slate-400">
                    {inspectRequest.designation} • EMP #{inspectRequest.empNo} • {inspectRequest.department}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setInspectRequest(null)}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-lg transition"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
              {/* Status Pill & Workflow */}
              <div className="flex items-center justify-between bg-slate-950 p-3 rounded-xl border border-slate-800">
                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-bold">Current Workflow Stage</span>
                  <span className="font-bold text-amber-300 text-sm">{inspectRequest.status}</span>
                </div>
                <div className="text-right">
                  <span className="text-slate-500 block text-[10px] uppercase font-bold">Category Track</span>
                  <span className="font-semibold text-slate-200">
                    {inspectRequest.applicantCategory === 'Worker' ? 'Worker 4-Tier Track' : 'Staff 3-Tier Track'}
                  </span>
                </div>
              </div>

              {/* Schedule Details */}
              <div className="grid grid-cols-2 gap-3 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                <div>
                  <span className="text-slate-500 text-[10px] block">Leave Type</span>
                  <span className="font-bold text-slate-200">{inspectRequest.leaveType} Leave</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Payment / Accrual Mode</span>
                  <span className="font-bold">
                    {inspectRequest.payType === 'Loss of Pay' || (!inspectRequest.payType && inspectRequest.leaveType === 'Unpaid') ? (
                      <span className="text-rose-400">Loss of Pay (0d Accrual Ded.)</span>
                    ) : inspectRequest.payType === 'Partial' ? (
                      <span className="text-amber-400">Split ({inspectRequest.paidDays || 0}d Paid / {inspectRequest.unpaidDays || 0}d LOP)</span>
                    ) : (
                      <span className="text-emerald-400">Paid Leave (Deducted from Balance)</span>
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Total Duration</span>
                  <span className="font-bold text-amber-400">{inspectRequest.days} Working Days</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Start Date</span>
                  <span className="font-mono text-slate-200">{inspectRequest.startDate}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">End Date</span>
                  <span className="font-mono text-slate-200">{inspectRequest.endDate}</span>
                </div>
                {inspectRequest.travelDate && (
                  <div>
                    <span className="text-slate-500 text-[10px] block">Flight / Travel Date</span>
                    <span className="font-mono text-emerald-400">{inspectRequest.travelDate}</span>
                  </div>
                )}
                <div>
                  <span className="text-slate-500 text-[10px] block">Ticket Eligibility</span>
                  <span className="font-semibold text-slate-200">{inspectRequest.ticketRequired ? 'Company Provided (Art. 79)' : 'Self Arranged'}</span>
                </div>
              </div>

              {/* Handover & Contact */}
              <div className="space-y-2 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                <div>
                  <span className="text-slate-500 text-[10px] block">Handover Delegate / Substitute</span>
                  <span className="font-semibold text-slate-200">{inspectRequest.handoverTo || 'Not Specified'}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Contact Number While On Leave</span>
                  <span className="font-mono text-slate-200">{inspectRequest.contactNumberWhileOnLeave || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Application Reason</span>
                  <p className="text-slate-300 italic mt-0.5">{inspectRequest.reason}</p>
                </div>
              </div>

              {/* Approval History Snippet */}
              {inspectRequest.approvalHistory && inspectRequest.approvalHistory.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider block">
                    Approval History Audit Log
                  </span>
                  <div className="space-y-1.5 bg-slate-950 p-3 rounded-xl border border-slate-800 max-h-40 overflow-y-auto">
                    {inspectRequest.approvalHistory.map((step, sidx) => (
                      <div key={sidx} className="flex items-start justify-between border-b border-slate-800/60 pb-1.5 text-[11px] last:border-none">
                        <div>
                          <span className="font-bold text-slate-200">{step.stage}</span>
                          <span className="text-slate-500 text-[10px] ml-1.5">by {step.approverName} ({step.role})</span>
                          {step.comments && <p className="text-slate-400 italic text-[10px] mt-0.5">"{step.comments}"</p>}
                        </div>
                        <span className="text-slate-500 text-[10px] shrink-0">{step.date}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer with Action Button */}
            <div className="p-4 border-t border-slate-800 bg-slate-950 flex justify-between items-center">
              <button
                onClick={() => setInspectRequest(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium"
              >
                Close
              </button>

              <div className="flex items-center space-x-2">
                {(inspectRequest.status === 'Approved' || inspectRequest.status === 'Rejected') && onPrintApprovedLeave && (
                  <button
                    type="button"
                    onClick={() => {
                      const r = inspectRequest;
                      onPrintApprovedLeave(r);
                    }}
                    className={`px-3.5 py-2 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow ${
                      inspectRequest.status === 'Rejected'
                        ? 'bg-rose-600 hover:bg-rose-500 shadow-rose-600/20'
                        : 'bg-blue-600 hover:bg-blue-500 shadow-blue-600/20'
                    }`}
                    title={inspectRequest.status === 'Rejected' 
                      ? "Print leave application disapproval slip (with REJECTED watermark)" 
                      : "Print approved leave application authorization slip for employee"}
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Leave Slip</span>
                  </button>
                )}

                {onModifyLeave && (
                  <button
                    onClick={() => {
                      const r = inspectRequest;
                      setInspectRequest(null);
                      onModifyLeave(r);
                    }}
                    className="px-3.5 py-2 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-bold transition flex items-center space-x-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Manage / Modify</span>
                  </button>
                )}

                {onOpenAuditModal && (
                  <button
                    onClick={() => {
                      const r = inspectRequest;
                      setInspectRequest(null);
                      onOpenAuditModal(r);
                    }}
                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold flex items-center space-x-1"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-400" />
                    <span>Full Audit Log</span>
                  </button>
                )}

                {canUserActOnRequest && canUserActOnRequest(inspectRequest) && onOpenReviewModal && (
                  <button
                    onClick={() => {
                      const r = inspectRequest;
                      setInspectRequest(null);
                      onOpenReviewModal(r, 'Forward');
                    }}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-bold shadow flex items-center space-x-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Review & Authorize</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
