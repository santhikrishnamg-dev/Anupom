import React, { useState, useMemo, useEffect } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend
} from 'recharts';
import { useHR } from '../context/HRContext';
import { LeaveRequest, LeaveSalarySettlement, ApproverRef } from '../types';
import { LeaveCalendarView } from './LeaveCalendarView';
import { LeaveSalarySettlementModal } from './LeaveSalarySettlementModal';
import { LeaveSalaryVoucherModal } from './LeaveSalaryVoucherModal';
import { ApprovedLeaveApplicationSlipModal } from './ApprovedLeaveApplicationSlipModal';
import { EmployeeLeaveDashboard } from './EmployeeLeaveDashboard';
import {
  getLeaveWorkflowApprovers,
  DEFAULT_TENANT_ID,
  authorizeWorkflowStageAction,
  isGenuineSuperAdminUser
} from '../utils/workflowApproverUtils';
import {
  MONTH_FULL_NAMES,
  detectSameCategoryOverlaps,
  doesRequestOverlapMonth,
  formatLeaveStatusLabel,
  formatReadableDateRange,
  getMonthlyLeaveChartData,
  getRequestDaysInMonth,
  resolveRequestCanonicalCategory
} from '../utils/leaveAnalyticsUtils';
import { 
  Calendar, 
  Plus, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  ShieldCheck, 
  AlertCircle,
  FileText,
  Search,
  Filter,
  UserCheck,
  Scale,
  Edit3,
  SlidersHorizontal,
  RotateCcw,
  RefreshCw,
  Info,
  ArrowRight,
  ChevronRight,
  HardHat,
  Briefcase,
  User,
  Plane,
  Phone,
  MessageSquare,
  Check,
  ChevronDown,
  Sparkles,
  ExternalLink,
  History,
  Building2,
  AlertTriangle,
  Layers,
  Flame,
  Trash2,
  Ban,
  X,
  DollarSign,
  Printer,
  CreditCard,
  Download,
  Lock
} from 'lucide-react';
import { getEmployeeCategory } from '../utils/categoryUtils';
import { exportSettlementRegisterPdf, downloadVoucherPdf } from '../utils/leaveSalaryPdfGenerator';
import { PdfDownloadIcon } from './FileDownloadIcons';
import { isAnnualVacationLeave } from '../utils/leaveAttendanceUtils';
import { formatLocalIsoDate } from '../utils/dashboardMetricsUtils';
import { getQatarTodayISO, parseISODateParts, diffDaysISO, enumerateISODates } from '../utils/qatarDateMoney';

export const LeaveManagementView: React.FC = () => {
  const { 
    company,
    leaveRequests, 
    addLeaveRequest, 
    updateLeaveStatus,
    progressLeaveWorkflow,
    updateLeaveRequest,
    deleteLeaveRequest,
    markLeaveDutyResumed,
    leaveSalarySettlements,
    deleteLeaveSalarySettlement,
    employees, 
    departments,
    holidays,
    currentUser, 
    currentRole, 
    canViewSalary,
    calculateAccruedLeave, 
    recordManualLeaveTaken,
    correctManualLeaveTaken,
    getModuleStageApprover,
    approvalWorkflowConfigs
  } = useHR();

  const [activeTab, setActiveTab] = useState<'overview' | 'calendar' | 'balances' | 'settlements'>('overview');
  const qTodayParts = parseISODateParts(getQatarTodayISO()) || { year: 2026, month: 11, day: 1 };
  const [selectedYear, setSelectedYear] = useState<number>(() => qTodayParts.year);
  const [selectedMonthIndex, setSelectedMonthIndex] = useState<number>(() => qTodayParts.month - 1);
  const [overviewScope, setOverviewScope] = useState<'month' | 'year'>('month');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'cancelled'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'All' | 'HO Staff' | 'Site Staff' | 'Site Workers'>('All');
  const [onlyOverlapsFilter, setOnlyOverlapsFilter] = useState<boolean>(false);
  const [settlementFilter, setSettlementFilter] = useState<'all' | 'current' | 'historical' | 'paid' | 'pending'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState('All');

  // Leave Salary Settlement Modal States
  const [showSettlementModal, setShowSettlementModal] = useState(false);
  const [selectedEmpForSettlement, setSelectedEmpForSettlement] = useState<string | undefined>(undefined);
  const [selectedLeaveRequestForSettlement, setSelectedLeaveRequestForSettlement] = useState<string | undefined>(undefined);
  const [editingSettlement, setEditingSettlement] = useState<LeaveSalarySettlement | null>(null);
  const [defaultToBackdatedModal, setDefaultToBackdatedModal] = useState(false);
  const [voucherToView, setVoucherToView] = useState<LeaveSalarySettlement | null>(null);
  const [voucherInitialTab, setVoucherInitialTab] = useState<'voucher' | 'history'>('voucher');
  const [settlementToDelete, setSettlementToDelete] = useState<LeaveSalarySettlement | null>(null);
  const [leaveRequestToPrint, setLeaveRequestToPrint] = useState<LeaveRequest | null>(null);

  // Filter settlements
  const filteredSettlements = useMemo(() => {
    return leaveSalarySettlements.filter(s => {
      if (settlementFilter === 'current' && s.isHistoricalBackdated) return false;
      if (settlementFilter === 'historical' && !s.isHistoricalBackdated) return false;
      if (settlementFilter === 'paid' && s.status !== 'Settled / Paid') return false;
      if (settlementFilter === 'pending' && s.status !== 'Approved / Pending Payment') return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchEmp = s.employeeName.toLowerCase().includes(q) || s.empNo.toLowerCase().includes(q) || (s.department && s.department.toLowerCase().includes(q));
        const matchVoucher = s.voucherNumber && s.voucherNumber.toLowerCase().includes(q);
        const matchRef = s.paymentReference && s.paymentReference.toLowerCase().includes(q);
        if (!matchEmp && !matchVoucher && !matchRef) return false;
      }

      return true;
    });
  }, [leaveSalarySettlements, settlementFilter, searchQuery]);

  // Selected Request for Review / Forwarding Modal
  const [selectedRequestForReview, setSelectedRequestForReview] = useState<LeaveRequest | null>(null);
  const [reviewAction, setReviewAction] = useState<'Forward' | 'Approve' | 'Reject' | 'SuperAdminApprove'>('Forward');
  const [reviewComments, setReviewComments] = useState('');

  // Selected Request for Audit Trail Drawer
  const [selectedRequestForAudit, setSelectedRequestForAudit] = useState<LeaveRequest | null>(null);

  // Duty Resumption Modal State
  const todayLocalStr = getQatarTodayISO();
  const [leaveToResume, setLeaveToResume] = useState<LeaveRequest | null>(null);
  const [resumeDutyDate, setResumeDutyDate] = useState<string>(() => getQatarTodayISO());
  const [resumeDutyRemarks, setResumeDutyRemarks] = useState<string>('');
  const [applyLeaveError, setApplyLeaveError] = useState<string | null>(null);
  const [editLeaveError, setEditLeaveError] = useState<string | null>(null);

  // Selected Request for Manage / Modify Modal
  const [selectedRequestForEdit, setSelectedRequestForEdit] = useState<LeaveRequest | null>(null);
  const [editLeaveForm, setEditLeaveForm] = useState({
    employeeId: '',
    applicantCategory: 'Worker' as 'Worker' | 'Staff',
    leaveType: 'Annual' as LeaveRequest['leaveType'],
    startDate: '',
    endDate: '',
    days: 1,
    payType: 'Paid Leave' as 'Paid Leave' | 'Loss of Pay' | 'Partial',
    paidDays: 1,
    unpaidDays: 0,
    status: 'Pending Project Engineer' as LeaveRequest['status'],
    reason: '',
    handoverTo: '',
    contactNumberWhileOnLeave: '',
    travelDate: '',
    ticketRequired: false,
    modificationRemark: ''
  });

  // Apply Leave Modal State
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [newLeave, setNewLeave] = useState({
    employeeId: employees[0]?.id || currentUser.id,
    applicantCategory: 'Worker' as 'Worker' | 'Staff',
    leaveType: 'Annual' as LeaveRequest['leaveType'],
    startDate: '2026-09-01',
    endDate: '2026-09-21',
    days: 21,
    payType: 'Paid Leave' as 'Paid Leave' | 'Loss of Pay' | 'Partial',
    paidDays: 21,
    unpaidDays: 0,
    reason: 'Annual vacation to home country',
    handoverTo: '',
    contactNumberWhileOnLeave: '',
    travelDate: '2026-08-31',
    ticketRequired: true
  });

  // Manual taken leave adjustment modal
  const [showManualModal, setShowManualModal] = useState(false);
  const [leaveToDelete, setLeaveToDelete] = useState<LeaveRequest | null>(null);
  const [manualLeaveForm, setManualLeaveForm] = useState({
    employeeId: employees[0]?.id || currentUser.id,
    mode: 'override' as 'add' | 'override',
    days: 5,
    exactDays: 0,
    reason: 'Leave record correction / Manual adjustment'
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (settlementToDelete) { setSettlementToDelete(null); return; }
      if (voucherToView) { setVoucherToView(null); return; }
      if (showSettlementModal) { setShowSettlementModal(false); return; }
      if (leaveRequestToPrint) { setLeaveRequestToPrint(null); return; }
      if (leaveToDelete) { setLeaveToDelete(null); return; }
      if (leaveToResume) { setLeaveToResume(null); return; }
      if (showManualModal) { setShowManualModal(false); return; }
      if (selectedRequestForEdit) { setSelectedRequestForEdit(null); setEditLeaveError(null); return; }
      if (selectedRequestForReview) { setSelectedRequestForReview(null); return; }
      if (selectedRequestForAudit) { setSelectedRequestForAudit(null); return; }
      if (showApplyModal) { setShowApplyModal(false); setApplyLeaveError(null); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settlementToDelete, voucherToView, showSettlementModal, leaveRequestToPrint, leaveToDelete, leaveToResume, showManualModal, selectedRequestForEdit, selectedRequestForReview, selectedRequestForAudit, showApplyModal]);

  // Helper to calculate calendar days between two dates inclusive (Qatar calendar-safe)
  const calcDurationDays = (start: string, end: string): number => {
    if (!start || !end) return 1;
    const diff = diffDaysISO(start, end);
    if (diff === null) return 1;
    return Math.max(1, diff + 1);
  };

  // Count net working days excluding Fridays (Qatar weekend) and declared Public Holidays
  const countWorkingDaysExcludingFriAndHolidays = (start: string, end: string): number => {
    const dates = enumerateISODates(start, end);
    if (dates.length === 0) return 0;
    const holidaySet = new Set<string>();
    (holidays || []).forEach(h => {
      const hStart = (h.startDate || '').slice(0, 10);
      const hEnd = (h.endDate || h.startDate || '').slice(0, 10);
      if (hStart) {
        enumerateISODates(hStart, hEnd || hStart).forEach(d => holidaySet.add(d));
      }
    });
    let count = 0;
    for (const dStr of dates) {
      if (holidaySet.has(dStr)) continue;
      const p = parseISODateParts(dStr);
      if (!p) continue;
      const dow = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
      if (dow === 5) continue; // Friday weekly rest day (Qatar Labour Law Art. 75)
      count++;
    }
    return count;
  };

  // Helper to determine whether an employee is Worker or Staff
  const getEmpTrackCategory = (empId: string): 'Worker' | 'Staff' => {
    const emp = employees.find(e => e.id === empId);
    if (!emp) return 'Worker';
    const empCat = emp.category || getEmployeeCategory(emp);
    if (empCat === 'Workers' || empCat === 'Temporary Workers' || empCat === 'Supply Worker') {
      return 'Worker';
    }
    const desig = (emp.designation || '').toLowerCase();
    if (
      desig.includes('worker') || desig.includes('mason') || desig.includes('carpenter') ||
      desig.includes('electrician') || desig.includes('plumber') || desig.includes('driver') ||
      desig.includes('labor') || desig.includes('helper') || desig.includes('scaffolder') ||
      desig.includes('welder') || desig.includes('sprayer') || desig.includes('technician')
    ) {
      return 'Worker';
    }
    return 'Staff';
  };

  // Helper to check if current logged-in user/role is authorized to act on a leave request stage
  const canUserActOnRequest = (req: LeaveRequest): boolean => {
    if (!req.status.startsWith('Pending')) return false;
    if (isGenuineSuperAdminUser(currentUser, currentRole)) return true;

    const currentTenant = (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase();
    let stageKey = '';
    let fallbackRoles: string[] = [];

    if (req.status === 'Pending Project Engineer') {
      stageKey = 'projectEngineer';
      fallbackRoles = ['Project Engineer'];
    } else if (req.status === 'Pending Project Manager' || req.status === 'Pending Manager') {
      stageKey = 'projectManager';
      fallbackRoles = ['Project Manager', 'Department Manager'];
    } else if (req.status === 'Pending HR') {
      stageKey = 'hrManager';
      fallbackRoles = ['HR Admin'];
    } else if (req.status === 'Pending GM') {
      stageKey = 'generalManager';
      fallbackRoles = ['General Manager'];
    } else {
      return false;
    }

    return authorizeWorkflowStageAction({
      moduleKey: 'leave',
      stageKey,
      currentUser,
      currentRole,
      configs: approvalWorkflowConfigs,
      assignedApprovers: req.assignedApprovers,
      project: req.project,
      department: req.department,
      tenantId: currentTenant,
      fallbackRoles
    });
  };

  // Quick Action label based on current request status
  const getActionLabel = (req: LeaveRequest): { title: string; nextStage: string } => {
    switch (req.status) {
      case 'Pending Project Engineer':
        return { title: 'Approve & Send to Project Manager', nextStage: 'Project Manager Review' };
      case 'Pending Project Manager':
      case 'Pending Manager':
        return { title: 'Approve & Send to HR Manager', nextStage: 'HR Manager Statutory Clearance' };
      case 'Pending HR':
        return { title: 'Approve & Send to General Manager', nextStage: 'General Manager Final Authorization' };
      case 'Pending GM':
        return { title: 'Grant Final Executive Approval', nextStage: 'Approved & Disbursal' };
      default:
        return { title: 'Approve', nextStage: 'Approved' };
    }
  };

  const handleManualLeaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualLeaveForm.employeeId) return;
    
    if (manualLeaveForm.mode === 'override') {
      correctManualLeaveTaken(manualLeaveForm.employeeId, Math.max(0, manualLeaveForm.exactDays));
    } else {
      recordManualLeaveTaken(manualLeaveForm.employeeId, manualLeaveForm.days, manualLeaveForm.reason);
    }
    setShowManualModal(false);
  };

  const handleApplySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find(e => e.id === newLeave.employeeId) || currentUser;
    const span = diffDaysISO(newLeave.startDate, newLeave.endDate);
    if (!newLeave.startDate || !newLeave.endDate || span === null || span < 0) {
      setApplyLeaveError('End Date cannot be earlier than Start Date.');
      return;
    }
    if (!Number.isFinite(newLeave.days) || newLeave.days < 1) {
      setApplyLeaveError('Leave duration must be at least 1 day.');
      return;
    }

    const cat = newLeave.applicantCategory || getEmpTrackCategory(emp.id);

    const effectivePaidDays = newLeave.payType === 'Loss of Pay'
      ? 0
      : (newLeave.payType === 'Partial' ? Math.max(0, Number(newLeave.paidDays || 0)) : newLeave.days);
    const effectiveUnpaidDays = newLeave.payType === 'Loss of Pay'
      ? newLeave.days
      : (newLeave.payType === 'Partial' ? Math.max(0, Number(newLeave.unpaidDays || 0)) : 0);

    // Qatar Labour Law Art. 79-81: Paid Annual Leave cannot drive leave balance negative
    if (newLeave.leaveType === 'Annual' && effectivePaidDays > 0) {
      const accrued = calculateAccruedLeave(emp as any);
      if (effectivePaidDays > accrued.leaveBalance + 0.01) {
        setApplyLeaveError(
          `Paid Annual Leave (${effectivePaidDays} d) exceeds ${emp.name}'s accrued balance (${accrued.leaveBalance.toFixed(1)} d). Switch to Split / Partial or Loss of Pay for the excess.`
        );
        return;
      }
    }

    // Qatar Labour Law Art. 83: Hajj pilgrimage leave max 20 days unpaid, after 1 continuous year of service
    if (newLeave.leaveType === 'Hajj') {
      const accrued = calculateAccruedLeave(emp as any);
      if ((accrued.serviceDays || 0) < 365) {
        setApplyLeaveError('Qatar Labour Law Art. 83 requires at least 1 continuous year of service for Hajj leave.');
        return;
      }
      if (newLeave.days > 20) {
        setApplyLeaveError('Qatar Labour Law Art. 83 caps Hajj pilgrimage leave at 20 days.');
        return;
      }
      if (effectivePaidDays > 0) {
        setApplyLeaveError('Qatar Labour Law Art. 83 classifies Hajj leave as unpaid (Loss of Pay).');
        return;
      }
    }

    // Qatar Labour Law Art. 96: Paid Maternity leave capped at 50 days
    if (newLeave.leaveType === 'Maternity' && effectivePaidDays > 50) {
      setApplyLeaveError('Qatar Labour Law Art. 96 caps Paid Maternity leave at 50 calendar days. Use Split / Partial for extra unpaid days.');
      return;
    }

    setApplyLeaveError(null);
    const isWorkerTrack = cat === 'Worker';
    const currentTenant = (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase();
    const assignedApprovers: Record<string, ApproverRef> = {};

    const peApp = getModuleStageApprover('leave', 'projectEngineer', { project: emp.project, department: emp.department, tenantId: currentTenant });
    const pmApp = getModuleStageApprover('leave', 'projectManager', { project: emp.project, department: emp.department, tenantId: currentTenant });
    const hrApp = getModuleStageApprover('leave', 'hrManager', { project: emp.project, department: emp.department, tenantId: currentTenant });
    const gmApp = getModuleStageApprover('leave', 'generalManager', { project: emp.project, department: emp.department, tenantId: currentTenant });

    if (isWorkerTrack && peApp) assignedApprovers.projectEngineer = peApp;
    if (pmApp) assignedApprovers.projectManager = pmApp;
    if (hrApp) assignedApprovers.hrManager = hrApp;
    if (gmApp) assignedApprovers.generalManager = gmApp;

    addLeaveRequest({
      employeeId: emp.id,
      employeeName: emp.name,
      empNo: emp.empNo,
      applicantCategory: cat,
      designation: emp.designation,
      department: emp.department,
      project: emp.project,
      leaveType: newLeave.leaveType,
      startDate: newLeave.startDate,
      endDate: newLeave.endDate,
      days: newLeave.days,
      payType: newLeave.payType,
      paidDays: effectivePaidDays,
      unpaidDays: effectiveUnpaidDays,
      reason: newLeave.reason,
      handoverTo: newLeave.handoverTo,
      contactNumberWhileOnLeave: newLeave.contactNumberWhileOnLeave,
      travelDate: newLeave.travelDate,
      ticketRequired: newLeave.ticketRequired,
      assignedApprovers
    });

    setShowApplyModal(false);
    setActiveTab('overview');
  };

  const handleOpenReviewModal = (req: LeaveRequest, defaultAction: 'Forward' | 'Approve' | 'Reject' | 'SuperAdminApprove' = 'Forward') => {
    setSelectedRequestForReview(req);
    setReviewAction(defaultAction);
    if (defaultAction === 'Forward') {
      if (req.status === 'Pending Project Engineer') {
        setReviewComments('Site shift replacement arranged with day crew. Approved to forward to Project Manager.');
      } else if (req.status === 'Pending Project Manager' || req.status === 'Pending Manager') {
        setReviewComments('Project schedule impact assessed. Site handover confirmed. Forwarded to HR.');
      } else if (req.status === 'Pending HR') {
        setReviewComments('Article 79 accrued leave balance & ticket eligibility verified. Forwarded to GM.');
      } else if (req.status === 'Pending GM') {
        setReviewComments('Final executive authorization granted. Leave approved.');
      }
    } else if (defaultAction === 'Reject') {
      setReviewComments('Critical project milestone during requested dates. Cannot approve at this time.');
    } else {
      setReviewComments('Super Admin executive fast-track sign-off.');
    }
  };

  const handleExecuteReview = () => {
    if (!selectedRequestForReview) return;
    
    // Automatically select the Project Manager, HR Manager and General Manager from Employee Directory
    const approvers = getLeaveWorkflowApprovers(
      employees, 
      selectedRequestForReview.project, 
      selectedRequestForReview.department
    );

    let designatedApproverName = '';
    let designatedApproverRole = '';

    if (selectedRequestForReview.status === 'Pending Project Engineer') {
      designatedApproverName = approvers.projectEngineer.name;
      designatedApproverRole = 'Project Engineer';
    } else if (selectedRequestForReview.status === 'Pending Project Manager' || selectedRequestForReview.status === 'Pending Manager') {
      designatedApproverName = approvers.projectManager.name;
      designatedApproverRole = 'Project Manager';
    } else if (selectedRequestForReview.status === 'Pending HR') {
      designatedApproverName = approvers.hrManager.name;
      designatedApproverRole = 'HR Manager';
    } else if (selectedRequestForReview.status === 'Pending GM') {
      designatedApproverName = approvers.generalManager.name;
      designatedApproverRole = 'General Manager';
    }

    progressLeaveWorkflow(
      selectedRequestForReview.id,
      reviewAction,
      reviewComments,
      designatedApproverName || currentUser?.name || currentRole,
      designatedApproverRole || currentRole
    );
    setSelectedRequestForReview(null);
  };

  // Open Edit/Manage Modal
  const handleOpenEditModal = (req: LeaveRequest) => {
    setEditLeaveError(null);
    setSelectedRequestForEdit(req);
    const inferredPayType: 'Paid Leave' | 'Loss of Pay' | 'Partial' = 
      req.payType || (req.leaveType === 'Unpaid' ? 'Loss of Pay' : 'Paid Leave');
    const inferredPaidDays = req.paidDays !== undefined 
      ? req.paidDays 
      : (inferredPayType === 'Loss of Pay' ? 0 : req.days);
    const inferredUnpaidDays = req.unpaidDays !== undefined 
      ? req.unpaidDays 
      : (inferredPayType === 'Loss of Pay' ? req.days : (inferredPayType === 'Partial' ? Math.max(0, req.days - inferredPaidDays) : 0));

    setEditLeaveForm({
      employeeId: req.employeeId,
      applicantCategory: req.applicantCategory || getEmpTrackCategory(req.employeeId),
      leaveType: req.leaveType,
      startDate: req.startDate,
      endDate: req.endDate,
      days: req.days,
      payType: inferredPayType,
      paidDays: inferredPaidDays,
      unpaidDays: inferredUnpaidDays,
      status: req.status,
      reason: req.reason || '',
      handoverTo: req.handoverTo || '',
      contactNumberWhileOnLeave: req.contactNumberWhileOnLeave || '',
      travelDate: req.travelDate || '',
      ticketRequired: req.ticketRequired ?? true,
      modificationRemark: ''
    });
  };

  // Save modified leave application
  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequestForEdit) return;

    const span = diffDaysISO(editLeaveForm.startDate, editLeaveForm.endDate);
    if (!editLeaveForm.startDate || !editLeaveForm.endDate || span === null || span < 0) {
      setEditLeaveError('End Date cannot be earlier than Start Date.');
      return;
    }
    if (!Number.isFinite(editLeaveForm.days) || editLeaveForm.days <= 0) {
      setEditLeaveError('Total Days must be greater than 0.');
      return;
    }

    const emp = employees.find(e => e.id === editLeaveForm.employeeId) || {
      id: selectedRequestForEdit.employeeId,
      name: selectedRequestForEdit.employeeName,
      empNo: selectedRequestForEdit.empNo || '',
      designation: selectedRequestForEdit.designation || '',
      department: selectedRequestForEdit.department || '',
      project: selectedRequestForEdit.project || ''
    };

    const isStatusChanged = editLeaveForm.status !== selectedRequestForEdit.status;
    const isApproved = editLeaveForm.status === 'Approved';

    const effectivePaidDays = editLeaveForm.payType === 'Loss of Pay' 
      ? 0 
      : (editLeaveForm.payType === 'Partial' ? Math.max(0, Number(editLeaveForm.paidDays || 0)) : editLeaveForm.days);
    const effectiveUnpaidDays = editLeaveForm.payType === 'Loss of Pay' 
      ? editLeaveForm.days 
      : (editLeaveForm.payType === 'Partial' ? Math.max(0, Number(editLeaveForm.unpaidDays || 0)) : 0);

    // Prevent Annual Leave balance from going negative
    if (editLeaveForm.leaveType === 'Annual' && effectivePaidDays > 0 && editLeaveForm.status !== 'Rejected' && editLeaveForm.status !== 'Cancelled') {
      const fullEmp = employees.find(x => x.id === emp.id);
      if (fullEmp) {
        const accrued = calculateAccruedLeave(fullEmp);
        const existingPaidCredit =
          selectedRequestForEdit.employeeId === emp.id &&
          selectedRequestForEdit.status === 'Approved' &&
          (!selectedRequestForEdit.leaveType || selectedRequestForEdit.leaveType === 'Annual')
            ? (selectedRequestForEdit.payType === 'Loss of Pay'
                ? 0
                : (selectedRequestForEdit.payType === 'Partial' ? Number(selectedRequestForEdit.paidDays || 0) : Number(selectedRequestForEdit.days || 0)))
            : 0;
        const availableWithCredit = accrued.leaveBalance + existingPaidCredit;
        if (effectivePaidDays > availableWithCredit + 0.01) {
          setEditLeaveError(
            `Paid Annual Leave (${effectivePaidDays} d) exceeds available accrued balance (${availableWithCredit.toFixed(1)} d).`
          );
          return;
        }
      }
    }

    if (editLeaveForm.leaveType === 'Hajj') {
      const fullEmp = employees.find(x => x.id === emp.id);
      if (fullEmp && (calculateAccruedLeave(fullEmp).serviceDays || 0) < 365) {
        setEditLeaveError('Qatar Labour Law Art. 83 requires 1 continuous year of service for Hajj leave.');
        return;
      }
      if (editLeaveForm.days > 20) {
        setEditLeaveError('Qatar Labour Law Art. 83 caps Hajj pilgrimage leave at 20 days.');
        return;
      }
    }
    if (editLeaveForm.leaveType === 'Maternity' && effectivePaidDays > 50) {
      setEditLeaveError('Qatar Labour Law Art. 96 caps Paid Maternity leave at 50 calendar days.');
      return;
    }

    setEditLeaveError(null);

    const stageApprovalPayload: Partial<LeaveRequest> = {};
    if (isApproved) {
      const todayStr = getQatarTodayISO();
      stageApprovalPayload.currentApproverRole = 'Completed';
      stageApprovalPayload.hrManagerApproval = {
        status: 'Approved',
        approverName: currentUser.name || 'HR Admin',
        actionDate: todayStr,
        comments: 'Approved via HR management console',
        balanceVerified: true
      };
      stageApprovalPayload.generalManagerApproval = {
        status: 'Approved',
        approverName: currentUser.name || 'General Manager',
        actionDate: todayStr,
        comments: 'Authorized via HR management console'
      };
    }

    const remark = editLeaveForm.modificationRemark.trim() || 
      `Leave details modified: ${editLeaveForm.leaveType} (${editLeaveForm.days} days, ${editLeaveForm.payType}: ${effectivePaidDays}d Paid / ${effectiveUnpaidDays}d LOP, ${editLeaveForm.startDate} to ${editLeaveForm.endDate})${isStatusChanged ? ` • Status set to ${editLeaveForm.status}` : ''}`;

    updateLeaveRequest(
      selectedRequestForEdit.id,
      {
        employeeId: emp.id,
        employeeName: emp.name,
        empNo: emp.empNo,
        designation: emp.designation,
        department: emp.department,
        project: emp.project,
        applicantCategory: editLeaveForm.applicantCategory,
        leaveType: editLeaveForm.leaveType,
        startDate: editLeaveForm.startDate,
        endDate: editLeaveForm.endDate,
        days: editLeaveForm.days,
        payType: editLeaveForm.payType,
        paidDays: effectivePaidDays,
        unpaidDays: effectiveUnpaidDays,
        status: editLeaveForm.status,
        reason: editLeaveForm.reason,
        handoverTo: editLeaveForm.handoverTo,
        contactNumberWhileOnLeave: editLeaveForm.contactNumberWhileOnLeave,
        travelDate: editLeaveForm.travelDate,
        ticketRequired: editLeaveForm.ticketRequired,
        ...stageApprovalPayload
      },
      remark,
      currentUser.name || currentRole,
      currentRole
    );

    setSelectedRequestForEdit(null);
  };

  // Cancel leave application from modal
  const handleCancelLeaveFromEdit = () => {
    if (!selectedRequestForEdit) return;
    const cancelRemark = editLeaveForm.modificationRemark.trim() || 'Leave application cancelled by management/applicant request.';
    updateLeaveRequest(
      selectedRequestForEdit.id,
      { status: 'Cancelled' },
      `Application Cancelled: ${cancelRemark}`,
      currentUser.name || currentRole,
      currentRole
    );
    setSelectedRequestForEdit(null);
  };

  // Delete leave application permanently with in-app confirmation
  const handleDeleteLeaveFromEdit = () => {
    if (!selectedRequestForEdit) return;
    setLeaveToDelete(selectedRequestForEdit);
  };

  const handleConfirmDelete = () => {
    if (!leaveToDelete) return;
    deleteLeaveRequest(leaveToDelete.id);
    if (selectedRequestForEdit?.id === leaveToDelete.id) {
      setSelectedRequestForEdit(null);
    }
    setLeaveToDelete(null);
  };

  // Filter employees for leave balances table
  const filteredEmployees = employees.filter(emp => {
    const matchesSearch = (emp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          emp.empNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (emp.qid || '').includes(searchQuery));
    const matchesDept = selectedDept === 'All' || emp.department === selectedDept;
    return matchesSearch && matchesDept;
  });

  // Monthly chart data across selectedYear (Jan - Dec)
  const monthlyChartData = useMemo(() => {
    return getMonthlyLeaveChartData(leaveRequests, employees, selectedYear);
  }, [leaveRequests, employees, selectedYear]);

  // Requests scoped to the selected month (or whole year)
  const scopedMonthlyRequests = useMemo(() => {
    return leaveRequests.filter(req => {
      if (overviewScope === 'month') {
        return doesRequestOverlapMonth(req, selectedYear, selectedMonthIndex);
      }
      const yStart = `${selectedYear}-01-01`;
      const yEnd = `${selectedYear}-12-31`;
      return Boolean(req.startDate && req.endDate && req.startDate <= yEnd && req.endDate >= yStart);
    });
  }, [leaveRequests, overviewScope, selectedYear, selectedMonthIndex]);

  // Same-category overlap detection for the selected period
  const sameCategoryOverlaps = useMemo(() => {
    return detectSameCategoryOverlaps(
      scopedMonthlyRequests,
      employees,
      overviewScope === 'month'
        ? { year: selectedYear, monthIndex: selectedMonthIndex }
        : { year: selectedYear }
    );
  }, [scopedMonthlyRequests, employees, overviewScope, selectedYear, selectedMonthIndex]);

  // Filtered rows for Monthly Leave Application Status Table
  const filteredMonthlyRequests = useMemo(() => {
    return scopedMonthlyRequests
      .filter(req => {
        const statusBucket = formatLeaveStatusLabel(req.status);
        if (statusFilter === 'pending' && statusBucket !== 'Pending') return false;
        if (statusFilter === 'approved' && statusBucket !== 'Approved') return false;
        if (statusFilter === 'rejected' && statusBucket !== 'Rejected') return false;
        if (statusFilter === 'cancelled' && statusBucket !== 'Cancelled') return false;

        if (categoryFilter !== 'All') {
          const cat = resolveRequestCanonicalCategory(req, employees);
          if (cat !== categoryFilter) return false;
        }

        if (onlyOverlapsFilter && !sameCategoryOverlaps.byRequestId[req.id]) return false;

        if (selectedDept !== 'All' && req.department !== selectedDept && req.project !== selectedDept) return false;

        if (searchQuery.trim() !== '') {
          const q = searchQuery.toLowerCase();
          const matchName = (req.employeeName || '').toLowerCase().includes(q);
          const matchEmpNo = (req.empNo || '').toLowerCase().includes(q);
          const matchDept = (req.department || '').toLowerCase().includes(q);
          const matchReason = (req.reason || '').toLowerCase().includes(q);
          const matchType = (req.leaveType || '').toLowerCase().includes(q);
          const matchStatus = (req.status || '').toLowerCase().includes(q);
          if (!matchName && !matchEmpNo && !matchDept && !matchReason && !matchType && !matchStatus) return false;
        }

        return true;
      })
      .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  }, [
    scopedMonthlyRequests,
    statusFilter,
    categoryFilter,
    onlyOverlapsFilter,
    sameCategoryOverlaps,
    selectedDept,
    searchQuery,
    employees
  ]);

  const scopedPendingCount = scopedMonthlyRequests.filter(r => formatLeaveStatusLabel(r.status) === 'Pending').length;
  const scopedApprovedCount = scopedMonthlyRequests.filter(r => r.status === 'Approved').length;
  const myActionCount = leaveRequests.filter(r => canUserActOnRequest(r)).length;
  const canApproveOrDelete =
    currentRole === 'Super Admin' ||
    currentRole === 'HR Admin' ||
    currentRole === 'General Manager' ||
    currentRole === 'Project Manager' ||
    currentRole === 'Project Engineer' ||
    currentRole === 'Department Manager';

  const selectedApplyEmp = employees.find(e => e.id === newLeave.employeeId) || employees[0] || currentUser;
  const selectedApplyLeaveCalc = calculateAccruedLeave(selectedApplyEmp);

  const currentTenant = (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase();
  const applyIsWorker = (newLeave.applicantCategory || getEmpTrackCategory(selectedApplyEmp?.id || '')) === 'Worker';

  const leaveStagePE = getModuleStageApprover('leave', 'projectEngineer', { project: selectedApplyEmp?.project, department: selectedApplyEmp?.department, tenantId: currentTenant });
  const leaveStagePM = getModuleStageApprover('leave', 'projectManager', { project: selectedApplyEmp?.project, department: selectedApplyEmp?.department, tenantId: currentTenant });
  const leaveStageHR = getModuleStageApprover('leave', 'hrManager', { project: selectedApplyEmp?.project, department: selectedApplyEmp?.department, tenantId: currentTenant });
  const leaveStageGM = getModuleStageApprover('leave', 'generalManager', { project: selectedApplyEmp?.project, department: selectedApplyEmp?.department, tenantId: currentTenant });

  const activeLeaveStages = applyIsWorker
    ? [
        { key: 'projectEngineer', role: 'Project Engineer', approver: leaveStagePE },
        { key: 'projectManager', role: 'Project Manager', approver: leaveStagePM },
        { key: 'hrManager', role: 'HR Manager', approver: leaveStageHR },
        { key: 'generalManager', role: 'General Manager', approver: leaveStageGM }
      ]
    : [
        { key: 'projectManager', role: 'Project Manager', approver: leaveStagePM },
        { key: 'hrManager', role: 'HR Manager', approver: leaveStageHR },
        { key: 'generalManager', role: 'General Manager', approver: leaveStageGM }
      ];

  const unassignedLeaveStages = activeLeaveStages.filter(s => !s.approver);
  const hasUnassignedLeaveApprover = unassignedLeaveStages.length > 0;

  // Fallback safeguard: Employee role always gets the Employee Leave Management Dashboard
  if (currentRole === 'Employee') {
    return <EmployeeLeaveDashboard />;
  }

  return (
    <div className="space-y-5">
      
      {/* CLEAN LEAVE MANAGEMENT HEADER */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Leave Management</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Monthly leave application status, same-category overlap tracking, and statutory Article 79 leave register.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canViewSalary(currentRole, currentUser) && (
            <>
              <button
                type="button"
                onClick={() => {
                  setSelectedEmpForSettlement(undefined);
                  setSelectedLeaveRequestForSettlement(undefined);
                  setEditingSettlement(null);
                  setDefaultToBackdatedModal(true);
                  setShowSettlementModal(true);
                }}
                className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 px-3 py-2 rounded-xl text-xs font-semibold transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <History className="w-3.5 h-3.5 text-amber-400" />
                <span>Earlier Settlement</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedEmpForSettlement(undefined);
                  setSelectedLeaveRequestForSettlement(undefined);
                  setEditingSettlement(null);
                  setDefaultToBackdatedModal(false);
                  setShowSettlementModal(true);
                }}
                className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <DollarSign className="w-3.5 h-3.5" />
                <span>Settle Leave Salary</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              const targetEmp = employees[0] || currentUser;
              const calc = calculateAccruedLeave(targetEmp);
              setManualLeaveForm({
                employeeId: targetEmp.id,
                mode: 'override',
                days: 5,
                exactDays: calc.manualTakenDays,
                reason: 'Correction of prior leave record / Opening balance adjustment'
              });
              setShowManualModal(true);
            }}
            className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-2 rounded-xl text-xs font-semibold transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5 text-amber-400" />
            <span>Correct Taken Leave</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const defaultEmp = employees[0] || currentUser;
              const cat = getEmpTrackCategory(defaultEmp.id);
              setNewLeave(prev => ({
                ...prev,
                employeeId: defaultEmp.id,
                applicantCategory: cat
              }));
              setShowApplyModal(true);
            }}
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-3.5 py-2 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Submit Leave Application</span>
          </button>
        </div>
      </div>

      {/* NAVIGATION SUB-TABS */}
      <div className="bg-slate-900/80 border border-slate-800/90 rounded-2xl p-1.5 backdrop-blur-xl flex flex-col md:flex-row md:items-center justify-between gap-2 shadow-lg">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center gap-2 shrink-0 cursor-pointer ${
              activeTab === 'overview'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <Calendar className={`w-4 h-4 shrink-0 ${activeTab === 'overview' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <span>Monthly Leave Status</span>
            {myActionCount > 0 && (
              <span className="bg-rose-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 tabular-nums">
                {myActionCount} Pending
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('calendar')}
            className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center gap-2 shrink-0 cursor-pointer ${
              activeTab === 'calendar'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <Layers className={`w-4 h-4 shrink-0 ${activeTab === 'calendar' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <span>Overlap Calendar</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('balances')}
            className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center gap-2 shrink-0 cursor-pointer ${
              activeTab === 'balances'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <UserCheck className={`w-4 h-4 shrink-0 ${activeTab === 'balances' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <span>Accrued Balances (Art. 79)</span>
          </button>

          {canViewSalary(currentRole, currentUser) && (
            <button
              type="button"
              onClick={() => setActiveTab('settlements')}
              className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center gap-2 shrink-0 cursor-pointer ${
                activeTab === 'settlements'
                  ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
              }`}
            >
              <DollarSign className={`w-4 h-4 shrink-0 ${activeTab === 'settlements' ? 'text-cyan-300' : 'text-slate-400'}`} />
              <span>Leave Salary Settlements</span>
              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 tabular-nums">
                {leaveSalarySettlements.length}
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs bg-slate-950/60 border border-slate-800/80 px-3 py-1.5 rounded-xl self-start md:self-auto">
          <span className="text-slate-400">Role:</span>
          <span className="font-semibold text-cyan-300">{currentRole}</span>
        </div>
      </div>

      {/* TAB CONTENT 1: MONTHLY LEAVE STATUS + CHART + OVERLAP TABLE */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* Month & Year Control Bar + Summary KPIs */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-300">Reporting Period</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOverviewScope(s => (s === 'month' ? 'year' : 'month'))}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                      overviewScope === 'year'
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                    }`}
                  >
                    {overviewScope === 'year' ? `Full Year ${selectedYear}` : `Monthly (${MONTH_FULL_NAMES[selectedMonthIndex]})`}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOverviewScope('month');
                    if (selectedMonthIndex === 0) {
                      setSelectedMonthIndex(11);
                      setSelectedYear(y => y - 1);
                    } else {
                      setSelectedMonthIndex(m => m - 1);
                    }
                  }}
                  className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold"
                  title="Previous Month"
                >
                  ‹ Prev
                </button>

                <select
                  value={selectedMonthIndex}
                  onChange={e => {
                    setOverviewScope('month');
                    setSelectedMonthIndex(Number(e.target.value));
                  }}
                  className="flex-1 min-w-[130px] bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-white focus:outline-none"
                >
                  {MONTH_FULL_NAMES.map((mName, idx) => (
                    <option key={mName} value={idx}>
                      {mName}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedYear}
                  onChange={e => setSelectedYear(Number(e.target.value))}
                  className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono font-semibold text-white focus:outline-none"
                >
                  {[selectedYear - 1, selectedYear, selectedYear + 1].map(y => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => {
                    setOverviewScope('month');
                    if (selectedMonthIndex === 11) {
                      setSelectedMonthIndex(0);
                      setSelectedYear(y => y + 1);
                    } else {
                      setSelectedMonthIndex(m => m + 1);
                    }
                  }}
                  className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold"
                  title="Next Month"
                >
                  Next ›
                </button>
              </div>
            </div>

            <div className="xl:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <span className="text-[11px] text-slate-400 block">Applications</span>
                <span className="text-2xl font-bold text-white font-mono tabular-nums mt-1 block">
                  {scopedMonthlyRequests.length}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">
                  {overviewScope === 'month' ? `${MONTH_FULL_NAMES[selectedMonthIndex]} ${selectedYear}` : `All ${selectedYear}`}
                </span>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <span className="text-[11px] text-slate-400 block">Pending Review</span>
                <span className="text-2xl font-bold text-amber-400 font-mono tabular-nums mt-1 block">
                  {scopedPendingCount}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">
                  {myActionCount} awaiting your action
                </span>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <span className="text-[11px] text-slate-400 block">Approved</span>
                <span className="text-2xl font-bold text-emerald-400 font-mono tabular-nums mt-1 block">
                  {scopedApprovedCount}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">Active in period</span>
              </div>

              <div
                className={`rounded-2xl p-4 border ${
                  sameCategoryOverlaps.overlappingRequestCount > 0
                    ? 'bg-amber-950/30 border-amber-500/40'
                    : 'bg-slate-900 border-slate-800'
                }`}
              >
                <span className="text-[11px] text-slate-400 block">Same-Category Overlaps</span>
                <span
                  className={`text-2xl font-bold font-mono tabular-nums mt-1 block ${
                    sameCategoryOverlaps.overlappingRequestCount > 0 ? 'text-amber-300' : 'text-slate-300'
                  }`}
                >
                  {sameCategoryOverlaps.overlappingRequestCount}
                </span>
                <span className="text-[11px] text-slate-400 mt-0.5 block">
                  {sameCategoryOverlaps.groups.length > 0
                    ? `${sameCategoryOverlaps.groups.map(g => g.category).join(', ')}`
                    : 'No category conflicts'}
                </span>
              </div>
            </div>
          </div>

          {/* Monthly Leave Application Status Chart (Jan - Dec) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-bold text-white">
                  Monthly Leave Application Status ({selectedYear})
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Click any month bar to inspect applications and same-category overlaps for that month.
                </p>
              </div>
              <span className="text-xs font-mono text-cyan-300">
                Viewing:{' '}
                <strong>
                  {overviewScope === 'month' ? `${MONTH_FULL_NAMES[selectedMonthIndex]} ${selectedYear}` : `Full Year ${selectedYear}`}
                </strong>
              </span>
            </div>

            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={monthlyChartData}
                  margin={{ top: 8, right: 10, left: -18, bottom: 0 }}
                  onClick={(state: any) => {
                    if (state && typeof state.activeTooltipIndex === 'number') {
                      setOverviewScope('month');
                      setSelectedMonthIndex(state.activeTooltipIndex);
                    }
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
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
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                  <Bar dataKey="approved" name="Approved" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} maxBarSize={30} className="cursor-pointer" />
                  <Bar dataKey="pending" name="Pending" stackId="a" fill="#f59e0b" radius={[0, 0, 0, 0]} maxBarSize={30} className="cursor-pointer" />
                  <Bar dataKey="rejected" name="Rejected" stackId="a" fill="#f43f5e" radius={[5, 5, 0, 0]} maxBarSize={30} className="cursor-pointer" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Same-Category Overlap Alert Banner */}
          {sameCategoryOverlaps.overlappingRequestCount > 0 && (
            <div className="bg-amber-950/35 border border-amber-500/45 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-amber-200">
                    Same-Category Leave Overlap Detected ({sameCategoryOverlaps.overlappingRequestCount} applications)
                  </p>
                  <div className="text-amber-100/90 space-y-0.5">
                    {sameCategoryOverlaps.groups.map(grp => (
                      <p key={grp.category}>
                        <strong>{grp.category}</strong>: {grp.employeeNames.join(', ')} · Overlap window{' '}
                        <span className="font-mono">{formatReadableDateRange(grp.overlapStart, grp.overlapEnd)}</span>
                      </p>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setOnlyOverlapsFilter(prev => !prev)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition whitespace-nowrap shrink-0 cursor-pointer ${
                  onlyOverlapsFilter
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-amber-300 border-amber-500/40 hover:bg-slate-800'
                }`}
              >
                {onlyOverlapsFilter ? 'Showing Overlaps Only ✓' : 'Filter Overlaps Only'}
              </button>
            </div>
          )}

          {/* Filters Toolbar */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'pending', 'approved', 'rejected', 'cancelled'] as const).map(st => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition cursor-pointer ${
                    statusFilter === st
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {st}
                </button>
              ))}

              <select
                value={categoryFilter}
                onChange={e => setCategoryFilter(e.target.value as any)}
                className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none ml-1"
              >
                <option value="All">All Categories</option>
                <option value="HO Staff">HO Staff</option>
                <option value="Site Staff">Site Staff</option>
                <option value="Site Workers">Site Workers</option>
              </select>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search employee, ID, type..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Monthly Leave Application Status Table (Desktop) + Cards (Mobile/Tablet) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            {filteredMonthlyRequests.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <Calendar className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-sm font-bold text-slate-300">
                  No leave applications in {overviewScope === 'month' ? `${MONTH_FULL_NAMES[selectedMonthIndex]} ${selectedYear}` : selectedYear}
                </p>
                <p className="text-xs text-slate-500">
                  Switch months on the chart above, clear filters, or submit a new leave application.
                </p>
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider border-b border-slate-800">
                      <tr>
                        <th className="py-3.5 px-4">Employee Name</th>
                        <th className="py-3.5 px-4">Leave Type</th>
                        <th className="py-3.5 px-4">Duration</th>
                        <th className="py-3.5 px-4">Dates</th>
                        <th className="py-3.5 px-4">Leave Status</th>
                        <th className="py-3.5 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {filteredMonthlyRequests.map(req => {
                        const canonCat = resolveRequestCanonicalCategory(req, employees);
                        const overlapInfo = sameCategoryOverlaps.byRequestId[req.id];
                        const statusBucket = formatLeaveStatusLabel(req.status);
                        const isPending = statusBucket === 'Pending';
                        const monthDays =
                          overviewScope === 'month'
                            ? getRequestDaysInMonth(req, selectedYear, selectedMonthIndex)
                            : req.days;
                        const defaultApproveAction: 'Forward' | 'SuperAdminApprove' =
                          isGenuineSuperAdminUser(currentUser, currentRole) && !canUserActOnRequest(req)
                            ? 'SuperAdminApprove'
                            : 'Forward';

                        return (
                          <tr
                            key={req.id}
                            className={`transition ${
                              overlapInfo
                                ? 'bg-amber-500/[0.08] hover:bg-amber-500/[0.13] ring-1 ring-inset ring-amber-500/40'
                                : 'hover:bg-slate-800/45'
                            }`}
                          >
                            <td className="py-3.5 px-4 align-top">
                              <div className="font-bold text-slate-100">{req.employeeName}</div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                <span className="font-mono">#{req.empNo || 'N/A'}</span> ·{' '}
                                <span className="text-cyan-300 font-medium">{canonCat}</span> · {req.department}
                              </div>
                              {overlapInfo && (
                                <div className="mt-1.5 inline-flex items-start gap-1.5 text-[11px] text-amber-300 bg-amber-950/60 border border-amber-500/40 rounded-lg px-2 py-1">
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span>
                                    Same-category overlap ({overlapInfo.category}) with{' '}
                                    <strong>
                                      {overlapInfo.partners.map(p => p.otherEmployeeName).join(', ')}
                                    </strong>{' '}
                                    ({formatReadableDateRange(overlapInfo.partners[0].overlapStart, overlapInfo.partners[0].overlapEnd)} ·{' '}
                                    {overlapInfo.totalOverlapDays}d)
                                  </span>
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-4 align-top whitespace-nowrap">
                              <div className="font-semibold text-slate-100">{req.leaveType} Leave</div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {req.payType === 'Loss of Pay' || (!req.payType && req.leaveType === 'Unpaid')
                                  ? 'Loss of Pay (Unpaid)'
                                  : req.payType === 'Partial'
                                    ? `${req.paidDays || 0}d Paid · ${req.unpaidDays || 0}d LOP`
                                    : 'Paid Leave'}
                              </div>
                            </td>

                            <td className="py-3.5 px-4 align-top whitespace-nowrap font-mono tabular-nums">
                              <div className="font-bold text-white">{req.days} Days</div>
                              {overviewScope === 'month' && monthDays !== req.days && (
                                <div className="text-[10px] text-cyan-300 mt-0.5">
                                  {monthDays}d in {MONTH_FULL_NAMES[selectedMonthIndex].slice(0, 3)}
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-4 align-top whitespace-nowrap font-mono text-slate-200 tabular-nums">
                              <div>{req.startDate} → {req.endDate}</div>
                              {req.reason && (
                                <div className="font-sans text-[11px] text-slate-400 truncate max-w-[210px] mt-0.5" title={req.reason}>
                                  {req.reason}
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-4 align-top whitespace-nowrap">
                              {statusBucket === 'Approved' ? (
                                <div>
                                  <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold">
                                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                                    <span>Approved</span>
                                  </span>
                                  {req.rejoinedDuty && (
                                    <span className="block text-[10px] text-cyan-300 mt-0.5 font-medium">
                                      Joined Duty: {req.actualResumptionDate || req.resumptionDate}
                                    </span>
                                  )}
                                  {!req.rejoinedDuty &&
                                    isAnnualVacationLeave(req) &&
                                    req.startDate <= todayLocalStr &&
                                    todayLocalStr <= req.endDate && (
                                      <span className="block text-[10px] text-amber-300 mt-0.5 font-medium">
                                        On Vacation (Status: On Leave)
                                      </span>
                                    )}
                                </div>
                              ) : statusBucket === 'Rejected' ? (
                                <span className="inline-flex items-center gap-1.5 text-rose-400 font-bold">
                                  <XCircle className="w-4 h-4 shrink-0" />
                                  <span>Rejected</span>
                                </span>
                              ) : statusBucket === 'Cancelled' ? (
                                <span className="inline-flex items-center gap-1.5 text-slate-400 font-bold">
                                  <Ban className="w-4 h-4 shrink-0" />
                                  <span>Cancelled</span>
                                </span>
                              ) : (
                                <div>
                                  <span className="inline-flex items-center gap-1.5 text-amber-300 font-bold">
                                    <Clock className="w-4 h-4 shrink-0" />
                                    <span>Pending</span>
                                  </span>
                                  <span className="block text-[10px] text-slate-400 mt-0.5">
                                    {req.status}
                                  </span>
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {isPending && canApproveOrDelete && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenReviewModal(req, defaultApproveAction)}
                                      className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                                      title="Approve / Forward Leave Request"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>Approve</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenReviewModal(req, 'Reject')}
                                      className="px-2.5 py-1.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/35 rounded-lg text-[11px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                                      title="Reject Leave Request"
                                    >
                                      <XCircle className="w-3.5 h-3.5" />
                                      <span>Reject</span>
                                    </button>
                                  </>
                                )}

                                {canApproveOrDelete &&
                                  req.status === 'Approved' &&
                                  isAnnualVacationLeave(req) &&
                                  !req.rejoinedDuty &&
                                  todayLocalStr >= req.startDate && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setLeaveToResume(req);
                                        setResumeDutyDate(todayLocalStr);
                                        setResumeDutyRemarks('');
                                      }}
                                      className="px-2.5 py-1.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 rounded-lg text-[11px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                                      title="Mark employee as Joined Back to Duty & restore Active status"
                                    >
                                      <UserCheck className="w-3.5 h-3.5" />
                                      <span>Joined Duty</span>
                                    </button>
                                  )}

                                {(req.status === 'Approved' || req.status === 'Rejected') && (
                                  <button
                                    type="button"
                                    onClick={() => setLeaveRequestToPrint(req)}
                                    className="p-1.5 bg-slate-800 hover:bg-slate-700 text-blue-300 border border-slate-700 rounded-lg transition cursor-pointer"
                                    title="Print Leave Slip"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                {(isGenuineSuperAdminUser(currentUser, currentRole) || currentRole === 'HR Admin') && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditModal(req)}
                                    className="p-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg transition cursor-pointer"
                                    title="Edit Leave Details"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => setSelectedRequestForAudit(req)}
                                  className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg transition cursor-pointer"
                                  title="Approval History"
                                >
                                  <History className="w-3.5 h-3.5" />
                                </button>

                                {canApproveOrDelete && (
                                  <button
                                    type="button"
                                    onClick={() => setLeaveToDelete(req)}
                                    className="px-2.5 py-1.5 bg-slate-800 hover:bg-rose-950/60 text-slate-300 hover:text-rose-300 border border-slate-700 hover:border-rose-500/40 rounded-lg text-[11px] font-semibold transition inline-flex items-center gap-1 cursor-pointer"
                                    title="Delete Leave Request"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile & Tablet Responsive Cards */}
                <div className="md:hidden divide-y divide-slate-800">
                  {filteredMonthlyRequests.map(req => {
                    const canonCat = resolveRequestCanonicalCategory(req, employees);
                    const overlapInfo = sameCategoryOverlaps.byRequestId[req.id];
                    const statusBucket = formatLeaveStatusLabel(req.status);
                    const isPending = statusBucket === 'Pending';
                    const defaultApproveAction: 'Forward' | 'SuperAdminApprove' =
                      isGenuineSuperAdminUser(currentUser, currentRole) && !canUserActOnRequest(req)
                        ? 'SuperAdminApprove'
                        : 'Forward';

                    return (
                      <div
                        key={req.id}
                        className={`p-4 space-y-3 text-xs ${
                          overlapInfo ? 'bg-amber-500/[0.08] border-l-4 border-amber-400' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-white text-sm">{req.employeeName}</div>
                            <div className="text-[11px] text-slate-400">
                              #{req.empNo || 'N/A'} · <span className="text-cyan-300">{canonCat}</span> · {req.department}
                            </div>
                          </div>
                          <span
                            className={`font-bold ${
                              statusBucket === 'Approved'
                                ? 'text-emerald-400'
                                : statusBucket === 'Rejected'
                                  ? 'text-rose-400'
                                  : statusBucket === 'Cancelled'
                                    ? 'text-slate-400'
                                    : 'text-amber-300'
                            }`}
                          >
                            {statusBucket}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
                          <div>
                            <span className="text-slate-500 block text-[10px]">Leave Type</span>
                            <span className="text-slate-200 font-semibold">{req.leaveType} Leave</span>
                          </div>
                          <div>
                            <span className="text-slate-500 block text-[10px]">Duration</span>
                            <span className="text-white font-mono font-bold">{req.days} Days</span>
                          </div>
                          <div className="col-span-2">
                            <span className="text-slate-500 block text-[10px]">Dates</span>
                            <span className="text-slate-200 font-mono">{req.startDate} → {req.endDate}</span>
                          </div>
                        </div>

                        {overlapInfo && (
                          <div className="text-[11px] text-amber-300 bg-amber-950/60 border border-amber-500/40 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>
                              Overlaps in {overlapInfo.category} with{' '}
                              <strong>{overlapInfo.partners.map(p => p.otherEmployeeName).join(', ')}</strong>
                            </span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          {isPending && canApproveOrDelete && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenReviewModal(req, defaultApproveAction)}
                                className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenReviewModal(req, 'Reject')}
                                className="px-3 py-1.5 bg-rose-500/15 text-rose-300 border border-rose-500/35 rounded-lg text-xs font-bold inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </>
                          )}
                          {canApproveOrDelete &&
                            req.status === 'Approved' &&
                            isAnnualVacationLeave(req) &&
                            !req.rejoinedDuty &&
                            todayLocalStr >= req.startDate && (
                              <button
                                type="button"
                                onClick={() => {
                                  setLeaveToResume(req);
                                  setResumeDutyDate(todayLocalStr);
                                  setResumeDutyRemarks('');
                                }}
                                className="px-3 py-1.5 bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 rounded-lg text-xs font-bold inline-flex items-center gap-1"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Joined Duty</span>
                              </button>
                            )}
                          {canApproveOrDelete && (
                            <button
                              type="button"
                              onClick={() => setLeaveToDelete(req)}
                              className="px-3 py-1.5 bg-slate-800 text-rose-300 border border-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedRequestForAudit(req)}
                            className="px-2.5 py-1.5 bg-slate-800 text-slate-300 rounded-lg text-xs"
                          >
                            History
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* FILTER & SEARCH TOOLBAR (FOR BALANCES AND SETTLEMENTS TABS ONLY) */}
      {(activeTab === 'balances' || activeTab === 'settlements') && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
          {activeTab === 'settlements' ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => setSettlementFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  settlementFilter === 'all' ? 'bg-emerald-600 text-white font-bold' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                All Settlements ({leaveSalarySettlements.length})
              </button>
              <button
                onClick={() => setSettlementFilter('current')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center space-x-1 ${
                  settlementFilter === 'current' ? 'bg-blue-600 text-white font-bold' : 'bg-slate-800 text-blue-300 hover:bg-slate-700'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Current Payouts ({leaveSalarySettlements.filter(s => !s.isHistoricalBackdated).length})</span>
              </button>
              <button
                onClick={() => setSettlementFilter('historical')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center space-x-1 ${
                  settlementFilter === 'historical' ? 'bg-amber-600 text-slate-950 font-bold' : 'bg-slate-800 text-amber-300 hover:bg-slate-700'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Previous History ({leaveSalarySettlements.filter(s => s.isHistoricalBackdated).length})</span>
              </button>
              <button
                onClick={() => setSettlementFilter('paid')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  settlementFilter === 'paid' ? 'bg-emerald-500 text-slate-950 font-bold' : 'bg-slate-800 text-emerald-400 hover:bg-slate-700'
                }`}
              >
                Settled / Paid ({leaveSalarySettlements.filter(s => s.status === 'Settled / Paid').length})
              </button>
              <button
                onClick={() => setSettlementFilter('pending')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  settlementFilter === 'pending' ? 'bg-amber-500 text-slate-950 font-bold' : 'bg-slate-800 text-amber-300 hover:bg-slate-700'
                }`}
              >
                Pending ({leaveSalarySettlements.filter(s => s.status === 'Approved / Pending Payment').length})
              </button>
            </div>
          ) : (
            <div className="text-xs font-bold text-slate-300">
              Employee Statutory Accrual Register (Art. 79)
            </div>
          )}

          <div className="flex items-center space-x-2 flex-1 max-w-xs ml-auto">
            <div className="relative w-full">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search employee, ID, reason..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENT 2: VISUAL CALENDAR & OVERLAP MATRIX */}
      {activeTab === 'calendar' && (
        <LeaveCalendarView
          leaveRequests={leaveRequests}
          employees={employees}
          departments={departments}
          holidays={holidays}
          onOpenReviewModal={handleOpenReviewModal}
          onOpenAuditModal={(req) => setSelectedRequestForAudit(req)}
          onModifyLeave={handleOpenEditModal}
          onApplyNewLeave={(empId) => {
            const targetEmp = employees.find(e => e.id === empId) || employees[0] || currentUser;
            const cat = getEmpTrackCategory(targetEmp.id);
            setNewLeave(prev => ({
              ...prev,
              employeeId: targetEmp.id,
              applicantCategory: cat
            }));
            setShowApplyModal(true);
          }}
          onPrintApprovedLeave={(req) => setLeaveRequestToPrint(req)}
          canUserActOnRequest={canUserActOnRequest}
          currentRole={currentRole}
        />
      )}

      {/* TAB CONTENT 2: ACCRUED LEAVE BALANCES (ARTICLE 79) */}
      {activeTab === 'balances' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xs font-bold text-white uppercase tracking-wider">
                  Employee Statutory Accrual Register (Article 79)
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Calculates continuous service from DOJ, accrued days, settled days deduction, taken deductions, and balance leave.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setSelectedEmpForSettlement(undefined);
                    setSelectedLeaveRequestForSettlement(undefined);
                    setEditingSettlement(null);
                    setDefaultToBackdatedModal(true);
                    setShowSettlementModal(true);
                  }}
                  className="px-3 py-1.5 bg-amber-950/40 hover:bg-amber-900/50 text-amber-300 border border-amber-500/40 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
                >
                  <History className="w-3.5 h-3.5 text-amber-400" />
                  <span>Record Earlier Settlement</span>
                </button>
                <button
                  onClick={() => {
                    setSelectedEmpForSettlement(undefined);
                    setSelectedLeaveRequestForSettlement(undefined);
                    setEditingSettlement(null);
                    setDefaultToBackdatedModal(false);
                    setShowSettlementModal(true);
                  }}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow shadow-emerald-600/20"
                >
                  <DollarSign className="w-3.5 h-3.5" />
                  <span>+ Settle Leave Salary</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">DOJ / Service</th>
                    <th className="py-3 px-4">Rate</th>
                    <th className="py-3 px-4 text-right">Total Accrued</th>
                    <th className="py-3 px-4 text-right">Settled Days</th>
                    <th className="py-3 px-4 text-right">Taken (Sys + Man)</th>
                    <th className="py-3 px-4 text-right font-bold text-amber-300">Balance Leave</th>
                    <th className="py-3 px-4 text-right">Encashment Liability</th>
                    <th className="py-3 px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredEmployees.map(emp => {
                    const calc = calculateAccruedLeave(emp);
                    const isWorker = getEmpTrackCategory(emp.id) === 'Worker';
                    const dailyRate = emp.basicSalary / 30;
                    const encashmentQAR = calc.leaveBalance * dailyRate;

                    return (
                      <tr key={emp.id} className="hover:bg-slate-800/50 transition">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-100">{emp.name}</div>
                          <div className="text-[10px] text-slate-500 font-mono">#{emp.empNo} • {emp.department}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                            isWorker ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30' : 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                          }`}>
                            {isWorker ? 'Worker' : 'Staff'}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-mono text-slate-300">{emp.doj}</div>
                          <div className="text-[10px] text-amber-400 font-medium">{calc.serviceYearsFormatted}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="text-[11px] font-semibold text-slate-300">{calc.annualEntitlement} d/yr</span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-200">
                          {calc.totalAccruedDays.toFixed(1)} d
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-emerald-400 font-semibold">
                          {(calc.settledDays || 0).toFixed(1)} d
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-400">
                          {((calc.systemTakenDays || 0) + (calc.manualTakenDays || 0)).toFixed(1)} d
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-amber-300 text-sm">
                          <span className={`px-2 py-0.5 rounded ${calc.leaveBalance > 0 ? 'bg-amber-500/10 border border-amber-500/30' : 'bg-slate-800 text-slate-400'}`}>
                            {calc.leaveBalance.toFixed(1)} d
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-400">
                          {canViewSalary(currentRole, currentUser) ? (
                            `QAR ${encashmentQAR.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                          ) : (
                            <span className="text-slate-500 font-mono text-xs flex items-center justify-end space-x-1" title="Salary Confidential">
                              <Lock className="w-3 h-3 text-slate-500" />
                              <span>••••••</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center space-x-1">
                            {canViewSalary(currentRole, currentUser) && (
                              <button
                                onClick={() => {
                                  setSelectedEmpForSettlement(emp.id);
                                  setSelectedLeaveRequestForSettlement(undefined);
                                  setEditingSettlement(null);
                                  setDefaultToBackdatedModal(false);
                                  setShowSettlementModal(true);
                                }}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-bold transition flex items-center space-x-1 shadow shadow-emerald-600/20"
                                title="Settle or encash leave salary for this employee"
                              >
                                <DollarSign className="w-3 h-3" />
                                <span>Settle</span>
                              </button>
                            )}

                            {/* View Settlement History & Vouchers (Previous & Current) */}
                            {canViewSalary(currentRole, currentUser) && calc.settledDays > 0 && (
                              <button
                                onClick={() => {
                                  const empSettlements = leaveSalarySettlements.filter(s => s.employeeId === emp.id);
                                  if (empSettlements.length > 0) {
                                    setVoucherToView(empSettlements[0]);
                                    setVoucherInitialTab('history');
                                  }
                                }}
                                className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-purple-300 border border-purple-500/30 rounded-lg text-[10px] font-bold transition flex items-center space-x-1"
                                title="View Leave Settlement History & Vouchers (Previous & Current)"
                              >
                                <History className="w-3 h-3 text-purple-400" />
                                <span>History</span>
                              </button>
                            )}

                            <button
                              onClick={() => {
                                setManualLeaveForm({
                                  employeeId: emp.id,
                                  mode: 'override',
                                  days: 5,
                                  exactDays: calc.manualTakenDays,
                                  reason: 'Correction of prior leave record / Opening balance adjustment'
                                });
                                setShowManualModal(true);
                              }}
                              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 rounded-lg text-[10px] font-bold transition"
                              title="Adjust manual taken balance"
                            >
                              Adjust
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENT 4: LEAVE SALARY SETTLEMENTS & ENCASHMENTS */}
      {activeTab === 'settlements' && !canViewSalary(currentRole, currentUser) && (
        <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-8 text-center space-y-3">
          <Lock className="w-8 h-8 text-amber-400 mx-auto" />
          <h3 className="text-base font-bold text-white">Confidential Financial Information</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Leave salary settlements and financial disbursements are strictly restricted to HR / HR Manager, General Manager, Super Admin, and Management.
          </p>
        </div>
      )}
      {activeTab === 'settlements' && canViewSalary(currentRole, currentUser) && (
        <div className="space-y-4">
          {/* STATS SUMMARY TILES */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
              <div>
                <span className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider block">Total Settlements</span>
                <span className="text-2xl font-black text-white font-mono mt-1 block">
                  {leaveSalarySettlements.length}
                </span>
                <span className="text-[10px] text-slate-500">Processed vouchers</span>
              </div>
              <div className="p-3 bg-blue-500/10 border border-blue-500/20 text-blue-400 rounded-xl">
                <FileText className="w-6 h-6" />
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
              <div>
                <span className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider block">Total Days Settled</span>
                <span className="text-2xl font-black text-amber-300 font-mono mt-1 block">
                  {leaveSalarySettlements.reduce((sum, s) => sum + (s.settledDays || 0), 0)} d
                </span>
                <span className="text-[10px] text-amber-400/70">Encashed leave days</span>
              </div>
              <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-400 rounded-xl">
                <Calendar className="w-6 h-6" />
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
              <div>
                <span className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider block">Total Disbursed (QAR)</span>
                <span className="text-2xl font-black text-emerald-400 font-mono mt-1 block">
                  QAR {leaveSalarySettlements.reduce((sum, s) => sum + (s.netPayableQAR || 0), 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                <span className="text-[10px] text-emerald-400/70">Net paid / payable</span>
              </div>
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                <DollarSign className="w-6 h-6" />
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
              <div>
                <span className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider block">Historical Records</span>
                <span className="text-2xl font-black text-purple-300 font-mono mt-1 block">
                  {leaveSalarySettlements.filter(s => s.isHistoricalBackdated).length}
                </span>
                <span className="text-[10px] text-purple-400/70">Earlier settled dates</span>
              </div>
              <div className="p-3 bg-purple-500/10 border border-purple-500/20 text-purple-400 rounded-xl">
                <History className="w-6 h-6" />
              </div>
            </div>
          </div>

          {/* TABLE CARD */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                  <DollarSign className="w-4 h-4 text-emerald-400" />
                  <span>Leave Salary Settlement Register (Qatar Labour Law Article 79)</span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Manage current vacation salary payouts, historical backdated settlements, and balance leave deductions.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => {
                    const filterTitle = settlementFilter === 'all' 
                      ? 'All Settlements' 
                      : settlementFilter === 'current'
                        ? 'Current Vacation Settlements'
                        : settlementFilter === 'historical'
                          ? 'Previous Historical Records'
                          : `${settlementFilter} Settlements`;
                    exportSettlementRegisterPdf(filteredSettlements, filterTitle, company);
                  }}
                  className="group px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-rose-300 border border-slate-700 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
                  title="Export filtered settlement register to PDF"
                >
                  <PdfDownloadIcon size={16} />
                  <span>Export Register (PDF)</span>
                </button>
                <button
                  onClick={() => {
                    setSelectedEmpForSettlement(undefined);
                    setSelectedLeaveRequestForSettlement(undefined);
                    setEditingSettlement(null);
                    setDefaultToBackdatedModal(true);
                    setShowSettlementModal(true);
                  }}
                  className="px-3 py-1.5 bg-amber-950/40 hover:bg-amber-900/50 text-amber-300 border border-amber-500/40 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
                >
                  <History className="w-3.5 h-3.5 text-amber-400" />
                  <span>Record Earlier Settlement</span>
                </button>
                <button
                  onClick={() => {
                    setSelectedEmpForSettlement(undefined);
                    setSelectedLeaveRequestForSettlement(undefined);
                    setEditingSettlement(null);
                    setDefaultToBackdatedModal(false);
                    setShowSettlementModal(true);
                  }}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow shadow-emerald-600/20"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Settle Leave Salary</span>
                </button>
              </div>
            </div>

            {filteredSettlements.length === 0 ? (
              <div className="p-12 text-center text-slate-500 space-y-3">
                <DollarSign className="w-10 h-10 mx-auto text-slate-600 opacity-50" />
                <p className="text-sm font-medium">No leave salary settlements found matching the criteria.</p>
                <button
                  onClick={() => {
                    setSelectedEmpForSettlement(undefined);
                    setSelectedLeaveRequestForSettlement(undefined);
                    setEditingSettlement(null);
                    setDefaultToBackdatedModal(false);
                    setShowSettlementModal(true);
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl shadow inline-flex items-center space-x-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create First Settlement</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Voucher / Date</th>
                      <th className="py-3 px-4">Employee</th>
                      <th className="py-3 px-4">Leave Period</th>
                      <th className="py-3 px-4 text-center">Settled Days</th>
                      <th className="py-3 px-4 text-center">Balance Leave After</th>
                      <th className="py-3 px-4 text-right">Daily Rate / Basis</th>
                      <th className="py-3 px-4 text-right">Net Payable (QAR)</th>
                      <th className="py-3 px-4">Payment Method / Ref</th>
                      <th className="py-3 px-4 text-center">Status</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredSettlements.map(st => (
                      <tr key={st.id} className="hover:bg-slate-800/50 transition">
                        <td className="py-3 px-4">
                          <button
                            onClick={() => setVoucherToView(st)}
                            className="font-mono font-bold text-amber-400 hover:text-amber-300 hover:underline block text-xs"
                          >
                            {st.voucherNumber}
                          </button>
                          <div className="text-[10px] text-slate-400 font-mono flex items-center space-x-1 mt-0.5">
                            <span>{st.settlementDate}</span>
                            {st.isHistoricalBackdated && (
                              <span className="bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[8px] font-bold px-1 rounded">
                                HISTORICAL
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-100">{st.employeeName}</div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            #{st.empNo} • {st.department}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          {st.leaveStartDate && st.leaveEndDate ? (
                            <div className="font-mono text-slate-300 text-[11px]">
                              {st.leaveStartDate} ➔ {st.leaveEndDate}
                            </div>
                          ) : (
                            <span className="text-slate-500 text-[10px]">Encashment / Direct</span>
                          )}
                          <div className="text-[10px] text-slate-500">{st.serviceYearsFormatted} service</div>
                        </td>

                        <td className="py-3 px-4 text-center">
                          <span className="inline-block bg-amber-500/10 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded font-mono font-bold text-xs">
                            {st.settledDays} days
                          </span>
                        </td>

                        <td className="py-3 px-4 text-center">
                          <span className={`inline-block px-2 py-0.5 rounded font-mono font-bold text-xs ${
                            st.balanceAfterSettlement > 0
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                              : st.balanceAfterSettlement === 0
                                ? 'bg-slate-800 text-slate-300'
                                : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                          }`}>
                            {st.balanceAfterSettlement} d remaining
                          </span>
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="font-mono font-bold text-slate-200">
                            QAR {st.dailyRate.toFixed(2)}/d
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {st.salaryBasis} (QAR {st.monthlySalaryAmount.toLocaleString()})
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right">
                          <span className="font-mono font-black text-amber-300 text-sm">
                            QAR {st.netPayableQAR.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                          {(st.ticketAllowanceQAR > 0 || st.deductionsQAR > 0) && (
                            <div className="text-[9px] text-slate-500">
                              {st.ticketAllowanceQAR > 0 && `+Ticket ${st.ticketAllowanceQAR} `}
                              {st.deductionsQAR > 0 && `-Ded ${st.deductionsQAR}`}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          <div className="text-[11px] font-medium text-slate-300">
                            {st.paymentMethod}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            {st.paymentReference || st.bankName || 'Direct'}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            st.status === 'Settled / Paid'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : st.status === 'Approved / Pending Payment'
                                ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                          }`}>
                            {st.status}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center space-x-1">
                            <button
                              onClick={() => {
                                setVoucherToView(st);
                                setVoucherInitialTab('voucher');
                              }}
                              className="p-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg transition"
                              title="View & Print Voucher (A4)"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                setVoucherToView(st);
                                setVoucherInitialTab('history');
                              }}
                              className="p-1.5 bg-slate-800 hover:bg-slate-700 text-purple-300 border border-slate-700 rounded-lg transition"
                              title="View Complete Settlement History (Previous & Current)"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={async () => {
                                await downloadVoucherPdf('leave-settlement-voucher-printable', st, company);
                              }}
                              className="group p-1.5 bg-slate-800 hover:bg-slate-700 text-rose-300 border border-slate-700 rounded-lg transition"
                              title="Download Voucher PDF directly"
                            >
                              <PdfDownloadIcon size={16} />
                            </button>
                            <button
                              onClick={() => {
                                setEditingSettlement(st);
                                setSelectedEmpForSettlement(st.employeeId);
                                setShowSettlementModal(true);
                              }}
                              className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg transition"
                              title="Edit Settlement"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setSettlementToDelete(st)}
                              className="p-1.5 bg-slate-800 hover:bg-rose-950/50 text-slate-400 hover:text-rose-400 border border-slate-700 hover:border-rose-500/30 rounded-lg transition"
                              title="Delete Settlement Record"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: WORKFLOW REVIEW & FORWARDING MODAL */}
      {selectedRequestForReview && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-amber-400">
                <ShieldCheck className="w-5 h-5" />
                <h3 className="font-bold text-slate-100 text-sm uppercase tracking-wider">
                  Workflow Review & Sign-Off Authorization
                </h3>
              </div>
              <button 
                type="button" 
                onClick={() => setSelectedRequestForReview(null)}
                className="text-slate-400 hover:text-white text-xs font-mono font-bold"
              >
                ✕
              </button>
            </div>

            {/* Applicant Summary */}
            <div className="bg-slate-950 border border-slate-800 p-4 rounded-xl space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <div>
                  <span className="font-bold text-sm text-slate-100">{selectedRequestForReview.employeeName}</span>
                  <span className="text-slate-400 block text-[11px]">
                    {selectedRequestForReview.designation} • {selectedRequestForReview.department}
                  </span>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                  selectedRequestForReview.applicantCategory === 'Worker' 
                    ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30' 
                    : 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                }`}>
                  {selectedRequestForReview.applicantCategory === 'Worker' ? 'Worker Track (4-Tier)' : 'Staff Track (3-Tier)'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-slate-800">
                <div>
                  <span className="text-slate-500 block">Requested Leave:</span>
                  <span className="font-bold text-amber-300">{selectedRequestForReview.days} Days ({selectedRequestForReview.leaveType})</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Dates:</span>
                  <span className="font-mono text-slate-200">{selectedRequestForReview.startDate} to {selectedRequestForReview.endDate}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Payment Classification:</span>
                  <span className="font-bold">
                    {selectedRequestForReview.payType === 'Loss of Pay' || (!selectedRequestForReview.payType && selectedRequestForReview.leaveType === 'Unpaid') ? (
                      <span className="text-rose-400">Loss of Pay (LOP)</span>
                    ) : selectedRequestForReview.payType === 'Partial' ? (
                      <span className="text-amber-400">{selectedRequestForReview.paidDays || 0}d Paid / {selectedRequestForReview.unpaidDays || 0}d LOP</span>
                    ) : (
                      <span className="text-emerald-400">Paid Leave</span>
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Accrued Balance Impact:</span>
                  <span className="font-bold">
                    {selectedRequestForReview.payType === 'Loss of Pay' || (!selectedRequestForReview.payType && selectedRequestForReview.leaveType === 'Unpaid') ? (
                      <span className="text-slate-300">0 days deducted (Preserved)</span>
                    ) : selectedRequestForReview.payType === 'Partial' ? (
                      <span className="text-amber-400">-{selectedRequestForReview.paidDays || 0} days deducted</span>
                    ) : (
                      <span className="text-emerald-400">-{selectedRequestForReview.paidDays !== undefined ? selectedRequestForReview.paidDays : selectedRequestForReview.days} days deducted</span>
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Current Stage:</span>
                  <span className="font-bold text-slate-100">{selectedRequestForReview.status}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Next Escalation:</span>
                  <span className="font-bold text-emerald-400">
                    {reviewAction === 'Reject' ? 'Application Rejected' : getActionLabel(selectedRequestForReview).nextStage}
                  </span>
                </div>
              </div>
            </div>

            {/* Auto-selected Approver from Employee Directory */}
            {(() => {
              const approvers = getLeaveWorkflowApprovers(
                employees,
                selectedRequestForReview.project,
                selectedRequestForReview.department
              );
              let activeApprover = approvers.generalManager;
              let stageRole = 'General Manager';

              if (selectedRequestForReview.status === 'Pending Project Engineer') {
                activeApprover = approvers.projectEngineer;
                stageRole = 'Project Engineer';
              } else if (selectedRequestForReview.status === 'Pending Project Manager' || selectedRequestForReview.status === 'Pending Manager') {
                activeApprover = approvers.projectManager;
                stageRole = 'Project Manager';
              } else if (selectedRequestForReview.status === 'Pending HR') {
                activeApprover = approvers.hrManager;
                stageRole = 'HR Manager';
              }

              return (
                <div className="bg-slate-950 border border-slate-800 p-3 rounded-xl flex items-center justify-between text-xs">
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">
                      Auto-Selected Approver (Employee Directory)
                    </span>
                    <span className="font-bold text-slate-100 text-xs">
                      {activeApprover.name}
                    </span>
                    <span className="text-slate-400 text-[11px] block">
                      {activeApprover.designation} ({stageRole}) • Emp #{activeApprover.empNo || 'N/A'}
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-emerald-400 border border-slate-700 text-[10px] font-bold">
                    Directory Linked
                  </span>
                </div>
              );
            })()}

            {/* Approver Action Selector */}
            <div className="space-y-2 text-xs">
              <label className="block text-slate-400 font-medium">Review Action</label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setReviewAction('Forward')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition flex items-center justify-center space-x-1 ${
                    reviewAction === 'Forward' 
                      ? 'bg-amber-500 text-slate-950 border-amber-400 shadow' 
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Approve & Forward</span>
                </button>

                <button
                  type="button"
                  onClick={() => setReviewAction('Reject')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition flex items-center justify-center space-x-1 ${
                    reviewAction === 'Reject' 
                      ? 'bg-red-600 text-white border-red-500 shadow' 
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Reject</span>
                </button>

                {currentRole === 'Super Admin' && (
                  <button
                    type="button"
                    onClick={() => setReviewAction('SuperAdminApprove')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition flex items-center justify-center space-x-1 ${
                      reviewAction === 'SuperAdminApprove' 
                        ? 'bg-purple-600 text-white border-purple-500 shadow' 
                        : 'bg-slate-800 text-purple-300 border-purple-500/30 hover:bg-slate-700'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Fast-Track</span>
                  </button>
                )}
              </div>
            </div>

            {/* Approver Comments */}
            <div className="space-y-1 text-xs">
              <label className="block text-slate-400 font-medium">Reviewer Remarks / Site & Statutory Notes</label>
              <textarea
                rows={3}
                value={reviewComments}
                onChange={e => setReviewComments(e.target.value)}
                placeholder="Enter handover details, coverage confirmation, or verification notes..."
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
              />
            </div>

            {/* Modal Buttons */}
            <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setSelectedRequestForReview(null)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteReview}
                className={`px-5 py-2 rounded-xl text-xs font-bold shadow flex items-center space-x-1.5 ${
                  reviewAction === 'Reject' 
                    ? 'bg-red-600 hover:bg-red-500 text-white' 
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                }`}
              >
                <Check className="w-4 h-4" />
                <span>Confirm & Sign-Off</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: FULL AUDIT TRAIL MODAL */}
      {selectedRequestForAudit && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-amber-400">
                <History className="w-5 h-5" />
                <h3 className="font-bold text-slate-100 text-sm uppercase tracking-wider">
                  Chronological Workflow Audit Trail
                </h3>
              </div>
              <button 
                type="button" 
                onClick={() => setSelectedRequestForAudit(null)}
                className="text-slate-400 hover:text-white text-xs font-mono font-bold"
              >
                ✕
              </button>
            </div>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs">
              <div className="font-bold text-slate-100">{selectedRequestForAudit.employeeName}</div>
              <div className="text-slate-400 text-[11px]">
                {selectedRequestForAudit.leaveType} Leave ({selectedRequestForAudit.days} Days) • {selectedRequestForAudit.startDate} to {selectedRequestForAudit.endDate}
              </div>
            </div>

            {/* Audit Log Timeline */}
            <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {(selectedRequestForAudit.approvalHistory || [
                {
                  stage: 'Application Submission',
                  action: 'Submitted',
                  role: 'Applicant',
                  approverName: selectedRequestForAudit.employeeName,
                  date: selectedRequestForAudit.appliedOn,
                  comments: selectedRequestForAudit.reason
                }
              ]).map((log, index) => (
                <div key={index} className="flex items-start space-x-3 text-xs">
                  <div className="mt-1">
                    {log.action === 'Approved' ? (
                      <span className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/30">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    ) : log.action === 'Rejected' ? (
                      <span className="w-6 h-6 rounded-full bg-red-500/20 text-red-400 flex items-center justify-center border border-red-500/30">
                        <XCircle className="w-3.5 h-3.5" />
                      </span>
                    ) : (
                      <span className="w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center border border-amber-500/30">
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>

                  <div className="flex-1 bg-slate-950/80 p-3 rounded-xl border border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-200">{log.stage}</span>
                      <span className="font-mono text-[10px] text-slate-500">{log.date}</span>
                    </div>
                    <div className="text-[11px] text-amber-400 font-medium mt-0.5">
                      By: {log.approverName} ({log.role})
                    </div>
                    {log.comments && (
                      <p className="text-slate-300 text-[11px] mt-1 bg-slate-900/80 p-2 rounded border border-slate-800/80">
                        "{log.comments}"
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setSelectedRequestForAudit(null)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl text-xs font-bold"
              >
                Close Audit View
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: APPLY FOR LEAVE MODAL */}
      {showApplyModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleApplySubmit} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2 border-b border-slate-800 pb-3">
              <Calendar className="w-4 h-4 text-amber-400" />
              <span>Submit Leave Application & Dispatch Workflow</span>
            </h2>

            {applyLeaveError && (
              <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-200 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{applyLeaveError}</span>
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Select Employee</label>
                <select
                  value={newLeave.employeeId || ''}
                  onChange={e => {
                    const empId = e.target.value;
                    const cat = getEmpTrackCategory(empId);
                    setNewLeave({
                      ...newLeave,
                      employeeId: empId,
                      applicantCategory: cat
                    });
                  }}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                >
                  {employees.map(emp => (
                    <option key={emp.id} value={emp.id}>{emp.name} ({emp.empNo}) - {emp.designation}</option>
                  ))}
                </select>
              </div>

              {/* Dynamic Workflow Clearance Chain */}
              <div className="bg-slate-950 border border-slate-800 p-3.5 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-slate-300 text-[11px] font-bold">Configured Approval Chain:</span>
                  </div>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    applyIsWorker 
                      ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30' 
                      : 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                  }`}>
                    {applyIsWorker ? 'Worker Track (4-Tier)' : 'Staff Track (3-Tier)'}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {activeLeaveStages.map((st, idx) => (
                    <div key={st.key} className="flex items-center justify-between bg-slate-900/90 border border-slate-800/80 px-2.5 py-1.5 rounded-lg text-[11px]">
                      <div className="flex items-center space-x-2">
                        <span className="w-4 h-4 rounded-full bg-slate-800 text-slate-300 flex items-center justify-center text-[9px] font-mono font-bold">
                          {idx + 1}
                        </span>
                        <span className="text-slate-400 font-medium">{st.role}:</span>
                      </div>
                      {st.approver ? (
                        <div className="flex items-center space-x-1.5">
                          <span className="text-slate-100 font-semibold">{st.approver.name}</span>
                          <span className="text-slate-400 font-mono text-[10px]">(#{st.approver.empNo})</span>
                          {st.approver.email ? (
                            <span className="text-[10px] text-emerald-400/90 font-mono bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                              {st.approver.email}
                            </span>
                          ) : (
                            <span className="text-[10px] text-amber-400 font-bold bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/30">
                              No email
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[10px] font-bold text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/30 flex items-center space-x-1">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Not Assigned</span>
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {hasUnassignedLeaveApprover && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-[11px] flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                    <span>
                      Approver not assigned - configure in <strong>Approval Workflow Settings</strong> for ({unassignedLeaveStages.map(s => s.role).join(', ')}).
                    </span>
                  </div>
                )}
              </div>

              {/* Employee Accrued Leave Balance Indicator */}
              <div className="bg-amber-950/20 border border-amber-500/30 p-3 rounded-xl flex items-center justify-between text-xs">
                <div>
                  <span className="text-amber-400 font-semibold block">{selectedApplyEmp.name}</span>
                  <span className="text-slate-400 text-[11px]">Service: {selectedApplyLeaveCalc.serviceYearsFormatted} • Entitlement: {selectedApplyLeaveCalc.annualEntitlement} d/yr</span>
                </div>
                <div className="text-right">
                  <span className="text-slate-300 text-[10px] block uppercase font-bold">Accrued Balance</span>
                  <span className="text-base font-bold text-amber-300 font-mono">{selectedApplyLeaveCalc.leaveBalance.toFixed(1)} Days</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Leave Type</label>
                  <select
                    value={newLeave.leaveType || ''}
                    onChange={e => {
                      const lt = e.target.value as any;
                      setNewLeave(prev => ({
                        ...prev,
                        leaveType: lt,
                        payType: lt === 'Unpaid' ? 'Loss of Pay' : (prev.payType === 'Loss of Pay' && lt === 'Annual' ? 'Paid Leave' : prev.payType),
                        paidDays: lt === 'Unpaid' ? 0 : prev.days,
                        unpaidDays: lt === 'Unpaid' ? prev.days : 0
                      }));
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  >
                    <option value="Annual">Annual Paid Leave (Articles 79-81)</option>
                    <option value="Sick">Sick Leave (Article 82)</option>
                    <option value="Hajj">Hajj Leave (Unpaid max 20 days)</option>
                    <option value="Maternity">Maternity Leave</option>
                    <option value="Bereavement">Bereavement Leave</option>
                    <option value="Unpaid">Unpaid Leave</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-slate-400 font-medium">Total Days</label>
                    <span className="text-[10px] text-emerald-400 font-semibold bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                      Auto-Calculated
                    </span>
                  </div>
                  <input
                    type="number"
                    min="1"
                    value={newLeave.days ?? 0}
                    onChange={e => {
                      const newDays = parseInt(e.target.value) || 1;
                      setNewLeave(prev => ({
                        ...prev,
                        days: newDays,
                        paidDays: prev.payType === 'Paid Leave' ? newDays : (prev.payType === 'Partial' ? Math.min(newDays, prev.paidDays) : 0),
                        unpaidDays: prev.payType === 'Loss of Pay' ? newDays : (prev.payType === 'Partial' ? Math.max(0, newDays - Math.min(newDays, prev.paidDays)) : 0)
                      }));
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono font-bold focus:outline-none focus:border-amber-400"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Start Date</label>
                  <input
                    type="date"
                    value={newLeave.startDate || ''}
                    onChange={e => {
                      const newStart = e.target.value;
                      const calculated = calcDurationDays(newStart, newLeave.endDate || newStart);
                      setApplyLeaveError(null);
                      setNewLeave(prev => ({
                        ...prev,
                        startDate: newStart,
                        days: calculated,
                        paidDays: prev.payType === 'Paid Leave' ? calculated : (prev.payType === 'Partial' ? Math.min(calculated, prev.paidDays) : 0),
                        unpaidDays: prev.payType === 'Loss of Pay' ? calculated : (prev.payType === 'Partial' ? Math.max(0, calculated - Math.min(calculated, prev.paidDays)) : 0)
                      }));
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-amber-400"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">End Date</label>
                  <input
                    type="date"
                    value={newLeave.endDate || ''}
                    onChange={e => {
                      const newEnd = e.target.value;
                      const calculated = calcDurationDays(newLeave.startDate || newEnd, newEnd);
                      setApplyLeaveError(null);
                      setNewLeave(prev => ({
                        ...prev,
                        endDate: newEnd,
                        days: calculated,
                        paidDays: prev.payType === 'Paid Leave' ? calculated : (prev.payType === 'Partial' ? Math.min(calculated, prev.paidDays) : 0),
                        unpaidDays: prev.payType === 'Loss of Pay' ? calculated : (prev.payType === 'Partial' ? Math.max(0, calculated - Math.min(calculated, prev.paidDays)) : 0)
                      }));
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-amber-400"
                    required
                  />
                </div>
              </div>
              {newLeave.startDate && newLeave.endDate && (diffDaysISO(newLeave.startDate, newLeave.endDate) ?? -1) >= 0 && (
                <div className="text-[11px] text-slate-400 bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-1.5 flex items-center justify-between">
                  <span>Calendar Span: <strong className="text-slate-200 font-mono">{newLeave.days} d</strong></span>
                  <span>Net Qatar Working Days (Excl. Fri &amp; Holidays): <strong className="text-cyan-300 font-mono">{countWorkingDaysExcludingFriAndHolidays(newLeave.startDate, newLeave.endDate)} d</strong></span>
                </div>
              )}

              {/* PAYMENT & BALANCE DEDUCTION SELECTOR */}
              <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-slate-200 font-semibold text-xs flex items-center space-x-1.5">
                    <DollarSign className="w-3.5 h-3.5 text-amber-400" />
                    <span>Payment Option & Accrual Balance Impact</span>
                  </label>
                  <span className="text-[10px] text-amber-400/90 font-mono bg-amber-400/10 px-2 py-0.5 rounded border border-amber-400/20">
                    Only Paid Leave Deducted from Balance
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewLeave(prev => ({
                      ...prev,
                      payType: 'Paid Leave',
                      paidDays: prev.days,
                      unpaidDays: 0
                    }))}
                    className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition flex flex-col items-center justify-center text-center space-y-1 ${
                      newLeave.payType === 'Paid Leave'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/60 shadow-sm'
                        : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:bg-slate-800 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center space-x-1.5">
                      <span className={`w-2 h-2 rounded-full ${newLeave.payType === 'Paid Leave' ? 'bg-emerald-400 ring-2 ring-emerald-400/30' : 'bg-slate-500'}`}></span>
                      <span>Paid Leave</span>
                    </div>
                    <span className="text-[9px] font-medium text-emerald-400/90">Deducts Accrued Balance</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewLeave(prev => ({
                      ...prev,
                      payType: 'Loss of Pay',
                      paidDays: 0,
                      unpaidDays: prev.days
                    }))}
                    className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition flex flex-col items-center justify-center text-center space-y-1 ${
                      newLeave.payType === 'Loss of Pay'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/60 shadow-sm'
                        : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:bg-slate-800 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center space-x-1.5">
                      <span className={`w-2 h-2 rounded-full ${newLeave.payType === 'Loss of Pay' ? 'bg-rose-400 ring-2 ring-rose-400/30' : 'bg-slate-500'}`}></span>
                      <span>Loss of Pay (LOP)</span>
                    </div>
                    <span className="text-[9px] font-medium text-rose-400/90">No Balance Deduction</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const defaultPaid = Math.min(newLeave.days, Math.max(0, Math.floor(selectedApplyLeaveCalc.leaveBalance)));
                      setNewLeave(prev => ({
                        ...prev,
                        payType: 'Partial',
                        paidDays: defaultPaid,
                        unpaidDays: Math.max(0, prev.days - defaultPaid)
                      }));
                    }}
                    className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition flex flex-col items-center justify-center text-center space-y-1 ${
                      newLeave.payType === 'Partial'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/60 shadow-sm'
                        : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:bg-slate-800 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center space-x-1.5">
                      <span className={`w-2 h-2 rounded-full ${newLeave.payType === 'Partial' ? 'bg-amber-400 ring-2 ring-amber-400/30' : 'bg-slate-500'}`}></span>
                      <span>Split / Partial</span>
                    </div>
                    <span className="text-[9px] font-medium text-amber-400/90">Custom Paid + LOP</span>
                  </button>
                </div>

                {/* Partial / Split Day Customization */}
                {newLeave.payType === 'Partial' && (
                  <div className="grid grid-cols-2 gap-2 p-2.5 bg-slate-900 rounded-xl border border-slate-800">
                    <div>
                      <label className="block text-emerald-400 text-[10px] font-bold mb-1">
                        Paid Days (Deducted from Balance)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={newLeave.days}
                        step="0.5"
                        value={newLeave.paidDays ?? 0}
                        onChange={e => {
                          const p = Math.max(0, Math.min(newLeave.days, parseFloat(e.target.value) || 0));
                          setNewLeave(prev => ({
                            ...prev,
                            paidDays: p,
                            unpaidDays: Math.max(0, prev.days - p)
                          }));
                        }}
                        className="w-full bg-slate-800 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-emerald-300 font-mono font-bold text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-rose-400 text-[10px] font-bold mb-1">
                        Loss of Pay Days (No Balance Deduction)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={newLeave.days}
                        step="0.5"
                        value={newLeave.unpaidDays ?? 0}
                        onChange={e => {
                          const u = Math.max(0, Math.min(newLeave.days, parseFloat(e.target.value) || 0));
                          setNewLeave(prev => ({
                            ...prev,
                            unpaidDays: u,
                            paidDays: Math.max(0, prev.days - u)
                          }));
                        }}
                        className="w-full bg-slate-800 border border-rose-500/40 rounded-lg px-2.5 py-1.5 text-rose-300 font-mono font-bold text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* Realtime Balance Impact Banner */}
                <div className={`p-2.5 rounded-xl text-[11px] flex items-center justify-between border ${
                  newLeave.payType === 'Paid Leave' 
                    ? 'bg-emerald-950/30 text-emerald-300 border-emerald-500/30' 
                    : newLeave.payType === 'Loss of Pay'
                    ? 'bg-slate-900 text-slate-300 border-slate-800'
                    : 'bg-amber-950/30 text-amber-300 border-amber-500/30'
                }`}>
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className={`w-4 h-4 shrink-0 ${newLeave.payType === 'Paid Leave' ? 'text-emerald-400' : newLeave.payType === 'Loss of Pay' ? 'text-rose-400' : 'text-amber-400'}`} />
                    <div>
                      {newLeave.payType === 'Paid Leave' && (
                        <span>
                          <strong>Paid Leave selected:</strong> Full <span className="font-mono text-emerald-400 font-bold">{newLeave.days} days</span> will be deducted from {selectedApplyEmp.name}'s Accrued Balance ({selectedApplyLeaveCalc.leaveBalance.toFixed(1)} d).
                        </span>
                      )}
                      {newLeave.payType === 'Loss of Pay' && (
                        <span>
                          <strong>Loss of Pay (LOP) selected:</strong> <span className="font-mono text-rose-400 font-bold">0 days</span> deducted from Accrued Balance. Preserves employee's entire {selectedApplyLeaveCalc.leaveBalance.toFixed(1)} d accrued balance.
                        </span>
                      )}
                      {newLeave.payType === 'Partial' && (
                        <span>
                          <strong>Split configuration:</strong> Only <span className="font-mono text-emerald-400 font-bold">{newLeave.paidDays} d</span> will be deducted from balance. Remaining <span className="font-mono text-rose-400 font-bold">{newLeave.unpaidDays} d</span> are Loss of Pay (unpaid).
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="font-mono text-[10px] text-right shrink-0 pl-2">
                    <span className="text-slate-400 block">Est. Balance After:</span>
                    <span className="font-bold text-amber-300 text-xs">
                      {Math.max(
                        0,
                        selectedApplyLeaveCalc.leaveBalance - (newLeave.payType === 'Paid Leave' ? newLeave.days : (newLeave.payType === 'Partial' ? newLeave.paidDays : 0))
                      ).toFixed(1)} d
                    </span>
                  </div>
                </div>

                {newLeave.payType === 'Paid Leave' && newLeave.days > selectedApplyLeaveCalc.leaveBalance && (
                  <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                    <span>
                      Notice: Requested days ({newLeave.days} d) exceed available accrued balance ({selectedApplyLeaveCalc.leaveBalance.toFixed(1)} d). You can switch to <strong>Loss of Pay</strong> or <strong>Split / Partial</strong> to cover the excess.
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Handover Colleague / Backup</label>
                  <input
                    type="text"
                    value={newLeave.handoverTo || ''}
                    onChange={e => setNewLeave({ ...newLeave, handoverTo: e.target.value })}
                    placeholder="e.g. Prem Prasad (Driver backup)"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Vacation Contact Phone</label>
                  <input
                    type="text"
                    value={newLeave.contactNumberWhileOnLeave || ''}
                    onChange={e => setNewLeave({ ...newLeave, contactNumberWhileOnLeave: e.target.value })}
                    placeholder="e.g. +91 98401 23812"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Reason for Leave & Travel Destination</label>
                <textarea
                  value={newLeave.reason || ''}
                  onChange={e => setNewLeave({ ...newLeave, reason: e.target.value })}
                  rows={2}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  required
                />
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowApplyModal(false)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={hasUnassignedLeaveApprover}
                title={hasUnassignedLeaveApprover ? "Approver not assigned - configure in Approval Workflow Settings" : "Submit & Dispatch Application"}
                className={`font-bold px-5 py-2 rounded-xl text-xs shadow transition ${
                  hasUnassignedLeaveApprover
                    ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                }`}
              >
                Submit & Dispatch Application
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 4: RECORD & CORRECT TAKEN LEAVE */}
      {showManualModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form 
            onSubmit={handleManualLeaveSubmit}
            className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-amber-400">
                <SlidersHorizontal className="w-5 h-5" />
                <h3 className="font-bold text-slate-100 text-sm uppercase tracking-wider">Correct or Record Manual Taken Leave</h3>
              </div>
              <button 
                type="button" 
                onClick={() => setShowManualModal(false)}
                className="text-slate-400 hover:text-white text-xs font-mono font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Select Employee</label>
                <select
                  value={manualLeaveForm.employeeId || ''}
                  onChange={e => {
                    const emp = employees.find(x => x.id === e.target.value);
                    const calc = emp ? calculateAccruedLeave(emp) : null;
                    setManualLeaveForm({ 
                      ...manualLeaveForm, 
                      employeeId: e.target.value,
                      exactDays: calc ? calc.manualTakenDays : 0
                    });
                  }}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                >
                  {employees.map(emp => (
                    <option key={emp.id} value={emp.id}>{emp.name} ({emp.empNo}) - {emp.department}</option>
                  ))}
                </select>
              </div>

              {/* Mode Selector */}
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Correction Method</label>
                <div className="grid grid-cols-2 gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      const emp = employees.find(x => x.id === manualLeaveForm.employeeId);
                      const calc = emp ? calculateAccruedLeave(emp) : null;
                      setManualLeaveForm({
                        ...manualLeaveForm,
                        mode: 'override',
                        exactDays: calc ? calc.manualTakenDays : 0
                      });
                    }}
                    className={`py-1.5 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center space-x-1 ${
                      manualLeaveForm.mode === 'override' 
                        ? 'bg-amber-500 text-slate-950 shadow' 
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Set Exact Manual Total</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setManualLeaveForm({
                        ...manualLeaveForm,
                        mode: 'add'
                      });
                    }}
                    className={`py-1.5 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center space-x-1 ${
                      manualLeaveForm.mode === 'add' 
                        ? 'bg-amber-500 text-slate-950 shadow' 
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add / Deduct Days (+ / -)</span>
                  </button>
                </div>
              </div>

              {/* Input according to Mode */}
              {manualLeaveForm.mode === 'override' ? (
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Exact Total Manual Taken Leave Days</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={manualLeaveForm.exactDays ?? 0}
                    onChange={e => setManualLeaveForm({ ...manualLeaveForm, exactDays: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-sm focus:outline-none"
                    required
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Taken Leave Days Delta (+ to add, - to restore)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={manualLeaveForm.days ?? 0}
                    onChange={e => setManualLeaveForm({ ...manualLeaveForm, days: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-sm focus:outline-none"
                    required
                  />
                </div>
              )}

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Audit Trail Reason / Correction Reference</label>
                <textarea
                  value={manualLeaveForm.reason || ''}
                  onChange={e => setManualLeaveForm({ ...manualLeaveForm, reason: e.target.value })}
                  rows={2}
                  placeholder="e.g. Corrected data entry error from hardcopy register"
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  required
                />
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-5 py-2 rounded-xl text-xs shadow flex items-center space-x-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Save Correction & Apply</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MANAGE / MODIFY LEAVE APPLICATION MODAL */}
      {selectedRequestForEdit && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-6 space-y-5 shadow-2xl my-8">
            
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-400">
                  <Edit3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-100 flex items-center space-x-2">
                    <span>Manage / Modify Leave Application</span>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                      selectedRequestForEdit.status === 'Approved' ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' :
                      selectedRequestForEdit.status === 'Rejected' ? 'bg-red-500/10 text-red-300 border-red-500/30' :
                      selectedRequestForEdit.status === 'Cancelled' ? 'bg-slate-800 text-slate-400 border-slate-700' :
                      'bg-amber-500/10 text-amber-300 border-amber-500/30'
                    }`}>
                      {selectedRequestForEdit.status}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Application ID: <span className="font-mono text-amber-400">{selectedRequestForEdit.id}</span> • Employee: <span className="font-semibold text-slate-200">{selectedRequestForEdit.employeeName} ({selectedRequestForEdit.empNo || 'N/A'})</span>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedRequestForEdit(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
              {editLeaveError && (
                <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-200 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{editLeaveError}</span>
                </div>
              )}
              
              {/* Employee & Category */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Employee</label>
                  <select
                    value={editLeaveForm.employeeId || ''}
                    onChange={e => {
                      const empId = e.target.value;
                      const cat = getEmpTrackCategory(empId);
                      setEditLeaveForm({
                        ...editLeaveForm,
                        employeeId: empId,
                        applicantCategory: cat
                      });
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                    required
                  >
                    {employees.map(emp => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.empNo || emp.id}) - {emp.department || 'General'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Approval Track (Category)</label>
                  <select
                    value={editLeaveForm.applicantCategory || ''}
                    onChange={e => setEditLeaveForm({ ...editLeaveForm, applicantCategory: e.target.value as 'Worker' | 'Staff' })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none font-semibold"
                  >
                    <option value="Worker">Worker Track (Project Engineer → Project Manager)</option>
                    <option value="Staff">Staff Track (Project Manager → HR Manager → GM)</option>
                  </select>
                </div>
              </div>

              {/* Leave Type & Status Override */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Leave Type</label>
                  <select
                    value={editLeaveForm.leaveType || ''}
                    onChange={e => setEditLeaveForm({ ...editLeaveForm, leaveType: e.target.value as any })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none font-semibold"
                    required
                  >
                    <option value="Annual">Annual Leave (Qatar Art. 79)</option>
                    <option value="Sick">Sick Leave (Art. 82 - 2 wks full / 4 wks half)</option>
                    <option value="Hajj">Hajj Pilgrimage (Art. 83 - 20 days max)</option>
                    <option value="Maternity">Maternity Leave (Art. 96 - 50 days)</option>
                    <option value="Paternity">Paternity Leave (3 days standard)</option>
                    <option value="Bereavement">Bereavement / Compassionate (3 days)</option>
                    <option value="Emergency">Emergency Leave</option>
                    <option value="Unpaid">Unpaid Leave</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Current Status / Workflow Override</label>
                  <select
                    value={editLeaveForm.status || ''}
                    onChange={e => setEditLeaveForm({ ...editLeaveForm, status: e.target.value as any })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-amber-300 font-bold focus:outline-none"
                    required
                  >
                    <option value="Pending Project Engineer">Pending Project Engineer</option>
                    <option value="Pending Project Manager">Pending Project Manager</option>
                    <option value="Pending HR Manager">Pending HR Manager</option>
                    <option value="Pending GM">Pending General Manager</option>
                    <option value="Approved">Approved (Final)</option>
                    <option value="Rejected">Rejected</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              {/* Dates & Duration Calculation */}
              <div className="grid grid-cols-3 gap-3 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Start Date</label>
                  <input
                    type="date"
                    value={editLeaveForm.startDate || ''}
                    onChange={e => {
                      const newStart = e.target.value;
                      const calculated = calcDurationDays(newStart, editLeaveForm.endDate || newStart);
                      setEditLeaveForm(prev => ({
                        ...prev,
                        startDate: newStart,
                        days: calculated,
                        paidDays: prev.payType === 'Paid Leave' ? calculated : (prev.payType === 'Partial' ? Math.min(calculated, prev.paidDays) : 0),
                        unpaidDays: prev.payType === 'Loss of Pay' ? calculated : (prev.payType === 'Partial' ? Math.max(0, calculated - Math.min(calculated, prev.paidDays)) : 0)
                      }));
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">End Date</label>
                  <input
                    type="date"
                    value={editLeaveForm.endDate || ''}
                    onChange={e => {
                      const newEnd = e.target.value;
                      const calculated = calcDurationDays(editLeaveForm.startDate || newEnd, newEnd);
                      setEditLeaveForm(prev => ({
                        ...prev,
                        endDate: newEnd,
                        days: calculated,
                        paidDays: prev.payType === 'Paid Leave' ? calculated : (prev.payType === 'Partial' ? Math.min(calculated, prev.paidDays) : 0),
                        unpaidDays: prev.payType === 'Loss of Pay' ? calculated : (prev.payType === 'Partial' ? Math.max(0, calculated - Math.min(calculated, prev.paidDays)) : 0)
                      }));
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Total Days</label>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={editLeaveForm.days ?? 0}
                    onChange={e => {
                      const newDays = parseFloat(e.target.value) || 1;
                      setEditLeaveForm(prev => ({
                        ...prev,
                        days: newDays,
                        paidDays: prev.payType === 'Paid Leave' ? newDays : (prev.payType === 'Partial' ? Math.min(newDays, prev.paidDays) : 0),
                        unpaidDays: prev.payType === 'Loss of Pay' ? newDays : (prev.payType === 'Partial' ? Math.max(0, newDays - Math.min(newDays, prev.paidDays)) : 0)
                      }));
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-amber-400 font-mono font-bold focus:outline-none"
                    required
                  />
                </div>
              </div>

              {/* EDIT PAYMENT & ACCRUAL DEDUCTION SELECTOR */}
              {(() => {
                const editEmp = employees.find(e => e.id === editLeaveForm.employeeId);
                const editEmpCalc = editEmp ? calculateAccruedLeave(editEmp) : null;
                const balance = editEmpCalc ? editEmpCalc.leaveBalance : 0;

                return (
                  <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-slate-200 font-semibold text-xs flex items-center space-x-1.5">
                        <DollarSign className="w-3.5 h-3.5 text-amber-400" />
                        <span>Payment Classification & Accrual Balance Impact</span>
                      </label>
                      <span className="text-[10px] text-amber-400 font-mono bg-amber-400/10 px-2 py-0.5 rounded border border-amber-400/20">
                        Current Balance: {balance.toFixed(1)} d
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setEditLeaveForm(prev => ({
                          ...prev,
                          payType: 'Paid Leave',
                          paidDays: prev.days,
                          unpaidDays: 0
                        }))}
                        className={`py-2 px-2 rounded-xl text-xs font-bold border transition flex flex-col items-center justify-center text-center space-y-0.5 ${
                          editLeaveForm.payType === 'Paid Leave'
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/60 shadow-sm'
                            : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:bg-slate-800 hover:text-slate-200'
                        }`}
                      >
                        <div className="flex items-center space-x-1.5">
                          <span className={`w-2 h-2 rounded-full ${editLeaveForm.payType === 'Paid Leave' ? 'bg-emerald-400' : 'bg-slate-500'}`}></span>
                          <span>Paid Leave</span>
                        </div>
                        <span className="text-[9px] font-normal text-emerald-400/90">Deducts from Balance</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setEditLeaveForm(prev => ({
                          ...prev,
                          payType: 'Loss of Pay',
                          paidDays: 0,
                          unpaidDays: prev.days
                        }))}
                        className={`py-2 px-2 rounded-xl text-xs font-bold border transition flex flex-col items-center justify-center text-center space-y-0.5 ${
                          editLeaveForm.payType === 'Loss of Pay'
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/60 shadow-sm'
                            : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:bg-slate-800 hover:text-slate-200'
                        }`}
                      >
                        <div className="flex items-center space-x-1.5">
                          <span className={`w-2 h-2 rounded-full ${editLeaveForm.payType === 'Loss of Pay' ? 'bg-rose-400' : 'bg-slate-500'}`}></span>
                          <span>Loss of Pay (LOP)</span>
                        </div>
                        <span className="text-[9px] font-normal text-rose-400/90">No Balance Deduction</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const defaultPaid = Math.min(editLeaveForm.days, Math.max(0, Math.floor(balance)));
                          setEditLeaveForm(prev => ({
                            ...prev,
                            payType: 'Partial',
                            paidDays: defaultPaid,
                            unpaidDays: Math.max(0, prev.days - defaultPaid)
                          }));
                        }}
                        className={`py-2 px-2 rounded-xl text-xs font-bold border transition flex flex-col items-center justify-center text-center space-y-0.5 ${
                          editLeaveForm.payType === 'Partial'
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/60 shadow-sm'
                            : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:bg-slate-800 hover:text-slate-200'
                        }`}
                      >
                        <div className="flex items-center space-x-1.5">
                          <span className={`w-2 h-2 rounded-full ${editLeaveForm.payType === 'Partial' ? 'bg-amber-400' : 'bg-slate-500'}`}></span>
                          <span>Split / Partial</span>
                        </div>
                        <span className="text-[9px] font-normal text-amber-400/90">Custom Paid + LOP</span>
                      </button>
                    </div>

                    {/* Split Customization */}
                    {editLeaveForm.payType === 'Partial' && (
                      <div className="grid grid-cols-2 gap-2 p-2.5 bg-slate-900 rounded-xl border border-slate-800">
                        <div>
                          <label className="block text-emerald-400 text-[10px] font-bold mb-1">
                            Paid Days (Deducted from Balance)
                          </label>
                          <input
                            type="number"
                            min="0"
                            max={editLeaveForm.days}
                            step="0.5"
                            value={editLeaveForm.paidDays ?? 0}
                            onChange={e => {
                              const p = Math.max(0, Math.min(editLeaveForm.days, parseFloat(e.target.value) || 0));
                              setEditLeaveForm(prev => ({
                                ...prev,
                                paidDays: p,
                                unpaidDays: Math.max(0, prev.days - p)
                              }));
                            }}
                            className="w-full bg-slate-800 border border-emerald-500/40 rounded-lg px-2 py-1 text-emerald-300 font-mono font-bold text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-rose-400 text-[10px] font-bold mb-1">
                            Loss of Pay Days (No Balance Deduction)
                          </label>
                          <input
                            type="number"
                            min="0"
                            max={editLeaveForm.days}
                            step="0.5"
                            value={editLeaveForm.unpaidDays ?? 0}
                            onChange={e => {
                              const u = Math.max(0, Math.min(editLeaveForm.days, parseFloat(e.target.value) || 0));
                              setEditLeaveForm(prev => ({
                                ...prev,
                                unpaidDays: u,
                                paidDays: Math.max(0, prev.days - u)
                              }));
                            }}
                            className="w-full bg-slate-800 border border-rose-500/40 rounded-lg px-2 py-1 text-rose-300 font-mono font-bold text-xs"
                          />
                        </div>
                      </div>
                    )}

                    <div className="p-2 rounded-lg text-[11px] bg-slate-900 border border-slate-800 flex items-center justify-between text-slate-300">
                      <div className="flex items-center space-x-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />
                        <span>
                          {editLeaveForm.payType === 'Paid Leave' && (
                            <span>Only <strong>Paid Leave ({editLeaveForm.days}d)</strong> is deducted from the accrued balance.</span>
                          )}
                          {editLeaveForm.payType === 'Loss of Pay' && (
                            <span><strong>Loss of Pay ({editLeaveForm.days}d)</strong>: Accrued balance is <strong>NOT</strong> deducted.</span>
                          )}
                          {editLeaveForm.payType === 'Partial' && (
                            <span><strong>Split:</strong> Only <strong>{editLeaveForm.paidDays}d</strong> deducted from balance; <strong>{editLeaveForm.unpaidDays}d</strong> is LOP.</span>
                          )}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-amber-300 font-bold">
                        Est. Balance: {Math.max(0, balance - (editLeaveForm.payType === 'Paid Leave' ? editLeaveForm.days : (editLeaveForm.payType === 'Partial' ? editLeaveForm.paidDays : 0))).toFixed(1)} d
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Reason & Handover */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Reason for Leave</label>
                  <textarea
                    rows={2}
                    value={editLeaveForm.reason || ''}
                    onChange={e => setEditLeaveForm({ ...editLeaveForm, reason: e.target.value })}
                    placeholder="Enter reason or special considerations..."
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Work Handover / Reliever</label>
                  <input
                    type="text"
                    value={editLeaveForm.handoverTo || ''}
                    onChange={e => setEditLeaveForm({ ...editLeaveForm, handoverTo: e.target.value })}
                    placeholder="e.g. Assigned to Site Foreman / Senior Engineer"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  />
                </div>
              </div>

              {/* Travel & Contact */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Contact Phone on Leave</label>
                  <input
                    type="text"
                    value={editLeaveForm.contactNumberWhileOnLeave || ''}
                    onChange={e => setEditLeaveForm({ ...editLeaveForm, contactNumberWhileOnLeave: e.target.value })}
                    placeholder="+974 / Home country phone"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Travel Flight Date</label>
                  <input
                    type="date"
                    value={editLeaveForm.travelDate || ''}
                    onChange={e => setEditLeaveForm({ ...editLeaveForm, travelDate: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  />
                </div>

                <div className="flex items-center space-x-2 pt-6">
                  <input
                    type="checkbox"
                    id="editTicketReq"
                    checked={editLeaveForm.ticketRequired}
                    onChange={e => setEditLeaveForm({ ...editLeaveForm, ticketRequired: e.target.checked })}
                    className="w-4 h-4 rounded bg-slate-800 border-slate-700 text-amber-500 focus:ring-amber-500 focus:ring-offset-slate-900"
                  />
                  <label htmlFor="editTicketReq" className="text-slate-300 font-medium cursor-pointer">
                    Company Air Ticket Required
                  </label>
                </div>
              </div>

              {/* Audit Trail Modification Note */}
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl space-y-1.5">
                <label className="block text-amber-300 font-bold flex items-center space-x-1">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Modification Reason / Audit Trail Note</span>
                </label>
                <input
                  type="text"
                  value={editLeaveForm.modificationRemark || ''}
                  onChange={e => setEditLeaveForm({ ...editLeaveForm, modificationRemark: e.target.value })}
                  placeholder="e.g. Adjusted leave dates upon employee request & flight schedule confirmation"
                  className="w-full bg-slate-800 border border-amber-500/40 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-400 placeholder-slate-500"
                />
              </div>

              {/* Action Buttons: Cancel, Delete, Save */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-800">
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={handleDeleteLeaveFromEdit}
                    className="px-3 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl text-xs font-bold transition flex items-center space-x-1.5"
                    title="Permanently remove this leave application from the system"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Record</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCancelLeaveFromEdit}
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-xl text-xs font-semibold transition flex items-center space-x-1.5"
                    title="Mark this application as Cancelled"
                  >
                    <Ban className="w-3.5 h-3.5 text-slate-400" />
                    <span>Mark Cancelled</span>
                  </button>
                </div>

                <div className="flex items-center space-x-2">
                  {(selectedRequestForEdit.status === 'Approved' || editLeaveForm.status === 'Approved' || selectedRequestForEdit.status === 'Rejected' || editLeaveForm.status === 'Rejected') && (
                    <button
                      type="button"
                      onClick={() => {
                        setLeaveRequestToPrint({
                          ...selectedRequestForEdit,
                          status: editLeaveForm.status || selectedRequestForEdit.status,
                          startDate: editLeaveForm.startDate || selectedRequestForEdit.startDate,
                          endDate: editLeaveForm.endDate || selectedRequestForEdit.endDate,
                          leaveType: editLeaveForm.leaveType || selectedRequestForEdit.leaveType,
                          days: editLeaveForm.days !== undefined ? editLeaveForm.days : selectedRequestForEdit.days,
                          reason: editLeaveForm.reason !== undefined ? editLeaveForm.reason : selectedRequestForEdit.reason
                        });
                      }}
                      className={`px-3.5 py-2 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow ${
                        (selectedRequestForEdit.status === 'Rejected' || editLeaveForm.status === 'Rejected')
                          ? 'bg-rose-600 hover:bg-rose-500 shadow-rose-600/20'
                          : 'bg-blue-600 hover:bg-blue-500 shadow-blue-600/20'
                      }`}
                      title="Print official leave application slip for employee"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print Leave Slip</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedRequestForEdit(null)}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium transition"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs shadow-lg shadow-amber-500/10 transition flex items-center space-x-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Save & Update Leave</span>
                  </button>
                </div>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE LEAVE MODAL (IN-APP MODAL) */}
      {leaveToDelete && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-red-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center space-x-3 text-red-400">
              <div className="p-2.5 bg-red-500/10 rounded-xl border border-red-500/20">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-100">Permanently Delete Leave</h3>
                <p className="text-xs text-slate-400">Super Admin Administrative Action</p>
              </div>
            </div>

            <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400">Employee:</span>
                <span className="font-bold text-slate-200">{leaveToDelete.employeeName} ({leaveToDelete.empNo || 'N/A'})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Leave Type & Duration:</span>
                <span className="font-semibold text-amber-300">{leaveToDelete.leaveType} ({leaveToDelete.days} Days)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Schedule:</span>
                <span className="font-mono text-slate-300">{leaveToDelete.startDate} to {leaveToDelete.endDate}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Current Status:</span>
                <span className={`font-bold ${leaveToDelete.status === 'Approved' ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {leaveToDelete.status}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-300">
              Are you sure you want to permanently delete this leave application from the HRMIS database? Any linked payroll adjustments will be refreshed.
            </p>

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setLeaveToDelete(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl text-xs shadow-lg shadow-red-500/20 transition flex items-center space-x-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>Confirm & Delete Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LEAVE SALARY SETTLEMENT CREATION / EDIT MODAL */}
      <LeaveSalarySettlementModal
        isOpen={showSettlementModal}
        onClose={() => {
          setShowSettlementModal(false);
          setEditingSettlement(null);
          setSelectedEmpForSettlement(undefined);
          setSelectedLeaveRequestForSettlement(undefined);
          setDefaultToBackdatedModal(false);
        }}
        preselectedEmployeeId={selectedEmpForSettlement}
        preselectedLeaveRequestId={selectedLeaveRequestForSettlement}
        initialSettlement={editingSettlement}
        defaultToBackdated={defaultToBackdatedModal}
      />

      {/* LEAVE SALARY VOUCHER PRINT & HISTORY MODAL */}
      <LeaveSalaryVoucherModal
        isOpen={voucherToView !== null}
        onClose={() => setVoucherToView(null)}
        settlement={voucherToView}
        initialTab={voucherInitialTab}
      />

      {/* CONFIRM DELETE LEAVE SALARY SETTLEMENT MODAL */}
      {settlementToDelete && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-red-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center space-x-3 text-red-400">
              <div className="p-2.5 bg-red-500/10 rounded-xl border border-red-500/20">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-100">Delete Leave Salary Settlement</h3>
                <p className="text-xs text-slate-400">Reverts Settled Days & Restores Balance Leave</p>
              </div>
            </div>

            <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400">Voucher #:</span>
                <span className="font-mono font-bold text-amber-400">{settlementToDelete.voucherNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Employee:</span>
                <span className="font-bold text-slate-200">{settlementToDelete.employeeName} (#{settlementToDelete.empNo})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Settled Days:</span>
                <span className="font-semibold text-slate-200">{settlementToDelete.settledDays} Days</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Net Payable:</span>
                <span className="font-mono font-bold text-emerald-400">
                  {canViewSalary(currentRole, currentUser)
                    ? `QAR ${settlementToDelete.netPayableQAR.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    : '•••••• (Confidential)'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Settlement Date:</span>
                <span className="font-mono text-slate-300">
                  {settlementToDelete.settlementDate} {settlementToDelete.isHistoricalBackdated && '(Earlier / Backdated)'}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-300">
              Deleting this record will immediately restore <strong className="text-amber-300">{settlementToDelete.settledDays} days</strong> back to the employee's Article 79 leave balance.
            </p>

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setSettlementToDelete(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteLeaveSalarySettlement(settlementToDelete.id);
                  setSettlementToDelete(null);
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl text-xs shadow-lg shadow-red-500/20 transition flex items-center space-x-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>Confirm & Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* APPROVED LEAVE AUTHORIZATION SLIP PRINT MODAL */}
      {leaveRequestToPrint && (
        <ApprovedLeaveApplicationSlipModal
          isOpen={leaveRequestToPrint !== null}
          onClose={() => setLeaveRequestToPrint(null)}
          request={leaveRequestToPrint}
          employee={employees.find(e => e.id === leaveRequestToPrint.employeeId)}
          company={company}
          leaveBalanceInfo={(() => {
            const emp = employees.find(e => e.id === leaveRequestToPrint.employeeId);
            return emp ? calculateAccruedLeave(emp) : null;
          })()}
        />
      )}

      {/* CONFIRM DUTY RESUMPTION MODAL */}
      {leaveToResume && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-cyan-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center space-x-3 text-cyan-300">
              <div className="p-2.5 bg-cyan-500/10 rounded-xl border border-cyan-500/20">
                <UserCheck className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-100">Confirm Duty Resumption</h3>
                <p className="text-xs text-slate-400">Restore Employee Directory Status to Active</p>
              </div>
            </div>

            <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400">Employee:</span>
                <span className="font-bold text-slate-200">{leaveToResume.employeeName} (#{leaveToResume.empNo || 'N/A'})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Approved Leave Window:</span>
                <span className="font-mono text-slate-200">{leaveToResume.startDate} → {leaveToResume.endDate}</span>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Actual Date Joined Back to Duty</label>
                <input
                  type="date"
                  value={resumeDutyDate}
                  min={leaveToResume.startDate}
                  onChange={e => setResumeDutyDate(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-400"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Attendance dates from this date onward will be unlocked and Employee Directory status will change to <strong className="text-emerald-400">Active</strong>.
                </p>
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Remarks (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Reported back to site office on schedule"
                  value={resumeDutyRemarks}
                  onChange={e => setResumeDutyRemarks(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setLeaveToResume(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  markLeaveDutyResumed(leaveToResume.id, resumeDutyDate, resumeDutyRemarks.trim() || undefined);
                  setLeaveToResume(null);
                }}
                className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-xl text-xs shadow-lg shadow-cyan-500/20 transition flex items-center space-x-1.5"
              >
                <UserCheck className="w-4 h-4" />
                <span>Confirm Joined Duty</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
