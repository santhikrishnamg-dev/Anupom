import React, { useState, useMemo, useEffect } from 'react';
import { useHR } from '../context/HRContext';
import { AttendanceRecord, AttendanceRegularizationRecord, BiometricSettings, Employee, isHRAuthorizedUser } from '../types';
import { 
  Fingerprint, 
  Clock, 
  Search, 
  Plus, 
  RefreshCw, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  Sliders, 
  Server, 
  Calendar, 
  Edit3, 
  Cpu, 
  Info, 
  Check, 
  UserCheck,
  UserX,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  CalendarDays,
  CalendarCheck,
  RotateCcw,
  Users,
  User,
  CalendarRange,
  Trash2,
  FileSpreadsheet,
  Layers,
  ArrowRight,
  DollarSign,
  AlertCircle,
  ShieldAlert,
  Download,
  FileDown,
  Printer,
  History,
  CheckCheck,
  FileText,
  ShieldCheck,
  HelpCircle,
  Filter,
  Activity,
  Lock,
  ArrowLeft
} from 'lucide-react';
import { PdfDownloadIcon, ExcelDownloadIcon } from './FileDownloadIcons';
import { 
  exportMonthlyTimesheetToExcel, 
  exportMonthlyTimesheetToPDF, 
  printMonthlyTimesheet, 
  calculateWorkforceTimesheet 
} from '../utils/timesheetExportUtils';
import {
  findApprovedLeaveForEmployeeOnDate,
  getLeaveTypeMeta,
  LeaveTypeDisplayMeta
} from '../utils/leaveAttendanceUtils';
import {
  getQatarTodayISO,
  getQatarYearMonth,
  daysInCalendarMonth,
  addDaysISO,
  parseISODateParts,
  formatISODateParts,
  isEmployeeRecordActive
} from '../utils/qatarDateMoney';
import { AttendanceStatusCard } from './AttendanceStatusCard';
import {
  DailyRosterBulkTimeBar,
} from './attendance/DailyRosterBulkTimeBar';
import {
  classifyDayType,
} from '../utils/timesheetEngine';
import {
  computeAttendanceShiftBreakdown,
  formatShiftOtSummary,
  getDefaultShiftTimesForStatus,
  getEffectiveDayDisplayStatus,
  isValidClockTime,
  shiftHoursToCheckOut,
} from '../utils/attendanceFridayShiftUtils';

interface AttendanceViewProps {
  setActiveTabProp?: (tab: string) => void;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({ setActiveTabProp }) => {
  const { 
    attendanceRecords, 
    addAttendanceRecord, 
    updateAttendanceRecord,
    deleteAttendanceRecord,
    setEmployeeAttendanceStatus,
    regularizationHistory,
    regularizeAttendance,
    approveRegularizationRequest,
    rejectRegularizationRequest,
    revertRegularization,
    leaveRequests,
    holidays,
    biometricSettings, 
    updateBiometricSettings, 
    triggerBiometricSync, 
    employees, 
    departments,
    currentUser, 
    currentRole,
    canViewSalary,
    selectedAttendanceMonth,
    setSelectedAttendanceMonth,
    selectedPayrollMonth,
    selectedPayrollYear
  } = useHR();

  const canViewFinancial = canViewSalary(currentRole, currentUser);
  const canApproveRegAndOt = isHRAuthorizedUser(currentRole, currentUser);

  // Navigation Sub Views: Roster, Monthly Timesheet, Individual Monthly Calendar, Hardware Punch Logs, or Employee Reg/OT Requests
  const [activeTab, setActiveTab] = useState<'roster' | 'timesheet' | 'individual' | 'logs' | 'requests'>('roster');

  // Filters & State
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDept, setSelectedDept] = useState('All');
  const [selectedSource, setSelectedSource] = useState<'All' | 'biometric' | 'manual'>('All');
  const [selectedDate, setSelectedDate] = useState(() => getQatarTodayISO());
  const [rosterFilter, setRosterFilter] = useState<'All' | 'Absent' | 'Present' | 'Week Off' | 'Leave' | 'Late' | 'Half Day' | 'GP Expiry' | 'Sick Leave'>('All');
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [showOnlyUnpunched, setShowOnlyUnpunched] = useState(false);
  const [rosterClientFilter, setRosterClientFilter] = useState<string>('All');
  const [rosterProjectFilter, setRosterProjectFilter] = useState<string>('All');
  const [rosterSiteFilter, setRosterSiteFilter] = useState<string>('All');
  const [rosterLocationFilter, setRosterLocationFilter] = useState<string>('All');

  // Active staff list (excludes separated/inactive employees while retaining On Leave active staff)
  const activeStaff = useMemo(() => {
    return employees.filter(isEmployeeRecordActive);
  }, [employees]);

  // Monthly Timesheet View State (defaults to current Qatar month, synchronized with Payroll)
  const [timesheetMonth, setTimesheetMonth] = useState(() => selectedAttendanceMonth || getQatarYearMonth());

  useEffect(() => {
    if (selectedAttendanceMonth && selectedAttendanceMonth !== timesheetMonth) {
      setTimesheetMonth(selectedAttendanceMonth);
    }
  }, [selectedAttendanceMonth]);
  const [timesheetDept, setTimesheetDept] = useState('All');
  const [timesheetSearch, setTimesheetSearch] = useState('');
  const [timesheetFilter, setTimesheetFilter] = useState<'All' | 'Regularized' | 'Absent' | 'Leave'>('All');
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExportingPDF, setIsExportingPDF] = useState(false);

  // Regularization Modal & Audit History State
  const [showRegularizeModal, setShowRegularizeModal] = useState(false);
  const [showRegularizeHistoryModal, setShowRegularizeHistoryModal] = useState(false);
  const [regularizeForm, setRegularizeForm] = useState<{
    employeeId: string;
    date: string;
    requestedStatus: AttendanceRecord['status'];
    adjustedCheckIn: string;
    adjustedCheckOut: string;
    reason: string;
    customReason: string;
    remarks: string;
    approver: string;
  }>(() => ({
    employeeId: employees.find(isEmployeeRecordActive)?.id || employees[0]?.id || '',
    date: getQatarTodayISO(),
    requestedStatus: 'Present',
    adjustedCheckIn: '08:00',
    adjustedCheckOut: '17:00',
    reason: 'Client Site Visit / Direct Field Reporting',
    customReason: '',
    remarks: '',
    approver: `${currentUser.name} (${currentRole})`
  }));

  // Individual Monthly Calendar View State
  const [selectedIndividualId, setSelectedIndividualId] = useState<string>(
    () => employees.find(isEmployeeRecordActive)?.id || employees[0]?.id || ''
  );
  const [calendarMonth, setCalendarMonth] = useState(() => selectedAttendanceMonth || getQatarYearMonth());
  const [calendarSearch, setCalendarSearch] = useState('');

  // Modals & Feedback
  const [showManualModal, setShowManualModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showIndividualModal, setShowIndividualModal] = useState(false);
  const [pendingDeleteRecord, setPendingDeleteRecord] = useState<AttendanceRecord | null>(null);
  const [editingLogRecord, setEditingLogRecord] = useState<AttendanceRecord | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Individual Employee Record Edit Modal Form
  const [individualEditForm, setIndividualEditForm] = useState<{
    employeeId: string;
    employeeName: string;
    empNo: string;
    date: string;
    status: AttendanceRecord['status'];
    checkIn: string;
    checkOut: string;
    breakHours: number;
    shiftHoursInput: string;
    absenceReason: string;
    notes: string;
  }>({
    employeeId: '',
    employeeName: '',
    empNo: '',
    date: selectedDate,
    status: 'Absent',
    checkIn: '--:--',
    checkOut: '--:--',
    breakHours: 0,
    shiftHoursInput: '',
    absenceReason: 'Unexcused Absence / AWOL',
    notes: ''
  });

  // Manual Log Form (Toolbar Quick Add)
  const [manualForm, setManualForm] = useState(() => ({
    employeeId: employees.find(isEmployeeRecordActive)?.id || employees[0]?.id || '',
    date: selectedDate,
    checkIn: '08:00',
    checkOut: '17:00',
    status: 'Present' as AttendanceRecord['status'],
    notes: 'Site supervisor manual attendance sign-in'
  }));

  // Settings local form
  const [settingsForm, setSettingsForm] = useState<BiometricSettings>(biometricSettings);

  // Helper date navigation (calendar-exact without local-timezone drift)
  const navigateDay = (offset: number) => {
    const newStr = addDaysISO(selectedDate, offset);
    setSelectedDate(newStr);
    setSelectedEmpIds([]);
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4500);
  };

  // Helper to check if an employee+date is locked by an Approved Leave in Leave Management
  const getLockedLeaveInfo = (
    emp: Pick<Employee, 'id' | 'empNo'> | { employeeId?: string; empNo?: string } | undefined | null,
    targetDate: string,
    rec?: AttendanceRecord | null
  ): { leave: ReturnType<typeof findApprovedLeaveForEmployeeOnDate>; meta: LeaveTypeDisplayMeta } | null => {
    if (!emp || !targetDate) return null;
    const liveApproved = findApprovedLeaveForEmployeeOnDate(leaveRequests, emp, targetDate);
    if (liveApproved) {
      return {
        leave: liveApproved,
        meta: getLeaveTypeMeta(liveApproved.leaveType, liveApproved.payType)
      };
    }
    if (rec && (rec.isLockedByApprovedLeave || rec.approvedLeaveId)) {
      return {
        leave: undefined,
        meta: getLeaveTypeMeta(rec.approvedLeaveType, rec.approvedLeavePayType)
      };
    }
    return null;
  };

  const getLeaveBadgeClasses = (tone: LeaveTypeDisplayMeta['colorTone']) => {
    switch (tone) {
      case 'teal':
        return 'bg-teal-500/20 text-teal-300 border-teal-500/40';
      case 'orange':
        return 'bg-orange-500/20 text-orange-300 border-orange-500/40';
      case 'amber':
        return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
      case 'pink':
        return 'bg-pink-500/20 text-pink-300 border-pink-500/40';
      case 'indigo':
        return 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40';
      case 'emerald':
        return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
      case 'slate':
        return 'bg-slate-600/30 text-slate-200 border-slate-500/40';
      case 'cyan':
        return 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40';
      case 'sky':
      default:
        return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
    }
  };

  // Selected individual employee object for Monthly Calendar
  const selectedIndividualEmp = useMemo(() => {
    return employees.find(e => e.id === selectedIndividualId) || activeStaff[0] || employees[0];
  }, [employees, activeStaff, selectedIndividualId]);

  // Target employee and existing attendance record in Regularization modal
  const regularizeModalEmp = useMemo(() => {
    return employees.find(e => e.id === regularizeForm.employeeId || e.empNo === regularizeForm.employeeId) || employees[0];
  }, [employees, regularizeForm.employeeId]);

  const regularizeModalRec = useMemo(() => {
    if (!regularizeModalEmp) return null;
    return attendanceRecords.find(
      r => (r.employeeId === regularizeModalEmp.id || r.empNo === regularizeModalEmp.empNo) && r.date === regularizeForm.date
    );
  }, [regularizeModalEmp, regularizeForm.date, attendanceRecords]);

  const regularizeModalLockedLeave = useMemo(() => {
    return getLockedLeaveInfo(regularizeModalEmp, regularizeForm.date, regularizeModalRec);
  }, [regularizeModalEmp, regularizeForm.date, regularizeModalRec, leaveRequests]);

  const manualModalLockedLeave = useMemo(() => {
    const emp = employees.find(e => e.id === manualForm.employeeId || e.empNo === manualForm.employeeId);
    if (!emp) return null;
    const rec = attendanceRecords.find(r => (r.employeeId === emp.id || r.empNo === emp.empNo) && r.date === manualForm.date);
    return getLockedLeaveInfo(emp, manualForm.date, rec);
  }, [employees, manualForm.employeeId, manualForm.date, attendanceRecords, leaveRequests]);

  const individualModalLockedLeave = useMemo(() => {
    if (!individualEditForm.employeeId || !individualEditForm.date) return null;
    const rec = attendanceRecords.find(
      r => (r.employeeId === individualEditForm.employeeId || r.empNo === individualEditForm.empNo) && r.date === individualEditForm.date
    );
    return getLockedLeaveInfo({ employeeId: individualEditForm.employeeId, empNo: individualEditForm.empNo }, individualEditForm.date, rec);
  }, [individualEditForm.employeeId, individualEditForm.empNo, individualEditForm.date, attendanceRecords, leaveRequests]);

  // Regularization history search
  const [historySearch, setHistorySearch] = useState('');
  const filteredRegularizationHistory = useMemo(() => {
    if (!historySearch.trim()) return regularizationHistory;
    const q = historySearch.toLowerCase();
    return regularizationHistory.filter(h => 
      h.employeeName.toLowerCase().includes(q) ||
      h.empNo.toLowerCase().includes(q) ||
      h.reason.toLowerCase().includes(q) ||
      h.department.toLowerCase().includes(q) ||
      h.date.includes(q)
    );
  }, [regularizationHistory, historySearch]);

  // Employee Regularisation & OT Approval Inbox State
  const [reqFilterStatus, setReqFilterStatus] = useState<'Pending' | 'All' | 'Approved' | 'Rejected'>('Pending');
  const [reqSearch, setReqSearch] = useState('');
  const [reviewingReq, setReviewingReq] = useState<AttendanceRegularizationRecord | null>(null);
  const [reviewForm, setReviewForm] = useState<{
    requestedStatus: AttendanceRecord['status'];
    adjustedCheckIn: string;
    adjustedCheckOut: string;
    requestedNormalOtHours: string;
    requestedSpecialOtHours: string;
    hrRemarks: string;
  }>({
    requestedStatus: 'Present',
    adjustedCheckIn: '08:00',
    adjustedCheckOut: '17:00',
    requestedNormalOtHours: '0',
    requestedSpecialOtHours: '0',
    hrRemarks: ''
  });
  const [rejectingReq, setRejectingReq] = useState<AttendanceRegularizationRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  useEffect(() => {
    const hasModal = Boolean(
      pendingDeleteRecord ||
      rejectingReq ||
      reviewingReq ||
      showRegularizeHistoryModal ||
      showRegularizeModal ||
      showSettingsModal ||
      showManualModal ||
      showIndividualModal
    );
    if (!hasModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingDeleteRecord) { setPendingDeleteRecord(null); return; }
      if (rejectingReq) { setRejectingReq(null); return; }
      if (reviewingReq) { setReviewingReq(null); return; }
      if (showRegularizeHistoryModal) { setShowRegularizeHistoryModal(false); return; }
      if (showRegularizeModal) { setShowRegularizeModal(false); return; }
      if (showSettingsModal) { setShowSettingsModal(false); return; }
      if (showManualModal) { setShowManualModal(false); return; }
      if (showIndividualModal) { setShowIndividualModal(false); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    pendingDeleteRecord,
    rejectingReq,
    reviewingReq,
    showRegularizeHistoryModal,
    showRegularizeModal,
    showSettingsModal,
    showManualModal,
    showIndividualModal
  ]);

  const pendingRegRequests = useMemo(
    () => regularizationHistory.filter(r => r.status === 'Pending'),
    [regularizationHistory]
  );

  const filteredRequestsInbox = useMemo(() => {
    return regularizationHistory
      .filter(r => (reqFilterStatus === 'All' ? true : r.status === reqFilterStatus))
      .filter(r => {
        if (!reqSearch.trim()) return true;
        const q = reqSearch.toLowerCase();
        return (
          r.employeeName.toLowerCase().includes(q) ||
          r.empNo.toLowerCase().includes(q) ||
          r.department.toLowerCase().includes(q) ||
          r.reason.toLowerCase().includes(q) ||
          r.date.includes(q)
        );
      })
      .sort((a, b) => (b.appliedAt || b.date || '').localeCompare(a.appliedAt || a.date || ''));
  }, [regularizationHistory, reqFilterStatus, reqSearch]);

  const handleOpenReviewReqModal = (req: AttendanceRegularizationRecord) => {
    setReviewingReq(req);
    setReviewForm({
      requestedStatus: req.requestedStatus || 'Present',
      adjustedCheckIn: req.adjustedCheckIn || '08:00',
      adjustedCheckOut: req.adjustedCheckOut || '17:00',
      requestedNormalOtHours: String(req.requestedNormalOtHours ?? 0),
      requestedSpecialOtHours: String(req.requestedSpecialOtHours ?? 0),
      hrRemarks: req.hrRemarks || ''
    });
  };

  const handleConfirmApproveReq = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingReq) return;
    const normOt = Math.max(0, parseFloat(reviewForm.requestedNormalOtHours) || 0);
    const specOt = Math.max(0, parseFloat(reviewForm.requestedSpecialOtHours) || 0);
    approveRegularizationRequest(reviewingReq.id, {
      requestedStatus: reviewForm.requestedStatus,
      adjustedCheckIn: reviewForm.adjustedCheckIn,
      adjustedCheckOut: reviewForm.adjustedCheckOut,
      requestedNormalOtHours: normOt,
      requestedSpecialOtHours: specOt,
      hrRemarks: reviewForm.hrRemarks
    });
    showToast(
      `✅ Approved ${reviewingReq.requestType || 'Attendance'} request for ${reviewingReq.employeeName} (${reviewingReq.date})${normOt + specOt > 0 ? ` — +${normOt + specOt}h OT synced to Payroll & WPS.` : ' — Attendance updated.'}`
    );
    setReviewingReq(null);
  };

  const handleQuickApproveReq = (req: AttendanceRegularizationRecord) => {
    approveRegularizationRequest(req.id);
    const otSum = (Number(req.requestedNormalOtHours) || 0) + (Number(req.requestedSpecialOtHours) || 0);
    showToast(
      `✅ Approved ${req.requestType || 'Attendance'} request for ${req.employeeName} (${req.date})${otSum > 0 ? ` — +${otSum}h OT synced to Payroll & WPS.` : ' — Attendance updated.'}`
    );
  };

  const handleConfirmRejectReq = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingReq) return;
    rejectRegularizationRequest(rejectingReq.id, rejectReason.trim() || 'Declined by HR');
    showToast(`❌ Declined ${rejectingReq.requestType || 'Attendance'} request for ${rejectingReq.employeeName} (${rejectingReq.date}).`);
    setRejectingReq(null);
    setRejectReason('');
  };

  /**
   * Map of explicit attendance records for the selected date.
   * Latest record wins cleanly.
   */
  const dateRecordsMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    // Iterate from end to start so newest records take precedence
    for (let i = attendanceRecords.length - 1; i >= 0; i--) {
      const r = attendanceRecords[i];
      if (r.date === selectedDate) {
        if (r.employeeId && !map.has(r.employeeId)) map.set(r.employeeId, r);
        if (r.empNo && !map.has(r.empNo)) map.set(r.empNo, r);
      }
    }
    return map;
  }, [attendanceRecords, selectedDate]);

  const selectedDayType = useMemo(() => classifyDayType(selectedDate, holidays), [selectedDate, holidays]);
  const isSelectedDateFriday = selectedDayType === 'Friday';
  const isSelectedDateHoliday = selectedDayType === 'Public Holiday';

  /**
   * Determine effective status for an employee on selectedDate:
   * - On Fridays, DEFAULT IS 'Week Off' (no worked hours, no OT).
   * - On regular days, DEFAULT IS 'Present' (08:00 - 17:00).
   * - Returns explicit record status if exists.
   */
  const getEmpEffectiveStatus = (emp: Employee, targetDate: string = selectedDate): AttendanceRecord['status'] => {
    const rec = targetDate === selectedDate
      ? (dateRecordsMap.get(emp.id) || dateRecordsMap.get(emp.empNo))
      : attendanceRecords.find(r => (r.employeeId === emp.id || r.empNo === emp.empNo) && r.date === targetDate);
    if (getLockedLeaveInfo(emp, targetDate, rec)) {
      return 'On Leave';
    }
    return rec ? rec.status : 'Present';
  };

  // KPI Metrics Calculation (On Fridays, unrecorded staff count as Week Off, NOT Present)
  const { presentCountToday, weekOffCountToday, absentCountToday, onLeaveCountToday, lateCountToday, halfDayCountToday, gpExpiryCountToday, sickLeaveCountToday } = useMemo(() => {
    let absent = 0;
    let leave = 0;
    let late = 0;
    let halfDay = 0;
    let gpExpiry = 0;
    let sickLeave = 0;
    let present = 0;
    let weekOff = 0;

    activeStaff.forEach(emp => {
      const rec = dateRecordsMap.get(emp.id) || dateRecordsMap.get(emp.empNo);
      const lockedLeave = getLockedLeaveInfo(emp, selectedDate, rec);
      if (lockedLeave) {
        leave++;
      } else if (!rec) {
        if (isSelectedDateFriday) {
          weekOff++;
        } else {
          present++;
        }
      } else if (rec.status === 'Present') {
        present++;
      } else if (rec.status === 'Absent') {
        absent++;
      } else if (rec.status === 'On Leave') {
        leave++;
      } else if (rec.status === 'Late') {
        late++;
        present++; // Late is attended
      } else if (rec.status === 'Half Day') {
        halfDay++;
        present++;
      } else if (rec.status === 'GP Expiry') {
        gpExpiry++;
        present++;
      } else if (rec.status === 'Sick Leave' || (rec.status as string) === 'SL') {
        sickLeave++;
        present++;
      }
    });

    return {
      presentCountToday: present,
      weekOffCountToday: weekOff,
      absentCountToday: absent,
      onLeaveCountToday: leave,
      lateCountToday: late,
      halfDayCountToday: halfDay,
      gpExpiryCountToday: gpExpiry,
      sickLeaveCountToday: sickLeave
    };
  }, [activeStaff, dateRecordsMap, leaveRequests, selectedDate, isSelectedDateFriday]);

  /**
   * Core Helper: Set/Update attendance status for an individual employee on any target date.
   * Immediately updates attendance records and propagates to Payroll calculations.
   */
  const handleQuickSetStatus = (
    emp: Employee, 
    targetDate: string, 
    status: AttendanceRecord['status'],
    notes?: string
  ) => {
    const rec = targetDate === selectedDate
      ? (dateRecordsMap.get(emp.id) || dateRecordsMap.get(emp.empNo))
      : attendanceRecords.find(r => (r.employeeId === emp.id || r.empNo === emp.empNo) && r.date === targetDate);
    const lockedLeave = getLockedLeaveInfo(emp, targetDate, rec);
    if (lockedLeave) {
      showToast(`🔒 ${emp.name} has an Approved ${lockedLeave.meta.label} (${lockedLeave.meta.code}) on ${targetDate}. Editing is locked in Attendance & Clock.`);
      return;
    }

    const totalMonthlySalary = (emp.basicSalary || 0) + (emp.housingAllowance || 0) + (emp.foodAllowance || 0) + (emp.transportAllowance || 0) + (emp.otherAllowance || 0);
    const dailyWage = totalMonthlySalary ? Math.round((totalMonthlySalary / 30) * 100) / 100 : 0;
    const targetDayType = classifyDayType(targetDate, holidays);
    const isOffDay = targetDayType === 'Friday' || targetDayType === 'Public Holiday';
    const defaults = getDefaultShiftTimesForStatus(targetDate, status, holidays);
    const breakdown = computeAttendanceShiftBreakdown({
      dateISO: targetDate,
      holidays,
      statusOverride: status,
      checkInOverride: defaults.checkIn,
      checkOutOverride: defaults.checkOut,
      breakHoursOverride: defaults.breakHours,
    });
    
    setEmployeeAttendanceStatus(emp.id, targetDate, status, {
      checkIn: defaults.checkIn,
      checkOut: defaults.checkOut,
      breakHours: defaults.breakHours,
      workedHours: breakdown.totalHours,
      overtimeHours: breakdown.overtimeHours,
      notes: notes || (
        status === 'Absent' 
          ? `Marked ABSENT in Daily Roster on ${targetDate}` 
          : status === 'GP Expiry' 
          ? `Marked GP EXPIRY on ${targetDate} (Basic salary only)` 
          : (status === 'Sick Leave' || (status as string) === 'SL')
          ? `Marked SICK LEAVE (SL) on ${targetDate} (Basic salary only; allowances excluded as per GP Expiry rule)`
          : isOffDay && status === 'Present'
          ? `Marked Present on ${targetDayType} ${targetDate} — enter In/Out or shift hours to apply OT`
          : `Status set to ${status} on ${targetDate}`
      )
    });

    if (status === 'Absent') {
      showToast(`⚠️ ${emp.name} marked ABSENT on ${targetDate}. Auto-deducted in Payroll & WPS (-QAR ${dailyWage.toFixed(2)} unpaid leave).`);
    } else if (status === 'Half Day') {
      const halfWage = Math.round(dailyWage * 0.5 * 100) / 100;
      showToast(`⚡ ${emp.name} marked HALF DAY on ${targetDate}. Auto-deducted in Payroll & WPS (-QAR ${halfWage.toFixed(2)}).`);
    } else if (status === 'GP Expiry') {
      showToast(`🛡️ ${emp.name} marked GP EXPIRY on ${targetDate}. Eligible for Basic Salary only (OT & Allowances excluded).`);
    } else if (status === 'Sick Leave' || (status as string) === 'SL') {
      showToast(`💊 ${emp.name} marked SICK LEAVE (SL) on ${targetDate}. Eligible for Basic Salary only (OT & Allowances excluded as per GP Expiry rule).`);
    } else if (isOffDay && status === 'Present') {
      showToast(`ℹ️ ${emp.name} marked PRESENT on ${targetDayType} (${targetDate}). Enter In/Out or shift hours to activate ${targetDayType} OT.`);
    } else {
      showToast(`✅ ${emp.name} marked ${status.toUpperCase()} on ${targetDate}. Payroll & WPS synchronized.`);
    }
  };

  /**
   * Revert an employee on Friday/Holiday back to Week Off (0h worked, 0 OT)
   */
  const handleMarkEmployeeWeekOff = (emp: Employee, targetDate: string = selectedDate) => {
    const rec = targetDate === selectedDate
      ? (dateRecordsMap.get(emp.id) || dateRecordsMap.get(emp.empNo))
      : attendanceRecords.find(r => (r.employeeId === emp.id || r.empNo === emp.empNo) && r.date === targetDate);
    if (getLockedLeaveInfo(emp, targetDate, rec)) {
      showToast(`🔒 ${emp.name} has an Approved Leave on ${targetDate}. Editing is locked.`);
      return;
    }
    if (rec) {
      deleteAttendanceRecord(rec.id);
    }
    showToast(`🌙 ${emp.name} set to Week Off on ${targetDate} (0.00h, no OT).`);
  };

  /**
   * Open the detailed Individual Attendance Modal for an employee
   */
  const handleOpenIndividualModal = (emp: Employee, targetDate: string = selectedDate) => {
    const rec = targetDate === selectedDate
      ? (dateRecordsMap.get(emp.id) || dateRecordsMap.get(emp.empNo))
      : attendanceRecords.find(r => (r.employeeId === emp.id || r.empNo === emp.empNo) && r.date === targetDate);

    const lockedLeave = getLockedLeaveInfo(emp, targetDate, rec);
    if (lockedLeave) {
      showToast(`🔒 ${emp.name} is on Approved ${lockedLeave.meta.label} (${lockedLeave.meta.code}) on ${targetDate}. Not editable in Attendance & Clock.`);
      return;
    }

    const targetDayType = classifyDayType(targetDate, holidays);
    const currentStatus = rec ? rec.status : 'Present';
    const defaults = getDefaultShiftTimesForStatus(targetDate, currentStatus, holidays);
    const checkIn = rec?.checkIn && rec.checkIn !== '--:--' ? rec.checkIn : defaults.checkIn;
    const checkOut = rec?.checkOut && rec.checkOut !== '--:--' ? rec.checkOut : defaults.checkOut;
    const breakHours = rec?.breakHours !== undefined ? rec.breakHours : defaults.breakHours;
    const breakdown = computeAttendanceShiftBreakdown({
      dateISO: targetDate,
      holidays,
      rec,
      statusOverride: currentStatus,
      checkInOverride: checkIn,
      checkOutOverride: checkOut,
      breakHoursOverride: breakHours,
    });

    setIndividualEditForm({
      employeeId: emp.id,
      employeeName: emp.name,
      empNo: emp.empNo,
      date: targetDate,
      status: currentStatus,
      checkIn,
      checkOut,
      breakHours,
      shiftHoursInput: breakdown.totalHours > 0 ? String(breakdown.totalHours) : (targetDayType === 'Friday' ? '' : ''),
      absenceReason: rec?.notes?.includes('Reason:') ? rec.notes.split('Reason:')[1]?.trim() : (currentStatus === 'Absent' ? 'Unexcused Absence / AWOL' : ''),
      notes: rec?.notes || ''
    });
    setShowIndividualModal(true);
  };

  /**
   * Save Individual Modal
   */
  const handleSaveIndividualModal = (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find(e => e.id === individualEditForm.employeeId);
    if (!emp) return;

    const lockedLeave = getLockedLeaveInfo(emp, individualEditForm.date);
    if (lockedLeave) {
      showToast(`🔒 ${emp.name} has an Approved ${lockedLeave.meta.label} on ${individualEditForm.date}. Editing is locked.`);
      return;
    }

    const breakdown = computeAttendanceShiftBreakdown({
      dateISO: individualEditForm.date,
      holidays,
      statusOverride: individualEditForm.status,
      checkInOverride: individualEditForm.checkIn,
      checkOutOverride: individualEditForm.checkOut,
      breakHoursOverride: individualEditForm.breakHours,
    });

    const fullNotes = individualEditForm.status === 'Absent' && individualEditForm.absenceReason
      ? `Absent on ${individualEditForm.date} | Reason: ${individualEditForm.absenceReason}${individualEditForm.notes ? ' | ' + individualEditForm.notes : ''}`
      : (individualEditForm.notes || `Attendance record on ${individualEditForm.date}`);

    setEmployeeAttendanceStatus(emp.id, individualEditForm.date, individualEditForm.status, {
      checkIn: individualEditForm.status === 'Absent' || individualEditForm.status === 'On Leave' ? '--:--' : (individualEditForm.checkIn || '--:--'),
      checkOut: individualEditForm.status === 'Absent' || individualEditForm.status === 'On Leave' ? '--:--' : (individualEditForm.checkOut || '--:--'),
      breakHours: individualEditForm.breakHours,
      workedHours: breakdown.totalHours,
      overtimeHours: breakdown.overtimeHours,
      notes: fullNotes,
      source: 'manual'
    });

    setShowIndividualModal(false);
    showToast(`✅ Saved ${emp.name} (${individualEditForm.date} → ${individualEditForm.status} · ${formatShiftOtSummary(breakdown)}).`);
  };

  // Helper to jump months in Monthly Timesheet (Asia/Qatar anchored)
  const navigateTimesheetMonth = (offset: number) => {
    const qParts = parseISODateParts(getQatarTodayISO()) || { year: 2026, month: 1, day: 1 };
    const [yearStr, mIndexStr] = timesheetMonth.split('-');
    const year = parseInt(yearStr, 10) || qParts.year;
    const month = parseInt(mIndexStr, 10) || qParts.month;
    const totalMonths = year * 12 + (month - 1) + offset;
    const newYear = Math.floor(totalMonths / 12);
    const newMonth = String((((totalMonths % 12) + 12) % 12) + 1).padStart(2, '0');
    const newMonthStr = `${newYear}-${newMonth}`;
    setTimesheetMonth(newMonthStr);
    setSelectedAttendanceMonth(newMonthStr);
  };

  const selectPreviousMonth = () => navigateTimesheetMonth(-1);
  const selectCurrentMonth = () => {
    const cur = getQatarYearMonth();
    setTimesheetMonth(cur);
    setSelectedAttendanceMonth(cur);
  };

  // Computes the workforce monthly timesheet dataset
  const timesheetData = useMemo(() => {
    const qParts = parseISODateParts(getQatarTodayISO()) || { year: 2026, month: 1, day: 1 };
    const [yearStr, mIndexStr] = timesheetMonth.split('-');
    const year = parseInt(yearStr, 10) || qParts.year;
    const monthIndex = (parseInt(mIndexStr, 10) || qParts.month) - 1;

    let targetEmps = activeStaff;
    if (timesheetDept !== 'All') {
      targetEmps = targetEmps.filter(e => e.department === timesheetDept);
    }
    if (timesheetSearch.trim()) {
      const q = timesheetSearch.toLowerCase();
      targetEmps = targetEmps.filter(e => 
        e.name.toLowerCase().includes(q) || 
        e.empNo.toLowerCase().includes(q) || 
        e.designation.toLowerCase().includes(q)
      );
    }

    const { daysInfo, rows } = calculateWorkforceTimesheet(
      targetEmps,
      attendanceRecords,
      year,
      monthIndex,
      leaveRequests,
      holidays
    );

    let filteredRows = rows;
    if (timesheetFilter === 'Regularized') {
      filteredRows = rows.filter(r => r.totals.regularizedDays > 0);
    } else if (timesheetFilter === 'Absent') {
      filteredRows = rows.filter(r => r.totals.absentDays > 0);
    } else if (timesheetFilter === 'Leave') {
      filteredRows = rows.filter(r => r.totals.leaveDays > 0);
    }

    // Monthly summary stats across workforce
    const totalPaidDaysSum = Math.round(rows.reduce((sum, r) => sum + r.totals.paidDays, 0) * 10) / 10;
    const totalPresentDaysSum = Math.round(rows.reduce((sum, r) => sum + r.totals.presentDays, 0) * 10) / 10;
    const totalOffDaysSum = rows.reduce((sum, r) => sum + r.totals.weeklyOffDays, 0);
    const totalLeaveDaysSum = rows.reduce((sum, r) => sum + r.totals.leaveDays, 0);
    const totalAbsentDaysSum = rows.reduce((sum, r) => sum + r.totals.absentDays, 0);
    const totalHalfDaysSum = rows.reduce((sum, r) => sum + r.totals.halfDays, 0);
    const totalLateMarksSum = rows.reduce((sum, r) => sum + r.totals.lateMarks, 0);
    const totalRegularizedDaysSum = rows.reduce((sum, r) => sum + r.totals.regularizedDays, 0);

    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const monthName = monthNames[monthIndex] || 'August';

    return {
      daysInfo,
      rows: filteredRows,
      allRows: rows,
      year,
      monthIndex,
      monthName,
      stats: {
        totalStaff: rows.length,
        totalPaidDaysSum,
        totalPresentDaysSum,
        totalOffDaysSum,
        totalLeaveDaysSum,
        totalAbsentDaysSum,
        totalHalfDaysSum,
        totalLateMarksSum,
        totalRegularizedDaysSum
      }
    };
  }, [activeStaff, timesheetDept, timesheetSearch, timesheetFilter, timesheetMonth, attendanceRecords, leaveRequests, holidays]);

  // Export handlers
  const handleDownloadExcelTimesheet = async () => {
    setIsExportingExcel(true);
    try {
      await exportMonthlyTimesheetToExcel(
        activeStaff,
        attendanceRecords,
        timesheetMonth,
        undefined,
        timesheetDept,
        leaveRequests,
        holidays
      );
      showToast(`📊 Monthly Timesheet for ${timesheetMonth} downloaded as Excel (.xlsx).`);
    } catch (e) {
      console.error(e);
      showToast("❌ Failed downloading Excel timesheet.");
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleDownloadPDFTimesheet = () => {
    setIsExportingPDF(true);
    try {
      exportMonthlyTimesheetToPDF(
        activeStaff,
        attendanceRecords,
        timesheetMonth,
        undefined,
        timesheetDept,
        leaveRequests,
        holidays
      );
      showToast(`📄 Monthly Timesheet for ${timesheetMonth} downloaded as PDF.`);
    } catch (e) {
      console.error(e);
      showToast("❌ Failed downloading PDF timesheet.");
    } finally {
      setIsExportingPDF(false);
    }
  };

  const handlePrintTimesheet = () => {
    printMonthlyTimesheet(
      activeStaff,
      attendanceRecords,
      timesheetMonth,
      undefined,
      timesheetDept,
      leaveRequests,
      holidays
    );
    showToast(`🖨️ Opening print preview for Monthly Timesheet (${timesheetMonth}).`);
  };

  // Regularization actions
  const handleOpenRegularizeModal = (emp?: Employee, targetDate?: string) => {
    const targetEmp = emp || activeStaff.find(e => e.id === selectedIndividualId) || activeStaff[0] || employees[0];
    if (!targetEmp) return;
    const dateToUse = targetDate || selectedDate;
    
    // Look up existing record
    const existingRec = attendanceRecords.find(
      r => (r.employeeId === targetEmp.id || r.empNo === targetEmp.empNo) && r.date === dateToUse
    );

    if (emp && targetDate) {
      const lockedLeave = getLockedLeaveInfo(targetEmp, dateToUse, existingRec);
      if (lockedLeave) {
        showToast(`🔒 ${targetEmp.name} (${dateToUse}) is locked by Approved ${lockedLeave.meta.label}. Cannot regularize approved leave dates.`);
        return;
      }
    }

    const currentStatus = existingRec ? existingRec.status : 'Absent';
    
    setRegularizeForm({
      employeeId: targetEmp.id,
      date: dateToUse,
      requestedStatus: currentStatus === 'Present' ? 'Present' : 'Present',
      adjustedCheckIn: existingRec?.checkIn && existingRec.checkIn !== '--:--' ? existingRec.checkIn : '08:00',
      adjustedCheckOut: existingRec?.checkOut && existingRec.checkOut !== '--:--' ? existingRec.checkOut : '17:00',
      reason: existingRec?.regularizationReason || 'Client Site Visit / Direct Field Reporting',
      customReason: '',
      remarks: existingRec?.regularizationRemarks || '',
      approver: `${currentUser.name} (${currentRole})`
    });
    setShowRegularizeModal(true);
  };

  const handleSaveRegularize = (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp = employees.find(e => e.id === regularizeForm.employeeId);
    const lockedLeave = getLockedLeaveInfo(targetEmp, regularizeForm.date);
    if (lockedLeave) {
      showToast(`🔒 ${targetEmp?.name || 'Employee'} (${regularizeForm.date}) is locked by Approved ${lockedLeave.meta.label}.`);
      return;
    }

    const finalReason = regularizeForm.reason === 'Other / Custom Justification'
      ? (regularizeForm.customReason.trim() || 'Custom Regularization')
      : regularizeForm.reason;

    regularizeAttendance({
      employeeId: regularizeForm.employeeId,
      date: regularizeForm.date,
      requestedStatus: regularizeForm.requestedStatus,
      adjustedCheckIn: regularizeForm.adjustedCheckIn,
      adjustedCheckOut: regularizeForm.adjustedCheckOut,
      reason: finalReason,
      remarks: regularizeForm.remarks
    });

    setShowRegularizeModal(false);
    showToast(`✨ Regularized attendance for ${targetEmp?.name || 'Staff'} on ${regularizeForm.date} → ${regularizeForm.requestedStatus} (${finalReason}). Payroll & WPS updated.`);
  };

  const handleRevertRegularization = (employeeId: string, date: string) => {
    const emp = employees.find(e => e.id === employeeId || e.empNo === employeeId);
    if (getLockedLeaveInfo(emp, date)) {
      showToast(`🔒 ${emp?.name || 'Employee'} (${date}) is locked by an Approved Leave.`);
      return;
    }
    revertRegularization(employeeId, date);
    showToast(`↩️ Regularization reverted for ${emp?.name || 'Staff'} on ${date}. Original status restored.`);
  };

  // Bulk Operations for Daily Roster (automatically skips employees locked by Approved Leave)
  const handleBulkMarkSelectedAbsent = () => {
    if (selectedEmpIds.length === 0) return;
    let updatedCount = 0;
    let skippedLocked = 0;
    selectedEmpIds.forEach(id => {
      const emp = employees.find(e => e.id === id);
      if (emp) {
        if (getLockedLeaveInfo(emp, selectedDate)) {
          skippedLocked++;
          return;
        }
        setEmployeeAttendanceStatus(emp.id, selectedDate, 'Absent', {
          checkIn: '--:--',
          checkOut: '--:--',
          notes: `Marked ABSENT in Batch Roster on ${selectedDate}`
        });
        updatedCount++;
      }
    });
    setSelectedEmpIds([]);
    showToast(
      `⚠️ Marked ${updatedCount} selected employee(s) as ABSENT on ${selectedDate}.${skippedLocked > 0 ? ` (${skippedLocked} locked by Approved Leave skipped)` : ''}`
    );
  };

  const handleBulkMarkSelectedPresent = () => {
    if (selectedEmpIds.length === 0) return;
    const isOffDay = isSelectedDateFriday || isSelectedDateHoliday;
    const defaults = getDefaultShiftTimesForStatus(selectedDate, 'Present', holidays);
    const breakdown = computeAttendanceShiftBreakdown({
      dateISO: selectedDate,
      holidays,
      statusOverride: 'Present',
      checkInOverride: defaults.checkIn,
      checkOutOverride: defaults.checkOut,
      breakHoursOverride: defaults.breakHours,
    });
    let updatedCount = 0;
    let skippedLocked = 0;
    selectedEmpIds.forEach(id => {
      const emp = employees.find(e => e.id === id);
      if (emp) {
        if (getLockedLeaveInfo(emp, selectedDate)) {
          skippedLocked++;
          return;
        }
        setEmployeeAttendanceStatus(emp.id, selectedDate, 'Present', {
          checkIn: defaults.checkIn,
          checkOut: defaults.checkOut,
          breakHours: defaults.breakHours,
          workedHours: breakdown.totalHours,
          overtimeHours: breakdown.overtimeHours,
          notes: isOffDay
            ? `Marked Present on ${selectedDayType} ${selectedDate} — enter shift hours for OT`
            : `Restored to Present on ${selectedDate}`
        });
        updatedCount++;
      }
    });
    setSelectedEmpIds([]);
    showToast(
      isOffDay
        ? `ℹ️ Marked ${updatedCount} employee(s) Present on ${selectedDayType} ${selectedDate}. Use Bulk Shift Hours to assign In/Out or shift hours for OT.${skippedLocked > 0 ? ` (${skippedLocked} locked by Approved Leave skipped)` : ''}`
        : `✅ Marked ${updatedCount} selected employee(s) as PRESENT on ${selectedDate}.${skippedLocked > 0 ? ` (${skippedLocked} locked by Approved Leave skipped)` : ''}`
    );
  };

  const handleBulkMarkWeekOff = (targetEmpIds: string[], label: string) => {
    if (targetEmpIds.length === 0) return;
    let clearedCount = 0;
    let skippedLocked = 0;
    targetEmpIds.forEach(id => {
      const emp = employees.find(e => e.id === id);
      if (!emp) return;
      const rec = dateRecordsMap.get(emp.id) || dateRecordsMap.get(emp.empNo);
      if (getLockedLeaveInfo(emp, selectedDate, rec)) {
        skippedLocked++;
        return;
      }
      if (rec) {
        deleteAttendanceRecord(rec.id);
        clearedCount++;
      }
    });
    setSelectedEmpIds([]);
    showToast(
      `🌙 Marked ${label} as Week Off on ${selectedDate} (${clearedCount} explicit record(s) cleared, 0.00h OT).${skippedLocked > 0 ? ` (${skippedLocked} locked skipped)` : ''}`
    );
  };

  const handleBulkMarkSelectedGpExpiry = () => {
    if (selectedEmpIds.length === 0) return;
    const defaults = getDefaultShiftTimesForStatus(selectedDate, 'GP Expiry', holidays);
    let updatedCount = 0;
    let skippedLocked = 0;
    selectedEmpIds.forEach(id => {
      const emp = employees.find(e => e.id === id);
      if (emp) {
        if (getLockedLeaveInfo(emp, selectedDate)) {
          skippedLocked++;
          return;
        }
        setEmployeeAttendanceStatus(emp.id, selectedDate, 'GP Expiry', {
          checkIn: defaults.checkIn,
          checkOut: defaults.checkOut,
          breakHours: defaults.breakHours,
          notes: `Marked GP EXPIRY on ${selectedDate} (Eligible for Basic salary only)`
        });
        updatedCount++;
      }
    });
    setSelectedEmpIds([]);
    showToast(
      `🛡️ Marked ${updatedCount} selected employee(s) as GP EXPIRY on ${selectedDate}.${skippedLocked > 0 ? ` (${skippedLocked} locked by Approved Leave skipped)` : ''}`
    );
  };

  const handleBulkMarkSelectedSickLeave = () => {
    if (selectedEmpIds.length === 0) return;
    const defaults = getDefaultShiftTimesForStatus(selectedDate, 'Sick Leave', holidays);
    let updatedCount = 0;
    let skippedLocked = 0;
    selectedEmpIds.forEach(id => {
      const emp = employees.find(e => e.id === id);
      if (emp) {
        if (getLockedLeaveInfo(emp, selectedDate)) {
          skippedLocked++;
          return;
        }
        setEmployeeAttendanceStatus(emp.id, selectedDate, 'Sick Leave', {
          checkIn: defaults.checkIn,
          checkOut: defaults.checkOut,
          breakHours: defaults.breakHours,
          notes: `Marked SICK LEAVE (SL) on ${selectedDate} (Eligible for Basic salary only; allowances excluded as per GP Expiry rule)`
        });
        updatedCount++;
      }
    });
    setSelectedEmpIds([]);
    showToast(
      `💊 Marked ${updatedCount} selected employee(s) as SICK LEAVE (SL) on ${selectedDate}.${skippedLocked > 0 ? ` (${skippedLocked} locked by Approved Leave skipped)` : ''}`
    );
  };

  const handleResetAllToPresent = () => {
    if (isSelectedDateFriday) {
      let clearedCount = 0;
      activeStaff.forEach(emp => {
        const rec = dateRecordsMap.get(emp.id) || dateRecordsMap.get(emp.empNo);
        if (getLockedLeaveInfo(emp, selectedDate, rec)) return;
        if (rec) {
          deleteAttendanceRecord(rec.id);
          clearedCount++;
        }
      });
      setSelectedEmpIds([]);
      showToast(`🌙 Reset Friday (${selectedDate}) to Week Off for unlocked staff. Cleared ${clearedCount} explicit record(s) (no Friday OT applied).`);
      return;
    }
    let clearedCount = 0;
    activeStaff.forEach(emp => {
      const rec = dateRecordsMap.get(emp.id) || dateRecordsMap.get(emp.empNo);
      if (getLockedLeaveInfo(emp, selectedDate, rec)) return;
      if (rec && (rec.status === 'Absent' || rec.status === 'GP Expiry' || rec.status === 'Sick Leave' || (rec.status as string) === 'SL')) {
        setEmployeeAttendanceStatus(emp.id, selectedDate, 'Present', {
          checkIn: '08:00',
          checkOut: '17:00',
          breakHours: 1,
          workedHours: 8,
          overtimeHours: 0,
          notes: `Reset to Present on ${selectedDate}`
        });
        clearedCount++;
      }
    });
    setSelectedEmpIds([]);
    showToast(`✅ Reset unlocked staff to Present for ${selectedDate}. Cleared ${clearedCount} non-present record(s) (Approved Leave records remain locked).`);
  };

  const rosterGroupOptions = useMemo(() => {
    const clientsSet = new Set<string>();
    const projectsSet = new Set<string>();
    const sitesSet = new Set<string>();
    const locsSet = new Set<string>();
    activeStaff.forEach(e => {
      if (e.clientName?.trim()) clientsSet.add(e.clientName.trim());
      if (e.project?.trim()) projectsSet.add(e.project.trim());
      if (e.siteName?.trim()) sitesSet.add(e.siteName.trim());
      if (e.workLocation?.trim()) locsSet.add(e.workLocation.trim());
    });
    const sortAsc = (s: Set<string>) => Array.from(s).sort((a, b) => a.localeCompare(b));
    return {
      clients: sortAsc(clientsSet),
      projects: sortAsc(projectsSet),
      sites: sortAsc(sitesSet),
      locations: sortAsc(locsSet),
    };
  }, [activeStaff]);

  const handleSaveEmployeeDailyTime = (
    emp: Employee,
    status: AttendanceRecord['status'],
    nextCheckIn: string,
    nextCheckOut: string,
    nextBreakHours: number,
    existingRec?: AttendanceRecord
  ) => {
    if (getLockedLeaveInfo(emp, selectedDate, existingRec)) return;
    const calc = computeAttendanceShiftBreakdown({
      dateISO: selectedDate,
      holidays,
      statusOverride: status,
      checkInOverride: nextCheckIn,
      checkOutOverride: nextCheckOut,
      breakHoursOverride: nextBreakHours,
    });
    setEmployeeAttendanceStatus(emp.id, selectedDate, status, {
      checkIn: nextCheckIn,
      checkOut: nextCheckOut,
      breakHours: nextBreakHours,
      workedHours: calc.totalHours,
      overtimeHours: calc.overtimeHours,
      deviceLocation: emp.siteName || emp.workLocation || emp.project || undefined,
      source: 'manual',
      notes: `Shift updated (${nextCheckIn}–${nextCheckOut}, Break ${nextBreakHours}h = ${formatShiftOtSummary(calc)})`,
    });
  };

  const handleBulkApplyInOutTime = (payload: {
    targetEmpIds: string[];
    checkIn: string;
    checkOut: string;
    breakHours: number;
    shiftHours: number;
    label: string;
  }) => {
    if (payload.targetEmpIds.length === 0) return;
    const calc = computeAttendanceShiftBreakdown({
      dateISO: selectedDate,
      holidays,
      statusOverride: 'Present',
      checkInOverride: payload.checkIn,
      checkOutOverride: payload.checkOut,
      breakHoursOverride: payload.breakHours,
    });
    let updatedCount = 0;
    let skippedLocked = 0;
    payload.targetEmpIds.forEach(id => {
      const emp = employees.find(e => e.id === id);
      if (!emp) return;
      const rec = dateRecordsMap.get(emp.id) || dateRecordsMap.get(emp.empNo);
      if (getLockedLeaveInfo(emp, selectedDate, rec)) {
        skippedLocked++;
        return;
      }
      const nextStatus: AttendanceRecord['status'] =
        rec && (rec.status === 'GP Expiry' || rec.status === 'Sick Leave' || rec.status === 'SL' || rec.status === 'Half Day' || rec.status === 'Late')
          ? rec.status
          : 'Present';
      setEmployeeAttendanceStatus(emp.id, selectedDate, nextStatus, {
        checkIn: payload.checkIn,
        checkOut: payload.checkOut,
        breakHours: payload.breakHours,
        workedHours: calc.totalHours,
        overtimeHours: calc.overtimeHours,
        deviceLocation: emp.siteName || emp.workLocation || emp.project || undefined,
        source: 'manual',
        notes: `Bulk shift (${payload.checkIn}–${payload.checkOut}, Break ${payload.breakHours}h = ${formatShiftOtSummary(calc)})`,
      });
      updatedCount++;
    });
    showToast(
      `⏱ Applied ${payload.checkIn}–${payload.checkOut} (${formatShiftOtSummary(calc)}) to ${updatedCount} employee(s) in ${payload.label}.${skippedLocked > 0 ? ` (${skippedLocked} locked by Approved Leave skipped)` : ''}`
    );
  };

  // Filtered staff for Daily Roster Table
  const filteredRosterStaff = useMemo(() => {
    return activeStaff.filter(emp => {
      const q = searchTerm.trim().toLowerCase();
      const matchesSearch = !q ||
        emp.name.toLowerCase().includes(q) ||
        emp.empNo.toLowerCase().includes(q) ||
        (emp.qid || '').toLowerCase().includes(q) ||
        emp.designation.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q) ||
        (emp.project || '').toLowerCase().includes(q) ||
        (emp.clientName || '').toLowerCase().includes(q) ||
        (emp.siteName || '').toLowerCase().includes(q) ||
        (emp.workLocation || '').toLowerCase().includes(q);
      
      const matchesDept = selectedDept === 'All' || emp.department === selectedDept;
      const matchesClient = rosterClientFilter === 'All' || (emp.clientName || '').trim() === rosterClientFilter;
      const matchesProject = rosterProjectFilter === 'All' || (emp.project || '').trim() === rosterProjectFilter;
      const matchesSite = rosterSiteFilter === 'All' || (emp.siteName || '').trim() === rosterSiteFilter;
      const matchesLocation = rosterLocationFilter === 'All' || (emp.workLocation || '').trim() === rosterLocationFilter;
      
      const rec = dateRecordsMap.get(emp.id) || dateRecordsMap.get(emp.empNo);
      const lockedLeave = getLockedLeaveInfo(emp, selectedDate, rec);
      const displayStatus = getEffectiveDayDisplayStatus(selectedDate, rec, Boolean(lockedLeave));

      let matchesStatusFilter = true;
      if (rosterFilter === 'Absent') {
        matchesStatusFilter = !lockedLeave && displayStatus === 'Absent';
      } else if (rosterFilter === 'Present') {
        matchesStatusFilter = !lockedLeave && displayStatus === 'Present';
      } else if (rosterFilter === 'Week Off') {
        matchesStatusFilter = !lockedLeave && displayStatus === 'Week Off';
      } else if (rosterFilter === 'Leave') {
        matchesStatusFilter = displayStatus === 'On Leave' || Boolean(lockedLeave);
      } else if (rosterFilter === 'Late') {
        matchesStatusFilter = !lockedLeave && displayStatus === 'Late';
      } else if (rosterFilter === 'Half Day') {
        matchesStatusFilter = !lockedLeave && displayStatus === 'Half Day';
      } else if (rosterFilter === 'GP Expiry') {
        matchesStatusFilter = !lockedLeave && displayStatus === 'GP Expiry';
      } else if (rosterFilter === 'Sick Leave') {
        matchesStatusFilter = (!lockedLeave && (displayStatus === 'Sick Leave' || (displayStatus as string) === 'SL')) || lockedLeave?.meta.code === 'SL';
      }

      return matchesSearch && matchesDept && matchesClient && matchesProject && matchesSite && matchesLocation && matchesStatusFilter;
    });
  }, [activeStaff, searchTerm, selectedDept, rosterClientFilter, rosterProjectFilter, rosterSiteFilter, rosterLocationFilter, rosterFilter, dateRecordsMap, leaveRequests, selectedDate]);

  // Filtered Records for Punch Logs
  const filteredPunchLogs = useMemo(() => {
    return attendanceRecords.filter(record => {
      const matchesSearch = 
        record.employeeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        record.empNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (record.notes || '').toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesDept = selectedDept === 'All' || record.department === selectedDept;
      const matchesSource = selectedSource === 'All' || record.source === selectedSource;
      const matchesDate = !selectedDate || record.date === selectedDate;

      return matchesSearch && matchesDept && matchesSource && matchesDate;
    });
  }, [attendanceRecords, searchTerm, selectedDept, selectedSource, selectedDate]);

  // Unpunched Staff on Selected Date (Excludes employees on Approved Leave)
  const unpunchedStaffOnDate = useMemo(() => {
    const punchedIds = new Set(
      attendanceRecords
        .filter(r => r.date === selectedDate && r.source === 'biometric')
        .map(r => r.employeeId)
    );
    return activeStaff.filter(emp => !punchedIds.has(emp.id) && !getLockedLeaveInfo(emp, selectedDate));
  }, [activeStaff, attendanceRecords, selectedDate, leaveRequests]);

  const totalEntries = filteredPunchLogs.length;
  const biometricCount = filteredPunchLogs.filter(r => r.source === 'biometric').length;
  const manualCount = filteredPunchLogs.filter(r => r.source === 'manual').length;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find(e => e.id === manualForm.employeeId);
    if (!emp) return;

    const lockedLeave = getLockedLeaveInfo(emp, manualForm.date);
    if (lockedLeave) {
      showToast(`🔒 ${emp.name} (${manualForm.date}) is locked by Approved ${lockedLeave.meta.label}. Cannot override in Attendance & Clock.`);
      return;
    }

    const breakdown = computeAttendanceShiftBreakdown({
      dateISO: manualForm.date,
      holidays,
      statusOverride: manualForm.status,
      checkInOverride: manualForm.checkIn,
      checkOutOverride: manualForm.checkOut,
    });

    setEmployeeAttendanceStatus(emp.id, manualForm.date, manualForm.status, {
      checkIn: manualForm.status === 'Absent' || manualForm.status === 'On Leave' ? '--:--' : (manualForm.checkIn || '--:--'),
      checkOut: manualForm.status === 'Absent' || manualForm.status === 'On Leave' ? '--:--' : (manualForm.checkOut || '--:--'),
      workedHours: breakdown.totalHours,
      overtimeHours: breakdown.overtimeHours,
      notes: manualForm.notes,
      source: 'manual'
    });
    setShowManualModal(false);
    showToast(`✅ Manual attendance log recorded for ${emp.name} (${manualForm.date} → ${manualForm.status} · ${formatShiftOtSummary(breakdown)}).`);
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    updateBiometricSettings(settingsForm);
    setShowSettingsModal(false);
    showToast('Biometric device integration settings updated successfully.');
  };

  const handleTriggerSync = () => {
    setIsSyncing(true);
    setSyncMessage('Communicating with biometric hardware gateway...');
    setTimeout(() => {
      triggerBiometricSync();
      setIsSyncing(false);
      setSyncMessage('Biometric punch logs synced successfully!');
      setTimeout(() => setSyncMessage(null), 3000);
    }, 1200);
  };

  // --------------------------------------------------------------------------
  // MONTHLY CALENDAR CALCULATIONS FOR INDIVIDUAL EMPLOYEE
  // --------------------------------------------------------------------------
  const individualCalendarDays = useMemo(() => {
    if (!calendarMonth) return [];
    const [yearStr, monthStr] = calendarMonth.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10); // 1 to 12
    const daysInMonth = daysInCalendarMonth(year, month);

    const days = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = formatISODateParts(year, month, day);
      const dObj = new Date(Date.UTC(year, month - 1, day));
      const dayName = dObj.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
      const isFriday = dObj.getUTCDay() === 5; // Friday in Qatar

      const rec = attendanceRecords.find(
        r => (r.employeeId === selectedIndividualEmp?.id || r.empNo === selectedIndividualEmp?.empNo) && r.date === dateKey
      );
      const lockedLeave = selectedIndividualEmp ? getLockedLeaveInfo(selectedIndividualEmp, dateKey, rec) : null;
      const isWeekOff = !lockedLeave && !rec && isFriday;

      const status: AttendanceRecord['status'] = lockedLeave ? 'On Leave' : (rec ? rec.status : 'Present');
      const defaults = getDefaultShiftTimesForStatus(dateKey, status, holidays);

      days.push({
        date: dateKey,
        day,
        dayName,
        isFriday,
        isWeekOff,
        status,
        isApprovedLeave: Boolean(lockedLeave),
        leaveCode: lockedLeave?.meta.code,
        leaveLabel: lockedLeave?.meta.label,
        leaveTone: lockedLeave?.meta.colorTone || 'sky',
        checkIn: (lockedLeave || isWeekOff) ? '--:--' : (rec?.checkIn || defaults.checkIn),
        checkOut: (lockedLeave || isWeekOff) ? '--:--' : (rec?.checkOut || defaults.checkOut),
        notes: lockedLeave ? (rec?.notes || `Approved ${lockedLeave.meta.label} (Locked)`) : (isWeekOff ? 'Weekly Off (Friday)' : (rec?.notes || ''))
      });
    }
    return days;
  }, [calendarMonth, selectedIndividualEmp, attendanceRecords, leaveRequests, holidays]);

  // Individual Monthly Summary Metrics
  const individualMonthMetrics = useMemo(() => {
    let present = 0;
    let absent = 0;
    let leave = 0;
    let halfDay = 0;
    let late = 0;
    let gpExpiry = 0;
    let sickLeave = 0;
    let fridays = 0;

    individualCalendarDays.forEach(d => {
      if (d.isFriday) fridays++;
      if (d.isWeekOff) return;
      if (d.status === 'Absent') absent++;
      else if (d.status === 'On Leave') leave++;
      else if (d.status === 'Half Day') { halfDay++; present += 0.5; }
      else if (d.status === 'Late') { late++; present++; }
      else if (d.status === 'GP Expiry') { gpExpiry++; present++; }
      else if (d.status === 'Sick Leave' || (d.status as string) === 'SL') { sickLeave++; present++; }
      else present++;
    });

    const basicSalary = selectedIndividualEmp?.basicSalary || 0;
    const dailyWage = Math.round((basicSalary / 30) * 100) / 100;
    const totalAbsentDeduction = Math.round((absent * dailyWage + halfDay * 0.5 * dailyWage) * 100) / 100;

    return {
      totalDays: individualCalendarDays.length,
      present,
      absent,
      leave,
      halfDay,
      late,
      gpExpiry,
      sickLeave,
      fridays,
      dailyWage,
      totalAbsentDeduction
    };
  }, [individualCalendarDays, selectedIndividualEmp]);

  return (
    <div className="space-y-4">
      {/* Compact Header & Primary Actions */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="text-amber-400 font-semibold">Payroll &amp; Benefits</span>
            <span className="text-slate-600">·</span>
            <span className="tabular-nums">{activeStaff.length} Active Staff</span>
            <span className="text-slate-600">·</span>
            <span className="font-mono text-slate-300 tabular-nums">{selectedDate}</span>
          </div>
          <h1 className="text-xl font-semibold text-white tracking-tight mt-0.5">
            Attendance &amp; Clock
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleOpenRegularizeModal()}
            className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold px-3 py-2 rounded-xl text-xs transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            title="Regularize attendance for missed punches, field visits, or condoned delays"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Regularize</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const defaults = getDefaultShiftTimesForStatus(selectedDate, 'Present', holidays);
              setManualForm({
                employeeId: activeStaff[0]?.id || employees[0]?.id || '',
                date: selectedDate,
                checkIn: defaults.checkIn,
                checkOut: defaults.checkOut,
                status: 'Present',
                notes: isSelectedDateFriday ? 'Friday work shift (enter In/Out for OT)' : 'Manual attendance log override'
              });
              setShowManualModal(true);
            }}
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3 py-2 rounded-xl text-xs transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Log Attendance</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSettingsForm(biometricSettings);
              setShowSettingsModal(true);
            }}
            className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            title="Biometric Scanner Configuration"
          >
            <Sliders className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Settings</span>
          </button>

          {setActiveTabProp && canViewFinancial && (
            <>
              <button
                type="button"
                onClick={() => setActiveTabProp('payroll-dashboard')}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>Dashboard</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTabProp('payroll')}
                className="bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 px-3 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                title="Inspect live deductions in Payroll & WPS sheet"
              >
                <DollarSign className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Payroll &amp; WPS</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Streamlined Sub-View Navigation & Context Action Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-1.5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {[
            { id: 'roster' as const, label: 'Daily Roster', icon: CalendarDays, count: activeStaff.length },
            { id: 'timesheet' as const, label: 'Monthly Timesheet', icon: FileSpreadsheet },
            { id: 'individual' as const, label: 'Individual Calendar', icon: CalendarRange },
            { id: 'logs' as const, label: 'Punch Logs & Devices', icon: Clock },
            { id: 'requests' as const, label: 'Reg. & OT Requests', icon: Sparkles, alertCount: pendingRegRequests.length }
          ].map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs transition flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-800 text-white font-semibold border border-cyan-500/40'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50 font-medium border border-transparent'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-cyan-400' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">({tab.count})</span>
                )}
                {typeof tab.alertCount === 'number' && tab.alertCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold font-mono tabular-nums bg-amber-500 text-slate-950">
                    {tab.alertCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 justify-end px-1">
          {activeTab === 'timesheet' && (
            <>
              <button
                type="button"
                onClick={handleDownloadExcelTimesheet}
                disabled={isExportingExcel}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1.5 rounded-xl text-xs transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <ExcelDownloadIcon size={16} />
                <span>{isExportingExcel ? 'Generating...' : 'Timesheet (.xlsx)'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPDFTimesheet}
                disabled={isExportingPDF}
                className="bg-rose-600 hover:bg-rose-500 text-white font-bold px-3 py-1.5 rounded-xl text-xs transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <PdfDownloadIcon size={16} />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={handlePrintTimesheet}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold px-2.5 py-1.5 rounded-xl text-xs transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-amber-400" />
                <span>Print</span>
              </button>
            </>
          )}

          {activeTab === 'logs' && (
            <button
              type="button"
              onClick={handleTriggerSync}
              disabled={isSyncing || !biometricSettings.enabled}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap ${
                biometricSettings.enabled
                  ? 'bg-purple-600 hover:bg-purple-500 text-white cursor-pointer'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Sync Biometrics'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Toast / Feedback Banner */}
      {toastMessage && (
        <div className="bg-amber-500/15 border border-amber-500/40 text-amber-200 px-4 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{toastMessage}</span>
          </div>
          <button type="button" onClick={() => setToastMessage(null)} className="text-amber-400 hover:text-white text-xs cursor-pointer">✕</button>
        </div>
      )}

      {syncMessage && (
        <div className="bg-purple-500/10 border border-purple-500/30 text-purple-300 px-4 py-2 rounded-xl text-xs font-medium flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-purple-400" />
            <span>{syncMessage}</span>
          </div>
          <span className="text-[11px] text-purple-400 font-mono">Last Sync: {biometricSettings.lastSyncedAt}</span>
        </div>
      )}

      {/* Slim Single-Row Pending Regularisation Alert */}
      {pendingRegRequests.length > 0 && activeTab !== 'requests' && (
        <div className="bg-amber-950/30 border border-amber-500/35 px-4 py-2 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-semibold text-amber-200">
              {pendingRegRequests.length} Regularisation / OT Request{pendingRegRequests.length > 1 ? 's' : ''} Pending
            </span>
            <span className="text-slate-400 truncate hidden sm:inline">
              · {pendingRegRequests[0].employeeName} ({pendingRegRequests[0].date})
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setReqFilterStatus('Pending');
              setActiveTab('requests');
            }}
            className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <span>Review ({pendingRegRequests.length})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ====================================================================== */}
      {/* SUB-VIEW 1: DAILY ATTENDANCE ROSTER */}
      {/* ====================================================================== */}
      {activeTab === 'roster' && (
        <div className="space-y-4">
          {/* Interactive Status Filter Strip (Unified KPI + Filter Controls) */}
          <div className={`grid grid-cols-2 sm:grid-cols-4 ${isSelectedDateFriday ? 'lg:grid-cols-8' : 'lg:grid-cols-7'} gap-2.5`}>
            {[
              { id: 'All' as const, label: 'All Staff', count: activeStaff.length, textClass: 'text-white', activeBorder: 'border-amber-500/60 bg-amber-500/10', glow: 'rgba(245, 158, 11, 0.18)' },
              { id: 'Present' as const, label: isSelectedDateFriday ? 'Present (Fri OT)' : 'Present', count: presentCountToday, textClass: 'text-emerald-300', activeBorder: 'border-emerald-500/60 bg-emerald-500/10', glow: 'rgba(16, 185, 129, 0.20)' },
              ...(isSelectedDateFriday ? [{ id: 'Week Off' as const, label: 'Week Off (Fri)', count: weekOffCountToday, textClass: 'text-cyan-300', activeBorder: 'border-cyan-500/60 bg-cyan-500/10', glow: 'rgba(6, 182, 212, 0.20)' }] : []),
              { id: 'GP Expiry' as const, label: 'GP Expiry', count: gpExpiryCountToday, textClass: 'text-amber-300', activeBorder: 'border-amber-500/60 bg-amber-500/10', glow: 'rgba(245, 158, 11, 0.20)' },
              { id: 'Sick Leave' as const, label: 'Sick Leave (SL)', count: sickLeaveCountToday, textClass: 'text-teal-300', activeBorder: 'border-teal-500/60 bg-teal-500/10', glow: 'rgba(20, 184, 166, 0.20)' },
              { id: 'Absent' as const, label: 'Absent (Unpaid)', count: absentCountToday, textClass: 'text-rose-400', activeBorder: 'border-rose-500/60 bg-rose-500/10', glow: 'rgba(244, 63, 94, 0.20)' },
              { id: 'Half Day' as const, label: 'Half Day', count: halfDayCountToday, textClass: 'text-purple-300', activeBorder: 'border-purple-500/60 bg-purple-500/10', glow: 'rgba(168, 85, 247, 0.20)' },
              { id: 'Leave' as const, label: 'On Leave', count: onLeaveCountToday, textClass: 'text-sky-300', activeBorder: 'border-sky-500/60 bg-sky-500/10', glow: 'rgba(14, 165, 233, 0.20)' }
            ].map((tile, idx) => {
              const isSelectedFilter = rosterFilter === tile.id;
              return (
                <AttendanceStatusCard
                  key={tile.id}
                  as="button"
                  index={idx}
                  ariaPressed={isSelectedFilter}
                  glowColor={tile.glow}
                  onClick={() => setRosterFilter(tile.id)}
                  className={`text-left rounded-2xl p-3 border transition-colors cursor-pointer ${
                    isSelectedFilter
                      ? tile.activeBorder
                      : 'bg-slate-900 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <span className="text-[11px] text-slate-400 font-medium block truncate">{tile.label}</span>
                  <p className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${tile.textClass}`}>{tile.count}</p>
                </AttendanceStatusCard>
              );
            })}
          </div>

          {/* DAILY ROSTER TABLE WITH COMPACT TOOLBAR */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {/* Date Navigator */}
                <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
                  <button
                    type="button"
                    onClick={() => navigateDay(-1)}
                    className="p-1.5 hover:bg-slate-800 text-slate-300 rounded-lg transition cursor-pointer"
                    title="Previous Day"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={e => {
                      setSelectedDate(e.target.value);
                      setSelectedEmpIds([]);
                    }}
                    className="bg-transparent text-amber-300 font-mono font-bold text-xs focus:outline-none text-center px-1.5 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => navigateDay(1)}
                    className="p-1.5 hover:bg-slate-800 text-slate-300 rounded-lg transition cursor-pointer"
                    title="Next Day"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(getQatarTodayISO());
                      setSelectedEmpIds([]);
                    }}
                    className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-lg text-[11px] font-semibold transition ml-1 cursor-pointer"
                  >
                    Today
                  </button>
                </div>

                {/* Department Selector */}
                <select
                  value={selectedDept}
                  onChange={e => setSelectedDept(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none cursor-pointer"
                >
                  <option value="All">All Departments</option>
                  {departments.map(d => (
                    <option key={d.id} value={d.name}>{d.name}</option>
                  ))}
                </select>

                {/* Search Box */}
                <div className="relative min-w-[200px] sm:w-56">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
                  <input
                    type="text"
                    placeholder="Search staff, ID, designation..."
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-7 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500/60"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      className="absolute right-2.5 top-2 text-slate-500 hover:text-slate-300 text-xs cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </div>

                <span className="text-xs text-slate-400 font-mono tabular-nums px-1">
                  {filteredRosterStaff.length} Staff
                </span>
              </div>

              {/* Bulk Actions */}
              <div className="flex flex-wrap items-center gap-2 shrink-0 justify-end">
                {selectedEmpIds.length > 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={handleBulkMarkSelectedAbsent}
                      className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl text-xs transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      <span>Absent ({selectedEmpIds.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleBulkMarkSelectedGpExpiry}
                      className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-xl text-xs transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>GP Expiry ({selectedEmpIds.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleBulkMarkSelectedSickLeave}
                      className="px-3 py-1.5 bg-teal-600 hover:bg-teal-500 text-white font-bold rounded-xl text-xs transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      <span>SL ({selectedEmpIds.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleBulkMarkSelectedPresent}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Present ({selectedEmpIds.length})</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleResetAllToPresent}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-semibold rounded-xl text-xs transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    title={isSelectedDateFriday ? 'Reset Friday back to Week Off for unlocked employees' : 'Ensure all employees are marked Present on this date'}
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                    <span>{isSelectedDateFriday ? 'Reset Friday to Week Off' : 'Reset All to Present'}</span>
                  </button>
                )}
              </div>
            </div>

            <DailyRosterBulkTimeBar
              selectedDate={selectedDate}
              holidays={holidays}
              allActiveStaff={activeStaff}
              filteredUnlockedIds={filteredRosterStaff
                .filter(e => !getLockedLeaveInfo(e, selectedDate, dateRecordsMap.get(e.id) || dateRecordsMap.get(e.empNo)))
                .map(e => e.id)}
              selectedEmpIds={selectedEmpIds}
              clientOptions={rosterGroupOptions.clients}
              projectOptions={rosterGroupOptions.projects}
              siteOptions={rosterGroupOptions.sites}
              locationOptions={rosterGroupOptions.locations}
              filterClient={rosterClientFilter}
              filterProject={rosterProjectFilter}
              filterSite={rosterSiteFilter}
              filterLocation={rosterLocationFilter}
              onChangeFilterClient={setRosterClientFilter}
              onChangeFilterProject={setRosterProjectFilter}
              onChangeFilterSite={setRosterSiteFilter}
              onChangeFilterLocation={setRosterLocationFilter}
              onSelectIds={setSelectedEmpIds}
              onApplyBulkTime={handleBulkApplyInOutTime}
              onBulkMarkWeekOff={handleBulkMarkWeekOff}
              isLockedByLeave={emp => Boolean(getLockedLeaveInfo(emp, selectedDate, dateRecordsMap.get(emp.id) || dateRecordsMap.get(emp.empNo)))}
            />

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-3 text-center w-8">
                      {(() => {
                        const selectableIds = filteredRosterStaff
                          .filter(e => !getLockedLeaveInfo(e, selectedDate, dateRecordsMap.get(e.id) || dateRecordsMap.get(e.empNo)))
                          .map(e => e.id);
                        return (
                          <input
                            type="checkbox"
                            checked={selectableIds.length > 0 && selectableIds.every(id => selectedEmpIds.includes(id))}
                            onChange={() => {
                              if (selectableIds.length > 0 && selectableIds.every(id => selectedEmpIds.includes(id))) {
                                setSelectedEmpIds([]);
                              } else {
                                setSelectedEmpIds(selectableIds);
                              }
                            }}
                            className="rounded bg-slate-900 border-slate-700 text-amber-500 focus:ring-0 cursor-pointer"
                            title="Select all unlocked staff"
                          />
                        );
                      })()}
                    </th>
                    <th className="py-3 px-4">Employee Name & ID</th>
                    <th className="py-3 px-4">Department / Project</th>
                    <th className="py-3 px-4 text-center">Hours / Shift</th>
                    <th className="py-3 px-4 text-center">Current Status</th>
                    <th className="py-3 px-4 text-right">Individual Status Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredRosterStaff.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        No employees match the selected criteria for this date.
                      </td>
                    </tr>
                  ) : (
                    filteredRosterStaff.map(emp => {
                      const rec = dateRecordsMap.get(emp.id) || dateRecordsMap.get(emp.empNo);
                      const lockedLeave = getLockedLeaveInfo(emp, selectedDate, rec);
                      const displayStatus = getEffectiveDayDisplayStatus(selectedDate, rec, Boolean(lockedLeave));
                      const isWeekOffRow = !lockedLeave && displayStatus === 'Week Off';
                      const currentStatus = lockedLeave ? 'On Leave' : (rec ? rec.status : 'Present');
                      const isSelected = selectedEmpIds.includes(emp.id);
                      const dailyWage = emp.basicSalary ? Math.round((emp.basicSalary / 30) * 100) / 100 : 0;

                      return (
                        <tr
                          key={emp.id}
                          className={`hover:bg-slate-800/50 transition ${
                            currentStatus === 'Absent'
                              ? 'bg-rose-950/15'
                              : currentStatus === 'GP Expiry'
                                ? 'bg-amber-950/15'
                                : (currentStatus === 'Sick Leave' || (currentStatus as string) === 'SL')
                                  ? 'bg-teal-950/15'
                                  : currentStatus === 'Half Day'
                                    ? 'bg-purple-950/15'
                                    : currentStatus === 'On Leave'
                                      ? 'bg-sky-950/15'
                                      : ''
                          }`}
                        >
                          {/* Checkbox */}
                          <td className="py-3 px-3 text-center">
                            <input
                              type="checkbox"
                              disabled={Boolean(lockedLeave)}
                              checked={!lockedLeave && isSelected}
                              onChange={() => {
                                if (lockedLeave) return;
                                setSelectedEmpIds(prev =>
                                  prev.includes(emp.id) ? prev.filter(i => i !== emp.id) : [...prev, emp.id]
                                );
                              }}
                              title={lockedLeave ? `Locked by Approved ${lockedLeave.meta.label}` : 'Select employee'}
                              className={`rounded bg-slate-900 border-slate-700 text-amber-500 focus:ring-0 ${lockedLeave ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
                            />
                          </td>

                          {/* Employee Name & ID */}
                          <td className="py-3 px-4 font-sans">
                            <div className="flex flex-col">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-white text-sm">{emp.name}</span>
                                {emp.payType === 'Hourly' && (
                                  <span className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                                    Hourly
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center space-x-2 text-[11px] mt-0.5 flex-wrap">
                                <span className="text-amber-400 font-mono font-semibold tabular-nums">{emp.empNo}</span>
                                <span className="text-slate-400">· {emp.designation}</span>
                                {canViewFinancial && (
                                  emp.payType === 'Hourly' && emp.salaryHourlyRate
                                    ? <span className="text-emerald-400/90 font-mono tabular-nums">· QAR {emp.salaryHourlyRate.toFixed(2)}/hr</span>
                                    : emp.basicSalary
                                      ? <span className="text-slate-500 font-mono tabular-nums">· QAR {dailyWage}/d</span>
                                      : null
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Department / Client / Project / Site / Location */}
                          <td className="py-3 px-4 font-sans">
                            <div className="flex flex-col">
                              <span className="text-slate-200 font-medium">
                                {emp.clientName || emp.department}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {[emp.siteName || emp.project, emp.workLocation].filter(Boolean).join(' • ') || emp.department || 'Head Office'}
                              </span>
                            </div>
                          </td>

                          {/* Working Hours (Inline Editable In / Out + Calculated Hours) */}
                          <td className="py-2.5 px-3 font-mono tabular-nums text-center">
                            {lockedLeave ? (
                              <div className="inline-flex flex-col items-center">
                                <span className="text-[11px] text-sky-300 font-semibold">Approved Leave</span>
                                <span className="text-[10px] text-slate-400 font-sans">{lockedLeave.meta.label}</span>
                              </div>
                            ) : isWeekOffRow ? (
                              <div className="inline-flex flex-col items-center gap-1">
                                <span className="text-[11px] text-cyan-300 font-semibold">Week Off (0.00h)</span>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEmployeeDailyTime(emp, 'Present', '08:00', '16:00', 0, rec)}
                                  className="px-2 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[10px] font-sans font-semibold cursor-pointer"
                                  title="Mark Present with 8h Friday OT shift (08:00–16:00)"
                                >
                                  + Mark Present &amp; Shift
                                </button>
                              </div>
                            ) : currentStatus === 'Absent' ? (
                              <div className="inline-flex flex-col items-center">
                                <span className="text-[11px] text-rose-400 font-semibold">00:00 (Absent)</span>
                                {canViewFinancial && emp.payType !== 'Hourly' && <span className="text-[10px] text-rose-400/80">-QAR {dailyWage}</span>}
                              </div>
                            ) : currentStatus === 'On Leave' ? (
                              <div className="inline-flex flex-col items-center">
                                <span className="text-[11px] text-sky-300 font-semibold">On Leave</span>
                                <span className="text-[10px] text-slate-400">--:--</span>
                              </div>
                            ) : (() => {
                              const defaults = getDefaultShiftTimesForStatus(selectedDate, currentStatus, holidays);
                              const rowIn = rec?.checkIn && rec.checkIn !== '--:--' ? rec.checkIn : defaults.checkIn;
                              const rowOut = rec?.checkOut && rec.checkOut !== '--:--' ? rec.checkOut : defaults.checkOut;
                              const rowBreak = rec?.breakHours !== undefined ? rec.breakHours : defaults.breakHours;
                              const hasValidIn = isValidClockTime(rowIn);
                              const hasValidOut = isValidClockTime(rowOut);
                              const rowCalc = computeAttendanceShiftBreakdown({
                                dateISO: selectedDate,
                                holidays,
                                rec,
                                statusOverride: currentStatus,
                                checkInOverride: rowIn,
                                checkOutOverride: rowOut,
                                breakHoursOverride: rowBreak,
                              });
                              return (
                                <div className="inline-flex flex-col items-center gap-1">
                                  <div className="inline-flex items-center gap-1">
                                    <input
                                      type="time"
                                      aria-label={`In time for ${emp.name}`}
                                      value={hasValidIn ? rowIn : ''}
                                      onChange={e =>
                                        handleSaveEmployeeDailyTime(emp, currentStatus, e.target.value || '--:--', rowOut, rowBreak, rec)
                                      }
                                      className="bg-slate-950 border border-slate-700/80 hover:border-emerald-500/50 focus:border-emerald-400 rounded px-1 py-0.5 text-[11px] text-emerald-300 font-mono focus:outline-none w-[72px]"
                                    />
                                    <span className="text-slate-600 text-[10px]">→</span>
                                    <input
                                      type="time"
                                      aria-label={`Out time for ${emp.name}`}
                                      value={hasValidOut ? rowOut : ''}
                                      onChange={e =>
                                        handleSaveEmployeeDailyTime(emp, currentStatus, rowIn, e.target.value || '--:--', rowBreak, rec)
                                      }
                                      className="bg-slate-950 border border-slate-700/80 hover:border-sky-500/50 focus:border-sky-400 rounded px-1 py-0.5 text-[11px] text-sky-300 font-mono focus:outline-none w-[72px]"
                                    />
                                    <input
                                      type="number"
                                      step="0.25"
                                      min={0}
                                      max={6}
                                      aria-label={`Break hours for ${emp.name}`}
                                      title="Break hours deducted"
                                      value={rowBreak}
                                      onChange={e =>
                                        handleSaveEmployeeDailyTime(
                                          emp,
                                          currentStatus,
                                          rowIn,
                                          rowOut,
                                          Math.max(0, Number(e.target.value) || 0),
                                          rec
                                        )
                                      }
                                      className="bg-slate-950 border border-slate-800 rounded px-1 py-0.5 text-[10px] text-slate-300 font-mono w-[36px] text-center focus:outline-none focus:border-amber-500/50"
                                    />
                                    <input
                                      type="number"
                                      step="0.5"
                                      min={0}
                                      max={24}
                                      aria-label={`Shift hours for ${emp.name}`}
                                      title="Direct shift hours (auto-sets Check-Out)"
                                      placeholder="hrs"
                                      value={rowCalc.totalHours > 0 ? rowCalc.totalHours : ''}
                                      onChange={e => {
                                        const val = e.target.value;
                                        if (val === '' || Number(val) <= 0) {
                                          handleSaveEmployeeDailyTime(emp, currentStatus, '--:--', '--:--', 0, rec);
                                          return;
                                        }
                                        const nextHrs = Math.min(24, Math.max(0.5, Number(val) || 0));
                                        const baseIn = isValidClockTime(rowIn) ? rowIn : '08:00';
                                        const nextOut = shiftHoursToCheckOut(baseIn, nextHrs, rowBreak);
                                        handleSaveEmployeeDailyTime(emp, currentStatus, baseIn, nextOut, rowBreak, rec);
                                      }}
                                      className="bg-slate-950 border border-amber-500/35 rounded px-1 py-0.5 text-[10px] text-amber-300 font-mono w-[42px] text-center focus:outline-none focus:border-amber-400"
                                    />
                                  </div>
                                  <div className="text-[10px] font-mono leading-none">
                                    {!rowCalc.hasShiftHours && (rowCalc.isFriday || rowCalc.isPublicHoliday) ? (
                                      <span className="text-amber-300 font-sans">Set shift hrs for {rowCalc.isFriday ? 'Friday' : 'Holiday'} OT</span>
                                    ) : (
                                      <>
                                        <strong className="text-white">{rowCalc.totalHours.toFixed(2)}h</strong>
                                        {rowCalc.dayType === 'Public Holiday' ? (
                                          <span className="text-rose-300 ml-1">Hol OT</span>
                                        ) : rowCalc.dayType === 'Friday' ? (
                                          <span className="text-cyan-300 ml-1">Fri OT</span>
                                        ) : (
                                          <span className="text-slate-400 ml-1">
                                            ({rowCalc.normalHours.toFixed(2)}N{rowCalc.normalOtHours > 0 ? `+${rowCalc.normalOtHours.toFixed(2)}OT` : ''})
                                          </span>
                                        )}
                                        {rowCalc.crossesMidnight && <span className="text-indigo-300 ml-1">+1d</span>}
                                      </>
                                    )}
                                    {currentStatus === 'GP Expiry' && <span className="text-amber-400 ml-1">· Basic Only</span>}
                                    {(currentStatus === 'Sick Leave' || (currentStatus as string) === 'SL') && <span className="text-teal-400 ml-1">· SL</span>}
                                  </div>
                                </div>
                              );
                            })()}
                          </td>

                          {/* Effective Status Badge */}
                          <td className="py-3 px-4 text-center">
                            {lockedLeave ? (
                              <span
                                className={`border px-2.5 py-1 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${getLeaveBadgeClasses(lockedLeave.meta.colorTone)}`}
                                title={`Approved ${lockedLeave.meta.label} (${lockedLeave.meta.code}) · Locked in Attendance & Clock`}
                              >
                                <Lock className="w-3 h-3 shrink-0" />
                                <span>{lockedLeave.meta.label} ({lockedLeave.meta.code})</span>
                              </span>
                            ) : isWeekOffRow ? (
                              <span
                                className="bg-cyan-500/15 text-cyan-300 border border-cyan-500/35 px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                                title="Friday Week Off — OT applies only if marked Present with shift hours"
                              >
                                <span>Week Off (Fri)</span>
                              </span>
                            ) : (
                              <>
                                {currentStatus === 'Present' && (
                                  <span className="bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                    <span>Present</span>
                                  </span>
                                )}

                                {currentStatus === 'GP Expiry' && (
                                  <span
                                    className="bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                                    title="Eligible only for basic salary (OT & Allowances excluded)"
                                  >
                                    <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                                    <span>GP Expiry</span>
                                  </span>
                                )}

                                {(currentStatus === 'Sick Leave' || (currentStatus as string) === 'SL') && (
                                  <span
                                    className="bg-teal-500/20 text-teal-300 border border-teal-500/40 px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                                    title="Eligible only for basic salary (OT & Allowances excluded)"
                                  >
                                    <Activity className="w-3.5 h-3.5 text-teal-400" />
                                    <span>Sick Leave (SL)</span>
                                  </span>
                                )}

                                {currentStatus === 'Absent' && (
                                  <span
                                    className="bg-rose-500/20 text-rose-300 border border-rose-500/40 px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                                    title="Auto deducted in Payroll"
                                  >
                                    <UserX className="w-3.5 h-3.5 text-rose-400" />
                                    <span>Absent (Unpaid)</span>
                                  </span>
                                )}

                                {currentStatus === 'Half Day' && (
                                  <span className="bg-purple-500/20 text-purple-300 border border-purple-500/30 px-2.5 py-1 rounded-xl text-xs font-bold inline-flex items-center space-x-1">
                                    <Clock className="w-3.5 h-3.5 text-purple-400" />
                                    <span>Half Day</span>
                                  </span>
                                )}

                                {currentStatus === 'On Leave' && (
                                  <span className="bg-sky-500/20 text-sky-300 border border-sky-500/30 px-2.5 py-1 rounded-xl text-xs font-bold inline-flex items-center space-x-1">
                                    <Calendar className="w-3.5 h-3.5 text-sky-400" />
                                    <span>On Leave</span>
                                  </span>
                                )}

                                {currentStatus === 'Late' && (
                                  <span className="bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2.5 py-1 rounded-xl text-xs font-bold inline-flex items-center space-x-1">
                                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                                    <span>Late Punch</span>
                                  </span>
                                )}

                                {rec?.isRegularized && (
                                  <div className="mt-1 flex items-center justify-center">
                                    <span 
                                      className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40 inline-flex items-center space-x-1 cursor-help shadow-sm"
                                      title={`Regularized by ${rec.regularizedBy || 'HR'}: ${rec.regularizationReason || 'On-Duty'}${rec.regularizationRemarks ? ' - ' + rec.regularizationRemarks : ''}`}
                                    >
                                      <Sparkles className="w-2.5 h-2.5 text-amber-300" />
                                      <span>REGULARIZED</span>
                                    </span>
                                  </div>
                                )}
                              </>
                            )}
                          </td>

                          {/* Quick Segmented 1-Click Status Controls for Individual Staff */}
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end space-x-1.5">
                              {lockedLeave ? (
                                <span
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700/80 text-slate-300 text-[11px] font-semibold"
                                  title={`Approved ${lockedLeave.meta.label} in Leave Management — Attendance & Clock editing is locked`}
                                >
                                  <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                  <span>Locked · {lockedLeave.meta.label}</span>
                                </span>
                              ) : (
                                <>
                                  {/* 1-Click Status Control Bar */}
                                  <div className="inline-flex bg-slate-950 p-0.5 rounded-xl border border-slate-800">
                                    
                                    {/* Present Button */}
                                    <button
                                      type="button"
                                      onClick={() => handleQuickSetStatus(emp, selectedDate, 'Present')}
                                      className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition flex items-center space-x-1 ${
                                        !isWeekOffRow && currentStatus === 'Present'
                                          ? 'bg-emerald-600 text-white shadow'
                                          : 'text-slate-400 hover:text-emerald-300 hover:bg-slate-900'
                                      }`}
                                      title={isSelectedDateFriday ? 'Mark Present on Friday (enter shift hours to apply Friday OT)' : 'Mark Present (Full Day)'}
                                    >
                                      <UserCheck className="w-3 h-3" />
                                      <span>Present</span>
                                    </button>
                                    {isSelectedDateFriday && (
                                      <button
                                        type="button"
                                        onClick={() => handleMarkEmployeeWeekOff(emp, selectedDate)}
                                        className={`px-2 py-1 rounded-lg font-bold text-[11px] transition ${
                                          isWeekOffRow
                                            ? 'bg-cyan-600 text-white shadow'
                                            : 'text-cyan-300/80 hover:text-cyan-200 hover:bg-cyan-950/40'
                                        }`}
                                        title="Mark Friday Week Off (0.00h, no OT)"
                                      >
                                        Off
                                      </button>
                                    )}

                                    {/* GP Expiry Button */}
                                    <button
                                      type="button"
                                      onClick={() => handleQuickSetStatus(emp, selectedDate, 'GP Expiry')}
                                      className={`px-2 py-1 rounded-lg font-bold text-[11px] transition flex items-center space-x-1 ${
                                        currentStatus === 'GP Expiry'
                                          ? 'bg-amber-600 text-white shadow ring-1 ring-amber-400'
                                          : 'text-amber-400/80 hover:text-amber-300 hover:bg-amber-950/40'
                                      }`}
                                      title="Mark GP Expiry - Eligible for Basic Salary only (OT & Allowances excluded)"
                                    >
                                      <ShieldAlert className="w-3 h-3" />
                                      <span>GP Exp</span>
                                    </button>

                                    {/* Sick Leave (SL) Button */}
                                    <button
                                      type="button"
                                      onClick={() => handleQuickSetStatus(emp, selectedDate, 'Sick Leave')}
                                      className={`px-2 py-1 rounded-lg font-bold text-[11px] transition flex items-center space-x-1 ${
                                        (currentStatus === 'Sick Leave' || (currentStatus as string) === 'SL')
                                          ? 'bg-teal-600 text-white shadow ring-1 ring-teal-400'
                                          : 'text-teal-400/80 hover:text-teal-300 hover:bg-teal-950/40'
                                      }`}
                                      title="Mark Sick Leave (SL) - Eligible for Basic Salary only (OT & Allowances excluded as per GP Expiry rule)"
                                    >
                                      <Activity className="w-3 h-3" />
                                      <span>SL</span>
                                    </button>

                                    {/* Absent Button */}
                                    <button
                                      type="button"
                                      onClick={() => handleQuickSetStatus(emp, selectedDate, 'Absent')}
                                      className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition flex items-center space-x-1 ${
                                        currentStatus === 'Absent'
                                          ? 'bg-red-600 text-white shadow ring-1 ring-red-400'
                                          : 'text-slate-400 hover:text-red-300 hover:bg-red-950/40'
                                      }`}
                                      title="Mark Absent - Auto deducts 1 day from Payroll"
                                    >
                                      <UserX className="w-3 h-3" />
                                      <span>Absent</span>
                                    </button>

                                    {/* Half Day Button */}
                                    <button
                                      type="button"
                                      onClick={() => handleQuickSetStatus(emp, selectedDate, 'Half Day')}
                                      className={`px-2 py-1 rounded-lg font-medium text-[11px] transition ${
                                        currentStatus === 'Half Day'
                                          ? 'bg-purple-600 text-white shadow'
                                          : 'text-slate-400 hover:text-purple-300 hover:bg-slate-900'
                                      }`}
                                      title="Mark Half Day (0.5 day deduction)"
                                    >
                                      Half
                                    </button>

                                    {/* Leave Button */}
                                    <button
                                      type="button"
                                      onClick={() => handleQuickSetStatus(emp, selectedDate, 'On Leave')}
                                      className={`px-2 py-1 rounded-lg font-medium text-[11px] transition ${
                                        currentStatus === 'On Leave'
                                          ? 'bg-sky-600 text-white shadow'
                                          : 'text-slate-400 hover:text-sky-300 hover:bg-slate-900'
                                      }`}
                                      title="Mark Approved Leave"
                                    >
                                      Leave
                                    </button>

                                  </div>

                                  {/* Regularize Attendance Button */}
                                  <button
                                    type="button"
                                    onClick={() => handleOpenRegularizeModal(emp, selectedDate)}
                                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition flex items-center space-x-1 ${
                                      rec?.isRegularized
                                        ? 'bg-purple-600/30 text-purple-300 border border-purple-500/50 hover:bg-purple-600 hover:text-white'
                                        : 'bg-slate-800 hover:bg-purple-950/60 text-slate-300 hover:text-purple-300 border border-slate-700/60'
                                    }`}
                                    title={rec?.isRegularized ? `Regularized: ${rec.regularizationReason || ''} - Click to re-edit` : "Regularize attendance for this employee"}
                                  >
                                    <Sparkles className="w-3 h-3 text-amber-300" />
                                    <span>{rec?.isRegularized ? 'Regularized' : 'Regularize'}</span>
                                  </button>

                                  {/* Edit Modal Button */}
                                  <button
                                    type="button"
                                    onClick={() => handleOpenIndividualModal(emp, selectedDate)}
                                    className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl transition"
                                    title="Edit full attendance details / custom absence reason"
                                  >
                                    <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                                  </button>
                                </>
                              )}

                              {/* Jump to Individual Monthly Calendar */}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedIndividualId(emp.id);
                                  setCalendarMonth(selectedDate.substring(0, 7));
                                  setActiveTab('individual');
                                }}
                                className="p-1.5 bg-slate-800 hover:bg-amber-500/20 text-slate-300 hover:text-amber-300 rounded-xl transition"
                                title="View individual 31-day attendance calendar"
                              >
                                <CalendarRange className="w-3.5 h-3.5 text-sky-400" />
                              </button>

                            </div>
                          </td>

                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      )}

      {/* ====================================================================== */}
      {/* SUB-VIEW: MONTHLY WORKFORCE ATTENDANCE TIMESHEET (WPS & QATAR LABOUR LAW) */}
      {/* ====================================================================== */}
      {activeTab === 'timesheet' && (
        <div className="space-y-6">
          {setActiveTabProp && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-cyan-950/35 border border-cyan-500/30 rounded-xl px-4 py-2.5 text-xs">
              <span className="text-cyan-100">
                Looking for <strong>individual hourly timesheets</strong> (Normal Hours, Normal OT, Friday OT, Holiday OT, contractor pro-rata &amp; signatures)?
              </span>
              <button
                type="button"
                onClick={() => setActiveTabProp('timesheets')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold cursor-pointer shrink-0"
              >
                Open Timesheets <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          
          {/* Timesheet Controls Bar: Month Picker, Department, Filters & Download Actions */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            
            <div className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4">
              
              {/* Left Side: Month Navigator & Dept / Search */}
              <div className="flex flex-wrap items-center gap-3 w-full xl:w-auto">
                
                {/* Month Navigator */}
                <div className="flex items-center space-x-1.5 bg-slate-950 p-1.5 rounded-xl border border-slate-800">
                  <button
                    onClick={() => navigateTimesheetMonth(-1)}
                    className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition"
                    title="Previous Month"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div className="flex items-center space-x-2 px-2">
                    <Calendar className="w-4 h-4 text-emerald-400" />
                    <input
                      type="month"
                      value={timesheetMonth}
                      onChange={e => {
                        setTimesheetMonth(e.target.value);
                        setSelectedAttendanceMonth(e.target.value);
                      }}
                      className="bg-transparent text-white font-bold text-xs focus:outline-none cursor-pointer"
                    />
                  </div>

                  <button
                    onClick={() => navigateTimesheetMonth(1)}
                    className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition"
                    title="Next Month"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Quick Month Jump Buttons */}
                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={selectPreviousMonth}
                    className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold transition border border-slate-700 flex items-center space-x-1"
                    title="Select previous month"
                  >
                    <span>Previous Month</span>
                  </button>
                  <button
                    type="button"
                    onClick={selectCurrentMonth}
                    className="px-2.5 py-1.5 bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 rounded-xl text-xs font-semibold transition flex items-center space-x-1"
                    title="Select current month"
                  >
                    <span>Current Month</span>
                  </button>
                </div>

                {/* Department Filter */}
                <div className="min-w-[170px]">
                  <select
                    value={timesheetDept}
                    onChange={e => setTimesheetDept(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-medium text-xs focus:outline-none"
                  >
                    <option value="All">All Departments ({departments.length})</option>
                    {departments.map(d => (
                      <option key={d.id} value={d.name}>{d.name}</option>
                    ))}
                  </select>
                </div>

                {/* Staff Search */}
                <div className="relative min-w-[210px]">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={timesheetSearch}
                    onChange={e => setTimesheetSearch(e.target.value)}
                    placeholder="Search name, ID, title..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-white text-xs placeholder-slate-500 focus:outline-none"
                  />
                  {timesheetSearch && (
                    <button
                      onClick={() => setTimesheetSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs"
                    >
                      ×
                    </button>
                  )}
                </div>

              </div>

              {/* Right Side: Download & Regularization Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto shrink-0">
                
                {/* Download Excel (.xlsx) */}
                <button
                  onClick={handleDownloadExcelTimesheet}
                  disabled={isExportingExcel}
                  className="group bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3.5 py-2 rounded-xl text-xs transition flex items-center space-x-2 shadow-lg shadow-emerald-600/20 shrink-0"
                  title="Download complete formatted Excel Timesheet with WPS calculations & formulas"
                >
                  <ExcelDownloadIcon size={18} className={isExportingExcel ? 'animate-bounce' : ''} />
                  <span>{isExportingExcel ? 'Generating XLSX...' : 'Download Excel (.xlsx)'}</span>
                </button>

                {/* Download PDF (.pdf) */}
                <button
                  onClick={handleDownloadPDFTimesheet}
                  disabled={isExportingPDF}
                  className="group bg-rose-600 hover:bg-rose-500 text-white font-bold px-3.5 py-2 rounded-xl text-xs transition flex items-center space-x-2 shadow-lg shadow-rose-600/20 shrink-0"
                  title="Download printable Landscape Timesheet as PDF"
                >
                  <PdfDownloadIcon size={18} className={isExportingPDF ? 'animate-bounce' : ''} />
                  <span>{isExportingPDF ? 'PDF...' : 'Download PDF'}</span>
                </button>

                {/* Print Timesheet */}
                <button
                  onClick={handlePrintTimesheet}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold px-3 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 shadow shrink-0"
                  title="Print Landscape Timesheet directly via browser print dialog"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Print</span>
                </button>

                {/* Regularize Attendance Button */}
                <button
                  onClick={() => handleOpenRegularizeModal()}
                  className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold px-3.5 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 shadow-lg shadow-purple-600/20 border border-purple-400/30 shrink-0"
                  title="Open Regularization Modal to correct missed biometric punches or field duty"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>Regularize Attendance</span>
                </button>

                {/* Regularization Audit Log */}
                <button
                  onClick={() => setShowRegularizeHistoryModal(true)}
                  className="bg-purple-950/40 hover:bg-purple-900/60 text-purple-300 border border-purple-500/40 font-medium px-3 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 shadow shrink-0"
                  title="View audit trail of regularized records"
                >
                  <History className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Audit Log ({regularizationHistory.length})</span>
                </button>

              </div>

            </div>

            {/* Filter Pills Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800/80 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-500 font-medium text-[11px] mr-1 flex items-center space-x-1">
                  <Filter className="w-3 h-3" />
                  <span>Filter Rows:</span>
                </span>
                <button
                  onClick={() => setTimesheetFilter('All')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                    timesheetFilter === 'All'
                      ? 'bg-emerald-600 text-white shadow'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  All Workforce ({timesheetData.allRows.length})
                </button>
                <button
                  onClick={() => setTimesheetFilter('Regularized')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition flex items-center space-x-1 ${
                    timesheetFilter === 'Regularized'
                      ? 'bg-purple-600 text-white shadow'
                      : 'bg-slate-800 text-purple-300 hover:bg-purple-950/40 border border-purple-500/30'
                  }`}
                >
                  <Sparkles className="w-3 h-3 text-amber-300" />
                  <span>Regularized Only ({timesheetData.allRows.filter(r => r.totals.regularizedDays > 0).length})</span>
                </button>
                <button
                  onClick={() => setTimesheetFilter('Absent')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition flex items-center space-x-1 ${
                    timesheetFilter === 'Absent'
                      ? 'bg-red-600 text-white shadow'
                      : 'bg-slate-800 text-red-300 hover:bg-red-950/40 border border-red-500/30'
                  }`}
                >
                  <UserX className="w-3 h-3" />
                  <span>With Absences ({timesheetData.allRows.filter(r => r.totals.absentDays > 0).length})</span>
                </button>
                <button
                  onClick={() => setTimesheetFilter('Leave')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition flex items-center space-x-1 ${
                    timesheetFilter === 'Leave'
                      ? 'bg-sky-600 text-white shadow'
                      : 'bg-slate-800 text-sky-300 hover:bg-sky-950/40 border border-sky-500/30'
                  }`}
                >
                  <Calendar className="w-3 h-3" />
                  <span>On Leave ({timesheetData.allRows.filter(r => r.totals.leaveDays > 0).length})</span>
                </button>
              </div>

              <div className="text-[11px] text-slate-400">
                Period: <strong className="text-white">{timesheetData.monthName} {timesheetData.year}</strong> • {timesheetData.daysInfo.length} Days • Department: <strong className="text-white">{timesheetDept}</strong>
              </div>
            </div>

          </div>

          {/* KPI Metrics Summary Row for Selected Month */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
            
            {/* Workforce Staff */}
            <AttendanceStatusCard index={0} glowColor="rgba(34, 211, 238, 0.18)" className="bg-slate-900 border border-slate-800 hover:border-slate-700 p-4 rounded-2xl shadow-sm transition-colors">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
                <span>Workforce</span>
                <Users className="w-3.5 h-3.5 text-cyan-400" />
              </div>
              <p className="text-2xl font-bold text-white font-mono">{timesheetData.stats.totalStaff}</p>
              <span className="text-[10px] text-slate-500 block mt-0.5">Active Employees</span>
            </AttendanceStatusCard>

            {/* Total Paid Days (Emerald Highlight) */}
            <AttendanceStatusCard index={1} glowColor="rgba(16, 185, 129, 0.22)" className="bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-900 border border-emerald-500/40 p-4 rounded-2xl shadow-sm transition-colors">
              <div className="flex items-center justify-between text-emerald-400 text-xs mb-1">
                <span className="font-bold">Total Paid Days</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <p className="text-2xl font-bold text-emerald-300 font-mono">{timesheetData.stats.totalPaidDaysSum.toFixed(1)}</p>
              <span className="text-[10px] text-emerald-400/80 block mt-0.5">WPS Payable Days</span>
            </AttendanceStatusCard>

            {/* Present Days */}
            <AttendanceStatusCard index={2} glowColor="rgba(16, 185, 129, 0.18)" className="bg-slate-900 border border-slate-800 hover:border-slate-700 p-4 rounded-2xl shadow-sm transition-colors">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
                <span>Present Days</span>
                <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <p className="text-2xl font-bold text-white font-mono">{timesheetData.stats.totalPresentDaysSum.toFixed(1)}</p>
              <span className="text-[10px] text-emerald-400 block mt-0.5">Standard Shifts</span>
            </AttendanceStatusCard>

            {/* Weekly Rest Days (Fridays) */}
            <AttendanceStatusCard index={3} glowColor="rgba(148, 163, 184, 0.16)" className="bg-slate-900 border border-slate-800 hover:border-slate-700 p-4 rounded-2xl shadow-sm transition-colors">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
                <span>Weekly Offs</span>
                <CalendarDays className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <p className="text-2xl font-bold text-slate-300 font-mono">{timesheetData.stats.totalOffDaysSum}</p>
              <span className="text-[10px] text-slate-500 block mt-0.5">Friday Rest Days</span>
            </AttendanceStatusCard>

            {/* Approved Leaves */}
            <AttendanceStatusCard index={4} glowColor="rgba(14, 165, 233, 0.20)" className="bg-slate-900 border border-slate-800 hover:border-slate-700 p-4 rounded-2xl shadow-sm transition-colors">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
                <span>Approved Leaves</span>
                <CalendarCheck className="w-3.5 h-3.5 text-sky-400" />
              </div>
              <p className="text-2xl font-bold text-sky-300 font-mono">{timesheetData.stats.totalLeaveDaysSum}</p>
              <span className="text-[10px] text-sky-400/80 block mt-0.5">Annual / Sick</span>
            </AttendanceStatusCard>

            {/* Absences (Unpaid Deductions) */}
            <AttendanceStatusCard index={5} glowColor="rgba(244, 63, 94, 0.20)" className="bg-slate-900 border border-red-500/30 p-4 rounded-2xl shadow-sm transition-colors">
              <div className="flex items-center justify-between text-red-400 text-xs mb-1">
                <span className="font-bold">Absent Days</span>
                <UserX className="w-3.5 h-3.5 text-red-400" />
              </div>
              <p className="text-2xl font-bold text-red-400 font-mono">{timesheetData.stats.totalAbsentDaysSum}</p>
              <span className="text-[10px] text-red-400/80 block mt-0.5">Unpaid Salary Deductions</span>
            </AttendanceStatusCard>

            {/* Regularized Days */}
            <AttendanceStatusCard index={6} glowColor="rgba(168, 85, 247, 0.22)" className="bg-gradient-to-br from-purple-950/40 via-slate-900 to-slate-900 border border-purple-500/40 p-4 rounded-2xl shadow-sm transition-colors">
              <div className="flex items-center justify-between text-purple-300 text-xs mb-1">
                <span className="font-bold flex items-center space-x-1">
                  <Sparkles className="w-3 h-3 text-amber-300" />
                  <span>Regularized</span>
                </span>
                <CheckCheck className="w-3.5 h-3.5 text-purple-400" />
              </div>
              <p className="text-2xl font-bold text-purple-300 font-mono">{timesheetData.stats.totalRegularizedDaysSum}</p>
              <span className="text-[10px] text-purple-400/80 block mt-0.5">Condoned / Field Duty</span>
            </AttendanceStatusCard>

          </div>

          {/* Full Interactive Workforce Monthly Timesheet Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            
            {/* Table Header Bar */}
            <div className="p-4 border-b border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-900/90">
              <div className="flex items-center space-x-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                <h3 className="font-bold text-white text-sm tracking-tight">
                  Workforce Attendance Grid • {timesheetData.monthName} {timesheetData.year}
                </h3>
                <span className="bg-slate-800 text-slate-300 text-[10px] font-mono px-2 py-0.5 rounded-full border border-slate-700">
                  {timesheetData.rows.length} Staff Shown
                </span>
              </div>
              <div className="text-[11px] text-slate-400 flex items-center space-x-2">
                <span className="inline-block w-2 h-2 rounded-full bg-emerald-400"></span>
                <span>Click any day cell to quickly regularize or correct attendance</span>
              </div>
            </div>

            {/* Scrollable Grid Container */}
            <div className="overflow-x-auto max-h-[640px] overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                
                {/* Table Head */}
                <thead className="sticky top-0 z-30 bg-slate-950 text-slate-300 font-semibold shadow-md">
                  
                  {/* Super Group Header */}
                  <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400 bg-slate-950">
                    <th colSpan={3} className="py-2 px-3 text-left sticky left-0 z-40 bg-slate-950 border-r-2 border-slate-700 text-white font-bold">
                      Workforce Employee
                    </th>
                    <th colSpan={2} className="py-2 px-3 text-left border-r border-slate-800 bg-slate-950 text-slate-400">
                      Designation & Dept
                    </th>
                    <th colSpan={timesheetData.daysInfo.length} className="py-2 px-3 text-center border-r border-slate-800 bg-slate-950 text-sky-400">
                      Daily Attendance Log ({timesheetData.monthName} 1 – {timesheetData.daysInfo.length})
                    </th>
                    <th colSpan={8} className="py-2 px-3 text-center bg-slate-950 text-emerald-400">
                      Monthly Summary & Payroll Totals
                    </th>
                  </tr>

                  {/* Column Headers (Day Numbers & Weekday Names) */}
                  <tr className="border-b border-slate-800 text-[11px]">
                    <th className="py-2.5 px-2 w-[40px] min-w-[40px] max-w-[40px] text-center sticky left-0 z-40 bg-slate-950 border-r border-slate-800/80">#</th>
                    <th className="py-2.5 px-3 w-[72px] min-w-[72px] max-w-[72px] sticky left-[40px] z-40 bg-slate-950 border-r border-slate-800/80 font-mono">Emp ID</th>
                    <th className="py-2.5 px-3 w-[180px] min-w-[180px] max-w-[180px] sticky left-[112px] z-40 bg-slate-950 border-r-2 border-slate-700 shadow-[6px_0_12px_rgba(0,0,0,0.6)]">Employee Name</th>
                    <th className="py-2.5 px-3 min-w-[130px] max-w-[150px] border-r border-slate-800/80 text-slate-400">Designation</th>
                    <th className="py-2.5 px-3 min-w-[120px] max-w-[140px] border-r border-slate-700 text-slate-400">Department</th>

                    {/* Day Columns */}
                    {timesheetData.daysInfo.map(d => (
                      <th
                        key={d.dateKey}
                        className={`py-1.5 px-1 min-w-[34px] max-w-[36px] text-center border-r border-slate-800/60 font-mono ${
                          d.isFriday
                            ? 'bg-slate-900 text-amber-300 font-bold border-r border-slate-700'
                            : d.isHoliday
                            ? 'bg-sky-950/60 text-sky-300 font-bold'
                            : 'text-slate-300'
                        }`}
                        title={d.isHoliday ? `${d.holidayName || 'Public Holiday'} on ${d.dateKey}` : `${d.dayName}, ${d.dateKey}`}
                      >
                        <div className="text-[11px] leading-tight font-bold">{d.dayNumber}</div>
                        <div className={`text-[9px] uppercase tracking-tighter ${d.isFriday ? 'text-amber-400 font-bold' : 'text-slate-500'}`}>
                          {d.dayName}
                        </div>
                      </th>
                    ))}

                    {/* Monthly Summary Headers */}
                    <th className="py-2 px-2.5 min-w-[65px] text-center bg-emerald-950/60 text-emerald-300 font-bold border-l border-emerald-500/40">
                      PAID<br/>DAYS
                    </th>
                    <th className="py-2 px-2 text-center text-slate-300 min-w-[42px]">P</th>
                    <th className="py-2 px-2 text-center text-slate-400 min-w-[42px]">OFF</th>
                    <th className="py-2 px-2 text-center text-sky-300 min-w-[42px]">L</th>
                    <th className="py-2 px-2 text-center text-red-400 font-bold min-w-[42px]">A</th>
                    <th className="py-2 px-2 text-center text-purple-300 min-w-[42px]">HD</th>
                    <th className="py-2 px-2 text-center text-purple-300 font-bold min-w-[46px] bg-purple-950/30">REG</th>
                    <th className="py-2 px-3 text-right text-slate-400 min-w-[80px]">Action</th>
                  </tr>
                </thead>

                {/* Table Body */}
                <tbody className="divide-y divide-slate-800/60 font-sans">
                  {timesheetData.rows.length === 0 ? (
                    <tr>
                      <td colSpan={5 + timesheetData.daysInfo.length + 8} className="py-12 text-center text-slate-500">
                        <Users className="w-8 h-8 mx-auto mb-2 text-slate-600 opacity-60" />
                        <p className="font-medium text-sm">No employees match the selected department or filter criteria.</p>
                        <button
                          onClick={() => { setTimesheetDept('All'); setTimesheetSearch(''); setTimesheetFilter('All'); }}
                          className="mt-2 text-xs text-amber-400 hover:underline font-bold"
                        >
                          Clear Filters
                        </button>
                      </td>
                    </tr>
                  ) : (
                    timesheetData.rows.map((row, idx) => (
                      <tr 
                        key={row.employee.id} 
                        className="hover:bg-slate-800/40 transition group"
                      >
                        {/* 1. S.No */}
                        <td className="py-2.5 px-2 text-center text-slate-500 font-mono text-[10px] w-[40px] min-w-[40px] max-w-[40px] sticky left-0 z-20 bg-slate-900 group-hover:bg-slate-850 border-r border-slate-800/80">
                          {idx + 1}
                        </td>

                        {/* 2. Emp ID */}
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-300 text-[11px] w-[72px] min-w-[72px] max-w-[72px] sticky left-[40px] z-20 bg-slate-900 group-hover:bg-slate-850 border-r border-slate-800/80">
                          {row.employee.empNo}
                        </td>

                        {/* 3. Employee Name */}
                        <td className="py-2.5 px-3 w-[180px] min-w-[180px] max-w-[180px] sticky left-[112px] z-20 bg-slate-900 group-hover:bg-slate-850 border-r-2 border-slate-700 shadow-[6px_0_12px_rgba(0,0,0,0.6)]">
                          <div className="flex items-center space-x-2">
                            <div className="w-6 h-6 rounded-full bg-slate-800 text-slate-300 flex items-center justify-center font-bold text-[10px] shrink-0 border border-slate-700">
                              {row.employee.name.split(' ').map(n => n[0]).join('').substring(0, 2)}
                            </div>
                            <span className="font-semibold text-white truncate max-w-[130px]" title={row.employee.name}>
                              {row.employee.name}
                            </span>
                          </div>
                        </td>

                        {/* 4. Designation (Scrollable) */}
                        <td className="py-2.5 px-3 text-slate-400 text-[11px] truncate min-w-[130px] max-w-[150px] border-r border-slate-800/80" title={row.employee.designation}>
                          {row.employee.designation}
                        </td>

                        {/* 5. Department (Scrollable) */}
                        <td className="py-2.5 px-3 text-slate-400 text-[11px] truncate min-w-[120px] max-w-[140px] border-r border-slate-700" title={row.employee.department}>
                          {row.employee.department}
                        </td>

                        {/* Daily Attendance Columns */}
                        {row.days.map(day => {
                          const isReg = day.isRegularized;
                          const isLockedLeave = Boolean(day.isApprovedLeave);
                          let cellBg = '';
                          let textCol = 'text-slate-300';
                          let titleText = `${row.employee.name} • ${day.dateKey}: ${day.statusLabel} (${day.checkIn} → ${day.checkOut})`;

                          if (isLockedLeave) {
                            titleText += ` | 🔒 Locked (Approved ${day.statusLabel} from Leave Management)`;
                          } else if (isReg) {
                            titleText += ` | [*] REGULARIZED by ${day.regularizedBy || 'HR'}: ${day.regularizationReason || 'Approved Duty'}`;
                          }

                          if (day.statusCode === 'P') {
                            cellBg = isReg ? 'bg-emerald-500/30' : 'bg-emerald-500/15';
                            textCol = 'text-emerald-300';
                          } else if (day.statusCode === 'A') {
                            cellBg = 'bg-red-500/25';
                            textCol = 'text-red-400 font-bold';
                          } else if (day.statusCode === 'AL') {
                            cellBg = 'bg-sky-500/25';
                            textCol = 'text-sky-300 font-bold';
                          } else if (day.statusCode === 'SL') {
                            cellBg = 'bg-teal-500/25';
                            textCol = 'text-teal-300 font-bold';
                          } else if (day.statusCode === 'UL') {
                            cellBg = 'bg-orange-500/25';
                            textCol = 'text-orange-300 font-bold';
                          } else if (day.statusCode === 'EL') {
                            cellBg = 'bg-amber-500/25';
                            textCol = 'text-amber-300 font-bold';
                          } else if (day.statusCode === 'ML') {
                            cellBg = 'bg-pink-500/25';
                            textCol = 'text-pink-300 font-bold';
                          } else if (day.statusCode === 'PL') {
                            cellBg = 'bg-indigo-500/25';
                            textCol = 'text-indigo-300 font-bold';
                          } else if (day.statusCode === 'HL') {
                            cellBg = 'bg-emerald-500/25';
                            textCol = 'text-emerald-300 font-bold';
                          } else if (day.statusCode === 'BL') {
                            cellBg = 'bg-slate-600/35';
                            textCol = 'text-slate-200 font-bold';
                          } else if (day.statusCode === 'CL') {
                            cellBg = 'bg-cyan-500/25';
                            textCol = 'text-cyan-300 font-bold';
                          } else if (day.statusCode === 'L') {
                            cellBg = 'bg-amber-500/20';
                            textCol = 'text-amber-300 font-bold';
                          } else if (day.statusCode === 'HD') {
                            cellBg = 'bg-purple-500/25';
                            textCol = 'text-purple-300 font-bold';
                          } else if (day.statusCode === 'LT') {
                            cellBg = 'bg-orange-500/20';
                            textCol = 'text-orange-300';
                          } else if (day.statusCode === 'GP') {
                            cellBg = 'bg-rose-500/25';
                            textCol = 'text-rose-300 font-bold';
                          } else if (day.statusCode === 'OFF') {
                            cellBg = 'bg-slate-950/70';
                            textCol = 'text-slate-500';
                          } else if (day.statusCode === 'PH') {
                            cellBg = 'bg-sky-950/50';
                            textCol = 'text-sky-300';
                          }

                          return (
                            <td
                              key={day.dateKey}
                              onClick={() => {
                                if (isLockedLeave) {
                                  showToast(`🔒 ${row.employee.name} (${day.dateKey}) is locked by Approved ${day.statusLabel}. Editing in Attendance & Clock is disabled.`);
                                  return;
                                }
                                handleOpenRegularizeModal(row.employee, day.dateKey);
                              }}
                              className={`py-1 px-0.5 text-center border-r border-slate-800/60 font-mono text-[10px] transition ${
                                isLockedLeave
                                  ? 'cursor-not-allowed'
                                  : 'cursor-pointer hover:ring-2 hover:ring-cyan-400 hover:z-10'
                              } ${cellBg} ${textCol}`}
                              title={isLockedLeave ? titleText : `${titleText} (Click to regularize / edit)`}
                            >
                              <div className="flex items-center justify-center space-x-0.5">
                                <span>{day.statusCode}</span>
                                {isLockedLeave && (
                                  <Lock className="w-2 h-2 text-amber-300/90 shrink-0" />
                                )}
                                {!isLockedLeave && isReg && (
                                  <span className="text-[10px] text-amber-300 font-black animate-pulse leading-none" title="Regularized attendance">
                                    *
                                  </span>
                                )}
                              </div>
                            </td>
                          );
                        })}

                        {/* Summary: Paid Days */}
                        <td className="py-2.5 px-2.5 text-center font-mono font-bold bg-emerald-950/30 text-emerald-300 border-l border-emerald-500/30 text-xs">
                          {row.totals.paidDays.toFixed(1)}
                        </td>

                        {/* Summary: Present */}
                        <td className="py-2.5 px-2 text-center font-mono text-slate-200 text-xs">
                          {row.totals.presentDays.toFixed(1)}
                        </td>

                        {/* Summary: Off */}
                        <td className="py-2.5 px-2 text-center font-mono text-slate-400 text-xs">
                          {row.totals.weeklyOffDays}
                        </td>

                        {/* Summary: Leave */}
                        <td className="py-2.5 px-2 text-center font-mono text-sky-300 text-xs">
                          {row.totals.leaveDays}
                        </td>

                        {/* Summary: Absent */}
                        <td className={`py-2.5 px-2 text-center font-mono text-xs ${
                          row.totals.absentDays > 0 ? 'bg-red-950/30 text-red-400 font-bold' : 'text-slate-500'
                        }`}>
                          {row.totals.absentDays}
                        </td>

                        {/* Summary: Half Day */}
                        <td className="py-2.5 px-2 text-center font-mono text-purple-300 text-xs">
                          {row.totals.halfDays}
                        </td>

                        {/* Summary: Regularized Days */}
                        <td className={`py-2.5 px-2 text-center font-mono text-xs ${
                          row.totals.regularizedDays > 0 ? 'bg-purple-950/40 text-purple-300 font-bold' : 'text-slate-600'
                        }`}>
                          {row.totals.regularizedDays > 0 ? (
                            <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 font-bold inline-flex items-center space-x-0.5">
                              <Sparkles className="w-2.5 h-2.5 text-amber-300" />
                              <span>{row.totals.regularizedDays}</span>
                            </span>
                          ) : (
                            '0'
                          )}
                        </td>

                        {/* Quick Row Action: Regularize Employee */}
                        <td className="py-2.5 px-3 text-right">
                          <button
                            onClick={() => handleOpenRegularizeModal(row.employee, selectedDate)}
                            className="px-2 py-1 bg-slate-800 hover:bg-purple-900/60 text-slate-300 hover:text-purple-300 border border-slate-700 hover:border-purple-500/50 rounded-lg text-[10px] font-bold transition inline-flex items-center space-x-1"
                            title={`Regularize attendance for ${row.employee.name}`}
                          >
                            <Sparkles className="w-2.5 h-2.5 text-amber-300" />
                            <span>Regularize</span>
                          </button>
                        </td>

                      </tr>
                    ))
                  )}
                </tbody>

                {/* Table Footer: Daily Headcount & Workforce Totals */}
                <tfoot className="sticky bottom-0 z-30 bg-slate-950 font-semibold border-t-2 border-slate-700 shadow-xl">
                  
                  {/* Row 1: Daily Present Headcount */}
                  <tr className="border-b border-slate-800 text-[11px] bg-slate-950">
                    <td colSpan={3} className="py-2 px-3 text-left font-bold text-slate-300 sticky left-0 z-40 bg-slate-950 border-r-2 border-slate-700 shadow-[6px_0_12px_rgba(0,0,0,0.6)]">
                      DAILY PRESENT HEADCOUNT:
                    </td>
                    <td colSpan={2} className="py-2 px-2 text-center text-slate-500 font-mono text-[10px] border-r border-slate-800">
                      --
                    </td>

                    {timesheetData.daysInfo.map((d, dIdx) => {
                      const presentCount = timesheetData.rows.filter(r => {
                        const day = r.days[dIdx];
                        return day?.statusCode === 'P' || day?.statusCode === 'LT' || day?.statusCode === 'GP' || (day?.statusCode === 'SL' && !day?.isApprovedLeave);
                      }).length;
                      return (
                        <td
                          key={d.dateKey}
                          className={`py-2 px-1 text-center font-mono text-[10px] border-r border-slate-800/80 font-bold ${
                            d.isFriday ? 'bg-slate-900 text-amber-400' : 'text-emerald-400'
                          }`}
                        >
                          {presentCount}
                        </td>
                      );
                    })}

                    {/* Footer Totals */}
                    <td className="py-2 px-2.5 text-center font-mono font-bold bg-emerald-950/60 text-emerald-300 text-xs border-l border-emerald-500/40">
                      {timesheetData.stats.totalPaidDaysSum.toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-center font-mono text-emerald-400 font-bold text-xs">
                      {timesheetData.stats.totalPresentDaysSum.toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-center font-mono text-slate-400 font-bold text-xs">
                      {timesheetData.stats.totalOffDaysSum}
                    </td>
                    <td className="py-2 px-2 text-center font-mono text-sky-400 font-bold text-xs">
                      {timesheetData.stats.totalLeaveDaysSum}
                    </td>
                    <td className="py-2 px-2 text-center font-mono text-red-400 font-bold text-xs">
                      {timesheetData.stats.totalAbsentDaysSum}
                    </td>
                    <td className="py-2 px-2 text-center font-mono text-purple-300 font-bold text-xs">
                      {timesheetData.stats.totalHalfDaysSum}
                    </td>
                    <td className="py-2 px-2 text-center font-mono text-purple-300 font-bold text-xs bg-purple-950/40">
                      {timesheetData.stats.totalRegularizedDaysSum}
                    </td>
                    <td className="py-2 px-3 text-right text-[10px] text-slate-500">
                      Totals
                    </td>
                  </tr>

                </tfoot>

              </table>
            </div>

            {/* Bottom Status Legend & Statutory Compliance Note */}
            <div className="p-4 bg-slate-950/90 border-t border-slate-800 space-y-3">
              
              {/* Status Code Legend */}
              <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
                <span className="font-bold text-slate-400 uppercase tracking-wider text-[10px]">Legend:</span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                  [ P ] Present
                </span>
                <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/30 font-bold">
                  [ A ] Absent (Unpaid)
                </span>
                <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 font-bold">
                  [ AL ] Annual Leave
                </span>
                <span className="px-2 py-0.5 rounded bg-teal-500/20 text-teal-300 border border-teal-500/30 font-bold">
                  [ SL ] Sick Leave
                </span>
                <span className="px-2 py-0.5 rounded bg-orange-500/20 text-orange-300 border border-orange-500/30 font-bold">
                  [ UL ] Unpaid Leave
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold">
                  [ EL / L ] Emergency / Other Leave
                </span>
                <span className="px-2 py-0.5 rounded bg-pink-500/20 text-pink-300 border border-pink-500/30 font-bold">
                  [ ML / PL / HL / BL ] Special Leave
                </span>
                <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 font-bold">
                  [ HD ] Half Day (0.5)
                </span>
                <span className="px-2 py-0.5 rounded bg-orange-500/20 text-orange-300 border border-orange-500/30 font-bold">
                  [ LT ] Late Arrival
                </span>
                <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold">
                  [ GP ] Gate Pass Expiry
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700 font-bold">
                  [ OFF ] Friday Rest Day
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-800/80 text-amber-300 border border-amber-500/30 font-bold inline-flex items-center space-x-1">
                  <Lock className="w-3 h-3 text-amber-400" />
                  <span>Approved Leave Locked</span>
                </span>
                <span className="px-2 py-0.5 rounded bg-purple-500/25 text-purple-300 border border-purple-400/40 font-bold inline-flex items-center space-x-1">
                  <Sparkles className="w-3 h-3 text-amber-300" />
                  <span>[ * ] Regularized Attendance</span>
                </span>
              </div>

              {/* Compliance & Signatory Row */}
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 pt-3 border-t border-slate-850 text-xs text-slate-400">
                <div className="flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    State of Qatar Labour Law No. (14) Article (73) & Wage Protection System (WPS) Compliant. Paid days automatically synchronize with monthly WPS SIF payroll generation.
                  </span>
                </div>

                <div className="flex items-center space-x-4 text-[11px] shrink-0">
                  <div>
                    Prepared: <strong className="text-slate-300">Site Timekeeper</strong>
                  </div>
                  <div>•</div>
                  <div>
                    Verified: <strong className="text-slate-300">HR Manager</strong>
                  </div>
                  <div>•</div>
                  <div>
                    Approved: <strong className="text-slate-300">General Manager</strong>
                  </div>
                </div>
              </div>

            </div>

          </div>

        </div>
      )}

      {/* ====================================================================== */}
      {/* SUB-VIEW 3: INDIVIDUAL EMPLOYEE MONTHLY ATTENDANCE CALENDAR */}
      {/* ====================================================================== */}
      {activeTab === 'individual' && (
        <div className="space-y-6">
          
          {/* Employee Picker & Month Selector Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
            
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 w-full lg:w-auto">
              
              {/* Employee Selector */}
              <div className="w-full sm:w-72">
                <label className="block text-slate-400 text-[11px] mb-1 font-medium">Select Employee to Manage Attendance</label>
                <select
                  value={selectedIndividualId}
                  onChange={e => setSelectedIndividualId(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-medium text-xs focus:outline-none"
                >
                  {employees.map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.empNo} - {emp.name} ({emp.department})
                    </option>
                  ))}
                </select>
              </div>

              {/* Month Picker */}
              <div className="w-full sm:w-48">
                <label className="block text-slate-400 text-[11px] mb-1 font-medium">Select Payroll Month</label>
                <input
                  type="month"
                  value={calendarMonth}
                  onChange={e => {
                    setCalendarMonth(e.target.value);
                    setSelectedAttendanceMonth(e.target.value);
                  }}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-amber-300 font-mono font-bold text-xs focus:outline-none cursor-pointer"
                />
              </div>

            </div>

            {/* Employee Summary Card Header */}
            {selectedIndividualEmp && (
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center space-x-4 w-full lg:w-auto justify-between">
                <div>
                  <span className="text-white font-bold text-sm block">{selectedIndividualEmp.name}</span>
                  <div className="flex items-center space-x-2 text-[11px] text-slate-400 mt-0.5">
                    <span className="text-amber-400 font-mono">ID: {selectedIndividualEmp.empNo}</span>
                    <span>• {selectedIndividualEmp.designation}</span>
                    <span>• {selectedIndividualEmp.department}</span>
                  </div>
                </div>

                {canViewFinancial ? (
                  <div className="text-right pl-4 border-l border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Basic Wage</span>
                    <span className="text-xs font-mono font-bold text-emerald-400">
                      QAR {selectedIndividualEmp.basicSalary} /mo
                    </span>
                    <span className="text-[9px] text-slate-500 block font-mono">
                      (QAR {individualMonthMetrics.dailyWage}/day)
                    </span>
                  </div>
                ) : (
                  <div className="text-right pl-4 border-l border-slate-800 flex items-center space-x-1.5 text-amber-400/90 text-[11px] font-semibold">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Wage Restricted</span>
                  </div>
                )}
              </div>
            )}

          </div>

          {/* Individual Month Statistics KPI Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
            
            {/* Total Days */}
            <AttendanceStatusCard index={0} glowColor="rgba(148, 163, 184, 0.16)" className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-3.5 transition-colors">
              <span className="text-slate-400 text-[11px] block">Month Days</span>
              <span className="text-xl font-bold font-mono text-white mt-1 block">{individualMonthMetrics.totalDays}</span>
              <span className="text-[10px] text-slate-500 block">{calendarMonth}</span>
            </AttendanceStatusCard>

            {/* Present Days */}
            <AttendanceStatusCard index={1} glowColor="rgba(16, 185, 129, 0.20)" className="bg-slate-900 border border-emerald-500/30 bg-emerald-950/10 rounded-2xl p-3.5 transition-colors">
              <span className="text-emerald-300 text-[11px] font-bold block">Worked Days</span>
              <span className="text-xl font-bold font-mono text-emerald-300 mt-1 block">{individualMonthMetrics.present}</span>
              <span className="text-[10px] text-emerald-400/80 block">Present on duty</span>
            </AttendanceStatusCard>

            {/* GP Expiry Days */}
            <AttendanceStatusCard
              index={2}
              glowColor="rgba(245, 158, 11, 0.20)"
              className={`bg-slate-900 rounded-2xl p-3.5 transition-colors ${
                individualMonthMetrics.gpExpiry > 0
                  ? 'border border-amber-500/50 bg-amber-950/20 ring-1 ring-amber-500/30'
                  : 'border border-slate-800 hover:border-slate-700'
              }`}
            >
              <span className="text-amber-300 text-[11px] font-bold block">GP Expiry Days</span>
              <span className="text-xl font-bold font-mono text-amber-400 mt-1 block">{individualMonthMetrics.gpExpiry}</span>
              <span className="text-[10px] text-amber-300/80 block">Basic only (No OT/Allw)</span>
            </AttendanceStatusCard>

            {/* Sick Leave (SL) Days */}
            <AttendanceStatusCard
              index={3}
              glowColor="rgba(20, 184, 166, 0.20)"
              className={`bg-slate-900 rounded-2xl p-3.5 transition-colors ${
                individualMonthMetrics.sickLeave > 0
                  ? 'border border-teal-500/50 bg-teal-950/20 ring-1 ring-teal-500/30'
                  : 'border border-slate-800 hover:border-slate-700'
              }`}
            >
              <span className="text-teal-300 text-[11px] font-bold block">Sick Leave (SL)</span>
              <span className="text-xl font-bold font-mono text-teal-400 mt-1 block">{individualMonthMetrics.sickLeave}</span>
              <span className="text-[10px] text-teal-300/80 block">Basic only (No OT/Allw)</span>
            </AttendanceStatusCard>

            {/* Absent Days - Unpaid */}
            <AttendanceStatusCard
              index={4}
              glowColor="rgba(244, 63, 94, 0.20)"
              className={`bg-slate-900 rounded-2xl p-3.5 transition-colors ${
                individualMonthMetrics.absent > 0
                  ? 'border border-red-500/50 bg-red-950/20 ring-1 ring-red-500/30'
                  : 'border border-slate-800 hover:border-slate-700'
              }`}
            >
              <span className="text-red-300 text-[11px] font-bold block">Absent Days</span>
              <span className="text-xl font-bold font-mono text-red-400 mt-1 block">{individualMonthMetrics.absent}</span>
              <span className="text-[10px] text-red-300/80 block">Unpaid full days</span>
            </AttendanceStatusCard>

            {/* Half Days */}
            <AttendanceStatusCard index={5} glowColor="rgba(168, 85, 247, 0.20)" className="bg-slate-900 border border-purple-500/30 bg-purple-950/10 rounded-2xl p-3.5 transition-colors">
              <span className="text-purple-300 text-[11px] font-medium block">Half Days</span>
              <span className="text-xl font-bold font-mono text-purple-300 mt-1 block">{individualMonthMetrics.halfDay}</span>
              <span className="text-[10px] text-purple-400/80 block">0.5 day deductions</span>
            </AttendanceStatusCard>

            {/* Approved Leave */}
            <AttendanceStatusCard index={6} glowColor="rgba(14, 165, 233, 0.20)" className="bg-slate-900 border border-sky-500/30 bg-sky-950/10 rounded-2xl p-3.5 transition-colors">
              <span className="text-sky-300 text-[11px] font-medium block">On Leave</span>
              <span className="text-xl font-bold font-mono text-sky-300 mt-1 block">{individualMonthMetrics.leave}</span>
              <span className="text-[10px] text-sky-400/80 block">Approved annual/sick</span>
            </AttendanceStatusCard>

            {/* Total Payroll Deduction Amount */}
            <AttendanceStatusCard
              index={7}
              glowColor="rgba(245, 158, 11, 0.20)"
              className={`bg-slate-900 rounded-2xl p-3.5 transition-colors ${
                canViewFinancial && individualMonthMetrics.totalAbsentDeduction > 0
                  ? 'border border-amber-500/40 bg-amber-950/20'
                  : 'border border-slate-800 hover:border-slate-700'
              }`}
            >
              <span className="text-amber-300 text-[11px] font-bold block">Payroll Penalty</span>
              {canViewFinancial ? (
                <>
                  <span className="text-xl font-bold font-mono text-amber-300 mt-1 block">
                    -QAR {individualMonthMetrics.totalAbsentDeduction}
                  </span>
                  <span className="text-[10px] text-amber-400/80 block">Deducted in WPS file</span>
                </>
              ) : (
                <>
                  <span className="text-xs font-bold text-amber-300/90 mt-2 inline-flex items-center space-x-1">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Restricted</span>
                  </span>
                  <span className="text-[10px] text-slate-500 mt-1 block">HR / GM Only</span>
                </>
              )}
            </AttendanceStatusCard>

          </div>

          {/* Visual 31-Day Calendar Grid */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center space-x-2">
                  <CalendarDays className="w-4 h-4 text-amber-400" />
                  <span>Daily Attendance Matrix for {selectedIndividualEmp?.name} ({calendarMonth})</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Click on any day's quick status pill to toggle <strong className="text-red-400">Absent</strong> / <strong className="text-amber-400">GP Expiry</strong> / <strong className="text-emerald-400">Present</strong> / <strong className="text-purple-400">Half Day</strong>.
                </p>
              </div>

              {/* Quick Actions */}
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedIndividualEmp) return;
                    individualCalendarDays.forEach(d => {
                      if (!d.isFriday && !d.isApprovedLeave && (d.status === 'Absent' || d.status === 'GP Expiry')) {
                        setEmployeeAttendanceStatus(selectedIndividualEmp.id, d.date, 'Present', {
                          checkIn: '08:00',
                          checkOut: '17:00'
                        });
                      }
                    });
                    showToast(`✅ Set all unlocked regular workdays to Present for ${selectedIndividualEmp.name}.`);
                  }}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-medium transition"
                >
                  Clear All Absences
                </button>
              </div>
            </div>

            {/* Calendar Day Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
              {individualCalendarDays.map(dayInfo => {
                const isSelectedForEdit = dayInfo.date === selectedDate;

                return (
                  <div
                    key={dayInfo.date}
                    className={`rounded-xl p-3 border transition flex flex-col justify-between space-y-2 ${
                      dayInfo.isApprovedLeave
                        ? 'bg-sky-950/25 border-sky-500/40'
                        : dayInfo.status === 'Absent'
                        ? 'bg-red-950/30 border-red-500/50 shadow-sm'
                        : dayInfo.status === 'GP Expiry'
                        ? 'bg-amber-950/30 border-amber-500/50 shadow-sm'
                        : (dayInfo.status === 'Sick Leave' || (dayInfo.status as string) === 'SL')
                        ? 'bg-teal-950/30 border-teal-500/50 shadow-sm'
                        : dayInfo.status === 'Half Day'
                        ? 'bg-purple-950/30 border-purple-500/40'
                        : dayInfo.status === 'On Leave'
                        ? 'bg-sky-950/20 border-sky-500/30'
                        : dayInfo.isFriday
                        ? 'bg-slate-950/80 border-slate-800'
                        : 'bg-slate-950/40 border-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    {/* Day Number & Day of Week */}
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center space-x-1.5">
                        <span className={`text-base font-bold font-mono ${
                          dayInfo.isApprovedLeave
                            ? 'text-sky-300'
                            : dayInfo.status === 'Absent' 
                            ? 'text-red-400' 
                            : dayInfo.status === 'GP Expiry' 
                            ? 'text-amber-400' 
                            : (dayInfo.status === 'Sick Leave' || (dayInfo.status as string) === 'SL')
                            ? 'text-teal-400'
                            : 'text-white'
                        }`}>
                          {String(dayInfo.day).padStart(2, '0')}
                        </span>
                        <span className={`text-[10px] font-bold uppercase ${
                          dayInfo.isFriday ? 'text-amber-400' : 'text-slate-400'
                        }`}>
                          {dayInfo.dayName}
                        </span>
                      </div>

                      {/* Current Status Badge */}
                      {dayInfo.isApprovedLeave ? (
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded border inline-flex items-center gap-1 truncate max-w-[115px] ${getLeaveBadgeClasses(dayInfo.leaveTone)}`}
                          title={`Approved ${dayInfo.leaveLabel} (${dayInfo.leaveCode}) — Locked`}
                        >
                          <Lock className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">{dayInfo.leaveLabel}</span>
                        </span>
                      ) : (
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          dayInfo.status === 'Absent'
                            ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                            : dayInfo.status === 'GP Expiry'
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            : (dayInfo.status === 'Sick Leave' || (dayInfo.status as string) === 'SL')
                            ? 'bg-teal-500/20 text-teal-300 border border-teal-500/30'
                            : dayInfo.status === 'Half Day'
                            ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                            : dayInfo.status === 'On Leave'
                            ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                            : dayInfo.isWeekOff
                            ? 'bg-cyan-900/40 text-cyan-300 border border-cyan-500/30'
                            : dayInfo.isFriday
                            ? 'bg-slate-800 text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}>
                          {dayInfo.isWeekOff ? 'Week Off' : dayInfo.status}
                        </span>
                      )}
                    </div>

                    {/* Check In / Out Working Time */}
                    <div className="text-[10px] font-mono text-slate-400 flex items-center justify-between">
                      <span>{dayInfo.isApprovedLeave ? 'Leave Type:' : 'Hours:'}</span>
                      <span className="font-bold text-slate-300">
                        {dayInfo.isApprovedLeave ? `${dayInfo.leaveCode} · Approved` : `${dayInfo.checkIn} - ${dayInfo.checkOut}`}
                      </span>
                    </div>

                    {/* Quick 1-Click Status Bar for this Specific Day (Locked if Approved Leave) */}
                    {dayInfo.isApprovedLeave ? (
                      <div
                        className="pt-1 border-t border-slate-800/80 flex items-center justify-center gap-1.5 py-1 rounded bg-slate-900/80 text-[10px] font-semibold text-amber-300/90"
                        title={`Approved ${dayInfo.leaveLabel} in Leave Management — Not editable in Attendance & Clock`}
                      >
                        <Lock className="w-3 h-3 shrink-0 text-amber-400" />
                        <span>Locked ({dayInfo.leaveCode})</span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-5 gap-1 pt-1 border-t border-slate-800/80">
                        
                        {/* Present */}
                        <button
                          type="button"
                          onClick={() => {
                            if (!selectedIndividualEmp) return;
                            handleQuickSetStatus(selectedIndividualEmp, dayInfo.date, 'Present');
                          }}
                          className={`py-1 rounded text-[9px] font-bold transition text-center ${
                            dayInfo.status === 'Present'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-800/80 hover:bg-emerald-950/40 text-slate-400 hover:text-emerald-300'
                          }`}
                          title="Mark Present"
                        >
                          Pres
                        </button>

                        {/* GP Expiry */}
                        <button
                          type="button"
                          onClick={() => {
                            if (!selectedIndividualEmp) return;
                            handleQuickSetStatus(selectedIndividualEmp, dayInfo.date, 'GP Expiry');
                          }}
                          className={`py-1 rounded text-[9px] font-bold transition text-center ${
                            dayInfo.status === 'GP Expiry'
                              ? 'bg-amber-600 text-white ring-1 ring-amber-400'
                              : 'bg-slate-800/80 hover:bg-amber-950/50 text-slate-400 hover:text-amber-300'
                          }`}
                          title="Mark GP Expiry (Basic salary only, no OT/Allw)"
                        >
                          GP Exp
                        </button>

                        {/* Sick Leave (SL) */}
                        <button
                          type="button"
                          onClick={() => {
                            if (!selectedIndividualEmp) return;
                            handleQuickSetStatus(selectedIndividualEmp, dayInfo.date, 'Sick Leave');
                          }}
                          className={`py-1 rounded text-[9px] font-bold transition text-center ${
                            (dayInfo.status === 'Sick Leave' || (dayInfo.status as string) === 'SL')
                              ? 'bg-teal-600 text-white ring-1 ring-teal-400'
                              : 'bg-slate-800/80 hover:bg-teal-950/50 text-slate-400 hover:text-teal-300'
                          }`}
                          title="Mark Sick Leave (SL) (Basic salary only, allowances excluded as per GP Expiry rule)"
                        >
                          SL
                        </button>

                        {/* Absent */}
                        <button
                          type="button"
                          onClick={() => {
                            if (!selectedIndividualEmp) return;
                            handleQuickSetStatus(selectedIndividualEmp, dayInfo.date, 'Absent');
                          }}
                          className={`py-1 rounded text-[9px] font-bold transition text-center ${
                            dayInfo.status === 'Absent'
                              ? 'bg-red-600 text-white ring-1 ring-red-400'
                              : 'bg-slate-800/80 hover:bg-red-950/50 text-slate-400 hover:text-red-300'
                          }`}
                          title="Mark Absent (Deducts 1 unpaid day)"
                        >
                          Abs
                        </button>

                        {/* Edit Modal */}
                        <button
                          type="button"
                          onClick={() => {
                            if (!selectedIndividualEmp) return;
                            handleOpenIndividualModal(selectedIndividualEmp, dayInfo.date);
                          }}
                          className="py-1 bg-slate-800/80 hover:bg-slate-700 text-amber-400 rounded text-[9px] font-bold transition flex items-center justify-center"
                          title="Edit custom details / absence notes"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>

                      </div>
                    )}

                  </div>
                );
              })}
            </div>

          </div>

        </div>
      )}

      {/* ====================================================================== */}
      {/* SUB-VIEW 3: PUNCH LOGS & BIOMETRIC HARDWARE GATEWAY */}
      {/* ====================================================================== */}
      {activeTab === 'logs' && (
        <div className="space-y-6">

          {/* KPI METRICS ROW */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            
            {/* Total Logged */}
            <AttendanceStatusCard index={0} glowColor="rgba(148, 163, 184, 0.16)" className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-4 transition-colors">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">Total Attendance Logs</span>
                <Calendar className="w-4 h-4 text-slate-500" />
              </div>
              <p className="text-2xl font-bold text-white font-mono mt-2">{totalEntries}</p>
              <span className="text-[10px] text-slate-500 block mt-1">
                Logged on {selectedDate || 'All Dates'}
              </span>
            </AttendanceStatusCard>

            {/* Biometric Synced Count */}
            <AttendanceStatusCard index={1} glowColor="rgba(168, 85, 247, 0.20)" className="bg-slate-900 border border-purple-500/30 bg-purple-950/10 rounded-2xl p-4 transition-colors">
              <div className="flex items-center justify-between">
                <span className="text-xs text-purple-300 font-medium flex items-center space-x-1">
                  <Fingerprint className="w-3.5 h-3.5 text-purple-400" />
                  <span>Biometric Synced</span>
                </span>
                <span className="text-[10px] bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2 py-0.5 rounded font-mono font-bold">
                  {totalEntries > 0 ? Math.round((biometricCount / totalEntries) * 100) : 0}%
                </span>
              </div>
              <p className="text-2xl font-bold text-purple-300 font-mono mt-2">{biometricCount}</p>
              <span className="text-[10px] text-purple-400/80 block mt-1">
                Auto-verified hardware punches
              </span>
            </AttendanceStatusCard>

            {/* Manual Input Count */}
            <AttendanceStatusCard index={2} glowColor="rgba(245, 158, 11, 0.20)" className="bg-slate-900 border border-amber-500/30 bg-amber-950/10 rounded-2xl p-4 transition-colors">
              <div className="flex items-center justify-between">
                <span className="text-xs text-amber-300 font-medium flex items-center space-x-1">
                  <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Manual Overrides</span>
                </span>
                <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded font-mono font-bold">
                  {totalEntries > 0 ? Math.round((manualCount / totalEntries) * 100) : 0}%
                </span>
              </div>
              <p className="text-2xl font-bold text-amber-300 font-mono mt-2">{manualCount}</p>
              <span className="text-[10px] text-amber-400/80 block mt-1">
                Supervisor manual logs / absences
              </span>
            </AttendanceStatusCard>

            {/* Hardware Status */}
            <AttendanceStatusCard index={3} glowColor="rgba(16, 185, 129, 0.20)" className="bg-slate-900 border border-slate-800 hover:border-emerald-500/30 rounded-2xl p-4 transition-colors">
              <div className="flex items-center justify-between">
                <span className="text-xs text-emerald-400 font-medium">Terminal Gateway</span>
                <Server className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-base font-bold text-white mt-2">{biometricSettings.deviceBrand}</p>
              <span className="text-[10px] text-emerald-400 block mt-1">
                IP: {biometricSettings.deviceIp}:{biometricSettings.devicePort} (Online)
              </span>
            </AttendanceStatusCard>

          </div>

          {/* FILTERS & SEARCH ROW */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3 text-xs">
            
            {/* Source Switcher Filter */}
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 w-full md:w-auto">
              <button
                onClick={() => { setSelectedSource('All'); setShowOnlyUnpunched(false); }}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  selectedSource === 'All' && !showOnlyUnpunched
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                All Logs ({attendanceRecords.length})
              </button>
              <button
                onClick={() => { setSelectedSource('biometric'); setShowOnlyUnpunched(false); }}
                className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center space-x-1.5 ${
                  selectedSource === 'biometric' && !showOnlyUnpunched
                    ? 'bg-purple-600 text-white shadow'
                    : 'text-purple-300 hover:text-white'
                }`}
              >
                <Fingerprint className="w-3.5 h-3.5" />
                <span>Biometric Synced</span>
              </button>
              <button
                onClick={() => { setSelectedSource('manual'); setShowOnlyUnpunched(false); }}
                className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center space-x-1.5 ${
                  selectedSource === 'manual' && !showOnlyUnpunched
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'text-amber-300 hover:text-white'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Manual Input</span>
              </button>

              <button
                onClick={() => setShowOnlyUnpunched(!showOnlyUnpunched)}
                className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center space-x-1.5 ${
                  showOnlyUnpunched
                    ? 'bg-red-600 text-white shadow'
                    : 'text-red-400 hover:text-white hover:bg-red-950/30'
                }`}
              >
                <UserX className="w-3.5 h-3.5" />
                <span>Unpunched Staff ({unpunchedStaffOnDate.length})</span>
              </button>
            </div>

            {/* Search & Department & Date Filters */}
            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
              
              {/* Search */}
              <div className="relative flex-1 sm:w-48">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
                <input
                  type="text"
                  placeholder="Search staff, ID..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-1.5 text-slate-200 focus:outline-none"
                />
              </div>

              {/* Department */}
              <select
                value={selectedDept}
                onChange={e => setSelectedDept(e.target.value)}
                className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-200 focus:outline-none"
              >
                <option value="All">All Departments</option>
                {departments.map(d => (
                  <option key={d.id} value={d.name}>{d.name}</option>
                ))}
              </select>

              {/* Date Picker */}
              <input
                type="date"
                value={selectedDate}
                onChange={e => setSelectedDate(e.target.value)}
                className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-amber-300 font-mono font-bold focus:outline-none cursor-pointer"
              />

            </div>

          </div>

          {/* UNPUNCHED STAFF SECTION (IF TOGGLED) */}
          {showOnlyUnpunched && (
            <div className="bg-slate-900 border border-red-500/40 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-red-300 flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 text-red-400" />
                  <span>Unpunched Employees on {selectedDate} (No Hardware Punch Detected)</span>
                </h4>
                <button
                  onClick={() => {
                    unpunchedStaffOnDate.forEach(emp => {
                      setEmployeeAttendanceStatus(emp.id, selectedDate, 'Absent', {
                        checkIn: '--:--',
                        checkOut: '--:--',
                        notes: `Auto marked Absent due to missing biometric punch on ${selectedDate}`
                      });
                    });
                    showToast(`⚠️ Marked ${unpunchedStaffOnDate.length} unpunched employee(s) as ABSENT on ${selectedDate}.`);
                  }}
                  className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl text-xs transition flex items-center space-x-1"
                >
                  <UserX className="w-3.5 h-3.5" />
                  <span>Mark All Unpunched as ABSENT</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {unpunchedStaffOnDate.map(emp => (
                  <div key={emp.id} className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-white text-xs block">{emp.name}</span>
                      <span className="text-[10px] text-amber-400 font-mono">ID: {emp.empNo} • {emp.department}</span>
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <button
                        onClick={() => handleQuickSetStatus(emp, selectedDate, 'Absent', 'No biometric punch')}
                        className="px-2.5 py-1 bg-red-600/20 hover:bg-red-600 text-red-300 hover:text-white border border-red-500/30 rounded-lg text-[10px] font-bold transition"
                      >
                        Mark Absent
                      </button>
                      <button
                        onClick={() => handleQuickSetStatus(emp, selectedDate, 'Present', 'Manual override')}
                        className="px-2.5 py-1 bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30 rounded-lg text-[10px] font-bold transition"
                      >
                        Manual In
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ATTENDANCE LOG TABLE */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                <Clock className="w-4 h-4 text-purple-400" />
                <span>Punch Log Audit Register ({filteredPunchLogs.length} Entries)</span>
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300 font-mono">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-4 font-sans">Employee</th>
                    <th className="py-3 px-4 font-sans">Department</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">In / Out Punch</th>
                    <th className="py-3 px-4 font-sans text-center">Entry Source / Verification</th>
                    <th className="py-3 px-4 font-sans text-center">Status</th>
                    <th className="py-3 px-4 font-sans">Device & Audit Notes</th>
                    <th className="py-3 px-4 font-sans text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredPunchLogs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500 font-sans">
                        No attendance punch records match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredPunchLogs.map(record => {
                      const lockedLeave = getLockedLeaveInfo({ employeeId: record.employeeId, empNo: record.empNo }, record.date, record);
                      return (
                      <tr key={record.id} className="hover:bg-slate-800/50 transition">
                        
                        <td className="py-3 px-4 font-sans">
                          <div>
                            <span className="font-bold text-white block">{record.employeeName}</span>
                            <span className="text-[10px] text-amber-400 font-mono">ID: {record.empNo}</span>
                          </div>
                        </td>

                        <td className="py-3 px-4 font-sans text-slate-300">{record.department}</td>
                        <td className="py-3 px-4 text-slate-200">{record.date}</td>

                        <td className="py-3 px-4 font-bold">
                          <div className="flex items-center space-x-2">
                            <span className="text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                              {record.checkIn}
                            </span>
                            <span className="text-slate-600">→</span>
                            <span className="text-sky-400 bg-sky-500/10 px-1.5 py-0.5 rounded border border-sky-500/20">
                              {record.checkOut || '--:--'}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-4 font-sans text-center">
                          {lockedLeave ? (
                            <div className="inline-flex items-center space-x-1.5 bg-sky-500/15 border border-sky-500/30 text-sky-300 px-2.5 py-1 rounded-lg">
                              <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span className="text-[11px] font-bold">Leave Sync</span>
                            </div>
                          ) : record.source === 'biometric' ? (
                            <div className="inline-flex items-center space-x-1.5 bg-purple-500/15 border border-purple-500/30 text-purple-300 px-2.5 py-1 rounded-lg">
                              <Fingerprint className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                              <span className="text-[11px] font-bold">Biometric Synced</span>
                            </div>
                          ) : (
                            <div className="inline-flex items-center space-x-1.5 bg-amber-500/15 border border-amber-500/30 text-amber-300 px-2.5 py-1 rounded-lg">
                              <Edit3 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span className="text-[11px] font-bold">Manual Input</span>
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 font-sans text-center">
                          {lockedLeave ? (
                            <span className={`px-2 py-0.5 rounded border text-[10px] font-bold inline-flex items-center gap-1 ${getLeaveBadgeClasses(lockedLeave.meta.colorTone)}`}>
                              <Lock className="w-2.5 h-2.5" />
                              <span>{lockedLeave.meta.label} ({lockedLeave.meta.code})</span>
                            </span>
                          ) : (
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              record.status === 'Present' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                              record.status === 'Absent' ? 'bg-red-500/20 text-red-300 border border-red-500/30 font-bold' :
                              record.status === 'Late' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 
                              record.status === 'Half Day' ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30' :
                              'bg-slate-800 text-slate-300'
                            }`}>
                              {record.status}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 font-sans text-slate-400 text-[11px]">
                          {record.notes || 'Terminal hardware punch record'}
                        </td>

                        <td className="py-3 px-4 font-sans text-right">
                          <div className="flex items-center justify-end space-x-1.5">
                            {lockedLeave ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-amber-300/90 text-[10px] font-semibold">
                                <Lock className="w-3 h-3 text-amber-400" />
                                <span>Locked · Approved Leave</span>
                              </span>
                            ) : (
                              <>
                                {/* Mark Absent */}
                                {record.status !== 'Absent' ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateAttendanceRecord(record.id, {
                                        status: 'Absent',
                                        checkIn: '--:--',
                                        checkOut: '--:--',
                                        notes: `Marked ABSENT in log register by ${currentUser.name}`
                                      });
                                      showToast(`⚠️ ${record.employeeName} marked ABSENT on ${record.date}.`);
                                    }}
                                    className="px-2 py-1 bg-red-600/20 hover:bg-red-600 text-red-300 hover:text-white border border-red-500/30 rounded-lg text-[10px] font-bold transition"
                                    title="Mark this record as Absent"
                                  >
                                    Mark Absent
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateAttendanceRecord(record.id, {
                                        status: 'Present',
                                        checkIn: '08:00',
                                        checkOut: '17:00',
                                        notes: `Restored to Present by ${currentUser.name}`
                                      });
                                      showToast(`✅ ${record.employeeName} restored to Present.`);
                                    }}
                                    className="px-2 py-1 bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30 rounded-lg text-[10px] font-bold transition"
                                  >
                                    Restore Present
                                  </button>
                                )}

                                {/* Delete Log */}
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteRecord(record)}
                                  className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-red-400 rounded-lg transition"
                                  title="Delete punch log"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>

                      </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      )}

      {/* ====================================================================== */}
      {/* SUB-VIEW 5: EMPLOYEE REGULARISATION & OT APPROVAL REQUESTS INBOX */}
      {/* ====================================================================== */}
      {activeTab === 'requests' && (
        <div className="space-y-6">
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <AttendanceStatusCard index={0} glowColor="rgba(245, 158, 11, 0.20)" className="bg-slate-900 border border-amber-500/30 rounded-2xl p-4 transition-colors">
              <span className="text-slate-400 block text-[11px]">Pending HR Review</span>
              <span className="text-2xl font-black text-amber-300 font-mono mt-1 block">
                {regularizationHistory.filter(r => r.status === 'Pending').length}
              </span>
            </AttendanceStatusCard>
            <AttendanceStatusCard index={1} glowColor="rgba(16, 185, 129, 0.20)" className="bg-slate-900 border border-emerald-500/30 rounded-2xl p-4 transition-colors">
              <span className="text-slate-400 block text-[11px]">Approved Requests</span>
              <span className="text-2xl font-black text-emerald-400 font-mono mt-1 block">
                {regularizationHistory.filter(r => r.status === 'Approved').length}
              </span>
            </AttendanceStatusCard>
            <AttendanceStatusCard index={2} glowColor="rgba(244, 63, 94, 0.20)" className="bg-slate-900 border border-rose-500/30 rounded-2xl p-4 transition-colors">
              <span className="text-slate-400 block text-[11px]">Declined / Rejected</span>
              <span className="text-2xl font-black text-rose-400 font-mono mt-1 block">
                {regularizationHistory.filter(r => r.status === 'Rejected').length}
              </span>
            </AttendanceStatusCard>
            <AttendanceStatusCard index={3} glowColor="rgba(168, 85, 247, 0.20)" className="bg-slate-900 border border-purple-500/30 rounded-2xl p-4 transition-colors">
              <span className="text-slate-400 block text-[11px]">Total Claimed OT Hours</span>
              <span className="text-2xl font-black text-purple-300 font-mono mt-1 block">
                {Math.round(
                  regularizationHistory.reduce(
                    (s, r) => s + (Number(r.requestedNormalOtHours) || 0) + (Number(r.requestedSpecialOtHours) || 0),
                    0
                  ) * 10
                ) / 10} hrs
              </span>
            </AttendanceStatusCard>
          </div>

          {/* Filter & Search Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['Pending', 'All', 'Approved', 'Rejected'] as const).map(st => {
                const count = st === 'All'
                  ? regularizationHistory.length
                  : regularizationHistory.filter(r => r.status === st).length;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReqFilterStatus(st)}
                    className={`px-3 py-1.5 rounded-xl font-bold transition border flex items-center space-x-1.5 ${
                      reqFilterStatus === st
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800'
                    }`}
                  >
                    <span>{st}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                      reqFilterStatus === st ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-slate-400'
                    }`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={reqSearch}
                onChange={e => setReqSearch(e.target.value)}
                placeholder="Search employee name, ID, department, date, reason..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-white text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>
          </div>

          {!canApproveRegAndOt && (
            <div className="p-3 bg-slate-900 border border-amber-500/40 rounded-xl text-xs text-amber-200 flex items-center space-x-2">
              <Lock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>View-only mode: HR / Admin authorization is required to approve or reject employee regularisation and OT requests.</span>
            </div>
          )}

          {/* Requests Table / Inbox */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4">Date &amp; Type</th>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Attendance Adjustment</th>
                    <th className="py-3 px-4">Overtime (OT) Claim</th>
                    <th className="py-3 px-4">Reason &amp; Remarks</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">HR Approval Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredRequestsInbox.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400 italic">
                        No {reqFilterStatus === 'All' ? '' : reqFilterStatus.toLowerCase() + ' '}regularisation or OT requests match your filter.
                      </td>
                    </tr>
                  ) : (
                    filteredRequestsInbox.map(req => {
                      const normOt = Number(req.requestedNormalOtHours) || 0;
                      const specOt = Number(req.requestedSpecialOtHours) || 0;
                      const reqType = req.requestType || ((normOt > 0 || specOt > 0) ? 'Attendance & Overtime' : 'Attendance');

                      return (
                        <tr key={req.id} className={`hover:bg-slate-800/40 transition ${req.status === 'Pending' ? 'bg-amber-950/10' : ''}`}>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="font-mono font-bold text-white block">{req.date}</span>
                            <span className={`mt-1 inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                              reqType === 'Overtime'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                                : reqType === 'Attendance & Overtime'
                                ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/40'
                                : 'bg-purple-500/15 text-purple-300 border-purple-500/40'
                            }`}>
                              {reqType}
                            </span>
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="font-bold text-white block">{req.employeeName}</span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              ID: {req.empNo} • {req.department}
                            </span>
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            {reqType === 'Overtime' ? (
                              <span className="text-slate-500 italic">OT Only (No status change)</span>
                            ) : (
                              <div>
                                <div className="flex items-center space-x-1.5">
                                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300 border border-slate-700">
                                    {req.originalStatus}
                                  </span>
                                  <span className="text-slate-500">→</span>
                                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-950/50 text-emerald-300 border border-emerald-500/40 font-bold">
                                    {req.requestedStatus}
                                  </span>
                                </div>
                                <span className="font-mono text-[10px] text-cyan-300 block mt-1">
                                  {req.adjustedCheckIn} → {req.adjustedCheckOut}
                                </span>
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap font-mono">
                            {normOt > 0 || specOt > 0 ? (
                              <div className="space-y-0.5">
                                {normOt > 0 && (
                                  <span className="block text-amber-300 font-bold">
                                    +{normOt}h Normal (1.25x)
                                  </span>
                                )}
                                {specOt > 0 && (
                                  <span className="block text-orange-300 font-bold">
                                    +{specOt}h Special (1.50x)
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-500 font-sans">—</span>
                            )}
                          </td>

                          <td className="py-3 px-4 max-w-[260px]">
                            <span className="text-white font-medium block">{req.reason}</span>
                            {req.remarks && (
                              <span className="text-[11px] text-slate-400 block mt-0.5">{req.remarks}</span>
                            )}
                            {(req.hrRemarks || req.rejectionReason) && (
                              <span className={`text-[10px] block mt-0.5 font-semibold ${req.status === 'Rejected' ? 'text-rose-300' : 'text-emerald-300'}`}>
                                HR: {req.rejectionReason || req.hrRemarks}
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border inline-block ${
                              req.status === 'Approved'
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : req.status === 'Rejected'
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                            }`}>
                              {req.status}
                            </span>
                            <span className="text-[10px] text-slate-500 block mt-1 font-mono">
                              {req.status === 'Approved' && req.approvedBy
                                ? req.approvedBy
                                : req.status === 'Rejected' && req.rejectedBy
                                ? req.rejectedBy
                                : req.appliedAt
                                ? new Date(req.appliedAt).toLocaleDateString()
                                : ''}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {req.status === 'Pending' ? (
                              canApproveRegAndOt ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleQuickApproveReq(req)}
                                    className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold transition flex items-center space-x-1 shadow"
                                    title="Approve immediately and apply to Attendance & Payroll OT"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Approve</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenReviewReqModal(req)}
                                    className="px-2.5 py-1.5 bg-slate-800 hover:bg-indigo-600/40 text-cyan-300 border border-slate-700 hover:border-cyan-500/40 rounded-lg text-[11px] font-bold transition"
                                    title="Review / adjust punch times or OT hours before approving"
                                  >
                                    Review
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRejectingReq(req);
                                      setRejectReason('');
                                    }}
                                    className="px-2.5 py-1.5 bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 rounded-lg text-[11px] font-bold transition flex items-center space-x-1"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span>Reject</span>
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[10px] text-slate-500 italic">HR Approval Only</span>
                              )
                            ) : req.status === 'Approved' ? (
                              <span className="text-[10px] text-emerald-400 font-semibold">Applied to Timesheet/OT</span>
                            ) : (
                              <span className="text-[10px] text-rose-400 font-semibold">Declined</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODAL 1: INDIVIDUAL ATTENDANCE & ABSENCE RECORD MODAL */}
      {/* ====================================================================== */}
      {showIndividualModal && (
        <div
          onClick={() => setShowIndividualModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div onClick={e => e.stopPropagation()} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <Edit3 className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">
                  Manage Attendance for {individualEditForm.employeeName}
                </h3>
              </div>
              <button onClick={() => setShowIndividualModal(false)} className="text-slate-400 hover:text-white text-xs">
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveIndividualModal} className="space-y-4 text-xs">
              
              {/* Employee Information Card */}
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="font-bold text-white text-sm block">{individualEditForm.employeeName}</span>
                  <span className="text-[11px] text-amber-400 font-mono">ID: {individualEditForm.empNo}</span>
                </div>
                <div className="text-right">
                  <span className="text-slate-400 text-[11px] block">Target Date</span>
                  <span className="text-amber-300 font-mono font-bold text-xs">{individualEditForm.date}</span>
                </div>
              </div>

              {/* Status Selector */}
              <div>
                <label className="block text-slate-300 mb-1.5 font-bold">Attendance Status</label>
                {classifyDayType(individualEditForm.date, holidays) === 'Friday' && (
                  <div className="mb-2 p-2.5 rounded-xl bg-cyan-950/30 border border-cyan-500/35 text-[11px] text-cyan-200 flex items-center justify-between gap-2">
                    <span>
                      <strong>Friday (Week Off):</strong> OT applies only when marked <strong>Present</strong> with In/Out or shift hours.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const emp = employees.find(e => e.id === individualEditForm.employeeId);
                        if (emp) handleMarkEmployeeWeekOff(emp, individualEditForm.date);
                        setShowIndividualModal(false);
                      }}
                      className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Set Week Off
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  
                  {/* Present */}
                  <button
                    type="button"
                    onClick={() => {
                      const d = getDefaultShiftTimesForStatus(individualEditForm.date, 'Present', holidays);
                      setIndividualEditForm({
                        ...individualEditForm,
                        status: 'Present',
                        checkIn: d.checkIn,
                        checkOut: d.checkOut,
                        breakHours: d.breakHours,
                        shiftHoursInput: d.checkIn !== '--:--' ? '8' : '',
                      });
                    }}
                    className={`py-2 px-2 rounded-xl font-bold border transition text-center flex flex-col items-center ${
                      individualEditForm.status === 'Present'
                        ? 'bg-emerald-600 border-emerald-500 text-white shadow'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    <UserCheck className="w-4 h-4 mb-1" />
                    <span>Present</span>
                  </button>

                  {/* GP Expiry */}
                  <button
                    type="button"
                    onClick={() => {
                      const d = getDefaultShiftTimesForStatus(individualEditForm.date, 'GP Expiry', holidays);
                      setIndividualEditForm({
                        ...individualEditForm,
                        status: 'GP Expiry',
                        checkIn: d.checkIn,
                        checkOut: d.checkOut,
                        breakHours: d.breakHours,
                      });
                    }}
                    className={`py-2 px-2 rounded-xl font-bold border transition text-center flex flex-col items-center ${
                      individualEditForm.status === 'GP Expiry'
                        ? 'bg-amber-600 border-amber-500 text-white shadow ring-2 ring-amber-400'
                        : 'bg-slate-800 border-slate-700 text-amber-300 hover:bg-amber-950/30'
                    }`}
                  >
                    <ShieldAlert className="w-4 h-4 mb-1" />
                    <span>GP Expiry</span>
                  </button>

                  {/* Sick Leave (SL) */}
                  <button
                    type="button"
                    onClick={() => {
                      const d = getDefaultShiftTimesForStatus(individualEditForm.date, 'Sick Leave', holidays);
                      setIndividualEditForm({
                        ...individualEditForm,
                        status: 'Sick Leave',
                        checkIn: d.checkIn,
                        checkOut: d.checkOut,
                        breakHours: d.breakHours,
                      });
                    }}
                    className={`py-2 px-2 rounded-xl font-bold border transition text-center flex flex-col items-center ${
                      (individualEditForm.status === 'Sick Leave' || (individualEditForm.status as string) === 'SL')
                        ? 'bg-teal-600 border-teal-500 text-white shadow ring-2 ring-teal-400'
                        : 'bg-slate-800 border-slate-700 text-teal-300 hover:bg-teal-950/30'
                    }`}
                  >
                    <Activity className="w-4 h-4 mb-1" />
                    <span>Sick Leave (SL)</span>
                  </button>

                  {/* Absent */}
                  <button
                    type="button"
                    onClick={() => setIndividualEditForm({ 
                      ...individualEditForm, 
                      status: 'Absent',
                      checkIn: '--:--',
                      checkOut: '--:--',
                      breakHours: 0,
                      shiftHoursInput: '',
                    })}
                    className={`py-2 px-2 rounded-xl font-bold border transition text-center flex flex-col items-center ${
                      individualEditForm.status === 'Absent'
                        ? 'bg-red-600 border-red-500 text-white shadow ring-2 ring-red-400'
                        : 'bg-slate-800 border-slate-700 text-red-400 hover:bg-red-950/30'
                    }`}
                  >
                    <UserX className="w-4 h-4 mb-1" />
                    <span>Absent</span>
                  </button>

                  {/* Half Day */}
                  <button
                    type="button"
                    onClick={() => {
                      const d = getDefaultShiftTimesForStatus(individualEditForm.date, 'Half Day', holidays);
                      setIndividualEditForm({
                        ...individualEditForm,
                        status: 'Half Day',
                        checkIn: d.checkIn,
                        checkOut: d.checkOut,
                        breakHours: d.breakHours,
                        shiftHoursInput: d.checkIn !== '--:--' ? '4.5' : '',
                      });
                    }}
                    className={`py-2 px-2 rounded-xl font-bold border transition text-center flex flex-col items-center ${
                      individualEditForm.status === 'Half Day'
                        ? 'bg-purple-600 border-purple-500 text-white shadow'
                        : 'bg-slate-800 border-slate-700 text-purple-300 hover:bg-purple-950/30'
                    }`}
                  >
                    <Clock className="w-4 h-4 mb-1" />
                    <span>Half Day</span>
                  </button>

                </div>
              </div>

              {/* Extra Status Options */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIndividualEditForm({ 
                    ...individualEditForm, 
                    status: 'On Leave',
                    checkIn: '--:--',
                    checkOut: '--:--',
                    breakHours: 0,
                    shiftHoursInput: '',
                  })}
                  className={`py-1.5 px-3 rounded-xl font-medium border text-xs transition ${
                    individualEditForm.status === 'On Leave'
                      ? 'bg-sky-600 border-sky-500 text-white font-bold'
                      : 'bg-slate-800 border-slate-700 text-sky-400'
                  }`}
                >
                  On Approved Leave
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const d = getDefaultShiftTimesForStatus(individualEditForm.date, 'Late', holidays);
                    setIndividualEditForm({
                      ...individualEditForm,
                      status: 'Late',
                      checkIn: d.checkIn,
                      checkOut: d.checkOut,
                      breakHours: d.breakHours,
                    });
                  }}
                  className={`py-1.5 px-3 rounded-xl font-medium border text-xs transition ${
                    individualEditForm.status === 'Late'
                      ? 'bg-amber-500 border-amber-400 text-slate-950 font-bold'
                      : 'bg-slate-800 border-slate-700 text-amber-400'
                  }`}
                >
                  Late Arrival Punch
                </button>
              </div>

              {/* If GP Expiry -> Explanation Note */}
              {individualEditForm.status === 'GP Expiry' && (
                <div className="p-3 bg-amber-950/20 border border-amber-500/40 rounded-xl space-y-1">
                  <div className="flex items-center space-x-2 text-amber-300 font-bold">
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>Gate Pass (GP) Expiry Status</span>
                  </div>
                  <p className="text-[11px] text-amber-200/90 leading-relaxed">
                    Employee is eligible <strong>only for basic salary</strong> for this day. Overtime allowance (fixed & variable) and other monthly allowances (housing, food, transport, other) are excluded for this marked day in payroll calculations.
                  </p>
                </div>
              )}

              {/* If Sick Leave (SL) -> Explanation Note */}
              {(individualEditForm.status === 'Sick Leave' || (individualEditForm.status as string) === 'SL') && (
                <div className="p-3 bg-teal-950/20 border border-teal-500/40 rounded-xl space-y-1">
                  <div className="flex items-center space-x-2 text-teal-300 font-bold">
                    <Activity className="w-4 h-4 text-teal-400 shrink-0" />
                    <span>Sick Leave (SL) Status (GP Expiry Rule)</span>
                  </div>
                  <p className="text-[11px] text-teal-200/90 leading-relaxed">
                    Applies the same rule as GP Expiry: Employee is eligible <strong>only for basic salary</strong> for this day. Overtime allowance (fixed & variable) and other monthly allowances (housing, food, transport, other) are excluded for this marked day in payroll calculations.
                  </p>
                </div>
              )}

              {/* If Absent -> Absence Reason Dropdown */}
              {individualEditForm.status === 'Absent' && (
                <div className="p-3 bg-red-950/20 border border-red-500/30 rounded-xl space-y-2">
                  <label className="block text-red-300 font-bold">Reason for Absence</label>
                  <select
                    value={individualEditForm.absenceReason || ''}
                    onChange={e => setIndividualEditForm({ ...individualEditForm, absenceReason: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2 text-white focus:outline-none"
                  >
                    <option value="Unexcused Absence / AWOL">Unexcused Absence / AWOL</option>
                    <option value="Medical Without Sick Leave Certificate">Medical Without Sick Leave Certificate</option>
                    <option value="Personal Emergency Without Approval">Personal Emergency Without Approval</option>
                    <option value="Unauthorized Site Gate Pass Violation">Unauthorized Site Gate Pass Violation</option>
                    <option value="Disciplinary Suspension">Disciplinary Suspension</option>
                    <option value="Travel / Visa Delay">Travel / Visa Delay</option>
                    <option value="Other Unpaid Absence">Other Unpaid Absence</option>
                  </select>

                  <div className="text-[11px] text-red-400 flex items-start space-x-1.5 pt-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      This absence is marked as <strong>Unpaid</strong> and will deduct 1 day basic/gross pay in monthly WPS Payroll.
                    </span>
                  </div>
                </div>
              )}

              {/* Working Hours & Shift Hours Input */}
              {individualEditForm.status !== 'Absent' && individualEditForm.status !== 'On Leave' && (() => {
                const modalBreakdown = computeAttendanceShiftBreakdown({
                  dateISO: individualEditForm.date,
                  holidays,
                  statusOverride: individualEditForm.status,
                  checkInOverride: individualEditForm.checkIn,
                  checkOutOverride: individualEditForm.checkOut,
                  breakHoursOverride: individualEditForm.breakHours,
                });
                return (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono">
                      <div>
                        <label className="block text-slate-400 mb-1 font-sans font-medium">Check-In</label>
                        <input
                          type="time"
                          value={isValidClockTime(individualEditForm.checkIn) ? individualEditForm.checkIn : ''}
                          onChange={e => setIndividualEditForm({ ...individualEditForm, checkIn: e.target.value || '--:--' })}
                          className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2 text-emerald-400 font-bold focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1 font-sans font-medium">Check-Out</label>
                        <input
                          type="time"
                          value={isValidClockTime(individualEditForm.checkOut) ? individualEditForm.checkOut : ''}
                          onChange={e => setIndividualEditForm({ ...individualEditForm, checkOut: e.target.value || '--:--' })}
                          className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2 text-sky-400 font-bold focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1 font-sans font-medium">Break (hrs)</label>
                        <input
                          type="number"
                          step="0.25"
                          min={0}
                          max={6}
                          value={individualEditForm.breakHours}
                          onChange={e => setIndividualEditForm({ ...individualEditForm, breakHours: Math.max(0, Number(e.target.value) || 0) })}
                          className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2 text-white font-bold focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-amber-300 mb-1 font-sans font-medium">Shift (hrs)</label>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          max={24}
                          placeholder="e.g. 8"
                          value={modalBreakdown.totalHours > 0 ? modalBreakdown.totalHours : ''}
                          onChange={e => {
                            const raw = e.target.value;
                            if (!raw || Number(raw) <= 0) {
                              setIndividualEditForm({ ...individualEditForm, checkIn: '--:--', checkOut: '--:--', shiftHoursInput: '' });
                              return;
                            }
                            const hrs = Math.min(24, Math.max(0.5, Number(raw) || 0));
                            const baseIn = isValidClockTime(individualEditForm.checkIn) ? individualEditForm.checkIn : '08:00';
                            const nextOut = shiftHoursToCheckOut(baseIn, hrs, individualEditForm.breakHours);
                            setIndividualEditForm({ ...individualEditForm, checkIn: baseIn, checkOut: nextOut, shiftHoursInput: String(hrs) });
                          }}
                          className="w-full bg-slate-800 border border-amber-500/40 rounded-xl p-2 text-amber-300 font-bold focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2">
                      <div className="flex items-center gap-1">
                        {[4, 6, 8, 10, 12].map(hrs => (
                          <button
                            key={hrs}
                            type="button"
                            onClick={() => {
                              const baseIn = isValidClockTime(individualEditForm.checkIn) ? individualEditForm.checkIn : '08:00';
                              const nextOut = shiftHoursToCheckOut(baseIn, hrs, individualEditForm.breakHours);
                              setIndividualEditForm({ ...individualEditForm, checkIn: baseIn, checkOut: nextOut, shiftHoursInput: String(hrs) });
                            }}
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                              Math.abs(modalBreakdown.totalHours - hrs) < 0.01
                                ? 'bg-amber-500 text-slate-950 border-amber-400'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-amber-500/50'
                            }`}
                          >
                            {hrs}h
                          </button>
                        ))}
                      </div>
                      <span className="text-[11px] font-mono text-slate-200 font-semibold">
                        {formatShiftOtSummary(modalBreakdown)}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Notes */}
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Supervisor Remarks / Notes</label>
                <textarea
                  rows={2}
                  value={individualEditForm.notes || ''}
                  onChange={e => setIndividualEditForm({ ...individualEditForm, notes: e.target.value })}
                  placeholder="e.g. Incurred on site, approved by Site Supervisor..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none"
                />
              </div>

              {/* Locked Leave Guard in Individual Modal */}
              {individualModalLockedLeave && (
                <div className="p-3 bg-amber-950/30 border border-amber-500/40 rounded-xl flex items-start space-x-2 text-amber-200">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <p className="text-[11px] leading-relaxed">
                    <strong>Attendance Locked:</strong> This date is covered by an Approved <strong>{individualModalLockedLeave.meta.label} ({individualModalLockedLeave.meta.code})</strong> from Leave Management and cannot be modified in Attendance &amp; Clock.
                  </p>
                </div>
              )}

              {/* Form Buttons */}
              <div className="flex items-center justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowIndividualModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(individualModalLockedLeave)}
                  className={`px-4 py-2 rounded-xl font-bold ${
                    individualModalLockedLeave
                      ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  }`}
                >
                  Save Attendance Record
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODAL 2: MANUAL ATTENDANCE ENTRY MODAL (TOOLBAR QUICK ADD) */}
      {/* ====================================================================== */}
      {showManualModal && (
        <div
          onClick={() => setShowManualModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div onClick={e => e.stopPropagation()} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <Edit3 className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">Record Manual Attendance Entry</h3>
              </div>
              <button onClick={() => setShowManualModal(false)} className="text-slate-400 hover:text-white text-xs">
                ✕
              </button>
            </div>

            <form onSubmit={handleManualSubmit} className="space-y-4 text-xs">
              
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Select Employee</label>
                <select
                  value={manualForm.employeeId || ''}
                  onChange={e => setManualForm({ ...manualForm, employeeId: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-white font-medium focus:outline-none"
                  required
                >
                  {activeStaff.map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.empNo} - {emp.name} ({emp.department})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Date</label>
                  <input
                    type="date"
                    value={manualForm.date || ''}
                    onChange={e => setManualForm({ ...manualForm, date: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-amber-300 font-mono font-bold focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Status</label>
                  <select
                    value={manualForm.status || ''}
                    onChange={e => setManualForm({ ...manualForm, status: e.target.value as any })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-white focus:outline-none"
                  >
                    <option value="Present">Present (Full Day)</option>
                    <option value="GP Expiry">GP Expiry (Basic Salary Only, No OT/Allowances)</option>
                    <option value="Absent">Absent (Auto Unpaid Deduction)</option>
                    <option value="Half Day">Half Day (0.5 Day Deduction)</option>
                    <option value="On Leave">On Leave</option>
                    <option value="Late">Late Punch</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 font-mono">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium font-sans">Check-In Time</label>
                  <input
                    type="time"
                    value={manualForm.checkIn || ''}
                    onChange={e => setManualForm({ ...manualForm, checkIn: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-emerald-400 font-bold focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium font-sans">Check-Out Time</label>
                  <input
                    type="time"
                    value={manualForm.checkOut || ''}
                    onChange={e => setManualForm({ ...manualForm, checkOut: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-sky-400 font-bold focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Override Reason / Notes</label>
                <textarea
                  rows={2}
                  value={manualForm.notes || ''}
                  onChange={e => setManualForm({ ...manualForm, notes: e.target.value })}
                  placeholder="Reason for manual entry..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none"
                />
              </div>

              {manualModalLockedLeave ? (
                <div className="p-3 bg-amber-950/30 border border-amber-500/40 rounded-xl text-[11px] text-amber-200 flex items-start space-x-2">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Locked by Approved {manualModalLockedLeave.meta.label} ({manualModalLockedLeave.meta.code}):</strong> This employee has an approved leave on {manualForm.date}. Attendance &amp; Clock cannot overwrite approved leave dates.
                  </span>
                </div>
              ) : (
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-[11px] text-amber-300 flex items-start space-x-2">
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    This entry will be saved in the attendance register. If marked <strong>Absent</strong>, it automatically calculates unpaid wage deductions in monthly Payroll.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowManualModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(manualModalLockedLeave)}
                  className={`px-4 py-2 rounded-xl font-bold ${
                    manualModalLockedLeave
                      ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  }`}
                >
                  Save Manual Log
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODAL 3: BIOMETRIC DEVICE SETTINGS MODAL */}
      {/* ====================================================================== */}
      {showSettingsModal && (
        <div
          onClick={() => setShowSettingsModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div onClick={e => e.stopPropagation()} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <Sliders className="w-5 h-5 text-purple-400" />
                <h3 className="text-base font-bold text-white">Biometric Device Integration Settings</h3>
              </div>
              <button onClick={() => setShowSettingsModal(false)} className="text-slate-400 hover:text-white text-xs">
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
              
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-sm font-bold text-white block">Enable Biometric Automatic Sync</span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Automatically poll or accept real-time push events from connected terminals
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSettingsForm({ ...settingsForm, enabled: !settingsForm.enabled })}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    settingsForm.enabled ? 'bg-purple-600' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      settingsForm.enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Device Brand / Protocol</label>
                  <select
                    value={settingsForm.deviceBrand || ''}
                    onChange={e => setSettingsForm({ ...settingsForm, deviceBrand: e.target.value as any })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-white font-medium focus:outline-none"
                  >
                    <option value="ZKTeco ADMS">ZKTeco ADMS (Push Endpoint)</option>
                    <option value="Hikvision ISUP">Hikvision ISUP / ISAPI</option>
                    <option value="Suprema BioStar">Suprema BioStar 2 API</option>
                    <option value="Generic UDP/TCP">Generic TCP/UDP Polling</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Sync Frequency</label>
                  <select
                    value={settingsForm.syncFrequency || ''}
                    onChange={e => setSettingsForm({ ...settingsForm, syncFrequency: e.target.value as any })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-white font-medium focus:outline-none"
                  >
                    <option value="Real-Time Push">Real-Time Push Webhook</option>
                    <option value="15 Minutes">Every 15 Minutes</option>
                    <option value="Hourly">Hourly Polling</option>
                    <option value="Daily Shift End">Daily Shift End (23:50)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 font-mono">
                <div className="col-span-2">
                  <label className="block text-slate-400 mb-1 font-medium font-sans">Device IP / Hostname</label>
                  <input
                    type="text"
                    value={settingsForm.deviceIp || ''}
                    onChange={e => setSettingsForm({ ...settingsForm, deviceIp: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-amber-300 font-bold focus:outline-none"
                    placeholder="192.168.10.250"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium font-sans">Port</label>
                  <input
                    type="text"
                    value={settingsForm.devicePort || ''}
                    onChange={e => setSettingsForm({ ...settingsForm, devicePort: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-amber-300 font-bold focus:outline-none"
                    placeholder="4370"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl font-bold"
                >
                  Save Integration Config
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODAL 4: ATTENDANCE REGULARIZATION & DUTY CORRECTION MODAL */}
      {/* ====================================================================== */}
      {showRegularizeModal && (
        <div
          onClick={() => setShowRegularizeModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div onClick={e => e.stopPropagation()} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200 my-8">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-400">
                  <Sparkles className="w-4 h-4 text-amber-300" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight">Attendance Regularization</h3>
                  <p className="text-[11px] text-slate-400">
                    Correct missed punches, authorize on-duty field visits, or condone delays
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRegularizeModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
              >
                ✕
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveRegularize} className="space-y-4 text-xs">
              
              {/* Row 1: Employee & Target Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Select Employee</label>
                  <select
                    value={regularizeForm.employeeId || ''}
                    onChange={e => setRegularizeForm({ ...regularizeForm, employeeId: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-white font-medium focus:outline-none"
                    required
                  >
                    {activeStaff.map(emp => (
                      <option key={emp.id} value={emp.id}>
                        {emp.empNo} - {emp.name} ({emp.department})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Attendance Date to Regularize</label>
                  <input
                    type="date"
                    value={regularizeForm.date || ''}
                    onChange={e => setRegularizeForm({ ...regularizeForm, date: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-amber-300 font-bold focus:outline-none cursor-pointer font-mono"
                    required
                  />
                </div>
              </div>

              {/* Current Recorded Status Info Banner */}
              <div className={`p-3 rounded-xl border flex items-start space-x-2.5 text-xs ${
                regularizeModalRec?.isRegularized
                  ? 'bg-purple-950/30 border-purple-500/40 text-purple-200'
                  : regularizeModalRec?.status === 'Absent' || !regularizeModalRec
                  ? 'bg-red-950/20 border-red-500/40 text-red-300'
                  : 'bg-slate-950 border-slate-800 text-slate-300'
              }`}>
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <div className="space-y-1 w-full">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      Current Record: <strong>{regularizeModalRec ? regularizeModalRec.status : 'Absent (No Punch)'}</strong>
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      Punches: {regularizeModalRec?.checkIn || '--:--'} → {regularizeModalRec?.checkOut || '--:--'}
                    </span>
                  </div>

                  {regularizeModalRec?.isRegularized ? (
                    <p className="text-[11px] text-purple-300">
                      ✨ Previously regularized by <strong>{regularizeModalRec.regularizedBy || 'Admin'}</strong> ({regularizeModalRec.regularizationReason || 'On-Duty'}). Submitting will update this regularization.
                    </p>
                  ) : regularizeModalRec?.status === 'Absent' || !regularizeModalRec ? (
                    <p className="text-[11px] text-red-300">
                      ⚠️ Currently marked as <strong>Absent</strong>. Regularizing will waive the 1-day salary deduction in WPS Payroll.
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      Status will be marked with regularized status [*] in the monthly workforce timesheet.
                    </p>
                  )}
                </div>
              </div>

              {/* Row 2: Requested Regularized Status */}
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Regularized Attendance Status</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(['Present', 'Half Day', 'On Leave', 'Late', 'Sick Leave', 'GP Expiry'] as AttendanceRecord['status'][]).map(st => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        let cIn = '08:00';
                        let cOut = '17:00';
                        if (st === 'Half Day') { cOut = '12:30'; }
                        else if (st === 'On Leave' || st === 'Sick Leave') { cIn = '--:--'; cOut = '--:--'; }
                        else if (st === 'GP Expiry') { cIn = '08:00'; cOut = '12:00'; }
                        else if (st === 'Late') { cIn = '08:45'; cOut = '17:00'; }
                        setRegularizeForm({ ...regularizeForm, requestedStatus: st, adjustedCheckIn: cIn, adjustedCheckOut: cOut });
                      }}
                      className={`p-2.5 rounded-xl border text-center font-bold text-xs transition ${
                        regularizeForm.requestedStatus === st
                          ? 'bg-purple-600 border-purple-400 text-white shadow-md shadow-purple-600/30'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-750'
                      }`}
                    >
                      {st === 'Present' ? 'Present (Full Day)' : st === 'Sick Leave' ? 'Sick Leave (SL)' : st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 3: Adjusted Punch Times */}
              {regularizeForm.requestedStatus !== 'On Leave' && (
                <div className="grid grid-cols-2 gap-3 font-mono">
                  <div>
                    <label className="block text-slate-400 mb-1 font-sans font-medium">Adjusted Check-In</label>
                    <input
                      type="time"
                      value={regularizeForm.adjustedCheckIn || ''}
                      onChange={e => setRegularizeForm({ ...regularizeForm, adjustedCheckIn: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-emerald-400 font-bold focus:outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-sans font-medium">Adjusted Check-Out</label>
                    <input
                      type="time"
                      value={regularizeForm.adjustedCheckOut || ''}
                      onChange={e => setRegularizeForm({ ...regularizeForm, adjustedCheckOut: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-sky-400 font-bold focus:outline-none"
                      required
                    />
                  </div>
                </div>
              )}

              {/* Row 4: Regularization Reason */}
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Regularization Category / Reason</label>
                <select
                  value={regularizeForm.reason || ''}
                  onChange={e => setRegularizeForm({ ...regularizeForm, reason: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-white font-medium focus:outline-none"
                  required
                >
                  <option value="Client Site Visit / Direct Field Reporting">Client Site Visit / Direct Field Reporting (Ras Laffan / Dukhan / Mesaieed)</option>
                  <option value="Biometric Machine Glitch / Hardware Reader Timeout">Biometric Machine Glitch / Hardware Reader Timeout</option>
                  <option value="Official Outdoor Duty (MOI / MOPH / Baladiya / Bank / Ministries)">Official Outdoor Duty (MOI / MOPH / Baladiya / Ministries)</option>
                  <option value="Approved Gate Pass / Site Access Security Delay">Approved Gate Pass / Site Access Security Delay</option>
                  <option value="Prior Approved Permission Slip / Emergency Delay Condoned">Prior Approved Permission Slip / Emergency Delay Condoned</option>
                  <option value="Forgot to Punch In / Out (Verified by Site Supervisor)">Forgot to Punch In / Out (Verified by Site Supervisor)</option>
                  <option value="Public Holiday / Special Shift Schedule Adjustment">Public Holiday / Special Shift Schedule Adjustment</option>
                  <option value="Other / Custom Justification">Other / Custom Justification</option>
                </select>
              </div>

              {/* Custom Reason Input if selected */}
              {regularizeForm.reason === 'Other / Custom Justification' && (
                <div>
                  <label className="block text-amber-400 mb-1 font-medium">Specify Custom Reason</label>
                  <input
                    type="text"
                    value={regularizeForm.customReason || ''}
                    onChange={e => setRegularizeForm({ ...regularizeForm, customReason: e.target.value })}
                    placeholder="Provide specific operational reason..."
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-white focus:outline-none"
                    required
                  />
                </div>
              )}

              {/* Row 5: Detailed Remarks */}
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Supervisor Remarks & Justification</label>
                <textarea
                  rows={2}
                  value={regularizeForm.remarks || ''}
                  onChange={e => setRegularizeForm({ ...regularizeForm, remarks: e.target.value })}
                  placeholder="e.g. Verified by Site Engineer Arjun Menon; employee reported directly to Lusail Marina Site for emergency commissioning."
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none"
                />
              </div>

              {/* Row 6: Approver */}
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Authorized Approver</label>
                <input
                  type="text"
                  value={regularizeForm.approver || ''}
                  onChange={e => setRegularizeForm({ ...regularizeForm, approver: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-slate-300 font-medium focus:outline-none"
                  required
                />
              </div>

              {/* Statutory Notice / Approved Leave Lock Notice */}
              {regularizeModalLockedLeave ? (
                <div className="p-3 bg-amber-950/30 rounded-xl border border-amber-500/40 text-[11px] text-amber-200 flex items-start space-x-2">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Locked by Approved {regularizeModalLockedLeave.meta.label} ({regularizeModalLockedLeave.meta.code}):</strong> Approved leave dates are automatically synced from Leave Management and cannot be regularized or modified in Attendance &amp; Clock.
                  </span>
                </div>
              ) : (
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-[11px] text-slate-400 flex items-start space-x-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    Authorizing this regularization will immediately update the workforce timesheet, waive unexcused absence salary deductions in WPS Payroll, mark the date with [*] Regularized, and append an entry in the audit history.
                  </span>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowRegularizeModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(regularizeModalLockedLeave)}
                  className={`px-5 py-2 rounded-xl font-bold transition flex items-center space-x-1.5 ${
                    regularizeModalLockedLeave
                      ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                      : 'bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-700 hover:from-purple-500 hover:to-indigo-500 text-white shadow-lg shadow-purple-600/30'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>Authorize & Regularize</span>
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODAL 5: ATTENDANCE REGULARIZATION AUDIT LOG & HISTORY MODAL */}
      {/* ====================================================================== */}
      {showRegularizeHistoryModal && (
        <div
          onClick={() => setShowRegularizeHistoryModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div onClick={e => e.stopPropagation()} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-4xl w-full p-6 space-y-4 shadow-2xl max-h-[85vh] flex flex-col animate-in fade-in zoom-in-95 duration-200">
            
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 shrink-0">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-400">
                  <History className="w-4 h-4 text-purple-300" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight">Attendance Regularization Audit Log</h3>
                  <p className="text-[11px] text-slate-400">
                    Audit trail of all attendance regularizations, field duty authorizations, and condoned absences
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRegularizeHistoryModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
              >
                ✕
              </button>
            </div>

            {/* Search Filter */}
            <div className="relative shrink-0">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={historySearch}
                onChange={e => setHistorySearch(e.target.value)}
                placeholder="Search audit trail by employee name, ID, department, or reason..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-white text-xs placeholder-slate-500 focus:outline-none"
              />
            </div>

            {/* Table Content */}
            <div className="overflow-y-auto overflow-x-auto flex-1 border border-slate-800 rounded-xl">
              <table className="w-full min-w-[640px] text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-slate-950 text-slate-400 font-semibold border-b border-slate-800 text-[11px]">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Employee</th>
                    <th className="py-2.5 px-3">Change</th>
                    <th className="py-2.5 px-3">Punches</th>
                    <th className="py-2.5 px-3">Reason & Remarks</th>
                    <th className="py-2.5 px-3">Authorized By</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-sans text-xs">
                  {filteredRegularizationHistory.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        <History className="w-8 h-8 mx-auto mb-2 text-slate-600 opacity-60" />
                        <p>No regularization records match your search.</p>
                      </td>
                    </tr>
                  ) : (
                    filteredRegularizationHistory.map(item => (
                      <tr key={item.id} className="hover:bg-slate-800/40 transition">
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-300 whitespace-nowrap">
                          {item.date}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="font-bold text-white block">{item.employeeName}</span>
                          <span className="text-[10px] text-slate-400 font-mono">ID: {item.empNo} • {item.department}</span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-red-950/40 text-red-400 border border-red-500/30">
                            {item.originalStatus}
                          </span>
                          <span className="mx-1 text-slate-500">→</span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-950/40 text-emerald-300 border border-emerald-500/30 font-bold">
                            {item.requestedStatus}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-300 whitespace-nowrap">
                          {item.adjustedCheckIn} → {item.adjustedCheckOut}
                        </td>
                        <td className="py-2.5 px-3 max-w-[220px]">
                          <span className="text-white font-medium block truncate" title={item.reason}>{item.reason}</span>
                          {item.remarks && (
                            <span className="text-[10px] text-slate-400 block truncate" title={item.remarks}>{item.remarks}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-300 whitespace-nowrap">
                          <div>{item.approvedBy || item.requestedBy}</div>
                          <div className="text-[10px] text-slate-500">
                            {item.appliedAt ? new Date(item.appliedAt).toLocaleDateString() : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            onClick={() => handleRevertRegularization(item.employeeId, item.date)}
                            className="px-2 py-1 bg-red-600/20 hover:bg-red-600 text-red-300 hover:text-white border border-red-500/30 rounded-lg text-[10px] font-bold transition inline-flex items-center space-x-1"
                            title="Revert regularization and restore original attendance status"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Revert</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-800 text-xs text-slate-400 shrink-0">
              <span>Total Regularizations: <strong className="text-white">{regularizationHistory.length} records</strong></span>
              <button
                type="button"
                onClick={() => setShowRegularizeHistoryModal(false)}
                className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold transition"
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODAL 6: HR REVIEW & APPROVE REGULARISATION / OT REQUEST MODAL */}
      {/* ====================================================================== */}
      {reviewingReq && (
        <div
          onClick={() => setReviewingReq(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div onClick={e => e.stopPropagation()} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">Review &amp; Approve Employee Request</h3>
                <p className="text-[11px] text-slate-400">
                  {reviewingReq.employeeName} (ID: {reviewingReq.empNo}) • {reviewingReq.date} • {reviewingReq.requestType || 'Attendance'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewingReq(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmApproveReq} className="space-y-4 text-xs">
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-1">
                <span className="text-[11px] text-slate-400 block">Employee Reason &amp; Notes:</span>
                <p className="text-white font-semibold">{reviewingReq.reason}</p>
                {reviewingReq.remarks && <p className="text-slate-300">{reviewingReq.remarks}</p>}
              </div>

              {reviewingReq.requestType !== 'Overtime' && (
                <>
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Approved Attendance Status</label>
                    <select
                      value={reviewForm.requestedStatus}
                      onChange={e => setReviewForm({ ...reviewForm, requestedStatus: e.target.value as AttendanceRecord['status'] })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-white font-bold focus:outline-none"
                    >
                      <option value="Present">Present</option>
                      <option value="Half Day">Half Day</option>
                      <option value="Late">Late</option>
                      <option value="On Leave">On Leave</option>
                      <option value="Sick Leave">Sick Leave</option>
                      <option value="GP Expiry">GP Expiry</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3 font-mono">
                    <div>
                      <label className="block text-slate-400 mb-1 font-sans font-medium">Check-In</label>
                      <input
                        type="time"
                        value={reviewForm.adjustedCheckIn}
                        onChange={e => setReviewForm({ ...reviewForm, adjustedCheckIn: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-emerald-300 font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1 font-sans font-medium">Check-Out</label>
                      <input
                        type="time"
                        value={reviewForm.adjustedCheckOut}
                        onChange={e => setReviewForm({ ...reviewForm, adjustedCheckOut: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-sky-300 font-bold"
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Approved Normal OT (1.25x hrs)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="16"
                    value={reviewForm.requestedNormalOtHours}
                    onChange={e => setReviewForm({ ...reviewForm, requestedNormalOtHours: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-amber-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Approved Special OT (1.50x hrs)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="16"
                    value={reviewForm.requestedSpecialOtHours}
                    onChange={e => setReviewForm({ ...reviewForm, requestedSpecialOtHours: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-orange-300 font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">HR Approval Remarks (Optional)</label>
                <textarea
                  rows={2}
                  value={reviewForm.hrRemarks}
                  onChange={e => setReviewForm({ ...reviewForm, hrRemarks: e.target.value })}
                  placeholder="Approval notes visible to employee..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setReviewingReq(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold flex items-center space-x-1.5 shadow-lg shadow-emerald-600/25"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Approve &amp; Apply</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODAL 7: HR REJECT REGULARISATION / OT REQUEST MODAL */}
      {/* ====================================================================== */}
      {rejectingReq && (
        <div
          onClick={() => setRejectingReq(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div onClick={e => e.stopPropagation()} className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">Decline Request</h3>
                <p className="text-[11px] text-slate-400">
                  {rejectingReq.employeeName} • {rejectingReq.date}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectingReq(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmRejectReq} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 mb-1 font-medium">Reason for Rejection</label>
                <textarea
                  rows={3}
                  value={rejectReason}
                  onChange={e => setRejectReason(e.target.value)}
                  placeholder="Provide clear reason for declining this request..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-white focus:outline-none"
                  required
                />
              </div>
              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setRejectingReq(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-bold"
                >
                  Confirm Rejection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODAL 8: CONFIRM DELETE ATTENDANCE LOG MODAL */}
      {/* ====================================================================== */}
      {pendingDeleteRecord && (
        <div
          onClick={() => setPendingDeleteRecord(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div onClick={e => e.stopPropagation()} className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <AlertTriangle className="w-5 h-5 text-rose-400" />
                <h3 className="text-base font-bold text-white">Delete Attendance Record</h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingDeleteRecord(null)}
                aria-label="Close modal"
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Delete attendance punch log for <strong className="text-white">{pendingDeleteRecord.employeeName}</strong> on <strong className="text-amber-300 font-mono">{pendingDeleteRecord.date}</strong>?
            </p>
            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setPendingDeleteRecord(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingDeleteRecord;
                  deleteAttendanceRecord(target.id);
                  setPendingDeleteRecord(null);
                  showToast(`Deleted attendance record for ${target.employeeName}.`);
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-bold"
              >
                Delete Log
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
