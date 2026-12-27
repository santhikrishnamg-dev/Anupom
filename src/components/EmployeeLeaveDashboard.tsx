import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  LabelList
} from 'recharts';
import {
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  Ban,
  Plus,
  ChevronLeft,
  ChevronRight,
  ChevronRight as ArrowRightIcon,
  FileText,
  Printer,
  Send,
  AlertTriangle,
  X,
  User,
  Users,
  Briefcase
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { ApproverRef, LeaveRequest } from '../types';
import { getEmployeeCategory } from '../utils/categoryUtils';
import { DEFAULT_TENANT_ID } from '../utils/workflowApproverUtils';
import { ApprovedLeaveApplicationSlipModal } from './ApprovedLeaveApplicationSlipModal';
import {
  formatLeaveStatusLabel,
  formatReadableDateRange,
  getEmployeeLeaveTypeBreakdown,
  getEmployeeYearlyLeaveStats,
  resolveRequestCanonicalCategory
} from '../utils/leaveAnalyticsUtils';

export const EmployeeLeaveDashboard: React.FC = () => {
  const {
    currentUser,
    company,
    employees,
    leaveRequests,
    addLeaveRequest,
    updateLeaveRequest,
    calculateAccruedLeave,
    getModuleStageApprover
  } = useHR();

  // Live current time ticker
  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const currentEmployee = useMemo(() => {
    return (
      employees.find(e => e.id === currentUser.id || (currentUser.empNo && e.empNo === currentUser.empNo)) ||
      currentUser
    );
  }, [employees, currentUser]);

  const myCategory = useMemo(() => getEmployeeCategory(currentEmployee), [currentEmployee]);
  const myTrackCategory: 'Worker' | 'Staff' = myCategory === 'Site Workers' ? 'Worker' : 'Staff';

  // Year & selected month bar
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());
  const [selectedBarMonth, setSelectedBarMonth] = useState<number | null>(null);
  const [myFilter, setMyFilter] = useState<'all' | 'pending' | 'approved'>('all');

  // Modals & Drawers
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [inspectMyRequest, setInspectMyRequest] = useState<LeaveRequest | null>(null);
  const [inspectPeerRequest, setInspectPeerRequest] = useState<LeaveRequest | null>(null);
  const [showAllPeersModal, setShowAllPeersModal] = useState(false);
  const [slipRequest, setSlipRequest] = useState<LeaveRequest | null>(null);
  const [cancelConfirmId, setCancelConfirmId] = useState<string | null>(null);

  // Leave Application Form state
  const todayIso = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const [applyForm, setApplyForm] = useState({
    leaveType: 'Annual' as LeaveRequest['leaveType'],
    startDate: todayIso,
    endDate: todayIso,
    payType: 'Paid Leave' as 'Paid Leave' | 'Loss of Pay' | 'Partial',
    paidDays: 1,
    unpaidDays: 0,
    handoverTo: '',
    contactNumberWhileOnLeave: currentEmployee.phone || '',
    destinationCountry: currentEmployee.nationality || '',
    reason: ''
  });
  const [applyError, setApplyError] = useState<string | null>(null);
  const [applyNotice, setApplyNotice] = useState<string | null>(null);

  const requestedDays = useMemo(() => {
    if (!applyForm.startDate || !applyForm.endDate) return 0;
    const s = new Date(applyForm.startDate);
    const e = new Date(applyForm.endDate);
    if (isNaN(s.getTime()) || isNaN(e.getTime()) || e < s) return 0;
    return Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  }, [applyForm.startDate, applyForm.endDate]);

  useEffect(() => {
    if (requestedDays > 0) {
      setApplyForm(prev => ({
        ...prev,
        paidDays: prev.payType === 'Loss of Pay' ? 0 : prev.payType === 'Paid Leave' ? requestedDays : Math.min(prev.paidDays, requestedDays),
        unpaidDays: prev.payType === 'Loss of Pay' ? requestedDays : prev.payType === 'Paid Leave' ? 0 : Math.max(0, requestedDays - Math.min(prev.paidDays, requestedDays))
      }));
    }
  }, [requestedDays]);

  // Real accrued leave calculation (Qatar Labour Law Art. 79)
  const accrualResult = useMemo(() => {
    return calculateAccruedLeave(currentEmployee);
  }, [calculateAccruedLeave, currentEmployee]);

  // All leave requests belonging to current employee
  const myRequests = useMemo(() => {
    return (leaveRequests || [])
      .filter(r => r.employeeId === currentEmployee.id || (currentEmployee.empNo && r.empNo === currentEmployee.empNo))
      .sort((a, b) => {
        const da = b.submittedAt || b.createdAt || b.appliedOn || b.startDate || '';
        const db = a.submittedAt || a.createdAt || a.appliedOn || a.startDate || '';
        return da.localeCompare(db);
      });
  }, [leaveRequests, currentEmployee]);

  const myPendingRequests = useMemo(
    () => myRequests.filter(r => formatLeaveStatusLabel(r.status) === 'Pending'),
    [myRequests]
  );

  const myApprovedRequests = useMemo(
    () => myRequests.filter(r => r.status === 'Approved'),
    [myRequests]
  );

  const visibleMyRequests = useMemo(() => {
    if (myFilter === 'pending') return myPendingRequests;
    if (myFilter === 'approved') return myApprovedRequests;
    return myRequests;
  }, [myRequests, myPendingRequests, myApprovedRequests, myFilter]);

  // Monthly stats (12 months for selectedYear)
  const monthlyStats = useMemo(() => {
    return getEmployeeYearlyLeaveStats(myRequests, selectedYear);
  }, [myRequests, selectedYear]);

  // Determine which month bar should get the warm orange highlight (selected bar or peak month with >0 days)
  const highlightedMonthIdx = useMemo(() => {
    if (selectedBarMonth !== null) return selectedBarMonth;
    let bestIdx = -1;
    let bestVal = 0;
    monthlyStats.forEach(m => {
      if (m.days > bestVal) {
        bestVal = m.days;
        bestIdx = m.monthIndex;
      }
    });
    return bestIdx;
  }, [monthlyStats, selectedBarMonth]);

  // Consumed leave types breakdown
  const typeBreakdown = useMemo(() => {
    return getEmployeeLeaveTypeBreakdown(
      myRequests,
      selectedYear,
      accrualResult.annualEntitlement || 21,
      accrualResult.leaveBalance,
      accrualResult.takenDays
    );
  }, [myRequests, selectedYear, accrualResult]);

  // Same-category / same-department peer leave requests (excluding self & rejected/cancelled; no salary exposed)
  const peerRequests = useMemo(() => {
    return (leaveRequests || [])
      .filter(r => {
        if (r.employeeId === currentEmployee.id) return false;
        if (currentEmployee.empNo && r.empNo === currentEmployee.empNo) return false;
        if (r.status === 'Rejected' || r.status === 'Cancelled') return false;
        const reqCat = resolveRequestCanonicalCategory(r, employees);
        const sameDept = Boolean(
          currentEmployee.department &&
          r.department &&
          r.department.toLowerCase().trim() === currentEmployee.department.toLowerCase().trim()
        );
        return reqCat === myCategory || sameDept;
      })
      .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  }, [leaveRequests, currentEmployee, employees, myCategory]);

  const peerPending = useMemo(
    () => peerRequests.filter(r => formatLeaveStatusLabel(r.status) === 'Pending'),
    [peerRequests]
  );

  const peerHistory = useMemo(
    () => peerRequests.filter(r => r.status === 'Approved'),
    [peerRequests]
  );

  // Greeting helpers
  const greetingText = useMemo(() => {
    const h = now.getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }, [now]);

  const firstName = useMemo(() => {
    const raw = (currentEmployee.name || 'Team Member').trim();
    return raw.split(/\s+/)[0] || raw;
  }, [currentEmployee.name]);

  const formattedCurrentTime = useMemo(() => {
    const dateStr = now.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
    const timeStr = now.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
    return `${dateStr}, ${timeStr}`;
  }, [now]);

  // SVG Donut ring metrics
  const ringRadius = 36;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringRatio =
    typeBreakdown.totalEntitlementDays > 0
      ? Math.min(1, typeBreakdown.totalConsumedDays / typeBreakdown.totalEntitlementDays)
      : 0;
  const ringDashOffset = ringCircumference * (1 - ringRatio);

  const openApplyModal = () => {
    setApplyError(null);
    setApplyForm(prev => ({
      ...prev,
      leaveType: 'Annual',
      startDate: todayIso,
      endDate: todayIso,
      payType: 'Paid Leave',
      paidDays: 1,
      unpaidDays: 0,
      contactNumberWhileOnLeave: prev.contactNumberWhileOnLeave || currentEmployee.phone || '',
      destinationCountry: prev.destinationCountry || currentEmployee.nationality || '',
      reason: ''
    }));
    setShowApplyModal(true);
  };

  const handleSubmitLeave = (e: React.FormEvent) => {
    e.preventDefault();
    setApplyError(null);

    if (requestedDays <= 0) {
      setApplyError('End date must be on or after the start date.');
      return;
    }

    if (
      applyForm.leaveType === 'Annual' &&
      applyForm.payType === 'Paid Leave' &&
      requestedDays > accrualResult.leaveBalance
    ) {
      setApplyError(
        `Requested ${requestedDays} paid annual days exceeds your available balance (${accrualResult.leaveBalance.toFixed(1)} days). Switch to "Loss of Pay" or "Split / Partial" to proceed.`
      );
      return;
    }

    const effectivePaidDays =
      applyForm.payType === 'Loss of Pay'
        ? 0
        : applyForm.payType === 'Partial'
          ? Math.max(0, Number(applyForm.paidDays || 0))
          : requestedDays;
    const effectiveUnpaidDays =
      applyForm.payType === 'Loss of Pay'
        ? requestedDays
        : applyForm.payType === 'Partial'
          ? Math.max(0, Number(applyForm.unpaidDays || 0))
          : 0;

    const currentTenant = (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase();
    const assignedApprovers: Record<string, ApproverRef> = {};
    const peApp = getModuleStageApprover('leave', 'projectEngineer', {
      project: currentEmployee.project,
      department: currentEmployee.department,
      tenantId: currentTenant
    });
    const pmApp = getModuleStageApprover('leave', 'projectManager', {
      project: currentEmployee.project,
      department: currentEmployee.department,
      tenantId: currentTenant
    });
    const hrApp = getModuleStageApprover('leave', 'hrManager', {
      project: currentEmployee.project,
      department: currentEmployee.department,
      tenantId: currentTenant
    });
    const gmApp = getModuleStageApprover('leave', 'generalManager', {
      project: currentEmployee.project,
      department: currentEmployee.department,
      tenantId: currentTenant
    });

    if (myTrackCategory === 'Worker' && peApp) assignedApprovers.projectEngineer = peApp;
    if (pmApp) assignedApprovers.projectManager = pmApp;
    if (hrApp) assignedApprovers.hrManager = hrApp;
    if (gmApp) assignedApprovers.generalManager = gmApp;

    addLeaveRequest({
      employeeId: currentEmployee.id,
      employeeName: currentEmployee.name,
      empNo: currentEmployee.empNo,
      applicantCategory: myTrackCategory,
      designation: currentEmployee.designation,
      department: currentEmployee.department,
      project: currentEmployee.project,
      leaveType: applyForm.leaveType,
      startDate: applyForm.startDate,
      endDate: applyForm.endDate,
      days: requestedDays,
      payType: applyForm.payType,
      paidDays: effectivePaidDays,
      unpaidDays: effectiveUnpaidDays,
      reason: applyForm.reason.trim() || `${applyForm.leaveType} leave request`,
      handoverTo: applyForm.handoverTo.trim() || 'Department Backup',
      contactNumberWhileOnLeave: applyForm.contactNumberWhileOnLeave.trim(),
      assignedApprovers
    });

    setShowApplyModal(false);
    setApplyNotice(
      `Leave application for ${requestedDays} day${requestedDays === 1 ? '' : 's'} (${formatReadableDateRange(applyForm.startDate, applyForm.endDate)}) submitted for approval.`
    );
    setTimeout(() => setApplyNotice(null), 6000);
  };

  const handleCancelPendingRequest = (req: LeaveRequest) => {
    updateLeaveRequest(
      req.id,
      { status: 'Cancelled' },
      'Cancelled by employee via Self-Service Leave Dashboard',
      currentEmployee.name,
      'Employee'
    );
    setCancelConfirmId(null);
    setInspectMyRequest(null);
  };

  const renderStatusLabel = (status: LeaveRequest['status']) => {
    const bucket = formatLeaveStatusLabel(status);
    if (bucket === 'Approved') {
      return (
        <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold text-xs whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Approved</span>
        </span>
      );
    }
    if (bucket === 'Rejected') {
      return (
        <span className="inline-flex items-center gap-1.5 text-rose-400 font-semibold text-xs whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Rejected</span>
        </span>
      );
    }
    if (bucket === 'Cancelled') {
      return (
        <span className="inline-flex items-center gap-1.5 text-slate-400 font-semibold text-xs whitespace-nowrap">
          <Ban className="w-3.5 h-3.5 shrink-0" />
          <span>Cancelled</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-amber-400 font-semibold text-xs whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>Pending</span>
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Submission Feedback Banner */}
      {applyNotice && (
        <div className="bg-emerald-950/60 border border-emerald-500/40 rounded-xl px-4 py-3 text-xs text-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{applyNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setApplyNotice(null)}
            className="text-emerald-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TOP GREETING HEADER + CURRENT TIME WIDGET */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            {greetingText}, {firstName}!
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            You have{' '}
            <span className="text-slate-200 font-semibold tabular-nums">
              {myPendingRequests.length}
            </span>{' '}
            leave request{myPendingRequests.length === 1 ? '' : 's'} Pending
            <span className="mx-2 text-slate-600">·</span>
            <span>
              Available Annual Balance:{' '}
              <strong className="text-orange-400 tabular-nums">
                {accrualResult.leaveBalance.toFixed(1)} days
              </strong>
            </span>
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 flex items-center justify-between sm:justify-end gap-4 self-start sm:self-auto">
          <div>
            <span className="text-[11px] text-slate-400 block">Current time</span>
            <span className="text-xs font-semibold text-white tabular-nums mt-0.5 block">
              {formattedCurrentTime}
            </span>
          </div>
          <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 shrink-0">
            <Clock className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* TOP GRID: MONTHLY STATS (LEFT) + CONSUMED LEAVE TYPES (RIGHT) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* TOP LEFT: MONTHLY STATS */}
        <div className="xl:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              <h2 className="text-base font-semibold text-white">Monthly stats</h2>
              <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg px-1 py-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedYear(y => y - 1);
                    setSelectedBarMonth(null);
                  }}
                  className="p-1 text-slate-400 hover:text-white transition"
                  title="Previous Year"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono font-semibold text-slate-200 px-2 tabular-nums">
                  {selectedYear}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedYear(y => y + 1);
                    setSelectedBarMonth(null);
                  }}
                  className="p-1 text-slate-400 hover:text-white transition"
                  title="Next Year"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={openApplyModal}
              className="bg-white hover:bg-slate-100 text-slate-950 font-semibold text-xs px-4 py-2 rounded-lg transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Apply for Leave</span>
            </button>
          </div>

          <div className="h-[225px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlyStats}
                margin={{ top: 22, right: 8, left: -18, bottom: 0 }}
                onClick={(state: any) => {
                  if (state && typeof state.activeTooltipIndex === 'number') {
                    setSelectedBarMonth(prev =>
                      prev === state.activeTooltipIndex ? null : state.activeTooltipIndex
                    );
                  }
                }}
              >
                <defs>
                  <linearGradient id="empLeaveActiveBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fb7185" />
                    <stop offset="100%" stopColor="#f97316" />
                  </linearGradient>
                  <linearGradient id="empLeaveIdleBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#334155" />
                    <stop offset="100%" stopColor="#1e293b" />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="shortLabel"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#f8fafc'
                  }}
                  formatter={(value: any, _name: any, props: any) => {
                    const p = props?.payload;
                    return [
                      `${value} day(s) (${p?.approvedDays || 0}d approved · ${p?.pendingDays || 0}d pending)`,
                      p?.monthName || 'Leave Days'
                    ];
                  }}
                />
                <Bar dataKey="days" radius={[7, 7, 4, 4]} maxBarSize={28} className="cursor-pointer">
                  <LabelList
                    dataKey="days"
                    position="top"
                    content={(props: any) => {
                      const { x, y, width, value, index } = props;
                      if (!value || index !== highlightedMonthIdx) return null;
                      return (
                        <text
                          x={x + width / 2}
                          y={y - 7}
                          fill="#f8fafc"
                          textAnchor="middle"
                          fontSize={11}
                          fontWeight={600}
                        >
                          {value}d
                        </text>
                      );
                    }}
                  />
                  {monthlyStats.map(entry => (
                    <Cell
                      key={entry.shortLabel}
                      fill={
                        entry.monthIndex === highlightedMonthIdx && entry.days > 0
                          ? 'url(#empLeaveActiveBar)'
                          : 'url(#empLeaveIdleBar)'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {monthlyStats.every(m => m.days === 0) && (
            <p className="text-[11px] text-slate-500 text-center mt-1">
              No leave days recorded in {selectedYear}. Click &ldquo;Apply for Leave&rdquo; to submit a request.
            </p>
          )}
        </div>

        {/* TOP RIGHT: CONSUMED LEAVE TYPES */}
        <div className="xl:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">Consumed leave Types</h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Art. 79 Tier: {accrualResult.annualEntitlement}d/yr · Accrued {accrualResult.totalAccruedDays.toFixed(1)}d
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {selectedYear}
              </span>
            </div>

            {/* Legend + Circular Progress Ring */}
            <div className="flex items-center justify-between gap-4 mt-4">
              <div className="grid grid-cols-2 gap-x-5 gap-y-2.5 text-xs">
                {typeBreakdown.items.map(item => (
                  <div key={item.code} className="flex items-center gap-2">
                    <span
                      className="text-[11px] font-semibold tabular-nums w-6 shrink-0"
                      style={{ color: item.colorHex }}
                    >
                      {item.code}
                    </span>
                    <span className="text-slate-300 truncate">{item.label.split(' (')[0]}</span>
                  </div>
                ))}
              </div>

              <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                <svg className="w-24 h-24 -rotate-90" viewBox="0 0 88 88">
                  <circle
                    cx="44"
                    cy="44"
                    r={ringRadius}
                    fill="none"
                    stroke="#1e293b"
                    strokeWidth="7"
                  />
                  <circle
                    cx="44"
                    cy="44"
                    r={ringRadius}
                    fill="none"
                    stroke="url(#consumedRingGrad)"
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringDashOffset}
                  />
                  <defs>
                    <linearGradient id="consumedRingGrad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#f97316" />
                      <stop offset="100%" stopColor="#fb7185" />
                    </linearGradient>
                  </defs>
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
                  <span className="text-xs font-bold text-white tabular-nums">
                    {typeBreakdown.totalConsumedDays}/
                  </span>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {typeBreakdown.totalEntitlementDays}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Horizontal Progress Rows */}
          <div className="space-y-3 pt-1">
            {typeBreakdown.items.map(item => {
              const barPct = item.entitlementDays
                ? Math.min(100, Math.round((item.consumedDays / item.entitlementDays) * 100))
                : item.consumedDays > 0
                  ? 100
                  : 0;

              return (
                <div key={item.code} className="grid grid-cols-12 items-center gap-3 text-xs">
                  <span className="col-span-2 font-semibold text-slate-300 tabular-nums">
                    {item.code}
                  </span>
                  <div className="col-span-7 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${barPct}%`,
                        background:
                          item.code === 'UP'
                            ? '#94a3b8'
                            : 'linear-gradient(90deg, #f97316 0%, #fb7185 100%)'
                      }}
                    />
                  </div>
                  <div className="col-span-3 text-right font-mono text-[11px] tabular-nums">
                    {item.entitlementDays !== null ? (
                      <span>
                        <span className="text-white font-semibold">{item.consumedDays}</span>
                        <span className="text-slate-500">/{item.entitlementDays}</span>
                      </span>
                    ) : (
                      <span className="text-slate-400">
                        {item.consumedDays > 0 ? `${item.consumedDays}d` : 'N/A'}
                      </span>
                    )}
                    {item.pendingDays > 0 && (
                      <span className="block text-[10px] text-amber-400">
                        +{item.pendingDays}d pend
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* BOTTOM GRID: MY LEAVES (LEFT) + TEAM LEAVE REQUESTS (RIGHT) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* BOTTOM LEFT: MY LEAVES */}
        <div className="xl:col-span-6 bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-base font-semibold text-white">My Leaves</h2>
              <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setMyFilter('all')}
                  className={`px-2 py-1 rounded-md transition ${
                    myFilter === 'all' ? 'bg-slate-800 text-white font-semibold' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  All ({myRequests.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMyFilter('pending')}
                  className={`px-2 py-1 rounded-md transition ${
                    myFilter === 'pending' ? 'bg-slate-800 text-amber-300 font-semibold' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Pending ({myPendingRequests.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMyFilter('approved')}
                  className={`px-2 py-1 rounded-md transition ${
                    myFilter === 'approved' ? 'bg-slate-800 text-emerald-300 font-semibold' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Approved ({myApprovedRequests.length})
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={openApplyModal}
              className="text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
            >
              <span>Apply for leaves</span>
              <ArrowRightIcon className="w-3.5 h-3.5" />
            </button>
          </div>

          {visibleMyRequests.length === 0 ? (
            <div className="py-10 text-center space-y-2 border border-dashed border-slate-800 rounded-xl">
              <Calendar className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-xs font-medium text-slate-300">No leave applications found</p>
              <p className="text-[11px] text-slate-500">
                Your submitted leave history will appear here with live approval status.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {visibleMyRequests.slice(0, 6).map(req => {
                const bucket = formatLeaveStatusLabel(req.status);
                return (
                  <div
                    key={req.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-800/30 -mx-2 px-2 rounded-lg transition"
                  >
                    <div
                      onClick={() => setInspectMyRequest(req)}
                      className="flex items-start gap-3 min-w-0 cursor-pointer flex-1"
                    >
                      <div className="mt-0.5 shrink-0">
                        {bucket === 'Approved' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        ) : bucket === 'Rejected' ? (
                          <XCircle className="w-4 h-4 text-rose-400" />
                        ) : bucket === 'Cancelled' ? (
                          <Ban className="w-4 h-4 text-slate-500" />
                        ) : (
                          <Clock className="w-4 h-4 text-amber-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {formatReadableDateRange(req.startDate, req.endDate)}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5" title={req.reason}>
                          {req.leaveType} Leave · {req.reason || 'Personal Leave'} ·{' '}
                          <span className="tabular-nums text-slate-300">
                            {req.days} {req.days === 1 ? 'day' : 'days'}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 pl-7 sm:pl-0 shrink-0">
                      {renderStatusLabel(req.status)}

                      <div className="flex items-center gap-1.5">
                        {(req.status === 'Approved' || req.status === 'Rejected') && (
                          <button
                            type="button"
                            onClick={() => setSlipRequest(req)}
                            className="px-2 py-1 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md transition inline-flex items-center gap-1"
                            title="Print Leave Slip"
                          >
                            <Printer className="w-3 h-3" />
                            <span>Slip</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setInspectMyRequest(req)}
                          className="px-2 py-1 text-[11px] font-medium text-slate-400 hover:text-white transition"
                        >
                          Details
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* BOTTOM RIGHT: LEAVE REQUESTS (SAME CATEGORY / TEAM COVERAGE) */}
        <div className="xl:col-span-6 bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">Leave Requests</h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Team coverage in {myCategory} · {currentEmployee.department}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAllPeersModal(true)}
              className="text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
            >
              <span>View All</span>
              <ArrowRightIcon className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-4">
            {/* Pending Leaves */}
            <div>
              <p className="text-[11px] font-semibold text-slate-400 mb-2">
                Pending Leaves ({peerPending.length})
              </p>
              {peerPending.length === 0 ? (
                <p className="text-[11px] text-slate-500 py-3 px-3 bg-slate-950/50 border border-slate-800/80 rounded-xl">
                  No pending colleague leave requests in {myCategory}.
                </p>
              ) : (
                <div className="divide-y divide-slate-800/80">
                  {peerPending.slice(0, 3).map(req => {
                    const peerEmp = employees.find(e => e.id === req.employeeId || e.empNo === req.empNo);
                    const initials = (req.employeeName || 'TM')
                      .split(/\s+/)
                      .slice(0, 2)
                      .map(w => w[0])
                      .join('')
                      .toUpperCase();
                    return (
                      <div key={req.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {peerEmp?.photoUrl ? (
                            <img
                              src={peerEmp.photoUrl}
                              alt={req.employeeName}
                              className="w-8 h-8 rounded-full object-cover border border-slate-700 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-[11px] font-bold text-slate-200 shrink-0">
                              {initials}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">{req.employeeName}</p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {req.designation || myCategory} · #{req.empNo || 'N/A'}
                            </p>
                          </div>
                        </div>

                        <div className="hidden sm:block min-w-0 max-w-[175px]">
                          <p className="text-xs text-slate-200 truncate">
                            {formatReadableDateRange(req.startDate, req.endDate)}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {req.leaveType} · {req.reason || 'Leave'}
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-xs text-slate-300 tabular-nums">
                            {String(req.days).padStart(2, '0')} {req.days === 1 ? 'day' : 'days'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setInspectPeerRequest(req)}
                            className="text-xs font-semibold text-orange-400 hover:text-orange-300 transition cursor-pointer"
                          >
                            View
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Leave History (Approved Colleagues) */}
            <div>
              <p className="text-[11px] font-semibold text-slate-400 mb-2">
                Leave History ({peerHistory.length})
              </p>
              {peerHistory.length === 0 ? (
                <p className="text-[11px] text-slate-500 py-3 px-3 bg-slate-950/50 border border-slate-800/80 rounded-xl">
                  No approved colleague leave records in {myCategory} yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-800/80">
                  {peerHistory.slice(0, 3).map(req => {
                    const peerEmp = employees.find(e => e.id === req.employeeId || e.empNo === req.empNo);
                    const initials = (req.employeeName || 'TM')
                      .split(/\s+/)
                      .slice(0, 2)
                      .map(w => w[0])
                      .join('')
                      .toUpperCase();
                    return (
                      <div key={req.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {peerEmp?.photoUrl ? (
                            <img
                              src={peerEmp.photoUrl}
                              alt={req.employeeName}
                              className="w-8 h-8 rounded-full object-cover border border-slate-700 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-[11px] font-bold text-slate-200 shrink-0">
                              {initials}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">{req.employeeName}</p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {req.designation || myCategory} · #{req.empNo || 'N/A'}
                            </p>
                          </div>
                        </div>

                        <div className="hidden sm:block min-w-0 max-w-[175px]">
                          <p className="text-xs text-slate-200 truncate">
                            {formatReadableDateRange(req.startDate, req.endDate)}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {req.leaveType} · {req.reason || 'Approved Leave'}
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-xs text-slate-300 tabular-nums">
                            {String(req.days).padStart(2, '0')} {req.days === 1 ? 'day' : 'days'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setInspectPeerRequest(req)}
                            className="text-xs font-medium text-slate-400 hover:text-white transition cursor-pointer"
                          >
                            View
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* MODAL: APPLY FOR LEAVE */}
      {showApplyModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitLeave}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl my-6"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">Apply for Leave</h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {currentEmployee.name} · #{currentEmployee.empNo} · Available Balance:{' '}
                  <strong className="text-orange-400">{accrualResult.leaveBalance.toFixed(1)} days</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowApplyModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {applyError && (
              <div className="p-3 bg-rose-950/60 border border-rose-500/40 rounded-xl text-xs text-rose-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{applyError}</span>
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Leave Type</label>
                  <select
                    value={applyForm.leaveType}
                    onChange={e => {
                      const lt = e.target.value as LeaveRequest['leaveType'];
                      setApplyForm(prev => ({
                        ...prev,
                        leaveType: lt,
                        payType: lt === 'Unpaid' ? 'Loss of Pay' : prev.payType === 'Loss of Pay' ? 'Paid Leave' : prev.payType
                      }));
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="Annual">Annual Leave (Art. 79)</option>
                    <option value="Sick">Sick Leave (Art. 82)</option>
                    <option value="Emergency">Emergency Leave</option>
                    <option value="Casual">Casual Leave</option>
                    <option value="Hajj">Hajj Leave (Art. 83)</option>
                    <option value="Maternity">Maternity Leave (Art. 96)</option>
                    <option value="Unpaid">Unpaid Leave (LOP)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Pay Deduction Mode</label>
                  <select
                    value={applyForm.payType}
                    onChange={e => {
                      const pt = e.target.value as 'Paid Leave' | 'Loss of Pay' | 'Partial';
                      setApplyForm(prev => ({
                        ...prev,
                        payType: pt,
                        paidDays: pt === 'Loss of Pay' ? 0 : requestedDays,
                        unpaidDays: pt === 'Loss of Pay' ? requestedDays : 0
                      }));
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="Paid Leave">Paid Leave (Uses Balance)</option>
                    <option value="Loss of Pay">Loss of Pay (Unpaid)</option>
                    <option value="Partial">Split / Partial (Paid + Unpaid)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Start Date</label>
                  <input
                    type="date"
                    value={applyForm.startDate}
                    onChange={e => setApplyForm(prev => ({ ...prev, startDate: e.target.value }))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">End Date</label>
                  <input
                    type="date"
                    value={applyForm.endDate}
                    onChange={e => setApplyForm(prev => ({ ...prev, endDate: e.target.value }))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono"
                    required
                  />
                </div>
              </div>

              {applyForm.payType === 'Partial' && (
                <div className="grid grid-cols-2 gap-3 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                  <div>
                    <label className="block text-emerald-400 mb-1 font-medium">Paid Days</label>
                    <input
                      type="number"
                      min={0}
                      max={requestedDays}
                      value={applyForm.paidDays}
                      onChange={e => {
                        const p = Math.max(0, Math.min(requestedDays, Number(e.target.value) || 0));
                        setApplyForm(prev => ({ ...prev, paidDays: p, unpaidDays: Math.max(0, requestedDays - p) }));
                      }}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-rose-400 mb-1 font-medium">Unpaid (LOP) Days</label>
                    <input
                      type="number"
                      min={0}
                      max={requestedDays}
                      value={applyForm.unpaidDays}
                      onChange={e => {
                        const u = Math.max(0, Math.min(requestedDays, Number(e.target.value) || 0));
                        setApplyForm(prev => ({ ...prev, unpaidDays: u, paidDays: Math.max(0, requestedDays - u) }));
                      }}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between px-3 py-2 bg-slate-950/70 rounded-xl border border-slate-800">
                <span className="text-slate-400">Requested Duration</span>
                <span className="font-mono font-bold text-orange-400 tabular-nums">
                  {requestedDays} calendar day{requestedDays === 1 ? '' : 's'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Work Handover Colleague</label>
                  <input
                    type="text"
                    value={applyForm.handoverTo}
                    onChange={e => setApplyForm(prev => ({ ...prev, handoverTo: e.target.value }))}
                    placeholder="Colleague name"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Contact During Leave</label>
                  <input
                    type="text"
                    value={applyForm.contactNumberWhileOnLeave}
                    onChange={e =>
                      setApplyForm(prev => ({ ...prev, contactNumberWhileOnLeave: e.target.value }))
                    }
                    placeholder="+974 ..."
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Reason / Notes</label>
                <textarea
                  rows={2}
                  value={applyForm.reason}
                  onChange={e => setApplyForm(prev => ({ ...prev, reason: e.target.value }))}
                  placeholder="Describe purpose of leave..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                  required
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowApplyModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Submit Application</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: MY LEAVE DETAILS */}
      {inspectMyRequest && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  {inspectMyRequest.leaveType} Leave Application
                </h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5">
                  {formatReadableDateRange(inspectMyRequest.startDate, inspectMyRequest.endDate)} ·{' '}
                  {inspectMyRequest.days} days
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInspectMyRequest(null);
                  setCancelConfirmId(null);
                }}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Status</span>
                <span className="font-semibold text-white">{inspectMyRequest.status}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Pay Classification</span>
                <span className="text-slate-200">{inspectMyRequest.payType || 'Paid Leave'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Handover Colleague</span>
                <span className="text-slate-200">{inspectMyRequest.handoverTo || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 block mb-1">Reason</span>
                <p className="text-slate-200">{inspectMyRequest.reason || '—'}</p>
              </div>
            </div>

            {inspectMyRequest.approvalHistory && inspectMyRequest.approvalHistory.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  Approval Timeline
                </p>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {inspectMyRequest.approvalHistory.map((step, i) => (
                    <div
                      key={i}
                      className="p-2.5 bg-slate-950/60 border border-slate-800 rounded-lg text-[11px] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-200 truncate">
                          {step.stage} · {step.action}
                        </p>
                        <p className="text-slate-400 truncate">
                          {step.approverName} ({step.role})
                        </p>
                      </div>
                      <span className="font-mono text-slate-500 shrink-0">{step.date}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
              <div>
                {formatLeaveStatusLabel(inspectMyRequest.status) === 'Pending' &&
                  (cancelConfirmId === inspectMyRequest.id ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCancelPendingRequest(inspectMyRequest)}
                        className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold"
                      >
                        Confirm Withdraw
                      </button>
                      <button
                        type="button"
                        onClick={() => setCancelConfirmId(null)}
                        className="px-2.5 py-1.5 bg-slate-800 text-slate-300 rounded-lg text-xs"
                      >
                        Keep
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setCancelConfirmId(inspectMyRequest.id)}
                      className="px-3 py-1.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 rounded-lg text-xs font-semibold"
                    >
                      Withdraw Request
                    </button>
                  ))}
              </div>

              <div className="flex items-center gap-2">
                {(inspectMyRequest.status === 'Approved' || inspectMyRequest.status === 'Rejected') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSlipRequest(inspectMyRequest);
                      setInspectMyRequest(null);
                    }}
                    className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Open Leave Slip</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setInspectMyRequest(null);
                    setCancelConfirmId(null);
                  }}
                  className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: READ-ONLY TEAM COVERAGE VIEW (NO CONFIDENTIAL SALARY) */}
      {inspectPeerRequest && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-200">
                  <User className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">{inspectPeerRequest.employeeName}</h3>
                  <p className="text-[11px] text-slate-400">
                    {inspectPeerRequest.designation || resolveRequestCanonicalCategory(inspectPeerRequest, employees)} ·{' '}
                    #{inspectPeerRequest.empNo || 'N/A'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectPeerRequest(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Category / Department</span>
                <span className="text-slate-200">
                  {resolveRequestCanonicalCategory(inspectPeerRequest, employees)} · {inspectPeerRequest.department}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Leave Schedule</span>
                <span className="font-mono text-white">
                  {formatReadableDateRange(inspectPeerRequest.startDate, inspectPeerRequest.endDate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Duration</span>
                <span className="font-mono text-slate-200">{inspectPeerRequest.days} days</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Leave Type</span>
                <span className="text-slate-200">{inspectPeerRequest.leaveType}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Status</span>
                {renderStatusLabel(inspectPeerRequest.status)}
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Handover Backup</span>
                <span className="text-slate-200">{inspectPeerRequest.handoverTo || 'Assigned'}</span>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInspectPeerRequest(null)}
                className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: VIEW ALL PEER LEAVE REQUESTS */}
      {showAllPeersModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-orange-400" />
                <div>
                  <h3 className="text-base font-bold text-white">
                    Team Leave Schedule ({myCategory})
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    All pending & approved leave requests for your category/department
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAllPeersModal(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto divide-y divide-slate-800/80 pr-1">
              {peerRequests.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No colleague leave applications found in {myCategory}.
                </div>
              ) : (
                peerRequests.map(req => (
                  <div key={req.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-white">
                        {req.employeeName}{' '}
                        <span className="text-slate-400 font-mono font-normal">#{req.empNo || 'N/A'}</span>
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {req.department} · {formatReadableDateRange(req.startDate, req.endDate)} ({req.days}d ·{' '}
                        {req.leaveType})
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      {renderStatusLabel(req.status)}
                      <button
                        type="button"
                        onClick={() => {
                          setShowAllPeersModal(false);
                          setInspectPeerRequest(req);
                        }}
                        className="text-orange-400 hover:text-orange-300 font-semibold"
                      >
                        View
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* APPROVED / REJECTED LEAVE SLIP MODAL */}
      {slipRequest && (
        <ApprovedLeaveApplicationSlipModal
          isOpen={true}
          onClose={() => setSlipRequest(null)}
          request={slipRequest}
          employee={currentEmployee}
          company={company}
          leaveBalanceInfo={accrualResult}
        />
      )}
    </div>
  );
};
