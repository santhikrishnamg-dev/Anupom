import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useHR } from '../context/HRContext';
import { Employee, PayrollAdjustmentRecord, LoanRecord, PublicHoliday, PayslipEmailLog, MonthlyOvertimeRecord, PayrollLockedSnapshot, PayrollLockedEmployeeMeta, PayrollFieldDiff } from '../types';
import { getEmployeePayrollHead } from '../utils/categoryUtils';
import { CompanyLogo } from './CompanyLogo';
import { COMPANY_LOGO_URL, OFFICIAL_HR_SIGNATURE_URL, OFFICIAL_GM_SIGNATURE_URL } from './companyLogoData';
import { PayslipEmailModal } from './PayslipEmailModal';
import { CreateMonthlyPayrollModal } from './CreateMonthlyPayrollModal';
import { MonthlyPayrollReportModal } from './MonthlyPayrollReportModal';
import { HourlyPayrollSettingsModal } from './payroll/HourlyPayrollSettingsModal';
import { HourlyExceptionsPanel, type BelowMinWageFlagItem } from './payroll/HourlyExceptionsPanel';
import type {
  EmployeeAssignmentRecord,
  EmployeeRateHistoryRecord,
  HourlyPayrollException,
  PayrollSettings,
  TimesheetRecord,
  TimesheetSettings,
} from '../types/operationsTypes';
import {
  DEFAULT_PAYROLL_SETTINGS,
  calculateHourlyEmployeePayroll,
  getMonthStartEnd,
  mapHourlyResultToAdjustmentRecord,
  normalizePeriodKeyYYYYMM,
} from '../utils/hourlyPayrollEngine';
import { buildLiveAttendanceTimesheets } from '../utils/attendanceRealtimeBridge';
import { DEFAULT_TIMESHEET_SETTINGS } from '../utils/timesheetEngine';
import {
  loadEmployeeAssignments,
  loadPayrollSettings,
  loadTimesheetSettings,
  savePayrollSettings,
  saveTimesheetRecordsBatch,
} from '../services/manpowerOperationsService';
import {
  filterSyncedRecords,
  subscribeClientCatalog,
  subscribeOpsSyncState,
  subscribeTimesheetsByPeriod,
} from '../services/operationsLiveSync';
import {
  buildStandardEightPlusOneTimesheets,
  isOutsideSponsoredEmployee,
} from '../utils/standardTimesheetGenerator';
import { 
  downloadSingleEmployeePayslip, 
  downloadPayslipElementAsPDF,
  downloadDirectPayslipPDF,
  openSinglePayslipPrintWindow,
  downloadBulkPayslipsZip, 
  openBulkPayslipsPrintWindow, 
  numberToQARWords,
  PayslipRecordData 
} from '../utils/payslipGenerator';
import {
  exportMonthlyPayrollToExcel,
  exportMonthlyPayrollToPDF,
  exportCustomMonthlyPayrollToPDF,
  exportCustomMonthlyPayrollToExcel,
  openCustomMonthlyPayrollPrintWindow,
  type PayrollReportGroupBy
} from '../utils/monthlyPayrollExporter';
import {
  getStatutoryHourlyRate,
  calculateNormalOtAmount,
  calculateSpecialOtAmount,
  calculateRamadanOtAmount,
  calculateProratedFixedOt,
  calculateProratedOtherAllowance,
  calculateAllOvertime
} from '../utils/overtimeCalculator';
import {
  parseMonthlyOvertimeCsvData,
  ParsedMonthlyOtRow,
  MonthlyOtParseResult
} from '../utils/csvOvertimeParser';
import { calculateEmployeeLeavePayrollImpact } from '../utils/leavePayrollSync';
import { calculateEmployeePayrollRecord, computeAllPayrollDeductions } from '../utils/payrollCalculator';
import { generateSifFile, resolveBankShortName, type SifEmployeeRecord } from '../utils/sifExporter';
import { getEffectiveEmployeeSalaryForMonth, withEffectiveProjectForPeriod } from '../utils/careerHistoryUtils';
import { authorizeWorkflowStageAction, isGenuineSuperAdminUser, DEFAULT_TENANT_ID } from '../utils/workflowApproverUtils';
import {
  getQatarTodayISO,
  getQatarYearMonth,
  daysInCalendarMonth,
  parseISODateParts,
  diffDaysISO,
  enumerateISODates,
  roundQAR,
  isValidQatarQID,
  isValidQatarIBAN,
  sanitizeCsvCell,
  isEmployeeRecordActive
} from '../utils/qatarDateMoney';
import { DEFAULT_COMPANY_NAME_EN, getCompanySlug } from '../utils/companyBrandSync';
import { 
  Calculator, 
  Download, 
  FileCheck, 
  BadgeDollarSign, 
  Building2, 
  Eye, 
  Printer,
  X,
  CreditCard,
  ShieldCheck,
  CheckCircle2,
  SlidersHorizontal,
  Sliders,
  Clock,
  TrendingUp,
  AlertCircle,
  DollarSign,
  PlusCircle,
  MinusCircle,
  Sparkles,
  FileSpreadsheet,
  Check,
  Copy,
  FileText,
  AlertTriangle,
  Layers,
  Send,
  HelpCircle,
  Upload,
  FileUp,
  PiggyBank,
  TrendingDown,
  Plus,
  Trash2,
  RefreshCw,
  Info,
  CalendarDays,
  Calendar,
  CalendarCheck,
  Search,
  Mail,
  FileArchive,
  CheckSquare,
  Square,
  PackageCheck,
  ArrowLeft,
  ArrowRight,
  Lock,
  Unlock,
  RotateCcw,
  UserCheck,
  History,
  Landmark
} from 'lucide-react';
import { PdfDownloadIcon, ExcelDownloadIcon } from './FileDownloadIcons';

export interface WorkingDaysDetails {
  totalCalendarDays: number;
  fridayCount: number;
  fridayDates: string[];
  nonFridayHolidayCount: number;
  holidayDatesNonFriday: string[];
  totalWorkingDays: number;
  assignedHolidaysInMonth: { title: string; dateStr: string; isFridayOverlapped?: boolean }[];
}

export const parseMonthIndex = (monthName: string | number): number => {
  if (typeof monthName === 'number') {
    if (monthName >= 1 && monthName <= 12) return monthName - 1;
    if (monthName >= 0 && monthName <= 11) return monthName;
    return 7;
  }
  if (!monthName) return 7;
  const str = String(monthName).trim().toLowerCase();
  const num = parseInt(str, 10);
  if (!isNaN(num) && num >= 1 && num <= 12 && String(num) === str.replace(/^0+/, '')) {
    return num - 1;
  }
  const monthNames = [
    'january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december'
  ];
  const shortNames = [
    'jan', 'feb', 'mar', 'apr', 'may', 'jun',
    'jul', 'aug', 'sep', 'oct', 'nov', 'dec'
  ];
  let idx = monthNames.findIndex(m => str.startsWith(m) || str === m);
  if (idx === -1) {
    idx = shortNames.findIndex(m => str.startsWith(m) || str === m);
  }
  if (idx === -1) {
    idx = monthNames.findIndex(m => str.includes(m));
  }
  return idx !== -1 ? idx : 7;
};

export const getDaysInMonth = (monthName: string | number, year: number): number => {
  const monthIndex = parseMonthIndex(monthName);
  return daysInCalendarMonth(year, monthIndex + 1);
};

export const isHOEmployee = (emp: Partial<Employee>): boolean => {
  if (!emp) return false;
  const dept = (emp.department || '').toLowerCase();
  const loc = (emp.workLocation || '').toLowerCase();
  
  if (dept.includes('finance') || dept.includes('hr') || dept.includes('admin') || dept.includes('head office') || dept.includes('ho') || dept.includes('management')) {
    return true;
  }
  if (loc.includes('doha head office') || loc.includes('head office') || loc.includes('ho')) {
    return true;
  }
  return false;
};

export const getWorkingDaysDetails = (
  monthName: string | number,
  year: number,
  holidaysList: PublicHoliday[] = []
): WorkingDaysDetails => {
  const monthIndex = parseMonthIndex(monthName);
  const totalCalendarDays = daysInCalendarMonth(year, monthIndex + 1);

  let fridayCount = 0;
  const fridayDates: string[] = [];
  const fridaySet = new Set<string>();

  for (let day = 1; day <= totalCalendarDays; day++) {
    const d = new Date(Date.UTC(year, monthIndex, day));
    if (d.getUTCDay() === 5) { // Friday = 5
      fridayCount++;
      const mm = String(monthIndex + 1).padStart(2, '0');
      const dd = String(day).padStart(2, '0');
      const dateStr = `${year}-${mm}-${dd}`;
      fridayDates.push(dateStr);
      fridaySet.add(dateStr);
    }
  }

  const holidaySet = new Set<string>();
  const holidayDatesNonFriday: string[] = [];
  const assignedHolidaysInMonth: { title: string; dateStr: string; isFridayOverlapped?: boolean }[] = [];

  holidaysList.forEach(h => {
    if (!h.startDate) return;

    const startParts = parseISODateParts(h.startDate);
    if (!startParts) return;
    const endParts = h.endDate ? parseISODateParts(h.endDate) : startParts;
    const startISO = `${String(startParts.year).padStart(4, '0')}-${String(startParts.month).padStart(2, '0')}-${String(startParts.day).padStart(2, '0')}`;
    const rawEndISO = endParts
      ? `${String(endParts.year).padStart(4, '0')}-${String(endParts.month).padStart(2, '0')}-${String(endParts.day).padStart(2, '0')}`
      : startISO;
    const endISO = rawEndISO >= startISO ? rawEndISO : startISO;

    const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;
    enumerateISODates(startISO, endISO).forEach(dateStr => {
      if (!dateStr.startsWith(monthPrefix)) return;
      const isFriday = fridaySet.has(dateStr);
      if (isFriday) {
        assignedHolidaysInMonth.push({ title: h.title, dateStr, isFridayOverlapped: true });
      } else if (!holidaySet.has(dateStr)) {
        holidaySet.add(dateStr);
        holidayDatesNonFriday.push(dateStr);
        assignedHolidaysInMonth.push({ title: h.title, dateStr, isFridayOverlapped: false });
      }
    });
  });

  const nonFridayHolidayCount = holidayDatesNonFriday.length;
  const totalWorkingDays = Math.max(1, totalCalendarDays - fridayCount - nonFridayHolidayCount);

  return {
    totalCalendarDays,
    fridayCount,
    fridayDates,
    nonFridayHolidayCount,
    holidayDatesNonFriday,
    totalWorkingDays,
    assignedHolidaysInMonth
  };
};

interface PayrollViewProps {
  setActiveTab?: (tab: string) => void;
}

export const PayrollView: React.FC<PayrollViewProps> = ({ setActiveTab }) => {
  const { 
    employees, 
    company, 
    currentUser,
    currentRole, 
    approvalWorkflowConfigs, 
    loans, 
    addLoan, 
    updateLoan, 
    deleteLoan, 
    applyLoanRepayment,
    updateLoanScheduleInstallment,
    holidays,
    addHoliday,
    updateHoliday,
    deleteHoliday,
    payrollAdjustments: adjustments = {},
    setPayrollAdjustments: setAdjustments,
    attendanceRecords = [],
    leaveRequests = [],
    payrollApprovals = {},
    payrollAuditLogs = [],
    getPayrollApproval,
    appendPayrollAuditLog,
    submitPayrollForHRVerification,
    verifyPayrollByHRManager,
    approvePayrollByGM,
    requestPayrollRevision,
    reopenPayrollPeriod,
    resetPayrollApproval,
    updatePayrollApproval,
    restoreOctober2026Baseline,
    syncPayrollPeriodToAccounting,
    selectedPayrollMonth,
    selectedPayrollYear,
    setSelectedPayrollPeriod,
    monthlyOvertimeRecords = [],
    uploadMonthlyOvertime,
    deleteMonthlyOvertime,
    clearMonthlyOvertimeForPeriod,
    employeeHistory = [],
    employeeChangeLogs = [],
    projects = [],
    getModuleStageApprover,
    canUserEditModule
  } = useHR();

  const payrollHRApprover = getModuleStageApprover('payroll', 'hrVerification');
  const payrollGMApprover = getModuleStageApprover('payroll', 'gmApproval');

  const configuredPayrollHR = payrollHRApprover?.name || 'HR & Admin Manager';
  const configuredPayrollGM = payrollGMApprover?.name || 'General Manager';
  const configuredPayrollHRSig = payrollHRApprover?.signatureUrl || OFFICIAL_HR_SIGNATURE_URL;
  const configuredPayrollGMSig = payrollGMApprover?.signatureUrl || OFFICIAL_GM_SIGNATURE_URL;

  const payrollTenantId = (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase();
  const canSubmitPayroll =
    isGenuineSuperAdminUser(currentUser, currentRole) ||
    currentRole === 'Finance/Payroll Officer' ||
    currentRole === 'HR Admin' ||
    (currentRole === 'Admin' && canUserEditModule('payroll', currentUser, currentRole));
  const canVerifyPayrollHR = authorizeWorkflowStageAction({
    moduleKey: 'payroll',
    stageKey: 'hrVerification',
    currentUser,
    currentRole,
    configs: approvalWorkflowConfigs,
    tenantId: payrollTenantId,
    fallbackRoles: ['HR Admin']
  });
  const canApprovePayrollGM = authorizeWorkflowStageAction({
    moduleKey: 'payroll',
    stageKey: 'gmApproval',
    currentUser,
    currentRole,
    configs: approvalWorkflowConfigs,
    tenantId: payrollTenantId,
    fallbackRoles: ['General Manager']
  });
  const canReopenPayroll = isGenuineSuperAdminUser(currentUser, currentRole);
  const canManualSyncGl =
    isGenuineSuperAdminUser(currentUser, currentRole) ||
    currentRole === 'General Manager' ||
    currentRole === 'Finance/Payroll Officer';

  const [syncingGlKey, setSyncingGlKey] = useState<string | null>(null);

  const [activeSubView, setActiveSubView] = useState<'worksheet' | 'monthly_ot_upload' | 'bulk_upload' | 'loans_ledger' | 'wps_generator'>('worksheet');
  const [showApprovalPipelineDetails, setShowApprovalPipelineDetails] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showExportMenu) return;
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowExportMenu(false);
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
  }, [showExportMenu]);

  const [selectedMonth, setSelectedMonth] = useState(selectedPayrollMonth || 'October');
  const [selectedYear, setSelectedYear] = useState(selectedPayrollYear || 2026);

  useEffect(() => {
    if (selectedPayrollMonth) {
      setSelectedMonth(selectedPayrollMonth);
    }
    if (selectedPayrollYear) {
      setSelectedYear(selectedPayrollYear);
    }
  }, [selectedPayrollMonth, selectedPayrollYear]);
  const [payrollStatus, setPayrollStatus] = useState<'Draft' | 'In Review' | 'Approved' | 'Paid'>('In Review');
  const [searchPayrollTerm, setSearchPayrollTerm] = useState('');

  // Monthly Payroll Approval Workflow Modal States
  const [approvalModalAction, setApprovalModalAction] = useState<'submit' | 'verify' | 'approve' | 'revise' | null>(null);
  const [approvalSignerName, setApprovalSignerName] = useState<string>('');
  const [approvalComments, setApprovalComments] = useState<string>('');
  const [approvalRevisionStage, setApprovalRevisionStage] = useState<'HR' | 'GM'>('HR');
  const [approvalChecklist, setApprovalChecklist] = useState({
    attendanceVerified: true,
    overtimeVerified: true,
    loansVerified: true,
    wpsCompliant: true,
  });

  // Current approval record for selected month/year
  const currentPayrollApproval = useMemo(() => {
    return getPayrollApproval ? getPayrollApproval(selectedMonth, selectedYear) : {
      month: selectedMonth,
      year: selectedYear,
      status: 'Draft' as const,
      preparedBy: {
        name: 'Payroll Officer',
        role: 'Payroll Accountant',
        date: getQatarTodayISO(),
        notes: 'Monthly payroll prepared for review'
      }
    };
  }, [getPayrollApproval, payrollApprovals, selectedMonth, selectedYear]);

  const isPeriodLocked = Boolean(
    currentPayrollApproval.locked || currentPayrollApproval.status === 'Approved by GM'
  );

  // Reopen, Audit History, Clear OT Confirmation & Approval Error Modal States
  const [isReopenModalOpen, setIsReopenModalOpen] = useState(false);
  const [reopenReasonInput, setReopenReasonInput] = useState('');
  const [reopenErrorMsg, setReopenErrorMsg] = useState('');
  const [isAuditHistoryOpen, setIsAuditHistoryOpen] = useState(false);
  const [auditFilterMode, setAuditFilterMode] = useState<'period' | 'all'>('period');
  const [clearOtConfirmOpen, setClearOtConfirmOpen] = useState(false);
  const [approvalModalError, setApprovalModalError] = useState('');

  // Prompt 4: Hourly Payroll live operational state (timesheets, rate history, payroll settings)
  const [opsTimesheets, setOpsTimesheets] = useState<TimesheetRecord[]>([]);
  const [opsRateHistory, setOpsRateHistory] = useState<EmployeeRateHistoryRecord[]>([]);
  const [opsAssignments, setOpsAssignments] = useState<EmployeeAssignmentRecord[]>([]);
  const [opsTsSettings, setOpsTsSettings] = useState<TimesheetSettings>(DEFAULT_TIMESHEET_SETTINGS);
  const [payrollSettings, setPayrollSettings] = useState<PayrollSettings>(DEFAULT_PAYROLL_SETTINGS);
  const [payrollSourceMode, setPayrollSourceMode] = useState<'live_attendance' | 'approved_only'>('live_attendance');
  const [showHourlySettingsModal, setShowHourlySettingsModal] = useState(false);
  const [isGeneratingStdTs, setIsGeneratingStdTs] = useState(false);

  const activePayrollPeriodKey = useMemo(
    () => normalizePeriodKeyYYYYMM(selectedMonth, selectedYear),
    [selectedMonth, selectedYear]
  );

  // Real-time bridge: merge live Attendance & Clock edits into hourly payroll timesheets
  const effectiveOpsTimesheets = useMemo(() => {
    if (payrollSourceMode !== 'live_attendance') return opsTimesheets;
    const range = getMonthStartEnd(activePayrollPeriodKey);
    return buildLiveAttendanceTimesheets({
      employees,
      attendanceRecords,
      existingTimesheets: opsTimesheets,
      periodStart: range.start,
      periodEnd: range.end,
      assignments: opsAssignments,
      holidays,
      settings: opsTsSettings,
      leaveRequests,
    }).timesheets;
  }, [
    payrollSourceMode,
    activePayrollPeriodKey,
    employees,
    attendanceRecords,
    opsTimesheets,
    opsAssignments,
    holidays,
    opsTsSettings,
    leaveRequests,
  ]);

  useEffect(() => {
    const unsubCatalog = subscribeClientCatalog({
      onRateHistory: setOpsRateHistory,
      onAssignments: setOpsAssignments,
    });
    const unsubSync = subscribeOpsSyncState(state => {
      if (state.status === 'unsynced' && state.lastError) {
        showNotification(state.lastError);
      }
    });
    loadPayrollSettings()
      .then(setPayrollSettings)
      .catch(() => {});
    loadTimesheetSettings()
      .then(setOpsTsSettings)
      .catch(() => {});
    return () => {
      unsubCatalog();
      unsubSync();
    };
  }, []);

  // Live Firestore listener for selected payroll period — approved hours appear immediately without refresh
  // (Finalized/locked periods remain protected by isPeriodLocked!)
  useEffect(() => {
    const sub = subscribeTimesheetsByPeriod({
      periodKey: activePayrollPeriodKey,
      pageSize: 200,
      onData: rows => {
        setOpsTimesheets(filterSyncedRecords(rows));
      },
      onError: err => {
        showNotification(err.message);
      },
    });
    return () => sub.unsubscribe();
  }, [activePayrollPeriodKey]);

  const handleGenerateStandardTimesheets = async (onlyOutsideSponsor: boolean) => {
    if (isGeneratingStdTs) return;
    setIsGeneratingStdTs(true);
    try {
      const tsPeriodKey = normalizePeriodKeyYYYYMM(selectedMonth, selectedYear);
      const targetIds = new Set(
        hourlyExceptions
          .filter(exc => exc.code === 'NO_TIMESHEET' || exc.code === 'UNAPPROVED_TIMESHEET')
          .map(exc => exc.employeeId)
      );
      const [assignmentsList, tsSettings] = await Promise.all([
        loadEmployeeAssignments(),
        loadTimesheetSettings(),
      ]);
      const result = buildStandardEightPlusOneTimesheets({
        employees: eligibleEmployees,
        company,
        periodKey: tsPeriodKey,
        existingTimesheets: opsTimesheets,
        assignments: assignmentsList,
        rateHistory: opsRateHistory,
        holidays,
        settings: tsSettings,
        attendanceRecords,
        leaveRequests,
        actorName: currentUser?.name || String(currentRole || 'Admin'),
        actorRole: String(currentRole || 'Admin'),
        onlyOutsideSponsor,
        onlyEmployeeIds: targetIds.size > 0 ? targetIds : undefined,
      });

      if (result.generated.length === 0) {
        showNotification(
          onlyOutsideSponsor
            ? `No outside-sponsorship employees needed standard 8h + 1h lunch timesheets for ${tsPeriodKey}.`
            : `No missing hourly timesheets found to generate for ${tsPeriodKey}.`
        );
        return;
      }

      const updatedList = await saveTimesheetRecordsBatch(result.generated);
      setOpsTimesheets(updatedList);
      const missingRateNote =
        result.missingRateEmpNos.length > 0
          ? ` (${result.missingRateEmpNos.length} still need an hourly rate set in Employee Directory.)`
          : '';
      showNotification(
        `Applied 8h working + 1h lunch (08:00–17:00) timesheets for ${result.generated.length} employee(s) — ${result.totalHoursGenerated.toFixed(2)}h total.${missingRateNote}`
      );
    } catch (err: any) {
      showNotification(`Could not generate timesheets: ${err?.message || 'Unexpected error'}`);
    } finally {
      setIsGeneratingStdTs(false);
    }
  };

  const periodAuditLogs = useMemo(() => {
    const pKey = `${selectedMonth}_${selectedYear}`;
    return (payrollAuditLogs || []).filter(log => log.periodKey === pKey || (log.month === selectedMonth && log.year === selectedYear));
  }, [payrollAuditLogs, selectedMonth, selectedYear]);

  // Selected employee for Adjustments modal
  const [adjustingEmp, setAdjustingEmp] = useState<Employee | null>(null);

  // Selected employee for Payslip preview & print
  const [selectedEmpPayslip, setSelectedEmpPayslip] = useState<Employee | null>(null);
  const [isDownloadingPDF, setIsDownloadingPDF] = useState(false);

  // Holiday Calendar & Working Days Modal state
  const [isHolidayModalOpen, setIsHolidayModalOpen] = useState(false);
  const [holidayForm, setHolidayForm] = useState<{
    title: string;
    titleArabic: string;
    startDate: string;
    endDate: string;
    isMandatory: boolean;
    notes: string;
  }>({
    title: '',
    titleArabic: '',
    startDate: getQatarTodayISO(),
    endDate: getQatarTodayISO(),
    isMandatory: true,
    notes: ''
  });

  // Calculate working days breakdown for selected month and year
  const workingDaysDetails = useMemo(() => {
    return getWorkingDaysDetails(selectedMonth, selectedYear, holidays);
  }, [selectedMonth, selectedYear, holidays]);

  // WPS Export Preset selection
  const [wpsPreset, setWpsPreset] = useState<'standard' | 'qcb_sif' | 'itemized'>('standard');
  const [copiedCsv, setCopiedCsv] = useState(false);

  // Success Notification Banner state
  const [notificationMsg, setNotificationMsg] = useState<string | null>(null);

  const showNotification = (msg: string) => {
    setNotificationMsg(msg);
    setTimeout(() => setNotificationMsg(null), 4000);
  };

  // Create Monthly Payroll Matrix Modal State
  const [isCreatePayrollModalOpen, setIsCreatePayrollModalOpen] = useState(false);

  // Custom Monthly Payroll Report Generator Modal State
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportDefaultGroupBy, setReportDefaultGroupBy] = useState<PayrollReportGroupBy>('payrollHead');

  // Multi-selection state for Payslip bulk operations
  const [selectedEmpIds, setSelectedEmpIds] = useState<Set<string>>(new Set());
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [isZipDownloading, setIsZipDownloading] = useState(false);
  const [zipProgress, setZipProgress] = useState<{ current: number; total: number } | null>(null);

  // Toggle individual employee selection
  const toggleEmpSelect = (empId: string) => {
    setSelectedEmpIds(prev => {
      const next = new Set(prev);
      if (next.has(empId)) {
        next.delete(empId);
      } else {
        next.add(empId);
      }
      return next;
    });
  };

  // Toggle select all visible employees in current filtered worksheet
  const toggleSelectAllVisible = (currentFiltered: { emp: Employee }[]) => {
    if (selectedEmpIds.size === currentFiltered.length && currentFiltered.length > 0) {
      setSelectedEmpIds(new Set());
    } else {
      setSelectedEmpIds(new Set(currentFiltered.map(r => r.emp.id)));
    }
  };

  // Helper to get selected or all records as PayslipRecordData
  const getTargetPayslipRecords = (allList: { emp: Employee; adj: PayrollAdjustmentRecord; allowances: number; deductions: number; netPay: number }[]) => {
    if (selectedEmpIds.size > 0) {
      return allList.filter(r => selectedEmpIds.has(r.emp.id));
    }
    return allList;
  };

  // Bulk ZIP Download Handler
  const handleBulkDownloadZip = async (allList: { emp: Employee; adj: PayrollAdjustmentRecord; allowances: number; deductions: number; netPay: number }[]) => {
    const targets = getTargetPayslipRecords(allList);
    if (targets.length === 0) {
      showNotification('No employees available for payslip download.');
      return;
    }

    setIsZipDownloading(true);
    setZipProgress({ current: 0, total: targets.length });

    try {
      await downloadBulkPayslipsZip(targets, company, selectedMonth, selectedYear, (curr, tot) => {
        setZipProgress({ current: curr, total: tot });
      });
      showNotification(`Successfully packaged and downloaded ${targets.length} payslips in ZIP bundle!`);
    } catch (err: any) {
      showNotification(`Error generating ZIP bundle: ${err.message || 'Unknown error'}`);
    } finally {
      setIsZipDownloading(false);
      setZipProgress(null);
    }
  };

  // Bulk Printable Document / PDF Bundle Handler
  const handleBulkPrintPDF = (allList: { emp: Employee; adj: PayrollAdjustmentRecord; allowances: number; deductions: number; netPay: number }[]) => {
    const targets = getTargetPayslipRecords(allList);
    if (targets.length === 0) {
      showNotification('No employees available for printable payslips.');
      return;
    }
    openBulkPayslipsPrintWindow(targets, company, selectedMonth, selectedYear);
  };

  // Helper to get or construct a default adjustment record for an employee based on calendar days
  const getEmpAdjustment = (emp: Employee): PayrollAdjustmentRecord => {
    const key = `${selectedMonth}_${selectedYear}_${emp.id}`;
    if (isPeriodLocked) {
      const frozenRow = currentPayrollApproval.lockedSnapshot?.rows?.[emp.id];
      if (frozenRow) {
        const contractualOther = frozenRow.contractualOtherAllowance ?? frozenRow.otherAllowanceEarned ?? frozenRow.otherAllowance ?? 0;
        const earnedOther = frozenRow.otherAllowanceEarned ?? frozenRow.otherAllowance ?? 0;
        const otherAllowanceDeduction = frozenRow.otherAllowanceDeduction !== undefined
          ? frozenRow.otherAllowanceDeduction
          : Math.max(0, roundQAR(contractualOther - earnedOther));
        const fixedOtAllowance = frozenRow.fixedOtAllowance ?? 0;
        const fixedOtEarned = frozenRow.fixedOtEarned ?? fixedOtAllowance;
        const fixedOtDeduction = frozenRow.fixedOtDeduction !== undefined
          ? frozenRow.fixedOtDeduction
          : Math.max(0, roundQAR(fixedOtAllowance - fixedOtEarned));
        const totalDeductions = computeAllPayrollDeductions({
          ...frozenRow,
          otherAllowanceDeduction,
          fixedOtDeduction
        });
        return {
          ...frozenRow,
          otherAllowanceDeduction,
          fixedOtDeduction,
          totalDeductions,
          netPayable: frozenRow.netSalary ?? frozenRow.netPayable ?? 0
        };
      }
      if (adjustments[key]) {
        const storedLocked = adjustments[key];
        const totalDeductions = computeAllPayrollDeductions(storedLocked);
        return {
          ...storedLocked,
          totalDeductions,
          netPayable: storedLocked.netSalary ?? storedLocked.netPayable ?? 0
        };
      }
    }
    // Prompt 4: Hourly pay type employees use approved timesheets + effective-dated employee hourly rates only
    if (emp.payType === 'Hourly') {
      const stored = adjustments[key];
      const tsPeriodKey = normalizePeriodKeyYYYYMM(selectedMonth, selectedYear);
      const calc = calculateHourlyEmployeePayroll({
        employee: emp,
        periodKey: tsPeriodKey,
        timesheets: effectiveOpsTimesheets,
        rateHistory: opsRateHistory,
        settings: payrollSettings,
        sourceMode: payrollSourceMode,
        manualAdditions: {
          approvedPaidLeave: stored?.manualPaidLeaveAddition ?? stored?.leaveSalaryAmount ?? 0,
          allowances: stored?.manualAllowanceAddition ?? 0,
          minWageAdjustment: stored?.minWageAdjustmentAmount ?? 0,
          notes: stored?.manualAdditionNotes,
        },
      });
      if ('exception' in calc) {
        return {
          id: key,
          employeeId: emp.id,
          month: selectedMonth,
          year: selectedYear,
          payType: 'Hourly',
          hourlyExcluded: true,
          hourlyExceptionReason: calc.exception.message,
          contractualBasicSalary: roundQAR(emp.basicSalary || 0),
          basicSalary: 0,
          earnedBasicSalary: 0,
          housingAllowance: 0,
          foodAllowance: 0,
          transportAllowance: 0,
          contractualOtherAllowance: 0,
          otherAllowance: 0,
          otherAllowanceEarned: 0,
          otherAllowanceDeduction: 0,
          fixedOtAllowance: 0,
          fixedOtEarned: 0,
          fixedOtDeduction: 0,
          otHoursNormal: 0,
          normalOtHours: 0,
          normalOtAmount: 0,
          otHoursSpecial: 0,
          specialOtHours: 0,
          specialOtAmount: 0,
          otHoursRamadan: 0,
          ramadanOtAmount: 0,
          otAmount: 0,
          arrearsAmount: 0,
          daysPresent: 0,
          unpaidDays: 0,
          unpaidDeduction: 0,
          gpExpiryDays: 0,
          gpExpiryAllowanceDeduction: 0,
          sickLeaveDays: 0,
          slAllowanceDeduction: 0,
          salaryAdvanceRecovery: 0,
          loanRecovery: 0,
          penaltyDeduction: 0,
          otherDeduction: 0,
          deductionNotes: calc.exception.message,
          grossEarnings: 0,
          totalDeductions: 0,
          netSalary: 0,
          netPayable: 0,
          status: 'Draft',
        };
      }
      return mapHourlyResultToAdjustmentRecord({
        employee: emp,
        month: selectedMonth,
        year: selectedYear,
        result: calc.result,
        stored,
        loans,
      });
    }

    const totalCalendarDays = getDaysInMonth(selectedMonth, selectedYear);

    // Authoritative salary resolution from career history & effective date
    const effSalary = getEffectiveEmployeeSalaryForMonth(emp, selectedMonth, selectedYear, employeeHistory);
    const basic = effSalary.basicSalary;
    const housing = effSalary.housingAllowance;
    const food = effSalary.foodAllowance;
    const transport = effSalary.transportAllowance;
    const other = effSalary.otherAllowance;
    const fixedOtAllowance = effSalary.otAllowance ?? 0;
    // Fixed contractual monthly salary (without variable/worked OT)
    const totalMonthlySalary = basic + housing + food + transport + other;

    // Helper for current payroll month boundaries
    const monthIdx = parseMonthIndex(selectedMonth);
    const monthNumStr = String(monthIdx + 1).padStart(2, '0');
    const monthStartStr = `${selectedYear}-${monthNumStr}-01`;
    const monthEndStr = `${selectedYear}-${monthNumStr}-${String(totalCalendarDays).padStart(2, '0')}`;

    // Get effective last working day & effective DOJ
    // Only honor emp.lastWorkingDay when the employee is separated/inactive/on-leave or EOSB-settled.
    const empStatusNorm = (emp.status || 'Active').toLowerCase().trim();
    const canHonorEmpLwd =
      empStatusNorm === 'inactive' ||
      empStatusNorm === 'terminated' ||
      empStatusNorm === 'resigned' ||
      empStatusNorm === 'separated' ||
      empStatusNorm === 'left' ||
      empStatusNorm === 'on leave' ||
      Boolean(emp.eosbSettled);
    const storedLastWorkDay = adjustments[key]?.lastWorkingDay;
    const effectiveLastWorkingDay = storedLastWorkDay || (canHonorEmpLwd ? emp.lastWorkingDay : undefined);
    const effectiveDoj = emp.doj;

    // Determine default unpaid/present days based on status, Date of Joining (DOJ), and lastWorkingDay
    let defaultUnpaidDays = 0;
    let startDayInMonth = 1;
    let endDayInMonth = totalCalendarDays;
    let dojProrateNote = '';

    if (effectiveDoj) {
      if (effectiveDoj > monthEndStr) {
        // Joined AFTER this payroll month -> 0 worked days
        startDayInMonth = totalCalendarDays + 1;
        dojProrateNote = `Joined after payroll month (${effectiveDoj})`;
      } else if (effectiveDoj >= monthStartStr && effectiveDoj <= monthEndStr) {
        // Joined DURING this payroll month -> auto-prorate from DOJ
        const joinDay = parseInt(effectiveDoj.split('-')[2], 10);
        startDayInMonth = Math.min(totalCalendarDays, Math.max(1, joinDay));
        dojProrateNote = `Joined mid-month on ${effectiveDoj}`;
      }
    }

    if (effectiveLastWorkingDay) {
      if (effectiveLastWorkingDay < monthStartStr) {
        endDayInMonth = 0;
      } else if (effectiveLastWorkingDay >= monthStartStr && effectiveLastWorkingDay <= monthEndStr) {
        const lastDay = parseInt(effectiveLastWorkingDay.split('-')[2], 10);
        endDayInMonth = Math.min(totalCalendarDays, Math.max(0, lastDay));
      }
    } else if (!isEmployeeRecordActive(emp) && empStatusNorm !== 'on leave') {
      endDayInMonth = 0;
    }

    const calculatedWorkedDays = Math.max(0, Math.min(totalCalendarDays, endDayInMonth - startDayInMonth + 1));
    defaultUnpaidDays = Math.max(0, totalCalendarDays - calculatedWorkedDays);

    // 1. Calculate approved unpaid leave requests overlapping with this payroll month
    const empApprovedUnpaidLeaves = leaveRequests.filter(r => 
      (r.employeeId === emp.id || r.empNo === emp.empNo) &&
      r.status === 'Approved' &&
      (r.leaveType === 'Unpaid' || (r.leaveType as string) === 'Unpaid Leave' || r.leaveType === 'Hajj')
    );

    // Calculate approved leave impact (Loss of Pay vs Paid Leave)
    const leaveImpact = calculateEmployeeLeavePayrollImpact(emp, leaveRequests, selectedMonth, selectedYear);

    const unpaidDatesSet = new Set<string>();
    empApprovedUnpaidLeaves.forEach(req => {
      const sDate = req.startDate < monthStartStr ? monthStartStr : req.startDate;
      const eDate = req.endDate > monthEndStr ? monthEndStr : req.endDate;
      if (sDate <= eDate) {
        enumerateISODates(sDate, eDate).forEach(dStr => {
          if (dStr >= monthStartStr && dStr <= monthEndStr) {
            unpaidDatesSet.add(dStr);
          }
        });
      }
    });

    // Add approved Loss of Pay dates
    leaveImpact.lopDates.forEach(d => unpaidDatesSet.add(d));

    // Nothing before DOJ or after Last Working Day counts
    if (effectiveDoj) {
      Array.from(unpaidDatesSet).forEach(d => { if (d < effectiveDoj) unpaidDatesSet.delete(d); });
    }
    if (effectiveLastWorkingDay) {
      Array.from(unpaidDatesSet).forEach(d => { if (d > effectiveLastWorkingDay) unpaidDatesSet.delete(d); });
    }

    const approvedUnpaidLeaveDays = unpaidDatesSet.size;

    // 2. Calculate live attendance records for this employee within this payroll month
    const monthAttendanceRecords = attendanceRecords.filter(r => 
      (r.employeeId === emp.id || r.empNo === emp.empNo) && 
      r.date >= monthStartStr && 
      r.date <= monthEndStr &&
      (!effectiveDoj || r.date >= effectiveDoj) &&
      (!effectiveLastWorkingDay || r.date <= effectiveLastWorkingDay)
    );

    // Full day absences: 'Absent' or 'Unpaid Leave'
    let bioAbsentCount = 0;
    let bioHalfDayCount = 0;
    monthAttendanceRecords.forEach(r => {
      if (r.status === 'Absent' || (r.status as string) === 'Unpaid Leave') {
        unpaidDatesSet.add(r.date);
        bioAbsentCount++;
      } else if (r.status === 'Half Day') {
        bioHalfDayCount++;
      }
    });

    // GP Expiry days: Present for Basic Salary only (No OT Allowance, No Monthly Allowances)
    const gpExpiryCount = monthAttendanceRecords.filter(r => 
      r.status === 'GP Expiry'
    ).length;

    // Sick Leave (SL) days: Present for Basic Salary only (No OT Allowance, No Monthly Allowances as per GP Expiry rule)
    const sickLeaveCount = monthAttendanceRecords.filter(r => 
      r.status === 'Sick Leave' || (r.status as string) === 'SL'
    ).length;

    const totalAttendanceAbsentDays = unpaidDatesSet.size + (bioHalfDayCount * 0.5);

    // Proration based on DOJ and Last Working Day
    const baseProratedUnpaidDays = Math.max(0, totalCalendarDays - calculatedWorkedDays);
    const combinedCalculatedUnpaidDays = Math.min(totalCalendarDays, baseProratedUnpaidDays + totalAttendanceAbsentDays);
    defaultUnpaidDays = combinedCalculatedUnpaidDays;

    let defaultDeductionNote = '';
    const noteParts: string[] = [];
    if (dojProrateNote) {
      noteParts.push(`${dojProrateNote} (${calculatedWorkedDays}/${totalCalendarDays} worked days)`);
    }
    if (effectiveLastWorkingDay) {
      noteParts.push(`Last working day: ${effectiveLastWorkingDay}`);
    }
    if (leaveImpact.lopDays > 0) {
      noteParts.push(`Approved Loss of Pay (LOP): ${leaveImpact.lopDays} day(s)`);
    } else if (approvedUnpaidLeaveDays > 0) {
      noteParts.push(`Approved Unpaid Leave: ${approvedUnpaidLeaveDays} day(s)`);
    }
    if (leaveImpact.paidLeaveDays > 0) {
      noteParts.push(`Approved Paid Leave: ${leaveImpact.paidLeaveDays} day(s) (Leave Salary: QAR ${leaveImpact.leaveSalaryAmount.toFixed(2)})`);
    }
    if (bioAbsentCount > 0 || bioHalfDayCount > 0) {
      const absentDetails: string[] = [];
      if (bioAbsentCount > 0) absentDetails.push(`${bioAbsentCount} full day(s) Absent`);
      if (bioHalfDayCount > 0) absentDetails.push(`${bioHalfDayCount} Half Day(s) (0.5)`);
      noteParts.push(`Attendance & Biometrics: ${absentDetails.join(', ')}`);
    }
    if (totalAttendanceAbsentDays > 0) {
      noteParts.push(`(${totalAttendanceAbsentDays}d total unpaid deduction)`);
    }
    if (gpExpiryCount > 0) {
      noteParts.push(`🛡️ GP Expiry: ${gpExpiryCount} day(s) (Basic Salary Only - OT Allowance & Monthly Allowances Excluded)`);
    }
    if (sickLeaveCount > 0) {
      noteParts.push(`🏥 Sick Leave (SL): ${sickLeaveCount} day(s) (Basic Salary Only - OT Allowance & Monthly Allowances Excluded as per GP Expiry rule)`);
    }
    if (effSalary.revisionNote) {
      noteParts.push(`💼 ${effSalary.revisionNote}`);
    } else if (effSalary.hasCareerChange && effSalary.effectiveDate) {
      noteParts.push(`💼 Career revision effective ${effSalary.effectiveDate} (${effSalary.revisionReason || 'Increment'})`);
    }
    defaultDeductionNote = noteParts.join(' | ');

    if (adjustments[key]) {
      const stored = adjustments[key];
      const sBasic = effSalary.hasCareerChange ? effSalary.basicSalary : (stored.basicSalary ?? basic);
      const sHousing = effSalary.hasCareerChange ? effSalary.housingAllowance : (stored.housingAllowance ?? housing);
      const sFood = effSalary.hasCareerChange ? effSalary.foodAllowance : (stored.foodAllowance ?? food);
      const sTransport = effSalary.hasCareerChange ? effSalary.transportAllowance : (stored.transportAllowance ?? transport);
      const contractualOther = effSalary.hasCareerChange 
        ? effSalary.otherAllowance 
        : (stored.contractualOtherAllowance !== undefined 
            ? stored.contractualOtherAllowance 
            : (stored.otherAllowance !== undefined ? stored.otherAllowance : other));

      const sBaseSalary = sBasic + sHousing + sFood + sTransport;

      // Ensure live attendance absences ALWAYS dynamically feed into unpaid days
      // If employee joined after month or left before month, force totalCalendarDays
      let unpaidDays = combinedCalculatedUnpaidDays;
      if (effectiveDoj && effectiveDoj > monthEndStr) {
        unpaidDays = totalCalendarDays;
      } else if (effectiveLastWorkingDay && effectiveLastWorkingDay < monthStartStr) {
        unpaidDays = totalCalendarDays;
      } else if (stored.unpaidDays !== undefined && stored.unpaidDays > combinedCalculatedUnpaidDays) {
        // Retain any manual extra unpaid days added in the adjustment modal
        unpaidDays = Math.min(totalCalendarDays, stored.unpaidDays);
      }

      // GP Expiry Days & Sick Leave (SL) Days (Rule: Basic Salary only, Allowances & OT excluded)
      const gpExpiryDays = stored.gpExpiryDays !== undefined ? stored.gpExpiryDays : gpExpiryCount;
      const sickLeaveDays = stored.sickLeaveDays !== undefined ? stored.sickLeaveDays : sickLeaveCount;

      // Prorate Other Allowance based on attendance and calendar days like allowance calculation
      const {
        otherAllowanceEarned,
        otherAllowanceDeduction
      } = calculateProratedOtherAllowance(
        contractualOther,
        totalCalendarDays,
        unpaidDays,
        gpExpiryDays,
        sickLeaveDays
      );
      const sOther = otherAllowanceEarned;

      const sMonthlyCoreAllowances = sHousing + sFood + sTransport;
      const dailyAllowanceRate = totalCalendarDays > 0 ? (sMonthlyCoreAllowances / totalCalendarDays) : 0;
      const gpExpiryAllowanceDeduction = stored.gpExpiryAllowanceDeduction !== undefined
        ? stored.gpExpiryAllowanceDeduction
        : Math.round(gpExpiryDays * dailyAllowanceRate * 100) / 100;
      const slAllowanceDeduction = stored.slAllowanceDeduction !== undefined
        ? stored.slAllowanceDeduction
        : Math.round(sickLeaveDays * dailyAllowanceRate * 100) / 100;

      const daysPresent = Math.max(0, totalCalendarDays - unpaidDays);

      const dailyRate = totalCalendarDays > 0 ? (sBaseSalary / totalCalendarDays) : 0;
      const unpaidDeduction = Math.round(unpaidDays * dailyRate * 100) / 100;

      // Fixed OT & Normal/Special OT via Qatar Labour Law statutory calculation
      const normHrs = stored.normalOtHours !== undefined ? stored.normalOtHours : (stored.otHoursNormal || 0);
      const specHrs = stored.specialOtHours !== undefined ? stored.specialOtHours : (stored.otHoursSpecial || 0);
      const ramHrs = stored.otHoursRamadan || 0;

      const {
        normalOtAmount,
        specialOtAmount,
        ramadanOtAmount,
        fixedOtEarned,
        fixedOtDeduction,
        variableOtTotal,
        totalOtAmount: calculatedTotalOt
      } = calculateAllOvertime({
        basicSalary: sBasic,
        fixedOtAllowance,
        totalCalendarDays,
        unpaidDays,
        gpExpiryDays,
        sickLeaveDays,
        normalOtHours: normHrs,
        specialOtHours: specHrs,
        ramadanOtHours: ramHrs
      });

      // Total OT = Prorated Fixed OT Earned + Normal/Special OT Amount based on actual hours
      let sOtAmount = calculatedTotalOt;

      // If user had manually entered a custom otAmount with 0 hours and 0 fixed OT allowance
      if (normHrs === 0 && specHrs === 0 && ramHrs === 0 && fixedOtAllowance === 0 && stored.otAmount !== undefined) {
        sOtAmount = stored.otAmount;
      }

      const arrears = Math.max(0, Number(stored.arrearsAmount) || 0);
      const safeAdvRec = Math.max(0, Number(stored.salaryAdvanceRecovery) || 0);
      const safeLoanRec = Math.max(0, Number(stored.loanRecovery) || 0);
      const safePenaltyDed = Math.max(0, Number(stored.penaltyDeduction) || 0);
      const safeOtherDed = Math.max(0, Number(stored.otherDeduction) || 0);
      const gross = Math.max(0, roundQAR((sBaseSalary - unpaidDeduction - gpExpiryAllowanceDeduction - slAllowanceDeduction) + sOther + sOtAmount + arrears));
      const totalDeductions = computeAllPayrollDeductions({
        unpaidDeduction,
        gpExpiryAllowanceDeduction,
        slAllowanceDeduction,
        otherAllowanceDeduction,
        fixedOtDeduction,
        salaryAdvanceRecovery: safeAdvRec,
        loanRecovery: safeLoanRec,
        penaltyDeduction: safePenaltyDed,
        otherDeduction: safeOtherDed
      });
      const netSalary = Math.max(0, roundQAR(gross - safeAdvRec - safeLoanRec - safePenaltyDed - safeOtherDed));

      return {
        ...stored,
        lastWorkingDay: effectiveLastWorkingDay,
        basicSalary: sBasic,
        housingAllowance: sHousing,
        foodAllowance: sFood,
        transportAllowance: sTransport,
        contractualOtherAllowance: contractualOther,
        otherAllowance: sOther,
        otherAllowanceEarned: otherAllowanceEarned,
        otherAllowanceDeduction: otherAllowanceDeduction,
        fixedOtAllowance: fixedOtAllowance,
        fixedOtEarned: fixedOtEarned,
        fixedOtDeduction: fixedOtDeduction,
        otHoursNormal: normHrs,
        normalOtHours: normHrs,
        normalOtAmount: normalOtAmount,
        otHoursSpecial: specHrs,
        specialOtHours: specHrs,
        specialOtAmount: specialOtAmount,
        otHoursRamadan: ramHrs,
        ramadanOtAmount: ramadanOtAmount,
        otAmount: sOtAmount,
        arrearsAmount: arrears,
        daysPresent,
        unpaidDays,
        unpaidDeduction,
        gpExpiryDays,
        gpExpiryAllowanceDeduction,
        sickLeaveDays,
        slAllowanceDeduction,
        deductionNotes: stored.deductionNotes || defaultDeductionNote,
        grossEarnings: gross,
        totalDeductions,
        netSalary,
        leaveSalaryDays: stored.leaveSalaryDays !== undefined ? stored.leaveSalaryDays : leaveImpact.paidLeaveDays,
        leaveSalaryAmount: stored.leaveSalaryAmount !== undefined ? stored.leaveSalaryAmount : leaveImpact.leaveSalaryAmount,
        unpaidLeaveDays: leaveImpact.lopDays
      };
    }

    // Default calculations if no manual record stored
    const empActiveLoans = loans.filter(l => l.employeeId === emp.id && l.status === 'Active');
    const selectedMonthIdx = parseMonthIndex(selectedMonth);
    const selectedMonthFormatted = `${selectedYear}-${String(selectedMonthIdx + 1).padStart(2, '0')}`;

    const getDueInstallment = (loan: LoanRecord) => {
      if (loan.status !== 'Active' || loan.remainingBalance <= 0) return 0;
      if (loan.schedule && loan.schedule.length > 0) {
        const item = loan.schedule.find(s => s.payrollMonth === selectedMonthFormatted || s.month === selectedMonthFormatted || s.month === selectedMonth);
        if (item) {
          return item.status === 'Pending' ? Math.min(item.installmentAmount, loan.remainingBalance) : 0;
        }
      }
      return Math.min(loan.monthlyInstallment, loan.remainingBalance);
    };

    const autoSalaryAdvanceRecovery = empActiveLoans
      .filter(l => l.type === 'Salary Advance' || l.type === 'Emergency Advance')
      .reduce((sum, l) => sum + getDueInstallment(l), 0);

    const autoLoanRecovery = empActiveLoans
      .filter(l => l.type === 'Personal Loan' || l.type === 'Housing Loan')
      .reduce((sum, l) => sum + getDueInstallment(l), 0);

    const unpaidDays = defaultUnpaidDays;
    const gpExpiryDays = gpExpiryCount;
    const sickLeaveDays = sickLeaveCount;
    const daysPresent = Math.max(0, totalCalendarDays - unpaidDays);

    const contractualOther = other;
    const {
      otherAllowanceEarned,
      otherAllowanceDeduction
    } = calculateProratedOtherAllowance(
      contractualOther,
      totalCalendarDays,
      unpaidDays,
      gpExpiryDays,
      sickLeaveDays
    );

    const baseSalary = basic + housing + food + transport;
    const dailyRate = totalCalendarDays > 0 ? (baseSalary / totalCalendarDays) : 0;
    const unpaidDeduction = Math.round(unpaidDays * dailyRate * 100) / 100;

    const monthlyCoreAllowances = housing + food + transport;
    const dailyAllowanceRate = totalCalendarDays > 0 ? (monthlyCoreAllowances / totalCalendarDays) : 0;
    const gpExpiryAllowanceDeduction = Math.round(gpExpiryDays * dailyAllowanceRate * 100) / 100;
    const slAllowanceDeduction = Math.round(sickLeaveDays * dailyAllowanceRate * 100) / 100;

    // Fixed OT earned is prorated based on absent/unpaid days, GP Expiry days, and Sick Leave days
    const {
      normalOtAmount,
      specialOtAmount,
      ramadanOtAmount,
      fixedOtEarned,
      fixedOtDeduction,
      variableOtTotal,
      totalOtAmount: calculatedTotalOt
    } = calculateAllOvertime({
      basicSalary: basic,
      fixedOtAllowance,
      totalCalendarDays,
      unpaidDays,
      gpExpiryDays,
      sickLeaveDays,
      normalOtHours: 0,
      specialOtHours: 0,
      ramadanOtHours: 0
    });

    const otAmount = fixedOtEarned;
    const arrearsAmount = 0;
    const gross = Math.max(0, Math.round(((baseSalary - unpaidDeduction - gpExpiryAllowanceDeduction - slAllowanceDeduction) + otherAllowanceEarned + otAmount + arrearsAmount) * 100) / 100);
    const totalDeductions = computeAllPayrollDeductions({
      unpaidDeduction,
      gpExpiryAllowanceDeduction,
      slAllowanceDeduction,
      otherAllowanceDeduction,
      fixedOtDeduction,
      salaryAdvanceRecovery: autoSalaryAdvanceRecovery,
      loanRecovery: autoLoanRecovery,
      penaltyDeduction: 0,
      otherDeduction: 0
    });
    const netSalary = Math.max(0, Math.round((gross - autoSalaryAdvanceRecovery - autoLoanRecovery) * 100) / 100);

    return {
      id: key,
      employeeId: emp.id,
      month: selectedMonth,
      year: selectedYear,
      lastWorkingDay: effectiveLastWorkingDay,
      basicSalary: basic,
      housingAllowance: housing,
      foodAllowance: food,
      transportAllowance: transport,
      contractualOtherAllowance: contractualOther,
      otherAllowance: otherAllowanceEarned,
      otherAllowanceEarned: otherAllowanceEarned,
      otherAllowanceDeduction: otherAllowanceDeduction,
      fixedOtAllowance: fixedOtAllowance,
      fixedOtEarned: fixedOtEarned,
      fixedOtDeduction: fixedOtDeduction,
      otHoursNormal: 0,
      normalOtHours: 0,
      normalOtAmount: 0,
      otHoursSpecial: 0,
      specialOtHours: 0,
      specialOtAmount: 0,
      otHoursRamadan: 0,
      ramadanOtAmount: 0,
      otAmount: otAmount,
      arrearsAmount: arrearsAmount,
      arrearsDescription: '',
      daysPresent: daysPresent,
      unpaidDays: unpaidDays,
      unpaidDeduction: unpaidDeduction,
      gpExpiryDays: gpExpiryDays,
      gpExpiryAllowanceDeduction: gpExpiryAllowanceDeduction,
      sickLeaveDays: sickLeaveDays,
      slAllowanceDeduction: slAllowanceDeduction,
      salaryAdvanceRecovery: autoSalaryAdvanceRecovery,
      loanRecovery: autoLoanRecovery,
      penaltyDeduction: 0,
      otherDeduction: 0,
      deductionNotes: defaultDeductionNote,
      grossEarnings: gross,
      totalDeductions: totalDeductions,
      netSalary: netSalary,
      status: 'Draft',
      leaveSalaryDays: leaveImpact.paidLeaveDays,
      leaveSalaryAmount: leaveImpact.leaveSalaryAmount,
      unpaidLeaveDays: leaveImpact.lopDays
    };
  };

  // State for current adjustment form inside modal
  const [adjForm, setAdjForm] = useState<PayrollAdjustmentRecord | null>(null);

  // Lock page scroll while the Payroll Adjustment window is open
  useEffect(() => {
    if (!adjustingEmp) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [adjustingEmp]);

  const handleOpenAdjustModal = (emp: Employee) => {
    if (isPeriodLocked) {
      showNotification(`Payroll for ${selectedMonth} ${selectedYear} is locked. Reopen with a reason before editing.`);
      return;
    }
    const currentAdj = getEmpAdjustment(emp);
    setAdjustingEmp(emp);
    setAdjForm({ ...currentAdj });
  };

  const handleSaveAdjustments = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjForm || !adjustingEmp) return;
    if (isPeriodLocked) {
      showNotification(`Payroll for ${selectedMonth} ${selectedYear} is locked. Reopen with a reason before saving changes.`);
      return;
    }

    const beforeAdj = getEmpAdjustment(adjustingEmp);
    const beforeNetPool = totalNetPool;

    const key = `${selectedMonth}_${selectedYear}_${adjustingEmp.id}`;

    // Prompt 4: Hourly employees keep work pay from approved timesheets; modal edits manual additions & deductions only
    if (adjustingEmp.payType === 'Hourly') {
      const tsPeriodKey = normalizePeriodKeyYYYYMM(selectedMonth, selectedYear);
      const calc = calculateHourlyEmployeePayroll({
        employee: adjustingEmp,
        periodKey: tsPeriodKey,
        timesheets: effectiveOpsTimesheets,
        rateHistory: opsRateHistory,
        settings: payrollSettings,
        sourceMode: payrollSourceMode,
        manualAdditions: {
          approvedPaidLeave: Math.max(0, Number(adjForm.manualPaidLeaveAddition) || 0),
          allowances: Math.max(0, Number(adjForm.manualAllowanceAddition) || 0),
          minWageAdjustment: Math.max(0, Number(adjForm.minWageAdjustmentAmount) || 0),
          notes: adjForm.manualAdditionNotes || undefined,
        },
      });
      if ('exception' in calc) {
        showNotification(`Cannot save hourly payroll for ${adjustingEmp.name}: ${calc.exception.message}`);
        return;
      }
      const safeAdvRec = Math.max(0, Number(adjForm.salaryAdvanceRecovery) || 0);
      const safeLoanRec = Math.max(0, Number(adjForm.loanRecovery) || 0);
      const updatedRecord = mapHourlyResultToAdjustmentRecord({
        employee: adjustingEmp,
        month: selectedMonth,
        year: selectedYear,
        result: calc.result,
        stored: {
          ...adjForm,
          salaryAdvanceRecovery: safeAdvRec,
          loanRecovery: safeLoanRec,
          penaltyDeduction: Math.max(0, Number(adjForm.penaltyDeduction) || 0),
          otherDeduction: Math.max(0, Number(adjForm.otherDeduction) || 0),
        },
        loans,
      });
      setAdjustments(prev => ({ ...prev, [key]: updatedRecord }));
      const previousStored = adjustments[key];
      const previousRecovery = previousStored
        ? (Math.max(0, Number(previousStored.salaryAdvanceRecovery) || 0) + Math.max(0, Number(previousStored.loanRecovery) || 0))
        : 0;
      const recoveryDelta = roundQAR(roundQAR(safeAdvRec + safeLoanRec) - previousRecovery);
      if (recoveryDelta > 0) applyLoanRepayment(adjustingEmp.id, recoveryDelta);
      setAdjustingEmp(null);
      setAdjForm(null);
      showNotification(`Hourly payroll adjustments saved for ${adjustingEmp.name}.`);
      return;
    }

    const totalCalendarDays = getDaysInMonth(selectedMonth, selectedYear);
    const unpaidDays = Math.min(totalCalendarDays, Math.max(0, Number(adjForm.unpaidDays) || 0));
    const gpExpiryDays = Math.min(Math.max(0, totalCalendarDays - unpaidDays), Math.max(0, Number(adjForm.gpExpiryDays) || 0));
    const sickLeaveDays = Math.min(Math.max(0, totalCalendarDays - unpaidDays - gpExpiryDays), Math.max(0, Number(adjForm.sickLeaveDays) || 0));
    const daysPresent = Math.max(0, totalCalendarDays - unpaidDays);
    const fixedOtAllowance = Math.max(0, Number(adjustingEmp.otAllowance ?? adjForm.fixedOtAllowance ?? 0) || 0);
    const normHrs = Math.max(0, Number(adjForm.normalOtHours !== undefined ? adjForm.normalOtHours : (adjForm.otHoursNormal || 0)) || 0);
    const specHrs = Math.max(0, Number(adjForm.specialOtHours !== undefined ? adjForm.specialOtHours : (adjForm.otHoursSpecial || 0)) || 0);
    const ramHrs = Math.max(0, Number(adjForm.otHoursRamadan || 0) || 0);

    const {
      normalOtAmount: calcOtNormal,
      specialOtAmount: calcOtSpecial,
      ramadanOtAmount: calcOtRamadan,
      fixedOtEarned,
      fixedOtDeduction,
      totalOtAmount: totalOt
    } = calculateAllOvertime({
      basicSalary: adjForm.basicSalary || 0,
      fixedOtAllowance,
      totalCalendarDays,
      unpaidDays,
      gpExpiryDays,
      sickLeaveDays,
      normalOtHours: normHrs,
      specialOtHours: specHrs,
      ramadanOtHours: ramHrs
    });

    const contractualOther = adjustingEmp.otherAllowance !== undefined
      ? adjustingEmp.otherAllowance
      : (adjForm.contractualOtherAllowance !== undefined
          ? adjForm.contractualOtherAllowance
          : (adjForm.otherAllowance || 0));

    const {
      otherAllowanceEarned,
      otherAllowanceDeduction
    } = calculateProratedOtherAllowance(
      contractualOther,
      totalCalendarDays,
      unpaidDays,
      gpExpiryDays,
      sickLeaveDays
    );

    const safeBasic = Math.max(0, Number(adjForm.basicSalary) || 0);
    const safeHousing = Math.max(0, Number(adjForm.housingAllowance) || 0);
    const safeFood = Math.max(0, Number(adjForm.foodAllowance) || 0);
    const safeTransport = Math.max(0, Number(adjForm.transportAllowance) || 0);
    const safeArrears = Math.max(0, Number(adjForm.arrearsAmount) || 0);
    const safeAdvRec = Math.max(0, Number(adjForm.salaryAdvanceRecovery) || 0);
    const safeLoanRec = Math.max(0, Number(adjForm.loanRecovery) || 0);
    const safePenaltyDed = Math.max(0, Number(adjForm.penaltyDeduction) || 0);
    const safeOtherDed = Math.max(0, Number(adjForm.otherDeduction) || 0);

    const baseMonthlySalary = safeBasic + safeHousing + safeFood + safeTransport;
    const monthlyCoreAllowances = safeHousing + safeFood + safeTransport;
    const dailyAllowanceRate = totalCalendarDays > 0 ? (monthlyCoreAllowances / totalCalendarDays) : 0;
    const gpExpiryAllowanceDeduction = roundQAR(gpExpiryDays * dailyAllowanceRate);
    const slAllowanceDeduction = roundQAR(sickLeaveDays * dailyAllowanceRate);

    // Calendar Days daily rate = Base Monthly Salary / Total Calendar Days in month
    const dailyRate = totalCalendarDays > 0 ? (baseMonthlySalary / totalCalendarDays) : 0;
    const calcUnpaidDeduction = roundQAR(unpaidDays * dailyRate);

    const gross = Math.max(0, roundQAR((baseMonthlySalary - calcUnpaidDeduction - gpExpiryAllowanceDeduction - slAllowanceDeduction) + otherAllowanceEarned + totalOt + safeArrears));

    const totalDeductions = computeAllPayrollDeductions({
      unpaidDeduction: calcUnpaidDeduction,
      gpExpiryAllowanceDeduction,
      slAllowanceDeduction,
      otherAllowanceDeduction,
      fixedOtDeduction,
      salaryAdvanceRecovery: safeAdvRec,
      loanRecovery: safeLoanRec,
      penaltyDeduction: safePenaltyDed,
      otherDeduction: safeOtherDed
    });
    const net = Math.max(0, roundQAR(gross - safeAdvRec - safeLoanRec - safePenaltyDed - safeOtherDed));

    const updatedRecord: PayrollAdjustmentRecord = {
      ...adjForm,
      contractualOtherAllowance: contractualOther,
      otherAllowance: otherAllowanceEarned,
      otherAllowanceEarned: otherAllowanceEarned,
      otherAllowanceDeduction: otherAllowanceDeduction,
      fixedOtAllowance: fixedOtAllowance,
      fixedOtEarned: fixedOtEarned,
      fixedOtDeduction: fixedOtDeduction,
      otHoursNormal: normHrs,
      normalOtHours: normHrs,
      normalOtAmount: calcOtNormal,
      otHoursSpecial: specHrs,
      specialOtHours: specHrs,
      specialOtAmount: calcOtSpecial,
      otHoursRamadan: ramHrs,
      ramadanOtAmount: calcOtRamadan,
      daysPresent: daysPresent,
      unpaidDays: unpaidDays,
      gpExpiryDays: gpExpiryDays,
      gpExpiryAllowanceDeduction: gpExpiryAllowanceDeduction,
      sickLeaveDays: sickLeaveDays,
      slAllowanceDeduction: slAllowanceDeduction,
      otAmount: totalOt,
      unpaidDeduction: calcUnpaidDeduction,
      grossEarnings: gross,
      totalDeductions: totalDeductions,
      netSalary: net
    };

    const diffSpec: Array<[keyof PayrollAdjustmentRecord, string]> = [
      ['basicSalary', 'Basic Salary'],
      ['daysPresent', 'Days Present'],
      ['unpaidDays', 'Unpaid Days'],
      ['normalOtHours', 'Normal OT Hours'],
      ['specialOtHours', 'Special OT Hours'],
      ['arrearsAmount', 'Arrears'],
      ['salaryAdvanceRecovery', 'Salary Advance Recovery'],
      ['loanRecovery', 'Loan Recovery'],
      ['penaltyDeduction', 'Penalty Deduction'],
      ['otherDeduction', 'Other Deduction'],
      ['grossEarnings', 'Gross Earnings'],
      ['totalDeductions', 'Total Deductions'],
      ['netSalary', 'Net Salary']
    ];
    const diffs: PayrollFieldDiff[] = [];
    diffSpec.forEach(([fieldKey, label]) => {
      const oldV = Number((beforeAdj as any)[fieldKey] ?? 0);
      const newV = Number((updatedRecord as any)[fieldKey] ?? 0);
      if (Math.abs(oldV - newV) > 0.005) {
        diffs.push({
          field: String(fieldKey),
          label,
          oldValue: Math.round(oldV * 100) / 100,
          newValue: Math.round(newV * 100) / 100
        });
      }
    });

    setAdjustments(prev => ({
      ...prev,
      [key]: updatedRecord
    }));

    const afterNetPool = Math.round((beforeNetPool - Number(beforeAdj.netSalary || 0) + net) * 100) / 100;
    appendPayrollAuditLog?.({
      periodKey: `${selectedMonth}_${selectedYear}`,
      month: selectedMonth,
      year: selectedYear,
      action: 'ADJUSTMENT_EDIT',
      employeeId: adjustingEmp.id,
      employeeNo: adjustingEmp.empNo,
      employeeName: adjustingEmp.name,
      beforeNetPool,
      afterNetPool,
      diffs,
      reason: updatedRecord.deductionNotes || updatedRecord.notes || 'Individual payroll adjustment saved',
      summary: diffs.length > 0
        ? `Updated ${adjustingEmp.name} (#${adjustingEmp.empNo}): ${diffs.map(d => `${d.label} ${d.oldValue}→${d.newValue}`).join(', ')}`
        : `Saved payroll record for ${adjustingEmp.name} (#${adjustingEmp.empNo}).`
    });

    // Apply only incremental delta to loan/advance outstanding balances to prevent double-deduction on re-save
    const previousStored = adjustments[key];
    const previousRecovery = previousStored
      ? (Math.max(0, Number(previousStored.salaryAdvanceRecovery) || 0) + Math.max(0, Number(previousStored.loanRecovery) || 0))
      : 0;
    const totalAdvanceAndLoanRecovery = roundQAR(safeAdvRec + safeLoanRec);
    const recoveryDelta = roundQAR(totalAdvanceAndLoanRecovery - previousRecovery);
    if (recoveryDelta > 0) {
      applyLoanRepayment(adjustingEmp.id, recoveryDelta);
    }

    setAdjustingEmp(null);
    setAdjForm(null);
    showNotification(
      recoveryDelta > 0
        ? `Payroll adjustments saved for ${adjustingEmp.name}! Loan balances updated by QAR ${recoveryDelta.toFixed(2)}.`
        : `Payroll adjustments saved for ${adjustingEmp.name}!`
    );
  };

  // Aggregates calculation across eligible employees.
  // When a period is Locked (Approved by GM), reconstruct personnel list strictly from the frozen lockedSnapshot
  // so edits to the live Employee Directory never alter historical locked payroll figures.
  const eligibleEmployees = useMemo(() => {
    const snap = currentPayrollApproval.lockedSnapshot;
    if (isPeriodLocked && snap?.employeeIds && snap.employeeIds.length > 0) {
      return snap.employeeIds.map(id => {
        const liveEmp = employees.find(e => e.id === id);
        const meta = snap.employeeMeta?.[id];
        const row = snap.rows?.[id];
        if (liveEmp && !meta) {
          return withEffectiveProjectForPeriod(liveEmp, selectedMonth, selectedYear, employeeHistory, employeeChangeLogs, undefined, projects);
        }
        const rebuilt = {
          ...(liveEmp || {}),
          id,
          empNo: meta?.empNo || liveEmp?.empNo || '',
          name: meta?.name || liveEmp?.name || 'Employee',
          qid: meta?.qid ?? liveEmp?.qid ?? '',
          designation: meta?.designation ?? liveEmp?.designation ?? '',
          department: meta?.department ?? liveEmp?.department ?? '',
          project: meta?.project ?? liveEmp?.project ?? '',
          category: (meta?.category as any) || liveEmp?.category || 'Worker',
          payrollHead: meta?.payrollHead || (liveEmp as any)?.payrollHead,
          doj: meta?.doj ?? liveEmp?.doj ?? '',
          lastWorkingDay: meta?.lastWorkingDay ?? row?.lastWorkingDay ?? liveEmp?.lastWorkingDay,
          bankName: meta?.bankName ?? liveEmp?.bankName ?? '',
          bankShortCode: meta?.bankShortCode ?? liveEmp?.bankShortCode,
          iban: meta?.iban ?? liveEmp?.iban ?? '',
          basicSalary: row?.contractualBasicSalary ?? row?.basicSalary ?? liveEmp?.basicSalary ?? 0,
          housingAllowance: row?.housingAllowance ?? liveEmp?.housingAllowance ?? 0,
          foodAllowance: row?.foodAllowance ?? liveEmp?.foodAllowance ?? 0,
          transportAllowance: row?.transportAllowance ?? liveEmp?.transportAllowance ?? 0,
          otherAllowance: row?.contractualOtherAllowance ?? row?.otherAllowance ?? liveEmp?.otherAllowance ?? 0,
          otAllowance: row?.fixedOtAllowance ?? liveEmp?.otAllowance ?? 0,
          status: liveEmp?.status || 'Active',
          leaveBalance: liveEmp?.leaveBalance || { annual: 21, sick: 14, emergency: 5, other: 0 }
        } as Employee;
        return withEffectiveProjectForPeriod(rebuilt, selectedMonth, selectedYear, employeeHistory, employeeChangeLogs, meta, projects);
      });
    }

    const mIdx = parseMonthIndex(selectedMonth);
    const monthStart = `${selectedYear}-${String(mIdx + 1).padStart(2, '0')}-01`;
    return employees
      .filter(emp => {
        const isLiveStatus = isEmployeeRecordActive(emp);
        const isLeaver = !isLiveStatus || !!emp.eosbSettled;
        if (emp.lastWorkingDay && isLeaver) return emp.lastWorkingDay >= monthStart;
        return isLiveStatus;
      })
      .map(emp => withEffectiveProjectForPeriod(emp, selectedMonth, selectedYear, employeeHistory, employeeChangeLogs, undefined, projects));
  }, [employees, selectedMonth, selectedYear, isPeriodLocked, currentPayrollApproval, employeeHistory, employeeChangeLogs, projects]);

  const { processedRecords, hourlyExceptions, belowMinWageFlags } = useMemo(() => {
    const records: Array<{
      emp: Employee;
      adj: PayrollAdjustmentRecord;
      fixedAllowances: number;
      allowances: number;
      deductions: number;
      netPay: number;
    }> = [];
    const exceptions: HourlyPayrollException[] = [];
    const minWageFlags: BelowMinWageFlagItem[] = [];
    const tsPeriodKey = normalizePeriodKeyYYYYMM(selectedMonth, selectedYear);

    for (const emp of eligibleEmployees) {
      const adj = getEmpAdjustment(emp);
      if (adj.hourlyExcluded) {
        exceptions.push({
          employeeId: emp.id,
          empNo: emp.empNo,
          employeeName: emp.name,
          periodKey: tsPeriodKey,
          code: (adj.hourlyExceptionReason || '').includes('rate')
            ? 'MISSING_RATE'
            : (adj.hourlyExceptionReason || '').includes('No timesheet')
            ? 'NO_TIMESHEET'
            : 'UNAPPROVED_TIMESHEET',
          message: adj.hourlyExceptionReason || 'Excluded from hourly payroll run.',
        });
        continue;
      }
      if (adj.payType === 'Hourly' && adj.belowMinimumWage) {
        minWageFlags.push({
          employeeId: emp.id,
          empNo: emp.empNo,
          employeeName: emp.name,
          grossPayQAR: adj.grossEarnings ?? 0,
          thresholdQAR: adj.minWageThresholdQAR ?? 0,
          shortfallQAR: adj.minWageShortfallQAR ?? 0,
        });
      }
      const fixedAllowances = adj.housingAllowance + adj.foodAllowance + adj.transportAllowance + adj.otherAllowance;
      // For WPS and bank files, Allowances represents all non-basic gross additions (Allowances + OT + Arrears + Paid Leave)
      const allowances = fixedAllowances + adj.otAmount + (adj.arrearsAmount || 0) + (adj.payType === 'Hourly' ? (adj.leaveSalaryAmount || 0) : 0);
      const deductions = adj.totalDeductions;
      records.push({
        emp,
        adj,
        fixedAllowances,
        allowances,
        deductions,
        netPay: adj.netSalary,
      });
    }
    return { processedRecords: records, hourlyExceptions: exceptions, belowMinWageFlags: minWageFlags };
  }, [
    eligibleEmployees,
    selectedMonth,
    selectedYear,
    isPeriodLocked,
    currentPayrollApproval,
    adjustments,
    employeeHistory,
    leaveRequests,
    attendanceRecords,
    loans,
    effectiveOpsTimesheets,
    payrollSourceMode,
    opsRateHistory,
    payrollSettings
  ]);

  const {
    totalBasicPool,
    totalAllowancesPool,
    totalOtPool,
    totalArrearsPool,
    totalGrossPool,
    totalDeductionsPool,
    totalNetPool,
    totalAttendanceUnpaidDaysPool,
    totalAttendanceDeductionsPool
  } = useMemo(() => {
    let basic = 0;
    let allow = 0;
    let ot = 0;
    let arrears = 0;
    let gross = 0;
    let ded = 0;
    let net = 0;
    let unpaidDays = 0;
    let unpaidDed = 0;
    for (const { adj, allowances, deductions, netPay } of processedRecords) {
      basic += adj.contractualBasicSalary ?? adj.basicSalary ?? 0;
      allow += allowances;
      ot += adj.otAmount;
      arrears += adj.arrearsAmount;
      gross += adj.grossEarnings ?? adj.totalEarnings ?? 0;
      ded += deductions;
      net += netPay;
      unpaidDays += adj.unpaidDays || 0;
      unpaidDed += adj.unpaidDeduction || 0;
    }
    return {
      totalBasicPool: basic,
      totalAllowancesPool: allow,
      totalOtPool: ot,
      totalArrearsPool: arrears,
      totalGrossPool: gross,
      totalDeductionsPool: ded,
      totalNetPool: net,
      totalAttendanceUnpaidDaysPool: unpaidDays,
      totalAttendanceDeductionsPool: unpaidDed
    };
  }, [processedRecords]);

  // Filtered preparation records for worksheet view based on search query
  const filteredProcessedRecords = useMemo(() => {
    const q = searchPayrollTerm.trim().toLowerCase();
    if (!q) return processedRecords;
    return processedRecords.filter(({ emp }) => {
      return (
        emp.name.toLowerCase().includes(q) ||
        emp.empNo.toLowerCase().includes(q) ||
        (emp.qid || '').includes(q) ||
        (emp.department || '').toLowerCase().includes(q) ||
        (emp.designation || '').toLowerCase().includes(q) ||
        (emp.project || '').toLowerCase().includes(q)
      );
    });
  }, [processedRecords, searchPayrollTerm]);

  // ---------------------------------------------------------
  // MONTHLY OVERTIME (OT) BATCH UPLOAD & ENGINE STATE
  // ---------------------------------------------------------
  const [parsedOtRows, setParsedOtRows] = useState<ParsedMonthlyOtRow[]>([]);
  const [parsedOtResult, setParsedOtResult] = useState<MonthlyOtParseResult | null>(null);
  const [stagingFilterTab, setStagingFilterTab] = useState<'all' | 'with_ot' | 'zero_ot'>('all');
  const [otUploadRawText, setOtUploadRawText] = useState('');
  const [isParsingOt, setIsParsingOt] = useState(false);
  const [searchOtRegisterTerm, setSearchOtRegisterTerm] = useState('');
  const [editingOtRecordId, setEditingOtRecordId] = useState<string | null>(null);
  const [inlineOtHours, setInlineOtHours] = useState<{ normal: number; special: number; ramadan: number }>({ normal: 0, special: 0, ramadan: 0 });

  // Get active overtime records for the currently selected month and year
  const currentMonthOtRecords = useMemo(() => {
    return monthlyOvertimeRecords.filter(r => r.month === selectedMonth && r.year === selectedYear);
  }, [monthlyOvertimeRecords, selectedMonth, selectedYear]);

  const currentMonthOtCount = currentMonthOtRecords.length;

  // Download tailored Monthly OT CSV Template with sanitization
  const handleDownloadMonthlyOtTemplate = () => {
    const totalCalDays = getDaysInMonth(selectedMonth, selectedYear);
    let csv = "Employee ID,QID,Employee Name,Department,Project,Basic Salary,Hourly Basic Wage (QAR/hr),Normal OT Hours (1.25x),Holiday & Friday OT Hours (1.50x),Ramadan OT Hours (1.25x),Direct OT Amount Override (QAR),Site / Project Remarks\n";

    employees.filter(isEmployeeRecordActive).forEach(rawEmp => {
      const emp = withEffectiveProjectForPeriod(rawEmp, selectedMonth, selectedYear, employeeHistory, employeeChangeLogs, undefined, projects);
      const eff = getEffectiveEmployeeSalaryForMonth(emp, selectedMonth, selectedYear, employeeHistory);
      const basic = eff.basicSalary || 0;
      const hourlyBase = totalCalDays > 0 ? (basic / totalCalDays / 8) : 0;
      const empNoCell = sanitizeCsvCell(emp.empNo, true);
      const qidCell = sanitizeCsvCell(emp.qid || '', true);
      const nameCell = sanitizeCsvCell((emp.name || '').replace(/[\r\n]+/g, ' ').trim(), true);
      const deptCell = sanitizeCsvCell((emp.department || 'Operations Division').replace(/[\r\n]+/g, ' ').trim(), true);
      const projCell = sanitizeCsvCell((emp.project || 'General Operations').replace(/[\r\n]+/g, ' ').trim(), true);
      const remarksCell = sanitizeCsvCell(`${selectedMonth} ${selectedYear} Site Overtime`, true);
      csv += `${empNoCell},${qidCell},${nameCell},${deptCell},${projCell},${basic},${hourlyBase.toFixed(2)},0,0,0,0,${remarksCell}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${getCompanySlug(company?.name)}_Monthly_Overtime_Template_${selectedMonth}_${selectedYear}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Parse Monthly OT CSV/Text using robust RFC 4180 parser and calculation engine
  const handleParseMonthlyOtString = (content: string) => {
    setIsParsingOt(true);
    const totalCalDays = getDaysInMonth(selectedMonth, selectedYear);
    const result = parseMonthlyOvertimeCsvData(
      content,
      totalCalDays,
      employees,
      adjustments,
      selectedMonth,
      selectedYear
    );
    setParsedOtRows(result.rows);
    setParsedOtResult(result);
    setIsParsingOt(false);
  };

  const handleMonthlyOtFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = evt.target?.result as string;
      setOtUploadRawText(text);
      handleParseMonthlyOtString(text);
    };
    reader.readAsText(file);
  };

  const handleApplyMonthlyOt = (onlyWithWorkedHours: boolean = false) => {
    if (isPeriodLocked) {
      showNotification(`Payroll for ${selectedMonth} ${selectedYear} is locked. Reopen with a reason before uploading OT.`);
      return;
    }
    if (parsedOtRows.length === 0) return;
    const targetRows = onlyWithWorkedHours
      ? parsedOtRows.filter(r => r.matchedEmp && r.hasWorkedOt)
      : parsedOtRows.filter(r => r.matchedEmp);

    if (targetRows.length === 0) {
      showNotification('No matched employees found in selection to apply.');
      return;
    }

    const beforeNetPool = totalNetPool;
    const otRecordsToUpload = targetRows.map(r => ({
      month: selectedMonth,
      year: selectedYear,
      employeeId: r.matchedEmp!.id,
      empNo: r.matchedEmp!.empNo,
      employeeName: r.matchedEmp!.name,
      department: r.matchedEmp!.department,
      project: r.matchedEmp!.project,
      basicSalary: r.basicSalary,
      hourlyRate: r.hourlyRate,
      normalOtHours: r.normalOtHours,
      normalOtAmount: r.normalOtAmount,
      specialOtHours: r.specialOtHours,
      specialOtAmount: r.specialOtAmount,
      ramadanOtHours: r.ramadanOtHours,
      ramadanOtAmount: r.ramadanOtAmount,
      fixedOtAllowance: r.fixedOtAllowance,
      fixedOtEarned: r.fixedOtEarned,
      workedOtAmount: r.workedOtAmount,
      totalOtHours: r.totalOtHours,
      totalOtAmount: r.totalOtAmount,
      notes: r.notes || `${selectedMonth} ${selectedYear} Monthly OT Upload`
    }));

    uploadMonthlyOvertime(selectedMonth, selectedYear, otRecordsToUpload);
    const workedOtTotal = targetRows.reduce((a, b) => a + b.workedOtAmount, 0);
    const netDelta = targetRows.reduce((sum, r) => {
      const existingOt = adjustments[`${selectedMonth}_${selectedYear}_${r.matchedEmp!.id}`]?.otAmount ?? 0;
      return sum + (r.totalOtAmount - existingOt);
    }, 0);
    const afterNetPool = Math.round((beforeNetPool + netDelta) * 100) / 100;

    appendPayrollAuditLog?.({
      periodKey: `${selectedMonth}_${selectedYear}`,
      month: selectedMonth,
      year: selectedYear,
      action: 'OVERTIME_UPLOAD',
      beforeNetPool,
      afterNetPool,
      reason: `Applied Monthly OT batch (${targetRows.length} staff)`,
      summary: `Uploaded Monthly OT for ${targetRows.length} staff in ${selectedMonth} ${selectedYear} (Worked OT: QAR ${workedOtTotal.toFixed(2)}).`
    });

    showNotification(`Successfully applied monthly Overtime for ${targetRows.length} employees to ${selectedMonth} ${selectedYear} Payroll! (Worked OT: QAR ${workedOtTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`);
    setParsedOtRows([]);
    setParsedOtResult(null);
    setOtUploadRawText('');
  };

  const handleExportMonthlyOtCsv = () => {
    if (currentMonthOtRecords.length === 0) {
      showNotification(`No uploaded overtime records found for ${selectedMonth} ${selectedYear}.`);
      return;
    }

    let csv = "Employee ID,QID,Employee Name,Department,Project,Basic Salary (QAR),Statutory Hourly Rate (QAR),Normal OT Hours (1.25x),Normal OT Amount (QAR),Friday/Holiday OT Hours (1.50x),Friday/Holiday OT Amount (QAR),Ramadan OT Hours,Total OT Hours,Worked Overtime Pay (QAR),Fixed OT Allowance (QAR),Total Payroll Overtime (QAR),Uploaded Date,Uploaded By,Notes\n";

    currentMonthOtRecords.forEach(r => {
      const emp = employees.find(e => e.id === r.employeeId);
      const empNoCell = sanitizeCsvCell(r.empNo, true);
      const qidCell = sanitizeCsvCell(emp?.qid || '', true);
      const nameCell = sanitizeCsvCell((r.employeeName || '').replace(/[\r\n]+/g, ' '), true);
      const deptCell = sanitizeCsvCell((r.department || '').replace(/[\r\n]+/g, ' '), true);
      const projCell = sanitizeCsvCell((r.project || '').replace(/[\r\n]+/g, ' '), true);
      const workedOt = r.workedOtAmount !== undefined ? r.workedOtAmount : roundQAR((r.normalOtAmount || 0) + (r.specialOtAmount || 0) + (r.ramadanOtAmount || 0));
      const fixedOt = r.fixedOtEarned !== undefined ? r.fixedOtEarned : (r.fixedOtAllowance || 0);
      const uploadedByCell = sanitizeCsvCell(r.uploadedBy || '', true);
      const notesCell = sanitizeCsvCell(r.notes || '', true);

      csv += `${empNoCell},${qidCell},${nameCell},${deptCell},${projCell},${r.basicSalary},${r.hourlyRate.toFixed(2)},${r.normalOtHours},${r.normalOtAmount.toFixed(2)},${r.specialOtHours},${r.specialOtAmount.toFixed(2)},${r.ramadanOtHours || 0},${r.totalOtHours},${workedOt.toFixed(2)},${fixedOt.toFixed(2)},${r.totalOtAmount.toFixed(2)},"${r.uploadedAt.split('T')[0]}",${uploadedByCell},${notesCell}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${getCompanySlug(company?.name)}_Overtime_Register_${selectedMonth}_${selectedYear}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // ---------------------------------------------------------
  // BULK UPLOAD MODULE STATE & PARSER
  // ---------------------------------------------------------
  const [bulkRawText, setBulkRawText] = useState('');
  interface BulkParsedRow {
    empNo: string;
    qid: string;
    empName: string;
    matchedEmp?: Employee;
    attendanceDays: number;
    sickLeaveDays: number;
    gpExpiryDays: number;
    normalOtHours: number;
    fridayOtHours: number;
    ramadanOtHours: number;
    arrears: number;
    salaryAdvanceDeduction: number;
    loanDeduction: number;
    penaltyDeduction: number;
    otherDeduction: number;
    notes: string;

    // Computed Preview
    basic: number;
    normalOtAmount: number;
    specialOtAmount: number;
    ramadanOtAmount: number;
    fixedOtEarned: number;
    fixedOtDeduction: number;
    totalOtAmount: number;
    unpaidDays: number;
    unpaidDeduction: number;
    otherAllowanceDeduction: number;
    slAllowanceDeduction: number;
    gpExpiryAllowanceDeduction: number;
    totalDeductions: number;
    grossPay: number;
    netPay: number;
    status: 'Matched' | 'Employee Not Found';
  }

  const [parsedBulkData, setParsedBulkData] = useState<BulkParsedRow[]>([]);
  const [isParsingBulk, setIsParsingBulk] = useState(false);

  // Generate Sample CSV Template for Download
  const handleDownloadSampleCsv = () => {
    const { totalWorkingDays } = workingDaysDetails;
    let csv = "Employee ID,QID,Employee Name,Attendance Days,Sick Leave (SL) Days,GP Expiry Days,Normal OT Hours,Holiday & Friday OT Hours,Ramadan OT Hours,Arrears,Salary Advance Deduction,Loan Deduction,Penalty Deduction,Other Deductions,Notes\n";
    
    employees.filter(isEmployeeRecordActive).forEach(emp => {
      // Find active loans for template default installment suggestion
      const empActiveLoans = loans.filter(l => l.employeeId === emp.id && l.status === 'Active');
      const defaultAdvance = empActiveLoans
        .filter(l => l.type === 'Salary Advance' || l.type === 'Emergency Advance')
        .reduce((sum, l) => sum + Math.min(l.monthlyInstallment, l.remainingBalance), 0);
      const defaultLoan = empActiveLoans
        .filter(l => l.type === 'Personal Loan' || l.type === 'Housing Loan')
        .reduce((sum, l) => sum + Math.min(l.monthlyInstallment, l.remainingBalance), 0);

      csv += `${sanitizeCsvCell(emp.empNo, true)},${sanitizeCsvCell(emp.qid || '', true)},${sanitizeCsvCell(emp.name, true)},${totalWorkingDays},0,0,0,0,0,0,${defaultAdvance},${defaultLoan},0,0,"Monthly regular shift & OT"\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${getCompanySlug(company?.name)}_Bulk_Attendance_OT_Template_${selectedMonth}_${selectedYear}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Handle CSV file selection or direct text parse
  const handleParseCsvString = (content: string) => {
    setIsParsingBulk(true);
    const totalCalendarDays = getDaysInMonth(selectedMonth, selectedYear);
    const lines = content.split(/\r?\n/).filter(line => line.trim().length > 0);
    const rows: BulkParsedRow[] = [];

    // Check header line if present
    const firstLine = lines[0] || '';
    const hasHeader = firstLine.toLowerCase().includes('emp') || 
                      firstLine.toLowerCase().includes('qid') || 
                      firstLine.toLowerCase().includes('name') || 
                      firstLine.toLowerCase().includes('attend') ||
                      firstLine.toLowerCase().includes('ot');
    const headerCols = hasHeader 
      ? (firstLine.match(/(".*?"|[^",\s]+)(?=\s*,|\s*$)/g) || firstLine.split(',')).map(c => c.replace(/^"|"$/g, '').trim().toLowerCase()) 
      : [];

    const findColIdx = (patterns: string[], fallbackIdx: number) => {
      if (!hasHeader) return fallbackIdx;
      const idx = headerCols.findIndex(h => patterns.some(p => h.includes(p)));
      return idx >= 0 ? idx : fallbackIdx;
    };

    const is15ColFormat = hasHeader ? headerCols.length >= 14 : true;

    const empNoIdx = findColIdx(['emp no', 'empid', 'emp_id', 'employee id', 'emp code', 'code'], 0);
    const qidIdx = findColIdx(['qid', 'qatar id'], 1);
    const nameIdx = findColIdx(['emp name', 'employee name', 'name'], 2);
    const attDaysIdx = findColIdx(['attendance days', 'attend', 'present days', 'worked days', 'days present', 'days'], 3);
    const slDaysIdx = findColIdx(['sick leave', 'sick', 'sl days', 'sl'], is15ColFormat ? 4 : -1);
    const gpDaysIdx = findColIdx(['gp expiry', 'gp days', 'gate pass', 'gp'], is15ColFormat ? 5 : -1);
    const normOtIdx = findColIdx(['normal ot', 'standard ot', 'normal', '1.25', '125%'], is15ColFormat ? 6 : 4);
    const friOtIdx = findColIdx(['friday', 'holiday', 'special ot', '1.5', '150%'], is15ColFormat ? 7 : 5);
    const ramOtIdx = findColIdx(['ramadan', 'fasting'], is15ColFormat ? 8 : 6);
    const arrearsIdx = findColIdx(['arrear', 'backpay'], is15ColFormat ? 9 : 7);
    const advanceIdx = findColIdx(['advance', 'salary advance'], is15ColFormat ? 10 : 8);
    const loanIdx = findColIdx(['loan', 'installment'], is15ColFormat ? 11 : 9);
    const penaltyIdx = findColIdx(['penalty', 'fine'], is15ColFormat ? 12 : 10);
    const otherIdx = findColIdx(['other ded', 'other', 'misc'], is15ColFormat ? 13 : 11);
    const notesIdx = findColIdx(['note', 'remark', 'desc'], is15ColFormat ? 14 : 12);

    const startIndex = hasHeader ? 1 : 0;

    for (let i = startIndex; i < lines.length; i++) {
      const line = lines[i];
      // Regex CSV line split respecting quotes
      const cols = line.match(/(".*?"|[^",\s]+)(?=\s*,|\s*$)/g) || line.split(',');
      const cleanCols = cols.map(c => c.replace(/^"|"$/g, '').trim());

      if (cleanCols.length < 1) continue;

      const empNoInput = cleanCols[empNoIdx] || '';
      const qidInput = cleanCols[qidIdx] || '';
      const empNameInput = cleanCols[nameIdx] || '';

      // Match employee by empNo or QID or Name
      const matchedEmp = employees.find(e => 
        (empNoInput && e.empNo.trim().toLowerCase() === empNoInput.toLowerCase()) ||
        (qidInput && e.qid && e.qid.trim() === qidInput) ||
        (empNameInput && e.name.toLowerCase().includes(empNameInput.toLowerCase()))
      );

      const parsedDays = attDaysIdx >= 0 ? parseFloat(cleanCols[attDaysIdx]) : totalCalendarDays;
      const attendanceDays = isNaN(parsedDays) ? totalCalendarDays : Math.min(totalCalendarDays, Math.max(0, parsedDays));
      const sickLeaveDays = slDaysIdx >= 0
        ? Math.min(Math.max(0, totalCalendarDays - attendanceDays), Math.max(0, parseFloat(cleanCols[slDaysIdx]) || 0))
        : 0;
      const gpExpiryDays = gpDaysIdx >= 0
        ? Math.min(Math.max(0, totalCalendarDays - attendanceDays - sickLeaveDays), Math.max(0, parseFloat(cleanCols[gpDaysIdx]) || 0))
        : 0;
      const normalOtHours = normOtIdx >= 0 ? Math.max(0, parseFloat(cleanCols[normOtIdx]) || 0) : 0;
      const fridayOtHours = friOtIdx >= 0 ? Math.max(0, parseFloat(cleanCols[friOtIdx]) || 0) : 0;
      const ramadanOtHours = ramOtIdx >= 0 ? Math.max(0, parseFloat(cleanCols[ramOtIdx]) || 0) : 0;
      const arrears = arrearsIdx >= 0 ? Math.max(0, parseFloat(cleanCols[arrearsIdx]) || 0) : 0;
      const salaryAdvanceDeduction = advanceIdx >= 0 ? Math.max(0, parseFloat(cleanCols[advanceIdx]) || 0) : 0;
      const loanDeduction = loanIdx >= 0 ? Math.max(0, parseFloat(cleanCols[loanIdx]) || 0) : 0;
      const penaltyDeduction = penaltyIdx >= 0 ? Math.max(0, parseFloat(cleanCols[penaltyIdx]) || 0) : 0;
      const otherDeduction = otherIdx >= 0 ? Math.max(0, parseFloat(cleanCols[otherIdx]) || 0) : 0;
      const notes = notesIdx >= 0 ? (cleanCols[notesIdx] || '') : '';

      const effSalary = matchedEmp
        ? getEffectiveEmployeeSalaryForMonth(matchedEmp, selectedMonth, selectedYear, employeeHistory)
        : null;
      const basic = effSalary ? effSalary.basicSalary : 0;
      const housing = effSalary ? effSalary.housingAllowance : 0;
      const food = effSalary ? effSalary.foodAllowance : 0;
      const transport = effSalary ? effSalary.transportAllowance : 0;
      const contractualOther = effSalary ? effSalary.otherAllowance : 0;
      const fixedOtAllowance = effSalary ? (effSalary.otAllowance ?? 0) : 0;

      // Match getEmpAdjustment formula: core base salary = Basic + Housing + Food + Transport; Other Allowance is prorated separately
      const baseMonthlySalary = basic + housing + food + transport;
      const monthlyCoreAllowances = housing + food + transport;
      const dailyAllowanceRate = totalCalendarDays > 0 ? (monthlyCoreAllowances / totalCalendarDays) : 0;

      // Unpaid days calculation
      const unpaidDays = Math.max(0, totalCalendarDays - (attendanceDays + sickLeaveDays + gpExpiryDays));

      const {
        otherAllowanceEarned,
        otherAllowanceDeduction
      } = calculateProratedOtherAllowance(
        contractualOther,
        totalCalendarDays,
        unpaidDays,
        gpExpiryDays,
        sickLeaveDays
      );

      // Rule: Apply GP Expiry same rule to Sick Leave (SL): Consider only Basic salary for the day and not consider any other allowances
      const slAllowanceDeduction = roundQAR(sickLeaveDays * dailyAllowanceRate);
      const gpExpiryAllowanceDeduction = roundQAR(gpExpiryDays * dailyAllowanceRate);

      // OT Calculation as per system rule:
      // Normal OT (1.25x), Holiday & Friday OT (1.50x), Ramadan OT (1.25x), and Prorated Contractual Fixed OT
      const {
        normalOtAmount,
        specialOtAmount,
        ramadanOtAmount,
        fixedOtEarned,
        fixedOtDeduction,
        totalOtAmount
      } = calculateAllOvertime({
        basicSalary: basic,
        fixedOtAllowance,
        totalCalendarDays,
        unpaidDays,
        gpExpiryDays,
        sickLeaveDays,
        normalOtHours,
        specialOtHours: fridayOtHours,
        ramadanOtHours
      });

      const dailyRate = totalCalendarDays > 0 ? (baseMonthlySalary / totalCalendarDays) : 0;
      const unpaidDeduction = roundQAR(unpaidDays * dailyRate);

      const totalDeductions = computeAllPayrollDeductions({
        unpaidDeduction,
        gpExpiryAllowanceDeduction,
        slAllowanceDeduction,
        otherAllowanceDeduction,
        fixedOtDeduction,
        salaryAdvanceRecovery: salaryAdvanceDeduction,
        loanRecovery: loanDeduction,
        penaltyDeduction,
        otherDeduction
      });
      const grossPay = Math.max(
        0,
        roundQAR((baseMonthlySalary - unpaidDeduction - gpExpiryAllowanceDeduction - slAllowanceDeduction) + otherAllowanceEarned + totalOtAmount + arrears)
      );
      const netPay = Math.max(0, roundQAR(grossPay - salaryAdvanceDeduction - loanDeduction - penaltyDeduction - otherDeduction));

      rows.push({
        empNo: empNoInput || (matchedEmp ? matchedEmp.empNo : 'N/A'),
        qid: qidInput || (matchedEmp ? matchedEmp.qid : 'N/A'),
        empName: matchedEmp ? matchedEmp.name : (empNameInput || 'Unknown'),
        matchedEmp,
        attendanceDays,
        sickLeaveDays,
        gpExpiryDays,
        normalOtHours,
        fridayOtHours,
        ramadanOtHours,
        arrears,
        salaryAdvanceDeduction,
        loanDeduction,
        penaltyDeduction,
        otherDeduction,
        notes,
        basic,
        normalOtAmount,
        specialOtAmount,
        ramadanOtAmount,
        fixedOtEarned,
        fixedOtDeduction,
        totalOtAmount,
        unpaidDays,
        unpaidDeduction,
        otherAllowanceDeduction,
        slAllowanceDeduction,
        gpExpiryAllowanceDeduction,
        totalDeductions,
        grossPay,
        netPay,
        status: matchedEmp ? 'Matched' : 'Employee Not Found'
      });
    }

    setParsedBulkData(rows);
    setIsParsingBulk(false);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = evt.target?.result as string;
      setBulkRawText(text);
      handleParseCsvString(text);
    };
    reader.readAsText(file);
  };

  // Apply Bulk Data to Payroll & Auto Update Loans
  const handleApplyBulkPayroll = () => {
    if (isPeriodLocked) {
      showNotification(`Payroll for ${selectedMonth} ${selectedYear} is locked. Reopen with a reason before bulk uploading.`);
      return;
    }
    if (parsedBulkData.length === 0) return;

    const beforeNetPool = totalNetPool;
    const newAdjustments = { ...adjustments };
    let matchedCount = 0;

    const totalCalDaysBulk = getDaysInMonth(selectedMonth, selectedYear);

    parsedBulkData.forEach(row => {
      if (!row.matchedEmp) return;

      matchedCount++;
      const emp = row.matchedEmp;
      const key = `${selectedMonth}_${selectedYear}_${emp.id}`;
      const effSalary = getEffectiveEmployeeSalaryForMonth(emp, selectedMonth, selectedYear, employeeHistory);
      const { otherAllowanceEarned, otherAllowanceDeduction } = calculateProratedOtherAllowance(
        effSalary.otherAllowance || 0,
        totalCalDaysBulk,
        row.unpaidDays,
        row.gpExpiryDays,
        row.sickLeaveDays
      );

      const previousStored = adjustments[key];
      const previousRecovery = previousStored
        ? (Math.max(0, Number(previousStored.salaryAdvanceRecovery) || 0) + Math.max(0, Number(previousStored.loanRecovery) || 0))
        : 0;

      const updatedRecord: PayrollAdjustmentRecord = {
        id: key,
        employeeId: emp.id,
        month: selectedMonth,
        year: selectedYear,
        basicSalary: effSalary.basicSalary,
        housingAllowance: effSalary.housingAllowance,
        foodAllowance: effSalary.foodAllowance,
        transportAllowance: effSalary.transportAllowance,
        contractualOtherAllowance: effSalary.otherAllowance || 0,
        otherAllowance: otherAllowanceEarned,
        otherAllowanceEarned,
        otherAllowanceDeduction,
        fixedOtAllowance: effSalary.otAllowance ?? 0,
        fixedOtEarned: row.fixedOtEarned,
        fixedOtDeduction: row.fixedOtDeduction,
        otHoursNormal: row.normalOtHours,
        normalOtHours: row.normalOtHours,
        normalOtAmount: row.normalOtAmount,
        otHoursSpecial: row.fridayOtHours,
        specialOtHours: row.fridayOtHours,
        specialOtAmount: row.specialOtAmount,
        otHoursRamadan: row.ramadanOtHours,
        ramadanOtAmount: row.ramadanOtAmount,
        otAmount: row.totalOtAmount,
        arrearsAmount: row.arrears,
        arrearsDescription: row.notes || 'Bulk Attendance & OT Upload',
        daysPresent: row.attendanceDays,
        unpaidDays: row.unpaidDays,
        unpaidDeduction: row.unpaidDeduction,
        gpExpiryDays: row.gpExpiryDays,
        gpExpiryAllowanceDeduction: row.gpExpiryAllowanceDeduction,
        sickLeaveDays: row.sickLeaveDays,
        slAllowanceDeduction: row.slAllowanceDeduction,
        salaryAdvanceRecovery: row.salaryAdvanceDeduction,
        loanRecovery: row.loanDeduction,
        penaltyDeduction: row.penaltyDeduction,
        otherDeduction: row.otherDeduction,
        deductionNotes: row.notes,
        grossEarnings: row.grossPay,
        totalDeductions: row.totalDeductions,
        netSalary: row.netPay,
        status: 'Draft'
      };

      newAdjustments[key] = updatedRecord;

      // Apply only incremental recovery delta so repeated bulk uploads never double-deduct loans
      const totalLoanAndAdvanceDeduction = roundQAR(row.salaryAdvanceDeduction + row.loanDeduction);
      const recoveryDelta = roundQAR(totalLoanAndAdvanceDeduction - previousRecovery);
      if (recoveryDelta > 0) {
        applyLoanRepayment(emp.id, recoveryDelta);
      }
    });

    const afterNetPool = Math.round(
      eligibleEmployees.reduce((sum, emp) => {
        const key = `${selectedMonth}_${selectedYear}_${emp.id}`;
        const rec = newAdjustments[key];
        return sum + (rec ? Number(rec.netSalary ?? 0) : Number(getEmpAdjustment(emp).netSalary ?? 0));
      }, 0) * 100
    ) / 100;

    setAdjustments(newAdjustments);
    appendPayrollAuditLog?.({
      periodKey: `${selectedMonth}_${selectedYear}`,
      month: selectedMonth,
      year: selectedYear,
      action: 'BULK_UPLOAD',
      beforeNetPool,
      afterNetPool,
      reason: `Bulk Payroll CSV upload (${matchedCount} employees matched)`,
      summary: `Applied Bulk CSV upload for ${matchedCount} employee(s) in ${selectedMonth} ${selectedYear}.`
    });
    showNotification(`Successfully processed bulk attendance & OT upload for ${matchedCount} employees! Payroll & Loan balances auto-updated.`);
    setActiveSubView('worksheet');
  };

  // ---------------------------------------------------------
  // LOANS & ADVANCES LEDGER MODULE STATE
  // ---------------------------------------------------------
  const [isAddLoanModalOpen, setIsAddLoanModalOpen] = useState(false);
  const [viewingLoanSchedule, setViewingLoanSchedule] = useState<LoanRecord | null>(null);
  const [loanForm, setLoanForm] = useState<{
    employeeId: string;
    type: 'Salary Advance' | 'Personal Loan' | 'Emergency Advance' | 'Housing Loan';
    principalAmount: number;
    tenureMonths: number;
    monthlyInstallment: number;
    startDeductionMonth: string;
    disbursementDate: string;
    reason: string;
  }>({
    employeeId: employees.find(isEmployeeRecordActive)?.id || employees[0]?.id || '',
    type: 'Salary Advance',
    principalAmount: 1500,
    tenureMonths: 3,
    monthlyInstallment: 500,
    startDeductionMonth: getQatarYearMonth(),
    disbursementDate: getQatarTodayISO(),
    reason: 'Advance salary for personal expenses'
  });

  // Manual Repayment Modal
  const [repayingLoan, setRepayingLoan] = useState<LoanRecord | null>(null);
  const [manualRepayAmount, setManualRepayAmount] = useState<number>(500);

  // Support Escape closing any open PayrollView modal
  useEffect(() => {
    const hasModalOpen = Boolean(
      adjustingEmp ||
      selectedEmpPayslip ||
      isHolidayModalOpen ||
      isAddLoanModalOpen ||
      viewingLoanSchedule ||
      repayingLoan ||
      approvalModalAction ||
      isReopenModalOpen ||
      isAuditHistoryOpen ||
      clearOtConfirmOpen
    );
    if (!hasModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (clearOtConfirmOpen) { setClearOtConfirmOpen(false); return; }
      if (repayingLoan) { setRepayingLoan(null); return; }
      if (viewingLoanSchedule) { setViewingLoanSchedule(null); return; }
      if (isAddLoanModalOpen) { setIsAddLoanModalOpen(false); return; }
      if (isReopenModalOpen) { setIsReopenModalOpen(false); return; }
      if (approvalModalAction) { setApprovalModalError(''); setApprovalModalAction(null); return; }
      if (isAuditHistoryOpen) { setIsAuditHistoryOpen(false); return; }
      if (isHolidayModalOpen) { setIsHolidayModalOpen(false); return; }
      if (adjustingEmp) { setAdjustingEmp(null); setAdjForm(null); return; }
      if (selectedEmpPayslip) { setSelectedEmpPayslip(null); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    adjustingEmp,
    selectedEmpPayslip,
    isHolidayModalOpen,
    isAddLoanModalOpen,
    viewingLoanSchedule,
    repayingLoan,
    approvalModalAction,
    isReopenModalOpen,
    isAuditHistoryOpen,
    clearOtConfirmOpen
  ]);

  const handleCreateLoanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!loanForm.employeeId || loanForm.principalAmount <= 0) return;

    const emp = employees.find(e => e.id === loanForm.employeeId);
    if (!emp) return;

    addLoan({
      employeeId: emp.id,
      employeeName: emp.name,
      empNo: emp.empNo,
      type: loanForm.type,
      principalAmount: loanForm.principalAmount,
      tenureMonths: loanForm.tenureMonths,
      monthlyInstallment: loanForm.monthlyInstallment,
      startDeductionMonth: loanForm.startDeductionMonth,
      disbursementDate: loanForm.disbursementDate,
      reason: loanForm.reason
    });

    setIsAddLoanModalOpen(false);
    showNotification(`New ${loanForm.type} created for ${emp.name} (QAR ${loanForm.principalAmount} over ${loanForm.tenureMonths} mo)!`);
  };

  const handleManualRepaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayingLoan || manualRepayAmount <= 0) return;

    applyLoanRepayment(repayingLoan.employeeId, manualRepayAmount, repayingLoan.type);
    setRepayingLoan(null);
    showNotification(`Recorded manual repayment of QAR ${manualRepayAmount} for ${repayingLoan.employeeName}!`);
  };

  // Loan Metrics Calculations
  const activeLoansCount = loans.filter(l => l.status === 'Active').length;
  const totalPrincipalDisbursed = loans.reduce((sum, l) => sum + l.principalAmount, 0);
  const totalRepaidToDate = loans.reduce((sum, l) => sum + l.totalRepaid, 0);
  const totalOutstandingBalance = loans.reduce((sum, l) => sum + l.remainingBalance, 0);
  const monthlyLoanRecoveryPool = loans.filter(l => l.status === 'Active').reduce((sum, l) => sum + l.monthlyInstallment, 0);

  // ---------------------------------------------------------
  // PRE-EXPORT VALIDATION SCANNER FOR WPS
  // ---------------------------------------------------------
  interface ValidationIssue {
    empId: string;
    empName: string;
    field: string;
    issue: string;
  }

  const runValidationCheck = (): ValidationIssue[] => {
    const issues: ValidationIssue[] = [];

    processedRecords.forEach(({ emp, adj, netPay }) => {
      if (!emp.qid) {
        issues.push({ empId: emp.empNo, empName: emp.name, field: 'QID', issue: 'Missing QID Number' });
      } else if (!isValidQatarQID(emp.qid)) {
        issues.push({ empId: emp.empNo, empName: emp.name, field: 'QID', issue: `Invalid QID format (${emp.qid}). Must be 11 digits` });
      }

      if (!emp.iban) {
        issues.push({ empId: emp.empNo, empName: emp.name, field: 'IBAN', issue: 'Missing Bank IBAN' });
      } else if (!isValidQatarIBAN(emp.iban)) {
        issues.push({ empId: emp.empNo, empName: emp.name, field: 'IBAN', issue: `Invalid Qatar IBAN format or Mod-97 checksum (${emp.iban})` });
      }

      if (!emp.bankName) {
        issues.push({ empId: emp.empNo, empName: emp.name, field: 'Bank Name', issue: 'Missing Bank Name' });
      }

      if (adj.basicSalary <= 0) {
        issues.push({ empId: emp.empNo, empName: emp.name, field: 'Basic Salary', issue: 'Basic Salary is 0 or unassigned' });
      }

      if (netPay < 0) {
        issues.push({ empId: emp.empNo, empName: emp.name, field: 'Net Pay', issue: 'Net Pay cannot be negative' });
      } else if (netPay === 0 && (adj.daysPresent || 0) > 0) {
        issues.push({ empId: emp.empNo, empName: emp.name, field: 'Net Pay', issue: 'Net Pay is QAR 0.00 despite attended days (WPS bank file requires positive transfer)' });
      }
    });

    return issues;
  };

  const validationIssues = runValidationCheck();

  // GENERATE WPS CSV. qcb_sif uses the bank SIF layout from sifExporter.
  const buildWpsExport = (): { content: string; fileName: string; issues: { level: string; message: string; empNo?: string }[]; isValid: boolean } => {
    if (wpsPreset === 'standard') {
      let csv = "Employee ID,QID,IBAN,Bank Name,Basic Salary,Allowances,Deductions,Net Pay\n";
      processedRecords.forEach(({ emp, adj, allowances, deductions, netPay }) => {
        csv += `${sanitizeCsvCell(emp.empNo)},${sanitizeCsvCell(emp.qid || '')},${sanitizeCsvCell(emp.iban || '')},${sanitizeCsvCell(emp.bankName || '', true)},${adj.basicSalary.toFixed(2)},${allowances.toFixed(2)},${deductions.toFixed(2)},${netPay.toFixed(2)}\n`;
      });
      return { content: csv, fileName: `WPS_Standard_${getCompanySlug(company?.name)}_${selectedMonth}_${selectedYear}.csv`, issues: [], isValid: true };
    }
    if (wpsPreset !== 'qcb_sif') {
      let csv = "Employee ID,QID,Employee Name,IBAN,Bank Name,Basic Salary,Housing Allowance,Food Allowance,Transport Allowance,Other Allowance,OT Pay,Arrears,Gross Earnings,Unpaid Deductions,Salary Advance,Loan Recovery,Penalties,Total Deductions,Net Pay\n";
      processedRecords.forEach(({ emp, adj, netPay }) => {
        csv += `${sanitizeCsvCell(emp.empNo)},${sanitizeCsvCell(emp.qid || '')},${sanitizeCsvCell(emp.name, true)},${sanitizeCsvCell(emp.iban || '')},${sanitizeCsvCell(emp.bankName || '', true)},${adj.basicSalary.toFixed(2)},${adj.housingAllowance.toFixed(2)},${adj.foodAllowance.toFixed(2)},${adj.transportAllowance.toFixed(2)},${adj.otherAllowance.toFixed(2)},${adj.otAmount.toFixed(2)},${adj.arrearsAmount.toFixed(2)},${(adj.grossEarnings ?? adj.totalEarnings ?? 0).toFixed(2)},${adj.unpaidDeduction.toFixed(2)},${(adj.salaryAdvanceRecovery || 0).toFixed(2)},${(adj.loanRecovery || 0).toFixed(2)},${adj.penaltyDeduction.toFixed(2)},${adj.totalDeductions.toFixed(2)},${netPay.toFixed(2)}\n`;
      });
      return { content: csv, fileName: `WPS_Itemized_${getCompanySlug(company?.name)}_${selectedMonth}_${selectedYear}.csv`, issues: [], isValid: true };
    }

    const monthIdxZero = parseMonthIndex(selectedMonth);
    const monthNum = String(monthIdxZero + 1).padStart(2, '0');
    const salaryYearMonth = `${selectedYear}${monthNum}`;
    const daysInMonth = daysInCalendarMonth(Number(selectedYear), monthIdxZero + 1) || 30;
    const payerBank = resolveBankShortName((company as any).payerBankShortName || (company as any).bankName) || 'QNB';

    const sifEmployees: SifEmployeeRecord[] = processedRecords.map(({ emp, adj, netPay }) => {
      const unpaid = Number(adj.unpaidDays || adj.unpaidLeaveDays || 0);
      const present = adj.daysPresent != null ? Number(adj.daysPresent) : Math.max(0, daysInMonth - unpaid);
      return {
        empNo: emp.empNo,
        qid: emp.qid,
        visaId: emp.passportNo || null,
        name: emp.name,
        bankShortName: resolveBankShortName(emp.bankShortCode || emp.bankName),
        iban: emp.iban,
        netSalary: netPay,
        basicSalary: adj.basicSalary,
        housingAllowance: adj.housingAllowance,
        foodAllowance: adj.foodAllowance,
        transportAllowance: adj.transportAllowance,
        overtimeAllowance: adj.otAmount,
        otherExtraIncome: (adj.otherAllowance || 0) + (adj.arrearsAmount || 0) + (adj.payType === 'Hourly' ? (adj.leaveSalaryAmount || 0) : 0),
        deductions: adj.totalDeductions,
        workingDays: Math.max(0, Math.min(31, present)),
        salaryFrequency: 1,
        notes: adj.deductionNotes || '',
      };
    });

    const result = generateSifFile({
      salaryYearMonth,
      company: {
        employerEID: company.crNumber || '',
        payerEID: company.crNumber || '',
        payerQID: (company as any).payerQID || '',
        payerBankShortName: payerBank,
        payerIBAN: company.iban || '',
        companyName: company.name,
      },
      employees: sifEmployees,
    });

    return {
      content: result.csvContent,
      fileName: result.fileName,
      issues: result.issues,
      isValid: result.isValidForUpload,
    };
  };

  const generateWpsCsvString = (): string => buildWpsExport().content;

  const handleDownloadWPS = () => {
    const built = buildWpsExport();
    if (wpsPreset === 'qcb_sif' && !built.isValid) {
      const msgs = built.issues.filter((i) => i.level === 'error').map((i) => i.message).join(' | ');
      showNotification(msgs ? `SIF not bank-valid: ${msgs}` : 'SIF validation failed.');
    }
    const blob = new Blob([built.content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', built.fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyCsv = () => {
    navigator.clipboard.writeText(generateWpsCsvString());
    setCopiedCsv(true);
    setTimeout(() => setCopiedCsv(false), 2500);
  };

  const handleDownloadSinglePDF = (emp: Employee) => {
    const adj = getEmpAdjustment(emp);
    const allowancesTotal = adj.housingAllowance + adj.foodAllowance + adj.transportAllowance + adj.otherAllowance + adj.otAmount + adj.arrearsAmount;
    const netPayable = adj.netSalary;
    downloadDirectPayslipPDF({
      emp,
      adj,
      allowances: allowancesTotal,
      deductions: adj.totalDeductions,
      netPay: netPayable
    }, company, selectedMonth, selectedYear);
    showNotification(`Downloaded PDF Salary Statement for ${emp.name}!`);
  };

  const handlePrintPayslip = () => {
    if (selectedEmpPayslip) {
      const adj = getEmpAdjustment(selectedEmpPayslip);
      const allowancesTotal = adj.housingAllowance + adj.foodAllowance + adj.transportAllowance + adj.otherAllowance + adj.otAmount + adj.arrearsAmount;
      const netPayable = adj.netSalary;
      openSinglePayslipPrintWindow({
        emp: selectedEmpPayslip,
        adj,
        allowances: allowancesTotal,
        deductions: adj.totalDeductions,
        netPay: netPayable
      }, company, selectedMonth, selectedYear);
    } else {
      showNotification('Select an employee payslip first, or use Print Payslips.');
    }
  };

  const handleExportMonthlyPayrollPDF = () => {
    exportMonthlyPayrollToPDF(processedRecords, company, selectedMonth, selectedYear);
    showNotification(`Downloaded Monthly Payroll Master PDF for ${selectedMonth} ${selectedYear}!`);
  };

  const handleExportMonthlyPayrollExcel = () => {
    exportMonthlyPayrollToExcel(processedRecords, company, selectedMonth, selectedYear);
    showNotification(`Downloaded Master Payroll Excel (.xlsx) for ${selectedMonth} ${selectedYear}!`);
  };

  return (
    <div className="space-y-6">
      
      {/* Toast Notification Banner */}
      {notificationMsg && (
        <div className="bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 px-4 py-3 rounded-xl shadow-lg flex items-center justify-between animate-fade-in">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <span className="text-xs font-bold">{notificationMsg}</span>
          </div>
          <button onClick={() => setNotificationMsg(null)} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Compact Header & Controls */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="text-amber-400 font-semibold">Payroll &amp; WPS</span>
            <span className="text-slate-600">·</span>
            <span>{selectedMonth} {selectedYear}</span>
            <span className="text-slate-600">·</span>
            <button
              type="button"
              onClick={() => setIsHolidayModalOpen(true)}
              className="text-sky-300 hover:text-sky-200 underline underline-offset-2 font-mono tabular-nums cursor-pointer"
              title="Manage Public Holidays & Working Days Calendar"
            >
              {workingDaysDetails.totalWorkingDays} Working Days
            </button>
          </div>
          <h1 className="text-xl font-semibold text-white tracking-tight mt-0.5">
            Payroll &amp; Salary Ledger
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-1 gap-1 text-xs">
            <select
              value={selectedMonth}
              onChange={e => {
                const m = e.target.value;
                setSelectedMonth(m);
                setSelectedPayrollPeriod(m, selectedYear);
              }}
              className="bg-transparent text-slate-200 px-2 py-1 rounded-lg focus:outline-none font-semibold cursor-pointer"
            >
              <option value="January" className="bg-slate-900">January</option>
              <option value="February" className="bg-slate-900">February</option>
              <option value="March" className="bg-slate-900">March</option>
              <option value="April" className="bg-slate-900">April</option>
              <option value="May" className="bg-slate-900">May</option>
              <option value="June" className="bg-slate-900">June</option>
              <option value="July" className="bg-slate-900">July</option>
              <option value="August" className="bg-slate-900">August</option>
              <option value="September" className="bg-slate-900">September</option>
              <option value="October" className="bg-slate-900">October</option>
              <option value="November" className="bg-slate-900">November</option>
              <option value="December" className="bg-slate-900">December</option>
            </select>

            <select
              value={selectedYear}
              onChange={e => {
                const y = parseInt(e.target.value, 10);
                setSelectedYear(y);
                setSelectedPayrollPeriod(selectedMonth, y);
              }}
              className="bg-transparent text-slate-200 px-2 py-1 rounded-lg focus:outline-none font-semibold font-mono tabular-nums cursor-pointer"
            >
              <option value={2025} className="bg-slate-900">2025</option>
              <option value={2026} className="bg-slate-900">2026</option>
              <option value={2027} className="bg-slate-900">2027</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setIsCreatePayrollModalOpen(true)}
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Create Monthly Payroll</span>
          </button>

          {setActiveTab && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('payroll-dashboard')}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>Dashboard</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('attendance')}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>Attendance</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Streamlined Sub-View Navigation Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-1.5 flex flex-wrap items-center gap-1 text-xs">
        {[
          { id: 'worksheet' as const, label: 'Payroll Register', icon: SlidersHorizontal },
          { id: 'monthly_ot_upload' as const, label: currentMonthOtCount > 0 ? `Monthly OT (${currentMonthOtCount})` : 'Monthly OT', icon: Clock },
          { id: 'bulk_upload' as const, label: 'Bulk CSV Upload', icon: FileUp },
          { id: 'loans_ledger' as const, label: 'Loans & Advances', icon: PiggyBank },
          { id: 'wps_generator' as const, label: 'WPS SIF Export', icon: FileSpreadsheet }
        ].map(tab => {
          const Icon = tab.icon;
          const active = activeSubView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubView(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs transition flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-slate-800 text-white font-semibold border border-cyan-500/40'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50 font-medium border border-transparent'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-cyan-400' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-VIEW 1: PAYROLL PREPARATION WORKSHEET */}
      {activeSubView === 'worksheet' && (
        <div className="space-y-4">

          {/* Compact Approval, Lock & Audit Strip (Expandable Pipeline) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl px-4 py-3 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs min-w-0">
                <span className="font-semibold text-white">
                  Approval: <span className={
                    currentPayrollApproval.status === 'Approved by GM'
                      ? 'text-emerald-400'
                      : currentPayrollApproval.status === 'HR Verified - Pending GM Approval'
                        ? 'text-indigo-300'
                        : currentPayrollApproval.status === 'Pending HR Verification'
                          ? 'text-amber-300'
                          : currentPayrollApproval.status === 'Revision Requested'
                            ? 'text-rose-400'
                            : 'text-slate-300'
                  }>{currentPayrollApproval.status}</span>
                </span>
                {isPeriodLocked ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    <Lock className="w-3 h-3" />
                    <span>Locked Snapshot</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/25">
                    <Unlock className="w-3 h-3" />
                    <span>Editable Draft</span>
                  </span>
                )}
                {(() => {
                  const gl = currentPayrollApproval.glPosting;
                  const activePeriodKey = `${selectedMonth}_${selectedYear}`;
                  const isBusy = syncingGlKey === activePeriodKey || gl?.status === 'Pending';
                  if (isBusy) {
                    return (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                        <RefreshCw className="w-3 h-3 animate-spin" />
                        <span>Syncing Accounts GL...</span>
                      </span>
                    );
                  }
                  if (isPeriodLocked && gl?.status === 'Posted' && gl.journalDocNo) {
                    const extras: string[] = [];
                    if (gl.eosbJournalDocNo) extras.push(`EOSB: ${gl.eosbJournalDocNo}`);
                    if (gl.leaveJournalDocNo) extras.push(`Leave/Ticket: ${gl.leaveJournalDocNo}`);
                    return (
                      <span
                        title={`Automatically posted to Accounts GL (${gl.journalDocNo}) · Net QAR ${(gl.netQAR ?? totalNetPool).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${extras.length > 0 ? ` · ${extras.join(' · ')}` : ''}${gl.postedAt ? ` · ${gl.postedAt.split('T')[0]}` : ''}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/35"
                      >
                        <Landmark className="w-3 h-3" />
                        <span>
                          Accounts GL: {gl.journalDocNo}
                          {extras.length > 0 ? ` (+${gl.eosbJournalDocNo ? 'EOSB' : ''}${gl.eosbJournalDocNo && gl.leaveJournalDocNo ? '/' : ''}${gl.leaveJournalDocNo ? 'Leave' : ''})` : ''}
                        </span>
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                      </span>
                    );
                  }
                  if (!isPeriodLocked && gl?.status === 'Reversed' && gl.reversalDocNo) {
                    return (
                      <span
                        title={`Original GL voucher ${gl.journalDocNo || ''} reversed automatically as ${gl.reversalDocNo} on reopen.`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700"
                      >
                        <Landmark className="w-3 h-3 text-amber-400" />
                        <span>Accounts GL Reversed ({gl.reversalDocNo})</span>
                      </span>
                    );
                  }
                  if (isPeriodLocked) {
                    return (
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          title={gl?.error || 'Locked payroll is pending posting to Accounts General Ledger.'}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30"
                        >
                          <Landmark className="w-3 h-3" />
                          <span>{gl?.status === 'Failed' ? 'Accounts GL Sync Attention' : 'Accounts GL Pending'}</span>
                        </span>
                        {canManualSyncGl && (
                          <button
                            type="button"
                            onClick={async () => {
                              setSyncingGlKey(activePeriodKey);
                              try {
                                const res = await syncPayrollPeriodToAccounting(selectedMonth, selectedYear);
                                showNotification(res.message);
                              } finally {
                                setSyncingGlKey(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-600 hover:bg-cyan-500 text-white transition cursor-pointer"
                          >
                            <RefreshCw className="w-2.5 h-2.5" />
                            <span>Sync to Accounts</span>
                          </button>
                        )}
                      </span>
                    );
                  }
                  return null;
                })()}
                <span className="text-slate-600 hidden sm:inline">·</span>
                <span className="text-slate-400 text-[11px] tabular-nums">
                  {totalAttendanceUnpaidDaysPool > 0
                    ? `Attendance sync: ${totalAttendanceUnpaidDaysPool}d unpaid deducted (QAR ${totalAttendanceDeductionsPool.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`
                    : 'Attendance auto-sync active (0 unpaid deductions)'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {(!currentPayrollApproval.status || currentPayrollApproval.status === 'Draft' || currentPayrollApproval.status === 'Revision Requested') && canSubmitPayroll && !isPeriodLocked && (
                  <button
                    type="button"
                    onClick={() => {
                      setApprovalModalError('');
                      setApprovalModalAction('submit');
                      setApprovalSignerName(currentPayrollApproval.preparedBy?.name || 'Payroll Accountant');
                      setApprovalComments('Final monthly payroll preparation completed. Verified attendance, OT calculations, statutory deductions, and WPS compliance.');
                    }}
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3 py-1.5 rounded-xl text-xs transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Submit for HR Verification</span>
                  </button>
                )}

                {currentPayrollApproval.status === 'Pending HR Verification' && (
                  canVerifyPayrollHR ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setApprovalModalError('');
                          setApprovalModalAction('verify');
                          setApprovalSignerName(configuredPayrollHR);
                          setApprovalComments('Verified attendance, OT calculations, loan recoveries, statutory deductions, and WPS compliance. Recommended for GM Approval.');
                        }}
                        className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-3 py-1.5 rounded-xl text-xs transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Verify &amp; Forward to GM</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setApprovalModalError('');
                          setApprovalModalAction('revise');
                          setApprovalRevisionStage('HR');
                          setApprovalSignerName(configuredPayrollHR);
                          setApprovalComments('');
                        }}
                        className="bg-rose-900/60 hover:bg-rose-800 text-rose-200 border border-rose-700/60 font-bold px-3 py-1.5 rounded-xl text-xs transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Request Revision</span>
                      </button>
                    </>
                  ) : (
                    <span className="text-slate-400 text-xs flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                      <span>Awaiting {configuredPayrollHR}</span>
                    </span>
                  )
                )}

                {currentPayrollApproval.status === 'HR Verified - Pending GM Approval' && (
                  canApprovePayrollGM ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setApprovalModalError('');
                          setApprovalModalAction('approve');
                          setApprovalSignerName(configuredPayrollGM);
                          setApprovalComments('Final executive approval granted for bank transfer and WPS file generation.');
                        }}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1.5 rounded-xl text-xs transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Executive Approval (GM)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setApprovalModalError('');
                          setApprovalModalAction('revise');
                          setApprovalRevisionStage('GM');
                          setApprovalSignerName(configuredPayrollGM);
                          setApprovalComments('');
                        }}
                        className="bg-rose-900/60 hover:bg-rose-800 text-rose-200 border border-rose-700/60 font-bold px-3 py-1.5 rounded-xl text-xs transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Request Revision</span>
                      </button>
                    </>
                  ) : (
                    <span className="text-slate-400 text-xs flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                      <span>Awaiting {configuredPayrollGM}</span>
                    </span>
                  )
                )}

                {isPeriodLocked && canReopenPayroll && (
                  <button
                    type="button"
                    onClick={() => {
                      setReopenReasonInput('');
                      setReopenErrorMsg('');
                      setIsReopenModalOpen(true);
                    }}
                    className="bg-amber-950/50 hover:bg-amber-900/60 text-amber-300 border border-amber-700/60 font-semibold px-2.5 py-1.5 rounded-xl text-xs transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    title="Unlock locked payroll period with mandatory audit reason"
                  >
                    <Unlock className="w-3 h-3" />
                    <span>Reopen Payroll</span>
                  </button>
                )}

                {selectedMonth === 'October' && selectedYear === 2026 && !isPeriodLocked && canReopenPayroll && (
                  <button
                    type="button"
                    onClick={() => {
                      restoreOctober2026Baseline('Restored authoritative October 2026 locked payroll baseline (QAR 105,100.45)');
                      showNotification('October 2026 Final Locked Baseline (QAR 105,100.45) restored, locked, and synced to Accounts GL.');
                    }}
                    className="bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 border border-emerald-700/60 font-semibold px-2.5 py-1.5 rounded-xl text-xs transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Restore Oct 2026 Locked Baseline</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setAuditFilterMode('period');
                    setIsAuditHistoryOpen(true);
                  }}
                  className="bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 px-2.5 py-1.5 rounded-xl text-xs font-medium transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Audit History ({periodAuditLogs.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowApprovalPipelineDetails(prev => !prev)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 px-2.5 py-1.5 rounded-xl text-xs font-medium transition whitespace-nowrap cursor-pointer"
                >
                  {showApprovalPipelineDetails ? 'Hide Stages' : 'Approval Stages'}
                </button>
              </div>
            </div>

            {currentPayrollApproval.reopenedAt && (
              <div className="text-[11px] bg-amber-950/30 border border-amber-500/30 text-amber-200 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Last reopened on <strong>{currentPayrollApproval.reopenedAt.split('T')[0]}</strong> by <strong>{currentPayrollApproval.reopenedBy || 'Administrator'}</strong>
                  {currentPayrollApproval.reopenReason ? ` — Reason: "${currentPayrollApproval.reopenReason}"` : ''}
                </span>
                {!isPeriodLocked && <span className="text-amber-300 font-semibold">Pending re-approval &amp; re-lock</span>}
              </div>
            )}

            {showApprovalPipelineDetails && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80 text-xs">
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1">
                  <div className="flex justify-between font-semibold text-white">
                    <span>1. Payroll Preparation</span>
                    <span className={currentPayrollApproval.status !== 'Draft' ? 'text-emerald-400' : 'text-amber-400'}>
                      {currentPayrollApproval.status !== 'Draft' ? 'Done' : 'In Progress'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    By {currentPayrollApproval.preparedBy?.name || 'Payroll Accountant'} · {currentPayrollApproval.preparedBy?.date || '—'}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1">
                  <div className="flex justify-between font-semibold text-white">
                    <span>2. HR Verification</span>
                    <span className={
                      currentPayrollApproval.hrVerification?.status === 'Verified' || currentPayrollApproval.status === 'Approved by GM'
                        ? 'text-emerald-400'
                        : 'text-slate-400'
                    }>
                      {currentPayrollApproval.hrVerification?.status || 'Pending'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {currentPayrollApproval.hrVerification?.verifiedBy || configuredPayrollHR} · {currentPayrollApproval.hrVerification?.date || 'Pending'}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1">
                  <div className="flex justify-between font-semibold text-white">
                    <span>3. GM Approval</span>
                    <span className={
                      currentPayrollApproval.gmApproval?.status === 'Approved' || currentPayrollApproval.status === 'Approved by GM'
                        ? 'text-emerald-400'
                        : 'text-slate-400'
                    }>
                      {currentPayrollApproval.gmApproval?.status || 'Pending'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {currentPayrollApproval.gmApproval?.approvedBy || configuredPayrollGM} · {currentPayrollApproval.gmApproval?.date || 'Pending'}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Compact 4-Metric Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
              <span className="text-slate-400 text-xs font-medium block">Basic Wage Pool</span>
              <p className="text-lg font-bold text-white font-mono tabular-nums mt-1">
                QAR {totalBasicPool.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
              <span className="text-slate-400 text-xs font-medium block">Allowances &amp; OT Pool</span>
              <p className="text-lg font-bold text-amber-300 font-mono tabular-nums mt-1">
                QAR {totalAllowancesPool.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
              <span className="text-slate-400 text-xs font-medium block">Deductions &amp; Recoveries</span>
              <p className="text-lg font-bold text-rose-400 font-mono tabular-nums mt-1">
                QAR {totalDeductionsPool.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
              <span className="text-slate-400 text-xs font-medium block">Net WPS Disbursal</span>
              <p className="text-lg font-bold text-emerald-400 font-mono tabular-nums mt-1">
                QAR {totalNetPool.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden space-y-3">
            {/* Clean Single-Row Worksheet Toolbar */}
            <div className="px-4 py-3 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <h2 className="text-xs font-semibold text-white uppercase tracking-wider truncate">
                  Payroll Sheet · {selectedMonth} {selectedYear}
                </h2>
                <span className="text-xs text-slate-400 font-mono tabular-nums shrink-0">
                  {filteredProcessedRecords.length} / {employees.length} Staff
                </span>
                {selectedEmpIds.size > 0 && (
                  <span className="text-xs text-indigo-300 font-mono tabular-nums shrink-0">
                    · {selectedEmpIds.size} Selected
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] sm:w-56">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchPayrollTerm}
                    onChange={e => setSearchPayrollTerm(e.target.value)}
                    placeholder="Search Name, Emp No, QID..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-7 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500/60"
                  />
                  {searchPayrollTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchPayrollTerm('')}
                      className="absolute right-2 top-2 text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setIsCreatePayrollModalOpen(true)}
                  className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Quick Matrix</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSubView('monthly_ot_upload')}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  <span>Upload OT</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSubView('wps_generator')}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>WPS CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setReportDefaultGroupBy('payrollHead');
                    setIsReportModalOpen(true);
                  }}
                  className="bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  title="Generate Payroll & WPS Reports by Period, Project, Department, Employee, or Category (Excel / PDF / Print)"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Period &amp; Custom Reports</span>
                </button>

                <div className="relative" ref={exportMenuRef}>
                  <button
                    type="button"
                    onClick={() => setShowExportMenu(prev => !prev)}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-400" />
                    <span>Export &amp; Payslips</span>
                  </button>

                  {showExportMenu && (
                    <div className="absolute right-0 mt-2 w-64 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl z-40 p-1.5 space-y-1 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setShowExportMenu(false);
                          setReportDefaultGroupBy('payrollHead');
                          setIsReportModalOpen(true);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-800 text-slate-200 font-medium flex items-center gap-2 cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5 text-rose-400" />
                        <span>Period &amp; Custom Reports (Excel/PDF)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowExportMenu(false); handleExportMonthlyPayrollExcel(); }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-800 text-emerald-300 font-medium flex items-center gap-2 cursor-pointer"
                      >
                        <ExcelDownloadIcon size={15} />
                        <span>Download Master Excel (.xlsx)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowExportMenu(false); handleExportMonthlyPayrollPDF(); }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-800 text-rose-300 font-medium flex items-center gap-2 cursor-pointer"
                      >
                        <PdfDownloadIcon size={15} />
                        <span>Download Master PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowExportMenu(false); handleBulkPrintPDF(processedRecords); }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-800 text-slate-200 font-medium flex items-center gap-2 cursor-pointer"
                      >
                        <PdfDownloadIcon size={15} />
                        <span>{selectedEmpIds.size > 0 ? `Print Selected PDF (${selectedEmpIds.size})` : 'Print All Payslips (PDF)'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowExportMenu(false); handleBulkDownloadZip(processedRecords); }}
                        disabled={isZipDownloading}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-800 text-amber-300 font-medium flex items-center gap-2 cursor-pointer"
                      >
                        <FileArchive className="w-3.5 h-3.5" />
                        <span>{selectedEmpIds.size > 0 ? `Download Selected ZIP (${selectedEmpIds.size})` : 'Download All Payslips (.zip)'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowExportMenu(false); setIsEmailModalOpen(true); }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-800 text-sky-300 font-medium flex items-center gap-2 cursor-pointer"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>{selectedEmpIds.size > 0 ? `Email Payslips (${selectedEmpIds.size})` : 'Send Email Notifications'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowExportMenu(false); setActiveSubView('bulk_upload'); }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-800 text-slate-300 font-medium flex items-center gap-2 border-t border-slate-800 pt-2 cursor-pointer"
                      >
                        <FileUp className="w-3.5 h-3.5 text-blue-400" />
                        <span>Bulk All-in-One CSV Upload</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowExportMenu(false);
                          setPayrollSourceMode(m => (m === 'live_attendance' ? 'approved_only' : 'live_attendance'));
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-800 text-emerald-300 font-medium flex items-center gap-2 border-t border-slate-800 pt-2 cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5 text-emerald-400" />
                        <span>
                          {payrollSourceMode === 'live_attendance'
                            ? 'Source: Live Attendance (Switch to Approved Only)'
                            : 'Source: Approved Only (Switch to Live Attendance)'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowExportMenu(false); setShowHourlySettingsModal(true); }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-800 text-amber-300 font-medium flex items-center gap-2 border-t border-slate-800 pt-2 cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5 text-amber-400" />
                        <span>Hourly Payroll Settings</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Sticky Floating Selection Banner when items are selected */}
            {selectedEmpIds.size > 0 && (
              <div className="mx-5 bg-indigo-950/80 border border-indigo-500/40 px-4 py-2.5 rounded-xl flex items-center justify-between text-xs flex-wrap gap-2">
                <div className="flex items-center space-x-2 text-indigo-200">
                  <CheckCircle2 className="w-4 h-4 text-indigo-400" />
                  <span>
                    <strong>{selectedEmpIds.size}</strong> of {filteredProcessedRecords.length} employees selected for bulk processing
                  </span>
                  <button
                    onClick={() => setSelectedEmpIds(new Set())}
                    className="text-[11px] text-indigo-400 hover:text-white underline ml-2"
                  >
                    Clear selection
                  </button>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => handleBulkDownloadZip(processedRecords)}
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-3 py-1 rounded-lg font-bold text-xs transition flex items-center space-x-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Selected ({selectedEmpIds.size}) ZIP</span>
                  </button>
                  <button
                    onClick={() => handleBulkPrintPDF(processedRecords)}
                    className="group bg-slate-800 hover:bg-slate-700 text-white px-3 py-1 rounded-lg font-bold text-xs border border-slate-700 transition flex items-center space-x-1.5"
                    title="Export selected payslips as combined PDF"
                  >
                    <PdfDownloadIcon size={16} />
                    <span>Print PDF</span>
                  </button>
                  <button
                    onClick={() => setIsEmailModalOpen(true)}
                    className="bg-sky-600 hover:bg-sky-500 text-white px-3 py-1 rounded-lg font-bold text-xs transition flex items-center space-x-1.5 shadow"
                    title="Send Email Notifications to selected employees"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Send Email Notification ({selectedEmpIds.size})</span>
                  </button>
                </div>
              </div>
            )}

            {(hourlyExceptions.length > 0 || belowMinWageFlags.length > 0) && (() => {
              const missingSheetExceptions = hourlyExceptions.filter(
                e => e.code === 'NO_TIMESHEET' || e.code === 'UNAPPROVED_TIMESHEET'
              );
              const missingRateCount = hourlyExceptions.filter(e => e.code === 'MISSING_RATE').length;
              const empById = new Map(eligibleEmployees.map(e => [e.id, e]));
              const outsideSponsorMissingCount = missingSheetExceptions.filter(e =>
                isOutsideSponsoredEmployee(empById.get(e.employeeId), company)
              ).length;
              const tsPeriodKey = normalizePeriodKeyYYYYMM(selectedMonth, selectedYear);
              return (
                <div className="px-5 pb-3">
                  <HourlyExceptionsPanel
                    exceptions={hourlyExceptions}
                    belowMinWageFlags={belowMinWageFlags}
                    outsideSponsorMissingCount={outsideSponsorMissingCount}
                    allMissingCount={missingSheetExceptions.length}
                    missingRateCount={missingRateCount}
                    isGenerating={isGeneratingStdTs}
                    periodLabel={tsPeriodKey}
                    onGenerateOutsideSponsor={() => handleGenerateStandardTimesheets(true)}
                    onGenerateAllMissing={() => handleGenerateStandardTimesheets(false)}
                    onOpenTimesheets={setActiveTab ? () => setActiveTab('timesheets') : undefined}
                  />
                </div>
              );
            })()}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={selectedEmpIds.size === filteredProcessedRecords.length && filteredProcessedRecords.length > 0}
                        onChange={() => toggleSelectAllVisible(filteredProcessedRecords)}
                        className="rounded border-slate-700 text-indigo-600 focus:ring-0 cursor-pointer"
                        title="Select/Deselect All Visible Employees"
                      />
                    </th>
                    <th className="py-3 px-3">Emp No</th>
                    <th className="py-3 px-3">Employee Name</th>
                    <th className="py-3 px-3">Basic Wage</th>
                    <th className="py-3 px-3">Allowances</th>
                    <th className="py-3 px-3">Fixed OT (Prorated)</th>
                    <th className="py-3 px-3">Normal OT (Hrs / QAR)</th>
                    <th className="py-3 px-3">Total OT Pay</th>
                    <th className="py-3 px-3">Arrears</th>
                    <th className="py-3 px-3">Advance/Loans</th>
                    <th className="py-3 px-3">Total Deductions</th>
                    <th className="py-3 px-3">Net Salary (QAR)</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono">
                  {filteredProcessedRecords.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="py-8 text-center text-slate-400 font-sans">
                        No employees match "{searchPayrollTerm}". Try searching by employee number (e.g. 1001, 1005) or name.
                      </td>
                    </tr>
                  ) : (
                    filteredProcessedRecords.map(({ emp, adj, allowances, deductions, netPay }) => {
                      const isSelected = selectedEmpIds.has(emp.id);
                      const totalCalDays = getDaysInMonth(selectedMonth, selectedYear);
                      const normalOtHrs = adj.normalOtHours !== undefined ? adj.normalOtHours : (adj.otHoursNormal || 0);
                      const specialOtHrs = adj.specialOtHours !== undefined ? adj.specialOtHours : (adj.otHoursSpecial || 0);
                      const variableOtAmt = (adj.normalOtAmount || 0) + (adj.specialOtAmount || 0) + (adj.ramadanOtAmount || 0);
                      const fixedOtEarned = adj.fixedOtEarned !== undefined ? adj.fixedOtEarned : (adj.fixedOtAllowance || emp.otAllowance || 0);
                      const fixedOtBase = adj.fixedOtAllowance || emp.otAllowance || 0;

                      return (
                      <tr 
                        key={emp.id} 
                        className={`transition ${isSelected ? 'bg-indigo-950/30 hover:bg-indigo-900/40' : 'hover:bg-slate-800/50'}`}
                      >
                        <td className="py-3 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleEmpSelect(emp.id)}
                            className="rounded border-slate-700 text-indigo-600 focus:ring-0 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-3 font-semibold text-amber-400">{emp.empNo}</td>
                        <td className="py-3 px-3 font-bold text-slate-100 font-sans">
                          <div className="flex flex-col">
                            <div className="flex items-center space-x-1.5 flex-wrap gap-1">
                              <span>{emp.name}</span>
                              {adj.payType === 'Hourly' && (
                                <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[9px] font-bold uppercase tracking-wide">
                                  Hourly {(adj.hourlyTotalHours || 0).toFixed(1)}h
                                </span>
                              )}
                              {adj.payType === 'Hourly' && adj.belowMinimumWage && (
                                <span
                                  className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[9px] font-bold uppercase tracking-wide"
                                  title={`Threshold QAR ${(adj.minWageThresholdQAR || 0).toFixed(2)}, Shortfall QAR ${(adj.minWageShortfallQAR || 0).toFixed(2)}`}
                                >
                                  Below Min Wage
                                </span>
                              )}
                              {emp.doj && (() => {
                                const MONTH_NAMES = [
                                  'January', 'February', 'March', 'April', 'May', 'June',
                                  'July', 'August', 'September', 'October', 'November', 'December'
                                ];
                                const mIdx = MONTH_NAMES.indexOf(selectedMonth);
                                const mNumStr = String(mIdx + 1).padStart(2, '0');
                                const mStart = `${selectedYear}-${mNumStr}-01`;
                                const mEnd = `${selectedYear}-${mNumStr}-${String(totalCalDays).padStart(2, '0')}`;
                                if (emp.doj >= mStart && emp.doj <= mEnd) {
                                  return (
                                    <span className="bg-sky-500/20 text-sky-300 border border-sky-500/30 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold" title={`Joined mid-month on ${emp.doj}`}>
                                      DOJ: {emp.doj}
                                    </span>
                                  );
                                } else if (emp.doj > mEnd) {
                                  return (
                                    <span className="bg-purple-500/20 text-purple-300 border border-purple-500/30 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold" title={`Joined future: ${emp.doj}`}>
                                      Joined Future: {emp.doj}
                                    </span>
                                  );
                                }
                                return null;
                              })()}
                              {(adj.leaveSalaryAmount > 0 || adj.leaveSalaryDays > 0) && (
                                <span className="bg-sky-500/20 text-sky-300 border border-sky-500/30 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold" title={`Approved Paid Leave: ${adj.leaveSalaryDays} days (Leave Salary: QAR ${adj.leaveSalaryAmount.toFixed(2)})`}>
                                  🏖️ {adj.leaveSalaryDays}d Paid Leave (Leave Salary: QAR {adj.leaveSalaryAmount.toFixed(2)})
                                </span>
                              )}
                              {(() => {
                                const eff = getEffectiveEmployeeSalaryForMonth(emp, selectedMonth, selectedYear, employeeHistory);
                                if (eff.hasCareerChange) {
                                  return (
                                    <span 
                                      className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold flex items-center gap-1 shadow-sm" 
                                      title={eff.revisionNote || `Career revision effective ${eff.effectiveDate} (${eff.revisionReason || 'Increment'})`}
                                    >
                                      📈 Rev: {eff.effectiveDate || 'Active'} {eff.isProratedMidMonth ? '(Prorated)' : ''}
                                    </span>
                                  );
                                }
                                return null;
                              })()}
                            </div>
                            <span className="text-[10px] text-slate-400 font-normal">{emp.project} • {emp.designation} {emp.doj ? `• DOJ: ${emp.doj}` : ''}</span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-200">
                          {(() => {
                            const eff = getEffectiveEmployeeSalaryForMonth(emp, selectedMonth, selectedYear, employeeHistory);
                            return (
                              <div className="flex flex-col">
                                <span className="font-medium text-slate-100">QAR {adj.basicSalary.toFixed(2)}</span>
                                {eff.isProratedMidMonth && (
                                  <span className="text-[8.5px] text-emerald-400/90 font-sans" title={eff.revisionNote}>
                                    Prorated (End: QAR {eff.contractualBasicSalary.toFixed(2)})
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-3 px-3 text-slate-300">
                          <div className="flex flex-col">
                            <span className="font-medium text-slate-200">
                              QAR {(adj.housingAllowance + adj.foodAllowance + adj.transportAllowance + adj.otherAllowance).toFixed(2)}
                            </span>
                            {(adj.contractualOtherAllowance || 0) > 0 && (
                              <span className="text-[9px] font-sans">
                                {(adj.otherAllowanceDeduction || 0) > 0 ? (
                                  <span className="text-amber-400 font-medium" title={`Contract Base: QAR ${adj.contractualOtherAllowance?.toFixed(2)} | Earned based on attendance: QAR ${adj.otherAllowance.toFixed(2)} (-QAR ${adj.otherAllowanceDeduction?.toFixed(2)})`}>
                                    Other: QAR {adj.otherAllowance.toFixed(2)} ({adj.daysPresent}/{totalCalDays}d)
                                  </span>
                                ) : (
                                  <span className="text-slate-500" title={`Contract Base: QAR ${adj.contractualOtherAllowance?.toFixed(2)}`}>
                                    Other: QAR {adj.otherAllowance.toFixed(2)}
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                        </td>
                        
                        {/* Fixed OT Column (Prorated on Absent & GP Expiry) */}
                        <td className="py-3 px-3">
                          {fixedOtBase > 0 ? (
                            <div className="flex flex-col">
                              <span className="text-emerald-300 font-semibold">QAR {fixedOtEarned.toFixed(2)}</span>
                              <span className="text-[9px] font-sans">
                                {(adj.unpaidDays > 0 || (adj.gpExpiryDays || 0) > 0) ? (
                                  <span className="text-amber-400 font-medium">
                                    Prorated ({adj.daysPresent}/{totalCalDays}d{adj.gpExpiryDays ? ` • ${adj.gpExpiryDays}d GP` : ''})
                                  </span>
                                ) : (
                                  <span className="text-slate-500">Fixed Contract</span>
                                )}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>

                        {/* Normal OT Hours & Variable OT Column */}
                        <td className="py-3 px-3">
                          {(normalOtHrs > 0 || specialOtHrs > 0 || (adj.otHoursRamadan || 0) > 0) ? (
                            <div className="flex flex-col">
                              <span className="text-sky-300 font-semibold">QAR {variableOtAmt.toFixed(2)}</span>
                              <span className="text-[9px] text-amber-300 font-sans">
                                {normalOtHrs > 0 ? `${normalOtHrs}h @ 1.25x` : ''}
                                {specialOtHrs > 0 ? ` + ${specialOtHrs}h Hol` : ''}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-600">0h (QAR 0.00)</span>
                          )}
                        </td>

                        {/* Total Overtime Pay */}
                        <td className="py-3 px-3 text-amber-300 font-bold">
                          <div className="flex flex-col">
                            <span>QAR {adj.otAmount.toFixed(2)}</span>
                            {fixedOtBase > 0 && (normalOtHrs > 0 || specialOtHrs > 0) && (
                              <span className="text-[8.5px] text-slate-400 font-sans font-normal">Fixed + Normal OT</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 text-blue-300">
                          {adj.arrearsAmount > 0 ? `+QAR ${adj.arrearsAmount.toFixed(2)}` : '—'}
                        </td>
                        <td className="py-3 px-3 text-purple-300">
                          {((adj.salaryAdvanceRecovery || 0) + (adj.loanRecovery || 0)) > 0 
                            ? `-QAR ${((adj.salaryAdvanceRecovery || 0) + (adj.loanRecovery || 0)).toFixed(2)}` 
                            : '0.00'}
                        </td>
                        <td className="py-3 px-3 text-red-400">
                          <div className="flex flex-col">
                            <span>{deductions > 0 ? `-QAR ${deductions.toFixed(2)}` : '0.00'}</span>
                            {adj.unpaidDays > 0 && (
                              <span className="text-[9px] text-red-400/90 font-sans mt-0.5">
                                {adj.unpaidDays}d Absent {adj.unpaidLeaveDays ? `(${adj.unpaidLeaveDays}d LOP)` : ''} (-QAR {adj.unpaidDeduction.toFixed(2)})
                              </span>
                            )}
                            {(adj.sickLeaveDays || 0) > 0 && (
                              <span className="text-[9px] text-teal-400/90 font-sans mt-0.5" title="Sick Leave (SL): Allowances & OT excluded as per GP Expiry rule, Basic salary only">
                                🏥 {adj.sickLeaveDays}d Sick Leave (SL) (-QAR {(adj.slAllowanceDeduction || 0).toFixed(2)})
                              </span>
                            )}
                            {(adj.gpExpiryDays || 0) > 0 && (
                              <span className="text-[9px] text-amber-400/90 font-sans mt-0.5" title="GP Expiry: Allowances & OT deducted, Basic salary only">
                                🛡️ {adj.gpExpiryDays}d GP Expiry (-QAR {(adj.gpExpiryAllowanceDeduction || 0).toFixed(2)})
                              </span>
                            )}
                            {(adj.otherAllowanceDeduction || 0) > 0 && (
                              <span className="text-[9px] text-amber-400/90 font-sans mt-0.5" title="Other Allowance proration deduction from Contract Salary">
                                Other Allow. Ded. (-QAR {(adj.otherAllowanceDeduction || 0).toFixed(2)})
                              </span>
                            )}
                            {(adj.fixedOtDeduction || 0) > 0 && (
                              <span className="text-[9px] text-orange-400/90 font-sans mt-0.5" title="Fixed OT proration deduction from Contract Salary">
                                Fixed OT Ded. (-QAR {(adj.fixedOtDeduction || 0).toFixed(2)})
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-bold text-emerald-400 text-sm">
                          QAR {netPay.toFixed(2)}
                        </td>
                        <td className="py-3 px-3 text-right font-sans">
                          <div className="flex items-center justify-end space-x-1.5">
                            {(currentRole === 'Super Admin' || currentRole === 'HR Admin' || currentRole === 'Finance/Payroll Officer' || (currentRole === 'Admin' && canUserEditModule('payroll', currentUser, currentRole))) && (
                              <button
                                onClick={() => handleOpenAdjustModal(emp)}
                                disabled={isPeriodLocked}
                                className={`px-2.5 py-1.5 rounded-lg font-semibold text-xs border transition flex items-center space-x-1 ${
                                  isPeriodLocked
                                    ? 'bg-slate-900/60 text-slate-500 border-slate-800 cursor-not-allowed'
                                    : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-700'
                                }`}
                                title={isPeriodLocked ? 'Payroll is locked. Reopen with a reason to adjust.' : 'Adjust OT, Arrears & Deductions'}
                              >
                                {isPeriodLocked ? <Lock className="w-3.5 h-3.5" /> : <SlidersHorizontal className="w-3.5 h-3.5" />}
                                <span>{isPeriodLocked ? 'Locked' : 'Adjust'}</span>
                              </button>
                            )}

                            {/* Single-Click Instant PDF Download Button for this employee */}
                            <button
                              onClick={() => handleDownloadSinglePDF(emp)}
                              className="group bg-slate-800 hover:bg-slate-700 text-rose-300 px-2 py-1.5 rounded-lg font-semibold text-xs border border-slate-700 transition flex items-center space-x-1.5"
                              title={`Download PDF Salary Statement for ${emp.name} (${emp.empNo})`}
                            >
                              <PdfDownloadIcon size={16} />
                              <span>PDF</span>
                            </button>

                            <button
                              onClick={() => setSelectedEmpPayslip(emp)}
                              className="bg-slate-800 hover:bg-slate-700 text-amber-300 px-2.5 py-1.5 rounded-lg font-semibold text-xs border border-slate-700 transition flex items-center space-x-1"
                              title="View & Print Official Payslip"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View</span>
                            </button>

                            <button
                              onClick={() => {
                                setSelectedEmpIds(new Set([emp.id]));
                                setIsEmailModalOpen(true);
                              }}
                              className="bg-sky-950/80 hover:bg-sky-900 text-sky-300 hover:text-white px-2.5 py-1.5 rounded-lg font-semibold text-xs border border-sky-700/50 transition flex items-center space-x-1"
                              title={`Send Email Notification to ${emp.name} (${emp.email || 'Registered Email'})`}
                            >
                              <Mail className="w-3.5 h-3.5" />
                              <span>Email</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-VIEW: MONTHLY OVERTIME UPLOAD & STATUTORY CALCULATION ENGINE */}
      {activeSubView === 'monthly_ot_upload' && (
        <div className="space-y-6">
          {/* Header & Control Banner */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="flex items-center space-x-2 text-amber-400 text-xs font-semibold uppercase tracking-wider mb-1">
                  <Clock className="w-4 h-4" />
                  <span>Qatar Labour Law Overtime Processing • WPS Compliant</span>
                </div>
                <h2 className="text-xl font-bold text-white tracking-tight flex items-center space-x-2">
                  <span>Monthly Overtime (OT) Upload & Statutory Calculation Engine</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
                    {selectedMonth} {selectedYear}
                  </span>
                </h2>
                <p className="text-xs text-slate-400 mt-1 max-w-3xl">
                  Upload monthly site or office overtime hours for direct statutory calculation. Automatically computes Normal OT (125%), Friday & Public Holiday OT (150%), and Ramadan OT based on each employee's basic wage and calendar days in {selectedMonth} {selectedYear}. Seamlessly synchronizes to the main Payroll Matrix.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleDownloadMonthlyOtTemplate}
                  className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow-sm"
                  title="Download CSV template pre-populated with active staff, basic wages, and hourly rates"
                >
                  <Download className="w-4 h-4" />
                  <span>Download OT Template (.csv)</span>
                </button>

                <button
                  onClick={handleExportMonthlyOtCsv}
                  disabled={currentMonthOtCount === 0}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 border shadow-sm ${
                    currentMonthOtCount > 0
                      ? 'bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-300 border-emerald-700/50'
                      : 'bg-slate-800/50 text-slate-500 border-slate-800 cursor-not-allowed'
                  }`}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Export Month OT Register ({currentMonthOtCount})</span>
                </button>

                <button
                  onClick={() => setActiveSubView('worksheet')}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Payroll Matrix</span>
                </button>
              </div>
            </div>

            {/* Statutory Law Reference Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-bold text-amber-400">Normal Overtime</span>
                  <span className="text-[10px] bg-amber-400/10 text-amber-400 px-1.5 py-0.5 rounded font-mono font-bold">125% Rate</span>
                </div>
                <div className="text-xs text-slate-300 font-mono">Hourly Wage × 1.25 × Hours</div>
                <div className="text-[10px] text-slate-400 mt-1">Qatar Labour Law Art. 74. Standard working day extra hours.</div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-bold text-indigo-400">Friday & Holiday OT</span>
                  <span className="text-[10px] bg-indigo-400/10 text-indigo-400 px-1.5 py-0.5 rounded font-mono font-bold">150% Rate</span>
                </div>
                <div className="text-xs text-slate-300 font-mono">Hourly Wage × 1.50 × Hours</div>
                <div className="text-[10px] text-slate-400 mt-1">Qatar Labour Law Art. 75. Weekly rest day & official holidays.</div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-bold text-emerald-400">Ramadan OT</span>
                  <span className="text-[10px] bg-emerald-400/10 text-emerald-400 px-1.5 py-0.5 rounded font-mono font-bold">Reduced Base</span>
                </div>
                <div className="text-xs text-slate-300 font-mono">6h Day Basis × 1.25</div>
                <div className="text-[10px] text-slate-400 mt-1">Statutory 36h working week adjustment for fasting staff.</div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-bold text-cyan-400">Statutory Hourly Rate</span>
                  <span className="text-[10px] bg-cyan-400/10 text-cyan-400 px-1.5 py-0.5 rounded font-mono font-bold">{getDaysInMonth(selectedMonth, selectedYear)} Days/Mo</span>
                </div>
                <div className="text-xs text-slate-300 font-mono">(Basic / {getDaysInMonth(selectedMonth, selectedYear)} / 8) QAR/hr</div>
                <div className="text-[10px] text-slate-400 mt-1">Directly derived from contractual basic salary.</div>
              </div>
            </div>
          </div>

          {/* Upload & Paste Inputs Section */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* File Upload Box */}
            <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center space-x-2 text-amber-400 text-xs font-bold uppercase tracking-wider mb-2">
                  <Upload className="w-4 h-4" />
                  <span>Option 1: Upload CSV or Excel Spreadsheet</span>
                </div>
                <p className="text-xs text-slate-400 mb-4 leading-relaxed">
                  Select your completed monthly overtime spreadsheet (.csv). The system matches employees by <strong>Emp No</strong>, <strong>QID</strong>, or full name and applies statutory overtime rates automatically.
                </p>

                <label className="border-2 border-dashed border-slate-700 hover:border-amber-500/60 hover:bg-slate-800/40 rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer transition text-center group">
                  <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center mb-3 group-hover:scale-110 transition">
                    <FileUp className="w-6 h-6" />
                  </div>
                  <span className="text-sm font-semibold text-white mb-1">Click to select OT file or drag & drop</span>
                  <span className="text-xs text-slate-400">Supports standard CSV (.csv) or text exports</span>
                  <input
                    type="file"
                    accept=".csv, text/csv, text/plain"
                    onChange={handleMonthlyOtFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="mt-4 pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center space-x-1.5">
                  <Info className="w-3.5 h-3.5 text-amber-400" />
                  <span>Uses template headers</span>
                </span>
                <button
                  type="button"
                  onClick={handleDownloadMonthlyOtTemplate}
                  className="text-amber-400 hover:underline font-semibold"
                >
                  Download template with current staff
                </button>
              </div>
            </div>

            {/* Direct Paste Box */}
            <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center space-x-2 text-cyan-400 text-xs font-bold uppercase tracking-wider">
                    <Copy className="w-4 h-4" />
                    <span>Option 2: Direct Paste Tabular or CSV Data</span>
                  </div>
                  <button
                    onClick={() => {
                      const sample = `Employee ID,QID,Employee Name,Department,Project,Basic Salary,Hourly Basic Wage,Normal OT Hours,Holiday & Friday OT Hours,Ramadan OT Hours,Direct OT Amount Override,Site / Project Remarks\n` +
                        employees.slice(0, 3).map(e => `"${e.empNo}","${e.qid || ''}","${e.name}","${e.department || 'Site Operations'}","${e.project || 'Main Project'}",${e.basicSalary},0,16,8,0,0,"${selectedMonth} Site Overtime"`).join('\n');
                      setOtUploadRawText(sample);
                      handleParseMonthlyOtString(sample);
                    }}
                    className="text-[11px] text-cyan-400 hover:underline flex items-center space-x-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Insert Sample Site OT</span>
                  </button>
                </div>
                <p className="text-xs text-slate-400 mb-3">
                  Paste rows directly from Microsoft Excel or Google Sheets. Columns: <code className="text-slate-300 bg-slate-800 px-1 py-0.5 rounded text-[11px]">Emp ID</code>, <code className="text-slate-300 bg-slate-800 px-1 py-0.5 rounded text-[11px]">QID</code>, <code className="text-slate-300 bg-slate-800 px-1 py-0.5 rounded text-[11px]">Name</code>, <code className="text-slate-300 bg-slate-800 px-1 py-0.5 rounded text-[11px]">Dept</code>, <code className="text-slate-300 bg-slate-800 px-1 py-0.5 rounded text-[11px]">Site</code>, <code className="text-slate-300 bg-slate-800 px-1 py-0.5 rounded text-[11px]">Basic</code>, <code className="text-slate-300 bg-slate-800 px-1 py-0.5 rounded text-[11px]">Rate</code>, <code className="text-amber-400 font-bold bg-slate-800 px-1 py-0.5 rounded text-[11px]">Normal OT Hrs</code>, <code className="text-indigo-400 font-bold bg-slate-800 px-1 py-0.5 rounded text-[11px]">Friday OT Hrs</code>...
                </p>

                <textarea
                  value={otUploadRawText}
                  onChange={(e) => setOtUploadRawText(e.target.value)}
                  placeholder={`Paste CSV or tab-separated data here...\nExample:\n1003,28835695946,Imran Siddiqui,Engineering,Operations Division,3000,12.10,20,10,0,0,Urgent site commissioning`}
                  rows={6}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500 transition resize-none"
                />
              </div>

              <div className="mt-4 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  {otUploadRawText ? `${otUploadRawText.split(/\r?\n/).filter(l => l.trim()).length} lines pasted` : 'No text pasted'}
                </span>
                <div className="flex items-center space-x-2">
                  {otUploadRawText && (
                    <button
                      type="button"
                      onClick={() => {
                        setOtUploadRawText('');
                        setParsedOtRows([]);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleParseMonthlyOtString(otUploadRawText)}
                    disabled={!otUploadRawText.trim() || isParsingOt}
                    className="bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white px-5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow-sm"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isParsingOt ? 'animate-spin' : ''}`} />
                    <span>Parse & Validate OT Data</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Staging & Calculation Preview Section */}
          {parsedOtRows.length > 0 && (
            <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-6 shadow-lg space-y-4 animate-in fade-in duration-200">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <div className="flex items-center space-x-2 text-amber-400 text-xs font-bold uppercase tracking-wider mb-1">
                    <Sparkles className="w-4 h-4" />
                    <span>Staged Overtime Upload Preview & Statutory Audit</span>
                  </div>
                  <h3 className="text-lg font-bold text-white tracking-tight">
                    Review Calculated Overtime for {selectedMonth} {selectedYear}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Verify statutory overtime amounts before updating payroll ledger adjustments.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setParsedOtRows([]);
                      setParsedOtResult(null);
                      setOtUploadRawText('');
                    }}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-3.5 py-2 rounded-xl text-xs font-semibold transition"
                  >
                    Cancel Staging
                  </button>

                  <button
                    type="button"
                    disabled={isPeriodLocked}
                    onClick={() => handleApplyMonthlyOt(true)}
                    className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow-lg shadow-emerald-950/50"
                    title={isPeriodLocked ? 'Locked payroll period cannot be modified' : 'Recommended: Applies overtime only to the employees who worked OT hours'}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Apply Worked OT ({parsedOtRows.filter(r => r.matchedEmp && r.hasWorkedOt).length} Staff • QAR {parsedOtRows.filter(r => r.matchedEmp).reduce((a, b) => a + b.workedOtAmount, 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})</span>
                  </button>

                  <button
                    type="button"
                    disabled={isPeriodLocked}
                    onClick={() => handleApplyMonthlyOt(false)}
                    className="bg-slate-800 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-slate-300 border border-slate-700 px-3.5 py-2 rounded-xl text-xs font-semibold transition"
                    title={isPeriodLocked ? 'Locked payroll period cannot be modified' : 'Apply all rows including employees with 0 OT hours'}
                  >
                    <span>Apply All ({parsedOtRows.filter(r => r.matchedEmp).length} Staff)</span>
                  </button>
                </div>
              </div>

              {/* Summary KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Total Rows</div>
                  <div className="text-lg font-bold text-white mt-1">{parsedOtRows.length}</div>
                </div>

                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                  <div className="text-[10px] text-emerald-400 uppercase font-semibold">Staff With OT Hours</div>
                  <div className="text-lg font-bold text-emerald-300 mt-1">
                    {parsedOtRows.filter(r => r.matchedEmp && r.hasWorkedOt).length}
                  </div>
                </div>

                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                  <div className="text-[10px] text-amber-400 uppercase font-semibold">Normal OT Hours (1.25x)</div>
                  <div className="text-lg font-bold text-amber-300 mt-1">
                    {parsedOtRows.reduce((a, b) => a + (b.normalOtHours || 0), 0)} hrs
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    QAR {parsedOtRows.reduce((a, b) => a + (b.normalOtAmount || 0), 0).toFixed(2)}
                  </div>
                </div>

                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                  <div className="text-[10px] text-indigo-400 uppercase font-semibold">Friday/Holiday OT (1.50x)</div>
                  <div className="text-lg font-bold text-indigo-300 mt-1">
                    {parsedOtRows.reduce((a, b) => a + (b.specialOtHours || 0), 0)} hrs
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    QAR {parsedOtRows.reduce((a, b) => a + (b.specialOtAmount || 0), 0).toFixed(2)}
                  </div>
                </div>

                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                  <div className="text-[10px] text-cyan-400 uppercase font-semibold">Total OT Hours</div>
                  <div className="text-lg font-bold text-cyan-300 mt-1">
                    {parsedOtRows.reduce((a, b) => a + (b.totalOtHours || 0), 0)} hrs
                  </div>
                </div>

                <div className="bg-slate-950/80 border border-emerald-900/60 rounded-xl p-3 bg-emerald-950/20">
                  <div className="text-[10px] text-emerald-400 uppercase font-semibold">Worked Overtime Pay</div>
                  <div className="text-lg font-extrabold text-emerald-400 mt-1 font-mono">
                    QAR {parsedOtRows.reduce((a, b) => a + (b.workedOtAmount || 0), 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Combined in Payroll: QAR {parsedOtRows.reduce((a, b) => a + (b.totalOtAmount || 0), 0).toFixed(2)}
                  </div>
                </div>
              </div>

              {/* Filter Tabs */}
              <div className="flex items-center space-x-2 border-b border-slate-800 pb-2">
                <button
                  type="button"
                  onClick={() => setStagingFilterTab('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    stagingFilterTab === 'all'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  All Staff ({parsedOtRows.length})
                </button>

                <button
                  type="button"
                  onClick={() => setStagingFilterTab('with_ot')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    stagingFilterTab === 'with_ot'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  Worked Overtime Only ({parsedOtRows.filter(r => r.hasWorkedOt).length})
                </button>

                <button
                  type="button"
                  onClick={() => setStagingFilterTab('zero_ot')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    stagingFilterTab === 'zero_ot'
                      ? 'bg-slate-800 text-slate-200 border border-slate-700'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  Zero Overtime ({parsedOtRows.filter(r => !r.hasWorkedOt).length})
                </button>
              </div>

              {/* Table */}
              <div className="border border-slate-800 rounded-xl overflow-hidden overflow-x-auto max-h-[420px]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 font-semibold uppercase tracking-wider sticky top-0 border-b border-slate-800 z-10">
                    <tr>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3.5 py-3">Employee</th>
                      <th className="px-3 py-3">Basic Wage</th>
                      <th className="px-3 py-3">Hourly Rate</th>
                      <th className="px-3 py-3 text-right">Normal OT (1.25x)</th>
                      <th className="px-3 py-3 text-right">Friday OT (1.50x)</th>
                      <th className="px-3 py-3 text-right">Ramadan OT</th>
                      <th className="px-3.5 py-3 text-right font-bold text-emerald-400">Worked OT Pay</th>
                      <th className="px-3 py-3 text-right text-slate-400">Fixed OT Allowance</th>
                      <th className="px-3.5 py-3 text-right font-bold text-amber-300">Total Payroll OT</th>
                      <th className="px-3.5 py-3">Remarks / Site</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 bg-slate-900/50">
                    {parsedOtRows
                      .filter(row => {
                        if (stagingFilterTab === 'with_ot') return row.hasWorkedOt;
                        if (stagingFilterTab === 'zero_ot') return !row.hasWorkedOt;
                        return true;
                      })
                      .map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/40 transition">
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {row.matchedEmp ? (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Matched</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                              <AlertCircle className="w-3 h-3" />
                              <span>Not Found</span>
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="font-semibold text-white">{row.empName}</div>
                          <div className="text-[11px] text-slate-400 font-mono flex items-center space-x-2">
                            <span>ID: {row.empNo}</span>
                            {row.qid && <span>• QID: {row.qid}</span>}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-300">
                          QAR {row.basicSalary.toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-400">
                          {row.hourlyRate.toFixed(2)} /hr
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          {row.normalOtHours > 0 ? (
                            <>
                              <span className="text-amber-400 font-bold">{row.normalOtHours}h</span>
                              <span className="text-[11px] text-slate-400 ml-1.5">(QAR {row.normalOtAmount.toFixed(2)})</span>
                            </>
                          ) : (
                            <span className="text-slate-600">0h</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          {row.specialOtHours > 0 ? (
                            <>
                              <span className="text-indigo-400 font-bold">{row.specialOtHours}h</span>
                              <span className="text-[11px] text-slate-400 ml-1.5">(QAR {row.specialOtAmount.toFixed(2)})</span>
                            </>
                          ) : (
                            <span className="text-slate-600">0h</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          {row.ramadanOtHours > 0 ? (
                            <>
                              <span className="text-emerald-400 font-bold">{row.ramadanOtHours}h</span>
                              <span className="text-[11px] text-slate-400 ml-1.5">(QAR {row.ramadanOtAmount.toFixed(2)})</span>
                            </>
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono font-extrabold text-emerald-400 bg-emerald-500/5">
                          QAR {row.workedOtAmount.toFixed(2)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-400">
                          {row.fixedOtAllowance > 0 ? (
                            <span>QAR {row.fixedOtEarned.toFixed(2)}</span>
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono font-bold text-amber-400 bg-amber-500/5">
                          QAR {row.totalOtAmount.toFixed(2)}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-400 text-[11px] max-w-[200px] truncate" title={row.notes}>
                          {row.notes || row.project || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Active Overtime Register for Current Month */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="flex items-center space-x-2 text-cyan-400 text-xs font-bold uppercase tracking-wider mb-1">
                  <Layers className="w-4 h-4" />
                  <span>Active Overtime Register</span>
                </div>
                <h3 className="text-lg font-bold text-white tracking-tight flex items-center space-x-2">
                  <span>Registered Overtime for {selectedMonth} {selectedYear}</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                    {currentMonthOtCount} Employees
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  These records are currently bound to the {selectedMonth} {selectedYear} payroll matrix and included in WPS SIF generation.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchOtRegisterTerm}
                    onChange={(e) => setSearchOtRegisterTerm(e.target.value)}
                    placeholder="Search by ID, name, dept, site..."
                    className="bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 w-56 sm:w-64"
                  />
                  {searchOtRegisterTerm && (
                    <button
                      onClick={() => setSearchOtRegisterTerm('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs"
                    >
                      ×
                    </button>
                  )}
                </div>

                {currentMonthOtCount > 0 && (
                  <button
                    type="button"
                    disabled={isPeriodLocked}
                    onClick={() => {
                      if (isPeriodLocked) {
                        showNotification(`Payroll for ${selectedMonth} ${selectedYear} is locked. Reopen with a reason before clearing OT.`);
                        return;
                      }
                      setClearOtConfirmOpen(true);
                    }}
                    className="bg-rose-950/40 hover:bg-rose-900/60 disabled:opacity-50 disabled:cursor-not-allowed text-rose-300 border border-rose-800/60 px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear All Month OT</span>
                  </button>
                )}
              </div>
            </div>

            {/* Overtime Register Table or Empty State */}
            {currentMonthOtRecords.length === 0 ? (
              <div className="bg-slate-950/40 border border-slate-800/80 rounded-xl p-12 text-center flex flex-col items-center justify-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-800/60 text-slate-400 flex items-center justify-center">
                  <Clock className="w-6 h-6" />
                </div>
                <div className="text-sm font-semibold text-white">No Monthly Overtime Records Found</div>
                <p className="text-xs text-slate-400 max-w-md">
                  No overtime hours have been uploaded for {selectedMonth} {selectedYear} yet. Download the CSV template above, fill in site overtime hours, and upload or paste to calculate.
                </p>
                <button
                  onClick={handleDownloadMonthlyOtTemplate}
                  className="mt-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download OT Template for {selectedMonth}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Summary Chips */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                    <div className="text-[10px] text-slate-400 uppercase font-semibold">Active OT Employees</div>
                    <div className="text-base font-bold text-white mt-1">{currentMonthOtCount}</div>
                  </div>
                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                    <div className="text-[10px] text-amber-400 uppercase font-semibold">Total Normal OT (1.25x)</div>
                    <div className="text-base font-bold text-amber-300 mt-1">
                      {currentMonthOtRecords.reduce((a, b) => a + (b.normalOtHours || 0), 0)} hrs
                    </div>
                  </div>
                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                    <div className="text-[10px] text-indigo-400 uppercase font-semibold">Total Friday/Holiday OT (1.50x)</div>
                    <div className="text-base font-bold text-indigo-300 mt-1">
                      {currentMonthOtRecords.reduce((a, b) => a + (b.specialOtHours || 0), 0)} hrs
                    </div>
                  </div>
                  <div className="bg-slate-950/80 border border-emerald-900/60 rounded-xl p-3 bg-emerald-950/20">
                    <div className="text-[10px] text-emerald-400 uppercase font-semibold">Worked Overtime Disbursed</div>
                    <div className="text-base font-extrabold text-emerald-400 mt-1 font-mono">
                      QAR {currentMonthOtRecords.reduce((a, b) => a + (b.workedOtAmount !== undefined ? b.workedOtAmount : ((b.normalOtAmount || 0) + (b.specialOtAmount || 0) + (b.ramadanOtAmount || 0))), 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                  </div>
                </div>

                {/* Overtime Register Data Table */}
                <div className="border border-slate-800 rounded-xl overflow-hidden overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950 text-slate-400 font-semibold uppercase tracking-wider border-b border-slate-800">
                      <tr>
                        <th className="px-3.5 py-3">Emp ID</th>
                        <th className="px-3.5 py-3">Employee Name</th>
                        <th className="px-3 py-3">Dept & Site</th>
                        <th className="px-3 py-3 text-right">Basic Wage</th>
                        <th className="px-3 py-3 text-right">Hourly Rate</th>
                        <th className="px-3 py-3 text-right text-amber-400">Normal OT (1.25x)</th>
                        <th className="px-3 py-3 text-right text-indigo-400">Friday/Holiday OT (1.50x)</th>
                        <th className="px-3 py-3 text-right text-emerald-400">Ramadan OT</th>
                        <th className="px-3 py-3 text-right">Total OT Hours</th>
                        <th className="px-3.5 py-3 text-right font-bold text-emerald-400">Worked OT Pay</th>
                        <th className="px-3.5 py-3 text-right text-slate-400">Fixed OT Allowance</th>
                        <th className="px-3.5 py-3 text-right font-bold text-amber-300">Total Payroll OT</th>
                        <th className="px-3.5 py-3">Uploaded / Source</th>
                        <th className="px-3 py-3 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 bg-slate-900/40">
                      {currentMonthOtRecords
                        .filter(r => {
                          if (!searchOtRegisterTerm) return true;
                          const t = searchOtRegisterTerm.toLowerCase();
                          return (
                            r.empNo.toLowerCase().includes(t) ||
                            r.employeeName.toLowerCase().includes(t) ||
                            (r.department && r.department.toLowerCase().includes(t)) ||
                            (r.project && r.project.toLowerCase().includes(t))
                          );
                        })
                        .map(record => {
                          const workedOt = record.workedOtAmount !== undefined 
                            ? record.workedOtAmount 
                            : Math.round(((record.normalOtAmount || 0) + (record.specialOtAmount || 0) + (record.ramadanOtAmount || 0)) * 100) / 100;
                          const fixedOt = record.fixedOtEarned !== undefined 
                            ? record.fixedOtEarned 
                            : (record.fixedOtAllowance || 0);

                          return (
                          <tr key={record.id} className="hover:bg-slate-800/30 transition">
                            <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-200">
                              {record.empNo}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <div className="font-semibold text-white">{record.employeeName}</div>
                              {record.notes && (
                                <div className="text-[10px] text-slate-400 truncate max-w-[200px]" title={record.notes}>
                                  {record.notes}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-slate-300 text-[11px]">
                              <div>{record.department || 'Operations Division'}</div>
                              <div className="text-[10px] text-slate-500">{record.project || 'General'}</div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                              QAR {record.basicSalary.toLocaleString()}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-400">
                              {record.hourlyRate.toFixed(2)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono">
                              {record.normalOtHours > 0 ? (
                                <>
                                  <span className="text-amber-400 font-bold">{record.normalOtHours}h</span>
                                  <span className="text-[11px] text-slate-400 ml-1">({record.normalOtAmount.toFixed(2)})</span>
                                </>
                              ) : (
                                <span className="text-slate-600">0h</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono">
                              {record.specialOtHours > 0 ? (
                                <>
                                  <span className="text-indigo-400 font-bold">{record.specialOtHours}h</span>
                                  <span className="text-[11px] text-slate-400 ml-1">({record.specialOtAmount.toFixed(2)})</span>
                                </>
                              ) : (
                                <span className="text-slate-600">0h</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono">
                              {record.ramadanOtHours ? (
                                <span className="text-emerald-400 font-semibold">{record.ramadanOtHours}h</span>
                              ) : (
                                <span className="text-slate-600">-</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-bold text-white">
                              {record.totalOtHours}h
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono font-extrabold text-emerald-400 bg-emerald-500/5">
                              QAR {workedOt.toFixed(2)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono text-slate-400">
                              {fixedOt > 0 ? `QAR ${fixedOt.toFixed(2)}` : '—'}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono font-extrabold text-amber-400 bg-amber-500/5">
                              QAR {record.totalOtAmount.toFixed(2)}
                            </td>
                            <td className="px-3.5 py-2.5 text-[10px] text-slate-400">
                              <div>{record.uploadedAt.split('T')[0]}</div>
                              <div className="text-slate-500">{record.uploadedBy || 'Payroll Officer'}</div>
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <button
                                type="button"
                                disabled={isPeriodLocked}
                                onClick={() => {
                                  if (isPeriodLocked) return;
                                  deleteMonthlyOvertime(record.id);
                                  showNotification(`Removed overtime record for ${record.employeeName}.`);
                                }}
                                className="text-slate-500 hover:text-rose-400 disabled:opacity-40 disabled:cursor-not-allowed p-1.5 rounded-lg hover:bg-slate-800 transition"
                                title={isPeriodLocked ? 'Locked payroll period cannot be modified' : 'Delete this overtime record'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        )})}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-VIEW 2: BULK PAYROLL DATA UPLOAD MODULE */}
      {activeSubView === 'bulk_upload' && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="flex items-center space-x-2 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-1">
                  <FileUp className="w-4 h-4" />
                  <span>Bulk Attendance, OT, Arrears & Loan Deductions Upload</span>
                </div>
                <h2 className="text-lg font-bold text-white tracking-tight">Bulk Payroll Upload & Auto-Calculation Engine</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Upload CSV data for Attendance, Normal OT, Friday OT, Ramadan OT, Arrears, Salary Advance & Loan recoveries for auto-calculation.
                </p>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  onClick={handleDownloadSampleCsv}
                  className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Sample CSV Template</span>
                </button>
              </div>
            </div>

            {/* Upload Area & Direct Paste Box */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Option A: File Upload Drag & Drop */}
              <div className="bg-slate-950 p-5 rounded-2xl border-2 border-dashed border-slate-800 hover:border-blue-500/50 transition flex flex-col items-center justify-center text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-blue-500/10 text-blue-400 flex items-center justify-center">
                  <Upload className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">Upload CSV File</h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">Select your prepared attendance and OT sheet (.csv)</p>
                </div>
                <label className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs px-4 py-2 rounded-xl cursor-pointer transition shadow">
                  <span>Browse CSV File</span>
                  <input type="file" accept=".csv,.txt" onChange={handleFileUpload} className="hidden" />
                </label>
              </div>

              {/* Option B: Direct Copy/Paste Box */}
              <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                    <FileText className="w-3.5 h-3.5 text-blue-400" />
                    <span>Or Paste CSV / Tabular Text</span>
                  </label>
                  <button
                    onClick={() => handleParseCsvString(bulkRawText)}
                    disabled={!bulkRawText.trim()}
                    className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-[11px] font-bold px-3 py-1 rounded-lg transition"
                  >
                    Parse Text Data
                  </button>
                </div>
                <textarea
                  rows={4}
                  placeholder={`Employee ID,QID,Employee Name,Attendance Days,Normal OT Hours,Friday Holiday OT Hours,Ramadan OT Hours,Arrears,Salary Advance Deduction,Loan Deduction,Penalty Deduction,Other Deductions,Notes\n1004,30235616271,"ARJUN MENON",30,12,4,0,250,500,0,0,0,"Lusail site OT"`}
                  value={bulkRawText}
                  onChange={e => setBulkRawText(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs font-mono text-slate-200 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Parsed Bulk Preview Table */}
          {parsedBulkData.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden space-y-4">
              <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
                <div className="flex items-center space-x-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                      Parsed Bulk Data Preview ({parsedBulkData.length} Employee Rows)
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      {parsedBulkData.filter(r => r.status === 'Matched').length} Matched Employees Ready for Auto Payroll Calculation
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isPeriodLocked}
                  onClick={handleApplyBulkPayroll}
                  className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-bold px-5 py-2.5 rounded-xl text-xs transition flex items-center space-x-2 shadow"
                  title={isPeriodLocked ? 'Locked payroll period cannot be modified' : 'Apply parsed bulk payroll records'}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isPeriodLocked ? `${selectedMonth} ${selectedYear} Locked` : `Apply Bulk Payroll to ${selectedMonth} ${selectedYear}`}</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300 font-mono">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                    <tr>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3">Emp ID</th>
                      <th className="py-3 px-3 font-sans">Employee Name</th>
                      <th className="py-3 px-3">Present</th>
                      <th className="py-3 px-3 text-teal-300">Sick Leave (SL)</th>
                      <th className="py-3 px-3 text-amber-400">GP Expiry</th>
                      <th className="py-3 px-3">Normal OT (1.25x)</th>
                      <th className="py-3 px-3">Fri/Hol OT (1.50x)</th>
                      <th className="py-3 px-3">Ramadan OT</th>
                      <th className="py-3 px-3 text-amber-300">Total OT Pay</th>
                      <th className="py-3 px-3">Arrears</th>
                      <th className="py-3 px-3 text-purple-300">Advance/Loan</th>
                      <th className="py-3 px-3 text-red-400">Deductions</th>
                      <th className="py-3 px-3 text-emerald-400 font-bold">Calculated Net Pay</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {parsedBulkData.map((row, idx) => (
                      <tr key={idx} className={row.status === 'Matched' ? 'hover:bg-slate-800/40' : 'bg-red-950/20'}>
                        <td className="py-2.5 px-3 font-sans">
                          {row.status === 'Matched' ? (
                            <span className="bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded text-[10px] font-bold">
                              Matched
                            </span>
                          ) : (
                            <span className="bg-red-500/10 text-red-400 px-2 py-0.5 rounded text-[10px] font-bold">
                              Unmatched
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-amber-400">{row.empNo}</td>
                        <td className="py-2.5 px-3 font-sans font-bold text-slate-100">{row.empName}</td>
                        <td className="py-2.5 px-3 text-slate-200">{row.attendanceDays}d</td>
                        
                        {/* Sick Leave (SL) Column */}
                        <td className="py-2.5 px-3">
                          {row.sickLeaveDays > 0 ? (
                            <div className="flex flex-col">
                              <span className="text-teal-300 font-bold">{row.sickLeaveDays}d SL</span>
                              <span className="text-[9px] text-teal-400/90 font-sans" title="Basic salary only, allowances excluded as per GP Expiry rule">
                                -QAR {row.slAllowanceDeduction.toFixed(2)} allow
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-600">0d</span>
                          )}
                        </td>

                        {/* GP Expiry Column */}
                        <td className="py-2.5 px-3">
                          {row.gpExpiryDays > 0 ? (
                            <div className="flex flex-col">
                              <span className="text-amber-400 font-bold">{row.gpExpiryDays}d GP</span>
                              <span className="text-[9px] text-amber-400/90 font-sans" title="Basic salary only, allowances excluded">
                                -QAR {row.gpExpiryAllowanceDeduction.toFixed(2)} allow
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-600">0d</span>
                          )}
                        </td>

                        {/* Normal OT Column */}
                        <td className="py-2.5 px-3 text-slate-300">
                          {row.normalOtHours > 0 ? (
                            <div className="flex flex-col">
                              <span>{row.normalOtHours}h</span>
                              <span className="text-[9px] text-amber-300">QAR {row.normalOtAmount.toFixed(2)}</span>
                            </div>
                          ) : (
                            <span className="text-slate-600">0h</span>
                          )}
                        </td>

                        {/* Holiday & Friday OT Column */}
                        <td className="py-2.5 px-3 text-slate-300">
                          {row.fridayOtHours > 0 ? (
                            <div className="flex flex-col">
                              <span>{row.fridayOtHours}h</span>
                              <span className="text-blue-300">QAR {row.specialOtAmount.toFixed(2)}</span>
                            </div>
                          ) : (
                            <span className="text-slate-600">0h</span>
                          )}
                        </td>

                        {/* Ramadan OT Column */}
                        <td className="py-2.5 px-3 text-slate-300">
                          {row.ramadanOtHours > 0 ? (
                            <div className="flex flex-col">
                              <span>{row.ramadanOtHours}h</span>
                              <span className="text-purple-300">QAR {row.ramadanOtAmount.toFixed(2)}</span>
                            </div>
                          ) : (
                            <span className="text-slate-600">0h</span>
                          )}
                        </td>

                        {/* Total Overtime Pay */}
                        <td className="py-2.5 px-3 text-amber-300 font-bold">
                          QAR {row.totalOtAmount.toFixed(2)}
                        </td>

                        <td className="py-2.5 px-3 text-blue-300">
                          {row.arrears > 0 ? `+QAR ${row.arrears.toFixed(2)}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-purple-300">
                          {((row.salaryAdvanceDeduction + row.loanDeduction) > 0)
                            ? `QAR ${(row.salaryAdvanceDeduction + row.loanDeduction).toFixed(2)}`
                            : '0.00'}
                        </td>
                        <td className="py-2.5 px-3 text-red-400">
                          <div className="flex flex-col">
                            <span>-QAR {row.totalDeductions.toFixed(2)}</span>
                            {row.unpaidDays > 0 && (
                              <span className="text-[9px] text-red-400/80">({row.unpaidDays}d unpaid)</span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-emerald-400 text-sm">
                          QAR {row.netPay.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-VIEW 3: LOANS & SALARY ADVANCES LEDGER MODULE */}
      {activeSubView === 'loans_ledger' && (
        <div className="space-y-6">
          
          {/* Header & Metrics */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="flex items-center space-x-2 text-purple-400 text-xs font-semibold uppercase tracking-wider mb-1">
                  <PiggyBank className="w-4 h-4" />
                  <span>Loans & Salary Advances Ledger Management</span>
                </div>
                <h2 className="text-lg font-bold text-white tracking-tight">Employee Loans & Advances Tracking Ledger</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Track company loans, salary advances, monthly installment recoveries, and automatic balance adjustments.
                </p>
              </div>

              {(currentRole === 'Super Admin' || currentRole === 'HR Admin' || currentRole === 'Finance/Payroll Officer' || (currentRole === 'Admin' && canUserEditModule('payroll', currentUser, currentRole))) && (
                <button
                  onClick={() => setIsAddLoanModalOpen(true)}
                  className="bg-purple-600 hover:bg-purple-500 text-white font-bold px-4 py-2.5 rounded-xl text-xs transition flex items-center space-x-2 shadow"
                >
                  <Plus className="w-4 h-4" />
                  <span>Issue New Loan / Salary Advance</span>
                </button>
              )}
            </div>

            {/* Metrics Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                <span className="text-xs text-slate-400 block font-medium">Active Loans / Advances</span>
                <p className="text-xl font-bold text-white font-mono mt-1">{activeLoansCount} Records</p>
                <span className="text-[10px] text-slate-500 mt-1 block">Active recovery plans</span>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                <span className="text-xs text-purple-400 block font-medium">Total Capital Disbursed</span>
                <p className="text-xl font-bold text-purple-300 font-mono mt-1">
                  QAR {totalPrincipalDisbursed.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
                <span className="text-[10px] text-slate-500 mt-1 block">Principal issued</span>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                <span className="text-xs text-emerald-400 block font-medium">Total Repaid To Date</span>
                <p className="text-xl font-bold text-emerald-400 font-mono mt-1">
                  QAR {totalRepaidToDate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
                <span className="text-[10px] text-slate-500 mt-1 block">Recovered via payroll</span>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                <span className="text-xs text-amber-400 block font-medium">Remaining Outstanding Balance</span>
                <p className="text-xl font-bold text-amber-300 font-mono mt-1">
                  QAR {totalOutstandingBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
                <span className="text-[10px] text-slate-500 mt-1 block">Pending recovery pool</span>
              </div>
            </div>

            {/* Auto Balance Banner */}
            <div className="bg-purple-950/20 border border-purple-500/30 p-3.5 rounded-xl flex items-start space-x-3 text-xs">
              <Info className="w-5 h-5 text-purple-400 shrink-0 mt-0.5" />
              <div className="text-slate-300">
                <span className="font-bold text-purple-300">Automatic Balance Decrement System: </span>
                Whenever salary advance or loan recovery deductions are saved in the Payroll Preparation Sheet or processed via Bulk Data Upload, the employee's outstanding loan balance decrements in real time. Once remaining balance hits QAR 0, status automatically flips to <strong className="text-emerald-400">Paid Off</strong>.
              </div>
            </div>
          </div>

          {/* Loans Data Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center space-x-2">
                <CreditCard className="w-4 h-4 text-purple-400" />
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  Employee Loans & Salary Advances Ledger ({loans.length} Records)
                </h3>
              </div>

              {/* Loans Search Bar */}
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={searchPayrollTerm}
                  onChange={e => setSearchPayrollTerm(e.target.value)}
                  placeholder="Filter loans by name or ID..."
                  className="w-full bg-slate-950 border border-slate-700/80 rounded-lg pl-8 pr-7 py-1.5 text-xs text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-purple-500"
                />
                {searchPayrollTerm && (
                  <button
                    onClick={() => setSearchPayrollTerm('')}
                    className="absolute right-2 top-2 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300 font-mono">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-4 font-sans">Employee Name</th>
                    <th className="py-3 px-4">Emp No</th>
                    <th className="py-3 px-4 font-sans">Advance / Loan Type</th>
                    <th className="py-3 px-4">Principal (QAR)</th>
                    <th className="py-3 px-4">Monthly Recovery</th>
                    <th className="py-3 px-4">Total Repaid</th>
                    <th className="py-3 px-4 text-amber-300">Remaining Balance</th>
                    <th className="py-3 px-4 font-sans">Disbursed Date</th>
                    <th className="py-3 px-4 font-sans">Status</th>
                    <th className="py-3 px-4 text-right font-sans">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {loans
                    .filter(loan => {
                      if (!searchPayrollTerm) return true;
                      const q = searchPayrollTerm.toLowerCase();
                      return (
                        loan.employeeName.toLowerCase().includes(q) ||
                        loan.empNo.toLowerCase().includes(q) ||
                        loan.type.toLowerCase().includes(q) ||
                        (loan.reason || '').toLowerCase().includes(q)
                      );
                    })
                    .map(loan => (
                    <tr key={loan.id} className="hover:bg-slate-800/50 transition">
                      <td className="py-3 px-4 font-bold text-slate-100 font-sans">
                        <div>
                          <span>{loan.employeeName}</span>
                          <span className="text-[10px] text-slate-400 font-normal block">{loan.reason}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-amber-400 font-bold">{loan.empNo}</td>
                      <td className="py-3 px-4 font-sans">
                        <div>
                          <span className="bg-purple-500/10 text-purple-300 px-2 py-0.5 rounded text-[11px] font-semibold border border-purple-500/20">
                            {loan.type}
                          </span>
                          {loan.tenureMonths && (
                            <span className="text-[10px] text-slate-400 font-mono block mt-0.5">
                              {loan.tenureMonths} Mo Tenure ({loan.startDeductionMonth || 'Current'})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-200">QAR {loan.principalAmount.toFixed(2)}</td>
                      <td className="py-3 px-4 text-purple-300">QAR {loan.monthlyInstallment.toFixed(2)}/mo</td>
                      <td className="py-3 px-4 text-emerald-400">QAR {loan.totalRepaid.toFixed(2)}</td>
                      <td className="py-3 px-4 font-bold text-amber-300 text-sm">
                        QAR {loan.remainingBalance.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-slate-400 font-sans text-[11px]">{loan.disbursementDate}</td>
                      <td className="py-3 px-4 font-sans">
                        {loan.status === 'Active' && (
                          <span className="bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded text-[10px] font-bold border border-emerald-500/20">
                            Active
                          </span>
                        )}
                        {loan.status === 'Paid Off' && (
                          <span className="bg-blue-500/10 text-blue-400 px-2 py-0.5 rounded text-[10px] font-bold border border-blue-500/20">
                            Paid Off
                          </span>
                        )}
                        {loan.status === 'Paused' && (
                          <span className="bg-amber-500/10 text-amber-400 px-2 py-0.5 rounded text-[10px] font-bold border border-amber-500/20">
                            Paused
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-sans">
                        <div className="flex items-center justify-end space-x-1.5">
                          <button
                            onClick={() => setViewingLoanSchedule(loan)}
                            className="bg-slate-800 hover:bg-slate-700 text-amber-400 px-2 py-1 rounded-lg text-xs border border-slate-700 transition font-medium"
                            title="View Month-by-Month Deduction Schedule & History"
                          >
                            Schedule
                          </button>
                          {loan.status === 'Active' && (
                            <button
                              onClick={() => { setRepayingLoan(loan); setManualRepayAmount(loan.monthlyInstallment); }}
                              className="bg-slate-800 hover:bg-slate-700 text-emerald-400 px-2.5 py-1 rounded-lg text-xs border border-slate-700 transition"
                              title="Record manual cash repayment"
                            >
                              Repay
                            </button>
                          )}
                          <button
                            onClick={() => updateLoan(loan.id, { status: loan.status === 'Active' ? 'Paused' : 'Active' })}
                            className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-2 py-1 rounded-lg text-xs border border-slate-700 transition"
                          >
                            {loan.status === 'Active' ? 'Pause' : 'Resume'}
                          </button>
                          <button
                            onClick={() => deleteLoan(loan.id)}
                            className="bg-slate-800 hover:bg-red-500/20 text-red-400 px-2 py-1 rounded-lg text-xs border border-slate-700 transition"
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
          </div>
        </div>
      )}

      {/* SUB-VIEW 4: DEDICATED WPS BANKING PORTAL CSV EXPORT GENERATOR MODULE */}
      {activeSubView === 'wps_generator' && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="flex items-center space-x-2 text-emerald-400 text-xs font-semibold uppercase tracking-wider mb-1">
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>WPS Banking Portal CSV Export Engine</span>
                </div>
                <h2 className="text-lg font-bold text-white tracking-tight">Qatar Banking Portal Ready File Generator</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Generates fully validated CSV files for direct upload to QNB, CBQ, Doha Bank, QIB, or Qatar Central Bank (QCB) WPS portals.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReportDefaultGroupBy('wpsBank');
                    setIsReportModalOpen(true);
                  }}
                  className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer"
                  title="Generate WPS & Payroll reports across any period by Project, Department, Employee, Category, or Bank"
                >
                  <Sliders className="w-4 h-4" />
                  <span>Period &amp; Custom Reports</span>
                </button>

                <button
                  onClick={handleCopyCsv}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer"
                >
                  {copiedCsv ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedCsv ? 'Copied CSV Data!' : 'Copy Raw CSV'}</span>
                </button>

                <button
                  onClick={handleDownloadWPS}
                  className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download WPS CSV File</span>
                </button>
              </div>
            </div>

            {/* Format Preset Selector */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <button
                onClick={() => setWpsPreset('standard')}
                className={`p-3.5 rounded-xl border text-left transition flex flex-col justify-between ${
                  wpsPreset === 'standard'
                    ? 'bg-emerald-500/10 border-emerald-500/50 text-white'
                    : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs uppercase tracking-wider text-emerald-400">Standard Banking Portal CSV</span>
                    {wpsPreset === 'standard' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Mandatory 8 Fields: Employee ID, QID, IBAN, Bank Name, Basic Salary, Allowances, Deductions, Net Pay.
                  </p>
                </div>
                <span className="text-[10px] text-slate-500 mt-2 font-mono">Preset: QNB / CBQ / Doha Bank Portal</span>
              </button>

              <button
                onClick={() => setWpsPreset('qcb_sif')}
                className={`p-3.5 rounded-xl border text-left transition flex flex-col justify-between ${
                  wpsPreset === 'qcb_sif'
                    ? 'bg-amber-500/10 border-amber-500/50 text-white'
                    : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs uppercase tracking-wider text-amber-400">Official QCB SIF Format</span>
                    {wpsPreset === 'qcb_sif' && <CheckCircle2 className="w-4 h-4 text-amber-400" />}
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Includes Salary Control Record (SCR) header line with CR No, Batch Total & Employee Detail Records (EDR).
                  </p>
                </div>
                <span className="text-[10px] text-slate-500 mt-2 font-mono">Preset: Qatar Central Bank Standard SIF</span>
              </button>

              <button
                onClick={() => setWpsPreset('itemized')}
                className={`p-3.5 rounded-xl border text-left transition flex flex-col justify-between ${
                  wpsPreset === 'itemized'
                    ? 'bg-blue-500/10 border-blue-500/50 text-white'
                    : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs uppercase tracking-wider text-blue-400">Itemized Breakdown CSV</span>
                    {wpsPreset === 'itemized' && <CheckCircle2 className="w-4 h-4 text-blue-400" />}
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Extended columns itemizing Housing, Food, Transport, OT, Arrears, Unpaid Leave, and Loan deductions.
                  </p>
                </div>
                <span className="text-[10px] text-slate-500 mt-2 font-mono">Preset: Full Audit & Internal Reconciliation</span>
              </button>
            </div>
          </div>

          {/* Compliance Scanner & Pre-Validation Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <ShieldCheck className={`w-5 h-5 ${validationIssues.length === 0 ? 'text-emerald-400' : 'text-amber-400'}`} />
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  Automated Banking Portal Pre-Upload Validation Scanner
                </h3>
              </div>

              {validationIssues.length === 0 ? (
                <span className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 px-3 py-1 rounded-full text-xs font-bold flex items-center space-x-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>100% WPS Compliant - Ready for Banking Portals</span>
                </span>
              ) : (
                <span className="bg-amber-500/10 border border-amber-500/30 text-amber-300 px-3 py-1 rounded-full text-xs font-bold flex items-center space-x-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{validationIssues.length} Portal Validation Warnings Found</span>
                </span>
              )}
            </div>

            {validationIssues.length === 0 ? (
              <p className="text-xs text-slate-400">
                All <strong className="text-slate-200">{processedRecords.length} employee records</strong> passed Qatar Central Bank mandatory field checks (valid 11-digit QIDs, Qatar IBANs, Bank Names, and positive Net Pay).
              </p>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-slate-300">
                  The following issues should be resolved in the Employee Directory before uploading to your bank portal:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {validationIssues.map((issue, idx) => (
                    <div key={idx} className="bg-slate-950 p-2.5 rounded-xl border border-amber-500/20 flex items-start space-x-2">
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold text-slate-200">{issue.empName} ({issue.empId}):</span>
                        <span className="text-amber-300 text-[11px] block">{issue.issue}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Interactive Mandatory Fields Data Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <CreditCard className="w-4 h-4 text-emerald-400" />
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  Mandatory WPS Fields Preview Table ({processedRecords.length} Disbursal Records)
                </h3>
              </div>
              <span className="text-[11px] text-amber-400 bg-amber-500/10 px-3 py-1 rounded-full border border-amber-500/20 font-mono">
                Batch Total: QAR {totalNetPool.toFixed(2)}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300 font-mono">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-4 border-r border-slate-800/60 bg-emerald-950/20 text-emerald-400">
                      1. Employee ID <span className="text-[8px] block text-emerald-500/80">Mandatory</span>
                    </th>
                    <th className="py-3 px-4 border-r border-slate-800/60 bg-emerald-950/20 text-emerald-400">
                      2. QID Number <span className="text-[8px] block text-emerald-500/80">11 Digits</span>
                    </th>
                    <th className="py-3 px-4 border-r border-slate-800/60 bg-emerald-950/20 text-emerald-400">
                      3. Bank IBAN <span className="text-[8px] block text-emerald-500/80">QA Format</span>
                    </th>
                    <th className="py-3 px-4 border-r border-slate-800/60 bg-emerald-950/20 text-emerald-400">
                      4. Bank Name <span className="text-[8px] block text-emerald-500/80">Routing</span>
                    </th>
                    <th className="py-3 px-4 border-r border-slate-800/60 bg-emerald-950/20 text-emerald-400">
                      5. Basic Salary <span className="text-[8px] block text-emerald-500/80">QAR</span>
                    </th>
                    <th className="py-3 px-4 border-r border-slate-800/60 bg-emerald-950/20 text-emerald-400">
                      6. Allowances <span className="text-[8px] block text-emerald-500/80">All Fixed & OT</span>
                    </th>
                    <th className="py-3 px-4 border-r border-slate-800/60 bg-emerald-950/20 text-emerald-400">
                      7. Deductions <span className="text-[8px] block text-emerald-500/80">Leave & Loans</span>
                    </th>
                    <th className="py-3 px-4 bg-emerald-950/40 text-emerald-300 font-bold">
                      8. Net Pay <span className="text-[8px] block text-emerald-400">WPS Credit</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {processedRecords.map(({ emp, adj, allowances, deductions, netPay }) => (
                    <tr key={emp.id} className="hover:bg-slate-800/50 transition">
                      <td className="py-3 px-4 font-bold text-amber-400 border-r border-slate-800/60">{emp.empNo}</td>
                      <td className="py-3 px-4 text-slate-100 border-r border-slate-800/60">
                        {emp.qid || <span className="text-amber-400 italic font-sans text-[11px]">Unassigned</span>}
                      </td>
                      <td className="py-3 px-4 text-slate-200 border-r border-slate-800/60 text-[11px]">
                        {emp.iban || <span className="text-amber-400 italic font-sans text-[11px]">Unassigned</span>}
                      </td>
                      <td className="py-3 px-4 text-slate-300 font-sans border-r border-slate-800/60">
                        {emp.bankName || 'QNB'}
                      </td>
                      <td className="py-3 px-4 text-slate-200 border-r border-slate-800/60">QAR {adj.basicSalary.toFixed(2)}</td>
                      <td className="py-3 px-4 text-amber-300 border-r border-slate-800/60">QAR {allowances.toFixed(2)}</td>
                      <td className="py-3 px-4 text-red-400 border-r border-slate-800/60">
                        {deductions > 0 ? `-QAR ${deductions.toFixed(2)}` : '0.00'}
                      </td>
                      <td className="py-3 px-4 font-bold text-emerald-400 text-sm">
                        QAR {netPay.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Raw Generated CSV File Inspector */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-slate-300">
                <FileText className="w-4 h-4 text-amber-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  Live Generated CSV File Buffer Preview
                </h3>
              </div>
              <button
                onClick={handleCopyCsv}
                className="text-xs text-amber-400 hover:text-amber-300 font-bold flex items-center space-x-1"
              >
                {copiedCsv ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCsv ? 'Copied!' : 'Copy Buffer String'}</span>
              </button>
            </div>

            <pre className="bg-slate-950 p-4 rounded-xl border border-slate-800 text-xs text-emerald-400 font-mono overflow-x-auto max-h-60 leading-relaxed">
              {generateWpsCsvString()}
            </pre>
          </div>
        </div>
      )}

      {/* MODAL 1: PAYROLL ADJUSTMENTS MODAL (OT, ARREARS & DEDUCTIONS) */}
      {adjustingEmp && adjForm && createPortal(
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <form onSubmit={handleSaveAdjustments} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full shadow-2xl relative my-auto flex flex-col max-h-[90vh] overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Sticky Header */}
            <div className="p-5 sm:p-6 border-b border-slate-800 flex items-center justify-between shrink-0 bg-slate-900 z-10">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 bg-amber-500/10 text-amber-400 rounded-xl border border-amber-500/20 shrink-0">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white flex items-center space-x-2">
                    <span>Prepare Payroll Adjustments — {adjustingEmp.name} ({adjustingEmp.empNo})</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5 font-mono">
                    {selectedMonth} {selectedYear} • QID: {adjustingEmp.qid || 'N/A'} • {adjustingEmp.project}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => { setAdjustingEmp(null); setAdjForm(null); }}
                className="p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4 text-xs scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">
              {adjustingEmp.payType === 'Hourly' && (
                <div className="bg-cyan-950/30 border border-cyan-500/30 rounded-xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-[11px] font-bold text-cyan-300 uppercase tracking-wider">
                      Hourly Pay Summary (From Approved Timesheet)
                    </span>
                    <span className="font-mono text-[11px] text-slate-300">
                      {(adjForm.hourlyTotalHours || 0).toFixed(2)}h • Rates: {(adjForm.hourlyRatesUsed || []).map(r => r.toFixed(2)).join(' / ') || '0.00'} QAR/hr
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] font-mono">
                    <div className="bg-slate-950/70 p-2 rounded border border-slate-800">
                      <div className="text-slate-400 text-[10px]">Normal</div>
                      <div className="text-white">{(adjForm.hourlyNormalHours || 0).toFixed(2)}h</div>
                      <div className="text-emerald-300">{(adjForm.hourlyNormalPay || 0).toFixed(2)}</div>
                    </div>
                    <div className="bg-slate-950/70 p-2 rounded border border-slate-800">
                      <div className="text-slate-400 text-[10px]">Norm OT</div>
                      <div className="text-white">{(adjForm.hourlyNormalOtHours || 0).toFixed(2)}h</div>
                      <div className="text-emerald-300">{(adjForm.hourlyNormalOtPay || 0).toFixed(2)}</div>
                    </div>
                    <div className="bg-slate-950/70 p-2 rounded border border-slate-800">
                      <div className="text-slate-400 text-[10px]">Night OT</div>
                      <div className="text-white">{(adjForm.hourlyNightOtHours || 0).toFixed(2)}h</div>
                      <div className="text-emerald-300">{(adjForm.hourlyNightOtPay || 0).toFixed(2)}</div>
                    </div>
                    <div className="bg-slate-950/70 p-2 rounded border border-slate-800">
                      <div className="text-slate-400 text-[10px]">Fri OT</div>
                      <div className="text-white">{(adjForm.hourlyFridayOtHours || 0).toFixed(2)}h</div>
                      <div className="text-emerald-300">{(adjForm.hourlyFridayOtPay || 0).toFixed(2)}</div>
                    </div>
                    <div className="bg-slate-950/70 p-2 rounded border border-slate-800">
                      <div className="text-slate-400 text-[10px]">Hol OT</div>
                      <div className="text-white">{(adjForm.hourlyHolidayOtHours || 0).toFixed(2)}h</div>
                      <div className="text-emerald-300">{(adjForm.hourlyHolidayOtPay || 0).toFixed(2)}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-cyan-500/20">
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-300">Approved Paid Leave Addition (QAR)</span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={adjForm.manualPaidLeaveAddition ?? 0}
                        onChange={e => setAdjForm({ ...adjForm, manualPaidLeaveAddition: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-300">Manual Allowances Addition (QAR)</span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={adjForm.manualAllowanceAddition ?? 0}
                        onChange={e => setAdjForm({ ...adjForm, manualAllowanceAddition: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-amber-300">Min Wage Adjustment (QAR)</span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={adjForm.minWageAdjustmentAmount ?? 0}
                        onChange={e => setAdjForm({ ...adjForm, minWageAdjustmentAmount: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 bg-slate-950 border border-amber-500/40 rounded text-amber-200 font-mono"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-slate-400">Manual Addition Notes</span>
                    <input
                      type="text"
                      value={adjForm.manualAdditionNotes || ''}
                      onChange={e => setAdjForm({ ...adjForm, manualAdditionNotes: e.target.value })}
                      placeholder="Reason / approval ref for manual additions"
                      className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-white"
                    />
                  </label>
                  {adjForm.belowMinimumWage && (
                    <div className="p-2 rounded bg-amber-500/15 border border-amber-500/30 text-[11px] text-amber-200">
                      Below Minimum Wage threshold (QAR {(adjForm.minWageThresholdQAR || 0).toFixed(2)}, shortfall QAR {(adjForm.minWageShortfallQAR || 0).toFixed(2)}). Pay is not auto-modified.
                    </div>
                  )}
                </div>
              )}

              {/* SECTION 1: OVERTIME (OT) INPUTS */}
              {(() => {
                const totalCalDays = getDaysInMonth(selectedMonth, selectedYear);
                const baseHrRate = getStatutoryHourlyRate(adjForm.basicSalary || 0, totalCalDays);
                const totalMonthlySalary = (adjForm.basicSalary || 0) + (adjForm.housingAllowance || 0) + (adjForm.foodAllowance || 0) + (adjForm.transportAllowance || 0) + (adjForm.otherAllowance || 0);
                const dailyCalRate = totalCalDays > 0 ? (totalMonthlySalary / totalCalDays) : 0;

                const unpaidDays = adjForm.unpaidDays || 0;
                const gpExpiryDays = adjForm.gpExpiryDays || 0;
                const sickLeaveDays = adjForm.sickLeaveDays || 0;
                const daysPresent = Math.max(0, totalCalDays - unpaidDays);

                // Fixed OT: Contractual allowance, prorated based on absent/unpaid days, GP Expiry days, and Sick Leave (SL) days
                const fixedOtAllowance = adjustingEmp.otAllowance || adjForm.fixedOtAllowance || 0;
                const { fixedOtEarned, fixedOtDeduction } = calculateProratedFixedOt(fixedOtAllowance, totalCalDays, unpaidDays, gpExpiryDays, sickLeaveDays);

                // Normal OT Hours (Input monthly, separate from fixed OT)
                const normHrs = adjForm.normalOtHours !== undefined ? adjForm.normalOtHours : (adjForm.otHoursNormal || 0);
                const specHrs = adjForm.specialOtHours !== undefined ? adjForm.specialOtHours : (adjForm.otHoursSpecial || 0);
                const ramHrs = adjForm.otHoursRamadan || 0;

                const calcOtNormal = calculateNormalOtAmount(adjForm.basicSalary || 0, normHrs, totalCalDays);
                const calcOtSpecial = calculateSpecialOtAmount(adjForm.basicSalary || 0, specHrs, totalCalDays);
                const calcOtRamadan = calculateRamadanOtAmount(adjForm.basicSalary || 0, ramHrs, totalCalDays);
                const variableOtAmount = Math.round((calcOtNormal + calcOtSpecial + calcOtRamadan) * 100) / 100;
                const totalOt = Math.round((fixedOtEarned + variableOtAmount) * 100) / 100;

                return (
                  <>
                    <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-3">
                      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between text-amber-400 font-bold uppercase text-[11px] gap-1">
                        <span className="flex items-center space-x-1.5">
                          <Clock className="w-4 h-4" />
                          <span>Overtime Setup (Fixed OT & Normal OT Hours)</span>
                        </span>
                        <div className="flex items-center space-x-2 font-mono text-[10px] text-slate-300">
                          <span className="bg-slate-900 px-2 py-0.5 rounded border border-slate-800 text-sky-300">
                            Formula: (Basic / {totalCalDays}d / 8) × 1.25
                          </span>
                          <span className="bg-slate-900 px-2 py-0.5 rounded border border-slate-800 text-amber-300">
                            Basic Rate: QAR {baseHrRate.toFixed(2)}/hr
                          </span>
                        </div>
                      </div>

                      {/* SUB-SECTION A: CONTRACTUAL FIXED OT (INDEPENDENT, PRORATED ON ABSENT, GP EXPIRY & SICK LEAVE) */}
                      <div className="bg-slate-900/90 p-3 rounded-lg border border-slate-800 text-xs space-y-2">
                        <div className="flex items-center justify-between flex-wrap gap-1">
                          <div className="flex items-center space-x-2">
                            <span className="text-amber-400 font-bold uppercase text-[10px] tracking-wide">1. Contractual Fixed OT Allowance</span>
                            <span className="text-[10px] bg-amber-500/10 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded font-mono">
                              Profile Base: QAR {fixedOtAllowance.toFixed(2)}
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-400 font-mono">
                            Prorated on Absences, GP Expiry & Sick Leave Days (Ineligible for OT as per GP Expiry rule)
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[11px] bg-slate-950/70 p-2.5 rounded border border-slate-800">
                          <div>
                            <span className="text-slate-400 block text-[10px]">Monthly Fixed OT Base</span>
                            <span className="font-bold text-slate-200">QAR {fixedOtAllowance.toFixed(2)}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">
                              Absent, GP & SL Ded. ({unpaidDays}d Abs + {gpExpiryDays}d GP + {sickLeaveDays}d SL)
                            </span>
                            <span className={`font-bold ${fixedOtDeduction > 0 ? 'text-red-400' : 'text-slate-400'}`}>
                              {fixedOtDeduction > 0 ? `-QAR ${fixedOtDeduction.toFixed(2)}` : '0.00 (100% Eligible)'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">Earned Fixed OT</span>
                            <span className="font-bold text-emerald-400">QAR {fixedOtEarned.toFixed(2)}</span>
                          </div>
                        </div>
                      </div>

                      {/* SUB-SECTION B: NORMAL OVERTIME HOURS (INPUT ON MONTHLY BASIS) */}
                      <div className="bg-slate-900/90 p-3 rounded-lg border border-slate-800 space-y-2.5">
                        <div className="flex items-center justify-between flex-wrap gap-1">
                          <span className="text-sky-400 font-bold uppercase text-[10px] tracking-wide">
                            2. Monthly Normal OT Hours (Input based on actual hours worked)
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            Normal Rate: (Basic / {totalCalDays} / 8) × 1.25 = QAR {(baseHrRate * 1.25).toFixed(2)}/hr
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800 space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-slate-300 font-medium text-[11px]">Normal OT (1.25x)</label>
                              <span className="text-amber-400 font-mono text-[10px]">QAR {calcOtNormal.toFixed(2)}</span>
                            </div>
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              value={normHrs}
                              onChange={e => {
                                const hrs = parseFloat(e.target.value) || 0;
                                const newNormalAmt = calculateNormalOtAmount(adjForm.basicSalary || 0, hrs, totalCalDays);
                                const newTotalOt = Math.round((fixedOtEarned + newNormalAmt + calcOtSpecial + calcOtRamadan) * 100) / 100;
                                setAdjForm({
                                  ...adjForm,
                                  normalOtHours: hrs,
                                  otHoursNormal: hrs,
                                  normalOtAmount: newNormalAmt,
                                  fixedOtAllowance: fixedOtAllowance,
                                  fixedOtEarned: fixedOtEarned,
                                  fixedOtDeduction: fixedOtDeduction,
                                  otAmount: newTotalOt
                                });
                              }}
                              placeholder="0 hrs"
                              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono text-xs focus:outline-none focus:border-amber-400"
                            />
                          </div>

                          <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800 space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-slate-300 font-medium text-[11px]">Holiday/Friday OT (1.50x)</label>
                              <span className="text-blue-400 font-mono text-[10px]">QAR {calcOtSpecial.toFixed(2)}</span>
                            </div>
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              value={specHrs}
                              onChange={e => {
                                const hrs = parseFloat(e.target.value) || 0;
                                const newSpecialAmt = calculateSpecialOtAmount(adjForm.basicSalary || 0, hrs, totalCalDays);
                                const newTotalOt = Math.round((fixedOtEarned + calcOtNormal + newSpecialAmt + calcOtRamadan) * 100) / 100;
                                setAdjForm({
                                  ...adjForm,
                                  specialOtHours: hrs,
                                  otHoursSpecial: hrs,
                                  specialOtAmount: newSpecialAmt,
                                  fixedOtAllowance: fixedOtAllowance,
                                  fixedOtEarned: fixedOtEarned,
                                  fixedOtDeduction: fixedOtDeduction,
                                  otAmount: newTotalOt
                                });
                              }}
                              placeholder="0 hrs"
                              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono text-xs focus:outline-none focus:border-blue-400"
                            />
                          </div>

                          <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800 space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-slate-300 font-medium text-[11px]">Ramadan OT (1.25x)</label>
                              <span className="text-purple-400 font-mono text-[10px]">QAR {calcOtRamadan.toFixed(2)}</span>
                            </div>
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              value={ramHrs}
                              onChange={e => {
                                const hrs = parseFloat(e.target.value) || 0;
                                const newRamadanAmt = calculateRamadanOtAmount(adjForm.basicSalary || 0, hrs, totalCalDays);
                                const newTotalOt = Math.round((fixedOtEarned + calcOtNormal + calcOtSpecial + newRamadanAmt) * 100) / 100;
                                setAdjForm({
                                  ...adjForm,
                                  otHoursRamadan: hrs,
                                  ramadanOtAmount: newRamadanAmt,
                                  fixedOtAllowance: fixedOtAllowance,
                                  fixedOtEarned: fixedOtEarned,
                                  fixedOtDeduction: fixedOtDeduction,
                                  otAmount: newTotalOt
                                });
                              }}
                              placeholder="0 hrs"
                              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono text-xs focus:outline-none focus:border-purple-400"
                            />
                          </div>
                        </div>
                      </div>

                      {/* SUB-SECTION C: TOTAL OVERTIME SUMMARY */}
                      <div className="bg-slate-900 p-2.5 rounded-lg border border-amber-500/30 flex items-center justify-between flex-wrap gap-2 text-xs">
                        <div className="font-mono text-[11px] text-slate-300 space-x-2">
                          <span>Fixed OT: <strong className="text-emerald-400">QAR {fixedOtEarned.toFixed(2)}</strong></span>
                          <span>+</span>
                          <span>Normal OT ({normHrs}h): <strong className="text-amber-300">QAR {calcOtNormal.toFixed(2)}</strong></span>
                          {specHrs > 0 && (
                            <>
                              <span>+</span>
                              <span>Special OT ({specHrs}h): <strong className="text-blue-300">QAR {calcOtSpecial.toFixed(2)}</strong></span>
                            </>
                          )}
                        </div>
                        <div className="font-mono text-xs font-bold text-amber-300 flex items-center space-x-1.5">
                          <span className="text-slate-400 text-[10px] uppercase font-sans font-normal">Total OT Pay:</span>
                          <span className="text-sm bg-amber-500/20 px-2 py-0.5 rounded border border-amber-500/30">QAR {totalOt.toFixed(2)}</span>
                        </div>
                      </div>
                    </div>

                    {/* SECTION 2: ARREARS & BACK-PAY */}
                    <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-3">
                      <div className="text-blue-400 font-bold uppercase text-[11px] flex items-center space-x-1.5">
                        <PlusCircle className="w-4 h-4" />
                        <span>Salary Arrears & Retroactive Adjustments</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-slate-400 mb-1 font-medium">Arrears Amount (QAR)</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={adjForm.arrearsAmount ?? 0}
                            onChange={e => setAdjForm({ ...adjForm, arrearsAmount: parseFloat(e.target.value) || 0 })}
                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-blue-300 font-mono font-bold focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-slate-400 mb-1 font-medium">Arrears Description / Reason</label>
                          <input
                            type="text"
                            placeholder="e.g., Unpaid shift backpay, Retroactive allowance"
                            value={adjForm.arrearsDescription || ''}
                            onChange={e => setAdjForm({ ...adjForm, arrearsDescription: e.target.value })}
                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* SECTION 3: DEDUCTIONS & LOAN RECOVERIES */}
                    <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="text-red-400 font-bold uppercase text-[11px] flex items-center space-x-1.5">
                          <MinusCircle className="w-4 h-4" />
                          <span>Attendance & Payroll Deductions</span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 bg-slate-900 px-2.5 py-0.5 rounded border border-slate-800">
                          {selectedMonth} {selectedYear}: <strong className="text-amber-300">{totalCalDays} Calendar Days</strong>
                        </span>
                      </div>

                      {/* Calendar Days Daily Rate Formula & DOJ Banner */}
                      <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800 text-xs space-y-2">
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1 font-mono text-slate-300">
                          <span>
                            Total Salary (Basic + Allowances): <strong className="text-white">QAR {totalMonthlySalary.toFixed(2)}</strong>
                          </span>
                          <span>
                            Calendar Days Daily Rate: <strong className="text-emerald-400">QAR {dailyCalRate.toFixed(2)} / calendar day</strong>
                          </span>
                        </div>

                        {adjustingEmp.doj && (() => {
                          const MONTH_NAMES = [
                            'January', 'February', 'March', 'April', 'May', 'June',
                            'July', 'August', 'September', 'October', 'November', 'December'
                          ];
                          const mIdx = MONTH_NAMES.indexOf(selectedMonth);
                          const mNumStr = String(mIdx + 1).padStart(2, '0');
                          const mStart = `${selectedYear}-${mNumStr}-01`;
                          const mEnd = `${selectedYear}-${mNumStr}-${String(totalCalDays).padStart(2, '0')}`;

                          if (adjustingEmp.doj >= mStart && adjustingEmp.doj <= mEnd) {
                            const joinDay = parseInt(adjustingEmp.doj.split('-')[2], 10);
                            const worked = totalCalDays - joinDay + 1;
                            const unp = joinDay - 1;
                            return (
                              <div className="pt-2 border-t border-slate-800 text-sky-300 flex items-center justify-between font-sans">
                                <span className="flex items-center space-x-1.5">
                                  <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                  <span><strong>DOJ Auto-Sync Active:</strong> Employee joined on <strong className="font-mono text-amber-300">{adjustingEmp.doj}</strong></span>
                                </span>
                                <span className="font-mono text-[11px] bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/30">
                                  Prorated: {worked}/{totalCalDays} worked days ({unp} pre-joining unpaid)
                                </span>
                              </div>
                            );
                          } else if (adjustingEmp.doj > mEnd) {
                            return (
                              <div className="pt-2 border-t border-slate-800 text-purple-300 flex items-center justify-between font-sans">
                                <span className="flex items-center space-x-1.5">
                                  <Sparkles className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                                  <span><strong>Future Joiner:</strong> Employee joins on <strong className="font-mono text-amber-300">{adjustingEmp.doj}</strong></span>
                                </span>
                                <span className="font-mono text-[11px] bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/30">
                                  0 worked days (Full {totalCalDays} days unpaid)
                                </span>
                              </div>
                            );
                          }
                          return null;
                        })()}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 md:grid-cols-8 gap-2">
                        <div>
                          <label className="block text-sky-400 mb-1 font-medium flex items-center space-x-1">
                            <Calendar className="w-3.5 h-3.5" />
                            <span>Date of Joining</span>
                          </label>
                          <input
                            type="text"
                            readOnly
                            value={adjustingEmp.doj || 'N/A'}
                            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-sky-300 font-mono text-xs focus:outline-none cursor-not-allowed"
                            title="Synced from Employee Master HRMIS Record"
                          />
                        </div>

                        <div>
                          <label className="block text-amber-400 mb-1 font-medium flex items-center space-x-1">
                            <Calendar className="w-3.5 h-3.5" />
                            <span>Last Working Day</span>
                          </label>
                          <input
                            type="date"
                            value={adjForm.lastWorkingDay || ''}
                            onChange={e => {
                              const lwd = e.target.value;
                              const MONTH_NAMES = [
                                'January', 'February', 'March', 'April', 'May', 'June',
                                'July', 'August', 'September', 'October', 'November', 'December'
                              ];
                              const mIdx = MONTH_NAMES.indexOf(selectedMonth);
                              const mNumStr = String(mIdx + 1).padStart(2, '0');
                              const mStart = `${selectedYear}-${mNumStr}-01`;
                              const mEnd = `${selectedYear}-${mNumStr}-${String(totalCalDays).padStart(2, '0')}`;

                              if (!lwd) {
                                // Reset to default DOJ-based calculation
                                let startD = 1;
                                if (adjustingEmp.doj && adjustingEmp.doj >= mStart && adjustingEmp.doj <= mEnd) {
                                  startD = parseInt(adjustingEmp.doj.split('-')[2], 10);
                                } else if (adjustingEmp.doj && adjustingEmp.doj > mEnd) {
                                  startD = totalCalDays + 1;
                                }
                                const wrk = Math.max(0, totalCalDays - startD + 1);
                                const unp = Math.max(0, totalCalDays - wrk);
                                setAdjForm({ ...adjForm, lastWorkingDay: undefined, unpaidDays: unp, daysPresent: wrk });
                                return;
                              }

                              let startD = 1;
                              if (adjustingEmp.doj && adjustingEmp.doj >= mStart && adjustingEmp.doj <= mEnd) {
                                startD = parseInt(adjustingEmp.doj.split('-')[2], 10);
                              } else if (adjustingEmp.doj && adjustingEmp.doj > mEnd) {
                                startD = totalCalDays + 1;
                              }

                              let endD = totalCalDays;
                              if (lwd < mStart) {
                                endD = 0;
                              } else if (lwd >= mStart && lwd <= mEnd) {
                                endD = parseInt(lwd.split('-')[2], 10);
                              }

                              const wrk = Math.max(0, Math.min(totalCalDays, endD - startD + 1));
                              const unp = Math.max(0, totalCalDays - wrk);
                              setAdjForm({ ...adjForm, lastWorkingDay: lwd, unpaidDays: unp, daysPresent: wrk });
                            }}
                            className="w-full bg-slate-800 border border-amber-500/50 rounded-lg px-2.5 py-2 text-amber-200 font-mono text-xs focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-400 mb-1 font-medium">Present Days</label>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            max={totalCalDays}
                            value={adjForm.daysPresent ?? (totalCalDays - (adjForm.unpaidDays || 0))}
                            onChange={e => {
                              const days = parseFloat(e.target.value) || 0;
                              const unpaid = Math.max(0, totalCalDays - days);
                              setAdjForm({ ...adjForm, daysPresent: days, unpaidDays: unpaid });
                            }}
                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-emerald-400 font-mono font-bold text-xs focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-400 mb-1 font-medium">Unpaid Days</label>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            max={totalCalDays}
                            value={adjForm.unpaidDays ?? 0}
                            onChange={e => {
                              const unpaid = parseFloat(e.target.value) || 0;
                              const present = Math.max(0, totalCalDays - unpaid);
                              setAdjForm({ ...adjForm, unpaidDays: unpaid, daysPresent: present });
                            }}
                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-red-400 font-mono font-bold text-xs focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-teal-400 mb-1 font-medium flex items-center space-x-1" title="Sick Leave (SL): Employee is eligible only for Basic Salary for the day. Allowances & OT excluded as per GP Expiry rule.">
                            <span>🏥 Sick Leave</span>
                          </label>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            max={totalCalDays}
                            value={adjForm.sickLeaveDays || 0}
                            onChange={e => {
                              const sl = parseFloat(e.target.value) || 0;
                              setAdjForm({ ...adjForm, sickLeaveDays: sl });
                            }}
                            className="w-full bg-slate-800 border border-teal-500/50 rounded-lg px-2.5 py-2 text-teal-300 font-mono font-bold text-xs focus:outline-none"
                            title="Sick Leave (SL) days (Basic salary only; OT and allowances deducted as per GP Expiry rule)"
                          />
                        </div>

                        <div>
                          <label className="block text-amber-400 mb-1 font-medium flex items-center space-x-1" title="GP Expiry: Employee is eligible only for Basic Salary. OT allowance & fixed allowances are deducted.">
                            <span>🛡️ GP Expiry</span>
                          </label>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            max={totalCalDays}
                            value={adjForm.gpExpiryDays || 0}
                            onChange={e => {
                              const gp = parseFloat(e.target.value) || 0;
                              setAdjForm({ ...adjForm, gpExpiryDays: gp });
                            }}
                            className="w-full bg-slate-800 border border-amber-500/50 rounded-lg px-2.5 py-2 text-amber-300 font-mono font-bold text-xs focus:outline-none"
                            title="Gate Pass Expiry days (Basic salary only; OT and allowances deducted)"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-400 mb-1 font-medium">Salary Advance</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={adjForm.salaryAdvanceRecovery || 0}
                            onChange={e => setAdjForm({ ...adjForm, salaryAdvanceRecovery: parseFloat(e.target.value) || 0 })}
                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-purple-300 font-mono text-xs focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-400 mb-1 font-medium">Loan Recovery</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={adjForm.loanRecovery ?? 0}
                            onChange={e => setAdjForm({ ...adjForm, loanRecovery: parseFloat(e.target.value) || 0 })}
                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-red-300 font-mono text-xs focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div>
                          <label className="block text-slate-400 mb-1 font-medium">Penalties / Fine (QAR)</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={adjForm.penaltyDeduction ?? 0}
                            onChange={e => setAdjForm({ ...adjForm, penaltyDeduction: parseFloat(e.target.value) || 0 })}
                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-red-300 font-mono text-xs focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-400 mb-1 font-medium">Other Deductions (QAR)</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={adjForm.otherDeduction ?? 0}
                            onChange={e => setAdjForm({ ...adjForm, otherDeduction: parseFloat(e.target.value) || 0 })}
                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-red-300 font-mono text-xs focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1 font-medium">Deductions Notes / Reason</label>
                        <input
                          type="text"
                          placeholder="e.g., Monthly salary advance recovery installment, GP Expiry notes"
                          value={adjForm.deductionNotes || ''}
                          onChange={e => setAdjForm({ ...adjForm, deductionNotes: e.target.value })}
                          className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none text-xs"
                        />
                      </div>
                    </div>
                  </>
                );
              })()}

              {/* LIVE SUMMARY STATS CARD */}
              {(() => {
                const totalCalDays = getDaysInMonth(selectedMonth, selectedYear);
                const contractualOther = adjustingEmp.otherAllowance !== undefined
                  ? adjustingEmp.otherAllowance
                  : (adjForm.contractualOtherAllowance !== undefined
                      ? adjForm.contractualOtherAllowance
                      : (adjForm.otherAllowance || 0));

                const unpaidDays = adjForm.unpaidDays || 0;
                const gpExpiryDays = adjForm.gpExpiryDays || 0;
                const sickLeaveDays = adjForm.sickLeaveDays || 0;

                const {
                  otherAllowanceEarned,
                  otherAllowanceDeduction
                } = calculateProratedOtherAllowance(
                  contractualOther,
                  totalCalDays,
                  unpaidDays,
                  gpExpiryDays,
                  sickLeaveDays
                );

                const baseMonthlySalary = (adjForm.basicSalary || 0) + (adjForm.housingAllowance || 0) + (adjForm.foodAllowance || 0) + (adjForm.transportAllowance || 0);
                const dailyRate = totalCalDays > 0 ? (baseMonthlySalary / totalCalDays) : 0;
                const unpaidDeduction = unpaidDays * dailyRate;

                const monthlyCoreAllowances = (adjForm.housingAllowance || 0) + (adjForm.foodAllowance || 0) + (adjForm.transportAllowance || 0);
                const dailyAllowanceRate = totalCalDays > 0 ? (monthlyCoreAllowances / totalCalDays) : 0;
                const gpExpiryAllowanceDeduction = gpExpiryDays * dailyAllowanceRate;
                const slAllowanceDeduction = sickLeaveDays * dailyAllowanceRate;

                const fixedOtAllowance = adjForm.fixedOtAllowance || 0;
                const { fixedOtDeduction } = calculateAllOvertime({
                  basicSalary: adjForm.basicSalary || 0,
                  fixedOtAllowance,
                  totalCalendarDays: totalCalDays,
                  unpaidDays,
                  gpExpiryDays,
                  sickLeaveDays,
                  normalOtHours: adjForm.normalOtHours ?? adjForm.otHoursNormal ?? 0,
                  specialOtHours: adjForm.specialOtHours ?? adjForm.otHoursSpecial ?? 0,
                  ramadanOtHours: adjForm.otHoursRamadan ?? 0
                });

                const earnedSalary = (baseMonthlySalary - unpaidDeduction - gpExpiryAllowanceDeduction - slAllowanceDeduction) + otherAllowanceEarned;
                const gross = earnedSalary + (adjForm.otAmount || 0) + (adjForm.arrearsAmount || 0);
                const totalDeductions = computeAllPayrollDeductions({
                  unpaidDeduction,
                  gpExpiryAllowanceDeduction,
                  slAllowanceDeduction,
                  otherAllowanceDeduction,
                  fixedOtDeduction,
                  salaryAdvanceRecovery: adjForm.salaryAdvanceRecovery || 0,
                  loanRecovery: adjForm.loanRecovery || 0,
                  penaltyDeduction: adjForm.penaltyDeduction || 0,
                  otherDeduction: adjForm.otherDeduction || 0
                });
                const net = Math.max(0, gross - (adjForm.salaryAdvanceRecovery || 0) - (adjForm.loanRecovery || 0) - (adjForm.penaltyDeduction || 0) - (adjForm.otherDeduction || 0));

                return (
                  <div className="bg-slate-950/80 p-4 rounded-xl border border-emerald-500/30 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="space-y-1 text-slate-300 font-mono text-xs">
                      <div className="flex flex-wrap gap-4">
                        <span>Earned Salary ({adjForm.daysPresent ?? (totalCalDays - adjForm.unpaidDays)}/{totalCalDays} calendar days): <strong className="text-slate-100">QAR {earnedSalary.toFixed(2)}</strong></span>
                        <span>OT + Arrears: <strong className="text-amber-300">+QAR {(adjForm.otAmount + adjForm.arrearsAmount).toFixed(2)}</strong></span>
                      </div>
                      <div className="text-[11px] text-red-400 flex flex-wrap gap-3">
                        <span>Total Deductions: -QAR {totalDeductions.toFixed(2)}</span>
                        {unpaidDeduction > 0 && <span>(Unpaid Leave: QAR {unpaidDeduction.toFixed(2)})</span>}
                        {otherAllowanceDeduction > 0 && (
                          <span className="text-amber-400 font-medium">
                            (Other Allow. Prorated: QAR {otherAllowanceEarned.toFixed(2)} / -QAR {otherAllowanceDeduction.toFixed(2)})
                          </span>
                        )}
                        {fixedOtDeduction > 0 && (
                          <span className="text-orange-400 font-medium">
                            (Fixed OT Prorated Ded: -QAR {fixedOtDeduction.toFixed(2)})
                          </span>
                        )}
                        {(adjForm.sickLeaveDays || 0) > 0 && (
                          <span className="text-teal-400">
                            (🏥 {adjForm.sickLeaveDays}d Sick Leave Allow. Ded: QAR {slAllowanceDeduction.toFixed(2)})
                          </span>
                        )}
                        {(adjForm.gpExpiryDays || 0) > 0 && (
                          <span className="text-amber-400">
                            (🛡️ {adjForm.gpExpiryDays}d GP Expiry Allow. Ded: QAR {gpExpiryAllowanceDeduction.toFixed(2)})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-right font-mono">
                      <span className="text-[10px] text-slate-400 uppercase font-sans block">Calculated Net WPS Disbursal</span>
                      <span className="text-lg font-bold text-emerald-400">
                        QAR {net.toFixed(2)}
                      </span>
                    </div>
                  </div>
                );
              })()}

            </div>

            {/* Modal Sticky Footer */}
            <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-950/95 flex justify-end gap-2.5 shrink-0 z-10">
              <button
                type="button"
                onClick={() => { setAdjustingEmp(null); setAdjForm(null); }}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl font-bold text-xs shadow flex items-center space-x-1.5 transition cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Save Adjustments & Auto Update Loans</span>
              </button>
            </div>
          </form>
        </div>
      , document.body)}

      {/* MODAL 2: ISSUE NEW LOAN / SALARY ADVANCE MODAL */}
      {isAddLoanModalOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <form onSubmit={handleCreateLoanSubmit} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl relative my-auto max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
            <button
              type="button"
              onClick={() => setIsAddLoanModalOpen(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white bg-slate-800 rounded-xl"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white flex items-center space-x-2">
                <PiggyBank className="w-5 h-5 text-purple-400" />
                <span>Issue New Loan or Salary Advance</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Record new company advance capital for employee payroll recovery tracking.
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 mb-1 font-medium">Select Employee</label>
                <select
                  value={loanForm.employeeId || ''}
                  onChange={e => setLoanForm({ ...loanForm, employeeId: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-semibold focus:outline-none"
                >
                  {employees.map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.empNo}) - Basic QAR {emp.basicSalary}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Advance / Loan Type</label>
                  <select
                    value={loanForm.type || ''}
                    onChange={e => setLoanForm({ ...loanForm, type: e.target.value as any })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-semibold focus:outline-none"
                  >
                    <option value="Salary Advance">Salary Advance</option>
                    <option value="Personal Loan">Personal Loan</option>
                    <option value="Emergency Advance">Emergency Advance</option>
                    <option value="Housing Loan">Housing Loan</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Disbursement Date</label>
                  <input
                    type="date"
                    value={loanForm.disbursementDate || ''}
                    onChange={e => setLoanForm({ ...loanForm, disbursementDate: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Principal Amount (QAR)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="Enter any amount..."
                    value={loanForm.principalAmount === 0 ? '' : loanForm.principalAmount}
                    onChange={e => {
                      const valStr = e.target.value;
                      const p = valStr === '' ? 0 : parseFloat(valStr) || 0;
                      const t = loanForm.tenureMonths || 1;
                      setLoanForm({ 
                        ...loanForm, 
                        principalAmount: p,
                        monthlyInstallment: Math.round((p / t) * 100) / 100
                      });
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-purple-300 font-bold font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Tenure of Deduction (Months)</label>
                  <select
                    value={loanForm.tenureMonths ?? 1}
                    onChange={e => {
                      const t = parseInt(e.target.value) || 1;
                      const p = loanForm.principalAmount || 0;
                      setLoanForm({ 
                        ...loanForm, 
                        tenureMonths: t,
                        monthlyInstallment: Math.round((p / t) * 100) / 100
                      });
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-amber-300 font-bold focus:outline-none"
                  >
                    <option value="1">1 Month (Immediate Full Recovery)</option>
                    <option value="2">2 Months</option>
                    <option value="3">3 Months</option>
                    <option value="4">4 Months</option>
                    <option value="5">5 Months</option>
                    <option value="6">6 Months</option>
                    <option value="8">8 Months</option>
                    <option value="10">10 Months</option>
                    <option value="12">12 Months (1 Year)</option>
                    <option value="18">18 Months</option>
                    <option value="24">24 Months (2 Years)</option>
                    <option value="36">36 Months (3 Years)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Monthly Installment (QAR)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="Enter any installment..."
                    value={loanForm.monthlyInstallment === 0 ? '' : loanForm.monthlyInstallment}
                    onChange={e => {
                      const valStr = e.target.value;
                      const inst = valStr === '' ? 0 : parseFloat(valStr) || 0;
                      setLoanForm({ ...loanForm, monthlyInstallment: inst });
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-purple-300 font-bold font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Start Payroll Month</label>
                  <input
                    type="month"
                    value={loanForm.startDeductionMonth || ''}
                    onChange={e => setLoanForm({ ...loanForm, startDeductionMonth: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-medium">Reason / Advance Justification</label>
                <input
                  type="text"
                  placeholder="e.g. Eid celebration salary advance, Family emergency"
                  value={loanForm.reason || ''}
                  onChange={e => setLoanForm({ ...loanForm, reason: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>

              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-[11px] text-slate-400 font-mono flex items-center justify-between">
                <span>Deduction Schedule:</span>
                <span className="text-amber-400 font-bold">
                  {loanForm.tenureMonths} installments × QAR {loanForm.monthlyInstallment.toFixed(2)} starting {loanForm.startDeductionMonth}
                </span>
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setIsAddLoanModalOpen(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl font-bold text-xs shadow flex items-center space-x-1"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Issue & Generate Schedule</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: VIEW LOAN REPAYMENT SCHEDULE & HISTORY */}
      {viewingLoanSchedule && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl relative my-auto max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
            <button
              type="button"
              onClick={() => setViewingLoanSchedule(null)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white bg-slate-800 rounded-xl"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-purple-400 text-xs font-semibold uppercase tracking-wider">
                <PiggyBank className="w-4 h-4" />
                <span>Loan & Advance Repayment Schedule</span>
              </div>
              <h2 className="text-base font-bold text-white mt-1">{viewingLoanSchedule.type} — {viewingLoanSchedule.employeeName}</h2>
              <p className="text-xs text-slate-400">
                Emp No: <strong className="text-amber-400 font-mono">{viewingLoanSchedule.empNo}</strong> • Principal: <strong className="text-slate-100 font-mono">QAR {viewingLoanSchedule.principalAmount.toFixed(2)}</strong> • Disbursed: <span className="font-mono">{viewingLoanSchedule.disbursementDate}</span>
              </p>
            </div>

            {/* Metrics summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950 p-3 rounded-xl border border-slate-800 text-center text-xs">
              <div>
                <span className="text-[10px] text-slate-500 uppercase block font-medium">Principal</span>
                <span className="font-bold font-mono text-slate-200">QAR {viewingLoanSchedule.principalAmount.toFixed(2)}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 uppercase block font-medium">Total Repaid</span>
                <span className="font-bold font-mono text-emerald-400">QAR {viewingLoanSchedule.totalRepaid.toFixed(2)}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 uppercase block font-medium">Remaining Due</span>
                <span className="font-bold font-mono text-amber-400">QAR {viewingLoanSchedule.remainingBalance.toFixed(2)}</span>
              </div>
            </div>

            {/* Schedule Breakdown */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Month-by-Month Deduction Schedule</h3>
                <span className="text-[11px] text-amber-400 font-medium">Select deduction payroll month for each installment below:</span>
              </div>
              <div className="max-h-64 overflow-y-auto overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full min-w-[520px] text-left text-xs text-slate-300">
                  <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase font-bold sticky top-0">
                    <tr>
                      <th className="py-2 px-3">Inst #</th>
                      <th className="py-2 px-3">Deduction Payroll Month</th>
                      <th className="py-2 px-3 text-right">Amount (QAR)</th>
                      <th className="py-2 px-3 text-center">Status</th>
                      <th className="py-2 px-3 text-slate-400">Method / Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {(viewingLoanSchedule.schedule && viewingLoanSchedule.schedule.length > 0) ? (
                      viewingLoanSchedule.schedule.map((entry) => (
                        <tr key={entry.installmentNumber} className="hover:bg-slate-800/40">
                          <td className="py-2 px-3 font-mono font-bold text-slate-400">#{entry.installmentNumber}</td>
                          <td className="py-2 px-3">
                            <input
                              type="month"
                              value={entry.payrollMonth || entry.month || ''}
                              onChange={(e) => {
                                const newMonth = e.target.value;
                                updateLoanScheduleInstallment(viewingLoanSchedule.id, entry.installmentNumber, {
                                  payrollMonth: newMonth,
                                  month: newMonth
                                });
                                setViewingLoanSchedule({
                                  ...viewingLoanSchedule,
                                  schedule: viewingLoanSchedule.schedule.map(s => 
                                    s.installmentNumber === entry.installmentNumber 
                                      ? { ...s, payrollMonth: newMonth, month: newMonth }
                                      : s
                                  )
                                });
                              }}
                              className="bg-slate-950 border border-slate-700 hover:border-amber-500 focus:border-amber-500 rounded-lg px-2.5 py-1 text-slate-100 font-mono text-xs focus:outline-none transition"
                            />
                          </td>
                          <td className="py-2 px-3 text-right">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={entry.installmentAmount ?? 0}
                              onChange={(e) => {
                                const newAmt = parseFloat(e.target.value) || 0;
                                updateLoanScheduleInstallment(viewingLoanSchedule.id, entry.installmentNumber, {
                                  installmentAmount: newAmt
                                });
                                setViewingLoanSchedule({
                                  ...viewingLoanSchedule,
                                  schedule: viewingLoanSchedule.schedule.map(s => 
                                    s.installmentNumber === entry.installmentNumber 
                                      ? { ...s, installmentAmount: newAmt }
                                      : s
                                  )
                                });
                              }}
                              className="w-24 text-right bg-slate-950 border border-slate-700 hover:border-purple-500 focus:border-purple-500 rounded-lg px-2 py-1 text-purple-300 font-bold font-mono text-xs focus:outline-none transition"
                            />
                          </td>
                          <td className="py-2 px-3 text-center">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              entry.status === 'Deducted in Payroll' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                              entry.status === 'Manual Cash Repayment' ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30' :
                              'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            }`}>
                              {entry.status}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-[11px] text-slate-400 font-mono">
                            {entry.deductedDate || 'Scheduled in Payroll'}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} className="py-4 text-center text-slate-500 italic">
                          Standard monthly recovery of QAR {viewingLoanSchedule.monthlyInstallment.toFixed(2)} per payroll cycle until paid off.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Repayment History Log */}
            {viewingLoanSchedule.repaymentHistory && viewingLoanSchedule.repaymentHistory.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Repayment Transaction Log</h3>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {viewingLoanSchedule.repaymentHistory.map((rep) => (
                    <div key={rep.id} className="bg-slate-950 p-2.5 rounded-lg border border-slate-800/80 flex items-center justify-between text-xs font-mono">
                      <div>
                        <span className="text-slate-200 font-semibold">{rep.repaymentDate}</span>
                        <span className="text-slate-400 text-[11px] block">{rep.method} • Ref: {rep.reference}</span>
                      </div>
                      <span className="text-emerald-400 font-bold font-mono text-sm">+ QAR {rep.amount.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-slate-800 pt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setViewingLoanSchedule(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl font-bold text-xs"
              >
                Close Schedule
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: MANUAL REPAYMENT MODAL */}
      {repayingLoan && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleManualRepaymentSubmit} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setRepayingLoan(null)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white bg-slate-800 rounded-xl"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white flex items-center space-x-2">
                <DollarSign className="w-5 h-5 text-emerald-400" />
                <span>Record Repayment — {repayingLoan.employeeName}</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1 font-mono">
                {repayingLoan.type} • Remaining Balance: QAR {repayingLoan.remainingBalance.toFixed(2)}
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 mb-1 font-medium">Repayment Amount (QAR)</label>
                <input
                  type="number"
                  step="50"
                  min="1"
                  max={repayingLoan.remainingBalance}
                  value={manualRepayAmount}
                  onChange={e => setManualRepayAmount(parseFloat(e.target.value) || 0)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-emerald-400 font-bold font-mono focus:outline-none"
                />
              </div>

              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-[11px] text-slate-300 font-mono">
                New Remaining Balance: <strong className="text-amber-300">QAR {Math.max(0, repayingLoan.remainingBalance - manualRepayAmount).toFixed(2)}</strong>
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setRepayingLoan(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl font-bold text-xs shadow flex items-center space-x-1"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Record Repayment</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 4: ITEMIZED OFFICIAL PAYSLIP VIEW & PRINT MODAL */}
      {selectedEmpPayslip && (() => {
        const adj = getEmpAdjustment(selectedEmpPayslip);
        const allowancesTotal = adj.housingAllowance + adj.foodAllowance + adj.transportAllowance + adj.otherAllowance + adj.otAmount + adj.arrearsAmount;
        const netPayable = adj.netSalary;

        return (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full p-6 space-y-6 shadow-2xl relative my-auto max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150 text-slate-100">
              
              <div className="flex items-center justify-between border-b border-slate-800 pb-4 print:hidden gap-2 flex-wrap">
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => setSelectedEmpPayslip(null)}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 font-bold px-3 py-1.5 rounded-xl text-xs transition flex items-center space-x-1.5 shadow"
                    title="Exit Statement View and return to Payroll Matrix"
                  >
                    <ArrowLeft className="w-4 h-4 text-amber-400" />
                    <span>Back to Payroll</span>
                  </button>

                  <div className="flex items-center space-x-1.5 text-amber-400 text-xs font-bold uppercase tracking-wider pl-1">
                    <FileText className="w-4 h-4 hidden sm:inline" />
                    <span>{selectedEmpPayslip.name} ({selectedEmpPayslip.empNo})</span>
                  </div>
                </div>
                
                <div className="flex items-center space-x-2 flex-wrap gap-2">
                  <button
                    disabled={isDownloadingPDF}
                    onClick={async () => {
                      try {
                        setIsDownloadingPDF(true);
                        downloadDirectPayslipPDF(
                          { emp: selectedEmpPayslip, adj, allowances: allowancesTotal, deductions: adj.totalDeductions, netPay: netPayable },
                          company,
                          selectedMonth,
                          selectedYear
                        );
                        showNotification(`Downloaded PDF Salary Statement for ${selectedEmpPayslip.name}!`);
                      } catch (err) {
                        console.error('PDF download error:', err);
                        handlePrintPayslip();
                      } finally {
                        setIsDownloadingPDF(false);
                      }
                    }}
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 shadow disabled:opacity-50"
                    title={`Download PDF Salary Statement for ${selectedEmpPayslip.name}`}
                  >
                    {isDownloadingPDF ? (
                      <>
                        <Clock className="w-4 h-4 animate-spin" />
                        <span>Generating PDF...</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" />
                        <span>Download PDF</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => downloadSingleEmployeePayslip({ emp: selectedEmpPayslip, adj, allowances: allowancesTotal, deductions: adj.totalDeductions, netPay: netPayable }, company, selectedMonth, selectedYear)}
                    className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold px-3.5 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 shadow"
                    title={`Download Standalone HTML Statement for ${selectedEmpPayslip.name}`}
                  >
                    <FileText className="w-4 h-4 text-amber-400" />
                    <span>HTML</span>
                  </button>

                  <button
                    onClick={() => {
                      setSelectedEmpIds(new Set([selectedEmpPayslip.id]));
                      setIsEmailModalOpen(true);
                      setSelectedEmpPayslip(null);
                    }}
                    className="bg-sky-600 hover:bg-sky-500 text-white font-bold px-3.5 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 shadow"
                    title={`Send Email Notification directly to ${selectedEmpPayslip.name}`}
                  >
                    <Mail className="w-4 h-4" />
                    <span>Send Email Notification</span>
                  </button>

                  <button
                    onClick={handlePrintPayslip}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold px-3.5 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 shadow"
                  >
                    <Printer className="w-4 h-4" />
                    <span className="hidden sm:inline">Print Statement</span>
                  </button>

                  <button
                    onClick={() => setSelectedEmpPayslip(null)}
                    className="bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold px-3 py-2 rounded-xl text-xs transition flex items-center space-x-1"
                    title="Exit / Close Statement Window"
                  >
                    <X className="w-4 h-4" />
                    <span>Exit</span>
                  </button>
                </div>
              </div>

              {/* Printable Payslip Container */}
              <div id="printable-payslip" className="bg-white text-black p-5 sm:p-7 rounded-lg border-2 border-black font-sans space-y-2.5 shadow-lg print:p-0 print:border-2 print:border-black print:shadow-none max-w-2xl mx-auto">
                
                {/* Header */}
                <div className="flex items-center justify-between pb-1">
                  <div className="w-[20%] flex justify-start">
                    <img
                      src={COMPANY_LOGO_URL}
                      alt={company.name}
                      className="max-h-14 max-w-[120px] object-contain"
                    />
                  </div>
                  <div className="w-[80%] text-center">
                    <h2 className="text-base sm:text-lg font-bold text-sky-700 leading-tight uppercase tracking-tight">
                      {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}
                    </h2>
                    <p className="text-[11px] sm:text-xs text-black font-medium mt-0.5">
                      CR NUMBER: {company.crNumber || ''}, {company.address || ''}
                    </p>
                    <p className="text-xs text-black font-normal mt-0.5">
                      Payslip for the month of {selectedMonth} , {selectedYear}
                    </p>
                  </div>
                </div>

                <div className="border-t border-black my-1" />

                {/* Employee Information Table (2 Columns) */}
                <div className="grid grid-cols-2 gap-x-4 text-[11px] text-black leading-snug py-1">
                  <div className="space-y-1">
                    <div className="flex">
                      <span className="w-24 shrink-0 font-normal">Emp ID</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">{selectedEmpPayslip.empNo}</span>
                    </div>
                    <div className="flex">
                      <span className="w-24 shrink-0 font-normal">Location</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">{selectedEmpPayslip.project || selectedEmpPayslip.department || 'DOHA'}</span>
                    </div>
                    <div className="flex">
                      <span className="w-24 shrink-0 font-normal">Designation</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">{selectedEmpPayslip.designation}</span>
                    </div>
                    <div className="flex">
                      <span className="w-24 shrink-0 font-normal">Bank Name</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">{selectedEmpPayslip.bankName || 'QNB'}</span>
                    </div>
                    <div className="flex">
                      <span className="w-24 shrink-0 font-normal">{adj.payType === 'Hourly' ? 'Pay Type / Rate' : 'Basic Salary'}</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">
                        {adj.payType === 'Hourly'
                          ? `Hourly (${(adj.hourlyRatesUsed || []).map(r => r.toFixed(2)).join(' / ') || '0.00'} QAR/hr)`
                          : (adj.basicSalary || selectedEmpPayslip.basicSalary || 0).toFixed(2)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex">
                      <span className="w-28 shrink-0 font-normal">Employee Name</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold uppercase truncate">{selectedEmpPayslip.name}</span>
                    </div>
                    <div className="flex">
                      <span className="w-28 shrink-0 font-normal">Grade</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">{(selectedEmpPayslip as any).grade || selectedEmpPayslip.category || 'WORKER'}</span>
                    </div>
                    <div className="flex">
                      <span className="w-28 shrink-0 font-normal">Passport No./QID</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">{selectedEmpPayslip.qid || (selectedEmpPayslip as any).passportNo || 'N/A'}</span>
                    </div>
                    <div className="flex">
                      <span className="w-28 shrink-0 font-normal">Date of Join</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">{selectedEmpPayslip.doj || 'N/A'}</span>
                    </div>
                    <div className="flex">
                      <span className="w-28 shrink-0 font-normal">{adj.payType === 'Hourly' ? 'Total Hours' : 'Allowance'}</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">
                        {adj.payType === 'Hourly'
                          ? `${(
                              adj.hourlyTotalHours ??
                              ((adj.hourlyNormalHours || 0) +
                                (adj.hourlyNormalOtHours || 0) +
                                (adj.hourlyNightOtHours || 0) +
                                (adj.hourlyFridayOtHours || 0) +
                                (adj.hourlyHolidayOtHours || 0))
                            ).toFixed(2)} hrs`
                          : ((adj.housingAllowance || 0) + (adj.foodAllowance || 0) + (adj.transportAllowance || 0) + (adj.otherAllowance || 0)).toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Attendance & OT Matrix Bar */}
                {(() => {
                  const isHourlyPreview = adj.payType === 'Hourly';
                  const clientSiteRows = isHourlyPreview ? (adj.hourlyClientSiteBreakdown || []) : [];
                  const totalDays = getDaysInMonth(selectedMonth, selectedYear);
                  const daysPres = adj.daysPresent ?? (totalDays - (adj.unpaidDays || 0));
                  const absDays = adj.unpaidDays || 0;
                  const nOtHrs = adj.normalOtHours !== undefined ? adj.normalOtHours : (adj.otHoursNormal || 0);
                  const bHrs = (adj as any).bonusHours || 0;
                  const hOtHrs = (adj as any).holidayOtHours !== undefined ? (adj as any).holidayOtHours : (adj.specialOtHours || adj.otHoursSpecial || 0);
                  const iOtHrs = (adj as any).incentiveOtHours || (adj as any).fixedOtHours || 0;
                  const totalHourlySum =
                    adj.hourlyTotalHours ??
                    ((adj.hourlyNormalHours || 0) +
                      (adj.hourlyNormalOtHours || 0) +
                      (adj.hourlyNightOtHours || 0) +
                      (adj.hourlyFridayOtHours || 0) +
                      (adj.hourlyHolidayOtHours || 0));

                  // Build Earnings & Deductions items
                  const fixedOtBase = adj.fixedOtAllowance !== undefined ? adj.fixedOtAllowance : (selectedEmpPayslip.otAllowance || 0);
                  const fixedOtEarned = adj.fixedOtEarned !== undefined 
                    ? adj.fixedOtEarned 
                    : (absDays > 0 ? Math.max(0, Math.round((fixedOtBase * (daysPres / totalDays)) * 100) / 100) : fixedOtBase);
                  const normalOtAmt = adj.normalOtAmount !== undefined 
                    ? adj.normalOtAmount 
                    : calculateNormalOtAmount(adj.basicSalary || 0, nOtHrs, totalDays);
                  const specialOtAmt = adj.specialOtAmount !== undefined 
                    ? adj.specialOtAmount 
                    : calculateSpecialOtAmount(adj.basicSalary || 0, hOtHrs, totalDays);

                  const earnList: { label: string; amt: number }[] = [];
                  if (isHourlyPreview) {
                    const rateLabel = (adj.hourlyRatesUsed && adj.hourlyRatesUsed.length > 0)
                      ? ` @ ${adj.hourlyRatesUsed.map(r => r.toFixed(2)).join('/')}`
                      : '';
                    earnList.push({
                      label: `Normal Hours (${(adj.hourlyNormalHours || 0).toFixed(2)}h${rateLabel})`,
                      amt: adj.hourlyNormalPay ?? adj.basicSalary ?? 0,
                    });
                    if ((adj.hourlyNormalOtPay || 0) > 0) {
                      earnList.push({ label: `Normal OT (${(adj.hourlyNormalOtHours || 0).toFixed(2)}h)`, amt: adj.hourlyNormalOtPay || 0 });
                    }
                    if ((adj.hourlyNightOtPay || 0) > 0) {
                      earnList.push({ label: `Night OT (${(adj.hourlyNightOtHours || 0).toFixed(2)}h)`, amt: adj.hourlyNightOtPay || 0 });
                    }
                    if ((adj.hourlyFridayOtPay || 0) > 0) {
                      earnList.push({ label: `Friday OT (${(adj.hourlyFridayOtHours || 0).toFixed(2)}h)`, amt: adj.hourlyFridayOtPay || 0 });
                    }
                    if ((adj.hourlyHolidayOtPay || 0) > 0) {
                      earnList.push({ label: `Holiday OT (${(adj.hourlyHolidayOtHours || 0).toFixed(2)}h)`, amt: adj.hourlyHolidayOtPay || 0 });
                    }
                    if ((adj.manualPaidLeaveAddition || 0) > 0) {
                      earnList.push({ label: 'Approved Paid Leave Addition', amt: adj.manualPaidLeaveAddition || 0 });
                    }
                    if ((adj.manualAllowanceAddition || adj.otherAllowance || 0) > 0) {
                      earnList.push({ label: 'Manual Allowances', amt: adj.manualAllowanceAddition || adj.otherAllowance || 0 });
                    }
                    if ((adj.minWageAdjustmentAmount || 0) > 0) {
                      earnList.push({ label: 'Minimum Wage Adjustment', amt: adj.minWageAdjustmentAmount || 0 });
                    }
                  } else {
                    earnList.push({ label: 'Basic Salary', amt: adj.basicSalary || selectedEmpPayslip.basicSalary || 0 });
                    if (adj.housingAllowance > 0) earnList.push({ label: 'Housing Allowance', amt: adj.housingAllowance });
                    if (adj.foodAllowance > 0) earnList.push({ label: 'Food Allowance', amt: adj.foodAllowance });
                    if (adj.transportAllowance > 0) earnList.push({ label: 'Transport Allowance', amt: adj.transportAllowance });
                    if (adj.otherAllowance > 0) earnList.push({ label: 'Other Allowance', amt: adj.otherAllowance });
                    if (fixedOtEarned > 0) earnList.push({ label: 'Fixed Overtime Allowance', amt: fixedOtEarned });
                    if (normalOtAmt > 0) earnList.push({ label: `Normal OT (${nOtHrs} hrs)`, amt: normalOtAmt });
                    if (specialOtAmt > 0) earnList.push({ label: `Holiday / Special OT (${hOtHrs} hrs)`, amt: specialOtAmt });
                    if (adj.otAmount > 0 && normalOtAmt === 0 && specialOtAmt === 0 && fixedOtEarned === 0) {
                      earnList.push({ label: 'Overtime Pay', amt: adj.otAmount });
                    }
                    if (adj.arrearsAmount > 0) earnList.push({ label: 'Bonus / Arrears', amt: adj.arrearsAmount });
                  }

                  const dedList: { label: string; amt: number }[] = [];
                  if (adj.unpaidDeduction > 0) dedList.push({ label: `Absent / Unpaid (${absDays}d)`, amt: adj.unpaidDeduction });
                  if ((adj.gpExpiryAllowanceDeduction || 0) > 0) dedList.push({ label: `GP Expiry Allow. Ded. (${adj.gpExpiryDays || 0}d)`, amt: adj.gpExpiryAllowanceDeduction || 0 });
                  if ((adj.slAllowanceDeduction || 0) > 0) dedList.push({ label: `Sick Leave Allow. Ded. (${adj.sickLeaveDays || 0}d)`, amt: adj.slAllowanceDeduction || 0 });
                  if ((adj.otherAllowanceDeduction || 0) > 0) dedList.push({ label: 'Other Allow. Proration Ded.', amt: adj.otherAllowanceDeduction || 0 });
                  if ((adj.fixedOtDeduction || 0) > 0) dedList.push({ label: 'Fixed OT Proration Ded.', amt: adj.fixedOtDeduction || 0 });
                  if (adj.salaryAdvanceRecovery > 0) dedList.push({ label: 'Salary Advance Recovery', amt: adj.salaryAdvanceRecovery });
                  if (adj.loanRecovery > 0) dedList.push({ label: 'Loan Installment', amt: adj.loanRecovery });
                  if (adj.penaltyDeduction > 0) dedList.push({ label: 'Penalty / Safety Fine', amt: adj.penaltyDeduction });
                  if (adj.otherDeduction > 0) dedList.push({ label: 'Other Deductions', amt: adj.otherDeduction });

                  const rowCount = Math.max(earnList.length, dedList.length, 5);

                  return (
                    <>
                      {/* Attendance / Working Hours Table */}
                      <div className="border border-black overflow-hidden mt-1">
                        <table className="w-full text-center text-[10px] border-collapse">
                          <thead>
                            {isHourlyPreview ? (
                              <tr className="border-b border-black font-bold bg-white text-black">
                                <th className="border-r border-black p-1 font-bold">Days Worked</th>
                                <th className="border-r border-black p-1 font-bold">Normal Hrs</th>
                                <th className="border-r border-black p-1 font-bold">Normal OT</th>
                                <th className="border-r border-black p-1 font-bold">Night OT</th>
                                <th className="border-r border-black p-1 font-bold">Friday OT</th>
                                <th className="border-r border-black p-1 font-bold">Holiday OT</th>
                                <th className="p-1 font-bold">Total Hours</th>
                              </tr>
                            ) : (
                              <tr className="border-b border-black font-bold bg-white text-black">
                                <th className="border-r border-black p-1 font-bold">Total Days</th>
                                <th className="border-r border-black p-1 font-bold">Days Present</th>
                                <th className="border-r border-black p-1 font-bold">Absent</th>
                                <th className="border-r border-black p-1 font-bold">Normal OT</th>
                                <th className="border-r border-black p-1 font-bold">Bonus Hours</th>
                                <th className="border-r border-black p-1 font-bold">Holiday OT</th>
                                <th className="p-1 font-bold">Incentive OT</th>
                              </tr>
                            )}
                          </thead>
                          <tbody>
                            {isHourlyPreview ? (
                              <tr className="font-semibold text-black">
                                <td className="border-r border-black p-1">{daysPres}</td>
                                <td className="border-r border-black p-1">{(adj.hourlyNormalHours || 0).toFixed(2)}</td>
                                <td className="border-r border-black p-1">{(adj.hourlyNormalOtHours || 0).toFixed(2)}</td>
                                <td className="border-r border-black p-1">{(adj.hourlyNightOtHours || 0).toFixed(2)}</td>
                                <td className="border-r border-black p-1">{(adj.hourlyFridayOtHours || 0).toFixed(2)}</td>
                                <td className="border-r border-black p-1">{(adj.hourlyHolidayOtHours || 0).toFixed(2)}</td>
                                <td className="p-1 font-bold">{totalHourlySum.toFixed(2)}</td>
                              </tr>
                            ) : (
                              <tr className="font-semibold text-black">
                                <td className="border-r border-black p-1">{totalDays}</td>
                                <td className="border-r border-black p-1">{daysPres}</td>
                                <td className="border-r border-black p-1">{absDays}</td>
                                <td className="border-r border-black p-1">{nOtHrs}</td>
                                <td className="border-r border-black p-1">{bHrs}</td>
                                <td className="border-r border-black p-1">{hOtHrs}</td>
                                <td className="p-1">{iOtHrs}</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>

                      {/* Client / Site Working Hours Breakdown (Hourly employees) */}
                      {isHourlyPreview && clientSiteRows.length > 0 && (
                        <div className="mt-1">
                          <div className="text-[10px] font-bold text-black mb-0.5">
                            Working Hours by Client / Site{clientSiteRows.length > 1 ? ` (${clientSiteRows.length} assignments)` : ''} :
                          </div>
                          <div className="border border-black overflow-hidden">
                            <table className="w-full text-[9.5px] border-collapse">
                              <thead>
                                <tr className="border-b border-black font-bold bg-white text-black">
                                  <th className="border-r border-black p-1 text-left">Client / Project</th>
                                  <th className="border-r border-black p-1 text-left">Site</th>
                                  <th className="border-r border-black p-1 text-center">Days</th>
                                  <th className="border-r border-black p-1 text-right">Normal</th>
                                  <th className="border-r border-black p-1 text-right">Norm OT</th>
                                  <th className="border-r border-black p-1 text-right">Spec OT</th>
                                  <th className="border-r border-black p-1 text-right">Total Hrs</th>
                                  <th className="p-1 text-right">Amount (QAR)</th>
                                </tr>
                              </thead>
                              <tbody>
                                {clientSiteRows.map((row, idx) => {
                                  const specOt = (row.nightOtHours || 0) + (row.fridayOtHours || 0) + (row.holidayOtHours || 0);
                                  return (
                                    <tr key={`${row.clientId}_${row.siteId || row.siteName}_${idx}`} className="border-b border-black/30 last:border-b-0 text-black">
                                      <td className="border-r border-black p-1 text-left">{row.clientName}</td>
                                      <td className="border-r border-black p-1 text-left">{row.siteName || '-'}</td>
                                      <td className="border-r border-black p-1 text-center">{row.workedDays}</td>
                                      <td className="border-r border-black p-1 text-right">{(row.normalHours || 0).toFixed(2)}</td>
                                      <td className="border-r border-black p-1 text-right">{(row.normalOtHours || 0).toFixed(2)}</td>
                                      <td className="border-r border-black p-1 text-right">{specOt.toFixed(2)}</td>
                                      <td className="border-r border-black p-1 text-right font-bold">{(row.totalHours || 0).toFixed(2)}</td>
                                      <td className="p-1 text-right">{(row.totalPayQAR || 0).toFixed(2)}</td>
                                    </tr>
                                  );
                                })}
                                {clientSiteRows.length > 1 && (
                                  <tr className="border-t border-black font-bold bg-slate-100 text-black">
                                    <td colSpan={3} className="border-r border-black p-1 text-left">Total Across All Clients / Sites</td>
                                    <td className="border-r border-black p-1 text-right">{clientSiteRows.reduce((s, r) => s + (r.normalHours || 0), 0).toFixed(2)}</td>
                                    <td className="border-r border-black p-1 text-right">{clientSiteRows.reduce((s, r) => s + (r.normalOtHours || 0), 0).toFixed(2)}</td>
                                    <td className="border-r border-black p-1 text-right">{clientSiteRows.reduce((s, r) => s + (r.nightOtHours || 0) + (r.fridayOtHours || 0) + (r.holidayOtHours || 0), 0).toFixed(2)}</td>
                                    <td className="border-r border-black p-1 text-right">{clientSiteRows.reduce((s, r) => s + (r.totalHours || 0), 0).toFixed(2)}</td>
                                    <td className="p-1 text-right">{clientSiteRows.reduce((s, r) => s + (r.totalPayQAR || 0), 0).toFixed(2)}</td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* Earnings & Deductions Table */}
                      <div className="border border-black overflow-hidden mt-1">
                        <table className="w-full text-[11px] border-collapse">
                          <thead>
                            <tr className="border-b border-black font-bold bg-white text-black">
                              <th className="border-r border-black p-1.5 text-left w-[35%] font-bold">Earnings</th>
                              <th className="border-r border-black p-1.5 text-right w-[15%] font-bold">Amount</th>
                              <th className="border-r border-black p-1.5 text-left w-[35%] font-bold">Deductions</th>
                              <th className="p-1.5 text-right w-[15%] font-bold">Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {Array.from({ length: rowCount }).map((_, i) => {
                              const e = earnList[i];
                              const d = dedList[i];
                              return (
                                <tr key={i} className="text-black">
                                  <td className="border-r border-black px-1.5 py-0.5">{e ? e.label : ''}</td>
                                  <td className="border-r border-black px-1.5 py-0.5 text-right font-medium">{e ? e.amt.toFixed(2) : ''}</td>
                                  <td className="border-r border-black px-1.5 py-0.5">{d ? d.label : ''}</td>
                                  <td className="px-1.5 py-0.5 text-right font-medium">{d ? d.amt.toFixed(2) : ''}</td>
                                </tr>
                              );
                            })}
                            <tr className="border-t border-black font-bold bg-white text-black">
                              <td className="border-r border-black p-1.5">Total Earnings :</td>
                              <td className="border-r border-black p-1.5 text-right">{(adj.grossEarnings ?? adj.totalEarnings ?? 0).toFixed(2)}</td>
                              <td className="border-r border-black p-1.5">Total Deduction :</td>
                              <td className="p-1.5 text-right">{computeAllPayrollDeductions(adj).toFixed(2)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {/* Net Pay Row */}
                      <div className="border border-black overflow-hidden mt-1">
                        <table className="w-full text-[11px] border-collapse">
                          <tbody>
                            <tr className="font-bold text-black">
                              <td className="p-1.5 text-center w-[50%]">Net Pay :</td>
                              <td className="p-1.5 text-right w-[50%] pr-3 text-sm">{netPayable.toFixed(2)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {/* Qatari Riyal Words */}
                      <div className="border border-black overflow-hidden mt-1">
                        <table className="w-full text-[10.5px] border-collapse">
                          <tbody>
                            <tr>
                              <td className="p-1.5 font-bold text-black w-24 shrink-0">Qatari Riyal :</td>
                              <td className="p-1.5 text-black font-medium">{numberToQARWords(netPayable)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {/* Payment Details */}
                      <div className="mt-2 text-left">
                        <div className="text-[11px] font-bold text-black mb-1">Payment Details :</div>
                        <div className="border border-black overflow-hidden">
                          <table className="w-full text-[10.5px] border-collapse">
                            <thead>
                              <tr className="border-b border-black font-bold bg-white text-black">
                                <th className="border-r border-black p-1 text-left w-[25%]">Mode of Payment</th>
                                <th className="border-r border-black p-1 text-center w-[50%]">Employee Bank</th>
                                <th className="p-1 text-right w-[25%]">Amount (QAR)</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr className="text-black">
                                <td className="border-r border-black p-1 font-medium">BANK</td>
                                <td className="border-r border-black p-1 text-center font-medium">
                                  {selectedEmpPayslip.bankName || 'QNB'}{selectedEmpPayslip.iban ? ` - ${selectedEmpPayslip.iban}` : ''}
                                </td>
                                <td className="p-1 text-right font-bold">{netPayable.toFixed(2)}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Disclaimer Footer */}
                      <div className="text-[10px] font-bold text-center text-black pt-2">
                        **This is a computer generated Payslip and doesn't require any signature**
                      </div>
                    </>
                  );
                })()}

              </div>

              {/* Bottom Sticky/Fixed Footer Bar with Exit / Back Button */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-800 print:hidden gap-3 flex-wrap">
                <button
                  onClick={() => setSelectedEmpPayslip(null)}
                  className="bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 font-bold px-4 py-2.5 rounded-xl text-xs transition flex items-center space-x-2 shadow"
                >
                  <ArrowLeft className="w-4 h-4 text-amber-400" />
                  <span>Exit & Back to Payroll List</span>
                </button>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => {
                      setSelectedEmpIds(new Set([selectedEmpPayslip.id]));
                      setIsEmailModalOpen(true);
                      setSelectedEmpPayslip(null);
                    }}
                    className="bg-sky-600 hover:bg-sky-500 text-white font-bold px-4 py-2.5 rounded-xl text-xs transition flex items-center space-x-2 shadow"
                    title={`Send Email Notification directly to ${selectedEmpPayslip.name}`}
                  >
                    <Mail className="w-4 h-4" />
                    <span>Send Email Notification</span>
                  </button>

                  <button
                    disabled={isDownloadingPDF}
                    onClick={async () => {
                      try {
                        setIsDownloadingPDF(true);
                        downloadDirectPayslipPDF(
                          { emp: selectedEmpPayslip, adj, allowances: allowancesTotal, deductions: adj.totalDeductions, netPay: netPayable },
                          company,
                          selectedMonth,
                          selectedYear
                        );
                        showNotification(`Downloaded PDF Salary Statement for ${selectedEmpPayslip.name}!`);
                      } catch (err) {
                        console.error('PDF download error:', err);
                        handlePrintPayslip();
                      } finally {
                        setIsDownloadingPDF(false);
                      }
                    }}
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs transition flex items-center space-x-2 shadow disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download PDF</span>
                  </button>

                  <button
                    onClick={() => setSelectedEmpPayslip(null)}
                    className="bg-rose-600 hover:bg-rose-500 text-white font-bold px-4 py-2.5 rounded-xl text-xs transition flex items-center space-x-1.5 shadow"
                  >
                    <X className="w-4 h-4" />
                    <span>Close Window</span>
                  </button>
                </div>
              </div>

            </div>
          </div>
        );
      })()}

      {/* HOLIDAY CALENDAR & WORKING DAYS MANAGER MODAL */}
      {isHolidayModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl p-6 space-y-6 shadow-2xl relative my-8">
            <button
              onClick={() => setIsHolidayModalOpen(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white bg-slate-800 rounded-xl"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-indigo-400 text-xs font-semibold uppercase tracking-wider mb-1">
                <CalendarDays className="w-4 h-4" />
                <span>Qatar Labour Law Payroll Calendar Engine</span>
              </div>
              <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                <span>Working Days & Public Holiday Calendar</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Fridays are automatically excluded as weekly rest days. Public & assigned company holidays are deducted from calendar days to compute exact monthly working days ({workingDaysDetails.totalWorkingDays} days for {selectedMonth} {selectedYear}).
              </p>
            </div>

            {/* MONTHLY WORKING DAYS BREAKDOWN CARDS */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                <span className="text-slate-400 text-[10px] uppercase font-bold block">Calendar Days</span>
                <p className="text-lg font-bold text-white font-mono mt-1">{workingDaysDetails.totalCalendarDays} Days</p>
                <span className="text-[10px] text-slate-400 block mt-0.5">Total days in {selectedMonth}</span>
              </div>

              <div className="bg-slate-950 p-3.5 rounded-xl border border-purple-900/50">
                <span className="text-purple-400 text-[10px] uppercase font-bold block">Fridays (Rest Days)</span>
                <p className="text-lg font-bold text-purple-300 font-mono mt-1">{workingDaysDetails.fridayCount} Fridays</p>
                <span className="text-[10px] text-slate-400 block mt-0.5">Fridays excluded from working days</span>
              </div>

              <div className="bg-slate-950 p-3.5 rounded-xl border border-red-900/50">
                <span className="text-red-400 text-[10px] uppercase font-bold block">Public Holidays</span>
                <p className="text-lg font-bold text-red-300 font-mono mt-1">{workingDaysDetails.nonFridayHolidayCount} Holidays</p>
                <span className="text-[10px] text-slate-400 block mt-0.5">Assigned non-Friday holidays</span>
              </div>

              <div className="bg-slate-950 p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-950/10">
                <span className="text-emerald-400 text-[10px] uppercase font-bold block">Net Payroll Working Days</span>
                <p className="text-2xl font-black text-emerald-400 font-mono mt-1">{workingDaysDetails.totalWorkingDays} Days</p>
                <span className="text-[10px] text-emerald-300 block mt-0.5">Basis for daily wage rate division</span>
              </div>
            </div>

            {/* VISUAL MONTH CALENDAR GRID */}
            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                  <Calendar className="w-4 h-4 text-amber-400" />
                  <span>{selectedMonth} {selectedYear} Monthly Working Days Grid</span>
                </h3>
                <div className="flex items-center space-x-3 text-[10px]">
                  <span className="flex items-center space-x-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-purple-500 inline-block"></span>
                    <span className="text-purple-300">Friday (Weekly Rest)</span>
                  </span>
                  <span className="flex items-center space-x-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block"></span>
                    <span className="text-red-300">Assigned Holiday</span>
                  </span>
                  <span className="flex items-center space-x-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
                    <span className="text-emerald-300">Working Day</span>
                  </span>
                </div>
              </div>

              {/* Day cells */}
              {(() => {
                const mIdx = parseMonthIndex(selectedMonth);
                const daysInMonth = daysInCalendarMonth(selectedYear, mIdx + 1);
                const dayCells = [];

                for (let d = 1; d <= daysInMonth; d++) {
                  const dateObj = new Date(Date.UTC(selectedYear, mIdx, d));
                  const isFriday = dateObj.getUTCDay() === 5;
                  const mm = String(mIdx + 1).padStart(2, '0');
                  const dd = String(d).padStart(2, '0');
                  const dateStr = `${selectedYear}-${mm}-${dd}`;

                  const holMatch = workingDaysDetails.assignedHolidaysInMonth.find(h => h.dateStr === dateStr);
                  const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });

                  let bgColor = 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700';
                  let statusBadge = <span className="text-[9px] text-emerald-400 font-bold block mt-1">Working</span>;

                  if (isFriday) {
                    bgColor = 'bg-purple-950/40 border-purple-800/60 text-purple-200';
                    statusBadge = <span className="text-[9px] text-purple-400 font-bold block mt-1">Friday Rest</span>;
                  } else if (holMatch) {
                    bgColor = 'bg-red-950/40 border-red-800/60 text-red-200';
                    statusBadge = <span className="text-[9px] text-red-400 font-bold truncate block mt-1" title={holMatch.title}>{holMatch.title}</span>;
                  }

                  dayCells.push(
                    <div 
                      key={d}
                      onClick={() => {
                        setHolidayForm(prev => ({ ...prev, startDate: dateStr, endDate: dateStr }));
                      }}
                      className={`p-2 rounded-lg border text-center font-mono cursor-pointer transition ${bgColor}`}
                    >
                      <span className="text-[10px] text-slate-400 font-sans block">{dayName}</span>
                      <span className="text-sm font-bold block">{d}</span>
                      {statusBadge}
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                    {dayCells}
                  </div>
                );
              })()}
            </div>

            {/* ADD HOLIDAY FORM & ASSIGNED HOLIDAYS TABLE */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              
              {/* Form: Add Public / Company Holiday */}
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                  <PlusCircle className="w-4 h-4 text-emerald-400" />
                  <span>Assign Public or Company Holiday</span>
                </h3>

                <form 
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!holidayForm.title.trim() || !holidayForm.startDate) return;

                    const effectiveEndDate = holidayForm.endDate || holidayForm.startDate;
                    const diffDays = diffDaysISO(holidayForm.startDate, effectiveEndDate);
                    if (diffDays === null || diffDays < 0) {
                      showNotification('Holiday End Date cannot be earlier than Start Date.');
                      return;
                    }
                    const dCount = Math.max(1, diffDays + 1);

                    const newHoliday: PublicHoliday = {
                      id: `hol_${Date.now()}`,
                      title: holidayForm.title.trim(),
                      titleArabic: holidayForm.titleArabic.trim() || undefined,
                      startDate: holidayForm.startDate,
                      endDate: effectiveEndDate,
                      daysCount: dCount,
                      isMandatory: holidayForm.isMandatory,
                      notes: holidayForm.notes.trim() || undefined
                    };

                    addHoliday(newHoliday);
                    showNotification(`Assigned public holiday "${holidayForm.title}"! Monthly working days updated.`);
                    const todayIso = getQatarTodayISO();
                    setHolidayForm({
                      title: '',
                      titleArabic: '',
                      startDate: todayIso,
                      endDate: todayIso,
                      isMandatory: true,
                      notes: ''
                    });
                  }}
                  className="space-y-3 text-xs"
                >
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Holiday Title (English)</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Qatar National Sports Day, Eid Al-Fitr"
                      value={holidayForm.title || ''}
                      onChange={e => setHolidayForm({ ...holidayForm, title: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-slate-400 mb-1 font-medium">Start Date</label>
                      <input
                        type="date"
                        required
                        value={holidayForm.startDate || ''}
                        onChange={e => setHolidayForm({ ...holidayForm, startDate: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium">End Date</label>
                      <input
                        type="date"
                        required
                        value={holidayForm.endDate || ''}
                        onChange={e => setHolidayForm({ ...holidayForm, endDate: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Notes / Decree Reference</label>
                    <input
                      type="text"
                      placeholder="e.g., Emiri Decree Official Paid Holiday"
                      value={holidayForm.notes || ''}
                      onChange={e => setHolidayForm({ ...holidayForm, notes: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-2 rounded-xl transition flex items-center justify-center space-x-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Public Holiday & Recalculate Working Days</span>
                  </button>
                </form>
              </div>

              {/* Table: Configured Holidays List */}
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                    <CalendarCheck className="w-4 h-4 text-blue-400" />
                    <span>Configured Qatar Public & Company Holidays</span>
                  </h3>
                  <span className="text-[10px] text-slate-400 font-mono">{holidays.length} Registered</span>
                </div>

                <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                  {holidays.length === 0 ? (
                    <p className="text-slate-500 text-xs italic text-center py-6">No custom public holidays configured.</p>
                  ) : (
                    holidays.map(h => (
                      <div key={h.id} className="bg-slate-900 border border-slate-800 p-3 rounded-xl flex items-center justify-between hover:border-slate-700 transition">
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-bold text-slate-100 text-xs">{h.title}</span>
                            {h.isMandatory && <span className="bg-red-500/10 text-red-400 border border-red-500/30 text-[9px] px-1.5 py-0.2 rounded font-semibold">Mandatory</span>}
                          </div>
                          <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                            {h.startDate} {h.endDate && h.endDate !== h.startDate ? `to ${h.endDate}` : ''}
                          </p>
                          {h.notes && <p className="text-[10px] text-slate-500 mt-0.5">{h.notes}</p>}
                        </div>

                        <button
                          onClick={() => {
                            deleteHoliday(h.id);
                            showNotification(`Removed holiday "${h.title}"! Monthly working days updated.`);
                          }}
                          className="text-slate-500 hover:text-red-400 p-1.5 rounded-lg hover:bg-slate-800 transition"
                          title="Delete Holiday"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

            </div>

          </div>
        </div>
      )}

      {/* MODAL 5: BULK PAYSLIP EMAIL DISPATCH & MONTHLY SCHEDULING HUB */}
      {isEmailModalOpen && (
        <PayslipEmailModal
          isOpen={isEmailModalOpen}
          onClose={() => setIsEmailModalOpen(false)}
          records={processedRecords}
          allRecords={processedRecords}
          selectedRecords={selectedEmpIds.size > 0 ? processedRecords.filter(r => selectedEmpIds.has(r.emp.id)) : undefined}
          initialSelectedIds={selectedEmpIds.size > 0 ? Array.from(selectedEmpIds) : undefined}
          month={selectedMonth}
          year={selectedYear}
          company={company}
          onSuccessNotification={(msg) => showNotification(msg)}
        />
      )}

      {/* MODAL 6: CREATE MONTHLY PAYROLL QUICK ENTRY & REAL-TIME MATRIX */}
      {isCreatePayrollModalOpen && (
        <CreateMonthlyPayrollModal
          isOpen={isCreatePayrollModalOpen}
          onClose={() => setIsCreatePayrollModalOpen(false)}
          initialMonth={selectedMonth}
          initialYear={selectedYear}
          onSuccessNotification={(msg) => showNotification(msg)}
        />
      )}

      {/* MODAL 7: CUSTOM MONTHLY PAYROLL MASTER REPORT GENERATOR WITH COLUMN SELECTOR */}
      {isReportModalOpen && (
        <MonthlyPayrollReportModal
          isOpen={isReportModalOpen}
          onClose={() => setIsReportModalOpen(false)}
          records={processedRecords}
          company={company}
          month={selectedMonth}
          year={selectedYear}
          defaultGroupBy={reportDefaultGroupBy}
        />
      )}

      {/* MODAL 8: PAYROLL APPROVAL WORKFLOW ACTION & SIGNING DIALOG */}
      {approvalModalAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            
            {/* Modal Header */}
            <div className={`px-6 py-4 border-b flex items-center justify-between ${
              approvalModalAction === 'approve'
                ? 'bg-emerald-950/80 border-emerald-800/60'
                : approvalModalAction === 'verify'
                ? 'bg-indigo-950/80 border-indigo-800/60'
                : approvalModalAction === 'revise'
                ? 'bg-rose-950/80 border-rose-800/60'
                : 'bg-amber-950/80 border-amber-800/60'
            }`}>
              <div className="flex items-center space-x-3">
                <div className={`p-2.5 rounded-xl text-white ${
                  approvalModalAction === 'approve'
                    ? 'bg-emerald-600'
                    : approvalModalAction === 'verify'
                    ? 'bg-indigo-600'
                    : approvalModalAction === 'revise'
                    ? 'bg-rose-600'
                    : 'bg-amber-600'
                }`}>
                  {approvalModalAction === 'approve' && <ShieldCheck className="w-5 h-5" />}
                  {approvalModalAction === 'verify' && <UserCheck className="w-5 h-5" />}
                  {approvalModalAction === 'revise' && <RotateCcw className="w-5 h-5" />}
                  {approvalModalAction === 'submit' && <Send className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">
                    {approvalModalAction === 'submit' && 'Submit Payroll for HR & Admin Verification'}
                    {approvalModalAction === 'verify' && 'HR & Admin Manager Verification'}
                    {approvalModalAction === 'approve' && 'Executive Payroll Approval (GM / Director)'}
                    {approvalModalAction === 'revise' && 'Request Payroll Revision'}
                  </h3>
                  <p className="text-xs text-slate-300">
                    {selectedMonth} {selectedYear} • {filteredProcessedRecords.length} Employees • QAR {totalNetPool.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setApprovalModalAction(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4">
              
              {/* Context Summary Strip */}
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2 text-center text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px]">Active Workforce</span>
                  <strong className="text-white font-mono">{filteredProcessedRecords.length} Staff</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Gross Wage Pool</span>
                  <strong className="text-amber-400 font-mono">QAR {totalAllowancesPool > 0 ? (totalBasicPool + totalAllowancesPool).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : totalBasicPool.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Net Disbursal</span>
                  <strong className="text-emerald-400 font-mono">QAR {totalNetPool.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                </div>
              </div>

              {/* Verification Checklist for HR and GM */}
              {(approvalModalAction === 'verify' || approvalModalAction === 'approve') && (
                <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
                  <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-200">
                    <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Statutory Compliance & Verification Checklist:</span>
                  </div>
                  
                  <div className="space-y-1.5 text-xs text-slate-300 pl-1">
                    <label className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={approvalChecklist.attendanceVerified}
                        onChange={e => setApprovalChecklist(prev => ({ ...prev, attendanceVerified: e.target.checked }))}
                        className="rounded border-slate-700 text-emerald-600 focus:ring-0 focus:outline-none"
                      />
                      <span>Biometric attendance, absences, and half-day unpaid deductions verified.</span>
                    </label>

                    <label className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={approvalChecklist.overtimeVerified}
                        onChange={e => setApprovalChecklist(prev => ({ ...prev, overtimeVerified: e.target.checked }))}
                        className="rounded border-slate-700 text-emerald-600 focus:ring-0 focus:outline-none"
                      />
                      <span>Qatar Labour Law statutory Overtime (1.25x / 1.5x) and allowances checked.</span>
                    </label>

                    <label className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={approvalChecklist.loansVerified}
                        onChange={e => setApprovalChecklist(prev => ({ ...prev, loansVerified: e.target.checked }))}
                        className="rounded border-slate-700 text-emerald-600 focus:ring-0 focus:outline-none"
                      />
                      <span>Staff loan recoveries and advance deductions reconciled.</span>
                    </label>

                    <label className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={approvalChecklist.wpsCompliant}
                        onChange={e => setApprovalChecklist(prev => ({ ...prev, wpsCompliant: e.target.checked }))}
                        className="rounded border-slate-700 text-emerald-600 focus:ring-0 focus:outline-none"
                      />
                      <span>Qatar Central Bank (QCB) WPS SIF electronic format validated.</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Signer Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  {approvalModalAction === 'submit' && 'Preparer Name / Role:'}
                  {approvalModalAction === 'verify' && 'HR & Admin Manager Name:'}
                  {approvalModalAction === 'approve' && 'General Manager / Director Name:'}
                  {approvalModalAction === 'revise' && 'Reviewer Name:'}
                </label>
                <input
                  type="text"
                  value={approvalSignerName}
                  onChange={e => setApprovalSignerName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  placeholder="Enter authorized officer name..."
                />
              </div>

              {/* Comments & Remarks */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  {approvalModalAction === 'revise' ? 'Revision Reasons / Required Adjustments (Mandatory):' : 'Official Remarks / Notes:'}
                </label>
                <textarea
                  rows={3}
                  value={approvalComments}
                  onChange={e => setApprovalComments(e.target.value)}
                  placeholder={
                    approvalModalAction === 'revise'
                      ? 'Specify which employee attendance, allowances, or OT calculations require correction...'
                      : 'Add any remarks for the executive record...'
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Signature Stamp Preview */}
              {(approvalModalAction === 'verify' || approvalModalAction === 'approve') && (
                <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800 flex items-center justify-between">
                  <div className="text-xs">
                    <span className="text-slate-400 block text-[10px]">Digital Signature & Seal:</span>
                    <strong className="text-white">
                      {approvalModalAction === 'verify' ? `${configuredPayrollHR} (HR & Admin Manager)` : `${configuredPayrollGM} (General Manager / Director)`}
                    </strong>
                    <span className="text-emerald-400 block text-[10px] mt-0.5">✓ Authenticated Executive Signature on File</span>
                  </div>
                  <img
                    src={approvalModalAction === 'verify' ? configuredPayrollHRSig : configuredPayrollGMSig}
                    alt="Signature"
                    className="h-10 bg-white/90 p-1 rounded border border-slate-700"
                  />
                </div>
              )}

              {approvalModalError && (
                <div className="bg-rose-500/10 border border-rose-500/40 text-rose-300 px-3 py-2 rounded-lg text-xs">
                  {approvalModalError}
                </div>
              )}

            </div>

            {/* Modal Actions Footer */}
            <div className="px-6 py-4 bg-slate-950 border-t border-slate-800 flex justify-end space-x-2">
              <button
                onClick={() => {
                  setApprovalModalError('');
                  setApprovalModalAction(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                Cancel
              </button>

              {approvalModalAction === 'submit' && (
                <button
                  onClick={() => {
                    submitPayrollForHRVerification(selectedMonth, selectedYear, approvalSignerName, approvalComments);
                    setApprovalModalAction(null);
                    showNotification(`Payroll for ${selectedMonth} ${selectedYear} submitted for HR & Admin Manager Verification!`);
                  }}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 shadow-md shadow-amber-500/20"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Confirm Submission to HR</span>
                </button>
              )}

              {approvalModalAction === 'verify' && (
                <button
                  onClick={() => {
                    verifyPayrollByHRManager(selectedMonth, selectedYear, approvalSignerName, approvalComments);
                    setApprovalModalAction(null);
                    showNotification(`Payroll for ${selectedMonth} ${selectedYear} verified by HR & Admin Manager (${approvalSignerName}) and forwarded to GM!`);
                  }}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-4 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 shadow-md shadow-indigo-600/30"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Verify & Forward to GM</span>
                </button>
              )}

              {approvalModalAction === 'approve' && (
                <button
                  onClick={() => {
                    const snapRows: Record<string, PayrollAdjustmentRecord> = {};
                    const snapMeta: Record<string, PayrollLockedEmployeeMeta> = {};
                    const snapIds: string[] = [];
                    processedRecords.forEach(({ emp, adj }) => {
                      snapIds.push(emp.id);
                      snapRows[emp.id] = { ...adj, status: 'Approved' };
                      snapMeta[emp.id] = {
                        id: emp.id,
                        empNo: emp.empNo,
                        name: emp.name,
                        qid: emp.qid || '',
                        designation: emp.designation || '',
                        department: emp.department || '',
                        project: emp.project || '',
                        category: emp.category || '',
                        payrollHead: getEmployeePayrollHead(emp),
                        doj: emp.doj || '',
                        lastWorkingDay: emp.lastWorkingDay,
                        bankName: emp.bankName || '',
                        bankShortCode: emp.bankShortCode,
                        iban: emp.iban || ''
                      };
                    });
                    const snapshot: PayrollLockedSnapshot = {
                      periodKey: `${selectedMonth}_${selectedYear}`,
                      month: selectedMonth,
                      year: selectedYear,
                      lockedAt: new Date().toISOString(),
                      lockedBy: approvalSignerName || configuredPayrollGM,
                      lockedRole: 'General Manager / Director',
                      employeeIds: snapIds,
                      rows: snapRows,
                      employeeMeta: snapMeta,
                      totals: {
                        staffCount: snapIds.length,
                        basicPool: Math.round(totalBasicPool * 100) / 100,
                        allowancesPool: Math.round(totalAllowancesPool * 100) / 100,
                        grossPool: Math.round(totalGrossPool * 100) / 100,
                        deductionsPool: Math.round(totalDeductionsPool * 100) / 100,
                        netPool: Math.round(totalNetPool * 100) / 100
                      }
                    };
                    approvePayrollByGM(selectedMonth, selectedYear, approvalSignerName, approvalComments, snapshot);
                    setApprovalModalAction(null);
                    showNotification(`Payroll for ${selectedMonth} ${selectedYear} approved, locked by General Manager (${approvalSignerName || configuredPayrollGM}), and syncing automatically to Accounts GL.`);
                  }}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 shadow-md shadow-emerald-600/30"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Grant Final GM Approval &amp; Lock</span>
                </button>
              )}

              {approvalModalAction === 'revise' && (
                <button
                  onClick={() => {
                    if (!approvalComments.trim()) {
                      setApprovalModalError('Please enter a mandatory reason for requesting a payroll revision.');
                      return;
                    }
                    setApprovalModalError('');
                    requestPayrollRevision(selectedMonth, selectedYear, approvalRevisionStage, approvalSignerName, approvalComments);
                    setApprovalModalAction(null);
                    showNotification(`Payroll revision requested for ${selectedMonth} ${selectedYear}. Status updated to 'Revision Requested'.`);
                  }}
                  className="bg-rose-600 hover:bg-rose-500 text-white font-bold px-4 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 shadow-md shadow-rose-600/30"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Submit Revision Request</span>
                </button>
              )}
            </div>

          </div>
        </div>
      )}

      {/* REOPEN LOCKED PAYROLL MODAL (Mandatory Reason & Audit Logging) */}
      {isReopenModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-slate-100">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-500/20 text-amber-300 rounded-xl border border-amber-500/30">
                  <Unlock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-sm">Reopen Locked Payroll Period</h3>
                  <p className="text-[11px] text-slate-400">{selectedMonth} {selectedYear} · Current Net: QAR {totalNetPool.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsReopenModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-300 leading-relaxed">
                Unlocking an approved payroll period records an immutable entry in the Payroll Audit History with your user identity, timestamp, and reason. Until re-locked by the General Manager, authorized payroll officers may modify values.
              </p>

              <div>
                <label className="block font-semibold text-slate-200 mb-1.5">
                  Mandatory Reason for Reopening <span className="text-rose-400">*</span>
                </label>
                <textarea
                  rows={3}
                  value={reopenReasonInput}
                  onChange={e => {
                    setReopenReasonInput(e.target.value);
                    if (reopenErrorMsg) setReopenErrorMsg('');
                  }}
                  placeholder="Specify why this locked payroll needs to be reopened (e.g., bank IBAN correction, OT adjustment approved by GM)..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
                {reopenErrorMsg && (
                  <p className="text-rose-400 text-[11px] mt-1 font-medium">{reopenErrorMsg}</p>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-950 border-t border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsReopenModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const clean = reopenReasonInput.trim();
                  if (!clean) {
                    setReopenErrorMsg('A written reason is required to reopen a locked payroll period.');
                    return;
                  }
                  const ok = reopenPayrollPeriod?.(selectedMonth, selectedYear, clean, currentUser?.name || 'Super Admin');
                  if (ok) {
                    setIsReopenModalOpen(false);
                    setReopenReasonInput('');
                    setReopenErrorMsg('');
                    showNotification(`Payroll for ${selectedMonth} ${selectedYear} reopened and logged in Audit History. Any un-paid Accounts GL accrual is being reversed automatically.`);
                  }
                }}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs transition flex items-center gap-1.5"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Confirm Reopen &amp; Log</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CLEAR ALL MONTH OT CONFIRMATION MODAL */}
      {clearOtConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/40 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-slate-100">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-rose-500/20 text-rose-300 rounded-xl border border-rose-500/30">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-white text-sm">Clear Monthly Overtime Records</h3>
              </div>
              <button
                type="button"
                onClick={() => setClearOtConfirmOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 text-xs text-slate-300 leading-relaxed">
              Are you sure you want to clear all <strong>{currentMonthOtCount}</strong> uploaded overtime records for <strong>{selectedMonth} {selectedYear}</strong>? Overtime pay in this period will revert to Fixed OT Allowance only, and this action will be recorded in Audit History.
            </div>
            <div className="px-5 py-3.5 bg-slate-950 border-t border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setClearOtConfirmOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  clearMonthlyOvertimeForPeriod(selectedMonth, selectedYear);
                  setClearOtConfirmOpen(false);
                  showNotification(`Cleared overtime records for ${selectedMonth} ${selectedYear}.`);
                }}
                className="bg-rose-600 hover:bg-rose-500 text-white font-bold px-4 py-2 rounded-xl text-xs transition"
              >
                Confirm Clear OT
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAYROLL AUDIT & CHANGE HISTORY MODAL */}
      {isAuditHistoryOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden text-slate-100">
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-sky-500/20 text-sky-300 rounded-xl border border-sky-500/30">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-sm">Payroll Lock &amp; Change Audit History</h3>
                  <p className="text-[11px] text-slate-400">
                    Cloud-persisted immutable log of locks, reopens, individual edits, matrix saves &amp; batch uploads
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-1 flex text-[11px]">
                  <button
                    type="button"
                    onClick={() => setAuditFilterMode('period')}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition ${auditFilterMode === 'period' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'}`}
                  >
                    {selectedMonth} {selectedYear} ({periodAuditLogs.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuditFilterMode('all')}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition ${auditFilterMode === 'all' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'}`}
                  >
                    All Periods ({payrollAuditLogs.length})
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAuditHistoryOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {((auditFilterMode === 'period' ? periodAuditLogs : payrollAuditLogs) || []).length === 0 ? (
                <div className="text-center py-12 text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
                  No audit events recorded yet for {auditFilterMode === 'period' ? `${selectedMonth} ${selectedYear}` : 'any payroll period'}.
                </div>
              ) : (
                (auditFilterMode === 'period' ? periodAuditLogs : payrollAuditLogs).map(entry => {
                  const hasNetDelta = entry.beforeNetPool !== undefined && entry.afterNetPool !== undefined;
                  const delta = hasNetDelta ? Math.round(((entry.afterNetPool || 0) - (entry.beforeNetPool || 0)) * 100) / 100 : 0;
                  return (
                    <div key={entry.id} className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            entry.action === 'LOCK' || entry.action === 'BASELINE_LOCK'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : entry.action === 'REOPEN' || entry.action === 'REVISION_REQUEST'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : entry.action === 'OVERTIME_DELETE' || entry.action === 'OVERTIME_CLEAR'
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                  : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                          }`}>
                            {entry.action}
                          </span>
                          <span className="font-bold text-white">{entry.month} {entry.year}</span>
                          {entry.employeeName && (
                            <span className="text-amber-300 font-semibold">
                              · {entry.employeeName} {entry.employeeNo ? `(#${entry.employeeNo})` : ''}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-mono text-slate-400">
                          {entry.timestamp ? new Date(entry.timestamp).toLocaleString('en-GB') : '—'}
                        </span>
                      </div>

                      <p className="text-slate-200 font-medium">{entry.summary}</p>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span>
                          By <strong className="text-slate-200">{entry.actorName}</strong> ({entry.actorRole})
                          {entry.reason ? ` · Reason: "${entry.reason}"` : ''}
                        </span>
                        {hasNetDelta && (
                          <span className="font-mono">
                            Net Pool: QAR {(entry.beforeNetPool || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })} →{' '}
                            <strong className="text-emerald-300">QAR {(entry.afterNetPool || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong>
                            {delta !== 0 && (
                              <span className={delta > 0 ? 'text-emerald-400 ml-1' : 'text-rose-400 ml-1'}>
                                ({delta > 0 ? '+' : ''}{delta.toLocaleString('en-US', { minimumFractionDigits: 2 })})
                              </span>
                            )}
                          </span>
                        )}
                        {!hasNetDelta && entry.afterNetPool !== undefined && (
                          <span className="font-mono text-emerald-300">
                            Net Pool: QAR {entry.afterNetPool.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </span>
                        )}
                      </div>

                      {entry.diffs && entry.diffs.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 text-[11px] font-mono">
                          {entry.diffs.map((d, idx) => (
                            <div key={idx} className="bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-800 flex items-center justify-between gap-2">
                              <span className="text-slate-400 font-sans truncate">{d.label}</span>
                              <span className="text-slate-200 shrink-0">
                                {String(d.oldValue ?? '—')} → <strong className="text-amber-300">{String(d.newValue ?? '—')}</strong>
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-950 border-t border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setIsAuditHistoryOpen(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showHourlySettingsModal && (
        <HourlyPayrollSettingsModal
          settings={payrollSettings}
          actorName={currentUser?.name || currentRole || 'User'}
          onSave={async next => {
            const saved = await savePayrollSettings(next);
            setPayrollSettings(saved);
            showNotification('Hourly payroll multipliers & minimum wage settings saved.');
          }}
          onClose={() => setShowHourlySettingsModal(false)}
        />
      )}

    </div>
  );
};
